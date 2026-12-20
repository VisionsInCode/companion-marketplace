import { companionGesture } from './characters.mjs';

export const MOSS_TIMING = Object.freeze({
  hello: 2100,
  helloPeak: 640,
  glance: 1220,
  turn: 1480,
  turnHold: 2460,
  turnEnd: 3910,
  tuck: 5170,
  sleep: 6490,
  untuck: 10000,
  untuckEnd: 11320,
  cycle: 11500,
  breath: 3040,
  wake: 780,
  smileAfter: 19000,
  smile: 1680,
});

const mossStill = Object.freeze({ turn: 0, glance: 0, blink: 0, fluff: 0, tuck: 0, breath: 0, joy: 0 });
const mossRestingActivity = Object.freeze({ action: 'none', phase: 0, intensity: 0 });
const mossActivityNames = { think: 'thinking', type: 'typing', search: 'search', edit: 'edit', test: 'test',
  sip: 'sip', watch: 'watch', bat: 'bat', game: 'game', phone: 'phone' };
const signatureSpecies = new Set(['rabbit', 'tiger', 'mouse', 'lion']);
const unsupportedSignatureActions = new Set(['phone', 'watch', 'bat', 'sip']);
const idleVariants = {
  owl: { phone: 'track' }, dog: { preen: 'sniff', phone: 'chew' },
  octopus: { preen: 'explore', watch: 'beat' }, bear: { preen: 'scratch' },
  panda: { preen: 'bamboo' },
  penguin: { preen: 'bellySlide' },
};
const mossLeisureActions = new Set(['game', 'track', 'chew', 'phone', 'beat']);
const mossWorkActions = new Set(['typing', 'search', 'edit', 'test']);
const mossPastimes = new Set(['game', 'phone']);
const mossGroomingActions = new Set(['preen', 'sniff', 'explore', 'scratch', 'bamboo', 'bellySlide']);
const mossPreviews = { owl: ['track', 6200], dog: ['sniff', 2200], octopus: ['explore', 2200], rabbit: ['binky', 4000],
  tiger: ['pounce', 4000], mouse: ['peek', 4000], lion: ['maneSwish', 4000], panda: ['bamboo', 2800], penguin: ['bellySlide', 2600] };
const owlPreviews = { gust: 2600, silentSwoop: 2800, track: 6200 };
const bramblePreviews = { scratch: 3600, groundbeat: 2800 };
const pandaPreviews = { bambooStrike: 2400, rollingThunder: 2200, ironPaw: 2000, bamboo: 2800 };
const penguinPreviews = { bellySlide: 2600, frostFlurry: 2600, flipperParry: 2400 };
const pandaDrills = { 'bamboo-strike': 'bambooStrike', 'rolling-thunder': 'rollingThunder', 'iron-paw': 'ironPaw' };
const timingDrillActions = { bear: 'groundbeat', dog: 'trailRush', lion: 'maneSwish', mouse: 'hotfix', octopus: 'beatSweep', rabbit: 'binky', tiger: 'pounce' };
const timingDrillDuration = 980;
const highfiveSpecies = new Set(['dog', 'rabbit', 'lion', 'tiger', 'mouse']);
const keepsakeSipDuration = 2130;
const liftReactionDuration = 2950;
const mossSmileGaps = [34000, 47000, 39000, 52000];
const mossUpright = new Set(['rest', 'glance', 'look']);

function mossEase(time, from, to) {
  const amount = Math.max(0, Math.min(1, (time - from) / (to - from)));
  return amount ** 3 * (10 + amount * (-15 + 6 * amount));
}

function mossPulse(time, from, peak, release, to) {
  return mossEase(time, from, peak) * (1 - mossEase(time, release, to));
}

function mossIdleAt(elapsed) {
  const timing = MOSS_TIMING;
  const time = elapsed % timing.cycle;
  const blink = Math.max(mossPulse(time, 690, 790, 840, 1000), mossPulse(time, 4070, 4340, 4390, 4760));
  const asleep = mossPulse(time, 5450, 6230, 10240, 11020);
  const scene = time >= timing.untuck && time < timing.untuckEnd ? 'wake' :
    time >= timing.sleep && time < timing.untuck ? 'sleep' : time >= timing.tuck && time < timing.sleep ? 'tuck' :
    time >= timing.turn && time < timing.turnEnd ? 'look' : time >= timing.glance && time < timing.turn ? 'glance' : 'rest';
  return { scene, pose: {
    turn: mossPulse(time, timing.turn, timing.turnHold, 3040, timing.turnEnd),
    glance: mossPulse(time, timing.glance, 1600, 3240, 3880),
    blink: 1 - (1 - blink) * (1 - asleep),
    fluff: mossPulse(time, 4470, 4880, 4920, 5380),
    tuck: mossPulse(time, timing.tuck, timing.sleep, timing.untuck, timing.untuckEnd),
  } };
}

