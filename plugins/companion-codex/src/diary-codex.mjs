import { lstat, readdir, realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import { isAbsolute, join, normalize } from 'node:path';

const rolloutName = /^rollout-.*-([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})\.jsonl$/i;
const year = /^\d{4}$/, calendarPart = /^\d{2}$/;
const pathMatches = (a, b) => process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
const withoutDevicePrefix = value => process.platform === 'win32' && value.startsWith('\\\\?\\') ? value.slice(4) : value;

export function codexDiaryHome({ env = process.env, home = homedir() } = {}) {
  const value = env.CODEX_HOME || join(home, '.codex');
  return isAbsolute(value) && !/^[\\/]{2}/.test(value) ? normalize(value) : null;
}

async function directory(path) {
  try {
    if (!(await lstat(path)).isDirectory() || !pathMatches(path, withoutDevicePrefix(await realpath(path)))) return [];
    return await readdir(path, { withFileTypes: true });
  } catch { return []; }
}

// The active tree uses date directories and the archive is flat. Only exact
// rollout filenames below these canonical local directories become candidates.
export async function discoverDiaryRollouts(home) {
  if (!home) return [];
  const found = new Map();
  const add = (dir, files) => {
    for (const item of files) {
      const match = item.isFile() && rolloutName.exec(item.name);
      if (!match) continue;
      const id = match[1].toLowerCase();
      if (!found.has(id)) found.set(id, { id, transcript: join(dir, item.name) });
    }
  };
  const sessions = join(home, 'sessions');
  for (const y of await directory(sessions)) {
    if (!y.isDirectory() || !year.test(y.name)) continue;
    const yearDir = join(sessions, y.name);
    for (const m of await directory(yearDir)) {
      if (!m.isDirectory() || !calendarPart.test(m.name)) continue;
      const monthDir = join(yearDir, m.name);
      for (const d of await directory(monthDir)) {
        if (!d.isDirectory() || !calendarPart.test(d.name)) continue;
        const dayDir = join(monthDir, d.name);
        add(dayDir, await directory(dayDir));
      }
    }
  }
  const archive = join(home, 'archived_sessions');
  add(archive, await directory(archive));
  return [...found.values()];
}
