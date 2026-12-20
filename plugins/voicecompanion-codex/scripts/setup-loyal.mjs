import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, readFile, rename, stat } from 'node:fs/promises';
import { isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertLocalDestination } from '../src/companion-core.mjs';
import { companionDataRoot } from '../src/companion-data.mjs';
import { LOYAL_DOWNLOADS, loyalRuntimeFiles, verifyLoyalManifest } from '../src/loyal-core.mjs';
import { plainDirectory } from '../src/microphone-guard.mjs';
import { sha256, writeJson, writeNew } from '../src/voice-core.mjs';
import { validateArchiveListing } from './setup-kokoro.mjs';

const exec = promisify(execFile);
export async function setupLoyal(projectRoot, { fetchArtifact = fetch } = {}) {
  if (process.platform !== 'win32' || process.arch !== 'x64') throw new Error('The reviewed Loyal runtime is Windows x64 only.');
  if (!isAbsolute(projectRoot)) throw new Error('Loyal setup requires an absolute project root.');
  projectRoot = resolve(projectRoot);
  const installedRoot = companionDataRoot();
  if (installedRoot && projectRoot === resolve(installedRoot)) await plainDirectory(join(projectRoot, '.local'), true);
  else if (!/^\s*\.local\/\s*$/m.test(await readFile(join(projectRoot, '.gitignore'), 'utf8'))) throw new Error('Project .local must be ignored.');
  const local = join(projectRoot, '.local'), root = join(local, 'loyal-deps'), manifestPath = join(root, 'manifest.json');
  await mkdir(local, { recursive: true }); await assertLocalDestination(root, local);
  await mkdir(join(root, 'downloads'), { recursive: true });
  try { await stat(manifestPath); await verifyLoyalManifest(manifestPath, local); return { manifestPath, reused: true }; }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  const downloads = [];
  for (const pin of LOYAL_DOWNLOADS) {
    const path = join(root, 'downloads', pin.file); await assertLocalDestination(path, local);
    try { await stat(path); }
    catch (error) {
      if (error.code !== 'ENOENT') throw error;
      const cached = join(local, 'kokoro-deps', 'downloads', pin.file);
      let bytes;
      if (pin.archiveRoot) {
        try {
          await assertLocalDestination(cached, local);
          if ((await stat(cached)).size !== pin.size || await sha256(cached) !== pin.sha256) throw new Error('Cached Loyal runtime pin mismatch.');
          bytes = await readFile(cached);
        } catch (cachedError) { if (cachedError.code !== 'ENOENT') throw cachedError; }
      }
      if (!bytes) {
        const response = await fetchArtifact(pin.url);
        if (!response.ok || !response.body) throw new Error(`Loyal download failed: ${pin.id}.`);
        const chunks = []; let size = 0;
        for await (const chunk of response.body) { size += chunk.length; if (size > pin.size) throw new Error(`Loyal download exceeded pinned size: ${pin.id}.`); chunks.push(chunk); }
        bytes = Buffer.concat(chunks);
      }
      if (bytes.length !== pin.size) throw new Error(`Loyal download size mismatch: ${pin.id}.`);
      await writeNew(`${path}.partial`, bytes);
      if (await sha256(`${path}.partial`) !== pin.sha256) throw new Error(`Loyal download SHA-256 mismatch: ${pin.id}.`);
      await rename(`${path}.partial`, path);
    }
    if ((await stat(path)).size !== pin.size || await sha256(path) !== pin.sha256) throw new Error(`Loyal download size or SHA-256 mismatch: ${pin.id}.`);
    downloads.push({ ...pin, path });
  }
  for (const pin of downloads.filter(value => value.archiveRoot)) {
    const options = { windowsHide: true, maxBuffer: 4 * 1024 * 1024, timeout: 180000 };
    const names = await exec('tar', ['-tf', pin.path], options), details = await exec('tar', ['-tvf', pin.path], options);
    validateArchiveListing(names.stdout, details.stdout, pin.archiveRoot);
    const target = join(root, pin.target); await assertLocalDestination(target, local);
    try { await stat(target); throw new Error('Loyal extraction target exists without a verified manifest. Preserve it for inspection.'); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    await mkdir(target, { recursive: true });
    await exec('tar', ['-xf', pin.path, '-C', target, '--strip-components=1'], options);
  }
  const model = join(root, LOYAL_DOWNLOADS[2].target); await assertLocalDestination(model, local); await mkdir(join(root, 'models'), { recursive: true });
  await writeNew(model, await readFile(join(root, 'downloads', LOYAL_DOWNLOADS[2].file)));
  const runtimeFiles = await Promise.all((await loyalRuntimeFiles(root)).map(async path => ({ path, sha256: await sha256(path) })));
  await writeJson(manifestPath, { schemaVersion: 1, release: 'nemo_en_titanet_small/sherpa-onnx-2.0.1', root, downloads, runtimeFiles });
  await verifyLoyalManifest(manifestPath, local);
  return { manifestPath, reused: false };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv.length !== 4 || process.argv[2] !== '--project-root') throw new Error('Use --project-root ABSOLUTE.');
    process.stdout.write(`${JSON.stringify(await setupLoyal(process.argv[3]))}\n`);
  } catch (error) { process.stderr.write(`Loyal setup refused: ${error.message}\n`); process.exitCode = 1; }
}
