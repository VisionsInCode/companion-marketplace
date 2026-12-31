import { createHash } from 'node:crypto';
import { unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { cleanDate, cleanText, ensureLocalCompanionId, leagueDir, mergeLeagueMarks } from './marks.mjs';
import { ILLUSTRATED_ANIMALS, KNOWN_ANIMALS } from './profile.mjs';
import { readJsonSafe, writeJsonAtomic } from './storage.mjs';
import { normalizeWardrobe, toCompactWardrobe } from './wardrobe-style.mjs';

export const DEFAULT_LEAGUE_API_ORIGIN = 'https://companionleague.dev';
const MAX_ENTRANTS = 5000;
const MAX_MARKS_ENTRIES = 50;
const LEAGUE_ID = /^[A-Za-z0-9_-]{1,128}$/;
const PORTRAIT_KEY = /^[a-z0-9][a-z0-9-]{0,63}$/;
const MOMENT = /^\d{1,2}:[0-5]\d$/;
const REPLAY_PATH = /^\/matches\/[A-Za-z0-9_-]{1,128}(?:\?t=\d{1,5})?$/;
const CHALLENGE_PATH = /^\/(?:challenges|invite)\/[A-Za-z0-9_-]{1,128}$/;
const MAX_CHALLENGES = 30;
const MARK_KINDS = new Set(['trophy', 'medal', 'plaster']);
const MARK_TIERS = new Set(['gold', 'silver', 'bronze']);
const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;
const isObject = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

export function parseLeagueApiOrigin(raw = process.env.LEAGUE_API_ORIGIN) {
  if (raw === undefined || raw === null) return DEFAULT_LEAGUE_API_ORIGIN;
  if (typeof raw !== 'string') throw new Error('LEAGUE_API_ORIGIN must be a string.');
  const trimmed = raw.trim();
  if (!trimmed) return DEFAULT_LEAGUE_API_ORIGIN;
  if (trimmed.includes('?') || trimmed.includes('#') || trimmed.includes('@') || CONTROL_CHARS.test(trimmed)) {
    throw new Error('LEAGUE_API_ORIGIN must be a bare HTTP/HTTPS origin.');
  }
  const url = new URL(trimmed);
  if ((url.protocol !== 'http:' && url.protocol !== 'https:') ||
      url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('LEAGUE_API_ORIGIN must be a bare HTTP/HTTPS origin.');
  }
  return url.origin;
}

export function resolveReplayUrl(replayPath, origin) {
  if (typeof replayPath !== 'string' || !REPLAY_PATH.test(replayPath)) return null;
  try {
    const url = new URL(replayPath, origin);
    if (url.origin !== origin || url.username || url.password || url.hash) return null;
    if (`${url.pathname}${url.search}` !== replayPath) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function resolveChallengeUrl(challengePath, origin) {
  if (typeof challengePath !== 'string') return null;
  try {
    const url = new URL(challengePath, origin);
    if (url.origin !== origin || url.username || url.password || url.search || url.hash) return null;
    if (!CHALLENGE_PATH.test(url.pathname)) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function challengesFile(dataDir) {
  return join(leagueDir(dataDir), 'challenges.json');
}

function sanitizeChallengeItem(raw, origin) {
  if (!isObject(raw)) return null;
  const challengeId = typeof raw.challengeId === 'string' && LEAGUE_ID.test(raw.challengeId)
    ? raw.challengeId
    : (typeof raw.id === 'string' && LEAGUE_ID.test(raw.id) ? raw.id : null);
  if (!challengeId) return null;
  const challengerName = cleanText(raw.challengerName ?? raw.fromCompanion ?? raw.challenger?.name ?? '', 80);
  const targetName = cleanText(raw.targetName ?? raw.toCompanion ?? raw.target?.name ?? '', 80);
  if (!challengerName) return null;
  const isFriendInvite = raw.isFriendInvite === true;
  const challengeUrl = resolveChallengeUrl(raw.challengePath ?? raw.url ?? (isFriendInvite ? `/invite/${challengeId}` : `/challenges/${challengeId}`), origin);
  if (!challengeUrl) return null;
  const matchUrl = raw.matchPath ? resolveReplayUrl(raw.matchPath, origin) : null;
  const challengerAnimal = KNOWN_ANIMALS.includes(raw.challengerAnimal) ? raw.challengerAnimal
    : (KNOWN_ANIMALS.includes(raw.animal) ? raw.animal : 'cat');
  const targetAnimal = KNOWN_ANIMALS.includes(raw.targetAnimal) ? raw.targetAnimal : 'cat';
  const status = ['pending', 'accepted', 'declined', 'expired'].includes(raw.status) ? raw.status : 'pending';
  return {
    challengeId,
    challengerCompanionId: typeof raw.challengerCompanionId === 'string' && LEAGUE_ID.test(raw.challengerCompanionId) ? raw.challengerCompanionId : null,
    challengerName,
    challengerCoachName: cleanText(raw.challengerCoachName ?? raw.fromCoach ?? '', 80),
    challengerAnimal,
    challengerPortraitKey: PORTRAIT_KEY.test(raw.challengerPortraitKey ?? '') ? raw.challengerPortraitKey : challengerAnimal,
    targetCompanionId: typeof raw.targetCompanionId === 'string' && LEAGUE_ID.test(raw.targetCompanionId) ? raw.targetCompanionId : null,
    targetName: targetName || 'Your companion',
    targetCoachName: cleanText(raw.targetCoachName ?? '', 80),
    targetAnimal,
    targetPortraitKey: PORTRAIT_KEY.test(raw.targetPortraitKey ?? '') ? raw.targetPortraitKey : targetAnimal,
    arenaName: cleanText(raw.arenaName ?? raw.arena ?? 'League Ring', 40) || 'League Ring',
    status,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : '',
    expiresAt: typeof raw.expiresAt === 'string' ? raw.expiresAt : '',
    challengeUrl,
    matchUrl,
    winnerCompanionId: typeof raw.winnerCompanionId === 'string' && LEAGUE_ID.test(raw.winnerCompanionId) ? raw.winnerCompanionId : null,
    winnerName: raw.winnerName ? cleanText(raw.winnerName, 80) : null,
    canAccept: raw.canAccept === true,
    canDecline: raw.canDecline !== false && status === 'pending',
    isSeededTarget: raw.isSeededTarget === true,
    isFriendInvite,
    targetGithubLogin: typeof raw.targetGithubLogin === 'string' ? (cleanText(raw.targetGithubLogin, 60) || null) : null,
  };
}

function sanitizeHarnesses(raw) {
  return Array.isArray(raw)
    ? raw.filter(h => typeof h === 'string' && ['antigravity', 'codex', 'copilot'].includes(h))
    : [];
}

function sanitizeRivalRecord(raw, origin) {
  if (!isObject(raw)) return null;
  const wins = Number.isInteger(raw.wins) && raw.wins >= 0 ? raw.wins : 0;
  const losses = Number.isInteger(raw.losses) && raw.losses >= 0 ? raw.losses : 0;
  const totalMatches = Number.isInteger(raw.totalMatches) && raw.totalMatches >= 0 ? raw.totalMatches : wins + losses;
  return {
    wins,
    losses,
    totalMatches,
    lastPlayedAt: typeof raw.lastPlayedAt === 'string' ? raw.lastPlayedAt : null,
    lastResult: raw.lastResult === 'win' || raw.lastResult === 'loss' ? raw.lastResult : null,
    lastMatchUrl: raw.lastMatchPath ? resolveReplayUrl(raw.lastMatchPath, origin) : null,
  };
}

function sanitizePendingSummary(raw, origin) {
  if (!isObject(raw) || typeof raw.challengeId !== 'string' || !LEAGUE_ID.test(raw.challengeId)) return null;
  const challengeUrl = resolveChallengeUrl(raw.challengePath ?? `/challenges/${raw.challengeId}`, origin);
  if (!challengeUrl) return null;
  return {
    challengeId: raw.challengeId,
    direction: raw.direction === 'incoming' ? 'incoming' : 'outgoing',
    challengeUrl,
    expiresAt: typeof raw.expiresAt === 'string' ? raw.expiresAt : '',
  };
}

function sanitizeRivalryItem(raw, origin) {
  if (!isObject(raw) || typeof raw.rivalCompanionId !== 'string' || !LEAGUE_ID.test(raw.rivalCompanionId)) return null;
  const rivalName = cleanText(raw.rivalName ?? '', 80);
  if (!rivalName) return null;
  const rivalAnimal = KNOWN_ANIMALS.includes(raw.rivalAnimal) ? raw.rivalAnimal : 'cat';
  const wins = Number.isInteger(raw.wins) && raw.wins >= 0 ? raw.wins : 0;
  const losses = Number.isInteger(raw.losses) && raw.losses >= 0 ? raw.losses : 0;
  const totalMatches = Number.isInteger(raw.totalMatches) && raw.totalMatches >= 0 ? raw.totalMatches : wins + losses;
  return {
    rivalCompanionId: raw.rivalCompanionId,
    rivalName,
    rivalCoachName: cleanText(raw.rivalCoachName ?? '', 80),
    rivalAnimal,
    rivalPortraitKey: PORTRAIT_KEY.test(raw.rivalPortraitKey ?? '') ? raw.rivalPortraitKey : rivalAnimal,
    rivalHarnesses: sanitizeHarnesses(raw.rivalHarnesses),
    rivalOpenToChallenges: raw.rivalOpenToChallenges === true,
    isSeeded: raw.isSeeded === true,
    wins,
    losses,
    totalMatches,
    lastPlayedAt: typeof raw.lastPlayedAt === 'string' ? raw.lastPlayedAt : null,
    lastResult: raw.lastResult === 'win' || raw.lastResult === 'loss' ? raw.lastResult : null,
    lastMatchUrl: raw.lastMatchPath ? resolveReplayUrl(raw.lastMatchPath, origin) : null,
    pendingChallenge: sanitizePendingSummary(raw.pendingChallenge, origin),
  };
}

export function leagueMarkId(rawId) {
  if (typeof rawId !== 'string' || !rawId.trim() || rawId.length > 256 || CONTROL_CHARS.test(rawId)) return null;
  return `lg-${createHash('sha256').update(rawId).digest('hex').slice(0, 16)}`;
}

export function mapLeagueMark(raw, origin) {
  if (!isObject(raw)) return null;
  const id = leagueMarkId(raw.id);
  const kind = MARK_KINDS.has(raw.kind) ? raw.kind : null;
  const event = cleanText(raw.event, 60);
  const date = cleanDate(raw.date);
  if (!id || !kind || !event || !date) return null;
  if (kind !== 'plaster' && !MARK_TIERS.has(raw.tier)) return null;

  const mark = { id, kind, ...(kind !== 'plaster' ? { tier: raw.tier } : {}), event, date };
  const result = cleanText(raw.result, 40);
  if (result) mark.result = result;
  if (typeof raw.moment === 'string' && MOMENT.test(raw.moment)) mark.moment = raw.moment;
  const story = cleanText(raw.story, 160);
  if (story) mark.story = story;
  if (kind === 'plaster') {
    const healsOn = cleanDate(raw.healsOn);
    if (healsOn) mark.healsOn = healsOn;
  }
  const replayUrl = resolveReplayUrl(raw.replayPath, origin);
  if (replayUrl) mark.replayUrl = replayUrl;
  return mark;
}

export function buildAppearancePack(animal) {
  if (!ILLUSTRATED_ANIMALS.includes(animal)) return null;
  return { packId: `${animal}-illustrated`, version: 1 };
}

export function linkFile(dataDir) {
  return join(leagueDir(dataDir), 'league-link.json');
}

export function sanitizeLink(record, origin, { authExpired = false, publicEventUrl = null } = {}) {
  if (!record || record.apiOrigin !== origin) {
    return {
      linked: false,
      companionId: null,
      name: null,
      coachName: null,
      portraitKey: null,
      authExpired: false,
      publicEventUrl,
      profileUrl: null,
    };
  }
  return {
    linked: true,
    companionId: record.companionId,
    name: record.name ?? '',
    coachName: record.coachName ?? '',
    portraitKey: record.portraitKey ?? null,
    authExpired: Boolean(authExpired),
    publicEventUrl,
    profileUrl: LEAGUE_ID.test(record.companionId)
      ? new URL(`/companions/${encodeURIComponent(record.companionId)}`, origin).toString()
      : null,
    challengesUrl: new URL('/challenges', origin).toString(),
  };
}

export function createLeagueService({
  dataDir,
  apiOrigin = process.env.LEAGUE_API_ORIGIN,
  fetchImpl = globalThis.fetch,
  now = () => new Date(),
  timeoutMs = 10_000,
} = {}) {
  const origin = parseLeagueApiOrigin(apiOrigin);
  let pendingPairing = null;
  let authExpired = false;

  const publicEventUrl = eventId => (
    LEAGUE_ID.test(eventId) ? new URL(`/events/${encodeURIComponent(eventId)}`, origin).toString() : null
  );

  async function requestJson(method, path, { body, bearerToken } = {}) {
    const url = new URL(path, origin);
    if (url.origin !== origin) throw new Error('Origin mismatch.');
    const headers = { accept: 'application/json' };
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (bearerToken) headers.authorization = `Bearer ${bearerToken}`;
    const opts = {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    };
    let response;
    try {
      response = await fetchImpl(url.toString(), opts);
    } catch (firstErr) {
      if (url.hostname === 'localhost') {
        const ipv4 = new URL(url.toString());
        ipv4.hostname = '127.0.0.1';
        response = await fetchImpl(ipv4.toString(), opts);
      } else {
        throw firstErr;
      }
    }
    let json = null;
    try { json = await response.json(); } catch {}
    return { status: response.status, ok: response.ok, json };
  }

  async function readLink() {
    const res = await readJsonSafe(linkFile(dataDir), 16 * 1024);
    if (!res.ok || !isObject(res.data)) return null;
    const d = res.data;
    if (!LEAGUE_ID.test(d.companionId ?? '') || typeof d.deviceToken !== 'string' || d.deviceToken.length < 16 || d.apiOrigin !== origin) {
      return null;
    }
    return d;
  }

  async function saveLink(record) {
    await writeJsonAtomic(linkFile(dataDir), record);
  }

  async function getLineup(eventId = 'current') {
    if (eventId !== 'current' && !LEAGUE_ID.test(eventId)) return { status: 'not-found', lineup: null };
    try {
      const res = await requestJson('GET', `/api/v1/events/${encodeURIComponent(eventId)}/lineup`);
      if (res.status === 404) return { status: 'not-found', lineup: null };
      if (!res.ok || !isObject(res.json) || !Array.isArray(res.json.entrants)) {
        return { status: 'unavailable', lineup: null, errorDetail: `HTTP ${res.status}` };
      }
      const raw = res.json;
      const entrants = raw.entrants.slice(0, MAX_ENTRANTS)
        .filter(e => isObject(e) && LEAGUE_ID.test(e.companionId ?? '') && typeof e.name === 'string')
        .map(e => ({
          companionId: e.companionId,
          name: cleanText(e.name, 80),
          coachName: cleanText(e.coachName ?? '', 80),
          portraitKey: PORTRAIT_KEY.test(e.portraitKey ?? '') ? e.portraitKey : 'cat',
          harnesses: Array.isArray(e.harnesses)
            ? e.harnesses.filter(h => typeof h === 'string' && ['antigravity', 'codex', 'copilot'].includes(h))
            : [],
          warmedUp: e.warmedUp === true,
          matchForm: ['active', 'match-fit', 'peak-form'].includes(e.matchForm) ? e.matchForm : null,
          crewFriends: Array.isArray(e.crewFriends) ? e.crewFriends.filter(x => KNOWN_ANIMALS.includes(x)).slice(0, 3) : [],
        }));
      return {
        status: 'available',
        lineup: {
          eventId: raw.eventId,
          title: cleanText(raw.title ?? "This Week's Battle Royale", 120),
          startsAt: String(raw.startsAt ?? ''),
          cutoffAt: String(raw.cutoffAt ?? ''),
          entrants,
        },
      };
    } catch (err) {
      const code = err?.cause?.code || err?.code || err?.message || 'network error';
      return { status: 'unavailable', lineup: null, errorDetail: cleanText(String(code), 80) };
    }
  }

  async function syncMarks() {
    const link = await readLink();
    if (!link) return { status: 'not-linked', synced: 0, trophies: 0, medals: 0, plasters: 0, updated: false };
    let localCompanionId;
    try {
      localCompanionId = await ensureLocalCompanionId(dataDir, now());
    } catch {
      return { status: 'error', synced: 0, trophies: 0, medals: 0, plasters: 0, updated: false };
    }
    try {
      const res = await requestJson('GET', `/api/v1/companions/${encodeURIComponent(link.companionId)}/marks`);
      if (res.status === 404) return { status: 'not-found', synced: 0, trophies: 0, medals: 0, plasters: 0, updated: false };
      if (!res.ok || !isObject(res.json) || res.json.companionId !== link.companionId || !Array.isArray(res.json.marks)) {
        return { status: 'unavailable', synced: 0, trophies: 0, medals: 0, plasters: 0, updated: false };
      }
      const mapped = [];
      const seen = new Set();
      for (const item of res.json.marks) {
        if (mapped.length >= MAX_MARKS_ENTRIES) break;
        const m = mapLeagueMark(item, origin);
        if (!m || seen.has(m.id)) continue;
        seen.add(m.id);
        mapped.push(m);
      }
      const merged = await mergeLeagueMarks(dataDir, localCompanionId, mapped);
      if (merged.status !== 'ok') {
        return { status: merged.status, synced: 0, trophies: 0, medals: 0, plasters: 0, updated: false };
      }
      let trophies = 0, medals = 0, plasters = 0;
      for (const m of mapped) {
        if (m.kind === 'trophy') trophies++;
        else if (m.kind === 'medal') medals++;
        else if (m.kind === 'plaster') plasters++;
      }
      return { status: 'ok', synced: mapped.length, trophies, medals, plasters, updated: merged.updated };
    } catch {
      return { status: 'unavailable', synced: 0, trophies: 0, medals: 0, plasters: 0, updated: false };
    }
  }

  async function snapshot(eventId = 'current', { syncMarks: doSync = false } = {}) {
    if (pendingPairing && Date.parse(pendingPairing.expiresAt) <= now().valueOf()) pendingPairing = null;
    const lineupRes = await getLineup(eventId);
    const lineup = lineupRes.lineup;
    const eventUrl = lineup ? publicEventUrl(lineup.eventId) : null;
    const link = await readLink();

    let owner = null;
    let ownerUnavailable = false;
    if (link && lineup) {
      try {
        const ownerRes = await requestJson('GET', `/api/v1/owner/events/${encodeURIComponent(lineup.eventId)}`, {
          bearerToken: link.deviceToken,
        });
        if (ownerRes.status === 401 || ownerRes.status === 403) {
          authExpired = true;
        } else if (ownerRes.ok && isObject(ownerRes.json)) {
          authExpired = false;
          owner = {
            eventId: ownerRes.json.eventId ?? lineup.eventId,
            registered: ownerRes.json.registered === true,
            companionId: ownerRes.json.companionId ?? link.companionId,
            companionName: ownerRes.json.companionName ?? link.name,
            coachName: ownerRes.json.coachName ?? link.coachName,
            portraitKey: typeof ownerRes.json.portraitKey === 'string' && PORTRAIT_KEY.test(ownerRes.json.portraitKey) ? ownerRes.json.portraitKey : null,
            isEntered: ownerRes.json.isEntered === true,
            canEnter: ownerRes.json.canEnter === true,
            cutoffPassed: ownerRes.json.cutoffPassed === true,
            variationId: ownerRes.json.registered === true && ownerRes.json.isEntered === true &&
              ownerRes.json.eventId === lineup.eventId && ownerRes.json.companionId === link.companionId &&
              typeof ownerRes.json.variationId === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(ownerRes.json.variationId)
              ? ownerRes.json.variationId : null,
            cueId: typeof ownerRes.json.cueId === 'string' ? ownerRes.json.cueId : null,
            warmedUp: ownerRes.json.warmedUp === true,
            matchForm: ['active', 'match-fit', 'peak-form'].includes(ownerRes.json.matchForm) ? ownerRes.json.matchForm : null,
            crewFriends: Array.isArray(ownerRes.json.crewFriends) ? ownerRes.json.crewFriends.filter(x => KNOWN_ANIMALS.includes(x)).slice(0, 3) : [],
          };
        } else {
          ownerUnavailable = true;
        }
      } catch {
        ownerUnavailable = true;
      }
    } else if (!link) {
      authExpired = false;
    }

    let marksSync = null;
    if (doSync && link && !authExpired) {
      marksSync = await syncMarks();
    }

    let settledMatch = null;
    if (lineup?.eventId) {
      const startMs = Date.parse(lineup.startsAt);
      if (Number.isFinite(startMs) && now().valueOf() >= startMs) {
        try {
          const matchRes = await requestJson('GET', `/api/v1/matches/${encodeURIComponent(lineup.eventId)}`);
          if (matchRes.ok && isObject(matchRes.json) && typeof matchRes.json.matchId === 'string' && Array.isArray(matchRes.json.placements)) {
            const matchId = matchRes.json.matchId;
            settledMatch = {
              matchId,
              title: cleanText(matchRes.json.title ?? lineup.title, 120),
              replayUrl: new URL(`/matches/${encodeURIComponent(matchId)}`, origin).toString(),
              podium: [...matchRes.json.placements]
                .sort((a, b) => Number(a.placement) - Number(b.placement))
                .slice(0, 3)
                .map(p => ({
                  companionId: String(p.companionId ?? ''),
                  name: cleanText(p.name ?? '', 80),
                  placement: Number(p.placement),
                })),
              ownPlacement: link && !authExpired
                ? (matchRes.json.placements.find(p => p.companionId === link.companionId)?.placement ?? null)
                : null,
            };
            if (!marksSync && link && !authExpired) {
              marksSync = await syncMarks();
            }
          }
        } catch {
          // Settled match lookup is fail-soft.
        }
      }
    }

    let lifeSummary = null;
    let remoteSettings = null;
    if (link && !authExpired) {
      remoteSettings = await getSettings();
      try {
        const lifeRes = await requestJson('GET', `/api/v1/companions/${encodeURIComponent(link.companionId)}/life`, {
          bearerToken: link.deviceToken,
        });
        if (lifeRes.ok && isObject(lifeRes.json)) {
          const sharedDays = Array.isArray(lifeRes.json.sharedDays) ? lifeRes.json.sharedDays : [];
          const keepsakes = Array.isArray(lifeRes.json.keepsakes) ? lifeRes.json.keepsakes : [];
          const equipped = keepsakes.find(k => isObject(k) && k.equipped === true && typeof k.label === 'string') ?? null;
          lifeSummary = {
            sharedDaysCount: sharedDays.length,
            trickLearned: lifeRes.json.returnPassLearned === true,
            equippedKeepsake: equipped ? cleanText(equipped.label, 80) : null,
            lifeUrl: new URL('/play?life=1', origin).toString(),
          };
        }
      } catch {
        // Life sync is optional and fail-soft.
      }
    }

    return {
      status: lineupRes.status,
      ...(lineupRes.errorDetail ? { errorDetail: lineupRes.errorDetail } : {}),
      lineup,
      settledMatch,
      publicEventUrl: eventUrl,
      link: sanitizeLink(link, origin, { authExpired, publicEventUrl: eventUrl }),
      owner,
      ownerUnavailable,
      ...(lifeSummary ? { lifeSummary } : {}),
      ...(remoteSettings ? { remoteSettings } : {}),
      pendingPairing: pendingPairing
        ? { pairingId: pendingPairing.pairingId, confirmUrl: pendingPairing.confirmUrl, expiresAt: pendingPairing.expiresAt }
        : null,
      marksSync,
    };
  }

  async function startPairing(profile) {
    const localCompanionId = await ensureLocalCompanionId(dataDir, now());
    const animal = KNOWN_ANIMALS.includes(profile.avatarId) ? profile.avatarId : 'cat';
    const appearancePack = buildAppearancePack(animal);
    const payloadBase = {
      localCompanionId,
      name: cleanText(profile.companionName || 'Kiki', 80) || 'Kiki',
      animal,
      portraitKey: animal,
      ...(appearancePack ? { appearancePack } : {}),
    };

    try {
      let res = await requestJson('POST', '/api/v1/pairings', { body: { plugin: 'antigravity', ...payloadBase } });
      if (res.status === 400) {
        // Fallback for Companion League API builds that currently allow only codex/copilot plugin IDs.
        res = await requestJson('POST', '/api/v1/pairings', { body: { plugin: 'codex', ...payloadBase } });
      }
      if (res.status !== 201 || !isObject(res.json) || typeof res.json.pairingId !== 'string' ||
          typeof res.json.confirmPath !== 'string' || typeof res.json.pollToken !== 'string') {
        return { status: 'unavailable' };
      }
      const confirmUrl = new URL(res.json.confirmPath, origin);
      if (confirmUrl.origin !== origin) return { status: 'unavailable' };
      pendingPairing = {
        pairingId: res.json.pairingId,
        pollToken: res.json.pollToken,
        confirmUrl: confirmUrl.toString(),
        expiresAt: String(res.json.expiresAt ?? new Date(now().valueOf() + 15 * 60_000).toISOString()),
        localCompanionId,
      };
      return {
        status: 'pending',
        pairingId: pendingPairing.pairingId,
        confirmUrl: pendingPairing.confirmUrl,
        expiresAt: pendingPairing.expiresAt,
      };
    } catch {
      return { status: 'unavailable' };
    }
  }

  async function pollPairing() {
    if (!pendingPairing) return { pairing: { status: 'none' } };
    if (Date.parse(pendingPairing.expiresAt) <= now().valueOf()) {
      pendingPairing = null;
      return { pairing: { status: 'expired' } };
    }
    try {
      const res = await requestJson('POST', `/api/v1/pairings/${encodeURIComponent(pendingPairing.pairingId)}/exchange`, {
        body: { pollToken: pendingPairing.pollToken },
      });
      if (res.status === 202) {
        return {
          pairing: {
            status: 'pending',
            pairingId: pendingPairing.pairingId,
            confirmUrl: pendingPairing.confirmUrl,
            expiresAt: pendingPairing.expiresAt,
          },
        };
      }
      if (res.status === 200 && isObject(res.json) && res.json.status === 'confirmed' && typeof res.json.deviceToken === 'string') {
        const record = {
          apiOrigin: origin,
          companionId: res.json.companionId,
          pluginLinkId: res.json.pluginLinkId ?? null,
          localCompanionId: pendingPairing.localCompanionId,
          name: cleanText(res.json.name ?? '', 80),
          coachName: cleanText(res.json.coachName ?? '', 80),
          animal: res.json.animal ?? 'cat',
          portraitKey: res.json.portraitKey ?? 'cat',
          appearancePack: res.json.appearancePack ?? null,
          deviceToken: res.json.deviceToken,
          expiresAt: res.json.expiresAt ?? null,
          linkedAt: now().toISOString(),
        };
        pendingPairing = null;
        authExpired = false;
        await saveLink(record);
        const snap = await snapshot('current', { syncMarks: true });
        return { pairing: { status: 'confirmed' }, ...snap };
      }
      if (res.status === 410) { pendingPairing = null; return { pairing: { status: 'expired' } }; }
      if (res.status === 409) { pendingPairing = null; return { pairing: { status: 'already-exchanged' } }; }
      return { pairing: { status: 'unavailable' } };
    } catch {
      return { pairing: { status: 'unavailable' } };
    }
  }

  function cancelPairing() {
    pendingPairing = null;
    return { pairing: { status: 'cancelled' } };
  }

  async function enterEvent(eventId) {
    const link = await readLink();
    if (!link) return { entry: { status: 'not-linked' }, ...(await snapshot(eventId)) };
    try {
      const res = await requestJson(
        'PUT',
        `/api/v1/events/${encodeURIComponent(eventId)}/entries/${encodeURIComponent(link.companionId)}`,
        { bearerToken: link.deviceToken },
      );
      if (res.status === 200 || res.status === 201) {
        authExpired = false;
        const snap = await snapshot(eventId);
        return { entry: { status: 'confirmed', created: res.status === 201 || res.json?.created === true }, ...snap };
      }
      if (res.status === 401 || res.status === 403) {
        authExpired = true;
        return { entry: { status: 'unauthorized' }, ...(await snapshot(eventId)) };
      }
      if (res.status === 409) {
        return { entry: { status: 'conflict', reason: cleanText(res.json?.error ?? '', 120) }, ...(await snapshot(eventId)) };
      }
      return { entry: { status: 'unavailable' }, ...(await snapshot(eventId)) };
    } catch {
      return { entry: { status: 'unavailable' }, ...(await snapshot(eventId)) };
    }
  }

  function sanitizeRemoteSettings(raw, expectedId) {
    if (!isObject(raw) || raw.companionId !== expectedId) return null;
    const name = cleanText(raw.name ?? '', 80);
    if (!name || !KNOWN_ANIMALS.includes(raw.animal) || !PORTRAIT_KEY.test(raw.portraitKey ?? '')) return null;
    return {
      companionId: raw.companionId,
      name,
      animal: raw.animal,
      portraitKey: raw.portraitKey,
      openToChallenges: raw.openToChallenges === true,
      look: raw.look === 'classic' ? 'classic' : 'illustrated',
      view: raw.view === 'head' ? 'head' : 'upper',
      season: typeof raw.season === 'string' ? raw.season : 'auto',
      showMarks: raw.showMarks !== false,
      wardrobe: normalizeWardrobe(raw.wardrobe),
      harnesses: sanitizeHarnesses(raw.harnesses),
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : null,
    };
  }

  async function getSettings() {
    const link = await readLink();
    if (!link || authExpired) return null;
    try {
      const res = await requestJson('GET', `/api/v1/companions/${encodeURIComponent(link.companionId)}/settings`, {
        bearerToken: link.deviceToken,
      });
      if (res.status === 401 || res.status === 403) {
        authExpired = true;
        return null;
      }
      if (res.ok && isObject(res.json)) {
        authExpired = false;
        const sanitized = sanitizeRemoteSettings(res.json, link.companionId);
        if (sanitized && (sanitized.name !== link.name || sanitized.portraitKey !== link.portraitKey)) {
          try {
            await saveLink({ ...link, name: sanitized.name, portraitKey: sanitized.portraitKey });
          } catch {
            // Best-effort refresh of cached link display name.
          }
        }
        return sanitized;
      }
      return null;
    } catch {
      return null;
    }
  }

  async function syncSettings(profile, { matchForm = null, crewFriends = null } = {}) {
    const link = await readLink();
    if (!link || authExpired) return { synced: false, reason: link ? 'unauthorized' : 'not-linked' };
    const animal = KNOWN_ANIMALS.includes(profile.avatarId) ? profile.avatarId : 'cat';
    const appearancePack = profile.look === 'illustrated' ? buildAppearancePack(animal) : null;
    const cleanName = cleanText(profile.companionName ?? '', 80);
    const safeForm = ['none', 'active', 'match-fit', 'peak-form'].includes(matchForm) ? matchForm : null;
    const safeCrew = Array.isArray(crewFriends)
      ? [...new Set(crewFriends.filter(s => KNOWN_ANIMALS.includes(s) && s !== animal))].slice(0, 3)
      : null;
    const body = {
      ...(cleanName ? { name: cleanName } : {}),
      animal,
      portraitKey: animal,
      appearancePack,
      look: profile.look === 'classic' ? 'classic' : 'illustrated',
      view: profile.view === 'head' ? 'head' : 'upper',
      season: typeof profile.season === 'string' ? profile.season : 'auto',
      showMarks: profile.showMarks !== false,
      wardrobe: normalizeWardrobe(profile.wardrobe),
      ...(safeForm ? { matchForm: safeForm } : {}),
      ...(safeCrew && safeCrew.length > 0 ? { crewFriends: safeCrew } : {}),
    };
    try {
      const res = await requestJson('PATCH', `/api/v1/companions/${encodeURIComponent(link.companionId)}/settings`, {
        bearerToken: link.deviceToken,
        body,
      });
      if (res.status === 401 || res.status === 403) {
        authExpired = true;
        return { synced: false, reason: 'unauthorized' };
      }
      if (res.ok && isObject(res.json)) {
        authExpired = false;
        const remote = sanitizeRemoteSettings(res.json, link.companionId);
        if (remote && (link.name !== remote.name || link.portraitKey !== remote.portraitKey)) {
          await saveLink({ ...link, name: remote.name, portraitKey: remote.portraitKey, appearancePack });
        }
        return { synced: true, remoteSettings: remote };
      }
      return { synced: false, reason: 'unavailable' };
    } catch {
      return { synced: false, reason: 'offline' };
    }
  }

  async function syncAppearance(profile) {
    const link = await readLink();
    if (!link || authExpired) return;
    const animal = KNOWN_ANIMALS.includes(profile.avatarId) ? profile.avatarId : 'cat';
    const appearancePack = profile.look === 'illustrated' ? buildAppearancePack(animal) : null;
    const cleanName = cleanText(profile.companionName ?? '', 80);
    try {
      const res = await requestJson('PATCH', `/api/v1/companions/${encodeURIComponent(link.companionId)}/appearance`, {
        bearerToken: link.deviceToken,
        body: {
          portraitKey: animal,
          appearancePack,
          ...(cleanName ? { name: cleanName } : {}),
        },
      });
      if (res.ok && cleanName && link.name !== cleanName) {
        await saveLink({ ...link, name: cleanName, portraitKey: animal, appearancePack });
      }
    } catch {
      // Best-effort offline tolerance.
    }
  }

  async function equipCoaching(eventId = 'current', { variationId, cueId, warmedUp, matchForm, crewFriends } = {}) {
    const link = await readLink();
    if (!link) return { status: 'not-linked' };
    try {
      const body = {};
      if (typeof variationId === 'string' && variationId.trim()) body.variationId = variationId.trim();
      if (typeof cueId === 'string' && cueId.trim()) body.cueId = cueId.trim();
      if (warmedUp === true) body.warmedUp = true;
      if (['none', 'active', 'match-fit', 'peak-form'].includes(matchForm)) body.matchForm = matchForm;
      if (Array.isArray(crewFriends)) {
        const clean = [...new Set(crewFriends.filter(s => KNOWN_ANIMALS.includes(s)))].slice(0, 3);
        if (clean.length > 0) body.crewFriends = clean;
      }
      const res = await requestJson(
        'PUT',
        `/api/v1/events/${encodeURIComponent(eventId || 'current')}/entries/${encodeURIComponent(link.companionId)}/coaching`,
        { bearerToken: link.deviceToken, body },
      );
      if (res.ok && isObject(res.json)) {
        authExpired = false;
        return { status: 'equipped', coaching: res.json };
      }
      if (res.status === 401 || res.status === 403) {
        authExpired = true;
        return { status: 'unauthorized' };
      }
      if (res.status === 409) {
        return { status: 'conflict', reason: cleanText(res.json?.error ?? '', 120) };
      }
      return { status: 'unavailable', reason: cleanText(res.json?.error ?? `HTTP ${res.status}`, 120) };
    } catch {
      return { status: 'offline' };
    }
  }

  async function runQuickSpar({ animal, name, variationId, cueId, warmedUp = false, matchForm = null, crewFriends = null, rivalCompanionId = null, seed = null, wardrobe = null } = {}) {
    const link = await readLink();
    const safeAnimal = KNOWN_ANIMALS.includes(animal) ? animal : 'cat';
    const compactWardrobe = wardrobe ? toCompactWardrobe(wardrobe) : null;
    const safeForm = ['active', 'match-fit', 'peak-form'].includes(matchForm) ? matchForm : null;
    const safeCrew = Array.isArray(crewFriends)
      ? [...new Set(crewFriends.filter(s => KNOWN_ANIMALS.includes(s) && s !== safeAnimal))].slice(0, 3)
      : null;
    const body = {
      ...(link && !authExpired ? { companionId: link.companionId } : { animal: safeAnimal, name: cleanText(name || 'Companion', 80) || 'Companion' }),
      ...(typeof variationId === 'string' && variationId.trim() ? { variationId: variationId.trim() } : {}),
      ...(typeof cueId === 'string' && cueId.trim() ? { cueId: cueId.trim() } : {}),
      warmedUp: warmedUp === true,
      ...(safeForm ? { matchForm: safeForm } : {}),
      ...(safeCrew && safeCrew.length > 0 ? { crewFriends: safeCrew } : {}),
      ...(typeof rivalCompanionId === 'string' && LEAGUE_ID.test(rivalCompanionId) ? { rivalCompanionId } : {}),
      ...(typeof seed === 'string' && seed.trim() ? { seed: seed.trim().slice(0, 64) } : {}),
      ...(compactWardrobe ? { wardrobe: compactWardrobe } : {}),
    };
    try {
      const res = await requestJson('POST', '/api/v1/matches/spar', { body });
      if (res.ok && isObject(res.json) && Array.isArray(res.json.events)) {
        return { status: 'ok', spar: res.json };
      }
      return { status: 'offline', reason: cleanText(res.json?.error ?? `HTTP ${res.status}`, 80) };
    } catch {
      return { status: 'offline' };
    }
  }

  async function readLocalChallenges() {
    const res = await readJsonSafe(challengesFile(dataDir), 64 * 1024);
    if (!res.ok || !isObject(res.data)) return [];
    const list = Array.isArray(res.data.incoming) ? res.data.incoming
      : (Array.isArray(res.data.challenges) ? res.data.challenges : []);
    const nowMs = now().valueOf();
    const out = [];
    for (const item of list.slice(0, MAX_CHALLENGES)) {
      const clean = sanitizeChallengeItem(item, origin);
      if (!clean || clean.status !== 'pending') continue;
      if (clean.expiresAt && Number.isFinite(Date.parse(clean.expiresAt)) && Date.parse(clean.expiresAt) <= nowMs) continue;
      out.push({ ...clean, localOnly: true });
    }
    return out;
  }

  async function listRivals(excludeId = null, bearerToken = null, { openOnly = true } = {}) {
    try {
      const path = openOnly ? '/api/v1/companions?openToChallenges=true' : '/api/v1/companions';
      const res = await requestJson('GET', path, bearerToken ? { bearerToken } : {});
      if (!res.ok || !isObject(res.json) || !Array.isArray(res.json.companions)) return [];
      return res.json.companions
        .filter(c => isObject(c) && LEAGUE_ID.test(c.companionId ?? '') && c.companionId !== excludeId)
        .slice(0, 100)
        .map(c => ({
          companionId: c.companionId,
          name: cleanText(c.name ?? '', 80),
          coachName: cleanText(c.coachName ?? '', 80),
          animal: KNOWN_ANIMALS.includes(c.animal) ? c.animal : 'cat',
          portraitKey: PORTRAIT_KEY.test(c.portraitKey ?? '') ? c.portraitKey : 'cat',
          harnesses: sanitizeHarnesses(c.harnesses),
          openToChallenges: c.openToChallenges !== false,
          isSeeded: c.isSeeded === true,
          wardrobe: c.wardrobe && isObject(c.wardrobe) ? toCompactWardrobe(c.wardrobe) : null,
          headToHead: sanitizeRivalRecord(c.headToHead, origin),
          pendingChallenge: sanitizePendingSummary(c.pendingChallenge, origin),
        }))
        .filter(c => Boolean(c.name));
    } catch {
      return [];
    }
  }

  async function setOpenToChallenges(openToChallenges) {
    const link = await readLink();
    if (!link) return { status: 'not-linked', reason: 'Register your companion first.' };
    try {
      const res = await requestJson('PATCH', `/api/v1/companions/${encodeURIComponent(link.companionId)}/challenge-settings`, {
        bearerToken: link.deviceToken,
        body: { openToChallenges: Boolean(openToChallenges) },
      });
      if (res.ok && isObject(res.json)) {
        authExpired = false;
        return { status: 'ok', openToChallenges: res.json.openToChallenges === true };
      }
      if (res.status === 401 || res.status === 403) {
        authExpired = true;
        return { status: 'unauthorized', reason: 'Re-link your companion to update availability.' };
      }
      return { status: 'unavailable', reason: cleanText(res.json?.error ?? `HTTP ${res.status}`, 120) };
    } catch {
      return { status: 'offline', reason: 'Companion League is unreachable.' };
    }
  }

  async function listChallenges({ includeRivals = false } = {}) {
    const link = await readLink();
    const localIncoming = await readLocalChallenges();
    const challengesUrl = new URL('/challenges', origin).toString();
    if (!link) {
      return {
        status: localIncoming.length > 0 ? 'local' : 'not-linked',
        linked: false,
        companionId: null,
        openToChallenges: false,
        maxPendingOutgoing: 3,
        activePendingOutgoing: 0,
        incoming: localIncoming,
        outgoing: [],
        recent: [],
        rivalries: [],
        rivals: [],
        challengesUrl,
      };
    }

    try {
      const [res, rivals] = await Promise.all([
        requestJson('GET', '/api/v1/challenges', { bearerToken: link.deviceToken }),
        includeRivals ? listRivals(link.companionId, link.deviceToken, { openOnly: true }) : Promise.resolve([]),
      ]);
      if (res.status === 401 || res.status === 403) {
        authExpired = true;
        return {
          status: 'unauthorized',
          linked: true,
          authExpired: true,
          companionId: link.companionId,
          openToChallenges: false,
          maxPendingOutgoing: 3,
          activePendingOutgoing: 0,
          incoming: localIncoming,
          outgoing: [],
          recent: [],
          rivalries: [],
          rivals,
          challengesUrl,
        };
      }
      if (!res.ok || !isObject(res.json)) {
        return {
          status: localIncoming.length > 0 ? 'local' : 'unavailable',
          linked: true,
          companionId: link.companionId,
          openToChallenges: false,
          maxPendingOutgoing: 3,
          activePendingOutgoing: 0,
          incoming: localIncoming,
          outgoing: [],
          recent: [],
          rivalries: [],
          rivals,
          challengesUrl,
        };
      }
      authExpired = false;
      const apiIncoming = (Array.isArray(res.json.incoming) ? res.json.incoming : [])
        .map(c => sanitizeChallengeItem(c, origin))
        .filter(Boolean);
      const seenIds = new Set(apiIncoming.map(c => c.challengeId));
      const mergedIncoming = [...apiIncoming, ...localIncoming.filter(c => !seenIds.has(c.challengeId))].slice(0, MAX_CHALLENGES);
      const outgoing = (Array.isArray(res.json.outgoing) ? res.json.outgoing : [])
        .map(c => sanitizeChallengeItem(c, origin))
        .filter(Boolean)
        .slice(0, MAX_CHALLENGES);
      const recent = (Array.isArray(res.json.recent) ? res.json.recent : [])
        .map(c => sanitizeChallengeItem(c, origin))
        .filter(Boolean)
        .slice(0, 12);
      const rivalries = (Array.isArray(res.json.rivalries) ? res.json.rivalries : [])
        .map(r => sanitizeRivalryItem(r, origin))
        .filter(Boolean)
        .slice(0, 50);
      return {
        status: 'ok',
        linked: true,
        companionId: res.json.companionId ?? link.companionId,
        openToChallenges: res.json.openToChallenges === true,
        maxPendingOutgoing: Number.isInteger(res.json.maxPendingOutgoing) ? res.json.maxPendingOutgoing : 3,
        activePendingOutgoing: Number.isInteger(res.json.activePendingOutgoing) ? res.json.activePendingOutgoing : outgoing.length,
        incoming: mergedIncoming,
        outgoing,
        recent,
        rivalries,
        rivals,
        challengesUrl,
      };
    } catch {
      return {
        status: localIncoming.length > 0 ? 'local' : 'offline',
        linked: true,
        companionId: link.companionId,
        openToChallenges: false,
        maxPendingOutgoing: 3,
        activePendingOutgoing: 0,
        incoming: localIncoming,
        outgoing: [],
        recent: [],
        rivalries: [],
        rivals: [],
        challengesUrl,
      };
    }
  }

  async function createChallenge(targetCompanionId) {
    const link = await readLink();
    if (!link) return { status: 'not-linked', reason: 'Register your companion first.' };
    if (typeof targetCompanionId !== 'string' || !LEAGUE_ID.test(targetCompanionId.trim())) {
      return { status: 'invalid', reason: 'Choose a valid rival companion.' };
    }
    const targetId = targetCompanionId.trim();
    if (targetId === link.companionId) {
      return { status: 'invalid', reason: 'Your companion cannot challenge itself.' };
    }
    try {
      const res = await requestJson('POST', '/api/v1/challenges', {
        bearerToken: link.deviceToken,
        body: { targetCompanionId: targetId },
      });
      if (res.status === 201 && isObject(res.json)) {
        authExpired = false;
        return { status: 'created', challenge: sanitizeChallengeItem(res.json, origin) };
      }
      if (res.status === 401 || res.status === 403) {
        authExpired = true;
        return { status: 'unauthorized', reason: 'Re-link your companion to send challenges.' };
      }
      if (res.status === 409) {
        return { status: 'conflict', reason: cleanText(res.json?.error ?? 'Challenge already pending or limit reached.', 140) };
      }
      if (res.status === 404) {
        return { status: 'not-found', reason: 'Rival companion not found.' };
      }
      return { status: 'unavailable', reason: cleanText(res.json?.error ?? `HTTP ${res.status}`, 120) };
    } catch {
      return { status: 'offline', reason: 'Companion League is unreachable.' };
    }
  }

  async function declineChallenge(challengeId) {
    const link = await readLink();
    if (!link) return { status: 'not-linked', reason: 'Not linked.' };
    if (typeof challengeId !== 'string' || !LEAGUE_ID.test(challengeId.trim())) {
      return { status: 'invalid', reason: 'Invalid challenge ID.' };
    }
    try {
      const res = await requestJson('POST', `/api/v1/challenges/${encodeURIComponent(challengeId.trim())}/decline`, {
        bearerToken: link.deviceToken,
      });
      if (res.ok && isObject(res.json)) {
        authExpired = false;
        return { status: 'declined', challenge: sanitizeChallengeItem(res.json, origin) };
      }
      if (res.status === 401 || res.status === 403) {
        authExpired = true;
        return { status: 'unauthorized', reason: 'Re-link your companion first.' };
      }
      if (res.status === 409) {
        return { status: 'conflict', reason: cleanText(res.json?.error ?? 'Challenge already closed.', 120) };
      }
      return { status: 'unavailable', reason: cleanText(res.json?.error ?? `HTTP ${res.status}`, 120) };
    } catch {
      return { status: 'offline', reason: 'Companion League is unreachable.' };
    }
  }

  async function unlink() {
    pendingPairing = null;
    authExpired = false;
    await unlinkFileSafe(linkFile(dataDir));
    return { unlinked: true, ...(await snapshot('current')) };
  }

  return {
    apiOrigin: origin,
    snapshot,
    startPairing,
    pollPairing,
    cancelPairing,
    enterEvent,
    syncMarks,
    syncAppearance,
    getSettings,
    syncSettings,
    equipCoaching,
    runQuickSpar,
    listChallenges,
    setOpenToChallenges,
    createChallenge,
    declineChallenge,
    unlink,
  };
}

async function unlinkFileSafe(filePath) {
  await unlink(filePath).catch(err => {
    if (err?.code !== 'ENOENT') throw err;
  });
}
