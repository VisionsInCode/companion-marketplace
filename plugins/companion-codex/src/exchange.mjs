import { open, readFile, stat } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { assertSendAllowed, threadId, expectedModel, UUID, executable, queueArgs, runCodex, waitSeconds,
  safeCliDiagnostics, validCliDiagnostics } from './contract.mjs';
import { exchangeBaseline, inspectExchange } from './exchange-transcript.mjs';
import { bindingPath, withSendLock, evidenceExists } from './send-lock.mjs';
import { replaceJson } from './voice-core.mjs';
import { evidencePath } from './probe.mjs';
import { hasRecoveryAcknowledgement } from './exchange-recovery.mjs';

export { bindingPath, exchangeLockPath } from './send-lock.mjs';
export const exchangeHeadPath = (root, thread) => join(root, '.local', `exchange-current-${threadId(thread)}.json`);
export function exchangeAttemptPath(root, thread, attemptId) {
  if (!UUID.test(attemptId ?? '')) throw new Error('A full attempt UUID is required.');
  return join(root, '.local', `exchange-${threadId(thread)}-${attemptId.toLowerCase()}.json`);
}

async function createDurable(path, value) {
  const file = await open(path, 'wx', 0o600);
  try { await file.writeFile(JSON.stringify(value, null, 2) + '\n'); await file.sync(); }
  finally { await file.close(); }
}
async function readEvidence(path, description) {
  try { return JSON.parse(await readFile(path, 'utf8')); }
  catch { throw new Error(`${description} is missing or unreadable; refusing to infer exchange state.`); }
}
function validBaseline(value) {
  return Number.isSafeInteger(value?.bytes) && value.bytes > 0 && /^[a-f0-9]{64}$/.test(value.sha256 ?? '');
}
export async function loadBinding(root, thread) {
  const id = threadId(thread);
  const binding = await readEvidence(bindingPath(root, id), 'Binding');
  if (binding.schemaVersion !== 1 || binding.threadId !== id || !isAbsolute(binding.transcript ?? '') ||
      !binding.transcript.toLowerCase().endsWith('.jsonl') || !validBaseline(binding.initialBaseline)) {
    throw new Error('Binding is invalid; refusing to infer the intended chat.');
  }
  expectedModel(binding.expectedModel);
  return binding;
}
export async function bindExchange(root, options) {
  const thread = assertSendAllowed(options.thread);
  const expected = expectedModel(options.expectedModel);
  return withSendLock(root, thread, async () => {
    if (await evidenceExists(evidencePath(root, thread))) throw new Error('A legacy diagnostic attempt exists for this chat. Use its observe command; binding is refused.');
    const baseline = await exchangeBaseline(options.transcript, thread);
    const binding = { schemaVersion: 1, threadId: thread, transcript: options.transcript,
      expectedModel: expected, initialBaseline: baseline, boundAt: new Date().toISOString() };
    try { await createDurable(bindingPath(root, thread), binding); }
    catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const prior = await loadBinding(root, thread);
      if (prior.transcript !== binding.transcript || prior.expectedModel !== expected) {
        throw new Error('This UUID already has an immutable binding; transcript and model expectation cannot be changed.');
      }
      await exchangeBaseline(prior.transcript, thread, prior.initialBaseline);
      return { bound: true, threadId: thread, transcript: prior.transcript, expectedModel: expected, bindingFile: bindingPath(root, thread) };
    }
    return { bound: true, threadId: thread, transcript: binding.transcript, expectedModel: expected, bindingFile: bindingPath(root, thread) };
  });
}
export async function loadExchangeAttempt(root, thread, attemptId = null) {
  const binding = await loadBinding(root, thread);
  let id = attemptId;
  if (!id) {
    const head = await readEvidence(exchangeHeadPath(root, thread), 'Current exchange');
    if (head.schemaVersion !== 1 || head.threadId !== binding.threadId || !UUID.test(head.attemptId ?? '')) {
      throw new Error('Current exchange evidence is invalid.');
    }
    id = head.attemptId;
  }
  const attempt = await readEvidence(exchangeAttemptPath(root, thread, id), 'Exchange attempt');
  if (attempt.schemaVersion !== 1 || attempt.attemptId !== id || attempt.threadId !== binding.threadId ||
      attempt.transcript !== binding.transcript || attempt.expectedModel !== binding.expectedModel ||
      !validBaseline(attempt.baseline) || attempt.baseline.bytes < binding.initialBaseline.bytes ||
      typeof attempt.inputText !== 'string' || attempt.inputText.length === 0 || attempt.inputText.includes('\0') ||
      !isAbsolute(attempt.inputFile ?? '') || attempt.attempted !== true ||
      ![true, false, null].includes(attempt.cliAccepted) ||
      !(attempt.cliExitCode === null || Number.isInteger(attempt.cliExitCode)) ||
      !(attempt.cliErrorCode === null || typeof attempt.cliErrorCode === 'string') ||
      (attempt.cliDiagnostics !== undefined && (!validCliDiagnostics(attempt.cliDiagnostics) ||
        (attempt.cliExitCode === 0 && attempt.cliDiagnostics.failureHint !== null)))) {
    throw new Error('Exchange attempt evidence is invalid.');
  }
  return attempt;
}
async function inputFile(path) {
  if (!isAbsolute(path ?? '') || !(await stat(path)).isFile()) throw new Error('input must name an existing absolute UTF-8 text file.');
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await readFile(path)); }
  catch { throw new Error('Input must contain valid UTF-8.'); }
  if (text.length === 0 || text.includes('\0')) throw new Error('Input must be nonempty text without NUL characters.');
  return text;
}

