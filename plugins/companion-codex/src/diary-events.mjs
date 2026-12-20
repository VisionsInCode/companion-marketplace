import { createHash } from 'node:crypto';
import { lstat, open, realpath } from 'node:fs/promises';
import { setImmediate as yieldToHost } from 'node:timers/promises';
import { normalizeTranscriptPath } from './chat-binding.mjs';
import { UUID } from './contract.mjs';
import { codexDiaryHome, discoverDiaryRollouts } from './diary-codex.mjs';

const POLL_MS = 3000, DISCOVERY_MS = 15000;
const CAPACITY_ERROR = 'The local diary reached its storage limit.';
const MAX_REQUESTS = 8192, MAX_EVENTS = 1024, MAX_TURN_MS = 366 * 24 * 60 * 60 * 1000;
const CHUNK_BYTES = 64 * 1024, MAX_LINE_BYTES = 16 * 1024 * 1024, MAX_SCAN_BYTES = 32 * 1024 * 1024;
const TOP_LEVEL = new Set(['vscode', 'appServer', 'cli', 'exec']);
const TOOL_CALLS = new Set(['function_call', 'custom_tool_call', 'web_search_call', 'image_generation_call', 'local_shell_call', 'computer_call']);
const TERMINALS = new Set(['task_complete', 'turn_aborted', 'task_aborted', 'task_failed', 'turn_failed']);
const DIARY_EVENTS = new Set(['task_started', 'token_count', ...TERMINALS]);
const OPAQUE = /^[a-zA-Z0-9_-]{1,250}$/;
const MODEL = /^[A-Za-z0-9][A-Za-z0-9._:/+@-]{0,127}$/;
const AGENT_PATH = /^\/root(?:\/[a-z0-9_]{1,60}){1,16}$/;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const uuid = value => typeof value === 'string' && UUID.test(value);
const uint = value => Number.isSafeInteger(value) && value >= 0;
const samePath = (a, b) => process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
const identity = info => `${info.dev}:${info.ino}:${info.birthtimeMs}`;
const parse = bytes => JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));

