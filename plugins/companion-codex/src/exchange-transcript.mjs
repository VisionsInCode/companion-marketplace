import { isRawResponseUsage, MODEL } from './contract.mjs';
import { scanTranscript, validateSession } from './transcript.mjs';

const MAX_EXCHANGE_OUTPUT_BYTES = 8 * 1024 * 1024;
const turnId = value => typeof value === 'string' && value.length > 0;
// Narrow compatibility surface; these records never supply assistant output.
const metadataRecords = new Set(['token_usage_record', 'inter_agent_communication_metadata', 'world_state', 'compacted']);
const nonLifecycleEvents = new Set(['item_completed', 'item_started', 'token_count', 'thread_settings_applied',
  'agent_message', 'agent_reasoning', 'user_message']);
const nonMessageItems = new Set(['custom_tool_call_output', 'agent_message', 'function_call',
  'function_call_output', 'reasoning', 'custom_tool_call']);

function validateRow(row) {
  if (!row || typeof row !== 'object' || Array.isArray(row) || typeof row.type !== 'string' ||
      !row.payload || typeof row.payload !== 'object' || Array.isArray(row.payload)) {
    throw new Error('Unsupported transcript record format; exchange evidence is unavailable.');
  }
  if (['event_msg', 'response_item'].includes(row.type) && typeof row.payload.type !== 'string') {
    throw new Error('Unsupported transcript payload format; exchange evidence is unavailable.');
  }
}

async function scanExchange(path, thread, baseline, onSuffix) {
  const session = [];
  const result = await scanTranscript(path, { baseline, onRow(row, { start, end }) {
    validateRow(row);
    if (row.type === 'session_meta' && session.length < 2) {
      const id = row.payload.id;
      session.push({ type: row.type, payload: { id: typeof id === 'string' && id.length === 36 ? id : undefined } });
    }
    if (onSuffix && start >= baseline.bytes) onSuffix(row, end - start);
  } });
  validateSession(session, thread);
  return result;
}

export async function exchangeBaseline(path, thread, initialBaseline = null) {
  const { bytes, sha256, size } = await scanExchange(path, thread, initialBaseline);
  if (bytes !== size) throw new Error('Transcript has an incomplete trailing record; wait before binding or sending.');
  return { bytes, sha256 };
}

function textBlocks(payload, type) {
  if (!Array.isArray(payload.content) || payload.content.length === 0 ||
      payload.content.some(block => block?.type !== type || typeof block.text !== 'string')) return null;
  return payload.content.map(block => ({ type, text: block.text }));
}

function modelEvidence(context, expected, turn) {
  if (context?.ambiguous) return { status: 'ambiguous', model: null, turnId: turn };
  if (!context?.model || context.unknown) {
    return { status: 'unavailable', model: null, turnId: turn };
  }
  return { status: context.model === expected ? 'match' : 'mismatch', model: context.model, turnId: turn };
}

