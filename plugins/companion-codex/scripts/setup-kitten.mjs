import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, open, readFile, rename, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertLocalDestination } from '../src/companion-core.mjs';
import { sha256, writeJson, writeNew } from '../src/voice-core.mjs';
import { KITTEN_DOWNLOADS, KITTEN_EXTRA_LEXICON, KITTEN_RELEASE, KITTEN_RUNTIME_FILES } from '../src/kitten-catalog.mjs';
import { kittenRuntimeFiles, verifyKittenManifest } from '../src/kitten.mjs';

const exec = promisify(execFile);
export function validateArchiveListing(names, details, archiveRoot) {
  const entries = names.trimEnd().split(/\r?\n/), types = details.trimEnd().split(/\r?\n/);
  if (!entries.length || entries.length !== types.length || entries.some(name => name.includes('\\') || name.includes(':') || name.startsWith('/') ||
      name.split('/').some(part => part === '..' || part === '.') || !(name === `${archiveRoot}/` || name.startsWith(`${archiveRoot}/`))) ||
      types.some(line => !/^[d-]/.test(line))) throw new Error('Unsafe archive entry, link, device, or path.');
  return entries;
}

export async function setupKitten(projectRoot, { fetchArtifact = fetch, signal, onProgress = () => {} } = {}) {
  if (process.platform !== 'win32' || process.arch !== 'x64') throw new Error('The reviewed Kitten runtime is Windows x64 only.');
  const total = KITTEN_DOWNLOADS.reduce((sum, pin) => sum + pin.size, 0);
  let received = 0;
  const progress = (label, stage) => { signal?.throwIfAborted(); onProgress({ received, total, label, stage }); };
  progress('Kitten', 'checking');
  projectRoot = resolve(projectRoot);
  if (!/^\s*\.local\/\s*$/m.test(await readFile(join(projectRoot, '.gitignore'), 'utf8'))) throw new Error('Project .local must be ignored.');
  const local = join(projectRoot, '.local'), root = join(local, 'kitten-deps'), manifestPath = join(root, 'manifest.json');
  await mkdir(local, { recursive: true }); await assertLocalDestination(root, local);
  await mkdir(join(root, 'downloads'), { recursive: true });
  let existingManifest = false;
  try { await stat(manifestPath); existingManifest = true; }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (existingManifest) {
    await verifyKittenManifest(manifestPath, local);
    received = total; progress('Kitten', 'ready'); return { manifestPath, reused: true };
  }
  const downloads = [];
  for (const pin of KITTEN_DOWNLOADS) {
    progress(pin.id, 'checking');
    let downloaded = false;
    const path = join(root, 'downloads', pin.file); await assertLocalDestination(path, local);
    try { await stat(path); }
    catch (error) {
      if (error.code !== 'ENOENT') throw error;
      // A previous partial is evidence, not permission to overwrite or retry it.
      try { await stat(`${path}.partial`); throw new Error('A partial Kitten download exists. Preserve it for inspection.'); }
      catch (partialError) { if (partialError.code !== 'ENOENT') throw partialError; }
      progress(pin.id, 'downloading');
      const response = await fetchArtifact(pin.url, { signal });
      if (!response.ok || !response.body) throw new Error(`Kitten download failed: ${pin.id}.`);
      const handle = await open(`${path}.partial`, 'wx', 0o600);
      let size = 0;
      try {
        for await (const chunk of response.body) {
          signal?.throwIfAborted();
          size += chunk.length;
          if (size > pin.size) throw new Error(`Kitten download exceeded pinned size: ${pin.id}.`);
          await handle.writeFile(chunk); received += chunk.length; progress(pin.id, 'downloading');
        }
        await handle.sync();
      } finally { await handle.close(); }
      signal?.throwIfAborted();
      if (size !== pin.size) throw new Error(`Kitten download size mismatch: ${pin.id}.`);
      progress(pin.id, 'verifying');
      if (await sha256(`${path}.partial`) !== pin.sha256) throw new Error(`Kitten download SHA-256 mismatch: ${pin.id}.`);
      signal?.throwIfAborted();
      await rename(`${path}.partial`, path);
      downloaded = true;
    }
    progress(pin.id, 'verifying');
    if ((await stat(path)).size !== pin.size || await sha256(path) !== pin.sha256) throw new Error(`Kitten download size or SHA-256 mismatch: ${pin.id}.`);
    if (!downloaded) received += pin.size;
    downloads.push({ ...pin, path });
  }
  // Check the complete archive inventories, including entries not selected for extraction.
  for (const pin of downloads.filter(value => value.archiveRoot)) {
    progress(pin.id, 'unpacking');
    const options = { windowsHide: true, maxBuffer: 4 * 1024 * 1024, timeout: 180000, signal };
    const names = await exec('tar', ['-tf', pin.path], options), details = await exec('tar', ['-tvf', pin.path], options);
    const entries = validateArchiveListing(names.stdout, details.stdout, pin.archiveRoot);
    if (pin.id.startsWith('sherpa-onnx-')) {
      const expected = Object.keys(KITTEN_RUNTIME_FILES).filter(file => file.startsWith(pin.target + '/')).map(file => 'package/' + file.slice(pin.target.length + 1));
      const regular = entries.filter(file => !file.endsWith('/'));
      if (regular.length !== expected.length || new Set(regular).size !== regular.length || regular.some(file => !expected.includes(file))) throw new Error('Kitten runtime archive closure differs from the reviewed 2.0.1 package.');
    }
    if (pin.members?.some(member => !entries.includes(`${pin.archiveRoot}/${member}`))) throw new Error('Pinned model archive lacks a required member.');
    const target = join(root, pin.target); await assertLocalDestination(target, local);
    try { await stat(target); throw new Error('Kitten extraction target exists without a complete verified manifest. Preserve it for inspection.'); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    signal?.throwIfAborted(); await mkdir(target, { recursive: true });
    await exec('tar', ['-xf', pin.path, '-C', target, '--strip-components=1', ...(pin.members?.map(member => `${pin.archiveRoot}/${member}`) ?? [])], options);
  }
  progress('Kitten', 'verifying');
  await writeNew(join(root, 'models', 'lexicon-en-us.txt'), await readFile(join(root, 'downloads', 'lexicon-en-us.txt')));
  signal?.throwIfAborted();
  await writeNew(join(root, 'models', 'lexicon-extra.txt'), KITTEN_EXTRA_LEXICON);
  const runtimeFiles = await Promise.all((await kittenRuntimeFiles(root)).map(async path => ({ path, sha256: await sha256(path) })));
  // Cancellation must not publish an apparently complete installation.
  signal?.throwIfAborted();
  await writeJson(manifestPath, { schemaVersion: 1, release: KITTEN_RELEASE, root, downloads, runtimeFiles });
  await verifyKittenManifest(manifestPath, local);
  progress('Kitten', 'ready');
  return { manifestPath, reused: false };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv.length !== 4 || process.argv[2] !== '--project-root') throw new Error('Use --project-root ABSOLUTE.');
    process.stdout.write(`${JSON.stringify(await setupKitten(process.argv[3]))}\n`);
  } catch (error) { process.stderr.write(`Kitten setup refused: ${error.message}\n`); process.exitCode = 1; }
}
