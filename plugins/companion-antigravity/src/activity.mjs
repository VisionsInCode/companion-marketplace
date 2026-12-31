import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { companionCharacter } from '../assets/art/characters.mjs';
import { unlockDates, visibleDates } from '../assets/art/unlock-dates.mjs';
import {
  computeWeeklyMatchForm,
  DAILY_CREW_CAP,
  MAX_CREW_SPECIES_POINTS,
  pickHelperAnimal,
} from './diary-storybook.mjs';
import { localDateKey, readJsonSafe, writeJsonAtomic } from './storage.mjs';

const STALE_ACTIVITY_MS = 120_000;
const STALE_HELPER_WORKING_MS = 5 * 60_000;
const HELPER_RETENTION_MS = 15_000;
const MAX_TURN_DURATION_MS = 30 * 60_000;
const DAILY_TRAINING_CAP = 20;
const bondLevels = { mug: 3, dumbbell: 8, cone: 15 };
const DAILY_PLAY_CAP = 5;
const PLAY_KINDS = new Set(['pet', 'highfive', 'ball', 'bag', 'lift', 'jam', 'snack', 'drill', 'spar']);
const VALID_CUES = new Set(['balanced', 'heavy-commit', 'open-aggressive', 'edge-guard']);

export function activityFile(dataDir) {
  return join(dataDir, 'activity.json');
}

export function helpersFile(dataDir) {
  return join(dataDir, 'helpers.json');
}

export function diaryFile(dataDir) {
  return join(dataDir, 'user', 'league', 'diary.json');
}

function cleanHelperText(value, fallback, maxLen = 32) {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned ? cleaned.slice(0, maxLen) : fallback;
}

export async function readHelpers(dataDir, now = new Date()) {
  const res = await readJsonSafe(helpersFile(dataDir), 64 * 1024);
  const rawList = res.ok && Array.isArray(res.data?.helpers) ? res.data.helpers : [];
  const nowMs = now.valueOf();
  const kept = [];
  for (const h of rawList) {
    if (!h || typeof h !== 'object' || typeof h.id !== 'string' || !h.id) continue;
    const status = h.status === 'working' || h.status === 'done' || h.status === 'failed' ? h.status : 'working';
    const startedMs = Date.parse(h.startedAt ?? '');
    const endedMs = h.endedAt ? Date.parse(h.endedAt) : NaN;
    if (status === 'working') {
      if (!Number.isFinite(startedMs) || nowMs - startedMs > STALE_HELPER_WORKING_MS) continue;
    } else if (!Number.isFinite(endedMs) || nowMs - endedMs > HELPER_RETENTION_MS) {
      continue;
    }
    kept.push({
      id: h.id.slice(0, 80),
      name: cleanHelperText(h.name, 'Helper', 32),
      role: cleanHelperText(h.role, 'Subagent', 32),
      animal: typeof h.animal === 'string' && h.animal ? h.animal : 'bear',
      status,
      startedAt: Number.isFinite(startedMs) ? h.startedAt : now.toISOString(),
      endedAt: Number.isFinite(endedMs) ? h.endedAt : null,
      look: 'illustrated',
    });
  }
  return kept.slice(0, 12);
}

async function writeHelpers(dataDir, helpers) {
  await writeJsonAtomic(helpersFile(dataDir), { version: 1, helpers: helpers.slice(0, 12) });
}

