// Isolated persistent native process. No microphone, downloads, text rewriting or dispatch.
import { pathToFileURL } from 'node:url';
import { validateSpeechConfig, verifyCachedModelPath, verifySpeechDependencies } from '../speech-dependencies.mjs';
import { exactUtf8, MAX_TEXT_BYTES } from '../voice-core.mjs';
import { inputLanguage } from '../conversation-preferences.mjs';

export const MAX_PENDING_PCM_BYTES = 960000; // At most 30 seconds awaiting SDK acceptance.
const CHUNK_BYTES = 3200; // 100 ms; same format as the native microphone.
const validId = id => typeof id === 'string' && /^[a-f0-9-]{36}$/i.test(id);

export async function loadSpeechModel(value) {
  const config = await verifySpeechDependencies(value), started = performance.now();
  const { FoundryLocalManager } = await import(pathToFileURL(config.sdkPath).href);
  const manager = await FoundryLocalManager.createAsync({ appName: 'voicecompanion-codex-streaming',
    libraryPath: config.libraryPath, modelCacheDir: config.modelCacheDir, disableNonessentialTelemetry: true,
    additionalSettings: { AzureCatalogFilter: "'',test" } });
  const cached = await manager.catalog.getCachedModels();
  const model = cached.find(item => item.id === config.modelId);
  if (!model) throw new Error('The exact pinned Nemotron model is not cached. No download or fallback occurred.');
  const modelPath = await verifyCachedModelPath(config, model.path);
  await model.load();
  return { model, evidence: { ...config.dependencyEvidence, modelId: model.id, modelPath,
    sdkPath: config.sdkPath, libraryPath: config.libraryPath, modelCacheDir: config.modelCacheDir,
    startupLoadMs: performance.now() - started } };
}

