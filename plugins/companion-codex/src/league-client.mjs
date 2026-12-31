import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { lstat, rename, unlink } from 'node:fs/promises';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { cleanText, prepareLeagueDirectory, readLeagueJson, withLeagueLock } from './battle-marks.mjs';
import { replaceJson, under, writeJson } from './voice-core.mjs';

export const DEFAULT_LEAGUE_API_ORIGIN = 'https://companionleague.dev';
export const LEAGUE_KNOWN_ANIMALS = Object.freeze([
  'bear', 'cat', 'dog', 'lion', 'mouse', 'octopus', 'owl', 'panda', 'penguin', 'rabbit', 'tiger',
]);
export const LEAGUE_ILLUSTRATED_ANIMALS = Object.freeze([
  'bear', 'cat', 'dog', 'lion', 'mouse', 'octopus', 'owl', 'panda', 'penguin', 'rabbit', 'tiger',
]);
const MAX_LINK_BYTES = 16_384;
const MAX_MARKS_BYTES = 64_000;
const MAX_MARKS_ENTRIES = 50;
const MAX_RESPONSE_BYTES = 512 * 1024;
const COMPANION_ID = /^vc-[a-z2-7]{20}$/;
const LEAGUE_ID = /^[A-Za-z0-9_-]{1,128}$/;
const PORTRAIT_KEY = /^[a-z0-9][a-z0-9-]{0,63}$/;
const PACK_ID = /^[a-z0-9][a-z0-9_-]{0,127}$/;
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,7})?Z$/;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const MOMENT = /^\d{1,2}:[0-5]\d$/;
const REPLAY_PATH = /^\/matches\/[A-Za-z0-9_-]{1,128}(?:\?t=\d{1,5})?$/;
const CHALLENGE_PATH = /^\/(?:challenges|invite)\/[A-Za-z0-9_-]{1,128}$/;
const MAX_CHALLENGES = 30;
const MAX_CHALLENGES_BYTES = 64 * 1024;
const MAX_RIVALRIES = 50;
const ALLOWED_HARNESSES = new Set(['antigravity', 'codex', 'copilot']);
const ALLOWED_COACHING_CUES = new Set(['balanced', 'wait-feint', 'heavy-commit', 'stay-center', 'open-aggressive']);
const ALLOWED_LOOKS = new Set(['illustrated', 'storybook', 'classic']);
const ALLOWED_VIEWS = new Set(['upper', 'head']);
const ALLOWED_SEASONS = new Set(['auto', 'off', 'new-year', 'valentine', 'easter', 'midsummer', 'halloween', 'christmas']);
const SHORT_TOKEN = /^[A-Za-z0-9_-]{1,64}$/;
const MARK_KINDS = new Set(['trophy', 'medal', 'plaster']);
const MARK_TIERS = new Set(['gold', 'silver', 'bronze']);
const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;
const KNOWN_ANIMAL_SET = new Set(LEAGUE_KNOWN_ANIMALS);
const ILLUSTRATED_ANIMAL_SET = new Set(LEAGUE_ILLUSTRATED_ANIMALS);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function cleanDateOnly(value) {
  if (typeof value !== 'string' || !DATE_ONLY.test(value) || value.startsWith('0000')) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value ? value : null;
}

export function leagueMarkId(rawId) {
  if (typeof rawId !== 'string' || rawId.length === 0 || rawId.length > 256 || CONTROL_CHARS.test(rawId)) return null;
  return `lg-${createHash('sha256').update(rawId).digest('hex').slice(0, 16)}`;
}

export function resolveLeagueReplayUrl(replayPath, apiOrigin) {
  if (typeof replayPath !== 'string' || !REPLAY_PATH.test(replayPath)) return null;
  let origin;
  try { origin = parseLeagueApiOrigin(apiOrigin); } catch { return null; }
  let url;
  try { url = new URL(replayPath, origin); } catch { return null; }
  if ((url.protocol !== 'http:' && url.protocol !== 'https:') ||
      url.origin !== origin || url.username || url.password || url.hash) return null;
  const pathAndQuery = `${url.pathname}${url.search}`;
  if (pathAndQuery !== replayPath || url.toString() !== `${origin}${replayPath}`) return null;
  return url.toString();
}

export function mapLeagueMark(rawMark, apiOrigin) {
  if (!object(rawMark)) return null;
  const id = leagueMarkId(rawMark.id);
  const kind = rawMark.kind;
  const event = cleanText(rawMark.event, 60);
  const date = cleanDateOnly(rawMark.date);
  if (!id || !MARK_KINDS.has(kind) || !event || !date) return null;
  if (kind !== 'plaster' && !MARK_TIERS.has(rawMark.tier)) return null;

  const mark = { id, kind, ...(kind !== 'plaster' ? { tier: rawMark.tier } : {}), event, date };
  const result = cleanText(rawMark.result, 40);
  if (result) mark.result = result;
  if (typeof rawMark.moment === 'string' && MOMENT.test(rawMark.moment)) mark.moment = rawMark.moment;
  const story = cleanText(rawMark.story, 160);
  if (story) mark.story = story;
  if (kind === 'plaster') {
    const healsOn = cleanDateOnly(rawMark.healsOn);
    if (healsOn) mark.healsOn = healsOn;
  }
  const replayUrl = resolveLeagueReplayUrl(rawMark.replayPath, apiOrigin);
  if (replayUrl) mark.replayUrl = replayUrl;
  return mark;
}

export function hasIllustratedPortrait(animal) {
  return typeof animal === 'string' && ILLUSTRATED_ANIMAL_SET.has(animal);
}

export function isLeagueId(value) {
  return typeof value === 'string' && LEAGUE_ID.test(value);
}

export function isLeagueEventId(value) {
  return isLeagueId(value) && value !== 'current';
}

export function isPortraitKey(value) {
  return typeof value === 'string' && PORTRAIT_KEY.test(value);
}

export function isIsoUtc(value) {
  return typeof value === 'string' && ISO_UTC.test(value) && Number.isFinite(Date.parse(value));
}

export function isValidAppearancePack(pack) {
  if (pack === null || pack === undefined) return true;
  return object(pack) && typeof pack.packId === 'string' && PACK_ID.test(pack.packId) &&
    Number.isSafeInteger(pack.version) && pack.version >= 1;
}

export function buildAppearancePack(animal) {
  if (!KNOWN_ANIMAL_SET.has(animal)) throw new Error('Invalid companion animal.');
  return ILLUSTRATED_ANIMAL_SET.has(animal) ? { packId: `${animal}-illustrated`, version: 1 } : null;
}

function cleanPublicString(value, max, { allowEmpty = false } = {}) {
  if (typeof value !== 'string' || CONTROL_CHARS.test(value)) return null;
  const trimmed = value.trim();
  if ((!allowEmpty && trimmed.length === 0) || [...trimmed].length > max) return null;
  return trimmed;
}

function cleanSecretToken(value, min = 1, max = 1024) {
  if (typeof value !== 'string' || CONTROL_CHARS.test(value) || value.length < min || value.length > max || /\s/.test(value)) return null;
  return value;
}

export function parseLeagueApiOrigin(raw = process.env.LEAGUE_API_ORIGIN) {
  if (raw === undefined || raw === null) return DEFAULT_LEAGUE_API_ORIGIN;
  if (typeof raw !== 'string') throw new Error('LEAGUE_API_ORIGIN must be an HTTP(S) origin.');
  const trimmed = raw.trim();
  if (trimmed === '') return DEFAULT_LEAGUE_API_ORIGIN;
  if (trimmed.includes('?') || trimmed.includes('#') || trimmed.includes('@') || CONTROL_CHARS.test(trimmed)) {
    throw new Error('LEAGUE_API_ORIGIN must be an HTTP(S) origin without a path, query, hash, or credentials.');
  }
  let url;
  try { url = new URL(trimmed); } catch {
    throw new Error('LEAGUE_API_ORIGIN must be a valid HTTP(S) origin.');
  }
  if ((url.protocol !== 'http:' && url.protocol !== 'https:') ||
      url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('LEAGUE_API_ORIGIN must be an HTTP(S) origin without a path, query, hash, or credentials.');
  }
  return url.origin;
}

