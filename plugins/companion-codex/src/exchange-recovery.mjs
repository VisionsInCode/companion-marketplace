import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, open, readdir, rename, unlink } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { expectedModel, threadId, UUID } from './contract.mjs';
import { inspectExchange } from './exchange-transcript.mjs';
import { bindingPath, withSendLock } from './send-lock.mjs';
import { MAX_TRANSCRIPT_BYTES, parseRows, validateSession } from './transcript.mjs';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const encode = value => Buffer.from(JSON.stringify(value, null, 2) + '\n');
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const validHash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const markerPath = (root, attempt) => join(root, '.local', `exchange-recovery-${attempt}.json`);
const archivePath = (root, attempt) => join(root, `recovery-${attempt}`);
const settlementPath = (root, operation) => join(root, '.local', `operation-settlement-${operation}.json`);
const settlementArchivePath = (root, operation) => join(root, `settlement-${operation}`);
const noDispatchPath = (root, operation) => join(root, `operation-${operation}`, 'dispatch-not-invoked.json');
const noDispatchAcknowledgementPath = (root, attempt) => join(root, '.local', `exchange-no-dispatch-${attempt}.json`);
const unavailable = 'Interrupted exchange recovery cannot be verified. Keep voice off; local evidence is retained.';
const acknowledged = 'Interrupted exchange acknowledged with its unresolved reply retained. Voice is off; a new message needs a new user action.';
const completedAcknowledged = 'Completed exchange archived with its exact reply retained. Voice is off; a new message needs a new user action.';

// Reject links at every existing component, including links that remain inside .local.
// Recovery may remove a reservation, so a destination merely resolving inside .local is insufficient.
async function safePath(path, { missing = false, directory = false } = {}) {
  if (typeof path !== 'string' || !isAbsolute(path) || resolve(path) !== path) throw new Error(unavailable);
  const paths = [];
  for (let cursor = path;; cursor = dirname(cursor)) {
    paths.unshift(cursor);
    if (dirname(cursor) === cursor) break;
  }
  let info;
  for (const item of paths) {
    try { info = await lstat(item); }
    catch (error) {
      if (missing && error.code === 'ENOENT') return null;
      throw error;
    }
    if (info.isSymbolicLink() || (item !== path && !info.isDirectory())) throw new Error(unavailable);
  }
  if (directory ? !info.isDirectory() : !info.isFile() || info.nlink !== 1) throw new Error(unavailable);
  return info;
}

async function safeRead(path, { optional = false, limit = 4 * 1024 * 1024 } = {}) {
  const before = await safePath(path, { missing: optional });
  if (!before) return null;
  if (before.size > limit) throw new Error(unavailable);
  const file = await open(path, 'r');
  let bytes;
  try {
    const opened = await file.stat();
    if (!opened.isFile() || opened.ino !== before.ino || opened.dev !== before.dev || opened.nlink !== 1) throw new Error(unavailable);
    bytes = await file.readFile();
  } finally { await file.close(); }
  const after = await safePath(path);
  if (before.ino !== after.ino || before.dev !== after.dev || before.size !== after.size ||
      before.mtimeMs !== after.mtimeMs || bytes.length !== after.size) throw new Error(unavailable);
  return bytes;
}

function json(bytes) {
  const value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  if (!object(value)) throw new Error(unavailable);
  return value;
}

async function safeRoot(root) {
  if (typeof root !== 'string' || !isAbsolute(root) || resolve(root) !== root) throw new Error(unavailable);
  let local = dirname(root);
  while (basename(local) !== '.local' && dirname(local) !== local) local = dirname(local);
  if (basename(local) !== '.local') throw new Error(unavailable);
  await safePath(root, { directory: true });
  await safePath(join(root, '.local'), { directory: true });
}

function configuration(config) {
  if (!object(config) || !isAbsolute(config.projectRoot ?? '') ||
      ![resolve(config.projectRoot, '.local', 'handsfree', 'runtime'),
        resolve(config.projectRoot, '.local', 'handsfree', 'runtime', 'chats', threadId(config.threadId))].includes(config.evidenceRoot) ||
      !isAbsolute(config.transcript ?? '') || !config.transcript.toLowerCase().endsWith('.jsonl')) throw new Error(unavailable);
  threadId(config.threadId); expectedModel(config.expectedModel);
  return config;
}

// This proves an exact lifecycle terminal only. It never recovers assistant text or
// changes the canonical observer's ambiguous state after intervening user content.
function originalTerminal(bytes, attempt, observation, { completed = false } = {}) {
  new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  const full = parseRows(bytes);
  if (full.bytes !== bytes.length) throw new Error(unavailable);
  validateSession(full.rows, attempt.threadId);
  if (hash(bytes.subarray(0, attempt.baseline.bytes)) !== attempt.baseline.sha256) throw new Error(unavailable);
  let offset = attempt.baseline.bytes, started = false, input = false, intervened = false, terminal = null;
  const turn = observation.turnId;
  while (offset < bytes.length) {
    const end = bytes.indexOf(10, offset) + 1;
    if (!end) throw new Error(unavailable);
    const line = bytes.subarray(offset, end).toString('utf8');
    offset = end;
    if (!line.trim()) continue;
    const row = JSON.parse(line), p = row?.payload;
    if (!object(row) || !object(p) || typeof row.type !== 'string') throw new Error(unavailable);
    if (row.type === 'event_msg' && p.type === 'task_started') {
      if (p.turn_id === turn) {
        if (started || terminal) throw new Error(unavailable);
        started = true;
      } else if (started && !terminal) throw new Error(unavailable);
    }
    if (started && !terminal && row.type === 'turn_context' &&
        (p.turn_id !== turn || p.model !== attempt.expectedModel)) throw new Error(unavailable);
    if (started && !terminal && row.type === 'response_item' && p.type === 'message' && p.role === 'user') {
      if (!input) {
        if (!Array.isArray(p.content) || !p.content.length ||
            p.content.some(block => block?.type !== 'input_text' || typeof block.text !== 'string') ||
            p.content.map(block => block.text).join('') !== attempt.inputText ||
            (p.turn_id !== undefined && p.turn_id !== turn)) throw new Error(unavailable);
        input = true;
      } else intervened = true;
    }
    if (row.type === 'event_msg' && ['task_complete', 'task_aborted', 'turn_aborted'].includes(p.type) && p.turn_id === turn) {
      if (!started || !input || terminal || (completed ? intervened || p.type !== 'task_complete' : !intervened)) throw new Error(unavailable);
      terminal = { turnId: turn, event: p.type, prefix: { bytes: offset, sha256: hash(bytes.subarray(0, offset)) } };
    }
  }
  if (!terminal) throw new Error(unavailable);
  return terminal;
}

