import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, stat, unlink } from 'node:fs/promises';
import { basename, isAbsolute, join, resolve } from 'node:path';
import { expectedModel, isRawResponseUsage, runCodex, threadId, UUID } from './contract.mjs';
import { assertLocalDestination } from './companion-core.mjs';
import { loadBinding, loadExchangeAttempt, sendText, observeExchange } from './exchange.mjs';
import { exchangeBaseline, inspectExchange } from './exchange-transcript.mjs';
import { parseRows, scanTranscript, validateSession } from './transcript.mjs';
import { canonicalFinalText, finalText, replaceJson, under, validateText, validateWav, writeJson, writeNew } from './voice-core.mjs';
import { synthesize, transcribe } from './voice-worker.mjs';
import { createKokoroRenderer } from './kokoro.mjs';
import { DEFAULT_KOKORO_VOICE, KOKORO_VOICES } from './kokoro-catalog.mjs';
import { KITTEN_VOICES } from './kitten-catalog.mjs';
import { createLoyal } from './loyal-core.mjs';
import { inspectRecovery, acknowledgeRecovery, recordDispatchNotInvoked } from './exchange-recovery.mjs';
import { createVoiceSetup } from './voice-setup.mjs';
import { createStreamingStt } from './streaming-stt.mjs';
import { validateSpeechConfig } from './speech-dependencies.mjs';
import { createSubagentActivity, withoutCachedPendingQuestion } from './subagent-activity.mjs';
import { classifyInterruption } from './speech-interruption.mjs';
import { conversationPreferences, createWakeGate, FOLLOW_UP_MS } from './conversation-preferences.mjs';
import { createSpeechEngines } from './speech-engines.mjs';
import { captureAndSave, capturePreview, getCaptureStatus } from './capture-save.mjs';
import { planReplyChunks } from './reply-chunks.mjs';
import { createLiveVoiceController } from './live-voice.mjs';
import { createLiveSteer } from './live-steer.mjs';
import { loadRendererResume, saveRendererResume, RENDERER_RESUME_PHASES } from './renderer-resume.mjs';
import { inspectMacVoice, transcribeMacVoice } from './macos-voice.mjs';
import { APPEARANCE_FIELDS, APPEARANCE_PREFERENCE_FIELDS, appearanceStatus, createCompanionProfile, explicitProfileActions, explicitProfileCommand,
  HANDSFREE_AVATARS, profileActions, profileStatus, revokesVoice, updateAppearance, validAppearance, validAppearancePreference,
  validCompanionName as validName, voiceActions } from './companion-profile.mjs';

// Reserve one second of the five-second disconnect budget for native device teardown.
export const HANDSFREE_LEASE_MS = 4000;
export const HANDSFREE_ARM_MS = 120000;
export const MAX_HANDSFREE_AUDIO_BYTES = 16 * 1024 * 1024;
export const HANDSFREE_STOP_ORIGINS = Object.freeze(['unknown', 'user-off', 'panel-hidden', 'panel-closed', 'renderer-released',
  'owner-adapter-disconnected', 'heartbeat-expired', 'plugin-disconnected', 'playback-failed', 'bounded-check']);
const actions = new Set(['status', 'start', 'stop', 'pause', 'resume', 'heartbeat', 'poll', 'mic-test', 'saved', 'audio', 'playback-started', 'playback-stopped', 'playback-ended', 'playback-failed', 'select-voice', 'set-read-replies-aloud', 'select-appearance', 'select-names', 'select-conversation', 'capture-photo', 'capture-screen', 'loyal-toggle', 'loyal-threshold', 'loyal-enroll', 'loyal-check', 'loyal-forget', 'acknowledge-recovery', 'setup-check', 'setup-start', 'setup-cancel', 'live-start', 'live-stop', 'live-heartbeat', 'live-mic', 'live-assistant', 'live-interrupt', 'live-confirm']);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const failureMessage = 'The operation could not be verified. Voice mode is off; local evidence is retained. No retry will occur.';
const retainedExplanation = recovery => recovery.eligible ? 'Voice mode is off. Turn it on to start a new conversation turn.' :
  'The previous session is still busy or could not be verified. Voice is off. Refresh status after this chat has finished.';
export { HANDSFREE_AVATARS };
class HandsfreeFailure extends Error {}

export function validateHandsfreeConfig(value) {
  const keys = ['threadId', 'transcript', 'expectedModel', 'projectRoot', 'evidenceRoot', 'codex', 'whisperManifest', 'savedAttempt', 'enableSend', 'verificationGrant', 'kokoroManifest', 'kittenManifest', 'loyalManifest', 'streamingSpeech', 'profileRoot'];
  if (!object(value) || Object.keys(value).some(key => !keys.includes(key))) throw new Error('Invalid hands-free configuration.');
  const config = { threadId: threadId(value.threadId), transcript: value.transcript, expectedModel: expectedModel(value.expectedModel),
    projectRoot: value.projectRoot, evidenceRoot: value.evidenceRoot, codex: value.codex, whisperManifest: value.whisperManifest,
    ...(value.profileRoot === undefined ? {} : { profileRoot: value.profileRoot }),
    ...(value.kokoroManifest === undefined ? {} : { kokoroManifest: value.kokoroManifest }),
    ...(value.kittenManifest === undefined ? {} : { kittenManifest: value.kittenManifest }),
    ...(value.loyalManifest === undefined ? {} : { loyalManifest: value.loyalManifest }),
    ...(value.streamingSpeech === undefined ? {} : { streamingSpeech: validateSpeechConfig(value.streamingSpeech) }),
    ...(value.savedAttempt === undefined ? {} : { savedAttempt: value.savedAttempt }), enableSend: value.enableSend ?? false,
    ...(value.verificationGrant === undefined ? {} : { verificationGrant: value.verificationGrant }) };
  if (![config.transcript, config.projectRoot, config.evidenceRoot, config.codex, config.whisperManifest].every(path => typeof path === 'string' && isAbsolute(path)) ||
      !config.transcript.toLowerCase().endsWith('.jsonl') || typeof config.enableSend !== 'boolean' ||
      (config.profileRoot !== undefined && (typeof config.profileRoot !== 'string' || !isAbsolute(config.profileRoot))) ||
      ![resolve(config.projectRoot, '.local', 'handsfree', 'runtime'),
        resolve(config.projectRoot, '.local', 'handsfree', 'runtime', 'chats', config.threadId)].includes(config.evidenceRoot) ||
      !under(join(config.projectRoot, '.local'), config.whisperManifest) ||
      (config.kokoroManifest !== undefined && (typeof config.kokoroManifest !== 'string' || !isAbsolute(config.kokoroManifest) ||
        resolve(config.kokoroManifest) !== resolve(config.projectRoot, '.local', 'kokoro-deps', 'manifest.json'))) ||
      (config.kittenManifest !== undefined && (typeof config.kittenManifest !== 'string' || !isAbsolute(config.kittenManifest) ||
        resolve(config.kittenManifest) !== resolve(config.projectRoot, '.local', 'kitten-deps', 'manifest.json'))) ||
      (config.loyalManifest !== undefined && (typeof config.loyalManifest !== 'string' || !isAbsolute(config.loyalManifest) ||
        resolve(config.loyalManifest) !== resolve(config.projectRoot, '.local', 'loyal-deps', 'manifest.json'))) ||
      (config.verificationGrant !== undefined && (typeof config.verificationGrant !== 'string' || !UUID.test(config.verificationGrant) || !config.enableSend)) ||
      (config.savedAttempt !== undefined && (typeof config.savedAttempt !== 'string' || !isAbsolute(config.savedAttempt) ||
        !config.savedAttempt.toLowerCase().endsWith('.json') || !under(join(config.projectRoot, '.local'), config.savedAttempt)))) {
    throw new Error('Exact absolute paths, the stable project runtime or its exact chats/thread-UUID root, and a local pinned manifest are required.');
  }
  return Object.freeze(config);
}

export const verificationGrantPath = config => join(config.evidenceRoot, `verification-grant-${config.verificationGrant.toLowerCase()}-spent.json`);

// A hashed baseline alone says nothing about whether a turn is still active. Inspect the
// complete lifecycle, including user input that arrived outside a task_started boundary.
export async function inspectChatIdle(config) {
  const inspection = createIdleInspection(config.threadId);
  const snapshot = await scanTranscript(config.transcript, { allowAppend: false, onRow: inspection.onRow });
  return inspection.result(snapshot, snapshot.size);
}

export function inspectChatIdleBytes(bytes, expectedThread) {
  new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  const parsed = parseRows(bytes);
  const inspection = createIdleInspection(expectedThread);
  for (const row of parsed.rows) inspection.onRow(row);
  return inspection.result(parsed, bytes.length);
}

function createIdleInspection(expectedThread) {
  const lifecycle = createIdleLifecycle();
  const sessionRows = [];
  let lifecycleError;
  return {
    onRow(row) {
      // Keep only enough metadata to prove that exactly one session matched.
      if (row?.type === 'session_meta' && sessionRows.length < 2) {
        const id = row.payload?.id;
        sessionRows.push({ type: 'session_meta', payload: { id: typeof id === 'string' && id.length === 36 ? id : undefined } });
      }
      // Preserve validation order: malformed data, identity and complete
      // snapshot checks precede lifecycle errors for either entry point.
      if (!lifecycleError) {
        try { lifecycle.onRow(row); }
        catch (error) { lifecycleError = error; }
      }
    },
    result({ bytes, sha256 }, size) {
      validateSession(sessionRows, expectedThread);
      if (bytes !== size) throw new Error('Incomplete transcript cannot prove chat idle.');
      if (lifecycleError) throw lifecycleError;
      lifecycle.finish();
      return { bytes, sha256 };
    },
  };
}

function createIdleLifecycle() {
  let turn = null, root = null, completed = false, final = false, pendingInput = false, idleProved = false;
  let initialCanonical = false, initialEvent = false, unboundQueued = false, recovered = false, recoveredContext = false;
  const queuedTurns = new Set(), abandonedTurns = new Set();
  const queuedInput = () => unboundQueued || queuedTurns.size > 0;
  const retainInput = id => {
    if (id !== undefined && (typeof id !== 'string' || !id)) throw new Error('Unknown user input turn.');
    if (id && id !== turn) queuedTurns.add(id);
    else unboundQueued = true;
    pendingInput = true; idleProved = false;
  };
  const messageTurn = payload => {
    const top = payload.turn_id, metadata = payload.internal_chat_message_metadata_passthrough;
    if (metadata !== undefined && !object(metadata)) throw new Error('Unknown message turn metadata.');
    const nested = metadata?.turn_id;
    if ([top, nested].some(id => id !== undefined && (typeof id !== 'string' || !id))) throw new Error('Unknown message turn identity.');
    if (top !== undefined && nested !== undefined && top !== nested) throw new Error('Conflicting message turn identities.');
    return { id: nested ?? top, nested };
  };
  const inert = new Set(['token_usage_record', 'inter_agent_communication_metadata', 'world_state', 'compacted']);
  const events = new Set(['item_completed', 'item_started', 'token_count', 'thread_settings_applied', 'agent_message', 'agent_reasoning', 'user_message']);
  const items = new Set(['custom_tool_call_output', 'agent_message', 'function_call', 'function_call_output', 'reasoning', 'custom_tool_call']);
  function onRow(row) {
    if (!object(row) || typeof row.type !== 'string' || !object(row.payload)) throw new Error('Unknown transcript lifecycle.');
    const p = row.payload;
    if (row.type === 'session_meta' || inert.has(row.type) || (row.type === 'event_msg' && isRawResponseUsage(p))) return;
    if (abandonedTurns.size && abandonedTurns.has(messageTurn(p).id)) throw new Error('Abandoned turn identity reappeared.');
    if (row.type === 'event_msg') {
      if (p.type === 'task_started') {
        if (typeof p.turn_id !== 'string' || !p.turn_id || (p.root_turn_id !== undefined && (typeof p.root_turn_id !== 'string' || !p.root_turn_id)))
          throw new Error('Overlapping or unknown current turn.');
        if (turn && !(completed && final)) {
          // A fresh self-root can replace only this observed unfinished shape.
          // It proves activity, not idle; later context and identified success
          // must discharge recovery, and abandoned identities never rejoin it.
          messageTurn(p);
          if (completed || final || p.turn_id === turn || p.root_turn_id !== p.turn_id || queuedInput()) throw new Error('Overlapping or unknown current turn.');
          if (abandonedTurns.size >= 128) throw new Error('Too many abandoned turn identities.');
          abandonedTurns.add(turn); recovered = true;
        }
        turn = p.turn_id; root = p.root_turn_id ?? turn; completed = false; final = false; initialCanonical = false; initialEvent = false; recoveredContext = false;
        queuedTurns.delete(turn); unboundQueued = false; pendingInput = queuedInput(); idleProved = false;
      } else if (['task_complete', 'turn_aborted', 'task_aborted'].includes(p.type)) {
        if (!turn || p.turn_id !== turn || (p.root_turn_id !== undefined && p.root_turn_id !== root)) throw new Error('Unmatched terminal turn.');
        const failed = p.type === 'task_complete' && p.error !== undefined && p.error !== null;
        if (failed && (!object(p.error) || typeof p.error.message !== 'string' || !p.error.message.trim())) throw new Error('Malformed terminal error.');
        // An explicit failed completion ends this lifecycle like an abort. It
        // supplies no canonical reply and cannot consume queued user input.
        if (p.type === 'task_complete' && !failed) completed = true;
        else { turn = null; completed = false; final = false; pendingInput = queuedInput(); idleProved = !queuedInput() && !recovered; }
      } else if (p.type === 'user_message') {
        // Only one initial canonical/event pair can belong to this turn. A
        // different turn, repeat event, or uncorrelated event after canonical
        // input remains pending even when it precedes this turn's completion.
        if (!turn || completed || final || initialEvent || (p.turn_id !== undefined && p.turn_id !== turn) ||
            (initialCanonical && p.turn_id === undefined)) retainInput(p.turn_id);
        else initialEvent = true;
        pendingInput = true; idleProved = false;
      } else if (!events.has(p.type)) throw new Error('Unknown lifecycle event.');
    } else if (row.type === 'turn_context') {
      if (typeof p.turn_id !== 'string' || !turn || p.turn_id !== turn ||
          (recovered && p.root_turn_id !== undefined && p.root_turn_id !== root)) throw new Error('Unbound turn context.');
      recoveredContext = true;
    } else if (row.type === 'response_item') {
      if (p.type === 'additional_tools') {
        if (p.role !== 'developer' || !Array.isArray(p.tools)) throw new Error('Unknown additional-tools setup.');
      } else if (p.type === 'configuration_update') {
        if (!object(p.reasoning)) throw new Error('Unknown configuration setup.');
      } else if (p.type === 'message' && p.role === 'developer') {
        if (!Array.isArray(p.content) || !p.content.length || p.content.some(block => block?.type !== 'input_text' || typeof block.text !== 'string')) throw new Error('Unknown developer setup.');
      } else if (p.type === 'message') {
        if (!['user', 'assistant'].includes(p.role) || !Array.isArray(p.content) || !p.content.length) throw new Error('Unknown message shape.');
        const identity = messageTurn(p);
        if (p.role === 'user') {
          // Idle is lifecycle evidence, independent of historical user attachments.
          // The send observer separately requires one exact text-only new input.
          const steering = identity.nested !== undefined && identity.id === turn && !completed && !final;
          if (!turn || completed || final || (initialCanonical && !steering) || (identity.id !== undefined && identity.id !== turn)) retainInput(identity.id);
          else initialCanonical = true;
          pendingInput = true; idleProved = false;
        } else {
          if (identity.id !== undefined && identity.id !== turn) throw new Error('Message has a different turn.');
          if (!turn || !['commentary', 'final_answer'].includes(p.phase) || p.content.some(block => block?.type !== 'output_text' || typeof block.text !== 'string')) {
            throw new Error('Unknown assistant lifecycle.');
          }
          if (p.phase === 'final_answer') {
            if (recovered && identity.id !== turn) throw new Error('Recovered turn final has no matching identity.');
            final = true;
          }
        }
      } else if (!items.has(p.type)) throw new Error('Unknown response item.');
    } else throw new Error('Unknown transcript record.');
    if (turn && completed && final && !queuedInput() && (!recovered || recoveredContext)) { pendingInput = false; idleProved = true; recovered = false; }
  }
  function finish() {
    if (turn && !(completed && final) && !queuedInput()) {
      const error = new Error('The bound chat has a known active turn.'); error.code = 'HANDSFREE_CHAT_BUSY'; throw error;
    }
    if (!idleProved || pendingInput || (turn && !(completed && final))) throw new Error('The bound chat is active or idle is unproved.');
  }
  return { onRow, finish };
}