function validateLineup(raw, requestedEventId) {
  if (!object(raw) || !isLeagueEventId(raw.eventId)) return null;
  if (requestedEventId && requestedEventId !== 'current' && raw.eventId !== requestedEventId) return null;
  const title = cleanPublicString(raw.title, 120);
  if (!title || !isIsoUtc(raw.startsAt) || !isIsoUtc(raw.cutoffAt) || !Array.isArray(raw.entrants) || raw.entrants.length > 500) {
    return null;
  }
  const entrants = [];
  const seen = new Set();
  for (const item of raw.entrants) {
    if (!object(item) || !isLeagueId(item.companionId) || seen.has(item.companionId)) return null;
    const name = cleanPublicString(item.name, 80);
    const coachName = cleanPublicString(item.coachName, 80, { allowEmpty: true });
    if (!name || coachName === null || !isPortraitKey(item.portraitKey)) return null;
    seen.add(item.companionId);
    entrants.push({
      companionId: item.companionId,
      name,
      coachName,
      portraitKey: item.portraitKey,
      harnesses: sanitizeHarnesses(item.harnesses),
      warmedUp: item.warmedUp === true,
      matchForm: ['active', 'match-fit', 'peak-form'].includes(item.matchForm) ? item.matchForm : null,
      crewFriends: Array.isArray(item.crewFriends) ? item.crewFriends.filter(x => KNOWN_ANIMAL_SET.has(x)).slice(0, 3) : [],
    });
  }
  return { eventId: raw.eventId, title, startsAt: raw.startsAt, cutoffAt: raw.cutoffAt, entrants };
}

function validateCreatePairing(raw, origin) {
  if (!object(raw) || !isLeagueId(raw.pairingId) || !isIsoUtc(raw.expiresAt)) return null;
  if (typeof raw.confirmPath !== 'string' || !raw.confirmPath.startsWith('/') ||
      raw.confirmPath.startsWith('//') || raw.confirmPath.startsWith('/\\') ||
      CONTROL_CHARS.test(raw.confirmPath) || raw.confirmPath.length > 1024) return null;
  const pollToken = cleanSecretToken(raw.pollToken, 16, 1024);
  if (!pollToken) return null;
  let confirmUrl;
  try {
    const resolved = new URL(raw.confirmPath, origin);
    if (resolved.origin !== origin) return null;
    confirmUrl = resolved.toString();
  } catch { return null; }
  return { pairingId: raw.pairingId, confirmPath: raw.confirmPath, confirmUrl, pollToken, expiresAt: raw.expiresAt };
}

function validateExchangeResponse(raw) {
  if (!object(raw)) return null;
  if (raw.status === 'pending') return { status: 'pending' };
  if (raw.status !== 'confirmed') return null;
  const name = cleanPublicString(raw.name, 80);
  const coachName = cleanPublicString(raw.coachName ?? '', 80, { allowEmpty: true });
  const deviceToken = cleanSecretToken(raw.deviceToken, 16, 1024);
  if (!isLeagueId(raw.companionId) || !isLeagueId(raw.pluginLinkId) || !name || coachName === null ||
      !KNOWN_ANIMAL_SET.has(raw.animal) || !isPortraitKey(raw.portraitKey) ||
      !isValidAppearancePack(raw.appearancePack) || !deviceToken || !isIsoUtc(raw.expiresAt)) {
    return null;
  }
  return {
    status: 'confirmed',
    companionId: raw.companionId,
    pluginLinkId: raw.pluginLinkId,
    name,
    coachName,
    animal: raw.animal,
    portraitKey: raw.portraitKey,
    appearancePack: raw.appearancePack ? { packId: raw.appearancePack.packId, version: raw.appearancePack.version } : null,
    deviceToken,
    expiresAt: raw.expiresAt,
  };
}

function validateOwnerEventStatus(raw) {
  if (!object(raw) || !isLeagueEventId(raw.eventId)) return null;
  const coachDisplayName = cleanPublicString(raw.coachDisplayName ?? '', 80, { allowEmpty: true });
  if (coachDisplayName === null || typeof raw.registered !== 'boolean' || typeof raw.isEntered !== 'boolean' ||
      typeof raw.canEnter !== 'boolean' || typeof raw.cutoffPassed !== 'boolean') return null;
  const companionId = raw.companionId === null || raw.companionId === undefined ? null : isLeagueId(raw.companionId) ? raw.companionId : undefined;
  const companionName = raw.companionName === null || raw.companionName === undefined ? null : cleanPublicString(raw.companionName, 80);
  const coachName = raw.coachName === null || raw.coachName === undefined ? null : cleanPublicString(raw.coachName, 80, { allowEmpty: true });
  const portraitKey = raw.portraitKey === null || raw.portraitKey === undefined ? null : isPortraitKey(raw.portraitKey) ? raw.portraitKey : undefined;
  if (companionId === undefined || companionName === null && raw.companionName != null ||
      coachName === null && raw.coachName != null || portraitKey === undefined) return null;
  return {
    eventId: raw.eventId,
    coachDisplayName,
    registered: raw.registered,
    companionId,
    companionName,
    coachName,
    portraitKey,
    isEntered: raw.isEntered,
    canEnter: raw.canEnter,
    cutoffPassed: raw.cutoffPassed,
    variationId: typeof raw.variationId === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(raw.variationId) ? raw.variationId : null,
  };
}

function validateEntryResponse(raw, expectedEventId, expectedCompanionId) {
  if (!object(raw) || raw.eventId !== expectedEventId || raw.companionId !== expectedCompanionId ||
      raw.status !== 'confirmed' || typeof raw.created !== 'boolean') return null;
  return { eventId: raw.eventId, companionId: raw.companionId, status: 'confirmed', created: raw.created };
}

function validateAppearanceResponse(raw, expectedCompanionId) {
  if (!object(raw) || raw.companionId !== expectedCompanionId) return null;
  const name = cleanPublicString(raw.name, 80);
  const coachName = cleanPublicString(raw.coachName ?? '', 80, { allowEmpty: true });
  if (!name || coachName === null || !isPortraitKey(raw.portraitKey) || !isValidAppearancePack(raw.appearancePack)) return null;
  return {
    companionId: raw.companionId,
    name,
    coachName,
    portraitKey: raw.portraitKey,
    appearancePack: raw.appearancePack ? { packId: raw.appearancePack.packId, version: raw.appearancePack.version } : null,
  };
}

export function validateLinkRecord(raw) {
  if (!object(raw) || raw.schemaVersion !== 1 || raw.plugin !== 'codex') return null;
  let apiOrigin;
  try { apiOrigin = parseLeagueApiOrigin(raw.apiOrigin); } catch { return null; }
  if (typeof raw.localCompanionId !== 'string' || !COMPANION_ID.test(raw.localCompanionId)) return null;
  const name = cleanPublicString(raw.name, 80);
  const coachName = cleanPublicString(raw.coachName ?? '', 80, { allowEmpty: true });
  const deviceToken = cleanSecretToken(raw.deviceToken, 16, 1024);
  if (!isLeagueId(raw.companionId) || !isLeagueId(raw.pluginLinkId) || !name || coachName === null ||
      !KNOWN_ANIMAL_SET.has(raw.animal) || !isPortraitKey(raw.portraitKey) ||
      !isValidAppearancePack(raw.appearancePack) || !deviceToken ||
      !isIsoUtc(raw.expiresAt) || !isIsoUtc(raw.linkedAt)) {
    return null;
  }
  return {
    schemaVersion: 1,
    apiOrigin,
    plugin: 'codex',
    localCompanionId: raw.localCompanionId,
    companionId: raw.companionId,
    pluginLinkId: raw.pluginLinkId,
    name,
    coachName,
    animal: raw.animal,
    portraitKey: raw.portraitKey,
    appearancePack: raw.appearancePack ? { packId: raw.appearancePack.packId, version: raw.appearancePack.version } : null,
    deviceToken,
    expiresAt: raw.expiresAt,
    linkedAt: raw.linkedAt,
  };
}

export function sanitizeLeagueLink(record, { authExpired = false, publicEventUrl = null, profileUrl } = {}) {
  if (!record) {
    return {
      linked: false,
      companionId: null,
      name: null,
      coachName: null,
      animal: null,
      portraitKey: null,
      appearancePack: null,
      authExpired: false,
      publicEventUrl,
      profileUrl: null,
    };
  }
  const resolvedProfileUrl = profileUrl !== undefined
    ? profileUrl
    : new URL(`/companions/${encodeURIComponent(record.companionId)}`, record.apiOrigin).toString();
  return {
    linked: true,
    companionId: record.companionId,
    name: record.name,
    coachName: record.coachName,
    animal: record.animal,
    portraitKey: record.portraitKey,
    appearancePack: record.appearancePack ? { packId: record.appearancePack.packId, version: record.appearancePack.version } : null,
    authExpired: Boolean(authExpired),
    publicEventUrl,
    profileUrl: resolvedProfileUrl,
  };
}

