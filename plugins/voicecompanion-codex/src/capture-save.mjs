import { randomUUID, createHash } from 'node:crypto';
import { lstat, mkdir, readFile } from 'node:fs/promises';
import { basename, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertLocalDestination } from './companion-core.mjs';
import { under, writeJson } from './voice-core.mjs';
import { runWorker } from './voice-worker.mjs';

export const MAX_CAPTURE_BYTES = 20 * 1024 * 1024;
const helper = fileURLToPath(new URL('./voice/capture-save.ps1', import.meta.url));
export function getCaptureStatus(platform = process.platform) {
  return { supported: platform === 'win32', kinds: ['camera', 'screen'], mode: 'save-for-manual-attachment',
    message: platform === 'win32' ? 'Capture runs only after an explicit action while Voice is off. Images stay in .local for manual attachment.' :
      'Camera and primary-screen capture require Windows. No device was opened.' };
}

export async function capturePreview(kind, saved, localRoot) {
  if (!saved || saved.kind !== kind || !isAbsolute(saved.path ?? '') || !under(localRoot, saved.path) ||
      !['image/jpeg', 'image/png'].includes(saved.mimeType) || !Number.isSafeInteger(saved.bytes) || saved.bytes <= 0 || saved.bytes > MAX_CAPTURE_BYTES ||
      !Number.isSafeInteger(saved.width) || saved.width <= 0 || !Number.isSafeInteger(saved.height) || saved.height <= 0 ||
      !/^[a-f0-9]{64}$/.test(saved.sha256 ?? '')) throw new Error('Invalid bounded local image evidence.');
  await assertLocalDestination(saved.path, localRoot);
  const bytes = await readFile(saved.path);
  if (bytes.length !== saved.bytes || createHash('sha256').update(bytes).digest('hex') !== saved.sha256) throw new Error('Saved image evidence changed.');
  return { kind, path: saved.path, mimeType: saved.mimeType, width: saved.width, height: saved.height, bytes: saved.bytes, sha256: saved.sha256,
    ...(bytes.length <= 2 * 1024 * 1024 ? { preview: { mimeType: saved.mimeType, base64: bytes.toString('base64') } } : {}) };
}

export function jpegDimensions(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 4 || bytes.length > MAX_CAPTURE_BYTES || bytes.readUInt16BE(0) !== 0xffd8 ||
      bytes.readUInt16BE(bytes.length - 2) !== 0xffd9) throw new Error('Capture did not produce a bounded JPEG image.');
  let offset = 2;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset++] !== 0xff) throw new Error('Invalid JPEG marker.');
    while (bytes[offset] === 0xff) offset++;
    if (offset + 3 > bytes.length) throw new Error('Invalid JPEG marker length.');
    const marker = bytes[offset++];
    if (marker === 0xd9 || marker === 0xda) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    const length = bytes.readUInt16BE(offset);
    if (length < 2 || offset + length > bytes.length) throw new Error('Invalid JPEG segment.');
    if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
      if (length < 8) throw new Error('Invalid JPEG dimensions.');
      const height = bytes.readUInt16BE(offset + 3), width = bytes.readUInt16BE(offset + 5);
      if (!width || !height || width > 32768 || height > 32768 || width * height > 80000000) throw new Error('Capture dimensions exceed the local preview limit.');
      return { width, height };
    }
    offset += length;
  }
  throw new Error('Capture JPEG dimensions could not be verified.');
}

// Callers enforce VoiceOff and explicit action. This function performs exactly
// one local capture; it has no upload, chat, clipboard, playback, or retry path.
export async function captureAndSave(kind, { localRoot, signal, run = runWorker, platform = process.platform, systemRoot = process.env.SystemRoot } = {}) {
  if (!['camera', 'screen'].includes(kind)) throw new Error('Choose camera or screen capture.');
  if (platform !== 'win32' || !systemRoot) throw new Error('Local image capture requires Windows; no device was opened.');
  if (!isAbsolute(localRoot ?? '') || basename(localRoot) !== '.local') throw new Error('Capture requires this project’s absolute .local root.');
  signal?.throwIfAborted();
  const root = join(localRoot, 'captures');
  await assertLocalDestination(root, localRoot);
  await mkdir(root, { recursive: true });
  const id = randomUUID(), prefix = join(root, `capture-${id}`), path = `${prefix}.jpg`, request = `${prefix}.request.json`;
  await assertLocalDestination(path, localRoot);
  await writeJson(request, { kind, localRoot, id });
  try {
    signal?.throwIfAborted();
    await run(join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
      ['-NoLogo', '-NoProfile', '-NonInteractive', '-STA', '-File', helper, '-Action', 'Capture', '-RequestFile', request],
      { signal, timeout: 30000 });
    signal?.throwIfAborted();
    await assertLocalDestination(path, localRoot);
    const info = await lstat(path);
    if (!info.isFile() || info.isSymbolicLink() || info.size > MAX_CAPTURE_BYTES) throw new Error('Capture output is not a bounded regular image file.');
    const bytes = await readFile(path), dimensions = jpegDimensions(bytes);
    const result = { kind, path, mimeType: 'image/jpeg', ...dimensions, bytes: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex') };
    await writeJson(`${prefix}.capture.json`, { ok: true, ...result });
    return result;
  } catch (error) {
    await writeJson(`${prefix}.capture.json`, { ok: false, kind, code: signal?.aborted ? 'CAPTURE_ABORTED' : 'CAPTURE_FAILED',
      message: 'Capture failed or permission was unavailable. Local evidence is retained; no retry occurs.' });
    throw new Error(signal?.aborted ? 'Local image capture was cancelled. No retry occurs.' :
      'Local image capture failed. Check Windows camera permissions or the interactive primary display. No retry occurs.');
  }
}