function validateAction(args) {
  if (explicitProfileActions.has(args?.action)) {
    explicitProfileCommand(args);
    return;
  }
  if (!object(args) || Object.keys(args).some(key => !['action', 'sessionId', 'operationId', 'playbackId', 'candidateId', 'chunkIndex', 'voiceId', ...APPEARANCE_FIELDS, 'userName', 'companionName', 'wakeMode', 'language', 'engine', 'explicitUser', 'enabled', 'threshold', 'add', 'token', 'stopOrigin', 'pauseToken', 'pauseReason', 'liveSessionId', 'delegationId', 'draftSha256'].includes(key)) || !actions.has(args.action) ||
      (args.liveSessionId !== undefined && (!args.action.startsWith('live-') || !UUID.test(args.liveSessionId))) ||
      (args.action === 'live-confirm' ? typeof args.delegationId !== 'string' || !/^[a-zA-Z0-9_-]{1,200}$/.test(args.delegationId) ||
        !/^[a-f0-9]{64}$/.test(args.draftSha256 ?? '') : args.delegationId !== undefined || args.draftSha256 !== undefined) ||
      (args.stopOrigin !== undefined && (args.action !== 'stop' || !HANDSFREE_STOP_ORIGINS.includes(args.stopOrigin))) ||
      (args.action === 'resume' ? !UUID.test(args.pauseToken ?? '') : args.pauseToken !== undefined) ||
      (args.pauseReason !== undefined && (args.action !== 'pause' || !['panel-hidden', 'panel-closed'].includes(args.pauseReason))) ||
      (args.playbackId !== undefined && (!['heartbeat', 'poll', 'playback-started', 'playback-stopped', 'playback-ended', 'playback-failed'].includes(args.action) || !UUID.test(args.playbackId))) ||
      (args.action === 'playback-stopped' ? !UUID.test(args.candidateId ?? '') : args.candidateId !== undefined) ||
      (['playback-started', 'playback-stopped'].includes(args.action) && (!UUID.test(args.playbackId ?? '') || !UUID.test(args.operationId ?? '') || !UUID.test(args.sessionId ?? ''))) ||
      (args.action === 'acknowledge-recovery' ? !/^[a-f0-9]{64}$/.test(args.token ?? '') : args.token !== undefined) ||
      (args.action === 'select-voice' ? typeof args.voiceId !== 'string' || args.voiceId.length > 128 : args.voiceId !== undefined) ||
      (args.chunkIndex !== undefined && (args.action !== 'playback-ended' || !Number.isSafeInteger(args.chunkIndex) || args.chunkIndex < 0 || args.chunkIndex >= 256)) ||
      (args.action.startsWith('setup-') ? args.engine !== undefined && !['kokoro', 'kitten'].includes(args.engine) : args.engine !== undefined) ||
      (['capture-photo', 'capture-screen', 'live-start', 'live-confirm', 'set-read-replies-aloud'].includes(args.action) ? args.explicitUser !== true : args.explicitUser !== undefined) ||
      (args.action === 'select-appearance' ? !validAppearance(args) : APPEARANCE_FIELDS.some(key => args[key] !== undefined)) ||
      (args.action === 'select-names' ? !validName(args.userName) || !validName(args.companionName) : args.userName !== undefined || args.companionName !== undefined) ||
      (args.action === 'select-conversation' ? false : args.wakeMode !== undefined || args.language !== undefined) ||
      (['loyal-toggle', 'live-mic', 'live-assistant', 'set-read-replies-aloud'].includes(args.action) ? typeof args.enabled !== 'boolean' : args.enabled !== undefined) ||
      (args.action === 'loyal-threshold' ? typeof args.threshold !== 'number' || !Number.isFinite(args.threshold) || args.threshold < 0.2 || args.threshold > 0.9 : args.threshold !== undefined) ||
      (args.action === 'loyal-enroll' ? typeof args.add !== 'boolean' : args.add !== undefined) ||
      ['sessionId', 'operationId'].some(key => args[key] !== undefined && (typeof args[key] !== 'string' || !UUID.test(args[key])))) {
    throw new Error('Invalid hands-free action.');
  }
  if (args.action === 'select-conversation') conversationPreferences({ wakeMode: args.wakeMode, language: args.language });
}