function projectRow(bytes) {
  // Current records begin with these type fields. Skip ordinary messages,
  // reasoning, tool outputs and other bodies without decoding them. Unknown
  // field order can still be checked by the reducer's structural validation.
  const prefix = bytes.toString('ascii', 0, 512);
  const kind = /^\s*\{\s*"timestamp"\s*:\s*"[^"]{1,40}"\s*,\s*(?:"ordinal"\s*:\s*\d+\s*,\s*)?"type"\s*:\s*"([^"]+)"/.exec(prefix)?.[1];
  if (kind && !['turn_context', 'token_usage_record', 'event_msg', 'response_item'].includes(kind)) return;
  const subtype = /"payload"\s*:\s*\{\s*"type"\s*:\s*"([^"]+)"/.exec(prefix)?.[1];
  if (subtype && (kind === 'event_msg' && !DIARY_EVENTS.has(subtype) || kind === 'response_item' && !TOOL_CALLS.has(subtype))) return;
  return parse(bytes);
}

function classifyHeader(row, id) {
  const p = row?.payload;
  if (row?.type !== 'session_meta' || !uuid(p?.id) || p.id.toLowerCase() !== id) return;
  if (TOP_LEVEL.has(p.source) && p.parent_thread_id == null && (p.agent_path == null || p.agent_path === '/root')) {
    return { kind: 'root' };
  }
  const child = p.source?.subagent?.thread_spawn;
  if (!child && typeof p.source?.subagent?.other === 'string' && p.agent_path == null &&
      uuid(p.parent_thread_id) && p.parent_thread_id.toLowerCase() !== id) {
    return { kind: 'helper' };
  }
  if (!uuid(child?.parent_thread_id) || child.parent_thread_id.toLowerCase() === id ||
      p.parent_thread_id != null && (!uuid(p.parent_thread_id) || p.parent_thread_id.toLowerCase() !== child.parent_thread_id.toLowerCase())) return;
  if (child.agent_path != null && (typeof child.agent_path !== 'string' || !AGENT_PATH.test(child.agent_path)) ||
      p.agent_path != null && p.agent_path !== child.agent_path) return;
  return { kind: 'helper' };
}

const usage = value => {
  if (!object(value)) return;
  const { input_tokens, output_tokens, cached_input_tokens = 0, cache_write_input_tokens = 0 } = value;
  if ([input_tokens, output_tokens, cached_input_tokens, cache_write_input_tokens].every(uint) &&
      Number.isSafeInteger(input_tokens + output_tokens)) return [input_tokens, output_tokens, cached_input_tokens, cache_write_input_tokens];
};

function modelForRequest(context, rootTurnId) {
  if (!context || (context.rootTurnId !== undefined && rootTurnId !== undefined && context.rootTurnId !== rootTurnId)) {
    return { model: 'unknown' };
  }
  return { model: context.model, contextAt: context.at };
}

function appendClassic(watch, target, turn, payload, at) {
  const total = usage(payload.info?.total_token_usage), last = usage(payload.info?.last_token_usage);
  if (!total || !last || last[0] + last[1] === 0 || !total.every((value, i) => value >= last[i])) return;
  const previous = watch.classicTotal;
  if (previous && total.every((value, i) => value === previous[i])) return;
  if (previous && total.some((value, i) => value < previous[i])) return;
  watch.classicTotal = total;
  // Older logs provide no response ID. Require the reported last step to match
  // a cumulative progression where the preceding snapshot was available.
  if (previous && !total.every((value, i) => value - previous[i] === last[i])) return;
  if (turn.classicRequests >= MAX_REQUESTS) return;
  turn.classicRequests++;
  const rootTurnId = payload.root_turn_id ?? turn.root;
  turn.classic.push({ kind: 'request', id: `classic_${target.id}_${total.join('_')}`, at,
    turnId: turn.id, rootTurnId, ...modelForRequest(turn.modelContext, rootTurnId),
    inputTokens: last[0], outputTokens: last[1] });
}

function finishRequests(watch) {
  if (watch.turn && !watch.turn.native) watch.events.push(...watch.turn.classic);
}

function appendRow(watch, target, row, end) {
  const p = row?.payload;
  if (!object(p) || typeof row.type !== 'string' || row.type === 'session_meta') return;
  if ([row.thread_id, p.thread_id].some(value => value !== undefined && (!uuid(value) || value.toLowerCase() !== target.id))) return;
  const at = typeof row.timestamp === 'string' && row.timestamp.length <= 40 ? Date.parse(row.timestamp) : NaN;
  if (!uint(at) || new Date(at).getFullYear() > 9999) return;
  const validRoot = p.root_turn_id === undefined || uuid(p.root_turn_id) &&
    (target.kind !== 'root' || p.turn_id === undefined || p.root_turn_id === p.turn_id);
  if (row.type === 'event_msg' && p.type === 'task_started') {
    if (!uuid(p.turn_id) || !validRoot) return;
    finishRequests(watch);
    watch.commit = watch.cursor;
    watch.turn = { id: p.turn_id, root: p.root_turn_id, at, usedTool: false,
      modelContext: null, native: false, responses: new Set(),
      classic: [], classicRequests: 0, classicContexts: 0 };
    return;
  }
  const turn = watch.turn;
  if (row.type === 'turn_context') {
    if (!uuid(p.turn_id) || !validRoot) return;
    const current = p.turn_id === turn?.id;
    if (current && p.root_turn_id !== undefined && turn.root !== undefined && p.root_turn_id !== turn.root) return;
    const named = typeof p.model === 'string' && p.model !== 'unknown' && MODEL.test(p.model);
    const context = named ? { kind: 'model_context', id: p.turn_id, at, model: p.model,
      rootTurnId: p.root_turn_id ?? (current ? turn.root : undefined) } : null;
    if (current) turn.modelContext = context;
    if (context) {
      watch.events.push(context);
      // Classic reports are written at the turn boundary, after the collector
      // may have already submitted the context for this turn.
      if (current && !turn.native && turn.classicRequests && turn.classicContexts < MAX_REQUESTS) {
        turn.classic.push(context);
        turn.classicContexts++;
      }
    }
    return;
  }
  if (!turn) return;
  const matchingIds = validRoot && (p.turn_id === undefined || p.turn_id === turn.id) &&
    (p.root_turn_id === undefined || turn.root === undefined || p.root_turn_id === turn.root);
  if (!matchingIds) return;
  if (row.type === 'token_usage_record' && p.turn_id === turn.id && uuid(p.thread_id) &&
      typeof p.response_id === 'string' && OPAQUE.test(p.response_id) && !turn.responses.has(p.response_id) &&
      turn.responses.size < MAX_REQUESTS) {
    const counts = usage(p.usage);
    if (counts) {
      turn.native = true;
      turn.responses.add(p.response_id);
      const rootTurnId = p.root_turn_id ?? turn.root;
      watch.events.push({ kind: 'request', id: p.response_id, at, turnId: turn.id,
        rootTurnId, ...modelForRequest(turn.modelContext, rootTurnId), inputTokens: counts[0], outputTokens: counts[1] });
    }
  } else if (row.type === 'event_msg' && p.type === 'token_count') {
    appendClassic(watch, target, turn, p, at);
  } else if (row.type === 'response_item' && TOOL_CALLS.has(p.type)) {
    const metadataTurn = p.internal_chat_message_metadata_passthrough?.turn_id;
    if (metadataTurn === undefined || metadataTurn === turn.id) turn.usedTool = true;
  } else if (row.type === 'event_msg' && TERMINALS.has(p.type) && p.turn_id === turn.id) {
    finishRequests(watch);
    const successful = p.type === 'task_complete' && p.error == null && at >= turn.at;
    if (successful && at - turn.at <= MAX_TURN_MS) {
      watch.events.push({ kind: 'turn', id: turn.id, at, startedAt: turn.at, usedTool: turn.usedTool,
        activeMs: target.kind === 'root' ? at - turn.at : 0 });
      if (target.kind === 'helper') watch.events.push({ kind: 'helper', id: target.id, at });
    }
    watch.commit = end;
    watch.turn = null;
  }
}

async function readLines(file, start, stop, visit, discard = false) {
  let readAt = start, cursor = start, pieces = [], length = 0, oversized = discard;
  while (readAt < stop) {
    const buffer = Buffer.alloc(Math.min(CHUNK_BYTES, stop - readAt));
    const { bytesRead } = await file.read(buffer, 0, buffer.length, readAt);
    if (bytesRead !== buffer.length) throw new Error('Incomplete diary source snapshot.');
    let from = 0;
    for (;;) {
      const newline = buffer.indexOf(10, from), end = newline < 0 ? bytesRead : newline;
      const piece = buffer.subarray(from, end);
      length += piece.length;
      if (length > MAX_LINE_BYTES) { oversized = true; pieces = []; }
      if (!oversized && piece.length) pieces.push(piece);
      if (newline < 0) break;
      cursor = readAt + newline + 1;
      const line = oversized ? null : pieces.length === 1 ? pieces[0] : Buffer.concat(pieces, length);
      if (visit(line, cursor) === false) return { cursor, discard: false };
      pieces = []; length = 0; oversized = false; from = newline + 1;
    }
    readAt += bytesRead;
  }
  return oversized ? { cursor: readAt, discard: true } : { cursor, discard: false };
}

async function scan(target, store) {
  const path = target.transcript, before = await lstat(path);
  if (!before.isFile() || before.nlink !== 1 || !uint(before.size)) return;
  const fileIdentity = identity(before);
  const generation = createHash('sha256').update(fileIdentity).digest('hex');
  if (target.identity !== fileIdentity || target.observedSize > before.size)
    Object.assign(target, { kind: null, identity: null, unsupported: false, watch: null });
  target.observedSize = before.size;
  if (target.unsupported || target.watch?.cursor === before.size && target.watch.commit === target.watch.offset) return;
  const source = `codex:${target.id}`, checkpoint = await store.checkpoint(source);
  if (!checkpoint.enabled) return;
  const file = await open(path, 'r');
  try {
    const sampled = await file.stat();
    if (identity(sampled) !== fileIdentity || !uint(sampled.size) || !samePath(path, normalizeTranscriptPath(await realpath(path)))) return;
    const size = sampled.size;
    if (size < before.size) Object.assign(target, { kind: null, identity: null, unsupported: false, watch: null });
    target.observedSize = size;
    if (!target.identity) {
      let headerRead = false;
      const { cursor: end } = await readLines(file, 0, Math.min(size, MAX_LINE_BYTES + 1), bytes => {
        headerRead = true;
        try { Object.assign(target, classifyHeader(bytes && parse(bytes), target.id)); } catch {}
        return false;
      });
      if (!headerRead && size <= MAX_LINE_BYTES) return;
      target.identity = fileIdentity;
      target.headerEnd = end;
      target.unsupported = !target.kind;
      if (target.unsupported) return;
    }
    let reset = checkpoint.generation != null && checkpoint.generation !== generation;
    let offset = reset ? 0 : checkpoint.offset ?? 0;
    if (offset > size || offset !== 0 && offset < target.headerEnd) reset = true;
    if (!reset && offset !== 0 && target.watch?.offset !== offset) {
      const terminal = Buffer.alloc(1);
      if ((await file.read(terminal, 0, 1, offset - 1)).bytesRead !== 1 || terminal[0] !== 10) reset = true;
    }
    if (reset) offset = 0;
    if (reset || !target.watch || target.watch.cursor > size || target.watch.offset !== offset || target.watch.epoch !== checkpoint.epoch ||
        target.watch.revision !== checkpoint.revision) {
      target.watch = { cursor: offset || target.headerEnd, commit: offset || target.headerEnd, offset,
        epoch: checkpoint.epoch, revision: checkpoint.revision, turn: null, events: [], classicTotal: null, discard: false };
    }
    const state = target.watch;
    if (state.cursor > size) return;
    const startingCursor = state.cursor;
    const continuation = await readLines(file, state.cursor, Math.min(size, state.cursor + MAX_SCAN_BYTES), (bytes, end) => {
      if (bytes) {
        let row;
        try { row = projectRow(bytes); } catch {}
        if (row) appendRow(state, target, row, end);
      }
      state.cursor = end;
      if (!state.turn) state.commit = end;
      return state.events.length < MAX_EVENTS;
    }, state.discard);
    Object.assign(state, continuation);
    if (identity(await lstat(path)) !== fileIdentity || (await file.stat()).size < state.cursor) return;
    if (state.commit > offset || state.events.length || checkpoint.generation == null) {
      const accepted = await store.advance({ source, offset: checkpoint.offset, end: state.commit, events: state.events,
        epoch: checkpoint.epoch, revision: checkpoint.revision, expectedGeneration: checkpoint.generation, generation, reset });
      if (!accepted) { target.watch = null; return; }
      state.offset = state.commit;
      if (reset) state.revision++;
      state.events = [];
    }
    return state.cursor > startingCursor && state.cursor < size;
  } finally { await file.close(); }
}

export function createDiaryCollector({ store, home = codexDiaryHome(), discover = discoverDiaryRollouts, now = Date.now } = {}) {
  const targets = new Map();
  let interval, running = null, lastDiscovery = -Infinity, closed = false, error = null;

  async function poll() {
    // This reserved source key is used to read the preference only.
    if (!(await store.checkpoint('codex:preference')).enabled) return;
    const at = now();
    if (at - lastDiscovery >= DISCOVERY_MS) {
      const discovered = await discover(home);
      lastDiscovery = at;
      const present = new Set();
      for (const { id, transcript } of discovered) {
        present.add(id);
        if (targets.get(id)?.transcript !== transcript) targets.set(id, { id, transcript });
      }
      for (const id of targets.keys()) if (!present.has(id)) targets.delete(id);
    }
    let queue = [...targets.values()];
    while (queue.length) {
      const next = [];
      for (const target of queue) {
        try { if (await scan(target, store)) next.push(target); }
        catch (failure) {
          target.watch = null;
          if (failure?.code === 'DIARY_CAPACITY') {
            error = CAPACITY_ERROR;
            clearInterval(interval);
            return;
          }
        }
      }
      queue = next;
      if (queue.length) await yieldToHost();
    }
  }

  const tick = () => {
    if (!running && !closed && !error) running = poll().catch(() => {}).finally(() => { running = null; });
    return running ?? Promise.resolve();
  };
  return {
    tick,
    error: () => error,
    start() {
      if (interval || closed) return;
      interval = setInterval(() => { void tick(); }, POLL_MS);
      interval.unref();
      void tick();
    },
    async close() {
      clearInterval(interval);
      await tick();
      closed = true;
      targets.clear();
    },
  };
}
