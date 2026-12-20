import { mkdir, open, stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { threadId } from './contract.mjs';

export const bindingPath = (root, thread) => join(root, '.local', `binding-${threadId(thread)}.json`);
export const exchangeLockPath = (root, thread) => join(root, '.local', `exchange-lock-${threadId(thread)}.json`);
export async function evidenceExists(path) {
  try { await stat(path); return true; }
  catch (error) { if (error.code === 'ENOENT') return false; throw error; }
}
// Shared by binding, legacy diagnostics, and text exchanges. A hard crash leaves the lock.
export async function withSendLock(root, thread, action) {
  await mkdir(join(root, '.local'), { recursive: true });
  let file;
  try { file = await open(exchangeLockPath(root, thread), 'wx', 0o600); }
  catch (error) {
    if (error.code === 'EEXIST') throw new Error('A send lock exists. Observe only; a crashed operation requires a new recovery decision, never deletion to retry.');
    throw error;
  }
  try {
    await file.writeFile(JSON.stringify({ threadId: threadId(thread), operationId: randomUUID() }) + '\n');
    await file.sync();
  } finally { await file.close(); }
  try { return await action(); }
  finally { await unlink(exchangeLockPath(root, thread)); }
}
