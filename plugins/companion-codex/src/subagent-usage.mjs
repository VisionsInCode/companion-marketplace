import { lstat, open, realpath } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, parse, relative, resolve, sep } from 'node:path';
import { MODEL, UUID } from './contract.mjs';

const MAX_BYTES = 64 * 1024 * 1024, MAX_LINE_BYTES = 8 * 1024 * 1024, MAX_LINES = 100000, CHUNK_BYTES = 64 * 1024;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const uuid = value => typeof value === 'string' && value.length === 36 && UUID.test(value);
const agentPath = value => typeof value === 'string' && /^\/root(?:\/[a-z0-9_]{1,60}){1,3}$/.test(value);
const reasoningEfforts = new Set(['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra']);
const turnStarts = new Set(['task_started', 'turn_started']);
const turnEnds = new Set(['task_complete', 'turn_aborted', 'task_aborted', 'task_failed', 'turn_failed']);
const samePath = (a, b) => process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
const identity = info => [info.dev, info.ino, info.birthtimeMs, info.ctimeMs, info.mtimeMs, info.size, info.nlink].join(':');
const refuse = () => { throw new Error('Helper usage unavailable.'); };

function localPath(value) {
  if (typeof value !== 'string' || value.length > 32767 || /[\p{Cc}\p{Cf}\p{Cs}]/u.test(value)) refuse();
  const path = process.platform === 'win32' && value.startsWith('\\\\?\\') ? value.slice(4) : value;
  if (!isAbsolute(path) || path.startsWith('\\\\') || path.startsWith('//') || !path.toLowerCase().endsWith('.jsonl')) refuse();
  const parts = path.slice(parse(path).root.length).split(/[\\/]/);
  if (parts.some(part => !part || part === '.' || part === '..' || /[:. ]$/.test(part) || part.includes(':'))) refuse();
  return resolve(path);
}

function sessionsRoot(path) {
  const root = dirname(dirname(dirname(dirname(path)))), parts = relative(root, path).split(sep);
  if (basename(root).toLowerCase() !== 'sessions' || parts.length !== 4 ||
      !/^\d{4}$/.test(parts[0]) || !/^(?:0[1-9]|1[0-2])$/.test(parts[1]) || !/^(?:0[1-9]|[12]\d|3[01])$/.test(parts[2])) refuse();
  const date = new Date(`${parts[0]}-${parts[1]}-${parts[2]}T12:00:00Z`);
  if (!Number.isFinite(+date) || date.getUTCFullYear() !== Number(parts[0]) || date.getUTCMonth() + 1 !== Number(parts[1]) || date.getUTCDate() !== Number(parts[2])) refuse();
  return root;
}

async function canonicalFile(path) {
  if (!samePath(localPath(await realpath(path)), path)) refuse();
  const root = parse(path).root, parts = relative(root, path).split(sep);
  let current = root, info;
  for (let index = 0; index < parts.length; index++) {
    current = join(current, parts[index]); info = await lstat(current);
    if (info.isSymbolicLink() || (index < parts.length - 1 ? !info.isDirectory() : !info.isFile() || info.nlink !== 1)) refuse();
  }
  return info;
}

function validHeader(value, target) {
  if (!object(value) || !uuid(value.id) || value.id.toLowerCase() !== target.threadId.toLowerCase()) refuse();
  const parent = field => { if (field !== undefined && field !== null && (!uuid(field) || field.toLowerCase() !== target.parentThreadId.toLowerCase())) refuse(); };
  const path = field => { if (field !== undefined && field !== null && field !== target.agentPath) refuse(); };
  parent(value.parent_thread_id); path(value.agent_path);
  if (object(value.source)) {
    // Rollout SessionSource uses lowercase `subagent`, unlike the app-server
    // wire shape. Do not accept arbitrary alternative identity containers.
    if (Object.keys(value.source).length !== 1 || !object(value.source.subagent) ||
        Object.keys(value.source.subagent).length !== 1 || !object(value.source.subagent.thread_spawn)) refuse();
    const spawn = value.source.subagent.thread_spawn;
    if (!uuid(spawn.parent_thread_id) || !Number.isSafeInteger(spawn.depth)) refuse();
    parent(spawn.parent_thread_id); path(spawn.agent_path);
    if (spawn.depth !== undefined && (!Number.isSafeInteger(spawn.depth) || spawn.depth !== target.agentPath.split('/').length - 2)) refuse();
  } else if (value.source !== undefined && value.source !== null && typeof value.source !== 'string') refuse();
}

function counters(info) {
  if (!object(info)) refuse();
  const result = {};
  for (const [section, field, output] of [['total_token_usage', 'total_tokens', 'totalTokens'],
    ['last_token_usage', 'input_tokens', 'lastInputTokens'], ['last_token_usage', 'output_tokens', 'lastOutputTokens']]) {
    if (info[section] === undefined || info[section] === null) continue;
    if (!object(info[section])) refuse();
    const value = info[section][field];
    if (value === undefined) continue;
    if (!Number.isSafeInteger(value) || value < 0) refuse();
    result[output] = value;
  }
  return result;
}

export function helperExecutionMetadata(value) {
  if (!uuid(value?.modelTurnId)) return {};
  const { modelUsed, reasoningEffort, modelTurnStartedAt } = value;
  const model = typeof modelUsed === 'string' && MODEL.exec(modelUsed)?.[0] === modelUsed;
  const effort = reasoningEfforts.has(reasoningEffort);
  if (!model && !effort) return {};
  return { modelTurnId: value.modelTurnId.toLowerCase(), ...(model ? { modelUsed } : {}), ...(effort ? { reasoningEffort } : {}),
    ...(Number.isSafeInteger(modelTurnStartedAt) && modelTurnStartedAt >= 0 ? { modelTurnStartedAt } : {}),
    ...(value.singleRecordedTurn === true ? { singleRecordedTurn: true } : {}) };
}