async function readBoundedJson(response, limit = MAX_RESPONSE_BYTES) {
  if (!response.body) {
    const text = await response.text();
    if (Buffer.byteLength(text, 'utf8') > limit) throw new Error('League response exceeded size limit.');
    return JSON.parse(text);
  }
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel();
        throw new Error('League response exceeded size limit.');
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const text = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, total));
  return JSON.parse(text);
}

export function resolveChallengeUrl(rawPath, origin) {
  if (typeof rawPath !== 'string') return null;
  try {
    const url = new URL(rawPath, origin);
    if (url.origin !== origin || url.username || url.password || url.search || url.hash) return null;
    if (!CHALLENGE_PATH.test(url.pathname)) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function sanitizeHarnesses(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.filter(h => typeof h === 'string' && ALLOWED_HARNESSES.has(h));
}

export function sanitizeRivalRecord(raw) {
  if (!object(raw)) return null;
  const wins = Number.isInteger(raw.wins) && raw.wins >= 0 ? raw.wins : 0;
  const losses = Number.isInteger(raw.losses) && raw.losses >= 0 ? raw.losses : 0;
  const totalMatches = Number.isInteger(raw.totalMatches) && raw.totalMatches >= 0 ? raw.totalMatches : wins + losses;
  return {
    wins,
    losses,
    totalMatches,
    lastPlayedAt: typeof raw.lastPlayedAt === 'string' ? (cleanPublicString(raw.lastPlayedAt, 64, { allowEmpty: true }) ?? null) : null,
    lastResult: raw.lastResult === 'win' || raw.lastResult === 'loss' ? raw.lastResult : null,
    lastMatchPath: typeof raw.lastMatchPath === 'string' && REPLAY_PATH.test(raw.lastMatchPath) ? raw.lastMatchPath : null,
  };
}

export function sanitizePendingSummary(raw, origin) {
  if (!object(raw) || !isLeagueId(raw.challengeId)) return null;
  const challengeUrl = resolveChallengeUrl(raw.challengePath ?? `/challenges/${raw.challengeId}`, origin);
  if (!challengeUrl) return null;
  return {
    challengeId: raw.challengeId,
    direction: raw.direction === 'incoming' ? 'incoming' : 'outgoing',
    challengeUrl,
    expiresAt: typeof raw.expiresAt === 'string' ? (cleanPublicString(raw.expiresAt, 64, { allowEmpty: true }) ?? '') : '',
  };
}

export function sanitizeRivalry(raw, origin) {
  if (!object(raw) || !isLeagueId(raw.rivalCompanionId)) return null;
  const rivalName = cleanPublicString(raw.rivalName ?? '', 80);
  if (!rivalName) return null;
  const rivalAnimal = KNOWN_ANIMAL_SET.has(raw.rivalAnimal) ? raw.rivalAnimal : 'cat';
  const wins = Number.isInteger(raw.wins) && raw.wins >= 0 ? raw.wins : 0;
  const losses = Number.isInteger(raw.losses) && raw.losses >= 0 ? raw.losses : 0;
  const totalMatches = Number.isInteger(raw.totalMatches) && raw.totalMatches >= 0 ? raw.totalMatches : wins + losses;
  const lastMatchPath = typeof raw.lastMatchPath === 'string' && REPLAY_PATH.test(raw.lastMatchPath) ? raw.lastMatchPath : null;
  return {
    rivalCompanionId: raw.rivalCompanionId,
    rivalName,
    rivalCoachName: cleanPublicString(raw.rivalCoachName ?? '', 80, { allowEmpty: true }) ?? '',
    rivalAnimal,
    rivalPortraitKey: isPortraitKey(raw.rivalPortraitKey) ? raw.rivalPortraitKey : rivalAnimal,
    rivalHarnesses: sanitizeHarnesses(raw.rivalHarnesses),
    rivalOpenToChallenges: raw.rivalOpenToChallenges === true,
    isSeeded: raw.isSeeded === true,
    wins,
    losses,
    totalMatches,
    lastPlayedAt: typeof raw.lastPlayedAt === 'string' ? (cleanPublicString(raw.lastPlayedAt, 64, { allowEmpty: true }) ?? null) : null,
    lastResult: raw.lastResult === 'win' || raw.lastResult === 'loss' ? raw.lastResult : null,
    lastMatchPath,
    lastMatchUrl: lastMatchPath ? resolveLeagueReplayUrl(lastMatchPath, origin) : null,
    pendingChallenge: sanitizePendingSummary(raw.pendingChallenge, origin),
  };
}

export function sanitizeCoachingTip(raw) {
  if (!object(raw)) return null;
  const headline = cleanPublicString(raw.headline ?? '', 120);
  const advice = cleanPublicString(raw.advice ?? '', 260);
  if (!headline || !advice) return null;
  const recommendedCueId = typeof raw.recommendedCueId === 'string' && ALLOWED_COACHING_CUES.has(raw.recommendedCueId)
    ? raw.recommendedCueId
    : null;
  const recommendedCueLabel = recommendedCueId
    ? (cleanPublicString(raw.recommendedCueLabel ?? '', 60, { allowEmpty: true }) || null)
    : null;
  const recommendedVariationId = typeof raw.recommendedVariationId === 'string' && SHORT_TOKEN.test(raw.recommendedVariationId)
    ? raw.recommendedVariationId
    : null;
  const recommendedVariationLabel = recommendedVariationId
    ? (cleanPublicString(raw.recommendedVariationLabel ?? '', 60, { allowEmpty: true }) || null)
    : null;
  return {
    headline,
    advice,
    recommendedCueId,
    recommendedCueLabel,
    recommendedVariationId,
    recommendedVariationLabel,
  };
}

import { normalizeWardrobe, toCompactWardrobe, WARDROBE_ACCENT_IDS, WARDROBE_AURA_IDS, WARDROBE_COAT_IDS } from './handsfree/wardrobe-style.mjs';

const ALLOWED_WARDROBE_ACCENTS = new Set(WARDROBE_ACCENT_IDS);
const ALLOWED_WARDROBE_COATS = new Set(WARDROBE_COAT_IDS);
const ALLOWED_WARDROBE_AURAS = new Set(WARDROBE_AURA_IDS);

function sanitizeWardrobe(raw) {
  if (!object(raw)) return null;
  return normalizeWardrobe(raw);
}

function isValidWardrobePatch(raw) {
  if (!object(raw)) return false;
  return (raw.accent === undefined || raw.accent === null || ALLOWED_WARDROBE_ACCENTS.has(raw.accent))
    && (raw.coat === undefined || raw.coat === null || ALLOWED_WARDROBE_COATS.has(raw.coat))
    && (raw.aura === undefined || raw.aura === null || ALLOWED_WARDROBE_AURAS.has(raw.aura));
}

export function sanitizeCompanionSettings(raw, expectedCompanionId) {
  if (!object(raw) || raw.companionId !== expectedCompanionId) return null;
  const name = cleanPublicString(raw.name ?? '', 80);
  if (!name || !KNOWN_ANIMAL_SET.has(raw.animal) || !isPortraitKey(raw.portraitKey) || !isValidAppearancePack(raw.appearancePack)) {
    return null;
  }
  const look = typeof raw.look === 'string' && ALLOWED_LOOKS.has(raw.look) ? raw.look : 'illustrated';
  const view = typeof raw.view === 'string' && ALLOWED_VIEWS.has(raw.view) ? raw.view : 'upper';
  const season = typeof raw.season === 'string' && ALLOWED_SEASONS.has(raw.season) ? raw.season : 'auto';
  return {
    companionId: raw.companionId,
    name,
    animal: raw.animal,
    portraitKey: raw.portraitKey,
    appearancePack: raw.appearancePack ? { packId: raw.appearancePack.packId, version: raw.appearancePack.version } : null,
    openToChallenges: raw.openToChallenges === true,
    look,
    view,
    season,
    showMarks: raw.showMarks !== false,
    wardrobe: sanitizeWardrobe(raw.wardrobe),
    harnesses: Array.isArray(raw.harnesses) ? raw.harnesses.filter(h => typeof h === 'string' && ['antigravity', 'codex', 'copilot'].includes(h)) : [],
    updatedAt: typeof raw.updatedAt === 'string' ? (cleanPublicString(raw.updatedAt, 64, { allowEmpty: true }) ?? null) : null,
  };
}

export function sanitizeChallengeItem(raw, origin) {
  if (!object(raw)) return null;
  const challengeId = isLeagueId(raw.challengeId) ? raw.challengeId : (isLeagueId(raw.id) ? raw.id : null);
  if (!challengeId) return null;
  const challengerName = cleanPublicString(raw.challengerName ?? raw.fromCompanion ?? '', 80);
  if (!challengerName) return null;
  const isFriendInvite = raw.isFriendInvite === true;
  const fallbackPath = isFriendInvite ? `/invite/${challengeId}` : `/challenges/${challengeId}`;
  const challengeUrl = resolveChallengeUrl(raw.challengePath ?? raw.url ?? fallbackPath, origin);
  if (!challengeUrl) return null;
  const challengerAnimal = KNOWN_ANIMAL_SET.has(raw.challengerAnimal)
    ? raw.challengerAnimal
    : (KNOWN_ANIMAL_SET.has(raw.animal) ? raw.animal : 'cat');
  const targetAnimal = KNOWN_ANIMAL_SET.has(raw.targetAnimal) ? raw.targetAnimal : 'cat';
  const status = ['pending', 'accepted', 'declined', 'expired'].includes(raw.status) ? raw.status : 'pending';
  const matchPath = typeof raw.matchPath === 'string' && REPLAY_PATH.test(raw.matchPath) ? raw.matchPath : null;
  return {
    challengeId,
    challengerCompanionId: isLeagueId(raw.challengerCompanionId) ? raw.challengerCompanionId : null,
    challengerName,
    challengerCoachName: cleanPublicString(raw.challengerCoachName ?? raw.fromCoach ?? '', 80, { allowEmpty: true }) ?? '',
    challengerAnimal,
    challengerPortraitKey: isPortraitKey(raw.challengerPortraitKey) ? raw.challengerPortraitKey : challengerAnimal,
    targetCompanionId: isLeagueId(raw.targetCompanionId) ? raw.targetCompanionId : null,
    targetName: cleanPublicString(raw.targetName ?? raw.toCompanion ?? 'Your companion', 80) ?? 'Your companion',
    targetCoachName: cleanPublicString(raw.targetCoachName ?? '', 80, { allowEmpty: true }) ?? '',
    targetAnimal,
    targetPortraitKey: isPortraitKey(raw.targetPortraitKey) ? raw.targetPortraitKey : targetAnimal,
    arenaName: cleanPublicString(raw.arenaName ?? raw.arena ?? 'League Ring', 40) ?? 'League Ring',
    status,
    createdAt: typeof raw.createdAt === 'string' ? (cleanPublicString(raw.createdAt, 64, { allowEmpty: true }) ?? '') : '',
    expiresAt: typeof raw.expiresAt === 'string' ? (cleanPublicString(raw.expiresAt, 64, { allowEmpty: true }) ?? '') : '',
    challengeUrl,
    matchPath,
    matchUrl: matchPath ? resolveLeagueReplayUrl(matchPath, origin) : null,
    winnerCompanionId: isLeagueId(raw.winnerCompanionId) ? raw.winnerCompanionId : null,
    winnerName: raw.winnerName ? cleanPublicString(raw.winnerName, 80) : null,
    canAccept: raw.canAccept === true,
    canDecline: raw.canDecline !== false && status === 'pending',
    isSeededTarget: raw.isSeededTarget === true,
    isFriendInvite,
    targetGithubLogin: typeof raw.targetGithubLogin === 'string' ? (cleanPublicString(raw.targetGithubLogin, 60, { allowEmpty: true }) || null) : null,
  };
}

export function createLeagueClient({ apiOrigin = process.env.LEAGUE_API_ORIGIN, fetch: request = globalThis.fetch, timeoutMs = 5000 } = {}) {
  const origin = parseLeagueApiOrigin(apiOrigin);

  function endpoint(path) {
    const url = new URL(path, origin);
    if (url.origin !== origin) throw new Error('Unexpected League endpoint origin.');
    return url;
  }

  function publicEventUrl(eventId) {
    if (!isLeagueEventId(eventId)) throw new Error('Invalid League event id.');
    return new URL(`/events/${encodeURIComponent(eventId)}`, origin).toString();
  }

  function publicProfileUrl(companionId) {
    if (!isLeagueId(companionId)) throw new Error('Invalid League companion id.');
    return new URL(`/companions/${encodeURIComponent(companionId)}`, origin).toString();
  }

  async function send(method, path, { body, bearerToken, signal } = {}) {
    const url = endpoint(path);
    const headers = { accept: 'application/json' };
    let serialized;
    if (body !== undefined) {
      headers['content-type'] = 'application/json';
      serialized = JSON.stringify(body);
    }
    if (bearerToken !== undefined) {
      const token = cleanSecretToken(bearerToken, 16, 1024);
      if (!token) throw new Error('Invalid device token.');
      headers.authorization = `Bearer ${token}`;
    }
    const timeout = AbortSignal.timeout(timeoutMs);
    const combinedSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
    const response = await request(url.toString(), {
      method,
      headers,
      ...(serialized !== undefined ? { body: serialized } : {}),
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      signal: combinedSignal,
    });
    return response;
  }

  async function getLineup(eventId = 'current', options = {}) {
    if (eventId !== 'current' && !isLeagueEventId(eventId)) {
      return { status: 'not-found', lineup: null };
    }
    try {
      const response = await send('GET', `/api/v1/events/${encodeURIComponent(eventId)}/lineup`, options);
      if (!response.ok) {
        await response.body?.cancel?.();
        return response.status === 404 ? { status: 'not-found', lineup: null } : { status: 'unavailable', lineup: null };
      }
      const lineup = validateLineup(await readBoundedJson(response), eventId);
      return lineup ? { status: 'available', lineup } : { status: 'unavailable', lineup: null };
    } catch {
      return { status: 'unavailable', lineup: null };
    }
  }

  async function getMatch(matchId, options = {}) {
    if (typeof matchId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(matchId)) {
      return { status: 'not-found', match: null };
    }
    try {
      const response = await send('GET', `/api/v1/matches/${encodeURIComponent(matchId)}`, options);
      if (!response.ok) {
        await response.body?.cancel?.();
        return response.status === 404 ? { status: 'not-found', match: null } : { status: 'unavailable', match: null };
      }
      const data = await readBoundedJson(response);
      if (!data || typeof data !== 'object' || typeof data.matchId !== 'string' || !Array.isArray(data.placements)) {
        return { status: 'unavailable', match: null };
      }
      return { status: 'ok', match: data };
    } catch {
      return { status: 'unavailable', match: null };
    }
  }

  async function createPairing({ localCompanionId, name, animal, portraitKey, appearancePack }, options = {}) {
    const cleanName = cleanPublicString(name, 80);
    if (typeof localCompanionId !== 'string' || !COMPANION_ID.test(localCompanionId) ||
        !cleanName || !KNOWN_ANIMAL_SET.has(animal) || !isPortraitKey(portraitKey) ||
        !isValidAppearancePack(appearancePack)) {
      return { ok: false, reason: 'invalid' };
    }
    try {
      const response = await send('POST', '/api/v1/pairings', {
        ...options,
        body: {
          plugin: 'codex',
          localCompanionId,
          name: cleanName,
          animal,
          portraitKey,
          ...(appearancePack ? { appearancePack: { packId: appearancePack.packId, version: appearancePack.version } } : {}),
        },
      });
      if (response.status !== 201) {
        await response.body?.cancel?.();
        return { ok: false, reason: response.status === 400 ? 'invalid' : 'unavailable' };
      }
      const pairing = validateCreatePairing(await readBoundedJson(response), origin);
      return pairing ? { ok: true, pairing } : { ok: false, reason: 'unavailable' };
    } catch {
      return { ok: false, reason: 'unavailable' };
    }
  }

  async function exchangePairing(pairingId, pollToken, options = {}) {
    if (!isLeagueId(pairingId) || !cleanSecretToken(pollToken, 16, 1024)) {
      return { status: 'invalid' };
    }
    try {
      const response = await send('POST', `/api/v1/pairings/${encodeURIComponent(pairingId)}/exchange`, {
        ...options,
        body: { pollToken },
      });
      if (response.status === 202) {
        const payload = await readBoundedJson(response).catch(() => null);
        return payload?.status === 'pending' ? { status: 'pending' } : { status: 'unavailable' };
      }
      if (response.status === 200) {
        const confirmed = validateExchangeResponse(await readBoundedJson(response));
        return confirmed?.status === 'confirmed' ? { status: 'confirmed', link: confirmed } : { status: 'unavailable' };
      }
      await response.body?.cancel?.();
      if (response.status === 409) return { status: 'already-exchanged' };
      if (response.status === 410) return { status: 'expired' };
      if (response.status === 404) return { status: 'not-found' };
      if (response.status === 401 || response.status === 403) return { status: 'unauthorized' };
      return { status: 'unavailable' };
    } catch {
      return { status: 'unavailable' };
    }
  }

  async function getOwnerEvent(eventId = 'current', deviceToken, options = {}) {
    if (eventId !== 'current' && !isLeagueEventId(eventId)) return { status: 'not-found', owner: null };
    if (!cleanSecretToken(deviceToken, 16, 1024)) return { status: 'unauthorized', owner: null };
    try {
      const response = await send('GET', `/api/v1/owner/events/${encodeURIComponent(eventId)}`, {
        ...options,
        bearerToken: deviceToken,
      });
      if (response.status === 401 || response.status === 403) {
        await response.body?.cancel?.();
        return { status: 'unauthorized', owner: null };
      }
      if (response.status === 404) {
        await response.body?.cancel?.();
        return { status: 'not-found', owner: null };
      }
      if (!response.ok) {
        await response.body?.cancel?.();
        return { status: 'unavailable', owner: null };
      }
      const owner = validateOwnerEventStatus(await readBoundedJson(response));
      return owner ? { status: 'ok', owner } : { status: 'unavailable', owner: null };
    } catch {
      return { status: 'unavailable', owner: null };
    }
  }

  async function enterEvent(eventId, companionId, deviceToken, options = {}) {
    if (!isLeagueEventId(eventId) || !isLeagueId(companionId)) return { status: 'invalid' };
    if (!cleanSecretToken(deviceToken, 16, 1024)) return { status: 'unauthorized' };
    try {
      const response = await send('PUT', `/api/v1/events/${encodeURIComponent(eventId)}/entries/${encodeURIComponent(companionId)}`, {
        ...options,
        bearerToken: deviceToken,
      });
      if (response.status === 200 || response.status === 201) {
        const entry = validateEntryResponse(await readBoundedJson(response), eventId, companionId);
        return entry ? { status: 'confirmed', entry } : { status: 'unavailable' };
      }
      if (response.status === 401 || response.status === 403) {
        await response.body?.cancel?.();
        return { status: 'unauthorized' };
      }
      if (response.status === 409) {
        const body = await readBoundedJson(response).catch(() => null);
        const reason = cleanPublicString(body?.error ?? '', 120, { allowEmpty: true }) ?? '';
        return { status: 'conflict', reason };
      }
      if (response.status === 404) {
        await response.body?.cancel?.();
        return { status: 'not-found' };
      }
      await response.body?.cancel?.();
      return { status: 'unavailable' };
    } catch {
      return { status: 'unavailable' };
    }
  }

  async function updateAppearance(companionId, { portraitKey, appearancePack, name }, deviceToken, options = {}) {
    if (!isLeagueId(companionId) || !isPortraitKey(portraitKey) || !isValidAppearancePack(appearancePack)) {
      return { status: 'invalid' };
    }
    if (!cleanSecretToken(deviceToken, 16, 1024)) return { status: 'unauthorized' };
    const cleanName = name !== undefined ? cleanPublicString(name, 80) : null;
    try {
      const response = await send('PATCH', `/api/v1/companions/${encodeURIComponent(companionId)}/appearance`, {
        ...options,
        bearerToken: deviceToken,
        body: {
          portraitKey,
          appearancePack: appearancePack ? { packId: appearancePack.packId, version: appearancePack.version } : null,
          ...(cleanName ? { name: cleanName } : {}),
        },
      });
      if (response.status === 200) {
        const profile = validateAppearanceResponse(await readBoundedJson(response), companionId);
        return profile ? { status: 'ok', profile } : { status: 'unavailable' };
      }
      await response.body?.cancel?.();
      if (response.status === 401 || response.status === 403) return { status: 'unauthorized' };
      if (response.status === 404) return { status: 'not-found' };
      if (response.status === 400) return { status: 'invalid' };
      return { status: 'unavailable' };
    } catch {
      return { status: 'unavailable' };
    }
  }

  async function getCompanionSettings(companionId, deviceToken, options = {}) {
    if (!isLeagueId(companionId)) return { status: 'invalid', settings: null };
    if (!cleanSecretToken(deviceToken, 16, 1024)) return { status: 'unauthorized', settings: null };
    try {
      const response = await send('GET', `/api/v1/companions/${encodeURIComponent(companionId)}/settings`, {
        ...options,
        bearerToken: deviceToken,
      });
      if (response.status === 200) {
        const settings = sanitizeCompanionSettings(await readBoundedJson(response).catch(() => null), companionId);
        return settings ? { status: 'ok', settings } : { status: 'unavailable', settings: null };
      }
      await response.body?.cancel?.();
      if (response.status === 401 || response.status === 403) return { status: 'unauthorized', settings: null };
      if (response.status === 404) return { status: 'not-found', settings: null };
      return { status: 'unavailable', settings: null };
    } catch {
      return { status: 'offline', settings: null };
    }
  }

  async function updateCompanionSettings(companionId, patch, deviceToken, options = {}) {
    if (!isLeagueId(companionId) || !object(patch)) return { status: 'invalid', settings: null };
    if (!cleanSecretToken(deviceToken, 16, 1024)) return { status: 'unauthorized', settings: null };
    const body = {};
    if (patch.name !== undefined) {
      const cleanName = cleanPublicString(patch.name, 80);
      if (cleanName) body.name = cleanName;
    }
    if (patch.animal !== undefined && KNOWN_ANIMAL_SET.has(patch.animal)) body.animal = patch.animal;
    if (patch.portraitKey !== undefined && isPortraitKey(patch.portraitKey)) body.portraitKey = patch.portraitKey;
    if (patch.appearancePack !== undefined && isValidAppearancePack(patch.appearancePack)) {
      body.appearancePack = patch.appearancePack ? { packId: patch.appearancePack.packId, version: patch.appearancePack.version } : null;
    }
    if (typeof patch.openToChallenges === 'boolean') body.openToChallenges = patch.openToChallenges;
    if (typeof patch.look === 'string' && ALLOWED_LOOKS.has(patch.look)) body.look = patch.look;
    if (typeof patch.view === 'string' && ALLOWED_VIEWS.has(patch.view)) body.view = patch.view;
    if (typeof patch.season === 'string' && ALLOWED_SEASONS.has(patch.season)) body.season = patch.season;
    if (typeof patch.showMarks === 'boolean') body.showMarks = patch.showMarks;
    if (patch.wardrobe !== undefined && isValidWardrobePatch(patch.wardrobe)) {
      body.wardrobe = normalizeWardrobe(patch.wardrobe);
    }
    if (Object.keys(body).length === 0) return { status: 'invalid', settings: null };
    try {
      const response = await send('PATCH', `/api/v1/companions/${encodeURIComponent(companionId)}/settings`, {
        ...options,
        bearerToken: deviceToken,
        body,
      });
      if (response.status === 200) {
        const settings = sanitizeCompanionSettings(await readBoundedJson(response).catch(() => null), companionId);
        return settings ? { status: 'ok', settings } : { status: 'unavailable', settings: null };
      }
      await response.body?.cancel?.();
      if (response.status === 401 || response.status === 403) return { status: 'unauthorized', settings: null };
      if (response.status === 404) return { status: 'not-found', settings: null };
      if (response.status === 400) return { status: 'invalid', settings: null };
      return { status: 'unavailable', settings: null };
    } catch {
      return { status: 'offline', settings: null };
    }
  }

  async function getCompanionLife(companionId, deviceToken, options = {}) {
    if (!isLeagueId(companionId)) return { status: 'invalid', lifeSummary: null };
    if (!cleanSecretToken(deviceToken, 16, 1024)) return { status: 'unauthorized', lifeSummary: null };
    try {
      const response = await send('GET', `/api/v1/companions/${encodeURIComponent(companionId)}/life`, {
        ...options,
        bearerToken: deviceToken,
      });
      if (response.status === 200) {
        const raw = await readBoundedJson(response).catch(() => null);
        if (!object(raw)) return { status: 'unavailable', lifeSummary: null };
        const sharedDays = Array.isArray(raw.sharedDays) ? raw.sharedDays : [];
        const keepsakes = Array.isArray(raw.keepsakes) ? raw.keepsakes : [];
        const equipped = keepsakes.find(k => object(k) && k.equipped === true && typeof k.label === 'string') ?? null;
        return {
          status: 'ok',
          lifeSummary: {
            sharedDaysCount: sharedDays.length,
            trickLearned: raw.returnPassLearned === true,
            equippedKeepsake: equipped ? cleanPublicString(equipped.label, 80) : null,
            lifeUrl: new URL('/play?life=1', origin).toString(),
          },
        };
      }
      await response.body?.cancel?.();
      if (response.status === 401 || response.status === 403) return { status: 'unauthorized', lifeSummary: null };
      if (response.status === 404) return { status: 'not-found', lifeSummary: null };
      return { status: 'unavailable', lifeSummary: null };
    } catch {
      return { status: 'offline', lifeSummary: null };
    }
  }

  async function getCompanionMarks(companionId, options = {}) {
    if (!isLeagueId(companionId)) return { status: 'invalid', marks: [] };
    try {
      const response = await send('GET', `/api/v1/companions/${encodeURIComponent(companionId)}/marks`, options);
      if (response.status === 404) {
        await response.body?.cancel?.();
        return { status: 'not-found', marks: [] };
      }
      if (!response.ok) {
        await response.body?.cancel?.();
        return { status: 'unavailable', marks: [] };
      }
      const raw = await readBoundedJson(response);
      if (!object(raw) || raw.companionId !== companionId || !Array.isArray(raw.marks)) {
        return { status: 'unavailable', marks: [] };
      }
      const marks = [];
      const seen = new Set();
      for (const item of raw.marks) {
        if (marks.length >= MAX_MARKS_ENTRIES) break;
        const mapped = mapLeagueMark(item, origin);
        if (!mapped || seen.has(mapped.id)) continue;
        seen.add(mapped.id);
        marks.push(mapped);
      }
      return { status: 'ok', marks };
    } catch {
      return { status: 'unavailable', marks: [] };
    }
  }

  async function syncMarks({ companionId, localCompanionId, store, signal } = {}) {
    return syncLeagueMarks({ client: api, store, companionId, localCompanionId, signal });
  }

  async function equipCoaching(eventId, companionId, { variationId, cueId, warmedUp, matchForm, crewFriends } = {}, deviceToken, options = {}) {
    const safeEventId = eventId === 'current' || isLeagueEventId(eventId) ? eventId : 'current';
    if (!isLeagueId(companionId)) return { status: 'invalid' };
    if (!cleanSecretToken(deviceToken, 16, 1024)) return { status: 'unauthorized' };
    const payload = {};
    const cleanVariation = cleanPublicString(variationId ?? '', 64, { allowEmpty: true });
    const cleanCue = cleanPublicString(cueId ?? '', 64, { allowEmpty: true });
    if (cleanVariation) payload.variationId = cleanVariation;
    if (cleanCue) payload.cueId = cleanCue;
    if (warmedUp === true) payload.warmedUp = true;
    if (['none', 'active', 'match-fit', 'peak-form'].includes(matchForm)) payload.matchForm = matchForm;
    if (Array.isArray(crewFriends)) {
      const cleanCrew = [...new Set(crewFriends.filter(s => KNOWN_ANIMAL_SET.has(s)))].slice(0, 3);
      if (cleanCrew.length > 0) payload.crewFriends = cleanCrew;
    }
    try {
      const response = await send('PUT', `/api/v1/events/${encodeURIComponent(safeEventId)}/entries/${encodeURIComponent(companionId)}/coaching`, {
        ...options,
        bearerToken: deviceToken,
        body: payload,
      });
      if (response.status === 200 || response.status === 201) {
        const coaching = await readBoundedJson(response).catch(() => null);
        const confirmed = object(coaching) && coaching.companionId === companionId && isLeagueEventId(coaching.eventId) &&
          (safeEventId === 'current' || coaching.eventId === safeEventId) &&
          (!cleanVariation || coaching.variationId === cleanVariation) && (!cleanCue || coaching.cueId === cleanCue) &&
          (warmedUp !== true || coaching.warmedUp === true);
        return confirmed ? { status: 'equipped', coaching } : { status: 'unavailable' };
      }
      if (response.status === 401 || response.status === 403) {
        await response.body?.cancel?.();
        return { status: 'unauthorized' };
      }
      if (response.status === 409) {
        const body = await readBoundedJson(response).catch(() => null);
        const reason = cleanPublicString(body?.error ?? '', 120, { allowEmpty: true }) ?? '';
        return { status: 'conflict', reason };
      }
      if (response.status === 404) {
        await response.body?.cancel?.();
        return { status: 'not-found' };
      }
      await response.body?.cancel?.();
      return { status: 'unavailable' };
    } catch {
      return { status: 'offline' };
    }
  }

  async function runQuickSpar({ companionId = null, animal = 'cat', name = 'Companion', variationId = null, cueId = null, warmedUp = false, matchForm = null, crewFriends = null, rivalCompanionId = null, wardrobe = null } = {}, options = {}) {
    const safeAnimal = KNOWN_ANIMAL_SET.has(animal) ? animal : 'cat';
    const compactWardrobe = wardrobe ? toCompactWardrobe(wardrobe) : null;
    const safeForm = ['active', 'match-fit', 'peak-form'].includes(matchForm) ? matchForm : null;
    const safeCrew = Array.isArray(crewFriends)
      ? [...new Set(crewFriends.filter(s => KNOWN_ANIMAL_SET.has(s) && s !== safeAnimal))].slice(0, 3)
      : null;
    const payload = {
      ...(companionId && isLeagueId(companionId)
        ? { companionId }
        : { animal: safeAnimal, name: cleanPublicString(name, 80) ?? 'Companion' }),
      warmedUp: warmedUp === true,
      ...(safeForm ? { matchForm: safeForm } : {}),
      ...(safeCrew && safeCrew.length > 0 ? { crewFriends: safeCrew } : {}),
      ...(compactWardrobe ? { wardrobe: compactWardrobe } : {}),
    };
    const cleanVariation = cleanPublicString(variationId ?? '', 64, { allowEmpty: true });
    const cleanCue = cleanPublicString(cueId ?? '', 64, { allowEmpty: true });
    if (cleanVariation) payload.variationId = cleanVariation;
    if (cleanCue) payload.cueId = cleanCue;
    if (rivalCompanionId && isLeagueId(rivalCompanionId)) payload.rivalCompanionId = rivalCompanionId;
    try {
      const response = await send('POST', '/api/v1/matches/spar', {
        ...options,
        body: payload,
      });
      if (response.ok) {
        const data = await readBoundedJson(response).catch(() => null);
        if (object(data) && Number.isSafeInteger(data.ticksPerSecond) && data.ticksPerSecond > 0 &&
            Number.isSafeInteger(data.durationTicks) && data.durationTicks > 0 && data.durationTicks <= 3600 &&
            Array.isArray(data.participants) && data.participants.length === 2 &&
            data.participants.every(entry => object(entry) && isLeagueId(entry.companionId) && cleanPublicString(entry.name, 80)) &&
            Array.isArray(data.events) && data.events.every(event => object(event) &&
              (event.type !== 'state' || Array.isArray(event.poses) && event.poses.every(pose => object(pose) &&
                isLeagueId(pose.companionId) && Number.isFinite(pose.x) && Number.isFinite(pose.y))))) {
          return { status: 'ok', spar: (() => {
            const coachingTip = sanitizeCoachingTip(data.coachingTip);
            return coachingTip ? { ...data, coachingTip } : { ...data, coachingTip: null };
          })() };
        }
      } else {
        await response.body?.cancel?.();
      }
      return { status: 'offline' };
    } catch {
      return { status: 'offline' };
    }
  }

  async function listRivals(excludeId = null, options = {}) {
    const { openOnly = true, bearerToken, ...rest } = options ?? {};
    const path = openOnly ? '/api/v1/companions?openToChallenges=true' : '/api/v1/companions';
    try {
      const sendOptions = { ...rest, ...(bearerToken && cleanSecretToken(bearerToken, 16, 1024) ? { bearerToken } : {}) };
      const response = await send('GET', path, sendOptions);
      if (!response.ok) {
        await response.body?.cancel?.();
        return [];
      }
      const data = await readBoundedJson(response).catch(() => null);
      if (!object(data) || !Array.isArray(data.companions)) return [];
      return data.companions
        .filter(c => object(c) && isLeagueId(c.companionId) && c.companionId !== excludeId)
        .slice(0, 100)
        .map(c => ({
          companionId: c.companionId,
          name: cleanPublicString(c.name ?? '', 80) ?? '',
          coachName: cleanPublicString(c.coachName ?? '', 80, { allowEmpty: true }) ?? '',
          animal: KNOWN_ANIMAL_SET.has(c.animal) ? c.animal : 'cat',
          portraitKey: isPortraitKey(c.portraitKey) ? c.portraitKey : 'cat',
          harnesses: sanitizeHarnesses(c.harnesses),
          openToChallenges: c.openToChallenges !== false,
          isSeeded: c.isSeeded === true,
          headToHead: sanitizeRivalRecord(c.headToHead),
          pendingChallenge: sanitizePendingSummary(c.pendingChallenge, origin),
        }))
        .filter(c => Boolean(c.name));
    } catch {
      return [];
    }
  }

  async function setOpenToChallenges(companionId, openToChallenges, deviceToken, options = {}) {
    if (!isLeagueId(companionId)) return { status: 'invalid', openToChallenges: false };
    if (!cleanSecretToken(deviceToken, 16, 1024)) return { status: 'unauthorized', openToChallenges: false };
    try {
      const response = await send('PATCH', `/api/v1/companions/${encodeURIComponent(companionId)}/challenge-settings`, {
        ...options,
        bearerToken: deviceToken,
        body: { openToChallenges: Boolean(openToChallenges) },
      });
      if (response.status === 200) {
        const data = await readBoundedJson(response).catch(() => null);
        return object(data)
          ? { status: 'ok', openToChallenges: data.openToChallenges === true }
          : { status: 'unavailable', openToChallenges: false };
      }
      await response.body?.cancel?.();
      if (response.status === 401 || response.status === 403) return { status: 'unauthorized', openToChallenges: false };
      if (response.status === 404) return { status: 'not-found', openToChallenges: false };
      return { status: 'unavailable', openToChallenges: false };
    } catch {
      return { status: 'offline', openToChallenges: false };
    }
  }

  async function listChallenges(deviceToken, options = {}) {
    const empty = status => ({
      status,
      openToChallenges: false,
      incoming: [],
      outgoing: [],
      recent: [],
      rivalries: [],
      maxPendingOutgoing: 3,
      activePendingOutgoing: 0,
    });
    if (!cleanSecretToken(deviceToken, 16, 1024)) {
      return empty('unauthorized');
    }
    try {
      const response = await send('GET', '/api/v1/challenges', { ...options, bearerToken: deviceToken });
      if (response.status === 401 || response.status === 403) {
        await response.body?.cancel?.();
        return empty('unauthorized');
      }
      if (!response.ok) {
        await response.body?.cancel?.();
        return empty('unavailable');
      }
      const data = await readBoundedJson(response).catch(() => null);
      if (!object(data)) {
        return empty('unavailable');
      }
      const incoming = (Array.isArray(data.incoming) ? data.incoming : []).map(c => sanitizeChallengeItem(c, origin)).filter(Boolean).slice(0, MAX_CHALLENGES);
      const outgoing = (Array.isArray(data.outgoing) ? data.outgoing : []).map(c => sanitizeChallengeItem(c, origin)).filter(Boolean).slice(0, MAX_CHALLENGES);
      const recent = (Array.isArray(data.recent) ? data.recent : []).map(c => sanitizeChallengeItem(c, origin)).filter(Boolean).slice(0, 12);
      const rivalries = (Array.isArray(data.rivalries) ? data.rivalries : []).map(r => sanitizeRivalry(r, origin)).filter(Boolean).slice(0, MAX_RIVALRIES);
      return {
        status: 'ok',
        companionId: isLeagueId(data.companionId) ? data.companionId : null,
        openToChallenges: data.openToChallenges === true,
        maxPendingOutgoing: Number.isInteger(data.maxPendingOutgoing) ? data.maxPendingOutgoing : 3,
        activePendingOutgoing: Number.isInteger(data.activePendingOutgoing) ? data.activePendingOutgoing : outgoing.length,
        incoming,
        outgoing,
        recent,
        rivalries,
      };
    } catch {
      return empty('offline');
    }
  }

  async function createChallenge(targetCompanionId, deviceToken, options = {}) {
    if (!isLeagueId(targetCompanionId)) return { status: 'invalid', reason: 'Choose a valid rival companion.' };
    if (!cleanSecretToken(deviceToken, 16, 1024)) return { status: 'unauthorized', reason: 'Re-link your companion first.' };
    try {
      const response = await send('POST', '/api/v1/challenges', {
        ...options,
        bearerToken: deviceToken,
        body: { targetCompanionId },
      });
      if (response.status === 201) {
        const data = await readBoundedJson(response).catch(() => null);
        const challenge = sanitizeChallengeItem(data, origin);
        return challenge ? { status: 'created', challenge } : { status: 'unavailable', reason: 'Unexpected API response.' };
      }
      if (response.status === 401 || response.status === 403) {
        await response.body?.cancel?.();
        return { status: 'unauthorized', reason: 'Re-link your companion to send challenges.' };
      }
      if (response.status === 409) {
        const body = await readBoundedJson(response).catch(() => null);
        const reason = cleanPublicString(body?.error ?? '', 140, { allowEmpty: true }) ?? 'Challenge already pending or limit reached.';
        return { status: 'conflict', reason };
      }
      if (response.status === 404) {
        await response.body?.cancel?.();
        return { status: 'not-found', reason: 'Rival companion not found.' };
      }
      await response.body?.cancel?.();
      return { status: 'unavailable', reason: 'Could not send challenge.' };
    } catch {
      return { status: 'offline', reason: 'Companion League is unreachable.' };
    }
  }

  async function declineChallenge(challengeId, deviceToken, options = {}) {
    if (!isLeagueId(challengeId)) return { status: 'invalid', reason: 'Invalid challenge ID.' };
    if (!cleanSecretToken(deviceToken, 16, 1024)) return { status: 'unauthorized', reason: 'Re-link your companion first.' };
    try {
      const response = await send('POST', `/api/v1/challenges/${encodeURIComponent(challengeId)}/decline`, {
        ...options,
        bearerToken: deviceToken,
      });
      if (response.ok) {
        const data = await readBoundedJson(response).catch(() => null);
        const challenge = sanitizeChallengeItem(data, origin);
        return challenge ? { status: 'declined', challenge } : { status: 'declined', challenge: null };
      }
      if (response.status === 401 || response.status === 403) {
        await response.body?.cancel?.();
        return { status: 'unauthorized', reason: 'Re-link your companion first.' };
      }
      if (response.status === 409) {
        const body = await readBoundedJson(response).catch(() => null);
        const reason = cleanPublicString(body?.error ?? '', 140, { allowEmpty: true }) ?? 'Challenge is already closed.';
        return { status: 'conflict', reason };
      }
      await response.body?.cancel?.();
      return { status: 'unavailable', reason: 'Could not update challenge.' };
    } catch {
      return { status: 'offline', reason: 'Companion League is unreachable.' };
    }
  }

  const api = {
    apiOrigin: origin,
    publicEventUrl,
    publicProfileUrl,
    challengesUrl: () => new URL('/challenges', origin).toString(),
    getLineup,
    getMatch,
    getCompanionMarks,
    syncMarks,
    createPairing,
    exchangePairing,
    getOwnerEvent,
    enterEvent,
    updateAppearance,
    getCompanionSettings,
    updateCompanionSettings,
    getCompanionLife,
    equipCoaching,
    runQuickSpar,
    listRivals,
    setOpenToChallenges,
    listChallenges,
    createChallenge,
    declineChallenge,
  };
  return api;
}

export async function syncMarks({ client, store, companionId, localCompanionId, signal } = {}) {
  return syncLeagueMarks({ client, store, companionId, localCompanionId, signal });
}

async function syncLeagueMarks({ client, store, companionId, localCompanionId, signal }) {
  if (!client || !store || !isLeagueId(companionId) || typeof localCompanionId !== 'string' || !COMPANION_ID.test(localCompanionId)) {
    return { status: 'not-linked', synced: 0, trophies: 0, medals: 0, plasters: 0, updated: false };
  }
  const fetched = await client.getCompanionMarks(companionId, { signal });
  if (fetched.status !== 'ok') {
    return { status: fetched.status, synced: 0, trophies: 0, medals: 0, plasters: 0, updated: false };
  }
  const merged = await store.mergeMarks({ localCompanionId, leagueMarks: fetched.marks });
  if (merged.status !== 'ok') {
    return { status: merged.status, synced: 0, trophies: 0, medals: 0, plasters: 0, updated: false };
  }
  let trophies = 0, medals = 0, plasters = 0;
  for (const mark of fetched.marks) {
    if (mark.kind === 'trophy') trophies++;
    else if (mark.kind === 'medal') medals++;
    else if (mark.kind === 'plaster') plasters++;
  }
  return {
    status: 'ok',
    synced: fetched.marks.length,
    trophies,
    medals,
    plasters,
    updated: merged.updated,
  };
}

async function regularFileIfPresent(path) {
  try {
    const info = await lstat(path);
    if (!info.isFile() || info.nlink !== 1) throw new Error('Expected a regular league file.');
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

export function createLeagueLinkStore({ dir, localRoot = dirname(dir), storageRoot = dirname(localRoot), now = () => new Date() }) {
  if (![dir, localRoot, storageRoot].every(isAbsolute) ||
      (resolve(dir) !== resolve(localRoot) && !under(localRoot, dir)) ||
      (resolve(localRoot) !== resolve(storageRoot) && !under(storageRoot, localRoot))) {
    throw new Error('The league folder must be under the companion data root.');
  }
  const linkFile = join(dir, 'league-link.json');
  const companionFile = join(dir, 'companion.json');
  const marksFile = join(dir, 'marks.json');
  const challengesFile = join(dir, 'challenges.json');
  const prepareDirectory = () => prepareLeagueDirectory(dir, storageRoot);

  async function readJsonRetrying(path, limit) {
    return readLeagueJson(path, limit).catch(error => {
      if (error.message !== 'League file changed before it could be read.') throw error;
      return readLeagueJson(path, limit);
    });
  }

  async function readLocalCompanionId() {
    try {
      const { id } = (await readJsonRetrying(companionFile, 4096)) ?? {};
      if (typeof id !== 'string' || !COMPANION_ID.test(id)) throw new Error('companion.json has no valid id');
      return id;
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
  }

  async function ensureLocalCompanionId() {
    await prepareDirectory();
    const existing = await readLocalCompanionId();
    if (existing) return existing;
    return withLeagueLock(companionFile, async () => {
      const current = await readLocalCompanionId();
      if (current) return current;
      const alphabet = 'abcdefghijklmnopqrstuvwxyz234567';
      const id = `vc-${Array.from(randomBytes(20), byte => alphabet[byte & 31]).join('')}`;
      const temp = `${companionFile}.${randomUUID()}.tmp`;
      try {
        await writeJson(temp, { id, createdAt: now().toISOString() });
        const rechecked = await readLocalCompanionId();
        if (rechecked) return rechecked;
        await rename(temp, companionFile);
      } finally { await unlink(temp).catch(error => { if (error.code !== 'ENOENT') throw error; }); }
      return id;
    });
  }

  async function read() {
    try {
      const raw = await readJsonRetrying(linkFile, MAX_LINK_BYTES);
      const valid = validateLinkRecord(raw);
      if (!valid) throw new Error('league-link.json is invalid.');
      return valid;
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
  }

  async function save(record) {
    const valid = validateLinkRecord(record);
    if (!valid) throw new Error('Invalid league link record.');
    await prepareDirectory();
    return withLeagueLock(linkFile, async () => {
      await regularFileIfPresent(linkFile);
      await replaceJson(linkFile, valid);
      return valid;
    });
  }

  async function remove() {
    let dirExists = true;
    try {
      const info = await lstat(dir);
      if (!info.isDirectory()) throw new Error('Invalid league directory.');
    } catch (error) {
      if (error.code === 'ENOENT') dirExists = false;
      else throw error;
    }
    if (!dirExists) return;
    await prepareDirectory();
    await withLeagueLock(linkFile, async () => {
      const present = await regularFileIfPresent(linkFile);
      if (!present) return;
      await unlink(linkFile).catch(error => { if (error.code !== 'ENOENT') throw error; });
    });
  }

  async function updateProfile(companionId, fields) {
    if (!isLeagueId(companionId)) return null;
    let dirExists = true;
    try {
      if (!(await lstat(dir)).isDirectory()) return null;
    } catch (error) {
      if (error.code === 'ENOENT') dirExists = false;
      else throw error;
    }
    if (!dirExists) return null;
    await prepareDirectory();
    return withLeagueLock(linkFile, async () => {
      const current = await read();
      if (!current || current.companionId !== companionId) return null;
      const next = validateLinkRecord({
        ...current,
        ...(fields.name !== undefined ? { name: fields.name } : {}),
        ...(fields.coachName !== undefined ? { coachName: fields.coachName } : {}),
        ...(fields.portraitKey !== undefined ? { portraitKey: fields.portraitKey } : {}),
        ...(fields.appearancePack !== undefined ? { appearancePack: fields.appearancePack } : {}),
      });
      if (!next) return null;
      await replaceJson(linkFile, next);
      return next;
    });
  }

  async function mergeMarks({ localCompanionId, leagueMarks }) {
    if (typeof localCompanionId !== 'string' || !COMPANION_ID.test(localCompanionId) || !Array.isArray(leagueMarks)) {
      return { status: 'invalid', updated: false, total: 0 };
    }
    await prepareDirectory();
    return withLeagueLock(marksFile, async () => {
      const present = await regularFileIfPresent(marksFile);
      if (!present && leagueMarks.length === 0) {
        return { status: 'ok', updated: false, total: 0 };
      }
      let existing = null;
      let localMarks = [];
      if (present) {
        try {
          existing = await readJsonRetrying(marksFile, MAX_MARKS_BYTES);
        } catch {
          return { status: 'error', updated: false, total: 0 };
        }
        if (!object(existing) || !Array.isArray(existing.marks)) {
          return { status: 'error', updated: false, total: 0 };
        }
        if (existing.companionId !== undefined && existing.companionId !== localCompanionId) {
          return { status: 'wrong-companion', updated: false, total: 0 };
        }
        localMarks = existing.marks.filter(item => !(object(item) && typeof item.id === 'string' && item.id.startsWith('lg-')));
      }
      const preservedLocal = localMarks.slice(0, MAX_MARKS_ENTRIES);
      const room = Math.max(0, MAX_MARKS_ENTRIES - preservedLocal.length);
      const seen = new Set();
      const dedupedLeague = [];
      for (const mark of leagueMarks) {
        if (!object(mark) || typeof mark.id !== 'string' || !mark.id.startsWith('lg-') || seen.has(mark.id)) continue;
        seen.add(mark.id);
        dedupedLeague.push(mark);
      }
      dedupedLeague.sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? '')));
      let selectedLeague = dedupedLeague.slice(0, room);
      const buildRecord = leagueList => ({
        ...(existing ?? {}),
        companionId: localCompanionId,
        marks: [...leagueList, ...preservedLocal],
      });
      let record = buildRecord(selectedLeague);
      while (selectedLeague.length > 0 && Buffer.byteLength(`${JSON.stringify(record, null, 2)}\n`, 'utf8') > MAX_MARKS_BYTES) {
        selectedLeague = selectedLeague.slice(0, selectedLeague.length - 1);
        record = buildRecord(selectedLeague);
      }
      if (Buffer.byteLength(`${JSON.stringify(record, null, 2)}\n`, 'utf8') > MAX_MARKS_BYTES) {
        return { status: 'error', updated: false, total: preservedLocal.length };
      }
      if (present && JSON.stringify(existing) === JSON.stringify(record)) {
        return { status: 'ok', updated: false, total: record.marks.length };
      }
      await replaceJson(marksFile, record);
      return { status: 'ok', updated: true, total: record.marks.length };
    });
  }

  async function readLocalChallenges(origin) {
    try {
      const present = await regularFileIfPresent(challengesFile);
      if (!present) return [];
      const raw = await readJsonRetrying(challengesFile, MAX_CHALLENGES_BYTES);
      if (!object(raw)) return [];
      const items = Array.isArray(raw.incoming) ? raw.incoming : (Array.isArray(raw.challenges) ? raw.challenges : []);
      const nowMs = now().valueOf();
      const out = [];
      for (const item of items.slice(0, MAX_CHALLENGES)) {
        const clean = sanitizeChallengeItem(item, origin);
        if (!clean || clean.status !== 'pending') continue;
        if (clean.expiresAt && Number.isFinite(Date.parse(clean.expiresAt)) && Date.parse(clean.expiresAt) <= nowMs) continue;
        out.push({ ...clean, localOnly: true });
      }
      return out;
    } catch {
      return [];
    }
  }

  return { file: linkFile, marksFile, challengesFile, read, save, remove, updateProfile, mergeMarks, readLocalChallenges, readLocalCompanionId, ensureLocalCompanionId };
}