async function candidate(config, { withoutLock = false } = {}) {
  configuration(config);
  const root = config.evidenceRoot;
  await safeRoot(root);
  const { loadBinding, loadExchangeAttempt, exchangeHeadPath, exchangeAttemptPath } = await import('./exchange.mjs');
  const files = {
    lock: await safeRead(join(root, 'operation-lock.json'), { optional: withoutLock }),
    current: await safeRead(join(root, 'current.json')),
    binding: await safeRead(bindingPath(root, config.threadId)),
    head: await safeRead(exchangeHeadPath(root, config.threadId)),
  };
  const current = json(files.current), head = json(files.head);
  if (!UUID.test(current.operationId ?? '') || !UUID.test(current.sessionId ?? '') || !['off', 'error'].includes(current.phase) ||
      current.mode !== false || current.dispatchReserved !== true || !UUID.test(head.attemptId ?? '') ||
      head.schemaVersion !== 1 || head.threadId !== config.threadId) throw new Error(unavailable);
  const lock = files.lock ? json(files.lock) : null;
  if (lock && (lock.operationId !== current.operationId || lock.threadId !== config.threadId)) throw new Error(unavailable);
  const binding = await loadBinding(root, config.threadId);
  if (binding.transcript !== config.transcript || binding.expectedModel !== config.expectedModel) throw new Error(unavailable);
  files.attempt = await safeRead(exchangeAttemptPath(root, config.threadId, head.attemptId));
  const attempt = await loadExchangeAttempt(root, config.threadId, head.attemptId);
  if (attempt.inputFile !== join(root, `operation-${current.operationId}`, 'input.txt') || attempt.cliAccepted !== true) throw new Error(unavailable);
  files.input = await safeRead(attempt.inputFile);
  if (new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(files.input) !== attempt.inputText) throw new Error(unavailable);
  const transcript = await safeRead(config.transcript, { limit: MAX_TRANSCRIPT_BYTES });
  if (hash(transcript.subarray(0, binding.initialBaseline.bytes)) !== binding.initialBaseline.sha256) throw new Error(unavailable);
  const observation = await inspectExchange(attempt);
  const completed = observation.completed === true && observation.ambiguous === false && observation.aborted === false;
  if ((!completed && (!observation.ambiguous || observation.reason !== 'intervening-user-content')) || !observation.observedInput ||
      observation.executionModel?.status !== 'match' || observation.executionModel.model !== config.expectedModel ||
      typeof observation.turnId !== 'string' || !observation.turnId) throw new Error(unavailable);
  const terminal = originalTerminal(transcript, attempt, observation, { completed });
  const identity = { schemaVersion: 1, ...(completed ? { kind: 'completed-exchange' } : {}), threadId: config.threadId, transcript: config.transcript,
    expectedModel: config.expectedModel, attemptId: attempt.attemptId, operationId: current.operationId,
    hashes: Object.fromEntries(Object.entries(files).filter(([, value]) => value).map(([key, value]) => [key, hash(value)])), terminal };
  return { root, ...(completed ? { kind: identity.kind } : {}), files, attempt, identity, observation, transcript: { bytes: transcript.length, sha256: hash(transcript) },
    token: hash(encode(identity)) };
}

function publicCandidate(value) {
  return { required: true, eligible: true, token: value.token, ...(value.attempt ? { attemptId: value.attempt.attemptId } : {}),
    operationId: value.identity.operationId, kind: value.kind ?? 'interrupted-exchange',
    message: value.kind === 'completed-exchange'
      ? 'The previous exchange completed. Turn Voice On to archive its exact reservation once this chat is idle; its input and reply will not replay.'
      : value.kind === 'orphan-before-dispatch'
      ? 'The previous controller ended before capture or dispatch. Turn Voice On to archive its exact reservation once this chat is idle.'
      : value.kind === 'dispatch-not-invoked'
      ? 'The stopped operation published an exchange head but its controller proved the queue boundary was never reached. Settle it while the chat is idle.'
      : value.kind === 'stopped-before-dispatch'
      ? 'The stopped operation never replaced the acknowledged exchange head. Settle it while the chat is idle before starting a new operation.'
      : 'The interrupted turn ended. Acknowledge its unresolved reply while the chat is idle to release the retained reservation.' };
}

async function operationEvidence(directory, current, config, acknowledgedAt, { allowFailed = false } = {}) {
  await safePath(directory, { directory: true });
  const names = (await readdir(directory)).sort();
  if (!names.length || names.length > 128 || names.some(name => !/^[a-z0-9][a-z0-9._-]{0,159}$/i.test(name))) throw new Error(unavailable);
  const files = {}; let total = 0, started = 0, stopped = 0, failed = 0, reserved = 0;
  for (const name of names) {
    // Positive evidence of entering the queue boundary overrides the unchanged-head proof.
    if (/^queue[.-]/i.test(name)) throw new Error(unavailable);
    const bytes = await safeRead(join(directory, name), { limit: 16 * 1024 * 1024 });
    total += bytes.length;
    if (total > 64 * 1024 * 1024) throw new Error(unavailable);
    files[name] = bytes;
    if (/^(started|stopped|dispatch-reserved)-[a-f0-9-]+\.json$/i.test(name) ||
        (allowFailed && /^failed-[a-f0-9-]+\.json$/i.test(name))) {
      const record = json(bytes), state = record.state;
      const prefix = ['started', 'stopped', 'failed', 'dispatch-reserved'].find(value => name.startsWith(`${value}-`));
      if (!['started', 'stopped', 'dispatch-reserved', ...(allowFailed ? ['failed'] : [])].includes(record.event) || !object(state) ||
          !UUID.test(name.slice(prefix.length + 1, -5)) ||
          state.sessionId !== current.sessionId || state.operationId !== current.operationId ||
          state.binding?.threadId !== config.threadId || state.binding.expectedModel !== config.expectedModel ||
          !Number.isFinite(Date.parse(record.at)) || Date.parse(record.at) < Date.parse(acknowledgedAt)) throw new Error(unavailable);
      if (name.startsWith('started-')) {
        if (record.event !== 'started' || record.source !== 'live' || state.mode !== true) throw new Error(unavailable);
        started++;
      } else if (name.startsWith('stopped-')) {
        if (record.event !== 'stopped' || state.mode !== false || !['off', 'error'].includes(state.phase)) throw new Error(unavailable);
        stopped++;
      } else if (name.startsWith('failed-')) {
        if (record.event !== 'failed' || state.mode !== false || state.phase !== 'error') throw new Error(unavailable);
        failed++;
      } else {
        if (record.event !== 'dispatch-reserved' || state.mode !== true || state.phase !== 'sending') throw new Error(unavailable);
        reserved++;
      }
    }
  }
  if (started !== 1 || !(stopped || failed) || reserved !== 1 || !files['input.txt']) throw new Error(unavailable);
  return files;
}

