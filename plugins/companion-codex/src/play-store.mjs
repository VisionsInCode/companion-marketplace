import { dirname, isAbsolute, join, resolve } from 'node:path';
import { prepareLeagueDirectory, readLeagueJson, withLeagueLock } from './battle-marks.mjs';
import { replaceJson, under } from './voice-core.mjs';

export const DAILY_PLAY_CAP = 5;
export const PLAY_KINDS = Object.freeze(['pet', 'highfive', 'ball', 'bag', 'lift', 'jam', 'snack', 'drill', 'spar']);
export const VALID_CUES = Object.freeze(['balanced', 'heavy-commit', 'open-aggressive', 'edge-guard']);

const PLAY_KIND_SET = new Set(PLAY_KINDS);
const VALID_CUE_SET = new Set(VALID_CUES);
const KEEPSAKE_MILESTONES = [[3, 'mug'], [7, 'dumbbell'], [12, 'cone']];
const MAX_DIARY_BYTES = 16 * 1024 * 1024;
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function localDay(date) {
  const pad = value => String(value).padStart(2, '0');
  return `${String(date.getFullYear()).padStart(4, '0')}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function isLocalDayKey(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function localWeekKey(date) {
  const copy = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = copy.getUTCDay() || 7;
  copy.setUTCDate(copy.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(copy.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((copy - yearStart) / 86_400_000) + 1) / 7);
  return `${copy.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

function cleanShortText(value, maxLen = 140) {
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned ? [...cleaned].slice(0, maxLen).join('') : null;
}

export function keepsakesForBond(bond) {
  return KEEPSAKE_MILESTONES.filter(([threshold]) => bond >= threshold).map(([, id]) => id);
}

export function summarizePlayData(raw, date = new Date()) {
  const days = isObject(raw?.days) ? raw.days : {};
  const meta = isObject(raw?.play) ? raw.play : {};
  const todayKey = localDay(date);
  const weekKey = localWeekKey(date);
  const todayDay = isObject(days[todayKey]) ? days[todayKey] : {};
  const todayPlay = Number.isSafeInteger(todayDay.playTraining) && todayDay.playTraining >= 0
    ? Math.min(DAILY_PLAY_CAP, todayDay.playTraining)
    : 0;
  const bond = Number.isSafeInteger(meta.bond) && meta.bond >= 0 ? meta.bond : 0;
  const keepsakes = keepsakesForBond(bond);
  const savedKeepsakeDates = isObject(meta.keepsakeDates) ? meta.keepsakeDates : {};
  const keepsakeDates = Object.fromEntries(keepsakes
    .filter(id => Object.hasOwn(savedKeepsakeDates, id) && isLocalDayKey(savedKeepsakeDates[id]))
    .map(id => [id, savedKeepsakeDates[id]]));
  const bestStreak = Number.isSafeInteger(meta.bestStreak) && meta.bestStreak >= 0 ? meta.bestStreak : 0;
  const totalDrills = Number.isSafeInteger(meta.totalDrills) && meta.totalDrills >= 0 ? meta.totalDrills : 0;
  const totalSpars = Number.isSafeInteger(meta.totalSpars) && meta.totalSpars >= 0 ? meta.totalSpars : 0;
  const unlockedCues = Array.isArray(meta.unlockedCues)
    ? [...new Set(['balanced', ...meta.unlockedCues.filter(c => typeof c === 'string' && VALID_CUE_SET.has(c))])]
    : ['balanced'];
  const scoutingNotes = Array.isArray(meta.scoutingNotes)
    ? meta.scoutingNotes.filter(n => typeof n === 'string' && n.trim()).slice(0, 12)
    : [];
  const draft = isObject(meta.draftCoaching) ? meta.draftCoaching : {};
  return {
    todayPlay,
    dailyPlayCap: DAILY_PLAY_CAP,
    bond,
    bondLevel: 1 + Math.floor(bond / 5),
    bestStreak,
    totalDrills,
    totalSpars,
    warmedUpThisWeek: meta.warmedUpWeekKey === weekKey,
    keepsakes,
    keepsakeDates,
    unlockedCues,
    scoutingNotes,
    draftCoaching: {
      variationId: typeof draft.variationId === 'string' && draft.variationId.trim() ? draft.variationId.trim() : null,
      cueId: typeof draft.cueId === 'string' && VALID_CUE_SET.has(draft.cueId) ? draft.cueId : null,
    },
  };
}

function ensureCompatibleDay(rawDay) {
  const base = isObject(rawDay) ? rawDay : {};
  return {
    turns: 0,
    toolTurns: 0,
    helpers: 0,
    activeMs: 0,
    training: 0,
    chats: 0,
    models: {},
    ...base,
    models: isObject(base.models) ? base.models : {},
  };
}

function ensureCompatibleBase(existing, dateKey, isoNow) {
  const base = isObject(existing) ? existing : {};
  const firstDay = typeof base.firstDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(base.firstDay)
    ? (dateKey < base.firstDay ? dateKey : base.firstDay)
    : dateKey;
  const tracking = isObject(base._tracking)
    ? base._tracking
    : { enabled: true, since: null, epoch: 0, sources: {}, receipts: [], dayChats: {}, pauses: [] };
  return {
    ...base,
    version: base.version ?? 1,
    firstDay,
    days: isObject(base.days) ? { ...base.days } : {},
    updatedAt: isoNow,
    _tracking: tracking,
  };
}

export function createPlayStore({ dir, localRoot = dirname(dir), storageRoot = dirname(localRoot), now = () => new Date() }) {
  if (![dir, localRoot, storageRoot].every(isAbsolute) ||
      (resolve(dir) !== resolve(localRoot) && !under(localRoot, dir)) ||
      (resolve(localRoot) !== resolve(storageRoot) && !under(storageRoot, localRoot))) {
    throw new Error('The diary folder must be under the companion data root.');
  }
  const file = join(dir, 'diary.json');

  async function readRaw() {
    try {
      const parsed = await readLeagueJson(file, MAX_DIARY_BYTES).catch(error => {
        if (error.message !== 'League file changed before it could be read.') throw error;
        return readLeagueJson(file, MAX_DIARY_BYTES);
      });
      if (!isObject(parsed)) throw new Error('The local diary is unreadable.');
      return parsed;
    } catch (error) {
      if (error?.code === 'ENOENT') return {};
      throw error;
    }
  }

  async function save(value) {
    if (Buffer.byteLength(JSON.stringify(value, null, 2)) + 1 > MAX_DIARY_BYTES) {
      throw new Error('The local diary has reached its file size limit.');
    }
    await replaceJson(file, value);
  }

  async function readPlay() {
    const clock = now();
    const date = clock instanceof Date ? clock : new Date(clock);
    return summarizePlayData(await readRaw(), date);
  }

  async function recordPlay({ kind = 'drill', score = 0, streak = 0, warmedUp = false, scoutingNote = null, unlockedCue = null } = {}) {
    const safeKind = PLAY_KIND_SET.has(kind) ? kind : 'drill';
    await prepareLeagueDirectory(dir, storageRoot);
    return withLeagueLock(file, async () => {
      const clock = now();
      const date = clock instanceof Date ? clock : new Date(clock);
      const dateKey = localDay(date);
      const weekKey = localWeekKey(date);
      const isoNow = date.toISOString();
      const existing = await readRaw();
      const base = ensureCompatibleBase(existing, dateKey, isoNow);
      const rawDay = ensureCompatibleDay(base.days[dateKey]);
      const prevPlay = Number.isSafeInteger(rawDay.playTraining) && rawDay.playTraining >= 0
        ? Math.min(DAILY_PLAY_CAP, rawDay.playTraining)
        : 0;
      const prevSessions = Number.isSafeInteger(rawDay.playSessions) && rawDay.playSessions >= 0 ? rawDay.playSessions : 0;
      const awardsPoint = ['drill', 'spar', 'ball', 'bag', 'lift', 'jam', 'snack'].includes(safeKind) || prevPlay === 0;
      const nextPlay = awardsPoint ? Math.min(DAILY_PLAY_CAP, prevPlay + 1) : prevPlay;

      base.days[dateKey] = {
        ...rawDay,
        playTraining: nextPlay,
        playSessions: prevSessions + 1,
      };

      const prevMeta = isObject(existing.play) ? existing.play : {};
      const bondDelta = safeKind === 'spar' ? 3 : safeKind === 'drill' ? 2 : 1;
      const prevBond = Number.isSafeInteger(prevMeta.bond) && prevMeta.bond >= 0 ? prevMeta.bond : 0;
      const nextBond = prevBond + bondDelta;
      let keepsakeDates = prevMeta.keepsakeDates;
      if (!Object.hasOwn(prevMeta, 'keepsakeDates') || isObject(keepsakeDates)) {
        for (const [threshold, id] of KEEPSAKE_MILESTONES) {
          if (prevBond < threshold && nextBond >= threshold && !Object.hasOwn(keepsakeDates ?? {}, id)) {
            keepsakeDates = { ...keepsakeDates, [id]: dateKey };
          }
        }
      }
      const safeStreak = Number.isSafeInteger(streak) && streak >= 0 ? streak : 0;
      const bestStreak = Math.max(
        Number.isSafeInteger(prevMeta.bestStreak) && prevMeta.bestStreak >= 0 ? prevMeta.bestStreak : 0,
        safeStreak,
      );
      const totalDrills = (Number.isSafeInteger(prevMeta.totalDrills) && prevMeta.totalDrills >= 0 ? prevMeta.totalDrills : 0)
        + (safeKind === 'drill' ? 1 : 0);
      const totalSpars = (Number.isSafeInteger(prevMeta.totalSpars) && prevMeta.totalSpars >= 0 ? prevMeta.totalSpars : 0)
        + (safeKind === 'spar' ? 1 : 0);

      const notes = Array.isArray(prevMeta.scoutingNotes)
        ? prevMeta.scoutingNotes.filter(x => typeof x === 'string')
        : [];
      const cleanNote = cleanShortText(scoutingNote, 140);
      if (cleanNote && !notes.includes(cleanNote)) notes.unshift(cleanNote);

      const cues = new Set(
        Array.isArray(prevMeta.unlockedCues)
          ? prevMeta.unlockedCues.filter(c => typeof c === 'string' && VALID_CUE_SET.has(c))
          : ['balanced'],
      );
      cues.add('balanced');
      if (typeof unlockedCue === 'string' && VALID_CUE_SET.has(unlockedCue)) cues.add(unlockedCue);
      if (totalDrills >= 1) cues.add('heavy-commit');
      if (totalDrills >= 2 || totalSpars >= 1) cues.add('open-aggressive');
      if (nextBond >= 6 || totalSpars >= 2) cues.add('edge-guard');

      const warmedUpWeekKey = (warmedUp || safeKind === 'drill' || safeKind === 'spar')
        ? weekKey
        : (typeof prevMeta.warmedUpWeekKey === 'string' ? prevMeta.warmedUpWeekKey : null);

      const nextFile = {
        ...base,
        play: {
          ...prevMeta,
          bond: nextBond,
          ...(keepsakeDates !== prevMeta.keepsakeDates ? { keepsakeDates } : {}),
          bestStreak,
          totalDrills,
          totalSpars,
          lastScore: Number.isFinite(score) ? Math.max(0, Math.round(score)) : 0,
          warmedUpWeekKey,
          scoutingNotes: notes.slice(0, 12),
          unlockedCues: [...cues],
          updatedAt: isoNow,
        },
      };

      await save(nextFile);
      return {
        playEarned: nextPlay - prevPlay,
        play: summarizePlayData(nextFile, date),
      };
    });
  }

  async function saveDraftCoaching({ variationId = null, cueId = null } = {}) {
    await prepareLeagueDirectory(dir, storageRoot);
    return withLeagueLock(file, async () => {
      const clock = now();
      const date = clock instanceof Date ? clock : new Date(clock);
      const dateKey = localDay(date);
      const isoNow = date.toISOString();
      const existing = await readRaw();
      const base = ensureCompatibleBase(existing, dateKey, isoNow);
      const prevMeta = isObject(existing.play) ? existing.play : {};
      const prevDraft = isObject(prevMeta.draftCoaching) ? prevMeta.draftCoaching : {};
      const nextDraft = {
        ...prevDraft,
        ...(typeof variationId === 'string' && variationId.trim() ? { variationId: variationId.trim().slice(0, 40) } : {}),
        ...(typeof cueId === 'string' && VALID_CUE_SET.has(cueId) ? { cueId } : {}),
        updatedAt: isoNow,
      };
      const nextFile = {
        ...base,
        play: {
          ...prevMeta,
          draftCoaching: nextDraft,
        },
      };
      await save(nextFile);
      return summarizePlayData(nextFile, date);
    });
  }

  return { file, readPlay, recordPlay, saveDraftCoaching };
}
