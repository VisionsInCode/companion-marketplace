import { stat } from 'node:fs/promises';
import { isAbsolute, join, resolve } from 'node:path';
import { KOKORO_DOWNLOADS, KOKORO_VOICES } from './kokoro-catalog.mjs';
import { verifyKokoroManifest } from './kokoro.mjs';
import { setupKokoro } from '../scripts/setup-kokoro.mjs';

const items = KOKORO_DOWNLOADS.map(pin => ({ label: pin.id, bytes: pin.size, host: new URL(pin.url).host,
  licence: pin.licence, licenceUrl: pin.licenceUrl }));
const downloadBytes = KOKORO_DOWNLOADS.reduce((sum, pin) => sum + pin.size, 0);
const closeWaitMs = 5000;

// This service only verifies and installs the pinned local runtime. It never
// activates voice mode or starts capture, synthesis, playback, or a chat send.
export async function createVoiceSetup(config, deps = {}) {
  const verify = deps.verify ?? verifyKokoroManifest, install = deps.install ?? setupKokoro;
  const supported = (deps.platform ?? process.platform) === 'win32' && (deps.arch ?? process.arch) === 'x64';
  const projectRoot = typeof config?.projectRoot === 'string' && isAbsolute(config.projectRoot) ? resolve(config.projectRoot) : null;
  const localRoot = projectRoot && join(projectRoot, '.local');
  const manifestPath = projectRoot && join(localRoot, 'kokoro-deps', 'manifest.json');
  const configured = manifestPath && typeof config.kokoroManifest === 'string' && isAbsolute(config.kokoroManifest) &&
    resolve(config.kokoroManifest) === manifestPath;
  let current = { state: 'checking', ready: false, canInstall: false, voiceCount: KOKORO_VOICES.length, engine: 'Kokoro',
    downloadBytes, items, message: 'Checking the local Kokoro files.' };
  let checking = null, running = null, controller = null, closed = false;
  const status = () => structuredClone(current);
  const update = (state, message, progress) => {
    current = { ...current, state, ready: state === 'ready', canInstall: !closed && Boolean(configured) && supported && state === 'missing', message };
    if (progress) current.progress = progress; else delete current.progress;
    return status();
  };
  const unavailable = () => update('unavailable', closed ? 'Voice setup is closed.' : !supported ?
    'Kokoro setup is available on Windows x64 only.' : 'Kokoro setup requires the configured default project manifest.');
  const inspect = async () => {
    try {
      await verify(manifestPath, localRoot);
      if (!closed) update('ready', 'Kokoro is ready with 11 voices.');
    } catch (error) {
      let missing = false;
      if (error?.code === 'ENOENT') {
        // A missing dependency inside an existing manifest is a damaged install.
        // Only an absent manifest permits a new explicit installation.
        try { await stat(manifestPath); }
        catch (missingError) { missing = missingError.code === 'ENOENT'; }
      }
      if (!closed) update(missing ? 'missing' : 'error', missing ?
        'Download the pinned Kokoro files to make 11 voices available.' :
        'Kokoro files could not be verified. Existing files are retained for inspection.');
    }
    return status();
  };
  const check = async () => {
    if (closed || !configured || !supported) return unavailable();
    if (running) return status();
    if (checking) return checking;
    update('checking', 'Checking the local Kokoro files.');
    checking = inspect().finally(() => { checking = null; });
    return checking;
  };
  const start = () => {
    if (closed || !configured || !supported) return unavailable();
    if (running || !current.canInstall) return status();
    controller = new AbortController();
    const signal = controller.signal;
    update('installing', 'Installing the pinned Kokoro files.', { received: 0, total: downloadBytes, label: 'Kokoro', stage: 'checking' });
    running = Promise.resolve().then(async () => {
      signal.throwIfAborted();
      await install(projectRoot, { signal, onProgress: progress => {
        if (closed || signal.aborted) return;
        // Publish only known catalog labels and finite bounded counters.
        if (!progress || !Number.isSafeInteger(progress.received) || progress.received < 0 || progress.received > downloadBytes ||
            progress.total !== downloadBytes || !['Kokoro', ...items.map(item => item.label)].includes(progress.label) ||
            !['checking', 'downloading', 'verifying', 'unpacking', 'ready'].includes(progress.stage)) return;
        update('installing', 'Installing the pinned Kokoro files.', { received: progress.received, total: downloadBytes,
          label: progress.label, stage: progress.stage });
      } });
      signal.throwIfAborted();
      await verify(manifestPath, localRoot);
      signal.throwIfAborted();
      if (!closed) update('ready', 'Kokoro is ready with 11 voices.');
    }).catch(() => {
      if (!closed) update('error', signal.aborted ? 'Kokoro installation was cancelled. Local files are retained; no retry will occur.' :
        'Kokoro installation could not be verified. Local files are retained; no retry will occur.');
    }).finally(() => { running = null; controller = null; });
    return status();
  };
  const cancel = () => {
    if (running && !closed) {
      controller.abort();
      update('installing', 'Cancelling Kokoro installation. Local files will be retained.', { ...current.progress, stage: 'cancelling' });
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
