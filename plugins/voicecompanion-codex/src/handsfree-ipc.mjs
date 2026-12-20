import { createHash, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { closeSync, lstatSync, openSync } from 'node:fs';
import { lstat, readdir, readFile, unlink } from 'node:fs/promises';
import { createConnection, createServer } from 'node:net';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createHandsfree, validateHandsfreeConfig } from './handsfree-core.mjs';
import { createSharedHandsfree } from './handsfree-shared.mjs';
import { macSocketDirectory, macSocketPath } from './macos-voice.mjs';
import { writeJson } from './voice-core.mjs';

export const HANDSFREE_SHARED_VERSION = '0.2.14/1';
export const MAX_IPC_BYTES = 26 * 1024 * 1024;
const MAX_REQUEST_BYTES = 16384, MAX_PENDING = 64, RPC_MS = 12000;
const sourceRoot = dirname(fileURLToPath(import.meta.url));
const canonical = value => value && typeof value === 'object' && !Array.isArray(value)
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;

export async function handsfreeIdentity(config, codeVersion) {
  const hash = createHash('sha256').update(HANDSFREE_SHARED_VERSION).update('\0');
  if (codeVersion === undefined) {
    const visit = async (directory, prefix = '') => {
      const entries = (await readdir(directory, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name));
      for (const entry of entries) {
        if (entry.name === 'assets') continue;
        const name = `${prefix}${entry.name}`, path = join(directory, entry.name);
        if (entry.isDirectory()) await visit(path, `${name}/`);
        else if (/\.(mjs|html|ps1|cs|json)$/.test(entry.name)) hash.update(name).update('\0').update(await readFile(path)).update('\0');
      }
    };
    await visit(sourceRoot);
  } else hash.update(codeVersion);
  return hash.update('\0').update(JSON.stringify(canonical(validateHandsfreeConfig(config)))).digest('hex');
}
export function handsfreeEndpoint(identity, { platform = process.platform, macDirectory } = {}) {
  if (!/^[a-f0-9]{64}$/.test(identity)) throw new Error('Invalid shared companion identity.');
  if (platform === 'darwin') return macSocketPath(macDirectory ?? macSocketDirectory(), `v${Buffer.from(identity, 'hex').toString('base64url')}`);
  return platform === 'win32' ? `\\\\.\\pipe\\voicecompanion-codex-${identity}` : join(tmpdir(), `voicecompanion-${identity}.sock`);
}

function listen(server, endpoint) {
  return new Promise((resolve, reject) => {
    const failed = error => { server.removeListener('listening', ready); reject(error); };
    const ready = () => { server.removeListener('error', failed); resolve(); };
    server.once('error', failed); server.once('listening', ready); server.listen(endpoint);
  });
}

function socketRefused(endpoint) {
  return new Promise((resolve, reject) => {
    const socket = createConnection(endpoint);
    const timer = setTimeout(() => { socket.destroy(); reject(new Error('Could not verify the existing macOS voice socket.')); }, 1000);
    socket.once('connect', () => { clearTimeout(timer); socket.destroy(); resolve(false); });
    socket.once('error', error => { clearTimeout(timer); resolve(error.code === 'ECONNREFUSED'); });
  });
}

function verifyMacSocketLockFile(file) {
  const info = lstatSync(file), uid = process.getuid?.();
  if (!info.isFile() || info.nlink !== 1 || info.size !== 0 || uid !== undefined && (info.uid !== uid || (info.mode & 0o077) !== 0)) {
    throw new Error('The macOS voice startup lock is not an empty private file.');
  }
  if (['-journal', '-wal', '-shm'].some(suffix => lstatSync(`${file}${suffix}`, { throwIfNoEntry: false }))) {
    throw new Error('Unexpected companion files beside the macOS voice startup lock.');
  }
  return info;
}

export async function withMacSocketLock(endpoint, run) {
  const { DatabaseSync } = await import('node:sqlite');
  const file = `${endpoint}.lock.sqlite`;
  // Synchronous exclusive creation closes its descriptor before any connection
  // in this process can lock this inode. Never replace or remove the lock file.
  if (!lstatSync(file, { throwIfNoEntry: false })) {
    try { closeSync(openSync(file, 'wx', 0o600)); }
    catch (error) { if (error.code !== 'EEXIST') throw error; }
  }
  const prior = verifyMacSocketLockFile(file);
  const db = new DatabaseSync(file);
  let locked = false;
  try {
    db.exec('PRAGMA busy_timeout = 0');
    const deadline = performance.now() + 1500;
    while (!locked) {
      // The empty lock database needs no durable pages. A memory journal
      // preserves SQLite locking without creating recoverable sidecar files.
      try { db.exec('PRAGMA journal_mode = MEMORY; BEGIN IMMEDIATE'); locked = true; }
      catch (error) {
        // SQLITE_BUSY (possibly extended) means another connection holds the lock.
        if ((error.errcode & 0xff) !== 5) throw error;
        if (performance.now() >= deadline) {
          const busy = new Error('Another macOS voice backend is starting.'); busy.code = 'EADDRINUSE'; throw busy;
        }
        await delay(25);
      }
    }
    const current = verifyMacSocketLockFile(file);
    if (current.dev !== prior.dev || current.ino !== prior.ino) throw new Error('The macOS voice startup lock was replaced.');
    return await run();
  } finally {
    try { if (locked) db.exec('ROLLBACK'); }
    finally { db.close(); }
  }
}

