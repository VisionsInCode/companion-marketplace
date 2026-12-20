import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { lstat, mkdir, realpath, writeFile } from 'node:fs/promises';
import { basename, isAbsolute, join, parse, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const SAMPLE_RATE = 16000;
const FRAME_BYTES = 640; // 20 ms, mono PCM16.
const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const script = fileURLToPath(new URL('./handsfree/capture.ps1', import.meta.url));
const playbackMonitor = Symbol('playbackMonitor');

class NativeCaptureError extends Error {}
function failure(code, message) {
  const error = new NativeCaptureError(message);
  error.code = code;
  return error;
}
function abortError(workerNotStarted = false) {
  const error = failure('CAPTURE_ABORTED', 'Native capture was cancelled.');
  error.name = 'AbortError';
  if (workerNotStarted) Object.assign(error, { workerNotStarted: true, deviceClosed: true, processExited: true });
  return error;
}
export function wavFromPcm(pcm) {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0); header.writeUInt32LE(pcm.length + 36, 4); header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22);
  header.writeUInt32LE(SAMPLE_RATE, 24); header.writeUInt32LE(SAMPLE_RATE * 2, 28);
  header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34);
  header.write('data', 36); header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

// No device access: fixed 20 ms frames keep timing and allocation deterministic.
export function createPcmSegmenter({ threshold = 0.012, minSpeechMs = 200, silenceMs = 800,
  preRollMs = 200, maxUtteranceMs = 30000 } = {}) {
  if (![threshold, minSpeechMs, silenceMs, preRollMs, maxUtteranceMs].every(Number.isFinite) ||
      threshold <= 0 || threshold > 1 || minSpeechMs < 20 || silenceMs < 20 || preRollMs < 0 ||
      maxUtteranceMs < minSpeechMs + silenceMs + preRollMs ||
      [minSpeechMs, silenceMs, preRollMs, maxUtteranceMs].some(value => value % 20)) {
    throw failure('CAPTURE_CONFIG', 'Invalid capture segmentation settings.');
  }
  const preFrames = preRollMs / 20;
  let pre = [], chunks = [], active = false, speechFrames = 0, quietFrames = 0, done = false;
  let frames = 0;
  return {
    get active() { return active; },
    get bufferedBytes() { return (pre.length + chunks.length) * FRAME_BYTES; },
    push(frame) {
      if (done) throw failure('CAPTURE_FINISHED', 'Capture segmentation is already finished.');
      if (!Buffer.isBuffer(frame) || frame.length !== FRAME_BYTES) {
        throw failure('CAPTURE_PCM', 'Capture requires complete 20 ms mono PCM16 frames.');
      }
      let sum = 0;
      for (let i = 0; i < frame.length; i += 2) sum += (frame.readInt16LE(i) / 32768) ** 2;
      const level = Math.sqrt(sum / (frame.length / 2));
      const speech = level >= threshold;
      if (!active) {
        if (!speech) {
          speechFrames = 0; chunks = [];
          if (preFrames) { pre.push(Buffer.from(frame)); if (pre.length > preFrames) pre.shift(); }
          return { level, result: null };
        }
        chunks.push(Buffer.from(frame));
        speechFrames++;
        if (speechFrames * 20 < minSpeechMs) return { level, result: null };
        chunks = [...pre, ...chunks]; pre = [];
        active = true; frames = chunks.length;
      } else {
        // Refuse the whole utterance, rather than returning a truncated recording.
        if ((frames + 1) * 20 > maxUtteranceMs) {
          done = true; pre = []; chunks = [];
          throw failure('CAPTURE_TOO_LONG', 'Utterance exceeded the 30 second capture limit. Nothing was returned.');
        }
        chunks.push(Buffer.from(frame)); frames++;
      }
      quietFrames = speech ? 0 : quietFrames + 1;
      if (quietFrames * 20 < silenceMs) return { level, result: null };
      done = true;
      const pcm = Buffer.concat(chunks); chunks = [];
      return { level, result: { wav: wavFromPcm(pcm), sampleRate: SAMPLE_RATE,
        durationMs: frames * 20, endReason: 'silence' } };
    },
    clear() { done = true; pre = []; chunks = []; },
  };
}

