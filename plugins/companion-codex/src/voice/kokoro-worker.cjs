// One-shot callers retain full per-call verification. Persistent controllers verify
// once at startup and trust pinned assets unchanged while their model is resident.
const { readFileSync, writeFileSync, writeSync } = require('node:fs');
const { join } = require('node:path');
const { availableParallelism } = require('node:os');
const { createHash } = require('node:crypto');

function pcmWav(samples, sampleRate) {
  if (!(samples instanceof Float32Array) || !samples.length || !Number.isInteger(sampleRate) || sampleRate <= 0 ||
      samples.some(value => !Number.isFinite(value))) throw new Error('Kokoro returned invalid PCM audio.');
  const wav = Buffer.alloc(44 + samples.length * 2);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(sampleRate, 24); wav.writeUInt32LE(sampleRate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) wav.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32767))), 44 + i * 2);
  return wav;
}

const hash = bytes => createHash('sha256').update(bytes).digest('hex');

async function loadEngine(manifestPath, localRoot) {
  const started = performance.now(), before = hash(readFileSync(manifestPath));
  const { verifyKokoroManifest } = await import('../kokoro.mjs');
  const manifest = await verifyKokoroManifest(manifestPath, localRoot);
  const sherpa = require(join(manifest.root, 'node_modules', 'sherpa-onnx-node'));
  const model = join(manifest.root, 'models', 'kokoro-en-v0_19');
  const tts = new sherpa.OfflineTts({ model: { kokoro: { model: join(model, 'model.onnx'), voices: join(model, 'voices.bin'),
    tokens: join(model, 'tokens.txt'), dataDir: join(model, 'espeak-ng-data') }, numThreads: Math.min(8, availableParallelism()), debug: 0 }, maxNumSentences: 1 });
  if (tts.numSpeakers !== 11) throw new Error('The pinned Kokoro speaker inventory differs from the original.');
  if (hash(readFileSync(manifestPath)) !== before) throw new Error('Kokoro manifest changed during startup.');
  return { tts, manifest, manifestSha256: before, setupMs: performance.now() - started };
}

async function render(engine, request, validatePaths = true) {
  const started = performance.now();
  const { kokoroVoice } = await import('../kokoro-catalog.mjs');
  const voice = kokoroVoice(request.voiceId);
  if (validatePaths) {
    const { assertLocalDestination } = await import('../companion-core.mjs');
    await assertLocalDestination(request.input, request.localRoot);
    await assertLocalDestination(request.output, request.localRoot);
  }
  const input = readFileSync(request.input), text = input.toString('utf8');
  if (!text.length || text.includes('\0') || !Buffer.from(text).equals(input) ||
      (request.textSha256 !== undefined && request.textSha256 !== hash(input)) ||
      (request.textBytes !== undefined && request.textBytes !== input.length) || request.output !== `${request.input.slice(0, -4)}.wav` ||
      !request.input.endsWith('.txt')) throw new Error('Speech input is not exact UTF-8.');
  const generation = performance.now();
  // Pass canonical assistant text to the native engine unchanged. No SSML or normalizer.
  const audio = generateExact(engine.tts, text, voice.sid), genMs = performance.now() - generation;
  const wav = pcmWav(audio.samples, audio.sampleRate);
  writeFileSync(request.output, wav, { flag: 'wx', mode: 0o600 });
  return { ok: true, ...(request.requestId ? { requestId: request.requestId } : {}), voiceId: voice.id, sid: voice.sid,
    textSha256: hash(input), textBytes: input.length, input: request.input, output: request.output,
    audioSha256: hash(wav), sampleRate: audio.sampleRate, samples: audio.samples.length,
    setupMs: 0, genMs, totalMs: performance.now() - started };
}

function createPersistentHandler(dependencies = {}) {
  const load = dependencies.loadEngine ?? loadEngine, send = dependencies.send ?? (message => process.send(message));
  const barrier = dependencies.barrier ?? (text => writeSync(2, text));
  const seen = new Set(); let engine = null, session = null, busy = false, options;
  return async message => {
    if (busy || !message || !/^[a-f0-9-]{36}$/i.test(message.id ?? '') || seen.has(message.id) ||
        !/^[a-f0-9-]{36}$/i.test(message.sessionId ?? '')) throw new Error('Unexpected Kokoro worker request.');
    busy = true; seen.add(message.id);
    try {
      let diagnostics, type;
      if (message.type === 'init' && !engine && !session) {
        session = message.sessionId; options = { manifestPath: message.manifestPath, localRoot: message.localRoot };
        engine = await load(options.manifestPath, options.localRoot);
        diagnostics = { ok: true, setupMs: engine.setupMs, manifestSha256: engine.manifestSha256, release: engine.manifest.release,
          modelSha256: engine.manifest.runtimeFiles.find(value => value.path === join(engine.manifest.root, 'models', 'kokoro-en-v0_19', 'model.onnx')).sha256 };
        type = 'ready';
      } else if (message.type === 'render' && engine && message.sessionId === session) {
        if (hash(readFileSync(options.manifestPath)) !== engine.manifestSha256) throw new Error('Kokoro manifest changed.');
        diagnostics = await render(engine, { ...message.request, localRoot: options.localRoot }, dependencies.validatePaths !== false);
        if (hash(readFileSync(options.manifestPath)) !== engine.manifestSha256) throw new Error('Kokoro manifest changed.');
        type = 'result';
      } else throw new Error('Unexpected Kokoro worker request.');
      barrier(`\x1eKOKORO:${session}:${message.id}\n`);
      send({ type, sessionId: session, id: message.id, diagnostics });
    } finally { busy = false; }
  };
}

async function main() {
  if (process.argv.length === 3 && process.argv[2] === '--persistent' && process.send) {
    const handle = createPersistentHandler();
    process.on('message', message => { handle(message).catch(() => {
      process.stderr.write('Local Kokoro request failed. Exact input is retained.\n'); process.exit(1);
    }); });
    process.on('disconnect', () => process.exit(0));
    return;
  }
  if (process.argv.length !== 4 || process.argv[2] !== '--request') throw new Error('An explicit local synthesis request is required.');
  const started = performance.now(), request = JSON.parse(readFileSync(process.argv[3], 'utf8'));
  const engine = await loadEngine(request.manifestPath, request.localRoot);
  const diagnostics = await render(engine, request);
  process.stdout.write(JSON.stringify({ ...diagnostics, setupMs: engine.setupMs, totalMs: performance.now() - started }) + '\n');
}

function generateExact(tts, text, sid) { return tts.generate({ text, sid, speed: 1 }); }
module.exports = { pcmWav, generateExact, createPersistentHandler };
if (require.main === module) main().catch(() => { process.stderr.write('Local Kokoro synthesis failed. Exact input and operation evidence are retained.\n'); process.exitCode = 1; });
