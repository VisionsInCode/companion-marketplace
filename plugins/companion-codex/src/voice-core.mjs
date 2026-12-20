import { createHash, randomUUID } from 'node:crypto';
import { open, readFile, mkdir, rename, unlink, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { isAbsolute, join, relative, sep } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

export const MAX_SECONDS = 120;
export const MAX_AUDIO_BYTES = 44 + 16000 * 2 * MAX_SECONDS;
export const MAX_TEXT_BYTES = 262144;
const WINDOWS_RENAME_RETRY_MS = [10, 25, 50, 100, 200];
const WINDOWS_SHARING_ERRORS = new Set(['EPERM', 'EACCES', 'EBUSY']);
export function under(root, file) {
  const path = relative(root, file);
  return isAbsolute(file) && path !== '' && !isAbsolute(path) && path !== '..' && !path.startsWith(`..${sep}`);
}
export async function writeNew(file, data) {
  const handle = await open(file, 'wx', 0o600);
  try { await handle.writeFile(data); await handle.sync(); } finally { await handle.close(); }
}
export async function writeJson(file, value) { await writeNew(file, JSON.stringify(value, null, 2) + '\n'); }
async function publishFile(temporary, file) {
  for (let attempt = 0; ; attempt++) {
    try { await rename(temporary, file); return; }
    catch (error) {
      const wait = WINDOWS_RENAME_RETRY_MS[attempt];
      if (process.platform !== 'win32' || wait === undefined || !WINDOWS_SHARING_ERRORS.has(error.code)) throw error;
      // Both paths stay in place while a Windows reader releases the file.
      // Retry only the failed atomic rename of the already-flushed temporary file.
      await delay(wait);
    }
  }
}
export async function replaceJson(file, value) {
  const temp = `${file}.${randomUUID()}.tmp`;
  try { await writeJson(temp, value); await publishFile(temp, file); }
  finally { await unlink(temp).catch(error => { if (error.code !== 'ENOENT') throw error; }); }
}
export async function readJson(file) { return JSON.parse(await readFile(file, 'utf8')); }
export function exactText(bytes) {
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
}
export function exactUtf8(text) {
  return typeof text === 'string' && Buffer.from(text, 'utf8').toString('utf8') === text;
}
export function validateText(text) {
  if (typeof text !== 'string' || text.length === 0 || text.includes('\0') || Buffer.byteLength(text) > MAX_TEXT_BYTES) {
    throw new Error('Text must be nonempty UTF-8 without NUL, at most 256 KiB.');
  }
  // JSON can contain lone surrogates; UTF-8 files cannot preserve those code units.
  if (!exactUtf8(text)) throw new Error('Text contains an invalid Unicode surrogate.');
  return text;
}
export function validateWav(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 46 || bytes.length > MAX_AUDIO_BYTES ||
      bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.readUInt32LE(4) !== bytes.length - 8 ||
      bytes.toString('ascii', 8, 12) !== 'WAVE' || bytes.toString('ascii', 12, 16) !== 'fmt ' ||
      bytes.readUInt32LE(16) !== 16 || bytes.readUInt16LE(20) !== 1 || bytes.readUInt16LE(22) !== 1 ||
      bytes.readUInt32LE(24) !== 16000 || bytes.readUInt32LE(28) !== 32000 || bytes.readUInt16LE(32) !== 2 ||
      bytes.readUInt16LE(34) !== 16 || bytes.toString('ascii', 36, 40) !== 'data' ||
      bytes.readUInt32LE(40) !== bytes.length - 44 || (bytes.length - 44) % 2) {
    throw new Error('Audio must be one 16 kHz mono PCM16 WAV, at most 120 seconds.');
  }
  return bytes;
}
export function canonicalFinalText(observation) {
  if (observation?.completed !== true || observation.state !== 'completed' || observation.ambiguous === true ||
      observation.taskCompleteObserved !== true ||
      !Array.isArray(observation.finalAnswerMessages) || !observation.finalAnswerMessages.length) {
    throw new Error('Speech requires canonical final output, matching completion, and matching execution model.');
  }
  const blocks = observation.finalAnswerMessages.flatMap(message => {
    if (message.phase !== 'final_answer' || !Array.isArray(message.blocks) || !message.blocks.length) throw new Error('Invalid final output.');
    return message.blocks.map(block => {
      if (block.type !== 'output_text' || typeof block.text !== 'string') throw new Error('Invalid final output block.');
      return block.text;
    });
  });
  return blocks.join('');
}
export function finalText(observation) {
  if (observation?.executionModel?.status !== 'match') throw new Error('Speech requires a matching execution model.');
  const text = canonicalFinalText(observation);
  if (!exactUtf8(text)) throw new Error('Speech requires canonical text that roundtrips exactly through UTF-8.');
  return text;
}
export async function sha256(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}
export async function verifyWhisperManifest(file, localRoot) {
  if (!under(localRoot, file)) throw new Error('Whisper manifest must be inside this project’s ignored .local directory.');
  const manifest = await readJson(file);
  if (manifest.schemaVersion !== 1 || typeof manifest.release !== 'string' || !manifest.release ||
      typeof manifest.source !== 'string' || !manifest.source.startsWith('https://github.com/ggml-org/whisper.cpp/') ||
      !Array.isArray(manifest.runtimeFiles ?? [])) throw new Error('Invalid pinned whisper.cpp manifest.');
  for (const artifact of [manifest.executable, manifest.model, ...(manifest.runtimeFiles ?? []), ...(manifest.archive ? [manifest.archive] : [])]) {
    if (!artifact || !under(localRoot, artifact.path) || !/^[a-f0-9]{64}$/.test(artifact.sha256 ?? '') ||
        !(await stat(artifact.path)).isFile() || await sha256(artifact.path) !== artifact.sha256) {
      throw new Error('A pinned whisper.cpp artifact is missing, outside .local, or has a SHA-256 mismatch.');
    }
  }
  return manifest;
}
export async function operation(root, action) {
  await mkdir(root, { recursive: true });
  const lock = join(root, 'operation-lock.json');
  try { await writeJson(lock, { operationId: randomUUID(), startedAt: new Date().toISOString() }); }
  catch (error) {
    if (error.code === 'EEXIST') throw new Error('A voice operation is active or left an uncertain crash lock. Observe only; never delete evidence to retry.');
    throw error;
  }
  try { return await action(); } finally { await unlink(lock); }
}
