import { SPAR_ARENA_ANIMALS, drawSparArena, prepareSparArena } from './spar-arena.mjs';

export const COACHING_CUES = [
  { cueId: 'balanced', label: 'Balanced instinct', summary: 'Reads openings naturally without overcommitting.', unlockHint: 'Available from day one' },
  { cueId: 'heavy-commit', label: 'Wait for a heavy move', summary: 'Holds composure through feints and saves dodges for committed attacks.', unlockHint: 'Complete 1 timing drill' },
  { cueId: 'open-aggressive', label: 'Open aggressively', summary: 'Steps into signature moves earlier during the opening exchange.', unlockHint: 'Complete 2 drills or 1 Quick Spar' },
  { cueId: 'edge-guard', label: 'Hold the center', summary: 'Favors center-ring control and safer inward positioning.', unlockHint: 'Reach Bond 6 or 2 Quick Spars' },
];

export const COACHING_ANIMALS = {
  cat: {
    animal: 'cat', moveId: 'afterimage', moveName: 'Afterimage', drillKind: 'feint-dodge',
    drillTitle: 'Afterimage Feint Read', tapLabel: 'DODGE!',
    scoutingNote: 'Bramble lifts one paw to bluff before a real Groundbeat—hold through the feint.',
    variations: [
      { variationId: 'sideways', label: 'Slip sideways', summary: 'Leaves a flickering copy and sidesteps inward.' },
      { variationId: 'retreat', label: 'Retreat for space', summary: 'Springs clear of incoming ripples to reset spacing.' },
      { variationId: 'spring-forward', label: 'Spring forward', summary: 'Closes the gap right after fooling a rival.' },
    ],
  },
  bear: {
    animal: 'bear', moveId: 'groundbeat', moveName: 'Groundbeat', drillKind: 'beat-pulse',
    drillTitle: 'Groundbeat Rhythm Stomp', tapLabel: 'STOMP!',
    scoutingNote: 'Stomping right on a rival’s landing beat catches jumpers before they reset.',
    variations: [
      { variationId: 'standard', label: 'Balanced ripple', summary: 'Plants both paws for a steady floor shockwave.' },
      { variationId: 'wide-ripple', label: 'Wide ripple', summary: 'Reaches slightly farther with a lighter knockback.' },
      { variationId: 'heavy-stomp', label: 'Heavy stomp', summary: 'Tighter close-range stomp with extra punch.' },
    ],
  },
  owl: {
    animal: 'owl', moveId: 'gust', moveName: 'Gust & Silent Swoop', drillKind: 'charge-lock',
    drillTitle: 'Gust & Silent Swoop', tapLabel: 'GUST!',
    scoutingNote: 'Moss’s green scarf lifts before Gust — or feathers sleek down before Silent Swoop glides in for a quiet snatch!',
    variations: [
      { variationId: 'standard', label: 'Sweeping Gust', summary: 'Green scarf lifts, then wide wings sweep rivals down a clean wind lane.' },
      { variationId: 'silent-swoop', label: 'Silent Swoop (Stealth)', summary: 'Glides in without a sound under a stealth veil and snatches a rival off-balance toward the rim.' },
      { variationId: 'updraft', label: 'Sharp Updraft', summary: 'Focused upward wing-burst that punishes landings hard.' },
    ],
  },
  rabbit: {
    animal: 'rabbit', moveId: 'binky-vault', moveName: 'Binky Vault', drillKind: 'feint-dodge',
    drillTitle: 'Binky Vault Hop', tapLabel: 'VAULT!',
    scoutingNote: 'Vault right over floor ripples like Groundbeat, but watch for Dog’s Trail Rush on landing.',
    variations: [
      { variationId: 'standard', label: 'Quick vault', summary: 'Leaps over floor ripples at a fresh angle.' },
      { variationId: 'high-arc', label: 'High arc', summary: 'Longer airtime to clear chained ripples.' },
      { variationId: 'counter-hop', label: 'Counter hop', summary: 'Lands closer to bump rivals off balance.' },
    ],
  },
  tiger: {
    animal: 'tiger', moveId: 'ember-pounce', moveName: 'Ember Pounce', drillKind: 'charge-lock',
    drillTitle: 'Ember Pounce Charge', tapLabel: 'POUNCE!',
    scoutingNote: 'Release Ember Pounce when a rival is mid-range—overshooting leaves a short stagger.',
    variations: [
      { variationId: 'standard', label: 'Direct pounce', summary: 'Springs straight across the ring after a tail-flick.' },
      { variationId: 'long-lunge', label: 'Long lunge', summary: 'Covers extra distance to catch retreating rivals.' },
      { variationId: 'feint-pounce', label: 'Tight pounce', summary: 'Shorter controlled leap with quicker recovery.' },
    ],
  },
  mouse: {
    animal: 'mouse', moveId: 'hotfix', moveName: 'Hotfix', drillKind: 'feint-dodge',
    drillTitle: 'Hotfix Bullet-Time', tapLabel: 'HOTFIX!',
    scoutingNote: 'Save Hotfix for real commits—there is a brief reboot tick right after the glitch-step.',
    variations: [
      { variationId: 'standard', label: 'Glitch step', summary: 'Rewrites position sideways in Matrix bullet-time.' },
      { variationId: 'safe-rollback', label: 'Safe rollback', summary: 'Warps farther back toward center ring.' },
      { variationId: 'blink-in', label: 'Blink inside', summary: 'Warps tight to slip past wide sweeps.' },
    ],
  },
  octopus: {
    animal: 'octopus', moveId: 'beat-sweep', moveName: 'Beat Sweep', drillKind: 'beat-pulse',
    drillTitle: 'Beat Sweep Tempo', tapLabel: 'SWEEP!',
    scoutingNote: 'Tula’s suckers anchor right through Moss’s Gust—wait for the two-beat counter.',
    variations: [
      { variationId: 'standard', label: 'Two-beat sweep', summary: 'Whips a rippling tentacle arc around nearby rivals.' },
      { variationId: 'wide-arc', label: 'Wide arc', summary: 'Extended tentacle reach with a steady push.' },
      { variationId: 'anchor-counter', label: 'Anchor counter', summary: 'Compact high-force sweep while holding ground.' },
    ],
  },
  dog: {
    animal: 'dog', moveId: 'trail-rush', moveName: 'Trail Rush', drillKind: 'charge-lock',
    drillTitle: 'Trail Rush Lock-On', tapLabel: 'RUSH!',
    scoutingNote: 'Lock onto dodgers right as Afterimage or Binky Vault lands to punish their escape lane.',
    variations: [
      { variationId: 'standard', label: 'Trail lock', summary: 'Charges down an opponent’s escape lane.' },
      { variationId: 'sprint-cut', label: 'Sprint cut', summary: 'Longer burst to catch landing dodgers.' },
      { variationId: 'press-center', label: 'Press center', summary: 'Tight rush that pushes rivals toward the rim.' },
    ],
  },
  lion: {
    animal: 'lion', moveId: 'mane-swish', moveName: 'Mane Swish', drillKind: 'beat-pulse',
    drillTitle: 'Mane Swish Pulse', tapLabel: 'ROAR!',
    scoutingNote: 'Hold center ring and pulse Mane Swish when rivals crowd inside the inner circle.',
    variations: [
      { variationId: 'standard', label: 'Radial burst', summary: 'Clears crowded rivals off center ring.' },
      { variationId: 'wide-roar', label: 'Wide roar', summary: 'Wider radial ring with steadier pushback.' },
      { variationId: 'tight-guard', label: 'Tight guard', summary: 'Close-in burst with strong knockback.' },
    ],
  },
  panda: {
    animal: 'panda', moveId: 'bamboo-strike', moveName: 'Bamboo Kung Fu', drillKind: 'beat-pulse',
    drillTitle: 'Bamboo Kung Fu', tapLabel: 'STRIKE!',
    scoutingNote: 'Sweep with Bamboo Strike at mid-range, roll after a retreat with Rolling Thunder, or meet a close rival with Iron Paw.',
    variations: [
      { variationId: 'bamboo-strike', label: 'Bamboo Strike', animation: 'bambooStrike', tapLabel: 'STRIKE!', summary: 'Twirl a bamboo staff and sweep across the ring.' },
      { variationId: 'rolling-thunder', label: 'Rolling Thunder', animation: 'rollingThunder', tapLabel: 'ROLL!', summary: 'Curl into a fast tumble and bowl through a rival’s guard.' },
      { variationId: 'iron-paw', label: 'Iron Paw', animation: 'ironPaw', tapLabel: 'PALM!', summary: 'Plant both feet for a short, strong palm strike.' },
    ],
  },
  penguin: {
    animal: 'penguin', moveId: 'belly-slide', moveName: 'Polar Arsenal', drillKind: 'charge-lock',
    drillTitle: 'Belly Slide Launch', tapLabel: 'SLIDE!',
    scoutingNote: 'Tux switches between Belly Slide, Frost Flurry, and Flipper Parry—watch whether flippers tuck, scoop snow, or puff wide!',
    variations: [
      { variationId: 'belly-slide', label: 'Belly Slide', summary: 'Flops onto its belly and rockets across the ring, leaving a slippery ice trail that trips rushers.' },
      { variationId: 'frost-flurry', label: 'Frost Flurry', summary: 'Lobs a frosty snowball burst that chills and delays a rival’s next move.' },
      { variationId: 'flipper-parry', label: 'Flipper Parry', summary: 'Puffs chest and rapid-waddles to deflect incoming lunges sideways toward the rim.' },
    ],
  },
};