export async function createHandsfree(rawConfig, dependencies = {}) {
  const config = validateHandsfreeConfig(rawConfig);
  const profileStore = createCompanionProfile(config.profileRoot, config.projectRoot);
  let profile = await profileStore?.load(config.threadId, { migrate: true });
  const localRoot = join(config.projectRoot, '.local');
  const microphoneRoot = join(config.profileRoot ?? config.projectRoot, '.local');
  await assertLocalDestination(config.evidenceRoot, localRoot);
  await mkdir(config.evidenceRoot, { recursive: true });
  const grantIsSpent = async () => {
    if (!config.verificationGrant) return false;
    try { await stat(verificationGrantPath(config)); }
    catch (error) { if (error.code === 'ENOENT') return false; throw error; }
    return true;
  };
  const assertUnusedGrant = async () => {
    if (await grantIsSpent()) throw new HandsfreeFailure('This one-exchange verification grant is already spent. No capture or retry is permitted with it.');
  };
  const initiallySpent = await grantIsSpent();
  const binding = await loadBinding(config.evidenceRoot, config.threadId);
  if (binding.transcript !== config.transcript || binding.expectedModel !== config.expectedModel) throw new Error('Existing exchange binding differs from hands-free configuration.');
  await exchangeBaseline(config.transcript, config.threadId, binding.initialBaseline);
  const assertRetainedBinding = async () => {
    const retained = await loadBinding(config.evidenceRoot, config.threadId);
    if (retained.transcript !== config.transcript || retained.expectedModel !== config.expectedModel)
      throw new HandsfreeFailure('The chat binding changed. Reopen the companion before another operation.');
  };
  const captureWorker = dependencies.captureUtterance ?? (async options => (await import('./native-capture.mjs')).captureUtterance(options));
  const macSingleRecording = (dependencies.platform ?? (dependencies.captureUtterance ? null : process.platform)) === 'darwin';
  const pausingSignals = new WeakSet();
  const capture = async options => {
    if (options.signal?.aborted && pausingSignals.has(options.signal)) {
      const error = new Error('Paused before capture opened.'); error.name = 'AbortError';
      error.deviceClosed = true; error.processExited = true; throw error;
    }
    try { return await captureWorker(options); }
    catch (error) {
      if (pausingSignals.has(options.signal) && options.signal.aborted &&
          (error.deviceClosed !== true || error.processExited !== true)) captureClosureFailed = true;
      throw error;
    }
  };
  const openMonitor = dependencies.openPlaybackMonitor ?? (async options => (await import('./native-capture.mjs')).openPlaybackMonitor(options));
  const macSpeech = process.platform === 'darwin' && !dependencies.transcribe && !config.streamingSpeech;
  const transcribeRecording = (operation, wav, prefix) => macSpeech ?
    transcribeMacVoice(wav, prefix, { localRoot, signal: operation.abort.signal, language: operation.language }) :
    (dependencies.transcribe ?? transcribe)(config.whisperManifest, localRoot, wav, prefix, undefined, operation.language);
  let streamingInput = null;
  const streaming = () => streamingInput ??= (dependencies.createStreamingStt ?? createStreamingStt)(config.streamingSpeech);
  let kokoroRenderer = null;
  const renderer = () => kokoroRenderer ??= (dependencies.createKokoroRenderer ?? createKokoroRenderer)({ manifestPath: config.kokoroManifest, localRoot });
  const prepareSpeech = operation => {
    if (!operation.speechPreparation && config.kokoroManifest && !dependencies.synthesize && state.speech.engine === 'kokoro') {
      operation.speechPreparationAbort = new AbortController();
      const signal = AbortSignal.any([operation.abort.signal, operation.speechPreparationAbort.signal]);
      const pending = renderer().prepare({ signal }).catch(error => {
        if (error.code === 'KOKORO_DRAIN_FAILED') captureClosureFailed = true;
      }).finally(() => inFlight.delete(pending));
      operation.speechPreparation = pending;
      inFlight.add(pending);
    }
  };
  const speak = dependencies.synthesize ?? (config.kokoroManifest ? (text, prefix, voiceId, options) =>
    renderer().synthesize(text, prefix, voiceId, options) : synthesize);
  const analyze = dependencies.analyzeWav ?? (async wav => (await import('./handsfree/lipsync.mjs')).analyzeWav(wav));
  const idle = dependencies.inspectChatIdle ?? inspectChatIdle;
  const dispatch = dependencies.sendText ?? sendText;
  const queue = dependencies.runCodex ?? runCodex;
  const observe = dependencies.observeExchange ?? observeExchange;
  const now = dependencies.now ?? Date.now;
  const inspectRetained = dependencies.inspectRecovery ?? inspectRecovery;
  const acknowledgeRetained = dependencies.acknowledgeRecovery ?? acknowledgeRecovery;
  const recordNotInvoked = dependencies.recordDispatchNotInvoked ?? recordDispatchNotInvoked;
  const unavailableLoyal = { available: false, enabled: false, enrolled: false, samples: 0, maxSamples: 5,
    threshold: 0.45, defaultThreshold: 0.45, minThreshold: 0.2, maxThreshold: 0.9, voicedSec: 0, model: 'nemo_en_titanet_small', stale: false, enrolMinSec: 8 };
  const unavailableSetup = { state: 'unavailable', ready: false, canInstall: false, message: 'Voice is off.', items: [], downloadBytes: 0, voiceCount: 0 };
  let setup, engines, loyal, state, selectedVoice, voiceInitialization, speechInitialization;
  let loyalRequired = false;
  const setTimer = dependencies.setTimer ?? setTimeout, clearTimer = dependencies.clearTimer ?? clearTimeout;
  const lockPath = join(config.evidenceRoot, 'operation-lock.json');
  const currentPath = join(config.evidenceRoot, 'current.json');
  let rendererResume = await loadRendererResume(config);
  const preferencePath = join(config.evidenceRoot, 'voice-preference.json');
  const readRepliesPath = join(config.evidenceRoot, 'read-replies-preference.json');
  let readRepliesAloud = false, inputReady = false;
  const shouldReadReplies = () => Boolean(config.verificationGrant || readRepliesAloud);
  const systemSpeechEngine = process.platform === 'darwin' ? 'macos' : 'windows';
  let preferenceWrites = Promise.resolve();
  const appearancePath = join(config.evidenceRoot, 'appearance-preference.json');
  let appearancePreference = profile?.appearance ?? { avatarId: 'cat', view: 'head' };
  if (!profile) {
    await assertLocalDestination(appearancePath, localRoot);
    try {
      const preference = JSON.parse(await readFile(appearancePath, 'utf8'));
      if (!validAppearancePreference(preference) || preference.schemaVersion !== 1 ||
          Object.keys(preference).some(key => key !== 'schemaVersion' && !APPEARANCE_PREFERENCE_FIELDS.includes(key)))
        throw new Error('Invalid saved appearance preference.');
      const { schemaVersion, ...savedAppearance } = preference;
      appearancePreference = savedAppearance;
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  const namesPath = join(config.evidenceRoot, 'name-preference.json');
  let names = profile ? profileStatus(profile).names : { userName: '', companionName: '' };
  if (!profile) {
    await assertLocalDestination(namesPath, localRoot);
    try {
      const preference = JSON.parse(await readFile(namesPath, 'utf8'));
      if (!object(preference) || preference.schemaVersion !== 1 || Object.keys(preference).some(key => !['schemaVersion', 'userName', 'companionName'].includes(key)) ||
          !validName(preference.userName) || !validName(preference.companionName)) throw new Error('Invalid saved name preference.');
      names = { userName: preference.userName.trim(), companionName: preference.companionName.trim() };
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  const conversationPath = join(config.evidenceRoot, 'conversation-preference.json');
  let conversation = { wakeMode: 'off', language: 'auto' };
  const wake = createWakeGate({ now });
  const initialRecovery = await inspectRetained(config);
  let blocked = initialRecovery.required;
  const verification = config.verificationGrant ? { grantId: config.verificationGrant, spent: initiallySpent, returnListeningChecked: false, completed: false } : null;
  const verificationState = () => verification ? { verification } : {};
  state = { phase: initiallySpent ? 'off' : blocked ? 'error' : 'off', mode: false, sessionId: null, operationId: null,
    binding: { threadId: config.threadId, expectedModel: config.expectedModel }, sendEnabled: config.enableSend,
    savedAvailable: Boolean(config.savedAttempt), audioReady: false, ...verificationState(),
    speech: { engine: systemSpeechEngine, voiceId: null, voices: [] },
    voiceSetups: { kokoro: unavailableSetup, kitten: unavailableSetup }, captureSupport: getCaptureStatus(),
    appearance: appearanceStatus(appearancePreference), names, conversationPreferences: { ...conversation, followUpMs: FOLLOW_UP_MS }, loyal: unavailableLoyal, recovery: initialRecovery, setup: unavailableSetup,
    ...(initiallySpent ? { error: 'The one-exchange verification grant is spent. Voice mode stays off; no capture or retry is permitted.' } :
      blocked ? { error: retainedExplanation(initialRecovery) } : {}) };
  let current = null, startup = null, captureRequest = null, pendingRecoveryStart = null, closed = false, closing = null, starting = false, leaseUntil = 0, leaseTimer = null, epoch = 0;
  let writes = Promise.resolve(), archivingReservation = null, paused = null;
  async function readVoicePreference(file, validate) {
    const inherited = join(localRoot, 'handsfree', 'runtime', basename(file));
    for (const path of profileStore && inherited !== file ? [file, inherited] : [file]) {
      try {
        await assertLocalDestination(path, localRoot);
        return validate(JSON.parse(await readFile(path, 'utf8')));
      } catch (error) {
        // A secondary chat only borrows a valid legacy preference. A broken
        // preference saved for this chat stays authoritative and fails closed.
        if (path === file && error.code !== 'ENOENT') throw error;
      }
    }
    return null;
  }
  const validSystemVoiceId = id => /^(windows|macos):[a-f0-9]{24}$/.test(id);
  async function loadReadReplies() {
    try {
      const explicit = await readVoicePreference(readRepliesPath, preference => {
        if (!object(preference) || preference.schemaVersion !== 1 || typeof preference.readRepliesAloud !== 'boolean' ||
            Object.keys(preference).some(key => !['schemaVersion', 'readRepliesAloud'].includes(key))) throw new Error('Invalid read replies preference.');
        return preference.readRepliesAloud;
      });
      if (explicit !== null) return explicit;
      const legacy = await readVoicePreference(preferencePath, preference => object(preference) && preference.schemaVersion === 1 &&
        Object.keys(preference).every(key => ['schemaVersion', 'voiceId'].includes(key)) && typeof preference.voiceId === 'string' &&
        (validSystemVoiceId(preference.voiceId) || [...KOKORO_VOICES, ...KITTEN_VOICES].some(voice => voice.id === preference.voiceId)));
      return legacy === true;
    } catch { return false; }
  }
  const initializeVoice = () => voiceInitialization ??= (async () => {
    try {
      for (const path of [config.whisperManifest, config.loyalManifest].filter(Boolean)) await assertLocalDestination(path, localRoot);
      const savedConversation = await readVoicePreference(conversationPath, preference => {
        if (!object(preference) || preference.schemaVersion !== 1 || Object.keys(preference).some(key => !['schemaVersion', 'wakeMode', 'language'].includes(key)))
          throw new Error('Invalid saved conversation preference.');
        return conversationPreferences({ wakeMode: preference.wakeMode, language: preference.language });
      });
      const selectedLoyal = config.loyalManifest ? await (dependencies.createLoyal ?? createLoyal)({ projectRoot: config.projectRoot, manifestPath: config.loyalManifest }) : null;
      const initialLoyal = selectedLoyal ? await selectedLoyal.status() : unavailableLoyal;
      if (closed) return;
      loyal = selectedLoyal;
      // Only an explicit speaker-filter change can revoke a loaded requirement.
      loyalRequired = initialLoyal.enabled === true;
      conversation = savedConversation ?? conversation;
      state.conversationPreferences = { ...conversation, followUpMs: FOLLOW_UP_MS };
      state.loyal = initialLoyal;
      inputReady = true;
    } catch (error) {
      if (!profileStore) throw error;
    }
  })();
  const initializeSpeech = () => speechInitialization ??= (async () => {
    let selectedSetup, selectedEngines;
    try {
      for (const path of [config.kokoroManifest, config.kittenManifest].filter(Boolean))
        await assertLocalDestination(path, localRoot);
      selectedSetup = await (dependencies.createVoiceSetup ?? createVoiceSetup)(config, dependencies.voiceSetup ?? {});
      const initialSetup = await selectedSetup.status();
      selectedEngines = await (dependencies.createSpeechEngines ?? createSpeechEngines)(config, {
        ...dependencies.speechEngines, kokoroAvailable: () => Boolean(config.kokoroManifest && (engines ? state.setup : initialSetup).ready),
        renderKokoro: (text, prefix, voiceId, options) => speak(text, prefix, voiceId, options),
      });
      const voices = selectedEngines.catalog();
      const savedVoice = await readVoicePreference(preferencePath, preference => {
        if (!object(preference) || preference.schemaVersion !== 1 || typeof preference.voiceId !== 'string' ||
            Object.keys(preference).some(key => !['schemaVersion', 'voiceId'].includes(key)))
          throw new Error('Invalid saved voice preference.');
        if (!voices.some(voice => voice.id === preference.voiceId) && !validSystemVoiceId(preference.voiceId))
          throw new Error('The saved voice is absent from the trusted catalogue.');
        return preference.voiceId;
      });
      const kittenSetup = await selectedEngines.kittenSetup.status();
      if (closed) throw new Error('Hands-free controller is closed.');
      selectedVoice = savedVoice ?? (config.kokoroManifest ? DEFAULT_KOKORO_VOICE : voices.find(voice => voice.engine === systemSpeechEngine && voice.available)?.id ?? null);
      setup = selectedSetup; engines = selectedEngines;
      state.setup = initialSetup;
      state.voiceSetups = { kokoro: initialSetup, kitten: kittenSetup };
      state.speech = { engine: voices.find(voice => voice.id === selectedVoice)?.engine ?? systemSpeechEngine, voiceId: selectedVoice, voices };
    } catch (error) {
      await Promise.allSettled([selectedEngines?.close(), selectedSetup?.close()]);
      state.setup = { ...unavailableSetup, message: 'Local Voice settings could not be loaded. Review the saved settings and reopen Companion.' };
      state.voiceSetups = { kokoro: state.setup, kitten: state.setup };
    }
  })();
  readRepliesAloud = await loadReadReplies();
  if (!profile || profile.voiceEnabled) {
    await initializeVoice();
    if (shouldReadReplies()) await initializeSpeech();
  }
  const setRendererResume = hint => {
    if (!hint && !rendererResume) return writes;
    rendererResume = hint;
    writes = writes.then(() => saveRendererResume(config, hint));
    return writes;
  };
  const inFlight = new Set();
  let liveSteer = null, livePin = null, liveAbort = null, liveStarting = false, liveLease = null, liveLeaseUntil = 0, liveProblem = null, liveEpoch = 0, liveStartEpoch = 0, liveControlId = null;
  const liveVoice = (dependencies.createLiveVoiceController ?? createLiveVoiceController)({
    ...dependencies.liveVoice,
    localRoot: microphoneRoot,
    delegate: async ({ request, signal }) => {
      if (profileStore) await refreshProfile();
      const adapter = liveSteer, pin = livePin, abort = liveAbort;
      if (profile && !profile.voiceEnabled || !adapter || !pin || !abort || abort.signal.aborted || !liveVoice.snapshot().active) return { status: 'failed', confirmed: false };
      // The live service receives only a fixed receipt. Codex reply contents and
      // transcript history never cross this delegation boundary.
      const result = await adapter.steer({ pin, text: request, signal: signal ? AbortSignal.any([signal, abort.signal]) : abort.signal });
      return { status: result.status === 'accepted' ? 'accepted' : 'failed', confirmed: result.confirmed === true };
    },
  });
  const liveSnapshot = () => { const value = liveVoice.snapshot(), pending = liveStarting && liveStartEpoch === liveEpoch; return { ...value, sessionId: liveControlId, active: pending || value.active,
    phase: pending && value.phase === 'off' ? 'connecting' : value.phase, experiment: true,
    ...(liveProblem ? { error: liveProblem } : {}), ...(livePin ? { turnId: livePin.turnId } : {}) }; };
  const stopLive = async (invalidate = true) => {
    if (invalidate) liveEpoch++;
    if (liveLease !== null) clearTimer(liveLease);
    liveLease = null; liveLeaseUntil = 0; liveAbort?.abort(); livePin = null;
    const adapter = liveSteer; liveSteer = null;
    adapter?.close();
    try {
      await liveVoice.stop();
      if (liveVoice.snapshot().error?.code === 'LIVE_DEVICE_CLOSE') captureClosureFailed = true;
    } catch (error) { captureClosureFailed = true; throw error; }
  };
  const renewLive = () => {
    if (liveLease !== null) clearTimer(liveLease);
    liveLeaseUntil = now() + HANDSFREE_LEASE_MS;
    liveLease = setTimer(() => { void stopLive().catch(() => {}); }, HANDSFREE_LEASE_MS);
    liveLease?.unref?.();
  };
  let helperActivity = null;
  try { helperActivity = (dependencies.createSubagentActivity ?? createSubagentActivity)(config, { now }); } catch {}
  const unavailableActivity = () => ({ helpers: [], helpersAvailable: false, conversationAvailable: false, activityHealth: 'unavailable' });
  const helperSnapshot = () => {
    try { return withoutCachedPendingQuestion(helperActivity?.snapshot()) ?? unavailableActivity(); }
    catch { return unavailableActivity(); }
  };
  const snapshot = () => structuredClone({ ...state, readRepliesAloud: shouldReadReplies(), ...(profile ? { profile: profileStatus(profile) } : {}), ...(macSingleRecording ? { singleRecording: true } : {}), ...(rendererResume ? { rendererResume } : {}), liveVoice: liveSnapshot(), ...(paused ? { paused: { token: paused.token, ready: paused.ready,
    closing: !paused.ready && !paused.failed, reason: paused.reason } } : {}), wake: wake.snapshot(), ...helperSnapshot() });
  const refreshHelpers = async (verifyPending = false) => {
    try { return await helperActivity?.refresh({ verifyPending }) ?? helperSnapshot(); }
    catch { return unavailableActivity(); }
  };
  await refreshHelpers();
  const refreshLocalStatus = async () => {
    const inspectedEpoch = epoch, inspectedCurrent = current;
    if (!profile || profile.voiceEnabled) await refreshLoyal();
    if (engines && (!profile || profile.voiceEnabled)) {
      // Refresh only services that have already been initialized for output.
      const [localSetup, kittenSetup] = await Promise.all([setup.status(), engines.kittenSetup.status()]);
      if (inspectedEpoch !== epoch || inspectedCurrent !== current) return;
      state.setup = localSetup;
      state.voiceSetups = { kokoro: localSetup, kitten: kittenSetup };
      state.speech.voices = engines.catalog();
    }
    // Our live reservation is expected. Only retained or uncertain reservations
    // need a recovery decision; status must never advance an exchange.
    if (!starting && !state.mode && (!current?.locked || current.dispatchUncertain)) {
      const recovery = await inspectRetained(config);
      if (inspectedEpoch !== epoch || inspectedCurrent !== current || starting || state.mode) return;
      const eligibilityChanged = state.recovery.eligible !== recovery.eligible;
      const retainedError = blocked && state.error === retainedExplanation(state.recovery);
      state.recovery = recovery; blocked = recovery.required;
      if (blocked && !state.mode) {
        state.phase = verification?.spent ? 'off' : 'error';
        if (!state.error || (eligibilityChanged && !verification?.spent)) state.error = retainedExplanation(recovery);
      } else if (retainedError && !current?.locked && !verification?.spent) {
        if (state.phase === 'error') state.phase = 'off';
        delete state.error;
      }
    }
  };
  const active = operation => !closed && !paused && current === operation && !operation.cancelled;
  const live = operation => active(operation) && now() < leaseUntil;
  const armExpired = operation => Number.isFinite(operation.armDeadline) && now() >= operation.armDeadline;
  const refreshLoyal = async () => {
    if (!loyal) return state.loyal;
    const lastCheck = state.loyal.lastCheck;
    state.loyal = { ...await loyal.status(), ...(lastCheck ? { lastCheck } : {}) };
    return state.loyal;
  };
  const checkMetadata = result => {
    if (!object(result) || !['owner', 'other', 'unsure'].includes(result.verdict) || !Number.isFinite(result.threshold)) throw new Error('Invalid local speaker-check result.');
    return { verdict: result.verdict, threshold: result.threshold,
      ...(typeof result.reason === 'string' ? { reason: result.reason } : {}),
      ...(Number.isFinite(result.score) ? { score: result.score } : {}),
      ...(Number.isFinite(result.voicedSec) ? { voicedSec: result.voicedSec } : {}) };
  };
  const readIdle = async operation => {
    try { const baseline = await idle(config); if (active(operation)) state.chatState = 'idle'; return baseline; }
    catch (error) { if (active(operation)) state.chatState = error.code === 'HANDSFREE_CHAT_BUSY' ? 'active' : 'unproved'; throw error; }
  };
  const persist = (operation, event, extra = {}) => {
    const record = { at: new Date().toISOString(), event, ...extra,
      state: { ...snapshot(), ownerPid: operation.ownerPid, dispatchReserved: operation.dispatchReserved } };
    writes = writes.then(async () => {
      await writeJson(join(operation.directory, `${event}-${randomUUID()}.json`), record);
      await replaceJson(currentPath, { sessionId: record.state.sessionId, operationId: operation.id, phase: record.state.phase,
        mode: record.state.mode, ownerPid: operation.ownerPid, dispatchReserved: record.state.dispatchReserved });
    });
    return writes;
  };
  const release = operation => {
    if (operation.releasePromise) return operation.releasePromise;
    if (!operation.locked || operation.dispatchUncertain) return Promise.resolve();
    // Off, playback completion and a worker's finally can converge here. Share the
    // complete ownership check/unlink so a late cleanup cannot remove a newer lock.
    operation.releasePromise = (async () => {
      const owner = JSON.parse(await readFile(lockPath, 'utf8'));
      if (owner.operationId !== operation.id || owner.threadId !== config.threadId || owner.ownerPid !== operation.ownerPid ||
          owner.sessionId !== operation.sessionId) throw new Error('Operation reservation ownership changed; preserving the lock.');
      await unlink(lockPath); operation.locked = false;
    })();
    return operation.releasePromise;
  };
  const acknowledgePrevious = async options => {
    const reservation = current?.cancelled && current.locked && current.dispatchUncertain ? current : null;
    archivingReservation = reservation;
    try { return await acknowledgeRetained(config, options); }
    finally { if (archivingReservation === reservation) archivingReservation = null; }
  };
  let captureClosureFailed = false;
  const closeMonitor = async operation => {
    if (!operation) return;
    try { await operation.monitorOpening; }
    catch (error) { if (error.name === 'AbortError' && !operation.monitor) return; throw error; }
    try { await operation.monitor?.close(); }
    catch (error) { captureClosureFailed = true; throw error; }
  };
  const pause = (reason = 'panel-hidden') => {
    if (paused) {
      epoch++;
      const record = paused;
      record.token = randomUUID();
      if (!record.failed) record.reason = reason;
      if (paused.resuming) {
        const closing = record.closing, resuming = record.resumeWork;
        record.ready = false;
        record.closing = Promise.allSettled([closing, resuming]).then(() => {
          if (paused === record && !record.failed && !closed && state.mode) record.ready = true;
        });
      }
      return Promise.resolve(snapshot());
    }
    const operation = startup ?? pendingRecoveryStart?.operation ?? current;
    if (config.verificationGrant || operation?.source !== 'live' || (!state.mode && !startup)) return stop(undefined, reason);
    const record = { token: randomUUID(), reason, operation, ready: false, failed: false,
      phase: state.phase, fromMode: state.mode, recovery: Boolean(pendingRecoveryStart), resuming: false };
    paused = record; epoch++; wake.clear();
    pendingRecoveryStart = null;
    if (state.recovery?.waiting) state.recovery = { ...state.recovery, waiting: false };
    if (leaseTimer !== null) clearTimer(leaseTimer);
    leaseTimer = null; leaseUntil = 0;
    pausingSignals.add(operation.abort.signal); operation.cancelled = true; operation.abort.abort();
    operation.productionCancelled = true; operation.pipelineAbort?.abort();
    if (operation.playback && !operation.playback.terminal) operation.playback.terminal = 'paused';
    state.mode = true; state.phase = 'paused'; state.audioReady = false;
    state.sessionId = operation.sessionId; state.operationId = operation.id;
    delete state.playback; delete state.audio; delete state.partialText; delete state.inputLevel;
    record.closing = (async () => {
      await closeMonitor(operation);
      while (inFlight.size) await Promise.allSettled([...inFlight]);
      await operation.pipelinePromise;
      if (captureClosureFailed) throw new Error('Native worker closure could not be verified. Restart the companion before resuming.');
      if (paused !== record || closed || !state.mode) return;
      if (operation.directory && operation.locked) await persist(operation, 'visibility-paused', { reason, fromPhase: record.phase, fromMode: record.fromMode });
      if (paused === record && !record.failed && !closed && state.mode) record.ready = true;
    })().catch(error => {
      if (paused !== record || closed || !state.mode) return;
      record.ready = false; record.failed = true;
      state.error = 'Voice remains on and paused because worker closure or pause evidence could not be verified. Turn Voice Off before restarting the companion.';
    });
    return Promise.resolve(snapshot());
  };
  const stop = async (reason, stopOrigin = 'unknown') => {
    // Revoke the exact path synchronously even if a previous Live worker needs
    // time to close or reports a closure failure.
    const closingLive = stopLive().catch(() => { liveProblem = { code: 'LIVE_DEVICE_CLOSE',
      message: 'Native Live audio closure could not be confirmed. Restart the companion before another recording.' }; });
    paused = null;
    const fromPhase = state.phase, fromMode = state.mode;
    const releasedInput = stopOrigin === 'renderer-released' && fromMode && !config.verificationGrant &&
      RENDERER_RESUME_PHASES.includes(fromPhase) && current?.source === 'live' && !current.dispatchReserved &&
      current.id === state.operationId && current.sessionId === state.sessionId;
    const resumeWrite = releasedInput ? setRendererResume({ sessionId: state.sessionId, operationId: state.operationId, stopOrigin }) :
      stopOrigin === 'user-off' || fromMode ? setRendererResume(null) : null;
    wake.clear();
    captureRequest?.abort();
    epoch++;
    startup?.abort.abort();
    const waiting = pendingRecoveryStart;
    pendingRecoveryStart = null;
    if (waiting) {
      waiting.operation.cancelled = true; waiting.operation.abort.abort();
      state.sessionId = waiting.previousIds.sessionId; state.operationId = waiting.previousIds.operationId;
      delete state.recovery.waiting;
    }
    if (leaseTimer !== null) clearTimer(leaseTimer);
    leaseTimer = null; leaseUntil = 0;
    const operation = current;
    if (operation) { operation.cancelled = true; operation.abort.abort(); operation.audio = null; }
    if (operation?.playback) { operation.playback.terminal = 'stopped'; delete state.playback; }
    const retainedError = state.phase === 'error' ? state.error : undefined;
    state.mode = false; state.phase = retainedError || blocked ? 'error' : 'off'; state.audioReady = false;
    if (state.speechChunks) state.speechChunks.producing = false;
    delete state.partialText;
    delete state.audio;
    if (retainedError) state.error = retainedError;
    else if (blocked) state.error = retainedExplanation(state.recovery);
    else if (reason) state.error = reason; else delete state.error;
    await Promise.all([closeMonitor(operation), resumeWrite]);
    // An already-cancelled reservation is historical token evidence while its
    // archive is in flight. Off still revokes startup, but must not rewrite it.
    if (operation && operation !== archivingReservation && !waiting) {
      await persist(operation, 'stopped', { reason: reason ?? 'explicit-stop', stopOrigin, fromPhase, fromMode });
      if (!operation.busy) await release(operation);
    }
    await closingLive;
    return snapshot();
  };
  let readingProfile = Promise.resolve(), profileStop = Promise.resolve();
  const refreshProfile = () => {
    if (!profileStore || closed) return readingProfile;
    const read = readingProfile.then(async () => {
      if (closed) return;
      const latest = await profileStore.load(config.threadId);
      if (closed) return;
      const revoked = profile.voiceEnabled && (!latest.voiceEnabled || latest.voiceRevision !== profile.voiceRevision);
      if (state.names.companionName !== latest.names.companionName) wake.clear();
      profile = latest;
      const visible = profileStatus(profile);
      state.appearance = visible.appearance; state.names = visible.names;
      if (revoked) {
        // Image capture has its own lifetime and permissions.
        if (!captureRequest && (startup || state.mode || state.audioReady || liveStarting || liveVoice.snapshot().active ||
            current && !current.cancelled && (current.busy || current.locked))) {
          profileStop = stop('Voice was disabled in Companion settings.', 'user-off').catch(() => {});
        } else if (rendererResume) setRendererResume(null).catch(() => {});
        void Promise.allSettled([setup?.cancel(), engines?.kittenSetup.cancel()]);
      }
    });
    readingProfile = read.catch(() => {});
    return read;
  };
  const unwatchProfile = profileStore?.watch(() => { void refreshProfile().catch(() => {}); });
  const endRecoveryWait = async (message, stopOrigin) => {
    await stop(message, stopOrigin); state.error = message; return snapshot();
  };
  const renew = () => {
    leaseUntil = now() + HANDSFREE_LEASE_MS;
    if (leaseTimer !== null) clearTimer(leaseTimer);
    const armed = pendingRecoveryStart?.operation ?? current;
    const untilArmDeadline = state.phase === 'armed' && Number.isFinite(armed.armDeadline) ? Math.max(0, armed.armDeadline - now()) : Infinity;
    leaseTimer = setTimer(() => {
      if (!config.verificationGrant && state.mode && (startup ?? pendingRecoveryStart?.operation ?? current)?.source === 'live') {
        void pause('heartbeat-expired').catch(() => {});
      } else if (pendingRecoveryStart) {
        const deadlineExpired = armExpired(pendingRecoveryStart.operation);
        void endRecoveryWait(deadlineExpired ?
          'The wait for this chat to finish expired. Microphone stayed off.' : 'The panel heartbeat expired. Voice mode is off.',
          deadlineExpired ? undefined : 'heartbeat-expired').catch(() => {});
      } else if (state.phase === 'armed' && armExpired(current)) {
        const operation = current;
        void fail(operation, new HandsfreeFailure('The wait for this chat to finish expired. Microphone stayed off.'))
          .then(() => { if (!operation.busy) return release(operation); }).catch(() => {});
      } else if (!config.verificationGrant && current?.source === 'live' && state.mode)
        void pause('heartbeat-expired').catch(() => {});
      else void stop('The panel heartbeat expired. Voice mode is off; enable it explicitly to continue.', 'heartbeat-expired').catch(() => {});
    }, Math.min(HANDSFREE_LEASE_MS, untilArmDeadline));
    leaseTimer?.unref?.();
  };
  const requireLive = async operation => {
    if (profileStore) await refreshProfile();
    if (!active(operation)) return false;
    if (profile && !profile.voiceEnabled) return false;
    if (captureClosureFailed) throw new HandsfreeFailure('Local worker closure could not be verified. Restart the companion before further capture or sending.');
    if (now() >= leaseUntil) {
      if (!config.verificationGrant && operation.source === 'live' && state.mode) await pause('heartbeat-expired');
      else await stop('The panel heartbeat expired. Voice mode is off.', 'heartbeat-expired');
      return false;
    }
    return true;
  };
  const fail = async (operation, error) => {
    if (!active(operation)) return;
    if (operation.visibilityResume && state.mode && !config.verificationGrant) {
      await pause('resume-blocked');
      if (paused) { paused.failed = true; paused.ready = false; state.error = 'Voice remains on and paused because this reply or worker state could not be verified. No message was retried. Turn Voice Off to end the session.'; }
      return;
    }
    wake.clear();
    operation.cancelled = true; operation.abort.abort(); state.mode = false; state.phase = 'error'; state.audioReady = false;
    if (state.speechChunks) state.speechChunks.producing = false;
    delete state.playback;
    await closeMonitor(operation).catch(() => {});
    delete state.partialText;
    state.error = error instanceof HandsfreeFailure || ['MAC_CAPTURE_CONSENT_DECLINED', 'MAC_CAPTURE_CONSENT_TIMEOUT'].includes(error?.code) ? error.message : error?.diagnostics?.reasonCode === 'KITTEN_UNSUPPORTED_WORDS'
      ? 'Kitten cannot render every word unchanged. Choose another installed voice explicitly; exact text is retained.' : failureMessage;
    if (leaseTimer !== null) clearTimer(leaseTimer); leaseTimer = null;
    await writeJson(join(operation.directory, `exception-${randomUUID()}.json`), { name: error?.name ?? 'Error', message: String(error?.message ?? error), stack: error?.stack ?? null });
    await persist(operation, 'failed');
  };
  const schedule = (operation, work) => {
    operation.busy = true;
    const task = (async () => {
      try { await work(); } catch (error) { await fail(operation, error); }
      finally {
        operation.busy = false;
        if (!active(operation) || state.phase === 'error') await release(operation);
      }
    })();
    operation.scheduled = task;
    inFlight.add(task);
    task.catch(() => { if (active(operation)) { state.phase = 'error'; state.mode = false; state.error = failureMessage; } })
      .finally(() => inFlight.delete(task));
  };
  const retainWrittenReply = (operation, reason) => {
    operation.playbackComplete = true;
    operation.writtenReply = { operationId: operation.id, reason, ...(operation.playback ? { playbackId: operation.playback.id } : {}) };
  };
  const completeWrittenReply = async (operation, reason) => {
    if (!(await requireLive(operation))) return;
    retainWrittenReply(operation, reason);
    operation.audio = null; operation.lipSync = null;
    state.audioReady = false;
    delete state.playback; delete state.speechChunks; delete state.inputLevel;
    if (macSingleRecording) {
      if (leaseTimer !== null) clearTimer(leaseTimer);
      leaseTimer = null; leaseUntil = 0;
      operation.cancelled = true; operation.abort.abort();
      state.mode = false; state.phase = 'off';
      await persist(operation, 'written-reply-completed', { reason });
      await release(operation);
      return;
    }
    wake.completed(conversation);
    state.phase = 'reply-complete';
    await persist(operation, 'written-reply-completed', { reason });
  };
  const finish = async (operation, observation) => {
    if (!(await requireLive(operation))) return;
    await writeJson(join(operation.directory, `observation-${randomUUID()}.json`), observation);
    if (!(await requireLive(operation))) return;
    state.executionModel = observation.executionModel;
    if (observation.aborted && !observation.ambiguous && observation.executionModel?.status === 'match') operation.dispatchUncertain = false;
    if (observation.ambiguous || observation.aborted) throw new HandsfreeFailure('The exchange is ambiguous or aborted. Voice mode stopped; no speech or retry will occur.');
    if (!observation.completed) {
      if (operation.source === 'saved') throw new HandsfreeFailure('The saved exchange is not canonically complete. Speech is blocked.');
      state.phase = 'waiting'; await persist(operation, 'waiting'); return;
    }
    state.finalText = canonicalFinalText(observation);
    const canonical = { text: state.finalText, messages: observation.finalAnswerMessages };
    try { await writeJson(join(operation.directory, 'canonical-final.json'), canonical); }
    catch (error) {
      if (!operation.visibilityResume || error.code !== 'EEXIST' ||
          JSON.stringify(JSON.parse(await readFile(join(operation.directory, 'canonical-final.json'), 'utf8'))) !== JSON.stringify(canonical)) throw error;
    }
    if (!(await requireLive(operation))) return;
    if (observation.executionModel?.status !== 'match' || observation.executionModel.model !== config.expectedModel)
      throw new HandsfreeFailure('The completed reply has no matching execution-model proof. Exact text is retained.');
    operation.dispatchUncertain = false;
    operation.exactReply = canonical.text;
    operation.replyModel = observation.executionModel;
    if (operation.source !== 'saved' && !shouldReadReplies()) return completeWrittenReply(operation, 'written');
    await initializeSpeech();
    if (!(await requireLive(operation))) return;
    if (operation.source !== 'saved' && !shouldReadReplies()) return completeWrittenReply(operation, 'written');
    if (!engines?.catalog().some(voice => voice.id === selectedVoice && voice.available)) throw new HandsfreeFailure('Choose an available installed voice. Exact text is retained.');
    let exact;
    try { exact = finalText(observation); } catch { throw new HandsfreeFailure('The exact final text cannot roundtrip through UTF-8. Speech is blocked; original JSON is retained.'); }
    operation.voiceId = selectedVoice;
    prepareSpeech(operation);
    // Partition only the proven COMPLETED canonical reply. The whole partition
    // is checked before the first render; no draft delta is ever spoken.
    operation.chunks = (dependencies.planReplyChunks ?? planReplyChunks)(exact);
    if (!Array.isArray(operation.chunks) || !operation.chunks.length || operation.chunks.length > 256 ||
        operation.chunks.map(chunk => chunk.text).join('') !== exact || operation.chunks.some((chunk, index) =>
          chunk.index !== index || chunk.start !== (index ? operation.chunks[index - 1].end : 0) || chunk.end <= chunk.start ||
          exact.slice(chunk.start, chunk.end) !== chunk.text || hash(Buffer.from(chunk.text)) !== chunk.textSha256)) throw new Error('Invalid exact reply partition.');
    operation.chunkIndex = 0; operation.totalAudioBytes = 0;
    await produce(operation);
  };
  const produce = async operation => {
    if (operation.speechSuppressed) return;
    if (operation.source !== 'saved' && !shouldReadReplies()) return completeWrittenReply(operation, 'written');
    const exact = operation.chunks.map(chunk => chunk.text).join('');
    const productionStart = operation.chunkIndex;
    if (exact !== state.finalText || state.executionModel?.status !== 'match' || state.executionModel.model !== config.expectedModel)
      throw new HandsfreeFailure('The retained exact reply and model could not be verified.');
    operation.producing = true; operation.productionCancelled = false;
    operation.pipelineAbort = new AbortController();
    const cancelPipeline = () => { operation.productionCancelled = true; operation.pipelineAbort.abort(); };
    operation.abort.signal.addEventListener('abort', cancelPipeline, { once: true });
    const publishChunks = () => {
      if (!active(operation) || operation.speechSuppressed) return;
      const ready = operation.chunks.filter(chunk => chunk.audio).length;
      state.speechChunks = { count: operation.chunks.length, ready, producing: operation.producing, index: operation.chunkIndex };
    };
    operation.publishChunks = publishChunks;
    state.phase = 'synthesizing'; publishChunks();
    if (!operation.resumeSuffix) await writeJson(join(operation.directory, 'speech-chunks.json'), { schemaVersion: 1, textSha256: hash(Buffer.from(exact)), voiceId: operation.voiceId, chunks: operation.chunks });
    await persist(operation, operation.resumeSuffix ? 'synthesis-resumed' : 'synthesis-reserved', { speechEngine: state.speech.engine, voiceId: operation.voiceId });
    const renderChunk = async chunk => {
      if (!live(operation) || operation.productionCancelled || chunk.audio) return;
      const prefix = join(operation.directory, (operation.chunks.length === 1 ? 'speech' : `speech-${chunk.index}`) + (operation.resumeSuffix ?? ''));
      await engines.render(chunk.text, prefix, operation.voiceId, { signal: operation.pipelineAbort.signal });
      if (!live(operation) || operation.productionCancelled) return;
      const audioPath = `${prefix}.wav`, size = (await stat(audioPath)).size;
      if (size <= 44 || size > MAX_HANDSFREE_AUDIO_BYTES || operation.totalAudioBytes + size > MAX_HANDSFREE_AUDIO_BYTES) throw new HandsfreeFailure('The complete reply exceeds the native 16 MiB audio limit. Remaining speech is stopped; nothing was truncated.');
      const audio = await readFile(audioPath);
      if (!live(operation) || operation.productionCancelled) return;
      if (audio.length !== size || audio.toString('ascii', 0, 4) !== 'RIFF' || audio.toString('ascii', 8, 12) !== 'WAVE') throw new Error('Invalid synthesized WAV.');
      const lipSync = await analyze(audio);
      if (!live(operation) || operation.productionCancelled) return;
      if (!object(lipSync) || lipSync.source !== 'headaudio' || !/^[a-f0-9]{64}$/.test(lipSync.modelSha256 ?? '') ||
          !Number.isFinite(lipSync.sampleRate) || lipSync.sampleRate <= 0 || !Number.isFinite(lipSync.durationMs) || lipSync.durationMs <= 0 || lipSync.durationMs > 180000 ||
          !Array.isArray(lipSync.frames) || !lipSync.frames.length || lipSync.frames.some((frame, index) =>
            !Number.isFinite(frame?.timeMs) || frame.timeMs < 0 || frame.timeMs > lipSync.durationMs || typeof frame.viseme !== 'string' ||
            !frame.viseme || (index > 0 && frame.timeMs < lipSync.frames[index - 1].timeMs))) throw new Error('Audio-derived lip-sync evidence is invalid.');
      await writeJson(`${prefix}.lip-sync.json`, lipSync);
      if (!live(operation) || operation.productionCancelled) return;
      operation.totalAudioBytes += audio.length;
      Object.assign(chunk, { audio, lipSync, audioSha256: hash(audio) });
      if (chunk.index === operation.chunkIndex) {
        operation.audio = audio; operation.lipSync = lipSync; state.audioReady = true;
        if (state.phase === 'synthesizing') state.phase = 'ready';
        else if (state.phase === 'buffering') state.phase = 'speaking';
      }
      publishChunks();
      await persist(operation, 'audio-ready', { chunkIndex: chunk.index, audioBytes: audio.length, audioSha256: chunk.audioSha256, textSha256: chunk.textSha256 });
    };
    const retained = operation.chunks[productionStart];
    if (retained.audio) { operation.audio = retained.audio; operation.lipSync = retained.lipSync; state.audioReady = true; state.phase = 'ready'; }
    try { await renderChunk(retained); }
    catch (error) {
      if (error.code === 'KOKORO_DRAIN_FAILED') captureClosureFailed = true;
      operation.producing = false; publishChunks();
      operation.abort.signal.removeEventListener('abort', cancelPipeline);
      if (!operation.productionCancelled || error.code === 'KOKORO_DRAIN_FAILED') throw error;
      return;
    }
    if (!live(operation) || operation.productionCancelled) {
      operation.producing = false; publishChunks(); operation.abort.signal.removeEventListener('abort', cancelPipeline);
      return;
    }
    const tail = (async () => {
      try { for (const chunk of operation.chunks.slice(productionStart + 1)) { if (operation.productionCancelled || !live(operation)) break; await renderChunk(chunk); } }
      catch (error) {
        if (error.code === 'KOKORO_DRAIN_FAILED') captureClosureFailed = true;
        if (active(operation) && (!operation.productionCancelled || error.code === 'KOKORO_DRAIN_FAILED')) { await fail(operation, error); await release(operation); }
      }
      finally { operation.producing = false; publishChunks(); operation.abort.signal.removeEventListener('abort', cancelPipeline); }
    })();
    operation.pipelinePromise = tail; inFlight.add(tail);
    tail.finally(() => inFlight.delete(tail)).catch(() => {});
  };
  const dispatchInput = async operation => {
    if (!(await requireLive(operation))) return;
    // Reject a different turn/input that arrived while the microphone or STT was active.
    const latest = await readIdle(operation);
    if (!(await requireLive(operation))) return;
    if (latest.bytes !== operation.baseline.bytes || latest.sha256 !== operation.baseline.sha256) throw new HandsfreeFailure('The chat changed while listening. Voice mode stopped without sending.');
    if (!config.enableSend || !state.mode) throw new Error('Sending is disabled.');
    operation.dispatchReserved = true; operation.dispatchUncertain = true; state.phase = 'sending';
    let dispatchFailed = false, dispatchCompleted = false;
    try {
    await persist(operation, 'dispatch-reserved');
    if (!(await requireLive(operation))) return;
    // Cancellation is checked at the actual low-level queue boundary as well: sendText
    // validates files/binding asynchronously before invoking its run callback.
    const run = async (...args) => {
      operation.queueCallbackReached = true;
      if (!live(operation) || !state.mode) throw new Error('Dispatch cancelled before queue invocation.');
      const boundary = await readIdle(operation);
      if (boundary.bytes !== operation.baseline.bytes || boundary.sha256 !== operation.baseline.sha256) throw new Error('The chat changed before queue invocation.');
      if (!live(operation) || !state.mode) throw new Error('Dispatch cancelled before queue invocation.');
      if (config.verificationGrant) {
        try {
          await writeJson(verificationGrantPath(config), { schemaVersion: 1, verificationGrant: config.verificationGrant,
            threadId: config.threadId, transcript: config.transcript, expectedModel: config.expectedModel, projectRoot: config.projectRoot,
            operationId: operation.id, sessionId: state.sessionId, spentAt: new Date().toISOString() });
        } catch (error) {
          // An exclusive file that was created but failed to flush is still spent.
          // Preserve it and never interpret an evidence failure as a retry grant.
          try { await stat(verificationGrantPath(config)); verification.spent = true; }
          catch (readError) { if (readError.code !== 'ENOENT') throw readError; }
          throw error;
        }
        verification.spent = true;
        if (!live(operation) || !state.mode) throw new Error('Dispatch cancelled after permanently spending the verification grant.');
      }
      // A durable positive boundary survives a crash. Its creation is deliberately
      // conservative: failed/aborted invocation after this point stays reserved.
      let pending;
      const invoke = async () => {
        if (!live(operation) || !state.mode) throw new Error('Dispatch cancelled before queue invocation.');
        operation.queueBoundaryReserved = true;
        await writeJson(join(operation.directory, 'queue-invocation.json'), { schemaVersion: 1, kind: 'queue-invocation-boundary',
          threadId: config.threadId, transcript: config.transcript, expectedModel: config.expectedModel,
          operationId: operation.id, sessionId: state.sessionId, reservedAt: new Date().toISOString() });
        if (!live(operation) || !state.mode) throw new Error('Dispatch cancelled after queue boundary reservation.');
        operation.queueInvoked = true;
        pending = Promise.resolve(queue(...args));
        pending.catch(() => {});
      };
      try {
        if (profileStore) await profileStore.withVoice(operation.voiceRevision, invoke);
        else await invoke();
      } catch (error) {
        await refreshProfile();
        throw error;
      }
      const outcome = await pending;
      // Raw CLI diagnostics stay exclusively in ignored local operation evidence.
      // A write failure cannot refund the grant or cause another invocation.
      await writeNew(join(operation.directory, 'queue.stdout.txt'), outcome?.stdout ?? '');
      await writeNew(join(operation.directory, 'queue.stderr.txt'), outcome?.stderr ?? '');
      return outcome;
    };
    const observation = await dispatch(config.evidenceRoot, { thread: config.threadId, codex: config.codex,
      transcript: config.transcript, expectedModel: config.expectedModel,
      input: join(operation.directory, 'input.txt'), waitSeconds: 0 }, run);
    dispatchCompleted = true;
    if (!UUID.test(observation?.attemptId ?? '')) throw new Error('Dispatch returned no immutable attempt identity.');
    operation.attemptId = observation.attemptId;
    if (operation.queueCallbackReached && !operation.queueBoundaryReserved && !operation.queueInvoked && !operation.cancelled) {
      throw new HandsfreeFailure('The send could not start safely. Voice is off. Turn it on again when this chat is idle.');
    }
    if (!(await requireLive(operation))) {
      await observeStopped(operation, observation);
      return;
    }
    await finish(operation, observation);
    } catch (error) { dispatchFailed = true; throw error; }
    finally {
      // Only this still-running process can prove its callback never reached the
      // invocation boundary. A flushed own head needs a durable witness and later
      // guarded acknowledgement; a head-unwritten preflight can release its slot.
      if (!operation.queueBoundaryReserved && !operation.queueInvoked && operation.dispatchUncertain &&
          (operation.queueCallbackReached || operation.cancelled || (dispatchFailed && !dispatchCompleted))) {
        const result = await recordNotInvoked(config, { operationId: operation.id, sessionId: state.sessionId });
        if (result.recorded) operation.attemptId = result.attemptId;
        else {
          operation.dispatchUncertain = false;
          await persist(operation, 'dispatch-not-invoked', { proof: 'same-process-callback-boundary-not-reached' });
          await release(operation);
        }
      }
    }
  };
  const listen = async operation => {
    if (!(await requireLive(operation))) return;
    if (macSingleRecording && !operation.macRecordingRequested) throw new HandsfreeFailure('Start a new recording from Companion to confirm microphone access.');
    operation.macRecordingRequested = false;
    const localLoyal = operation.source === 'loyal-enroll' || operation.source === 'loyal-check';
    let stream = null;
    const prepareInput = async () => {
      state.phase = 'preparing-input'; await persist(operation, 'preparing-input');
      if (!(await requireLive(operation))) return false;
      stream = await streaming().start({ signal: operation.abort.signal, outputPrefix: join(operation.directory, 'transcription'), localRoot, language: operation.language,
        onPartial: text => { if (live(operation)) { if (text) state.partialText = text; else delete state.partialText; } } });
      return requireLive(operation);
    };
    try {
    if (operation.loyalRequired) {
      const status = await refreshLoyal();
      if (!(await requireLive(operation))) return;
      if (!status.available || !status.enabled || !status.enrolled || status.stale || status.error) throw new HandsfreeFailure('Your local voice profile is unavailable or changed. Voice mode is off; nothing was sent.');
    }
    delete state.inputLevel;
    // Load and open the native ASR session before the microphone can produce PCM.
    // Loyal speech remains entirely buffered until its owner check succeeds.
    if (config.streamingSpeech && !localLoyal && !operation.loyalRequired && !(await prepareInput())) return;
    const waitForCapture = operation.source === 'live' && !config.verificationGrant;
    const capturePhase = localLoyal ? operation.source === 'loyal-enroll' ? 'enrolling' : 'checking' : waitForCapture ? 'preparing-input' : 'listening';
    state.phase = capturePhase; await persist(operation, localLoyal ? 'loyal-capture-started' : capturePhase);
    if (!(await requireLive(operation))) return;
    if (operation.source === 'live' && config.verificationGrant) await assertUnusedGrant();
    if (!(await requireLive(operation))) return;
    const captureBegan = now();
    let capturing = true, readinessWrite;
    const captureReady = () => {
      if (!waitForCapture || !capturing || !live(operation) || state.phase !== 'preparing-input') return;
      state.phase = 'listening'; readinessWrite = persist(operation, 'listening');
      readinessWrite.catch(() => {});
    };
    let recording;
    try { recording = await capture({ signal: operation.abort.signal, evidenceDirectory: operation.directory, localRoot, microphoneRoot,
      ...(localLoyal ? { silenceMs: 1500 } : {}),
      ...(waitForCapture ? { onReady: captureReady } : {}),
      ...(stream ? { onPcm: pcm => {
        if (!live(operation)) throw new Error('The live speech operation expired.');
        stream.appendPcm(pcm);
        if (Buffer.isBuffer(pcm) && pcm.length === 640) captureReady();
      } } : {}),
      onLevel: value => { if (live(operation) && (state.phase === capturePhase || waitForCapture && state.phase === 'listening') && Number.isFinite(value)) state.inputLevel = Math.max(0, Math.min(1, value)); } });
    } finally { capturing = false; }
    await readinessWrite;
    if (!(await requireLive(operation))) return;
    delete state.inputLevel;
    if (recording?.sampleRate !== 16000 || recording.endReason !== 'silence' || !Number.isFinite(recording.durationMs) || recording.durationMs <= 0) throw new Error('Capture did not end at verified silence.');
    const utteranceAt = Math.max(captureBegan, now() - recording.durationMs);
    validateWav(recording.wav);
    // Explicit teaching/checking keeps PCM in memory; only our embedding worker owns a temporary WAV.
    if (localLoyal) {
      try {
        if (operation.source === 'loyal-enroll') await loyal.enrol(recording.wav, { add: operation.add, signal: operation.abort.signal });
        else {
          const result = await loyal.check(recording.wav, { signal: operation.abort.signal });
          if (!(await requireLive(operation))) return;
          state.loyal.lastCheck = checkMetadata(result);
        }
        if (!(await requireLive(operation))) return;
        await refreshLoyal();
        if (!(await requireLive(operation))) return;
        state.phase = 'ready'; await persist(operation, operation.source === 'loyal-enroll' ? 'loyal-enrolled' : 'loyal-checked');
      } catch (error) {
        if (!(await requireLive(operation))) return;
        await refreshLoyal();
        if (!(await requireLive(operation))) return;
        throw new HandsfreeFailure(operation.source === 'loyal-enroll'
          ? 'Your voice was not taught. Read at least eight seconds of clear speech, then try explicitly again.'
          : 'The local voice check could not be verified. Voice mode stays off; try explicitly again.');
      }
      return;
    }
    const audioPath = join(operation.directory, 'capture.wav'); await writeNew(audioPath, recording.wav);
    if (!(await requireLive(operation))) return;
    if (operation.loyalRequired) {
      state.phase = 'checking'; await persist(operation, 'loyal-checking');
      if (!(await requireLive(operation))) return;
      const result = checkMetadata(await loyal.check(recording.wav, { signal: operation.abort.signal }));
      if (!(await requireLive(operation))) return;
      await refreshLoyal();
      if (!(await requireLive(operation))) return;
      state.loyal.lastCheck = result;
      if (!state.loyal.available || !state.loyal.enabled || !state.loyal.enrolled || state.loyal.stale || state.loyal.error) {
        throw new HandsfreeFailure('Your local voice profile is unavailable or changed. Voice mode is off; nothing was sent.');
      }
      if (result.verdict !== 'owner') {
        if (result.verdict !== 'other' && result.reason !== 'too-short') throw new HandsfreeFailure('The speaker could not be verified. Voice mode is off; nothing was sent.');
        await persist(operation, 'loyal-speech-rejected', { check: result });
        if (!(await requireLive(operation))) return;
        if (config.verificationGrant) { await stop('This speaker was not accepted. The bounded voice check stopped without sending.', 'bounded-check'); return; }
        operation.pendingRejectAdvance = true;
        state.phase = 'preparing-input';
        return;
      }
      await persist(operation, 'loyal-owner-accepted', { check: result });
      if (!(await requireLive(operation))) return;
    }
    if (config.streamingSpeech && operation.loyalRequired) {
      if (!(await prepareInput())) return;
      await stream.appendWav(recording.wav);
      if (!(await requireLive(operation))) return;
    }
    state.phase = 'transcribing'; await persist(operation, 'transcribing');
    if (!(await requireLive(operation))) return;
    const result = stream ? await stream.finish() : await transcribeRecording(operation, audioPath, join(operation.directory, 'transcription'));
    if (!(await requireLive(operation))) return;
    delete state.partialText;
    if (typeof result?.text !== 'string') throw new Error('Transcription returned no exact text.');
    // Keep the raw transcript exactly; no trim, suffix, prompt composition, or UI edit.
    state.inputText = result.text;
    await writeJson(join(operation.directory, 'canonical-input.json'), { text: result.text });
    if (!(await requireLive(operation))) return;
    // Empty recognition is a local no-speech result. Validate every nonempty
    // result before classifying it so whitespace cannot bypass the size bound.
    if (result.text.length) validateText(result.text);
    if (/^\s*$/u.test(result.text) || /^\[(?:BLANK_AUDIO|NO_SPEECH)\]$/iu.test(result.text.trim())) {
      await persist(operation, 'no-speech-discarded');
      if (!(await requireLive(operation))) return;
      if (operation.source === 'live' && !config.verificationGrant && !macSingleRecording) {
        operation.pendingRejectAdvance = true; operation.pendingInputAdvance = 'no-speech'; state.phase = 'preparing-input'; return;
      }
      throw new HandsfreeFailure('Transcription contained only silence or a non-speech marker. Exact local evidence is retained; nothing was sent.');
    }
    await writeNew(join(operation.directory, 'input.txt'), result.text);
    if (!(await requireLive(operation))) return;
    if (operation.source === 'mic-test') { state.phase = 'ready'; await persist(operation, 'microphone-test-ready'); return; }
    const decision = wake.decide(result.text, conversation, state.names.companionName, utteranceAt);
    await persist(operation, decision.accepted ? 'wake-accepted' : 'wake-discarded', { reason: decision.reason });
    if (!(await requireLive(operation))) return;
    if (!decision.accepted) {
      if (config.verificationGrant) { await stop('The bounded wake check stopped without sending.', 'bounded-check'); return; }
      if (macSingleRecording) { await stop('The wake name did not match. Start a new recording to try again.'); return; }
      operation.pendingRejectAdvance = true; operation.pendingInputAdvance = 'wake-filtered'; state.phase = 'preparing-input'; return;
    }
    await dispatchInput(operation);
    } finally {
      await stream?.cancel();
      if (active(operation)) delete state.partialText;
    }
  };
  const saved = async operation => {
    const bytes = await readFile(config.savedAttempt), attempt = JSON.parse(bytes.toString('utf8'));
    if (!(await requireLive(operation))) return;
    if (attempt.schemaVersion !== 1 || !UUID.test(attempt.attemptId ?? '') || attempt.attempted !== true ||
        attempt.threadId !== config.threadId || attempt.transcript !== config.transcript || attempt.expectedModel !== config.expectedModel ||
        typeof attempt.inputText !== 'string' || !Number.isSafeInteger(attempt.baseline?.bytes) || attempt.baseline.bytes <= 0 ||
        !/^[a-f0-9]{64}$/.test(attempt.baseline.sha256 ?? '')) throw new Error('Saved exchange has a different or invalid immutable binding.');
    state.inputText = attempt.inputText;
    await writeJson(join(operation.directory, 'saved-source.json'), { path: config.savedAttempt, sha256: hash(bytes), attemptId: attempt.attemptId });
    if (!(await requireLive(operation))) return;
    await finish(operation, await inspectExchange(attempt));
  };
  const begin = async (source, options = {}) => {
    if (captureClosureFailed) throw new HandsfreeFailure('Microphone closure could not be verified. Restart the companion before another recording.');
    const retained = blocked || (current?.locked && current.dispatchUncertain);
    const stoppingWork = source === 'live' && current?.cancelled && !state.mode ? [...inFlight] : [];
    if (closed || starting || (inFlight.size && !stoppingWork.length) || (retained && (source !== 'live' || (current?.locked && !current.cancelled))) ||
        !['off', 'error', 'ready'].includes(state.phase) || state.mode || state.audioReady) throw new Error('Voice mode cannot start while another operation is active or its previous session is unverified.');
    if (source === 'live' && !config.enableSend) throw new Error('Voice mode is send-disabled in this development configuration.');
    if (source === 'live' && verification?.spent) throw new HandsfreeFailure('This one-exchange verification grant is already spent.');
    if (source === 'live' && macSingleRecording && config.verificationGrant) throw new HandsfreeFailure('This verification mode requires automatic microphone reopening and is unavailable on macOS.');
    if (source === 'saved' && !config.savedAttempt) throw new Error('No saved exchange is configured.');
    const localLoyal = source === 'loyal-enroll' || source === 'loyal-check';
    if (localLoyal && (!loyal || !state.loyal.available)) throw new Error('Local speaker recognition is unavailable.');
    starting = true;
    const clearingResume = setRendererResume(null);
    const beginning = ++epoch;
    const operation = { id: randomUUID(), sessionId: randomUUID(), ownerPid: process.pid, source, directory: null, cancelled: false, busy: false, add: options.add,
      voiceRevision: profile?.voiceRevision,
      loyalRequired: source === 'live' && loyalRequired, language: conversation.language, macRecordingRequested: macSingleRecording && source !== 'saved',
      abort: new AbortController(), dispatchReserved: false, dispatchUncertain: false, locked: false,
      ...(source === 'live' ? { armDeadline: config.verificationGrant ? now() + HANDSFREE_ARM_MS : null } : {}) };
    operation.directory = join(config.evidenceRoot, `operation-${operation.id}`);
    const advance = async () => {
    starting = true; startup = operation;
    try {
      await assertRetainedBinding();
      await clearingResume;
      if (pendingRecoveryStart?.operation === operation && (now() >= leaseUntil || armExpired(operation))) {
        return endRecoveryWait('The wait for this chat to finish expired. Microphone stayed off.');
      }
      if (stoppingWork.length) {
        let timer, onAbort;
        const settled = await new Promise(resolveWait => {
          onAbort = () => resolveWait(false);
          operation.abort.signal.addEventListener('abort', onAbort, { once: true });
          timer = setTimeout(() => resolveWait(false), HANDSFREE_LEASE_MS + 1000);
          Promise.allSettled(stoppingWork).then(() => resolveWait(true));
        }).finally(() => { clearTimeout(timer); operation.abort.signal.removeEventListener('abort', onAbort); });
        if (closed || beginning !== epoch) return snapshot();
        if (!settled) {
          state.mode = false; state.phase = 'off'; state.error = 'The previous recording is still closing. Voice stays off. Turn it on again after the recording has closed.';
          throw new HandsfreeFailure(state.error);
        }
      }
      if (captureClosureFailed) throw new HandsfreeFailure('Local worker closure could not be verified. Restart the companion before further capture or sending.');
      if (macSpeech && ['live', 'mic-test'].includes(source)) {
        const readiness = await inspectMacVoice(config.projectRoot, { language: conversation.language, signal: operation.abort.signal, inputOnly: true });
        if (closed || beginning !== epoch) return snapshot();
        if (!readiness.ready) throw new HandsfreeFailure(readiness.message);
      }
      if (source === 'saved') await assertLocalDestination(config.savedAttempt, localRoot);
      if (source === 'saved' || (source === 'live' && shouldReadReplies())) {
        await initializeSpeech();
        if (closed || beginning !== epoch) return snapshot();
        if (source === 'saved' || shouldReadReplies()) {
          if (!engines) throw new HandsfreeFailure(state.setup.message);
          const kokoroSetup = await setup.status(), kittenSetup = await engines.kittenSetup.status();
          if (closed || beginning !== epoch) return snapshot();
          if (source === 'saved' || shouldReadReplies()) {
            state.setup = kokoroSetup;
            if ([kokoroSetup, kittenSetup].some(item => item.state === 'installing')) throw new HandsfreeFailure('Wait for voice installation to finish or cancel it before starting.');
            const selected = engines.catalog().find(voice => voice.id === selectedVoice);
            if (!selected?.available) {
              const explanation = selected?.engine === 'kokoro' ? kokoroSetup.message : selected?.engine === 'kitten' ? kittenSetup.message : null;
              throw new HandsfreeFailure(explanation || 'Choose an available installed voice before starting.');
            }
            prepareSpeech(operation);
          }
        }
      }
      if (source === 'live') await assertUnusedGrant();
      if (source === 'live' && !pendingRecoveryStart && current?.cancelled && current.locked && current.dispatchUncertain && current.attemptId) {
        await observeStopped(current, await observe(config.evidenceRoot, config.threadId, 0, current.attemptId));
        if (closed || beginning !== epoch) return snapshot();
      }
      if (current?.locked) await release(current);
      if (closed || beginning !== epoch) return snapshot();
      if (source === 'live') {
        const recovery = await inspectRetained(config);
        if (closed || beginning !== epoch) return snapshot();
        const waitingRecovery = pendingRecoveryStart?.operation === operation;
        state.recovery = waitingRecovery ? { ...recovery, waiting: true } : recovery; blocked = recovery.required;
        if (blocked) {
          const message = 'This chat is still busy or its previous session could not be verified. Voice stays off. Refresh status when it has finished.';
          try {
            if (!recovery.eligible || !recovery.token) throw new HandsfreeFailure(message);
            // Voice On may settle only a proved ended reservation. The existing
            // archive/idle/token checks remain authoritative; no old input is sent.
            const acknowledged = await acknowledgePrevious({ token: recovery.token, inspectIdle: async () => {
              if (closed || beginning !== epoch) throw new HandsfreeFailure('Voice mode is off.');
              const proof = await idle(config);
              if (closed || beginning !== epoch) throw new HandsfreeFailure('Voice mode is off.');
              return proof;
            } });
            if (waitingRecovery) operation.recovered = acknowledged;
            else state.recovery = acknowledged;
            blocked = acknowledged.required;
            if (blocked) throw new HandsfreeFailure(message);
            if (current?.cancelled) { current.locked = false; current.dispatchUncertain = false; }
            if (!waitingRecovery) { state.mode = false; state.phase = 'off'; state.audioReady = false; }
            delete state.error;
          } catch (error) {
            if (closed || beginning !== epoch) return snapshot();
            if (!macSingleRecording && error.code === 'HANDSFREE_CHAT_BUSY' && recovery.eligible && !armExpired(operation)) {
              const newlyWaiting = !pendingRecoveryStart;
              if (!pendingRecoveryStart) pendingRecoveryStart = { operation, resume: advance, busy: false,
                previousIds: { sessionId: state.sessionId, operationId: state.operationId } };
              state = { ...state, phase: 'armed', mode: true, sessionId: operation.sessionId, operationId: operation.id,
                chatState: 'active', armDeadline: operation.armDeadline, audioReady: false,
                recovery: { ...recovery, waiting: true } };
              delete state.error;
              if (newlyWaiting) renew(); return snapshot();
            }
            if (pendingRecoveryStart?.operation === operation) return endRecoveryWait(message);
            state.mode = false; state.phase = 'off'; state.audioReady = false; state.error = message;
            throw new HandsfreeFailure(message);
          }
        }
        if (closed || beginning !== epoch) return snapshot();
      }
      if (pendingRecoveryStart?.operation === operation && (now() >= leaseUntil || armExpired(operation))) {
        return endRecoveryWait('The wait for this chat to finish expired. Microphone stayed off.');
      }
      // The exclusive persistent reservation survives a crash and blocks another process.
      await writeJson(lockPath, { operationId: operation.id, sessionId: operation.sessionId, ownerPid: operation.ownerPid,
        threadId: config.threadId, createdAt: new Date().toISOString() });
      operation.locked = true;
      await assertRetainedBinding();
      await mkdir(operation.directory);
      if (closed || beginning !== epoch) { await release(operation); return snapshot(); }
      current = operation;
      if (pendingRecoveryStart?.operation === operation) pendingRecoveryStart = null;
      if (operation.recovered) { state.recovery = operation.recovered; delete operation.recovered; }
      if (source !== 'live' && verification) {
        verification.completed = false; verification.returnListeningChecked = false;
      }
      const inputPhase = (source === 'live' && !config.verificationGrant) || (config.streamingSpeech && !operation.loyalRequired) ? 'preparing-input' : 'listening';
      state = { phase: source === 'saved' ? 'synthesizing' : localLoyal ? source === 'loyal-enroll' ? 'enrolling' : 'checking' : inputPhase, mode: source === 'live', sessionId: operation.sessionId, operationId: operation.id,
        binding: { threadId: config.threadId, expectedModel: config.expectedModel }, sendEnabled: config.enableSend,
        savedAvailable: Boolean(config.savedAttempt), audioReady: false, ...verificationState(), speech: state.speech, appearance: state.appearance, names: state.names, conversationPreferences: state.conversationPreferences, loyal: state.loyal, recovery: state.recovery, setup: state.setup, voiceSetups: state.voiceSetups, captureSupport: state.captureSupport,
        ...(localLoyal ? { sourceKind: 'loyal' } : {}) };
      renew(); await persist(operation, 'started', { source });
      if (!(await requireLive(operation))) return snapshot();
      if (source === 'live') {
        try { operation.baseline = await readIdle(operation); }
        catch (error) {
          if (error.code !== 'HANDSFREE_CHAT_BUSY') throw error;
          if (!(await requireLive(operation))) return snapshot();
          if (macSingleRecording) throw new HandsfreeFailure('Wait for this chat to finish, then start a new recording.');
          if (armExpired(operation)) throw new HandsfreeFailure('The wait for this chat to finish expired. Microphone stayed off.');
          state.phase = 'armed'; state.armDeadline = operation.armDeadline;
          renew();
          await persist(operation, 'armed', { armDeadline: operation.armDeadline });
          return snapshot();
        }
      }
      if (!(await requireLive(operation))) return snapshot();
      if (source === 'live' && armExpired(operation)) throw new HandsfreeFailure('The wait for this chat to finish expired. Microphone stayed off.');
      schedule(operation, () => source === 'saved' ? saved(operation) : listen(operation));
    } catch (error) {
      if (current === operation) { await fail(operation, error); await release(operation); }
      else { await release(operation); throw error; }
    } finally { starting = false; if (startup === operation && pendingRecoveryStart?.operation !== operation) startup = null; }
    return snapshot();
    };
    return advance();
  };
  const next = async (operation, accepted = null) => {
    if (!live(operation) || !state.mode || operation.busy) throw new Error('Voice mode is inactive or processing.');
    if (macSingleRecording) return stop('Start a new recording from Companion to speak again.');
    if (starting) throw new Error('A voice transition is active.');
    const inputAdvance = operation.pendingInputAdvance;
    if (inputAdvance && (accepted || config.verificationGrant || operation.source !== 'live' ||
        !['no-speech', 'wake-filtered'].includes(inputAdvance) || operation.dispatchReserved || operation.dispatchUncertain ||
        operation.queueBoundaryReserved || operation.queueInvoked)) throw new Error('Input advance could not be verified before dispatch.');
    starting = true;
    try {
    // Before releasing the current reservation, verify the whole chat is idle again.
    const baseline = await readIdle(operation);
    if (!(await requireLive(operation)) || !state.mode) return snapshot();
    await release(operation);
    if (!(await requireLive(operation)) || !state.mode) return snapshot();
    if (config.verificationGrant && (!verification.spent || !operation.queueInvoked)) throw new Error('No spent verification exchange belongs to this playback.');
    const upcoming = { id: randomUUID(), sessionId: state.sessionId, ownerPid: process.pid,
      source: config.verificationGrant ? 'verification-resume' : 'live', directory: null, cancelled: false, busy: false,
      loyalRequired: operation.loyalRequired, language: operation.language, voiceRevision: operation.voiceRevision,
      abort: new AbortController(), baseline, dispatchReserved: false, dispatchUncertain: false, locked: false };
    upcoming.directory = join(config.evidenceRoot, `operation-${upcoming.id}`);
    await writeJson(lockPath, { operationId: upcoming.id, sessionId: upcoming.sessionId, ownerPid: upcoming.ownerPid,
      threadId: config.threadId, createdAt: new Date().toISOString() });
    upcoming.locked = true;
    try { await assertRetainedBinding(); }
    catch (error) { await release(upcoming); throw error; }
    await mkdir(upcoming.directory);
    if (!(await requireLive(operation)) || !state.mode) { await release(upcoming); return snapshot(); }
    current = upcoming;
    const inputPhase = config.verificationGrant ? 'listening' : 'preparing-input';
    state = { ...(config.verificationGrant ? state : {}), phase: inputPhase, mode: true, sessionId: state.sessionId, operationId: upcoming.id,
      binding: state.binding, sendEnabled: config.enableSend, savedAvailable: Boolean(config.savedAttempt), audioReady: false, ...verificationState(), speech: state.speech, appearance: state.appearance, names: state.names, conversationPreferences: state.conversationPreferences, loyal: state.loyal, recovery: state.recovery, setup: state.setup, voiceSetups: state.voiceSetups, captureSupport: state.captureSupport };
    if (operation.writtenReply) Object.assign(state, { previousReply: operation.writtenReply, finalText: operation.exactReply, executionModel: operation.replyModel });
    if (inputAdvance) state.previousInput = { operationId: operation.id, reason: inputAdvance };
    if (!operation.writtenReply && operation.playback?.terminal) state.previousPlayback = { operationId: operation.id, playbackId: operation.playback.id,
      reason: operation.playback.terminal, ...(accepted ? { candidateId: accepted.candidateId } : {}) };
    delete state.inputLevel;
    await persist(upcoming, 'started', { source: upcoming.source, previousOperationId: operation.id });
    if (await requireLive(upcoming)) schedule(upcoming, async () => {
      if (!accepted) return config.verificationGrant ? checkReturnListening(upcoming) : listen(upcoming);
      // Transfer the already checked WAV and exact raw final once. Never recapture,
      // retranscribe, compose a prompt, or bypass the normal dispatch boundaries.
      await writeNew(join(upcoming.directory, 'capture.wav'), accepted.wav);
      if (!(await requireLive(upcoming))) return;
      state.inputText = accepted.text;
      await writeJson(join(upcoming.directory, 'canonical-input.json'), { text: accepted.text, candidateId: accepted.candidateId, previousOperationId: operation.id });
      await writeNew(join(upcoming.directory, 'input.txt'), accepted.text);
      if (await requireLive(upcoming)) await dispatchInput(upcoming);
    });
    return snapshot();
    } finally { starting = false; }
  };
  const resume = async args => {
    const record = paused;
    if (!record || !state.mode || args.pauseToken !== record.token || args.sessionId !== state.sessionId || args.operationId !== state.operationId)
      throw new Error('The paused session identity is stale.');
    if (!record.ready || record.failed || record.resuming) throw new Error('The paused workers are still closing or could not be verified.');
    record.resuming = true;
    const resumingEpoch = ++epoch, previous = record.operation;
    const validResume = () => !closed && paused === record && state.mode && epoch === resumingEpoch;
    let upcoming = null;
    try {
      await record.closing;
      if (!validResume()) return snapshot();
      if (captureClosureFailed || record.recovery) throw new Error('The previous work requires an explicit recovery decision.');
      const finishedPlayback = previous.playbackComplete || ['completed', 'interrupted'].includes(previous.playback?.terminal);
      const reply = !finishedPlayback && Array.isArray(previous.chunks) && previous.chunks.length > 0 && typeof state.finalText === 'string';
      const reserved = !finishedPlayback && (previous.dispatchReserved || previous.queueBoundaryReserved || previous.queueInvoked || previous.attemptId);
      if (macSingleRecording && !reply && !reserved) return stop('Start a new recording from Companion to speak again.');
      let observation = null, baseline = null, waitingForIdle = false;
      if (reserved && !reply) {
        if (!previous.attemptId) {
          const attempt = await loadExchangeAttempt(config.evidenceRoot, config.threadId);
          if (attempt.inputFile !== join(previous.directory, 'input.txt')) throw new Error('The retained attempt belongs to another operation.');
          previous.attemptId = attempt.attemptId;
        }
        if (!validResume()) return snapshot();
        observation = await observe(config.evidenceRoot, config.threadId, 0, previous.attemptId);
        if (!validResume()) return snapshot();
        if (observation.ambiguous || observation.aborted || (observation.completed && observation.executionModel?.status !== 'match'))
          throw new Error('The retained exchange is not safe to resume.');
      } else if (!reply) {
        try { baseline = await idle(config); }
        catch (error) { if (error.code !== 'HANDSFREE_CHAT_BUSY') throw error; waitingForIdle = true; }
        if (!validResume()) return snapshot();
        await release(previous);
      }
      if (!validResume()) return snapshot();
      if (reply || reserved) {
        upcoming = { ...previous, chunks: previous.chunks?.map(chunk => ({ ...chunk })), abort: new AbortController(),
          cancelled: false, busy: false, releasePromise: null, productionCancelled: false, producing: false,
          pipelineAbort: null, pipelinePromise: null, monitor: null, monitorOpening: null, playback: null,
          visibilityResume: true, resumeSuffix: `-resume-${randomUUID()}` };
      } else {
        upcoming = { id: randomUUID(), sessionId: previous.sessionId, ownerPid: process.pid, source: 'live',
          loyalRequired: previous.loyalRequired, language: previous.language, voiceRevision: previous.voiceRevision, directory: null, cancelled: false, busy: false,
          abort: new AbortController(), baseline, dispatchReserved: false, dispatchUncertain: false, locked: false,
          visibilityResume: true, armDeadline: null };
        upcoming.directory = join(config.evidenceRoot, `operation-${upcoming.id}`);
      }
      if (upcoming.locked) {
        const owner = JSON.parse(await readFile(lockPath, 'utf8'));
        if (owner.operationId !== upcoming.id || owner.sessionId !== upcoming.sessionId || owner.threadId !== config.threadId || owner.ownerPid !== process.pid)
          throw new Error('The retained operation reservation changed.');
      } else {
        await writeJson(lockPath, { operationId: upcoming.id, sessionId: upcoming.sessionId, ownerPid: process.pid,
          threadId: config.threadId, createdAt: new Date().toISOString() });
        upcoming.locked = true;
        if (upcoming.id === previous.id) previous.locked = true;
      }
      try { await assertRetainedBinding(); }
      catch (error) { if (!reply && !reserved) await release(upcoming); throw error; }
      if (!reply && !reserved) await mkdir(upcoming.directory);
      if (!validResume()) { if (!upcoming.dispatchUncertain) await release(upcoming); return snapshot(); }
      current = upcoming; paused = null;
      state.mode = true; state.phase = reply ? 'synthesizing' : reserved ? 'waiting' : waitingForIdle ? 'armed' : config.verificationGrant ? 'listening' : 'preparing-input';
      if (!reply && !reserved) {
        state.chatState = waitingForIdle ? 'active' : 'idle';
        if (waitingForIdle) state.armDeadline = upcoming.armDeadline;
        else delete state.armDeadline;
      }
      state.sessionId = upcoming.sessionId; state.operationId = upcoming.id; state.audioReady = false;
      delete state.error; delete state.playback; delete state.partialText; delete state.inputLevel; delete state.previousInput;
      if (!reply && !reserved) { delete state.inputText; delete state.finalText; delete state.executionModel; delete state.speechChunks; }
      if (previous.writtenReply) Object.assign(state, { previousReply: previous.writtenReply, finalText: previous.exactReply, executionModel: previous.replyModel });
      renew(); await persist(upcoming, 'visibility-resumed', { retainedAttempt: Boolean(reserved), chunkIndex: reply ? upcoming.chunkIndex : null });
      if (!(await requireLive(upcoming))) return snapshot();
      if (reply) schedule(upcoming, () => produce(upcoming));
      else if (reserved) schedule(upcoming, () => finish(upcoming, observation));
      else if (!waitingForIdle) schedule(upcoming, () => listen(upcoming));
      return snapshot();
    } catch {
      if (validResume()) {
        record.failed = true; record.ready = false; record.reason = 'resume-blocked';
        state.error = 'Voice remains on and paused because the retained work could not be verified. No message was retried or recovery acknowledged. Turn Voice Off to end the session.';
      } else if (upcoming && current === upcoming && active(upcoming)) await fail(upcoming, new Error('Resume could not be verified.'));
      return snapshot();
    } finally { record.resuming = false; }
  };
  const checkReturnListening = async operation => {
    if (!(await requireLive(operation))) return;
    await persist(operation, 'verification-return-listening-started');
    if (!(await requireLive(operation))) return;
    const proof = await capture({ signal: operation.abort.signal, evidenceDirectory: operation.directory, localRoot, microphoneRoot, readinessOnly: true });
    if (!(await requireLive(operation))) return;
    if (!object(proof) || proof.readinessVerified !== true || proof.deviceClosed !== true || proof.processExited !== true || proof.exitCode !== 0 ||
        proof.sampleRate !== 16000 || proof.endReason !== 'readiness-check' || Object.hasOwn(proof, 'wav')) throw new HandsfreeFailure('Return to listening could not be verified with confirmed microphone closure. The one-exchange grant remains spent.');
    await writeJson(join(operation.directory, 'verification-return-listening.json'), proof);
    if (!(await requireLive(operation))) return;
    if (leaseTimer !== null) clearTimer(leaseTimer);
    leaseTimer = null; leaseUntil = 0; operation.cancelled = true; operation.abort.abort();
    verification.returnListeningChecked = true; verification.completed = true;
    state.mode = false; state.phase = 'off'; state.audioReady = false;
    await persist(operation, 'verification-completed');
    await release(operation);
  };
  const inspectArmed = async operation => {
    if (!(await requireLive(operation))) return;
    if (armExpired(operation)) throw new HandsfreeFailure('The wait for this chat to finish expired. Microphone stayed off; enable a new attempt explicitly.');
    try { operation.baseline = await readIdle(operation); }
    catch (error) {
      if (error.code !== 'HANDSFREE_CHAT_BUSY') throw error;
      if (!(await requireLive(operation))) return;
      if (armExpired(operation)) throw new HandsfreeFailure('The wait for this chat to finish expired. Microphone stayed off.');
      // A long ordinary wait retains one positive busy observation without
      // growing beyond the bounded orphan-recovery evidence inventory.
      if (!operation.armedWaitingRecorded) {
        operation.armedWaitingRecorded = true;
        await persist(operation, 'armed-waiting');
      }
      return;
    }
    if (!(await requireLive(operation))) return;
    if (armExpired(operation)) throw new HandsfreeFailure('The wait for this chat to finish expired. Microphone stayed off.');
    delete state.armDeadline;
    await listen(operation);
  };
  const observeStopped = async (operation, observation) => {
    // Off never resumes sending or synthesis. A known canonical terminal result may
    // settle our own reservation while every uncertain or crash-left lock survives.
    await writeJson(join(operation.directory, `stopped-observation-${randomUUID()}.json`), observation);
    if (!observation.ambiguous && observation.executionModel?.status === 'match' &&
        (observation.aborted === true || (observation.completed === true && canonicalFinalText(observation) !== undefined))) {
      operation.dispatchUncertain = false;
      await release(operation);
    }
  };
  const publishPlayback = operation => {
    if (!active(operation)) return;
    const p = operation.playback;
    state.playback = { id: p.id, status: p.status, duck: p.duck, monitorReady: p.monitorReady === true,
      naturalEnded: p.naturalEnded === true, ...(p.candidateId ? { candidateId: p.candidateId } : {}) };
  };
  const finishPlayback = async (operation, reason, accepted = null) => {
    const p = operation.playback;
    if (!live(operation) || p.terminal) return snapshot();
    p.terminal = reason; // One terminal winner before any asynchronous teardown.
    if (reason === 'completed') operation.playbackComplete = true;
    if (reason === 'interrupted') { operation.productionCancelled = true; operation.pipelineAbort?.abort(); }
    await closeMonitor(operation);
    await operation.pipelinePromise;
    if (!(await requireLive(operation))) return snapshot();
    operation.audio = null; state.audioReady = false; delete state.playback;
    if (reason === 'completed') wake.completed(conversation);
    else wake.clear();
    await persist(operation, reason === 'interrupted' ? 'playback-interrupted' : 'playback-completed',
      { playbackId: p.id, ...(accepted ? { candidateId: accepted.candidateId } : {}) });
    if (!(await requireLive(operation))) return snapshot();
    if (!state.mode) {
      if (leaseTimer !== null) clearTimer(leaseTimer);
      leaseTimer = null; leaseUntil = 0; operation.cancelled = true; operation.abort.abort(); state.phase = 'off';
      await release(operation); return snapshot();
    }
    return next(operation, accepted);
  };
  const checkCandidate = async (operation, candidate) => {
    const p = operation.playback;
    const valid = () => live(operation) && state.mode && !p.terminal && candidate.candidateId === p.candidateId;
    if (!valid()) return;
    let accepted = false, reason = candidate.rejected ?? 'noise', text;
    if (!candidate.rejected) {
      if (candidate.sampleRate !== 16000 || candidate.endReason !== 'silence' || !Number.isFinite(candidate.durationMs) || candidate.durationMs <= 0) throw new Error('Invalid interruption recording.');
      validateWav(candidate.wav);
      const prefix = join(operation.directory, `interruption-${candidate.candidateId}`), audioPath = `${prefix}.wav`;
      await writeNew(audioPath, candidate.wav);
      if (!valid()) return;
      let owner = true;
      if (operation.loyalRequired) {
        const profile = await refreshLoyal();
        if (!valid()) return;
        if (!profile.available || !profile.enabled || !profile.enrolled || profile.stale || profile.error) throw new HandsfreeFailure('Your local voice profile is unavailable or changed. Voice mode is off; nothing was sent.');
        const result = checkMetadata(await loyal.check(candidate.wav, { signal: operation.abort.signal }));
        if (!valid()) return;
        const checked = await refreshLoyal();
        if (!valid()) return;
        if (!checked.available || !checked.enabled || !checked.enrolled || checked.stale || checked.error) throw new HandsfreeFailure('Your local voice profile is unavailable or changed. Voice mode is off; nothing was sent.');
        state.loyal.lastCheck = result; owner = result.verdict === 'owner'; reason = 'speaker-rejected';
        await persist(operation, 'interruption-speaker-checked', { candidateId: candidate.candidateId, check: result });
      }
      // Speaker ownership precedes all ASR, including opening a streaming worker.
      if (owner && valid()) {
        let stream;
        try {
          let result;
          if (config.streamingSpeech) {
            stream = await streaming().start({ signal: operation.abort.signal, outputPrefix: prefix, localRoot, language: operation.language, onPartial() {} });
            if (!valid()) return;
            await stream.appendWav(candidate.wav);
            if (!valid()) return;
            result = await stream.finish();
          } else result = await transcribeRecording(operation, audioPath, prefix);
          if (!valid()) return;
          if (typeof result?.text !== 'string') throw new Error('Interruption transcription returned no raw final.');
          text = result.text;
          await writeJson(`${prefix}.canonical-input.json`, { text, candidateId: candidate.candidateId });
          ({ accepted, reason } = classifyInterruption(text, state.finalText));
          if (accepted) validateText(text);
        } finally { await stream?.cancel(); }
      }
    }
    if (!valid()) return;
    await persist(operation, accepted ? 'interruption-accepted' : 'interruption-rejected', { candidateId: candidate.candidateId, reason });
    if (!valid()) return;
    if (accepted) {
      operation.productionCancelled = true; operation.pipelineAbort?.abort();
      operation.acceptedInterruption = { candidateId: candidate.candidateId, text, wav: candidate.wav };
      p.status = 'stop-requested'; publishPlayback(operation);
      if (p.naturalEnded) await finishPlayback(operation, 'interrupted', operation.acceptedInterruption);
    } else {
      p.candidateId = null; p.duck = false; p.status = 'monitoring'; publishPlayback(operation);
      if (p.naturalEnded) await finishPlayback(operation, 'completed');
      else { operation.monitor.rearm(); waitCandidate(operation); }
    }
  };
  const waitCandidate = operation => {
    operation.monitor.nextCandidate().then(candidate => {
      if (!candidate || !live(operation) || operation.playback.terminal) return;
      const work = checkCandidate(operation, candidate).catch(async error => {
        if (operation.playback.terminal !== 'muted') { await fail(operation, error); await release(operation); }
      })
        .finally(() => inFlight.delete(work));
      operation.candidateWork = work;
      inFlight.add(work);
    }).catch(async error => { if (active(operation)) { await fail(operation, error); await release(operation); } });
  };
  const startPlaybackMonitor = operation => {
    const p = operation.playback;
    p.status = 'opening'; publishPlayback(operation);
    operation.monitorOpening = Promise.resolve().then(async () => {
      operation.monitor = await openMonitor({ signal: operation.abort.signal, evidenceDirectory: operation.directory, localRoot, microphoneRoot,
        onLevel: value => { if (live(operation) && !p.terminal && Number.isFinite(value)) state.inputLevel = Math.max(0, Math.min(1, value)); },
        onTrigger: ({ candidateId }) => {
          if (live(operation) && !p.terminal && UUID.test(candidateId) && !p.candidateId) {
            p.candidateId = candidateId; p.status = 'candidate'; p.duck = true; publishPlayback(operation);
          }
        } });
      // Opening and confirmed readiness are separate boundaries. Off can close a
      // worker during startup without waiting for microphone initialization.
      return operation.monitor;
    });
    const work = operation.monitorOpening.then(async monitor => {
      await monitor.ready;
      if (!live(operation) || p.terminal) { await monitor.close(); return; }
      p.monitorReady = true; if (!p.candidateId) p.status = 'monitoring'; publishPlayback(operation); waitCandidate(operation);
    }).catch(async error => { if (active(operation) && !p.terminal) { await fail(operation, error); await release(operation); } })
      .finally(() => inFlight.delete(work));
    inFlight.add(work);
  };
  const muteReply = operation => {
    if (!operation || !active(operation) || operation.source === 'saved') return;
    operation.speechPreparationAbort?.abort();
    if (!operation.chunks || !['synthesizing', 'ready', 'speaking', 'buffering'].includes(state.phase) || operation.playback?.terminal) return;
    operation.speechSuppressed = true;
    operation.productionCancelled = true;
    operation.pipelineAbort?.abort();
    retainWrittenReply(operation, 'muted');
    // The owning renderer stops its audio before submitting this explicit action.
    // Claim the terminal transition before draining native workers or any late acknowledgement.
    if (operation.playback) operation.playback.terminal = 'muted';
    // Report the written reply immediately. Poll keeps the lease but cannot
    // rearm while the cancelled reply still owns native work.
    state.phase = 'reply-complete'; state.audioReady = false;
    delete state.playback; delete state.speechChunks; delete state.inputLevel;
    const work = (async () => {
      await Promise.all([closeMonitor(operation), operation.speechPreparation, operation.scheduled, operation.candidateWork]);
      await operation.pipelinePromise;
      await completeWrittenReply(operation, 'muted');
    })().catch(async error => { await fail(operation, error); await release(operation); })
      .finally(() => { operation.muting = null; inFlight.delete(work); });
    operation.muting = work;
    inFlight.add(work);
    work.catch(() => {});
  };
  const controller = {
    status: snapshot,
    refreshProfile,
    settled: async () => { while (inFlight.size) await Promise.allSettled([...inFlight]); await writes.catch(() => {}); return snapshot(); },
    async control(args) {
      validateAction(args);
      if (closed) throw new Error('Hands-free controller is closed.');
      if (profileStore) {
        if (profileActions.has(args.action)) {
          const { sessionId, operationId, ...command } = args;
          const disable = revokesVoice(command);
          // The shared opt-out revokes any operation, including a new one that
          // advanced since this renderer last received status.
          if (!disable && ((sessionId !== undefined && sessionId !== state.sessionId) || (operationId !== undefined && operationId !== state.operationId)))
            throw new Error('Profile edit identity is stale.');
          await profileStore.update(command, config.threadId);
          await refreshProfile();
          if (disable) await profileStop;
          else if (command.action === 'set-voice-enabled' && profile.voiceEnabled) {
            await initializeVoice();
            if (shouldReadReplies()) await initializeSpeech();
          }
          return snapshot();
        }
        await refreshProfile();
        const needsVoice = voiceActions.has(args.action);
        if (!profile.voiceEnabled && needsVoice) throw new Error('Enable Voice explicitly in Companion settings first.');
        if (profile.voiceEnabled && !inputReady && (needsVoice || args.action === 'status')) {
          const revision = profile.voiceRevision;
          await initializeVoice();
          await refreshProfile();
          if (needsVoice && (!inputReady || !profile.voiceEnabled || revision !== profile.voiceRevision))
            throw new Error('Voice is unavailable or its permission changed. Refresh Companion before starting.');
        }
      } else if (explicitProfileActions.has(args.action)) throw new Error('The native companion profile is unavailable.');
      if (liveVoice.snapshot().error?.code === 'LIVE_DEVICE_CLOSE') captureClosureFailed = true;
      if (args.action.startsWith('live-')) {
        if (args.action === 'live-start') {
          if (!config.enableSend || config.verificationGrant || blocked || captureClosureFailed || liveStarting || liveVoice.snapshot().active || starting || inFlight.size ||
              state.mode || state.audioReady || !['off', 'error', 'ready'].includes(state.phase) ||
              (args.sessionId !== undefined && args.sessionId !== state.sessionId) || (args.operationId !== undefined && args.operationId !== state.operationId)) {
            throw new Error('Live voice requires Exact read-aloud Off, sending enabled, and no active or uncertain voice operation.');
          }
          liveProblem = null; liveStarting = true;
          const ticket = ++liveEpoch, voiceRevision = profile?.voiceRevision; liveStartEpoch = ticket; liveControlId = randomUUID();
          try {
            await stopLive(false);
            if (!closed && ticket === liveEpoch) {
              const abort = new AbortController(); liveAbort = abort;
              const adapter = (dependencies.createLiveSteer ?? createLiveSteer)({ codex: config.codex, threadId: config.threadId,
                transcript: config.transcript, expectedModel: config.expectedModel }, {
                ...dependencies.liveSteer,
                ...(profileStore ? { authorizeDispatch: invoke => profileStore.withVoice(voiceRevision, invoke) } : {}),
              });
              liveSteer = adapter; renewLive();
              // Read-only pinning happens only after the explicit panel gesture.
              // Unsupported, idle or changed bindings refuse before cloud/audio.
              const pin = await adapter.inspectActive({ signal: abort.signal });
              if (!closed && !abort.signal.aborted && liveSteer === adapter) {
                livePin = pin;
                await liveVoice.start({ consent: true });
                if (closed || abort.signal.aborted || liveSteer !== adapter) await stopLive();
              }
            }
          } catch {
            if (ticket === liveEpoch) liveProblem = { code: 'live-unavailable', message: 'Live voice could not verify the active Codex turn or start its connection. Nothing was queued. Review the server key and supported native connection, then start explicitly.' };
            await stopLive();
          } finally { liveStarting = false; }
          return snapshot();
        }
        if (args.action === 'live-stop') { await stopLive(); return snapshot(); }
        const live = liveVoice.snapshot();
        if ((!live.active && !(liveStarting && liveStartEpoch === liveEpoch)) || (args.liveSessionId !== undefined && args.liveSessionId !== liveControlId) ||
            (args.action !== 'live-heartbeat' && !UUID.test(args.liveSessionId ?? ''))) throw new Error('The live voice session is inactive or stale.');
        if (liveLeaseUntil > 0 && now() >= liveLeaseUntil) {
          liveProblem = { code: 'LIVE_LEASE_EXPIRED', message: 'Live voice stopped because this panel lease expired. Start again explicitly.' };
          await stopLive(); return snapshot();
        }
        if (args.action === 'live-heartbeat') renewLive();
        else if (args.action === 'live-mic') liveVoice.muteMic(!args.enabled);
        else if (args.action === 'live-assistant') liveVoice.muteAssistant(!args.enabled);
        else if (args.action === 'live-interrupt') liveVoice.interrupt();
        else if (args.action === 'live-confirm') await liveVoice.confirmDelegation({ delegationId: args.delegationId, draftSha256: args.draftSha256 });
        return snapshot();
      }
      if (args.action === 'status') { await refreshLocalStatus(); return snapshot(); }
      if (liveStarting || liveVoice.snapshot().active) {
        if (args.action === 'stop') return stop(undefined, args.stopOrigin);
        throw new Error('Stop Live voice before using Exact read-aloud or local voice controls.');
      }
      if (args.action === 'pause') {
        if ((args.sessionId !== undefined && args.sessionId !== state.sessionId) ||
            (args.operationId !== undefined && args.operationId !== state.operationId)) throw new Error('The pause identity is stale.');
        return pause(args.pauseReason ?? 'panel-hidden');
      }
      if (args.action === 'resume') {
        const record = paused, work = resume(args);
        if (record) record.resumeWork = work;
        return work;
      }
      if (args.action === 'set-read-replies-aloud') {
        const exactOperation = startup ?? pendingRecoveryStart?.operation ?? current;
        if ((args.sessionId !== undefined && args.sessionId !== state.sessionId) ||
            (exactOperation?.source === 'saved' && !exactOperation.cancelled) || config.verificationGrant)
          throw new Error('The read replies setting is unavailable for this session.');
        const pending = preferenceWrites.then(async () => {
          await assertLocalDestination(readRepliesPath, localRoot);
          await replaceJson(readRepliesPath, { schemaVersion: 1, readRepliesAloud: args.enabled });
          readRepliesAloud = args.enabled;
          if (!args.enabled) muteReply(startup ?? pendingRecoveryStart?.operation ?? current);
        });
        preferenceWrites = pending.catch(() => {});
        await pending;
        if (readRepliesAloud && (!profile || profile.voiceEnabled)) await initializeSpeech();
        return snapshot();
      }
      if (args.action === 'acknowledge-recovery' || args.action.startsWith('setup-')) {
        if (starting || inFlight.size || current?.busy || state.mode || state.audioReady ||
            !['off', 'error', 'ready'].includes(state.phase) ||
            (args.sessionId !== undefined && args.sessionId !== state.sessionId) || (args.operationId !== undefined && args.operationId !== state.operationId)) {
          throw new Error('Recovery and setup require Voice Off, no active work or playback, and current identities.');
        }
        if (!setup && args.action === 'setup-cancel') return snapshot();
        if (args.action === 'acknowledge-recovery') {
          if (state.setup.state === 'installing' || (current?.locked && !current.cancelled)) throw new Error('Stop active work before recovery.');
          starting = true; epoch++;
          try {
            const recovery = await acknowledgePrevious({ token: args.token, inspectIdle: () => idle(config) });
            state.recovery = recovery; blocked = recovery.required;
            if (!blocked) {
              if (current) { current.locked = false; current.dispatchUncertain = false; }
              state.mode = false; state.phase = 'off'; state.audioReady = false; delete state.error;
            }
            return snapshot();
          } finally { starting = false; }
        }
        starting = true; epoch++;
        try {
          await initializeSpeech();
          if (!engines) throw new Error(state.setup.message);
          const selectedSetup = args.engine === 'kitten' ? engines.kittenSetup : setup;
          if (args.action === 'setup-check') { await selectedSetup.check(); await engines.check(); }
          else if (args.action === 'setup-start') await selectedSetup.start();
          else await selectedSetup.cancel();
          state.setup = await setup.status();
          state.voiceSetups = { kokoro: state.setup, kitten: await engines.kittenSetup.status() };
          state.speech.voices = engines.catalog();
          return snapshot();
        } finally { starting = false; }
      }
      if (args.action === 'select-voice') {
        if ((args.sessionId !== undefined && args.sessionId !== state.sessionId) ||
            (args.operationId !== undefined && args.operationId !== state.operationId)) throw new Error('Voice selection is unavailable or its identity is stale.');
        await initializeSpeech();
        const voice = engines?.catalog().find(item => item.id === args.voiceId && item.available);
        if (!voice) throw new Error('Choose an available installed voice.');
        const pending = preferenceWrites.then(async () => {
          await assertLocalDestination(preferencePath, localRoot);
          // A new voice selection is independent of the read-aloud switch.
          if (!shouldReadReplies()) {
            await assertLocalDestination(readRepliesPath, localRoot);
            await replaceJson(readRepliesPath, { schemaVersion: 1, readRepliesAloud: false });
          }
          await replaceJson(preferencePath, { schemaVersion: 1, voiceId: voice.id });
          selectedVoice = voice.id; state.speech.voiceId = voice.id; state.speech.engine = voice.engine;
        });
        preferenceWrites = pending.catch(() => {});
        await pending; return snapshot();
      }
      if (args.action === 'capture-photo' || args.action === 'capture-screen') {
        if (starting || inFlight.size || current?.busy || state.mode || state.audioReady || !['off', 'error', 'ready'].includes(state.phase) ||
            (args.sessionId !== undefined && args.sessionId !== state.sessionId) || (args.operationId !== undefined && args.operationId !== state.operationId)) throw new Error('Manual image capture requires Voice Off and current identities.');
        const requestedEpoch = epoch, abort = new AbortController(); captureRequest = abort; starting = true;
        const pending = (async () => {
          const kind = args.action === 'capture-photo' ? 'camera' : 'screen';
          const saved = await (dependencies.captureAndSave ?? captureAndSave)(kind, { localRoot, signal: abort.signal });
          if (closed || abort.signal.aborted || requestedEpoch !== epoch) return snapshot();
          const preview = await capturePreview(kind, saved, localRoot);
          if (closed || abort.signal.aborted || requestedEpoch !== epoch) return snapshot();
          state.capture = preview;
          return snapshot();
        })();
        inFlight.add(pending);
        try { return await pending; } finally { inFlight.delete(pending); if (captureRequest === abort) captureRequest = null; starting = false; }
      }
      if (args.action === 'select-appearance') {
        if ((args.sessionId !== undefined && args.sessionId !== state.sessionId) || (args.operationId !== undefined && args.operationId !== state.operationId)) throw new Error('Appearance identity is stale.');
        const pending = preferenceWrites.then(async () => {
          const selected = updateAppearance(appearancePreference, args);
          await assertLocalDestination(appearancePath, localRoot);
          await replaceJson(appearancePath, { schemaVersion: 1, ...selected });
          appearancePreference = selected;
          state.appearance = appearanceStatus(appearancePreference);
        });
        preferenceWrites = pending.catch(() => {});
        await pending; return snapshot();
      }
      if (args.action === 'select-names') {
        if ((args.sessionId !== undefined && args.sessionId !== state.sessionId) || (args.operationId !== undefined && args.operationId !== state.operationId)) throw new Error('Name preference identity is stale.');
        const selected = { userName: args.userName.trim(), companionName: args.companionName.trim() };
        const pending = preferenceWrites.then(async () => {
          await assertLocalDestination(namesPath, localRoot);
          await replaceJson(namesPath, { schemaVersion: 1, ...selected });
          state.names = selected;
          wake.clear();
        });
        preferenceWrites = pending.catch(() => {});
        await pending; return snapshot();
      }
      if (args.action === 'select-conversation') {
        if (starting || inFlight.size || current?.busy || state.mode || state.audioReady || !['off', 'error', 'ready'].includes(state.phase) ||
            (args.sessionId !== undefined && args.sessionId !== state.sessionId) || (args.operationId !== undefined && args.operationId !== state.operationId)) throw new Error('Conversation preferences require Voice Off and current identities.');
        const selected = conversationPreferences({ wakeMode: args.wakeMode, language: args.language });
        const pending = preferenceWrites.then(async () => {
          await assertLocalDestination(conversationPath, localRoot);
          await replaceJson(conversationPath, { schemaVersion: 1, ...selected });
          conversation = selected; state.conversationPreferences = { ...selected, followUpMs: FOLLOW_UP_MS }; wake.clear();
        });
        preferenceWrites = pending.catch(() => {});
        await pending; return snapshot();
      }
      if (args.action.startsWith('loyal-')) {
        if (!loyal || blocked || starting || inFlight.size || current?.busy || current?.dispatchUncertain || state.mode || state.audioReady ||
            !['off', 'error', 'ready'].includes(state.phase) ||
            (args.sessionId !== undefined && args.sessionId !== state.sessionId) || (args.operationId !== undefined && args.operationId !== state.operationId)) {
          throw new Error('Speaker controls require voice mode Off, no active audio or uncertain operation, and current identities.');
        }
        if (args.action === 'loyal-enroll' || args.action === 'loyal-check') {
          if (args.action === 'loyal-check' && (!state.loyal.enrolled || state.loyal.stale)) throw new Error('Teach a valid voice profile before checking it.');
          if (args.action === 'loyal-enroll' && args.add && (!state.loyal.enrolled || state.loyal.stale || state.loyal.samples >= state.loyal.maxSamples)) throw new Error('A valid voice profile with room for another sample is required.');
          const pending = begin(args.action, { add: args.add });
          inFlight.add(pending);
          try { return await pending; } finally { inFlight.delete(pending); }
        }
        starting = true;
        const changeEpoch = epoch;
        const pending = (async () => {
          if (args.action === 'loyal-toggle') { await loyal.setEnabled(args.enabled); loyalRequired = args.enabled; }
          else if (args.action === 'loyal-threshold') await loyal.setThreshold(args.threshold);
          else if (args.action === 'loyal-forget') { await loyal.forget(); loyalRequired = false; }
          if (changeEpoch !== epoch && args.action === 'loyal-toggle' && args.enabled) { await loyal.setEnabled(false); loyalRequired = false; }
          await refreshLoyal();
          if (args.action === 'loyal-forget') delete state.loyal.lastCheck;
          return snapshot();
        })();
        inFlight.add(pending);
        try { return await pending; } finally { inFlight.delete(pending); starting = false; }
      }
      // An explicit Off must also cancel a start whose first response has not yet
      // delivered its identities. This can only revoke work, never authorize any.
      if (args.action === 'stop' && args.sessionId === undefined && args.operationId === undefined) return stop(undefined, args.stopOrigin);
      if (args.action === 'poll' && state.sessionId === null && args.sessionId === undefined && args.operationId === undefined) return snapshot();
      // Only polling and heartbeats with the exact immediate predecessor may
      // bridge a proven playback handoff or discarded-input recapture. Neither
      // request advances the new operation or authorizes playback or dispatch.
      if (['poll', 'heartbeat'].includes(args.action) && args.sessionId === state.sessionId && args.operationId !== state.operationId &&
          (args.operationId === state.previousPlayback?.operationId && args.playbackId === state.previousPlayback?.playbackId ||
          args.operationId === state.previousReply?.operationId && (args.playbackId === undefined || args.playbackId === state.previousReply.playbackId) ||
          args.operationId === state.previousInput?.operationId && args.playbackId === undefined &&
          ['no-speech', 'wake-filtered'].includes(state.previousInput?.reason))) {
        if (args.action === 'heartbeat') {
          if (!current || !active(current) || !state.mode || ['off', 'error'].includes(state.phase)) throw new Error('No active session lease.');
          if (await requireLive(current)) renew();
          return snapshot();
        }
        if (current && active(current)) await requireLive(current);
        return snapshot();
      }
      if (args.action !== 'start' && args.action !== 'mic-test' && args.action !== 'saved' &&
          (args.sessionId !== state.sessionId || (args.operationId !== undefined && args.operationId !== state.operationId))) throw new Error('The session or operation identity is stale.');
      if (['start', 'mic-test', 'saved'].includes(args.action)) {
        if ((args.sessionId !== undefined && args.sessionId !== state.sessionId) || (args.operationId !== undefined && args.operationId !== state.operationId)) throw new Error('The session or operation identity is stale.');
        const pending = begin(args.action === 'start' ? 'live' : args.action);
        inFlight.add(pending);
        try { return await pending; } finally { inFlight.delete(pending); }
      }
      if (args.action === 'stop') return stop(undefined, args.stopOrigin);
      if (pendingRecoveryStart && ['heartbeat', 'poll'].includes(args.action)) {
        const waiting = pendingRecoveryStart;
        if (now() >= leaseUntil) return endRecoveryWait('The panel heartbeat expired. Voice mode is off.', 'heartbeat-expired');
        if (armExpired(waiting.operation)) return endRecoveryWait('The wait for this chat to finish expired. Microphone stayed off.');
        if (args.action === 'heartbeat') { renew(); return snapshot(); }
        if (!waiting.busy && !starting) {
          waiting.busy = true;
          const work = waiting.resume().catch(async () => {
            if (pendingRecoveryStart === waiting) await endRecoveryWait('The previous session could not be verified. Voice is off.');
          }).finally(() => { waiting.busy = false; inFlight.delete(work); });
          inFlight.add(work);
        }
        return snapshot();
      }
      if (!current) throw new Error('Start an operation explicitly first.');
      if (args.action === 'poll' && current.cancelled && current.dispatchUncertain && current.attemptId && !current.busy) {
        const operation = current;
        schedule(operation, async () => observeStopped(operation, await observe(config.evidenceRoot, config.threadId, 0, operation.attemptId)));
        return snapshot();
      }
      if (args.action === 'heartbeat') {
        if (args.playbackId !== undefined && args.playbackId !== current.playback?.id) throw new Error('The playback identity is stale.');
        if (!active(current) || ['off', 'error'].includes(state.phase)) throw new Error('No active session lease.');
        if (!(await requireLive(current))) return snapshot();
        if (state.phase === 'armed' && armExpired(current)) {
          await fail(current, new HandsfreeFailure('The wait for this chat to finish expired. Microphone stayed off.'));
          if (!current.busy) await release(current);
          return snapshot();
        }
        renew(); return snapshot();
      }
      if (['audio', 'playback-started', 'playback-stopped', 'playback-ended', 'playback-failed'].includes(args.action) && !active(current)) throw new Error('No active playback operation.');
      if (!(await requireLive(current))) return snapshot();
      if (args.action === 'audio') {
        if (args.operationId !== state.operationId || !['ready', 'speaking'].includes(state.phase) || !current.audio || !state.audioReady) throw new Error('No cached audio for this operation.');
        state.phase = 'speaking';
        current.playback ??= { id: randomUUID(), status: 'available', duck: false, started: false };
        publishPlayback(current);
        const chunk = current.chunks[current.chunkIndex];
        return { ...snapshot(), audio: { base64: current.audio.toString('base64'), mimeType: 'audio/wav' }, lipSync: structuredClone(current.lipSync),
          chunk: { index: chunk.index, count: chunk.count, start: chunk.start, end: chunk.end, text: chunk.text, textSha256: chunk.textSha256, audioSha256: chunk.audioSha256, final: chunk.final } };
      }
      if (args.action === 'playback-started') {
        const p = current.playback;
        if (!p || p.id !== args.playbackId || p.started || p.terminal || state.phase !== 'speaking' || !state.audioReady ||
            !state.mode || current.source !== 'live' || config.verificationGrant) throw new Error('No live playback can start interruption monitoring.');
        p.started = true;
        if (!macSingleRecording) startPlaybackMonitor(current);
        return snapshot();
      }
      if (args.action === 'playback-stopped') {
        const operation = current, p = operation.playback;
        if (!p?.started || p.terminal || p.id !== args.playbackId || p.status !== 'stop-requested' ||
            p.candidateId !== args.candidateId || operation.acceptedInterruption?.candidateId !== args.candidateId) throw new Error('No confirmed interruption belongs to this playback.');
        try { return await finishPlayback(operation, 'interrupted', operation.acceptedInterruption); }
        catch (error) { await fail(operation, error); await release(operation); return snapshot(); }
      }
      if (args.action === 'playback-failed') {
        if (args.operationId !== state.operationId || (args.playbackId !== undefined && args.playbackId !== current.playback?.id) || !['ready', 'speaking'].includes(state.phase) || !state.audioReady) throw new Error('No playback belongs to this operation.');
        return stop('Audio playback failed. Voice mode stopped; resume only with a new explicit action.', 'playback-failed');
      }
      if (args.action === 'playback-ended') {
        const endedOperation = current;
        if (args.operationId !== state.operationId || state.phase !== 'speaking' || !current.audio || !state.audioReady ||
            (args.playbackId !== undefined && args.playbackId !== current.playback?.id) ||
            (current.playback?.started && args.playbackId !== current.playback.id) || current.playback?.terminal || current.playback?.naturalEnded) throw new Error('No playback belongs to this operation.');
        if ((current.chunks.length > 1 && args.chunkIndex !== current.chunkIndex) || (args.chunkIndex !== undefined && args.chunkIndex !== current.chunkIndex)) throw new Error('The audio chunk acknowledgement is stale.');
        if (current.playback?.status === 'stop-requested') throw new Error('A confirmed interruption requires its matching stop acknowledgement.');
        if (current.chunkIndex < current.chunks.length - 1) {
          const operation = current;
          operation.chunkIndex++;
          const chunk = operation.chunks[operation.chunkIndex];
          operation.audio = chunk.audio ?? null; operation.lipSync = chunk.lipSync ?? null;
          state.audioReady = Boolean(chunk.audio); state.phase = chunk.audio ? 'speaking' : 'buffering';
          operation.publishChunks();
          await persist(operation, 'speech-chunk-completed', { chunkIndex: operation.chunkIndex - 1 });
          return snapshot();
        }
        // The final audio chunk was acknowledged before any asynchronous tail
        // drain or monitor teardown. A visibility pause must never replay it.
        endedOperation.playbackComplete = true;
        await endedOperation.pipelinePromise;
        if (!(await requireLive(endedOperation)) || endedOperation.speechSuppressed) return snapshot();
        if (current.playback?.started && !macSingleRecording) {
          const operation = current, p = operation.playback;
          p.naturalEnded = true; publishPlayback(operation);
          // A candidate that began before natural end owns its complete buffered
          // utterance. Wait for its verdict instead of truncating or recapturing.
          if (p.candidateId && !operation.acceptedInterruption) return snapshot();
          try { return await finishPlayback(operation, operation.acceptedInterruption ? 'interrupted' : 'completed', operation.acceptedInterruption); }
          catch (error) { await fail(operation, error); await release(operation); return snapshot(); }
        }
        current.audio = null; state.audioReady = false;
        if (!state.mode || macSingleRecording) {
          if (leaseTimer !== null) clearTimer(leaseTimer);
          leaseTimer = null; leaseUntil = 0; current.cancelled = true; current.abort.abort();
          if (macSingleRecording) { state.mode = false; delete state.playback; }
          state.phase = 'off';
          await persist(current, 'playback-completed'); await release(current); return snapshot();
        }
        wake.completed(conversation);
        try { return await next(current); } catch (error) { await fail(current, error); await release(current); return snapshot(); }
      }
      if (args.action === 'poll' && state.phase === 'waiting' && !current.busy) {
        const operation = current;
        schedule(operation, async () => {
          if (!(await requireLive(operation))) return;
          await finish(operation, await observe(config.evidenceRoot, config.threadId, 0, operation.attemptId));
        });
      }
      if (args.action === 'poll' && state.phase === 'armed' && !current.busy) {
        const operation = current; schedule(operation, () => inspectArmed(operation));
      }
      if (args.action === 'poll' && current.pendingRejectAdvance && !current.busy) {
        const operation = current;
        operation.pendingRejectAdvance = false;
        try { return await next(operation); }
        catch (error) { await fail(operation, error); await release(operation); return snapshot(); }
      }
      if (args.action === 'poll' && state.phase === 'reply-complete' && !current.busy && !current.muting && !starting) {
        const operation = current;
        try { return await next(operation); }
        catch (error) { await fail(operation, error); await release(operation); return snapshot(); }
      }
      return snapshot();
    },
    close() {
      if (closing) return closing;
      closed = true;
      unwatchProfile?.();
      closing = (async () => {
        const failures = [];
        const attempt = async work => { try { await work(); } catch (error) { failures.push(error); } };
        await attempt(() => stop('The plugin disconnected. Voice mode is off.', 'plugin-disconnected'));
        await attempt(() => voiceInitialization);
        await attempt(() => speechInitialization);
        const workers = await Promise.allSettled([
          () => kokoroRenderer?.close(), () => engines?.close(), () => streamingInput?.close(), () => setup?.close(),
        ].map(work => Promise.resolve().then(work)));
        failures.push(...workers.filter(result => result.status === 'rejected').map(result => result.reason));
        await attempt(async () => { while (inFlight.size) await Promise.allSettled([...inFlight]); });
        await attempt(() => writes);
        await attempt(() => preferenceWrites);
        // Cleanup failures cannot refund an unverified native-worker closure.
        if (failures.length) throw failures.find(error => error?.code === 'KOKORO_DRAIN_FAILED') ?? failures[0];
      })();
      return closing;
    },
  };
  return { ...controller, async control(args) {
    const state = await controller.control(args);
    if (args.action !== 'status' && args.action !== 'poll') return state;
    return { ...state, ...structuredClone(await refreshHelpers(true)) };
  } };
}
