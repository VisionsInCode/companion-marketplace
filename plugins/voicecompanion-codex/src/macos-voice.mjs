import { spawn } from 'node:child_process';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { accessSync, constants, lstatSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, posix } from 'node:path';
import { PassThrough } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { assertLocalDestination } from './companion-core.mjs';
import { exactText, MAX_AUDIO_BYTES, MAX_TEXT_BYTES, sha256, validateText, validateWav, writeJson, writeNew } from './voice-core.mjs';

const bundle = fileURLToPath(new URL('./macos/CompanionVoice.app', import.meta.url));
const executable = join(bundle, 'Contents', 'MacOS', 'CompanionVoice');
const maxPacket = 32768;
const tokenBytes = 64;
const validField = value => typeof value === 'string' && value.length > 0 && value.length <= 256 && !/[\0\r\n]/.test(value);

function socketError(message) { const error = new Error(message); error.code = 'MAC_VOICE_SOCKET'; return error; }

export function macSocketDirectory() {
  const directory = tmpdir();
  let info;
  try { info = lstatSync(directory); } catch { throw socketError('The private macOS temporary directory is unavailable.'); }
  if (!posix.isAbsolute(directory) || !info.isDirectory() || info.uid !== process.getuid() || (info.mode & 0o077) !== 0) {
    throw socketError('Companion voice requires a private macOS temporary directory owned by the current user.');
  }
  return directory;
}

export function macSocketPath(directory, name) {
  const path = posix.join(directory, name);
  // Darwin sockaddr_un has 104 bytes for the path including the trailing NUL.
  if (!posix.isAbsolute(directory) || Buffer.byteLength(path) >= 104) throw socketError('The macOS temporary directory path is too long for Companion voice.');
  return path;
}

// LaunchServices gives the helper its own app identity for macOS privacy permissions.
// The socket exists only while this process has an operation. It contains no files,
// sits in a private 0700 directory and cannot be used to issue other operations.
function startHelper(command, args = []) {
  if (process.platform !== 'darwin' || !['arm64', 'x64'].includes(process.arch)) {
    const error = new Error('Companion voice requires macOS 13.5 or later on Apple Silicon or Intel.');
    error.code = 'MAC_VOICE_PLATFORM'; throw error;
  }
  try { accessSync(executable, constants.X_OK); }
  catch { const error = new Error('This Companion package has no executable macOS voice helper.'); error.code = 'MAC_VOICE_HELPER_MISSING'; throw error; }
  const socketRoot = macSocketDirectory();
  macSocketPath(socketRoot, 'v-XXXXXX/s');
  const worker = new EventEmitter();
  worker.stdin = new PassThrough(); worker.stdout = new PassThrough(); worker.stderr = new PassThrough();
  const key = Buffer.from(randomBytes(32).toString('hex'), 'ascii');
  let directory, server, launcher, peer, timer, cancelled = false, finished = false, exitCode = null;
  const sockets = new Set();

  const finish = async (code, error) => {
    if (finished) return;
    finished = true; clearTimeout(timer);
    for (const socket of sockets) socket.destroy();
    server?.close(); worker.stdin.destroy(); worker.stdout.end(); worker.stderr.end();
    if (directory) await rm(directory, { recursive: true, force: true }).catch(() => {});
    if (error) worker.emit('error', new Error('The macOS voice helper could not launch.'));
    worker.emit('close', code, null);
  };
  worker.kill = () => {
    cancelled = true;
    for (const socket of sockets) socket.destroy();
    server?.close();
    // The helper independently exits when its peer disappears. A forced close
    // cannot establish the worker's normal device-close acknowledgement.
    if (launcher) return launcher.kill();
    void finish(null);
    return false;
  };

  const begin = async () => {
    directory = await mkdtemp(join(socketRoot, 'v-'));
    if (cancelled) {
      await rm(directory, { recursive: true, force: true });
      return;
    }
    const path = macSocketPath(directory, 's');
    const receive = socket => {
      if (peer || cancelled || sockets.size >= 4) { socket.destroy(); return; }
      sockets.add(socket);
      let buffer = Buffer.alloc(0), authenticated = false;
      const authenticationTimer = setTimeout(() => { if (!authenticated) socket.destroy(); }, 1000);
      socket.on('error', () => socket.destroy());
      socket.on('close', () => { clearTimeout(authenticationTimer); sockets.delete(socket); });
      socket.on('data', bytes => {
        buffer = buffer.length ? Buffer.concat([buffer, bytes]) : bytes;
        if (!authenticated) {
          if (buffer.length < tokenBytes) return;
          if (peer || !timingSafeEqual(buffer.subarray(0, tokenBytes), key)) { socket.destroy(); return; }
          authenticated = true; peer = socket; clearTimeout(authenticationTimer); clearTimeout(timer);
          buffer = buffer.subarray(tokenBytes);
          // A half-closed input still allows device-close diagnostics and exit status.
          worker.stdin.pipe(socket);
        }
        while (buffer.length >= 5) {
          const type = buffer[0], length = buffer.readUInt32LE(1);
          if (exitCode !== null || type > 2 || length < 1 || length > maxPacket || (type === 2 && length !== 1)) {
            exitCode = null; socket.destroy(); return;
          }
          if (buffer.length < length + 5) break;
          const payload = buffer.subarray(5, length + 5);
          buffer = buffer.subarray(length + 5);
          if (type === 2) exitCode = payload[0];
          else (type === 0 ? worker.stdout : worker.stderr).write(payload);
        }
      });
      socket.on('end', () => { if (authenticated && buffer.length) exitCode = null; });
    };
    server = createServer({ allowHalfOpen: true }, receive);
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(path, resolve);
    });
    if (cancelled) return finish(null);
    launcher = spawn('/usr/bin/open', ['-n', '-W', '-g', '-a', bundle, '--args', path, key.toString('ascii'), command, ...args],
      { shell: false, stdio: 'ignore' });
    timer = setTimeout(() => { if (!peer) { worker.kill(); void finish(null, true); } }, 7000);
    launcher.once('error', () => { void finish(null, true); });
    launcher.once('close', code => {
      if (!peer || peer.readableEnded || peer.destroyed) void finish(code === 0 && !cancelled ? exitCode : null, !peer && !cancelled);
      else {
        // App exit does not guarantee Node has already consumed the last socket data.
        const drained = () => { clearTimeout(drainTimer); void finish(code === 0 && !cancelled ? exitCode : null); };
        const drainTimer = setTimeout(() => { void finish(null); }, 250);
        peer.once('end', drained); peer.once('close', drained);
      }
    });
  };
  void begin().catch(() => { void finish(null, !cancelled); });
  return worker;
}