export function animalCoachingInfo(animalId) {
  return Object.hasOwn(COACHING_ANIMALS, animalId) ? COACHING_ANIMALS[animalId] : COACHING_ANIMALS.cat;
}

const legacyPandaVariations = { standard: 'bamboo-strike', 'wide-ripple': 'rolling-thunder', 'heavy-stomp': 'iron-paw' };

export function normalizeCoachingVariation(animal, variationId) {
  return animal === 'panda' && Object.hasOwn(legacyPandaVariations, variationId)
    ? legacyPandaVariations[variationId]
    : variationId;
}

function findCoachingVariation(info, variationIds) {
  for (const id of variationIds) {
    const canonical = normalizeCoachingVariation(info.animal, id);
    const move = info.variations.find(candidate => candidate.variationId === canonical);
    if (move) return move;
  }
  return null;
}

export function resolveCoachingVariation(info, ...variationIds) {
  return findCoachingVariation(info, variationIds) ?? info.variations[0];
}

export function resolvePanelCoachingVariation(info, { selected, draft, league, saving = false }) {
  const { lineup, link, owner } = league ?? {};
  const knowsLineup = typeof lineup?.eventId === 'string';
  const ownEntry = knowsLineup && link?.linked === true && !link.authExpired && !league.authRequired &&
    owner?.registered === true && owner.eventId === lineup.eventId && owner.companionId === link.companionId;
  const equipped = ownEntry && owner.isEntered === true && owner.portraitKey?.replace(/-illustrated$/, '') === info.animal
    ? owner.variationId : null;
  const variation = findCoachingVariation(info, [selected, draft, equipped]);
  const localOnly = knowsLineup && (link?.linked === false && !league.linkError || ownEntry && owner.isEntered === false);
  return variation ?? (!saving || localOnly ? info.variations[0] : null);
}