export async function recordCrewCredit(dataDir, animal, now = new Date()) {
  if (typeof animal !== 'string' || !animal.trim()) return { earned: 0, todayCrew: 0, dailyCrewCap: DAILY_CREW_CAP };
  const file = diaryFile(dataDir);
  const existingRes = await readJsonSafe(file, 512 * 1024);
  const existing = existingRes.ok && existingRes.data && typeof existingRes.data === 'object' && !Array.isArray(existingRes.data)
    ? existingRes.data
    : {};
  const days = existing.days && typeof existing.days === 'object' && !Array.isArray(existing.days)
    ? { ...existing.days }
    : {};
  const dateKey = localDateKey(now);
  const rawDay = days[dateKey] && typeof days[dateKey] === 'object' && !Array.isArray(days[dateKey])
    ? days[dateKey]
    : {};
  const prevCrewDay = Number.isSafeInteger(rawDay.crew) && rawDay.crew >= 0 ? rawDay.crew : 0;
  if (prevCrewDay >= DAILY_CREW_CAP) {
    return { earned: 0, todayCrew: prevCrewDay, dailyCrewCap: DAILY_CREW_CAP };
  }
  const prevCrewMeta = existing.crew && typeof existing.crew === 'object' && !Array.isArray(existing.crew)
    ? existing.crew
    : {};
  const prevTotals = prevCrewMeta.totals && typeof prevCrewMeta.totals === 'object' && !Array.isArray(prevCrewMeta.totals)
    ? { ...prevCrewMeta.totals }
    : {};
  const prevSpeciesPts = Number.isSafeInteger(prevTotals[animal]) && prevTotals[animal] >= 0 ? prevTotals[animal] : 0;
  prevTotals[animal] = Math.min(MAX_CREW_SPECIES_POINTS, prevSpeciesPts + 1);
  const nextCrewDay = Math.min(DAILY_CREW_CAP, prevCrewDay + 1);
  days[dateKey] = {
    ...rawDay,
    crew: nextCrewDay,
  };
  await writeJsonAtomic(file, {
    ...existing,
    version: existing.version ?? 1,
    days,
    crew: {
      ...prevCrewMeta,
      totals: prevTotals,
      updatedAt: now.toISOString(),
    },
  });
  return { earned: 1, todayCrew: nextCrewDay, dailyCrewCap: DAILY_CREW_CAP, animal, points: prevTotals[animal] };
}

export function classifyTool(toolName) {
  const name = typeof toolName === 'string' ? toolName.toLowerCase() : '';
  if (!name) return { toolKind: 'other', toolLabel: 'working' };
  if (name.includes('command') || name.includes('terminal') || name.includes('shell') || name.includes('bash')) {
    return { toolKind: 'terminal', toolLabel: 'running a command' };
  }
  if (name.includes('edit') || name.includes('write') || name.includes('patch') || name.includes('replace')) {
    return { toolKind: 'edit', toolLabel: 'editing code' };
  }
  if (name.includes('search') || name.includes('grep') || name.includes('find') || name.includes('web')) {
    return { toolKind: 'search', toolLabel: 'searching' };
  }
  if (name.includes('browser')) {
    return { toolKind: 'browser', toolLabel: 'browsing' };
  }
  if (name.includes('subagent') || name.includes('swarm') || name.includes('workflow')) {
    return { toolKind: 'subagent', toolLabel: 'leading helpers' };
  }
  if (name.includes('read') || name.includes('view') || name.includes('list')) {
    return { toolKind: 'read', toolLabel: 'reading files' };
  }
  return { toolKind: 'other', toolLabel: 'using a tool' };
}

export function defaultActivity(now = new Date()) {
  return {
    phase: 'idle',
    toolKind: null,
    toolLabel: null,
    activeCount: 0,
    toolCount: 0,
    usedToolInTurn: false,
    turnStartedAt: null,
    conversationHash: null,
    updatedAt: now.toISOString(),
  };
}

function hashConversationId(id) {
  if (typeof id !== 'string' || !id.trim()) return null;
  return createHash('sha256').update(id.trim()).digest('hex').slice(0, 12);
}