async function listenMac(server, endpoint) {
  // Contenders serialize through a process-owned SQLite write lock. A crash
  // releases it without deleting a filesystem object other contenders may use.
  await withMacSocketLock(endpoint, async () => {
    try { await listen(server, endpoint); }
    catch (error) {
      if (error.code !== 'EADDRINUSE') throw error;
      const prior = await lstat(endpoint);
      if (!prior.isSocket() || prior.uid !== process.getuid() || !await socketRefused(endpoint)) throw error;
      const current = await lstat(endpoint);
      if (!current.isSocket() || current.uid !== prior.uid || current.dev !== prior.dev || current.ino !== prior.ino) throw error;
      await unlink(endpoint);
      await listen(server, endpoint);
    }
  });
}

function readFrames(socket, limit, receive, onFailure) {
  let buffer = Buffer.alloc(0);
  socket.on('data', chunk => {
    buffer = Buffer.concat([buffer, chunk]);
    for (;;) {
      const end = buffer.indexOf(10);
      if ((end < 0 && buffer.length > limit) || end > limit) { onFailure(); socket.destroy(); return; }
      if (end < 0) return;
      const bytes = buffer.subarray(0, end); buffer = buffer.subarray(end + 1);
      try { receive(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))); }
      catch { onFailure(); socket.destroy(); return; }
    }
  });
}

// listen() is the singleton lock: a losing process never constructs a core.
export async function startHandsfreeBackend(config, { identity, endpoint, createController = createHandsfree, dependencies = {}, idleMs = 1500 } = {}) {
  config = validateHandsfreeConfig(config);
  identity ??= await handsfreeIdentity(config);
  const defaultEndpoint = endpoint === undefined || process.platform === 'darwin' && endpoint === handsfreeEndpoint(identity);
  endpoint ??= handsfreeEndpoint(identity);
  let shared, core, idleTimer, closing, stopped = false;
  const ready = Promise.withResolvers();
  ready.promise.catch(() => {});
  const sockets = new Set();
  const shutdown = () => {
    if (closing) return closing;
    stopped = true; clearTimeout(idleTimer);
    closing = (async () => {
      for (const socket of sockets) socket.destroy();
      await new Promise(resolve => server.close(resolve));
      await ready.promise.catch(() => {}); await shared?.close();
    })();
    return closing;
  };
  const idle = () => { clearTimeout(idleTimer); if (!sockets.size && !stopped) idleTimer = setTimeout(() => { void shutdown(); }, idleMs); };
  const server = createServer(socket => {
    sockets.add(socket); clearTimeout(idleTimer);
    let adapter, welcomed = false, inflight = 0;
    const timer = setTimeout(() => socket.destroy(), RPC_MS);
    socket.on('error', () => {});
    socket.once('close', () => { clearTimeout(timer); sockets.delete(socket); void adapter?.close().catch(() => {}); idle(); });
    readFrames(socket, MAX_REQUEST_BYTES, message => {
      if (!message || !Number.isSafeInteger(message.id) || message.id < 1 || ++inflight > MAX_PENDING) { socket.destroy(); return; }
      const respond = response => { const bytes = JSON.stringify({ id: message.id, ...response }); if (Buffer.byteLength(bytes) > MAX_IPC_BYTES) socket.destroy(); else if (!socket.destroyed) socket.write(`${bytes}\n`); };
      void (async () => {
        if (!welcomed) {
          if (message.method !== 'hello' || message.identity !== identity) throw new Error('Shared companion binding does not match.');
          welcomed = true; await ready.promise;
          if (socket.destroyed || stopped) return;
          adapter = shared.attach(); clearTimeout(timer); respond({ result: await adapter.status() }); return;
        }
        if (!adapter) throw new Error('Shared companion handshake is incomplete.');
        if (message.method === 'status') {
          await core.refreshProfile?.();
          respond({ result: await adapter.status() });
        }
        else if (message.method === 'control') respond({ result: await adapter.control(message.args) });
        else throw new Error('Unknown shared companion method.');
      })().catch(() => respond({ error: 'The shared companion action was refused. Refresh status; no retry was made.' })).finally(() => { inflight--; });
    }, () => {});
  });
  try {
    if (process.platform === 'darwin' && defaultEndpoint) await listenMac(server, endpoint);
    else await listen(server, endpoint);
    core = await createController(config, dependencies);
    shared = createSharedHandsfree(core);
    ready.resolve();
  } catch (error) {
    ready.reject(error);
    if (server.listening) await shutdown();
    throw error;
  }
  idle();
  return { endpoint, identity, close: shutdown, get adapterCount() { return shared.adapterCount; } };
}

