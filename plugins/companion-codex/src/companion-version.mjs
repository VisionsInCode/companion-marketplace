export const COMPANION_VERSION = '0.2.91';

const timeout = 8000, maxBuffer = 256 * 1024;
const versionPattern = /^(?:0|[1-9]\d{0,8})(?:\.(?:0|[1-9]\d{0,8})){2}$/;

export const COMPANION_MARKETPLACE = 'companion-codex-marketplace';

export const inspectCompanionVersion = (deps = {}) => inspectVersion(COMPANION_MARKETPLACE, deps);
export const inspectPreparedCompanionVersion = (deps = {}) => inspectVersion('voicecompanion-codex-local', deps);

async function inspectVersion(marketplace, deps) {
  const runningVersion = COMPANION_VERSION, pluginId = 'voicecompanion-codex@' + marketplace;
  try {
    const run = deps.run ?? (await import('./voice-worker.mjs')).runWorker;
    const findDesktopCodex = deps.findDesktopCodex ?? (await import('./marketplace-voice-setup.mjs')).findDesktopCodex;
    const codex = await findDesktopCodex({ ...deps, run });
    const { stdout } = await run(codex, ['plugin', 'list', '-m', marketplace, '--json'], { timeout, maxBuffer });
    if (typeof stdout !== 'string' || Buffer.byteLength(stdout) > maxBuffer) return { runningVersion, status: 'unavailable' };
    const installed = JSON.parse(stdout)?.installed;
    if (!Array.isArray(installed)) return { runningVersion, status: 'unavailable' };
    const matches = installed.filter(row => row?.pluginId === pluginId);
    if (matches.length !== 1) return { runningVersion, status: 'unknown' };
    const { installed: present, version, enabled } = matches[0];
    if (present !== true || typeof version !== 'string' || versionPattern.exec(version)?.[0] !== version || typeof enabled !== 'boolean')
      return { runningVersion, status: 'unknown' };
    const running = runningVersion.split('.').map(Number), local = version.split('.').map(Number);
    const difference = running.findIndex((component, index) => component !== local[index]);
    const status = difference < 0 ? 'matched' : running[difference] < local[difference] ? 'running-older' : 'running-newer';
    return { runningVersion, installedVersion: version, enabled, status };
  } catch {
    return { runningVersion, status: 'unavailable' };
  }
}