export function keepsakeSvg(id) {
  if (id === 'mug') {
    return `<svg viewBox="0 0 28 28" aria-hidden="true"><rect x="5" y="9" width="13" height="14" rx="3" fill="#e5b94c" stroke="#473312" stroke-width="1.8"/><path d="M18 12h3.2a2.5 2.5 0 0 1 0 5H18" fill="none" stroke="#473312" stroke-width="1.8"/><path d="M9 6c0-1.5 1.4-2 1.4-3.3M13.5 6c0-1.5 1.4-2 1.4-3.3" fill="none" stroke="#f7e7b4" stroke-width="1.5" stroke-linecap="round"/></svg>`;
  }
  if (id === 'dumbbell') {
    return `<svg viewBox="0 0 28 28" aria-hidden="true"><rect x="3" y="10" width="4.5" height="11" rx="1.6" fill="#7c96ad" stroke="#22303c" stroke-width="1.6"/><rect x="20.5" y="10" width="4.5" height="11" rx="1.6" fill="#7c96ad" stroke="#22303c" stroke-width="1.6"/><rect x="7.5" y="13.7" width="13" height="3.6" rx="1.4" fill="#c7d4df" stroke="#22303c" stroke-width="1.5"/></svg>`;
  }
  return `<svg viewBox="0 0 28 28" aria-hidden="true"><path d="M14 5 21 22H7Z" fill="#e86f3a" stroke="#442112" stroke-width="1.7" stroke-linejoin="round"/><path d="M10.4 14h7.2" stroke="#fff4e4" stroke-width="2.4" stroke-linecap="round"/><rect x="5" y="21" width="18" height="3" rx="1.2" fill="#d95826" stroke="#442112" stroke-width="1.4"/></svg>`;
}

