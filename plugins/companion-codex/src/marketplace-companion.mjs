import { mkdir, readFile } from 'node:fs/promises';
import { isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ChatBindingError, createChatRouter, helperInfoToolName, helperToolNames, hostThreadId, readThreadMetadata, selectHelperTool, ThreadMetadataUnavailable, ThreadNotLoaded, verifiedMetadata } from './chat-binding.mjs';
import { UUID } from './contract.mjs';
import { validateHandsfreeConfig } from './handsfree-core.mjs';
import { serveHandsfree, serveHandsfreeProtocol } from './handsfree-server.mjs';
import { createMarketplaceVoiceSetup, findDesktopCodex, marketplaceSetupMessage } from './marketplace-voice-setup.mjs';
import { createBattleMarksProtocol } from './battle-marks-protocol.mjs';
import { createDiaryProtocol } from './diary-protocol.mjs';
import { createLeagueProtocol } from './league-protocol.mjs';
import { renderHandsfreePanel } from './handsfree/panel-bundle.mjs';
import { prepareLeagueDirectory } from './battle-marks.mjs';
import { companionDataRoot } from './companion-data.mjs';
import { createCompanionProfile, explicitProfileCommand, profileActions, profileStatus, revokesVoice, voiceActions } from './companion-profile.mjs';
import { captureAndSave, capturePreview, getCaptureStatus } from './capture-save.mjs';
import { createMeetingProtocol } from './meeting-notes.mjs';
import { CONVERSATION_DONE_MS, createSubagentActivity, withoutCachedPendingQuestion } from './subagent-activity.mjs';

import { inspectCompanionVersion } from './companion-version.mjs';

const controlKeys = ['action', 'frontendId', 'rendererGeneration'];
const firstChatRetryMs = 1000, maxChatRetryMs = 4000;
const draftAttachmentMs = 12000, draftClockToleranceMs = 2000;

function hasRecentDraftTurn(conversation, earliest, now) {
  const { state, startedAt, updatedAt, endedAt } = conversation;
  const recent = time => Number.isSafeInteger(time) && time >= earliest && time <= now;
  if (!recent(updatedAt)) return false;
  if (state === 'idle') return startedAt === null && recent(endedAt) && endedAt === updatedAt && now - endedAt >= CONVERSATION_DONE_MS;
  if (!recent(startedAt) || startedAt > updatedAt) return false;
  if (['done', 'interrupted'].includes(state)) return endedAt === updatedAt;
  return ['thinking', 'working', 'responding'].includes(state) && endedAt === null;
}

