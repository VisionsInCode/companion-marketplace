import { createHash, randomUUID } from 'node:crypto';
import { createNativeLiveAudio } from './live-voice-audio.mjs';

// Protocol: official GPT-Live WebSockets, conversations, and client-delegation guides.
// https://developers.openai.com/api/docs/guides/voice-websockets?api=live
// https://developers.openai.com/api/docs/guides/live-delegation?delegation-mode=client
export const LIVE_MODEL = 'gpt-live-1';
export const LIVE_SOCKET_URL = 'wss://api.openai.com/v1/live/sessions';
export const LIVE_INSTRUCTIONS = 'Be brief and natural in the caller\'s language. You are the voice companion for an existing Codex conversation. Delegate requests about code, files, commands, the project, or unknown facts to Codex. A delegation prepares a transcript for review in the companion panel; the caller must click Steer this task before anything is sent. Never claim work is complete from an acceptance receipt. Delegated work steers an already running task; approval and destructive actions stay in the Codex interface. Ask one short question when unclear. Respect requests to wait or stop. Tell the caller to use End to close the call.';
const activePhases = new Set(['connecting', 'listening', 'speaking', 'delegating', 'ending']);
const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,200}$/.test(value);
const error = (code, message) => Object.assign(new Error(message), { code });
const nowIso = () => new Date().toISOString();

export function connectLiveSocket({ apiKey }) {
  // Node 24 WebSocketInit supports headers. Never put a credential in the URL.
  return new WebSocket(LIVE_SOCKET_URL, { headers: { Authorization: `Bearer ${apiKey}` } });
}

export function buildLiveDelegationRequest(lines, offsetMs, consumedSequence = 0) {
  const user = lines.filter(line => line.role === 'user' && (line.sequence ?? 1) > consumedSequence && line.startMs <= offsetMs);
  if (!user.length) throw error('LIVE_CONTEXT', 'No user transcript is available for this delegation. Nothing was sent to Codex.');
  if (user.some(line => line.endMs > offsetMs)) throw error('LIVE_CONTEXT', 'The delegation cutoff crosses a transcript fragment. Nothing was sent to Codex.');
  if (user.some((line, index) => index > 0 && line.startMs < user[index - 1].endMs)) throw error('LIVE_CONTEXT', 'Transcript fragments overlap or arrived out of order. Nothing was sent to Codex.');
  const request = user.map(line => line.text).join('');
  if (!request.trim() || Buffer.byteLength(request) > 8192) throw error('LIVE_CONTEXT_LIMIT', 'Voice context is empty or too large. Nothing was sent to Codex.');
  return { request, context: user, sequence: Math.max(...user.map(line => line.sequence ?? 1)),
    sha256: createHash('sha256').update(request, 'utf8').digest('hex') };
}

