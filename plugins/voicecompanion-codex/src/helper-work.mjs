import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { unlink } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { PROTECTED_THREAD, UUID } from './contract.mjs';
import { plainDirectory, plainPath } from './microphone-guard.mjs';
import { resolveSubagentWorkTarget } from './subagent-navigation.mjs';
import { writeNew } from './voice-core.mjs';

const MAX_ITEMS = 100;
const MAX_STEPS = 50;
const detailLimits = new Map([['update', 4000], ['result', 24000]]);
const MAX_STDOUT_BYTES = 4 * 1024 * 1024;
const turnStatuses = new Set(['inProgress', 'completed', 'interrupted', 'failed']);
const threadStatuses = new Set(['active', 'idle', 'notLoaded', 'systemError']);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const canonicalId = value => typeof value === 'string' && value.length === 36 && UUID.test(value) ? value.toLowerCase() : null;
const epochMs = seconds => Number.isSafeInteger(seconds) && seconds >= 0 && Number.isSafeInteger(seconds * 1000) ? seconds * 1000 : null;
const validCursor = value => value === null || typeof value === 'string' && value.length > 0 && value.length <= 4096 &&
  !/[\p{Cc}\p{Cf}\p{Cs}]/u.test(value);

export class HelperWorkError extends Error {
  constructor(message = 'This helper’s work could not be verified.', dispatchAttempted = false) {
    super(message);
    this.name = 'HelperWorkError';
    this.dispatchAttempted = dispatchAttempted;
  }
}

const itemLabels = new Map([
  ['mcpToolCall', 'MCP tool'], ['dynamicToolCall', 'Tool call'], ['collabAgentToolCall', 'Helper coordination'],
  ['webSearch', 'Web search'], ['imageView', 'Image inspection'], ['imageGeneration', 'Image generation'],
  ['plan', 'Plan update'], ['enteredReviewMode', 'Review started'], ['exitedReviewMode', 'Review finished'],
]);
const commandLabels = new Map([
  ['git status', 'Git status'], ['git diff', 'Git diff'], ['npm test', 'Test run'], ['node --test', 'Test run'],
]);
const fixedLabels = new Set([
  ...itemLabels.values(), ...commandLabels.values(), 'Read files', 'Listed files', 'Searched files', 'Shell command', 'Changed files',
]);

function sourceBasename(path) {
  if (typeof path !== 'string' || path.length > 4096 || /[\p{Cc}\p{Cf}\p{Cs}]/u.test(path)) return null;
  const name = path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1);
  const match = /^([a-z][a-z0-9_-]{0,27})\.(?:[cm]?[jt]s|[jt]sx|cs|razor|css|html|py|rb|go|rs|java|kt|swift|cpp|cc|c|h|hpp|vue|svelte|sql|sh|ps1)$/i.exec(name);
  if (!match || /pass|credential|secret|token|auth|key|cert|config|setting|environment|connectionstring/i.test(match[1]) ||
      /^(?:akia|asia)[a-z0-9]{16}$|^(?:gh[pousr]_|github_pat_|sk[-_]|xox[baprs]-|eyj)/i.test(match[1])) return null;
  return name;
}

export function helperWorkSteps(steps) {
  if (!Array.isArray(steps)) return [];
  return steps.slice(-MAX_STEPS).flatMap(step => {
    const label = step?.label;
    if (typeof label !== 'string' || label.length > 45) return [];
    if (fixedLabels.has(label)) return [{ label }];
    const file = /^(?:Read|Changed) (.+)$/.exec(label)?.[1];
    return file && sourceBasename(file) === file ? [{ label }] : [];
  });
}

export function helperDetailsMessage(value, kind) {
  const limit = detailLimits.get(kind), text = value?.text;
  if (!limit || !object(value) || typeof value.truncated !== 'boolean' || typeof text !== 'string' || text.length > limit || !text.trim() ||
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\p{Cs}]/u.test(text) ||
      /^gAAAAA[A-Za-z0-9_-]{74,}={0,2}$/.test(text.trim())) return undefined;
  return { text, truncated: value.truncated };
}

function visibleMessage(item, kind) {
  if (typeof item?.text !== 'string') return undefined;
  const moderation = item.moderation;
  if (moderation != null && (!object(moderation) || typeof moderation.moderated !== 'boolean' ||
      !(moderation.display === null && !moderation.moderated || moderation.display?.mode === 'show' && moderation.display.version === 1)))
    return undefined;
  const limit = detailLimits.get(kind), truncated = item.text.length > limit;
  let text = item.text.slice(0, limit);
  if (truncated && /[\ud800-\udbff]$/.test(text) && /^[\udc00-\udfff]$/.test(item.text[limit])) text = text.slice(0, -1);
  return helperDetailsMessage({ text, truncated }, kind);
}