const practiceActions = {
  cat: { sideways: 'dodge-sideways', retreat: 'retreat', 'spring-forward': 'spring-forward' },
  owl: { 'silent-swoop': 'silent-swoop', updraft: 'sharp-updraft' },
  rabbit: { 'high-arc': 'high-arc', 'counter-hop': 'counter-hop' },
  panda: { 'bamboo-strike': 'bamboo-strike', 'rolling-thunder': 'rolling-thunder', 'iron-paw': 'iron-paw' },
  penguin: { 'belly-slide': 'belly-slide', 'frost-flurry': 'frost-flurry', 'flipper-parry': 'flipper-parry' },
};
const practiceBeats = {
  'dodge-sideways': ['ear-flick', 'decoy-hit', true], retreat: ['ear-flick', 'decoy-hit', true],
  'spring-forward': ['ear-flick', 'decoy-hit', true],
  groundbeat: ['paws-planted', 'groundbeat-ripple'],
  gust: ['scarf-lift', 'gust-sweep'], 'silent-swoop': ['stealth-hush', 'stealth-snatch'],
  'sharp-updraft': ['scarf-lift', 'sharp-updraft'],
  'binky-vault': ['crouch', 'vault-clear', true], 'high-arc': ['crouch', 'vault-clear', true],
  'counter-hop': ['crouch', 'counter-hop'],
  'ember-pounce': ['tail-flick', 'pounce-impact'], hotfix: ['mug-glint', 'glitch-evade', true],
  'beat-sweep': ['beat-tap', 'beat-sweep'], 'trail-rush': ['nose-drop', 'trail-catch'],
  'mane-swish': ['mane-puff', 'mane-wave'],
  'bamboo-strike': ['bamboo-ready', 'bamboo-strike'], 'rolling-thunder': ['roll-curl', 'rolling-thunder'],
  'iron-paw': ['palm-ready', 'iron-paw'], 'belly-slide': ['belly-tuck', 'belly-slide-hit'],
  'frost-flurry': ['snow-scoop', 'frost-chill'], 'flipper-parry': ['chest-puff', 'flipper-parry'],
};

function practiceFighter(animal, name, companionId, coachName, choice, cueId, warmedUp) {
  const info = animalCoachingInfo(animal);
  const { variationId, label } = resolveCoachingVariation(info, choice);
  const actionId = practiceActions[info.animal]?.[variationId] ?? info.moveId;
  return { companionId, name, coachName, portraitKey: info.animal, animal: info.animal,
    moveId: info.moveId, variationId, variationLabel: label, actionId, cueId, warmedUp };
}

const catFootwork = {
  'dodge-sideways': [[-0.8, -0.5], [-0.74, -2.35], [-1.85, -0.64]],
  retreat: [[-1.6, 0.6], [-3.6, 0.94], [-2.94, 1.22]],
  'spring-forward': [[-0.43, 0.46], [0.83, 1.31], [-0.9, 1.85]],
};