// Import and construction are dormant. Only an explicit start({consent:true}) opens
// a paid connection, and devices open only after the real session.started event.
export function createLiveVoiceController({ delegate, onState = () => {}, localRoot, audio = createNativeLiveAudio({ localRoot }),
  connect = connectLiveSocket, getApiKey = () => process.env.OPENAI_API_KEY,
  startTimeoutMs = 15000, closeTimeoutMs = 15000 } = {}) {
  if (typeof delegate !== 'function') throw error('LIVE_CONFIG', 'A bound Codex delegation adapter is required.');
  let state = fresh(), socket = null, key = '', generation = 0, readyResolve, readyReject, readyTimer;
  let closeResolve, closeTimer, closing = null, teardown = null, devicesReleased = true, terminalCleanup = false;
  let tasks = new Map(), seen = new Set(), taskController = new AbortController(), serial = 0, consumedSequence = 0, lostUserSequence = 0, draft = null;
  let loudFrames = 0, quietFrames = 0, callerSpeaking = false, resumeAfterMs = Infinity, resumeCandidate = false;
  let serverStarted = false, audioReady = false, startupEvents = [], startupBytes = 0;
  function fresh() {
    return { phase: 'off', sessionId: null, micMuted: false, assistantMuted: false, playbackSuppressed: false, startedAt: null,
      stoppedAt: null, captions: { user: '', assistant: '' }, lines: [], delegations: [], error: null,
      finalized: false, usageSeconds: null, pendingDelegation: null };
  }
  const clean = value => key ? value.split(key).join('[redacted]') : value;
  const apiKeyPresent = () => {
    // Inspect only this backend process's key source. Presence is not validation.
    try { const value = getApiKey(); return typeof value === 'string' && value.trim().length > 0; }
    catch { return false; }
  };
  function snapshot() {
    return structuredClone({ ...state, active: activePhases.has(state.phase), apiKeyPresent: apiKeyPresent(),
      elapsedSeconds: state.startedAt ? Math.max(0, Math.floor(((state.stoppedAt ? Date.parse(state.stoppedAt) : Date.now()) - Date.parse(state.startedAt)) / 1000)) : 0 });
  }
  function changed() { try { onState(snapshot()); } catch { /* UI observers cannot own device cleanup. */ } }
  function send(event) {
    if (!socket || socket.readyState !== 1 || socket.bufferedAmount > 256 * 1024) throw error('LIVE_CONNECTION', 'The voice connection cannot accept more data.');
    socket.send(JSON.stringify(event));
  }
  function append(type, delegationId, content) {
    // All append content is application-authored and well below 500 tokens.
    send({ type, event_id: randomUUID(), delegation_id: delegationId, content });
  }
  async function closeDevices() {
    if (!teardown) teardown = Promise.resolve().then(() => audio.stop()).then(result => { devicesReleased = true; return result; });
    return teardown;
  }
  async function fail(code, message) {
    if (state.phase === 'error' || state.phase === 'ended') return;
    terminalCleanup = true;
    state.phase = 'error'; state.error = { code, message }; state.stoppedAt = nowIso();
    clearTimeout(readyTimer); readyReject?.(error(code, message)); readyReject = null;
    taskController.abort();
    try { socket?.close(); } catch { }
    try { await closeDevices(); } catch { state.error = { code: 'LIVE_DEVICE_CLOSE', message: 'Voice stopped, but native audio device closure could not be confirmed.' }; }
    key = ''; terminalCleanup = false; closeResolve?.(); changed();
  }
  function transcript(event, role) {
    if (typeof event.delta !== 'string' || event.delta.length > 8192 || !Number.isFinite(event.start_ms) || !Number.isFinite(event.end_ms) || event.start_ms < 0 || event.end_ms < event.start_ms) {
      throw error('LIVE_PROTOCOL', 'The voice service sent an invalid transcript fragment.');
    }
    const text = clean(event.delta);
    if (role === 'user') {
      resumeAfterMs = event.end_ms; resumeCandidate = false;
      if (state.phase === 'speaking' || state.playbackSuppressed) { audio.clear(); state.playbackSuppressed = true; state.phase = 'listening'; }
    } else if (state.playbackSuppressed && event.start_ms >= resumeAfterMs) {
      resumeCandidate = true;
      if (!callerSpeaking) { audio.clear(); state.playbackSuppressed = false; }
    }
    state.lines.push({ role, text, startMs: event.start_ms, endMs: event.end_ms, sequence: ++serial });
    // Any new caller speech makes a displayed draft stale. Never silently confirm
    // an old fragment after a correction or later request arrived.
    if (role === 'user' && draft) {
      tasks.get(draft.id).status = 'superseded'; draft = null; state.pendingDelegation = null;
    }
    while (state.lines.length > 128 || state.lines.reduce((n, line) => n + line.text.length, 0) > 24000) {
      const removed = state.lines.shift(); if (removed.role === 'user') lostUserSequence = removed.sequence;
    }
    state.captions[role] = clean(state.lines.filter(line => line.role === role).slice(-12).map(line => line.text).join(''));
    changed();
  }
  async function delegation(event) {
    const id = event.delegation?.id;
    if (!validId(id) || event.delegation?.target !== 'client' || !Number.isFinite(event.offset_ms) || event.offset_ms < 0) throw error('LIVE_PROTOCOL', 'The voice service sent an invalid delegation.');
    if (tasks.has(id)) return;
    if (tasks.size >= 64) throw error('LIVE_DELEGATION_LIMIT', 'This call has reached its delegation limit. End it before starting another.');
    const task = { id, status: 'awaiting-confirmation' };
    tasks.set(id, task); state.delegations.push(task); state.phase = 'delegating'; changed();
    try {
      if (draft) throw error('LIVE_CONTEXT', 'A transcript draft already awaits confirmation.');
      if (lostUserSequence > consumedSequence) throw error('LIVE_CONTEXT', 'Unconsumed caller transcript exceeded the context bound.');
      const next = buildLiveDelegationRequest(state.lines, event.offset_ms, consumedSequence);
      next.request = clean(next.request); next.sha256 = createHash('sha256').update(next.request, 'utf8').digest('hex');
      draft = { id, offsetMs: event.offset_ms, ...next };
      state.pendingDelegation = { id, text: next.request, sha256: next.sha256, offsetMs: event.offset_ms };
      append('session.thinking.append', id, 'The transcript is awaiting the caller\'s explicit confirmation in the companion panel. No update has been sent to Codex. Do not claim acceptance or completion.');
    } catch {
      task.status = 'failed';
      append('session.commentary.append', id, 'The transcript could not be prepared safely. Nothing was sent to Codex. Check the companion panel and make a new request.');
    }
    state.phase = 'listening'; changed();
  }
  async function receive(raw, run) {
    if (run !== generation || !activePhases.has(state.phase)) return;
    try {
      if (typeof raw !== 'string' || Buffer.byteLength(raw) > 256 * 1024) throw error('LIVE_PROTOCOL', 'The voice service sent an unsupported event.');
      const event = JSON.parse(raw);
      if (typeof event.type !== 'string') throw error('LIVE_PROTOCOL', 'The voice service sent an invalid event.');
      if (event.event_id) {
        if (!validId(event.event_id)) throw error('LIVE_PROTOCOL', 'The voice service sent an invalid event identifier.');
        if (seen.has(event.event_id)) return;
        seen.add(event.event_id);
        if (seen.size > 4096) seen.delete(seen.values().next().value);
      }
      if (event.type === 'session.closed') {
        terminalCleanup = true;
        state.finalized = true;
        state.usageSeconds = Number.isFinite(event.usage?.seconds) && event.usage.seconds >= 0 ? event.usage.seconds : null;
        state.phase = 'ended'; state.stoppedAt = nowIso(); clearTimeout(readyTimer);
        if (event.reason === 'expired') state.error = { code: 'LIVE_EXPIRED', message: 'The voice session reached its duration limit.' };
        else if (event.reason === 'content') state.error = { code: 'LIVE_CONTENT', message: 'The voice service ended this call for safety.' };
        readyReject?.(error('LIVE_ENDED', 'The voice session ended before audio was ready.')); readyReject = null;
        taskController.abort();
        try { await closeDevices(); }
        catch { state.phase = 'error'; state.error = { code: 'LIVE_DEVICE_CLOSE', message: 'Final usage was received, but native audio device closure could not be confirmed.' }; }
        socket?.close(); key = ''; terminalCleanup = false; closeResolve?.(); changed(); return;
      }
      if (event.type === 'error') { await fail('LIVE_SERVICE', 'The voice service reported an error. The call ended; no automatic retry will occur.'); return; }
      if (state.phase === 'ending') return;
      if (event.type === 'session.started') {
        if (serverStarted || state.phase !== 'connecting' || !validId(event.session?.id)) throw error('LIVE_PROTOCOL', 'The voice service repeated or misidentified session startup.');
        serverStarted = true;
        state.sessionId = event.session.id; state.startedAt = nowIso();
        devicesReleased = false;
        await audio.start({
          onPcm: pcm => {
            if (run !== generation || !activePhases.has(state.phase) || state.phase === 'ending' || state.micMuted) return;
            try {
              if (!Buffer.isBuffer(pcm) || !pcm.length || pcm.length % 2 || pcm.length > 48000) throw error('LIVE_AUDIO', 'Native microphone audio has an invalid format.');
              let energy = 0;
              for (let i = 0; i < pcm.length; i += 2) energy += (pcm.readInt16LE(i) / 32768) ** 2;
              const loud = Math.sqrt(energy / (pcm.length / 2)) > 0.025;
              if (loud) { loudFrames++; quietFrames = 0; } else { quietFrames++; loudFrames = 0; }
              if (!callerSpeaking && loudFrames >= 4) {
                callerSpeaking = true; resumeCandidate = false; resumeAfterMs = Infinity;
                if (state.phase === 'speaking') { audio.clear(); state.playbackSuppressed = true; state.phase = 'listening'; changed(); }
              } else if (callerSpeaking && quietFrames >= 15) {
                callerSpeaking = false;
                if (state.playbackSuppressed && resumeCandidate) { audio.clear(); state.playbackSuppressed = false; changed(); }
              }
              send({ type: 'session.input_audio.append', audio: pcm.toString('base64') });
            } catch { void fail('LIVE_AUDIO', 'Microphone audio could not be sent. The call ended.'); }
          }, onError: () => void fail('LIVE_AUDIO', 'Native audio failed. The call ended; check the audio devices before starting again.'),
          onPlayback: playing => {
            if (run !== generation || !audioReady || !activePhases.has(state.phase) || state.phase === 'ending') return;
            state.phase = playing && !state.assistantMuted && !state.playbackSuppressed ? 'speaking' : 'listening'; changed();
          },
        });
        if (run !== generation || state.phase !== 'connecting') return;
        audioReady = true; state.phase = 'listening'; clearTimeout(readyTimer); readyResolve?.(snapshot()); readyResolve = null; readyReject = null; changed();
        const queued = startupEvents; startupEvents = []; startupBytes = 0;
        for (const pending of queued) await receive(pending, run);
      } else if (state.phase === 'connecting' && !serverStarted) {
        throw error('LIVE_PROTOCOL', 'The voice service sent conversation data before session startup.');
      } else if (!audioReady) {
        startupBytes += Buffer.byteLength(raw);
        if (startupEvents.length >= 128 || startupBytes > 256 * 1024) throw error('LIVE_START_BUFFER', 'Voice events exceeded the bounded native audio startup buffer.');
        // Deduplication happens when this bounded in-memory queue is replayed.
        if (event.event_id) seen.delete(event.event_id);
        startupEvents.push(raw);
      } else if (event.type === 'session.input_transcript.delta') transcript(event, 'user');
      else if (event.type === 'session.output_transcript.delta') transcript(event, 'assistant');
      else if (event.type === 'session.output_audio.delta') {
        if (typeof event.delta !== 'string' || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(event.delta)) throw error('LIVE_PROTOCOL', 'The voice service sent invalid output audio.');
        const pcm = Buffer.from(event.delta, 'base64');
        if (pcm.length % 2) throw error('LIVE_PROTOCOL', 'The voice service sent incomplete audio samples.');
        if (!state.assistantMuted && !state.playbackSuppressed && pcm.length) { audio.write(pcm); state.phase = 'speaking'; changed(); }
      } else if (event.type === 'session.delegation.created') await delegation(event);
    } catch (cause) {
      if (state.phase === 'ending' || state.phase === 'ended') return;
      await fail(cause?.code?.startsWith('LIVE_') ? cause.code : 'LIVE_PROTOCOL', 'The voice session could not continue safely. The call ended; no automatic retry will occur.');
    }
  }
  return {
    snapshot,
    start({ consent } = {}) {
      if (consent !== true) return Promise.reject(error('LIVE_CONSENT', 'Explicit consent is required before sending microphone audio to OpenAI.'));
      if (activePhases.has(state.phase) || closing || terminalCleanup || !devicesReleased) return Promise.reject(error('LIVE_BUSY', 'A voice call is already active or its device closure is unconfirmed.'));
      state = fresh(); state.phase = 'connecting'; tasks = new Map(); seen = new Set(); taskController = new AbortController(); teardown = null; closing = null;
      serial = 0; consumedSequence = 0; lostUserSequence = 0; draft = null;
      loudFrames = 0; quietFrames = 0; callerSpeaking = false; resumeAfterMs = Infinity; resumeCandidate = false;
      serverStarted = false; audioReady = false; startupEvents = []; startupBytes = 0;
      const run = ++generation; changed();
      return new Promise((resolve, reject) => {
        readyResolve = resolve; readyReject = reject;
        try {
          key = getApiKey();
          if (typeof key !== 'string' || !key.trim() || /[\r\n]/.test(key)) throw error('LIVE_KEY', 'Set OPENAI_API_KEY in the companion server environment before starting Live voice.');
          socket = connect({ apiKey: key });
          readyTimer = setTimeout(() => void fail('LIVE_START_TIMEOUT', 'The voice session did not become ready in time. No automatic retry will occur.'), startTimeoutMs);
          socket.addEventListener('open', () => {
            if (run !== generation || state.phase !== 'connecting') return;
            try { send({ type: 'session.start', event_id: randomUUID(), session: { model: LIVE_MODEL, instructions: LIVE_INSTRUCTIONS,
              audio: { format: { type: 'audio/pcm', rate: 24000 }, output: { voice: 'marin' } }, delegation: { type: 'client' }, store: false } }); }
            catch { void fail('LIVE_CONNECTION', 'The voice session could not start.'); }
          });
          socket.addEventListener('message', event => { void receive(event.data, run); });
          socket.addEventListener('error', () => { if (run === generation) void fail('LIVE_CONNECTION', 'The voice connection failed. No automatic retry will occur.'); });
          socket.addEventListener('close', () => { if (run === generation && !state.finalized && activePhases.has(state.phase)) void fail('LIVE_UNFINALIZED', 'The connection closed before final usage was confirmed. No automatic retry will occur.'); });
        } catch (cause) { void fail(cause.code === 'LIVE_KEY' ? cause.code : 'LIVE_CONNECTION', cause.code === 'LIVE_KEY' ? cause.message : 'The voice connection could not start.'); }
      });
    },
    async confirmDelegation({ delegationId, draftSha256 } = {}) {
      if (!activePhases.has(state.phase) || ['connecting', 'ending'].includes(state.phase) || !draft || draft.id !== delegationId || draft.sha256 !== draftSha256) {
        throw error('LIVE_DRAFT', 'This transcript confirmation is stale or invalid. Nothing was sent to Codex.');
      }
      const selected = draft, run = generation, task = tasks.get(selected.id);
      // Consume before dispatch: an ambiguous acceptance must never be retried.
      consumedSequence = selected.sequence; draft = null; state.pendingDelegation = null;
      task.status = 'working'; state.phase = 'delegating'; changed();
      try {
        const result = await delegate({ delegationId: selected.id, request: selected.request, signal: taskController.signal });
        if (run !== generation || !activePhases.has(state.phase) || state.phase === 'ending') return snapshot();
        if (result?.status !== 'accepted' || result?.confirmed !== true) throw error('LIVE_DELEGATION', 'Codex did not confirm acceptance.');
        task.status = 'accepted';
      } catch {
        if (run !== generation || !activePhases.has(state.phase) || state.phase === 'ending') return snapshot();
        task.status = 'failed';
      }
      try {
        append('session.commentary.append', selected.id, task.status === 'accepted'
          ? 'Codex accepted the update for the current task. This confirms receipt only; the work is not confirmed complete. Check the Codex chat for progress, results, and any approval prompts.'
          : 'The update could not be confirmed by Codex. Nothing is confirmed complete. Check the Codex chat before sending another update.');
      } catch { await fail('LIVE_CONNECTION', 'Codex receipt could not be returned to the voice service. The call ended; check the Codex chat before sending another update.'); return snapshot(); }
      state.phase = 'listening'; changed(); return snapshot();
    },
    stop() {
      if (closing) return closing;
      if (!activePhases.has(state.phase)) return closeDevices().then(snapshot);
      const wasConnecting = state.phase === 'connecting'; state.phase = 'ending'; changed();
      clearTimeout(readyTimer); readyReject?.(error('LIVE_STOPPED', 'Voice startup was stopped.')); readyReject = null; taskController.abort();
      closing = (async () => {
        try { await closeDevices(); } catch { await fail('LIVE_DEVICE_CLOSE', 'Native audio device closure could not be confirmed.'); return snapshot(); }
        if (wasConnecting || !socket || socket.readyState !== 1) {
          socket?.close(); state.phase = 'ended'; state.stoppedAt = nowIso(); key = ''; changed(); return snapshot();
        }
        await new Promise(resolve => {
          closeResolve = resolve;
          closeTimer = setTimeout(() => { void fail('LIVE_UNFINALIZED', 'Voice ended without confirmed final usage.'); }, closeTimeoutMs);
          try { send({ type: 'session.close' }); } catch { void fail('LIVE_UNFINALIZED', 'Voice ended without confirmed final usage.'); }
        });
        clearTimeout(closeTimer); closeResolve = null; return snapshot();
      })().finally(() => { closing = null; });
      return closing;
    },
    muteMic(value) {
      if (typeof value !== 'boolean' || !activePhases.has(state.phase) || ['connecting', 'ending'].includes(state.phase)) throw error('LIVE_CONTROL', 'Microphone controls require a ready call.');
      // Local dropping takes effect immediately. Never claim remote mute acknowledgment.
      state.micMuted = value; changed(); return snapshot();
    },
    muteAssistant(value) {
      if (typeof value !== 'boolean' || !activePhases.has(state.phase) || state.phase === 'ending') throw error('LIVE_CONTROL', 'Playback controls require an active call.');
      state.assistantMuted = value;
      try { if (value) audio.clear(); } catch { void fail('LIVE_AUDIO', 'Playback could not be muted safely. The call ended.'); }
      changed(); return snapshot();
    },
    interrupt() {
      if (!activePhases.has(state.phase) || ['connecting', 'ending'].includes(state.phase)) throw error('LIVE_CONTROL', 'Interruption requires a ready call.');
      state.playbackSuppressed = true; resumeCandidate = false;
      resumeAfterMs = state.lines.filter(line => line.role === 'user').at(-1)?.endMs ?? 0;
      try {
        audio.clear(); state.phase = 'listening';
        append('session.instructions.append', null, 'Pause speaking and listen to the caller. Existing Codex work continues under its current permissions. Resume naturally for a subsequent reply.');
      } catch { void fail('LIVE_CONNECTION', 'The voice interruption could not be confirmed. The call ended; Codex work continues.'); }
      changed(); return snapshot();
    },
  };
}
