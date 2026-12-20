import { fork } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertLocalDestination } from './companion-core.mjs';
import { exactUtf8, MAX_TEXT_BYTES, under, writeJson, writeNew } from './voice-core.mjs';
import { SPEECH_MODEL_ID, SPEECH_SDK_VERSION, validateSpeechConfig } from './speech-dependencies.mjs';
import { inputLanguage } from './conversation-preferences.mjs';

export const MAX_STREAMING_PENDING_BYTES = 960000;
const CHUNK_BYTES = 3200;
const failure = (code, message = 'Local streaming speech failed. No transcription was retried.') => Object.assign(new Error(message), { code });
const aborted = () => Object.assign(failure('STREAMING_ABORTED', 'Local streaming speech was cancelled.'), { name: 'AbortError' });
const deferred = () => {
  let resolvePromise, rejectPromise;
  const promise = new Promise((resolveValue, rejectValue) => { resolvePromise = resolveValue; rejectPromise = rejectValue; });
  promise.catch(() => {});
  return { promise, resolve: resolvePromise, reject: rejectPromise };
};

// One resident native worker per controller; a failed request is never replayed.
export function createStreamingStt(rawConfig, dependencies = {}) {
  const config = validateSpeechConfig(rawConfig), forkWorker = dependencies.forkWorker ?? fork;
  const setTimer = dependencies.setTimer ?? setTimeout, clearTimer = dependencies.clearTimer ?? clearTimeout;
  const maxPendingBytes = dependencies.maxPendingBytes ?? MAX_STREAMING_PENDING_BYTES;
  let resident = null, current = null, closed = false;
  const evidenceWrites = new Set();
  const prefixChecked = async entry => {
    if (typeof entry.prefix !== 'string' || !isAbsolute(entry.prefix) || !under(entry.localRoot, entry.prefix)) {
      throw failure('STREAMING_EVIDENCE', 'Streaming evidence must stay inside the project .local directory.');
    }
    await assertLocalDestination(entry.prefix, entry.localRoot);
  };
  const persist = (entry, ok, error = null) => {
    if (entry.persisted) return entry.persisted;
    if (!entry.prefix) return Promise.resolve();
    const work = (async () => {
      await prefixChecked(entry);
      const text = entry.segments.join('');
      await writeJson(`${entry.prefix}.segments.json`, { schemaVersion: 1, engine: 'foundry-nemotron-streaming',
        requestId: entry.id, language: entry.language, completed: ok, segments: entry.segments, text });
      if (ok) await writeNew(`${entry.prefix}.txt`, text);
      if (!ok) {
        await writeNew(`${entry.prefix}.stdout.txt`, Buffer.concat(entry.worker.stdout));
        await writeNew(`${entry.prefix}.stderr.txt`, Buffer.concat(entry.worker.stderr));
      }
      await writeJson(`${entry.prefix}.worker.json`, { schemaVersion: 1, ok, persistent: true,
        engine: 'foundry-nemotron-streaming', requestId: entry.id, modelId: config.modelId, language: entry.language,
        evidence: entry.evidence ?? null, cold: entry.cold ?? null, prepareMs: entry.prepareMs ?? null,
        elapsedMs: performance.now() - entry.started, drainMs: entry.drainMs ?? null,
        audioBytes: entry.audioBytes, finalSegments: entry.segments.length, textBytes: Buffer.byteLength(text),
        stdoutBytes: entry.worker.stdoutBytes, stderrBytes: entry.worker.stderrBytes,
        ...(error ? { errorCode: error.code ?? 'STREAMING_ERROR', workerDiagnostics: entry.workerDiagnostics ?? null } : {}) });
    })();
    entry.persisted = work; evidenceWrites.add(work); work.catch(() => {}).finally(() => evidenceWrites.delete(work));
    return work;
  };
  const detach = entry => {
    clearTimer(entry.timer); entry.signal?.removeEventListener('abort', entry.abort);
    if (current === entry) current = null;
  };
  const terminate = worker => {
    if (!worker || worker.dead) return;
    worker.dead = true;
    if (resident === worker) resident = null;
    try { worker.child.kill(); } catch {}
  };
  const fail = (entry, error) => {
    if (!entry || entry.error || entry.completed) return;
    entry.error = error; entry.status = 'failed';
    detach(entry); terminate(entry.worker);
    entry.ready.reject(error); entry.done.reject(error);
    void persist(entry, false, error).catch(() => {});
  };
  const send = (entry, message) => {
    if (entry.error || entry.worker.dead) throw entry.error ?? failure('STREAMING_EXIT');
    try { entry.worker.child.send({ id: entry.id, ...message }, error => { if (error) fail(entry, failure('STREAMING_PIPE')); }); }
    catch { fail(entry, failure('STREAMING_PIPE')); throw entry.error; }
  };
  const launch = () => {
    if (resident) return resident;
    const child = forkWorker(fileURLToPath(new URL('./voice/stt-worker.mjs', import.meta.url)), [],
      { silent: true, windowsHide: true, execArgv: [], serialization: 'advanced' });
    const worker = { child, dead: false, stdoutBytes: 0, stderrBytes: 0, stdout: [], stderr: [] };
    resident = worker;
    for (const stream of ['stdout', 'stderr']) child[stream]?.on('data', bytes => {
      worker[`${stream}Bytes`] += bytes.length;
      if (worker[`${stream}Bytes`] <= 1048576) worker[stream].push(Buffer.from(bytes));
      if (worker[`${stream}Bytes`] > 1048576) {
        if (current?.worker === worker) fail(current, failure('STREAMING_DIAGNOSTICS'));
        else terminate(worker);
      }
    });
    const crashed = () => {
      if (worker.dead) return;
      if (current?.worker === worker) fail(current, failure('STREAMING_EXIT'));
      else terminate(worker);
    };
    child.on('error', crashed); child.on('exit', crashed); child.on('disconnect', crashed);
    child.on('message', message => {
      const entry = current;
      // A cancelled/previous worker can deliver a final after a newer start.
      if (!entry || entry.worker !== worker || message?.id !== entry.id || entry.error || worker.dead) return;
      try {
        if (message.type === 'error') {
          entry.workerDiagnostics = typeof message.diagnostics === 'string' ? message.diagnostics.slice(0, 32768) : null;
          throw failure(/^STREAMING_[A-Z_]+$/.test(message.code ?? '') ? message.code : 'STREAMING_WORKER');
        }
        if (message.type === 'listening') {
          if (entry.status !== 'starting' || message.evidence?.modelId !== SPEECH_MODEL_ID || message.evidence?.sdkVersion !== SPEECH_SDK_VERSION ||
              typeof message.cold !== 'boolean' || !Number.isFinite(message.prepareMs) || message.prepareMs < 0) throw failure('STREAMING_PROTOCOL');
          clearTimer(entry.timer); entry.timer = null;
          entry.status = 'listening'; entry.evidence = message.evidence; entry.cold = message.cold; entry.prepareMs = message.prepareMs;
          entry.ready.resolve();
        } else if (message.type === 'accepted') {
          const bytes = entry.pending.get(message.sequence);
          if (bytes === undefined || message.bytes !== bytes) throw failure('STREAMING_PROTOCOL');
          entry.pending.delete(message.sequence); entry.pendingBytes -= bytes;
          while (entry.capacity.length) entry.capacity.shift().resolve();
        } else if (message.type === 'partial') {
          if (!['listening', 'finishing'].includes(entry.status) || typeof message.text !== 'string' || !exactUtf8(message.text) || Buffer.byteLength(message.text) > MAX_TEXT_BYTES) throw failure('STREAMING_PROTOCOL');
          entry.onPartial?.(message.text);
        } else if (message.type === 'final') {
          if (!['listening', 'finishing'].includes(entry.status) || message.sequence !== entry.segments.length ||
              typeof message.text !== 'string' || !exactUtf8(message.text) || entry.segments.length >= 8192) throw failure('STREAMING_PROTOCOL');
          entry.textBytes += Buffer.byteLength(message.text);
          if (entry.textBytes > MAX_TEXT_BYTES) throw failure('STREAMING_TEXT_BOUND');
          entry.segments.push(message.text); entry.onPartial?.('');
        } else if (message.type === 'done') {
          if (entry.status !== 'finishing' || entry.pendingBytes !== 0 || message.segments !== entry.segments.length ||
              message.audioBytes !== entry.audioBytes || !Number.isFinite(message.drainMs) || message.drainMs < 0) throw failure('STREAMING_PROTOCOL');
          entry.drainMs = message.drainMs; entry.completed = true; entry.status = 'done';
          detach(entry); entry.done.resolve();
        } else throw failure('STREAMING_PROTOCOL');
      } catch (error) { fail(entry, error); }
    });
    return worker;
  };
  return {
    async start({ signal, onPartial, outputPrefix, localRoot = resolve('.local'), language = 'auto' } = {}) {
      language = inputLanguage(language);
      if (closed) throw failure('STREAMING_CLOSED');
      if (signal?.aborted) throw aborted();
      if (current) throw failure('STREAMING_BUSY');
      const entry = { id: randomUUID(), signal, onPartial, prefix: outputPrefix, localRoot, language, worker: null,
        ready: deferred(), done: deferred(), status: 'starting', started: performance.now(), segments: [], textBytes: 0,
        audioBytes: 0, sequence: 0, pendingBytes: 0, pending: new Map(), capacity: [], timer: null };
      if (outputPrefix !== undefined) await prefixChecked(entry);
      if (closed || signal?.aborted) throw aborted();
      if (current) throw failure('STREAMING_BUSY');
      entry.worker = launch(); current = entry;
      entry.abort = () => fail(entry, aborted());
      signal?.addEventListener('abort', entry.abort, { once: true });
      entry.timer = setTimer(() => fail(entry, failure('STREAMING_START_TIMEOUT')), 180000);
      send(entry, { type: 'start', config, language });
      if (signal?.aborted) entry.abort();
      try { await entry.ready.promise; }
      catch (error) { await persist(entry, false, error); throw error; }
      const appendPcm = pcm => {
        if (entry.error) throw entry.error;
        if (entry.status !== 'listening' || !Buffer.isBuffer(pcm) || !pcm.length || pcm.length % 2 || pcm.length > CHUNK_BYTES) {
          const error = failure('STREAMING_PCM'); fail(entry, error); throw error;
        }
        if (entry.pendingBytes + pcm.length > maxPendingBytes) {
          const error = failure('STREAMING_OVERFLOW', 'Streaming speech could not keep up. The complete utterance was refused; no audio was dropped or retried.');
          fail(entry, error); throw error;
        }
        const sequence = entry.sequence++;
        entry.pendingBytes += pcm.length; entry.audioBytes += pcm.length; entry.pending.set(sequence, pcm.length);
        send(entry, { type: 'audio', sequence, pcm: Buffer.from(pcm) });
      };
      return {
        appendPcm,
        // Saved/owner-accepted WAV input can honor backpressure without dropping frames.
        async appendWav(wav) {
          const { validateWav } = await import('./voice-core.mjs'); validateWav(wav);
          for (let offset = 44; offset < wav.length; offset += CHUNK_BYTES) {
            const pcm = wav.subarray(offset, Math.min(wav.length, offset + CHUNK_BYTES));
            while (!entry.error && entry.pendingBytes + pcm.length > maxPendingBytes) {
              const waiting = deferred(); entry.capacity.push(waiting);
              await Promise.race([waiting.promise, entry.done.promise]);
            }
            appendPcm(pcm);
          }
        },
        async finish(outputPrefix = entry.prefix) {
          entry.prefix = outputPrefix;
          try {
            if (entry.error) throw entry.error;
            await prefixChecked(entry);
            if (signal?.aborted) throw aborted();
            if (entry.status !== 'listening') throw failure('STREAMING_FINISH');
            entry.status = 'finishing';
            entry.timer = setTimer(() => fail(entry, failure('STREAMING_DRAIN_TIMEOUT')), 120000);
            send(entry, { type: 'finish' });
            await entry.done.promise;
            if (signal?.aborted) throw aborted();
            await persist(entry, true);
            if (signal?.aborted) throw aborted();
            return { file: `${entry.prefix}.txt`, text: entry.segments.join(''), segments: [...entry.segments],
              diagnostics: { evidence: entry.evidence, cold: entry.cold, prepareMs: entry.prepareMs, drainMs: entry.drainMs } };
          } catch (error) { fail(entry, error); await persist(entry, false, error); throw error; }
        },
        async cancel() {
          if (!entry.completed && !entry.error) fail(entry, aborted());
          await persist(entry, entry.completed === true, entry.error);
        },
      };
    },
    async close() {
      closed = true;
      if (current) fail(current, aborted());
      terminate(resident);
      await Promise.allSettled([...evidenceWrites]);
    },
  };
}
