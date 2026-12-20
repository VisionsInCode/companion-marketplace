import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, readFile, readdir, realpath, unlink } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { assertLocalDestination } from './companion-core.mjs';
import { loadBinding, bindingPath, exchangeHeadPath, loadExchangeAttempt } from './exchange.mjs';
import { exchangeBaseline, inspectExchange } from './exchange-transcript.mjs';
import { acknowledgeRecovery, hasRecoveryAcknowledgement, inspectRecovery } from './exchange-recovery.mjs';
import { inspectChatIdle } from './handsfree-core.mjs';
import { withSendLock } from './send-lock.mjs';
import { replaceJson, writeJson, writeNew } from './voice-core.mjs';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const unavailable = 'The selected model is verified, but the retained binding cannot refresh yet. Keep voice off, let this chat finish, then reopen the companion.';
export class BindingRefreshError extends Error {}
async function optional(path) {
  try {
    const info = await lstat(path);
    if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1 || info.size > 16 * 1024 * 1024) throw new BindingRefreshError(unavailable);
    return await readFile(path);
  } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}
async function absentOwner(current, settledOperation = null) {
  if (!current) return true;
  const value = JSON.parse(current);
  if (value.operationId !== settledOperation &&
      (value.mode === true || value.audioReady === true || !['off', 'error', 'ready'].includes(value.phase))) return false;
  if (value.ownerPid === undefined) return false;
  if (!Number.isSafeInteger(value.ownerPid) || value.ownerPid <= 0) return false;
  // Closing the last adapter starts the old backend's 1500 ms idle shutdown.
  // Wait for verified process exit instead of immediately reattaching and keeping
  // it alive forever. A second observer keeps the owner present and refuses.
  const deadline = Date.now() + 2500;
  for (;;) {
    try { process.kill(value.ownerPid, 0); }
    catch (error) { return error.code === 'ESRCH'; }
    if (Date.now() >= deadline) return false;
    await delay(50);
  }
}

