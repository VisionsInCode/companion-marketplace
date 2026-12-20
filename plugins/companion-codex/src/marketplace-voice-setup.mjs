import { access, constants, lstat, mkdir, realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, delimiter, dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifiedMetadata } from './chat-binding.mjs';
import { companionDataRoot as marketplaceVoiceRoot } from './companion-data.mjs';
import { assertSendAllowed } from './contract.mjs';
import { bindingPath } from './exchange.mjs';
import { under } from './voice-core.mjs';
import { runWorker } from './voice-worker.mjs';

const setupScript = fileURLToPath(new URL('../scripts/setup-voice.ps1', import.meta.url));
const windowsDownloadBytes = 8928640 + 147951465;
const environment = process.env;
const missing = 'Set up local speech for this chat. On Windows, setup downloads about 157 MB of pinned Whisper files from GitHub and Hugging Face.';
const ready = 'Local speech recognition is ready. Connect the microphone to this chat to use it here.';

class MarketplaceVoiceError extends Error {}

async function plainPath(path, type) {
  let info;
  try { info = await lstat(path); }
  catch (error) { if (error.code === 'ENOENT') return false; throw error; }
  if (info.isSymbolicLink() || (type === 'directory' ? !info.isDirectory() : !info.isFile() || info.nlink !== 1)) {
    throw new MarketplaceVoiceError('Local voice setup found an unexpected file or link. Voice remains off.');
  }
  return true;
}

export { marketplaceVoiceRoot };

function windowsPowerShell(env) {
  if (!isAbsolute(env.SystemRoot ?? '')) return null;
  return join(env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
}

function windowsPowerShellEnvironment(shell) {
  // A desktop process started from PowerShell 7 can inherit its incompatible
  // module path. Use only the inbox modules for the Windows PowerShell child.
  return { ...process.env, PSModulePath: join(dirname(shell), 'Modules') };
}

async function macBundleCli(installDirectory, name, arch, verify) {
  const root = await realpath(installDirectory).catch(() => null);
  if (!root) return null;
  const bundle = await realpath(join(root, name)).catch(() => null);
  if (!bundle || dirname(bundle) !== root || !['ChatGPT.app', 'Codex.app'].includes(basename(bundle))) return null;
  const resources = join(bundle, 'Contents', 'Resources');
  const architecture = arch === 'arm64' ? 'aarch64' : 'x86_64';
  // Current desktop bundles can contain both a compatibility wrapper and
  // the native CLI. Only the preferred executable in each bundle is a candidate.
  for (const path of [
    join(resources, 'codex-cli', 'CodexCLI.app', 'Contents', 'MacOS', 'codex'),
    join(resources, `codex-${architecture}-apple-darwin`),
    join(resources, 'codex'),
  ]) {
    const cli = await verify(path);
    if (cli && under(bundle, cli)) return cli;
  }
  return null;
}

// Prefer an explicit CLI from the desktop host. The fallbacks use known
// installation layouts and refuse multiple distinct desktop installs.
export async function findDesktopCodex({ platform = process.platform, arch = process.arch, env = environment, home = homedir(),
  systemApplications = '/Applications', run = runWorker } = {}) {
  const executableNames = platform === 'win32' ? /^codex\.exe$/i : /^codex(?:-(?:aarch64|x86_64)-apple-darwin)?$/;
  const verify = async path => {
    if (!isAbsolute(path ?? '') || !executableNames.test(basename(path))) return null;
    try {
      const canonical = await realpath(path);
      if (!executableNames.test(basename(canonical)) || !await plainPath(canonical, 'file')) return null;
      if (platform === 'darwin') await access(canonical, constants.X_OK);
      return canonical;
    } catch { return null; }
  };
  if (env.CODEX_APP_RUNTIME_CLI_PATH) {
    const configured = await verify(env.CODEX_APP_RUNTIME_CLI_PATH);
    if (configured) return configured;
    throw new MarketplaceVoiceError('The Codex desktop executable supplied by this host could not be verified.');
  }
  let candidates = [];
  if (platform === 'win32') {
    const packaged = path => /[\\/]WindowsApps[\\/]OpenAI\.Codex_[a-z0-9._]+[\\/]app[\\/]resources[\\/]codex\.exe$/i.test(path);
    candidates = (env.PATH ?? '').split(delimiter).filter(path => isAbsolute(path))
      .map(path => join(path, 'codex.exe')).filter(packaged);
    const shell = windowsPowerShell(env);
    if (!candidates.length && shell) {
      try {
        const response = await run(shell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command',
          'Get-AppxPackage -Name OpenAI.Codex | Select-Object -ExpandProperty InstallLocation'],
        { timeout: 4000, env: windowsPowerShellEnvironment(shell) });
        candidates = response.stdout.split(/\r?\n/).filter(path => isAbsolute(path))
          .map(path => join(path, 'app', 'resources', 'codex.exe')).filter(packaged);
      } catch { /* A host without the packaged CLI needs to supply its own path. */ }
    }
  } else if (platform === 'darwin') {
    const directories = [systemApplications, ...(isAbsolute(home) ? [join(home, 'Applications')] : [])];
    candidates = await Promise.all(directories.flatMap(directory => ['ChatGPT.app', 'Codex.app']
      .map(name => macBundleCli(directory, name, arch, verify))));
  }
  const found = new Set((platform === 'darwin' ? candidates : await Promise.all(candidates.map(verify))).filter(Boolean));
  if (found.size !== 1) throw new MarketplaceVoiceError('Could not identify one Codex desktop executable. Reopen Companion in Codex desktop.');
  return found.values().next().value;
}

