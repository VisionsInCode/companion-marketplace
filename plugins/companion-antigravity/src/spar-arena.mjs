import { drawCanvasAura, getAccentPalette, getCoatStyle, normalizeWardrobe } from './wardrobe-style.mjs';

// Calibrated to the League stadium and the four 256px frames in each fighter strip.
export const SPAR_ARENA_WIDTH = 960;
export const SPAR_ARENA_HEIGHT = 540;
export const SPAR_ARENA_ANIMALS = Object.freeze([
  'bear', 'cat', 'dog', 'lion', 'mouse', 'octopus', 'owl', 'panda', 'penguin', 'rabbit', 'tiger',
]);

const WIDTH = SPAR_ARENA_WIDTH;
const HEIGHT = SPAR_ARENA_HEIGHT;
const TAU = Math.PI * 2;
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const mix = (a, b, t) => a + (b - a) * t;
const ease = t => t * t * (3 - 2 * t);
const get = (obj, key) => typeof key === 'string' && Object.hasOwn(obj, key) ? obj[key] : undefined;

const moves = {
  afterimage: ['Afterimage', 'echo', '#ffe48c', 32],
  groundbeat: ['Groundbeat', 'ripple', '#ffc87b', 0],
  gust: ['Gust', 'wind', '#d2ffb6', 24],
  'silent-swoop': ['Silent Swoop', 'wind', '#c4e7e2', 30],
  'sharp-updraft': ['Sharp Updraft', 'wind', '#e4ffc9', 46],
  'binky-vault': ['Binky Vault', 'vault', '#ffe5eb', 66],
  'high-arc': ['High Arc', 'vault', '#ffe5eb', 83],
  'counter-hop': ['Counter Hop', 'vault', '#ffbcce', 47],
  'ember-pounce': ['Ember Pounce', 'dash', '#ffad65', 44],
  hotfix: ['Hotfix', 'glitch', '#a8ffae', 20],
  'beat-sweep': ['Beat Sweep', 'sweep', '#ffa1e9', 8],
  'trail-rush': ['Trail Rush', 'dash', '#ffe6ad', 23],
  'mane-swish': ['Mane Swish', 'ripple', '#fff093', 8],
  'bamboo-strike': ['Bamboo Strike', 'sweep', '#e1ff9d', 14],
  'rolling-thunder': ['Rolling Thunder', 'dash', '#ffdc89', 31],
  'iron-paw': ['Iron Paw', 'palm', '#fff0be', 0],
  'belly-slide': ['Belly Slide', 'ice', '#97edff', 0],
  'frost-flurry': ['Frost Flurry', 'snow', '#cefbff', 19],
  'flipper-parry': ['Flipper Parry', 'palm', '#d9faff', 12],
};

const practiceReach = {
  'wide-ripple': 1.37, 'heavy-stomp': 0.76, 'long-lunge': 1.27, 'feint-pounce': 0.78,
  'safe-rollback': 1.21, 'blink-in': 0.79, 'wide-arc': 1.34, 'anchor-counter': 0.76,
  'sprint-cut': 1.36, 'press-center': 0.73, 'wide-roar': 1.31, 'tight-guard': 0.74,
};

// Echoes trail opposite the chosen footwork, in the launch-facing coordinate frame.
const afterimageEcho = {
  'dodge-sideways': [0.28, 0.82], retreat: [1, -0.18], 'spring-forward': [-1, -0.20],
};

const actionAliases = {
  'dodge-sideways': 'afterimage', retreat: 'afterimage', 'spring-forward': 'afterimage',
  stomp: 'groundbeat', dodge: 'afterimage', vault: 'binky-vault', pounce: 'ember-pounce',
  'glitch-step': 'hotfix', sweep: 'beat-sweep', rush: 'trail-rush',
};

const effectMoves = {
  'groundbeat-ripple': 'groundbeat', 'gust-sweep': 'gust', 'stealth-snatch': 'silent-swoop',
  'pounce-impact': 'ember-pounce', 'trail-catch': 'trail-rush', 'mane-wave': 'mane-swish',
  'belly-slide-hit': 'belly-slide', 'frost-chill': 'frost-flurry', 'vault-bump': 'binky-vault',
};

const defenses = {
  'decoy-hit': ['afterimage', 'slips away with Afterimage'],
  'glitch-evade': ['hotfix', 'blinks past the attack with Hotfix'],
  'vault-clear': ['binky-vault', 'vaults over the attack'],
  'anchor-resist': ['beat-sweep', 'anchors against the gust'],
};

