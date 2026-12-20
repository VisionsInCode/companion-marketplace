import { createHash } from 'node:crypto';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { prepareLeagueDirectory, readLeagueJson, withLeagueLock } from './battle-marks.mjs';
import { UUID } from './contract.mjs';
import { replaceJson, under } from './voice-core.mjs';

const DIARY_VERSION = 1;
const TOOL_TURN_POINTS = 1;
const FIRST_SESSION_BONUS = 2;
export const DAILY_TRAINING_CAP = 20;
export const MAX_DIARY_SOURCES = 16_384;
const MAX_DIARY_RECEIPTS = 262_144;
const MAX_DIARY_PAUSES = 4096;
const MAX_DIARY_BYTES = 16 * 1024 * 1024;
const MAX_TURN_ACTIVE_MS = 366 * 24 * 60 * 60 * 1000;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const SHA256_HEX = /^[a-f0-9]{64}$/;
const HASH_KEY = /^(0|[1-9]\d{0,15})$/;
const RECEIPT_ID = /^[A-Za-z0-9_-]{1,256}$/;
const MODEL_ID = /^[A-Za-z0-9][A-Za-z0-9._:/+@-]{0,127}$/;
const USAGE_FIELDS = ['requests', 'inputTokens', 'outputTokens'];
const DAY_FIELDS = ['turns', 'toolTurns', 'helpers', 'activeMs', 'training'];
const PENDING_FIELDS = ['turn', 'root', 'day', 'at', 'inputTokens', 'outputTokens'];
const CAPACITY_ERROR = 'The diary has reached its limit for tracked sessions.';
const RECEIPT_CAPACITY_ERROR = 'The diary has reached its limit for tracked events.';
const READ_ERROR = 'The local diary could not be read.';

const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const count = value => Number.isSafeInteger(value) && value >= 0;
const modelId = value => typeof value === 'string' && MODEL_ID.test(value);
const uuid = value => typeof value === 'string' && UUID.test(value);
const timestamp = value => count(value) && new Date(value).getFullYear() <= 9999;
const fingerprint = value => value === null || typeof value === 'string' && SHA256_HEX.test(value);
const blankDay = () => ({ turns: 0, toolTurns: 0, helpers: 0, activeMs: 0, training: 0, chats: 0, models: {} });
const blankTracking = () => ({ enabled: true, since: null, epoch: 0, sources: {}, receipts: [], dayChats: {}, pauses: [] });

