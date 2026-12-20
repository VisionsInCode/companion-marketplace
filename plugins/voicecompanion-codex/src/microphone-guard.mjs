import { lstat, mkdir, open } from 'node:fs/promises';
import { basename, isAbsolute, join, parse, sep } from 'node:path';

const quarantineMs = 4000; // Longer than the native worker's stop/lease watchdog.

export async function plainPath(path, directory) {
  const info = await lstat(path).catch(error => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
  if (info && (info.isSymbolicLink() || (directory ? !info.isDirectory() : !info.isFile() || info.nlink !== 1))) {
    throw new Error('Local Companion files require an ordinary path.');
  }
  return info;
}

export async function plainDirectory(path, create = false) {
  const root = parse(path).root;
  let cursor = root;
  for (const part of path.slice(root.length).split(sep).filter(Boolean)) {
    cursor = join(cursor, part);
    if (await plainPath(cursor, true)) continue;
    if (!create) return false;
    try { await mkdir(cursor, { mode: 0o700 }); }
    catch (error) { if (error.code !== 'EEXIST') throw error; }
    if (!await plainPath(cursor, true)) throw new Error('Local Companion directory could not be created.');
  }
  return true;
}

export async function plainStateFile(path, create) {
  if (await plainPath(path, false)) return true;
  if (!create) return false;
  try { await (await open(path, 'wx', 0o600)).close(); }
  catch (error) { if (error.code !== 'EEXIST') throw error; }
  return Boolean(await plainPath(path, false));
}

export async function acquireNativeMicrophone(localRoot, { now = Date.now } = {}) {
  if (!isAbsolute(localRoot) || basename(localRoot) !== '.local') throw new Error('A local Companion microphone root is required.');
  const directory = join(localRoot, 'user');
  await plainDirectory(directory, true);
  const file = join(directory, 'microphone.sqlite');
  await plainStateFile(file, true);
  for (const suffix of ['-journal', '-wal', '-shm']) await plainPath(file + suffix, false);
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(file);
  const refusal = (code, message) => Object.assign(new Error(message), { code, deviceClosed: true, processExited: true, workerNotStarted: true });
  try {
    // Exclusive locking mode retains the process-owned lock across commits.
    // The durable marker makes the next owner wait out an unconfirmed crash.
    db.exec('PRAGMA busy_timeout=0; PRAGMA locking_mode=EXCLUSIVE; BEGIN EXCLUSIVE');
    db.exec('CREATE TABLE IF NOT EXISTS lease (slot INTEGER PRIMARY KEY CHECK(slot=1), safe_after INTEGER)');
    const previous = db.prepare('SELECT safe_after FROM lease WHERE slot=1').get();
    const mark = db.prepare('INSERT INTO lease VALUES (1, ?) ON CONFLICT(slot) DO UPDATE SET safe_after=excluded.safe_after');
    if (previous?.safe_after === null || previous?.safe_after > now()) {
      if (previous.safe_after === null) mark.run(now() + quarantineMs);
      db.exec('COMMIT');
      throw refusal('MICROPHONE_CLOSING', 'The previous Companion microphone operation did not confirm closure. Wait a few seconds before starting again.');
    }
    mark.run(null);
    db.exec('COMMIT');
    let released = false;
    return verified => {
      if (released) return;
      released = true;
      try {
        if (verified) db.exec('DELETE FROM lease');
        else mark.run(now() + quarantineMs);
      } finally { db.close(); }
    };
  } catch (error) {
    db.close();
    if ((error.errcode & 0xff) === 5) throw refusal('MICROPHONE_BUSY', 'The microphone is in use by another Companion operation.');
    throw error;
  }
}