const cueCaptions = {
  feint: 'feints', 'paws-planted': 'plants their paws', 'scarf-lift': 'lifts their scarf',
  'stealth-hush': 'goes quiet', 'ear-flick': 'flicks an ear', crouch: 'crouches to spring',
  'tail-flick': 'flicks their tail', 'mug-glint': 'steadies their mug', 'beat-tap': 'taps out a rhythm',
  'nose-drop': 'lowers their nose', 'mane-puff': 'puffs their mane', 'bamboo-ready': 'readies their staff',
  'roll-curl': 'curls to roll', 'palm-ready': 'raises a paw', 'belly-tuck': 'tucks to slide',
  'snow-scoop': 'scoops up snow', 'chest-puff': 'puffs their chest',
};

function normalizeMove(id) {
  const action = get(actionAliases, id) ?? id;
  return get(moves, action) ? action : null;
}

function assetAnimal(participant) {
  const portrait = typeof participant.portraitKey === 'string' ? participant.portraitKey.replace(/-illustrated$/, '') : null;
  return [participant.animal, portrait]
    .find(id => SPAR_ARENA_ANIMALS.includes(id)) ?? null;
}

export function prepareSparArena(spar) {
  const participants = spar.participants.map((p, index, list) => ({
    ...p, index,
    label: list.some((other, i) => i !== index && p.name.trim().toLowerCase() === other.name.trim().toLowerCase())
      ? p.name + (index === 0 ? ' (1)' : ' (2)')
      : p.name,
    asset: assetAnimal(p),
    reach: spar.offline === true ? get(practiceReach, p.variationId) ?? 1 : 1,
  }));
  const byId = new Map(participants.map(p => [p.companionId, p]));
  const states = [];
  const moments = [];
  const tps = spar.ticksPerSecond || 10;

  for (const event of spar.events.filter(ev => Number.isFinite(ev.tick)).sort((a, b) => a.tick - b.tick)) {
    const { type, tick } = event;
    if (type === 'state') {
      states.push({ tick, poses: new Map(event.poses.map(p => [p.companionId, p])) });
      continue;
    }
    const source = byId.get(event.companionId ?? event.sourceCompanionId);
    const target = byId.get(event.targetCompanionId);
    const name = source?.label ?? 'Companion';
    if (type === 'cue' && source) {
      moments.push({ tick, source, kind: 'cue', observationId: event.observationId,
        duration: tps * (event.observationId === 'tail-flick' ? 0.75 : 0.6),
        caption: name + ' ' + (get(cueCaptions, event.observationId) ?? 'readies a move') + '.' });
    }
    if (type === 'decision' && source) {
      const move = normalizeMove(event.actionId);
      if (move) moments.push({ tick, source, move, actionId: event.actionId, kind: 'signature', duration: tps * 0.78,
        caption: name + ' uses ' + moves[move][0] + '!' });
    }
    if (type !== 'effect') continue;
    const id = event.effectId;
    const defense = get(defenses, id);
    if (defense && target) {
      moments.push({ tick, source: target, target: source, move: defense[0], kind: 'guard', duration: tps * 0.64,
        caption: target.label + ' ' + defense[1] + '!' });
    } else if (id === 'ring-out' && target) {
      moments.push({ tick, source, target, kind: 'ring-out', duration: tps * 1.18,
        caption: source && source !== target
          ? name + ' sends ' + target.label + ' over the rim!'
          : target.label + ' goes over the rim!' });
    } else if (target) {
      const move = normalizeMove(get(effectMoves, id) ?? id);
      moments.push({ tick, source, target, move, kind: 'hit', duration: tps * 0.62,
        caption: source && move
          ? name + ' lands ' + moves[move][0] + '!'
          : target.label + ' reels from the impact!' });
    }
  }

  const launches = new Map();
  for (const moment of moments) {
    if (moment.kind === 'cue') continue;
    const source = moment.source ?? participants.find(p => p !== moment.target);
    if (!source) continue;
    const target = moment.target && moment.target !== source ? moment.target : participants.find(p => p !== source);
    const launch = launches.get(source);
    if (launch && (moment.kind === 'hit' || moment.kind === 'guard') && launch.move === moment.move &&
        moment.tick - launch.tick <= launch.duration) {
      moment.direction = launch.direction;
      moment.actionId = launch.actionId;
      moment.crossover = launch.crossover;
    } else {
      const pounce = moment.kind === 'signature' && moment.move === 'ember-pounce'
        ? missedPounceTravel(states, source, target, moment.tick, tps)
        : null;
      if (pounce) {
        Object.assign(moment, pounce);
        launches.set(source, moment);
        continue;
      }
      const delta = tick => target ? samplePose(states, target, tick).x - samplePose(states, source, tick).x : 0;
      const atLaunch = delta(moment.tick);
      const beforeLaunch = Math.abs(atLaunch) < 0.18 ? delta(moment.tick - 1) : atLaunch;
      moment.direction = facingFrom(beforeLaunch, source.index);
      if (target && source !== target && Math.abs(atLaunch) >= 0.18 &&
          [0.5, 1].some(part => delta(moment.tick + moment.duration * part) * moment.direction < -0.18)) {
        const sourceY = samplePose(states, source, moment.tick).y;
        const targetY = samplePose(states, target, moment.tick).y;
        moment.crossover = { frontIndex: sourceY >= targetY ? source.index : target.index };
      }
    }
    if (moment.kind === 'signature') launches.set(source, moment);
  }

  const firstPlace = Array.isArray(spar.placements) ? spar.placements.find(p => p?.placement === 1) : null;
  return {
    participants, states, moments, tps,
    assets: ['stadium', ...new Set(participants.map(p => p.asset).filter(Boolean))],
    duration: spar.durationTicks,
    winner: byId.get(spar.winnerCompanionId) ?? byId.get(firstPlace?.companionId),
  };
}

