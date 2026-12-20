import { createHash, randomUUID } from 'node:crypto';
import { lstat, readFile, readdir, stat } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertLocalDestination } from './companion-core.mjs';
import { exactUtf8, sha256, under, writeJson, writeNew } from './voice-core.mjs';
import { runWorker } from './voice-worker.mjs';
import { KOKORO_DOWNLOADS, KOKORO_EXTRA_LEXICON, kokoroVoice } from './kokoro-catalog.mjs';
import { createWarmKokoroProcess } from './kokoro-warm.mjs';

export async function kokoroRuntimeFiles(root) {
  const files = [];
  const walk = async folder => {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      const path = join(folder, entry.name);
      if (entry.isDirectory()) await walk(path);
      else if (entry.isFile()) files.push(path);
      else throw new Error('Kokoro dependencies must contain regular files and directories only.');
    }
  };
  await walk(join(root, 'node_modules')); await walk(join(root, 'models'));
  return files.sort();
}

export async function verifyKokoroManifest(file, localRoot) {
  const root = join(localRoot, 'kokoro-deps');
  if (resolve(file) !== resolve(root, 'manifest.json')) throw new Error('Kokoro requires the pinned project .local/kokoro-deps manifest.');
  await assertLocalDestination(file, localRoot);
  const manifest = JSON.parse(await readFile(file, 'utf8'));
  if (manifest.schemaVersion !== 1 || manifest.release !== 'kokoro-en-v0_19/sherpa-onnx-1.12.20' ||
      resolve(manifest.root ?? '') !== resolve(root) || !Array.isArray(manifest.downloads) || manifest.downloads.length !== KOKORO_DOWNLOADS.length ||
      !Array.isArray(manifest.runtimeFiles) || !manifest.runtimeFiles.length) throw new Error('Invalid pinned Kokoro manifest.');
  for (const pin of KOKORO_DOWNLOADS) {
    const artifact = manifest.downloads.find(value => value.id === pin.id);
    if (!artifact || artifact.sha256 !== pin.sha256 || artifact.size !== pin.size || artifact.url !== pin.url ||
        resolve(artifact.path ?? '') !== resolve(root, 'downloads', pin.file)) throw new Error('Kokoro download pins differ from the reviewed catalog.');
    await assertLocalDestination(artifact.path, localRoot);
    if ((await stat(artifact.path)).size !== pin.size || await sha256(artifact.path) !== pin.sha256) throw new Error('Kokoro download size or SHA-256 mismatch.');
  }
  const inventory = new Map();
  for (const artifact of manifest.runtimeFiles) {
    if (!artifact || !under(root, artifact.path) || !/^[a-f0-9]{64}$/.test(artifact.sha256 ?? '') || inventory.has(resolve(artifact.path))) throw new Error('Invalid Kokoro runtime inventory.');
    await assertLocalDestination(artifact.path, root);
    if (!(await lstat(artifact.path)).isFile() || await sha256(artifact.path) !== artifact.sha256) throw new Error('Kokoro runtime SHA-256 mismatch.');
    inventory.set(resolve(artifact.path), artifact);
  }
  const actual = await kokoroRuntimeFiles(root);
  if (actual.length !== inventory.size || actual.some(path => !inventory.has(resolve(path)))) throw new Error('Kokoro runtime dependency closure changed.');
  for (const required of ['node_modules/sherpa-onnx-node/addon.js', 'node_modules/sherpa-onnx-node/package.json',
    'node_modules/sherpa-onnx-win-x64/sherpa-onnx.node', 'node_modules/sherpa-onnx-win-x64/onnxruntime.dll',
    'models/kokoro-en-v0_19/model.onnx', 'models/kokoro-en-v0_19/voices.bin', 'models/kokoro-en-v0_19/tokens.txt',
    'models/kokoro-en-v0_19/LICENSE', 'models/kokoro-en-v0_19/espeak-ng-data/phondata',
    'models/lexicon-en-us.txt', 'models/lexicon-extra.txt']) {
    if (!inventory.has(resolve(root, required))) throw new Error('Kokoro runtime dependency is missing.');
  }
  if (await readFile(join(root, 'models', 'lexicon-extra.txt'), 'utf8') !== KOKORO_EXTRA_LEXICON) throw new Error('Kokoro extra pronunciations differ from the reviewed source.');
  return manifest;
}