// The local spar selects the winner up front and stages each fighter's equipped practice move.
export function createOfflineSparSimulation({ playerAnimal, playerName, variationId, cueId, warmedUp, rival }) {
  const rivalAnimal = rival?.animal || (typeof rival?.portraitKey === 'string' ? rival.portraitKey.replace(/-illustrated$/, '') : null) || (playerAnimal === 'bear' ? 'owl' : 'bear');
  const player = practiceFighter(playerAnimal, playerName || 'Companion', 'local-player', 'You', variationId, cueId || 'balanced', Boolean(warmedUp));
  const challenger = practiceFighter(rivalAnimal, rival?.name || (rivalAnimal === 'owl' ? 'Moss' : 'Bramble'),
    rival?.companionId || 'offline-rival', rival?.coachName || 'Rival', null, 'balanced', false);
  const participants = [player, challenger];
  const durationTicks = 150;
  const seed = (playerName || 'C').length * 13 + Date.now() % 97;
  const playerWins = warmedUp ? (seed % 5 !== 0) : (seed % 2 === 0);
  const winner = playerWins ? player : challenger;
  const runnerUp = playerWins ? challenger : player;
  const events = [];
  const highlights = [];

  function exchange(tick, source, target) {
    const [observationId, effectId, evades] = practiceBeats[source.actionId];
    events.push(
      { type: 'cue', tick: tick - 6, companionId: source.companionId, observationId },
      { type: 'decision', tick, companionId: source.companionId, actionId: source.actionId, decisionSource: 'rules', cueId: source.cueId },
      { type: 'effect', tick: tick + (evades ? 1 : 2),
        sourceCompanionId: evades ? target.companionId : source.companionId,
        targetCompanionId: evades ? source.companionId : target.companionId, effectId },
    );
  }
  events.push({ type: 'cue', tick: 20, companionId: challenger.companionId, observationId: 'feint' });
  exchange(45, player, challenger);
  exchange(85, challenger, player);
  exchange(112, winner, runnerUp);
  events.push({ type: 'effect', tick: 115, sourceCompanionId: winner.companionId, targetCompanionId: runnerUp.companionId, effectId: 'ring-out' });

  highlights.push(
    { tick: 45, moment: '0:04', label: player.name + ' opens cleanly with ' +
      (player.animal === 'panda' || player.animal === 'penguin' ? player.variationLabel : animalCoachingInfo(player.animal).moveName) + '!',
      companionId: player.companionId, companionName: player.name },
    { tick: 115, moment: '0:11', label: winner.name + ' sends ' + runnerUp.name + ' over the clay rim!',
      companionId: winner.companionId, companionName: winner.name },
  );

  const press = player.cueId === 'open-aggressive' ? 0.9 : player.cueId === 'heavy-commit' ? -0.75 : 0;
  const orbit = player.cueId === 'edge-guard' ? 0.45 : 1;
  const dodge = practiceBeats[player.actionId][2];
  const footwork = catFootwork[player.actionId];
  const leftNearRim = -5.95, rightNearRim = 5.95;
  // [tick, player x/y, rival x/y]. Approach, contact, recoil and reset are distinct beats.
  const positions = [
    [0, -3.8, 0.38, 3.8, -0.42],
    [12, -3.24 + press, 0.92 * orbit, 3.13, -0.88],
    [20, -2.37 + press, 1.7 * orbit, 2.45, -1.61],
    [27, -2.95 + press, 2.08 * orbit, 1.37, -1.12],
    [36, -1.70 + press * 0.3, 0.99 * orbit, 1.66, -0.34],
    [42, -1.75, 0.53, 1.15, 0.05],
    [47, ...(footwork?.[0] ?? [-0.91, 0.21]), 0.99, -0.14],
    [53, ...(footwork?.[1] ?? (dodge ? [-2.52, 1.35] : [-0.98, 0.28])), footwork ? 1.89 : dodge ? 0.1 : 3.53, -0.66],
    [61, ...(footwork?.[2] ?? [-2.14, 1.48 * orbit]), 3.11, 0.32],
    [71, -3.12, -0.63 * orbit, 2.01, 1.57],
    [78, -2.02, -0.57 * orbit, 1.42, 0.87],
    [87, -0.99, -0.32, 0.86, 0.16],
    [94, -3.75, -0.82, 1.52, 0.16],
    [101, playerWins ? -1.65 : -4.85, 0.17, playerWins ? 4.85 : 1.65, 0.17],
    [107, playerWins ? 1.94 : -5.49, 0.94, playerWins ? 5.49 : -1.94, 0.61],
    [114, playerWins ? 4.1 : leftNearRim, 0.78, playerWins ? rightNearRim : -4.1, 0.82],
    [115, playerWins ? 4.35 : -8.24, 0.80, playerWins ? 8.24 : -4.35, 0.80],
    [124, playerWins ? 3.75 : -8.24, 0.94, playerWins ? 8.24 : -3.75, 0.86],
    [138, playerWins ? 3.35 : -8.24, 0.81, playerWins ? 8.24 : -3.35, 0.94],
    [150, playerWins ? 3.35 : -8.24, 0.81, playerWins ? 8.24 : -3.35, 0.94],
  ];
  let step = 0;
  for (let tick = 0; tick <= durationTicks; tick++) {
    while (step + 1 < positions.length - 1 && positions[step + 1][0] <= tick) step++;
    const a = positions[step], b = positions[step + 1];
    const fraction = (tick - a[0]) / (b[0] - a[0]);
    const poses = participants.map((fighter, i) => {
      const first = 1 + i * 2;
      const active = tick < 115 || fighter === winner;
      let poseId = tick < 10 ? 'stance' : 'move';
      if (tick >= 115) poseId = active ? 'victory' : 'out';
      if (tick === 45 && i === 0 || tick === 85 && i === 1) poseId = fighter.actionId;
      return { companionId: fighter.companionId, x: a[first] + (b[first] - a[first]) * fraction,
        y: a[first + 1] + (b[first + 1] - a[first + 1]) * fraction, poseId, active };
    });
    events.push({ type: 'state', tick, poses });
  }
  events.sort((a, b) => a.tick - b.tick);

  return {
    matchId: 'offline-spar-' + Date.now(),
    rulesVersion: 'ring-v1',
    ticksPerSecond: 10,
    durationTicks,
    winnerCompanionId: winner.companionId,
    participants,
    placements: [winner, runnerUp].map((fighter, index) => ({ ...fighter, placement: index + 1, highlights: [] })),
    highlights,
    events,
    offline: true,
  };
}