// Positive legacy proof: sendText flushes a distinct new attempt and head before
// its sole queue callback, while holding this same exclusive send lock. Therefore
// a head still byte-identical to an earlier durable acknowledgement cannot belong
// to a newer operation that entered that callback. Missing logs alone prove nothing.
async function nondispatchCandidate(config, { withoutLock = false } = {}) {
  configuration(config); const root = config.evidenceRoot; await safeRoot(root);
  const { loadBinding, loadExchangeAttempt, exchangeHeadPath, exchangeAttemptPath } = await import('./exchange.mjs');
  const files = { lock: await safeRead(join(root, 'operation-lock.json'), { optional: withoutLock }),
    current: await safeRead(join(root, 'current.json')), binding: await safeRead(bindingPath(root, config.threadId)),
    head: await safeRead(exchangeHeadPath(root, config.threadId)) };
  const current = json(files.current);
  if (!UUID.test(current.operationId ?? '') || !UUID.test(current.sessionId ?? '') || current.mode !== false ||
      !['off', 'error'].includes(current.phase) || current.dispatchReserved !== true) throw new Error(unavailable);
  const lockPresent = files.lock !== null;
  if (!lockPresent) {
    const prior = json(await safeRead(settlementPath(root, current.operationId)));
    if (prior.kind !== 'settled-stopped-before-dispatch' || prior.identity?.operationId !== current.operationId) throw new Error(unavailable);
    files.lock = await safeRead(join(settlementArchivePath(root, current.operationId), 'lock.json'));
  }
  const lock = json(files.lock), binding = await loadBinding(root, config.threadId);
  if (lock.operationId !== current.operationId || lock.threadId !== config.threadId ||
      binding.transcript !== config.transcript || binding.expectedModel !== config.expectedModel) throw new Error(unavailable);
  const attempt = await loadExchangeAttempt(root, config.threadId);
  const acknowledgement = await validateAcknowledgement(root, attempt, files.binding);
  if (!acknowledgement || acknowledgement.identity.operationId === current.operationId ||
      hash(files.head) !== acknowledgement.identity.hashes.head ||
      !Number.isFinite(Date.parse(acknowledgement.acknowledgedAt)) || !Number.isFinite(Date.parse(lock.createdAt)) ||
      Date.parse(lock.createdAt) < Date.parse(acknowledgement.acknowledgedAt)) throw new Error(unavailable);
  files.attempt = await safeRead(exchangeAttemptPath(root, config.threadId, attempt.attemptId));
  files.acknowledgement = await safeRead(markerPath(root, attempt.attemptId));
  const operationFiles = await operationEvidence(join(root, `operation-${current.operationId}`), current, config, acknowledgement.acknowledgedAt);
  const transcript = await safeRead(config.transcript, { limit: MAX_TRANSCRIPT_BYTES });
  const identity = { schemaVersion: 1, kind: 'stopped-before-dispatch', operationId: current.operationId,
    sessionId: current.sessionId, threadId: config.threadId, transcript: config.transcript, expectedModel: config.expectedModel,
    attemptId: attempt.attemptId, acknowledgedOperationId: acknowledgement.identity.operationId,
    hashes: Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, hash(bytes)])),
    operationHashes: Object.fromEntries(Object.entries(operationFiles).map(([name, bytes]) => [name, hash(bytes)])) };
  return { root, kind: identity.kind, files, operationFiles, lockPresent, attempt, identity,
    transcript: { bytes: transcript.length, sha256: hash(transcript) }, token: hash(encode(identity)) };
}

async function recoveryCandidate(config, options) {
  try { return await candidate(config, options); }
  catch {
    try { return await witnessedCandidate(config, options); }
    catch {
      try { return await nondispatchCandidate(config, options); }
      catch { return orphanCandidate(config, options); }
    }
  }
}

function ownerAbsent(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0 || pid > 2147483647) return false;
  try { process.kill(pid, 0); return false; }
  catch (error) { return error.code === 'ESRCH'; }
}

