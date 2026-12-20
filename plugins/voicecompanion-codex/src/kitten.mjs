import { createHash } from 'node:crypto';
import { lstat, readFile, readdir, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertLocalDestination } from './companion-core.mjs';
import { exactUtf8, sha256, under, writeJson, writeNew } from './voice-core.mjs';
import { runWorker } from './voice-worker.mjs';
import { KITTEN_DOWNLOADS, KITTEN_EXTRA_LEXICON, KITTEN_MODEL_FILES, KITTEN_RELEASE, KITTEN_RUNTIME_FILES, kittenVoice } from './kitten-catalog.mjs';

export async function kittenRuntimeFiles(root) {
  const files = [];
  const walk = async folder => {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      const path = join(folder, entry.name);
      if (entry.isDirectory()) await walk(path);
      else if (entry.isFile()) files.push(path);
      else throw new Error('Kitten dependencies require regular files and directories.');
    }
  };
  await walk(join(root, 'node_modules')); await walk(join(root, 'models'));
  return files.sort();
}

export async function verifyKittenManifest(file, localRoot) {
  const root = join(localRoot, 'kitten-deps');
  if (resolve(file) !== resolve(root, 'manifest.json')) throw new Error('Kitten requires the pinned .local/kitten-deps manifest.');
  await assertLocalDestination(file, localRoot);
  const manifest = JSON.parse(await readFile(file, 'utf8'));
  if (manifest.schemaVersion !== 1 || manifest.release !== KITTEN_RELEASE || resolve(manifest.root ?? '') !== resolve(root) ||
      !Array.isArray(manifest.downloads) || manifest.downloads.length !== KITTEN_DOWNLOADS.length ||
      !Array.isArray(manifest.runtimeFiles) || !manifest.runtimeFiles.length) throw new Error('Invalid pinned Kitten manifest.');
  for (const pin of KITTEN_DOWNLOADS) {
    const item = manifest.downloads.find(value => value.id === pin.id);
    if (!item || item.size !== pin.size || item.sha256 !== pin.sha256 || item.url !== pin.url ||
        resolve(item.path ?? '') !== resolve(root, 'downloads', pin.file)) throw new Error('Kitten download pins differ from the reviewed catalog.');
    await assertLocalDestination(item.path, localRoot);
    if (!(await lstat(item.path)).isFile() || (await stat(item.path)).size !== pin.size || await sha256(item.path) !== pin.sha256) throw new Error('Kitten download size or SHA-256 mismatch.');
  }
  const inventory = new Map();
  for (const item of manifest.runtimeFiles) {
    if (!item || !under(root, item.path) || !/^[a-f0-9]{64}$/.test(item.sha256 ?? '') || inventory.has(resolve(item.path))) throw new Error('Invalid Kitten runtime inventory.');
    await assertLocalDestination(item.path, root);
    if (!(await lstat(item.path)).isFile() || await sha256(item.path) !== item.sha256) throw new Error('Kitten runtime SHA-256 mismatch.');
    inventory.set(resolve(item.path), item.sha256);
  }
  const expected = [...Object.keys(KITTEN_RUNTIME_FILES), ...KITTEN_DOWNLOADS[2].members.map(name => `models/kitten-nano-en-v0_8-fp32/${name}`),
    'models/lexicon-en-us.txt', 'models/lexicon-extra.txt'];
  const actual = await kittenRuntimeFiles(root);
  if (actual.length !== expected.length || inventory.size !== expected.length || expected.some(name => !inventory.has(resolve(root, name))) ||
      actual.some(path => !inventory.has(resolve(path)))) throw new Error('Kitten runtime dependency closure changed.');
  for (const [name, hash] of Object.entries(KITTEN_RUNTIME_FILES)) {
    if (inventory.get(resolve(root, name)) !== hash) throw new Error('Kitten runtime differs from the pinned Sherpa 2.0.1 archive contents.');
  }
  for (const [name, hash] of Object.entries(KITTEN_MODEL_FILES)) {
    if (inventory.get(resolve(root, 'models', 'kitten-nano-en-v0_8-fp32', name)) !== hash) throw new Error('Kitten model differs from the pinned archive contents.');
  }
  if (await readFile(join(root, 'models', 'lexicon-extra.txt'), 'utf8') !== KITTEN_EXTRA_LEXICON ||
      inventory.get(resolve(root, 'models', 'lexicon-en-us.txt')) !== KITTEN_DOWNLOADS[3].sha256) throw new Error('Kitten lexicon differs from the reviewed source.');
  return manifest;
}