// Only post-baseline canonical messages belong to an exchange. Event mirrors never supply text.
function exchangeInspector(attempt) {
  let activeTurn = null;
  let context = {};
  let marker = null;
  let reason = null;
  let completedEvent = false;
  let terminal = null;
  let anyUser = false;
  let finalObserved = false;
  let outputBytes = 0;
  const messages = [];
  const fail = value => { reason ??= value; };
  function observe(row, bytes = 0) {
    if (terminal || reason) return;
    const payload = row.payload;
    if (metadataRecords.has(row.type) || (row.type === 'event_msg' && isRawResponseUsage(payload))) {
      // Known metadata never supplies text, model, turn, or completion evidence.
      return;
    } else if (row.type === 'response_item' && payload.type === 'additional_tools') {
      if (payload.role !== 'developer' || !Array.isArray(payload.tools)) fail('unsupported-additional-tools');
    } else if (row.type === 'response_item' && payload.type === 'configuration_update') {
      if (!payload.reasoning || typeof payload.reasoning !== 'object' || Array.isArray(payload.reasoning)) fail('unsupported-configuration-update');
    } else if (row.type === 'response_item' && payload.type === 'message' && payload.role === 'developer') {
      // Observed per-turn setup is inert. Its text and nested fields never supply
      // canonical user/assistant output, lifecycle signals, or model evidence.
      if (!textBlocks(payload, 'input_text')) fail('unsupported-developer-message');
    } else if (row.type === 'event_msg' && payload.type === 'task_started') {
      if (!turnId(payload.turn_id)) { fail('unsupported-task-start'); return; }
      if ((marker?.turnId && marker.turnId !== payload.turn_id) ||
          (marker?.inputTurnId && marker.inputTurnId !== payload.turn_id)) { fail('different-turn-started'); return; }
      if (activeTurn !== payload.turn_id) context = {};
      activeTurn = payload.turn_id;
      if (marker) marker.turnId = activeTurn;
    } else if (row.type === 'turn_context') {
      if (!turnId(payload.turn_id)) {
        if (marker) fail('unsupported-turn-context');
        return;
      }
      if (marker?.turnId && marker.turnId !== payload.turn_id) { fail('different-turn-context'); return; }
      if (activeTurn === payload.turn_id) {
        const model = payload.model;
        if (typeof model !== 'string' || !MODEL.test(model)) context.unknown = true;
        else if (context.model && context.model !== model) context.ambiguous = true;
        else context.model = model;
      }
    } else if (row.type === 'response_item' && payload.type === 'message' && payload.role === 'user') {
      const blocks = textBlocks(payload, 'input_text');
      const exact = blocks && blocks.map(block => block.text).join('') === attempt.inputText;
      if (anyUser) { fail(exact ? 'duplicate-input' : 'intervening-user-content'); return; }
      anyUser = true;
      if (!exact) { fail('intervening-user-content'); return; }
      if (payload.turn_id !== undefined && (!turnId(payload.turn_id) || (activeTurn && payload.turn_id !== activeTurn))) {
        fail('different-user-turn'); return;
      }
      marker = { turnId: activeTurn, inputTurnId: payload.turn_id ?? null };
    } else if (row.type === 'response_item' && payload.type === 'message' && payload.role === 'assistant' && marker) {
      if (!marker.turnId || marker.turnId !== activeTurn) { fail('assistant-without-bound-turn'); return; }
      if (payload.turn_id !== undefined && payload.turn_id !== marker.turnId) { fail('different-assistant-turn'); return; }
      outputBytes += bytes;
      if (outputBytes > MAX_EXCHANGE_OUTPUT_BYTES) { fail('assistant-output-limit'); return; }
      const blocks = textBlocks(payload, 'output_text');
      if (!blocks || !['commentary', 'final_answer'].includes(payload.phase)) { fail('unsupported-assistant-message'); return; }
      messages.push({ phase: payload.phase, blocks });
      finalObserved ||= payload.phase === 'final_answer';
      if (completedEvent && finalObserved) terminal = 'completed';
    } else if (row.type === 'event_msg' && ['task_complete', 'turn_aborted', 'task_aborted'].includes(payload.type)) {
      if (!marker) {
        if (activeTurn && payload.turn_id !== activeTurn) { fail('different-or-missing-terminal-turn'); return; }
        if (turnId(payload.turn_id) && activeTurn === payload.turn_id) { activeTurn = null; context = {}; }
        return;
      }
      if (!marker.turnId || payload.turn_id !== marker.turnId) { fail('different-or-missing-terminal-turn'); return; }
      if (payload.type === 'task_complete') {
        completedEvent = true;
        if (finalObserved) terminal = 'completed';
      } else {
        if (completedEvent) fail('conflicting-terminal-events');
        else terminal = 'aborted';
      }
    } else if (row.type === 'event_msg' && ['error', 'task_failed', 'turn_failed'].includes(payload.type) && marker) {
      // Failure payloads are experimental; even a matching ID cannot prove an abort.
      fail('unsupported-failure-event');
    } else if (row.type === 'event_msg' && !nonLifecycleEvents.has(payload.type)) {
      fail('unsupported-event-type');
    } else if (row.type === 'response_item' && payload.type !== 'message' && !nonMessageItems.has(payload.type)) {
      fail('unsupported-response-type');
    } else if (row.type === 'response_item' && payload.type === 'message' && !['user', 'assistant'].includes(payload.role)) {
      fail('unsupported-message-role');
    } else if (!['event_msg', 'response_item', 'turn_context'].includes(row.type)) {
      fail('unsupported-record-type');
    }
  }
  function result() {
    const state = reason ? 'ambiguous' : terminal ?? (marker ? (messages.length ? 'in-progress' : 'input-observed')
      : attempt.cliAccepted === true ? 'cli-accepted' : 'attempted');
    return {
      state, pending: !reason && !terminal, reason,
      observedInput: marker !== null, turnId: marker?.turnId ?? null,
      completed: state === 'completed', aborted: state === 'aborted', ambiguous: state === 'ambiguous',
      taskCompleteObserved: completedEvent,
      executionModel: modelEvidence(marker ? context : null, attempt.expectedModel, marker?.turnId ?? null),
      assistantMessages: reason ? [] : messages,
      finalAnswerMessages: reason ? [] : messages.filter(message => message.phase === 'final_answer'),
    };
  }
  return { observe, result };
}

export function inspectExchangeRows(rows, attempt) {
  const inspector = exchangeInspector(attempt);
  for (const row of rows) inspector.observe(row);
  return inspector.result();
}

export async function inspectExchange(attempt) {
  if (!attempt.baseline) throw new Error('Transcript baseline is unavailable.');
  const inspector = exchangeInspector(attempt);
  await scanExchange(attempt.transcript, attempt.threadId, attempt.baseline, inspector.observe);
  return inspector.result();
}