// Only the pre-capture arming lifecycle is recoverable here. Missing queue files
// alone prove nothing: require every positive event, owner and binding to agree.
async function orphanCandidate(config, { withoutLock = false } = {}) {
  configuration(config); const root = config.evidenceRoot; await safeRoot(root);
  const { loadBinding, loadExchangeAttempt, exchangeHeadPath, exchangeAttemptPath } = await import('./exchange.mjs');
  const files = { lock: await safeRead(join(root, 'operation-lock.json'), { optional: withoutLock }),
    current: await safeRead(join(root, 'current.json')), binding: await safeRead(bindingPath(root, config.threadId)) };
  const current = json(files.current), lockPresent = files.lock !== null;
  const pausedBeforeCapture = current.phase === 'paused';
  if (!UUID.test(current.operationId ?? '') || !UUID.test(current.sessionId ?? '') || !['armed', 'paused'].includes(current.phase) ||
      current.mode !== true || current.dispatchReserved !== false || !ownerAbsent(current.ownerPid)) throw new Error(unavailable);
  if (pausedBeforeCapture && config.verificationGrant !== undefined) throw new Error(unavailable);
  if (!lockPresent) {
    const marker = json(await safeRead(settlementPath(root, current.operationId)));
    if (marker.kind !== 'settled-orphan-before-dispatch' || marker.identity?.operationId !== current.operationId) throw new Error(unavailable);
    files.lock = await safeRead(join(settlementArchivePath(root, current.operationId), 'lock.json'));
  }
  const lock = json(files.lock), createdAt = Date.parse(lock.createdAt);
  if (lock.operationId !== current.operationId || lock.sessionId !== current.sessionId || lock.threadId !== config.threadId ||
      lock.ownerPid !== current.ownerPid || !Number.isFinite(createdAt)) throw new Error(unavailable);
  const binding = await loadBinding(root, config.threadId);
  if (binding.transcript !== config.transcript || binding.expectedModel !== config.expectedModel) throw new Error(unavailable);
  const directory = join(root, `operation-${current.operationId}`);
  await safePath(directory, { directory: true });
  const names = (await readdir(directory)).sort(), operationFiles = {};
  if (!names.length || names.length > 128) throw new Error(unavailable);
  let started = 0, armed = 0, paused = 0;
  for (const name of names) {
    const match = /^(started|armed|armed-waiting|visibility-paused)-([a-f0-9-]+)\.json$/i.exec(name);
    if (!match || !UUID.test(match[2])) throw new Error(unavailable);
    const bytes = await safeRead(join(directory, name), { limit: 64 * 1024 }), record = json(bytes), state = record.state;
    if (record.event !== match[1] || !object(state) || state.operationId !== current.operationId ||
        state.sessionId !== current.sessionId || state.ownerPid !== current.ownerPid || state.dispatchReserved !== false ||
        state.mode !== true || state.binding?.threadId !== config.threadId || state.binding.expectedModel !== config.expectedModel ||
        !Number.isFinite(Date.parse(record.at)) || Date.parse(record.at) < createdAt) throw new Error(unavailable);
    if (pausedBeforeCapture && (state.verification !== undefined || state.audioReady === true ||
        ['inputText', 'finalText', 'audio', 'playback', 'speechChunks'].some(key => Object.hasOwn(state, key)))) throw new Error(unavailable);
    if (record.event === 'started') {
      if (record.source !== 'live' || !['listening', 'preparing-input'].includes(state.phase)) throw new Error(unavailable);
      started++;
    } else if (record.event === 'visibility-paused') {
      if (!pausedBeforeCapture || state.phase !== 'paused' || record.fromPhase !== 'armed' || record.fromMode !== true ||
          record.reason !== 'panel-hidden') throw new Error(unavailable);
      paused++;
    } else {
      const ordinaryWait = state.armDeadline === null && config.verificationGrant === undefined && state.verification === undefined;
      if (state.phase !== 'armed' || (!ordinaryWait && (!Number.isFinite(state.armDeadline) || state.armDeadline <= 0))) throw new Error(unavailable);
      if (record.event === 'armed') {
        if (record.armDeadline !== state.armDeadline) throw new Error(unavailable);
        armed++;
      }
    }
    operationFiles[name] = bytes;
  }
  if (started !== 1 || armed !== 1 || paused !== (pausedBeforeCapture ? 1 : 0)) throw new Error(unavailable);
  const records = Object.values(operationFiles).map(json);
  const began = records.find(record => record.event === 'started'), arm = records.find(record => record.event === 'armed');
  const pause = records.find(record => record.event === 'visibility-paused');
  if (arm.state.armDeadline === null && records.some(record => record.state.verification !== undefined)) throw new Error(unavailable);
  if (Date.parse(arm.at) < Date.parse(began.at) || records.some(record => record.event === 'armed-waiting' &&
      (Date.parse(record.at) < Date.parse(arm.at) || record.state.armDeadline !== arm.state.armDeadline))) throw new Error(unavailable);
  if (pause && (Date.parse(arm.at) <= Date.parse(began.at) || Date.parse(pause.at) <= Date.parse(arm.at) ||
      pause.state.armDeadline !== arm.state.armDeadline || records.some(record => record.event === 'armed-waiting' &&
        Date.parse(record.at) >= Date.parse(pause.at)))) throw new Error(unavailable);
  const head = await safeRead(exchangeHeadPath(root, config.threadId), { optional: true });
  let attempt;
  if (head) {
    files.head = head;
    attempt = await loadExchangeAttempt(root, config.threadId);
    files.attempt = await safeRead(exchangeAttemptPath(root, config.threadId, attempt.attemptId));
    if (dirname(attempt.inputFile) === directory) throw new Error(unavailable);
    const observation = await inspectExchange(attempt);
    if (!observation.completed && !observation.aborted && !(await hasRecoveryAcknowledgement(root, attempt))) throw new Error(unavailable);
  }
  const transcript = await safeRead(config.transcript, { limit: MAX_TRANSCRIPT_BYTES });
  new TextDecoder('utf-8', { fatal: true }).decode(transcript);
  const parsed = parseRows(transcript); validateSession(parsed.rows, config.threadId);
  if (parsed.bytes !== transcript.length || hash(transcript.subarray(0, binding.initialBaseline.bytes)) !== binding.initialBaseline.sha256) throw new Error(unavailable);
  const identity = { schemaVersion: 1, kind: 'orphan-before-dispatch', operationId: current.operationId,
    sessionId: current.sessionId, ownerPid: current.ownerPid, threadId: config.threadId, transcript: config.transcript,
    expectedModel: config.expectedModel, headPresent: head !== null,
    hashes: Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, hash(bytes)])),
    operationHashes: Object.fromEntries(Object.entries(operationFiles).map(([name, bytes]) => [name, hash(bytes)])) };
  return { root, kind: identity.kind, files, operationFiles, lockPresent, attempt, identity,
    transcript: { bytes: transcript.length, sha256: hash(transcript) }, token: hash(encode(identity)) };
}