export function createMarketplaceVoiceSetup(deps = {}) {
  const platform = deps.platform ?? process.platform, arch = deps.arch ?? process.arch;
  const env = deps.env ?? environment;
  const projectRoot = deps.projectRoot ?? marketplaceVoiceRoot({ platform, env, home: deps.home });
  const windows = platform === 'win32' && arch === 'x64';
  const mac = platform === 'darwin' && ['arm64', 'x64'].includes(arch);
  const localRoot = projectRoot && join(projectRoot, '.local');
  const whisperManifest = localRoot && join(localRoot, 'voice-deps', 'manifest.json');
  const evidenceRoot = id => join(localRoot, 'handsfree', 'runtime', 'chats', id);
  const run = deps.runWorker ?? runWorker;
  const unavailable = message => ({ ready: false, canSetup: false, message });
  const initial = !windows && !mac ? unavailable('Local voice is available on Windows x64 and macOS.') :
    !isAbsolute(projectRoot ?? '') ? unavailable('The local user data directory is unavailable.') : null;
  const checked = async id => {
    await plainPath(projectRoot, 'directory');
    await plainPath(localRoot, 'directory');
    if (windows) await plainPath(join(localRoot, 'voice-deps'), 'directory');
    if (id) {
      for (const directory of ['handsfree', 'handsfree/runtime', 'handsfree/runtime/chats', `handsfree/runtime/chats/${id}`,
        `handsfree/runtime/chats/${id}/.local`]) {
        await plainPath(join(localRoot, directory), 'directory');
      }
    }
  };
  const windowsSetup = async (verifyOnly, signal) => {
    const shell = windowsPowerShell(env);
    if (!shell) throw new MarketplaceVoiceError('Windows PowerShell is unavailable. Check your Windows installation.');
    await run(shell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-File', setupScript, '-ProjectRoot', projectRoot,
      ...(verifyOnly ? ['-VerifyOnly'] : [])],
    { timeout: verifyOnly ? 15000 : 1850000, signal, env: windowsPowerShellEnvironment(shell) });
    const whisper = join(localRoot, 'voice-deps', 'whisper-b5454', 'whisper-cli.exe');
    try { await run(whisper, ['--help'], { timeout: 5000, signal }); }
    catch {
      signal?.throwIfAborted();
      throw new MarketplaceVoiceError('Windows could not start the local Whisper runtime. Check the Microsoft Visual C++ x64 runtime and refresh status.');
    }
  };
  const inspect = async signal => {
    if (initial) return initial;
    try {
      await checked();
      if (windows) {
        if (!await plainPath(whisperManifest, 'file')) return { ready: false, canSetup: true, message: missing, downloadBytes: windowsDownloadBytes };
        await windowsSetup(true, signal);
        return { ready: true, canSetup: true, message: ready };
      }
      const result = await (deps.inspectMacVoice ?? (await import('./macos-voice.mjs')).inspectMacVoice)(projectRoot, { signal, inputOnly: true });
      return { ready: result.canConfigure, canSetup: result.canConfigure || result.canRequestPermissions, message: result.ready ? ready : result.message };
    } catch (error) {
      return unavailable(error instanceof MarketplaceVoiceError ? error.message :
        'Local speech files could not be verified. Check the installation, then reconnect.');
    }
  };
  const install = async signal => {
    if (initial) throw new MarketplaceVoiceError(initial.message);
    signal.throwIfAborted();
    await checked();
    if (windows) {
      await mkdir(localRoot, { recursive: true, mode: 0o700 });
      await checked();
      await windowsSetup(false, signal);
    } else {
      const result = await (deps.requestMacVoicePermissions ??
        (await import('./macos-voice.mjs')).requestMacVoicePermissions)(projectRoot, { signal, inputOnly: true });
      if (!result.canConfigure) throw new MarketplaceVoiceError(result.message);
      await mkdir(localRoot, { recursive: true, mode: 0o700 });
    }
    signal.throwIfAborted();
    return { ready: true, canSetup: true, message: ready };
  };
  const retained = async id => {
    if (initial) return false;
    id = assertSendAllowed(id);
    await checked(id);
    return plainPath(bindingPath(evidenceRoot(id), id), 'file');
  };
  const configFor = async id => {
    if (initial) throw new MarketplaceVoiceError(initial.message);
    id = assertSendAllowed(id);
    await checked(id);
    const codex = await (deps.findDesktopCodex ?? findDesktopCodex)({ platform, arch, env, home: deps.home, run });
    const metadata = await verifiedMetadata({ codex }, id, deps.readThreadMetadata);
    return { codex, threadId: id, transcript: metadata.transcript, expectedModel: metadata.model, projectRoot,
      evidenceRoot: evidenceRoot(id), whisperManifest, enableSend: true };
  };
  return { projectRoot, inspect, install, retained, configFor };
}

export function marketplaceSetupMessage(error) {
  return error instanceof MarketplaceVoiceError ? error.message :
    'Voice setup could not finish. Check the Codex connection or local speech permissions before trying again.';
}