function isAllowedArenaSrc(src) {
  return typeof src === 'string' && (
    src.startsWith('data:image/webp;base64,') ||
    /^\/avatar\/[^/?#\\]+\/arena\/[a-z0-9-]+\.webp$/.test(src)
  );
}

export function createSparImageCache(readArenaAsset, createImage = () => typeof Image === 'function' ? new Image() : null) {
  const decoded = new Map();
  const pending = new Map();

  function load(key) {
    if (key !== 'stadium' && !SPAR_ARENA_ANIMALS.includes(key)) return Promise.resolve(null);
    if (decoded.has(key)) {
      const image = decoded.get(key);
      decoded.delete(key);
      decoded.set(key, image);
      return Promise.resolve(image);
    }
    if (pending.has(key)) return pending.get(key);
    const image = createImage();
    if (!image || typeof readArenaAsset !== 'function') return Promise.resolve(null);
    const job = Promise.resolve().then(async () => {
      const src = await readArenaAsset(key, key === 'stadium' ? 'arena-stadium' : 'arena-fighter');
      if (!isAllowedArenaSrc(src)) return null;
      const decodedImage = await new Promise(resolve => {
        const finish = loaded => {
          image.onload = null;
          image.onerror = null;
          resolve(loaded);
        };
        image.onload = () => {
          const width = key === 'stadium' ? 1280 : 1024;
          const height = key === 'stadium' ? 720 : 256;
          finish(image.naturalWidth === width && image.naturalHeight === height ? image : null);
        };
        image.onerror = () => finish(null);
        image.src = src;
      });
      if (decodedImage) {
        decoded.set(key, decodedImage);
        if (decoded.size > 5) decoded.delete(decoded.keys().next().value);
      }
      return decodedImage;
    }).catch(() => null).finally(() => pending.delete(key));
    pending.set(key, job);
    return job;
  }

  return { load };
}

export function createMiniSparPlayer(canvas, captionEl, timeEl, { onFinish, onPauseChange, reducedMotion = () => false, artwork } = {}) {
  const ctx = canvas.getContext?.('2d');
  let session = null;
  let tick = 0;
  let playing = false;
  let pausedForAgent = false;
  let rafId = null;
  let lastTs = null;
  let finishedReported = false;
  let resizeObserver = null;

  function clockLabel(seconds) {
    return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  }

  function render() {
    if (!session) return;
    const { timeline, images, displayWidth } = session;
    const frame = drawSparArena(ctx, tick, timeline, images, {
      displayWidth, reducedMotion: reducedMotion(), showMoveHeading: false,
    });
    const timeLabel = clockLabel(Math.floor(tick / timeline.tps)) + ' / ' + clockLabel(Math.floor(timeline.duration / timeline.tps));
    if (timeEl && timeEl.textContent !== timeLabel) timeEl.textContent = timeLabel;
    if (captionEl && captionEl.textContent !== frame.caption) captionEl.textContent = frame.caption;
  }

  function finish() {
    tick = session.timeline.duration;
    playing = false;
    rafId = null;
    render();
    if (!finishedReported) {
      finishedReported = true;
      onFinish?.(session.spar);
    }
  }

  function step(ts) {
    if (!playing || !session) return;
    const dt = lastTs === null ? 0 : Math.min(80, ts - lastTs);
    lastTs = ts;
    tick = Math.min(session.timeline.duration, tick + (dt / 1000) * session.timeline.tps);
    if (tick >= session.timeline.duration || reducedMotion()) { finish(); return; }
    render();
    rafId = requestAnimationFrame(step);
  }

  function load(spar) {
    stop();
    const next = { spar, timeline: prepareSparArena(spar), images: new Map(), displayWidth: canvas.clientWidth };
    session = next;
    if (ctx && typeof ResizeObserver === 'function') {
      resizeObserver = new ResizeObserver(entries => {
        if (session !== next || !entries[0]?.contentRect.width) return;
        next.displayWidth = entries[0].contentRect.width;
        render();
      });
      resizeObserver.observe(canvas);
    }
    tick = 0;
    finishedReported = false;
    playing = true;
    lastTs = null;
    onPauseChange?.(false);
    if (ctx && artwork) for (const key of next.timeline.assets) {
      artwork.load(key).then(image => {
        if (session !== next || !image) return;
        next.images.set(key, image);
        render();
      });
    }
    if (reducedMotion()) { finish(); return; }
    render();
    rafId = requestAnimationFrame(step);
  }

  function pause(forAgent = false) {
    if (!playing) return false;
    playing = false;
    pausedForAgent = forAgent;
    if (rafId !== null) cancelAnimationFrame(rafId);
    rafId = null;
    onPauseChange?.(forAgent);
    return true;
  }

  function resume() {
    if (!session || playing || tick >= session.timeline.duration) return;
    pausedForAgent = false;
    playing = true;
    lastTs = null;
    onPauseChange?.(false);
    if (reducedMotion()) { finish(); return; }
    rafId = requestAnimationFrame(step);
  }

  function stop() {
    playing = false;
    pausedForAgent = false;
    session = null;
    resizeObserver?.disconnect();
    resizeObserver = null;
    if (rafId !== null) cancelAnimationFrame(rafId);
    rafId = null;
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
  }

  return {
    load, pause, resume, stop, render,
    isActive: () => playing,
    isPausedForAgent: () => pausedForAgent,
  };
}