export function startMacCapture() { return startHelper('capture'); }

async function runHelper(command, args, { signal, limit = MAX_TEXT_BYTES, timeout = 15000 } = {}) {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const worker = startHelper(command, args);
    const chunks = [];
    let bytes = 0, diagnostic = null, failure = null;
    function end(error) { failure ??= error; worker.kill(); }
    const abort = () => end(signal.reason);
    const timer = setTimeout(() => end(new Error('The macOS voice helper timed out.')), timeout);
    signal?.addEventListener('abort', abort, { once: true });
    worker.stdout.on('data', data => {
      bytes += data.length;
      if (bytes > limit) end(new Error('The macOS voice helper exceeded its output limit.'));
      else chunks.push(data);
    });
    worker.stderr.on('data', data => {
      if (diagnostic || !/^MAC_[A-Z_]{1,50}\n$/.test(data.toString('ascii'))) return;
      diagnostic = data.toString('ascii').trim();
    });
    worker.on('error', error => { failure ??= error; });
    worker.once('close', code => {
      clearTimeout(timer); signal?.removeEventListener('abort', abort);
      if (failure) reject(failure);
      else if (code !== 0) {
        const error = new Error(diagnostic ? `macOS voice could not complete (${diagnostic}).` : 'macOS voice helper did not confirm completion.');
        error.code = diagnostic; reject(error);
      } else resolve(Buffer.concat(chunks, bytes));
    });
  });
}

function speechLanguage(language) {
  if (!['auto', 'en-US', 'da-DK'].includes(language)) throw new Error('Choose System language, English, or Danish for macOS recognition.');
  return language;
}

const permissions = ['authorized', 'pending', 'denied', 'restricted'];
function authorizationState(proof, inputOnly = false) {
  const { microphone, speech, onDevice, available, output } = proof;
  if (!permissions.includes(microphone) || !permissions.includes(speech) || [onDevice, available, output].some(value => typeof value !== 'boolean')) {
    throw new Error('Invalid macOS voice status.');
  }
  const granted = microphone === 'authorized' && speech === 'authorized';
  const ready = granted && onDevice && available && (output || inputOnly);
  const canRequestPermissions = [microphone, speech].includes('pending') && ![microphone, speech].some(value => value === 'denied' || value === 'restricted');
  let message = 'macOS on-device voice is ready.';
  if (!output && !inputOnly) message = 'Install a macOS system voice in System Settings, then check voice again.';
  else if (canRequestPermissions) message = 'Allow Companion Voice to use the microphone and macOS Speech Recognition.';
  else if (!granted) message = 'Allow Companion Voice in System Settings under Privacy & Security > Microphone and Speech Recognition.';
  else if (!onDevice || !available) message = 'On-device recognition is unavailable for this language on this Mac. Check macOS Dictation languages or choose another recognition language.';
  return { ready, canConfigure: granted && (output || inputOnly), canRequestPermissions, message, microphone, speech };
}

