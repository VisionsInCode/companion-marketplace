import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { readActivity, readHelpers, recordPlaySession, saveDraftCoaching, summarizeDiary } from './activity.mjs';
import { createLeagueService } from './league.mjs';
import { loadBattleMarks, marksContext, recordMarkOpen } from './marks.mjs';
import { loadProfile, updateProfile } from './profile.mjs';
import { SPAR_ARENA_ANIMALS } from './spar-arena.mjs';
import { resolveDataDir } from './storage.mjs';
import { wardrobeEquals } from './wardrobe-style.mjs';

export const PANEL_URI = 'ui://companion/panel.html';
export const PANEL_MIME = 'text/html;profile=mcp-app';
export const SERVER_INFO = { name: 'companion-antigravity', version: '0.3.0' };
const SUPPORTED_PROTOCOL_VERSION = '2025-11-25';

const APP_ONLY = { ui: { visibility: ['app'] } };
const OPEN_META = {
  ui: { resourceUri: PANEL_URI },
  'com.google.antigravity/ui': {
    entrypoints: [
      { type: 'aux_pane', title: 'Companion' },
      { type: 'global', title: 'Companion' },
    ],
  },
};

export const TOOLS = [
  {
    name: 'open',
    title: 'Companion',
    description: 'Open or refresh your coding companion panel in the side pane beside your chat.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    _meta: OPEN_META,
  },
  {
    name: 'match_facts',
    title: 'Read companion battle mark facts',
    description: 'Read recorded local battle mark facts when the user asks how their companion did in recent matches or about its trophies or plaster.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'get_state',
    title: 'Read live companion state',
    description: 'App-only live snapshot of companion profile, activity, battle marks, and local diary.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    _meta: APP_ONLY,
  },
  {
    name: 'set_profile',
    title: 'Update companion profile',
    description: 'App-only save for companion name, avatar animal, look, view, holiday season, and local visibility preferences.',
    inputSchema: {
      type: 'object',
      properties: {
        companionName: { type: 'string' },
        userName: { type: 'string' },
        avatarId: { type: 'string' },
        look: { type: 'string', enum: ['illustrated', 'classic'] },
        view: { type: 'string', enum: ['upper', 'head'] },
        season: { type: 'string' },
        showAvatar: { type: 'boolean' },
        showMarks: { type: 'boolean' },
        keepDiary: { type: 'boolean' },
        wardrobe: {
          type: 'object',
          properties: {
            accent: { type: 'string' },
            coat: { type: 'string' },
            aura: { type: 'string' },
          },
          additionalProperties: false,
        },
        replyStyle: {
          type: 'object',
          properties: {
            enabled: { type: 'boolean' },
            text: { type: 'string', maxLength: 2000 },
          },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    _meta: APP_ONLY,
  },
  {
    name: 'sync_settings',
    title: 'Sync companion style with Companion League',
    description: 'App-only pull of companion style (coat, signature color, aura) from Companion League.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    _meta: APP_ONLY,
  },
  {
    name: 'check_versions',
    title: 'Check Companion versions',
    description: 'App-only check comparing the running MCP server version with the installed plugin manifest version.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    _meta: APP_ONLY,
  },
  {
    name: 'mark_opened',
    title: 'Record battle mark card open',
    description: 'App-only counter update when a user opens a trophy, medal, or plaster card.',
    inputSchema: {
      type: 'object',
      properties: {
        markId: { type: 'string' },
      },
      required: ['markId'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    _meta: APP_ONLY,
  },
  {
    name: 'lineup',
    title: 'Read weekly Companion League lineup',
    description: 'App-only lookup for this week’s Battle Royale lineup, link state, and owner entry status.',
    inputSchema: {
      type: 'object',
      properties: {
        eventId: { type: 'string' },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    _meta: APP_ONLY,
  },
  {
    name: 'pair_start',
    title: 'Start Companion League registration',
    description: 'App-only start for linking the existing companion via browser confirmation.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    _meta: APP_ONLY,
  },
  {
    name: 'pair_poll',
    title: 'Check Companion League registration status',
    description: 'App-only poll for browser pairing confirmation.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    _meta: APP_ONLY,
  },
  {
    name: 'pair_cancel',
    title: 'Cancel pending Companion League registration',
    description: 'App-only cancellation of a pending browser pairing.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    _meta: APP_ONLY,
  },
  {
    name: 'enter_event',
    title: 'Enter companion into weekly Royale',
    description: 'App-only idempotent weekly Battle Royale entry for the linked companion.',
    inputSchema: {
      type: 'object',
      properties: {
        eventId: { type: 'string' },
      },
      required: ['eventId'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    _meta: APP_ONLY,
  },
  {
    name: 'sync_marks',
    title: 'Sync Companion League trophies',
    description: 'App-only sync of public Companion League trophies, medals, and plasters into local marks.json.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    _meta: APP_ONLY,
  },
  {
    name: 'unlink',
    title: 'Unlink companion from Companion League',
    description: 'App-only removal of the local league link file.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    _meta: APP_ONLY,
  },
  {
    name: 'play_log',
    title: 'Record companion play or drill',
    description: 'App-only recording of a toy interaction, timing drill, or quick spar into local diary Play Bonus and Bond.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['pet', 'highfive', 'ball', 'bag', 'lift', 'jam', 'snack', 'drill', 'spar'] },
        score: { type: 'number' },
        streak: { type: 'number' },
        warmedUp: { type: 'boolean' },
        scoutingNote: { type: 'string' },
        unlockedCue: { type: 'string' },
      },
      required: ['kind'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    _meta: APP_ONLY,
  },
  {
    name: 'coach_save',
    title: 'Save or equip coaching move and cue',
    description: 'App-only save of move variation and coaching cue draft, syncing to Companion League before cutoff when entered.',
    inputSchema: {
      type: 'object',
      properties: {
        eventId: { type: 'string' },
        variationId: { type: 'string' },
        cueId: { type: 'string' },
        warmedUp: { type: 'boolean' },
        equip: { type: 'boolean' },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    _meta: APP_ONLY,
  },
  {
    name: 'quick_spar',
    title: 'Run 15-second Quick Spar',
    description: 'App-only stateless 15-second 1v1 Quick Spar via the Companion League Ring engine.',
    inputSchema: {
      type: 'object',
      properties: {
        variationId: { type: 'string' },
        cueId: { type: 'string' },
        warmedUp: { type: 'boolean' },
        rivalCompanionId: { type: 'string' },
        seed: { type: 'string' },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    _meta: APP_ONLY,
  },
  {
    name: 'arena_art',
    title: 'Read Quick Spar arena artwork',
    description: 'App-only read of the packaged 2.5D Quick Spar stadium backdrop or fighter sprite strip.',
    inputSchema: {
      type: 'object',
      properties: {
        key: { type: 'string' },
      },
      required: ['key'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    _meta: APP_ONLY,
  },
  {
    name: 'challenges_list',
    title: 'List friendly rival challenges',
    description: 'App-only list of incoming, outgoing, and recent friendly 1v1 challenges for the linked companion.',
    inputSchema: {
      type: 'object',
      properties: {
        includeRivals: { type: 'boolean' },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    _meta: APP_ONLY,
  },
  {
    name: 'challenge_send',
    title: 'Send friendly rival challenge',
    description: 'App-only creation of a friendly 48-hour 1v1 challenge to another public companion.',
    inputSchema: {
      type: 'object',
      properties: {
        targetCompanionId: { type: 'string' },
      },
      required: ['targetCompanionId'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    _meta: APP_ONLY,
  },
  {
    name: 'challenge_decline',
    title: 'Decline or cancel friendly challenge',
    description: 'App-only decline of an incoming friendly challenge or cancellation of a pending outgoing challenge.',
    inputSchema: {
      type: 'object',
      properties: {
        challengeId: { type: 'string' },
      },
      required: ['challengeId'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    _meta: APP_ONLY,
  },
  {
    name: 'challenge_open',
    title: 'Set open to friendly challenges',
    description: 'App-only opt-in toggle controlling whether other coaches can send friendly challenges to your companion.',
    inputSchema: {
      type: 'object',
      properties: {
        openToChallenges: { type: 'boolean' },
      },
      required: ['openToChallenges'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    _meta: APP_ONLY,
  },
];

const DEFAULT_PANEL_HTML_PATH = fileURLToPath(new URL('../dist/panel.html', import.meta.url));
const ARENA_DIR_URL = new URL('../assets/arena/', import.meta.url);

async function readArenaArtwork(key) {
  let filename = null;
  if (key === 'stadium') filename = 'stadium-bg.webp';
  else if (typeof key === 'string' && SPAR_ARENA_ANIMALS.includes(key)) filename = `${key}.webp`;
  if (!filename) return null;
  const data = await readFile(new URL(filename, ARENA_DIR_URL));
  if (data.length < 12 || data.toString('ascii', 8, 12) !== 'WEBP') {
    throw new Error('Expected WebP arena artwork.');
  }
  return `data:image/webp;base64,${data.toString('base64')}`;
}

function toolOk(text, structuredContent) {
  return {
    content: [{ type: 'text', text }],
    structuredContent,
  };
}

function toolErr(text) {
  return {
    isError: true,
    content: [{ type: 'text', text }],
  };
}

export function createCompanionServer({
  dataDir = resolveDataDir(),
  apiOrigin = process.env.LEAGUE_API_ORIGIN,
  fetchImpl = globalThis.fetch,
  now = () => new Date(),
  panelHtmlPath = process.env.COMPANION_APP_HTML || DEFAULT_PANEL_HTML_PATH,
  readPanelHtml = null,
} = {}) {
  const league = createLeagueService({ dataDir, apiOrigin, fetchImpl, now });

  function currentPanelUri() {
    // Keep a stable canonical resourceUri across rebuilds/updates so open MCP App panes
    // never fail host authorization with permission_denied on a stale ?v=<mtime> URI.
    return PANEL_URI;
  }

  function isPanelUri(uri) {
    return typeof uri === 'string' && (uri === PANEL_URI || uri.startsWith(`${PANEL_URI}?`));
  }

  async function readVersionInfo() {
    const runningVersion = SERVER_INFO.version;
    let installedVersion = null;
    for (const rel of ['../plugin.json', '../package.json']) {
      try {
        const raw = JSON.parse(await readFile(new URL(rel, import.meta.url), 'utf8'));
        if (typeof raw?.version === 'string' && raw.version.trim()) {
          installedVersion = raw.version.trim();
          break;
        }
      } catch {
      }
    }
    return {
      runningVersion,
      installedVersion,
      match: Boolean(installedVersion && installedVersion === runningVersion),
      status: !installedVersion ? 'unknown' : installedVersion === runningVersion ? 'match' : 'mismatch',
    };
  }

  async function buildState() {
    const profile = await loadProfile(dataDir);
    const [activity, helpers, marks, diary, versions] = await Promise.all([
      readActivity(dataDir, now()),
      readHelpers(dataDir, now()),
      loadBattleMarks(dataDir, { shown: profile.showMarks, now: now(), leagueOrigin: league.apiOrigin }),
      summarizeDiary(dataDir, { enabled: profile.keepDiary, now: now() }),
      readVersionInfo(),
    ]);
    return {
      profile,
      activity,
      helpers,
      marks,
      diary,
      versions,
      leagueOrigin: league.apiOrigin,
    };
  }

  async function loadHtml() {
    const html = typeof readPanelHtml === 'function'
      ? await readPanelHtml()
      : await readFile(panelHtmlPath, 'utf8');
    if (process.env.COMPANION_EXPERIMENTAL_FEATURES === '1') {
      return html.replace('data-experimental-features="off"', 'data-experimental-features="on"');
    }
    return html;
  }

  async function handleRequest(message) {
    if (!message || typeof message !== 'object') return null;
    const { id, method, params = {} } = message;
    const isNotification = id === undefined || id === null;

    const ok = result => (isNotification ? null : { jsonrpc: '2.0', id, result });
    const err = (code, msg) => (isNotification ? null : { jsonrpc: '2.0', id, error: { code, message: msg } });

    try {
      if (method === 'initialize') {
        return ok({
          protocolVersion: typeof params?.protocolVersion === 'string' ? params.protocolVersion : SUPPORTED_PROTOCOL_VERSION,
          capabilities: {
            tools: {},
            resources: {},
          },
          serverInfo: SERVER_INFO,
        });
      }
      if (method === 'notifications/initialized' || method === 'notifications/cancelled') {
        return null;
      }
      if (method === 'ping') {
        return ok({});
      }
      if (method === 'tools/list') {
        const uri = currentPanelUri();
        const tools = TOOLS.map(t => t.name === 'open'
          ? { ...t, _meta: { ...t._meta, ui: { ...t._meta.ui, resourceUri: uri } } }
          : t);
        return ok({ tools });
      }
      if (method === 'resources/list') {
        return ok({
          resources: [
            {
              uri: currentPanelUri(),
              name: 'Companion side pane',
              description: 'Interactive coding companion side-pane app with shelf, diary, and Companion League lineup.',
              mimeType: PANEL_MIME,
              _meta: { ui: { prefersBorder: false } },
            },
          ],
        });
      }
      if (method === 'resources/read') {
        if (!isPanelUri(params?.uri)) {
          return err(-32602, `Unknown resource URI: ${String(params?.uri ?? '')}`);
        }
        const html = await loadHtml();
        return ok({
          contents: [
            {
              uri: params.uri,
              mimeType: PANEL_MIME,
              text: html,
              _meta: { ui: { prefersBorder: false } },
            },
          ],
        });
      }
      if (method === 'tools/call') {
        const name = params?.name;
        const args = params?.arguments && typeof params.arguments === 'object' ? params.arguments : {};

        switch (name) {
          case 'open': {
            const state = await buildState();
            const label = state.profile.companionName || 'Companion';
            return ok(toolOk(`${label} is ${state.activity.phase} in the Companion side pane.`, state));
          }
          case 'match_facts': {
            const profile = await loadProfile(dataDir);
            if (!profile.showMarks) {
              return ok(toolOk('Battle marks are currently hidden in Companion settings.', { marks: [] }));
            }
            const marks = await loadBattleMarks(dataDir, { shown: true, now: now(), leagueOrigin: league.apiOrigin });
            const text = marksContext(marks.marks) ?? `${profile.companionName} has no recorded battle marks yet.`;
            return ok(toolOk(text, { marks: marks.marks }));
          }
          case 'get_state': {
            const state = await buildState();
            return ok(toolOk('Companion state.', state));
          }
          case 'set_profile': {
            const next = await updateProfile(dataDir, args);
            let styleSync = null;
            if (args.avatarId !== undefined || args.look !== undefined || args.companionName !== undefined) {
              void league.syncAppearance(next);
            }
            if (
              args.avatarId !== undefined
              || args.look !== undefined
              || args.view !== undefined
              || args.season !== undefined
              || args.showMarks !== undefined
              || args.companionName !== undefined
              || args.wardrobe !== undefined
            ) {
              styleSync = await league.syncSettings(next, {
                matchForm: (await summarizeDiary(dataDir, { enabled: next.keepDiary, now: now() })).matchForm,
                crewFriends: (await summarizeDiary(dataDir, { enabled: next.keepDiary, now: now() })).crew?.topFriends,
              });
            }
            const state = await buildState();
            return ok(toolOk('Companion profile updated.', { ...state, ...(styleSync ? { styleSync } : {}) }));
          }
          case 'sync_settings': {
            const remoteSettings = await league.getSettings();
            if (!remoteSettings) {
              const state = await buildState();
              return ok(toolOk('Style sync unavailable.', { synced: false, remoteSettings: null, ...state }));
            }
            const current = await loadProfile(dataDir);
            const patch = {};
            if (remoteSettings.name && remoteSettings.name !== current.companionName) patch.companionName = remoteSettings.name;
            if (remoteSettings.animal && remoteSettings.animal !== current.avatarId) patch.avatarId = remoteSettings.animal;
            if (!wardrobeEquals(current.wardrobe, remoteSettings.wardrobe)) patch.wardrobe = remoteSettings.wardrobe;
            const updated = Object.keys(patch).length > 0;
            if (updated) await updateProfile(dataDir, patch);
            const state = await buildState();
            return ok(toolOk('Companion settings synced.', { synced: true, updated, remoteSettings, ...state }));
          }
          case 'check_versions': {
            const versions = await readVersionInfo();
            return ok(toolOk('Companion versions checked.', versions));
          }
          case 'mark_opened': {
            const recorded = await recordMarkOpen(dataDir, args.markId);
            return ok(toolOk('Recorded mark open.', { recorded }));
          }
          case 'lineup': {
            const eventId = typeof args.eventId === 'string' && args.eventId.trim() ? args.eventId.trim() : 'current';
            const snap = await league.snapshot(eventId, { syncMarks: true });
            if (snap.remoteSettings) {
              const current = await loadProfile(dataDir);
              const patch = {};
              if (snap.remoteSettings.name && snap.remoteSettings.name !== current.companionName) patch.companionName = snap.remoteSettings.name;
              if (snap.remoteSettings.animal && snap.remoteSettings.animal !== current.avatarId) patch.avatarId = snap.remoteSettings.animal;
              if (snap.remoteSettings.wardrobe && !wardrobeEquals(current.wardrobe, snap.remoteSettings.wardrobe)) patch.wardrobe = snap.remoteSettings.wardrobe;
              if (Object.keys(patch).length > 0) await updateProfile(dataDir, patch);
            }
            return ok(toolOk('Companion League lineup.', snap));
          }
          case 'pair_start': {
            const profile = await loadProfile(dataDir);
            const pairing = await league.startPairing(profile);
            return ok(toolOk('Companion League registration started.', { pairing }));
          }
          case 'pair_poll': {
            const res = await league.pollPairing();
            return ok(toolOk('Companion League registration status.', res));
          }
          case 'pair_cancel': {
            const res = league.cancelPairing();
            return ok(toolOk('Companion League registration cancelled.', res));
          }
          case 'enter_event': {
            if (typeof args.eventId !== 'string' || !args.eventId.trim()) {
              return ok(toolErr('Missing eventId.'));
            }
            const res = await league.enterEvent(args.eventId.trim());
            return ok(toolOk('Companion League entry status.', res));
          }
          case 'sync_marks': {
            const marksSync = await league.syncMarks();
            const state = await buildState();
            return ok(toolOk('Companion League trophies synced.', { marksSync, marks: state.marks }));
          }
          case 'unlink': {
            const res = await league.unlink();
            return ok(toolOk('Unlinked companion from Companion League.', res));
          }
          case 'play_log': {
            const playResult = await recordPlaySession(dataDir, {
              kind: args.kind,
              score: args.score,
              streak: args.streak,
              warmedUp: args.warmedUp === true,
              scoutingNote: args.scoutingNote,
              unlockedCue: args.unlockedCue,
              now: now(),
            });
            let leagueSync = null;
            const diarySnap = await summarizeDiary(dataDir, { enabled: (await loadProfile(dataDir)).keepDiary, now: now() });
            if (playResult.warmedUpThisWeek && (args.kind === 'drill' || args.kind === 'spar' || args.warmedUp === true)) {
              leagueSync = await league.equipCoaching('current', {
                warmedUp: true,
                matchForm: diarySnap.matchForm,
                crewFriends: diarySnap.crew?.topFriends,
              });
            }
            const state = await buildState();
            return ok(toolOk('Recorded play training.', { playResult, leagueSync, ...state }));
          }
          case 'coach_save': {
            const draft = await saveDraftCoaching(dataDir, {
              variationId: args.variationId,
              cueId: args.cueId,
              now: now(),
            });
            let equipResult = null;
            if (args.equip !== false) {
              const diarySnap = await summarizeDiary(dataDir, { enabled: (await loadProfile(dataDir)).keepDiary, now: now() });
              equipResult = await league.equipCoaching(args.eventId || 'current', {
                variationId: draft.variationId,
                cueId: draft.cueId,
                warmedUp: args.warmedUp === true,
                matchForm: diarySnap.matchForm,
                crewFriends: diarySnap.crew?.topFriends,
              });
            }
            const state = await buildState();
            return ok(toolOk('Coaching updated.', { draft, equipResult, ...state }));
          }
          case 'quick_spar': {
            const profile = await loadProfile(dataDir);
            const diary = await summarizeDiary(dataDir, { enabled: profile.keepDiary, now: now() });
            const res = await league.runQuickSpar({
              animal: profile.avatarId,
              name: profile.companionName,
              variationId: args.variationId ?? diary.play?.draftCoaching?.variationId,
              cueId: args.cueId ?? diary.play?.draftCoaching?.cueId,
              warmedUp: args.warmedUp === true || diary.play?.warmedUpThisWeek === true,
              matchForm: diary.matchForm,
              crewFriends: diary.crew?.topFriends,
              rivalCompanionId: args.rivalCompanionId,
              seed: args.seed,
              wardrobe: profile.wardrobe,
            });
            return ok(toolOk('Quick spar completed.', res));
          }
          case 'arena_art': {
            const key = typeof args.key === 'string' ? args.key.trim() : '';
            const dataUrl = await readArenaArtwork(key);
            if (!dataUrl) {
              return ok(toolErr('Invalid arena artwork key.'));
            }
            return ok(toolOk(`Arena artwork: ${key}`, { key, mimeType: 'image/webp', dataUrl }));
          }
          case 'challenges_list': {
            const challenges = await league.listChallenges({ includeRivals: args.includeRivals === true });
            return ok(toolOk('Friendly challenges loaded.', challenges));
          }
          case 'challenge_send': {
            const result = await league.createChallenge(args.targetCompanionId);
            const challenges = await league.listChallenges({ includeRivals: true });
            return ok(toolOk('Challenge request processed.', { result, challenges }));
          }
          case 'challenge_decline': {
            const result = await league.declineChallenge(args.challengeId);
            const challenges = await league.listChallenges({ includeRivals: true });
            return ok(toolOk('Challenge updated.', { result, challenges }));
          }
          case 'challenge_open': {
            const result = await league.setOpenToChallenges(args.openToChallenges === true);
            const challenges = await league.listChallenges({ includeRivals: true });
            return ok(toolOk('Challenge availability updated.', { result, challenges }));
          }
          default:
            return err(-32601, `Unknown tool: ${String(name ?? '')}`);
        }
      }
      return err(-32601, `Method not found: ${String(method ?? '')}`);
    } catch (e) {
      return err(-32603, e?.message || 'Internal server error.');
    }
  }

  return {
    dataDir,
    apiOrigin: league.apiOrigin,
    handleRequest,
  };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === fileURLToPath(new URL(`file://${process.argv[1].replace(/\\/g, '/')}`));

if (isMain) {
  const server = createCompanionServer();
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on('line', line => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return;
    }
    void server.handleRequest(parsed).then(reply => {
      if (reply) process.stdout.write(`${JSON.stringify(reply)}\n`);
    });
  });
}