// Called only by an explicit open/activation or an operator refresh. It never
// captures, dispatches, changes the host model or edits an old attempt. The old
// operation must first satisfy the existing exact settlement + idle contract.
export async function refreshRetainedBinding(config, metadata, dependencies = {}) {
  const root = config.evidenceRoot, thread = config.threadId;
  await assertLocalDestination(root, join(config.projectRoot, '.local'));
  const retained = await loadBinding(root, thread);
  if (await realpath(retained.transcript) !== metadata.transcript) throw new BindingRefreshError(unavailable);
  if (retained.expectedModel === metadata.model) return { refreshed: false, binding: retained };
  const old = { ...config, transcript: retained.transcript, expectedModel: retained.expectedModel };
  const idle = dependencies.inspectChatIdle ?? inspectChatIdle;
  const recovery = dependencies.inspectRecovery ?? inspectRecovery;
  const settle = dependencies.acknowledgeRecovery ?? acknowledgeRecovery;
  // Never settle a reservation while this chat is working or has pending input.
  await idle(old);
  const previous = await recovery(old); let settledOperation = null;
  if (previous.required) {
    if (!previous.eligible || previous.kind !== 'orphan-before-dispatch') throw new BindingRefreshError(unavailable);
    const settlement = await settle(old, { token: previous.token, inspectIdle: () => idle(old) });
    settledOperation = settlement.operationId;
    if ((await recovery(old)).required) throw new BindingRefreshError(unavailable);
  } else {
    // A prior explicit refresh may have settled the exact orphan before a later
    // preflight failed. Revalidate that durable proof rather than infer safety
    // from the missing lock or discard its still-armed current pointer.
    const current = await optional(join(root, 'current.json'));
    if (current) {
      const value = JSON.parse(current);
      if (value.mode === true && ['armed', 'paused'].includes(value.phase) && /^[a-f0-9-]{36}$/.test(value.operationId ?? '')) {
        const marker = await optional(join(root, '.local', `operation-settlement-${value.operationId}.json`));
        if (marker && JSON.parse(marker).kind === 'settled-orphan-before-dispatch') {
          const settlement = await settle(old, { token: JSON.parse(marker).token, inspectIdle: () => idle(old) });
          settledOperation = settlement.operationId;
        }
      }
    }
  }
  return withSendLock(root, thread, async () => {
    const lockPath = join(root, 'operation-lock.json'), operationId = randomUUID();
    let reserved = false, publishing = false;
    const release = async () => {
      const owner = JSON.parse(await readFile(lockPath, 'utf8'));
      if (owner.operationId !== operationId || owner.kind !== 'binding-refresh' || owner.threadId !== thread)
        throw new BindingRefreshError(unavailable);
      await unlink(lockPath); reserved = false;
    };
    try {
      // Sharing the real operation reservation fences capture as well as sends.
      await writeJson(lockPath, { operationId, sessionId: randomUUID(), ownerPid: process.pid, threadId: thread,
        kind: 'binding-refresh', createdAt: new Date().toISOString() }); reserved = true;
      const bindingFile = bindingPath(root, thread), currentPath = join(root, 'current.json'), headPath = exchangeHeadPath(root, thread);
      const original = await optional(bindingFile), current = await optional(currentPath), head = await optional(headPath);
      if (!original || !(await absentOwner(current, settledOperation))) throw new BindingRefreshError(unavailable);
      const freshBinding = await loadBinding(root, thread);
      if (JSON.stringify(freshBinding) !== JSON.stringify(retained)) throw new BindingRefreshError(unavailable);
      if (head) {
        const attempt = await loadExchangeAttempt(root, thread), observation = await inspectExchange(attempt);
        if (!observation.completed && !observation.aborted && !(await hasRecoveryAcknowledgement(root, attempt))) throw new BindingRefreshError(unavailable);
      }
      const selected = dependencies.readMetadata ? await dependencies.readMetadata() : metadata;
      if (selected.model !== metadata.model || selected.transcript !== metadata.transcript) throw new BindingRefreshError(unavailable);
      const prefix = await exchangeBaseline(metadata.transcript, thread, retained.initialBaseline), proof = await idle(old);
      if (prefix.bytes !== proof.bytes || prefix.sha256 !== proof.sha256) throw new BindingRefreshError(unavailable);
      const archive = join(root, 'binding-history', `${thread}-${operationId}`), local = join(archive, '.local');
      await assertLocalDestination(archive, join(config.projectRoot, '.local'));
      await mkdir(local, { recursive: true });
      await writeNew(join(local, basename(bindingFile)), original);
      if (head) await writeNew(join(local, basename(headPath)), head);
      if (current) await writeNew(join(archive, 'current.json'), current);
      const copied = { [basename(bindingFile)]: digest(original), ...(head ? { [basename(headPath)]: digest(head) } : {}) };
      // The archive is a valid observer root for every preserved old attempt.
      const names = (await readdir(join(root, '.local'))).filter(name => new RegExp(`^exchange-${thread}-[a-f0-9-]{36}\\.json$`).test(name));
      if (names.length > 10000) throw new BindingRefreshError(unavailable);
      for (const name of names) {
        const bytes = await optional(join(root, '.local', name));
        if (!bytes) throw new BindingRefreshError(unavailable);
        const attempt = JSON.parse(bytes);
        if (attempt.expectedModel !== retained.expectedModel || attempt.transcript !== retained.transcript ||
            attempt.baseline?.bytes < retained.initialBaseline.bytes) continue;
        await loadExchangeAttempt(root, thread, attempt.attemptId);
        await writeNew(join(local, name), bytes); copied[name] = digest(bytes);
      }
      await writeJson(join(archive, 'refresh.json'), { schemaVersion: 1, threadId: thread, sourceRoot: root,
        previousModel: retained.expectedModel, selectedModel: metadata.model, transcript: metadata.transcript, files: copied,
        ...(current ? { currentSha256: digest(current) } : {}) });
      const finalProof = await idle(old);
      const finalMetadata = dependencies.readMetadata ? await dependencies.readMetadata() : metadata;
      if (finalProof.bytes !== proof.bytes || finalProof.sha256 !== proof.sha256 ||
          finalMetadata.model !== metadata.model || finalMetadata.transcript !== metadata.transcript ||
          !(await optional(bindingFile))?.equals(original) ||
          !sameOptional(await optional(headPath), head) || !sameOptional(await optional(currentPath), current)) throw new BindingRefreshError(unavailable);
      publishing = true;
      await replaceJson(bindingFile, { schemaVersion: 1, threadId: thread, transcript: metadata.transcript,
        expectedModel: metadata.model, initialBaseline: prefix, boundAt: new Date().toISOString(), previousBindingRoot: archive });
      // These are current pointers, preserved byte-for-byte in the archive.
      // All original attempts, recoveries and operation directories stay put.
      if (head) await unlink(headPath);
      if (current) await unlink(currentPath);
      await release();
      return { refreshed: true, archiveRoot: archive, binding: await loadBinding(root, thread) };
    } catch (error) {
      if (error instanceof BindingRefreshError) throw error;
      throw new BindingRefreshError(unavailable);
    } finally {
      // A partial publication keeps its reservation; never infer that it is safe.
      if (reserved && !publishing) await release();
    }
  });
}
const sameOptional = (left, right) => left === null && right === null || Buffer.isBuffer(left) && Buffer.isBuffer(right) && left.equals(right);
