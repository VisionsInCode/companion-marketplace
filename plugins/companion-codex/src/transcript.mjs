import { open, readFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { isAbsolute } from 'node:path';
import { MODEL, threadId, promptFor } from './contract.mjs';

export const MAX_TRANSCRIPT_BYTES = 256 * 1024 * 1024;
const MAX_TRANSCRIPT_RECORD_BYTES = 64 * 1024 * 1024;
const TRANSCRIPT_CHUNK_BYTES = 1024 * 1024;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
export function parseRows(bytes) {
  const end = bytes.lastIndexOf(10) + 1;
  const complete = bytes.subarray(0, end);
  const rows = complete.toString('utf8').split('\n').filter(line => line.trim()).map(line => {
    try { return JSON.parse(line); } catch { throw new Error('Malformed complete transcript record; refusing to infer evidence.'); }
  });
  return { rows, bytes: end, sha256: hash(complete) };
}
export function validateSession(rows, thread) {
  const ids = rows.filter(row => row?.type === 'session_meta').map(row => row.payload?.id);
  if (ids.length !== 1 || typeof ids[0] !== 'string' || ids[0].toLowerCase() !== threadId(thread)) {
    throw new Error('Transcript session_meta does not uniquely match the requested thread UUID.');
  }
}
function validatePath(path) {
  if (!isAbsolute(path ?? '') || !path.toLowerCase().endsWith('.jsonl')) throw new Error('transcript must be an exact absolute JSONL file path.');
}

export async function readTranscript(path) {
  validatePath(path);
  const info = await stat(path);
  if (!info.isFile() || info.size > MAX_TRANSCRIPT_BYTES) throw new Error('Transcript must be a regular file at most 256 MiB.');
  return readFile(path);
}

const changed = () => new Error('Transcript changed or was truncated during inspection; evidence is unavailable.');
const prefixChanged = () => new Error('Transcript baseline changed or was truncated; exchange evidence is unavailable.');
const sameFile = (left, right) => right.isFile() && left.dev === right.dev && left.ino === right.ino;
const sameVersion = (left, right) => left.size === right.size && left.mtimeNs === right.mtimeNs && left.ctimeNs === right.ctimeNs;

async function readRange(handle, size, visit) {
  const block = Buffer.allocUnsafe(Math.min(TRANSCRIPT_CHUNK_BYTES, size));
  for (let offset = 0; offset < size;) {
    const { bytesRead } = await handle.read(block, 0, Math.min(block.length, size - offset), offset);
    if (!bytesRead) throw changed();
    visit(block.subarray(0, bytesRead), offset);
    offset += bytesRead;
  }
}

async function currentVersion(handle, path, captured) {
  const held = await handle.stat({ bigint: true });
  const named = await stat(path, { bigint: true }).catch(() => { throw changed(); });
  if (!sameFile(captured, held) || !sameFile(held, named) || named.size < held.size ||
      (named.size === held.size && !sameVersion(named, held))) throw changed();
  return named;
}

// Consume one complete record at a time. Chunk slices only survive a read when
// a JSON line spans chunks. Blank JSON whitespace is part of the hash.
function recordReader(onRow) {
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  let parts = [], retained = 0, start = 0, oversized = false;
  const blank = part => part.every(byte => byte === 32 || byte === 9 || byte === 13);
  return (part, end, complete) => {
    if (!oversized && (retained || !blank(part))) {
      if (end - start - Number(complete) > MAX_TRANSCRIPT_RECORD_BYTES) {
        parts = [];
        retained = 0;
        oversized = true;
      } else if (!complete) {
        parts.push(Buffer.from(part));
        retained += part.length;
      } else {
        const line = retained ? Buffer.concat([...parts, part], retained + part.length) : part;
        let text;
        try { text = decoder.decode(line); }
        catch { throw new Error('Transcript contains invalid UTF-8; evidence is unavailable.'); }
        if (text.trim()) {
          let row;
          try { row = JSON.parse(text); }
          catch { throw new Error('Malformed complete transcript record; refusing to infer evidence.'); }
          onRow(row, { start, end });
        }
      }
    }
    if (complete) {
      if (oversized) throw new Error('Transcript record exceeds 64 MiB; evidence is unavailable.');
      parts = [];
      retained = 0;
      start = end;
    }
  };
}

// Rows are delivered synchronously. Callers must only use their results after
// the scan succeeds. A partial trailing line is excluded from rows and digest.
export async function scanTranscript(path, { baseline, allowAppend = true, onRow = () => {} } = {}) {
  validatePath(path);
  const named = await stat(path, { bigint: true });
  if (!named.isFile()) throw new Error('Transcript must be a regular file.');
  const handle = await open(path, 'r');
  try {
    const captured = await handle.stat({ bigint: true });
    if (!sameFile(named, captured) || captured.size > BigInt(Number.MAX_SAFE_INTEGER)) throw changed();
    const size = Number(captured.size);
    const digest = createHash('sha256');
    if (baseline && (!Number.isSafeInteger(baseline.bytes) || baseline.bytes < 0 || baseline.bytes > size ||
        (baseline.bytes === 0 && baseline.sha256 !== digest.copy().digest('hex')))) throw prefixChanged();

    let bytes = 0, completeDigest = digest.copy();
    const readRecord = recordReader(onRow);
    await readRange(handle, size, (chunk, offset) => {
      if (baseline && baseline.bytes > offset && baseline.bytes <= offset + chunk.length) {
        const cut = baseline.bytes - offset;
        if (chunk[cut - 1] !== 10 || digest.copy().update(chunk.subarray(0, cut)).digest('hex') !== baseline.sha256) {
          throw prefixChanged();
        }
      }
      const complete = chunk.lastIndexOf(10) + 1;
      if (complete) {
        digest.update(chunk.subarray(0, complete));
        completeDigest = digest.copy();
        bytes = offset + complete;
      }
      digest.update(chunk.subarray(complete));
      let start = 0;
      for (let newline = chunk.indexOf(10); newline !== -1; newline = chunk.indexOf(10, start)) {
        readRecord(chunk.subarray(start, newline), offset + newline + 1, true);
        start = newline + 1;
      }
      if (start < chunk.length) readRecord(chunk.subarray(start), offset + chunk.length, false);
    });

    const after = await currentVersion(handle, path, captured);
    if (!sameVersion(captured, after)) {
      if (!allowAppend || after.size <= captured.size) throw changed();
      // Growth alone cannot prove an append. Confirm the same fixed prefix on
      // the pinned handle before publishing evidence, ignoring later bytes.
      const again = createHash('sha256');
      await readRange(handle, size, chunk => again.update(chunk));
      const verified = await currentVersion(handle, path, captured);
      if (again.digest('hex') !== digest.digest('hex') || verified.size < after.size ||
          (verified.size === after.size && !sameVersion(after, verified))) throw changed();
    }
    return { bytes, sha256: completeDigest.digest('hex'), size };
  } finally {
    await handle.close();
  }
}
export async function baselineFor(path, thread, expected) {
  const snapshot = parseRows(await readTranscript(path));
  validateSession(snapshot.rows, thread);
  const prior = snapshot.rows.filter(row => row?.type === 'turn_context').at(-1)?.payload?.model;
  if (typeof prior !== 'string' || !MODEL.test(prior)) throw new Error('Prior transcript model is unknown; refusing to send.');
  if (prior !== expected) throw new Error('Prior transcript model differs from expected-model; refusing to send.');
  return { bytes: snapshot.bytes, sha256: snapshot.sha256, priorContextModel: prior };
}
function message(row, role, type) {
  const payload = row?.type === 'response_item' ? row.payload : null;
  if (payload?.type !== 'message' || payload.role !== role || !Array.isArray(payload.content)) return null;
  if (payload.content.some(item => item?.type !== type || typeof item.text !== 'string')) return null;
  return { text: payload.content.map(item => item.text).join(''), phase: payload.phase ?? null };
}
function acknowledges(text, nonce) {
  // A quoted prompt or code sample is not an acknowledgement. Retain the original text separately.
  if (text.includes('VoiceCompanion-Codex transport diagnostic') || text.includes('Please acknowledge')) return false;
  let fenced = false;
  return text.split(/\r?\n/).some(line => {
    if (/^\s*(```|~~~)/.test(line)) { fenced = !fenced; return false; }
    if (fenced || /^\s*[>"']/.test(line)) return false;
    const escaped = nonce.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`^\\s*(?:I\\s+)?(?:acknowledged?|ack|received|confirmed)\\b[^\\n]*\\b${escaped}\\b`, 'i').test(line);
  });
}
export function inspectRows(rows, attempt) {
  let activeTurn = null;
  let contexts = [];
  let marker = null;
  let count = 0;
  let reply = null;
  let execution = { status: 'unavailable', model: null, turnId: null };
  for (const row of rows) {
    if (row?.type === 'event_msg' && row.payload?.type === 'task_started' && typeof row.payload.turn_id === 'string') {
      const turn = row.payload.turn_id;
      if (activeTurn !== turn) contexts = [];
      activeTurn = turn;
      if (marker && marker.open) {
        if (marker.turnId && marker.turnId !== turn) marker.open = false;
        else marker.turnId = turn;
      }
    }
    if (row?.type === 'turn_context') {
      const { turn_id: turn, model } = row.payload ?? {};
      if (marker?.open && marker.turnId && typeof turn === 'string' && marker.turnId !== turn) marker.open = false;
      if (marker?.open && typeof turn !== 'string') marker.contexts.push({ turn: marker.turnId, model: null });
      if (typeof turn === 'string') {
        const knownModel = typeof model === 'string' && MODEL.test(model) ? model : null;
        if (activeTurn === turn) contexts.push({ turn, model: knownModel });
        if (marker?.open && (!marker.turnId || marker.turnId === turn) && (!activeTurn || activeTurn === turn)) {
          marker.turnId = turn;
          marker.contexts.push({ turn, model: knownModel });
        }
      }
    }
    const isUserMessage = row?.type === 'response_item' && row.payload?.type === 'message' && row.payload.role === 'user';
    const user = message(row, 'user', 'input_text');
    if (isUserMessage) {
      if (user?.text === promptFor(attempt.nonce)) {
        count += 1;
        marker = { open: true, turnId: activeTurn, contexts: contexts.filter(context => context.turn === activeTurn) };
      } else if (marker) marker.open = false;
    }
    const assistant = message(row, 'assistant', 'output_text');
    if (marker?.open && !reply && assistant?.phase === 'commentary' && acknowledges(assistant.text, attempt.nonce)) {
      reply = assistant;
      const unknown = marker.contexts.some(context => context.model === null);
      const models = [...new Set(marker.contexts.map(context => context.model).filter(model => model !== null))];
      execution = unknown ? { status: 'unavailable', model: null, turnId: marker.turnId } : models.length === 1
        ? { status: models[0] === attempt.expectedModel ? 'match' : 'mismatch', model: models[0], turnId: marker.turnId }
        : { status: models.length > 1 ? 'ambiguous' : 'unavailable', model: null, turnId: marker.turnId };
    }
  }
  if (count > 1) return { observedUserMessage: true, acknowledged: false, reply: null,
    executionModel: { status: 'ambiguous', model: null, turnId: null } };
  return { observedUserMessage: count === 1, acknowledged: reply !== null, reply, executionModel: execution };
}
export async function inspectTranscript(attempt) {
  const bytes = await readTranscript(attempt.transcript);
  if (bytes.length < attempt.baseline.bytes || hash(bytes.subarray(0, attempt.baseline.bytes)) !== attempt.baseline.sha256) {
    throw new Error('Transcript baseline changed or was truncated; evidence is unavailable.');
  }
  const full = parseRows(bytes);
  validateSession(full.rows, attempt.threadId);
  return inspectRows(parseRows(bytes.subarray(attempt.baseline.bytes)).rows, attempt);
}