export async function connectHandsfreeBackend(endpoint, identity) {
  const socket = createConnection(endpoint);
  await new Promise((resolve, reject) => { const timer = setTimeout(() => { socket.destroy(); reject(new Error('Shared companion connection timed out.')); }, RPC_MS);
    socket.once('connect', () => { clearTimeout(timer); resolve(); }); socket.once('error', error => { clearTimeout(timer); reject(error); }); });
  let nextId = 0, closed = false, latest;
  const pending = new Map();
  const failed = () => {
    closed = true;
    for (const item of pending.values()) { clearTimeout(item.timer); item.reject(new Error('Shared companion disconnected. The action was not retried.')); }
    pending.clear();
  };
  socket.on('error', failed); socket.on('close', failed);
  readFrames(socket, MAX_IPC_BYTES, message => {
    const item = pending.get(message?.id); if (!item) { socket.destroy(); return; }
    pending.delete(message.id); clearTimeout(item.timer);
    if (message.error || !Object.hasOwn(message, 'result')) item.reject(new Error('The shared companion action was refused.'));
    else { latest = message.result; item.resolve(message.result); }
  }, failed);
  const request = (method, fields = {}) => new Promise((resolve, reject) => {
    if (closed || socket.destroyed || pending.size >= MAX_PENDING) { reject(new Error('Shared companion is unavailable.')); return; }
    const id = ++nextId, bytes = JSON.stringify({ id, method, ...fields });
    if (Buffer.byteLength(bytes) > MAX_REQUEST_BYTES) { reject(new Error('Shared companion request is too large.')); return; }
    const timer = setTimeout(() => { pending.delete(id); reject(new Error('Shared companion response timed out. The action was not retried.')); socket.destroy(); }, RPC_MS);
    pending.set(id, { resolve, reject, timer }); socket.write(`${bytes}\n`);
  });
  try { await request('hello', { identity }); } catch (error) { socket.destroy(); throw error; }
  return { status: () => request('status'), control: args => request('control', { args }), cachedStatus: () => latest,
    get connected() { return !closed && !socket.destroyed; },
    close: async () => { if (!closed) { socket.end(); socket.destroy(); } } };
}

export async function attachHandsfreeBackend(config, { codeVersion, spawnBackend } = {}) {
  config = validateHandsfreeConfig(config);
  const identity = await handsfreeIdentity(config, codeVersion), endpoint = handsfreeEndpoint(identity);
  // Only transport establishment can be repeated. A control RPC is never replayed.
  try { return await connectHandsfreeBackend(endpoint, identity); }
  catch (error) { if (!['ENOENT', 'ECONNREFUSED'].includes(error.code)) throw error; }
  if (spawnBackend) await spawnBackend({ config, identity, endpoint });
  else {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), '--backend'], { detached: true, windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'] });
    child.on('error', () => {}); child.stdin.on('error', () => {});
    child.stdin.end(JSON.stringify({ config, identity })); child.unref();
  }
  const deadline = Date.now() + RPC_MS;
  while (Date.now() < deadline) {
    try { return await connectHandsfreeBackend(endpoint, identity); }
    catch (error) { if (!['ENOENT', 'ECONNREFUSED'].includes(error.code)) throw error; }
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  throw new Error('The shared companion could not start. No action was sent.');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1] && process.argv[2] === '--backend') {
  let bootConfig;
  try {
    let input = '';
    for await (const chunk of process.stdin) { input += chunk; if (Buffer.byteLength(input) > MAX_REQUEST_BYTES) throw new Error('Invalid bootstrap.'); }
    const { config, identity } = JSON.parse(input);
    bootConfig = validateHandsfreeConfig(config);
    if (await handsfreeIdentity(config) !== identity) throw new Error('Code or configuration changed during startup.');
    await startHandsfreeBackend(config, { identity });
  } catch (error) {
    // EADDRINUSE is the expected losing side of the atomic startup race.
    if (bootConfig && error.code !== 'EADDRINUSE') await writeJson(join(bootConfig.evidenceRoot, `backend-exception-${randomUUID()}.json`), {
      name: error?.name ?? 'Error', message: String(error?.message ?? error), stack: error?.stack ?? null,
    }).catch(() => {});
    process.exitCode = 1;
  }
}
