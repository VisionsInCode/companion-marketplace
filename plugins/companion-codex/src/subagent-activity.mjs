import { createHash } from 'node:crypto';
import { open } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { isRawResponseUsage, threadId, UUID } from './contract.mjs';
import { completedCommandKind, toolProp } from './tool-props.mjs';

export const MAX_HELPERS = 12;
export const HELPER_REFRESH_MS = 500;
export const HELPER_DONE_MS = 6000;
export const HELPER_FAILED_MS = 12000;
export const CONVERSATION_DONE_MS = 6000;
export const CONVERSATION_STALE_MS = 5 * 60 * 1000;
const MAX_TRACKED = 64, MAX_REFRESH_BYTES = 32 * 1024 * 1024, CHUNK_BYTES = 64 * 1024;
const MAX_LINE_BYTES = 16 * 1024 * 1024, MAX_COMPACTED_LINE_BYTES = 64 * 1024 * 1024, ANCHOR_BYTES = 256;
const terminalEvents = new Set(['task_complete', 'turn_aborted', 'task_aborted', 'task_failed', 'turn_failed']);
const SYNC_QUESTION_TOOL = 'request_user_input', ASYNC_QUESTION_TOOL = 'request_user_input_async';
const QUESTION_REPLY_START = '<send_user_message_question_reply>';
const QUESTION_REPLY_END = '</send_user_message_question_reply>';
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const canonicalId = value => typeof value === 'string' && value.length <= 240 && /^\/root(?:\/[a-z0-9_]{1,60}){1,3}$/.test(value);
const callId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,200}$/.test(value);
const roleName = value => typeof value === 'string' && /^[a-z][a-z0-9_-]{0,59}$/i.test(value) ? value : 'default';
const stamp = (value, fallback) => {
  const parsed = typeof value === 'string' && value.length <= 40 ? Date.parse(value) : NaN;
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : fallback;
};
const jsonObject = value => {
  if (typeof value !== 'string') return null;
  try { const parsed = JSON.parse(value); return object(parsed) ? parsed : null; } catch { return null; }
};
// Keep only explicitly visible assignment/message excerpts, never raw arguments
// or encrypted content. Iterate to the bound without retaining the full body.
const opaqueToken = value => /^gAAAAA[A-Za-z0-9_-]{74,}={0,2}$/.test(value.trim());
const excerpt = (value, maximum, at) => {
  if (typeof value !== 'string' || opaqueToken(value)) return undefined;
  let text = '', length = 0, truncated = false;
  for (const point of value) {
    if (point !== '\n' && point !== '\t' && /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(point)) continue;
    if (length === maximum) { truncated = true; break; }
    text += point; length++;
  }
  return text.trim() && !opaqueToken(text) ? { text, truncated, at } : undefined;
};
const turnKey = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,200}$/.test(value);
const unknownConversation = () => ({ state: 'unknown', startedAt: null, updatedAt: null, endedAt: null });
const attachmentLineage = ['parentThreadId', 'parent_thread_id', 'forkedFromId', 'forked_from_id',
  'forkedFromThreadId', 'forked_from_thread_id'];
export function topLevelAttachment(value) {
  return (value.ephemeral == null || value.ephemeral === false) &&
    attachmentLineage.every(key => value[key] == null) &&
    (value.source == null || typeof value.source === 'string' && !/subagent|helper|fork/i.test(value.source));
}
const unavailable = () => ({ helpers: [], helpersAvailable: false, conversationAvailable: false, conversation: unknownConversation() });

export function withoutCachedPendingQuestion(snapshot) {
  if (!snapshot?.conversation?.pendingQuestion) return snapshot;
  const { pendingQuestion: _key, pendingQuestionOrder: _order, ...conversation } = snapshot.conversation;
  return { ...snapshot, conversation: { ...conversation, pendingQuestionVerified: false } };
}