async function evidenceFile(directory, localRoot) {
  if (localRoot !== undefined && (typeof localRoot !== 'string' || !isAbsolute(localRoot))) {
    throw failure('CAPTURE_EVIDENCE', 'Capture localRoot must be an absolute project .local directory.');
  }
  const local = resolve(localRoot ?? join(projectRoot, '.local'));
  if (basename(local) !== '.local' || (directory !== undefined && (typeof directory !== 'string' || !isAbsolute(directory)))) {
    throw failure('CAPTURE_EVIDENCE', 'Capture diagnostics require an absolute directory inside the configured project .local root.');
  }
  const target = resolve(directory ?? join(local, 'handsfree-milestone'));
  const within = (root, path) => {
    const part = relative(root, path);
    return part !== '..' && !part.startsWith(`..${sep}`) && !isAbsolute(part);
  };
  if (!within(local, target)) throw failure('CAPTURE_EVIDENCE', 'Capture diagnostics must stay inside the project .local directory.');
  // Validate before mkdir: a pre-existing junction must not redirect even directory creation.
  // Walk from the volume root so links above .local are rejected too.
  let ancestor = parse(target).root;
  for (const part of target.slice(ancestor.length).split(sep).filter(Boolean)) {
    ancestor = join(ancestor, part);
    let entry;
    try { entry = await lstat(ancestor); }
    catch (error) { if (error.code === 'ENOENT') break; throw error; }
    if (!entry.isDirectory() || entry.isSymbolicLink() || relative(ancestor, await realpath(ancestor)) !== '') {
      throw failure('CAPTURE_EVIDENCE', 'Capture diagnostics cannot follow directory links.');
    }
  }
  await mkdir(target, { recursive: true });
  if (relative(local, await realpath(local)) !== '' || !within(local, await realpath(target))) {
    throw failure('CAPTURE_EVIDENCE', 'Capture diagnostics cannot follow a link outside .local.');
  }
  return join(target, `capture-${randomUUID()}.worker.json`);
}

