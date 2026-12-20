import { companionGesture } from './characters.mjs';

export const ILLUSTRATED_TIMING = Object.freeze({
  sit: 4800,
  washAfter: 12000,
  secondWashAfter: 196000,
  wash: 2200,
  washPauses: Object.freeze([360, 540]),
  washRelease: 440,
  curlAfter: 300000,
  curl: 1150,
  sleep: 4200,
  nap: 75000,
  wake: 1200,
  work: 4400,
  join: 140,
  workJoin: 840,
  workReturn: 560,
  speechJoin: 220,
  attentionJoin: 420,
  tap: 2160,
  wait: 5600,
  waitLeisureAfter: 20000,
  waitLeisureCycle: 110000,
  waitGameAfter: 18000,
  waitGameDuration: 12000,
  waitPhoneAfter: 53000,
  alert: 220,
  focus: 900,
  gestureJoin: 360,
  gestureRelease: 260,
  toolHold: 2100,
  toolTailFlick: 540,
  firstWatchAfter: 22000,
  firstBatAfter: 48000,
  secondWatchAfter: 137000,
  secondBatAfter: 168000,
  felineBeatDuration: 3800,
  pastimeAfter: 84000,
  pastimeInterval: 70000,
  pastimeDuration: 45000,
  phoneDuration: 6200,
  sleepyAfter: 180000,
  sipAfter: 41500,
  sipInterval: 48000,
  sipDuration: 2450,
  sipReaction: 2130,
  liftReaction: 2950,
});

const loops = new Set(['sit', 'sleep', 'work', 'wait']);
const workActivities = new Set(['thinking', 'working', 'writing']);
const toolActions = new Set(['search', 'edit', 'test']);
const pastimes = ['game', 'phone'];
const felineBeats = new Set(['watch', 'bat']);
const playReactions = new Set(['bag', 'lift', 'jam', 'snack', 'sip']);
const oneShotActions = new Set([...felineBeats, ...playReactions]);
const idleBeats = [
  ['watch', ILLUSTRATED_TIMING.firstWatchAfter, ILLUSTRATED_TIMING.felineBeatDuration],
  ['bat', ILLUSTRATED_TIMING.firstBatAfter, ILLUSTRATED_TIMING.felineBeatDuration],
  ['game', ILLUSTRATED_TIMING.pastimeAfter, ILLUSTRATED_TIMING.pastimeDuration],
  ['watch', ILLUSTRATED_TIMING.secondWatchAfter, ILLUSTRATED_TIMING.felineBeatDuration],
  ['phone', ILLUSTRATED_TIMING.pastimeAfter + ILLUSTRATED_TIMING.pastimeInterval, ILLUSTRATED_TIMING.phoneDuration],
  ['bat', ILLUSTRATED_TIMING.secondBatAfter, ILLUSTRATED_TIMING.felineBeatDuration],
];
const waitingBeats = [
  ['watch', 9000, ILLUSTRATED_TIMING.felineBeatDuration],
  ['game', ILLUSTRATED_TIMING.waitGameAfter, ILLUSTRATED_TIMING.waitGameDuration],
  ['bat', 40000, ILLUSTRATED_TIMING.felineBeatDuration],
  ['phone', ILLUSTRATED_TIMING.waitPhoneAfter, ILLUSTRATED_TIMING.phoneDuration],
  ['watch', 80000, ILLUSTRATED_TIMING.felineBeatDuration],
];
const [shortWashPause, longWashPause] = ILLUSTRATED_TIMING.washPauses;
const blinkStarts = [1480, 5710, 9630, 14910, 18370];
const actionDurations = {
  think: 3200, type: 1700, search: 2050, edit: 1450, test: 1950,
  sip: ILLUSTRATED_TIMING.sipReaction, game: 1800, phone: 2120,
  bag: 2650, lift: ILLUSTRATED_TIMING.liftReaction, jam: 3000, snack: 3100,
  watch: ILLUSTRATED_TIMING.felineBeatDuration, bat: ILLUSTRATED_TIMING.felineBeatDuration,
};
const afterimageDuration = 980;
const smooth = amount => amount * amount * (3 - 2 * amount);
const illustratedEase = amount => smooth(Math.max(0, Math.min(1, amount)));
const pulse = (time, start, peak, release, end) =>
  illustratedEase((time - start) / (peak - start)) * (1 - illustratedEase((time - release) / (end - release)));

function ambientEyes(elapsed) {
  const blinkCycle = elapsed % 22130;
  const blink = Math.max(...blinkStarts.map(start =>
    pulse(blinkCycle, start, start + 75, start + 101, start + 215)));
  const glanceCycle = elapsed % 13650;
  const side = pulse(glanceCycle, 800, 1100, 2060, 2520);
  const otherSide = pulse(glanceCycle, 4850, 5180, 5960, 6350);
  const down = pulse(glanceCycle, 10040, 10430, 11200, 11690);
  const earCycle = elapsed % 11640;
  const ear = pulse(earCycle, 3100, 3210, 3240, 3480);
  return { blink, gazeX: .87 * side - .8 * otherSide + .23 * down, gazeY: .13 * side - .42 * otherSide + .67 * down, ear };
}