async function witnessSources(config, operationId, sessionId, { withoutLock = false } = {}) {
  configuration(config); const root = config.evidenceRoot; await safeRoot(root);
  if (!UUID.test(operationId ?? '') || !UUID.test(sessionId ?? '')) throw new Error(unavailable);
  const { loadBinding, loadExchangeAttempt, exchangeHeadPath, exchangeAttemptPath } = await import('./exchange.mjs');
  const files = { lock: await safeRead(join(root, 'operation-lock.json'), { optional: withoutLock }),
    binding: await safeRead(bindingPath(root, config.threadId)), head: await safeRead(exchangeHeadPath(root, config.threadId), { optional: true }) };
  const currentBytes = await safeRead(join(root, 'current.json')), current = json(currentBytes);
  if (current.operationId !== operationId || current.sessionId !== sessionId || current.dispatchReserved !== true ||
      !['sending', 'off', 'error'].includes(current.phase) || typeof current.mode !== 'boolean') throw new Error(unavailable);
  const binding = await loadBinding(root, config.threadId);
  if (binding.transcript !== config.transcript || binding.expectedModel !== config.expectedModel) throw new Error(unavailable);
  if (!files.lock) files.lock = await safeRead(join(settlementArchivePath(root, operationId), 'lock.json'));
  const lock = json(files.lock);
  if (lock.operationId !== operationId || lock.threadId !== config.threadId) throw new Error(unavailable);
  const directory = join(root, `operation-${operationId}`);
  await safePath(directory, { directory: true });
  const names = await readdir(directory);
  if (names.some(name => /^queue[.-]/i.test(name))) throw new Error(unavailable);
  if (!files.head) return { recorded: false };
  const attempt = await loadExchangeAttempt(root, config.threadId);
  if (attempt.inputFile !== join(directory, 'input.txt')) return { recorded: false };
  if (attempt.cliAccepted !== null || attempt.cliExitCode !== null) throw new Error(unavailable);
  files.attempt = await safeRead(exchangeAttemptPath(root, config.threadId, attempt.attemptId));
  files.input = await safeRead(attempt.inputFile);
  if (new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(files.input) !== attempt.inputText ||
      (await inspectExchange(attempt)).observedInput) throw new Error(unavailable);
  const identity = { schemaVersion: 1, kind: 'dispatch-not-invoked', proof: 'same-process-callback-boundary-not-reached',
    operationId, sessionId, threadId: config.threadId, transcript: config.transcript, expectedModel: config.expectedModel,
    attemptId: attempt.attemptId, hashes: Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, hash(bytes)])) };
  return { root, files, attempt, identity, current, currentBytes };
}

// Internal trusted-controller API. The caller must have awaited the dispatch pipeline
// and positively know that neither queueBoundaryReserved nor queueInvoked was set.
// The exclusive lock binds that same-process assertion to the exact published head;
// missing queue files alone can never create this receipt.
export async function recordDispatchNotInvoked(config, { operationId, sessionId } = {}) {
  configuration(config); await safeRoot(config.evidenceRoot);
  return withSendLock(config.evidenceRoot, config.threadId, async () => {
    const value = await witnessSources(config, operationId, sessionId);
    if (value.recorded === false) return value;
    const path = noDispatchPath(value.root, operationId), existing = await safeRead(path, { optional: true });
    if (existing) {
      const witness = json(existing);
      if (witness.schemaVersion !== 1 || witness.kind !== 'dispatch-not-invoked' ||
          JSON.stringify(witness.identity) !== JSON.stringify(value.identity)) throw new Error(unavailable);
    } else {
      await immutable(path, encode({ schemaVersion: 1, kind: 'dispatch-not-invoked', identity: value.identity,
        recordedAt: new Date().toISOString() }));
    }
    const fresh = await witnessSources(config, operationId, sessionId);
    if (fresh.recorded === false || JSON.stringify(fresh.identity) !== JSON.stringify(value.identity)) throw new Error(unavailable);
    return { recorded: true, attemptId: value.attempt.attemptId };
  });
}

async function witnessedCandidate(config, { withoutLock = false } = {}) {
  const root = config.evidenceRoot;
  const lockPresent = await safeRead(join(root, 'operation-lock.json'), { optional: withoutLock }) !== null;
  const current = json(await safeRead(join(root, 'current.json')));
  if (current.mode !== false || !['off', 'error'].includes(current.phase)) throw new Error(unavailable);
  const value = await witnessSources(config, current.operationId, current.sessionId, { withoutLock });
  if (value.recorded === false) throw new Error(unavailable);
  const witnessBytes = await safeRead(noDispatchPath(root, current.operationId)), witness = json(witnessBytes);
  if (witness.schemaVersion !== 1 || witness.kind !== 'dispatch-not-invoked' ||
      JSON.stringify(witness.identity) !== JSON.stringify(value.identity)) throw new Error(unavailable);
  const operationFiles = await operationEvidence(join(root, `operation-${current.operationId}`), current, config,
    '1970-01-01T00:00:00.000Z', { allowFailed: true });
  const files = { ...value.files, current: value.currentBytes, witness: witnessBytes };
  const transcript = await safeRead(config.transcript, { limit: MAX_TRANSCRIPT_BYTES });
  const identity = { ...value.identity, hashes: Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, hash(bytes)])),
    operationHashes: Object.fromEntries(Object.entries(operationFiles).map(([name, bytes]) => [name, hash(bytes)])) };
  return { root, kind: 'dispatch-not-invoked', files, operationFiles, lockPresent, attempt: value.attempt, identity,
    transcript: { bytes: transcript.length, sha256: hash(transcript) }, token: hash(encode(identity)) };
}

const settlementBasis = value => value.kind === 'orphan-before-dispatch' ? 'absent-owner-and-consistent-pre-capture-arming' : value.kind === 'dispatch-not-invoked'
  ? 'same-process-callback-boundary-not-reached' : 'validated-prior-acknowledgement-and-unchanged-head';
const settlementKind = value => value.kind === 'orphan-before-dispatch' ? 'settled-orphan-before-dispatch' : value.kind === 'dispatch-not-invoked'
  ? 'settled-dispatch-not-invoked' : 'settled-stopped-before-dispatch';

async function validateSettlement(value) {
  const bytes = await safeRead(settlementPath(value.root, value.identity.operationId), { optional: true });
  if (!bytes) return false;
  const marker = json(bytes), directory = settlementArchivePath(value.root, value.identity.operationId);
  if (marker.schemaVersion !== 1 || marker.kind !== settlementKind(value) || marker.token !== value.token ||
      JSON.stringify(marker.identity) !== JSON.stringify(value.identity)) throw new Error(unavailable);
  await safePath(directory, { directory: true });
  const expected = { ...value.files, proof: encode({ basis: settlementBasis(value), identity: value.identity }) };
  for (const [name, source] of Object.entries(expected)) {
    const archived = await safeRead(join(directory, `${name}.json`));
    if (!archived.equals(source)) throw new Error(unavailable);
  }
  for (const [name, source] of Object.entries(value.operationFiles)) {
    if (!(await safeRead(join(directory, 'operation', name), { limit: 16 * 1024 * 1024 })).equals(source)) throw new Error(unavailable);
  }
  return marker;
}

