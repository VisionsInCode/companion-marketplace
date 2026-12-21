import { lstatSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ChatBindingError, createChatRouter, DESKTOP_DRAFT_PENDING_REASONS, helperInfoToolName, helperToolNames, hostThreadId, readDesktopDraftTransition, readThreadMetadata, selectHelperTool, ThreadMetadataUnavailable, ThreadNotLoaded, verifiedMetadata } from './chat-binding.mjs';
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
import { createSubagentActivity, topLevelAttachment, withoutCachedPendingQuestion } from './subagent-activity.mjs';

import { inspectCompanionVersion } from './companion-version.mjs';

const controlKeys = ['action', 'frontendId', 'rendererGeneration'];
const firstChatRetryMs = 1000, maxChatRetryMs = 4000;

function storedProfileIdentity(file) {
  try {
    const info = lstatSync(file, { bigint: true });
    if (!info.isFile() || info.nlink !== 1n) throw new ChatBindingError('Could not verify the Companion profile file.');
    return [info.dev, info.ino, info.size, info.mtimeNs, info.ctimeNs].join(':');
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
}

export function createMarketplaceCompanion(deps = {}) {
  const voice = deps.voice ?? createMarketplaceVoiceSetup(deps);
  const projectRoot = deps.projectRoot ?? voice.projectRoot ?? companionDataRoot(deps);
  const profileRoot = deps.profileRoot ?? projectRoot;
  const profiles = createCompanionProfile(profileRoot, projectRoot);
  const profileFile = profiles && join(profileRoot, '.local', 'handsfree', 'profile.json');
  const localRoot = projectRoot && join(projectRoot, '.local');
  const captureSupport = getCaptureStatus(deps.platform);
  const entries = new Map(), renderers = new Map(), retiredRenderers = new Set(), stop = new AbortController();
  const draftClaims = new Map(), savedClaims = new Map();
  let lifecycleOrder = 0, latestOpen = null;
  let profileRevision = 0, profileUpdates = 0;
  let inspection, availability, installing = null, captureOwner = null;
  const recordRenderer = (id, threadId, generation) => {
    const previous = renderers.get(id);
    renderers.set(id, { order: previous?.order ?? ++lifecycleOrder, ...previous, threadId, generation });
  };
  const quietActivityNow = deps.quietActivityNow ?? (() => performance.now());
  const draftLinkNow = deps.draftLinkNow ?? quietActivityNow;
  const readDraftLink = deps.readDesktopDraftTransition ?? readDesktopDraftTransition;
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
      entry.helperMetadataMissing = error instanceof ThreadNotLoaded ? 'not-loaded' : 'unverified';
      entry.helperSnapshot = { activityHealth: 'unavailable', ...(waiting ? { waitingForChat: true } : {}) };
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
  const unwatch = profiles?.watch(() => {
    profileRevision++;
    void syncPermission().catch(() => {});
  });
  async function updateProfile(update) {
    profileUpdates++; profileRevision++;
    try { return await update(); }
    finally { profileUpdates--; profileRevision++; }
  }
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
      ...(visible.avatarEnabled && !entry?.helperInitialized && !entry?.draftUsed && quietEntry(entry) && !installing && !captureOwner &&
          (!visible.voiceEnabled || !availability || availability.ready === false && availability.canSetup === true) &&
          (entry?.helperLoading || entry?.helperMetadataMissing === 'not-loaded') ? { draftCheck: true } : {}),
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
      const claim = savedClaims.get(threadId);
      if (claim?.rendererId === rendererId && claim.outcome !== 'verified')
        throw new ChatBindingError('This panel has no verified renderer identity. Reopen Companion from this chat.');
      if (registered?.firstAttachment) {
        registered.firstAttachment.response = null;
        delete registered.firstAttachment;
      }
      if (args.action === 'status' && Object.keys(args).every(key => controlKeys.includes(key) || key === 'reconnect'))
        recordRenderer(rendererId, threadId, args.rendererGeneration);
    }
    const entry = entryFor(threadId);
    if (name === 'handsfree_open') {
      const order = ++lifecycleOrder;
      if (latestOpen && latestOpen.threadId !== threadId) entries.get(latestOpen.threadId).nativeOpenSuperseded = true;
      if (entry.nativeOpenOrder === undefined) {
        entry.nativeOpenOrder = order;
        entry.nativePreviousThreadId = latestOpen?.threadId;
      }
      latestOpen = { threadId, order };
    }
    if (control && args.action !== 'status') {
      const claim = draftClaims.get(threadId);
      if (claim?.previousId === rendererId && claim.outcome === 'pending') claim.outcome = 'rejected';
    }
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
          const apply = () => bound.control(command);
          return localState(await (profileActions.has(command.action) ? updateProfile(apply) : apply()));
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
        await updateProfile(() => profiles.update(update, threadId));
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
  const rejectedDraft = { draftAttachment: { outcome: 'rejected' } };
  const quietEntry = entry => !entry?.router && !entry?.task && !entry?.restoring && !entry?.capture;
  // Only native open establishes a saved-chat candidate. The renderer IDs
  // correlate requests from the mounted panel, including across MCP processes.
  select.readDraftStatus = async (threadId, args, checkMeeting) => {
    const { rendererGeneration: generation } = args;
    const rendererId = args.frontendId.toLowerCase();
    const draftId = args.draftAttachment.draftThreadId.toLowerCase();
    const previousId = args.draftAttachment.previousFrontendId.toLowerCase();
    const source = entries.get(draftId), saved = entries.get(threadId), previous = renderers.get(previousId);
    let claim = draftClaims.get(draftId);
    if (claim && (claim.previousId !== previousId || claim.rendererId !== rendererId || claim.generation !== generation))
      return rejectedDraft;
    if (previous && (previous.threadId !== draftId || previous.generation !== generation - 1) ||
        retiredRenderers.has(previousId) || retiredRenderers.has(rendererId) || stop.signal.aborted) return rejectedDraft;
    if (claim && claim.threadId !== threadId) {
      const pinned = entries.get(claim.threadId);
      if (threadId === draftId && claim.outcome === 'pending' && !pinned?.nativeOpenSuperseded &&
          (latestOpen?.threadId === claim.threadId || !(latestOpen?.order > claim.order)))
        return { draftAttachment: { outcome: 'pending', threadId: claim.threadId } };
      if (claim.outcome === 'pending') claim.outcome = 'rejected';
      return rejectedDraft;
    }
    if (threadId === draftId) return undefined;
    if (claim?.outcome === 'rejected') return rejectedDraft;
    const reject = () => { if (claim?.outcome === 'pending') claim.outcome = 'rejected'; return rejectedDraft; };
    const draftOrder = claim ? claim.draftOrder : previous?.order ?? source?.nativeOpenOrder;
    const savedAlreadySeen = !claim && [...renderers.values()].some(renderer => renderer.threadId === threadId);
    if ((draftOrder && saved?.nativeOpenOrder <= draftOrder) || savedAlreadySeen || saved?.nativeOpenSuperseded ||
        (saved?.nativePreviousThreadId && saved.nativePreviousThreadId !== draftId) ||
        savedClaims.has(draftId) || saved?.draftUsed || !quietEntry(source) || source?.helperInitialized ||
        !quietEntry(saved) || captureOwner || installing ||
        latestOpen?.threadId !== threadId && latestOpen?.threadId !== draftId && latestOpen?.order > (claim?.order ?? draftOrder ?? 0)) return reject();
    const pending = { draftAttachment: { outcome: 'pending', threadId } };
    const waitingForDesktop = () => ({ draftAttachment: { ...pending.draftAttachment, waitingForDesktop: true,
      ...(claim.linkPendingReason ? { pendingReason: claim.linkPendingReason } : {}),
    } });
    const checkLink = async () => {
      if (draftLinkNow() < (claim.linkRetryAt ?? -Infinity)) return 'pending';
      let reason;
      const observed = await readDraftLink(draftId, threadId, { onPending: value => {
        if (DESKTOP_DRAFT_PENDING_REASONS.includes(value)) reason = value;
      } });
      claim.linkPendingReason = observed === 'pending' ? reason : undefined;
      if (observed === 'verified') {
        claim.linkRetryAt = undefined;
        claim.linkRetryMs = undefined;
      } else if (observed === 'pending') {
        const retryMs = claim.linkRetryMs ?? firstChatRetryMs;
        claim.linkRetryAt = draftLinkNow() + retryMs;
        claim.linkRetryMs = Math.min(maxChatRetryMs, retryMs * 2);
      }
      return observed;
    };
    const canReplay = () => claim.response && renderers.get(rendererId)?.firstAttachment === claim &&
      !stop.signal.aborted && !saved.nativeOpenSuperseded && latestOpen?.threadId === threadId &&
      quietEntry(entries.get(draftId)) && !entries.get(draftId)?.helperInitialized && quietEntry(saved) &&
      !captureOwner && !installing && !inspection;
    if (claim?.outcome === 'verified') {
      if (claim.inFlight) return pending;
      const discard = () => { claim.response = null; return rejectedDraft; };
      if (!canReplay()) return discard();
      claim.inFlight = true;
      try {
        const profile = await profiles?.load(threadId);
        if (!canReplay() || !profile?.avatarEnabled || profile.unavailable ||
            profile.voiceRevision !== claim.voiceRevision || profile.voiceEnabled !== claim.voiceEnabled) return discard();
        const checkedAvailability = availability;
        if (profile.voiceEnabled) {
          if (checkedAvailability?.ready !== false || checkedAvailability.canSetup !== true ||
              await voice.retained(threadId) !== false) return discard();
          const setup = await voice.inspect(stop.signal);
          if (setup?.ready !== false || setup.canSetup !== true) return discard();
        }
        const meetingAllowsAttachment = checkMeeting ? await checkMeeting() : true;
        const permissionRevision = profileRevision, profileIdentity = storedProfileIdentity(profileFile);
        const latest = await profiles?.load(threadId);
        if (!canReplay() || !latest?.avatarEnabled || latest.unavailable || latest.voiceRevision !== profile.voiceRevision ||
            latest.voiceEnabled !== profile.voiceEnabled || availability !== checkedAvailability) return discard();
        if (meetingAllowsAttachment === null) return pending;
        if (!meetingAllowsAttachment) return discard();
        if (profileUpdates || profileRevision !== permissionRevision) return pending;
        const link = await checkLink();
        if (!canReplay() || availability !== checkedAvailability || !['verified', 'pending'].includes(link)) return discard();
        if (profileUpdates || profileRevision !== permissionRevision || storedProfileIdentity(profileFile) !== profileIdentity) return pending;
        if (link === 'pending') return waitingForDesktop();
        return { ...claim.response, ...quietStatus(threadId, saved, latest, claim.attachmentSnapshot) };
      } catch { claim.response = null; return rejectedDraft; }
      finally { claim.inFlight = false; }
    }
    if (saved?.helperInitialized || renderers.has(rendererId) ||
        (savedClaims.has(threadId) && savedClaims.get(threadId) !== claim)) return reject();
    if (!claim) {
      if (draftClaims.size >= 128 || renderers.size >= (previous ? 128 : 127) ||
          [...savedClaims.values()].some(other => other.rendererId === rendererId || other.previousId === rendererId || other.rendererId === previousId))
        return rejectedDraft;
      claim = { draftId, previousId, rendererId, generation, threadId, draftOrder, order: ++lifecycleOrder, outcome: 'pending' };
      draftClaims.set(draftId, claim);
      savedClaims.set(threadId, claim);
    }
    if (!saved?.nativeOpenOrder || claim.inFlight) return pending;
    const current = () => {
      const old = renderers.get(previousId), draft = entries.get(draftId);
      return !stop.signal.aborted && claim.outcome === 'pending' && quietEntry(draft) && !draft?.helperInitialized &&
        quietEntry(saved) && !saved.helperInitialized && !saved.nativeOpenSuperseded && !captureOwner && !installing &&
        latestOpen?.threadId === threadId && (!saved.nativePreviousThreadId || saved.nativePreviousThreadId === draftId) &&
        !retiredRenderers.has(previousId) && !retiredRenderers.has(rendererId) && !renderers.has(rendererId) &&
        ![...renderers.values()].some(renderer => renderer.threadId === threadId) &&
        (!old || old.threadId === draftId && old.generation === generation - 1 && old.order < saved.nativeOpenOrder);
    };
    claim.inFlight = true;
    try {
      if (!current()) return reject();
      if (!claim.linkVerified) {
        const link = await checkLink();
        if (!current() || !['verified', 'pending'].includes(link)) return reject();
        if (link === 'pending') return waitingForDesktop();
        claim.linkVerified = true;
      }
      if (!claim.draftVerified) {
        if (source?.helperLoading) await source.helperActivity;
        if (!current()) return reject();
        claim.draftVerified = source?.helperMetadataMissing === 'not-loaded' ||
          (!source?.helperMetadataMissing && await helperParent(draftId).then(() => false, error => error instanceof ThreadNotLoaded));
        if (!claim.draftVerified || !current()) return reject();
      }
      const profile = await profiles?.load(threadId);
      if (!current() || !profile?.avatarEnabled || profile.unavailable) return reject();
      if (profile.voiceEnabled && (!availability || inspection)) { inspect(false, profile); return pending; }
      const checkedAvailability = availability;
      if (profile.voiceEnabled && (checkedAvailability?.ready !== false || checkedAvailability.canSetup !== true)) return reject();
      if (!claim.activity) {
        let config;
        try {
          config = await helperParent(threadId, null, metadata => {
            if (!topLevelAttachment(metadata)) throw new ChatBindingError('Could not confirm a top-level chat.');
          });
        } catch (error) {
          return current() && error instanceof ThreadMetadataUnavailable ? pending : reject();
        }
        if (!current()) return reject();
        claim.config = config;
        claim.activity = (deps.createSubagentActivity ?? createSubagentActivity)(config);
      }
      const { outcome, snapshot } = await claim.activity.readAttachment();
      if (!current() || outcome === 'rejected') return reject();
      if (outcome === 'pending') return pending;
      const meetingAllowsAttachment = checkMeeting ? await checkMeeting() : true;
      if (!current()) return reject();
      if (meetingAllowsAttachment === null) return pending;
      if (!meetingAllowsAttachment) return reject();
      if (profile.voiceEnabled && await voice.retained(threadId) !== false) return reject();
      const permissionRevision = profileRevision, profileIdentity = storedProfileIdentity(profileFile);
      const latest = await profiles?.load(threadId);
      if (!current() || !latest?.avatarEnabled || latest.unavailable || latest.voiceRevision !== profile.voiceRevision ||
          latest.voiceEnabled !== profile.voiceEnabled || checkedAvailability !== availability || inspection) return reject();
      if (profileUpdates || profileRevision !== permissionRevision) return pending;
      // A native redirect can arrive from another MCP process. Finish the
      // desktop link check last and commit this result without another await.
      const link = await checkLink();
      const old = renderers.get(previousId);
      if (!current() || checkedAvailability !== availability || inspection || renderers.size >= (old ? 128 : 127) ||
          !['verified', 'pending'].includes(link)) return reject();
      if (profileUpdates || profileRevision !== permissionRevision || storedProfileIdentity(profileFile) !== profileIdentity) return pending;
      if (link === 'pending') return waitingForDesktop();
      const draft = entryFor(draftId);
      recordRenderer(previousId, draftId, generation - 1);
      recordRenderer(rendererId, threadId, generation);
      draft.draftUsed = true;
      saved.helperBinding = claim.config;
      saved.helperActivity = Promise.resolve(claim.activity);
      saved.helperInitialized = true;
      saved.helperSnapshot = withoutCachedPendingQuestion(snapshot);
      // The attachment proof contains no helper excerpts. Ordinary verified
      // status will resume the existing reader and its normal presentation.
      const { helpers: _helpers, helpersAvailable: _helpersAvailable, ...attachmentSnapshot } = snapshot;
      claim.outcome = 'verified';
      claim.voiceEnabled = latest.voiceEnabled;
      claim.voiceRevision = latest.voiceRevision;
      claim.attachmentSnapshot = attachmentSnapshot;
      renderers.get(rendererId).firstAttachment = claim;
      claim.response = { ...quietStatus(threadId, saved, latest, attachmentSnapshot), draftAttachment: { outcome: 'verified', threadId },
        frontend: { frontendId: rendererId, rendererGeneration: generation, audioOwner: false, ownerPresent: false } };
      return claim.response;
    } catch { return reject(); }
    finally { claim.inFlight = false; }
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