export async function readActivity(dataDir, now = new Date()) {
  const res = await readJsonSafe(activityFile(dataDir), 16 * 1024);
  if (!res.ok || !res.data || typeof res.data !== 'object') {
    return defaultActivity(now);
  }
  const raw = res.data;
  const updatedMs = Date.parse(raw.updatedAt);
  if (!Number.isFinite(updatedMs) || now.valueOf() - updatedMs > STALE_ACTIVITY_MS) {
    return {
      ...defaultActivity(now),
      updatedAt: Number.isFinite(updatedMs) ? raw.updatedAt : now.toISOString(),
    };
  }
  return {
    phase: ['idle', 'thinking', 'working'].includes(raw.phase) ? raw.phase : 'idle',
    toolKind: typeof raw.toolKind === 'string' ? raw.toolKind : null,
    toolLabel: typeof raw.toolLabel === 'string' ? raw.toolLabel : null,
    activeCount: Number.isSafeInteger(raw.activeCount) && raw.activeCount >= 0 ? raw.activeCount : 0,
    toolCount: Number.isSafeInteger(raw.toolCount) && raw.toolCount >= 0 ? raw.toolCount : 0,
    usedToolInTurn: raw.usedToolInTurn === true,
    turnStartedAt: typeof raw.turnStartedAt === 'string' ? raw.turnStartedAt : null,
    conversationHash: typeof raw.conversationHash === 'string' ? raw.conversationHash : null,
    updatedAt: raw.updatedAt,
  };
}

function formatDuration(ms) {
  const mins = Math.floor(Math.max(0, ms) / 60_000);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem ? `${hrs}h ${rem}m` : `${hrs}h`;
}

function cleanModelName(name) {
  if (typeof name !== 'string') return null;
  const cleaned = name.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned || cleaned === 'auto') return null;
  return cleaned.slice(0, 64);
}

