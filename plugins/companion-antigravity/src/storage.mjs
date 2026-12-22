import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

export function resolveDataDir(argv = process.argv.slice(2), env = process.env) {
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--data-dir=')) {
      const value = arg.slice('--data-dir='.length).trim();
      if (value) return resolve(value);
    } else if (arg === '--data-dir' && argv[i + 1]?.trim()) {
      return resolve(argv[i + 1].trim());
    }
  }
  if (typeof env.PLUGIN_DATA === 'string' && env.PLUGIN_DATA.trim()) {
    return resolve(env.PLUGIN_DATA.trim());
  }
  if (typeof env.COMPANION_DATA_DIR === 'string' && env.COMPANION_DATA_DIR.trim()) {
    return resolve(env.COMPANION_DATA_DIR.trim());
  }
  return join(homedir(), '.gemini', 'config', 'plugin-data', 'companion');
}

export async function ensureDir(dir) {
  await mkdir(dir, { recursive: true });
}

export async function readJsonSafe(filePath, maxBytes = 256 * 1024) {
  try {
    const buf = await readFile(filePath);
    if (buf.byteLength > maxBytes) return { ok: false, error: 'too-large', data: null };
    const text = buf.toString('utf8').replace(/^\uFEFF/, '');
    return { ok: true, error: null, data: JSON.parse(text) };
  } catch (error) {
    if (error?.code === 'ENOENT') return { ok: false, error: 'not-found', data: null };
    return { ok: false, error: 'invalid', data: null };
  }
}

export async function writeJsonAtomic(filePath, value) {
  await ensureDir(dirname(filePath));
  const temp = `${filePath}.${process.pid}.${randomUUID()}.tmp`;
  const payload = `${JSON.stringify(value, null, 2)}\n`;
  try {
    await writeFile(temp, payload, 'utf8');
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        await rename(temp, filePath);
        return;
      } catch (err) {
        if (attempt === 4 || (err?.code !== 'EPERM' && err?.code !== 'EBUSY' && err?.code !== 'EACCES')) {
          throw err;
        }
        await new Promise(r => setTimeout(r, 20 * (attempt + 1)));
      }
    }
  } finally {
    await unlink(temp).catch(() => {});
  }
}

export function localDateKey(date = new Date()) {
  const pad = n => String(n).padStart(2, '0');
  return `${String(date.getFullYear()).padStart(4, '0')}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
