import { readFile, writeFile, rm, rmdir, mkdtemp } from 'node:fs/promises';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openMeetingCapture, wavFromPcm } from './native-capture.mjs';
import { inspectMacVoice, recognizeMacMeeting, requestMacVoicePermissions } from './macos-voice.mjs';
import { runWorker } from './voice-worker.mjs';
import { exactText, MAX_TEXT_BYTES } from './voice-core.mjs';
import { plainDirectory, plainPath } from './microphone-guard.mjs';
import { embedLoyal, LOYAL_DOWNLOADS } from './loyal-core.mjs';

const setupScript = fileURLToPath(new URL('../scripts/setup-voice.ps1', import.meta.url));
const speakerSetupScript = fileURLToPath(new URL('../scripts/setup-loyal.mjs', import.meta.url));
export const MEETING_DOWNLOAD_BYTES = 8928640 + 147951465;

export function createMeetingDependencies({ projectRoot, platform = process.platform, arch = process.arch,
  env = process.env, run = runWorker } = {}) {
  const windows = platform === 'win32' && arch === 'x64';
  const mac = platform === 'darwin' && ['arm64', 'x64'].includes(arch);
  const supported = (windows || mac) && isAbsolute(projectRoot ?? '');
  const localRoot = supported && join(resolve(projectRoot), '.local');
  const voiceDeps = localRoot && join(localRoot, 'voice-deps');
  const whisper = voiceDeps && join(voiceDeps, 'whisper-b5454', 'whisper-cli.exe');
  const model = voiceDeps && join(voiceDeps, 'ggml-base.bin');
  const speakerManifest = localRoot && join(localRoot, 'loyal-deps', 'manifest.json');
  const workerEnv = { ...env };
  delete workerEnv.OPENAI_API_KEY;
  const missing = async () => windows && (!await plainDirectory(voiceDeps) ||
    !await plainPath(join(voiceDeps, 'manifest.json'), false));
  const setupWhisper = async (verifyOnly, signal) => {
    if (!isAbsolute(env.SystemRoot ?? '')) throw new Error('Windows PowerShell is unavailable.');
    const shell = join(env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    // The pinned installer supports strict offline verification and never starts a microphone.
    await run(shell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-File', setupScript, '-ProjectRoot', projectRoot,
      ...(verifyOnly ? ['-VerifyOnly'] : [])], {
      timeout: verifyOnly ? 30000 : 1850000, signal, env: { ...workerEnv, PSModulePath: join(dirname(shell), 'Modules') },
    });
    await run(whisper, ['--help'], { signal, timeout: 5000, env: workerEnv });
  };

  async function inspect(signal) {
    if (windows) {
      if (await missing()) return { needsSetup: true };
      await setupWhisper(true, signal);
      return { ready: true };
    }
    const status = await inspectMacVoice(projectRoot, { signal, inputOnly: true });
    return { ready: status.ready, needsSetup: status.canRequestPermissions, message: status.message };
  }

  async function prepare(signal) {
    if (windows) {
      if (await missing()) await setupWhisper(false, signal);
      else await setupWhisper(true, signal);
      return;
    }
    const result = await requestMacVoicePermissions(projectRoot, { signal, inputOnly: true });
    if (!result.ready) throw new Error('Allow the microphone and on-device Speech Recognition in macOS settings.');
  }

  async function transcribe(piece, { directory, signal }) {
    signal.throwIfAborted();
    const work = await mkdtemp(join(directory, '.speech-'));
    const wav = join(work, 'segment.wav'), output = join(work, 'segment.txt');
    try {
      await writeFile(wav, wavFromPcm(piece), { flag: 'wx', mode: 0o600 });
      if (mac) return await recognizeMacMeeting(wav, { localRoot, signal });
      const args = ['--model', model, '--file', wav, '--output-txt', '--output-file', join(work, 'segment'),
        '--language', 'auto', '--no-gpu', '--no-prints'];
      await run(whisper, args, { cwd: dirname(whisper), signal, timeout: 45000, env: workerEnv });
      const info = await plainPath(output, false);
      if (!info || info.size > MAX_TEXT_BYTES) throw new Error('The local recognizer returned an invalid transcription.');
      return exactText(await readFile(output));
    } finally {
      // Remove only paths this operation owns. The finalized Markdown is the recording.
      await rm(wav, { force: true });
      await rm(output, { force: true });
      await rmdir(work);
    }
  }

  return {
    supported, localRoot, downloadBytes: windows ? MEETING_DOWNLOAD_BYTES : undefined,
    inspect, prepare, transcribe, openCapture: openMeetingCapture,
    ...(supported && windows ? {
      speakerDownloadBytes: LOYAL_DOWNLOADS.reduce((bytes, file) => bytes + file.size, 0),
      prepareSpeakers: signal => run(process.execPath, [speakerSetupScript, '--project-root', projectRoot],
        { signal, timeout: 950000, env: workerEnv }),
      async embedSpeaker(audio, { signal }) {
        if (!await plainDirectory(dirname(speakerManifest)) || !await plainPath(speakerManifest, false)) {
          throw new Error('Local meeting speaker grouping has not been prepared.');
        }
        return embedLoyal(wavFromPcm(audio), 1, { projectRoot, manifestPath: speakerManifest, signal });
      },
    } : {}),
  };
}
