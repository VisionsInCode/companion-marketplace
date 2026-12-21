import { spawn } from 'node:child_process';
import { lstat, mkdir, open, readdir, realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { UUID, executable, expectedModel, threadId } from './contract.mjs';
import { validateHandsfreeConfig } from './handsfree-core.mjs';
import { assertLocalDestination } from './companion-core.mjs';
import { bindExchange, bindingPath, loadBinding } from './exchange.mjs';
import { exchangeBaseline } from './exchange-transcript.mjs';
import { attachHandsfreeBackend } from './handsfree-ipc.mjs';
import { KOKORO_VOICES } from './kokoro-catalog.mjs';
import { KITTEN_VOICES } from './kitten-catalog.mjs';
import { conversationPreferences } from './conversation-preferences.mjs';
import { writeJson } from './voice-core.mjs';
import { resolveSubagentTarget, resolveSubagentInfo, subagentInfoMetadata, subagentInfoPath } from './subagent-navigation.mjs';
import { readHelperDetails, readHelperWork, stopHelperTurn } from './helper-work.mjs';
import { refreshRetainedBinding } from './chat-binding-refresh.mjs';
import { APPEARANCE_PREFERENCE_FIELDS, createCompanionProfile, profileActions, profileStatus, revokesVoice, validAppearancePreference } from './companion-profile.mjs';

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const uuid = value => typeof value === 'string' && value.length === 36 && UUID.test(value);
const previewStatus = args => object(args) && args.action === 'status' &&
  Object.keys(args).every(key => ['action', 'frontendId', 'rendererGeneration', 'reconnect'].includes(key));
const metadataUnavailable = 'This chat could not be verified. Reopen the companion from the intended chat; no action was sent.';
const changedBinding = 'This chat has a different model or transcript from its retained companion binding. An explicit binding migration is required; no action was sent.';
export class ChatBindingError extends Error {}
export class ThreadMetadataUnavailable extends ChatBindingError {}
export class ThreadNotLoaded extends ThreadMetadataUnavailable {}

export const helperToolNames = { work: 'handsfree_helper_work', details: 'handsfree_helper_details', stop: 'handsfree_helper_stop' };
export const helperInfoToolName = 'handsfree_subagent_info';

function validSubagentTargetArguments(args) {
  return object(args) && Object.keys(args).length === 2 && uuid(args.parentThreadId) &&
    typeof args.helperId === 'string' && /^\/root\/[a-z0-9_]{1,60}$/.test(args.helperId);
}

export function validHelperToolArguments(name, args) {
  if (!object(args) || !uuid(args.parentThreadId) || !subagentInfoPath(args.helperId)) return false;
  const count = Object.keys(args).length;
  if (name === helperToolNames.work || name === helperToolNames.details) return count === 2;
  return name === helperToolNames.stop && count === 5 && uuid(args.threadId) && uuid(args.turnId) &&
    args.threadId.toLowerCase() !== args.parentThreadId.toLowerCase() && args.explicitUser === true;
}

export function hostThreadId(request) {
  const meta = request?.params?._meta;
  if (!object(meta) || !uuid(meta.threadId) || (Object.hasOwn(meta, 'thread_id') &&
      (!uuid(meta.thread_id) || meta.thread_id.toLowerCase() !== meta.threadId.toLowerCase())))
    throw new ChatBindingError('The host did not supply one verified chat identity. Reopen the companion from the intended chat.');
  return meta.threadId.toLowerCase();
}

const desktopLogParents = ['AppData', 'Local', 'Packages', 'OpenAI.Codex_2p2nqsd0c76g0', 'LocalCache', 'Local', 'Codex', 'Logs'];
const desktopLogFile = /^codex-desktop-([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}-[0-9]{1,10})-t0-i1-([0-9]{1,16})-([0-9]{1,8})\.log$/i;
const desktopEvent = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z info \[electron-message-handler\] (.*)$/;
const subscription = /^Updating app event subscriptions for conversation conversationId=(\S+) hostId=local previousConversationId=(\S+) rendererWebContentsId=(\d{1,12}) rendererWindowAppearance=primary rendererWindowFocused=(?:true|false) rendererWindowId=(\d{1,12}) rendererWindowVisible=(true|false) server=companion subscriptionCount=\d{1,8} supported=(?:true|false)$/;
const appStatus = /^Calling app tool conversationId=(\S+) durationMs=\d{1,12}(?:\.\d{1,20})? hostId=local mcpAppId=(\S+) operation="App tool call" operationId=(\S+) rendererWebContentsId=(\d{1,12}) rendererWindowAppearance=primary rendererWindowFocused=(?:true|false) rendererWindowId=(\d{1,12}) rendererWindowVisible=(true|false) server=companion threadId=(\S+) tool=([a-z][a-z0-9_]{0,80})$/;
const desktopTailBytes = 512 * 1024, desktopLogLimit = 8, desktopTailAttempts = 3;
export const DESKTOP_DRAFT_PENDING_REASONS = Object.freeze(['snapshot-busy', 'incomplete-record', 'missing-pair']);

function linkedDesktopPanel(tail, draftId, savedId) {
  const pairedRenderers = new Map();
  for (const line of tail.split('\n').slice(0, -1)) {
    if (line.length > 1024) continue;
    const event = desktopEvent.exec(line.trimEnd())?.[1];
    if (!event) continue;
    const transition = subscription.exec(event);
    if (transition) {
      const [, to, from, renderer, window, visible] = transition;
      const panel = renderer + ':' + window;
      if (!uuid(to)) continue;
      if (pairedRenderers.has(panel) && to.toLowerCase() !== savedId && to.toLowerCase() !== from.toLowerCase())
        pairedRenderers.set(panel, 'superseded');
      else if (!pairedRenderers.has(panel) && visible === 'true' && to.toLowerCase() === savedId &&
          uuid(from) && from.toLowerCase() === draftId) pairedRenderers.set(panel, 'pending');
      continue;
    }
    const status = appStatus.exec(event);
    if (!status) continue;
    const [, conversation, app, operationId, renderer, window, visible, thread, tool] = status;
    const panel = renderer + ':' + window;
    if (!pairedRenderers.has(panel) || pairedRenderers.get(panel) === 'superseded' ||
        !uuid(operationId) || !uuid(app) || app.toLowerCase() !== draftId || !uuid(conversation) || !uuid(thread)) continue;
    const ids = [conversation.toLowerCase(), thread.toLowerCase()];
    if (ids.every(id => id === draftId)) continue; // An overlapping status on the old draft can arrive late.
    if (!ids.every(id => id === savedId)) pairedRenderers.set(panel, 'superseded');
    else if (tool === 'handsfree_control' && visible === 'true') pairedRenderers.set(panel, 'verified');
  }
  const states = [...pairedRenderers.values()];
  if (states.includes('superseded')) return 'unavailable';
  if (tail && !tail.endsWith('\n')) return states.length ? 'incomplete' : 'partial';
  if (states.includes('verified')) return 'verified';
  return states.length ? 'pending' : 'missing';
}
function sameDesktopLog(info, expected) {
  return info.isFile() && info.nlink === 1 && info.ino === expected.ino && info.dev === expected.dev && info.birthtimeMs === expected.birthtimeMs;
}

function newestDesktopLogs(names, onlySession) {
  const currentFiles = new Map();
  for (const name of names) {
    const parts = desktopLogFile.exec(name);
    if (!parts) continue;
    const [, sessionId, stream, part] = parts, session = sessionId.toLowerCase();
    if (onlySession && session !== onlySession) continue;
    const rotation = stream.padStart(16, '0') + part.padStart(8, '0');
    if (!currentFiles.has(session) || rotation > currentFiles.get(session).rotation) currentFiles.set(session, { name, rotation });
  }
  return currentFiles;
}

function sameDesktopSnapshot(info, expected) {
  return info.size === expected.size && info.mtimeMs === expected.mtimeMs && info.ctimeMs === expected.ctimeMs;
}

async function desktopLogDirectories(root) {
  let directories = [root];
  for (const pattern of [/^\d{4}$/, /^\d{2}$/, /^\d{2}$/]) {
    const next = [];
    for (const directory of directories) {
      const names = (await readdir(directory, { withFileTypes: true })).filter(entry => entry.isDirectory() && pattern.test(entry.name))
        .map(entry => entry.name).sort().reverse().slice(0, 2);
      for (const name of names) {
        const path = join(directory, name);
        if ((await lstat(path)).isDirectory()) next.push(path);
      }
    }
    directories = next;
  }
  return directories;
}

async function currentDesktopRoll(directory, name, session) {
  return newestDesktopLogs(await readdir(directory), session).get(session)?.name === name;
}

async function currentDesktopSessionRoll(root, directory, name, session) {
  for (const candidate of await desktopLogDirectories(root)) {
    if (candidate === directory) return currentDesktopRoll(directory, name, session);
    if (newestDesktopLogs(await readdir(candidate), session).has(session)) return false;
  }
  return false;
}

async function readDesktopSnapshot(path, expected) {
  const file = await open(path, 'r');
  try {
    const current = await file.stat();
    if (!sameDesktopLog(current, expected) || current.size < expected.size) return null;
    const start = Math.max(0, current.size - desktopTailBytes);
    const bytes = Buffer.alloc(current.size - start);
    const { bytesRead } = await file.read(bytes, 0, bytes.length, start);
    const data = bytes.subarray(0, bytesRead);
    const firstLine = start === 0 ? 0 : data.indexOf(10) + 1;
    const text = start > 0 && firstLine === 0 ? '' : data.toString('utf8', firstLine);
    return { current, text, completeRead: bytesRead === bytes.length };
  } finally { await file.close(); }
}

async function desktopLogTail(directory, name, session, expected, classify, attempts = desktopTailAttempts) {
  const path = join(directory, name);
  let relevant = false;
  while (attempts > 0) {
    attempts--;
    const snapshot = await readDesktopSnapshot(path, expected);
    if (!snapshot) break;
    const status = classify(snapshot.text);
    relevant ||= !['missing', 'partial'].includes(status);
    if (!await currentDesktopRoll(directory, name, session)) break;
    const last = await lstat(path);
    if (!sameDesktopLog(last, expected) || last.size < snapshot.current.size) break;
    if (sameDesktopSnapshot(last, snapshot.current) && snapshot.completeRead) return { status, info: last, attempts };
    expected = last;
  }
  return { status: 'unstable', relevant };
}

async function verifyDesktopMatch(root, match, classify) {
  const { directory, name, session } = match, path = join(directory, name);
  let snapshot = match;
  while (snapshot.status === 'verified') {
    // Enumerate the dated hierarchy again, between checks of the matching file.
    const before = await lstat(path);
    if (!sameDesktopLog(before, snapshot.info) || before.size < snapshot.info.size) return 'unstable';
    if (!await currentDesktopSessionRoll(root, directory, name, session)) return 'unstable';
    const after = await lstat(path);
    if (!sameDesktopLog(after, snapshot.info) || after.size < before.size) return 'unstable';
    if (sameDesktopSnapshot(before, snapshot.info) && sameDesktopSnapshot(after, before)) return 'verified';
    snapshot = await desktopLogTail(directory, name, session, after, classify, snapshot.attempts);
  }
  return snapshot.status;
}

// The native route supplies the saved identity. Desktop logs can
// only corroborate that exact pair on the same local panel. Never return
// paths, record contents, other identities or timing from this read.
export async function readDesktopDraftTransition(draftId, savedId, { platform = process.platform, home = homedir(), onPending } = {}) {
  if (platform !== 'win32' || !isAbsolute(home) || !uuid(draftId) || !uuid(savedId)) return 'unavailable';
  draftId = draftId.toLowerCase(); savedId = savedId.toLowerCase();
  if (draftId === savedId) return 'unavailable';
  let root = home;
  try {
    if (!(await lstat(root)).isDirectory()) return 'unavailable';
    for (const part of desktopLogParents) {
      root = join(root, part);
      if (!(await lstat(root)).isDirectory()) return 'unavailable';
    }
    const directories = await desktopLogDirectories(root);
    let scanned = 0, match, unstable = false, incomplete = false, unresolvedMatch = false;
    const classify = text => linkedDesktopPanel(text, draftId, savedId);
    const newerSessions = new Set();
    scan: for (const directory of directories) {
      const currentFiles = newestDesktopLogs(await readdir(directory));
      for (const session of newerSessions) currentFiles.delete(session);
      // Evidence split across log rolls cannot prove the current panel's route.
      for (const session of currentFiles.keys()) newerSessions.add(session);
      const names = [...currentFiles].sort((a, b) => b[1].name.localeCompare(a[1].name)).slice(0, 4 * desktopLogLimit);
      const files = [];
      for (const [session, { name }] of names) {
        const info = await lstat(join(directory, name));
        if (info.isFile() && info.nlink === 1) files.push({ name, session, info });
      }
      files.sort((a, b) => b.info.mtimeMs - a.info.mtimeMs);
      for (const { name, session, info } of files) {
        if (scanned === desktopLogLimit) break scan;
        scanned++;
        const tail = await desktopLogTail(directory, name, session, info, classify);
        if (tail.status === 'unavailable') return 'unavailable';
        if (tail.status === 'verified') match ??= { directory, name, session, ...tail };
        if (tail.status === 'unstable') { unstable = true; unresolvedMatch ||= tail.relevant; }
        if (tail.status === 'incomplete') { incomplete = true; unresolvedMatch = true; }
        if (tail.status === 'partial') incomplete = true;
      }
    }
    if (match && !unresolvedMatch) {
      const status = await verifyDesktopMatch(root, match, classify);
      if (status === 'verified' || status === 'unavailable') return status;
      unstable = status === 'unstable';
      incomplete = status === 'incomplete' || status === 'partial';
    }
    if (!scanned) return 'unavailable';
    onPending?.(unstable ? 'snapshot-busy' : incomplete ? 'incomplete-record' : 'missing-pair');
    return 'pending';
  } catch { return 'unavailable'; }
}

export function normalizeTranscriptPath(path) {
  if (typeof path !== 'string') throw new ChatBindingError(metadataUnavailable);
  if (/^\\\\\?\\UNC\\/i.test(path)) return `\\\\${path.slice(8)}`;
  return /^\\\\\?\\[a-z]:\\/i.test(path) ? path.slice(4) : path;
}

// This short-lived connection only reads metadata. It never resumes a thread,
// starts a turn, changes configuration, or supplies a model override.
export async function readThreadMetadata(config, id, dependencies = {}) {
  id = threadId(id); await executable(config.codex);
  const start = dependencies.spawn ?? spawn;
  return new Promise((resolve, reject) => {
    let child, buffer = Buffer.alloc(0), stdoutBytes = 0, stderrBytes = 0, initialized = false, result = null, settled = false;
    const fail = (ErrorType = ChatBindingError) => {
      if (settled) return; settled = true; clearTimeout(timer);
      child?.stdin.destroy(); child?.kill(); reject(new ErrorType(metadataUnavailable));
    };
    const timer = setTimeout(fail, 10000);
    try { child = start(config.codex, ['app-server', '--stdio'], { windowsHide: true, shell: false, stdio: ['pipe', 'pipe', 'pipe'] }); }
    catch { fail(); return; }
    const send = value => child.stdin.write(`${JSON.stringify(value)}\n`);
    child.on('error', () => fail()); child.stdin.on('error', () => fail());
    child.stderr.on('data', bytes => { stderrBytes += bytes.length; if (stderrBytes > 65536) fail(); });
    child.stdout.on('data', bytes => {
      if (settled) return;
      stdoutBytes += bytes.length; if (stdoutBytes > 2 * 1024 * 1024) { fail(); return; }
      buffer = Buffer.concat([buffer, bytes]);
      for (;;) {
        const end = buffer.indexOf(10); if (end < 0) return;
        const line = buffer.subarray(0, end); buffer = buffer.subarray(end + 1);
        let message;
        try { message = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(line)); } catch { fail(); return; }
        if (message?.id === 1 && !initialized && object(message.result) && !message.error) {
          initialized = true; send({ method: 'initialized', params: {} });
          send({ id: 2, method: 'thread/read', params: { threadId: id, includeTurns: false } });
        } else if (message?.id === 2 && initialized && !result &&
            (!Object.hasOwn(message, 'jsonrpc') || message.jsonrpc === '2.0') &&
            Object.keys(message).every(key => ['jsonrpc', 'id', 'error'].includes(key)) &&
            object(message.error) && message.error.code === -32600 && message.error.message === 'thread not loaded: ' + id) {
          fail(ThreadNotLoaded); return;
        } else if (message?.id === 2 && initialized && !result && object(message.result?.thread) && !message.error) {
          const thread = message.result.thread;
          result = { id: thread.id, path: thread.path, model: thread.model, name: thread.name,
            ...(Object.hasOwn(thread, 'ephemeral') ? { ephemeral: thread.ephemeral } : {}),
            ...(Object.hasOwn(thread, 'forkedFromId') ? { forkedFromId: thread.forkedFromId } : {}),
            ...(Object.hasOwn(thread, 'forkedFromThreadId') ? { forkedFromThreadId: thread.forkedFromThreadId } : {}),
            ...(Object.hasOwn(thread, 'source') ? { source: thread.source } : {}),
            ...(Object.hasOwn(thread, 'parentThreadId') ? { parentThreadId: thread.parentThreadId } : {}) };
          child.stdin.end();
        } else if (Object.hasOwn(message ?? {}, 'id')) { fail(); return; }
      }
    });
    child.on('close', (code, signal) => {
      if (settled) return;
      if (code !== 0 || signal || !result || buffer.toString('utf8').trim()) { fail(); return; }
      settled = true; clearTimeout(timer); resolve(result);
    });
    send({ id: 1, method: 'initialize', params: { clientInfo: { name: 'voicecompanion-codex', version: '0.2.30' }, capabilities: {} } });
  });
}

