import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { isAbsolute, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { validateHandsfreeConfig, HANDSFREE_AVATARS } from './handsfree-core.mjs';
import { APPEARANCE_SEASONS } from './seasonal-appearance.mjs';
import { writeJson } from './voice-core.mjs';
import { INPUT_LANGUAGES, WAKE_MODES } from './conversation-preferences.mjs';
import { ACTIVITY_SCENES, modelActivitySnapshot } from './companion-activity.mjs';
import { ChatBindingError, createChatRouter, helperToolNames, hostThreadId, readThreadMetadata, validHelperToolArguments } from './chat-binding.mjs';
import { UUID } from './contract.mjs';
import { helperDetailsMessage, helperWorkSteps } from './helper-work.mjs';
import { subagentInfoMetadata } from './subagent-navigation.mjs';
import { battleMarksTools, createBattleMarksProtocol, marksToolNames, validBattleMarksArguments } from './battle-marks-protocol.mjs';
import { createDiaryProtocol, diaryToolNames, diaryTools, validDiaryArguments } from './diary-protocol.mjs';
import { createLeagueProtocol, leagueToolNames, leagueTools, validLeagueArguments } from './league-protocol.mjs';
import { createMeetingProtocol, meetingTools, meetingToolNames, validMeetingArguments } from './meeting-notes.mjs';
import { companionDataRoot } from './companion-data.mjs';
import { STORYBOOK_ARTWORK_IDS, STORYBOOK_SHEETS, storybookSheet, validStorybookSelection } from './handsfree/storybook-bundle.mjs';
import { APPEARANCE_LOOKS, explicitProfileActions, MAX_REPLY_STYLE_LENGTH } from './companion-profile.mjs';
import { WARDROBE_ACCENT_IDS, WARDROBE_AURA_IDS, WARDROBE_COAT_IDS } from './handsfree/wardrobe-style.mjs';

import { COMPANION_VERSION, inspectCompanionVersion, inspectPreparedCompanionVersion } from './companion-version.mjs';

export const HANDSFREE_VERSION = COMPANION_VERSION;
export const HANDSFREE_RESOURCE = `ui://companion-codex/handsfree-v${HANDSFREE_VERSION}.html`;
const mimeType = 'text/html;profile=mcp-app';
const versions = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const uuid = value => typeof value === 'string' && value.length === 36 && UUID.test(value);
const uuidProperty = { type: 'string', pattern: '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' };
const nestedHelperProperties = {
  helperId: { type: 'string', pattern: '^/root(?:/[a-z0-9_]{1,60}){1,3}$' }, parentThreadId: uuidProperty,
};
const resourceMeta = { ui: { csp: { connectDomains: [], resourceDomains: [] }, permissions: {} } };
export const handsfreeTools = [
  ...battleMarksTools,
  ...diaryTools,
  ...leagueTools,
  ...meetingTools,
  {
    name: 'handsfree_about', title: 'About Companion',
    description: 'Read the running Companion version and its installed version from the local Companion marketplace.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: 'handsfree_storybook', title: 'Load local companion artwork',
    description: 'Read one packaged Storybook or Quick Spar drawing. No chat, audio or user files are accessed.',
    inputSchema: { type: 'object', properties: {
      animal: { type: 'string', enum: STORYBOOK_ARTWORK_IDS },
      sheet: { type: 'string', enum: STORYBOOK_SHEETS },
    }, required: ['animal', 'sheet'], additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: 'companion_activity', title: 'Read fictional companion activity',
    description: 'Read the last bounded visible companion animation receipt when asked. Scenes describe fictional avatar game or phone artwork, never real gameplay, browsing, screen, camera or microphone observations. This tool does not inject context, send messages or change the selected model.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'handsfree_open', title: 'Companion',
    description: 'Open the explicitly bound native companion. Opening and status never capture, queue messages, synthesize or change the selected model. Voice mode and local tests require explicit panel actions.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    _meta: { ui: { resourceUri: HANDSFREE_RESOURCE }, 'openai/ui': { entrypoints: [{ type: 'thread' }] } },
  },
  {
    name: 'handsfree_subagent_target', title: 'Resolve a native subagent target',
    description: 'App-only read-only lookup for a helper in the verified parent chat. Returns the existing native child thread identity without starting, resuming, sending, speaking or changing Voice state. No caller URL is accepted.',
    inputSchema: { type: 'object', properties: {
      helperId: { type: 'string', pattern: '^/root/[a-z0-9_]{1,60}$' },
      parentThreadId: uuidProperty,
    }, required: ['helperId', 'parentThreadId'], additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: 'handsfree_subagent_info', title: 'Read verified helper details',
    description: 'App-only on-demand read-only metadata for a helper in the verified parent chat. Returns available model and reasoning effort from the latest recorded turn for the exact verified child, plus configured model, role, creation time, complete duration and validated usage counters.',
    inputSchema: { type: 'object', properties: nestedHelperProperties, required: ['helperId', 'parentThreadId'], additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: helperToolNames.work, title: 'Read helper work',
    description: 'App-only lookup for the selected verified helper in this chat. Returns bounded activity labels and exact turn identity when available, without reading chat text into the panel or activating Voice.',
    inputSchema: { type: 'object', properties: nestedHelperProperties, required: ['helperId', 'parentThreadId'], additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: helperToolNames.details, title: 'Read selected helper work details',
    description: 'App-only lookup when the user expands work for a selected helper. Returns the verified timeline with bounded visible progress and the completed answer in private panel metadata.',
    inputSchema: { type: 'object', properties: nestedHelperProperties, required: ['helperId', 'parentThreadId'], additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: helperToolNames.stop, title: 'Stop selected helper turn',
    description: 'App-only control for an explicit user stop of the verified helper turn in this chat. The exact active turn is checked again before the native request.',
    inputSchema: { type: 'object', properties: { ...nestedHelperProperties, threadId: uuidProperty, turnId: uuidProperty,
      explicitUser: { type: 'boolean', const: true } }, required: ['helperId', 'parentThreadId', 'threadId', 'turnId', 'explicitUser'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: 'handsfree_control', title: 'Control the bound hands-free companion',
    description: 'App-only fixed panel controls, local preferences, and explicit opt-in Live voice controls. Live voice can steer only the verified active turn. No chat text, send payload, filesystem paths, model changes or retry actions are accepted. Native microphone use and each development test require an explicit panel action.',
    inputSchema: { type: 'object', properties: { action: { type: 'string', enum: ['status', 'start', 'stop', 'pause', 'resume', 'release', 'heartbeat', 'poll', 'mic-test', 'saved', 'audio', 'playback-started', 'playback-stopped', 'playback-ended', 'playback-failed', 'select-voice', 'set-read-replies-aloud', 'select-appearance', 'select-names', ...explicitProfileActions, 'select-conversation', 'report-activity', 'capture-photo', 'capture-screen', 'loyal-toggle', 'loyal-threshold', 'loyal-enroll', 'loyal-check', 'loyal-forget', 'acknowledge-recovery', 'marketplace-setup', 'setup-check', 'setup-start', 'setup-cancel', 'live-start', 'live-stop', 'live-heartbeat', 'live-mic', 'live-assistant', 'live-interrupt', 'live-confirm'] },
      playbackId: { type: 'string', pattern: '^[0-9a-fA-F-]{36}$' }, candidateId: { type: 'string', pattern: '^[0-9a-fA-F-]{36}$' },
      frontendId: { type: 'string', pattern: '^[0-9a-fA-F-]{36}$' }, rendererGeneration: { type: 'integer', minimum: 0 },
      delegationId: { type: 'string', pattern: '^[a-zA-Z0-9_-]{1,200}$' }, draftSha256: { type: 'string', pattern: '^[a-f0-9]{64}$' },
      reconnect: { type: 'boolean', const: true },
      recoverRenderer: { type: 'object', properties: { expectedThreadId: uuidProperty, previousFrontendId: uuidProperty },
        required: ['expectedThreadId', 'previousFrontendId'], additionalProperties: false },
      draftAttachment: { type: 'object', properties: { draftThreadId: uuidProperty, previousFrontendId: uuidProperty },
        required: ['draftThreadId', 'previousFrontendId'], additionalProperties: false },
      pinnedStatus: { type: 'object', properties: { threadId: uuidProperty, model: { type: 'string', minLength: 1, maxLength: 128 } },
        required: ['threadId', 'model'], additionalProperties: false },
      liveSessionId: { type: 'string', pattern: '^[0-9a-fA-F-]{36}$' },
      token: { type: 'string', pattern: '^[a-f0-9]{64}$' },
      voiceId: { type: 'string', minLength: 1, maxLength: 128 },
      engine: { type: 'string', enum: ['kokoro', 'kitten'] }, explicitUser: { type: 'boolean', const: true },
      chunkIndex: { type: 'integer', minimum: 0, maximum: 255 },
      avatarId: { type: 'string', enum: HANDSFREE_AVATARS }, view: { type: 'string', enum: ['head', 'upper'] },
      season: { type: 'string', enum: APPEARANCE_SEASONS }, look: { type: 'string', enum: APPEARANCE_LOOKS },
      wardrobe: {
        type: 'object',
        properties: {
          accent: { type: 'string', enum: WARDROBE_ACCENT_IDS },
          coat: { type: 'string', enum: WARDROBE_COAT_IDS },
          aura: { type: 'string', enum: WARDROBE_AURA_IDS },
        },
        additionalProperties: false,
      },
      userName: { type: 'string', maxLength: 40 }, companionName: { type: 'string', maxLength: 40 },
      text: { type: 'string', maxLength: MAX_REPLY_STYLE_LENGTH, description: 'Local text preference for set-reply-style.' },
      wakeMode: { type: 'string', enum: WAKE_MODES }, language: { type: 'string', enum: INPUT_LANGUAGES },
      scene: { type: 'string', enum: ACTIVITY_SCENES }, sequence: { type: 'integer', minimum: 0 },
      event: { type: 'string', enum: ['visible', 'hidden'] }, visible: { type: 'boolean' },
      stopOrigin: { type: 'string', enum: ['unknown', 'user-off', 'panel-hidden', 'panel-closed', 'renderer-released'] },
      pauseReason: { type: 'string', enum: ['panel-hidden', 'panel-closed'] },
      pauseToken: { type: 'string', pattern: '^[0-9a-fA-F-]{36}$' },
      enabled: { type: 'boolean' }, threshold: { type: 'number', minimum: 0.2, maximum: 0.9 }, add: { type: 'boolean' },
      sessionId: { type: 'string', pattern: '^[0-9a-fA-F-]{36}$' }, operationId: { type: 'string', pattern: '^[0-9a-fA-F-]{36}$' } }, required: ['action'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    _meta: { ui: { visibility: ['app'] } },
  },
];

function helperToolResult(value, parentThreadId, helperId, stopping) {
  if (!object(value) || value.parentThreadId !== parentThreadId || value.helperId !== helperId)
    throw new Error('Unverified helper result.');
  if (stopping) {
    if (!['requested', 'stale', 'stopped'].includes(value.status)) throw new Error('Unverified helper stop result.');
    return { parentThreadId, helperId, status: value.status };
  }
  const { threadId, turnId, lastTurnId, lastTurnStatus, controlAvailable } = value;
  if (!uuid(threadId) || threadId.toLowerCase() === parentThreadId || (turnId !== null && !uuid(turnId)) ||
      (lastTurnId !== null && !uuid(lastTurnId)) || (lastTurnStatus === null) !== (lastTurnId === null) ||
      ![null, 'inProgress', 'completed', 'interrupted', 'failed'].includes(lastTurnStatus) ||
      (turnId !== null && (!controlAvailable || lastTurnStatus !== 'inProgress' || turnId.toLowerCase() !== lastTurnId.toLowerCase())) ||
      typeof controlAvailable !== 'boolean' || !Array.isArray(value.steps) || typeof value.truncated !== 'boolean') throw new Error('Unverified helper work result.');
  return { parentThreadId, helperId, threadId: threadId.toLowerCase(), turnId: turnId?.toLowerCase() ?? null,
    lastTurnId: lastTurnId?.toLowerCase() ?? null, lastTurnStatus, controlAvailable, steps: helperWorkSteps(value.steps), truncated: value.truncated };
}

function helperDetailsResult(value, work) {
  const { parentThreadId, helperId, threadId, lastTurnId, lastTurnStatus } = work;
  const { startedAt, endedAt } = value;
  const time = timestamp => timestamp === null || Number.isSafeInteger(timestamp) && timestamp >= 0;
  const update = helperDetailsMessage(value.update, 'update'), result = helperDetailsMessage(value.result, 'result');
  if (!time(startedAt) || !time(endedAt) || (lastTurnId === null && (startedAt !== null || endedAt !== null)) ||
      (endedAt !== null && (lastTurnStatus === 'inProgress' || (startedAt !== null && startedAt > endedAt))) ||
      (value.update !== undefined && (!update || lastTurnId === null)) ||
      (value.result !== undefined && (!result || lastTurnStatus !== 'completed')))
    throw new Error('Unverified helper work details.');
  return { parentThreadId, helperId, threadId, lastTurnId, lastTurnStatus, startedAt, endedAt,
    ...(update ? { update } : {}), ...(result ? { result } : {}) };
}

export function createHandsfreeProtocol(controllerOrSelector, html, onError = async () => {}, battleMarks = null, diary = null, meeting = null, league = null, inspectVersion = inspectCompanionVersion) {
  if (typeof html !== 'string' || !html.includes('Content-Security-Policy') || !html.includes("default-src 'none'") ||
      html.includes('__SCRIPT_SHA256__') || html.includes('__STYLE_SHA256__')) throw new Error('A fully resolved self-contained hands-free panel is required.');
  const success = (id, result) => ({ jsonrpc: '2.0', id, result });
  const failure = (id, code, message, data) => ({ jsonrpc: '2.0', id, error: { code, message, ...(data ? { data } : {}) } });
  const bindingFailure = (id, error) => failure(id, -32001,
    error instanceof ChatBindingError ? error.message : 'This chat could not be verified. Reopen its companion; no action was sent.',
    error instanceof ChatBindingError && error.reason === 'resume-revoked-before-dispatch' ? { reason: error.reason } : undefined);
  const result = (state, render = false, includeCapabilities = true) => ({ content: [{ type: 'text', text: 'Local hands-free companion state updated. Use its explicit panel controls.' }],
    _meta: { handsfree: state.passiveOpen || !includeCapabilities ? state : { ...state, ...(diary ? { diaryAvailable: true } : {}), ...(meeting ? { meetingAvailable: true } : {}) },
      ...(render ? { ui: { resourceUri: HANDSFREE_RESOURCE } } : {}) } });
  const controlResult = async (id, request, args, state) => {
    const marksAvailable = battleMarks?.recordFrame(request, args, state);
    const playAvailable = league?.recordFrame(request, args, state);
    const leagueAvailable = playAvailable && league.apiOrigin !== null;
    if (args.action === 'select-appearance' && leagueAvailable) {
      league.syncAppearance(state.profile?.appearance ?? state.appearance ?? args);
    }
    if ((args.action === 'select-names' || args.action === 'save-profile') && leagueAvailable && typeof league.syncSettings === 'function') {
      league.syncSettings({
        name: state.profile?.names?.companionName ?? state.names?.companionName ?? args.companionName,
        appearance: state.profile?.appearance ?? state.appearance,
      });
    }
    const playState = playAvailable && typeof league.readPlayState === 'function'
      ? await league.readPlayState().catch(() => null)
      : null;
    const leagueLinked = leagueAvailable && typeof league.hasLocalLink === 'function'
      ? await league.hasLocalLink().catch(() => false)
      : false;
    return success(id, result({
      ...state,
      ...(marksAvailable ? { battleMarksAvailable: true } : {}),
      ...(leagueAvailable ? { leagueAvailable: true } : {}),
      ...(leagueLinked ? { leagueLinked: true } : {}),
      ...(playAvailable ? { playAvailable: true } : {}),
      ...(playState ? { playState } : {}),
    }));
  };
  return async request => {
    if (!object(request) || request.jsonrpc !== '2.0' || typeof request.method !== 'string') return failure(null, -32600, 'Invalid JSON-RPC request.');
    if (!Object.hasOwn(request, 'id')) return null;
    const { id, method, params = {} } = request;
    if (!((typeof id === 'number' && Number.isFinite(id)) || typeof id === 'string')) return failure(null, -32600, 'Invalid request id.');
    if (!object(params)) return failure(id, -32602, 'Invalid parameters.');
    switch (method) {
      case 'initialize':
        if (typeof params.protocolVersion !== 'string' || !object(params.capabilities) || !object(params.clientInfo) ||
            typeof params.clientInfo.name !== 'string' || typeof params.clientInfo.version !== 'string') return failure(id, -32602, 'Invalid initialization.');
        return success(id, { protocolVersion: versions.includes(params.protocolVersion) ? params.protocolVersion : versions[0],
          capabilities: { tools: {}, resources: {} }, serverInfo: { name: 'companion-codex', version: HANDSFREE_VERSION },
          instructions: 'Open the native panel for explicit hands-free controls. Startup and status do not activate voice or send messages. Never invoke panel controls on behalf of the model, supply chat text, change the bound UUID, or retry an uncertain dispatch.' });
      case 'ping': return success(id, {});
      case 'tools/list': return success(id, { tools: handsfreeTools });
      case 'resources/list': return success(id, { resources: [{ uri: HANDSFREE_RESOURCE, name: 'Native hands-free companion', mimeType, _meta: resourceMeta }] });
      case 'resources/templates/list': return success(id, { resourceTemplates: [] });
      case 'resources/read':
        if (params.uri !== HANDSFREE_RESOURCE) return failure(id, -32002, 'Unknown resource.');
        return success(id, { contents: [{ uri: HANDSFREE_RESOURCE, mimeType, text: html, _meta: resourceMeta }] });
      case 'tools/call': {
        const args = Object.hasOwn(params, 'arguments') ? params.arguments : {};
        if (params.name === 'handsfree_storybook') {
          if (!object(args) || Object.keys(args).length !== 2 || !Object.hasOwn(args, 'animal') || !Object.hasOwn(args, 'sheet') ||
              !validStorybookSelection(args.animal, args.sheet)) return failure(id, -32602, 'Invalid artwork selection.');
          try {
            const blob = await storybookSheet(args.animal, args.sheet);
            return success(id, { content: [], _meta: { storybook: { animal: args.animal, sheet: args.sheet, blob } } });
          } catch { return failure(id, -32002, 'Artwork unavailable.'); }
        }
        if (params.name === 'handsfree_about') {
          if (!object(args) || Object.keys(args).length) return failure(id, -32602, 'Invalid About Companion arguments.');
          const about = await inspectVersion().catch(() => ({ runningVersion: HANDSFREE_VERSION, status: 'unavailable' }));
          return success(id, { content: [{ type: 'text', text: 'Companion version check finished.' }], _meta: { about } });
        }
        if (params.name === meetingToolNames.control) {
          if (!validMeetingArguments(params.name, args)) return failure(id, -32602, 'Invalid meeting arguments.');
          if (!meeting) return failure(id, -32002, 'Local meeting notes are unavailable.');
          try { return success(id, await meeting.call(args, hostThreadId(request))); }
          catch (error) {
            if (error instanceof ChatBindingError) return bindingFailure(id, error);
            return failure(id, -32603, 'Could not access local meeting notes.');
          }
        }
        if (Object.values(diaryToolNames).includes(params.name)) {
          if (!validDiaryArguments(params.name, args)) return failure(id, -32602, 'Invalid diary arguments.');
          if (!diary) return failure(id, -32002, 'The local diary is unavailable.');
          try {
            return success(id, await (params.name === diaryToolNames.status ? diary.status(request, args) : diary.facts(request)));
          } catch (error) {
            if (error instanceof ChatBindingError) return bindingFailure(id, error);
            return failure(id, -32603, 'Could not access the local diary.');
          }
        }
        if (Object.values(marksToolNames).includes(params.name)) {
          if (!validBattleMarksArguments(params.name, args)) return failure(id, -32602, 'Invalid battle marks arguments.');
          if (!battleMarks) return failure(id, -32002, 'Battle marks are unavailable.');
          try {
            if (params.name === marksToolNames.facts) return success(id, await battleMarks.facts(request));
            const action = params.name === marksToolNames.status ? 'status' : 'opened';
            const response = await battleMarks[action](request, args);
            if (action === 'status' && typeof args.shown === 'boolean' && league?.apiOrigin !== null && typeof league?.syncSettings === 'function') {
              league.syncSettings({ showMarks: args.shown });
            }
            return success(id, response);
          } catch (error) {
            if (error instanceof ChatBindingError) return bindingFailure(id, error);
            return failure(id, -32603, 'Could not access local battle marks.');
          }
        }
        if (Object.values(leagueToolNames).includes(params.name)) {
          if (!validLeagueArguments(params.name, args)) return failure(id, -32602, 'Invalid league arguments.');
          if (!league) return failure(id, -32002, 'Companion League is unavailable.');
          try {
            const leagueResponse = await league.call(request, params.name, args);
            if ((params.name === leagueToolNames.lineup || params.name === leagueToolNames.syncMarks) &&
                leagueResponse?._meta?.league?.marksSync?.status === 'ok') {
              await battleMarks?.refresh?.();
            }
            return success(id, leagueResponse);
          } catch (error) {
            if (error instanceof ChatBindingError) return bindingFailure(id, error);
            const localPlay = params.name === leagueToolNames.playState || params.name === leagueToolNames.playLog ||
              (params.name === leagueToolNames.coaching && !args.equipOnline);
            return failure(id, -32603, localPlay ? 'Could not access local Play progress.' : 'Could not access Companion League.');
          }
        }
        let controller;
        const helperControl = Object.values(helperToolNames).includes(params.name);
        if (!helperControl && !['handsfree_open', 'handsfree_control', 'handsfree_subagent_target', 'handsfree_subagent_info', 'companion_activity'].includes(params.name)) return failure(id, -32602, 'Unknown tool.');
        if (params.name === 'handsfree_control' && object(args) && Object.hasOwn(args, 'reconnect') &&
            (args.reconnect !== true || args.action !== 'status')) return failure(id, -32602, 'Reconnect requires an explicit status request.');
        if (params.name === 'handsfree_control' && object(args) && Object.hasOwn(args, 'recoverRenderer')) {
          const proof = args.recoverRenderer;
          if (args.action !== 'status' || Object.keys(args).length !== 4 || !uuid(args.frontendId) ||
              !Number.isSafeInteger(args.rendererGeneration) || args.rendererGeneration < 1 ||
              !object(proof) || Object.keys(proof).length !== 2 || !uuid(proof.expectedThreadId) || !uuid(proof.previousFrontendId) ||
              args.frontendId.toLowerCase() === proof.previousFrontendId.toLowerCase())
            return failure(id, -32602, 'Renderer recovery requires a pinned status request.');
          try {
            const threadId = hostThreadId(request);
            if (threadId !== proof.expectedThreadId.toLowerCase() || typeof controllerOrSelector?.recoverRenderer !== 'function')
              throw new ChatBindingError('Could not confirm this Companion tab. Close it and reopen Companion from the intended chat.');
            return success(id, result(await controllerOrSelector.recoverRenderer(threadId, args)));
          } catch (error) { return bindingFailure(id, error); }
        }
        if (params.name === 'handsfree_control' && object(args) && Object.hasOwn(args, 'draftAttachment')) {
          const proof = args.draftAttachment;
          if (args.action !== 'status' || Object.keys(args).length !== 4 || !uuid(args.frontendId) ||
              !Number.isSafeInteger(args.rendererGeneration) || args.rendererGeneration < 1 ||
              !object(proof) || Object.keys(proof).length !== 2 || !uuid(proof.draftThreadId) || !uuid(proof.previousFrontendId) ||
              args.frontendId.toLowerCase() === proof.previousFrontendId.toLowerCase())
            return failure(id, -32602, 'Draft attachment requires a passive status request.');
          const rejected = () => success(id, result({ draftAttachment: { outcome: 'rejected' } }, false, false));
          try {
            const threadId = hostThreadId(request);
            if (typeof controllerOrSelector?.readDraftStatus !== 'function') return rejected();
            const checkMeeting = typeof meeting?.canAttach === 'function' ? () => meeting.canAttach() : undefined;
            const attachment = await controllerOrSelector.readDraftStatus(threadId, args, checkMeeting);
            if (attachment) return success(id, result(attachment, false, false));
            if (threadId !== proof.draftThreadId.toLowerCase()) return rejected();
            const status = { action: 'status', frontendId: proof.previousFrontendId, rendererGeneration: args.rendererGeneration - 1 };
            const selected = await controllerOrSelector({ params: { ...params, arguments: status } });
            return await controlResult(id, request, status, await selected.control(status));
          } catch { return rejected(); }
        }
        if (params.name === 'handsfree_control' && object(args) && Object.hasOwn(args, 'pinnedStatus')) {
          const pin = args.pinnedStatus;
          if (args.action !== 'status' || Object.keys(args).length !== 4 || !uuid(args.frontendId) ||
              !Number.isSafeInteger(args.rendererGeneration) || args.rendererGeneration < 0 || !object(pin) ||
              Object.keys(pin).length !== 2 || !uuid(pin.threadId) || typeof pin.model !== 'string' || !/\S/.test(pin.model) || pin.model.length > 128)
            return failure(id, -32602, 'Pinned status requires a verified renderer.');
          try {
            const threadId = hostThreadId(request);
            if (threadId !== pin.threadId.toLowerCase() || typeof controllerOrSelector?.readPinnedStatus !== 'function')
              throw new ChatBindingError('Could not confirm this Companion tab. Close it and reopen Companion from the intended chat.');
            return success(id, result(await controllerOrSelector.readPinnedStatus(threadId, args)));
          } catch (error) { return bindingFailure(id, error); }
        }
        const helperInfo = params.name === 'handsfree_subagent_info';
        if (helperControl) {
          if (!validHelperToolArguments(params.name, args)) return failure(id, -32602, 'Invalid helper arguments.');
          try { if (hostThreadId(request) !== args.parentThreadId.toLowerCase()) throw new ChatBindingError('This helper does not belong to the verified chat.'); }
          catch (error) { return bindingFailure(id, error); }
        } else if (params.name === 'handsfree_subagent_target' || helperInfo) {
          if (!object(args) || Object.keys(args).length !== 2 || typeof args.helperId !== 'string' ||
              !(helperInfo ? /^\/root(?:\/[a-z0-9_]{1,60}){1,3}$/ : /^\/root\/[a-z0-9_]{1,60}$/).test(args.helperId) ||
              typeof args.parentThreadId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(args.parentThreadId)) return failure(id, -32602, 'Invalid subagent target arguments.');
          try { if (hostThreadId(request) !== args.parentThreadId.toLowerCase()) throw new ChatBindingError('This helper does not belong to the verified chat.'); }
          catch (error) { return bindingFailure(id, error); }
        } else if (params.name !== 'handsfree_control' && (!object(args) || Object.keys(args).length)) return failure(id, -32602, 'Invalid hands-free arguments.');
        try {
          const preview = await controllerOrSelector?.preview?.(request);
          if (preview) return success(id, result(preview, params.name === 'handsfree_open'));
          controller = typeof controllerOrSelector === 'function' ? await controllerOrSelector(request) : controllerOrSelector;
        }
        catch (error) {
          if (error instanceof ChatBindingError) return bindingFailure(id, error);
          await onError(error).catch(() => {});
          return failure(id, -32603, 'The local companion service could not initialize. No action was sent.', { reason: 'local-service-unavailable' });
        }
        if (helperControl) {
          const stopping = params.name === helperToolNames.stop;
          const details = params.name === helperToolNames.details;
          try {
            const value = await controller.helperControl(args);
            const structuredContent = helperToolResult(value, hostThreadId(request), args.helperId, stopping);
            return success(id, { content: [{ type: 'text', text: stopping ? 'Verified helper stop outcome.' : 'Verified helper work.' }], structuredContent,
              ...(details ? { _meta: { helperDetails: helperDetailsResult(value, structuredContent) } } : {}) });
          } catch (error) {
            if (error instanceof ChatBindingError) return bindingFailure(id, error);
            return failure(id, -32002, stopping ? 'A stop could not be confirmed for this helper.' :
              details ? 'Work details are unavailable for this helper.' : 'Work is unavailable for this helper.');
          }
        }
        if (params.name === 'handsfree_subagent_target') {
          try {
            const target = await controller.resolveSubagent(args);
            return success(id, { content: [{ type: 'text', text: 'Native subagent identity verified for this parent chat.' }], structuredContent: target });
          } catch { return failure(id, -32001, 'This helper chat could not be verified. No navigation was requested.'); }
        }
        if (helperInfo) {
          try {
            const information = await controller.subagentInfo(args);
            if (!object(information) || information.parentThreadId !== hostThreadId(request) || information.parentThreadId !== args.parentThreadId.toLowerCase() || information.agentPath !== args.helperId)
              throw new Error('Unverified helper information.');
            return success(id, { content: [{ type: 'text', text: 'Available helper metadata verified for this parent chat.' }],
              structuredContent: { parentThreadId: information.parentThreadId, agentPath: information.agentPath, ...subagentInfoMetadata(information) } });
          } catch { return failure(id, -32001, 'This helper information could not be verified.'); }
        }
        if (params.name === 'handsfree_open') {
          if (!object(args) || Object.keys(args).length) return failure(id, -32602, 'Invalid hands-free arguments.');
          return success(id, result(await controller.status(), true));
        }
        if (params.name === 'companion_activity') {
          if (!object(args) || Object.keys(args).length) return failure(id, -32602, 'Invalid companion activity arguments.');
          const activity = modelActivitySnapshot((await controller.status()).activity);
          return success(id, { content: [{ type: 'text', text: `Fictional companion animation only. No real gameplay, browsing or sensor observation is established. ${JSON.stringify(activity)}` }], structuredContent: activity });
        }
        if (params.name !== 'handsfree_control') return failure(id, -32602, 'Unknown tool.');
        try {
          const state = await controller.control(args);
          return await controlResult(id, request, args, state);
        }
        catch (error) {
          if (error instanceof ChatBindingError && (error.reason === 'resume-revoked-before-dispatch' || error.reason === 'quiet-renderer-conflict')) {
            return bindingFailure(id, error);
          }
          await onError(error).catch(() => {});
          const state = args.frontendId && Number.isSafeInteger(args.rendererGeneration)
            ? await controller.control({ action: 'status', frontendId: args.frontendId, rendererGeneration: args.rendererGeneration })
            : await controller.status();
          const current = result(state);
          return success(id, { ...current, isError: true,
            _meta: { ...current._meta, refusal: 'The action was refused. Voice state was not restarted. Refresh status and review the current explanation.' } });
        }
      }
      default: return failure(id, -32601, 'Method not found.');
    }
  };
}

export function serveHandsfreeProtocol(controller, html, input = process.stdin, output = process.stdout, onError = async () => {}, battleMarks = null, diary = null, meeting = null, league = null, inspectVersion = inspectCompanionVersion) {
  const dispatch = createHandsfreeProtocol(controller, html, onError, battleMarks, diary, meeting, league, inspectVersion);
  const lines = createInterface({ input, crlfDelay: Infinity });
  const disconnected = new Promise(resolveClosed => {
    lines.once('close', async () => {
      const settled = await Promise.allSettled([
        Promise.resolve().then(() => controller.close?.()),
        Promise.resolve().then(() => diary?.close()),
        Promise.resolve().then(() => meeting?.close()),
        Promise.resolve().then(() => league?.close()),
      ]);
      for (const state of settled) {
        if (state.status === 'rejected') void onError(state.reason).catch(() => {});
      }
      resolveClosed();
    });
  });
  lines.on('line', line => {
    if (!line.trim()) return;
    let request;
    try { request = JSON.parse(line); }
    catch { output.write(`${JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Invalid JSON.' } })}\n`); return; }
    dispatch(request).then(response => { if (response) output.write(`${JSON.stringify(response)}\n`); })
      .catch(error => {
        void onError(error).catch(() => {});
        if (!object(request) || !Object.hasOwn(request, 'id')) return;
        const id = typeof request.id === 'string' || (typeof request.id === 'number' && Number.isFinite(request.id)) ? request.id : null;
        output.write(`${JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32603, message: 'Hands-free request failed.' } })}\n`);
      });
  });
  diary?.start();
  return { controller, lines, disconnected };
}

export async function serveHandsfree(config, input = process.stdin, output = process.stdout, dependencies = {}, inspectVersion = inspectPreparedCompanionVersion) {
  const logError = error => writeJson(join(config.evidenceRoot, `protocol-exception-${randomUUID()}.json`), {
    name: error?.name ?? 'Error', message: String(error?.message ?? error), stack: error?.stack ?? null,
  });
  const profileRoot = dependencies.profileRoot ?? config.profileRoot;
  const controller = createChatRouter(profileRoot ? { ...config, profileRoot } : config, { ...dependencies, nativeFirstPaint: true });
  const battleMarks = Object.hasOwn(dependencies, 'battleMarks') ? dependencies.battleMarks : createBattleMarksProtocol({
    readThread: id => (dependencies.readThreadMetadata ?? readThreadMetadata)(config, id),
    ...(dependencies.leagueApiOrigin !== undefined ? { leagueOrigin: dependencies.leagueApiOrigin } : {}),
  });
  const diary = Object.hasOwn(dependencies, 'diary') ? dependencies.diary : createDiaryProtocol({
    readThread: id => (dependencies.readThreadMetadata ?? readThreadMetadata)(config, id),
  });
  let league = null;
  if (Object.hasOwn(dependencies, 'league')) {
    league = dependencies.league;
  } else {
    try {
      league = createLeagueProtocol({
        ...(dependencies.leagueApiOrigin !== undefined ? { apiOrigin: dependencies.leagueApiOrigin } : {}),
        onMarksSynced: () => battleMarks?.refresh?.(),
      });
    }
    catch (error) { void logError(error).catch(() => {}); }
  }
  const meeting = Object.hasOwn(dependencies, 'meeting') ? dependencies.meeting : profileRoot ? createMeetingProtocol({ projectRoot: profileRoot }) : null;
  await battleMarks?.start();
  const render = dependencies.renderHandsfreePanel ?? (async () => (await import('./handsfree/panel-bundle.mjs')).renderHandsfreePanel());
  return serveHandsfreeProtocol(controller, await render(), input, output, logError, battleMarks, diary, meeting, league, inspectVersion);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    if (args.length !== 2 || args[0] !== '--config' || !isAbsolute(args[1])) throw new Error('An explicit absolute hands-free config is required.');
    const config = validateHandsfreeConfig(JSON.parse(await readFile(args[1], 'utf8')));
    await serveHandsfree(config, undefined, undefined, { profileRoot: companionDataRoot() ?? config.projectRoot });
  } catch {
    process.stderr.write('Hands-free startup failed. Verify the immutable local binding and retained evidence.\n');
    process.exitCode = 1;
  }
}
