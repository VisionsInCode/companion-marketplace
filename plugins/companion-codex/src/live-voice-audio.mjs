import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { livePlaybackScript } from './live-voice-native.mjs';
import { acquireNativeMicrophone } from './microphone-guard.mjs';

const captureScript = fileURLToPath(new URL('./handsfree/capture.ps1', import.meta.url));
const failure = message => Object.assign(new Error(message), { code: 'LIVE_NATIVE_AUDIO' });
function nativeEnvironment() { const env = { ...process.env }; delete env.OPENAI_API_KEY; return env; }

function powershell() {
  if (process.platform !== 'win32' || !process.env.SystemRoot) throw failure('Live native audio requires Windows.');
  return join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
}
function spawnCapture() {
  return spawn(powershell(), ['-NoLogo', '-NoProfile', '-NonInteractive', '-File', captureScript, '-Action', 'Capture'],
    { shell: false, windowsHide: true, env: nativeEnvironment(), stdio: ['pipe', 'pipe', 'pipe'] });
}
function spawnPlayback() {
  return spawn(powershell(), ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(livePlaybackScript(), 'utf16le').toString('base64')],
    { shell: false, windowsHide: true, env: nativeEnvironment(), stdio: ['pipe', 'pipe', 'pipe'] });
}

// Exact 3:2 conversion from the existing native capture format to the documented
// Live PCM16/24k format. Keeps one sample across frames for continuous interpolation.
export function createLivePcmResampler() {
  let previous = 0;
  return {
    convert(frame) {
      if (!Buffer.isBuffer(frame) || frame.length !== 640) throw failure('Capture must provide one 20 ms PCM16/16k frame.');
      const output = Buffer.alloc(960);
      for (let i = 0; i < 480; i++) {
        const at = i * 2 / 3 - 1;
        const left = Math.floor(at), fraction = at - left;
        const a = left < 0 ? previous : frame.readInt16LE(left * 2);
        const b = left + 1 < 0 ? previous : frame.readInt16LE((left + 1) * 2);
        output.writeInt16LE(Math.round(a + (b - a) * fraction), i * 2);
      }
      previous = frame.readInt16LE(638); return output;
    },
  };
}