export async function verifiedMetadata(base, id, read = readThreadMetadata) {
  const value = await read(base, id);
  if (value == null) throw new ThreadMetadataUnavailable(metadataUnavailable);
  if (!object(value) || !uuid(value.id) || value.id.toLowerCase() !== id) throw new ChatBindingError(metadataUnavailable);
  let model, path, transcript;
  try {
    model = value.model == null ? null : expectedModel(value.model);
    path = value.path == null ? null : normalizeTranscriptPath(value.path);
    if (path !== null && (!isAbsolute(path) || !path.toLowerCase().endsWith('.jsonl'))) throw new Error();
  } catch { throw new ChatBindingError(metadataUnavailable); }
  if (model === null || path === null) throw new ThreadMetadataUnavailable(metadataUnavailable);
  try { transcript = await realpath(path); }
  catch (error) {
    if (error.code === 'ENOENT') throw new ThreadMetadataUnavailable(metadataUnavailable);
    throw new ChatBindingError(metadataUnavailable);
  }
  const title = typeof value.name === 'string' && value.name.length <= 160 && !/[\p{Cc}\p{Cf}\p{Cs}]/u.test(value.name)
    ? value.name.trim() : '';
  return { transcript, model, title: title || `Chat ${id.slice(0, 8)}`,
    ...(Object.hasOwn(value, 'ephemeral') ? { ephemeral: value.ephemeral } : {}),
    ...(Object.hasOwn(value, 'source') ? { source: value.source } : {}),
    ...(Object.hasOwn(value, 'forkedFromId') ? { forkedFromId: value.forkedFromId } : {}),
    ...(Object.hasOwn(value, 'forkedFromThreadId') ? { forkedFromThreadId: value.forkedFromThreadId } : {}),
    ...(Object.hasOwn(value, 'parentThreadId') ? { parentThreadId: value.parentThreadId } : {}) };
}