async function inspectAuthorization(command, { language = 'auto', signal, run = runHelper, inputOnly = false } = {}) {
  const locale = speechLanguage(language);
  try {
    const output = await run(inputOnly ? `${command}-input` : command, [locale], { signal, limit: 4096, timeout: command === 'authorize' ? 120000 : 10000 });
    return authorizationState(JSON.parse(exactText(output)), inputOnly);
  } catch (error) {
    signal?.throwIfAborted();
    return { ready: false, canConfigure: false, canRequestPermissions: false, microphone: 'unknown', speech: 'unknown',
      message: ['MAC_VOICE_HELPER_MISSING', 'MAC_VOICE_PLATFORM', 'MAC_VOICE_SOCKET'].includes(error?.code) ? error.message : 'The macOS voice helper could not be verified. Check that Companion was installed intact.' };
  }
}

export function inspectMacVoice(_projectRoot, options) { return inspectAuthorization('inspect', options); }
export function requestMacVoicePermissions(_projectRoot, options) { return inspectAuthorization('authorize', options); }

export async function listMacVoices(run = runHelper) {
  try {
    const voices = JSON.parse(exactText(await run('voices', [], { limit: 65536 })));
    if (!Array.isArray(voices) || !voices.length || voices.length > 128 || voices.some(voice =>
      !validField(voice?.identifier) || !validField(voice?.label) || !validField(voice?.language)) ||
      new Set(voices.map(voice => voice.identifier)).size !== voices.length) throw new Error('Invalid macOS voice inventory.');
    return voices.map(({ identifier, label, language }) => ({ identifier, label, language }));
  } catch { return []; }
}

export async function transcribeMacVoice(wav, prefix, { signal, language = 'auto', localRoot, run = runHelper } = {}) {
  await assertLocalDestination(wav, localRoot); await assertLocalDestination(prefix, localRoot);
  const file = `${prefix}.txt`, locale = speechLanguage(language);
  try {
    signal?.throwIfAborted();
    const bytes = await run('recognize', [locale, wav], { signal, timeout: 45000 });
    signal?.throwIfAborted();
    if (bytes.length > MAX_TEXT_BYTES) throw new Error('The macOS transcription exceeded its output limit.');
    const text = exactText(bytes);
    if (text.includes('\0')) throw new Error('Invalid macOS transcription.');
    await writeNew(file, bytes);
    await writeJson(`${prefix}.worker.json`, { ok: true, engine: 'macos', language, onDevice: true, textBytes: bytes.length });
    return { file, text };
  } catch (error) { await writeJson(`${prefix}.worker.json`, { ok: false, engine: 'macos', language }); throw error; }
}

export async function recognizeMacMeeting(wav, { localRoot, signal }) {
  await assertLocalDestination(wav, localRoot);
  const text = exactText(await runHelper('recognize', ['auto', wav], { signal, timeout: 45000 }));
  if (text.includes('\0')) throw new Error('Invalid macOS transcription.');
  return text;
}

export async function synthesizeMacVoice(text, prefix, voice, { signal, localRoot, run = runHelper } = {}) {
  validateText(text);
  if (!validField(voice)) throw new Error('Invalid macOS voice identifier.');
  await assertLocalDestination(prefix, localRoot);
  const input = `${prefix}.txt`, output = `${prefix}.wav`;
  await writeNew(input, text);
  try {
    signal?.throwIfAborted();
    const audio = await run('synthesize', [voice, input], { signal, limit: MAX_AUDIO_BYTES, timeout: 60000 });
    signal?.throwIfAborted();
    await writeNew(output, validateWav(audio));
    await writeJson(`${prefix}.worker.json`, { ok: true, engine: 'macos', voice, textBytes: Buffer.byteLength(text),
      textSha256: createHash('sha256').update(text, 'utf8').digest('hex'), audioSha256: await sha256(output) });
    return output;
  } catch (error) { await writeJson(`${prefix}.worker.json`, { ok: false, engine: 'macos' }); throw error; }
}