function helperMessages(items, completed) {
  // Items arrive newest first. Only an explicitly phased assistant message can
  // supply visible Markdown, and an unpublishable final never reveals an older one.
  const messages = items.filter(item => item.type === 'agentMessage');
  let update;
  for (const item of messages) {
    if (item.phase !== 'commentary') continue;
    update = visibleMessage(item, 'update');
    if (update) break;
  }
  const result = completed ? visibleMessage(messages.find(item => item.phase === 'final_answer'), 'result') : undefined;
  return { ...(update ? { update } : {}), ...(result ? { result } : {}) };
}

function itemLabel(item) {
  if (item.type === 'commandExecution') {
    const action = item.commandActions?.length === 1 ? item.commandActions[0] : null;
    if (action?.type === 'read') {
      const file = sourceBasename(action.path);
      return file ? `Read ${file}` : 'Read files';
    }
    if (action?.type === 'listFiles') return 'Listed files';
    if (action?.type === 'search') return 'Searched files';
    return commandLabels.get(item.command) ?? 'Shell command';
  }
  if (item.type === 'fileChange') {
    const file = item.changes?.length === 1 ? sourceBasename(item.changes[0]?.path) : null;
    return file ? `Changed ${file}` : 'Changed files';
  }
  return itemLabels.get(item.type);
}

class StaleHelperTurn extends Error {}
class HelperStopReserved extends HelperWorkError {
  constructor() { super('A stop request for this helper turn is already in progress or was previously attempted.'); }
}

async function reserveHelperStop(projectRoot, threadKey) {
  const directory = join(projectRoot, '.local', 'helper-stops');
  const key = createHash('sha256').update(threadKey).digest('hex');
  const file = join(directory, `${key}.receipt`);
  await plainDirectory(directory, true);
  try { await writeNew(file, '1\n'); }
  catch (error) {
    if (error.code === 'EEXIST') throw new HelperStopReserved();
    throw error;
  }
  const owner = await plainPath(file, false);
  if (!owner) throw new HelperWorkError();
  return async () => {
    if (!await plainDirectory(directory)) return;
    const receipt = await plainPath(file, false);
    if (receipt?.dev === owner.dev && receipt.ino === owner.ino) await unlink(file);
  };
}

function staleInterrupt(error, pin) {
  if (error?.code !== -32600 || typeof error.message !== 'string' || error.message.length > 150) return false;
  if (error.message === 'no active turn to interrupt') return true;
  const mismatch = /^expected active turn id `?([a-f0-9-]{36})`? but found `?([a-f0-9-]{36})`?$/i.exec(error.message);
  const found = canonicalId(mismatch?.[2]);
  return canonicalId(mismatch?.[1]) === pin.turnId && found !== null && found !== pin.turnId;
}

// Each operation owns one short-lived connection. Only the desktop proxy can
// dispatch an interrupt. Stdio is a read-only fallback for saved work history.
async function withConnection(codex, live, dependencies, operation, onNotification) {
  const start = dependencies.spawn ?? spawn;
  const schedule = dependencies.setTimeout ?? setTimeout, unschedule = dependencies.clearTimeout ?? clearTimeout;
  let child, timer, pending, sequence = 0, received = 0, stderr = 0, closed = false;
  let buffer = Buffer.alloc(0);
  const close = () => {
    if (closed) return;
    closed = true;
    unschedule(timer);
    pending?.reject(new HelperWorkError());
    pending = null;
    buffer = Buffer.alloc(0);
    try { child?.stdin.destroy(); } catch {}
    try { child?.kill(); } catch {}
  };
  const send = message => {
    if (closed) throw new HelperWorkError();
    try { child.stdin.write(`${JSON.stringify(message)}\n`); } catch { close(); }
  };
  const request = (method, params, beforeSend) => new Promise((resolve, reject) => {
    if (closed || pending || !live && method === 'turn/interrupt') { reject(new HelperWorkError()); return; }
    const id = ++sequence;
    pending = { id, method, params, resolve, reject };
    beforeSend?.();
    send({ id, method, params });
  });
  const receive = bytes => {
    if (closed) return;
    received += bytes.length;
    if (received > MAX_STDOUT_BYTES) { close(); return; }
    buffer = Buffer.concat([buffer, bytes]);
    while (!closed) {
      const end = buffer.indexOf(10);
      if (end < 0) return;
      const line = buffer.subarray(0, end);
      buffer = buffer.subarray(end + 1);
      let message;
      try { message = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(line)); } catch { close(); return; }
      if (!object(message)) { close(); return; }
      if (!Object.hasOwn(message, 'id')) {
        if (typeof message.method !== 'string' || Object.hasOwn(message, 'error') || Object.hasOwn(message, 'result')) { close(); return; }
        onNotification?.(message);
        continue;
      }
      if (!pending || message.id !== pending.id || Object.hasOwn(message, 'method') ||
          Object.hasOwn(message, 'error') === Object.hasOwn(message, 'result')) { close(); return; }
      const entry = pending;
      pending = null;
      if (Object.hasOwn(message, 'result')) entry.resolve(message.result);
      else if (entry.method === 'turn/interrupt' && staleInterrupt(message.error, entry.params)) entry.reject(new StaleHelperTurn());
      else entry.reject(new HelperWorkError());
    }
  };

  try {
    child = start(codex, ['app-server', live ? 'proxy' : '--stdio'], { windowsHide: true, shell: false, stdio: ['pipe', 'pipe', 'pipe'] });
    child.on('error', close);
    child.on('close', close);
    child.stdin.on('error', close);
    child.stdout.on('error', close);
    child.stderr.on('error', close);
    child.stdout.on('data', receive);
    child.stderr.on('data', bytes => { stderr += bytes.length; if (stderr > 65536) close(); });
    timer = schedule(close, 8000);
    const result = await request('initialize', { clientInfo: { name: 'voicecompanion-codex-helper-work', version: '0.1.0' },
      capabilities: { experimentalApi: true, requestAttestation: false } });
    if (typeof result?.userAgent !== 'string' || !result.userAgent) throw new HelperWorkError();
    send({ method: 'initialized', params: {} });
    return await operation(request);
  } finally { close(); }
}