// Quiet helper tools use the host's parent UUID independently of Voice.
export function selectHelperTool(request, loadParent, ensureOpen, dependencies) {
  const parentId = hostThreadId(request), { name, arguments: args } = request.params;
  const navigation = name === 'handsfree_subagent_target', info = name === helperInfoToolName;
  const valid = value => info ? object(value) && Object.keys(value).length === 2 && uuid(value.parentThreadId) && subagentInfoPath(value.helperId) :
    navigation ? validSubagentTargetArguments(value) : validHelperToolArguments(name, value);
  if (!valid(args) || args.parentThreadId.toLowerCase() !== parentId)
    throw new ChatBindingError('This helper does not belong to the verified chat.');
  const selection = Object.freeze({ ...args });
  const check = () => {
    ensureOpen();
    if (hostThreadId(request) !== parentId || request.params.name !== name ||
        !valid(request.params.arguments) ||
        !Object.entries(selection).every(([key, field]) => request.params.arguments[key] === field))
      throw new ChatBindingError(metadataUnavailable);
  };
  const call = async value => {
    if (!valid(value) || !Object.entries(selection).every(([key, field]) => value[key] === field))
      throw new ChatBindingError(metadataUnavailable);
    check();
    const config = Object.freeze(await loadParent(parentId));
    check();
    const verify = async () => {
      check();
      const metadata = await loadParent(parentId, config);
      check();
      if (metadata.transcript !== config.transcript || metadata.expectedModel !== config.expectedModel || metadata.codex !== config.codex ||
          metadata.projectRoot !== config.projectRoot)
        throw new ChatBindingError(changedBinding);
    };
    if (navigation) {
      const target = await (dependencies.resolveSubagentTarget ?? resolveSubagentTarget)(config, selection.helperId, dependencies);
      await verify();
      return verifiedSubagentTarget(target, parentId, selection.helperId);
    }
    if (info) {
      const information = await (dependencies.resolveSubagentInfo ?? resolveSubagentInfo)(config, selection.helperId, dependencies);
      await verify();
      if (!object(information) || information.parentThreadId !== parentId || information.agentPath !== selection.helperId)
        throw new ChatBindingError('This helper chat could not be verified.');
      return { parentThreadId: parentId, agentPath: selection.helperId, ...subagentInfoMetadata(information) };
    }
    if (name !== helperToolNames.stop) {
      const read = name === helperToolNames.details ? dependencies.readHelperDetails ?? readHelperDetails : dependencies.readHelperWork ?? readHelperWork;
      const work = await read(config, selection.helperId, dependencies);
      await verify();
      return work;
    }
    const target = { threadId: selection.threadId.toLowerCase(), turnId: selection.turnId.toLowerCase() };
    return (dependencies.stopHelperTurn ?? stopHelperTurn)(config, selection.helperId, target, { ...dependencies,
      authorizeHelperStop: async invoke => { await verify(); check(); return invoke(); } });
  };
  if (info) return { subagentInfo: call };
  return navigation ? { resolveSubagent: call } : { helperControl: call };
}