async function settleNondispatch(config, value, token, inspectIdle) {
  if (token !== value.token) throw new Error(unavailable);
  let marker = await validateSettlement(value);
  if (!value.lockPresent && !marker) throw new Error(unavailable);
  const idle = await inspectIdle(config.transcript, config.threadId);
  if (!object(idle) || idle.bytes !== value.transcript.bytes || idle.sha256 !== value.transcript.sha256) throw new Error(unavailable);
  const inspect = value.kind === 'orphan-before-dispatch' ? orphanCandidate : value.kind === 'dispatch-not-invoked' ? witnessedCandidate : nondispatchCandidate;
  const fresh = await inspect(config, { withoutLock: true });
  if (fresh.token !== token || fresh.transcript.bytes !== idle.bytes || fresh.transcript.sha256 !== idle.sha256) throw new Error(unavailable);
  if (!marker) {
    const directory = settlementArchivePath(value.root, value.identity.operationId);
    await safePath(directory, { missing: true, directory: true });
    await mkdir(directory, { mode: 0o700 }).catch(error => { if (error.code !== 'EEXIST') throw error; });
    await safePath(directory, { directory: true });
    const operationDirectory = join(directory, 'operation');
    await safePath(operationDirectory, { missing: true, directory: true });
    await mkdir(operationDirectory, { mode: 0o700 }).catch(error => { if (error.code !== 'EEXIST') throw error; });
    await safePath(operationDirectory, { directory: true });
    for (const [name, bytes] of Object.entries(value.files)) await immutable(join(directory, `${name}.json`), bytes);
    for (const [name, bytes] of Object.entries(value.operationFiles)) await immutable(join(operationDirectory, name), bytes);
    await immutable(join(directory, 'proof.json'), encode({ basis: settlementBasis(value), identity: value.identity }));
    marker = { schemaVersion: 1, kind: settlementKind(value), identity: value.identity, token,
      settledAt: new Date().toISOString(), idleAtSettlement: idle };
    await immutable(settlementPath(value.root, value.identity.operationId), encode(marker));
    await validateSettlement(value);
  }
  if (value.kind === 'dispatch-not-invoked') {
    await immutable(noDispatchAcknowledgementPath(value.root, value.attempt.attemptId), encode({ schemaVersion: 1,
      kind: 'acknowledged-dispatch-not-invoked', operationId: value.identity.operationId, attemptId: value.attempt.attemptId, token }));
  }
  const final = await inspect(config, { withoutLock: true });
  if (final.token !== token || final.lockPresent !== value.lockPresent ||
      final.transcript.bytes !== idle.bytes || final.transcript.sha256 !== idle.sha256) throw new Error(unavailable);
  if (value.lockPresent) await unlink(join(value.root, 'operation-lock.json'));
  return { required: false, eligible: false, kind: value.kind, ...(value.attempt ? { attemptId: value.attempt.attemptId } : {}),
    operationId: value.identity.operationId, message: 'Stopped operation archived without dispatch. Voice is off; a new message needs a new user action.' };
}

async function immutable(path, bytes) {
  const existing = await safeRead(path, { optional: true });
  if (existing) {
    if (!existing.equals(bytes)) throw new Error(unavailable);
    return;
  }
  // Only fully flushed bytes become final evidence. A failed temporary write leaves
  // the reservation in place and can be retried deliberately for this same attempt.
  const temporary = `${path}.${randomUUID()}.tmp`;
  const file = await open(temporary, 'wx', 0o600);
  try { await file.writeFile(bytes); await file.sync(); }
  finally { await file.close(); }
  await safePath(dirname(path), { directory: true });
  if (await safeRead(path, { optional: true })) throw new Error(unavailable);
  await rename(temporary, path);
}

async function validateAcknowledgement(root, attempt, bindingBytes = null) {
  const bytes = await safeRead(markerPath(root, attempt.attemptId), { optional: true });
  if (!bytes) return false;
  await safeRoot(root);
  const marker = json(bytes), identity = marker.identity;
  const completed = marker.kind === 'acknowledged-completed-exchange';
  if (marker.schemaVersion !== 1 || (!completed && marker.kind !== 'acknowledged-unresolved-exchange') || !object(identity) ||
      (completed ? identity.kind !== 'completed-exchange' : identity.kind !== undefined) ||
      marker.token !== hash(encode(identity)) || !validHash(marker.token) || !UUID.test(identity.operationId ?? '') ||
      identity.threadId !== attempt.threadId || identity.attemptId !== attempt.attemptId ||
      identity.transcript !== attempt.transcript || identity.expectedModel !== attempt.expectedModel ||
      !object(identity.hashes) || Object.keys(identity.hashes).length !== 6 ||
      ['lock', 'current', 'binding', 'head', 'attempt', 'input'].some(name => !validHash(identity.hashes[name])) ||
      !object(marker.archives) || marker.directory !== `recovery-${attempt.attemptId}` ||
      !object(identity.terminal) || !['task_complete', 'turn_aborted', 'task_aborted'].includes(identity.terminal.event) ||
      typeof identity.terminal.turnId !== 'string' || !identity.terminal.turnId ||
      !Number.isSafeInteger(identity.terminal.prefix?.bytes) || identity.terminal.prefix.bytes <= attempt.baseline.bytes ||
      !validHash(identity.terminal.prefix?.sha256)) throw new Error(unavailable);
  const directory = archivePath(root, attempt.attemptId);
  await safePath(directory, { directory: true });
  const names = ['lock', 'current', 'binding', 'head', 'attempt', 'input', 'observation', 'proof'];
  const archivedFiles = {};
  if (Object.keys(marker.archives).length !== names.length) throw new Error(unavailable);
  for (const name of names) {
    const archived = await safeRead(join(directory, `${name}.json`));
    if (marker.archives[name] !== hash(archived) || (name in identity.hashes && identity.hashes[name] !== hash(archived))) throw new Error(unavailable);
    archivedFiles[name] = archived;
  }
  const proof = json(archivedFiles.proof), observation = json(archivedFiles.observation);
  const lock = json(archivedFiles.lock), current = json(archivedFiles.current), head = json(archivedFiles.head);
  if (proof.kind !== (completed ? 'canonical-completed-exchange' : 'original-turn-terminal-only') || proof.reply !== (completed ? 'completed' : 'unresolved') ||
      JSON.stringify(proof.identity) !== JSON.stringify(identity) || lock.operationId !== identity.operationId ||
      lock.threadId !== identity.threadId || current.operationId !== identity.operationId ||
      head.threadId !== identity.threadId || head.attemptId !== identity.attemptId ||
      (completed ? observation.completed !== true || observation.ambiguous !== false || observation.aborted !== false || identity.terminal.event !== 'task_complete'
        : observation.ambiguous !== true || observation.reason !== 'intervening-user-content') || observation.observedInput !== true ||
      observation.turnId !== identity.terminal.turnId || observation.executionModel?.status !== 'match' ||
      observation.executionModel.model !== identity.expectedModel) throw new Error(unavailable);
  const { exchangeAttemptPath } = await import('./exchange.mjs');
  if (hash(await safeRead(exchangeAttemptPath(root, attempt.threadId, attempt.attemptId))) !== identity.hashes.attempt ||
      hash(bindingBytes ?? await safeRead(bindingPath(root, attempt.threadId))) !== identity.hashes.binding ||
      JSON.stringify(json(await safeRead(join(directory, 'attempt.json')))) !== JSON.stringify(attempt)) throw new Error(unavailable);
  const transcript = await safeRead(attempt.transcript, { limit: MAX_TRANSCRIPT_BYTES });
  if (transcript.length < identity.terminal.prefix.bytes ||
      hash(transcript.subarray(0, identity.terminal.prefix.bytes)) !== identity.terminal.prefix.sha256) throw new Error(unavailable);
  return marker;
}