async function readLatestTurn(request, target) {
  const { threadId, parentThreadId, agentPath } = target;
  const { thread } = await request('thread/read', { threadId, includeTurns: false }) ?? {};
  const source = thread?.source?.subAgent?.thread_spawn;
  const status = thread?.status?.type;
  if (canonicalId(thread?.id) !== threadId || canonicalId(thread.parentThreadId) !== parentThreadId ||
      canonicalId(source?.parent_thread_id) !== parentThreadId || source.agent_path !== agentPath || !threadStatuses.has(status))
    throw new HelperWorkError();

  return { status, ...await latestTurnMetadata(request, threadId) };
}

async function latestTurnMetadata(request, threadId) {
  const page = await request('thread/turns/list', { threadId, itemsView: 'notLoaded', limit: 1, sortDirection: 'desc', cursor: null });
  if (!Array.isArray(page?.data) || page.data.length > 1 || !validCursor(page.nextCursor)) throw new HelperWorkError();
  if (page.data.length === 0) {
    if (page.nextCursor !== null) throw new HelperWorkError();
    return { lastTurnId: null, lastTurnStatus: null, startedAt: null, endedAt: null, completed: false };
  }
  const turn = page.data[0];
  const lastTurnId = canonicalId(turn?.id), lastTurnStatus = turn?.status;
  if (!lastTurnId || !turnStatuses.has(lastTurnStatus) || turn.itemsView !== 'notLoaded' ||
      !Array.isArray(turn.items) || turn.items.length !== 0) throw new HelperWorkError();
  const startedAt = epochMs(turn.startedAt), finish = epochMs(turn.completedAt);
  const endedAt = lastTurnStatus !== 'inProgress' && finish !== null && (startedAt === null || finish >= startedAt) ? finish : null;
  return { lastTurnId, lastTurnStatus, startedAt, endedAt, completed: lastTurnStatus === 'completed' && turn.error == null };
}

async function readItems(request, threadId, turnId) {
  if (!turnId) return { items: [], more: false };
  const page = await request('thread/items/list', { threadId, turnId, limit: MAX_ITEMS, sortDirection: 'desc', cursor: null,
    deferOutput: { commandExecution: true, mcpToolCall: true } });
  if (!Array.isArray(page?.data) || page.data.length > MAX_ITEMS || !validCursor(page.nextCursor) ||
      page.data.some(entry => canonicalId(entry?.turnId) !== turnId || !object(entry.item))) throw new HelperWorkError();
  return { items: page.data.map(entry => entry.item), more: page.nextCursor !== null };
}

export async function readHelperWork(config, helperId, dependencies = {}) {
  return readHelperSnapshot(config, helperId, dependencies, false);
}

export async function readHelperDetails(config, helperId, dependencies = {}) {
  return readHelperSnapshot(config, helperId, dependencies, true);
}

