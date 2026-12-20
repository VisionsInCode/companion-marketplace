import { spawn } from 'node:child_process';
import { executable, UUID } from './contract.mjs';
import { helperExecutionMetadata, readVerifiedHelperUsage } from './subagent-usage.mjs';

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const uuid = value => typeof value === 'string' && value.length === 36 && UUID.test(value);
const helperPath = value => typeof value === 'string' && /^\/root\/[a-z0-9_]{1,60}$/.test(value);
export const subagentInfoPath = value => typeof value === 'string' && /^\/root(?:\/[a-z0-9_]{1,60}){1,3}$/.test(value);
const textMetadata = (value, maximum) => typeof value === 'string' && value.length <= maximum * 2 && [...value].length <= maximum &&
  !/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(value) ? value.trim() : '';
export function subagentInfoMetadata(value, now = Date.now()) {
  const model = textMetadata(value?.model, 160), role = textMetadata(value?.role, 80);
  return { ...(model ? { model } : {}), ...(role ? { role } : {}),
    ...helperExecutionMetadata(value),
    ...(Number.isSafeInteger(value?.createdAt) && value.createdAt >= 0 && value.createdAt <= now ? { createdAt: value.createdAt } : {}),
    ...Object.fromEntries(['activeMs', 'totalTokens', 'lastInputTokens', 'lastOutputTokens']
      .filter(key => Number.isSafeInteger(value?.[key]) && value[key] >= 0).map(key => [key, value[key]])) };
}
const validCursor = value => value === null || typeof value === 'string' && value.length > 0 && value.length <= 4096 && !/[\p{Cc}\p{Cf}\p{Cs}]/u.test(value);
const unavailable = 'This helper chat could not be verified.';
export class SubagentTargetError extends Error {}

// Read state-DB identity metadata only. A complete, unambiguous listing and a
// clean EOF shutdown are required before any target is returned to the caller.
export async function resolveSubagentTarget(config, helperId, dependencies = {}) {
  return resolveSubagent(config, helperId, dependencies, 'navigation');
}

// Explicit details lookup only. Every ancestor is verified with a complete
// state-DB listing before the next exact parent UUID is queried. Turn items are
// never loaded; an optional duration is all-or-nothing metadata, not live time.
export async function resolveSubagentInfo(config, helperId, dependencies = {}) {
  return resolveSubagent(config, helperId, dependencies, 'info');
}

export async function resolveSubagentWorkTarget(config, helperId, dependencies = {}) {
  return resolveSubagent(config, helperId, dependencies, 'work');
}