function samplePose(states, member, t) {
  let lo = 0, hi = states.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (states[mid].tick <= t) lo = mid; else hi = mid - 1;
  }
  const a = states[lo], b = states[lo + 1];
  const base = a?.poses.get(member.companionId) ?? b?.poses.get(member.companionId)
    ?? { x: member.index === 0 ? -3.4 : 3.4, y: 0, active: true };
  const next = b?.poses.get(member.companionId);
  const fraction = next && b.tick > a.tick && next.active === base.active
    ? clamp((t - a.tick) / (b.tick - a.tick), 0, 1)
    : 0;
  return { ...base, x: mix(base.x, next?.x ?? base.x, fraction), y: mix(base.y, next?.y ?? base.y, fraction) };
}

function missedPounceTravel(states, source, target, tick, tps) {
  if (!target) return null;
  const from = states.findLast(frame => frame.tick < tick && frame.poses.has(source.companionId));
  const to = states.findLast(frame => frame.tick === tick && frame.poses.has(source.companionId));
  const start = from?.poses.get(source.companionId);
  const landed = to?.poses.get(source.companionId);
  // League records a jump at execution and marks the attacker staggered on a miss.
  // An ordinary approach after the decision lacks this exact landing record.
  if (!start || landed?.poseId !== 'stagger' || start.active === false || landed.active === false ||
      (tick - from.tick > 1 && start.poseId !== 'tail-flick')) return null;
  const travel = landed.x - start.x;
  if (Math.abs(travel) < 0.18) return null;
  const direction = Math.sign(travel);
  const targetBefore = samplePose(states, target, from.tick);
  const targetAfter = samplePose(states, target, tick);
  // Require the attacker's own displacement to reach the prior target lane.
  // A rival changing sides while Ember stays put is not a pounce crossover.
  if ((targetBefore.x - start.x) * direction < -0.18 ||
      (landed.x - targetBefore.x) * direction < -0.18 ||
      (landed.x - targetAfter.x) * direction < -0.18) return null;
  return {
    direction,
    pounceFromTick: Math.max(from.tick, tick - tps * 0.75),
    crossover: {
      frontIndex: landed.y >= targetAfter.y ? source.index : target.index,
      approachSide: facingFrom((targetBefore.x - start.x) * (source.index === 0 ? 1 : -1), 0),
    },
  };
}

function facingFrom(delta, index) {
  return Math.abs(delta) < 0.18 ? (index === 0 ? 1 : -1) : Math.sign(delta);
}

function project(wx, wy) {
  const y = clamp(wy / 7, -1.28, 1.28);
  return {
    x: WIDTH * (0.500 + wx / 7 * 0.435 * (0.96 + 0.08 * y)),
    y: HEIGHT * (0.682 + 0.204 * y + 0.050 * y * y),
    scale: 0.66 + 0.48 * clamp((y + 1) / 2, 0, 1.22),
  };
}