function mossActivityAt(clip, phase, options) {
  if (clip === 'wait') return { action: 'wait', phase, intensity: 1 };
  if (options.reducedMotion || options.speaking) return mossRestingActivity;
  if (clip === 'tap') return { action: 'tap', phase, intensity: 1 };
  if (clip === 'wash') return { action: 'preen', phase, intensity: mossPulse(phase, 0, .14, .82, 1) };
  if (clip === 'curl') return { action: 'sleep', phase, intensity: mossEase(phase, 0, 1) };
  if (clip === 'sleep') return { action: 'sleep', phase, intensity: 1 };
  if (clip === 'wake') return { action: 'sleep', phase, intensity: 1 - mossEase(phase, 0, 1) };
  const expression = options.expression;
  const action = mossActivityNames[expression.action];
  if (action) return { action, phase: expression.phase, intensity: expression.intensity };
  return mossRestingActivity;
}

export function createMossMotion({ createMotion, draw, now, species = 'owl', ...scheduler }) {
  const owl = species === 'owl';
  const octopus = species === 'octopus';
  const bear = species === 'bear';
  const panda = species === 'panda';
  const penguin = species === 'penguin';
  const rabbit = species === 'rabbit';
  const signature = signatureSpecies.has(species) ? mossPreviews[species] : null;
  const facesViewerAtWork = octopus || !!signature;
  let visible = false, reducedMotion = false, scene = 'rest', view = 'head';
  let greetingDecided = false, helloAt = null;
  let ambientAt = 0, startAt = 0, wakingFrom = null;
  let idleActions = false;
  let activePreview = null, previewCompleted = false, previewBlocked = false, reportsActivity = false, drawnPastime = false;
  let interactiveRaf = null;
  let nextSmileAt = null, smileAt = null, smileCount = 0;
  let lastPose = null, drawnFrames = 0, destroyed = false;

  function sample(at) {
    const baseScene = scene === 'idle' ? 'rest' : scene;
    if (reducedMotion) return { scene: baseScene, pose: mossStill };
    const breath = Math.sin((at - ambientAt) * (Math.PI * 2 / MOSS_TIMING.breath));
    if (wakingFrom && at < startAt) {
      const remaining = 1 - mossEase(at, startAt - MOSS_TIMING.wake, startAt);
      return { scene: 'wake', pose: {
        turn: wakingFrom.turn * remaining, glance: wakingFrom.glance * remaining,
        blink: wakingFrom.blink * remaining, fluff: wakingFrom.fluff * remaining,
        tuck: wakingFrom.tuck * remaining, joy: wakingFrom.joy * remaining, breath,
      } };
    }
    if (helloAt !== null && at < helloAt + MOSS_TIMING.hello) {
      const joy = mossPulse(at - helloAt, 0, MOSS_TIMING.helloPeak, 1320, MOSS_TIMING.hello);
      return { scene: 'hello', progress: (at - helloAt) / MOSS_TIMING.hello, pose: { ...mossStill, joy, breath } };
    }
    const elapsed = Math.max(0, at - (helloAt === null ? startAt : helloAt + MOSS_TIMING.hello));
    if (scene === 'idle' && owl) {
      const idle = mossIdleAt(elapsed);
      return { scene: idle.scene, pose: { ...idle.pose, breath, joy: 0 } };
    }
    const blink = scene === 'speaking' ? 0 : mossPulse(elapsed % 4850, 690, 790, 840, 1000);
    if (rabbit && baseScene === 'rest') {
      const { turn, glance } = mossIdleAt(elapsed).pose;
      const time = elapsed % MOSS_TIMING.cycle;
      const ear = mossPulse(time, 2600, 2800, 2860, 3180);
      const sniff = mossPulse(time, 4680, 4780, 4810, 4890) + mossPulse(time, 4990, 5100, 5130, 5240);
      return { scene: baseScene, pose: { ...mossStill, turn, glance, blink, breath, ear, sniff } };
    }
    if (scene === 'idle' && octopus) {
      const { turn, glance } = mossIdleAt(elapsed).pose;
      return { scene: baseScene, pose: { ...mossStill, turn, glance: .42 * glance, blink, breath } };
    }
    return { scene: baseScene, pose: { ...mossStill, blink, breath } };
  }

  function orient(at, previous) {
    helloAt = null;
    wakingFrom = previous && (previous.turn || previous.glance || previous.blink || previous.fluff || previous.tuck || previous.joy) ? previous : null;
    startAt = at + (wakingFrom ? MOSS_TIMING.wake : 0);
  }

  function idleSmile(at, scene, action) {
    if (!idleActions || reducedMotion) {
      nextSmileAt = smileAt = null;
      return 0;
    }
    nextSmileAt ??= at + MOSS_TIMING.smileAfter;
    if (action !== 'none' || !mossUpright.has(scene)) {
      smileAt = null;
      return 0;
    }
    if (at >= nextSmileAt && mossUpright.has(sample(at + MOSS_TIMING.smile).scene)) {
      smileAt = at;
      nextSmileAt = at + mossSmileGaps[smileCount++ % mossSmileGaps.length];
    }
    return smileAt === null ? 0 : .82 * mossPulse(at - smileAt, 0, 420, 1040, MOSS_TIMING.smile);
  }

  function activityAt(clip, phase, options) {
    const activity = mossActivityAt(clip, phase, options);
    if (signature && unsupportedSignatureActions.has(activity.action)) return mossRestingActivity;
    if (signature && activity.action === 'preen') return { ...activity, action: signature[0] };
    if ((octopus || signature) && activity.action === 'game' && options.expression.gameProgress) {
      return { ...activity, gameProgress: options.expression.gameProgress };
    }
    const action = idleVariants[species]?.[activity.action];
    if (!action) return activity;
    return { ...activity, action, phase: action === 'track' ? options.expression.idleProgress ?? activity.phase : activity.phase };
  }

  function drawActivity(clip, phase, options) {
    const at = now();
    const current = sample(at);
    let { pose } = current;
    let activity = activityAt(clip, phase, options);
    let visibleScene = options.waitingLeisure ? 'rest' : current.scene;
    const resting = current.scene === 'wake' || current.scene === 'tuck' || current.scene === 'sleep';
    const personality = resting ? null : options.personality ?? (current.scene === 'hello' &&
      companionGesture(species, 'greeting', current.progress * MOSS_TIMING.hello));
    const isGreeting = personality?.cue === 'greeting';
    const isPet = personality?.cue === 'pet';
    if (!idleActions && !options.waitingLeisure && mossLeisureActions.has(activity.action)) activity = mossRestingActivity;
    const previous = options.blendFrom?.pose;
    if (activity.action === 'none' && mossGroomingActions.has(previous?.action) && !options.speaking) {
      activity = { ...previous, intensity: previous.intensity * (options.blendFrom.pawWeight ?? options.blendFrom.weight) };
    }
    if (isGreeting || isPet) {
      visibleScene = 'hello';
      pose = { ...mossStill, breath: pose.breath };
      activity = mossRestingActivity;
    }
    if (octopus && !isPet && (isGreeting || current.scene === 'hello')) {
      activity = { action: 'beat', phase: personality?.progress ?? current.progress, intensity: 1 };
    }
    if (activity.action === 'sleep') {
      pose = { ...mossStill, breath: pose.breath, tuck: activity.intensity, blink: activity.intensity };
      visibleScene = clip;
    } else if (activity.intensity > 0) {
      const ambient = current.scene === 'wake' && (activity.action === 'tap' || activity.action === 'wait') ? 1 : 1 - activity.intensity;
      const keepBlink = facesViewerAtWork && current.scene === 'work' || signature && activity.action === 'game';
      const blink = keepBlink ? pose.blink : pose.blink * ambient;
      pose = { ...pose, turn: pose.turn * ambient, glance: pose.glance * ambient, fluff: pose.fluff * ambient,
        tuck: pose.tuck * ambient, blink };
      if (activity.action === 'tap' || activity.action === 'wait' && current.scene !== 'wake' || clip === 'wash') visibleScene = activity.action;
      if (visibleScene === 'rest' && (activity.action === 'beat' || options.waitingLeisure ||
        signature && activity.action === 'game')) visibleScene = activity.action;
    }
    lastPose = pose;
    let workFrom;
    if (!reducedMotion && !options.speaking && !isGreeting && !isPet && scene !== 'work') {
      // Draw the outgoing workstation while keeping the current scene and question clock.
      if (mossWorkActions.has(previous?.action) && previous.intensity > 0) {
        workFrom = { ...previous, intensity: previous.intensity * options.blendFrom.weight };
      } else if (clip === 'work' && mossWorkActions.has(activity.action)) {
        workFrom = activity;
      }
    }
    const carry = octopus ? null : workFrom?.personality;
    const expression = carry ? {
      ...personality,
      tilt: (personality?.tilt ?? 0) + carry.tilt * options.blendFrom.weight,
      nod: (personality?.nod ?? 0) + carry.nod * options.blendFrom.weight,
      look: (personality?.look ?? 0) + carry.look * options.blendFrom.weight,
      blink: personality?.blink ?? 0,
      joy: personality?.joy ?? 0,
    } : personality;
    if (expression) {
      pose = { ...pose, personality: expression, blink: Math.max(pose.blink, expression.blink),
        joy: Math.max(pose.joy, expression.joy) };
      if (owl || species === 'dog') pose.fluff = Math.max(pose.fluff, .47 * expression.joy);
      if (species === 'dog') pose.glance = Math.max(pose.glance, expression.look);
    }
    if (owl) {
      const idleJoy = idleSmile(at, visibleScene, activity.action);
      const thoughtJoy = activity.action === 'thinking' ? (.28 + .06 * Math.sin(at / 2500)) * activity.intensity : 0;
      if (idleJoy || thoughtJoy) pose = { ...pose, joy: Math.max(pose.joy, idleJoy, thoughtJoy) };
    }
    drawnFrames++;
    const naturalSignature = signature && activity.action === signature[0];
    const previewBase = naturalSignature || activePreview ? {
      pose: naturalSignature ? current.pose : pose,
      scene: naturalSignature ? current.scene : visibleScene,
      progress: current.progress ?? 0,
      activity: naturalSignature ? mossRestingActivity : activity,
    } : undefined;
    if (activePreview) {
      const { action, duration, startedAt, fullIntensity, interactive, variationId, keepsake } = activePreview;
      const progress = (at - startedAt) / duration;
      const effectiveReduced = interactive ? false : reducedMotion;
      if (progress < 1) {
        const intensity = fullIntensity || action === 'track' ? 1 : mossPulse(progress, 0, .14, .82, 1);
        draw({ ...mossStill, breath: pose.breath }, { view, speaking: false, scene: 'preview', progress,
          activity: { action, phase: progress, intensity, ...(variationId && { variationId }), ...(keepsake && { keepsake }) }, reducedMotion: effectiveReduced,
          ...(signature && { previewBase }) });
        drawnPastime = false;
        return 'none';
      }
      activePreview = null;
      previewCompleted = !interactive;
    }
    const headFrom = octopus && !options.speaking && previous?.intensity > 0 &&
      (workFrom || activity.action === 'tap' || activity.action === 'wait') ?
      { activity: previous, personality: previous.personality, weight: options.blendFrom.weight } : undefined;
    const drawn = draw(pose, { view, speaking: scene === 'speaking',
      scene: naturalSignature ? activity.action : visibleScene,
      progress: naturalSignature ? activity.phase : (isGreeting || isPet ? personality.progress : current.progress ?? 0),
      activity, reducedMotion, ...(workFrom && { workFrom }), ...(naturalSignature && { previewBase }), ...(headFrom && { headFrom }) });
    drawnPastime = !options.waitingLeisure && mossPastimes.has(drawn) && drawn === activity.action;
    return drawnPastime ? drawn : 'none';
  }

  const activityMotion = createMotion({ ...scheduler, now, characterId: species, frameInterval: 32, draw: drawActivity,
    samplePose(clip, phase, options) {
      const activity = activityAt(clip, phase, options);
      return options.personality ? { ...activity, personality: options.personality } : activity;
    },
    washDuration: signature?.[1] ?? (bear ? bramblePreviews.scratch : undefined),
    singleWash: !!signature, waitingGameOnly: !!signature });

  function previewUnavailable() {
    if (!visible || destroyed) return 'hidden';
    if (reducedMotion) return 'reduced';
    if (previewBlocked || scene === 'speaking' || scene === 'wait') return 'busy';
    if (reportsActivity && drawnPastime) return 'pastime';
    return '';
  }

  function clearPreview() {
    activePreview = null;
    previewCompleted = false;
    if (interactiveRaf !== null) {
      scheduler.cancelFrame?.(interactiveRaf);
      interactiveRaf = null;
    }
  }

  return {
    tapping: activityMotion.tapping,
    set(next) {
      if (destroyed) return;
      if (!next.visible) {
        visible = false;
        nextSmileAt = smileAt = null;
        clearPreview();
        drawnPastime = false;
        activityMotion.set(next);
        return;
      }
      const awaitingAnswer = next.waitingForUser ?? (typeof next.attentionKey === 'string' && next.attentionKey.length > 0);
      const nextScene = next.speaking ? 'speaking' : awaitingAnswer ? 'wait' :
        next.intent === 'work' ? 'work' : next.intent === 'idle' ? 'idle' : 'rest';
      const reset = !visible || reducedMotion !== next.reducedMotion;
      const changedScene = scene !== nextScene;
      const decideGreeting = !greetingDecided && !next.awaitingStatus;
      const greet = decideGreeting && nextScene === 'idle' && !next.reducedMotion;
      if (decideGreeting) greetingDecided = true;
      const changedView = view !== next.view;
      const wasPreviewing = !!activePreview;
      const at = now();
      if (reset) {
        ambientAt = at;
        orient(at);
      } else if (changedScene || greet) {
        // Establish direct gaze before the first work gesture.
        orient(at, facesViewerAtWork && nextScene === 'work' ? null : lastPose ?? sample(at).pose);
      }
      if (greet) helloAt = startAt;
      ({ visible, reducedMotion, view } = next);
      scene = nextScene;
      previewBlocked = next.previewBlocked === true;
      reportsActivity = next.reportsActivity === true;
      if (reset || changedView || scene === 'speaking' || scene === 'wait' ||
        (activePreview?.keepsake || activePreview?.highfive) && (previewBlocked || scene === 'work') ||
        (!activePreview?.interactive && previewUnavailable())) clearPreview();
      const repaint = reset || changedScene || greet || changedView || (wasPreviewing && activePreview === null);
      const drawn = drawnFrames;
      idleActions = next.intent === 'idle' && next.activityIdle !== false && !awaitingAnswer && !next.speaking;
      const intent = next.intent === 'idle' && !idleActions ? 'quiet' : next.intent;
      activityMotion.set({ ...next, intent });
      if (repaint && drawn === drawnFrames) activityMotion.redraw();
    },
    previewUnavailable,
    previewStatus({ includeReactions = true } = {}) {
      if (activePreview) return includeReactions || !activePreview.interactive ? 'playing' : '';
      return previewCompleted ? 'complete' : '';
    },
    previewAction() {
      return activePreview?.action;
    },
    greet() {
      if (activePreview || previewUnavailable() === 'busy') return false;
      return activityMotion.greet();
    },
    preview(selectedAction = 'scratch') {
      if (previewUnavailable()) return;
      const preview = owl && Object.hasOwn(owlPreviews, selectedAction)
        ? [selectedAction, owlPreviews[selectedAction]]
        : bear && Object.hasOwn(bramblePreviews, selectedAction)
          ? [selectedAction, bramblePreviews[selectedAction]]
          : panda && Object.hasOwn(pandaPreviews, selectedAction)
            ? [selectedAction, pandaPreviews[selectedAction]]
            : penguin && Object.hasOwn(penguinPreviews, selectedAction)
              ? [selectedAction, penguinPreviews[selectedAction]]
              : mossPreviews[species];
      if (!preview) return;
      const [action, duration] = preview;
      if (activePreview?.action === action) return;
      activePreview = { action, duration, startedAt: now(), fullIntensity: panda && action !== 'bamboo' };
      previewCompleted = false;
      activityMotion.redraw();
      return true;
    },
    playReaction(kind, variationId = '') {
      if (!visible || destroyed || scene === 'speaking' || scene === 'wait') return false;
      const keepsake = kind === 'sip' || (kind === 'lift' && variationId === 'keepsake');
      if (keepsake && (reducedMotion || previewBlocked || scene === 'work')) return false;
      if (kind === 'pet') {
        if (previewUnavailable() === 'busy' || reducedMotion) return false;
        const previous = activePreview;
        activePreview = null;
        if (activityMotion.playReaction('pet')) {
          previewCompleted = false;
          return true;
        }
        activePreview = previous;
        return false;
      }
      let spec = null;
      if (kind === 'highfive') {
        if (reducedMotion || previewBlocked || scene === 'work') return false;
        activityMotion.cancelAvatarTouchReaction();
        spec = { action: highfiveSpecies.has(species) ? 'highfive' : 'tap', duration: 1900, fullIntensity: true, highfive: true };
      } else if (kind === 'bag') {
        spec = { action: 'bag', duration: 2650, fullIntensity: true };
      } else if (kind === 'lift') {
        spec = { action: 'lift', duration: liftReactionDuration, fullIntensity: true };
      } else if (kind === 'sip') {
        spec = { action: 'sip', duration: keepsakeSipDuration, fullIntensity: false };
      } else if (kind === 'jam') {
        spec = { action: 'jam', duration: 3000, fullIntensity: true };
      } else if (kind === 'ball') {
        spec = signature
          ? { action: signature[0], duration: Math.min(2600, signature[1]), fullIntensity: false }
          : { action: 'bat', duration: 2400, fullIntensity: true };
      } else if (kind === 'snack') {
        spec = { action: 'snack', duration: 3100, fullIntensity: true };
      } else if (kind === 'drill') {
        if (owl) {
          spec = variationId === 'silent-swoop'
            ? { action: 'silentSwoop', duration: timingDrillDuration, fullIntensity: true }
            : { action: 'gust', duration: timingDrillDuration, fullIntensity: true };
        } else if (panda) {
          const action = Object.hasOwn(pandaDrills, variationId) ? pandaDrills[variationId] : 'bambooStrike';
          spec = { action, duration: timingDrillDuration, fullIntensity: true };
        } else if (penguin) {
          spec = variationId === 'frost-flurry'
            ? { action: 'frostFlurry', duration: timingDrillDuration, fullIntensity: true }
            : variationId === 'flipper-parry'
              ? { action: 'flipperParry', duration: timingDrillDuration, fullIntensity: true }
              : { action: 'bellySlide', duration: timingDrillDuration, fullIntensity: true };
        } else if (Object.hasOwn(timingDrillActions, species)) {
          spec = { action: timingDrillActions[species], duration: timingDrillDuration, fullIntensity: true };
        } else {
          spec = { action: 'tap', duration: 1600, fullIntensity: true };
        }
      }
      if (!spec) return false;
      activePreview = { ...spec, startedAt: now(), interactive: true, keepsake, ...(kind === 'drill' && { variationId }) };
      previewCompleted = false;
      const drawn = drawnFrames;
      // Move Panda out of the idle wash so its bamboo does not pop back in after a hit.
      if (panda && kind === 'drill') activityMotion.wakeIdle();
      if (drawn === drawnFrames) activityMotion.redraw();
      // Keep redrawing smoothly even if OS reduced-motion paused the ambient RAF loop.
      if (reducedMotion && typeof scheduler.requestFrame === 'function') {
        if (interactiveRaf !== null) scheduler.cancelFrame?.(interactiveRaf);
        const pump = () => {
          interactiveRaf = null;
          if (destroyed || !visible || !activePreview) return;
          activityMotion.redraw();
          if (activePreview) interactiveRaf = scheduler.requestFrame(pump);
        };
        interactiveRaf = scheduler.requestFrame(pump);
      }
      return true;
    },
    cancelKeepsakeReaction() {
      if (!activePreview?.keepsake) return false;
      clearPreview();
      activityMotion.redraw();
      return true;
    },
    cancelAvatarTouchReaction() {
      const highfive = activePreview?.highfive === true;
      if (highfive) clearPreview();
      const petting = activityMotion.cancelAvatarTouchReaction();
      if (highfive && !petting) activityMotion.redraw();
      return highfive || petting;
    },
    wakeIdle() {
      if (!visible || reducedMotion || scene !== 'idle') return;
      const at = now();
      nextSmileAt = smileAt = null;
      clearPreview();
      orient(at, lastPose ?? sample(at).pose);
      activityMotion.wakeIdle();
    },
    redraw() {
      if (visible) activityMotion.redraw();
    },
    destroy() {
      destroyed = true;
      visible = false;
      clearPreview();
      activityMotion.destroy();
    },
  };
}
