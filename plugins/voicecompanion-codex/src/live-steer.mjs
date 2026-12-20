import { spawn } from 'node:child_process';
import { realpath } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { assertSendAllowed, executable, expectedModel, threadId, UUID } from './contract.mjs';

export const LIVE_STEER_UNAVAILABLE = 'Active-turn steering is unavailable. Continue in the bound Codex chat. Queueing waits for a later turn and is not a steering fallback.';

export class LiveSteerError extends Error {
  constructor(code, message, dispatchAttempted = false) {
    super(message); this.name = 'LiveSteerError'; this.code = code; this.dispatchAttempted = dispatchAttempted;
  }
}

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const uuid = value => typeof value === 'string' && UUID.test(value);
const error = (code, message = LIVE_STEER_UNAVAILABLE, attempted = false) => new LiveSteerError(code, message, attempted);
function transcriptPath(value) {
  if (typeof value !== 'string') return null;
  const path = /^\\\\\?\\UNC\\/i.test(value) ? `\\\\${value.slice(8)}` : /^\\\\\?\\[a-z]:\\/i.test(value) ? value.slice(4) : value;
  return isAbsolute(path) && path.toLowerCase().endsWith('.jsonl') ? path : null;
}

// Installed codex-cli 0.169.0-alpha.11.1 exposes turn/steer with a required
// expectedTurnId. Proxy attaches to the existing control socket; it never starts
// an app-server, resumes a thread, changes a model, or falls back to a queue.
// Construction is inert. Only explicit inspectActive() opens the proxy.
export function createLiveSteer(config, dependencies = {}) {
  if (!object(config) || !transcriptPath(config.transcript) || !isAbsolute(config.codex ?? ''))
    throw error('LIVE_STEER_BINDING', 'An explicit Codex executable, chat UUID, transcript and expected model are required.');
  const binding = Object.freeze({ codex: config.codex, threadId: threadId(config.threadId),
    transcript: config.transcript, expectedModel: expectedModel(config.expectedModel) });
  const start = dependencies.spawn ?? spawn, canonical = dependencies.realpath ?? realpath;
  const checkExecutable = dependencies.executable ?? executable;
  const authorizeDispatch = dependencies.authorizeDispatch ?? (invoke => invoke());
  const timeoutMs = dependencies.timeoutMs ?? 10000;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 10000) throw error('LIVE_STEER_CONFIG');
  let child = null, closed = false, busy = false, inspected = false, activePin = null, canonicalTranscript = null;
  let sequence = 0, buffer = Buffer.alloc(0), stderrBytes = 0;
  const pending = new Map(), aborts = new Map();

  function ensureOpen() { if (closed) throw error('LIVE_STEER_CLOSED', 'The steering session is closed. Start a new explicitly bound session.'); }
  function close(reason = error('LIVE_STEER_CLOSED', 'The steering session is closed.')) {
    if (closed) return;
    closed = true; activePin = null; buffer = Buffer.alloc(0);
    for (const [signal, listener] of aborts) signal.removeEventListener('abort', listener);
    aborts.clear();
    for (const entry of pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(error(reason.code, reason.message, entry.method === 'turn/steer'));
    }
    pending.clear();
    try { child?.stdin.destroy(); } catch {}
    try { child?.kill(); } catch {}
  }
  function attachAbort(signal) {
    if (signal === undefined) return;
    if (!signal || typeof signal.addEventListener !== 'function' || typeof signal.removeEventListener !== 'function')
      throw error('LIVE_STEER_CONFIG');
    if (signal.aborted) {
      close(error('LIVE_STEER_ABORTED', 'The steering session was stopped.'));
      throw error('LIVE_STEER_ABORTED', 'The steering session was stopped.');
    }
    if (!aborts.has(signal)) {
      const listener = () => close(error('LIVE_STEER_ABORTED', 'The steering session was stopped.'));
      aborts.set(signal, listener); signal.addEventListener('abort', listener, { once: true });
    }
  }
  function send(message) {
    ensureOpen();
    try { child.stdin.write(`${JSON.stringify(message)}\n`); }
    catch { close(error('LIVE_STEER_UNCONFIRMED', 'The native connection failed. Delivery is unconfirmed; do not repeat automatically.')); }
  }
  function request(method, params) {
    ensureOpen();
    return new Promise((resolve, reject) => {
      const id = ++sequence;
      const timer = setTimeout(() => close(error('LIVE_STEER_UNCONFIRMED',
        'The native request timed out. Delivery is unconfirmed; do not repeat automatically.')), timeoutMs);
      pending.set(id, { method, resolve, reject, timer });
      send({ id, method, params });
    });
  }
  function receive(bytes) {
    if (closed) return;
    buffer = Buffer.concat([buffer, bytes]);
    for (;;) {
      const end = buffer.indexOf(10);
      if (end < 0) { if (buffer.length > 2 * 1024 * 1024) close(error('LIVE_STEER_PROTOCOL')); return; }
      if (end > 2 * 1024 * 1024) { close(error('LIVE_STEER_PROTOCOL')); return; }
      const line = buffer.subarray(0, end); buffer = buffer.subarray(end + 1);
      let message;
      try { message = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(line)); }
      catch { close(error('LIVE_STEER_PROTOCOL')); return; }
      if (!object(message)) { close(error('LIVE_STEER_PROTOCOL')); return; }
      // Notifications are neither retained nor forwarded to Live. In particular,
      // assistant text and tool output never become delegation receipts.
      if (!Object.hasOwn(message, 'id')) {
        if (typeof message.method !== 'string') { close(error('LIVE_STEER_PROTOCOL')); return; }
        continue;
      }
      const entry = pending.get(message.id);
      if (!entry || Object.hasOwn(message, 'method') || Object.hasOwn(message, 'error') === Object.hasOwn(message, 'result')) {
        close(error('LIVE_STEER_PROTOCOL')); return;
      }
      pending.delete(message.id); clearTimeout(entry.timer);
      if (Object.hasOwn(message, 'error')) {
        // Never expose raw service errors or any embedded chat content.
        const unsupported = message.error?.code === -32601;
        const failure = error(unsupported ? 'LIVE_STEER_UNSUPPORTED' : 'LIVE_STEER_REFUSED',
          unsupported ? LIVE_STEER_UNAVAILABLE : 'Codex refused the native request. Nothing was retried.', entry.method === 'turn/steer');
        entry.reject(failure); close(failure); return;
      }
      entry.resolve(message.result);
    }
  }
  async function connect() {
    await checkExecutable(binding.codex); ensureOpen();
    canonicalTranscript = await canonical(transcriptPath(binding.transcript)); ensureOpen();
    try {
      child = start(binding.codex, ['app-server', 'proxy'], { windowsHide: true, shell: false, stdio: ['pipe', 'pipe', 'pipe'] });
      child.on('error', () => close(error('LIVE_STEER_UNAVAILABLE')));
      child.on('close', () => close(error('LIVE_STEER_UNCONFIRMED', 'The native connection closed. Delivery is unconfirmed; do not repeat automatically.')));
      child.stdin.on('error', () => close(error('LIVE_STEER_UNCONFIRMED')));
      child.stdout.on('error', () => close(error('LIVE_STEER_PROTOCOL')));
      child.stderr.on('error', () => close(error('LIVE_STEER_PROTOCOL')));
      child.stdout.on('data', receive);
      child.stderr.on('data', bytes => { stderrBytes += bytes.length; if (stderrBytes > 65536) close(error('LIVE_STEER_PROTOCOL')); });
    } catch { close(error('LIVE_STEER_UNAVAILABLE')); throw error('LIVE_STEER_UNAVAILABLE'); }
    const initialized = await request('initialize', { clientInfo: { name: 'voicecompanion-codex-live-steer', title: null, version: '0.1.0' },
      capabilities: { experimentalApi: true, requestAttestation: false } });
    if (!object(initialized) || typeof initialized.userAgent !== 'string') throw error('LIVE_STEER_PROTOCOL');
    send({ method: 'initialized', params: {} }); ensureOpen();
  }
  async function readActive() {
    const response = await request('thread/read', { threadId: binding.threadId, includeTurns: false });
    const thread = response?.thread;
    if (!object(thread) || !uuid(thread.id) || thread.id.toLowerCase() !== binding.threadId ||
        thread.model !== binding.expectedModel || !transcriptPath(thread.path) ||
        await canonical(transcriptPath(thread.path)) !== canonicalTranscript)
      throw error('LIVE_STEER_BINDING', 'The native chat, transcript or model does not match the explicit binding. Nothing was steered.');
    ensureOpen();
    if (thread.canAcceptDirectInput !== true || thread.status?.type !== 'active')
      throw error('LIVE_STEER_NO_ACTIVE_TURN', 'The bound Codex chat has no verified steerable active turn. Start a task in that chat, then explicitly start Live again.');
    const turns = await request('thread/turns/list', { threadId: binding.threadId, limit: 1, sortDirection: 'desc', itemsView: 'summary' });
    if (!Array.isArray(turns?.data) || turns.data.length !== 1 || !uuid(turns.data[0]?.id) || turns.data[0].status !== 'inProgress')
      throw error('LIVE_STEER_NO_ACTIVE_TURN', 'The active Codex turn could not be verified. Nothing was steered.');
    return turns.data[0].id;
  }
  async function inspectActive({ signal } = {}) {
    ensureOpen();
    if (busy || inspected) throw error('LIVE_STEER_BUSY', 'This session already captured its active turn. Start a new session to bind another turn.');
    busy = true; inspected = true;
    try {
      attachAbort(signal); await connect(); const turnId = await readActive(); ensureOpen();
      activePin = Object.freeze({ threadId: binding.threadId, turnId, transcript: binding.transcript, expectedModel: binding.expectedModel });
      return activePin;
    } catch (failure) {
      const safe = failure instanceof LiveSteerError ? failure : error('LIVE_STEER_UNAVAILABLE'); close(safe); throw safe;
    } finally { busy = false; }
  }
  async function steer({ pin, text, signal } = {}) {
    ensureOpen();
    if (!pin || pin !== activePin) throw error('LIVE_STEER_PIN', 'Steering requires this session\'s verified active-turn pin.');
    if (busy) throw error('LIVE_STEER_BUSY', 'A native request is already pending. Nothing else was sent.');
    assertSendAllowed(binding.threadId);
    if (typeof text !== 'string' || !text.trim() || text.includes('\0') || /[\uD800-\uDFFF]/u.test(text) || Buffer.byteLength(text, 'utf8') > 65536)
      throw error('LIVE_STEER_INPUT', 'Steering requires nonempty valid Unicode text of at most 64 KiB.');
    busy = true; let dispatchAttempted = false;
    try {
      attachAbort(signal);
      if (await readActive() !== pin.turnId) throw error('LIVE_STEER_TURN_CHANGED', 'The active Codex turn changed. Nothing was steered; start a new explicit session.');
      let pendingReply;
      await authorizeDispatch(() => {
        ensureOpen(); dispatchAttempted = true;
        pendingReply = request('turn/steer', { threadId: binding.threadId, expectedTurnId: pin.turnId,
          input: [{ type: 'text', text, text_elements: [] }] });
        pendingReply.catch(() => {});
      });
      const result = await pendingReply;
      ensureOpen();
      if (!object(result) || result.turnId !== pin.turnId) throw error('LIVE_STEER_UNCONFIRMED',
        'Codex did not confirm the pinned turn. Delivery is unconfirmed; do not repeat automatically.', true);
      return Object.freeze({ status: 'accepted', confirmed: true, threadId: binding.threadId, turnId: pin.turnId });
    } catch (failure) {
      const safe = failure instanceof LiveSteerError ? failure : error('LIVE_STEER_UNCONFIRMED', LIVE_STEER_UNAVAILABLE, dispatchAttempted);
      safe.dispatchAttempted ||= dispatchAttempted; close(safe); throw safe;
    } finally { busy = false; }
  }
  return Object.freeze({ inspectActive, steer, close: () => close(), get connected() { return Boolean(child) && !closed; } });
}