// Pure presentation state. Time, outcomes and event IDs come from the supplied replay.
export function sampleSparArena(tick, arena, { reducedMotion = false } = {}) {
  const t = clamp(tick, 0, arena.duration);
  const seconds = t / arena.tps;
  const over = t >= arena.duration;
  const active = over ? [] : arena.moments.filter(m => t >= m.tick && t < m.tick + m.duration);
  const latest = arena.moments.findLast(m => m.tick <= t);
  const lastRingOut = arena.moments.findLast(m => m.kind === 'ring-out' && m.tick <= t);
  const poses = arena.participants.map(member => samplePose(arena.states, member, t));
  const fighters = arena.participants.map((member, index) => {
    const pose = poses[index];
    const other = poses[1 - index];
    const out = pose.active === false || lastRingOut?.target === member;
    const winner = member === arena.winner && (over || pose.poseId === 'victory' || lastRingOut && lastRingOut.target !== member);
    const hit = active.findLast(m => m.target === member && (m.kind === 'hit' || m.kind === 'ring-out'));
    const signature = active.findLast(m => m.source === member && m.kind === 'signature')
      ?? active.findLast(m => m.source === member && m.kind === 'guard');
    const cue = active.findLast(m => m.kind === 'cue' && m.source === member);
    const pounceIn = arena.moments.find(m => m.source === member && t >= m.pounceFromTick && t < m.tick);
    const pouncing = pounceIn && t > pounceIn.pounceFromTick;
    const launchPad = pounceIn
      ? 1 - ease(clamp(4 * (t - pounceIn.pounceFromTick) / (pounceIn.tick - pounceIn.pounceFromTick), 0, 1))
      : 0;
    const signatureMove = over ? null : signature?.move ?? (pouncing ? pounceIn.move : normalizeMove(pose.poseId));
    const launch = signature ?? pounceIn ?? (signatureMove && arena.moments.findLast(m =>
      m.source === member && m.kind === 'signature' && m.move === signatureMove && t >= m.tick && t < m.tick + m.duration + arena.tps * 0.45));
    const recoilFrom = hit ?? (lastRingOut?.target === member ? lastRingOut : null);
    const defeated = Boolean(over && arena.winner && !winner);
    const liveFacing = facingFrom((other?.x ?? pose.x) - pose.x, index);
    const facing = recoilFrom ? (recoilFrom.source === member ? recoilFrom.direction : -recoilFrom.direction)
      : launch?.direction ?? liveFacing;
    let { x, y, scale } = project(pose.x, pose.y);
    let frame = 0, lift = 0, sx = 1, sy = 1, rotation = 0, dx = 0;
    if (out || defeated || hit) {
      frame = 3;
      const progress = hit ? (t - hit.tick) / hit.duration : 1;
      if (hit?.kind === 'ring-out' && !reducedMotion) {
        const before = samplePose(arena.states, member, hit.tick - 1);
        const start = project(before.x, before.y);
        const slide = ease(clamp(progress * 2, 0, 1));
        x = mix(start.x, x, slide);
        y = mix(start.y, y, slide);
      }
      const recoil = hit ? Math.sin(progress * Math.PI) : 0;
      lift = recoil * (out ? 43 : 20);
      dx = -facing * recoil * (out ? 23 : 21);
      rotation = -facing * (out ? mix(0.13, 0.37, progress) : 0.20 * (1 - progress));
      sy = out ? 0.88 : 1 + 0.06 * (1 - progress);
    } else if (winner) {
      const celebration = lastRingOut ? (t - lastRingOut.tick) / arena.tps : 0;
      if (!over && celebration < 1.1) {
        lift = Math.abs(Math.sin(celebration * 5.7)) * 34 * (1 - 0.4 * celebration);
        sy = 1 + lift / 430;
      }
    } else if (signatureMove) {
      frame = 2;
      const [, style, , height] = moves[signatureMove];
      const progress = launch ? clamp((t - launch.tick) / launch.duration, 0, 1) : 0.45;
      const arc = Math.sin(progress * Math.PI);
      lift = height * arc;
      const echo = get(afterimageEcho, launch?.actionId ?? pose.poseId);
      const stride = style === 'echo' ? -(echo?.[0] ?? 1) : style === 'glitch' ? -1 : 1;
      dx = stride * facing * arc * member.reach * (style === 'dash' || style === 'ice' ? 26 : 12);
      sx = 1 + 0.13 * arc;
      sy = 1 - 0.09 * arc;
      rotation = signatureMove === 'rolling-thunder' ? facing * progress * TAU : facing * arc * 0.115;
    } else if (cue) {
      if (member.asset === 'tiger' && cue.observationId === 'tail-flick') frame = 1;
      sx = 1.12; sy = 0.88; rotation = -facing * 0.08;
    } else if (pose.poseId === 'move') {
      frame = 1;
      lift = Math.abs(Math.sin(seconds * 12 + index * 2)) * 10;
      rotation = facing * Math.sin(seconds * 12 + index * 2) * 0.045;
    } else {
      sy = 1 + Math.sin(seconds * 4 + index) * 0.025;
    }
    return {
      member, frame, facing, out, defeated, winner, cue: Boolean(cue), signature: signatureMove, reacting: Boolean(hit),
      crossover: launch?.crossover ?? hit?.crossover, launchPad,
      x: clamp(x + (reducedMotion ? 0 : dx), 89, WIDTH - 89), y: clamp(y, 286, HEIGHT - 25),
      size: scale * 193, lift: reducedMotion ? 0 : lift * scale,
      sx: reducedMotion ? 1 : sx, sy: reducedMotion ? 1 : sy, rotation: reducedMotion ? 0 : rotation,
    };
  });

  // Same-lane contacts separate along the launch side. True crossovers use depth so their x-order can change.
  const [a, b] = fighters;
  const separation = over ? 146 : 108;
  if (a && b && Math.abs(a.y - b.y) < 85 && Math.abs(a.x - b.x) < separation) {
    const inContact = !over && fighters.some(fighter => fighter.signature || fighter.reacting || fighter.crossover);
    const pass = inContact ? a.crossover ?? b.crossover : null;
    if (pass) {
      const pad = Math.max(a.launchPad, b.launchPad);
      const clearance = 44 * (1 - pad) * (1 - Math.abs(a.x - b.x) / separation) * (1 - Math.abs(a.y - b.y) / 85);
      const depthSide = pass.frontIndex === 0 ? 1 : -1;
      a.y = clamp(a.y + depthSide * clearance, 276, HEIGHT - 25);
      b.y = clamp(b.y - depthSide * clearance, 276, HEIGHT - 25);
      if (pad > 0 && (b.x - a.x) * pass.approachSide > 0) {
        const gap = separation * pad;
        const middle = clamp((a.x + b.x) / 2, 89 + gap / 2, WIDTH - 89 - gap / 2);
        if (gap > Math.abs(b.x - a.x)) {
          a.x = middle - pass.approachSide * gap / 2;
          b.x = middle + pass.approachSide * gap / 2;
        }
      }
    } else {
      const side = inContact ? a.facing : facingFrom(b.x - a.x, 0);
      const middle = clamp((a.x + b.x) / 2, 89 + separation / 2, WIDTH - 89 - separation / 2);
      a.x = middle - side * separation / 2;
      b.x = middle + side * separation / 2;
    }
  }

  const caption = over
    ? arena.winner ? arena.winner.label + ' wins the spar!' : 'Spar complete.'
    : latest?.caption ?? arena.participants.map(p => p.label).join(' vs ') + ' · Opening exchange';
  const heading = over ? arena.winner ? arena.winner.label + ' wins!' : 'Spar complete'
    : lastRingOut && t < lastRingOut.tick + 1.8 * arena.tps ? 'Ring out!'
      : latest?.move && t < latest.tick + 0.95 * arena.tps ? moves[latest.move][0]
        : seconds < 1.45 ? 'Opening exchange' : '';
  return { fighters, active, caption, heading, over, tick: t, seconds };
}