function verifiedSubagentTarget(target, parentId, helperId) {
  if (!object(target) || target.parentThreadId !== parentId || target.agentPath !== helperId || !uuid(target.threadId) || target.threadId.toLowerCase() === parentId)
    throw new ChatBindingError('This helper chat could not be verified.');
  return { parentThreadId: parentId, threadId: target.threadId.toLowerCase(), agentPath: helperId };
}

// Explicit operator entry point. Metadata is fetched again inside the shared
// reservations before publishing; this does not dispatch a message.
export async function refreshChatBinding(rawBase, id, dependencies = {}) {
  const base = validateHandsfreeConfig(rawBase), selected = threadId(id);
  const read = dependencies.readThreadMetadata ?? readThreadMetadata;
  const metadata = await verifiedMetadata(base, selected, read);
  const config = { ...base, threadId: selected,
    evidenceRoot: selected === base.threadId ? base.evidenceRoot : join(base.evidenceRoot, 'chats', selected) };
  return refreshRetainedBinding(config, metadata, { ...dependencies,
    readMetadata: () => verifiedMetadata(base, selected, read) });
}

async function seedPreferences(base, config) {
  const name = value => typeof value === 'string' && [...value.trim()].length <= 40 && !/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(value);
  const validators = {
    'name-preference.json': [['userName', 'companionName'], value => name(value.userName) && name(value.companionName)],
    'appearance-preference.json': [APPEARANCE_PREFERENCE_FIELDS, validAppearancePreference],
    'voice-preference.json': [['voiceId'], value => [...KOKORO_VOICES, ...KITTEN_VOICES].some(voice => voice.id === value.voiceId) || /^(windows|macos):[a-f0-9]{24}$/.test(value.voiceId ?? '')],
    'read-replies-preference.json': [['readRepliesAloud'], value => typeof value.readRepliesAloud === 'boolean'],
    'conversation-preference.json': [['wakeMode', 'language'], value => Boolean(conversationPreferences({ wakeMode: value.wakeMode, language: value.language }))],
  };
  for (const [file, [keys, valid]] of Object.entries(validators)) {
    const source = join(base.evidenceRoot, file), destination = join(config.evidenceRoot, file);
    await assertLocalDestination(source, join(base.projectRoot, '.local'));
    await assertLocalDestination(destination, join(base.projectRoot, '.local'));
    let value;
    try {
      const handle = await open(source, 'r');
      try {
        const info = await handle.stat(); if (!info.isFile() || info.size > 4096) continue;
        const bytes = Buffer.alloc(4097), { bytesRead } = await handle.read(bytes, 0, bytes.length, 0);
        if (bytesRead !== info.size) continue;
        value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, bytesRead)));
      } finally { await handle.close(); }
      if (!object(value) || value.schemaVersion !== 1 || Object.keys(value).some(key => !['schemaVersion', ...keys].includes(key)) || !valid(value)) continue;
    } catch { continue; }
    await writeJson(destination, value).catch(error => { if (error.code !== 'EEXIST') throw error; });
  }
}