export async function recordHookEvent(dataDir, payload, { keepDiary = true, mainAnimal = 'cat', now = new Date() } = {}) {
  if (!payload || typeof payload !== 'object') return null;
  const event = String(payload.hookEventName ?? '');
  const current = await readActivity(dataDir, now);
  const nowIso = now.toISOString();
  const convHash = hashConversationId(payload.conversationId);
  const rootConvId = process.env.ANTIGRAVITY_ROOT_CONVERSATION_ID || '';
  const isChildConversation = Boolean(rootConvId && payload.conversationId && payload.conversationId !== rootConvId);
  const toolName = String(payload.toolCall?.name ?? '').toLowerCase();
  const toolId = typeof payload.toolCall?.id === 'string' && payload.toolCall.id.trim() ? payload.toolCall.id.trim().slice(0, 64) : null;
  const toolArgs = payload.toolCall?.args && typeof payload.toolCall.args === 'object' ? payload.toolCall.args : {};
  const friendAnimal = companionCharacter(mainAnimal)?.friend ?? null;

  // Track Illustrated subagent/swarm helpers without storing any prompt or chat text.
  if (
    (event === 'PreToolUse' && (toolName === 'invoke_subagent' || (toolName === 'swarm' && toolArgs.action === 'add')))
    || (event === 'PostToolUse' && (toolName === 'invoke_subagent' || toolName === 'swarm'))
    || (isChildConversation && (event === 'PreToolUse' || event === 'Stop'))
  ) {
    const helpers = await readHelpers(dataDir, now);
    const taken = new Set(helpers.filter(h => h.status === 'working').map(h => h.animal));
    if (event === 'PreToolUse' && toolName === 'invoke_subagent') {
      const id = toolId ? `sub-${toolId}` : `sub-${convHash || 'main'}-${helpers.length}`;
      const name = cleanHelperText(toolArgs.Role || toolArgs.TypeName || 'Helper', 'Helper', 32);
      const role = cleanHelperText(toolArgs.TypeName || 'Subagent', 'Subagent', 32);
      const existingIdx = helpers.findIndex(h => h.id === id);
      const animal = existingIdx >= 0 ? helpers[existingIdx].animal : pickHelperAnimal(name, mainAnimal, taken, friendAnimal);
      const entry = { id, name, role, animal, status: 'working', startedAt: nowIso, endedAt: null, look: 'illustrated' };
      if (existingIdx >= 0) helpers[existingIdx] = entry;
      else helpers.push(entry);
      await writeHelpers(dataDir, helpers);
    } else if (event === 'PreToolUse' && toolName === 'swarm' && toolArgs.action === 'add') {
      const base = cleanHelperText(toolArgs.name || 'worker', 'worker', 24);
      const count = Array.isArray(toolArgs.tasks) && toolArgs.tasks.length > 0
        ? Math.min(4, toolArgs.tasks.length)
        : (Number.isInteger(toolArgs.n) && toolArgs.n > 1 ? Math.min(4, toolArgs.n) : 1);
      for (let i = 0; i < count; i++) {
        const wName = count > 1 ? `${base}-${i + 1}` : base;
        const id = toolId ? `swarm-${toolId}-${i}` : `swarm-${wName}`;
        const existingIdx = helpers.findIndex(h => h.id === id);
        const animal = existingIdx >= 0 ? helpers[existingIdx].animal : pickHelperAnimal(wName, mainAnimal, taken, friendAnimal);
        taken.add(animal);
        const entry = { id, name: wName, role: 'Swarm worker', animal, status: 'working', startedAt: nowIso, endedAt: null, look: 'illustrated' };
        if (existingIdx >= 0) helpers[existingIdx] = entry;
        else helpers.push(entry);
      }
      await writeHelpers(dataDir, helpers);
    } else if (event === 'PostToolUse' && (toolName === 'invoke_subagent' || toolName === 'swarm')) {
      const failed = Boolean(payload.error);
      let changed = false;
      for (let i = 0; i < helpers.length; i++) {
        if ((toolId && (helpers[i].id === `sub-${toolId}` || helpers[i].id.startsWith(`swarm-${toolId}-`)))
          && helpers[i].status === 'working') {
          helpers[i] = { ...helpers[i], status: failed ? 'failed' : 'done', endedAt: nowIso };
          changed = true;
          if (!failed && keepDiary) {
            await recordCrewCredit(dataDir, helpers[i].animal, now);
          }
        }
      }
      if (changed) await writeHelpers(dataDir, helpers);
    } else if (isChildConversation && convHash) {
      const id = `child-${convHash}`;
      const existingIdx = helpers.findIndex(h => h.id === id);
      if (event === 'PreToolUse') {
        const { toolLabel } = classifyTool(toolName);
        const animal = existingIdx >= 0 ? helpers[existingIdx].animal : pickHelperAnimal(id, mainAnimal, taken, friendAnimal);
        const entry = {
          id,
          name: existingIdx >= 0 ? helpers[existingIdx].name : 'Helper',
          role: cleanHelperText(toolLabel, 'Working', 32),
          animal,
          status: 'working',
          startedAt: existingIdx >= 0 ? helpers[existingIdx].startedAt : nowIso,
          endedAt: null,
          look: 'illustrated',
        };
        if (existingIdx >= 0) helpers[existingIdx] = entry;
        else helpers.push(entry);
        await writeHelpers(dataDir, helpers);
      } else if (event === 'Stop' && existingIdx >= 0 && helpers[existingIdx].status === 'working') {
        const failed = Boolean(payload.error);
        helpers[existingIdx] = { ...helpers[existingIdx], status: failed ? 'failed' : 'done', endedAt: nowIso };
        await writeHelpers(dataDir, helpers);
        if (!failed && keepDiary) {
          await recordCrewCredit(dataDir, helpers[existingIdx].animal, now);
        }
      }
    }
  }

  let next = { ...current, updatedAt: nowIso };
  let finishedToolTurn = false;
  let durationMs = 0;

  if (event === 'SessionStart') {
    next = {
      ...defaultActivity(now),
      conversationHash: convHash,
      updatedAt: nowIso,
    };
  } else if (event === 'PreInvocation') {
    const isFreshTurn = payload.invocationNum === 0 || !current.turnStartedAt || current.phase === 'idle';
    next = {
      phase: 'thinking',
      toolKind: null,
      toolLabel: null,
      activeCount: 0,
      toolCount: isFreshTurn ? 0 : (current.toolCount || 0),
      usedToolInTurn: isFreshTurn ? false : current.usedToolInTurn,
      turnStartedAt: isFreshTurn ? nowIso : current.turnStartedAt,
      conversationHash: convHash ?? current.conversationHash,
      updatedAt: nowIso,
    };
  } else if (event === 'PreToolUse') {
    const { toolKind, toolLabel } = classifyTool(payload.toolCall?.name);
    next = {
      phase: 'working',
      toolKind,
      toolLabel,
      activeCount: Math.min(20, (current.activeCount || 0) + 1),
      toolCount: (current.toolCount || 0) + 1,
      usedToolInTurn: true,
      turnStartedAt: current.turnStartedAt ?? nowIso,
      conversationHash: convHash ?? current.conversationHash,
      updatedAt: nowIso,
    };
  } else if (event === 'PostToolUse') {
    const remaining = Math.max(0, (current.activeCount || 1) - 1);
    next = {
      ...current,
      phase: remaining > 0 ? 'working' : 'thinking',
      toolKind: remaining > 0 ? current.toolKind : null,
      toolLabel: remaining > 0 ? current.toolLabel : null,
      activeCount: remaining,
      usedToolInTurn: true,
      updatedAt: nowIso,
    };
  } else if (event === 'PostInvocation') {
    next = {
      ...current,
      phase: 'thinking',
      toolKind: null,
      toolLabel: null,
      activeCount: 0,
      updatedAt: nowIso,
    };
  } else if (event === 'Stop') {
    if (current.turnStartedAt) {
      const elapsed = now.valueOf() - Date.parse(current.turnStartedAt);
      if (Number.isFinite(elapsed) && elapsed > 0) {
        durationMs = Math.min(MAX_TURN_DURATION_MS, elapsed);
      }
    }
    finishedToolTurn = current.usedToolInTurn === true;
    next = {
      ...defaultActivity(now),
      conversationHash: convHash ?? current.conversationHash,
      updatedAt: nowIso,
    };
  }

  await writeJsonAtomic(activityFile(dataDir), next);

  if (event === 'Stop' && keepDiary && finishedToolTurn) {
    await recordDiaryTurn(dataDir, {
      dateKey: localDateKey(now),
      conversationHash: convHash,
      durationMs,
      modelName: cleanModelName(payload.modelName),
    });
  }

  return next;
}