async function resolveSubagent(config, helperId, dependencies, mode) {
  const nested = mode !== 'navigation', info = mode === 'info';
  if (!uuid(config?.threadId) || !(nested ? subagentInfoPath(helperId) : helperPath(helperId))) throw new SubagentTargetError(unavailable);
  const rootThreadId = config.threadId.toLowerCase(), codex = config.codex;
  const segments = helperId.slice('/root/'.length).split('/');
  try { await executable(codex); } catch { throw new SubagentTargetError(unavailable); }
  const start = dependencies.spawn ?? spawn, schedule = dependencies.setTimeout ?? setTimeout;
  const unschedule = dependencies.clearTimeout ?? clearTimeout;
  return new Promise((resolve, reject) => {
    let child, timer, buffer = Buffer.alloc(0), stdoutBytes = 0, stderrBytes = 0;
    let initialized = false, settled = false, result = null, requestId = 1, pages = 0, records = 0;
    const ids = new Set(), paths = new Set(), cursors = new Set();
    let match = null, parentThreadId = rootThreadId, parentPath = '/root', segment = 0, duration = false, activeMs = 0;
    let metadata = null, leafTarget = null, readingPath = false, closing = false;
    const lineage = new Set([rootThreadId]), listedIds = new Set();
    const fail = () => {
      if (settled) return;
      settled = true; unschedule(timer);
      child?.stdin.destroy(); child?.kill(); reject(new SubagentTargetError(unavailable));
    };
    timer = schedule(fail, 8000);
    try { child = start(codex, ['app-server', '--stdio'], { windowsHide: true, shell: false, stdio: ['pipe', 'pipe', 'pipe'] }); }
    catch { fail(); return; }
    const send = value => { try { child.stdin.write(`${JSON.stringify(value)}\n`); } catch { fail(); } };
    const list = cursor => send({ id: ++requestId, method: 'thread/list', params: {
      parentThreadId, sourceKinds: ['subAgentThreadSpawn'], useStateDbOnly: true, archived: false, limit: 100, cursor,
    } });
    const turns = cursor => send({ id: ++requestId, method: 'thread/turns/list', params: {
      threadId: match.threadId, itemsView: 'notLoaded', limit: 100, sortDirection: 'asc', cursor,
    } });
    const infoResult = withDuration => ({ parentThreadId: rootThreadId, agentPath: helperId, ...metadata, ...(withDuration ? { activeMs } : {}) });
    const finishInfo = withDuration => {
      result = infoResult(withDuration);
      child.stdin.end();
    };
    const startDuration = () => {
      readingPath = false;
      duration = true; pages = 0; records = 0; ids.clear(); cursors.clear(); turns(null);
    };
    child.on('error', fail); child.stdin.on('error', fail);
    child.stderr.on('data', bytes => { stderrBytes += bytes.length; if (stderrBytes > 65536) fail(); });
    child.stdout.on('data', bytes => {
      if (settled) return;
      stdoutBytes += bytes.length;
      if (stdoutBytes > 4 * 1024 * 1024) { fail(); return; }
      buffer = Buffer.concat([buffer, bytes]);
      for (;;) {
        if (settled) return;
        const end = buffer.indexOf(10); if (end < 0) return;
        const line = buffer.subarray(0, end); buffer = buffer.subarray(end + 1);
        let message;
        try { message = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(line)); } catch { fail(); return; }
        if (!object(message)) { fail(); return; }
        if (!Object.hasOwn(message, 'id')) {
          if (typeof message.method !== 'string' || message.error) { fail(); return; }
          continue;
        }
        if (message.id !== requestId || result) { fail(); return; }
        if (readingPath) {
          const thread = message.error ? null : message.result?.thread;
          const source = thread?.source?.subAgent?.thread_spawn;
          if (uuid(thread?.id) && thread.id.toLowerCase() === leafTarget.threadId &&
              uuid(thread.parentThreadId) && thread.parentThreadId.toLowerCase() === leafTarget.parentThreadId &&
              uuid(source?.parent_thread_id) && source.parent_thread_id.toLowerCase() === leafTarget.parentThreadId &&
              source.agent_path === leafTarget.agentPath) leafTarget.path = thread.path;
          startDuration(); continue;
        }
        if (duration && (message.error || !object(message.result))) { finishInfo(false); continue; }
        if (message.error || !object(message.result)) { fail(); return; }
        if (!initialized) {
          initialized = true; send({ method: 'initialized', params: {} }); list(null); continue;
        }
        const page = message.result;
        if (duration) {
          if (!Array.isArray(page.data) || page.data.length > 100 || ++pages > 10 || (records += page.data.length) > 1000 ||
              !Object.hasOwn(page, 'nextCursor') || !validCursor(page.nextCursor) ||
              (!page.data.length && page.nextCursor !== null)) { finishInfo(false); continue; }
          let valid = true;
          for (const turn of page.data) {
            if (!object(turn) || !uuid(turn.id) || ids.has(turn.id.toLowerCase()) || turn.itemsView !== 'notLoaded' ||
                !Array.isArray(turn.items) || turn.items.length || !['completed', 'interrupted', 'failed'].includes(turn.status) ||
                !Number.isSafeInteger(turn.durationMs) || turn.durationMs < 0 || !Number.isSafeInteger(activeMs + turn.durationMs)) { valid = false; break; }
            ids.add(turn.id.toLowerCase()); activeMs += turn.durationMs;
          }
          if (!valid || page.nextCursor !== null && (pages === 10 || cursors.has(page.nextCursor))) { finishInfo(false); continue; }
          if (page.nextCursor === null) finishInfo(true);
          else { cursors.add(page.nextCursor); turns(page.nextCursor); }
          continue;
        }
        if (!Array.isArray(page.data) || page.data.length > 100 || ++pages > 10 ||
            (records += page.data.length) > 1000 || !Object.hasOwn(page, 'nextCursor') ||
            !validCursor(page.nextCursor) ||
            (!page.data.length && (page.nextCursor !== null || pages === 1 || !match))) { fail(); return; }
        for (const thread of page.data) {
          const source = thread?.source?.subAgent?.thread_spawn;
          if (!object(thread) || !object(source) || !uuid(thread.id) || !uuid(thread.parentThreadId) || !uuid(source.parent_thread_id) ||
              thread.parentThreadId.toLowerCase() !== parentThreadId || source.parent_thread_id.toLowerCase() !== parentThreadId ||
              !(nested ? subagentInfoPath(source.agent_path) && source.agent_path.slice(0, source.agent_path.lastIndexOf('/')) === parentPath : helperPath(source.agent_path)) ||
              lineage.has(thread.id.toLowerCase()) || nested && listedIds.has(thread.id.toLowerCase()) ||
              ids.has(thread.id.toLowerCase()) || paths.has(source.agent_path)) { fail(); return; }
          ids.add(thread.id.toLowerCase()); paths.add(source.agent_path);
          if (nested) listedIds.add(thread.id.toLowerCase());
          const expectedPath = `${parentPath}/${segments[segment]}`;
          if (source.agent_path !== expectedPath) continue;
          const name = thread.agentNickname ?? source.agent_nickname;
          const displayName = typeof name === 'string' && name.length <= 320 && [...name].length <= 160 &&
            !/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(name) ? name.trim() : '';
          match = { parentThreadId, threadId: thread.id.toLowerCase(), agentPath: source.agent_path, ...(displayName ? { displayName } : {}) };
          if (info) {
            metadata = subagentInfoMetadata({ model: thread.model, role: thread.agentRole,
              createdAt: Number.isSafeInteger(thread.createdAt) ? thread.createdAt * 1000 : undefined }, (dependencies.now ?? Date.now)());
            if (segment === segments.length - 1) leafTarget = { path: thread.path, threadId: match.threadId, parentThreadId, agentPath: match.agentPath };
          }
        }
        if (page.nextCursor === null) {
          if (!match) { fail(); return; }
          if (nested && segment < segments.length - 1) {
            lineage.add(match.threadId); parentThreadId = match.threadId; parentPath = match.agentPath; segment++;
            match = null; pages = 0; records = 0; ids.clear(); paths.clear(); cursors.clear(); list(null);
          } else if (info) {
            if (leafTarget.path == null || leafTarget.path === '') {
              readingPath = true;
              send({ id: ++requestId, method: 'thread/read', params: { threadId: leafTarget.threadId, includeTurns: false } });
            } else startDuration();
          } else {
            const { parentThreadId, threadId, agentPath } = match;
            result = mode === 'work' ? { parentThreadId, threadId, agentPath } : match;
            child.stdin.end();
          }
        } else {
          if (pages === 10 || cursors.has(page.nextCursor)) { fail(); return; }
          cursors.add(page.nextCursor); list(page.nextCursor);
        }
      }
    });
    child.on('close', async (code, signal) => {
      if (settled || closing) return;
      closing = true;
      if (code !== 0 || signal || buffer.toString('utf8').trim()) { fail(); return; }
      if (!result && info && duration) result = infoResult(false);
      if (!result) { fail(); return; }
      if (info) {
        let usage = {};
        try { usage = await (dependencies.readVerifiedHelperUsage ?? readVerifiedHelperUsage)(leafTarget, config); } catch {}
        if (settled) return;
        const verified = subagentInfoMetadata(usage);
        for (const key of ['totalTokens', 'lastInputTokens', 'lastOutputTokens', 'modelTurnId', 'modelUsed', 'reasoningEffort', 'modelTurnStartedAt', 'singleRecordedTurn'])
          if (Object.hasOwn(verified, key)) result[key] = verified[key];
      }
      settled = true; unschedule(timer); resolve(result);
    });
    send({ id: 1, method: 'initialize', params: { clientInfo: { name: 'voicecompanion-codex', version: '0.2.30' }, capabilities: { experimentalApi: true } } });
  });
}