function ellipse(ctx, x, y, rx, ry) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
}

function line(ctx, x, y, x2, y2) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function drawFallbackStadium(ctx) {
  const sky = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  sky.addColorStop(0, '#243636');
  sky.addColorStop(0.54, '#76694b');
  sky.addColorStop(1, '#473226');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ellipse(ctx, 480, 402, 409, 143);
  ctx.fillStyle = '#795235'; ctx.fill();
  ellipse(ctx, 480, 384, 410, 139);
  ctx.fillStyle = '#bc8753'; ctx.fill();
  ellipse(ctx, 480, 383, 395, 128);
  ctx.strokeStyle = '#ffe3a9'; ctx.lineWidth = 3; ctx.stroke();
  ellipse(ctx, 480, 373, 198, 57);
  ctx.strokeStyle = '#e8b779'; ctx.lineWidth = 2; ctx.stroke();
}

function drawToken(ctx, fighter) {
  const { size, member } = fighter;
  const radius = size * 0.27;
  const color = member.index === 0 ? '#e5f4b7' : '#ffe0a9';
  ellipse(ctx, 0, -radius - 6, radius, radius);
  ctx.fillStyle = color; ctx.fill();
  ctx.lineWidth = 5; ctx.strokeStyle = '#3e3329'; ctx.stroke();
  ctx.fillStyle = '#312921';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '800 48px system-ui, sans-serif';
  ctx.fillText(Array.from(member.name.trim())[0]?.toUpperCase() ?? '•', 0, -radius - 6, radius * 1.6);
}