export async function recordDiaryTurn(dataDir, { dateKey, conversationHash, durationMs = 0, modelName = null }) {
  const file = diaryFile(dataDir);
  const existingRes = await readJsonSafe(file, 512 * 1024);
  const existing = existingRes.ok && existingRes.data && typeof existingRes.data === 'object' && !Array.isArray(existingRes.data)
    ? existingRes.data
    : {};
  const days = existing.days && typeof existing.days === 'object' && !Array.isArray(existing.days)
    ? { ...existing.days }
    : {};
  const rawDay = days[dateKey] && typeof days[dateKey] === 'object' && !Array.isArray(days[dateKey])
    ? days[dateKey]
    : {};

  const prevRequests = Number.isSafeInteger(rawDay.requests) && rawDay.requests >= 0 ? rawDay.requests : 0;
  const prevTraining = Number.isSafeInteger(rawDay.training) && rawDay.training >= 0 ? rawDay.training : 0;
  const prevMs = Number.isSafeInteger(rawDay.activeMs) && rawDay.activeMs >= 0 ? rawDay.activeMs : 0;
  const prevChatIds = Array.isArray(rawDay.chatIds) ? rawDay.chatIds.filter(x => typeof x === 'string') : [];
  const chatSet = new Set(prevChatIds);
  if (conversationHash) chatSet.add(conversationHash);

  const earned = prevRequests === 0 ? 3 : 1; // 1 pt per finished tool-using request + 2 bonus on first each local day
  const nextTraining = Math.min(DAILY_TRAINING_CAP, prevTraining + earned);

  const models = rawDay.models && typeof rawDay.models === 'object' && !Array.isArray(rawDay.models)
    ? { ...rawDay.models }
    : {};
  if (modelName) {
    const prevModel = models[modelName] && typeof models[modelName] === 'object' ? models[modelName] : {};
    const prevCount = Number.isSafeInteger(prevModel.requests) && prevModel.requests >= 0 ? prevModel.requests : 0;
    models[modelName] = { ...prevModel, requests: prevCount + 1 };
  }

  days[dateKey] = {
    ...rawDay,
    requests: prevRequests + 1,
    training: nextTraining,
    activeMs: prevMs + Math.max(0, Math.round(durationMs)),
    chatIds: [...chatSet].slice(0, 500),
    models,
  };

  await writeJsonAtomic(file, {
    ...existing,
    version: existing.version ?? 1,
    days,
  });
}

