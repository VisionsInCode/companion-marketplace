import { fork } from 'node:child_process';
import { randomUUID, createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const failure = () => new Error('The local Kokoro worker could not verify this request. Exact text is retained; no retry occurred.');
const aborted = () => Object.assign(new Error('Local Kokoro speech was cancelled. No request was replayed.'), { name: 'AbortError' });
const drainFailure = () => Object.assign(new Error('Local Kokoro worker closure could not be verified. Restart the companion before further speech.'), { code: 'KOKORO_DRAIN_FAILED' });
export const KOKORO_DRAIN_MS = 2000;

// One owned request at a time. Cancellation kills its child, then proves exit and
// stdio closure before settling. A stale or queued abort cannot kill a later job.
export function createWarmKokoroProcess(options, dependencies = {}) {
  const forkWorker = dependencies.forkWorker ?? fork;
  const setTimer = dependencies.setTimer ?? setTimeout, clearTimer = dependencies.clearTimer ?? clearTimeout;
  const idleMs = 120000, timeoutMs = 120000;
  let session = null, closed = false, epoch = 0, lastFailure = null, unsafeDrain = null, serial = Promise.resolve();
  const draining = new Set(), requestOwners = new Map();
  const stop = (value, error = null) => {
    if (value.stopping) return value.stopping;
    value.dead = true; clearTimer(value.idleTimer);
    if (session === value) session = null;
    if (error) { epoch++; lastFailure = error; }
    const pending = value.pending; value.pending = null;
    if (pending) clearTimer(pending.timer);
    value.stopping = new Promise((resolveDrain, rejectDrain) => {
      let settled = false, timer;
      const settle = () => {
        if (settled || !value.exited || !value.streamsClosed) return;
        settled = true; clearTimer(timer); resolveDrain();
      };
      value.drainReady = settle;
      timer = setTimer(() => {
        if (settled) return;
        settled = true; unsafeDrain ??= drainFailure(); epoch++; lastFailure = unsafeDrain; rejectDrain(unsafeDrain);
      }, KOKORO_DRAIN_MS);
      settle();
      try { if (!value.exited) value.child.kill(); } catch { /* The bounded exit/close proof still applies. */ }
    });
    draining.add(value.stopping);
    value.stopping.then(() => pending?.reject(error ?? failure()), closeError => pending?.reject(closeError))
      .finally(() => draining.delete(value.stopping)).catch(() => {});
    value.stopping.catch(() => {});
    return value.stopping;
  };
  const idle = value => {
    clearTimer(value.idleTimer);
    value.idleTimer = setTimer(() => { void stop(value).catch(() => {}); }, idleMs); value.idleTimer?.unref?.();
  };
  const rpc = (value, type, fields = {}) => {
    if (value.dead || value.pending) return Promise.reject(failure());
    clearTimer(value.idleTimer);
    const id = randomUUID();
    return new Promise((resolve, reject) => {
      const expected = Buffer.from(`\x1eKOKORO:${value.id}:${id}\n`);
      value.pending = { id, type, resolve, reject, expected, stderr: Buffer.alloc(0), result: null,
        timer: setTimer(() => { void stop(value, failure()).catch(() => {}); }, timeoutMs) };
      try { value.child.send({ type, sessionId: value.id, id, ...fields }, error => { if (error) void stop(value, failure()).catch(() => {}); }); }
      catch { void stop(value, failure()).catch(() => {}); }
    });
  };
  const complete = value => {
    const pending = value.pending;
    if (!pending?.result || !pending.stderr.equals(pending.expected)) return;
    clearTimer(pending.timer); value.pending = null; idle(value); pending.resolve(pending.result);
  };
  const assertEntry = entry => { if (unsafeDrain) throw unsafeDrain; if (entry.cancelled || entry.signal?.aborted) throw aborted(); if (closed) throw failure(); };
  const launch = async entry => {
    await Promise.all([...draining]); assertEntry(entry);
    if (session) { entry.worker = session; session.owner = entry; return session.ready; }
    const child = forkWorker(fileURLToPath(new URL('./voice/kokoro-worker.cjs', import.meta.url)), ['--persistent'],
      { silent: true, windowsHide: true, execArgv: [] });
    const value = { id: randomUUID(), child, owner: entry, dead: false, pending: null, idleTimer: null, exited: false, streamsClosed: false };
    session = value; entry.worker = value;
    const fail = () => { void stop(value, failure()).catch(() => {}); };
    child.stdout.on('data', () => { if (!value.dead) fail(); });
    child.stderr.on('data', bytes => {
      if (value.dead) return;
      const pending = value.pending;
      if (!pending) return fail();
      pending.stderr = Buffer.concat([pending.stderr, bytes]);
      if (pending.stderr.length > pending.expected.length || !pending.stderr.equals(pending.expected.subarray(0, pending.stderr.length))) return fail();
      complete(value);
    });
    child.on('message', message => {
      if (value.dead) return;
      const pending = value.pending;
      if (!pending || !message || message.sessionId !== value.id || message.id !== pending.id ||
          message.type !== (pending.type === 'init' ? 'ready' : 'result') || !message.diagnostics || message.diagnostics.ok !== true || pending.result) return fail();
      pending.result = message.diagnostics; complete(value);
    });
    child.on('error', fail);
    child.on('exit', () => { value.exited = true; value.drainReady?.(); if (!value.dead) fail(); });
    child.on('close', () => { value.streamsClosed = true; value.drainReady?.(); if (!value.dead) fail(); });
    value.ready = rpc(value, 'init', options).then(diagnostics => {
      if (!/^[a-f0-9]{64}$/.test(diagnostics.manifestSha256 ?? '') || !Number.isFinite(diagnostics.setupMs) || diagnostics.setupMs < 0) throw failure();
      value.diagnostics = diagnostics; return value;
    });
    return value.ready;
  };
  const checked = async entry => {
    const value = await launch(entry); assertEntry(entry);
    try {
      if (digest(await readFile(options.manifestPath)) !== value.diagnostics.manifestSha256) throw failure();
      assertEntry(entry); return value;
    } catch (error) { await stop(value, error); throw error; }
  };
  const enqueue = (kind, request, { signal } = {}) => {
    const expectedEpoch = epoch, entry = { kind, requestId: request?.requestId, signal, cancelled: false, worker: null };
    let rejectCancellation;
    const cancellation = new Promise((_, reject) => { rejectCancellation = reject; }); cancellation.catch(() => {});
    entry.abort = () => {
      if (entry.cancelled) return;
      entry.cancelled = true;
      const owned = entry.worker?.owner === entry ? entry.worker : null;
      const stopped = owned ? stop(owned, aborted()) : Promise.resolve();
      stopped.then(() => rejectCancellation(aborted()), rejectCancellation);
    };
    signal?.addEventListener('abort', entry.abort, { once: true });
    if (signal?.aborted) entry.abort();
    const result = serial.then(async () => {
      assertEntry(entry);
      if (epoch !== expectedEpoch) throw lastFailure ?? failure();
      const cold = !session, value = await checked(entry); assertEntry(entry);
      if (kind === 'prepare') return value.diagnostics;
      if (entry.requestId) {
        requestOwners.set(entry.requestId, value);
        if (requestOwners.size > 16) requestOwners.delete(requestOwners.keys().next().value);
      }
      const diagnostics = await rpc(value, 'render', { request }); assertEntry(entry);
      if (digest(await readFile(options.manifestPath)) !== value.diagnostics.manifestSha256) throw failure();
      assertEntry(entry);
      return { ...diagnostics, setupMs: cold ? value.diagnostics.setupMs : 0,
        startupSetupMs: value.diagnostics.setupMs, release: value.diagnostics.release,
        modelSha256: value.diagnostics.modelSha256, manifestSha256: value.diagnostics.manifestSha256 };
    }).catch(async error => {
      if (entry.worker?.owner === entry && !entry.worker.dead) await stop(entry.worker, error);
      else if (entry.worker?.stopping) await entry.worker.stopping;
      if (epoch === expectedEpoch && error.name !== 'AbortError') { epoch++; lastFailure = error; }
      throw error;
    }).finally(() => { signal?.removeEventListener('abort', entry.abort); if (entry.worker?.owner === entry) entry.worker.owner = null; });
    serial = result.catch(() => {});
    return Promise.race([result, cancellation]).finally(() => signal?.removeEventListener('abort', entry.abort));
  };
  return {
    prepare(options) { return enqueue('prepare', null, options); },
    render(request, options) { return enqueue('render', request, options); },
    async abort(error, requestId) {
      const value = requestOwners.get(requestId);
      if (value && !value.dead && session === value && (!value.owner || value.owner.requestId === requestId)) await stop(value, error);
    },
    async close() { closed = true; epoch++; if (session) await stop(session); await serial; await Promise.all([...draining]); if (unsafeDrain) throw unsafeDrain; },
  };
}