export function kittenDiagnosticFailure(result, stderr) {
  const unsupportedWords = /OOV word skipped:/.test(stderr);
  const failure = new Error(unsupportedWords ?
    'Kitten cannot render every word unchanged. Choose another installed voice explicitly; exact text is retained.' :
    'Kitten reported diagnostics; complete speech could not be verified. Exact text is retained.');
  failure.diagnostics = { exitCode: result.exitCode ?? null, errorCode: result.errorCode ?? null,
    stdoutBytes: result.stdoutBytes ?? null, stderrBytes: result.stderrBytes ?? null,
    reasonCode: unsupportedWords ? 'KITTEN_UNSUPPORTED_WORDS' : 'KITTEN_SPEECH_UNVERIFIED' };
  return failure;
}

export async function synthesizeKitten(text, prefix, { manifestPath, localRoot, voiceId, signal }, run = runWorker) {
  if (!exactUtf8(text) || !text.length || text.includes('\0')) throw new Error('Kitten requires nonempty exact UTF-8 text without NUL.');
  const voice = kittenVoice(voiceId), input = `${prefix}.txt`, output = `${prefix}.wav`;
  await assertLocalDestination(prefix, localRoot);
  await writeNew(input, text);
  const textSha256 = createHash('sha256').update(text, 'utf8').digest('hex');
  let manifest;
  try {
    signal?.throwIfAborted();
    manifest = await verifyKittenManifest(manifestPath, localRoot);
    signal?.throwIfAborted();
    const request = `${prefix}.request.json`;
    await writeJson(request, { manifestPath, localRoot, input, output, voiceId: voice.id, textSha256, textBytes: Buffer.byteLength(text) });
    const worker = fileURLToPath(new URL('./voice/kitten-worker.cjs', import.meta.url));
    const stderrFile = `${prefix}.stderr.txt`;
    const result = await run(process.execPath, [worker, '--request', request], { cwd: dirname(worker), signal, stderrFile });
    signal?.throwIfAborted();
    if (result.stderrBytes > 0) {
      let stderr = '';
      try { if ((await stat(stderrFile)).size <= 1048576) stderr = await readFile(stderrFile, 'utf8'); } catch { }
      throw kittenDiagnosticFailure(result, stderr);
    }
    const diagnostics = JSON.parse(result.stdout);
    if (diagnostics.ok !== true || diagnostics.voiceId !== voice.id || diagnostics.sid !== voice.sid || diagnostics.textSha256 !== textSha256 ||
        diagnostics.textBytes !== Buffer.byteLength(text) || !Number.isInteger(diagnostics.sampleRate) || diagnostics.sampleRate <= 0 ||
        !Number.isSafeInteger(diagnostics.samples) || diagnostics.samples <= 0 || (await stat(output)).size !== 44 + diagnostics.samples * 2 ||
        await sha256(output) !== diagnostics.audioSha256) throw new Error('Kitten did not prove synthesis of the exact requested input.');
    await writeJson(`${prefix}.worker.json`, { ok: true, engine: 'kitten', release: manifest.release, voiceId: voice.id,
      textSha256, textBytes: Buffer.byteLength(text), diagnostics });
    return output;
  } catch (error) {
    await writeJson(`${prefix}.worker.json`, { ok: false, engine: 'kitten', release: manifest?.release ?? null, voiceId: voice.id,
      textSha256, textBytes: Buffer.byteLength(text), diagnostics: error.diagnostics ?? null });
    throw error;
  }
}