function localWeekKey(date = new Date()) {
  const copy = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = copy.getUTCDay() || 7;
  copy.setUTCDate(copy.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(copy.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((copy - yearStart) / 86_400_000) + 1) / 7);
  return `${copy.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

function cleanShortText(value, maxLen = 120) {
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned ? cleaned.slice(0, maxLen) : null;
}

export async function recordPlaySession(dataDir, {
  kind = 'drill',
  score = 0,
  streak = 0,
  warmedUp = false,
  scoutingNote = null,
  unlockedCue = null,
  now = new Date(),
} = {}) {
  const safeKind = PLAY_KINDS.has(kind) ? kind : 'drill';
  const file = diaryFile(dataDir);
  const existingRes = await readJsonSafe(file, 512 * 1024);
  const existing = existingRes.ok && existingRes.data && typeof existingRes.data === 'object' && !Array.isArray(existingRes.data)
    ? existingRes.data
    : {};
  const days = existing.days && typeof existing.days === 'object' && !Array.isArray(existing.days)
    ? { ...existing.days }
    : {};
  const dateKey = localDateKey(now);
  const weekKey = localWeekKey(now);
  const rawDay = days[dateKey] && typeof days[dateKey] === 'object' && !Array.isArray(days[dateKey])
    ? days[dateKey]
    : {};

  const prevPlay = Number.isSafeInteger(rawDay.playTraining) && rawDay.playTraining >= 0 ? rawDay.playTraining : 0;
  const prevPlaySessions = Number.isSafeInteger(rawDay.playSessions) && rawDay.playSessions >= 0 ? rawDay.playSessions : 0;
  const awardsPoint = ['drill', 'spar', 'ball', 'bag', 'lift', 'jam', 'snack'].includes(safeKind) || prevPlay === 0;
  const nextPlay = awardsPoint ? Math.min(DAILY_PLAY_CAP, prevPlay + 1) : prevPlay;

  days[dateKey] = {
    ...rawDay,
    playTraining: nextPlay,
    playSessions: prevPlaySessions + 1,
  };

  const prevMeta = existing.play && typeof existing.play === 'object' && !Array.isArray(existing.play)
    ? existing.play
    : {};
  const bondDelta = safeKind === 'spar' ? 3 : safeKind === 'drill' ? 2 : 1;
  const nextBond = (Number.isSafeInteger(prevMeta.bond) && prevMeta.bond >= 0 ? prevMeta.bond : 0) + bondDelta;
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
  if (cleanNote && !notes.includes(cleanNote)) {
    notes.unshift(cleanNote);
  }

  const cues = new Set(
    Array.isArray(prevMeta.unlockedCues)
      ? prevMeta.unlockedCues.filter(c => typeof c === 'string' && VALID_CUES.has(c))
      : ['balanced'],
  );
  cues.add('balanced');
  if (typeof unlockedCue === 'string' && VALID_CUES.has(unlockedCue)) cues.add(unlockedCue);
  if (totalDrills >= 1) cues.add('heavy-commit');
  if (totalDrills >= 2 || totalSpars >= 1) cues.add('open-aggressive');
  if (nextBond >= 6 || totalSpars >= 2) cues.add('edge-guard');

  const warmedUpWeekKey = (warmedUp || safeKind === 'drill' || safeKind === 'spar')
    ? weekKey
    : (typeof prevMeta.warmedUpWeekKey === 'string' ? prevMeta.warmedUpWeekKey : null);

  await writeJsonAtomic(file, {
    ...existing,
    version: existing.version ?? 1,
    days,
    play: {
      ...prevMeta,
      bond: nextBond,
      keepsakeDates: unlockDates(prevMeta.keepsakeDates, nextBond - bondDelta, nextBond, dateKey, bondLevels),
      bestStreak,
      totalDrills,
      totalSpars,
      lastScore: Number.isFinite(score) ? Math.max(0, Math.round(score)) : 0,
      warmedUpWeekKey,
      scoutingNotes: notes.slice(0, 12),
      unlockedCues: [...cues],
      updatedAt: now.toISOString(),
    },
  });

  return {
    playEarned: nextPlay - prevPlay,
    todayPlay: nextPlay,
    dailyPlayCap: DAILY_PLAY_CAP,
    bond: nextBond,
    warmedUpThisWeek: warmedUpWeekKey === weekKey,
  };
}

export async function saveDraftCoaching(dataDir, { variationId = null, cueId = null, now = new Date() } = {}) {
  const file = diaryFile(dataDir);
  const existingRes = await readJsonSafe(file, 512 * 1024);
  const existing = existingRes.ok && existingRes.data && typeof existingRes.data === 'object' && !Array.isArray(existingRes.data)
    ? existingRes.data
    : {};
  const prevMeta = existing.play && typeof existing.play === 'object' && !Array.isArray(existing.play)
    ? existing.play
    : {};
  const prevDraft = prevMeta.draftCoaching && typeof prevMeta.draftCoaching === 'object'
    ? prevMeta.draftCoaching
    : {};
  const nextDraft = {
    ...prevDraft,
    ...(typeof variationId === 'string' && variationId.trim() ? { variationId: variationId.trim().slice(0, 40) } : {}),
    ...(typeof cueId === 'string' && VALID_CUES.has(cueId) ? { cueId } : {}),
    updatedAt: now.toISOString(),
  };

  await writeJsonAtomic(file, {
    ...existing,
    version: existing.version ?? 1,
    play: {
      ...prevMeta,
      draftCoaching: nextDraft,
    },
  });
  return nextDraft;
}

export async function summarizeDiary(dataDir, { enabled = true, now = new Date() } = {}) {
  const res = await readJsonSafe(diaryFile(dataDir), 512 * 1024);
  const days = res.ok && res.data?.days && typeof res.data.days === 'object' ? res.data.days : {};
  const playMeta = res.ok && res.data?.play && typeof res.data.play === 'object' ? res.data.play : {};
  const crewMeta = res.ok && res.data?.crew && typeof res.data.crew === 'object' ? res.data.crew : {};
  const todayKey = localDateKey(now);
  const weekKey = localWeekKey(now);

  // Build 7-day rolling window ending today (inclusive)
  const weekKeys = new Set();
  for (let i = 0; i < 7; i++) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    weekKeys.add(localDateKey(d));
  }

  let todayTraining = 0, todayPlay = 0, todayCrew = 0, todayChats = 0, todayRequests = 0, todayMs = 0;
  let weekTraining = 0, weekPlay = 0, weekRequests = 0, weekMs = 0;
  const weekChatSet = new Set();
  let allDays = 0, allTraining = 0, allPlay = 0, allMs = 0;
  const modelTotals = new Map();

  for (const [dayKey, day] of Object.entries(days)) {
    if (!day || typeof day !== 'object') continue;
    const req = Number.isSafeInteger(day.requests) && day.requests >= 0 ? day.requests : 0;
    const tr = Number.isSafeInteger(day.training) && day.training >= 0 ? Math.min(DAILY_TRAINING_CAP, day.training) : 0;
    const pl = Number.isSafeInteger(day.playTraining) && day.playTraining >= 0 ? Math.min(DAILY_PLAY_CAP, day.playTraining) : 0;
    const cr = Number.isSafeInteger(day.crew) && day.crew >= 0 ? Math.min(DAILY_CREW_CAP, day.crew) : 0;
    const ms = Number.isSafeInteger(day.activeMs) && day.activeMs >= 0 ? day.activeMs : 0;
    const chatIds = Array.isArray(day.chatIds) ? day.chatIds.filter(x => typeof x === 'string') : [];
    if (req > 0 || tr > 0 || pl > 0) allDays++;
    allTraining += tr;
    allPlay += pl;
    allMs += ms;

    if (dayKey === todayKey) {
      todayTraining = tr;
      todayPlay = pl;
      todayCrew = cr;
      todayRequests = req;
      todayChats = chatIds.length;
      todayMs = ms;
    }
    if (weekKeys.has(dayKey)) {
      weekTraining += tr;
      weekPlay += pl;
      weekRequests += req;
      weekMs += ms;
      for (const c of chatIds) weekChatSet.add(c);
    }
    if (day.models && typeof day.models === 'object') {
      for (const [modelName, info] of Object.entries(day.models)) {
        const count = Number.isSafeInteger(info?.requests) ? info.requests : 0;
        if (count > 0) {
          modelTotals.set(modelName, (modelTotals.get(modelName) ?? 0) + count);
        }
      }
    }
  }

  const bond = Number.isSafeInteger(playMeta.bond) && playMeta.bond >= 0 ? playMeta.bond : 0;
  const keepsakes = Object.keys(bondLevels).filter(id => bond >= bondLevels[id]);

  const unlockedCues = Array.isArray(playMeta.unlockedCues)
    ? playMeta.unlockedCues.filter(c => typeof c === 'string' && VALID_CUES.has(c))
    : ['balanced'];
  if (!unlockedCues.includes('balanced')) unlockedCues.unshift('balanced');

  const models = [...modelTotals.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 10)
    .map(([name, requests]) => ({ name, requests }));

  const rawCrewTotals = crewMeta.totals && typeof crewMeta.totals === 'object' ? crewMeta.totals : {};
  const crewTotals = {};
  for (const [sp, pts] of Object.entries(rawCrewTotals)) {
    if (Number.isSafeInteger(pts) && pts > 0) {
      crewTotals[sp] = Math.min(MAX_CREW_SPECIES_POINTS, pts);
    }
  }
  const topFriends = Object.entries(crewTotals)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 3)
    .map(([sp]) => sp);
  const matchForm = computeWeeklyMatchForm(weekTraining);

  return {
    enabled,
    matchForm,
    crew: {
      todayCrew,
      dailyCrewCap: DAILY_CREW_CAP,
      topFriends,
      totals: crewTotals,
    },
    today: {
      training: `${todayTraining}/${DAILY_TRAINING_CAP}`,
      play: `${todayPlay}/${DAILY_PLAY_CAP}`,
      chats: String(todayChats),
      requests: String(todayRequests),
      time: formatDuration(todayMs),
    },
    week: {
      training: String(weekTraining),
      play: String(weekPlay),
      chats: String(weekChatSet.size),
      requests: String(weekRequests),
      time: formatDuration(weekMs),
    },
    allTime: {
      days: String(allDays),
      training: String(allTraining),
      play: String(allPlay),
      time: formatDuration(allMs),
    },
    play: {
      todayPlay,
      dailyPlayCap: DAILY_PLAY_CAP,
      bond,
      bondLevel: Math.floor(bond / 5) + 1,
      bestStreak: Number.isSafeInteger(playMeta.bestStreak) ? playMeta.bestStreak : 0,
      totalDrills: Number.isSafeInteger(playMeta.totalDrills) ? playMeta.totalDrills : 0,
      totalSpars: Number.isSafeInteger(playMeta.totalSpars) ? playMeta.totalSpars : 0,
      warmedUpThisWeek: playMeta.warmedUpWeekKey === weekKey,
      keepsakes,
      keepsakeDates: visibleDates(playMeta.keepsakeDates, bond, bondLevels),
      unlockedCues,
      scoutingNotes: Array.isArray(playMeta.scoutingNotes)
        ? playMeta.scoutingNotes.filter(x => typeof x === 'string').slice(0, 12)
        : [],
      draftCoaching: playMeta.draftCoaching && typeof playMeta.draftCoaching === 'object'
        ? {
            variationId: typeof playMeta.draftCoaching.variationId === 'string' ? playMeta.draftCoaching.variationId : null,
            cueId: typeof playMeta.draftCoaching.cueId === 'string' ? playMeta.draftCoaching.cueId : null,
          }
        : { variationId: null, cueId: null },
    },
    models,
  };
}