export async function synthesizeKokoro(text, prefix, { manifestPath, localRoot, voiceId }, run = runWorker) {
  if (!exactUtf8(text) || !text.length || text.includes('\0')) throw new Error('Kokoro speech requires nonempty exact UTF-8 text without NUL.');
  const voice = kokoroVoice(voiceId), input = `${prefix}.txt`, output = `${prefix}.wav`;
  await assertLocalDestination(prefix, localRoot);
  // Retain the original final before validating dependencies or starting any worker.
  await writeNew(input, text);
  const textSha256 = createHash('sha256').update(text, 'utf8').digest('hex');
  let manifest;
  try {
    manifest = await verifyKokoroManifest(manifestPath, localRoot);
    const request = `${prefix}.request.json`;
    await writeJson(request, { manifestPath, localRoot, input, output, voiceId: voice.id });
    const worker = fileURLToPath(new URL('./voice/kokoro-worker.cjs', import.meta.url));
    const result = await run(process.execPath, [worker, '--request', request], { cwd: dirname(worker) });
    // Native unknown-word/token diagnostics are evidence of potentially partial speech.
    if (result.stderrBytes > 0) throw new Error('Kokoro reported speech diagnostics; full speech could not be verified. Exact text is retained.');
    const diagnostics = JSON.parse(result.stdout);
    if (diagnostics.ok !== true || diagnostics.voiceId !== voice.id || diagnostics.sid !== voice.sid || diagnostics.textSha256 !== textSha256 ||
        diagnostics.textBytes !== Buffer.byteLength(text) || !Number.isFinite(diagnostics.sampleRate) || diagnostics.sampleRate <= 0 ||
        !Number.isFinite(diagnostics.samples) || diagnostics.samples <= 0 || (await stat(output)).size !== 44 + diagnostics.samples * 2) {
      throw new Error('Kokoro did not prove synthesis of the exact requested input.');
    }
    await writeJson(`${prefix}.worker.json`, { ok: true, engine: 'kokoro', release: manifest.release, voiceId: voice.id, sid: voice.sid,
      textSha256, textBytes: Buffer.byteLength(text), audioSha256: await sha256(output),
      modelSha256: manifest.runtimeFiles.find(value => relative(manifest.root, value.path).replaceAll('\\', '/') === 'models/kokoro-en-v0_19/model.onnx').sha256,
      diagnostics: { ...diagnostics, stdout: undefined } });
    return output;
  } catch (error) {
    await writeJson(`${prefix}.worker.json`, { ok: false, engine: 'kokoro', release: manifest?.release ?? null, voiceId: voice.id, sid: voice.sid,
      textSha256, textBytes: Buffer.byteLength(text), error: String(error.message), diagnostics: error.diagnostics ?? null });
    throw error;
  }
}

// One controller owns this isolated renderer. Each new worker verifies all pins;
// requests trust its resident model and pinned assets immutable until idle expiry.
// Manifest changes invalidate the worker. No failed request is replayed.
export function createKokoroRenderer({ manifestPath, localRoot }, dependencies = {}) {
  const warm = createWarmKokoroProcess({ manifestPath, localRoot }, dependencies);
  let preparation = null;
  return {
    prepare(options) { preparation = warm.prepare(options); preparation.catch(() => {}); return preparation; },
    async synthesize(text, prefix, voiceId, { signal } = {}) {
      signal?.throwIfAborted();
      if (!exactUtf8(text) || !text.length || text.includes('\0')) throw new Error('Kokoro speech requires nonempty exact UTF-8 text without NUL.');
      const started = performance.now(), voice = kokoroVoice(voiceId), input = `${prefix}.txt`, output = `${prefix}.wav`;
      await assertLocalDestination(prefix, localRoot);
      await writeNew(input, text);
      const requestId = randomUUID(), textSha256 = createHash('sha256').update(text, 'utf8').digest('hex');
      let diagnostics;
      try {
        const request = { requestId, input, output, voiceId: voice.id, textSha256, textBytes: Buffer.byteLength(text) };
        await writeJson(`${prefix}.request.json`, { manifestPath, localRoot, ...request });
        if (preparation) await preparation;
        signal?.throwIfAborted();
        diagnostics = await warm.render(request, { signal });
        signal?.throwIfAborted();
        if (diagnostics.requestId !== requestId || diagnostics.input !== input || diagnostics.output !== output ||
            diagnostics.voiceId !== voice.id || diagnostics.sid !== voice.sid || diagnostics.textSha256 !== textSha256 ||
            diagnostics.textBytes !== request.textBytes || !Number.isInteger(diagnostics.sampleRate) || diagnostics.sampleRate <= 0 ||
            !Number.isSafeInteger(diagnostics.samples) || diagnostics.samples <= 0 ||
            (await stat(output)).size !== 44 + diagnostics.samples * 2 || await sha256(output) !== diagnostics.audioSha256 ||
            ['setupMs', 'genMs', 'totalMs'].some(name => !Number.isFinite(diagnostics[name]) || diagnostics[name] < 0)) {
          throw new Error('Kokoro did not prove synthesis of the exact requested input.');
        }
        await writeJson(`${prefix}.worker.json`, { ok: true, engine: 'kokoro', persistent: true, requestId,
          release: diagnostics.release, voiceId: voice.id, sid: voice.sid, textSha256, textBytes: request.textBytes,
          audioSha256: diagnostics.audioSha256, modelSha256: diagnostics.modelSha256, manifestSha256: diagnostics.manifestSha256,
          verificationScope: 'worker-startup; pinned runtime assets remain immutable for the resident worker lifetime',
          setupMs: diagnostics.setupMs, genMs: diagnostics.genMs, totalMs: performance.now() - started, diagnostics });
        signal?.throwIfAborted();
        return output;
      } catch (error) {
        try { await warm.abort(error, requestId); } catch (closeError) { error = closeError; }
        await writeJson(`${prefix}.worker.json`, { ok: false, engine: 'kokoro', persistent: true, requestId, voiceId: voice.id, sid: voice.sid,
          textSha256, textBytes: Buffer.byteLength(text), totalMs: performance.now() - started, error: String(error.message), diagnostics: diagnostics ?? null });
        throw error;
      }
    },
    close() { return warm.close(); },
  };
}
