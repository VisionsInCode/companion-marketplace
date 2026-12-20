import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, realpath, stat } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { threadId, expectedModel, UUID } from './contract.mjs';
import { exchangeBaseline, inspectExchange } from './exchange-transcript.mjs';
import { parseRows, readTranscript, validateSession } from './transcript.mjs';
import { canonicalFinalText, finalText, replaceJson, under, writeJson } from './voice-core.mjs';
import { synthesize } from './voice-worker.mjs';

export const MAX_COMPANION_AUDIO_BYTES = 16 * 1024 * 1024;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const actions = new Set(['status', 'arm', 'poll', 'cancel', 'saved', 'audio']);
const terminal = new Set(['idle', 'ready', 'error', 'cancelled']);
const publicFailure = 'Observation or speech could not be verified. Local evidence is retained; start a new watch explicitly.';
class CompanionFailure extends Error {}

export function validateCompanionConfig(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some(key => !['threadId', 'transcript', 'expectedModel', 'evidenceRoot', 'savedAttempt'].includes(key))) {
    throw new Error('Invalid companion configuration.');
  }
  const config = { threadId: threadId(value.threadId), transcript: value.transcript,
    expectedModel: expectedModel(value.expectedModel), evidenceRoot: value.evidenceRoot,
    ...(value.savedAttempt === undefined ? {} : { savedAttempt: value.savedAttempt }) };
  if (!isAbsolute(config.transcript ?? '') || !config.transcript.toLowerCase().endsWith('.jsonl') ||
      !isAbsolute(config.evidenceRoot ?? '') || !localAncestor(config.evidenceRoot) ||
      (config.savedAttempt !== undefined && (!isAbsolute(config.savedAttempt) || !config.savedAttempt.toLowerCase().endsWith('.json')))) {
    throw new Error('Companion requires exact absolute paths and an evidence root beneath .local.');
  }
  return Object.freeze(config);
}

function localAncestor(path) {
  for (let cursor = dirname(resolve(path)); dirname(cursor) !== cursor; cursor = dirname(cursor)) {
    if (basename(cursor) === '.local') return cursor;
  }
  return null;
}

export async function assertLocalDestination(path, requiredLocalRoot = null) {
  if (!isAbsolute(path)) throw new Error('An absolute ignored .local destination is required.');
  const local = requiredLocalRoot ?? localAncestor(path);
  if (!local || !under(local, path)) throw new Error('Destination must remain beneath the ignored .local directory.');
  // Check existing ancestors before creating anything; symlinks must not escape .local.
  const canonicalLocal = await realpath(local);
  let existing = path;
  for (;;) {
    try {
      const canonical = await realpath(existing);
      if (canonical !== canonicalLocal && !under(canonicalLocal, canonical)) throw new Error('Destination escapes .local through a link.');
      break;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      existing = dirname(existing);
    }
  }
}

function validateControl(args) {
  if (!args || typeof args !== 'object' || Array.isArray(args) ||
      Object.keys(args).some(key => !['action', 'watchId'].includes(key)) || !actions.has(args.action) ||
      (args.watchId !== undefined && !UUID.test(args.watchId))) throw new Error('Invalid companion action.');
}

function matchingPrefix(bytes, baseline) {
  if (bytes.length < baseline.bytes || hash(bytes.subarray(0, baseline.bytes)) !== baseline.sha256) {
    throw new Error('Watch transcript prefix changed.');
  }
}

async function nextInput(config, operation) {
  const bytes = await readTranscript(config.transcript);
  matchingPrefix(bytes, operation.baseline);
  if (operation.inputPrefix) matchingPrefix(bytes, operation.inputPrefix);
  const end = bytes.lastIndexOf(10) + 1;
  new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, end));
  validateSession(parseRows(bytes).rows, config.threadId);
  const suffix = parseRows(bytes.subarray(operation.baseline.bytes));
  const first = suffix.rows.find(row => row?.type === 'response_item' && row.payload?.type === 'message' && row.payload.role === 'user');
  if (!first) return null;
  const blocks = first.payload.content;
  if (!Array.isArray(blocks) || !blocks.length || blocks.some(block => block?.type !== 'input_text' || typeof block.text !== 'string')) {
    throw new Error('Next user message is not canonical text-only input.');
  }
  return { blocks: structuredClone(blocks), text: blocks.map(block => block.text).join(''),
    prefix: { bytes: end, sha256: hash(bytes.subarray(0, end)) } };
}