function questionReplyIds(message, turn) {
  const metadata = message.internal_chat_message_metadata_passthrough;
  const text = message.content?.[0]?.text;
  if (!Array.isArray(message.content) || message.content.length !== 1 || message.content[0]?.type !== 'input_text' ||
      typeof text !== 'string' || !text.startsWith(QUESTION_REPLY_START) ||
      metadata?.turn_id !== turn || !Array.isArray(metadata.content_item_metadata) || metadata.content_item_metadata.length !== 1 ||
      metadata.content_item_metadata[0]?.provenance?.type !== 'user' ||
      !Array.isArray(metadata.content_item_kinds) || metadata.content_item_kinds.length !== 1 ||
      !['user.text', 'user.answered_question'].includes(metadata.content_item_kinds[0])) return [];
  const envelope = text.trimEnd();
  if (!envelope.endsWith(QUESTION_REPLY_END)) return [];
  let body;
  try { body = JSON.parse(envelope.slice(QUESTION_REPLY_START.length, -QUESTION_REPLY_END.length)); }
  catch { return []; }
  const replies = Array.isArray(body) ? body : [body];
  if (replies.length > MAX_TRACKED || replies.some(reply => !object(reply) ||
      typeof reply.questionItemId !== 'string' || typeof reply.answer !== 'string' || typeof reply.question !== 'string')) return [];
  // Only the bounded protocol tuple is needed to settle an ask. Keep no reply content.
  const ids = [];
  for (const { questionItemId } of replies) {
    if (questionItemId.length > 512) continue;
    let id;
    try { id = JSON.parse(questionItemId); } catch { continue; }
    if (Array.isArray(id) && id.length === 3 && id[0] === ASYNC_QUESTION_TOOL && callId(id[1]) &&
        Number.isSafeInteger(id[2]) && id[2] >= 0) ids.push([id[1], id[2]]);
  }
  return ids;
}