function drawFighter(ctx, fighter, image, { ghost = false } = {}) {
  const { x, y, size, lift, frame, facing, sx, sy, rotation, out, defeated, signature, member } = fighter;
  const pivot = signature === 'rolling-thunder' && frame === 2 ? size * 0.46 : 0;
  const w = normalizeWardrobe(member?.wardrobe);
  const coat = getCoatStyle(w.coat);
  ctx.save();
  ctx.translate(x, y - lift - pivot);
  ctx.globalAlpha *= ghost ? 0.32 : out || defeated ? 0.82 : 1;
  ctx.rotate(rotation);
  if (image) {
    ctx.scale(facing * sx, sy);
    if (!ghost && coat.cssFilter) ctx.filter = coat.cssFilter;
    ctx.drawImage(image, 256 * frame, 0, 256, 256, -size / 2, -size * 0.94 + pivot, size, size);
    ctx.filter = 'none';
  } else {
    drawToken(ctx, fighter);
  }
  ctx.restore();

  if (!ghost && !out && w.aura !== 'none') {
    drawCanvasAura(ctx, w, {
      cx: x,
      cy: y - lift - size * 0.45,
      rx: size * 0.46,
      ry: size * 0.44,
      t: typeof performance !== 'undefined' ? performance.now() / 1000 : 0,
      scale: size / 195,
    });
  }
}

function drawShadow(ctx, fighter) {
  const { x, y, size, member, lift, out } = fighter;
  const shrink = 1 - Math.min(0.32, lift / 200);
  ellipse(ctx, x, y + 4, size * 0.25 * shrink, size * 0.079 * shrink);
  ctx.fillStyle = 'rgba(57,30,18,.34)'; ctx.fill();
  const w = normalizeWardrobe(member?.wardrobe);
  if (!out && w.accent !== 'forest') {
    const palette = getAccentPalette(w.accent);
    ellipse(ctx, x, y + 3, size * 0.30, size * 0.105);
    ctx.lineWidth = 3.2; ctx.strokeStyle = palette.ring; ctx.stroke();
  } else if (member.warmedUp === true && !out) {
    ellipse(ctx, x, y + 3, size * 0.29, size * 0.1);
    ctx.lineWidth = 3; ctx.strokeStyle = '#e6fa8a'; ctx.stroke();
  }
}

function star(ctx, x, y, r, points = 4) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = i * Math.PI / points - Math.PI / 2;
    const n = i % 2 ? r * 0.37 : r;
    ctx.lineTo(x + Math.cos(a) * n, y + Math.sin(a) * n);
  }
  ctx.closePath();
  ctx.fill();
}

function drawSignature(ctx, moment, fighter, target, frame, image) {
  const [, style, hue] = moves[moment.move];
  const { x, y, size, lift } = fighter;
  const facing = moment.direction ?? fighter.facing;
  const p = (frame.tick - moment.tick) / moment.duration;
  ctx.save();
  ctx.globalAlpha = Math.sin(Math.PI * clamp(0.16 + 0.84 * p, 0, 1)) * 0.93;
  ctx.fillStyle = hue;
  ctx.strokeStyle = hue;
  ctx.lineCap = 'round';
  ctx.lineWidth = 6 - 3 * p;
  if (style === 'echo') {
    const [echoX, echoY] = get(afterimageEcho, moment.actionId) ?? [1, 0];
    for (const offset of [26, 53]) {
      const gap = offset + p * 30;
      drawFighter(ctx, { ...fighter, facing, x: x + facing * gap * echoX, y: y + gap * echoY }, image, { ghost: true });
    }
    star(ctx, x + facing * 48 * echoX, y - size * 0.48 + 48 * echoY, 16 * (1 - p));
  } else if (style === 'ripple') {
    for (const offset of [0, 0.23, 0.46]) {
      const radius = 30 + 178 * fighter.member.reach * Math.max(0, p - offset);
      ellipse(ctx, x, y, radius, radius * 0.25); ctx.stroke();
    }
    if (moment.move === 'mane-swish') {
      for (let i = 0; i < 9; i++) {
        const angle = i * TAU / 9;
        const radius = 72 + p * 110;
        star(ctx, x + Math.cos(angle) * radius, y + Math.sin(angle) * radius * 0.28 - 14, 12 * (1 - p));
      }
    }
  } else if (style === 'wind' || style === 'sweep' || style === 'palm') {
    const reach = (style === 'wind' ? 159 : style === 'palm' ? 72 : 113) * fighter.member.reach;
    ctx.translate(x + facing * (32 + reach * p * 0.5), y - size * 0.33 - lift * 0.3);
    ctx.scale(facing, 1);
    for (let i = 0; i < 3; i++) {
      const offset = (i - 1) * 16;
      ctx.beginPath();
      ctx.moveTo(-17 - i * 7, offset + 17);
      ctx.quadraticCurveTo(reach * 0.44, offset - 51, reach * (0.92 - i * 0.15), offset - 9);
      ctx.stroke();
    }
  } else if (style === 'glitch') {
    for (let i = 0; i < 10; i++) {
      ctx.fillRect(x + facing * ((i * 17) % 103) - 48, y - size * 0.67 + i * 10 + p * 18, 8 + (i % 3) * 7, i % 2 ? 3 : 7);
    }
  } else if (style === 'snow') {
    for (let i = 0; i < 7; i++) {
      const progress = clamp(p * 1.2 - i * 0.025, 0, 1);
      const reach = target ? Math.max(50, (target.x - x) * facing) : 146;
      const px = x + facing * mix(42, reach, progress);
      const py = y - 57 - Math.sin(progress * Math.PI) * (48 + i * 7) + (i - 3) * 4;
      star(ctx, px, py, 6 + i % 3, 6);
    }
  } else if (style === 'vault') {
    for (let i = 0; i < 4; i++) star(ctx, x - facing * (18 + i * 15), y - lift * (1 - i * 0.19) - 32, 12 - i * 2);
  } else {
    const ice = style === 'ice';
    for (let i = 0; i < 5; i++) {
      const start = x - facing * (36 + i * 15 + p * 41) * fighter.member.reach;
      const py = y - (ice ? 3 + i * 4 : 16 + i * 12 + lift * 0.25);
      line(ctx, start, py, start + facing * (21 + i * 2), py - (ice ? 2 : 8));
      if (ice) star(ctx, start, py + 4, 6, 6);
      if (moment.move === 'ember-pounce') star(ctx, start, py - i * 5, 9 - i, 4);
    }
  }
  ctx.restore();
}

