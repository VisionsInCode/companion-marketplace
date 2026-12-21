import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { UUID } from './contract.mjs';
import { createMeetingDependencies } from './meeting-dependencies.mjs';
import { completeMeetingNote, createMeetingNote, discardMeetingNote, meetingLine, meetingNoteStamp, meetingSpeakerName,
  planMeetingAppend, planMeetingSpeaker, reconcileMeetingNote, reviewMeetingLines } from './meeting-replies.mjs';
import { createMeetingSpeakers } from './meeting-speakers.mjs';
import { plainDirectory, plainPath, plainStateFile } from './microphone-guard.mjs';

export const meetingToolNames = { control: 'handsfree_meeting' };
const setupActions = ['download', 'authorize'];
const starts = ['start', 'continue', 'prepare-speakers', ...setupActions];
const reviewActions = ['review', 'assign-speaker'];
const actions = ['status', ...starts, 'stop', 'heartbeat', ...reviewActions];
export const meetingTools = [{
  name: meetingToolNames.control,
  title: 'Control local meeting notes',
  description: 'App-only. Start and Continue check local speech readiness. Speech and speaker setup require separate gestures and never record. Stop targets one recording. Review and Assign speaker target the owner’s local notes and require an explicit gesture. Status is passive.',
  inputSchema: { type: 'object', properties: {
    action: { type: 'string', enum: actions },
    frontendId: { type: 'string', pattern: UUID.source },
    meetingId: { type: 'string', pattern: UUID.source },
    explicitUser: { type: 'boolean', const: true },
    reviewId: { type: 'string', pattern: UUID.source },
    page: { type: 'integer', minimum: 1 },
    lineId: { type: 'integer', minimum: 1 },
    version: { type: 'integer', minimum: 0 },
    speaker: { type: 'string', minLength: 1, maxLength: 60 },
  }, required: ['action', 'frontendId'], additionalProperties: false },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  _meta: { ui: { visibility: ['app'] } },
}];

export function validMeetingArguments(name, args) {
  if (name !== meetingToolNames.control || !args || typeof args !== 'object' || Array.isArray(args) ||
      Object.keys(args).some(key => !Object.hasOwn(meetingTools[0].inputSchema.properties, key)) ||
      !actions.includes(args.action) || typeof args.frontendId !== 'string' || !UUID.test(args.frontendId)) return false;
  const { reviewId, page, lineId, version, speaker } = args;
  if (reviewActions.includes(args.action)) {
    if (args.meetingId !== undefined || args.explicitUser !== true || typeof reviewId !== 'string' || !UUID.test(reviewId) ||
        (page !== undefined && (!Number.isSafeInteger(page) || page < 1))) return false;
    if (args.action === 'review') return lineId === undefined && version === undefined && speaker === undefined;
    return Number.isSafeInteger(lineId) && lineId >= 1 && Number.isSafeInteger(version) && version >= 0 &&
      typeof speaker === 'string' && speaker.length <= 60 && speaker.trim() === speaker && meetingSpeakerName.test(speaker);
  }
  if ([reviewId, page, lineId, version, speaker].some(value => value !== undefined)) return false;
  const current = ['continue', 'stop', 'heartbeat'].includes(args.action);
  const explicit = starts.includes(args.action) || args.action === 'stop';
  return (current ? typeof args.meetingId === 'string' && UUID.test(args.meetingId) : args.meetingId === undefined) &&
    (explicit ? args.explicitUser === true : args.explicitUser === undefined);
}

