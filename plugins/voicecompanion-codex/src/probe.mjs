import { mkdir, open, readFile, rename, writeFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { threadId, assertSendAllowed, expectedModel, promptFor, queueArgs, runCodex, executable, waitSeconds, UUID } from './contract.mjs';
import { baselineFor, inspectTranscript } from './transcript.mjs';
import { bindingPath, withSendLock, evidenceExists } from './send-lock.mjs';

export const evidencePath = (root, thread) => join(root, '.local', `attempt-${threadId(thread)}.json`);
async function save(path, value) {
  const temporary = `${path}.${process.pid}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, JSON.stringify(value, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    await rename(temporary, path);
  } finally { await unlink(temporary).catch(error => { if (error.code !== 'ENOENT') throw error; }); }
}
export async function loadAttempt(root, thread) {
  let attempt;
  try { attempt = JSON.parse(await readFile(evidencePath(root, thread), 'utf8')); }
  catch { throw new Error('Readable attempt evidence is required; observe never sends or recreates it.'); }
  if (attempt.schemaVersion !== 1 || attempt.threadId !== threadId(thread) || !UUID.test(attempt.nonce ?? '') ||
      typeof attempt.transcript !== 'string' || !Number.isSafeInteger(attempt.baseline?.bytes) || attempt.baseline.bytes < 1 ||
      !/^[a-f0-9]{64}$/.test(attempt.baseline?.sha256 ?? '') || attempt.attempted !== true) {
    throw new Error('Attempt evidence is invalid; refusing to infer results.');
  }
  expectedModel(attempt.expectedModel);
  return attempt;
}
export function report(attempt, observation) {
  return { threadId: attempt.threadId, attempted: attempt.attempted,
    cliAccepted: attempt.cliAccepted, cliExitCode: attempt.cliExitCode, cliErrorCode: attempt.cliErrorCode,
    observedUserMessage: observation.observedUserMessage, acknowledged: observation.acknowledged,
    executionModel: observation.executionModel, expectedModel: attempt.expectedModel,
    priorContextModel: attempt.baseline.priorContextModel,
    desktopPickerVerification: 'pending; expected-model is user-reported and does not verify the picker',
    probe: { nonce: attempt.nonce, text: promptFor(attempt.nonce) }, reply: observation.reply };
}
export async function observe(root, thread, seconds = 30) {
  const duration = waitSeconds(seconds);
  const attempt = await loadAttempt(root, thread);
  const deadline = Date.now() + duration * 1000;
  let observation;
  do {
    observation = await inspectTranscript(attempt);
    if (observation.acknowledged || Date.now() >= deadline) break;
    await delay(Math.min(250, Math.max(0, deadline - Date.now())));
  } while (true);
  const latest = await loadAttempt(root, thread);
  const output = report(latest, observation);
  const observationFile = join(root, '.local', `probe-observation-${threadId(thread)}-${randomUUID()}.json`);
  // Observation never replaces the send-owned evidence, including historical observations.
  const file = await open(observationFile, 'wx', 0o600);
  try {
    await file.writeFile(JSON.stringify({ observedAt: new Date().toISOString(), ...output }, null, 2) + '\n');
    await file.sync();
  } finally { await file.close(); }
  return { ...output, observationFile };
}
export async function probe(root, options, run = runCodex) {
  const thread = assertSendAllowed(options.thread);
  const expected = expectedModel(options.expectedModel);
  const seconds = waitSeconds(options.waitSeconds);
  const codex = await executable(options.codex);
  await withSendLock(root, thread, async () => {
    if (await evidenceExists(bindingPath(root, thread))) throw new Error('This chat has an exchange binding. Use send-text or observe-exchange; legacy probe is refused.');
    const baseline = await baselineFor(options.transcript, thread, expected);
    const attempt = { schemaVersion: 1, threadId: thread, nonce: randomUUID(), transcript: options.transcript,
      expectedModel: expected, baseline, attempted: true, attemptedAt: new Date().toISOString(),
      cliAccepted: null, cliExitCode: null, cliErrorCode: null };
    await mkdir(join(root, '.local'), { recursive: true });
    let file;
    try { file = await open(evidencePath(root, thread), 'wx', 0o600); }
    catch (error) {
      if (error.code === 'EEXIST') throw new Error('An attempt already exists for this thread. Use observe; never retry an ambiguous send.');
      throw error;
    }
    try { await file.writeFile(JSON.stringify(attempt, null, 2) + '\n'); await file.sync(); }
    finally { await file.close(); }
    // The durable attempt exists before the one permitted subprocess invocation.
    let outcome;
    try { outcome = await run(codex, queueArgs(thread, promptFor(attempt.nonce))); }
    catch { outcome = { exitCode: null, errorCode: 'SUBPROCESS_ERROR' }; }
    attempt.cliAccepted = outcome.exitCode === 0 ? true : (Number.isInteger(outcome.exitCode) ? false : null);
    attempt.cliExitCode = outcome.exitCode;
    attempt.cliErrorCode = outcome.errorCode;
    await save(evidencePath(root, thread), attempt);
  });
  return observe(root, thread, seconds);
}
