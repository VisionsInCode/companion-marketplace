import { dirname, join } from 'node:path';
import { ChatBindingError, hostThreadId } from './chat-binding.mjs';
import { companionDataRoot } from './companion-data.mjs';
import { UUID } from './contract.mjs';
import {
  buildAppearancePack,
  createLeagueClient,
  createLeagueLinkStore,
  isLeagueEventId,
  isLeagueId,
  LEAGUE_KNOWN_ANIMALS,
  sanitizeLeagueLink,
} from './league-client.mjs';
import { createPlayStore, PLAY_KINDS, VALID_CUES } from './play-store.mjs';
import { animalCoachingInfo, normalizeCoachingVariation } from './handsfree/play-module.mjs';

const own = (value, key) => Object.hasOwn(value, key);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const uuid = value => typeof value === 'string' && value.length === 36 && UUID.test(value);
const integer = value => Number.isSafeInteger(value) && value >= 0;
const animalLabels = Object.freeze({
  bear: 'Bear', cat: 'Cat', dog: 'Dog', lion: 'Lion', mouse: 'Mouse',
  octopus: 'Octopus', owl: 'Owl', panda: 'Panda', penguin: 'Penguin', rabbit: 'Rabbit', tiger: 'Tiger',
});
const knownAnimals = new Set(LEAGUE_KNOWN_ANIMALS);

const rendererFields = {
  frontendId: { type: 'string', pattern: UUID.source.replaceAll('a-f', 'a-fA-F') },
  rendererGeneration: { type: 'integer', minimum: 0 },
};
const eventIdProperty = { type: 'string', pattern: '^[A-Za-z0-9_-]{1,128}$' };
const explicitUserProperty = { type: 'boolean', const: true };
const appOnly = { ui: { visibility: ['app'] } };

const lineupFields = { ...rendererFields, eventId: eventIdProperty };
const pairStartFields = { ...rendererFields, explicitUser: explicitUserProperty };
const pairPollFields = { ...rendererFields };
const pairCancelFields = { ...rendererFields, explicitUser: explicitUserProperty };
const unlinkFields = { ...rendererFields, explicitUser: explicitUserProperty };
const enterFields = { ...rendererFields, eventId: eventIdProperty, explicitUser: explicitUserProperty };
const syncMarksFields = { ...rendererFields, explicitUser: explicitUserProperty };
const playStateFields = { ...rendererFields };
const playLogFields = {
  ...rendererFields,
  explicitUser: explicitUserProperty,
  kind: { type: 'string', enum: [...PLAY_KINDS] },
  score: { type: 'integer', minimum: 0, maximum: 100000 },
  streak: { type: 'integer', minimum: 0, maximum: 10000 },
  warmedUp: { type: 'boolean' },
  scoutingNote: { type: 'string', maxLength: 160 },
  unlockedCue: { type: 'string', enum: [...VALID_CUES] },
};
const sparFields = {
  ...rendererFields,
  explicitUser: explicitUserProperty,
  online: { type: 'boolean', const: true },
  variationId: { type: 'string', pattern: '^[A-Za-z0-9_-]{1,64}$' },
  cueId: { type: 'string', enum: [...VALID_CUES] },
  warmedUp: { type: 'boolean' },
  rivalCompanionId: { type: 'string', pattern: '^[A-Za-z0-9_-]{1,128}$' },
};
const coachingFields = {
  ...rendererFields,
  explicitUser: explicitUserProperty,
  equipOnline: { type: 'boolean', const: true },
  eventId: eventIdProperty,
  variationId: { type: 'string', pattern: '^[A-Za-z0-9_-]{1,64}$' },
  cueId: { type: 'string', enum: [...VALID_CUES] },
  warmedUp: { type: 'boolean' },
};
const challengesListFields = {
  ...rendererFields,
  includeRivals: { type: 'boolean' },
};
const challengeSendFields = {
  ...rendererFields,
  explicitUser: explicitUserProperty,
  targetCompanionId: { type: 'string', pattern: '^[A-Za-z0-9_-]{1,128}$' },
};
const challengeDeclineFields = {
  ...rendererFields,
  explicitUser: explicitUserProperty,
  challengeId: { type: 'string', pattern: '^[A-Za-z0-9_-]{1,128}$' },
};
const challengeSettingsFields = {
  ...rendererFields,
  explicitUser: explicitUserProperty,
  openToChallenges: { type: 'boolean' },
};

export const leagueToolNames = Object.freeze({
  lineup: 'handsfree_league_lineup',
  pairStart: 'handsfree_league_pair_start',
  pairPoll: 'handsfree_league_pair_poll',
  pairCancel: 'handsfree_league_pair_cancel',
  unlink: 'handsfree_league_unlink',
  enter: 'handsfree_league_enter',
  syncMarks: 'handsfree_league_sync_marks',
  playState: 'handsfree_league_play_state',
  playLog: 'handsfree_league_play_log',
  spar: 'handsfree_league_spar',
  coaching: 'handsfree_league_coaching',
  challenges: 'handsfree_league_challenges',
  challengeSend: 'handsfree_league_challenge_send',
  challengeDecline: 'handsfree_league_challenge_decline',
  challengeSettings: 'handsfree_league_challenge_settings',
});