// Observe only lifecycle/type metadata. Turn and call identities stay internal;
// neither message text, reasoning, tool names nor arguments leave this reducer.
// Proven events may expose a fixed tool category/count, an opaque question key and whether other work is outstanding.
function createConversationActivityParser(expectedThread) {
  let turn = null, uncertain = false;
  let activity = { state: 'idle', startedAt: null, updatedAt: null, endedAt: null };
  const calls = new Map(), questions = new Map(), openQuestions = new Map();
  let tools = 0, questionOrder = 0, recentWork = null;
  const clearTurnData = () => { calls.clear(); questions.clear(); openQuestions.clear(); questionOrder = 0; recentWork = null; };
  const markUnknown = time => {
    uncertain = true; clearTurnData();
    activity = { ...activity, state: 'unknown', updatedAt: time, endedAt: null };
  };
  const setState = (state, time) => { if (!uncertain) activity = { ...activity, state, updatedAt: Math.max(time, activity.startedAt), endedAt: null }; };
  const sameTurn = p => {
    const nested = p.internal_chat_message_metadata_passthrough?.turn_id;
    return [p.turn_id, nested].every(id => id === undefined || (turnKey(id) && id === turn));
  };
  return {
    append(row, time) {
      const p = row?.payload;
      if (!object(p)) { markUnknown(time); return; }
      if (row.type === 'event_msg' && p.type === 'task_started') {
        if (!turnKey(p.turn_id) || (p.root_turn_id !== undefined && p.root_turn_id !== p.turn_id)) { markUnknown(time); return; }
        // An explicit fresh start can recover uncertain or interrupted history.
        const overlap = turn !== null && !uncertain;
        turn = p.turn_id; uncertain = false; clearTurnData(); tools = 0;
        activity = { state: 'thinking', startedAt: time, updatedAt: time, endedAt: null };
        if (overlap) markUnknown(time);
        return;
      }
      if (row.type === 'event_msg' && terminalEvents.has(p.type)) {
        if (!turn || p.turn_id !== turn || (p.root_turn_id !== undefined && p.root_turn_id !== turn) ||
            (p.thread_id !== undefined && p.thread_id !== expectedThread)) { markUnknown(time); return; }
        const failed = p.type !== 'task_complete' || (p.error !== undefined && p.error !== null);
        activity = { ...activity, state: failed ? 'interrupted' : 'done', updatedAt: Math.max(time, activity.startedAt), endedAt: Math.max(time, activity.startedAt) };
        turn = null; uncertain = false; clearTurnData();
        return true;
      }
      if (['token_usage_record', 'inter_agent_communication_metadata', 'world_state', 'compacted'].includes(row.type)) return;
      if (row.type === 'turn_context') {
        if (!turn || p.turn_id !== turn) markUnknown(time);
        return;
      }
      if (row.type === 'event_msg') {
        if (['token_count', 'thread_settings_applied'].includes(p.type) || isRawResponseUsage(p)) return;
        // The documented synchronous request event is transient in some hosts.
        // A tool invocation alone cannot prove that the host asked the user.
        if (p.type === SYNC_QUESTION_TOOL) {
          const question = questions.get(p.call_id);
          if (turn && p.turn_id === turn && sameTurn(p) && (p.thread_id === undefined || p.thread_id === expectedThread) &&
              calls.has(p.call_id) && question?.kind === SYNC_QUESTION_TOOL && !openQuestions.has(question) &&
              Array.isArray(p.questions) && p.questions.length > 0 && p.questions.length <= MAX_TRACKED && p.questions.every(object)) {
            openQuestions.set(question, ++questionOrder);
            setState(activity.state, Math.max(time, activity.updatedAt));
          }
          return;
        }
        if (!['item_completed', 'item_started', 'agent_message', 'agent_reasoning', 'user_message'].includes(p.type)) { markUnknown(time); return; }
        if (!turn || !sameTurn(p)) { if (p.type !== 'user_message') markUnknown(time); return; }
        const item = p.item;
        // Keep the brief reaction separate from call tracking. A completed
        // command neither advances the turn clock nor resolves its wrapper.
        if (p.type === 'item_completed' && item?.type === 'CommandExecution' && !uncertain &&
            p.thread_id === expectedThread && p.turn_id === turn && Number.isSafeInteger(p.started_at_ms) &&
            Number.isSafeInteger(p.completed_at_ms) && p.started_at_ms >= activity.startedAt &&
            p.completed_at_ms >= p.started_at_ms && Math.abs(p.completed_at_ms - time) <= 1000 &&
            (!recentWork || p.completed_at_ms >= recentWork.at)) {
          const kind = completedCommandKind(item);
          // Log delivery can lag or arrive out of order. Always age the
          // reaction from the actual completion, never from delivery.
          if (kind) recentWork = { kind, at: p.completed_at_ms };
        }
        // The desktop emits the rendered async card before returning its receipt.
        if (p.type === 'item_completed' && p.thread_id === expectedThread && p.turn_id === turn &&
            item?.type === 'AgentMessage' && item.delivery === 'async' && item.phase === 'final_answer') {
          const question = questions.get(item.id);
          if (calls.has(item.id) && question?.kind === ASYNC_QUESTION_TOOL && question.count === 0 &&
              Array.isArray(item.questions) && item.questions.length > 0 && item.questions.length <= MAX_TRACKED &&
              item.questions.every(definition => object(definition) && typeof definition.title === 'string')) question.count = item.questions.length;
        }
        if (p.type === 'agent_reasoning') setState(calls.size ? 'working' : 'thinking', time);
        else if (p.type === 'agent_message') setState(calls.size ? 'working' : 'responding', time);
        return;
      }
      if (row.type !== 'response_item') { markUnknown(time); return; }
      if (p.type === 'agent_message' || p.role === 'developer' || ['additional_tools', 'configuration_update'].includes(p.type)) return;
      if (p.type === 'message' && p.role === 'user') {
        if (turn && questions.size && sameTurn(p)) {
          for (const [id, index] of questionReplyIds(p, turn)) {
            const question = questions.get(id);
            if (question?.kind !== ASYNC_QUESTION_TOOL || index >= question.count) continue;
            question.answered.add(index);
            if (question.answered.size === question.count && openQuestions.delete(question))
              setState(activity.state, Math.max(time, activity.updatedAt));
          }
        }
        return;
      }
      if (!turn || !sameTurn(p)) { markUnknown(time); return; }
      const metadata = p.internal_chat_message_metadata_passthrough;
      // These observed host page-context records have no matching tool call.
      // Validate their current-turn identity without parsing their page content
      // or changing activity, pending tools, timestamps, or the tool count.
      if (p.type === 'function_call_output' && p.namespace === 'agent' &&
          ['codex_apps_open_page', 'codex_apps_selected_page_part_1_of_1'].includes(p.name) &&
          !Object.hasOwn(p, 'call_id') && typeof p.id === 'string' && p.id.length === 40 && p.id.startsWith('fco_') && UUID.test(p.id.slice(4)) &&
          typeof p.output === 'string' && object(metadata) && typeof metadata.turn_id === 'string' && metadata.turn_id.length === 36 && UUID.test(metadata.turn_id) &&
          metadata.turn_id === turn && Number.isFinite(metadata.create_time)) return;
      if (['function_call', 'custom_tool_call'].includes(p.type)) {
        if (!callId(p.call_id) || calls.has(p.call_id) || questions.has(p.call_id) || calls.size >= MAX_TRACKED) { markUnknown(time); return; }
        calls.set(p.call_id, toolProp(p)); tools++; setState('working', time);
        if (!uncertain && p.type === 'function_call' && p.namespace === undefined &&
            [SYNC_QUESTION_TOOL, ASYNC_QUESTION_TOOL].includes(p.name) &&
            (p.status === undefined || p.status === 'completed') && questions.size < MAX_TRACKED) {
          const key = createHash('sha256').update(JSON.stringify([expectedThread, turn, p.call_id])).digest('hex');
          questions.set(p.call_id, { kind: p.name, key, count: 0, answered: new Set() });
        }
      } else if (['function_call_output', 'custom_tool_call_output'].includes(p.type)) {
        if (!callId(p.call_id) || !calls.delete(p.call_id)) { markUnknown(time); return; }
        const question = questions.get(p.call_id);
        if (question) {
          const receipt = question.kind === ASYNC_QUESTION_TOOL && question.answered.size < question.count &&
            p.type === 'function_call_output' && p.namespace === undefined && (p.name === undefined || p.name === ASYNC_QUESTION_TOOL) &&
            p.is_error !== true && !Object.hasOwn(p, 'error') && (p.status === undefined || p.status === 'completed') &&
            typeof p.output === 'string' && p.output.length <= 256 ? jsonObject(p.output) : null;
          if (receipt?.accepted === true && Object.keys(receipt).length === 1) openQuestions.set(question, ++questionOrder);
          else openQuestions.delete(question);
        }
        setState(calls.size ? 'working' : 'thinking', time);
      } else if (p.type === 'reasoning') setState(calls.size ? 'working' : 'thinking', time);
      else if (p.type === 'message' && p.role === 'assistant') setState(calls.size ? 'working' : 'responding', time);
      else markUnknown(time);
    },
    attachmentOutcome() {
      if (uncertain || activity.state === 'unknown') return 'rejected';
      return activity.startedAt === null ? 'pending' : 'verified';
    },
    snapshot(time) {
      if (['done', 'interrupted'].includes(activity.state) && time - activity.endedAt >= CONVERSATION_DONE_MS)
        return { state: 'idle', startedAt: null, updatedAt: activity.updatedAt, endedAt: activity.endedAt };
      if (['thinking', 'working', 'responding'].includes(activity.state) && time - activity.updatedAt >= CONVERSATION_STALE_MS)
        return { ...activity, state: 'unknown' };
      const [question, order] = [...openQuestions].at(-1) ?? [];
      return { ...activity, ...(tools && activity.state !== 'unknown' ? { prop: activity.state === 'working' ? [...calls.values()].reverse().find(Boolean) || '' : '', tools } : {}),
        ...(recentWork && time >= recentWork.at && time - recentWork.at < 3500 ? { recentWork: { ...recentWork } } : {}),
        ...(question ? { pendingQuestion: question.key, pendingQuestionOrder: order,
          hasNonQuestionWork: [...calls.keys()].some(call => !questions.has(call)) } : {}) };
    },
  };
}