async function validateNoDispatchAcknowledgement(root, attempt) {
  const bytes = await safeRead(noDispatchAcknowledgementPath(root, attempt.attemptId), { optional: true });
  if (!bytes) return false;
  await safeRoot(root);
  const acknowledgement = json(bytes);
  if (acknowledgement.schemaVersion !== 1 || acknowledgement.kind !== 'acknowledged-dispatch-not-invoked' ||
      acknowledgement.attemptId !== attempt.attemptId || !UUID.test(acknowledgement.operationId ?? '')) throw new Error(unavailable);
  const marker = json(await safeRead(settlementPath(root, acknowledgement.operationId))), identity = marker.identity;
  const names = ['lock', 'binding', 'head', 'attempt', 'input', 'current', 'witness'];
  if (marker.schemaVersion !== 1 || marker.kind !== 'settled-dispatch-not-invoked' || identity?.kind !== 'dispatch-not-invoked' ||
      identity.proof !== 'same-process-callback-boundary-not-reached' || marker.token !== acknowledgement.token ||
      marker.token !== hash(encode(identity)) || identity.operationId !== acknowledgement.operationId ||
      !UUID.test(identity.sessionId ?? '') || identity.attemptId !== attempt.attemptId || identity.threadId !== attempt.threadId ||
      identity.transcript !== attempt.transcript || identity.expectedModel !== attempt.expectedModel ||
      !object(identity.hashes) || Object.keys(identity.hashes).length !== names.length || names.some(name => !validHash(identity.hashes[name])) ||
      !object(identity.operationHashes) || !Object.keys(identity.operationHashes).length || Object.keys(identity.operationHashes).length > 128) throw new Error(unavailable);
  const directory = settlementArchivePath(root, identity.operationId), archived = {};
  for (const name of names) {
    archived[name] = await safeRead(join(directory, `${name}.json`));
    if (hash(archived[name]) !== identity.hashes[name]) throw new Error(unavailable);
  }
  const proof = json(await safeRead(join(directory, 'proof.json'))), witness = json(archived.witness);
  const { operationHashes, ...witnessIdentity } = identity;
  witnessIdentity.hashes = Object.fromEntries(['lock', 'binding', 'head', 'attempt', 'input'].map(name => [name, identity.hashes[name]]));
  if (proof.basis !== 'same-process-callback-boundary-not-reached' || JSON.stringify(proof.identity) !== JSON.stringify(identity) ||
      witness.schemaVersion !== 1 || witness.kind !== 'dispatch-not-invoked' ||
      JSON.stringify(witness.identity) !== JSON.stringify(witnessIdentity) ||
      JSON.stringify(json(archived.attempt)) !== JSON.stringify(attempt) ||
      attempt.inputFile !== join(root, `operation-${identity.operationId}`, 'input.txt') ||
      attempt.cliAccepted !== null || attempt.cliExitCode !== null) throw new Error(unavailable);
  const { exchangeAttemptPath, exchangeHeadPath } = await import('./exchange.mjs');
  const sources = { binding: bindingPath(root, attempt.threadId), head: exchangeHeadPath(root, attempt.threadId),
    attempt: exchangeAttemptPath(root, attempt.threadId, attempt.attemptId), input: attempt.inputFile,
    witness: noDispatchPath(root, identity.operationId) };
  for (const [name, path] of Object.entries(sources)) if (hash(await safeRead(path)) !== identity.hashes[name]) throw new Error(unavailable);
  const operationDirectory = join(root, `operation-${identity.operationId}`);
  if ((await readdir(operationDirectory)).some(name => /^queue[.-]/i.test(name))) throw new Error(unavailable);
  for (const [name, expected] of Object.entries(operationHashes)) {
    if (!/^[a-z0-9][a-z0-9._-]{0,159}$/i.test(name) || !validHash(expected) ||
        hash(await safeRead(join(directory, 'operation', name), { limit: 16 * 1024 * 1024 })) !== expected ||
        hash(await safeRead(join(operationDirectory, name), { limit: 16 * 1024 * 1024 })) !== expected) throw new Error(unavailable);
  }
  const lockBytes = await safeRead(join(root, 'operation-lock.json'), { optional: true });
  if (lockBytes) {
    const lock = json(lockBytes);
    if (lock.operationId === identity.operationId || lock.threadId !== attempt.threadId || !UUID.test(lock.operationId ?? '')) throw new Error(unavailable);
  }
  // Prefix/session validation stays canonical; the witness never supplies assistant text.
  await inspectExchange(attempt);
  return acknowledgement;
}