const active = new Set(['preparing', 'starting', 'recording', 'stopping']);
const reviewable = new Set(['recording', 'stopping', 'paused', 'saved']);
const idle = { state: 'idle', message: 'Ask everyone before you record. Meeting notes are saved on this device.' };
const unownedPause = { state: 'idle', message: 'The previous notes have no verified chat. Start a new meeting to record more notes.' };
const unavailable = { state: 'unavailable', message: 'Local meeting notes require Windows x64 or macOS with on-device recognition.' };
const failed = { state: 'error', message: 'Meeting notes could not finish. Check the local recording and speech settings before starting again.' };
const interrupted = 'Meeting recording ended unexpectedly. Notes already written are kept on this device.';
const paused = 'The recording panel disconnected. Use Continue here to add to these notes.';
const saved = 'Meeting notes were saved on this device.';
const changed = 'The saved file changed. Its contents are kept as found. Start a new meeting to record more notes.';
const quarantineMs = 4000; // Both native capture workers close themselves within 3.6s without a lease.
const meetingHost = record => {
  const host = record?.reviewOwner?.threadId;
  return typeof host === 'string' && UUID.test(host) ? host : null;
};

async function openState(directory, create, readOnly = false) {
  if (!await plainDirectory(directory, create)) return null;
  const path = join(directory, 'state.sqlite');
  const lockPath = join(directory, 'recording.sqlite');
  if (!await plainStateFile(path, create) || !await plainStateFile(lockPath, create)) return null;
  for (const file of [path, lockPath]) {
    for (const suffix of ['-journal', '-wal', '-shm']) await plainPath(file + suffix, false);
  }
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(path, { readOnly });
  let read, write;
  try {
    db.exec('PRAGMA busy_timeout=500');
    if (create) db.exec('CREATE TABLE IF NOT EXISTS meeting (slot INTEGER PRIMARY KEY CHECK(slot=1), record TEXT NOT NULL)');
    read = db.prepare('SELECT record FROM meeting WHERE slot=1');
    if (!readOnly) write = db.prepare('INSERT INTO meeting VALUES (1, ?) ON CONFLICT(slot) DO UPDATE SET record=excluded.record');
  } catch (error) { db.close(); throw error; }
  const get = () => JSON.parse(read.get()?.record ?? 'null');
  if (readOnly) return { get, close: () => db.close() };
  return {
    get,
    edit(change) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const prior = get(), value = change(prior);
        if (value !== prior) write.run(JSON.stringify(value));
        db.exec('COMMIT');
        return value;
      } catch (error) { db.exec('ROLLBACK'); throw error; }
    },
    acquire() {
      // A process-owned lock excludes competing recorders even if their panel
      // leases expired. Stop and heartbeats use the separate state database.
      const lock = new DatabaseSync(lockPath);
      try { lock.exec('PRAGMA busy_timeout=0; PRAGMA journal_mode=MEMORY; BEGIN IMMEDIATE'); }
      catch (error) {
        lock.close();
        if ((error.errcode & 0xff) === 5) return null;
        throw error;
      }
      return () => lock.close();
    },
    close: () => db.close(),
  };
}

const clock = ms => {
  const seconds = Math.floor(ms / 1000);
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(value => String(value).padStart(2, '0')).join(':');
};

function collectSpeech(emit) {
  let buffered = [], frames = 0, voiced = 0, quiet = 0;
  let firstVoiced = 0, lastVoiced = 0, priorUtteranceEnd = -Infinity;
  function flush() {
    // Keep a 120 ms reply within one second of a previous utterance for transcription.
    if (voiced >= 10 || (voiced >= 6 && firstVoiced - priorUtteranceEnd <= 50)) {
      emit(Buffer.concat(buffered), (frames - buffered.length) * 20, voiced);
      priorUtteranceEnd = lastVoiced;
    }
    buffered = []; voiced = 0; quiet = 0;
  }
  return {
    flush,
    get durationMs() { return frames * 20; },
    push(frame) {
      let sum = 0;
      for (let offset = 0; offset < frame.length; offset += 2) sum += frame.readInt16LE(offset) ** 2;
      const speech = sum >= frame.length / 2 * (32768 * 0.012) ** 2;
      frames++;
      buffered.push(frame);
      if (speech) {
        if (!voiced) firstVoiced = frames;
        voiced++; quiet = 0; lastVoiced = frames;
      }
      else quiet++;
      if (!voiced && buffered.length > 10) buffered.shift();
      if (buffered.length >= 600 || (voiced && quiet >= 25)) flush();
    },
  };
}