export function createChatRouter(rawBase, dependencies = {}) {
  const base = validateHandsfreeConfig(rawBase), read = dependencies.readThreadMetadata ?? readThreadMetadata;
  const attach = dependencies.attachHandsfreeBackend ?? attachHandsfreeBackend, entries = new Map(), frontends = new Map(), pendingResumes = new Map();
  const nativeFirstPaint = dependencies.nativeFirstPaint === true;
  const previewProfiles = nativeFirstPaint ? createCompanionProfile(base.profileRoot ?? base.projectRoot, base.projectRoot) : null;
  const opened = new Map(), previewFrontends = new Map(), failedEntries = new WeakSet();
  let closed = false;
  async function createEntry(id, allowRefresh = false) {
    const metadata = await verifiedMetadata(base, id, read), original = id === base.threadId;
    if (original && metadata.transcript !== await realpath(normalizeTranscriptPath(base.transcript))) throw new ChatBindingError(changedBinding);
    const candidate = { ...base, threadId: id, transcript: original ? base.transcript : metadata.transcript,
      expectedModel: metadata.model, evidenceRoot: original ? base.evidenceRoot : join(base.evidenceRoot, 'chats', id) };
    if (!original) { delete candidate.savedAttempt; delete candidate.verificationGrant; }
    let config = validateHandsfreeConfig(candidate), bindingRefresh = null;
    await assertLocalDestination(config.evidenceRoot, join(base.projectRoot, '.local'));
    await mkdir(config.evidenceRoot, { recursive: true });
    let exists = true;
    try { await stat(bindingPath(config.evidenceRoot, id)); } catch (error) { if (error.code === 'ENOENT') exists = false; else throw error; }
    if (exists) {
      let retained = await loadBinding(config.evidenceRoot, id);
      if (await realpath(normalizeTranscriptPath(retained.transcript)) !== metadata.transcript) throw new ChatBindingError(changedBinding);
      if (retained.expectedModel !== metadata.model && allowRefresh) {
        try { retained = (await refreshRetainedBinding(config, metadata, { ...dependencies,
          readMetadata: () => verifiedMetadata(base, id, read) })).binding; }
        catch { /* Passive status remains available; old evidence stays authoritative. */ }
      }
      if (retained.expectedModel !== metadata.model) bindingRefresh = {
        required: true, reason: 'selected-model-changed', selectedModel: metadata.model,
        message: 'This chat uses a different model. Voice activation is blocked while the retained binding is protected. Let this chat finish, then reopen the companion to refresh it safely.' };
      config = validateHandsfreeConfig({ ...config, transcript: retained.transcript, expectedModel: retained.expectedModel });
      if (retained.expectedModel !== base.expectedModel) { const next = { ...config }; delete next.savedAttempt; config = validateHandsfreeConfig(next); }
      await exchangeBaseline(config.transcript, id, retained.initialBaseline);
    } else {
      await bindExchange(config.evidenceRoot, { thread: id, transcript: config.transcript, expectedModel: config.expectedModel });
      if (!original && !base.profileRoot) await seedPreferences(base, config);
    }
    const controller = await attach(config);
    if (closed) { await controller.close(); throw new ChatBindingError(metadataUnavailable); }
    return { config, title: metadata.title, controller, bindingRefresh,
      blocked: bindingRefresh ? new ChatBindingError(changedBinding) : null, checking: null, opening: null, reconnecting: null };
  }
  function cacheEntry(id, allowRefresh) {
    const attempt = createEntry(id, allowRefresh);
    void attempt.catch(() => { failedEntries.add(attempt); });
    entries.set(id, attempt);
    return attempt;
  }
  async function recheck(entry) {
    if (entry.checking) return entry.checking;
    entry.bindingRefresh = null;
    entry.blocked = new ChatBindingError(metadataUnavailable);
    entry.checking = (async () => {
      const value = await verifiedMetadata(base, entry.config.threadId, read);
      if (value.transcript !== await realpath(normalizeTranscriptPath(entry.config.transcript)))
        throw new ChatBindingError(changedBinding);
      entry.bindingRefresh = value.model === entry.config.expectedModel ? null : { required: true, reason: 'selected-model-changed', selectedModel: value.model,
        message: 'This chat uses a different model. Voice activation is blocked while the retained binding is protected. Let this chat finish, then reopen the companion to refresh it safely.' };
      entry.title = value.title; entry.blocked = entry.bindingRefresh ? new ChatBindingError(changedBinding) : null;
    })().catch(error => { entry.blocked = error; throw error; }).finally(() => { entry.checking = null; });
    return entry.checking;
  }
  function refreshOpenedEntry(entry, id) {
    entry.opening ??= (async () => {
      await recheck(entry);
      if (!entry.bindingRefresh) return entry;
      // Reopening can refresh an idle binding. First status must wait until
      // this finishes before it pins a renderer to the retained model.
      const current = entry.controller.connected === false ? null : await entry.controller.status();
      if (current && (current.mode || current.audioReady || current.liveVoice?.active || !['off', 'error', 'ready'].includes(current.phase))) return entry;
      await entry.controller.close();
      return cacheEntry(id, true);
    })().finally(() => { entry.opening = null; });
    return entry.opening;
  }
  async function verifyNavigationBinding(entry) {
    const value = await verifiedMetadata(base, entry.config.threadId, read);
    if (value.transcript !== await realpath(normalizeTranscriptPath(entry.config.transcript)) || value.model !== entry.config.expectedModel)
      throw new ChatBindingError(changedBinding);
  }
  async function loadHelperParent(id) {
    const metadata = await verifiedMetadata(base, id, read);
    const pending = entries.get(id);
    const retained = (await pending?.catch(() => null))?.config ?? (id === base.threadId ? base : null);
    if (retained && (metadata.transcript !== await realpath(normalizeTranscriptPath(retained.transcript)) || metadata.model !== retained.expectedModel))
      throw new ChatBindingError(changedBinding);
    return { codex: base.codex, threadId: id, transcript: metadata.transcript, expectedModel: metadata.model,
      projectRoot: base.profileRoot ?? base.projectRoot };
  }
  async function reconnectEntry(entry) {
    if (entry.reconnecting) return entry.reconnecting;
    if (entry.controller.connected !== false) return;
    if (entry.blocked && !entry.bindingRefresh) throw entry.blocked;
    entry.reconnecting = (async () => {
      const controller = await attach(entry.config);
      if (closed || entry.blocked && !entry.bindingRefresh) {
        await controller.close();
        throw entry.blocked ?? new ChatBindingError(metadataUnavailable);
      }
      entry.controller = controller;
    })().finally(() => { entry.reconnecting = null; });
    return entry.reconnecting;
  }
  const select = async request => {
    if (closed) throw new ChatBindingError(metadataUnavailable);
    const id = hostThreadId(request), params = request.params, args = params.arguments ?? {}, control = params.name === 'handsfree_control';
    if (Object.values(helperToolNames).includes(params.name) || params.name === helperInfoToolName) return selectHelperTool(request, loadHelperParent, () => {
      if (closed) throw new ChatBindingError(metadataUnavailable);
    }, dependencies);
    if (object(args) && Object.hasOwn(args, 'reconnect') && (!control || args.action !== 'status' || args.reconnect !== true))
      throw new ChatBindingError('Reconnect requires an explicit status request.');
    const reconnect = control && args.action === 'status' && args.reconnect === true;
    const navigation = params.name === 'handsfree_subagent_target';
    if (navigation && (!validSubagentTargetArguments(args) || args.parentThreadId.toLowerCase() !== id))
      throw new ChatBindingError('This helper does not belong to the verified chat.');
    let refreshOnOpen = params.name === 'handsfree_open';
    let pinned, preview, resumeRequest = null;
    if (control) {
      if (!uuid(args.frontendId) || !Number.isSafeInteger(args.rendererGeneration) || args.rendererGeneration < 0)
        throw new ChatBindingError('This panel has no verified renderer identity. Reopen the companion from this chat.');
      pinned = frontends.get(args.frontendId);
      if (pinned && (pinned.threadId !== id || args.rendererGeneration < pinned.rendererGeneration))
        throw new ChatBindingError('This panel belongs to a different chat or an older renderer. Reopen it from the intended chat.');
      preview = previewFrontends.get(args.frontendId);
      if (preview && (preview.threadId !== id || args.rendererGeneration < preview.rendererGeneration))
        throw new ChatBindingError('This panel belongs to a different chat or an older renderer. Reopen it from the intended chat.');
      if (!pinned && args.action !== 'status' && (preview || opened.has(id)))
        throw new ChatBindingError('Verify this panel from the intended chat before using its controls.');
      if (previewStatus(args) && opened.get(id)?.frontendId === args.frontendId) {
        refreshOnOpen = true;
        opened.delete(id);
      }
      if (base.profileRoot && profileActions.has(args.action) && !pinned)
        throw new ChatBindingError('Open Companion from the intended chat before editing the profile.');
      if (!pinned && frontends.size >= 128) throw new ChatBindingError(metadataUnavailable);
      const pending = pendingResumes.get(args.frontendId);
      if (pending && pending.threadId === id && args.rendererGeneration >= pending.rendererGeneration &&
          ['pause', 'stop', 'release'].includes(args.action)) pending.revoked = true;
      if (args.action === 'resume') {
        if (!pending && pendingResumes.size >= 128) throw new ChatBindingError(metadataUnavailable);
        if (pending) pending.revoked = true;
        resumeRequest = { threadId: id, rendererGeneration: args.rendererGeneration, revoked: false, dispatched: false };
        pendingResumes.set(args.frontendId, resumeRequest);
      }
    }
    const refresh = reconnect || refreshOnOpen || (control && ['start', 'resume'].includes(args.action));
    const requirePendingResume = () => {
      if (resumeRequest && !resumeRequest.dispatched && (resumeRequest.revoked || pendingResumes.get(args.frontendId) !== resumeRequest)) {
        const error = new ChatBindingError('The pending resume was revoked before dispatch. Voice remains paused; return to this chat to resume.');
        error.reason = 'resume-revoked-before-dispatch'; throw error;
      }
    };
    try {
    let attempt = entries.get(id);
    const cached = Boolean(attempt);
    if (!cached) {
      if (entries.size >= 16) throw new ChatBindingError(metadataUnavailable);
      attempt = cacheEntry(id, refresh);
    } else if (!refresh && preview && !preview.passiveRetryUsed && previewStatus(args) && failedEntries.has(attempt)) {
      // One later status from the previewed renderer may recover a failed
      // initial proof. Concurrent status calls share the replacement promise.
      preview.passiveRetryUsed = true;
      attempt = cacheEntry(id, true);
    }
    let entry;
    try { entry = await attempt; }
    catch (error) {
      if (!cached || !refresh || closed) throw error;
      if (entries.get(id) === attempt) cacheEntry(id, true);
      entry = await entries.get(id);
    }
    if (cached && refreshOnOpen) entry = await refreshOpenedEntry(entry, id);
    else if (cached && refresh) await recheck(entry);
    else if (control && args.action === 'status' && !pinned) {
      const verifying = entry.opening ?? entry.checking;
      if (verifying) await verifying;
      const latest = entries.get(id);
      if (latest !== attempt) entry = await latest;
    }
    if (cached && navigation) await verifyNavigationBinding(entry);
    requirePendingResume();
    if (closed) throw new ChatBindingError(metadataUnavailable);
    if (control) {
      // Re-read after async resolution: concurrent first requests must not pin
      // one frontend to two chats or let an older renderer replace a newer one.
      pinned = frontends.get(args.frontendId);
      if (pinned && (pinned.threadId !== id || args.rendererGeneration < pinned.rendererGeneration))
        throw new ChatBindingError('This panel belongs to a different chat or an older renderer. Reopen it from the intended chat.');
      if (pinned && pinned.model !== entry.config.expectedModel) throw new ChatBindingError(changedBinding);
      const retained = (pinned || entry.bindingRefresh) && (['status', 'pause', 'stop', 'release'].includes(args.action) ||
        revokesVoice(args));
      if (entry.blocked && !retained) throw entry.blocked;
      frontends.set(args.frontendId, { threadId: id, model: entry.config.expectedModel, rendererGeneration: args.rendererGeneration });
      previewFrontends.delete(args.frontendId);
    } else if (entry.blocked && !(params.name === 'handsfree_open' && entry.bindingRefresh)) throw entry.blocked;
    const current = action => {
      requirePendingResume();
      const pin = control ? frontends.get(args.frontendId) : null;
      if (closed || (control && (!pin || pin.threadId !== id || pin.model !== entry.config.expectedModel || pin.rendererGeneration !== args.rendererGeneration)))
        throw new ChatBindingError('This panel renderer is stale. Reopen the companion from the intended chat.');
      if (entry.blocked && !((pin || params.name === 'handsfree_open' && entry.bindingRefresh) &&
          (['status', 'pause', 'stop', 'release'].includes(action) || action === args.action && revokesVoice(args)))) throw entry.blocked;
    };
    if (reconnect) {
      current('status');
      if (entry.blocked && !entry.bindingRefresh) throw entry.blocked;
      await reconnectEntry(entry);
      current('status');
      if (entry.blocked && !entry.bindingRefresh) throw entry.blocked;
    }
    return { status: async () => { current('status'); return decorate(entry, await entry.controller.status()); },
      resolveSubagent: async value => {
        current('subagent-target');
        if (!navigation || value.helperId !== args.helperId || value.parentThreadId !== args.parentThreadId) throw new ChatBindingError(metadataUnavailable);
        const target = await (dependencies.resolveSubagentTarget ?? resolveSubagentTarget)(entry.config, value.helperId, dependencies);
        await verifyNavigationBinding(entry); current('subagent-target');
        return verifiedSubagentTarget(target, id, args.helperId);
      },
      control: async value => {
        current(value.action);
        if (!control || value.frontendId !== args.frontendId || value.rendererGeneration !== args.rendererGeneration) throw new ChatBindingError(metadataUnavailable);
        if ((reconnect && value.action !== 'status') ||
            (Object.hasOwn(value, 'reconnect') && (!reconnect || value.action !== 'status' || value.reconnect !== true)))
          throw new ChatBindingError('Reconnect requires an explicit status request.');
        if (resumeRequest) {
          resumeRequest.dispatched = true;
          if (pendingResumes.get(args.frontendId) === resumeRequest) pendingResumes.delete(args.frontendId);
        }
        const { reconnect: _reconnect, ...command } = value;
        return decorate(entry, await entry.controller.control(command));
      } };
    } catch (error) {
      if (resumeRequest && pendingResumes.get(args.frontendId) === resumeRequest) pendingResumes.delete(args.frontendId);
      throw error;
    }
  };
  const decorate = (entry, state) => ({ ...state, binding: { ...state.binding, title: entry.title,
      ...(entry.bindingRefresh ? { selectedModel: entry.bindingRefresh.selectedModel, refreshRequired: true } : {}) },
      ...(entry.bindingRefresh ? { bindingRefresh: entry.bindingRefresh, sendEnabled: false, savedAvailable: false } : {}) });
  select.readPinnedStatus = async (id, args) => {
    const pin = frontends.get(args.frontendId);
    const cached = entries.get(id);
    const samePin = () => !closed && pin && frontends.get(args.frontendId) === pin && entries.get(id) === cached &&
      pin.threadId === id && pin.model === args.pinnedStatus.model && pin.rendererGeneration === args.rendererGeneration;
    if (!cached || failedEntries.has(cached) || !samePin()) throw new ChatBindingError(changedBinding);
    const entry = await cached;
    const verified = () => samePin() && !entry.blocked && !entry.bindingRefresh && entry.config.expectedModel === pin.model;
    if (!verified()) throw new ChatBindingError(changedBinding);
    const state = await entry.controller.control({ action: 'status', frontendId: args.frontendId, rendererGeneration: args.rendererGeneration });
    if (!verified()) throw new ChatBindingError(changedBinding);
    return decorate(entry, state);
  };
  // Opening the native app serves its presentation before the engine can
  // read transcript history. Preview slots carry no verified renderer rights.
  if (nativeFirstPaint) select.preview = async request => {
    if (closed) throw new ChatBindingError(metadataUnavailable);
    const { name, arguments: args } = request.params;
    if (name !== 'handsfree_open' && (name !== 'handsfree_control' || !previewStatus(args))) return undefined;
    const id = hostThreadId(request);
    if (name === 'handsfree_open') {
      if (!opened.has(id) && opened.size >= 128) opened.delete(opened.keys().next().value);
      opened.set(id, { frontendId: null });
    } else {
      const slot = opened.get(id);
      if (!slot || slot.frontendId || !uuid(args.frontendId) || !Number.isSafeInteger(args.rendererGeneration) || args.rendererGeneration < 0 ||
          frontends.has(args.frontendId) || previewFrontends.has(args.frontendId) || previewFrontends.size >= 128) return undefined;
      slot.frontendId = args.frontendId;
      previewFrontends.set(args.frontendId, { threadId: id, rendererGeneration: args.rendererGeneration });
    }
    const profile = profileStatus(await previewProfiles.load(id));
    return { passiveOpen: true, binding: { threadId: id }, profile, appearance: profile.appearance, names: profile.names };
  };
  select.close = async () => {
    closed = true;
    await Promise.allSettled([...entries.values()].map(async promise => (await promise).controller.close()));
  };
  return select;
}