export function createMarketplaceCompanion(deps = {}) {
  const voice = deps.voice ?? createMarketplaceVoiceSetup(deps);
  const projectRoot = deps.projectRoot ?? voice.projectRoot ?? companionDataRoot(deps);
  const profileRoot = deps.profileRoot ?? projectRoot;
  const profiles = createCompanionProfile(profileRoot, projectRoot);
  const localRoot = projectRoot && join(projectRoot, '.local');
  const captureSupport = getCaptureStatus(deps.platform);
  const entries = new Map(), renderers = new Map(), retiredRenderers = new Set(), stop = new AbortController();
  const draftsInFlight = new Map();
  const draftNow = deps.draftAttachmentNow ?? Date.now;
  let inspection, availability, installing = null, captureOwner = null;
  const recordRenderer = (id, threadId, generation) => renderers.set(id, { ...renderers.get(id), threadId, generation });
  const quietActivityNow = deps.quietActivityNow ?? (() => performance.now());
  const helperParent = async (threadId, pinned, checkMetadata) => {
    const codex = pinned?.codex ?? await (deps.findDesktopCodex ?? findDesktopCodex)(deps);
    stop.signal.throwIfAborted();
    const metadata = await verifiedMetadata({ codex }, threadId, deps.readThreadMetadata);
    checkMetadata?.(metadata);
    if (pinned && (pinned.transcript !== metadata.transcript || pinned.expectedModel !== metadata.model))
      throw new ChatBindingError('This helper belongs to a different chat binding. Reopen Companion from the intended chat.');
    return { codex, threadId, transcript: metadata.transcript, expectedModel: metadata.model, projectRoot: profileRoot };
  };
  async function connectQuietHelpers(entry, threadId) {
    entry.helperLoading = true;
    try {
      const config = await helperParent(threadId);
      if (stop.signal.aborted) return;
      const activity = (deps.createSubagentActivity ?? createSubagentActivity)(config);
      entry.helperBinding = config;
      entry.helperInitialized = true;
      return activity;
    } catch (error) {
      if (stop.signal.aborted) return;
      entry.helperActivity = null;
      const waiting = !entry.helperInitialized && error instanceof ThreadMetadataUnavailable;
      if (waiting) {
        const cooldown = entry.helperRetryMs ?? firstChatRetryMs;
        entry.helperRetryAt = quietActivityNow() + cooldown;
        entry.helperRetryMs = Math.min(maxChatRetryMs, cooldown * 2);
      } else entry.helperRetryAt = Infinity;
      entry.helperSnapshot = { activityHealth: 'unavailable', ...(waiting ? { waitingForChat: true } : {}),
        ...(waiting && error instanceof ThreadNotLoaded ? { draftThreadNotLoaded: true } : {}) };
    } finally { entry.helperLoading = false; }
  }
  function refreshQuietHelpers(entry, threadId, reconnect, verifyPending) {
    if (stop.signal.aborted) return;
    // A manual reconnect bypasses cooldown and can reset a settled reader.
    // It shares any metadata lookup already in flight for this chat.
    if (reconnect && !entry.helperLoading) {
      entry.helperActivity = null;
      entry.helperBinding = null;
      entry.helperSnapshot = null;
    }
    if (!entry.helperActivity) {
      // Normal polls only retry before the first reader exists.
      if (!reconnect && (entry.helperInitialized || quietActivityNow() < (entry.helperRetryAt ?? -Infinity))) return;
      entry.helperSnapshot ??= { activityHealth: 'catching-up' };
      entry.helperActivity = connectQuietHelpers(entry, threadId);
    }
    const pending = entry.helperActivity;
    if (!verifyPending && entry.helperRefresh === pending) return;
    if (!verifyPending) entry.helperRefresh = pending;
    return pending.then(async activity => {
      if (!activity || pending !== entry.helperActivity || stop.signal.aborted) return;
      const snapshot = await activity.refresh({ verifyPending });
      if (pending === entry.helperActivity && !stop.signal.aborted) {
        const activityHealth = ['catching-up', 'unavailable'].includes(snapshot?.activityHealth) ? snapshot.activityHealth :
          snapshot?.helpersAvailable || snapshot?.conversationAvailable ? 'ready' : 'unavailable';
        const state = {
          activityHealth,
          ...(activityHealth === 'ready' && snapshot?.helpersAvailable ? { helpers: snapshot.helpers, helpersAvailable: true } : {}),
          ...(snapshot?.conversationAvailable ? { conversation: snapshot.conversation, conversationAvailable: true } : {}),
        };
        entry.helperSnapshot = withoutCachedPendingQuestion(state);
        return state;
      }
    }).catch(() => {
      if (pending === entry.helperActivity && !stop.signal.aborted) entry.helperSnapshot = { activityHealth: 'unavailable' };
    }).finally(() => { if (!verifyPending && entry.helperRefresh === pending) entry.helperRefresh = null; });
  }
  async function syncPermission(threadId, migrate = false) {
    const profile = await profiles?.load(threadId, { migrate });
    const allowed = work => profile?.voiceEnabled && profile.voiceRevision === work.revision;
    if (inspection && !allowed(inspection)) {
      inspection.abort.abort(); inspection = null; availability = null;
    }
    if (!profile?.voiceEnabled) availability = null;
    for (const entry of entries.values()) if (entry.work && !allowed(entry.work)) entry.work.abort.abort();
    return profile;
  }
  const unwatch = profiles?.watch(() => { void syncPermission().catch(() => {}); });
  function inspect(refresh, profile) {
    if (inspection || availability && !refresh) return;
    availability = null;
    const task = { revision: profile.voiceRevision, abort: new AbortController() };
    inspection = task;
    const signal = AbortSignal.any([stop.signal, task.abort.signal]);
    task.done = Promise.resolve().then(() => voice.inspect(signal)).then(result => {
      if (!signal.aborted && inspection === task) availability = result;
    }).catch(error => {
      if (!signal.aborted && inspection === task) availability = { ready: false, canSetup: false, message: marketplaceSetupMessage(error) };
    }).finally(() => { if (inspection === task) inspection = null; });
  }
  function prepare(entry, threadId, explicit, profile) {
    entry.error = null;
    if (explicit) installing = threadId;
    const work = { revision: profile.voiceRevision, abort: new AbortController() };
    entry.work = work;
    const signal = AbortSignal.any([stop.signal, work.abort.signal]);
    const verifyPermission = async () => {
      const latest = await syncPermission(threadId);
      if (!latest?.voiceEnabled || latest.voiceRevision !== work.revision) work.abort.abort();
      signal.throwIfAborted();
    };
    entry.task = (async () => {
      let router;
      try {
        await verifyPermission();
        const config = await voice.configFor(threadId);
        await verifyPermission();
        if (explicit && !availability?.ready) {
          const installed = await voice.install(signal);
          await verifyPermission();
          availability = installed;
        }
        if (!availability?.ready) throw new Error('Local voice setup is incomplete.');
        if (explicit) await mkdir(join(config.projectRoot, '.local'), { recursive: true, mode: 0o700 });
        router = (deps.createChatRouter ?? createChatRouter)({ ...config, profileRoot }, deps);
        await router({ params: { name: 'handsfree_open', _meta: { threadId } } });
        await verifyPermission();
        entry.router = router;
      } catch (error) {
        if (!signal.aborted) entry.error = marketplaceSetupMessage(error);
        await router?.close();
      } finally {
        entry.task = null; entry.work = null;
        if (explicit) installing = null;
      }
    })();
  }
  function quietStatus(threadId, entry, value, helperSnapshot = entry?.helperSnapshot) {
    const visible = profileStatus(value);
    const pending = visible.voiceEnabled && Boolean(entry?.task || !availability || installing);
    return { quietCompanion: true, marketplaceCompanion: true, phase: 'off', mode: false, sendEnabled: false,
      savedAvailable: false, audioReady: false, binding: { threadId, expectedModel: null },
      profile: visible, appearance: visible.appearance, names: visible.names, captureSupport,
      ...(visible.avatarEnabled ? { activityHealth: 'unavailable', conversationAvailable: false, ...helperSnapshot } : null),
      ...(entry?.capture ? { capture: entry?.capture } : {}),
      initialVoiceSetup: {
        pending,
        canSetup: visible.voiceEnabled && !pending && !installing && availability?.canSetup === true,
        installed: availability?.ready === true,
        message: !visible.voiceEnabled ? 'Voice is off.' : entry?.task ? 'Preparing local voice for this chat…' : !availability ? 'Checking local voice setup…' :
          entry?.error || (installing ? 'Local voice setup is running in another chat.' : availability.message),
      } };
  }
  function entryFor(threadId) {
    let entry = entries.get(threadId);
    if (!entry) {
      if (entries.size >= 128) throw new ChatBindingError('Close and reopen Companion to connect another chat.');
      entry = { router: null, task: null, work: null, restoring: null, restoreRevision: null, error: null, capture: null };
      entries.set(threadId, entry);
    }
    return entry;
  }
  const select = async request => {
    stop.signal.throwIfAborted();
    const threadId = hostThreadId(request);
    const { name, arguments: args } = request.params;
    if (Object.values(helperToolNames).includes(name) || name === helperInfoToolName || name === 'handsfree_subagent_target') {
      const entry = entries.get(threadId), router = entry?.router;
      if (router) return router(request);
      return selectHelperTool(request, (id, pinned) => helperParent(id, pinned ?? entry?.helperBinding),
        () => stop.signal.throwIfAborted(), deps);
    }
    const control = name === 'handsfree_control';
    const passive = name === 'handsfree_open' || control && args?.action === 'status';
    let rendererId;
    const verifyRenderer = (generation, required = false) => {
      const renderer = renderers.get(rendererId);
      if (renderer ? renderer.threadId !== threadId || generation < renderer.generation : required || renderers.size >= 128 || retiredRenderers.has(rendererId)) {
        const error = new ChatBindingError('Reopen Companion from the intended chat.');
        error.reason = 'quiet-renderer-conflict';
        throw error;
      }
    };
    if (control) {
      if (typeof args?.action !== 'string' || typeof args.frontendId !== 'string' || args.frontendId.length !== 36 || !UUID.test(args.frontendId) ||
          !Number.isSafeInteger(args.rendererGeneration) || args.rendererGeneration < 0) {
        throw new ChatBindingError('This panel has no verified renderer identity. Reopen Companion from this chat.');
      }
      rendererId = args.frontendId.toLowerCase();
      verifyRenderer(args.rendererGeneration, args.action !== 'status');
      const registered = renderers.get(rendererId);
      if (registered?.firstAttachment) delete registered.firstAttachment;
      if (args.action === 'status' && Object.keys(args).every(key => controlKeys.includes(key) || key === 'reconnect'))
        recordRenderer(rendererId, threadId, args.rendererGeneration);
    }
    const entry = entryFor(threadId);
    const profile = await syncPermission(threadId, passive);
    if (passive && profile?.voiceEnabled) {
      const checkAgain = args?.reconnect === true && !entry.router && !entry.task && !entry.restoring && !installing;
      if (checkAgain) { entry.restoreRevision = null; entry.error = null; }
      inspect(checkAgain, profile);
      if (availability?.ready && !entry.router && !entry.task && !entry.restoring && entry.restoreRevision !== profile.voiceRevision) {
        entry.restoreRevision = profile.voiceRevision;
        entry.restoring = voice.retained(threadId).then(async retained => {
          if (!retained || stop.signal.aborted) return;
          const latest = await profiles.load(threadId);
          if (latest?.voiceEnabled && latest.voiceRevision === profile.voiceRevision && !entry.router && !entry.task && !stop.signal.aborted)
            prepare(entry, threadId, false, latest);
        }).catch(error => { entry.error = marketplaceSetupMessage(error); }).finally(() => { entry.restoring = null; });
      }
      if (entry.restoring) await entry.restoring;
    }
    if (entry.router) {
      if (control) {
        if (args.action.startsWith('live-') || args.action === 'marketplace-setup')
          throw new ChatBindingError('Use the local voice controls in this Companion panel.');
        verifyRenderer(args.rendererGeneration, args.action !== 'status');
        recordRenderer(rendererId, threadId, args.rendererGeneration);
      }
      const bound = await entry.router(request);
      const localState = async ({ liveVoice: _liveVoice, ...state }) => {
        const visible = state.profile ?? profileStatus(await syncPermission(threadId));
        return { ...state, profile: visible, appearance: visible.appearance, names: visible.names, marketplaceCompanion: true,
          ...(entry.capture && !state.capture ? { capture: entry.capture } : {}) };
      };
      return { ...bound, status: async () => localState(await bound.status()),
        control: async command => {
          if (captureOwner && voiceActions.has(command.action)) throw new Error('Let the manual image capture finish before using Voice.');
          if (!profile?.voiceEnabled && voiceActions.has(command.action)) throw new Error('Enable Voice explicitly in Companion settings first.');
          return localState(await bound.control(command));
        } };
    }
    const status = (value = profile, helperSnapshot = entry.helperSnapshot) => quietStatus(threadId, entry, value, helperSnapshot);
    if (!control) return { status };
    return { status, control: async command => {
      const { action, rendererGeneration } = command;
      verifyRenderer(rendererGeneration, action !== 'status');
      if (action === 'status' && Object.keys(command).every(key => controlKeys.includes(key) || key === 'reconnect')) {
        recordRenderer(rendererId, threadId, rendererGeneration);
        if (profile?.avatarEnabled) {
          const reconnect = command.reconnect === true;
          const verifyPending = !reconnect && entry.helperSnapshot?.conversationAvailable === true;
          const refresh = refreshQuietHelpers(entry, threadId, reconnect, verifyPending);
          if (verifyPending) return status(profile, await refresh);
        }
        return status();
      }
      if (action === 'marketplace-setup' && command.explicitUser === true &&
          Object.keys(command).every(key => controlKeys.includes(key) || key === 'explicitUser') &&
          profile?.voiceEnabled && availability?.canSetup && !entry.router && !entry.task && !installing && !stop.signal.aborted) {
        recordRenderer(rendererId, threadId, rendererGeneration);
        prepare(entry, threadId, true, profile);
        return status();
      }
      if (profiles && profileActions.has(action)) {
        const { frontendId: _frontendId, rendererGeneration: _rendererGeneration, ...fields } = command;
        const changingReplyStyle = action === 'set-reply-style';
        const update = changingReplyStyle || revokesVoice(fields) ? explicitProfileCommand(fields) : fields;
        recordRenderer(rendererId, threadId, rendererGeneration);
        await profiles.update(update, threadId);
        const latest = await syncPermission(threadId);
        if (!changingReplyStyle && latest?.voiceEnabled) inspect(false, latest);
        return status(latest);
      }
      if (action === 'release' && Object.keys(command).every(key => controlKeys.includes(key) || key === 'stopOrigin')) {
        if (captureOwner?.rendererId === rendererId && captureOwner.generation === rendererGeneration) captureOwner.abort.abort();
        return status(await syncPermission(threadId));
      }
      if (['capture-photo', 'capture-screen'].includes(action) && captureSupport.supported && localRoot && !captureOwner &&
          command.explicitUser === true && Object.keys(command).every(key => controlKeys.includes(key) || key === 'explicitUser')) {
        const owner = { rendererId, generation: rendererGeneration, abort: new AbortController() };
        captureOwner = owner;
        const signal = AbortSignal.any([stop.signal, owner.abort.signal]);
        try {
          const kind = action === 'capture-photo' ? 'camera' : 'screen';
          await mkdir(projectRoot, { recursive: true, mode: 0o700 });
          await prepareLeagueDirectory(localRoot, projectRoot);
          const saved = await (deps.captureAndSave ?? captureAndSave)(kind, { localRoot, signal });
          const preview = await capturePreview(kind, saved, localRoot);
          signal.throwIfAborted();
          entry.capture = preview;
          return status(await syncPermission(threadId));
        } finally { if (captureOwner === owner) captureOwner = null; }
      }
      throw new Error('The quiet panel refused this action.');
    } };
  };
  // A draft's provisional renderer stays pinned to its original UUID, even
  // when Codex starts a new MCP process for the first saved chat.
  select.readDraftStatus = async (threadId, args) => {
    const { rendererGeneration: generation } = args;
    const candidateId = args.frontendId.toLowerCase();
    const { panelOpenedAt, confirmedAt } = args.draftAttachment;
    const draftId = args.draftAttachment.draftThreadId.toLowerCase();
    const previousId = args.draftAttachment.previousFrontendId.toLowerCase();
    const refused = () => new ChatBindingError('Could not confirm the first chat.');
    const previous = renderers.get(previousId), requestAt = draftNow();
    const existing = previous?.draftCandidate;
    const reread = existing?.attached === true;
    const exactCandidate = () => {
      const renderer = renderers.get(candidateId);
      return reread ? renderer?.firstAttachment === existing && renderer.threadId === threadId && renderer.generation === generation :
        !renderer && renderers.size < 128;
    };
    if (stop.signal.aborted || confirmedAt > requestAt + draftClockToleranceMs ||
        !exactCandidate() || retiredRenderers.has(candidateId) ||
        retiredRenderers.has(previousId) || previous && (previous.threadId !== draftId || previous.generation !== generation - 1))
      throw refused();
    const inFlight = draftsInFlight.get(previousId);
    if (inFlight) {
      if (inFlight.threadId !== threadId || inFlight.draftId !== draftId || inFlight.candidateId !== candidateId ||
          inFlight.generation !== generation || inFlight.panelOpenedAt !== panelOpenedAt || inFlight.confirmedAt !== confirmedAt)
        throw refused();
      return inFlight.pending();
    }
    if ([...draftsInFlight.values()].some(active => active.candidateId === candidateId)) throw refused();
    if (threadId === draftId) {
      if (previous?.draftCandidate) throw refused();
      const command = { action: 'status', frontendId: previousId, rendererGeneration: generation - 1 };
      const controller = await select({ params: { name: 'handsfree_control', _meta: { threadId }, arguments: command } });
      return controller.control(command);
    }

    const expires = existing?.expires ?? requestAt + draftAttachmentMs;
    const pending = { draftAttachment: { threadId } };
    const safe = () => {
      const entry = entries.get(threadId), observedDraft = entries.get(draftId);
      if (stop.signal.aborted || draftNow() >= expires || observedDraft?.router || observedDraft?.task || observedDraft?.restoring ||
          observedDraft?.capture || observedDraft?.helperInitialized || entry?.router || entry?.task || entry?.restoring || entry?.capture ||
          captureOwner || installing || retiredRenderers.has(candidateId) || retiredRenderers.has(previousId) ||
          !exactCandidate()) throw refused();
    };
    safe();
    // A renderer can time out before thread/read finishes. Let only the exact
    // request observe pending without launching a second lookup or extending it.
    draftsInFlight.set(previousId, { threadId, draftId, candidateId, generation, panelOpenedAt, confirmedAt,
      pending: () => { safe(); return pending; } });
    try {
      const draft = entries.get(draftId);
      if (!previous) {
        const stillDraft = await helperParent(draftId).then(() => false, error => error instanceof ThreadNotLoaded);
        if (!stillDraft) throw refused();
        // A successful lookup means this ID already names a real chat.
        if (renderers.has(previousId)) throw refused();
      } else if (!previous.draftCandidate && draft?.helperSnapshot?.draftThreadNotLoaded !== true) throw refused();
      safe();
      const pinned = renderers.get(previousId);
      if (pinned && (pinned.threadId !== draftId || pinned.generation !== generation - 1)) throw refused();
      const candidate = pinned?.draftCandidate ?? { candidateId, threadId, panelOpenedAt, confirmedAt, expires };
      if (candidate.candidateId !== candidateId || candidate.threadId !== threadId || candidate.panelOpenedAt !== panelOpenedAt || candidate.confirmedAt !== confirmedAt)
        throw refused();
      if (!reread) renderers.set(previousId, { ...pinned, threadId: draftId, generation: generation - 1, draftCandidate: candidate });
      const fresh = () => {
        safe();
        const current = renderers.get(previousId);
        if (current?.draftCandidate !== candidate || current.generation !== generation - 1) throw refused();
      };
      fresh();

      const profile = await profiles?.load(threadId);
      fresh();
      if (!profile?.avatarEnabled || profile.unavailable) throw refused();
      if (profile.voiceEnabled && (!availability || inspection)) {
        if (reread) throw refused();
        inspect(false, profile); return pending;
      }
      const checkedAvailability = availability;
      if (profile.voiceEnabled && (checkedAvailability?.ready !== false || checkedAvailability.canSetup !== true)) throw refused();
      if (!candidate.activity) {
        try {
          candidate.config = await helperParent(threadId, null, metadata => {
            const createdAt = metadata.createdAt * 1000;
            const now = draftNow();
            const excludedSource = metadata.source != null && (typeof metadata.source !== 'string' || /subagent|helper|fork/i.test(metadata.source));
            if (!Number.isSafeInteger(metadata.createdAt) || (metadata.ephemeral != null && metadata.ephemeral !== false) ||
                metadata.parentThreadId != null || metadata.forkedFromId != null || metadata.forkedFromThreadId != null || excludedSource ||
                createdAt < Math.max(confirmedAt - draftClockToleranceMs, now - draftAttachmentMs) ||
                createdAt > now + draftClockToleranceMs) throw refused();
            candidate.createdAt = createdAt;
          });
        } catch (error) {
          fresh();
          if (error instanceof ThreadMetadataUnavailable) return pending;
          throw refused();
        }
        candidate.activity = (deps.createSubagentActivity ?? createSubagentActivity)(candidate.config);
      }
      fresh();
      const snapshot = await candidate.activity.refresh({ verifyPending: true });
      fresh();
      if (snapshot?.activityHealth === 'catching-up') return pending;
      const conversation = snapshot?.conversation;
      if (snapshot?.activityHealth !== 'ready' || snapshot.conversationAvailable !== true || !conversation) throw refused();
      if (conversation.state === 'idle' && conversation.startedAt === null && conversation.updatedAt === null && conversation.endedAt === null)
        return pending;
      const recentTurn = () => {
        const at = draftNow();
        return candidate.createdAt >= at - draftAttachmentMs &&
          hasRecentDraftTurn(conversation, Math.max(candidate.createdAt, confirmedAt) - draftClockToleranceMs, at);
      };
      if (!recentTurn()) throw refused();
      if (profile.voiceEnabled && await voice.retained(threadId) !== false) throw refused();
      const latest = await profiles?.load(threadId);
      fresh();
      if (!latest?.avatarEnabled || latest.unavailable || latest.voiceRevision !== profile.voiceRevision ||
          latest.voiceEnabled !== profile.voiceEnabled || checkedAvailability !== availability || inspection || !recentTurn()) throw refused();
      const entry = entryFor(threadId);
      if (entry.helperBinding && (entry.helperBinding.expectedModel !== candidate.config.expectedModel ||
          entry.helperBinding.transcript !== candidate.config.transcript)) throw refused();
      if (!reread) {
        entry.helperBinding = candidate.config;
        entry.helperActivity = Promise.resolve(candidate.activity);
        entry.helperInitialized = true;
        entry.helperSnapshot = withoutCachedPendingQuestion(snapshot);
        candidate.attached = true;
        renderers.set(candidateId, { threadId, generation, firstAttachment: candidate });
      }
      return { ...quietStatus(threadId, entry, latest, snapshot), draftAttachment: { threadId, createdAt: candidate.createdAt },
        frontend: { frontendId: candidateId, rendererGeneration: generation, audioOwner: false, ownerPresent: false } };
    } finally { draftsInFlight.delete(previousId); }
  };
  // Only the quiet marketplace path can prove its state without opening,
  // migrating or restoring a local voice controller.
  select.recoverRenderer = async (threadId, args) => {
    const rendererId = args.frontendId.toLowerCase();
    const previousId = args.recoverRenderer.previousFrontendId.toLowerCase();
    const unavailable = () => new ChatBindingError('Could not confirm this Companion tab. Close it and reopen Companion from the intended chat.');
    const profile = await profiles?.load(threadId);
    if (!profile || profile.unavailable) throw unavailable();
    const checkedAvailability = availability;
    if (profile.voiceEnabled !== false) {
      if (checkedAvailability?.ready !== false || checkedAvailability.canSetup !== true ||
          await voice.retained(threadId) !== false) throw unavailable();
      const latest = await profiles.load(threadId);
      if (latest.unavailable || latest.voiceRevision !== profile.voiceRevision || latest.voiceEnabled !== profile.voiceEnabled)
        throw unavailable();
    }
    const entry = entries.get(threadId);
    const candidate = renderers.get(rendererId), previous = renderers.get(previousId);
    const retirePrevious = !candidate && (!previous || previous.threadId === threadId);
    if (stop.signal.aborted || checkedAvailability !== availability ||
        entry?.router || entry?.task || entry?.restoring || inspection || installing || captureOwner ||
        (candidate && (candidate.threadId !== threadId || candidate.generation !== args.rendererGeneration || candidate.replacedId !== previousId)) ||
        (retiredRenderers.has(rendererId) || !candidate && retiredRenderers.has(previousId)) ||
        (retirePrevious && retiredRenderers.size >= 128) ||
        (previous?.threadId === threadId ? previous.generation >= args.rendererGeneration : !candidate && renderers.size >= 128))
      throw unavailable();
    // Keep retired IDs for this selector's lifetime. Evicting one would let
    // an old queued status pin that ID to a different chat.
    if (retirePrevious) {
      renderers.delete(previousId);
      retiredRenderers.add(previousId);
    }
    renderers.set(rendererId, { threadId, generation: args.rendererGeneration, replacedId: previousId });
    if (entry?.helperSnapshot) refreshQuietHelpers(entry, threadId, true, false);
    return { ...quietStatus(threadId, entry, profile), frontend: { frontendId: rendererId,
      rendererGeneration: args.rendererGeneration, audioOwner: false, ownerPresent: false } };
  };
  select.readPinnedStatus = async (threadId, args) => {
    const renderer = renderers.get(args.frontendId.toLowerCase());
    const router = entries.get(threadId)?.router;
    if (stop.signal.aborted || renderer?.threadId !== threadId || renderer.generation !== args.rendererGeneration || !router?.readPinnedStatus)
      throw new ChatBindingError('Could not confirm this Companion tab. Close it and reopen Companion from the intended chat.');
    const { liveVoice: _liveVoice, ...state } = await router.readPinnedStatus(threadId, args);
    const profile = state.profile ?? profileStatus(await profiles?.load(threadId));
    return { ...state, profile, appearance: profile.appearance, names: profile.names, marketplaceCompanion: true };
  };
  select.close = async () => {
    stop.abort();
    unwatch?.();
    await Promise.allSettled([inspection?.done, ...[...entries.values()].map(async entry => {
      await entry.task;
      await entry.router?.close();
    })]);
  };
  return select;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const prepared = process.env.VOICECOMPANION_HANDSFREE_CONFIG;
    if (prepared) {
      if (!isAbsolute(prepared)) throw new Error('The existing voice setup requires an absolute configuration path.');
      const config = validateHandsfreeConfig(JSON.parse(await readFile(prepared, 'utf8')));
      await serveHandsfree(config, undefined, undefined, { profileRoot: companionDataRoot() ?? config.projectRoot }, inspectCompanionVersion);
    } else {
      const battleMarks = createBattleMarksProtocol({ readThread: async id => readThreadMetadata({ codex: await findDesktopCodex() }, id) });
      const diary = createDiaryProtocol({
        readThread: async id => readThreadMetadata({ codex: await findDesktopCodex() }, id),
      });
      await battleMarks?.start();
      const projectRoot = companionDataRoot();
      const meeting = projectRoot ? createMeetingProtocol({ projectRoot }) : null;
      let league = null;
      try { league = createLeagueProtocol({ onMarksSynced: () => battleMarks?.refresh?.() }); } catch { league = null; }
      serveHandsfreeProtocol(createMarketplaceCompanion(), await renderHandsfreePanel(), undefined, undefined, undefined, battleMarks, diary, meeting, league);
    }
  } catch {
    process.stderr.write('Companion could not start. Check the installed package and any explicitly configured voice setup.\n');
    process.exitCode = 1;
  }
}