// Export the real protocol controller so fixtures exercise the native-worker lifecycle.
export function createSttWorker({ send, loadModel = loadSpeechModel, maxPendingBytes = MAX_PENDING_PCM_BYTES } = {}) {
  let loaded = null, loading = null, selected = null, desired = null, live = null, control = Promise.resolve(), closed = false;
  const emit = (entry, fields) => { if (!closed && desired === entry.id && !entry.cancelled) send({ id: entry.id, ...fields }); };
  const fail = (entry, code, error = null) => {
    if (entry.failed || entry.cancelled) return;
    entry.failed = true;
    emit(entry, { type: 'error', code, ...(error ? { diagnostics: String(error?.stack ?? error).slice(0, 32768) } : {}) });
    entry.cancelled = true;
    void entry.s?.dispose().catch(() => {});
  };
  const ensureModel = config => loading ??= loadModel(config).then(result => loaded = result);
  const drain = async entry => {
    try {
      for await (const result of entry.s.getStream()) {
        if (entry.cancelled || desired !== entry.id) continue;
        if (typeof result?.is_final !== 'boolean' || !Array.isArray(result.content) || !result.content.length) throw new Error('Invalid speech result.');
        const parts = result.content.map(part => {
          const text = part?.text ?? part?.transcript;
          if (typeof text !== 'string' || !exactUtf8(text)) throw new Error('Invalid speech text.');
          return text;
        });
        if (result.is_final) {
          for (const text of parts) {
            entry.textBytes += Buffer.byteLength(text);
            if (entry.textBytes > MAX_TEXT_BYTES || ++entry.segments > 8192) throw new Error('Speech text exceeds its evidence bound.');
            emit(entry, { type: 'final', sequence: entry.segments - 1, text });
          }
          entry.partial = '';
        } else {
          entry.partial += parts.join('');
          if (Buffer.byteLength(entry.partial) > MAX_TEXT_BYTES) throw new Error('Speech preview exceeds its bound.');
          emit(entry, { type: 'partial', text: entry.partial });
        }
      }
    } catch (error) { fail(entry, 'STREAMING_RESULT', error); }
  };
  const queue = step => { control = control.then(step).catch(() => {}); };
  const handle = message => {
    if (closed || !message || !validId(message.id)) return;
    if (message.type === 'start') {
      if (desired !== null) { send({ id: message.id, type: 'error', code: 'STREAMING_BUSY' }); return; }
      const entry = { id: message.id, s: null, chain: Promise.resolve(), pendingBytes: 0, cancelled: false,
        failed: false, finishing: false, segments: 0, textBytes: 0, partial: '', audioBytes: 0, nextAudio: 0 };
      desired = entry.id; live = entry;
      queue(async () => {
        try {
          const config = validateSpeechConfig(message.config), language = inputLanguage(message.language), fingerprint = JSON.stringify(config), started = performance.now();
          if (selected !== null && selected !== fingerprint) throw new Error('Speech dependency selection changed.');
          selected = fingerprint;
          const cold = !loaded;
          await ensureModel(config);
          if (closed || entry.cancelled || desired !== entry.id) return;
          entry.s = loaded.model.createAudioClient().createLiveTranscriptionSession();
          entry.s.settings.language = language;
          entry.s.settings.sampleRate = 16000; entry.s.settings.channels = 1; entry.s.settings.bitsPerSample = 16;
          entry.s.settings.pushQueueCapacity = 8;
          await entry.s.start();
          if (closed || entry.cancelled || desired !== entry.id) { await entry.s.dispose(); return; }
          entry.drain = drain(entry);
          emit(entry, { type: 'listening', evidence: loaded.evidence, cold, prepareMs: performance.now() - started });
        } catch (error) { fail(entry, 'STREAMING_START', error); }
      });
    } else if (message.id !== desired || !live || live.cancelled) return;
    else if (message.type === 'audio') {
      const entry = live;
      if (!entry.s || entry.finishing || !(message.pcm instanceof Uint8Array) || !message.pcm.length || message.pcm.length % 2 ||
          message.pcm.length > CHUNK_BYTES || message.sequence !== entry.nextAudio++) { fail(entry, 'STREAMING_PCM'); return; }
      entry.pendingBytes += message.pcm.length;
      if (entry.pendingBytes > maxPendingBytes) { fail(entry, 'STREAMING_OVERFLOW'); return; }
      const pcm = new Uint8Array(message.pcm);
      entry.audioBytes += pcm.length;
      entry.chain = entry.chain.then(async () => {
        if (entry.cancelled) return;
        await entry.s.append(pcm);
        entry.pendingBytes -= pcm.length;
        emit(entry, { type: 'accepted', sequence: message.sequence, bytes: pcm.length });
      }).catch(error => fail(entry, 'STREAMING_APPEND', error));
    } else if (message.type === 'finish') {
      const entry = live;
      if (!entry.s || entry.finishing) { fail(entry, 'STREAMING_FINISH'); return; }
      entry.finishing = true;
      queue(async () => {
        const started = performance.now();
        try {
          await entry.chain;
          if (entry.cancelled) return;
          // Explicit trailing silence flushes words held by the streaming decoder.
          for (let i = 0; i < 8; i++) { if (entry.cancelled) return; await entry.s.append(new Uint8Array(CHUNK_BYTES)); }
          await entry.s.stop();
          await entry.drain;
          await entry.s.dispose();
          if (entry.cancelled) return;
          emit(entry, { type: 'done', segments: entry.segments, audioBytes: entry.audioBytes, drainMs: performance.now() - started });
          if (desired === entry.id) { desired = null; live = null; }
        } catch (error) { fail(entry, 'STREAMING_DRAIN', error); }
      });
    } else if (message.type === 'cancel') {
      const entry = live; entry.cancelled = true; desired = null; live = null;
      void entry.s?.dispose().catch(() => {});
    }
  };
  return { handle, settled: () => control, close() { closed = true; if (live) { live.cancelled = true; void live.s?.dispose().catch(() => {}); } desired = null; live = null; } };
}

if (process.send && process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const runtime = createSttWorker({ send: message => { if (process.connected) process.send(message); } });
  process.on('message', runtime.handle);
  process.on('disconnect', () => { runtime.close(); process.exit(0); });
}