function startNativeWorker() {
  if (process.platform !== 'win32' || !process.env.SystemRoot) {
    throw failure('CAPTURE_PLATFORM', 'Native microphone capture requires Windows or macOS.');
  }
  return spawn(join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
    ['-NoLogo', '-NoProfile', '-NonInteractive', '-File', script, '-Action', 'Capture'],
    { shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
}

// Calling this function is the only path that starts a microphone. Import is dormant.
export async function captureUtterance({ signal, onLevel, onPcm, onReady, evidenceDirectory, localRoot,
  microphoneRoot = localRoot ?? join(projectRoot, '.local'),
  readinessOnly = false, silenceMs = 800, spawnWorker, [playbackMonitor]: monitor } = {}) {
  if (typeof readinessOnly !== 'boolean') throw failure('CAPTURE_CONFIG', 'Capture readinessOnly must be a boolean.');
  if (onPcm !== undefined && typeof onPcm !== 'function') throw failure('CAPTURE_CONFIG', 'Capture onPcm must be a synchronous frame callback.');
  if (onReady !== undefined && typeof onReady !== 'function') throw failure('CAPTURE_CONFIG', 'Capture onReady must be a synchronous readiness callback.');
  if (signal?.aborted) throw abortError(true);
  const nativeWorker = spawnWorker === undefined;
  if (nativeWorker) {
    if (process.platform === 'darwin') {
      const { startMacCapture } = await import('./macos-voice.mjs');
      spawnWorker = () => {
        try { return startMacCapture(); }
        catch (error) { throw failure(error?.code ?? 'CAPTURE_START', error.message); }
      };
    } else spawnWorker = startNativeWorker;
  }
  const diagnosticPath = await evidenceFile(evidenceDirectory, localRoot);
  if (signal?.aborted) throw abortError(true);
  if (monitor?.closeRequested) return { monitorClosed: true, deviceClosed: true, processExited: true };
  const diagnostics = { schemaVersion: 1, startedAt: new Date().toISOString(), events: [],
    stderrBytes: 0, unrecognizedDiagnostics: 0, exitCode: null, exitSignal: null, outcome: null };
  let captureError, result, releaseMicrophone;
  try {
    if (nativeWorker) {
      const { acquireNativeMicrophone } = await import('./microphone-guard.mjs');
      releaseMicrophone = await acquireNativeMicrophone(microphoneRoot);
    }
    if (signal?.aborted) throw abortError(true);
    if (monitor?.closeRequested) result = { monitorClosed: true, deviceClosed: true, processExited: true };
    else result = await new Promise((resolveCapture, rejectCapture) => {
      const segmenter = monitor?.segmenter ?? (readinessOnly ? null : createPcmSegmenter({ silenceMs }));
      let child, heartbeat, killTimer, finalTimer, startupTimer, carry = Buffer.alloc(0), stderr = '';
      let stopping = false, settled = false, closed = false, closedDevice = false, ready = false, notOpened = false;
      let readinessBytes = 0, readinessAnnounced = false, consentPending = false;
      let pendingResult = null, pendingError = null;
      const settle = error => {
        if (settled) return;
        settled = true;
        clearInterval(heartbeat); clearTimeout(killTimer); clearTimeout(finalTimer); clearTimeout(startupTimer);
        signal?.removeEventListener('abort', abort);
        segmenter?.clear(); carry = Buffer.alloc(0);
        if (error) rejectCapture(error); else resolveCapture(pendingResult);
      };
      const stop = (error, value = null) => {
        // Cancellation wins a pending success until the process has actually closed.
        if (stopping) { if (error && !pendingError) pendingError = error; return; }
        stopping = true; pendingError = error; pendingResult = value;
        clearInterval(heartbeat); clearTimeout(startupTimer);
        segmenter?.clear(); carry = Buffer.alloc(0);
        if (closed) { settle(error); return; }
        // Before compilation is acknowledged no monitor lease has been sent,
        // so the helper cannot open a device. Give only that cold-start path its
        // bounded startup budget to report explicit never-opened closure.
        const shutdownMs = monitor && !monitor.prepared ? 15000 : 700;
        killTimer = setTimeout(() => {
          pendingError ??= failure('CAPTURE_SHUTDOWN', 'Native capture did not acknowledge device closure.');
          child?.kill();
        }, shutdownMs);
        finalTimer = setTimeout(() => {
          child?.kill();
          settle(pendingError ?? failure('CAPTURE_SHUTDOWN', 'Native capture process closure could not be confirmed.'));
        }, shutdownMs + 250);
        if (child?.stdin?.writable) child.stdin.end('STOP\n');
      };
      const abort = () => stop(abortError());
      const leaseNow = () => {
        if (stopping || !child.stdin.writable) return;
        if (monitor?.allowLease && !monitor.allowLease()) {
          stop(null, { monitorClosed: true, deviceClosed: true, processExited: true });
          return;
        }
        child.stdin.write('LEASE\n');
      };
      const checkReadiness = () => {
        if (!readinessOnly && ready && readinessBytes >= FRAME_BYTES && !readinessAnnounced && !stopping && !settled) {
          readinessAnnounced = true; clearTimeout(startupTimer);
          try {
            const callback = onReady?.();
            if (callback && typeof callback.then === 'function') {
              Promise.resolve(callback).catch(() => {});
              throw failure('CAPTURE_CALLBACK', 'Native capture readiness callbacks must be synchronous.');
            }
          } catch { stop(failure('CAPTURE_CALLBACK', 'Native capture readiness callback failed.')); return; }
        }
        if (monitor && ready && readinessBytes >= FRAME_BYTES && !stopping && !settled) { clearTimeout(startupTimer); monitor.markReady(); }
        if (readinessOnly && ready && readinessBytes >= FRAME_BYTES && !stopping && !settled) {
          stop(null, { readinessVerified: true, deviceClosed: true, processExited: true,
            exitCode: 0, sampleRate: SAMPLE_RATE, endReason: 'readiness-check' });
        }
      };
      try { child = spawnWorker(); }
      catch (error) {
        settle(error instanceof NativeCaptureError ? error : failure('CAPTURE_START', 'Native capture helper could not start.'));
        return;
      }
      if (monitor) monitor.started = true;
      child.stdin.on('error', () => { if (!stopping) stop(failure('CAPTURE_PIPE', 'Native capture control pipe failed.')); });
      child.on('error', () => {
        pendingError ??= failure('CAPTURE_START', 'Native capture helper could not start.');
        // Failed spawn emits close next; never resolve before that boundary.
      });
      child.on('close', (code, exitSignal) => {
        closed = true; diagnostics.exitCode = code; diagnostics.exitSignal = exitSignal;
        if (signal?.aborted) pendingError = abortError();
        const closureVerified = ready && closedDevice || notOpened && !ready && readinessBytes === 0;
        if ((!pendingError || monitor) && (!stopping || code !== 0 || !closureVerified || (!pendingResult && !monitor))) {
          pendingError = failure('CAPTURE_EXIT', 'Native capture stopped without a complete utterance and confirmed device closure.');
        }
        if (pendingError && code === 0 && closureVerified) { pendingError.deviceClosed = true; pendingError.processExited = true; }
        settle(pendingError);
      });
      child.stdout.on('data', bytes => {
        if (stopping || settled) return;
        try {
          // stdout/stderr are separate pipes: their events can arrive out of order.
          // Success still requires a matching ready diagnostic and confirmed closure.
          // Bound the stream fragment too, including malformed or hostile injected workers.
          if (bytes.length > 65536) throw failure('CAPTURE_PROTOCOL', 'Native capture stream exceeded its frame bound.');
          if (readinessOnly) {
            // The ready diagnostic precedes waveInStart. A complete frame proves startup;
            // count and discard the bytes without creating or returning a recording.
            readinessBytes = Math.min(FRAME_BYTES, readinessBytes + bytes.length);
            checkReadiness();
            return;
          }
          const pcm = carry.length ? Buffer.concat([carry, bytes]) : bytes;
          let offset = 0;
          for (; offset + FRAME_BYTES <= pcm.length; offset += FRAME_BYTES) {
            const frame = pcm.subarray(offset, offset + FRAME_BYTES);
            const output = segmenter.push(frame);
            // Format confirmation precedes waveInStart. A processed frame proves
            // capture has actually begun, without consuming its opening audio.
            readinessBytes = FRAME_BYTES; checkReadiness();
            if (stopping || settled) return;
            // A copy prevents a consumer from changing segmentation/WAV evidence.
            // Readiness-only capture returns above and never invokes this callback.
            const callback = onPcm?.(Buffer.from(frame));
            if (callback && typeof callback.then === 'function') {
              Promise.resolve(callback).catch(() => {});
              throw failure('CAPTURE_CALLBACK', 'Native capture PCM callbacks must be synchronous.');
            }
            onLevel?.(output.level);
            if (signal?.aborted) { abort(); return; }
            if (output.result) { stop(null, output.result); return; }
          }
          carry = Buffer.from(pcm.subarray(offset));
        } catch (error) {
          stop(error instanceof NativeCaptureError ? error : failure('CAPTURE_CALLBACK', 'Native capture level callback failed.'));
        }
      });
      const diagnostic = line => {
        try {
          const item = JSON.parse(line);
          if (item.type === 'prepared' && Object.keys(item).length === 1) {
            if (monitor?.prepared) { stop(failure('CAPTURE_PROTOCOL', 'Native capture repeated startup confirmation.')); return; }
            if (monitor) monitor.prepared = true;
            diagnostics.events.push({ type: 'prepared' });
            if (monitor && !monitor.closeRequested) { monitor.leaseIssued = true; leaseNow(); }
          } else if (item.type === 'awaiting-confirmation' && Object.keys(item).length === 1 && process.platform === 'darwin' && (!monitor || monitor.meeting) && !consentPending && !stopping && !ready) {
            consentPending = true; diagnostics.events.push({ type: 'awaiting-confirmation' });
            clearTimeout(startupTimer);
            startupTimer = setTimeout(() => stop(failure('MAC_CAPTURE_CONSENT_TIMEOUT', 'Microphone confirmation expired. Start a new recording from Companion.')), 60000);
          } else if (item.type === 'not-opened' && (item.reason === 'stop' && (monitor || process.platform === 'darwin') ||
              item.reason === 'consent-declined' && consentPending && pendingError?.code === 'MAC_CAPTURE_CONSENT_DECLINED') &&
              stopping && !ready && readinessBytes === 0 && Object.keys(item).length === 2) {
            notOpened = true; diagnostics.events.push({ type: 'not-opened', reason: item.reason });
          } else if (item.type === 'ready' && item.sampleRate === SAMPLE_RATE && item.channels === 1 && item.bits === 16 &&
              Number.isInteger(item.deviceId) && item.deviceId >= 0 && item.deviceId <= 0xffffffff &&
              typeof item.deviceName === 'string' && /^[\x20-\x7e]{0,80}$/.test(item.deviceName)) {
            if (ready) { stop(failure('CAPTURE_PROTOCOL', 'Native capture repeated its format confirmation.')); return; }
            ready = true;
            diagnostics.events.push({ type: 'ready', deviceId: item.deviceId, deviceName: item.deviceName,
              sampleRate: SAMPLE_RATE, channels: 1, bits: 16 });
            checkReadiness();
          } else if (item.type === 'closed' && ['stop', 'eof', 'lease', 'error'].includes(item.reason)) {
            closedDevice = !readinessOnly && !monitor || (stopping && item.reason === 'stop');
            diagnostics.events.push({ type: 'closed', reason: item.reason });
          } else if (item.type === 'error' && /^[A-Z0-9_]{1,60}$/.test(item.code)) {
            diagnostics.events.push({ type: 'error', code: item.code });
            const system = process.platform === 'darwin' ? 'macOS' : 'Windows';
            const message = item.code === 'MAC_CAPTURE_CONSENT_DECLINED' ? 'Microphone access was cancelled in the macOS confirmation dialog.' :
              `Native microphone capture failed (${item.code}). Check ${system} microphone permission and device availability.`;
            stop(failure(item.code, message));
          } else diagnostics.unrecognizedDiagnostics++;
        } catch { diagnostics.unrecognizedDiagnostics++; }
        if (diagnostics.events.length > 16) stop(failure('CAPTURE_PROTOCOL', 'Native capture emitted excessive diagnostics.'));
      };
      child.stderr.on('data', bytes => {
        diagnostics.stderrBytes += bytes.length;
        if (diagnostics.stderrBytes > 32768) { stop(failure('CAPTURE_PROTOCOL', 'Native capture diagnostics exceeded their bound.')); return; }
        stderr += bytes.toString('utf8');
        let newline;
        while ((newline = stderr.indexOf('\n')) >= 0) {
          diagnostic(stderr.slice(0, newline).trim()); stderr = stderr.slice(newline + 1);
        }
        if (stderr.length > 4096) { stderr = ''; stop(failure('CAPTURE_PROTOCOL', 'Native capture emitted an invalid diagnostic.')); }
      });
      signal?.addEventListener('abort', abort, { once: true });
      if (monitor) monitor.requestClose = () => stop(null, { monitorClosed: true, deviceClosed: true, processExited: true });
      if (monitor?.closeRequested) { monitor.requestClose(); return; }
      if (signal?.aborted) { abort(); return; }
      const lease = () => {
        if (!stopping && (!monitor || monitor.prepared && !monitor.closeRequested) && child.stdin.writable) {
          if (monitor) monitor.leaseIssued = true;
          try { leaseNow(); }
          catch { stop(failure('CAPTURE_LEASE', 'Native capture could not verify its lease.')); }
        }
      };
      lease(); heartbeat = setInterval(lease, 1000);
      startupTimer = setTimeout(() => stop(failure('CAPTURE_START_TIMEOUT', 'Native capture did not initialize within 15 seconds.')), 15000);
    });
  } catch (error) { captureError = error; }
  finally { releaseMicrophone?.(!captureError || captureError.deviceClosed === true); }
  diagnostics.outcome = captureError ? { ok: false, code: captureError.code ?? 'CAPTURE_ERROR' } :
    readinessOnly || monitor ? { ok: true, ...result } : { ok: true, durationMs: result.durationMs, endReason: result.endReason };
  diagnostics.finishedAt = new Date().toISOString();
  // Only sanitized metadata is retained. PCM and WAV stay in memory for the caller.
  await writeFile(diagnosticPath, JSON.stringify(diagnostics, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  if (captureError) throw captureError;
  return result;
}

// The same native worker stays open for a meeting. The caller groups its PCM
// into bounded pieces and closes the device through the acknowledged STOP path.
export function openMeetingCapture({ onPcm, onReady, evidenceDirectory, localRoot, spawnWorker, allowLease }) {
  const monitor = { meeting: true, allowLease, markReady() {}, segmenter: { push: () => ({}), clear() {} } };
  const done = captureUtterance({ onPcm, onReady, evidenceDirectory, localRoot, spawnWorker, [playbackMonitor]: monitor });
  return {
    done,
    close() {
      monitor.closeRequested = true;
      monitor.requestClose?.();
      return done;
    },
  };
}

// The monitor keeps one native device open, holds at most one bounded candidate,
// and discards subsequent PCM until the caller explicitly rearms or closes it.
export function createPlaybackSegmenter({ onTrigger, onCandidate, startupMs = 300, cooldownMs = 400 } = {}) {
  let segment, guard = startupMs / 20, held = false, candidateId = null;
  const reset = () => { segment?.clear(); segment = createPcmSegmenter({ minSpeechMs: 160, silenceMs: 600, maxUtteranceMs: 30000 }); };
  reset();
  return {
    get bufferedBytes() { return segment.bufferedBytes; },
    push(frame) {
      if (held || guard-- > 0) return { level: 0, result: null };
      let output;
      try { output = segment.push(frame); }
      catch (error) {
        if (error.code !== 'CAPTURE_TOO_LONG') throw error;
        held = true; onCandidate({ candidateId, rejected: 'too-long' }); return { level: 0, result: null };
      }
      if (segment.active && !candidateId) { candidateId = randomUUID(); onTrigger?.({ candidateId }); }
      if (output.result) { held = true; onCandidate({ candidateId, ...output.result }); }
      return { level: output.level, result: null };
    },
    rearm() { if (!held) throw failure('CAPTURE_MONITOR', 'No held playback candidate.'); held = false; candidateId = null; guard = cooldownMs / 20; reset(); },
    clear() { held = true; segment.clear(); },
  };
}

export async function openPlaybackMonitor({ signal, onLevel, onTrigger, evidenceDirectory, localRoot, microphoneRoot, spawnWorker } = {}) {
  if (signal?.aborted) throw abortError();
  let resolveReady, rejectReady, waiting, candidate, ended = false, terminalError, closing;
  const ready = new Promise((resolveValue, reject) => { resolveReady = resolveValue; rejectReady = reject; });
  ready.catch(() => {});
  const take = value => { if (waiting) { const target = waiting; waiting = null; target.resolve(value); } else candidate = value; };
  const monitor = { markReady: () => resolveReady(), segmenter: createPlaybackSegmenter({ onTrigger, onCandidate: take }) };
  const work = captureUtterance({ signal, onLevel, evidenceDirectory, localRoot, microphoneRoot,
    ...(spawnWorker ? { spawnWorker } : {}), [playbackMonitor]: monitor });
  work.then(() => { ended = true; resolveReady(); if (waiting) { waiting.resolve(null); waiting = null; } }, error => {
    ended = true; terminalError = error; rejectReady(error); if (waiting) { waiting.reject(error); waiting = null; }
  });
  return {
    ready,
    nextCandidate() {
      if (candidate) { const value = candidate; candidate = null; return Promise.resolve(value); }
      if (terminalError) return Promise.reject(terminalError);
      if (ended) return Promise.resolve(null);
      if (waiting) throw failure('CAPTURE_MONITOR', 'Only one candidate consumer is permitted.');
      return new Promise((resolveValue, reject) => { waiting = { resolve: resolveValue, reject }; });
    },
    rearm() { if (ended || closing) throw failure('CAPTURE_MONITOR', 'Playback monitor is closed.'); monitor.segmenter.rearm(); },
    close() {
      if (!closing) closing = (async () => {
        // Initialization can still be validating evidence when Off arrives.
        monitor.closeRequested = true;
        monitor.requestClose?.();
        try { await work; } catch (error) { if (error.name !== 'AbortError' || (monitor.started && !error.deviceClosed)) throw error; }
      })();
      return closing;
    },
  };
}