export async function createCompanion(rawConfig, dependencies = {}) {
  const config = validateCompanionConfig(rawConfig);
  const speak = dependencies.synthesize ?? synthesize;
  await assertLocalDestination(config.evidenceRoot);
  await mkdir(config.evidenceRoot, { recursive: true });
  const binding = join(config.evidenceRoot, 'binding.json');
  try { await writeJson(binding, config); }
  catch (error) {
    if (error.code !== 'EEXIST') throw error;
    if (JSON.stringify(JSON.parse(await readFile(binding, 'utf8'))) !== JSON.stringify(config)) {
      throw new Error('Existing companion evidence has a different immutable binding.');
    }
  }
  // Read only a tiny lifecycle pointer. Never restore prior transcript text or audio.
  let interrupted = false;
  try { interrupted = ['watching', 'working'].includes(JSON.parse(await readFile(join(config.evidenceRoot, 'current.json'), 'utf8')).phase); }
  catch (error) { if (error.code !== 'ENOENT') throw new Error('Companion lifecycle evidence is unreadable.'); }
  let state = { phase: 'idle', watchId: null, threadId: config.threadId, expectedModel: config.expectedModel,
    savedAvailable: Boolean(config.savedAttempt), source: null,
    ...(interrupted ? { error: 'A previous watch was interrupted. Arm a new watch explicitly; nothing will be replayed.' } : {}) };
  let current = null;
  let starting = false;
  const inFlight = new Set();
  let writes = Promise.resolve();
  const snapshot = () => structuredClone(state);
  const valid = operation => current === operation && !operation.cancelled;
  const persist = (operation, event, extra = {}) => {
    const savedState = snapshot();
    const record = { at: new Date().toISOString(), event, ...extra, state: savedState };
    writes = writes.then(async () => {
      await mkdir(operation.directory, { recursive: true });
      await writeJson(join(operation.directory, `${event}-${randomUUID()}.json`), record);
      await replaceJson(join(config.evidenceRoot, 'current.json'), { watchId: operation.id, phase: savedState.phase });
    });
    return writes;
  };
  const fail = async (operation, error) => {
    if (!valid(operation)) return;
    state.phase = 'error'; state.error = error instanceof CompanionFailure ? error.message : publicFailure;
    await writeJson(join(operation.directory, `exception-${randomUUID()}.json`), {
      name: error?.name ?? 'Error', message: String(error?.message ?? error), stack: error?.stack ?? null,
    });
    await persist(operation, 'error');
  };
  const schedule = (operation, work) => {
    operation.busy = true;
    const pending = (async () => {
      try { await work(); }
      catch (error) { await fail(operation, error); }
      finally { operation.busy = false; }
    })();
    inFlight.add(pending);
    // A failed evidence write is terminal too; never leak an unhandled rejection.
    pending.catch(() => { if (valid(operation)) { state.phase = 'error'; state.error = publicFailure; } })
      .finally(() => inFlight.delete(pending));
  };
  const complete = async (operation, observation) => {
    if (!valid(operation)) return;
    state.executionModel = observation.executionModel;
    await writeJson(join(operation.directory, `observation-${randomUUID()}.json`), observation);
    if (!valid(operation)) return;
    if (observation.ambiguous || observation.aborted) throw new CompanionFailure('The watched exchange is ambiguous or aborted. Speech is blocked; arm a new watch explicitly.');
    if (!observation.completed) {
      if (operation.source === 'saved') throw new CompanionFailure('The saved exchange is not canonically complete. Speech is blocked.');
      state.phase = 'watching';
      await persist(operation, 'waiting');
      return;
    }
    const original = canonicalFinalText(observation);
    state.finalText = original;
    await writeJson(join(operation.directory, 'canonical-final.json'), { text: original, messages: observation.finalAnswerMessages });
    if (!valid(operation)) return;
    if (observation.executionModel.status !== 'match') {
      throw new CompanionFailure('Execution-model evidence does not match the configured expectation. Speech is blocked; canonical text is retained.');
    }
    let exact;
    try { exact = finalText(observation); } // Completion + execution model + exact UTF-8, without an output length limit.
    catch { throw new CompanionFailure('Canonical final text cannot roundtrip exactly through UTF-8. Speech is blocked; original JSON evidence is retained.'); }
    await writeJson(join(operation.directory, 'synthesis-started.json'), { at: new Date().toISOString(), watchId: operation.id });
    if (!valid(operation)) return;
    await persist(operation, 'synthesizing');
    if (!valid(operation)) return;
    // The one durable reservation is never recovered, retried or replayed after restart.
    await speak(exact, join(operation.directory, 'speech'));
    if (!valid(operation)) return;
    const audioPath = join(operation.directory, 'speech.wav');
    const size = (await stat(audioPath)).size;
    if (!valid(operation)) return;
    if (size > MAX_COMPANION_AUDIO_BYTES) throw new CompanionFailure('The full synthesized WAV exceeds the 16 MiB native delivery limit. Nothing was truncated; audio evidence is retained locally.');
    if (size <= 44) throw new CompanionFailure('Local speech produced no deliverable WAV audio. Text and diagnostics are retained.');
    const audio = await readFile(audioPath);
    if (!valid(operation)) return;
    if (audio.length !== size || audio.length > MAX_COMPANION_AUDIO_BYTES || audio.toString('ascii', 0, 4) !== 'RIFF' || audio.toString('ascii', 8, 12) !== 'WAVE') {
      throw new Error('Synthesized WAV is invalid or changed during delivery preparation.');
    }
    operation.audio = audio;
    state.phase = 'ready';
    await persist(operation, 'ready', { audioBytes: audio.length, audioSha256: hash(audio) });
  };
  const inspectWatch = async operation => {
    const next = await nextInput(config, operation);
    if (!valid(operation)) return;
    if (next && operation.inputText === undefined) {
      operation.inputText = next.text; operation.inputPrefix = next.prefix;
      state.inputText = next.text;
      await writeJson(join(operation.directory, 'canonical-input.json'), { blocks: next.blocks, text: next.text, prefix: next.prefix });
      if (!valid(operation)) return;
    }
    const observation = await inspectExchange({ ...config, baseline: operation.baseline, inputText: operation.inputText ?? '' });
    if (!valid(operation)) return;
    await complete(operation, observation);
  };
  const inspectSaved = async operation => {
    const attemptBytes = await readFile(config.savedAttempt);
    const attempt = JSON.parse(attemptBytes.toString('utf8'));
    if (!valid(operation)) return;
    if (attempt.threadId !== config.threadId || attempt.transcript !== config.transcript || attempt.expectedModel !== config.expectedModel ||
        typeof attempt.inputText !== 'string' || !Number.isSafeInteger(attempt.baseline?.bytes) || attempt.baseline.bytes <= 0 ||
        !/^[a-f0-9]{64}$/.test(attempt.baseline.sha256 ?? '')) throw new Error('Saved exchange binding or baseline differs from companion configuration.');
    operation.baseline = attempt.baseline; operation.inputText = attempt.inputText;
    state.inputText = attempt.inputText;
    await writeJson(join(operation.directory, 'saved-source.json'), { path: config.savedAttempt, sha256: hash(attemptBytes), baseline: attempt.baseline });
    if (!valid(operation)) return;
    const next = await nextInput(config, operation);
    if (!next || next.text !== attempt.inputText) throw new Error('Saved canonical input differs from original attempt.');
    await writeJson(join(operation.directory, 'canonical-input.json'), { blocks: next.blocks, text: next.text, prefix: next.prefix });
    if (!valid(operation)) return;
    await complete(operation, await inspectExchange(attempt));
  };
  const start = async source => {
    if (starting || inFlight.size || !terminal.has(state.phase)) throw new Error('A companion operation is already active.');
    if (source === 'saved' && !config.savedAttempt) throw new Error('No saved verification exchange is configured.');
    starting = true;
    const id = randomUUID();
    const operation = { id, source, cancelled: false, busy: false, directory: join(config.evidenceRoot, `watch-${id}`) };
    current = operation;
    state = { phase: 'working', watchId: id, threadId: config.threadId, expectedModel: config.expectedModel,
      savedAvailable: Boolean(config.savedAttempt), source };
    try {
      await mkdir(operation.directory, { recursive: true });
      if (!valid(operation)) return snapshot();
      await persist(operation, 'started');
      if (!valid(operation)) return snapshot();
      if (source === 'watch') {
        operation.baseline = await exchangeBaseline(config.transcript, config.threadId);
        if (!valid(operation)) return snapshot();
        await writeJson(join(operation.directory, 'baseline.json'), operation.baseline);
        if (!valid(operation)) return snapshot();
        state.phase = 'watching'; await persist(operation, 'armed');
      } else {
        schedule(operation, () => inspectSaved(operation));
      }
    } catch (error) { await fail(operation, error); }
    finally { starting = false; }
    return snapshot();
  };
  return {
    status: snapshot,
    // Internal deterministic test seam; not exposed as an MCP action.
    settled: async () => { await Promise.allSettled([...inFlight]); await writes.catch(() => {}); return snapshot(); },
    async control(args) {
      validateControl(args);
      if (args.action === 'status') return snapshot();
      if ((state.watchId !== null && args.watchId !== state.watchId) || (state.watchId === null && args.watchId !== undefined)) {
        throw new Error('Watch identity does not match the current companion operation.');
      }
      if (args.action === 'arm' || args.action === 'saved') return start(args.action === 'arm' ? 'watch' : 'saved');
      if (!current) throw new Error('Arm a watch explicitly first.');
      if (args.action === 'cancel') {
        if (!terminal.has(state.phase)) {
          current.cancelled = true; current.audio = null;
          state.phase = 'cancelled'; state.error = 'Watch cancelled. No further observation or audio delivery will occur.';
          await persist(current, 'cancelled');
        }
        return snapshot();
      }
      if (args.action === 'audio') {
        if (state.phase !== 'ready' || !current.audio) throw new Error('Verified audio is not available for this watch.');
        return { ...snapshot(), audio: { base64: current.audio.toString('base64'), mimeType: 'audio/wav' } };
      }
      if (state.phase === 'watching' && !current.busy) {
        state.phase = 'working';
        schedule(current, () => inspectWatch(current));
      }
      return snapshot();
    },
  };
}