const illustratedRest = [0, 0, 0];
const illustratedVisemes = {
  sil: illustratedRest, PP: illustratedRest,
  aa: [.98, .03, .22], E: [.47, 0, .96], I: [.32, .02, .85],
  O: [.76, .93, .02], U: [.44, .98, 0],
  SS: [.11, .01, .65], TH: [.27, 0, .40], DD: [.24, .01, .54],
  FF: [.13, .02, .46], kk: [.27, .23, .24], nn: [.23, .04, .59],
  RR: [.34, .55, .04], CH: [.38, .58, .06],
};
const illustratedClosedMouth = Object.freeze({ open: 0, round: 0, wide: 0 });

export function illustratedMouthAt(frames, index, timeMs, samples, sampleRate) {
  const previous = frames[index];
  const next = frames[index + 1];
  if (!next || timeMs < previous.timeMs || previous.viseme === 'sil' || previous.viseme === 'PP') return illustratedClosedMouth;

  const first = Math.max(0, Math.floor((timeMs - 14) * sampleRate / 1000));
  const last = Math.min(samples.length, Math.ceil((timeMs + 18) * sampleRate / 1000));
  if (last <= first) return illustratedClosedMouth;
  let power = 0;
  for (let i = first; i < last; i++) power += samples[i] * samples[i];
  const level = Math.sqrt(power / (last - first));
  if (level <= .0022) return illustratedClosedMouth;

  const gap = next.timeMs - previous.timeMs;
  const preceding = frames[index - 1];
  const previousTail = Math.min(34, gap * .5);
  const settling = preceding && timeMs - previous.timeMs < previousTail;
  const from = illustratedVisemes[settling ? preceding.viseme : previous.viseme];
  const to = illustratedVisemes[settling ? previous.viseme : next.viseme];
  const anchor = settling ? previous.timeMs : next.timeMs;
  const lead = Math.min(44, (settling ? previous.timeMs - preceding.timeMs : gap) * .5);
  const following = frames[index + 2];
  const tail = settling ? previousTail : Math.min(34, following ? (following.timeMs - next.timeMs) * .5 : 34);
  const transition = illustratedEase((timeMs - anchor + lead) / (lead + tail));
  const strength = illustratedEase((level - .0022) / .016) * (.76 + .24 * illustratedEase(level / .14));
  return {
    open: (from[0] + (to[0] - from[0]) * transition) * strength,
    round: (from[1] + (to[1] - from[1]) * transition) * strength,
    wide: (from[2] + (to[2] - from[2]) * transition) * strength,
  };
}