// Helpers expose only correlated assignments and explicit visible messages.
// Models, raw tool arguments, child transcripts and hidden reasoning stay out.
export function createSubagentActivityParser(expectedThread) {
  const expected = threadId(expectedThread), helpers = new Map(), pending = new Map();
  const conversation = createConversationActivityParser(expected);
  let sessions = 0, invalid = false, communication = false, topLevel = false, foreignTurn = false;
  const bounded = map => { while (map.size > MAX_TRACKED) map.delete(map.keys().next().value); };
  const end = (id, status, time) => {
    const helper = helpers.get(id);
    if (!helper || (helper.status !== 'working' && !(helper.status === 'unknown' && status === 'done'))) return;
    helpers.set(id, { ...helper, status, state: null, endedAt: Math.max(time, helper.startedAt) });
  };
  const begin = (id, type, time, task, startSource = 'first-observed') => {
    helpers.delete(id);
    helpers.set(id, { id, name: id.split('/').at(-1), type, status: 'working', state: 'working', startedAt: time, startSource, endedAt: null, ...(task ? { task: { ...task, at: time } } : {}) });
    if (helpers.size > MAX_TRACKED) {
      const terminal = [...helpers.values()].find(helper => helper.status !== 'working');
      helpers.delete(terminal?.id ?? helpers.keys().next().value);
    }
  };
  const knownTarget = target => {
    if (canonicalId(target) && helpers.has(target)) return target;
    const id = typeof target === 'string' && /^[a-z0-9_]{1,60}$/.test(target) ? `/root/${target}` : null;
    return id && helpers.has(id) ? id : null;
  };
  return {
    get invalid() { return invalid; },
    attachmentOutcome() {
      if (invalid || foreignTurn || sessions === 1 && !topLevel) return 'rejected';
      return sessions === 1 ? conversation.attachmentOutcome() : 'pending';
    },
    invalidate() { invalid = true; helpers.clear(); pending.clear(); communication = false; },
    append(row, observedAt = Date.now()) {
      const precededByCommunication = communication;
      communication = row?.type === 'inter_agent_communication_metadata' && object(row.payload) && typeof row.payload.trigger_turn === 'boolean';
      const time = stamp(row?.timestamp, observedAt);
      if (row?.type === 'session_meta') {
        sessions++;
        if (typeof row.payload?.id !== 'string' || row.payload.id.toLowerCase() !== expected || sessions !== 1) invalid = true;
        else topLevel = topLevelAttachment(row.payload);
        return;
      }
      if (invalid) return;
      if (sessions === 1 && row?.type === 'event_msg' && row.payload?.type === 'task_started' &&
          Object.hasOwn(row.payload, 'thread_id') && row.payload.thread_id !== expected) foreignTurn = true;
      const parentTurnEnded = sessions === 1 && conversation.append(row, time);
      if (parentTurnEnded) {
        // A parent ending does not prove that a child completed or was cancelled.
        for (const id of helpers.keys()) end(id, 'unknown', time);
        pending.clear(); return;
      }
      if (row?.type !== 'response_item' || !object(row.payload)) return;
      const p = row.payload;
      if (p.type === 'function_call' && p.namespace === 'collaboration' && callId(p.call_id)) {
        pending.delete(p.call_id);
        if (!['spawn_agent', 'followup_task', 'interrupt_agent', 'list_agents'].includes(p.name)) return;
        const args = jsonObject(p.arguments);
        if (!args) return;
        if (p.name === 'spawn_agent') {
          if (typeof args.task_name !== 'string' || !/^[a-z0-9_]{1,60}$/.test(args.task_name)) return;
          pending.set(p.call_id, { name: p.name, id: `/root/${args.task_name}`, type: roleName(args.agent_type), task: Object.hasOwn(p, 'encrypted_content') ? undefined : excerpt(args.message, 2000, time) });
        } else if (p.name === 'list_agents') pending.set(p.call_id, { name: p.name });
        else {
          const id = knownTarget(args.target);
          if (id) pending.set(p.call_id, { name: p.name, id, ...(p.name === 'followup_task' ? { task: Object.hasOwn(p, 'encrypted_content') ? undefined : excerpt(args.message, 2000, time) } : {}) });
        }
        bounded(pending); return;
      }
      if (p.type === 'function_call_output' && callId(p.call_id)) {
        const call = pending.get(p.call_id);
        pending.delete(p.call_id);
        if (!call || p.is_error === true || Object.hasOwn(p, 'error') || ['failed', 'error', 'cancelled'].includes(p.status)) return;
        if (call.name === 'followup_task') {
          if (p.output === '') begin(call.id, helpers.get(call.id)?.type ?? 'default', time, call.task, 'followup-confirmed');
          return;
        }
        const result = jsonObject(p.output);
        if (!result || Object.hasOwn(result, 'error')) return;
        if (call.name === 'spawn_agent') {
          if (Object.keys(result).length === 1 && result.task_name === call.id) begin(call.id, call.type, time, call.task, 'spawn-confirmed');
        } else if (call.name === 'interrupt_agent') {
          if (Object.keys(result).length === 1 && result.previous_status === 'running') end(call.id, 'unknown', time);
        } else if (call.name === 'list_agents' && Array.isArray(result.agents) && result.agents.length <= MAX_TRACKED + 1) {
          const counts = new Map();
          for (const agent of result.agents) if (object(agent) && canonicalId(agent.agent_name)) counts.set(agent.agent_name, (counts.get(agent.agent_name) ?? 0) + 1);
          // The bound parent's correlated listing can prove descendants under
          // an already observed branch, even when their spawn was in a child
          // transcript. It cannot introduce independent, unobserved roots.
          const agents = result.agents.filter(agent => object(agent) && canonicalId(agent.agent_name) && counts.get(agent.agent_name) === 1)
            .sort((a, b) => a.agent_name.split('/').length - b.agent_name.split('/').length);
          for (const agent of agents) {
            const status = agent.agent_status;
            const completed = object(status) && Object.keys(status).length === 1 && Object.hasOwn(status, 'completed');
            if (status !== 'running' && !completed) continue;
            if (!helpers.has(agent.agent_name)) {
              const parent = agent.agent_name.slice(0, agent.agent_name.lastIndexOf('/'));
              if (parent === '/root' || !helpers.has(parent)) continue;
              begin(agent.agent_name, roleName(agent.agent_type), time);
            }
            const helper = helpers.get(agent.agent_name);
            if (status === 'running' && helper.status === 'unknown') helpers.set(helper.id, { ...helper, status: 'working', state: 'working', endedAt: null });
            else if (completed) end(helper.id, 'done', time);
          }
        }
        return;
      }
      if (p.type !== 'agent_message' || !precededByCommunication || !canonicalId(p.author) || p.recipient !== '/root' ||
          !Array.isArray(p.content) || p.content.length !== 1 ||
          p.content[0]?.type !== 'input_text' || typeof p.content[0].text !== 'string') return;
      const metadata = p.internal_chat_message_metadata_passthrough;
      if (!object(metadata) || !UUID.test(metadata.turn_id ?? '') || !Number.isFinite(metadata.create_time) ||
          !Array.isArray(metadata.content_item_metadata) || !metadata.content_item_metadata.length ||
          metadata.content_item_metadata.some(item => item?.provenance?.type !== 'tool' || item.provenance.namespace !== 'collaboration')) return;
      const text = p.content[0].text;
      for (const kind of ['MESSAGE', 'FINAL_ANSWER']) {
        const header = `Message Type: ${kind}\nTask name: /root\nSender: ${p.author}\nPayload:`;
        if (!text.startsWith(header) || (text.length !== header.length && text[header.length] !== '\n')) continue;
        if (!helpers.has(p.author)) {
          const parent = p.author.slice(0, p.author.lastIndexOf('/'));
          if (parent === '/root' || !helpers.has(parent)) return;
          begin(p.author, 'default', time);
          // An authenticated message proves identity, not continued activity.
          // Only the final header establishes completion without a list status.
          end(p.author, kind === 'FINAL_ANSWER' ? 'done' : 'unknown', time);
        }
        const detail = Object.hasOwn(p, 'encrypted_content') || Object.hasOwn(p.content[0], 'encrypted_content') ? undefined :
          excerpt(text.slice(header.length + 1), kind === 'MESSAGE' ? 2000 : 8000, time);
        if (detail) helpers.set(p.author, { ...helpers.get(p.author), [kind === 'MESSAGE' ? 'update' : 'result']: detail });
        if (kind === 'FINAL_ANSWER') end(p.author, 'done', time);
        return;
      }
    },
    snapshot(time = Date.now()) {
      if (invalid || sessions !== 1) return unavailable();
      const visible = [...helpers.values()].filter(helper => helper.status === 'working' ||
        time - helper.endedAt < (helper.status === 'failed' ? HELPER_FAILED_MS : HELPER_DONE_MS));
      visible.sort((a, b) => Number(b.status === 'working') - Number(a.status === 'working') || b.startedAt - a.startedAt || a.id.localeCompare(b.id));
      return { helpers: visible.slice(0, MAX_HELPERS).map(helper => ({ ...helper,
        ...Object.fromEntries(['task', 'update', 'result'].filter(key => helper[key]).map(key => [key, { ...helper[key] }])) })), helpersAvailable: true,
        conversationAvailable: true, conversation: conversation.snapshot(time) };
    },
  };
}