function drawImpact(ctx, moment, fighter, frame) {
  const p = (frame.tick - moment.tick) / moment.duration;
  const ringOut = moment.kind === 'ring-out';
  const { x, y } = fighter;
  ctx.save();
  ctx.globalAlpha = 1 - p;
  ctx.fillStyle = ringOut ? '#ffe485' : '#fff1be';
  star(ctx, x, y - 60, (ringOut ? 43 : 28) * (0.7 + p * 0.48), 7);
  ctx.fillStyle = '#ffd9a8';
  for (let i = 0; i < 8; i++) {
    const spread = 12 + p * (24 + (i * 13) % 67);
    const angle = i * TAU / 8;
    ellipse(ctx, x + Math.cos(angle) * spread, y + Math.sin(angle) * spread * 0.3 - p * 21, 7 - p * 4, 4 - p * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawReaction(ctx, fighter, frame, reducedMotion) {
  const { x, y, size, lift, winner, out, defeated, cue } = fighter;
  const head = y - lift - size * 0.83;
  if (cue) {
    ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.strokeStyle = '#fff1a7';
    for (const i of [-1, 0, 1]) line(ctx, x + i * 13, head - 5, x + i * 22, head - 17);
  }
  if (winner) {
    ctx.fillStyle = '#fff399';
    for (let i = 0; i < 3; i++) {
      const phase = i * TAU / 3 + (reducedMotion || frame.over ? 0 : frame.seconds * 4);
      star(ctx, x + Math.cos(phase) * 63, head + 14 + Math.sin(phase) * 15, 10);
    }
  } else if (out || defeated) {
    ctx.save();
    ctx.strokeStyle = '#e2c7ae';
    ctx.fillStyle = '#5c4337';
    ctx.lineWidth = 3;
    for (const [dx, dy, rx] of [[-21, 19, 9], [1, 8, 11], [24, 19, 9]]) {
      ellipse(ctx, x + dx, head + dy, rx, rx * 0.45);
      ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }
}

function labelBox(ctx, text, x, y, width, height, maxWidth, accent) {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, 12);
  ctx.fillStyle = 'rgba(37,29,25,.94)'; ctx.fill();
  ctx.strokeStyle = accent; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#fff9e8';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, x + width / 2, y + height / 2, maxWidth);
}

function drawNames(ctx, fighters, displayWidth) {
  const fontSize = Math.ceil(Math.max(30, 11 * WIDTH / Math.max(220, displayWidth)));
  const tagHeight = fontSize + 12;
  ctx.font = '700 ' + fontSize + 'px system-ui, sans-serif';
  const tags = fighters.map(fighter => {
    const { x, y, member, size, lift } = fighter;
    const maxWidth = 292;
    let text = member.label;
    if (ctx.measureText(text).width > maxWidth) {
      const suffix = member.label === member.name ? '' : member.label.slice(member.name.length);
      const glyphs = Array.from(member.name);
      do { glyphs.pop(); text = glyphs.join('') + '…' + suffix; }
      while (glyphs.length && ctx.measureText(text).width > maxWidth);
    }
    const width = Math.min(maxWidth, ctx.measureText(text).width) + 32;
    return { text, fighter, width, x: clamp(x - width / 2, 10, WIDTH - width - 10),
      y: clamp(y - size * 0.92 - lift - tagHeight - 4, 69, HEIGHT - tagHeight - 10) };
  });
  const [a, b] = tags;
  const crossing = a && b && (a.fighter.crossover?.approachSide || b.fighter.crossover?.approachSide) &&
    Math.abs(a.fighter.x - b.fighter.x) < 0.75 * Math.max(a.fighter.size, b.fighter.size);
  const labelsOverlap = a && b && a.x < b.x + b.width + 10 && b.x < a.x + a.width + 10 && Math.abs(a.y - b.y) < tagHeight + 9;
  if (crossing || labelsOverlap) {
    const [left, right] = a.fighter.x <= b.fighter.x ? [a, b] : [b, a];
    const width = left.width + right.width + 12;
    const middle = (left.fighter.x + right.fighter.x) / 2;
    left.x = clamp(middle - width / 2, 10, WIDTH - width - 10);
    right.x = left.x + left.width + 12;
    left.y = right.y = Math.min(left.y, right.y);
  }
  for (const tag of tags) {
    const tint = tag.fighter.member.index === 0 ? '#d9eca3' : '#ffc688';
    labelBox(ctx, tag.text, tag.x, tag.y, tag.width, tagHeight, tag.width - 25, tint);
  }
}

// Draw into a 16:9 canvas; the same prepared timeline can be sampled at arbitrary ticks.
export function drawSparArena(ctx, tick, timeline, images = new Map(), options = {}) {
  const frame = sampleSparArena(tick, timeline, options);
  if (!ctx) return frame;
  const fighters = [...frame.fighters].sort((a, b) => a.y - b.y);
  const find = member => fighters.find(fighter => fighter.member === member);
  ctx.save();
  ctx.scale((ctx.canvas?.width ?? WIDTH) / WIDTH, (ctx.canvas?.height ?? HEIGHT) / HEIGHT);
  ctx.imageSmoothingQuality = 'high';
  if (images.has('stadium')) ctx.drawImage(images.get('stadium'), 0, 0, WIDTH, HEIGHT);
  else drawFallbackStadium(ctx);
  for (const fighter of fighters) drawShadow(ctx, fighter);
  if (!options.reducedMotion) for (const moment of frame.active) {
    const fighter = find(moment.source);
    if (fighter && moment.move && (moment.kind === 'signature' || moment.kind === 'guard' || moment.kind === 'hit')) {
      // A same-move contact or evade in the signature window shares its launch trail.
      if (moment.kind !== 'signature' && frame.active.some(m => m.kind === 'signature' && m.source === moment.source && m.move === moment.move)) continue;
      drawSignature(ctx, moment, fighter, find(moment.target) ?? fighters.find(f => f !== fighter), frame, images.get(fighter.member.asset));
    }
  }
  for (const fighter of fighters) drawFighter(ctx, fighter, images.get(fighter.member.asset));
  if (!options.reducedMotion) for (const moment of frame.active) {
    const fighter = find(moment.target);
    if (fighter && (moment.kind === 'hit' || moment.kind === 'ring-out')) drawImpact(ctx, moment, fighter, frame);
  }
  for (const fighter of fighters) drawReaction(ctx, fighter, frame, options.reducedMotion);
  drawNames(ctx, fighters, options.displayWidth || WIDTH);
  if (frame.heading && (options.showMoveHeading !== false || frame.over)) {
    ctx.font = '800 32px system-ui, sans-serif';
    const width = Math.min(550, ctx.measureText(frame.heading).width + (frame.over ? 82 : 54));
    const left = (WIDTH - width) / 2;
    labelBox(ctx, frame.heading, left, 16, width, 46, width - (frame.over ? 74 : 38), frame.over ? '#ffdd83' : '#e9c98b');
    if (frame.over) {
      ctx.fillStyle = '#ffdd83';
      star(ctx, left + 22, 39, 9);
      star(ctx, left + width - 22, 39, 9);
    }
  }
  ctx.restore();
  return frame;
}