function report(root, attempt, observation) {
  return { threadId: attempt.threadId, attemptId: attempt.attemptId, transcript: attempt.transcript,
    attempted: true, cliAccepted: attempt.cliAccepted, cliExitCode: attempt.cliExitCode, cliErrorCode: attempt.cliErrorCode,
    ...(attempt.cliDiagnostics !== undefined ? { cliDiagnostics: safeCliDiagnostics(attempt.cliDiagnostics) } : {}),
    ...observation, expectedModel: attempt.expectedModel,
    desktopPickerVerification: 'unverified; expected-model is an expectation and never overrides the model',
    inputText: attempt.inputText, evidenceFile: exchangeAttemptPath(root, attempt.threadId, attempt.attemptId) };
}
export async function observeExchange(root, thread, seconds = 30, attemptId = null) {
  const duration = waitSeconds(seconds);
  const attempt = await loadExchangeAttempt(root, thread, attemptId);
  const deadline = Date.now() + duration * 1000;
  let observation;
  do {
    observation = await inspectExchange(attempt);
    if (!observation.pending || Date.now() >= deadline) break;
    await delay(Math.min(250, Math.max(0, deadline - Date.now())));
  } while (true);
  // Observers never update the current pointer, send result, or send lock.
  const latest = await loadExchangeAttempt(root, thread, attempt.attemptId);
  // Compute state and outcome from the same attempt snapshot after any concurrent send.
  observation = await inspectExchange(latest);
  const output = { ...report(root, latest, observation), observedAt: new Date().toISOString() };
  const observationFile = join(root, '.local', `exchange-observation-${attempt.attemptId}-${randomUUID()}.json`);
  await createDurable(observationFile, output);
  return { ...output, observationFile };
}

export async function sendText(root, options, run = runCodex) {
  const thread = assertSendAllowed(options.thread);
  const duration = waitSeconds(options.waitSeconds);
  const binding = await loadBinding(root, thread);
  const assertExpectedBinding = value => {
    if ((options.expectedModel !== undefined && expectedModel(options.expectedModel) !== value.expectedModel) ||
        (options.transcript !== undefined && options.transcript !== value.transcript)) {
      throw new Error('The retained chat binding changed. Reopen the companion before a new message; no queue was invoked.');
    }
  };
  assertExpectedBinding(binding);
  const codex = await executable(options.codex);
  const text = await inputFile(options.input);
  let attempt;
  await withSendLock(root, thread, async () => {
    const currentBinding = await loadBinding(root, thread);
    assertExpectedBinding(currentBinding);
    if (JSON.stringify(currentBinding) !== JSON.stringify(binding)) throw new Error('The chat binding changed before dispatch; no queue was invoked.');
    if (await evidenceExists(evidencePath(root, thread))) throw new Error('A legacy diagnostic attempt exists for this chat. Observation only.');
    if (await evidenceExists(exchangeHeadPath(root, thread))) {
      const prior = await loadExchangeAttempt(root, thread);
      const observation = await inspectExchange(prior);
      if (!observation.completed && !observation.aborted && !(await hasRecoveryAcknowledgement(root, prior))) {
        throw new Error('An unresolved exchange already exists for this chat. Observe it; never retry an ambiguous send.');
      }
    }
    const baseline = await exchangeBaseline(binding.transcript, thread, binding.initialBaseline);
    attempt = { schemaVersion: 1, threadId: thread, attemptId: randomUUID(), transcript: binding.transcript,
      expectedModel: binding.expectedModel, baseline, inputFile: options.input, inputText: text,
      attempted: true, attemptedAt: new Date().toISOString(), cliAccepted: null, cliExitCode: null, cliErrorCode: null };
    await createDurable(exchangeAttemptPath(root, thread, attempt.attemptId), attempt);
    await replaceJson(exchangeHeadPath(root, thread), { schemaVersion: 1, threadId: thread, attemptId: attempt.attemptId });
    // The flushed intent and current pointer exist before the only queue invocation.
    let outcome;
    try { outcome = await run(codex, queueArgs(thread, text)); }
    catch { outcome = { exitCode: null, errorCode: 'SUBPROCESS_ERROR' }; }
    attempt.cliExitCode = Number.isInteger(outcome?.exitCode) ? outcome.exitCode : null;
    attempt.cliAccepted = attempt.cliExitCode === 0 ? true : (attempt.cliExitCode === null ? null : false);
    attempt.cliErrorCode = typeof outcome?.errorCode === 'string' ? outcome.errorCode : null;
    const diagnostics = safeCliDiagnostics(outcome?.diagnostics);
    if (diagnostics) {
      if (attempt.cliExitCode === 0) diagnostics.failureHint = null;
      attempt.cliDiagnostics = diagnostics;
    }
    await replaceJson(exchangeAttemptPath(root, thread, attempt.attemptId), attempt);
  });
  return observeExchange(root, thread, duration, attempt.attemptId);
}
