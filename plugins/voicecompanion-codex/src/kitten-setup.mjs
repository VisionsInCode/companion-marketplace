import { stat } from 'node:fs/promises';
import { isAbsolute, join, resolve } from 'node:path';
import { KITTEN_DOWNLOADS, KITTEN_VOICES } from './kitten-catalog.mjs';
import { verifyKittenManifest } from './kitten.mjs';
import { setupKitten } from '../scripts/setup-kitten.mjs';

const items = KITTEN_DOWNLOADS.map(pin => ({ label: pin.id, bytes: pin.size, host: new URL(pin.url).host,
  licence: pin.licence, licenceUrl: pin.licenceUrl }));
const downloadBytes = KITTEN_DOWNLOADS.reduce((sum, pin) => sum + pin.size, 0);
const closeWaitMs = 5000;

// This service only verifies and installs the pinned local runtime. It never
// activates voice mode or starts capture, synthesis, playback, or a chat send.
export async function createKittenSetup(config, deps = {}) {
  const verify = deps.verify ?? verifyKittenManifest, install = deps.install ?? setupKitten;
  const supported = (deps.platform ?? process.platform) === 'win32' && (deps.arch ?? process.arch) === 'x64';
  const projectRoot = typeof config?.projectRoot === 'string' && isAbsolute(config.projectRoot) ? resolve(config.projectRoot) : null;
  const localRoot = projectRoot && join(projectRoot, '.local');
  const manifestPath = projectRoot && join(localRoot, 'kitten-deps', 'manifest.json');
  const configured = manifestPath && typeof config.kittenManifest === 'string' && isAbsolute(config.kittenManifest) &&
    resolve(config.kittenManifest) === manifestPath;
  let current = { state: 'checking', ready: false, canInstall: false, voiceCount: KITTEN_VOICES.length, engine: 'Kitten',
    downloadBytes, items, message: 'Checking the local Kitten files.' };
  let checking = null, running = null, controller = null, closed = false;
  const status = () => structuredClone(current);
  const update = (state, message, progress) => {
    current = { ...current, state, ready: state === 'ready', canInstall: !closed && Boolean(configured) && supported && state === 'missing', message };
    if (progress) current.progress = progress; else delete current.progress;
    return status();
  };
  const unavailable = () => update('unavailable', closed ? 'Voice setup is closed.' : !supported ?
    'Kitten setup is available on Windows x64 only.' : 'Kitten setup requires the configured default project manifest.');
  const inspect = async () => {
    try {
      await verify(manifestPath, localRoot);
      if (!closed) update('ready', 'Kitten is ready with 8 voices.');
    } catch (error) {
      let missing = false;
      if (error?.code === 'ENOENT') {
        // A missing dependency inside an existing manifest is a damaged install.
        // Only an absent manifest permits a new explicit installation.
        try { await stat(manifestPath); }
        catch (missingError) { missing = missingError.code === 'ENOENT'; }
      }
      if (!closed) update(missing ? 'missing' : 'error', missing ?
        'Download the pinned Kitten files to make 8 voices available.' :
        'Kitten files could not be verified. Existing files are retained for inspection.');
    }
    return status();
  };
  const check = async () => {
    if (closed || !configured || !supported) return unavailable();
    if (running) return status();
    if (checking) return checking;
    update('checking', 'Checking the local Kitten files.');
    checking = inspect().finally(() => { checking = null; });
    return checking;
  };
  const start = () => {
    if (closed || !configured || !supported) return unavailable();
    if (running || !current.canInstall) return status();
    controller = new AbortController();
    const signal = controller.signal;
    update('installing', 'Installing the pinned Kitten files.', { received: 0, total: downloadBytes, label: 'Kitten', stage: 'checking' });
    running = Promise.resolve().then(async () => {
      signal.throwIfAborted();
      await install(projectRoot, { signal, onProgress: progress => {
        if (closed || signal.aborted) return;
        // Publish only known catalog labels and finite bounded counters.
        if (!progress || !Number.isSafeInteger(progress.received) || progress.received < 0 || progress.received > downloadBytes ||
            progress.total !== downloadBytes || !['Kitten', ...items.map(item => item.label)].includes(progress.label) ||
            !['checking', 'downloading', 'verifying', 'unpacking', 'ready'].includes(progress.stage)) return;
        update('installing', 'Installing the pinned Kitten files.', { received: progress.received, total: downloadBytes,
          label: progress.label, stage: progress.stage });
      } });
      signal.throwIfAborted();
      await verify(manifestPath, localRoot);
      signal.throwIfAborted();
      if (!closed) update('ready', 'Kitten is ready with 8 voices.');
    }).catch(() => {
      if (!closed) update('error', signal.aborted ? 'Kitten installation was cancelled. Local files are retained; no retry will occur.' :
        'Kitten installation could not be verified. Local files are retained; no retry will occur.');
    }).finally(() => { running = null; controller = null; });
    return status();
  };
  const cancel = () => {
    if (running && !closed) {
      controller.abort();
      update('installing', 'Cancelling Kitten installation. Local files will be retained.', { ...current.progress, stage: 'cancelling' });
    }
    return status();
  };
  const close = async () => {
    closed = true; controller?.abort(); unavailable();
    let timer;
    try {
      if (running || checking) await Promise.race([Promise.allSettled([running, checking]), new Promise(resolveWait => {
        timer = setTimeout(resolveWait, closeWaitMs);
      })]);
    } finally { clearTimeout(timer); }
    return status();
  };
  await check();
  return { status, check, start, cancel, close };
}