// Used only inside sendText's existing exclusive send reservation. A marker permits
// a fresh future input; it cannot modify the old attempt or replay its text.
export async function hasRecoveryAcknowledgement(root, attempt) {
  const marker = await validateAcknowledgement(root, attempt);
  if (!marker) return Boolean(await validateNoDispatchAcknowledgement(root, attempt));
  const { loadBinding, exchangeHeadPath } = await import('./exchange.mjs');
  const binding = await loadBinding(root, attempt.threadId);
  if (binding.transcript !== attempt.transcript || binding.expectedModel !== attempt.expectedModel) throw new Error(unavailable);
  if (hash(await safeRead(exchangeHeadPath(root, attempt.threadId))) !== marker.identity.hashes.head) throw new Error(unavailable);
  const lockBytes = await safeRead(join(root, 'operation-lock.json'), { optional: true });
  if (lockBytes) {
    const lock = json(lockBytes);
    if (lock.operationId === marker.identity.operationId || lock.threadId !== attempt.threadId || !UUID.test(lock.operationId ?? '')) throw new Error(unavailable);
  }
  return true;
}

export async function inspectRecovery(config) {
  try {
    configuration(config); await safeRoot(config.evidenceRoot);
    const lock = await safeRead(join(config.evidenceRoot, 'operation-lock.json'), { optional: true });
    if (lock) return publicCandidate(await recoveryCandidate(config));
    // A completed acknowledgement keeps its old head until a genuinely new send.
    const { loadExchangeAttempt } = await import('./exchange.mjs');
    try {
      const attempt = await loadExchangeAttempt(config.evidenceRoot, config.threadId);
      const marker = await validateAcknowledgement(config.evidenceRoot, attempt);
      if (marker || await validateNoDispatchAcknowledgement(config.evidenceRoot, attempt)) return { required: false, eligible: false,
        attemptId: attempt.attemptId, message: marker?.kind === 'acknowledged-completed-exchange' ? completedAcknowledged : acknowledged };
    } catch (error) {
      // Missing head is normal before the first exchange. Existing damaged evidence is not.
      const { exchangeHeadPath } = await import('./exchange.mjs');
      if (await safeRead(exchangeHeadPath(config.evidenceRoot, config.threadId), { optional: true })) throw error;
    }
    return { required: false, eligible: false, message: 'No retained operation reservation requires acknowledgement.' };
  } catch { return { required: true, eligible: false, message: unavailable }; }
}

export async function acknowledgeRecovery(config, { token, inspectIdle } = {}) {
  configuration(config); await safeRoot(config.evidenceRoot);
  if (!validHash(token) || typeof inspectIdle !== 'function') throw new Error(unavailable);
  return withSendLock(config.evidenceRoot, config.threadId, async () => {
    const value = await recoveryCandidate(config, { withoutLock: true });
    if (['stopped-before-dispatch', 'dispatch-not-invoked', 'orphan-before-dispatch'].includes(value.kind)) return settleNondispatch(config, value, token, inspectIdle);
    let marker = await validateAcknowledgement(value.root, value.attempt);
    // When the original lock is already gone, only its durable exact acknowledgement
    // may make this same manual request idempotent. A different stale token fails.
    const expectedToken = marker?.token ?? value.token;
    if (token !== expectedToken || (!value.files.lock && !marker)) throw new Error(unavailable);
    if (marker && hash(encode({ ...value.identity, hashes: { lock: marker.identity.hashes.lock,
      ...value.identity.hashes } })) !== marker.token) throw new Error(unavailable);
    const idle = await inspectIdle(config.transcript, config.threadId);
    if (!object(idle) || idle.bytes !== value.transcript.bytes || idle.sha256 !== value.transcript.sha256) throw new Error(unavailable);
    const fresh = await candidate(config, { withoutLock: true });
    if (JSON.stringify(fresh.identity) !== JSON.stringify(value.identity) ||
        fresh.transcript.bytes !== idle.bytes || fresh.transcript.sha256 !== idle.sha256) throw new Error(unavailable);
    if (!marker) {
      const directory = archivePath(value.root, value.attempt.attemptId);
      await safePath(directory, { missing: true, directory: true });
      await mkdir(directory, { mode: 0o700 }).catch(error => { if (error.code !== 'EEXIST') throw error; });
      await safePath(directory, { directory: true });
      const completed = value.kind === 'completed-exchange';
      const archiveFiles = { ...value.files, observation: encode(value.observation), proof: encode({
        kind: completed ? 'canonical-completed-exchange' : 'original-turn-terminal-only', reply: completed ? 'completed' : 'unresolved', identity: value.identity }) };
      for (const [name, bytes] of Object.entries(archiveFiles)) await immutable(join(directory, `${name}.json`), bytes);
      marker = { schemaVersion: 1, kind: completed ? 'acknowledged-completed-exchange' : 'acknowledged-unresolved-exchange', identity: value.identity, token,
        directory: basename(directory), acknowledgedAt: new Date().toISOString(), idleAtAcknowledgement: idle,
        archives: Object.fromEntries(Object.entries(archiveFiles).map(([name, bytes]) => [name, hash(bytes)])) };
      await immutable(markerPath(value.root, value.attempt.attemptId), encode(marker));
      await validateAcknowledgement(value.root, value.attempt);
    }
    // No source evidence has been rewritten. Remove only the exact reservation whose
    // original bytes are already archived; never touch a pre-existing exchange lock.
    if (value.files.lock) {
      const final = await candidate(config);
      if (final.token !== token || final.transcript.bytes !== idle.bytes || final.transcript.sha256 !== idle.sha256) throw new Error(unavailable);
      await unlink(join(value.root, 'operation-lock.json'));
    }
    return { required: false, eligible: false, attemptId: value.attempt.attemptId,
      operationId: value.identity.operationId, ...(value.kind === 'completed-exchange' ? { kind: value.kind } : {}),
      message: value.kind === 'completed-exchange' ? completedAcknowledged : acknowledged };
  });
}