export const leagueTools = [
  {
    name: leagueToolNames.lineup,
    title: 'Read this week’s Companion League lineup',
    description: 'App-only lookup for the weekly Companion League lineup, sanitized link status, and owner entry state. Invoked only after an explicit panel action.',
    inputSchema: {
      type: 'object',
      properties: lineupFields,
      required: ['frontendId', 'rendererGeneration'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    _meta: appOnly,
  },
  {
    name: leagueToolNames.pairStart,
    title: 'Start Companion League registration',
    description: 'App-only explicit registration pairing start for the bound companion. Returns only a browser confirmation URL; poll and device tokens stay server-side.',
    inputSchema: {
      type: 'object',
      properties: pairStartFields,
      required: Object.keys(pairStartFields),
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    _meta: appOnly,
  },
  {
    name: leagueToolNames.pairPoll,
    title: 'Check Companion League registration status',
    description: 'App-only check for a pending registration pairing. Exchanges the server-side poll token once confirmed and stores the device token locally on disk.',
    inputSchema: {
      type: 'object',
      properties: pairPollFields,
      required: Object.keys(pairPollFields),
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    _meta: appOnly,
  },
  {
    name: leagueToolNames.pairCancel,
    title: 'Cancel pending Companion League registration',
    description: 'App-only action to discard an unconfirmed registration pairing attempt.',
    inputSchema: {
      type: 'object',
      properties: pairCancelFields,
      required: Object.keys(pairCancelFields),
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    _meta: appOnly,
  },
  {
    name: leagueToolNames.unlink,
    title: 'Unlink companion from Companion League',
    description: 'App-only action to remove the local league link file on this computer.',
    inputSchema: {
      type: 'object',
      properties: unlinkFields,
      required: Object.keys(unlinkFields),
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    _meta: appOnly,
  },
  {
    name: leagueToolNames.enter,
    title: 'Enter linked companion into this week’s Royale',
    description: 'App-only idempotent weekly Battle Royale entry for the linked companion using its server-side device token.',
    inputSchema: {
      type: 'object',
      properties: enterFields,
      required: Object.keys(enterFields),
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    _meta: appOnly,
  },
  {
    name: leagueToolNames.syncMarks,
    title: 'Sync Companion League trophies and battle marks',
    description: 'App-only explicit sync of public Companion League trophies, medals, and plasters into the local marks file.',
    inputSchema: {
      type: 'object',
      properties: syncMarksFields,
      required: Object.keys(syncMarksFields),
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    _meta: appOnly,
  },
  {
    name: leagueToolNames.playState,
    title: 'Read local Companion play and training status',
    description: 'App-only local read of Play Bonus, Bond keepsakes, Warmed Up state, unlocked cues, and draft coaching.',
    inputSchema: {
      type: 'object',
      properties: playStateFields,
      required: Object.keys(playStateFields),
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    _meta: appOnly,
  },
  {
    name: leagueToolNames.playLog,
    title: 'Record local Companion play or timing drill session',
    description: 'App-only explicit logging of a Play interaction or Timing Drill into the local diary store under the +5/day Play Bonus cap.',
    inputSchema: {
      type: 'object',
      properties: playLogFields,
      required: ['frontendId', 'rendererGeneration', 'explicitUser', 'kind'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    _meta: appOnly,
  },
  {
    name: leagueToolNames.spar,
    title: 'Run a 15-second Companion League Quick Spar',
    description: 'App-only explicitly selected online Quick Spar against a League rival.',
    inputSchema: {
      type: 'object',
      properties: sparFields,
      required: ['frontendId', 'rendererGeneration', 'explicitUser', 'online'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    _meta: appOnly,
  },
  {
    name: leagueToolNames.coaching,
    title: 'Save and equip Companion move variation and coaching cue',
    description: 'App-only save of local coaching or explicit online equip for a linked weekly Royale entry.',
    inputSchema: {
      type: 'object',
      properties: coachingFields,
      required: ['frontendId', 'rendererGeneration', 'explicitUser', 'variationId', 'cueId'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    _meta: appOnly,
  },
  {
    name: leagueToolNames.challenges,
    title: 'List friendly rival challenges',
    description: 'App-only read of incoming, outgoing, and recent friendly 1v1 challenges for the linked companion.',
    inputSchema: {
      type: 'object',
      properties: challengesListFields,
      required: ['frontendId', 'rendererGeneration'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    _meta: appOnly,
  },
  {
    name: leagueToolNames.challengeSend,
    title: 'Send friendly rival challenge',
    description: 'App-only explicit creation of a 48-hour friendly 1v1 challenge to another public companion.',
    inputSchema: {
      type: 'object',
      properties: challengeSendFields,
      required: Object.keys(challengeSendFields),
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    _meta: appOnly,
  },
  {
    name: leagueToolNames.challengeDecline,
    title: 'Decline or cancel friendly challenge',
    description: 'App-only explicit decline of an incoming friendly challenge or cancellation of a pending outgoing challenge.',
    inputSchema: {
      type: 'object',
      properties: challengeDeclineFields,
      required: Object.keys(challengeDeclineFields),
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    _meta: appOnly,
  },
  {
    name: leagueToolNames.challengeSettings,
    title: 'Update friendly challenge availability',
    description: 'App-only explicit toggle for whether this companion is open to friendly 1v1 challenges.',
    inputSchema: {
      type: 'object',
      properties: challengeSettingsFields,
      required: Object.keys(challengeSettingsFields),
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    _meta: appOnly,
  },
];

const playKindSet = new Set(PLAY_KINDS);
const validCueSet = new Set(VALID_CUES);
const safeShortToken = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value);

export function validLeagueArguments(name, args) {
  if (!object(args) || !uuid(args.frontendId) || !integer(args.rendererGeneration)) return false;
  switch (name) {
    case leagueToolNames.lineup:
      return Object.keys(args).every(key => own(lineupFields, key)) &&
        (!own(args, 'eventId') || args.eventId === 'current' || isLeagueEventId(args.eventId));
    case leagueToolNames.pairStart:
      return Object.keys(args).every(key => own(pairStartFields, key)) && args.explicitUser === true;
    case leagueToolNames.pairPoll:
      return Object.keys(args).every(key => own(pairPollFields, key));
    case leagueToolNames.pairCancel:
      return Object.keys(args).every(key => own(pairCancelFields, key)) && args.explicitUser === true;
    case leagueToolNames.unlink:
      return Object.keys(args).every(key => own(unlinkFields, key)) && args.explicitUser === true;
    case leagueToolNames.enter:
      return Object.keys(args).every(key => own(enterFields, key)) &&
        args.explicitUser === true && isLeagueEventId(args.eventId);
    case leagueToolNames.syncMarks:
      return Object.keys(args).every(key => own(syncMarksFields, key)) && args.explicitUser === true;
    case leagueToolNames.playState:
      return Object.keys(args).every(key => own(playStateFields, key));
    case leagueToolNames.playLog:
      return Object.keys(args).every(key => own(playLogFields, key)) &&
        args.explicitUser === true && playKindSet.has(args.kind) &&
        (!own(args, 'score') || (integer(args.score) && args.score <= 100000)) &&
        (!own(args, 'streak') || (integer(args.streak) && args.streak <= 10000)) &&
        (!own(args, 'warmedUp') || typeof args.warmedUp === 'boolean') &&
        (!own(args, 'scoutingNote') || (typeof args.scoutingNote === 'string' && args.scoutingNote.length <= 160)) &&
        (!own(args, 'unlockedCue') || validCueSet.has(args.unlockedCue));
    case leagueToolNames.spar:
      return Object.keys(args).every(key => own(sparFields, key)) &&
        args.explicitUser === true && args.online === true &&
        (!own(args, 'variationId') || safeShortToken(args.variationId)) &&
        (!own(args, 'cueId') || validCueSet.has(args.cueId)) &&
        (!own(args, 'warmedUp') || typeof args.warmedUp === 'boolean') &&
        (!own(args, 'rivalCompanionId') || isLeagueId(args.rivalCompanionId));
    case leagueToolNames.coaching:
      return Object.keys(args).every(key => own(coachingFields, key)) &&
        args.explicitUser === true &&
        (!own(args, 'equipOnline') || args.equipOnline === true && isLeagueEventId(args.eventId)) &&
        safeShortToken(args.variationId) &&
        validCueSet.has(args.cueId) &&
        (!own(args, 'eventId') || args.eventId === 'current' || isLeagueEventId(args.eventId)) &&
        (!own(args, 'warmedUp') || typeof args.warmedUp === 'boolean');
    case leagueToolNames.challenges:
      return Object.keys(args).every(key => own(challengesListFields, key)) &&
        (!own(args, 'includeRivals') || typeof args.includeRivals === 'boolean');
    case leagueToolNames.challengeSend:
      return Object.keys(args).every(key => own(challengeSendFields, key)) &&
        args.explicitUser === true && isLeagueId(args.targetCompanionId);
    case leagueToolNames.challengeDecline:
      return Object.keys(args).every(key => own(challengeDeclineFields, key)) &&
        args.explicitUser === true && isLeagueId(args.challengeId);
    case leagueToolNames.challengeSettings:
      return Object.keys(args).every(key => own(challengeSettingsFields, key)) &&
        args.explicitUser === true && typeof args.openToChallenges === 'boolean';
    default:
      return false;
  }
}

const panelResult = (text, league) => ({
  content: [{ type: 'text', text }],
  _meta: { league },
});

function sanitizePendingPairing(pending, nowMs) {
  if (!pending) return null;
  if (Date.parse(pending.expiresAt) <= nowMs) return null;
  return {
    pairingId: pending.pairingId,
    confirmUrl: pending.confirmUrl,
    expiresAt: pending.expiresAt,
  };
}

function extractCompanionSnapshot(state) {
  const appearance = state?.profile?.appearance ?? state?.appearance;
  const names = state?.profile?.names ?? state?.names;
  const avatarId = knownAnimals.has(appearance?.avatarId) ? appearance.avatarId : null;
  const companionName = typeof names?.companionName === 'string' ? names.companionName.trim() : '';
  return { avatarId, companionName };
}

export function createLeagueProtocol({
  dataRoot = companionDataRoot(),
  apiOrigin = process.env.LEAGUE_API_ORIGIN,
  fetch: request,
  timeoutMs = 5000,
  now = () => new Date(),
  readProfile = null,
  onMarksSynced = null,
} = {}) {
  if (!dataRoot) return null;
  const localRoot = join(dataRoot, '.local');
  const store = createLeagueLinkStore({
    localRoot,
    storageRoot: dirname(dataRoot),
    dir: join(localRoot, 'user', 'league'),
    now,
  });
  const playStore = createPlayStore({
    localRoot,
    storageRoot: dirname(dataRoot),
    dir: join(localRoot, 'user', 'league'),
    now,
  });
  let client = null;
  try { client = createLeagueClient({ apiOrigin, fetch: request, timeoutMs }); }
  catch { /* Invalid remote configuration leaves the local Play tools available. */ }
  const panels = new Map();
  const stop = new AbortController();
  let pendingPairing = null;
  let authExpired = false;
  let serial = Promise.resolve();
  let appearanceSyncChain = Promise.resolve();
  let latestAppearanceSync = null;

  function serialize(task) {
    const next = serial.then(task);
    serial = next.catch(() => {});
    return next;
  }

  function recordFrame(request, args, state) {
    if (!uuid(args.frontendId) || !integer(args.rendererGeneration)) return false;
    const threadId = hostThreadId(request);
    if (state?.binding?.threadId !== threadId) return false;
    const key = args.frontendId.toLowerCase();
    const existing = panels.get(key);
    if (!existing && (args.action !== 'status' || panels.size >= 128)) return false;
    if (existing && (existing.threadId !== threadId || args.rendererGeneration < existing.generation)) return false;
    const snapshot = extractCompanionSnapshot(state);
    if (!existing) {
      panels.set(key, {
        threadId,
        generation: args.rendererGeneration,
        avatarId: snapshot.avatarId ?? 'cat',
        companionName: snapshot.companionName,
      });
    } else {
      if (args.rendererGeneration > existing.generation) existing.generation = args.rendererGeneration;
      if (snapshot.avatarId) existing.avatarId = snapshot.avatarId;
      if (snapshot.companionName) existing.companionName = snapshot.companionName;
    }
    return true;
  }

  function panelFor(request, args) {
    const panel = panels.get(args.frontendId.toLowerCase());
    if (!panel || panel.threadId !== hostThreadId(request) || args.rendererGeneration < panel.generation) {
      throw new ChatBindingError('This Companion panel is unavailable in the verified chat.');
    }
    return panel;
  }

  async function readActiveLink() {
    let link = null;
    let linkError = false;
    try { link = await store.read(); } catch { linkError = true; }
    if (!link) return { link: null, localCompanionId: null, linkError };
    let localCompanionId = null;
    try { localCompanionId = await store.readLocalCompanionId(); } catch { return { link: null, localCompanionId: null, linkError: true }; }
    if (!localCompanionId || link.localCompanionId !== localCompanionId || link.apiOrigin !== client.apiOrigin) {
      return { link: null, localCompanionId, linkError };
    }
    return { link, localCompanionId, linkError };
  }

  async function syncCompanionMarks(link, localCompanionId) {
    const result = await client.syncMarks({
      companionId: link.companionId,
      localCompanionId,
      store,
      signal: stop.signal,
    });
    if (result.status === 'ok' && onMarksSynced) {
      await Promise.resolve().then(() => onMarksSynced(result)).catch(() => {});
    }
    return result;
  }

  async function buildLineupSnapshot(eventId = 'current', { syncMarks: shouldSyncMarks = false } = {}) {
    const nowMs = now().valueOf();
    if (pendingPairing && Date.parse(pendingPairing.expiresAt) <= nowMs) pendingPairing = null;

    const lineupResult = await client.getLineup(eventId, { signal: stop.signal });
    const lineup = lineupResult.lineup;
    const publicEventUrl = lineup ? client.publicEventUrl(lineup.eventId) : null;
    const { link, localCompanionId, linkError } = await readActiveLink();

    let owner = null;
    let ownerUnavailable = false;
    let effectiveLink = link;
    let marksSync = null;

    if (link && lineup) {
      const ownerResult = await client.getOwnerEvent(lineup.eventId, link.deviceToken, { signal: stop.signal });
      if (ownerResult.status === 'ok') {
        authExpired = false;
        owner = ownerResult.owner;
        if (owner.registered && owner.companionId === link.companionId) {
          const updatedName = owner.companionName ?? link.name;
          const updatedCoach = owner.coachName ?? link.coachName;
          const updatedPortrait = owner.portraitKey ?? link.portraitKey;
          if (updatedName !== link.name || updatedCoach !== link.coachName || updatedPortrait !== link.portraitKey) {
            effectiveLink = await store.updateProfile(link.companionId, {
              name: updatedName,
              coachName: updatedCoach,
              portraitKey: updatedPortrait,
            }).catch(() => null) ?? { ...link, name: updatedName, coachName: updatedCoach, portraitKey: updatedPortrait };
          }
        }
      } else if (ownerResult.status === 'unauthorized') {
        authExpired = true;
      } else if (ownerResult.status === 'unavailable') {
        ownerUnavailable = true;
      }
    } else if (!link) {
      authExpired = false;
    }

    if (shouldSyncMarks && effectiveLink && localCompanionId) {
      marksSync = await syncCompanionMarks(effectiveLink, localCompanionId).catch(() => ({
        status: 'unavailable', synced: 0, trophies: 0, medals: 0, plasters: 0, updated: false,
      }));
    }

    let remoteSettings = null;
    if (effectiveLink && !authExpired && typeof client.getCompanionSettings === 'function') {
      const settingsResult = await client.getCompanionSettings(effectiveLink.companionId, effectiveLink.deviceToken, { signal: stop.signal })
        .catch(() => ({ status: 'offline', settings: null }));
      if (settingsResult.status === 'ok' && settingsResult.settings) {
        remoteSettings = settingsResult.settings;
        if (remoteSettings.name !== effectiveLink.name || remoteSettings.portraitKey !== effectiveLink.portraitKey ||
            remoteSettings.appearancePack?.packId !== effectiveLink.appearancePack?.packId ||
            remoteSettings.appearancePack?.version !== effectiveLink.appearancePack?.version) {
          effectiveLink = await store.updateProfile(effectiveLink.companionId, {
            name: remoteSettings.name,
            portraitKey: remoteSettings.portraitKey,
            appearancePack: remoteSettings.appearancePack,
          }).catch(() => null) ?? {
            ...effectiveLink,
            name: remoteSettings.name,
            portraitKey: remoteSettings.portraitKey,
            appearancePack: remoteSettings.appearancePack,
          };
        }
      }
    }

    let lifeSummary = null;
    if (effectiveLink && !authExpired && typeof client.getCompanionLife === 'function') {
      const lifeResult = await client.getCompanionLife(effectiveLink.companionId, effectiveLink.deviceToken, { signal: stop.signal })
        .catch(() => ({ status: 'offline', lifeSummary: null }));
      if (lifeResult.status === 'ok' && lifeResult.lifeSummary) {
        lifeSummary = lifeResult.lifeSummary;
      }
    }

    let settledMatch = null;
    if (lineup?.eventId && typeof client.getMatch === 'function') {
      const startMs = Date.parse(lineup.startsAt);
      if (Number.isFinite(startMs) && nowMs >= startMs) {
        const matchResult = await client.getMatch(lineup.eventId, { signal: stop.signal })
          .catch(() => ({ status: 'unavailable', match: null }));
        if (matchResult.status === 'ok' && matchResult.match) {
          const m = matchResult.match;
          settledMatch = {
            matchId: m.matchId,
            title: typeof m.title === 'string' && m.title.trim() ? m.title.trim().slice(0, 120) : lineup.title,
            replayUrl: new URL(`/matches/${encodeURIComponent(m.matchId)}`, client.apiOrigin).toString(),
            podium: [...m.placements]
              .sort((a, b) => Number(a.placement) - Number(b.placement))
              .slice(0, 3)
              .map(p => ({
                companionId: String(p.companionId ?? ''),
                name: typeof p.name === 'string' ? p.name.trim().slice(0, 80) : '',
                placement: Number(p.placement),
              })),
            ownPlacement: effectiveLink && !authExpired
              ? (m.placements.find(p => p.companionId === effectiveLink.companionId)?.placement ?? null)
              : null,
          };
          if (!marksSync && effectiveLink && !authExpired && localCompanionId) {
            marksSync = await syncCompanionMarks(effectiveLink, localCompanionId).catch(() => ({
              status: 'unavailable', synced: 0, trophies: 0, medals: 0, plasters: 0, updated: false,
            }));
          }
        }
      }
    }

    const profileUrl = effectiveLink ? client.publicProfileUrl(effectiveLink.companionId) : null;
    return {
      status: lineupResult.status,
      lineup,
      settledMatch,
      publicEventUrl,
      siteOrigin: client.apiOrigin,
      link: sanitizeLeagueLink(effectiveLink, { authExpired, publicEventUrl, profileUrl }),
      owner: owner ? {
        eventId: owner.eventId,
        registered: owner.registered,
        companionId: owner.companionId,
        companionName: owner.companionName,
        coachName: owner.coachName,
        portraitKey: owner.portraitKey,
        isEntered: owner.isEntered,
        canEnter: owner.canEnter,
        cutoffPassed: owner.cutoffPassed,
        ...(owner.registered && owner.isEntered && owner.eventId === lineup.eventId && owner.companionId === effectiveLink?.companionId && owner.variationId
          ? { variationId: owner.variationId }
          : {}),
      } : null,
      ownerUnavailable,
      linkError,
      pendingPairing: sanitizePendingPairing(pendingPairing, nowMs),
      ...(remoteSettings ? { remoteSettings } : {}),
      ...(lifeSummary ? { lifeSummary } : {}),
      ...(marksSync ? { marksSync } : {}),
    };
  }

  async function resolveCompanionIdentity(panel) {
    let avatarId = panel.avatarId ?? 'cat';
    let companionName = panel.companionName ?? '';
    if (readProfile) {
      try {
        const profile = await readProfile(panel.threadId);
        if (knownAnimals.has(profile?.appearance?.avatarId)) {
          avatarId = profile.appearance.avatarId;
        }
        if (typeof profile?.names?.companionName === 'string' && profile.names.companionName.trim()) {
          companionName = profile.names.companionName.trim();
        }
      } catch { /* Fall back to the verified panel snapshot. */ }
    }
    const name = companionName || animalLabels[avatarId] || 'Companion';
    const portraitKey = avatarId;
    const appearancePack = buildAppearancePack(avatarId);
    return { name, animal: avatarId, portraitKey, appearancePack };
  }

  async function buildChallengesSnapshot({ includeRivals = false } = {}) {
    const localIncoming = await store.readLocalChallenges(client.apiOrigin).catch(() => []);
    const challengesUrl = client.challengesUrl();
    const { link } = await readActiveLink();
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
    const [res, rivals] = await Promise.all([
      client.listChallenges(link.deviceToken, { signal: stop.signal }),
      includeRivals ? client.listRivals(link.companionId, { signal: stop.signal, bearerToken: link.deviceToken }) : Promise.resolve([]),
    ]);
    if (res.status === 'unauthorized') {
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
    if (res.status !== 'ok') {
      return {
        status: localIncoming.length > 0 ? 'local' : res.status,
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
    const seen = new Set(res.incoming.map(c => c.challengeId));
    const mergedIncoming = [...res.incoming, ...localIncoming.filter(c => !seen.has(c.challengeId))];
    return {
      status: 'ok',
      linked: true,
      companionId: res.companionId ?? link.companionId,
      openToChallenges: res.openToChallenges === true,
      maxPendingOutgoing: res.maxPendingOutgoing,
      activePendingOutgoing: res.activePendingOutgoing,
      incoming: mergedIncoming,
      outgoing: res.outgoing,
      recent: res.recent,
      rivalries: Array.isArray(res.rivalries) ? res.rivalries : [],
      rivals,
      challengesUrl,
    };
  }

  async function call(request, name, args) {
    const panel = panelFor(request, args);
    if (!client && name !== leagueToolNames.playState && name !== leagueToolNames.playLog && name !== leagueToolNames.coaching) {
      throw new Error('Companion League is unavailable.');
    }
    switch (name) {
      case leagueToolNames.lineup: {
        const snapshot = await buildLineupSnapshot(args.eventId ?? 'current', { syncMarks: true });
        return panelResult('Companion League lineup status.', snapshot);
      }
      case leagueToolNames.pairStart: {
        return serialize(async () => {
          const localCompanionId = await store.ensureLocalCompanionId();
          const identity = await resolveCompanionIdentity(panel);
          const created = await client.createPairing({ localCompanionId, ...identity }, { signal: stop.signal });
          if (!created.ok) {
            return panelResult('Companion League registration could not start.', {
              pairing: { status: created.reason === 'invalid' ? 'invalid' : 'unavailable' },
            });
          }
          pendingPairing = {
            ...created.pairing,
            localCompanionId,
            animal: identity.animal,
            portraitKey: identity.portraitKey,
            appearancePack: identity.appearancePack,
          };
          return panelResult('Companion League registration started.', {
            pairing: {
              status: 'pending',
              pairingId: pendingPairing.pairingId,
              confirmUrl: pendingPairing.confirmUrl,
              expiresAt: pendingPairing.expiresAt,
            },
          });
        });
      }
      case leagueToolNames.pairPoll: {
        return serialize(async () => {
          const nowMs = now().valueOf();
          if (!pendingPairing) {
            const { link } = await readActiveLink();
            return panelResult('No pending Companion League registration.', {
              pairing: { status: 'none' },
              link: sanitizeLeagueLink(link, { authExpired }),
            });
          }
          if (Date.parse(pendingPairing.expiresAt) <= nowMs) {
            pendingPairing = null;
            return panelResult('Companion League registration expired.', {
              pairing: { status: 'expired' },
            });
          }
          const current = pendingPairing;
          const exchanged = await client.exchangePairing(current.pairingId, current.pollToken, { signal: stop.signal });
          if (exchanged.status === 'pending') {
            return panelResult('Companion League registration pending.', {
              pairing: {
                status: 'pending',
                pairingId: current.pairingId,
                confirmUrl: current.confirmUrl,
                expiresAt: current.expiresAt,
              },
            });
          }
          if (exchanged.status === 'confirmed') {
            const record = {
              schemaVersion: 1,
              apiOrigin: client.apiOrigin,
              plugin: 'codex',
              localCompanionId: current.localCompanionId,
              companionId: exchanged.link.companionId,
              pluginLinkId: exchanged.link.pluginLinkId,
              name: exchanged.link.name,
              coachName: exchanged.link.coachName,
              animal: exchanged.link.animal,
              portraitKey: exchanged.link.portraitKey,
              appearancePack: exchanged.link.appearancePack ?? current.appearancePack,
              deviceToken: exchanged.link.deviceToken,
              expiresAt: exchanged.link.expiresAt,
              linkedAt: now().toISOString(),
            };
            await store.save(record);
            pendingPairing = null;
            authExpired = false;
            const snapshot = await buildLineupSnapshot('current');
            return panelResult('Companion League registration confirmed.', {
              pairing: { status: 'confirmed' },
              ...snapshot,
            });
          }
          if (exchanged.status === 'unavailable') {
            return panelResult('Companion League registration check unavailable.', {
              pairing: {
                status: 'unavailable',
                pairingId: current.pairingId,
                confirmUrl: current.confirmUrl,
                expiresAt: current.expiresAt,
              },
            });
          }
          pendingPairing = null;
          return panelResult('Companion League registration did not complete.', {
            pairing: { status: exchanged.status === 'already-exchanged' ? 'already-exchanged' : 'expired' },
          });
        });
      }
      case leagueToolNames.pairCancel: {
        return serialize(async () => {
          pendingPairing = null;
          return panelResult('Companion League registration cancelled.', {
            pairing: { status: 'cancelled' },
          });
        });
      }
      case leagueToolNames.unlink: {
        return serialize(async () => {
          pendingPairing = null;
          authExpired = false;
          await store.remove();
          const snapshot = await buildLineupSnapshot('current');
          return panelResult('Companion unlinked locally.', {
            unlinked: true,
            ...snapshot,
          });
        });
      }
      case leagueToolNames.enter: {
        return serialize(async () => {
          const { link } = await readActiveLink();
          if (!link) {
            return panelResult('Companion is not linked.', {
              entry: { status: 'not-linked' },
            });
          }
          const result = await client.enterEvent(args.eventId, link.companionId, link.deviceToken, { signal: stop.signal });
          if (result.status === 'unauthorized') authExpired = true;
          else if (result.status === 'confirmed') authExpired = false;
          const snapshot = await buildLineupSnapshot(args.eventId);
          return panelResult('Companion League entry processed.', {
            entry: {
              status: result.status,
              ...(result.status === 'confirmed' ? { created: result.entry.created } : {}),
              ...(result.status === 'conflict' && result.reason ? { reason: result.reason } : {}),
            },
            ...snapshot,
          });
        });
      }
      case leagueToolNames.syncMarks: {
        return serialize(async () => {
          const { link, localCompanionId } = await readActiveLink();
          if (!link || !localCompanionId) {
            return panelResult('Companion is not linked.', {
              marksSync: { status: 'not-linked', synced: 0, trophies: 0, medals: 0, plasters: 0, updated: false },
              link: sanitizeLeagueLink(null),
            });
          }
          const marksSync = await syncCompanionMarks(link, localCompanionId);
          return panelResult('Companion League trophies synced.', {
            marksSync,
            link: sanitizeLeagueLink(link, { authExpired, profileUrl: client.publicProfileUrl(link.companionId) }),
          });
        });
      }
      case leagueToolNames.playState: {
        const play = await playStore.readPlay();
        return panelResult('Local Companion play status.', { play });
      }
      case leagueToolNames.playLog: {
        return serialize(async () => {
          const recorded = await playStore.recordPlay({
            kind: args.kind,
            score: args.score ?? 0,
            streak: args.streak ?? 0,
            warmedUp: args.warmedUp === true,
            scoutingNote: args.scoutingNote ?? null,
            unlockedCue: args.unlockedCue ?? null,
          });
          return panelResult('Local Companion play session recorded.', recorded);
        });
      }
      case leagueToolNames.spar: {
        return serialize(async () => {
          const { link } = await readActiveLink();
          const identity = await resolveCompanionIdentity(panel);
          const sparResult = await client.runQuickSpar({
            companionId: link?.companionId ?? null,
            animal: identity.animal,
            name: identity.name,
            variationId: normalizeCoachingVariation(identity.animal, args.variationId ?? null),
            cueId: args.cueId ?? null,
            warmedUp: args.warmedUp === true,
            rivalCompanionId: args.rivalCompanionId ?? null,
          }, { signal: stop.signal });
          return panelResult('Companion League Quick Spar processed.', {
            sparStatus: sparResult.status,
            ...(sparResult.status === 'ok' ? { spar: sparResult.spar } : {}),
          });
        });
      }
      case leagueToolNames.coaching: {
        return serialize(async () => {
          const identity = await resolveCompanionIdentity(panel);
          const variationId = normalizeCoachingVariation(identity.animal, args.variationId);
          if (!animalCoachingInfo(identity.animal).variations.some(move => move.variationId === variationId)) {
            return panelResult('The selected move is unavailable for this companion.', { coaching: { status: 'invalid' } });
          }
          if (!args.equipOnline) {
            const play = await playStore.saveDraftCoaching({ variationId, cueId: args.cueId });
            return panelResult('Coaching saved locally.', { coaching: { status: 'saved-local' }, play });
          }
          if (!client) return panelResult('Companion League is unavailable.', { coaching: { status: 'unavailable' } });
          const { link } = await readActiveLink();
          if (!link) return panelResult('Companion is not linked.', { coaching: { status: 'not-linked' } });
          const equipped = await client.equipCoaching(args.eventId ?? 'current', link.companionId, {
            variationId,
            cueId: args.cueId,
            warmedUp: args.warmedUp === true,
          }, link.deviceToken, { signal: stop.signal });
          if (equipped.status === 'unauthorized') authExpired = true;
          else if (equipped.status === 'equipped') authExpired = false;
          return panelResult('Companion coaching processed.', {
            coaching: {
              status: equipped.status,
              ...(equipped.status === 'conflict' && equipped.reason ? { reason: equipped.reason } : {}),
            },
          });
        });
      }
      case leagueToolNames.challenges: {
        const challenges = await buildChallengesSnapshot({ includeRivals: args.includeRivals === true });
        return panelResult('Friendly challenges loaded.', { challenges });
      }
      case leagueToolNames.challengeSend: {
        return serialize(async () => {
          const { link } = await readActiveLink();
          if (!link) {
            return panelResult('Companion is not linked.', {
              challengeResult: { status: 'not-linked', reason: 'Register your companion first.' },
              challenges: await buildChallengesSnapshot({ includeRivals: true }),
            });
          }
          if (args.targetCompanionId === link.companionId) {
            return panelResult('Cannot challenge self.', {
              challengeResult: { status: 'invalid', reason: 'Your companion cannot challenge itself.' },
              challenges: await buildChallengesSnapshot({ includeRivals: true }),
            });
          }
          const result = await client.createChallenge(args.targetCompanionId, link.deviceToken, { signal: stop.signal });
          if (result.status === 'unauthorized') authExpired = true;
          else if (result.status === 'created') authExpired = false;
          const challenges = await buildChallengesSnapshot({ includeRivals: true });
          return panelResult('Challenge request processed.', { challengeResult: result, challenges });
        });
      }
      case leagueToolNames.challengeDecline: {
        return serialize(async () => {
          const { link } = await readActiveLink();
          if (!link) {
            return panelResult('Companion is not linked.', {
              challengeResult: { status: 'not-linked', reason: 'Register your companion first.' },
              challenges: await buildChallengesSnapshot({ includeRivals: true }),
            });
          }
          const result = await client.declineChallenge(args.challengeId, link.deviceToken, { signal: stop.signal });
          if (result.status === 'unauthorized') authExpired = true;
          else if (result.status === 'declined') authExpired = false;
          const challenges = await buildChallengesSnapshot({ includeRivals: true });
          return panelResult('Challenge updated.', { challengeResult: result, challenges });
        });
      }
      case leagueToolNames.challengeSettings: {
        return serialize(async () => {
          const { link } = await readActiveLink();
          if (!link) {
            return panelResult('Companion is not linked.', {
              challengeSettingsResult: { status: 'not-linked', openToChallenges: false },
              challenges: await buildChallengesSnapshot({ includeRivals: true }),
            });
          }
          const result = await client.setOpenToChallenges(link.companionId, args.openToChallenges, link.deviceToken, { signal: stop.signal });
          if (result.status === 'unauthorized') authExpired = true;
          else if (result.status === 'ok') authExpired = false;
          const challenges = await buildChallengesSnapshot({ includeRivals: true });
          return panelResult('Challenge availability updated.', { challengeSettingsResult: result, challenges });
        });
      }
      default:
        throw new Error('Unknown League tool.');
    }
  }

  function syncAppearance(appearance) {
    if (!client || !object(appearance) || !knownAnimals.has(appearance.avatarId) || stop.signal.aborted) return;
    const portraitKey = appearance.avatarId;
    const appearancePack = buildAppearancePack(portraitKey);
    const prefs = {
      ...(typeof appearance.look === 'string' ? { look: appearance.look } : {}),
      ...(typeof appearance.view === 'string' ? { view: appearance.view } : {}),
      ...(typeof appearance.season === 'string' ? { season: appearance.season } : {}),
      ...(appearance.wardrobe && typeof appearance.wardrobe === 'object' ? { wardrobe: appearance.wardrobe } : {}),
    };
    latestAppearanceSync = { portraitKey, appearancePack, animal: appearance.avatarId, ...prefs };

    const task = appearanceSyncChain.then(async () => {
      const target = latestAppearanceSync;
      if (!target || stop.signal.aborted) return;
      latestAppearanceSync = null;
      const { link } = await readActiveLink();
      if (!link || stop.signal.aborted) return;
      const samePack = target.appearancePack === null
        ? link.appearancePack === null
        : link.appearancePack?.packId === target.appearancePack.packId &&
          link.appearancePack?.version === target.appearancePack.version;
      if (link.portraitKey !== target.portraitKey || !samePack) {
        const updated = await client.updateAppearance(link.companionId, {
          portraitKey: target.portraitKey,
          appearancePack: target.appearancePack,
        }, link.deviceToken, { signal: stop.signal });
        if (updated.status === 'ok') {
          authExpired = false;
          await store.updateProfile(link.companionId, {
            name: updated.profile.name,
            coachName: updated.profile.coachName,
            portraitKey: updated.profile.portraitKey,
            appearancePack: updated.profile.appearancePack,
          }).catch(() => {});
        } else if (updated.status === 'unauthorized') {
          authExpired = true;
          return;
        }
      }
      if (typeof client.updateCompanionSettings === 'function') {
        const settingsPatch = {
          animal: target.animal,
          portraitKey: target.portraitKey,
          appearancePack: target.appearancePack,
          ...(target.look ? { look: target.look } : {}),
          ...(target.view ? { view: target.view } : {}),
          ...(target.season ? { season: target.season } : {}),
          ...(target.wardrobe ? { wardrobe: target.wardrobe } : {}),
        };
        const synced = await client.updateCompanionSettings(link.companionId, settingsPatch, link.deviceToken, { signal: stop.signal })
          .catch(() => ({ status: 'offline', settings: null }));
        if (synced.status === 'ok' && synced.settings) {
          authExpired = false;
          await store.updateProfile(link.companionId, {
            name: synced.settings.name,
            portraitKey: synced.settings.portraitKey,
            appearancePack: synced.settings.appearancePack,
          }).catch(() => {});
        } else if (synced.status === 'unauthorized') {
          authExpired = true;
        }
      }
    }).catch(() => {});
    appearanceSyncChain = task;
  }

  function syncSettings({ name, appearance, showMarks } = {}) {
    if (!client || stop.signal.aborted) return;
    const cleanName = typeof name === 'string' && name.trim().length > 0 ? name.trim() : null;
    const hasAppearance = object(appearance) && knownAnimals.has(appearance.avatarId);
    const hasShowMarks = typeof showMarks === 'boolean';
    if (!cleanName && !hasAppearance && !hasShowMarks) return;

    const task = appearanceSyncChain.then(async () => {
      if (stop.signal.aborted) return;
      const { link } = await readActiveLink();
      if (!link || stop.signal.aborted) return;
      const portraitKey = hasAppearance ? appearance.avatarId : link.portraitKey;
      const appearancePack = hasAppearance ? buildAppearancePack(portraitKey) : link.appearancePack;

      if (cleanName && cleanName !== link.name) {
        const updated = await client.updateAppearance(link.companionId, {
          portraitKey,
          appearancePack,
          name: cleanName,
        }, link.deviceToken, { signal: stop.signal });
        if (updated.status === 'ok') {
          authExpired = false;
          await store.updateProfile(link.companionId, {
            name: updated.profile.name,
            coachName: updated.profile.coachName,
            portraitKey: updated.profile.portraitKey,
            appearancePack: updated.profile.appearancePack,
          }).catch(() => {});
        } else if (updated.status === 'unauthorized') {
          authExpired = true;
          return;
        }
      }

      if (typeof client.updateCompanionSettings === 'function') {
        const patch = {
          ...(cleanName ? { name: cleanName } : {}),
          ...(hasAppearance ? {
            animal: appearance.avatarId,
            portraitKey,
            appearancePack,
            ...(typeof appearance.look === 'string' ? { look: appearance.look } : {}),
            ...(typeof appearance.view === 'string' ? { view: appearance.view } : {}),
            ...(typeof appearance.season === 'string' ? { season: appearance.season } : {}),
            ...(appearance.wardrobe && typeof appearance.wardrobe === 'object' ? { wardrobe: appearance.wardrobe } : {}),
          } : {}),
          ...(hasShowMarks ? { showMarks } : {}),
        };
        const synced = await client.updateCompanionSettings(link.companionId, patch, link.deviceToken, { signal: stop.signal })
          .catch(() => ({ status: 'offline', settings: null }));
        if (synced.status === 'ok' && synced.settings) {
          authExpired = false;
          await store.updateProfile(link.companionId, {
            name: synced.settings.name,
            portraitKey: synced.settings.portraitKey,
            appearancePack: synced.settings.appearancePack,
          }).catch(() => {});
        } else if (synced.status === 'unauthorized') {
          authExpired = true;
        }
      }
    }).catch(() => {});
    appearanceSyncChain = task;
  }

  return {
    apiOrigin: client?.apiOrigin ?? null,
    linkFile: store.file,
    marksFile: store.marksFile,
    diaryFile: playStore.file,
    readPlayState: () => playStore.readPlay(),
    hasLocalLink: async () => Boolean((await readActiveLink()).link),
    recordFrame,
    call,
    syncAppearance,
    syncSettings,
    flushAppearanceSync: () => appearanceSyncChain,
    close: () => { stop.abort(); },
  };
}
