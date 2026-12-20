import { randomUUID } from 'node:crypto';
import { createCompanionActivity, validateActivityReport } from './companion-activity.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const starts = new Set(['start', 'mic-test', 'saved', 'loyal-enroll', 'loyal-check', 'live-start']);
const owned = new Set(['heartbeat', 'poll', 'audio', 'playback-started', 'playback-stopped', 'playback-ended', 'playback-failed', 'live-heartbeat', 'live-mic', 'live-assistant', 'live-interrupt', 'live-stop', 'live-confirm']);
const releaseOrigins = new Set(['panel-hidden', 'panel-closed', 'renderer-released']);
const rendererStopOrigins = new Set(['unknown', 'user-off']);
const active = value => value.mode || value.audioReady || value.liveVoice?.active || !['off', 'error', 'ready'].includes(value.phase);
const ids = value => ({ ...(value.sessionId ? { sessionId: value.sessionId } : {}), ...(value.operationId ? { operationId: value.operationId } : {}) });

// The core remains the only session state machine. This layer fences renderers,
// rather than letting opening a second view create or advance another session.
export function createSharedHandsfree(core, options = {}) {
  const adapters = new Map();
  const activity = createCompanionActivity(options);
  let owner = null, pausedOwner = null, captureOwner = null, reporter = null, closed = false;
  const reconcile = () => {
    if (owner && !owner.starting && core.status().paused) { pausedOwner = owner; owner = null; }
    else if (owner && !owner.starting && !active(core.status())) owner = null;
  };
  const matches = (candidate, adapterId, frontendId, rendererGeneration) => candidate?.adapterId === adapterId &&
    candidate.frontendId === frontendId && candidate.rendererGeneration === rendererGeneration;
  const snapshot = (adapterId, frontendId, rendererGeneration, value = core.status()) => {
    reconcile();
    const state = { ...value, activity: activity.snapshot(), frontend: { audioOwner: matches(owner, adapterId, frontendId, rendererGeneration),
      activityReporter: matches(reporter, adapterId, frontendId, rendererGeneration),
      captureOwner: matches(captureOwner, adapterId, frontendId, rendererGeneration),
      ownerPresent: !!owner, ...(frontendId ? { frontendId, rendererGeneration } : {}) } };
    // Audio is a one-owner response, never part of a follower status snapshot.
    if (!state.frontend.audioOwner) { delete state.audio; delete state.lipSync; }
    return state;
  };
  return {
    attach() {
      if (closed) throw new Error('The shared companion is closed.');
      const adapterId = randomUUID(), renderers = new Map();
      adapters.set(adapterId, renderers);
      let detached = false;
      return {
        status: () => snapshot(adapterId),
        async control(args) {
          if (closed || detached || !args || typeof args !== 'object' || Array.isArray(args)) throw new Error('The companion adapter is unavailable.');
          const { frontendId, rendererGeneration, ...command } = args;
          if (command.stopOrigin !== undefined && !(command.action === 'stop' ? rendererStopOrigins.has(command.stopOrigin) :
            command.action === 'release' && releaseOrigins.has(command.stopOrigin))) throw new Error('Invalid stop origin.');
          const identified = UUID.test(frontendId) && Number.isSafeInteger(rendererGeneration) && rendererGeneration >= 0;
          if ((frontendId !== undefined || rendererGeneration !== undefined) && !identified) throw new Error('Invalid renderer identity.');
          if (command.action === 'status') {
            return snapshot(adapterId, frontendId, rendererGeneration, await core.control(command));
          }
          if (!identified) throw new Error('An explicit panel renderer is required.');
          let renderer = renderers.get(frontendId);
          if (!renderer) { renderer = { generation: -1, released: -1, activityGeneration: -1, activitySequence: -1 }; renderers.set(frontendId, renderer); }
          if (command.action === 'pause') {
            if (Object.keys(command).some(key => !['action', 'sessionId', 'operationId', 'pauseReason'].includes(key)) ||
                (command.pauseReason !== undefined && !['panel-hidden', 'panel-closed'].includes(command.pauseReason))) throw new Error('Invalid pause.');
            reconcile();
            const waitingOwner = !owner && core.status().paused && pausedOwner?.adapterId === adapterId &&
              pausedOwner.frontendId === frontendId && rendererGeneration >= pausedOwner.rendererGeneration &&
              (rendererGeneration === pausedOwner.rendererGeneration ||
                (command.sessionId === core.status().sessionId && command.operationId === core.status().operationId));
            const claim = matches(owner, adapterId, frontendId, rendererGeneration) ? owner :
              waitingOwner ? { ...pausedOwner, rendererGeneration } : null;
            if (!claim || claim.kind !== 'start' || core.status().verification ||
                (command.sessionId && command.sessionId !== core.status().sessionId)) throw new Error('Only the continuous Voice owner can pause this session.');
            pausedOwner = claim; owner = null;
            renderer.released = Math.max(renderer.released, rendererGeneration);
            if (matches(reporter, adapterId, frontendId, rendererGeneration)) { reporter = null; activity.clear(); }
            const value = await core.control({ action: 'pause', ...(claim.starting ? {} : ids(core.status())),
              pauseReason: command.pauseReason ?? 'panel-hidden' });
            return snapshot(adapterId, frontendId, rendererGeneration, value);
          }
          if (command.action === 'resume') {
            reconcile();
            const value = core.status();
            if (!value.mode || !value.paused || !value.paused.ready || value.paused.token !== command.pauseToken ||
                command.sessionId !== value.sessionId || command.operationId !== value.operationId ||
                rendererGeneration <= Math.max(renderer.generation, renderer.released) || owner)
              throw new Error('Only a ready paused session can be claimed by a fresh renderer.');
            renderer.generation = rendererGeneration;
            const claim = { adapterId, frontendId, rendererGeneration, starting: true, kind: 'start', sessionId: value.sessionId };
            owner = claim; pausedOwner = null;
            try {
              const resumed = await core.control(command); claim.starting = false;
              const stillClaimed = owner === claim || pausedOwner === claim, latest = core.status();
              if (stillClaimed && resumed.paused && latest.mode && latest.sessionId === claim.sessionId && latest.paused?.token === resumed.paused.token) {
                if (owner === claim) owner = null;
                pausedOwner = claim; renderer.released = Math.max(renderer.released, rendererGeneration);
              }
              reconcile(); return snapshot(adapterId, frontendId, rendererGeneration, stillClaimed ? resumed : latest);
            } catch (error) {
              if (owner === claim) {
                owner = null;
                const latest = core.status();
                if (latest.mode && latest.paused && latest.sessionId === claim.sessionId) pausedOwner = claim;
              }
              throw error;
            }
          }
          if (command.action === 'report-activity') {
            validateActivityReport(command);
            if (rendererGeneration < Math.max(renderer.generation, renderer.activityGeneration) || rendererGeneration <= renderer.released ||
                (rendererGeneration === renderer.activityGeneration && command.sequence <= renderer.activitySequence)) throw new Error('The activity renderer or sequence is stale.');
            renderer.activityGeneration = rendererGeneration; renderer.activitySequence = command.sequence;
            if (command.visible) {
              if (!matches(reporter, adapterId, frontendId, rendererGeneration)) activity.clear();
              reporter = { adapterId, frontendId, rendererGeneration };
              activity.report(command.scene);
            } else if (matches(reporter, adapterId, frontendId, rendererGeneration)) { reporter = null; activity.clear(); }
            return snapshot(adapterId, frontendId, rendererGeneration);
          }
          if (command.action === 'release') {
            if (Object.keys(command).some(key => !['action', 'sessionId', 'operationId', 'stopOrigin'].includes(key)) ||
                (command.stopOrigin !== undefined && !releaseOrigins.has(command.stopOrigin))) throw new Error('Invalid release.');
            const stopOrigin = command.stopOrigin ?? 'renderer-released';
            renderer.released = Math.max(renderer.released, rendererGeneration);
            if (reporter?.adapterId === adapterId && reporter.frontendId === frontendId && reporter.rendererGeneration <= rendererGeneration) { reporter = null; activity.clear(); }
            if (matches(owner, adapterId, frontendId, rendererGeneration)) {
              owner = null;
              await core.control({ action: 'stop', ...ids(core.status()), stopOrigin });
            }
            if (matches(captureOwner, adapterId, frontendId, rendererGeneration)) { captureOwner = null; await core.control({ action: 'stop', ...ids(core.status()), stopOrigin }); }
            return snapshot(adapterId, frontendId, rendererGeneration);
          }
          if (['select-conversation', 'set-read-replies-aloud', 'capture-photo', 'capture-screen'].includes(command.action) &&
              (rendererGeneration < Math.max(renderer.generation, renderer.activityGeneration) || rendererGeneration <= renderer.released ||
                (owner && !matches(owner, adapterId, frontendId, rendererGeneration)))) throw new Error('Only the current panel can change conversation preferences.');
          if (['capture-photo', 'capture-screen'].includes(command.action)) {
            if (captureOwner) throw new Error('A manual capture is already active.');
            const claim = { adapterId, frontendId, rendererGeneration }; captureOwner = claim;
            try {
              const value = await core.control(command);
              if (captureOwner === claim) captureOwner = null;
              return snapshot(adapterId, frontendId, rendererGeneration, value);
            }
            finally { if (captureOwner === claim) captureOwner = null; }
          }
          if (command.action === 'stop') {
            // A deliberate Off applies to the canonical current session, even
            // if the follower's last status predates an operation transition.
            if (rendererGeneration < renderer.generation || (command.sessionId && command.sessionId !== core.status().sessionId) ||
                (!command.sessionId && !matches(owner, adapterId, frontendId, rendererGeneration) && !matches(pausedOwner, adapterId, frontendId, rendererGeneration) && active(core.status()))) throw new Error('The Off action belongs to an older session.');
            owner = null; pausedOwner = null;
            renderer.released = Math.max(renderer.released, rendererGeneration);
            return snapshot(adapterId, frontendId, rendererGeneration, await core.control({ ...command, ...ids(core.status()) }));
          }
          if ((starts.has(command.action) && rendererGeneration <= renderer.generation) ||
              (owned.has(command.action) && rendererGeneration < renderer.generation) ||
              ((starts.has(command.action) || owned.has(command.action)) && rendererGeneration <= renderer.released)) throw new Error('The renderer generation was already used or released.');
          if (starts.has(command.action)) {
            reconcile();
            if (owner || active(core.status())) throw new Error('Voice is already active. Turn it off before starting in this panel.');
            renderer.generation = rendererGeneration;
            const claim = { adapterId, frontendId, rendererGeneration, starting: true, kind: command.action };
            owner = claim;
            try {
              const value = await core.control(command);
              claim.starting = false;
              reconcile();
              return snapshot(adapterId, frontendId, rendererGeneration, value);
            } catch (error) { if (owner === claim) owner = null; throw error; }
          }
          if (owned.has(command.action) && !matches(owner, adapterId, frontendId, rendererGeneration)) throw new Error('Only the starting panel can advance or play this session.');
          const value = await core.control(command);
          if (matches(owner, adapterId, frontendId, rendererGeneration) && !active(value)) owner = null;
          return snapshot(adapterId, frontendId, rendererGeneration, value);
        },
        async close() {
          if (detached) return;
          detached = true; adapters.delete(adapterId);
          if (reporter?.adapterId === adapterId) { reporter = null; activity.clear(); }
          if (captureOwner?.adapterId === adapterId) { captureOwner = null; await core.control({ action: 'stop', ...ids(core.status()), stopOrigin: 'owner-adapter-disconnected' }); }
          if (owner?.adapterId === adapterId) { owner = null; await core.control({ action: 'stop', ...ids(core.status()), stopOrigin: 'owner-adapter-disconnected' }); }
        },
      };
    },
    get adapterCount() { return adapters.size; },
    async close() { if (closed) return; closed = true; owner = null; captureOwner = null; reporter = null; activity.clear(); adapters.clear(); await core.close(); },
  };
}