function localDay(date) {
  const pad = value => String(value).padStart(2, '0');
  return `${String(date.getFullYear()).padStart(4, '0')}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function validDay(value) {
  if (typeof value !== 'string' || !DAY.test(value) || value.startsWith('0000')) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
}

function blankDiary(now) {
  return { version: DIARY_VERSION, firstDay: localDay(now), days: {}, updatedAt: now.toISOString(), _tracking: blankTracking() };
}

function capacityError(message = CAPACITY_ERROR) {
  return Object.assign(new Error(message), { code: 'DIARY_CAPACITY' });
}

function invalidDiary() { throw new Error(READ_ERROR); }

function readFields(value, fields) {
  if (!record(value) || !fields.every(field => count(value[field]))) invalidDiary();
  return Object.fromEntries(fields.map(field => [field, value[field]]));
}

function trainingForToolTurns(toolTurns) {
  return toolTurns ? Math.min(DAILY_TRAINING_CAP, toolTurns * TOOL_TURN_POINTS + FIRST_SESSION_BONUS) : 0;
}

function hashedNumber(digest) {
  return digest.readUIntBE(0, 6) * 32 + (digest[6] >>> 3);
}

function digestParts(...parts) {
  const hash = createHash('sha256');
  for (const part of parts) hash.update(part).update('\0');
  return hash.digest();
}

const hashParts = (...parts) => hashedNumber(digestParts(...parts));
const turnKey = (source, id) => digestParts('request_model_turn', source, id).toString('hex');
const rootKey = id => id === undefined ? null : digestParts('request_model_root', id).toString('hex');

function storedSourceKey(key) {
  if (SHA256_HEX.test(key)) return String(hashedNumber(Buffer.from(key, 'hex')));
  if (!HASH_KEY.test(key) || !count(Number(key))) invalidDiary();
  return key;
}

function readHashes(value, limit) {
  if (!Array.isArray(value) || value.length > limit || !value.every(count) || new Set(value).size !== value.length) invalidDiary();
  return value;
}

function readPauses(tracking) {
  if (!Object.hasOwn(tracking, 'pauses')) {
    if (tracking.since === null) {
      if (!tracking.enabled) invalidDiary();
      return [];
    }
    // The earlier schema only kept the last toggle. Keep any unknown historical
    // off time excluded when the diary can no longer recover those intervals.
    return tracking.enabled ? [[0, tracking.since]] : [[tracking.epoch === 1 ? tracking.since : 0, null]];
  }
  const { pauses } = tracking;
  if (!Array.isArray(pauses) || pauses.length > MAX_DIARY_PAUSES) invalidDiary();
  let previous = 0;
  for (let index = 0; index < pauses.length; index++) {
    const interval = pauses[index];
    if (!Array.isArray(interval) || interval.length !== 2) invalidDiary();
    const [from, to] = interval;
    if (!timestamp(from) || from < previous || (to === null ? index !== pauses.length - 1 : !timestamp(to) || to < from)) invalidDiary();
    previous = to;
  }
  if ((pauses.at(-1)?.[1] === null) === tracking.enabled) invalidDiary();
  return pauses;
}

function readModelRequests(tracking, receipts, days) {
  if (!Object.hasOwn(tracking, 'modelRequests')) return {};
  const { modelRequests } = tracking;
  if (!record(modelRequests)) invalidDiary();
  const entries = Object.entries(modelRequests);
  if (entries.length > receipts.length) invalidDiary();
  if (!entries.length) return modelRequests;
  const seen = new Set(receipts);
  for (const [id, entry] of entries) {
    if (!HASH_KEY.test(id) || !seen.has(Number(id))) invalidDiary();
    if (entry === true) continue; // The receipt was already corrected.
    if (!record(entry) || typeof entry.turn !== 'string' || !SHA256_HEX.test(entry.turn) || !fingerprint(entry.root) ||
        typeof entry.day !== 'string' || !Object.hasOwn(days, entry.day) || !timestamp(entry.at) || !count(entry.inputTokens) ||
        !count(entry.outputTokens) || !(entry.resolved === undefined || entry.resolved === true)) invalidDiary();
  }
  return modelRequests;
}

function validateDiary(value) {
  if (!record(value) || value.version !== DIARY_VERSION || !validDay(value.firstDay) || !record(value.days) ||
      typeof value.updatedAt !== 'string' || !Number.isFinite(Date.parse(value.updatedAt))) invalidDiary();
  const days = {};
  for (const [day, entry] of Object.entries(value.days)) {
    if (!validDay(day) || day < value.firstDay) invalidDiary();
    const metrics = readFields(entry, DAY_FIELDS);
    const chats = Object.hasOwn(entry, 'chats') ? entry.chats : 0;
    if (metrics.toolTurns > metrics.turns || !count(chats) || !record(entry.models)) invalidDiary();
    const models = {};
    for (const [id, usage] of Object.entries(entry.models)) {
      if (!modelId(id)) invalidDiary();
      models[id] = { ...usage, ...readFields(usage, USAGE_FIELDS) };
    }
    days[day] = { ...entry, ...metrics, training: trainingForToolTurns(metrics.toolTurns), chats, models };
  }

  const tracking = Object.hasOwn(value, '_tracking') ? value._tracking : blankTracking();
  if (!record(tracking) || typeof tracking.enabled !== 'boolean' || !count(tracking.epoch) ||
      (tracking.since !== null && !timestamp(tracking.since)) || !record(tracking.sources)) invalidDiary();
  const sources = {};
  const entries = Object.entries(tracking.sources);
  if (entries.length > MAX_DIARY_SOURCES) invalidDiary();
  for (const [id, source] of entries) {
    const key = storedSourceKey(id);
    if (Object.hasOwn(sources, key) || !record(source) || !count(source.offset) || typeof source.helperCounted !== 'boolean' ||
        !fingerprint(source.generation ?? null) || !count(source.revision ?? 0) ||
        (source.enrolledAt !== undefined && !timestamp(source.enrolledAt))) invalidDiary();
    sources[key] = { ...source };
  }
  const dayChats = {};
  if (Object.hasOwn(tracking, 'dayChats') && !record(tracking.dayChats)) invalidDiary();
  for (const [day, hashes] of Object.entries(tracking.dayChats ?? {})) {
    if (!Object.hasOwn(days, day) || readHashes(hashes, MAX_DIARY_SOURCES).length > days[day].chats) invalidDiary();
    dayChats[day] = hashes;
  }
  const receipts = readHashes(Object.hasOwn(tracking, 'receipts') ? tracking.receipts : [], MAX_DIARY_RECEIPTS);
  const modelRequests = readModelRequests(tracking, receipts, days);
  const pauses = readPauses(tracking);
  const { enabled, since, epoch } = tracking;
  return { ...value, days, _tracking: { ...tracking, enabled, since, epoch, sources, receipts, dayChats, pauses, modelRequests } };
}

function sourceKey(source) {
  if (typeof source !== 'string' || source.length === 0 || source.length > 256) throw new Error('Invalid diary source.');
  return String(hashedNumber(createHash('sha256').update(source).digest()));
}

function add(current, change) {
  const total = current + change;
  if (!count(total)) throw capacityError('A diary counter has reached its limit.');
  return total;
}

function startedAt(event) {
  return event.startedAt ?? (event.at - event.activeMs);
}

function validEvent(event) {
  if (!record(event) || !timestamp(event.at) || typeof event.id !== 'string' || !RECEIPT_ID.test(event.id)) return false;
  if (event.kind === 'turn') {
    const start = startedAt(event);
    return typeof event.usedTool === 'boolean' && count(event.activeMs) && timestamp(start) && event.activeMs <= event.at - start;
  }
  if (event.kind === 'helper') return true;
  if (!modelId(event.model) || !(event.rootTurnId === undefined || uuid(event.rootTurnId))) return false;
  if (event.kind === 'model_context') return uuid(event.id) && event.model !== 'unknown';
  return event.kind === 'request' && count(event.inputTokens) && count(event.outputTokens) &&
    (event.turnId === undefined ? event.rootTurnId === undefined : uuid(event.turnId)) &&
    (event.contextAt === undefined || timestamp(event.contextAt));
}

function dayRecord(diary, date, thread) {
  if (date < diary.firstDay || (!diary.days[diary.firstDay] && !Object.keys(diary.days).length)) diary.firstDay = date;
  const day = diary.days[date] ??= blankDay();
  const chats = diary._tracking.dayChats[date] ??= [];
  if (!chats.includes(thread)) {
    chats.push(thread);
    day.chats = add(day.chats, 1);
  }
  return day;
}

function recordActiveTime(diary, event, thread) {
  // Implausibly long intervals mustn't expand into many thousands of daily entries.
  if (event.activeMs > MAX_TURN_ACTIVE_MS) return;
  for (let start = event.at - event.activeMs; start < event.at;) {
    const date = new Date(start);
    const midnight = +new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
    const end = Math.min(event.at, midnight);
    const day = dayRecord(diary, localDay(date), thread);
    day.activeMs = add(day.activeMs, end - start);
    start = end;
  }
}

function addModelRequest(day, model, { inputTokens, outputTokens }) {
  const usage = Object.hasOwn(day.models, model) ? day.models[model] : { requests: 0, inputTokens: 0, outputTokens: 0 };
  day.models[model] = { ...usage, requests: add(usage.requests, 1), inputTokens: add(usage.inputTokens, inputTokens),
    outputTokens: add(usage.outputTokens, outputTokens) };
}

function moveUnknownRequest(day, model, { inputTokens, outputTokens }, singleton = false) {
  const unknown = day.models.unknown;
  if (!unknown || unknown.requests < 1 || unknown.inputTokens < inputTokens || unknown.outputTokens < outputTokens ||
      singleton && (unknown.requests !== 1 || unknown.inputTokens !== inputTokens || unknown.outputTokens !== outputTokens)) return false;
  addModelRequest(day, model, { inputTokens, outputTokens });
  unknown.requests--;
  unknown.inputTokens -= inputTokens;
  unknown.outputTokens -= outputTokens;
  if (Object.keys(unknown).length === USAGE_FIELDS.length && USAGE_FIELDS.every(field => unknown[field] === 0)) delete day.models.unknown;
  return true;
}

function indexPendingRequest(byTurn, receipt, entry) {
  if (!byTurn.has(entry.turn)) byTurn.set(entry.turn, []);
  byTurn.get(entry.turn).push([receipt, entry]);
}

function attributeModelContext(diary, pending, event) {
  const root = rootKey(event.rootTurnId);
  let changed = false;
  for (const [receipt, entry] of pending ?? []) {
    if (entry.resolved || event.at < entry.at ||
        root !== null && entry.root !== null && root !== entry.root ||
        pausedDuring(diary._tracking.pauses, entry.at, entry.at)) continue;
    if (moveUnknownRequest(diary.days[entry.day], event.model, entry)) {
      if (Object.keys(entry).length === PENDING_FIELDS.length) diary._tracking.modelRequests[receipt] = true;
      entry.resolved = true;
      changed = true;
    }
  }
  return changed;
}

function applyEvent(diary, event, thread, date) {
  const day = dayRecord(diary, date, thread);
  if (event.kind === 'turn') {
    day.turns = add(day.turns, 1);
    recordActiveTime(diary, event, thread);
    if (event.usedTool) {
      day.toolTurns = add(day.toolTurns, 1);
      day.training = trainingForToolTurns(day.toolTurns);
    }
  } else if (event.kind === 'helper') {
    day.helpers = add(day.helpers, 1);
  } else {
    addModelRequest(day, event.model, event);
  }
}

function formatTime(ms) {
  const minutes = ms / 60_000n;
  const hours = minutes / 60n;
  return hours ? `${hours} h ${minutes % 60n} min` : `${minutes} min`;
}

function pausedDuring(pauses, start, end) {
  return pauses.some(([from, to]) => to === null || (from < to && end >= from && start < to));
}

function setPause(pauses, enabled, at) {
  if (enabled) {
    const current = pauses.at(-1);
    if (at <= current[0]) pauses.pop();
    else current[1] = at;
    return;
  }
  let from = at;
  while (pauses.length && pauses.at(-1)[1] >= from) from = Math.min(from, pauses.pop()[0]);
  if (pauses.length >= MAX_DIARY_PAUSES) throw capacityError('The diary has reached its limit for saved settings history.');
  pauses.push([from, null]);
}

function summarize(diary, now, error = null) {
  const todayKey = localDay(now);
  const monday = new Date(+now);
  monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
  const weekStart = localDay(monday);
  const today = diary.days[todayKey] ?? blankDay();
  const week = { training: 0n, chats: new Set(), legacyChats: 0, requests: 0n, time: 0n };
  const allTime = { days: 0, training: 0n, time: 0n };
  const models = new Map();

  for (const [date, day] of Object.entries(diary.days)) {
    if (date > todayKey) continue;
    if (date >= weekStart) {
      for (const chat of diary._tracking.dayChats[date] ?? []) week.chats.add(chat);
      week.legacyChats = Math.max(week.legacyChats, day.chats);
      week.training += BigInt(day.training);
      week.requests += BigInt(day.turns);
      week.time += BigInt(day.activeMs);
    }
    if (day.chats > 0 || DAY_FIELDS.some(field => day[field] > 0) ||
        Object.values(day.models).some(usage => USAGE_FIELDS.some(field => usage[field] > 0))) allTime.days++;
    allTime.training += BigInt(day.training);
    allTime.time += BigInt(day.activeMs);
    for (const [id, usage] of Object.entries(day.models)) {
      if (id === 'unknown' && USAGE_FIELDS.every(field => usage[field] === 0)) continue;
      const total = models.get(id) ?? { requests: 0n, inputTokens: 0n, outputTokens: 0n };
      for (const field of USAGE_FIELDS) total[field] += BigInt(usage[field]);
      models.set(id, total);
    }
  }

  return {
    enabled: diary._tracking.enabled,
    error,
    today: { training: `${today.training} / ${DAILY_TRAINING_CAP}`, chats: String(today.chats), requests: String(today.turns),
      time: formatTime(BigInt(today.activeMs)) },
    week: { training: String(week.training), chats: String(Math.max(week.chats.size, week.legacyChats)),
      requests: String(week.requests), time: formatTime(week.time) },
    allTime: { days: String(allTime.days), training: String(allTime.training), time: formatTime(allTime.time) },
    models: [...models].sort(([a], [b]) => a.localeCompare(b)).map(([id, usage]) => ({ id,
      requests: String(usage.requests), inputTokens: String(usage.inputTokens), outputTokens: String(usage.outputTokens) })),
  };
}

export function createDiaryStore({ dir, localRoot = dirname(dir), storageRoot = dirname(localRoot), now = () => new Date() }) {
  if (![dir, localRoot, storageRoot].every(isAbsolute) ||
      (resolve(dir) !== resolve(localRoot) && !under(localRoot, dir)) ||
      (resolve(localRoot) !== resolve(storageRoot) && !under(storageRoot, localRoot))) {
    throw new Error('The diary folder must be under the companion data root.');
  }
  const file = join(dir, 'diary.json');

  async function access(run) {
    await prepareLeagueDirectory(dir, storageRoot);
    return withLeagueLock(file, async () => {
      const clock = now();
      let value;
      try { value = await readLeagueJson(file, MAX_DIARY_BYTES); }
      catch (error) { if (error.code !== 'ENOENT') throw error; value = blankDiary(clock); }
      return run(validateDiary(value), clock);
    });
  }

  async function save(diary, clock) {
    diary.updatedAt = clock.toISOString();
    if (Buffer.byteLength(JSON.stringify(diary, null, 2)) + 1 > MAX_DIARY_BYTES) {
      throw capacityError('The local diary has reached its file size limit.');
    }
    await replaceJson(file, diary);
  }

  function capacity(diary) {
    if (Object.keys(diary._tracking.sources).length >= MAX_DIARY_SOURCES) return CAPACITY_ERROR;
    if (diary._tracking.receipts.length >= MAX_DIARY_RECEIPTS) return RECEIPT_CAPACITY_ERROR;
    return null;
  }

  async function checkpoint(source) {
    const key = sourceKey(source);
    return access(({ _tracking: tracking }) => {
      const { enabled, since, epoch } = tracking;
      const previous = tracking.sources[key];
      return { enabled, since, epoch, offset: previous?.offset ?? null, helperCounted: previous?.helperCounted ?? false,
        enrolledAt: previous?.enrolledAt ?? null, generation: previous?.generation ?? null, revision: previous?.revision ?? 0 };
    });
  }

  async function advance({ source, offset, end, events, epoch, expectedGeneration = null, generation = null, revision = 0, reset = false }) {
    const key = sourceKey(source);
    if ((offset !== null && !count(offset)) || !count(end) || !count(epoch) || !Array.isArray(events) ||
        !fingerprint(expectedGeneration) || !fingerprint(generation) || !count(revision) || typeof reset !== 'boolean' ||
        (reset && (offset === null || generation === null)) || (!reset && offset !== null && end < offset) ||
        !events.every(validEvent) || (!reset && end === offset && events.some(event =>
          event.kind !== 'request' && event.kind !== 'model_context'))) {
      throw new Error('Invalid diary batch.');
    }
    return access(async (diary, clock) => {
      const tracking = diary._tracking;
      const previous = tracking.sources[key];
      if (!tracking.enabled || tracking.epoch !== epoch || (previous?.offset ?? null) !== offset ||
          (previous?.generation ?? null) !== expectedGeneration || (previous?.revision ?? 0) !== revision) return false;
      if (!reset && expectedGeneration !== null && generation !== expectedGeneration) return false;
      // A cursor cannot be safely evicted: an old chat can be reopened and replayed.
      if (!previous && Object.keys(tracking.sources).length >= MAX_DIARY_SOURCES) throw capacityError();
      const seen = new Set(tracking.receipts);
      const receiptCount = seen.size;
      const byTurn = new Map();
      if (events.some(event => event.kind === 'model_context')) {
        for (const [receipt, entry] of Object.entries(tracking.modelRequests)) {
          if (entry !== true && !entry.resolved) indexPendingRequest(byTurn, receipt, entry);
        }
      }
      let attributed = false;
      let helperCounted = previous?.helperCounted ?? false;
      for (const event of events) {
        const start = event.kind === 'turn' ? startedAt(event) : event.at;
        if (pausedDuring(tracking.pauses, start, event.at) || (event.kind === 'helper' && helperCounted)) continue;
        if (event.kind === 'model_context') {
          const turn = turnKey(source, event.id);
          if (attributeModelContext(diary, byTurn.get(turn), event)) attributed = true;
          continue;
        }
        const receipt = hashParts(event.kind, event.id);
        if (seen.has(receipt)) continue;
        if (seen.size >= MAX_DIARY_RECEIPTS) throw capacityError(RECEIPT_CAPACITY_ERROR);
        seen.add(receipt);
        tracking.receipts.push(receipt);
        if (event.kind === 'helper') helperCounted = true;
        const day = localDay(new Date(event.at));
        const contextPaused = event.contextAt !== undefined && pausedDuring(tracking.pauses, event.contextAt, event.contextAt);
        const counted = contextPaused ? { ...event, model: 'unknown' } : event;
        applyEvent(diary, counted, Number(key), day);
        if (counted.kind === 'request' && counted.model === 'unknown' && counted.turnId !== undefined) {
          const { at, inputTokens, outputTokens } = counted;
          const entry = { turn: turnKey(source, counted.turnId), root: rootKey(counted.rootTurnId),
            day, at, inputTokens, outputTokens };
          tracking.modelRequests[receipt] = entry;
          indexPendingRequest(byTurn, receipt, entry);
        }
      }
      if (!reset && end === offset && generation === expectedGeneration && seen.size === receiptCount && !attributed) return true;
      // Every rewind invalidates stale workers, including a truncated file with
      // the same fingerprint and offsets later reused by the new transcript.
      tracking.sources[key] = { ...previous, offset: end, helperCounted,
        ...(generation === null ? {} : { generation }), ...(reset ? { revision: add(revision, 1) } : {}) };
      await save(diary, clock);
      return true;
    });
  }

  // The legacy ledger cannot prove a receipt's turn or usage itself. Only call
  // after independently verifying the exact local source and both records.
  async function correctLegacyModel({ source, turnId, responseId, at, contextAt, model, inputTokens, outputTokens }) {
    if (!uuid(turnId) || typeof source !== 'string' || !source.startsWith('codex:') || !uuid(source.slice(6)) ||
        !validEvent({ kind: 'request', id: responseId, at, contextAt, model, inputTokens, outputTokens }) ||
        !timestamp(contextAt) || contextAt < at || model === 'unknown') throw new Error('Invalid diary attribution.');
    const key = sourceKey(source);
    const receipt = hashParts('request', responseId);
    const date = localDay(new Date(at));
    return access(async (diary, clock) => {
      const tracking = diary._tracking;
      if (!tracking.enabled || pausedDuring(tracking.pauses, at, at) || pausedDuring(tracking.pauses, contextAt, contextAt) ||
          !Object.hasOwn(tracking.sources, key) || !tracking.dayChats[date]?.includes(Number(key)) ||
          !tracking.receipts.includes(receipt) || Object.hasOwn(tracking.modelRequests, receipt)) return false;
      if (!moveUnknownRequest(diary.days[date], model, { inputTokens, outputTokens }, true)) return false;
      tracking.modelRequests[receipt] = true;
      await save(diary, clock);
      return true;
    });
  }

  async function setEnabled(enabled) {
    if (typeof enabled !== 'boolean') throw new Error('Expected a diary setting.');
    return access(async (diary, clock) => {
      const tracking = diary._tracking;
      if (tracking.enabled !== enabled) {
        setPause(tracking.pauses, enabled, +clock);
        tracking.enabled = enabled;
        tracking.since = +clock;
        tracking.epoch = add(tracking.epoch, 1);
        await save(diary, clock);
      }
      return summarize(diary, clock, capacity(diary));
    });
  }

  async function forPage() {
    try { return await access((diary, clock) => summarize(diary, clock, capacity(diary))); }
    catch {
      const clock = now();
      const diary = blankDiary(clock);
      diary._tracking.enabled = false;
      return summarize(diary, clock, READ_ERROR);
    }
  }

  async function contextForPrompt() {
    const page = await forPage();
    if (!page.enabled) return undefined;
    const days = page.allTime.days === '1' ? 'day' : 'days';
    return `Local diary: ${page.allTime.days} ${days} together, ${page.week.time} together this week, and today's training ${page.today.training}.`;
  }

  return { checkpoint, advance, correctLegacyModel, setEnabled, forPage, contextForPrompt };
}