export function createNativeLiveAudio({ capture = spawnCapture, playback = spawnPlayback,
  startupMs = 15000, shutdownMs = 1200, localRoot } = {}) {
  let workers = [], stopping = null, running = false, onFailure = () => {}, playbackChanged = () => {};
  let generation = 0, releaseMicrophone;
  function launch(kind, spawnWorker, onData) {
    const child = spawnWorker();
    let prepared = false, ready = false, closedDevice = false, notOpened = false, exited = false;
    let stderr = '', carry = Buffer.alloc(0), heartbeat, startupTimer, rejectReady, resolveClosed;
    const closed = new Promise(resolve => { resolveClosed = resolve; });
    const readyPromise = new Promise((resolve, reject) => {
      rejectReady = reject;
      startupTimer = setTimeout(() => reject(failure('Native live audio did not become ready.')), startupMs);
      child.stderr.on('data', bytes => {
        stderr += bytes.toString('utf8');
        if (stderr.length > 16384) { reject(failure('Native live audio diagnostics exceeded the limit.')); onFailure(); return; }
        const lines = stderr.split(/\r?\n/); stderr = lines.pop();
        for (const line of lines) {
          try {
            const event = JSON.parse(line);
            if (event.type === 'prepared' && !prepared) {
              prepared = true;
              if (running) { child.stdin.write('LEASE\n'); heartbeat = setInterval(() => { if (child.stdin.writable && running) child.stdin.write('LEASE\n'); }, 500); }
              else child.stdin.end('STOP\n');
            } else if (event.type === 'ready' && prepared && !ready && event.channels === 1 && event.bits === 16 && event.sampleRate === (kind === 'capture' ? 16000 : 24000)) {
              ready = true; clearTimeout(startupTimer); resolve();
            } else if (event.type === 'closed') closedDevice = true;
            else if (event.type === 'not-opened') notOpened = true;
            else if (event.type === 'playback-started' && kind === 'playback') playbackChanged(true);
            else if (event.type === 'playback-idle' && kind === 'playback') playbackChanged(false);
            else if (event.type === 'error') { reject(failure('Native live audio reported a device error.')); onFailure(); }
          } catch { reject(failure('Native live audio sent invalid diagnostics.')); onFailure(); }
        }
      });
    });
    // A later worker can fail to spawn before start() reaches Promise.all.
    // Keep this original rejection observed while preserving it for the caller.
    readyPromise.catch(() => {});
    child.stdout.on('data', bytes => {
      if (!running || !onData) return;
      try {
        if (bytes.length > 65536) throw failure('Native capture exceeded its stream bound.');
        carry = Buffer.concat([carry, bytes]);
        while (carry.length >= 640) { onData(Buffer.from(carry.subarray(0, 640))); carry = carry.subarray(640); }
      } catch { onFailure(); }
    });
    child.stdin.on('error', () => { if (running) onFailure(); });
    child.on('error', () => { rejectReady(failure('Native live audio helper could not start.')); if (running) onFailure(); });
    child.on('close', code => {
      exited = true; clearInterval(heartbeat); clearTimeout(startupTimer); carry = Buffer.alloc(0);
      const verified = code === 0 && (closedDevice || notOpened && !ready);
      rejectReady(failure('Native live audio closed before startup completed.'));
      resolveClosed(verified);
      if (running) onFailure();
    });
    return { kind, child, ready: readyPromise, closed, hasExited: () => exited,
      stop() { clearInterval(heartbeat); if (!exited && child.stdin.writable) child.stdin.end('STOP\n'); },
      write(bytes) {
        if (!ready || !running || exited || !child.stdin.writable || child.stdin.writableLength > 96000) throw failure('Native playback cannot accept more audio.');
        if (bytes.length > 48000 || bytes.length % 2) throw failure('Native playback received an invalid PCM frame.');
        child.stdin.write(`AUDIO ${bytes.toString('base64')}\n`);
      },
      clear() { if (!exited && child.stdin.writable) child.stdin.write('CLEAR\n'); },
    };
  }
  return {
    async start({ onPcm, onError, onPlayback = () => {} }) {
      if (running || workers.length) throw failure('Native live audio is already active.');
      if (typeof onPcm !== 'function' || typeof onError !== 'function') throw failure('Native live audio callbacks are required.');
      running = true; stopping = null; onFailure = () => { if (running) onError(); }; playbackChanged = onPlayback;
      const opening = ++generation;
      const resampler = createLivePcmResampler();
      try {
        if (localRoot) {
          const release = await acquireNativeMicrophone(localRoot);
          if (opening !== generation) { release(true); throw failure('Native live audio startup was cancelled.'); }
          releaseMicrophone = release;
        }
        workers.push(launch('capture', capture, frame => onPcm(resampler.convert(frame))));
        workers.push(launch('playback', playback));
        await Promise.all(workers.map(worker => worker.ready));
      } catch (error) {
        if (opening === generation) await this.stop();
        if (['MICROPHONE_BUSY', 'MICROPHONE_CLOSING'].includes(error?.code)) throw error;
        throw failure('Native live audio could not start.');
      }
    },
    write(bytes) {
      if (!Buffer.isBuffer(bytes)) throw failure('Native playback requires PCM bytes.');
      const output = workers.find(worker => worker.kind === 'playback');
      if (!output) throw failure('Native playback is not running.');
      for (let offset = 0; offset < bytes.length; offset += 48000) output.write(bytes.subarray(offset, offset + 48000));
    },
    clear() { workers.find(worker => worker.kind === 'playback')?.clear(); },
    stop() {
      if (stopping) return stopping;
      running = false; generation++;
      const closing = workers;
      const release = releaseMicrophone;
      releaseMicrophone = null;
      for (const worker of closing) worker.stop();
      stopping = (async () => {
        let timer;
        const timeout = new Promise(resolve => { timer = setTimeout(() => { for (const worker of closing) if (!worker.hasExited()) worker.child.kill(); resolve(false); }, shutdownMs); });
        const result = await Promise.race([Promise.all(closing.map(worker => worker.closed)).then(values => values.every(Boolean)), timeout]);
        clearTimeout(timer); workers = [];
        release?.(result);
        if (!result) throw failure('Native audio device closure could not be confirmed.');
        return { deviceClosed: true, processExited: true };
      })();
      return stopping;
    },
  };
}