function turnStartedAt(value) {
  if (typeof value !== 'string' || !value.endsWith('Z') || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/u.test(value)) return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 19) === value.slice(0, 19) ? timestamp : null;
}

// Called only after an explicit Details action resolves exact DB lineage.
// Never enumerate a directory, follow links, read another chat's body, retain
// text, or add token events together. A full bounded scan verifies metadata at
// the real tail. Oversized, changing, truncated or mixed-identity logs fail.
export async function readVerifiedHelperUsage(target, config) {
  let file;
  try {
    if (!object(target) || !uuid(target.threadId) || !uuid(target.parentThreadId) || !agentPath(target.agentPath) ||
        !uuid(config?.threadId) || target.threadId.toLowerCase() === target.parentThreadId.toLowerCase() ||
        target.threadId.toLowerCase() === config.threadId.toLowerCase()) return {};
    const bound = localPath(config.transcript), path = localPath(target.path);
    if (samePath(bound, path) || !samePath(sessionsRoot(bound), sessionsRoot(path))) return {};
    const boundInfo = await canonicalFile(bound), before = await canonicalFile(path);
    if (!Number.isSafeInteger(before.size) || before.size <= 0 || before.size > MAX_BYTES) return {};
    file = await open(path, 'r');
    if (identity(await file.stat()) !== identity(before)) return {};
    let offset = 0, partial = [], partialBytes = 0, lines = 0, sessions = 0, classic = {}, native = null;
    let execution = {}, latestStartedTurnId, latestStartedAt, onlyTurnId;
    const recordTurn = value => {
      const id = uuid(value) ? value.toLowerCase() : null;
      onlyTurnId = onlyTurnId === undefined || onlyTurnId === id ? id : null;
    };
    const consume = bytes => {
      if (++lines > MAX_LINES || bytes.length > MAX_LINE_BYTES) refuse();
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      if (!text.trim()) return;
      const row = JSON.parse(text);
      if (!object(row) || typeof row.type !== 'string' || !object(row.payload)) refuse();
      for (const id of [row.thread_id, row.payload.thread_id]) if (id !== undefined && (!uuid(id) || id.toLowerCase() !== target.threadId.toLowerCase())) refuse();
      if (row.type === 'session_meta') { if (++sessions !== 1) refuse(); validHeader(row.payload, target); return; }
      if (sessions !== 1) refuse();
      const started = row.type === 'event_msg' && turnStarts.has(row.payload.type);
      const ended = row.type === 'event_msg' && turnEnds.has(row.payload.type);
      if (Object.hasOwn(row, 'turn_id')) recordTurn(row.turn_id);
      if (started || ended || row.type === 'turn_context' || row.type === 'token_usage_record' || Object.hasOwn(row.payload, 'turn_id'))
        recordTurn(row.payload.turn_id);
      if (started) {
        const turnId = uuid(row.payload.turn_id) ? row.payload.turn_id.toLowerCase() : null;
        const timestamp = turnStartedAt(row.timestamp);
        latestStartedAt = latestStartedTurnId === turnId && latestStartedAt !== timestamp ? null : timestamp;
        latestStartedTurnId = turnId;
        execution = {};
      } else if (row.type === 'turn_context') {
        const { turn_id, model, effort } = row.payload;
        const contextId = uuid(turn_id) ? turn_id.toLowerCase() : null;
        execution = latestStartedTurnId === undefined || latestStartedTurnId === contextId
          ? helperExecutionMetadata({ modelTurnId: contextId, modelUsed: model, reasoningEffort: effort, modelTurnStartedAt: latestStartedAt }) : {};
      }
      if (row.type === 'token_usage_record') {
        // Verified desktop record: usage is the last request; turn_token_usage
        // is a separate aggregate. Only thread_token_usage is cumulative.
        if (!uuid(row.payload.thread_id) || !object(row.payload.usage) || !object(row.payload.thread_token_usage)) refuse();
        native = counters({ total_token_usage: row.payload.thread_token_usage, last_token_usage: row.payload.usage });
      } else if (row.type === 'event_msg' && row.payload.type === 'token_count' && row.payload.info !== undefined && row.payload.info !== null) classic = counters(row.payload.info);
    };
    while (offset < before.size) {
      const chunk = Buffer.alloc(Math.min(CHUNK_BYTES, before.size - offset));
      const { bytesRead } = await file.read(chunk, 0, chunk.length, offset);
      if (bytesRead !== chunk.length) refuse();
      offset += bytesRead; let start = 0;
      for (;;) {
        const newline = chunk.indexOf(10, start), end = newline < 0 ? chunk.length : newline;
        const piece = chunk.subarray(start, end);
        if ((partialBytes += piece.length) > MAX_LINE_BYTES) refuse();
        if (piece.length) partial.push(piece);
        if (newline < 0) break;
        consume(partial.length === 1 ? partial[0] : Buffer.concat(partial, partialBytes));
        partial = []; partialBytes = 0; start = newline + 1;
      }
    }
    if (partialBytes || sessions !== 1 || identity(await file.stat()) !== identity(before) ||
        identity(await canonicalFile(path)) !== identity(before) || identity(await canonicalFile(bound)) !== identity(boundInfo)) return {};
    // Native desktop records take precedence over duplicate/stale classic
    // events. Counters are absolute snapshots and are never added together.
    return { ...(native ?? classic), ...execution,
      ...(onlyTurnId && onlyTurnId === execution.modelTurnId ? { singleRecordedTurn: true } : {}) };
  } catch { return {}; }
  finally { await file?.close().catch(() => {}); }
}