async function readHelperSnapshot(config, helperId, dependencies, includeDetails) {
  const parentThreadId = canonicalId(config?.threadId), codex = config?.codex;
  try {
    const target = await resolveSubagentWorkTarget({ threadId: parentThreadId, codex }, helperId, dependencies);
    const { threadId } = target;
    let liveConnected = false;
    async function snapshot(request, live) {
      const initial = await readLatestTurn(request, target);
      const { status, lastTurnId } = initial;
      let page = await readItems(request, threadId, lastTurnId);
      let latest = includeDetails && lastTurnId ? await latestTurnMetadata(request, threadId) : initial;
      if (latest.lastTurnId !== lastTurnId) throw new HelperWorkError();
      if (!initial.completed && latest.completed) {
        // The first item page may predate the final answer. Read the now
        // completed turn once and verify it is still the latest before publishing.
        page = await readItems(request, threadId, lastTurnId);
        latest = await latestTurnMetadata(request, threadId);
        if (latest.lastTurnId !== lastTurnId || !latest.completed) throw new HelperWorkError();
      }
      const { items, more } = page;
      const { lastTurnStatus, completed } = latest;
      const active = status === 'active' && lastTurnStatus === 'inProgress';
      const idle = status === 'idle' && lastTurnStatus !== 'inProgress';
      const controlAvailable = live && (active || idle) && parentThreadId !== PROTECTED_THREAD && threadId !== PROTECTED_THREAD;
      const labels = items.map(itemLabel).filter(Boolean);
      const steps = helperWorkSteps(labels.reverse().map(label => ({ label })));
      return { parentThreadId, helperId, threadId, turnId: controlAvailable && active ? lastTurnId : null,
        lastTurnId, lastTurnStatus, controlAvailable, steps, truncated: more || labels.length > MAX_STEPS,
        ...(includeDetails ? { startedAt: latest.startedAt, endedAt: latest.endedAt, ...helperMessages(items, completed) } : {}) };
    }
    try {
      return await withConnection(codex, true, dependencies, request => {
        liveConnected = true;
        return snapshot(request, true);
      });
    } catch (error) {
      if (liveConnected) throw error;
      return await withConnection(codex, false, dependencies, request => snapshot(request, false));
    }
  } catch { throw new HelperWorkError(); }
}

export async function stopHelperTurn(config, helperId, pin, dependencies = {}) {
  const parentThreadId = canonicalId(config?.threadId), codex = config?.codex, projectRoot = config?.projectRoot;
  const threadId = canonicalId(pin?.threadId), turnId = canonicalId(pin?.turnId);
  if (!parentThreadId || !threadId || !turnId || typeof projectRoot !== 'string' || !isAbsolute(projectRoot) || parentThreadId === threadId ||
      parentThreadId === PROTECTED_THREAD || threadId === PROTECTED_THREAD) throw new HelperWorkError('This helper turn cannot be stopped.');
  const receipt = status => ({ parentThreadId, helperId, status });
  let release, attempted = false, interrupted = false;
  try {
    const target = await resolveSubagentWorkTarget({ threadId: parentThreadId, codex }, helperId, dependencies);
    if (target.threadId !== threadId) return receipt('stale');
    return await withConnection(codex, true, dependencies, async request => {
      const { status, lastTurnId, lastTurnStatus } = await readLatestTurn(request, target);
      if (status !== 'active' || lastTurnStatus !== 'inProgress' || lastTurnId !== turnId) return receipt('stale');
      // Reserve the exact turn before crossing the write boundary. A crash or
      // uncertain result leaves the receipt in place for every local client.
      release = await reserveHelperStop(projectRoot, `${parentThreadId}/${threadId}/${turnId}`);
      let reply;
      const authorize = dependencies.authorizeHelperStop ?? (invoke => invoke());
      await authorize(() => {
        if (reply) throw new HelperWorkError();
        reply = request('turn/interrupt', { threadId, turnId }, () => { attempted = true; });
        reply.catch(() => {});
      });
      if (!reply) throw new HelperWorkError();
      const response = await reply;
      if (!object(response) || Object.keys(response).length !== 0) throw new HelperWorkError();
      return receipt(interrupted ? 'stopped' : 'requested');
    }, ({ method, params }) => {
      if (attempted && method === 'turn/completed' && canonicalId(params?.threadId) === threadId &&
          canonicalId(params.turn?.id) === turnId && params.turn.status === 'interrupted') interrupted = true;
    });
  } catch (error) {
    if (error instanceof StaleHelperTurn) return receipt('stale');
    if (error instanceof HelperStopReserved) throw error;
    if (attempted) throw new HelperWorkError('Codex did not confirm the stop request.', true);
    throw new HelperWorkError('The native helper stop control is unavailable.');
  } finally {
    if (!attempted) await release?.().catch(() => {});
  }
}