const identity = info => `${info.dev}:${info.ino}:${info.birthtimeMs}`;
async function readRange(file, start, length) {
  const bytes = Buffer.alloc(length);
  let read = 0;
  while (read < length) {
    const result = await file.read(bytes, read, length - read, start + read);
    if (!result.bytesRead) throw new Error('Transcript changed during observation.');
    read += result.bytesRead;
  }
  return bytes;
}

// Open only the explicitly configured transcript, in read-only mode. An initial
// bounded streaming scan validates its session across refreshes. Activity stays
// unavailable until caught up; polling then reads append bytes plus two small
// anchors, rather than reparsing the full conversation.
export function createSubagentActivity(config, dependencies = {}) {
  const expectedThread = threadId(config?.threadId), path = config?.transcript;
  if (!isAbsolute(path ?? '') || !path.toLowerCase().endsWith('.jsonl')) throw new Error('An exact absolute bound transcript is required.');
  const now = dependencies.now ?? Date.now, openFile = dependencies.open ?? open;
  let parser = createSubagentActivityParser(expectedThread), offset = 0, partial = [], partialBytes = 0;
  let previous = null, prefix = Buffer.alloc(0), tail = Buffer.alloc(0), available = false, catchingUp = false;
  let inFlight = null, queuedValidation = null, pendingDuringAppend = null, lastRefresh = -Infinity;
  const currentSnapshot = () => {
    const value = available && partialBytes === 0 ? parser.snapshot(now()) : unavailable();
    const activityHealth = value.helpersAvailable ? 'ready' : catchingUp && !parser.invalid ? 'catching-up' : 'unavailable';
    return { ...value, activityHealth };
  };
  const snapshot = () => {
    if (catchingUp && pendingDuringAppend &&
        parser.snapshot(now()).conversation.pendingQuestion === pendingDuringAppend.conversation.pendingQuestion)
      return withoutCachedPendingQuestion({ ...unavailable(), activityHealth: 'catching-up',
        conversationAvailable: true, conversation: pendingDuringAppend.conversation });
    return withoutCachedPendingQuestion(currentSnapshot());
  };
  const reset = () => {
    parser = createSubagentActivityParser(expectedThread); offset = 0; partial = []; partialBytes = 0;
    prefix = Buffer.alloc(0); tail = Buffer.alloc(0); previous = null; available = false; catchingUp = false; pendingDuringAppend = null;
  };
  const consume = bytes => {
    let start = 0;
    while (!parser.invalid) {
      const newline = bytes.indexOf(10, start), end = newline < 0 ? bytes.length : newline;
      const piece = bytes.subarray(start, end), nextBytes = partialBytes + piece.length;
      // The large-record exception requires an object. Reject an obvious
      // non-object at the ordinary limit without buffering it to the larger one.
      const first = partialBytes <= MAX_LINE_BYTES && nextBytes > MAX_LINE_BYTES ?
        partial[0]?.find(byte => byte !== 9 && byte !== 13 && byte !== 32) : undefined;
      if (nextBytes > MAX_COMPACTED_LINE_BYTES || (first !== undefined && first < 128 && first !== 123)) {
        parser.invalidate(); partial = []; partialBytes = 0; break;
      }
      if (piece.length) { partial.push(piece); partialBytes = nextBytes; }
      if (newline < 0) break;
      if (partialBytes) {
        try {
          const data = partial.length === 1 ? partial[0] : Buffer.concat(partial, partialBytes);
          const text = new TextDecoder('utf-8', { fatal: true }).decode(data);
          const large = partialBytes > MAX_LINE_BYTES;
          if (large || text.trim()) {
            const row = JSON.parse(text);
            if (!object(row) || (large && (row.type !== 'compacted' || !object(row.payload)))) parser.invalidate();
            else parser.append(row, now());
          }
        } catch { parser.invalidate(); }
      }
      partial = []; partialBytes = 0; start = newline + 1;
    }
  };
  const update = async () => {
    const file = await openFile(path, 'r');
    try {
      const info = await file.stat();
      if (!info.isFile() || !Number.isSafeInteger(info.size) || info.size < 0) throw new Error('Transcript is unavailable.');
      const changed = previous && (identity(info) !== previous.identity || info.size < previous.size ||
        (info.size === previous.size && info.mtimeMs !== previous.mtimeMs));
      if (changed) reset();
      if (previous && offset) {
        const [currentPrefix, currentTail] = await Promise.all([
          readRange(file, 0, prefix.length), readRange(file, offset - tail.length, tail.length),
        ]);
        if (!currentPrefix.equals(prefix) || !currentTail.equals(tail)) reset();
      }
      if (offset < info.size) {
        // After verifying the existing anchors, an append may briefly make
        // the parser unavailable. Only preserve the nonfresh marker while the
        // parser still recognizes the same pending question.
        const before = currentSnapshot();
        if (before.conversation.pendingQuestion) pendingDuringAppend = before;
        available = false; catchingUp = true;
      }
      const target = Math.min(info.size, offset + MAX_REFRESH_BYTES);
      while (offset < target) {
        const bytes = await readRange(file, offset, Math.min(CHUNK_BYTES, target - offset));
        consume(bytes); offset += bytes.length;
      }
      const after = await file.stat();
      if (identity(after) !== identity(info) || after.size < info.size ||
          (after.size === info.size && after.mtimeMs !== info.mtimeMs)) throw new Error('Transcript changed during observation.');
      prefix = await readRange(file, 0, Math.min(ANCHOR_BYTES, offset));
      tail = await readRange(file, Math.max(0, offset - ANCHOR_BYTES), Math.min(ANCHOR_BYTES, offset));
      previous = { identity: identity(info), mtimeMs: after.mtimeMs, size: after.size };
      available = offset === after.size;
      catchingUp = !available;
    } finally { await file.close(); }
    return currentSnapshot();
  };
  const refresh = ({ verifyPending = false } = {}) => {
    if (inFlight) {
      if (!verifyPending) return inFlight;
      // A status request may arrive after a previously started read took its
      // last stat. Validate any positive result against a read for this request.
      queuedValidation ??= inFlight.then(value => {
        queuedValidation = null;
        return value.conversation.pendingQuestion ? refresh({ verifyPending }) : value;
      });
      return queuedValidation;
    }
    if (now() - lastRefresh < HELPER_REFRESH_MS) {
      const cached = currentSnapshot();
      if (!verifyPending || !cached.conversation.pendingQuestion) return Promise.resolve(withoutCachedPendingQuestion(cached));
    }
    lastRefresh = now();
    inFlight = update().catch(() => { reset(); return snapshot(); }).finally(() => {
      inFlight = null;
      pendingDuringAppend = null;
    });
    return inFlight;
  };
  async function readAttachment() {
    const snapshot = await refresh({ verifyPending: true });
    const outcome = parser.attachmentOutcome();
    if (!previous || outcome === 'rejected') return { outcome: 'rejected' };
    if (!available || partialBytes || outcome === 'pending') return { outcome: 'pending' };
    return { outcome: 'verified', snapshot };
  }
  return { snapshot, refresh, readAttachment };
}