export function createIllustratedMotion({ draw, samplePose, sampleSpeech, now, requestFrame, cancelFrame, onSceneChange, onSceneFrame,
  frameInterval = 0, washDuration = ILLUSTRATED_TIMING.wash, singleWash = false, waitingGameOnly = false, characterId = 'cat' }) {
  const timing = { ...ILLUSTRATED_TIMING, wash: washDuration };
  const washOffsets = singleWash ? [0] : [0, timing.wash + shortWashPause, 2 * timing.wash + shortWashPause + longWashPause];
  const washStrokes = [timing.washAfter, timing.secondWashAfter].flatMap(start => washOffsets.map(offset => start + offset));
  let visible = false, reducedMotion = false, speaking = false, previewBlocked = false, intent = 'quiet', view = 'head';
  let activity = 'quiet', prop = '', toolCount = 0, heldTool = null, toolFlickAt = null;
  let clip = 'rest', startedAt = 0, idleSince = null, curled = 0, blend = null, alertUntil = null;
  let leisureWake = false;
  let playedAttention = null, waitingSince = null, waitingKey = null;
  let ambientSince = 0, focusedAt = null, workSince = null, gesture = null, drawnScene = 'none';
  let reaction = null;
  let afterimage = null;
  let characterCue = null, lastInterestAt = -Infinity;
  let pausedAt = null;
  let frame = null, lastDrawAt = null, destroyed = false;

  function play(name, at, from = null, duration = timing.join) {
    clip = name;
    startedAt = at;
    pausedAt = null;
    alertUntil = null;
    leisureWake = false;
    blend = from && duration > 0 ? { pose: from, duration } : null;
  }

  const isAttentionClip = () => clip === 'tap' || clip === 'wait';

  function releaseHighfive(at) {
    if (playedAttention !== '__interactive__') return false;
    playedAttention = null;
    join(intent === 'idle' ? 'sit' : 'rest', at);
    return true;
  }

  function idleBeatAt(at, release = 0) {
    if (!visible || reducedMotion || speaking || clip !== 'sit' || idleSince === null) return null;
    const idleTime = at - idleSince;
    if (idleTime >= timing.sleepyAfter) return null;
    return idleBeats.find(([, start, length]) => idleTime >= start && idleTime < start + length + release) ?? null;
  }

  function desiredAction(at, idleAction) {
    if (reducedMotion || speaking || isAttentionClip()) return 'none';
    if (workSince === null) return idleAction;
    if (clip !== 'work' || at < workSince + timing.focus || (blend && at < startedAt + blend.turnDuration)) return 'none';
    if (heldTool && at < heldTool.until) return heldTool.action;
    const elapsed = at - workSince - timing.sipAfter;
    if (elapsed >= 0 && elapsed % timing.sipInterval < timing.sipDuration) return 'sip';
    return prop || (activity === 'thinking' ? 'think' : 'type');
  }

  function gestureIntensity(at) {
    if (!gesture) return 0;
    const duration = gesture.target ? timing.gestureJoin : timing.gestureRelease;
    const joinAt = Math.min(at, gesture.releaseAt);
    const level = gesture.from + (gesture.target - gesture.from) * illustratedEase((joinAt - gesture.changedAt) / duration);
    return level * (1 - illustratedEase((at - joinAt) / timing.gestureRelease));
  }

  function updateGesture(at) {
    if (reaction && at >= reaction.until) {
      if (reaction.keepsake) gesture = null;
      reaction = null;
    }
    if (reaction) {
      if (!gesture || gesture.action !== reaction.action) {
        gesture = { action: reaction.action, startedAt: reaction.startedAt, from: 0, target: 1, changedAt: at, releaseAt: reaction.releaseAt };
      }
      return;
    }
    const [idleAction, start, length] = idleBeatAt(at) ?? ['none', 0, 0];
    const feline = felineBeats.has(idleAction);
    const startAt = idleSince + start;
    const releaseAt = idleAction === 'none' ? Infinity : startAt + length - (feline ? timing.gestureRelease : 0);
    const desired = desiredAction(at, at < releaseAt ? idleAction : 'none');
    const level = gestureIntensity(at);
    if (gesture && (gesture.action !== desired || at >= gesture.releaseAt + timing.gestureRelease)) {
      if (level === 0) gesture = null;
      else if (gesture.target && at < gesture.releaseAt) {
        Object.assign(gesture, { from: level, target: 0, changedAt: at, releaseAt: Infinity });
      }
    }
    if (desired === 'none') return;
    if (!gesture) gesture = { action: desired, startedAt: feline ? startAt : at, from: 0, target: 1, changedAt: at, releaseAt };
    else if (gesture.action === desired && !gesture.target) {
      Object.assign(gesture, { from: level, target: 1, changedAt: at, releaseAt });
    }
  }

  function expressionAt(at) {
    if (isAttentionClip()) {
      const blink = clip === 'wait' && !reducedMotion ? ambientEyes(at - startedAt).blink : 0;
      return { activity, action: 'none', blink };
    }
    const intensity = gestureIntensity(at);
    const action = gesture?.action ?? 'none';
    const actionElapsed = gesture ? Math.max(0, at - gesture.startedAt) : 0;
    const cycles = gesture ? actionElapsed / actionDurations[action] : 0;
    const phase = oneShotActions.has(action) ? Math.min(1, cycles) : cycles % 1;
    const interactive = reaction !== null && playReactions.has(action);
    const eyes = (!reducedMotion || interactive) && (clip === 'rest' || clip === 'sit' || clip === 'work');
    if (!eyes) return { activity, action, phase, intensity, blink: 0, gazeX: 0, gazeY: 0, ear: 0, tail: 0, tailFlick: 0 };
    const elapsed = at - ambientSince;
    const ambient = ambientEyes(elapsed);
    const focusTime = focusedAt === null ? Infinity : at - focusedAt;
    const focus = 1 - pulse(focusTime, 0, 225, timing.focus, timing.focus + 425);
    const gaze = focus * (1 - .76 * intensity);
    const toolTime = toolFlickAt === null ? Infinity : at - toolFlickAt;
    // Carry the visible tail rhythm across status changes and ease back in after grooming or waking.
    const tailWave = .58 * Math.sin(elapsed * 2 * Math.PI / 4800) + .14 * Math.sin(elapsed * 2 * Math.PI / 7600);
    const tailGain = illustratedEase((at - startedAt) / 480) * (clip === 'work' ? .51 : 1);
    const sleepyTime = clip === 'sit' && idleSince !== null ? at - idleSince - timing.sleepyAfter : -1;
    const drowsy = sleepyTime >= 0 ? pulse(sleepyTime % 12000, 0, 1450, 1850, 2800) : 0;
    // Keep the glance on a slower clock than the thinking pose. The painter also eases it with gesture intensity.
    const thinkGlance = clip === 'work' && action === 'think' && intensity > 0 && !speaking
      ? pulse(actionElapsed % 12000, 1500, 1950, 2320, 3200) : 0;
    const idleGame = action === 'game' ? idleBeatAt(at) : null;
    return {
      activity, action, phase, intensity,
      ...(reaction?.keepsake && { keepsake: true }),
      ...(idleGame?.[0] === 'game' ? { gameProgress: { elapsed: at - idleSince - idleGame[1], duration: idleGame[2] } } : {}),
      ...(action === 'phone' ? { idleProgress: Math.min(1, actionElapsed / timing.phoneDuration) } : {}),
      ...(drowsy > 0 ? { drowsy } : {}),
      ...(thinkGlance > 0 ? { thinkGlance } : {}),
      blink: ambient.blink,
      gazeX: ambient.gazeX * gaze,
      gazeY: ambient.gazeY * gaze,
      ear: Math.max(ambient.ear, pulse(toolTime, 30, 135, 171, 390)),
      tail: tailGain ? tailWave * tailGain : 0,
      tailFlick: pulse(toolTime, 55, 180, 215, timing.toolTailFlick),
    };
  }

  function characterAt(at, { action, intensity }) {
    if (reducedMotion || speaking || reaction || afterimage || !['rest', 'sit', 'work'].includes(clip)) return null;
    if (characterCue) {
      const { cue, start } = characterCue;
      const pose = companionGesture(characterId, cue, at - start);
      if (pose) return { ...pose, cue };
    }
    if (workSince !== null && clip === 'work') {
      return companionGesture(characterId, 'work', at - workSince - timing.focus);
    }
    if (clip === 'sit' && idleSince !== null && (action === 'none' || intensity === 0)) {
      const elapsed = at - idleSince;
      if (elapsed < timing.sleepyAfter) return companionGesture(characterId, 'interest', (elapsed % 27000) - 8250);
    }
    return null;
  }

  function sample(at) {
    const clipAt = pausedAt ?? at;
    const elapsed = Math.max(0, clipAt - startedAt);
    const heldCurl = clip === 'curl' && pausedAt !== null;
    const scene = clip === 'rest' ? 'sit' : clip === 'uncurl' ? 'curl' : clip;
    let progress = 0;
    if (!reducedMotion || heldCurl) {
      if (clip === 'uncurl') progress = Math.max(0, curled - elapsed / timing.curl);
      else if (loops.has(scene)) progress = (elapsed % timing[scene]) / timing[scene];
      else progress = Math.min(1, elapsed / timing[clip]);
    }
    const interactivePlay = reaction !== null && playReactions.has(reaction.action);
    const options = { view, reducedMotion: interactivePlay ? false : reducedMotion, expression: expressionAt(at) };
    const personality = characterAt(at, options.expression);
    if (personality) options.personality = personality;
    if (afterimage && at < afterimage.startedAt + afterimageDuration) {
      options.afterimage = { variationId: afterimage.variationId, phase: (at - afterimage.startedAt) / afterimageDuration };
    }
    if (leisureWake && clip === 'wake') options.leisureWake = true;
    if (speaking) options.speaking = true;
    if (heldCurl) {
      const heldFor = reducedMotion ? 0 : Math.max(0, at - Math.max(pausedAt, ambientSince));
      options.heldCurl = {
        breath: (1 - Math.cos(heldFor * 2 * Math.PI / timing.sleep)) / 2,
        blink: ambientEyes(heldFor).blink,
        weight: illustratedEase(heldFor / 300),
      };
    }
    const blendElapsed = Math.max(0, clipAt - (blend?.startedAt ?? startedAt));
    if (!reducedMotion && blend && blendElapsed < blend.duration) {
      const delay = blend.stagedTurn ? 20 : 0;
      const turnDuration = blend.turnDuration ?? blend.duration;
      options.blendFrom = { pose: blend.pose, weight: 1 - illustratedEase((blendElapsed - delay) / (turnDuration - delay)) };
      if (blend.stagedPaw) {
        options.blendFrom.pawWeight = 1 - illustratedEase((blendElapsed - 115) / (740 - 115));
        options.blendFrom.lickWeight = 1 - illustratedEase(blendElapsed / 160);
      }
    }
    return { scene, progress, options };
  }

  function snapshot(at) {
    const { scene, progress, options } = sample(at);
    return samplePose(scene, progress, options);
  }

  function join(name, at, speech = false) {
    const loweringPaw = clip === 'wash' || (blend?.loweringPaw && at < startedAt + blend.duration);
    const enteringWork = name === 'work';
    const duration = enteringWork ? (speech ? Math.max(timing.speechJoin, loweringPaw ? 740 : 0) : timing.workJoin)
      : clip === 'work' ? timing.workReturn : loweringPaw ? timing.washRelease : timing.join;
    play(name, at, snapshot(at), duration);
    blend.loweringPaw = loweringPaw;
    blend.stagedTurn = enteringWork && !speech;
    blend.stagedPaw = enteringWork && loweringPaw;
    blend.turnDuration = speech ? timing.speechJoin : duration;
  }

  function advance(at, allowIdleProgress = true) {
    if (reducedMotion || pausedAt !== null) return;
    if (isAttentionClip()) {
      if (clip === 'tap' && at >= startedAt + timing.tap) {
        if (playedAttention === '__interactive__') {
          playedAttention = null;
          play(intent === 'work' ? 'work' : intent === 'idle' ? 'sit' : 'rest', startedAt + timing.tap);
        } else {
          play('wait', startedAt + timing.tap);
        }
      }
      return;
    }
    if (clip === 'wake' || clip === 'uncurl') {
      const end = startedAt + (clip === 'wake' ? timing.wake : curled * timing.curl);
      if (at < end) return;
      if (leisureWake) {
        join(intent === 'idle' ? 'sit' : 'rest', end);
        if (idleSince !== null) idleSince = end;
      } else {
        if (clip === 'uncurl') join('work', end);
        else {
          // A cue just before the end of a leisure wake can still be turning toward the viewer.
          const wakeTurn = blend?.startedAt !== undefined ? blend : null;
          play('work', end);
          blend = wakeTurn;
        }
        // A brief turn can finish while Kiki is still orienting to it.
        alertUntil = end + (blend?.turnDuration ?? 0) + timing.alert;
      }
    }
    if (clip === 'work' && intent !== 'work' && !speaking && (alertUntil === null || at >= alertUntil)) {
      join(intent === 'idle' ? 'sit' : 'rest', alertUntil ?? at);
    }
    if (clip === 'wash' && at >= startedAt + timing.wash) play('sit', startedAt + timing.wash);
    if (allowIdleProgress && !reaction?.keepsake && idleSince !== null && clip === 'sit') {
      const curlAt = idleSince + timing.curlAfter;
      if (at >= curlAt) join('curl', curlAt);
      else {
        // Resume inside the current stroke after a dropped frame. Expired strokes do not replay.
        const idleTime = at - idleSince;
        const stroke = washStrokes.find(start => idleTime >= start && idleTime < start + timing.wash);
        if (stroke !== undefined && startedAt <= idleSince + stroke) join('wash', idleSince + stroke);
      }
    }
    if (clip === 'curl' && at - startedAt >= timing.curl) play('sleep', startedAt + timing.curl);
    if (allowIdleProgress && clip === 'sleep' && idleSince !== null && at >= Math.max(startedAt, idleSince) + timing.nap) {
      // Start the visible wake at this frame, including after a dropped-frame gap.
      join('wake', at);
      leisureWake = true;
    }
  }

  function cancel() {
    if (frame !== null) cancelFrame(frame);
    frame = null;
  }

  function sceneChanged(scene) {
    if (drawnScene === scene) return;
    drawnScene = scene;
    onSceneChange?.(scene);
  }

  function waitingDisplay(at, presentation) {
    if (clip !== 'wait' || waitingSince === null || reducedMotion) return presentation;
    // Keep the verified wait and its question identity while drawing a private animation.
    const time = at - Math.max(startedAt, waitingSince) - timing.waitLeisureAfter;
    if (time < 0) return presentation;
    const elapsed = time % timing.waitLeisureCycle;
    const stroke = waitingGameOnly ? undefined : washOffsets.find(start => elapsed >= start && elapsed < start + timing.wash);
    const beat = stroke === undefined ? waitingBeats.find(([action, start, length]) =>
      (!waitingGameOnly || action === 'game') && elapsed >= start && elapsed < start + length) : null;
    if (!beat && stroke === undefined) return presentation;
    const [action, start, length] = beat ?? [null, stroke, timing.wash];
    const offset = elapsed - start;
    const intensity = pulse(offset, 0, timing.gestureJoin, length - timing.gestureRelease, length);
    const options = { ...presentation.options, waitingLeisure: true };
    if (intensity < 1) {
      const { scene, progress, options: base } = presentation;
      options.blendFrom = { pose: samplePose(scene, progress, base), weight: 1 - intensity };
    }
    if (!action) return { scene: 'wash', progress: offset / length, options };
    const cycles = offset / actionDurations[action];
    options.expression = {
      ...options.expression, action, phase: oneShotActions.has(action) ? Math.min(1, cycles) : cycles % 1,
      intensity,
      ...(action === 'game' ? { gameProgress: { elapsed: offset, duration: length } } : {}),
      ...(action === 'phone' ? { idleProgress: offset / length } : {}),
    };
    return { scene: 'sit', progress: elapsed % timing.sit / timing.sit, options };
  }

  function render(at, force = false) {
    const delta = lastDrawAt === null ? 0 : Math.max(0, at - lastDrawAt);
    lastDrawAt = at;
    if (force || !reducedMotion) {
      if (afterimage && at >= afterimage.startedAt + afterimageDuration) afterimage = null;
      updateGesture(at);
      const { scene, progress, options } = waitingDisplay(at, sample(at));
      const drawn = draw(scene, progress, options, delta);
      const drawnPastime = !options.waitingLeisure && pastimes.includes(drawn) &&
        drawn === idleBeatAt(at, timing.gestureRelease)?.[0] && drawn === options.expression.action;
      sceneChanged(drawnPastime ? drawn : 'none');
      if (drawnPastime) onSceneFrame?.(drawn);
    }
    if (speaking) sampleSpeech?.(delta);
  }

  function schedule() {
    const moving = !reducedMotion;
    if (!visible || (!moving && !speaking)) {
      cancel();
      return;
    }
    if (frame !== null) return;
    const scheduled = requestFrame(() => {
      if (frame !== scheduled) return;
      frame = null;
      if (!visible || destroyed) return;
      const nextAt = now();
      advance(nextAt);
      if (lastDrawAt === null || nextAt > lastDrawAt && nextAt - lastDrawAt >= frameInterval) render(nextAt);
      else if (speaking && nextAt > lastDrawAt) sampleSpeech?.(nextAt - lastDrawAt);
      schedule();
    });
    frame = scheduled;
  }

  function changeIntent(next, at, idleInteraction = false) {
    let heldPose = null;
    if (pausedAt !== null) {
      heldPose = snapshot(at);
      startedAt += at - pausedAt;
      pausedAt = null;
    }
    if (next === 'work' || idleInteraction) {
      if (leisureWake && next === 'work') {
        if (clip === 'wake') {
          blend = { pose: snapshot(at), startedAt: at, duration: timing.join };
        }
        leisureWake = false;
      } else if (clip === 'sleep') {
        join('wake', at);
        leisureWake = idleInteraction;
      } else if (clip === 'curl') {
        const blending = blend && at < (blend.startedAt ?? startedAt) + blend.duration;
        const from = heldPose ?? (blending ? snapshot(at) : null);
        curled = Math.max(0, (at - startedAt) / timing.curl);
        if (curled > 0) {
          play('uncurl', at, from, Math.min(timing.join, curled * timing.curl));
          leisureWake = idleInteraction;
        } else join(idleInteraction ? (next === 'idle' ? 'sit' : 'rest') : 'work', at);
      } else if (!['wake', 'uncurl', 'work'].includes(clip)) join('work', at);
    } else if (clip === 'work') {
      if (alertUntil === null || at >= alertUntil) join(next === 'idle' ? 'sit' : 'rest', at);
    } else if (next === 'idle' && clip === 'rest') {
      join('sit', at);
    } else if (next === 'idle' && heldPose) {
      const remaining = startedAt + timing.curl - at;
      blend = { pose: heldPose, startedAt: at, duration: Math.min(timing.join, remaining) };
    } else if (next === 'quiet') {
      // Hold the curl position until verified idle resumes. Sleeping has only a breathing loop.
      if (clip === 'curl') pausedAt = at;
      else if (clip === 'sit' || clip === 'wash') join('rest', at);
    }
  }

  function playCharacterCue(cue) {
    const canReplaceHighfive = cue === 'pet' && playedAttention === '__interactive__';
    if (!visible || destroyed || speaking || reducedMotion || intent === 'work' ||
      isAttentionClip() && !canReplaceHighfive || cue === 'pet' && previewBlocked) return false;
    if (reaction || afterimage) return false;
    const at = now();
    if (canReplaceHighfive) releaseHighfive(at);
    // Let the wake clip finish before the greeting or the head pat begins.
    if (clip === 'sleep' || clip === 'curl') {
      changeIntent(intent, at, true);
    } else if (clip === 'wash') {
      join(intent === 'idle' ? 'sit' : 'rest', at);
    }
    const wakeDelay = clip === 'wake' ? timing.wake : clip === 'uncurl' ? curled * timing.curl : 0;
    characterCue = { cue, start: Math.max(at, startedAt + wakeDelay) };
    if (idleSince !== null) idleSince = at;
    render(at, true);
    schedule();
    return true;
  }

  return {
    tapping(key) {
      return visible && !destroyed && clip === 'tap' && key === playedAttention && now() < startedAt + timing.tap;
    },
    set(next) {
      if (destroyed) return;
      if (!next.visible) {
        visible = false;
        afterimage = null;
        if (reaction) reaction = gesture = null;
        characterCue = null;
        if (playedAttention === '__interactive__') playedAttention = null;
        idleSince = null;
        waitingSince = waitingKey = null;
        lastDrawAt = null;
        cancel();
        sceneChanged('none');
        return;
      }
      const nextActivity = next.intent === 'work' ? (workActivities.has(next.activity) ? next.activity : 'working') : next.intent;
      const nextProp = nextActivity === 'working' && toolActions.has(next.prop) ? next.prop : '';
      const nextToolCount = Number.isSafeInteger(next.toolCount) && next.toolCount > 0 ? next.toolCount : 0;
      const attentionKey = typeof next.attentionKey === 'string' && next.attentionKey ? next.attentionKey : null;
      const wantsAttention = (next.waitingForUser ?? (attentionKey !== null)) && !next.speaking;
      const waitingLeisure = wantsAttention && attentionKey !== null && next.waitingMoves === true && !next.reducedMotion;
      const waitingChanged = waitingLeisure !== (waitingSince !== null) || (waitingLeisure && waitingKey !== attentionKey);
      const startsTap = wantsAttention && attentionKey !== null && attentionKey !== playedAttention && !next.attentionSeen;
      const replacesTap = clip === 'tap' && attentionKey !== null && attentionKey !== playedAttention;
      const releasesAttention = isAttentionClip() && !wantsAttention && playedAttention !== '__interactive__';
      const completedTurn = visible && next.completedTurn && !reducedMotion && !next.reducedMotion;
      const finishedWork = intent === 'work' && next.intent !== 'work' && next.finishing;
      const reset = !visible || reducedMotion !== next.reducedMotion;
      const enteredWork = next.intent === 'work' && (reset || intent !== 'work' || releasesAttention);
      const startedSpeaking = next.speaking && (reset || !speaking);
      previewBlocked = next.previewBlocked === true || next.intent === 'work';
      const interruptsKeepsake = reaction?.keepsake && (previewBlocked || next.reducedMotion);
      const interruptsTouch = (playedAttention === '__interactive__' || characterCue?.cue === 'pet') &&
        (previewBlocked || next.reducedMotion || wantsAttention || next.speaking);
      const observedTool = !reset && nextActivity === 'working' && (nextToolCount > toolCount || nextProp && nextProp !== prop);
      const changed = reset || interruptsKeepsake || interruptsTouch || startsTap || replacesTap || waitingChanged || (wantsAttention !== isAttentionClip() && playedAttention !== '__interactive__') ||
        intent !== next.intent || view !== next.view || speaking !== next.speaking || completedTurn ||
        activity !== nextActivity || prop !== nextProp || toolCount !== nextToolCount;
      if (!changed) return;
      const at = now();
      if (interruptsTouch) {
        if (characterCue?.cue === 'pet') characterCue = null;
        releaseHighfive(at);
      }
      if (next.reducedMotion || wantsAttention || next.speaking) afterimage = null;
      if (reaction && (interruptsKeepsake || wantsAttention || next.speaking || next.reducedMotion && !reducedMotion)) reaction = gesture = null;
      if (waitingChanged) {
        waitingSince = waitingLeisure ? at : null;
        waitingKey = waitingLeisure ? attentionKey : null;
      }
      if (visible) advance(at, !wantsAttention && next.intent === 'idle' && !next.speaking && !next.reducedMotion && !completedTurn);
      if (wantsAttention) {
        if (startsTap) playedAttention = attentionKey;
        if (startsTap || replacesTap || reset || !isAttentionClip()) {
          const from = !reset && visible ? snapshot(at) : null;
          play(startsTap && !next.reducedMotion ? 'tap' : 'wait', at, from, timing.attentionJoin);
          gesture = null;
          toolFlickAt = null;
        }
      } else if (releasesAttention) {
        const from = !reset && visible ? snapshot(at) : null;
        const scene = next.speaking || next.intent === 'work' ? 'work' : next.intent === 'idle' ? 'sit' : 'rest';
        play(scene, at, from, next.speaking ? timing.speechJoin : timing.attentionJoin);
      } else if (reset || (next.reducedMotion && (intent !== next.intent || speaking !== next.speaking))) {
        const active = next.speaking || next.intent === 'work';
        if (visible && clip === 'curl' && !active) {
          if (!next.reducedMotion && next.intent === 'idle') changeIntent('idle', at);
          else pausedAt ??= at;
        } else {
          const asleep = visible && clip === 'sleep' && !active;
          play(active ? 'work' : asleep ? 'sleep' : next.intent === 'idle' ? 'sit' : 'rest', at);
        }
      } else if (!reducedMotion) {
        if (next.speaking && !speaking && (clip !== 'work' || blend && at < startedAt + blend.turnDuration)) {
          join('work', at, true);
        } else if (!next.speaking && (next.intent !== intent || speaking || completedTurn)) {
          if (finishedWork && clip === 'work') alertUntil = Math.max(at, startedAt + (blend?.turnDuration ?? 0)) + timing.alert;
          changeIntent(completedTurn ? 'work' : next.intent, at);
          if (completedTurn && clip === 'work') alertUntil = Math.max(at, startedAt + (blend?.turnDuration ?? 0)) + timing.alert;
        }
      }
      if (reset) {
        ambientSince = at;
        focusedAt = null;
        gesture = null;
        heldTool = null;
        toolFlickAt = null;
      }
      if (enteredWork) workSince = at;
      if (enteredWork || startedSpeaking || completedTurn) focusedAt = at;
      if (reset || next.speaking || wantsAttention || next.intent === 'work' || view !== next.view) characterCue = null;
      else if (completedTurn) characterCue = { cue: 'completed', start: at };
      if (observedTool && (toolFlickAt === null || at >= toolFlickAt + timing.toolTailFlick)) toolFlickAt = at;
      if (next.intent !== 'work' || wantsAttention) {
        workSince = null;
        heldTool = null;
      } else if (nextProp && (enteredWork || prop !== nextProp || nextToolCount > toolCount)) {
        heldTool = { action: nextProp, count: nextToolCount, until: Math.max(at, workSince + timing.focus) + timing.toolHold };
      } else if (nextActivity === 'writing' || !nextToolCount || nextToolCount !== heldTool?.count) {
        // An output can move the same verified turn back to thinking before the prop settles.
        heldTool = null;
      }
      if (next.intent !== 'idle' || next.speaking || wantsAttention) idleSince = null;
      else if (idleSince === null || reset || completedTurn) idleSince = at;
      if (startedSpeaking) lastDrawAt = null;
      visible = true;
      ({ intent, view, reducedMotion, speaking } = next);
      activity = nextActivity;
      prop = nextProp;
      toolCount = nextToolCount;
      render(at, true);
      schedule();
    },
    wakeIdle() {
      if (!visible || destroyed || reducedMotion || intent === 'work' || speaking || isAttentionClip()) return;
      const at = now();
      advance(at, false);
      focusedAt = at;
      if (idleSince !== null) idleSince = at;
      if (clip === 'sleep' || clip === 'curl') changeIntent(intent, at, true);
      else if (clip === 'wash') join('sit', at);
      const currentCue = characterCue && (at <= characterCue.start || companionGesture(characterId, characterCue.cue, at - characterCue.start));
      if (at >= lastInterestAt + 4500 && !currentCue) {
        lastInterestAt = at;
        characterCue = { cue: 'interest', start: at };
      }
      render(at, true);
      schedule();
    },
    greet() {
      return playCharacterCue('greeting');
    },
    playReaction(kind, variationId) {
      if (kind === 'pet') return playCharacterCue('pet');
      if (!visible || destroyed || speaking || (isAttentionClip() && playedAttention !== '__interactive__')) return false;
      const keepsake = kind === 'sip' || (kind === 'lift' && variationId === 'keepsake');
      if (keepsake && (previewBlocked || reducedMotion)) return false;
      if (kind === 'highfive' && (previewBlocked || reducedMotion)) return false;
      const at = now();
      if (kind === 'drill') {
        if (reducedMotion) return false;
        afterimage = { variationId, startedAt: at };
        render(at, true);
        schedule();
        return true;
      }
      afterimage = null;
      if (kind === 'highfive') {
        const from = snapshot(at);
        if (characterCue?.cue === 'pet') characterCue = null;
        playedAttention = '__interactive__';
        play('tap', at, from, timing.attentionJoin);
        gesture = null;
        reaction = null;
        render(at, true);
        schedule();
        return true;
      }
      let reactionAt = at;
      if (keepsake) {
        advance(at, false);
        if (clip === 'sleep' || clip === 'curl') changeIntent(intent, at, true);
        else if (clip === 'wash') join('sit', at);
        else if (isAttentionClip()) {
          playedAttention = null;
          join(intent === 'idle' ? 'sit' : 'rest', at);
        }
        const wakeDelay = clip === 'wake' ? timing.wake : clip === 'uncurl' ? curled * timing.curl : 0;
        reactionAt = Math.max(at, startedAt + wakeDelay);
        if (idleSince !== null) idleSince = at;
      }
      const action = playReactions.has(kind) ? kind : 'bat';
      const dur = actionDurations[action] ?? 2600;
      const release = playReactions.has(action) ? dur : dur - timing.gestureRelease;
      reaction = { action, keepsake, startedAt: reactionAt, releaseAt: reactionAt + release, until: reactionAt + dur };
      gesture = { action, startedAt: reactionAt, from: playReactions.has(action) ? 1 : 0, target: 1, changedAt: reactionAt, releaseAt: reaction.releaseAt };
      render(at, true);
      schedule();
      return true;
    },
    cancelKeepsakeReaction() {
      if (!reaction?.keepsake) return false;
      reaction = gesture = null;
      if (visible && !destroyed) render(now(), true);
      return true;
    },
    cancelAvatarTouchReaction() {
      if (!visible || destroyed) return false;
      const petting = characterCue?.cue === 'pet';
      if (petting) characterCue = null;
      const at = now();
      const highfive = releaseHighfive(at);
      if (petting || highfive) render(at, true);
      return petting || highfive;
    },
    redraw() {
      if (visible && !destroyed) render(now(), true);
    },
    destroy() {
      destroyed = true;
      visible = false;
      cancel();
      sceneChanged('none');
    },
  };
}