export function createMeetingProtocol({ projectRoot, dependencies = createMeetingDependencies({ projectRoot }),
  now = Date.now, leaseMs = 8000, pollMs = 250 } = {}) {
  const directory = dependencies.localRoot && join(dependencies.localRoot, 'user', 'meetings');
  const setupAction = dependencies.downloadBytes ? 'download' : 'authorize';
  const instance = randomUUID();
  let op, store, opening, closed = false, speakersPrepared = false;

  async function storage(create) {
    if (store) return store;
    if (opening) await opening;
    if (store || closed) return store;
    const check = openState(directory, create);
    opening = check;
    try { store = await check; return store; }
    finally { if (opening === check) opening = null; }
  }
  const own = (record, panel) => record?.instance === instance && record.frontendId === panel;
  const ownsReview = (record, panel, threadId) => threadId && record?.reviewOwner?.instance === instance &&
    record.reviewOwner.frontendId === panel && record.reviewOwner.threadId === threadId;
  const edit = (id, change) => store.edit(record => record?.id === id ? change(record) : record);
  const patch = (id, update) => edit(id, record => ({ ...record, ...update }));
  const finished = (record, state, message, { safeAfter = 0, needsSetup = false } = {}) => ({
    state, message, safeAfter, needsSetup, file: record.file, lines: record.lines,
    elapsedMs: record.elapsedMs, id: state === 'paused' ? record.id : null,
    reviewId: record.reviewId, reviewOwner: record.reviewOwner, noteStamp: record.noteStamp,
    firstLabeledLine: record.firstLabeledLine, lineVersions: record.lineVersions, nextSpeaker: record.nextSpeaker,
    pendingNote: record.pendingNote, noteConflict: record.noteConflict, footerWritten: record.footerWritten,
  });
  const restore = (record, state, message, options) =>
    finished(record.resume ?? record, record.resume ? 'paused' : state, message, options);
  const speakerSetupResult = (record, message) => ({ ...(record.speakerReturn ?? idle), message });
  const recover = record => record.action === 'prepare-speakers' ? speakerSetupResult(record, 'Speaker grouping setup ended. You can try preparing it again.') :
    setupActions.includes(record.action) || record.state === 'preparing' ?
    restore(record, 'idle', 'Meeting speech preparation ended. Try preparing the files again.', { needsSetup: true }) :
    finished(record.file ? record : record.resume ?? record, record.file || record.resume ? 'paused' : 'error',
      interrupted, { safeAfter: now() + quarantineMs });

  function readState() {
    const record = store?.get();
    const locallyActive = Boolean(op) && record?.id === op.id;
    const orphaned = active.has(record?.state) && !locallyActive;
    if (!record?.pendingNote && !orphaned && !(record?.state === 'paused' && (record.noteConflict || record.footerWritten))) return record;
    const release = locallyActive ? () => {} : store.acquire();
    if (!release) return record;
    try {
      return store.edit(prior => {
        if (prior?.id !== record.id || prior.reviewId !== record.reviewId) return prior;
        const settled = prior.pendingNote && meetingHost(prior) ? reconcileMeetingNote(directory, prior) : prior;
        if (!locallyActive && settled.noteConflict) return finished(settled, 'error', changed);
        if (!locallyActive && settled.footerWritten) return finished(settled, 'saved', saved);
        return orphaned ? recover(settled) : settled;
      });
    } finally { release(); }
  }

  function writePlannedNote(record, plan) {
    const { digest, changes, write } = plan;
    const id = randomUUID();
    // Commit the expected document hash before touching Markdown. The recording
    // lock excludes another recorder or paused editor until this update settles.
    store.edit(prior => {
      if (prior?.reviewId !== record.reviewId || prior.noteStamp !== record.noteStamp || prior.pendingNote || prior.noteConflict) {
        throw new Error('The saved meeting file changed.');
      }
      return { ...prior, pendingNote: { id, digest, changes } };
    });
    const stamp = write();
    return store.edit(prior => {
      if (prior?.pendingNote?.id !== id) throw new Error('The saved meeting file changed.');
      return completeMeetingNote(prior, stamp);
    });
  }

  function beginStop(operation, reason) {
    if (operation.stopReason) return;
    operation.stopReason = reason;
    if (operation.capture) void operation.capture.close().catch(() => {});
    else operation.abort.abort();
  }

  function checkLease(operation) {
    const record = store.get();
    if (record?.id !== operation.id || record.stopReason) {
      beginStop(operation, record?.stopReason ?? 'closed');
      return;
    }
    if (!['starting', 'recording'].includes(record.state) || now() < record.leaseUntil) return;
    const stopping = edit(operation.id, prior => prior.stopReason ? prior : {
      ...prior, state: 'stopping', stopReason: 'expired', message: 'Closing the microphone and saving local notes.',
    });
    beginStop(operation, stopping?.stopReason ?? 'expired');
  }

  async function recordMeeting(operation) {
    const { id, abort, resume } = operation;
    const file = resume?.file ?? join(directory, `meeting-${new Date(now()).toISOString().replace(/[:.]/g, '-')}-${id}.md`);
    const baseOffset = resume?.elapsedMs ?? 0;
    const speakers = createMeetingSpeakers(dependencies.embedSpeaker, { firstNumber: resume?.nextSpeaker ?? 1 });
    const pending = [];
    let draining, noteStamp, noteCreated = false, hardwareReady = false, lines = resume?.lines ?? 0, problem;
    const fail = error => {
      problem ??= error;
      try {
        edit(id, prior => prior.stopReason ? prior : {
          ...prior, state: 'stopping', stopReason: 'failed', message: 'Closing the microphone and saving available local notes.',
        });
      } catch { /* The local device still must close if its status cannot be persisted. */ }
      beginStop(operation, 'failed');
    };
    function drain() {
      if (draining) return draining;
      draining = (async () => {
        while (pending.length && !problem) {
          const { audio, offset, voiced } = pending.shift();
          const [raw, sample] = await Promise.all([
            dependencies.transcribe(audio, { directory, signal: abort.signal }),
            voiced >= 10 ? speakers.sample(audio, { signal: abort.signal, behind: pending.length >= 2 }) : null,
          ]);
          const text = raw.replace(/[\s\p{Cc}]+/gu, ' ').trim();
          if (!text || text === '[BLANK_AUDIO]') continue;
          const row = meetingLine(clock(baseOffset + offset), speakers.label(sample), text);
          const prior = store.get();
          const changes = { lines: lines + 1, elapsedMs: baseOffset + offset + audio.length / 32, nextSpeaker: speakers.nextNumber };
          writePlannedNote(prior, planMeetingAppend(directory, prior, `${row}\n\n`, changes));
          lines++;
        }
      })().catch(fail).finally(() => { draining = null; });
      return draining;
    }
    const speech = collectSpeech((audio, offset, voiced) => {
      if (pending.length >= 8) return fail(new Error('Local recognition fell behind.'));
      pending.push({ audio, offset, voiced });
      void drain();
    });

    try {
      abort.signal.throwIfAborted();
      if (resume) {
        noteStamp = meetingNoteStamp(directory, file);
        if (resume.noteStamp && noteStamp !== resume.noteStamp) throw new Error('The saved meeting file changed.');
      } else {
        noteStamp = createMeetingNote(directory, file, `# Meeting notes\n\nStarted ${new Date(now()).toLocaleString()}.\n\nAutomatic local transcription. Review for accuracy.\n\n`);
        noteCreated = true;
      }
      checkLease(operation);
      abort.signal.throwIfAborted();
      operation.capture = dependencies.openCapture({
        localRoot: dependencies.localRoot, evidenceDirectory: join(directory, '.capture'),
        allowLease() {
          checkLease(operation);
          return !operation.stopReason;
        },
        onReady() {
          if (operation.stopReason) return;
          hardwareReady = true;
          const state = edit(id, prior => ({ ...prior, file, noteStamp, ...(prior.stopReason ? {} :
            { state: 'recording', message: 'Recording. Notes are written on this device.' }) }));
          if (state?.stopReason) beginStop(operation, state.stopReason);
        },
        onPcm(frame) {
          if (hardwareReady && !operation.stopReason) speech.push(frame);
        },
      });
      await operation.capture.done;
    } catch (error) {
      if (!operation.stopReason || operation.capture) {
        problem ??= error;
        if (operation.capture && !error.deviceClosed) operation.safeAfter = now() + quarantineMs;
      }
    }

    try {
      if (!problem && hardwareReady) speech.flush();
      await draining;
      if (hardwareReady) patch(id, { elapsedMs: baseOffset + speech.durationMs });
      if (hardwareReady && operation.stopReason === 'explicit' && !problem) {
        const prior = store.get();
        writePlannedNote(prior, planMeetingAppend(directory, prior,
          `---\n\nEnded ${new Date(now()).toLocaleString()}. ${lines} transcribed ${lines === 1 ? 'line' : 'lines'}.\n`, { footerWritten: true }));
      }
    } finally {
      if (noteCreated && !hardwareReady) discardMeetingNote(directory, file, noteStamp);
    }
    if (problem) throw problem;
    return hardwareReady;
  }

  async function run(operation) {
    const { id, abort, release, action } = operation;
    const preparing = setupActions.includes(action);
    const interval = setInterval(() => {
      try { checkLease(operation); }
      catch { beginStop(operation, 'failed'); }
    }, pollMs);
    interval.unref?.();
    try {
      if (action === 'prepare-speakers') {
        await dependencies.prepareSpeakers(abort.signal);
        checkLease(operation);
        abort.signal.throwIfAborted();
        speakersPrepared = true;
        edit(id, record => speakerSetupResult(record, 'Local speaker grouping is ready. Brief or uncertain replies can still show ?.'));
        return;
      }
      const readiness = await dependencies.inspect(abort.signal);
      checkLease(operation);
      abort.signal.throwIfAborted();
      if (preparing) {
        if (!readiness.ready && !readiness.needsSetup) {
          edit(id, record => restore(record, 'error', readiness.message ?? failed.message));
          return;
        }
        if (readiness.needsSetup) await dependencies.prepare(abort.signal);
        checkLease(operation);
        abort.signal.throwIfAborted();
        edit(id, record => restore(record, 'idle', localReady(record)));
      } else if (readiness.needsSetup) {
        edit(id, record => restore(record, 'idle', dependencies.downloadBytes ?
          'Download meeting files to enable local transcription.' : 'Allow on-device speech access to enable meeting notes.',
        { needsSetup: true }));
      } else if (!readiness.ready) {
        edit(id, record => restore(record, 'error', readiness.message ?? failed.message));
      } else {
        const recorded = await recordMeeting(operation);
        edit(id, record => {
          if (!recorded) return restore(record, 'idle', record.resume ? paused : idle.message);
          return operation.stopReason === 'explicit' ? finished(record, 'saved', saved) :
            finished(record, 'paused', paused);
        });
      }
    } catch (error) {
      const cancelled = abort.signal.aborted && operation.stopReason !== 'failed';
      if (action === 'prepare-speakers') {
        edit(id, record => speakerSetupResult(record, cancelled ? 'Speaker grouping setup was canceled.' :
          'Speaker grouping could not be prepared. Local transcription and speaker corrections are still available.'));
        return;
      }
      const micUnavailable = ['MICROPHONE_BUSY', 'MICROPHONE_CLOSING'].includes(error?.code);
      const message = cancelled ? idle.message : micUnavailable ? error.message : failed.message;
      edit(id, record => {
        const options = { safeAfter: operation.safeAfter, needsSetup: preparing };
        if (record.file && !preparing && !cancelled) return finished(record, 'paused', message, options);
        return restore(record, cancelled ? 'idle' : 'error', message, options);
      });
    } finally {
      clearInterval(interval);
      try { release(); }
      finally { if (op === operation) op = null; }
    }
  }

  const localReady = record => record.resume ? 'Local speech is ready. Use Continue here to add to these notes.' :
    'Local speech is ready. Press Start to record.';

  function reserve(frontendId, host, action, targetId) {
    const current = readState();
    if (active.has(current?.state) || current?.safeAfter > now()) return current;
    const preparing = setupActions.includes(action);
    const speakerPrep = action === 'prepare-speakers';
    if (preparing && action !== setupAction) return current;
    if (speakerPrep && !dependencies.prepareSpeakers) return current;
    const release = store.acquire();
    if (!release) return store.get();
    let operation;
    try {
      const id = randomUUID();
      const record = store.edit(prior => {
        if (active.has(prior?.state)) return recover(prior);
        if (prior?.safeAfter > now()) return prior;
        if (speakerPrep) return { state: 'preparing', id, instance, frontendId, action, speakerReturn: prior,
          message: 'Preparing local speaker grouping.' };
        const priorHost = meetingHost(prior);
        const resume = prior?.state === 'paused' && priorHost ? prior : null;
        if ((action === 'continue' && resume?.id !== targetId) || (action === 'start' && resume) ||
            (preparing && !prior?.needsSetup)) return prior;
        if (resume && priorHost !== host) return prior;
        if (action === 'continue' && resume?.file) {
          try {
            const stamp = meetingNoteStamp(directory, resume.file);
            if (resume.noteStamp && stamp !== resume.noteStamp) return finished(resume, 'error', changed);
          } catch { return finished(resume, 'error', changed); }
        }
        return { state: preparing ? 'preparing' : 'starting', id, instance, frontendId, action,
          leaseUntil: now() + leaseMs, lines: resume?.lines ?? 0, file: resume?.file ?? null, resume,
          elapsedMs: resume?.elapsedMs ?? 0, needsSetup: preparing,
          reviewId: resume?.reviewId ?? id, reviewOwner: { instance, frontendId, threadId: host },
          noteStamp: resume?.noteStamp, firstLabeledLine: resume?.firstLabeledLine ?? (resume?.lines ?? 0) + 1,
          lineVersions: resume?.lineVersions, nextSpeaker: resume?.nextSpeaker,
          message: preparing ? (action === 'download' ? 'Preparing the pinned meeting speech files.' :
            'Waiting for microphone and speech access.') : 'Checking local speech recognition.' };
      });
      if (record?.id !== id) return record;
      operation = { id: record.id, abort: new AbortController(), release, action, resume: record.resume };
      op = operation;
      operation.done = run(operation).catch(() => {});
      return record;
    } finally { if (!operation) release(); }
  }

  function response(record, frontendId, host) {
    const recordedHost = meetingHost(record);
    const value = record?.state === 'paused' && !recordedHost ? unownedPause : record ?? idle;
    const sameHost = Boolean(recordedHost && recordedHost === host);
    const unavailableResume = value.state === 'paused' && !sameHost;
    return { content: [{ type: 'text', text: 'Local meeting notes state.' }], _meta: { meeting: {
      state: value.state, meetingId: value.id ?? null, owner: own(value, frontendId),
      ...(unavailableResume ? { canContinue: false } : {}),
      needsSetup: Boolean(!unavailableResume && value.needsSetup), ...(!unavailableResume && value.needsSetup && dependencies.downloadBytes ?
        { downloadBytes: dependencies.downloadBytes } : {}),
      ...(dependencies.prepareSpeakers ? { speakerSetupReady: speakersPrepared, speakerDownloadBytes: dependencies.speakerDownloadBytes } : {}),
      ...(value.state === 'preparing' && value.action === 'prepare-speakers' ? { speakerPreparing: true } : {}),
      ...(value.file && ['starting', ...reviewable].includes(value.state) && ownsReview(value, frontendId, host) && value.reviewId ?
        { reviewId: value.reviewId } : {}),
      lines: sameHost ? value.lines ?? 0 : 0, file: sameHost ? value.file ?? null : null,
      message: unavailableResume ? 'Return to the original chat to continue this meeting.' : value.message,
    } } };
  }

  function review(args, frontendId, host) {
    const reviewId = args.reviewId.toLowerCase();
    const response = (status, extra) => ({ content: [{ type: 'text', text: 'Local meeting speaker review.' }],
      _meta: { meetingReview: { reviewId, status, ...extra } } });
    const unavailable = response('unavailable');
    const eligible = record => record?.reviewId === reviewId && reviewable.has(record.state) && record.noteStamp &&
      !record.pendingNote && !record.noteConflict && ownsReview(record, frontendId, host);
    try {
      const current = readState();
      if (!eligible(current)) return unavailable;
      const release = op && op.id === current.id ? () => {} : store.acquire();
      if (!release) return unavailable;
      try {
        const record = store.get();
        if (!eligible(record)) return unavailable;
        if (args.action === 'review') return response('ready', reviewMeetingLines(directory, record, args.page));
        const plan = planMeetingSpeaker(directory, record, args);
        if (!plan) return response('stale');
        const updated = plan.write ? writePlannedNote(record, plan) : record;
        return response('assigned', { lineId: args.lineId, version: updated.lineVersions?.[args.lineId] ?? 0 });
      } finally { release(); }
    } catch { return unavailable; }
  }

  return {
    async canAttach() {
      if (closed) return false;
      if (!dependencies.supported) return true;
      let reader;
      try {
        // The normal status path can reconcile notes and orphaned recordings.
        reader = await openState(directory, false, true);
        const record = reader?.get();
        return !closed && !op && (!record || ['idle', 'saved', 'unavailable'].includes(record.state));
      } catch (error) { return (error?.errcode & 0xff) === 5 ? null : false; }
      finally { reader?.close(); }
    },
    async call(args, hostThreadId) {
      if (!validMeetingArguments(meetingToolNames.control, args)) throw new Error('Invalid meeting control.');
      const frontendId = args.frontendId.toLowerCase(), id = args.meetingId?.toLowerCase();
      const host = typeof hostThreadId === 'string' && UUID.test(hostThreadId) ? hostThreadId.toLowerCase() : null;
      if (closed || !dependencies.supported) return response(unavailable, frontendId, host);
      try {
        await storage(args.action === 'start' || (args.action === 'prepare-speakers' && Boolean(dependencies.prepareSpeakers)));
        if (closed) return response(unavailable, frontendId, host);
        if (reviewActions.includes(args.action)) return review(args, frontendId, host);
        let record = readState();
        if (starts.includes(args.action) && store) record = reserve(frontendId, host, args.action, id);
        else if (args.action === 'stop' && record?.id === id && record.action !== 'prepare-speakers') {
          record = edit(id, prior => active.has(prior.state) && prior.state !== 'stopping' ?
            { ...prior, state: 'stopping', stopReason: 'explicit', message: 'Closing the microphone and saving local notes.' } : prior);
          if (op?.id === id) checkLease(op);
        } else if (args.action === 'heartbeat' && own(record, frontendId) && record.id === id) {
          record = edit(id, prior => ['starting', 'recording'].includes(prior.state) && now() < prior.leaseUntil ?
            { ...prior, leaseUntil: now() + leaseMs } : prior);
        }
        return response(record, frontendId, host);
      } catch { return response(failed, frontendId, host); }
    },
    async close() {
      closed = true;
      if (opening) await opening.catch(() => {});
      if (op) {
        if (op.action !== 'prepare-speakers') {
          try { checkLease(op); } catch { /* Close even when the state store is unavailable. */ }
          beginStop(op, 'closed');
        }
        await op.done;
      }
      store?.close();
      store = null;
    },
  };
}
