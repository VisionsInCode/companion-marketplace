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
  return COACHING_ANIMALS[animalId] || COACHING_ANIMALS.cat;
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

const ANIMAL_COLORS = {
  cat: '#9aa4b2', bear: '#c48148', owl: '#d6ae76', rabbit: '#f2dfd0',
  tiger: '#eb8c3b', mouse: '#b5b8c2', octopus: '#e57ab2', dog: '#d9a452', lion: '#e5b247', panda: '#dde3eb',
  penguin: '#4db7df',
};

export function createOfflineSparSimulation({ playerAnimal, playerName, variationId, cueId, warmedUp, rival }) {
  const rivalAnimal = rival?.animal || (playerAnimal === 'bear' ? 'owl' : 'bear');
  const rivalName = rival?.name || (rivalAnimal === 'owl' ? 'Moss' : 'Bramble');
  const pInfo = animalCoachingInfo(playerAnimal);
  const rInfo = animalCoachingInfo(rivalAnimal);
  const playerPandaMove = playerAnimal === 'panda' ? resolveCoachingVariation(pInfo, variationId) : null;
  const rivalPandaMove = rivalAnimal === 'panda' ? rInfo.variations[0] : null;
  const playerAction = playerPandaMove?.variationId ?? pInfo.moveId;
  const rivalAction = rivalPandaMove?.variationId ?? rInfo.moveId;
  const participants = [
    { companionId: 'local-player', name: playerName || 'Companion', coachName: 'You', portraitKey: playerAnimal, animal: playerAnimal, moveId: pInfo.moveId, variationId: playerPandaMove?.variationId || variationId || pInfo.variations[0].variationId, actionId: playerAction, cueId: cueId || 'balanced', warmedUp: Boolean(warmedUp) },
    { companionId: rival?.companionId || 'offline-rival', name: rivalName, coachName: rival?.coachName || 'Rival', portraitKey: rival?.portraitKey || rivalAnimal, animal: rivalAnimal, moveId: rInfo.moveId, variationId: rInfo.variations[0].variationId, actionId: rivalAction, cueId: 'balanced', warmedUp: false },
  ];
  const durationTicks = 150;
  const events = [];
  let px = -3.4, py = 0.4, rx = 3.4, ry = -0.4;
  let pActive = true, rActive = true;
  const seed = (playerName || 'C').length * 13 + Date.now() % 97;
  const playerWins = warmedUp ? (seed % 5 !== 0) : (seed % 2 === 0);
  const highlights = [];

  for (let tick = 0; tick <= durationTicks; tick += 5) {
    const t = tick / durationTicks;
    if (tick === 20) {
      events.push({ type: 'cue', tick, companionId: participants[1].companionId, observationId: 'feint' });
    }
    if (tick === 45) {
      events.push({ type: 'decision', tick, companionId: participants[0].companionId, actionId: playerAction, decisionSource: 'rules', cueId: cueId || null });
      events.push({ type: 'effect', tick, sourceCompanionId: participants[0].companionId, targetCompanionId: participants[1].companionId, effectId: playerPandaMove?.variationId ?? (pInfo.moveId === 'afterimage' ? 'decoy-hit' : 'groundbeat-ripple') });
      highlights.push({ tick, moment: '0:04', label: `${participants[0].name} opens cleanly with ${playerPandaMove?.label ?? pInfo.moveName}!`, companionId: participants[0].companionId, companionName: participants[0].name });
    }
    if (tick === 85) {
      events.push({ type: 'decision', tick, companionId: participants[1].companionId, actionId: rivalAction, decisionSource: 'rules' });
      if (rivalPandaMove) events.push({ type: 'effect', tick, sourceCompanionId: participants[1].companionId, targetCompanionId: participants[0].companionId, effectId: rivalAction });
    }
    if (tick === 115) {
      const winner = playerWins ? participants[0] : participants[1];
      const loser = playerWins ? participants[1] : participants[0];
      events.push({ type: 'effect', tick, sourceCompanionId: winner.companionId, targetCompanionId: loser.companionId, effectId: 'ring-out' });
      highlights.push({ tick, moment: '0:11', label: `${winner.name} sends ${loser.name} over the clay rim!`, companionId: winner.companionId, companionName: winner.name });
      if (playerWins) rActive = false; else pActive = false;
    }

    const orbit = t * Math.PI * 3.1;
    px = pActive ? Math.cos(orbit + Math.PI) * (3.2 - t * 1.4) : -7.6;
    py = pActive ? Math.sin(orbit + Math.PI) * 2.1 : 1.5;
    rx = rActive ? Math.cos(orbit) * (3.2 - t * 1.1) : 7.6;
    ry = rActive ? Math.sin(orbit) * 2.1 : -1.5;

    events.push({
      type: 'state',
      tick,
      poses: [
        { companionId: participants[0].companionId, x: Math.round(px * 10) / 10, y: Math.round(py * 10) / 10, poseId: !pActive ? 'out' : tick >= 115 && playerWins ? 'victory' : tick === 45 ? playerPandaMove?.variationId ?? 'stomp' : 'move', active: pActive },
        { companionId: participants[1].companionId, x: Math.round(rx * 10) / 10, y: Math.round(ry * 10) / 10, poseId: !rActive ? 'out' : tick >= 115 && !playerWins ? 'victory' : tick === 85 ? rivalPandaMove?.variationId ?? 'gust' : 'move', active: rActive },
      ],
    });
  }

  const winner = playerWins ? participants[0] : participants[1];
  const runnerUp = playerWins ? participants[1] : participants[0];
  return {
    matchId: `offline-spar-${Date.now()}`,
    rulesVersion: 'ring-v1',
    ticksPerSecond: 10,
    durationTicks,
    winnerCompanionId: winner.companionId,
    participants,
    placements: [
      { companionId: winner.companionId, name: winner.name, coachName: winner.coachName, portraitKey: winner.portraitKey, animal: winner.animal, placement: 1, highlights: [] },
      { companionId: runnerUp.companionId, name: runnerUp.name, coachName: runnerUp.coachName, portraitKey: runnerUp.portraitKey, animal: runnerUp.animal, placement: 2, highlights: [] },
    ],
    highlights,
    events,
    offline: true,
  };
}

export function createMiniSparPlayer(canvas, captionEl, timeEl, { onFinish, onPauseChange, reducedMotion = () => false } = {}) {
  const ctx = canvas.getContext?.('2d');
  let spar = null;
  let stateFrames = [];
  let fxList = [];
  let names = new Map();
  let tick = 0;
  let playing = false;
  let pausedForAgent = false;
  let rafId = null;
  let lastTs = 0;
  let finishedReported = false;

  function samplePoses(tFloat) {
    const out = new Map();
    if (!stateFrames.length) return out;
    let lo = 0, hi = stateFrames.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (stateFrames[mid].tick <= tFloat) lo = mid; else hi = mid - 1;
    }
    const a = stateFrames[lo];
    const b = stateFrames[Math.min(lo + 1, stateFrames.length - 1)];
    const span = Math.max(1, b.tick - a.tick);
    const alpha = b.tick === a.tick ? 0 : Math.max(0, Math.min(1, (tFloat - a.tick) / span));
    for (const p of spar.participants) {
      const pa = a.poses.get(p.companionId);
      const pb = b.poses.get(p.companionId) ?? pa;
      if (!pa || !pb) continue;
      out.set(p.companionId, {
        x: pa.x + (pb.x - pa.x) * alpha,
        y: pa.y + (pb.y - pa.y) * alpha,
        poseId: alpha >= 0.55 ? pb.poseId : pa.poseId,
        active: alpha >= 0.5 ? pb.active : pa.active,
      });
    }
    return out;
  }

  function drawRing() {
    const w = canvas.width, h = canvas.height;
    const cx = w / 2, cy = h / 2 + 6;
    const scaleX = (w * 0.39) / 7;
    const scaleY = (h * 0.36) / 7;
    const sx = x => cx + x * scaleX;
    const sy = y => cy + y * scaleY;

    ctx.clearRect(0, 0, w, h);

    // Warm clay ring
    ctx.fillStyle = '#181c22';
    ctx.fillRect(0, 0, w, h);
    ctx.beginPath();
    ctx.ellipse(cx, cy + 4, 7.45 * scaleX, 7.45 * scaleY, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#8b6844';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx, cy, 7.15 * scaleX, 7.15 * scaleY, 0, 0, Math.PI * 2);
    const grad = ctx.createRadialGradient(cx, cy - 10, 12, cx, cy, 7.2 * scaleX);
    grad.addColorStop(0, '#f2dfba');
    grad.addColorStop(0.82, '#dfbe89');
    grad.addColorStop(1, '#c39a62');
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = '#9c7240';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Inner ring circle
    ctx.beginPath();
    ctx.ellipse(cx, cy, 3.2 * scaleX, 3.2 * scaleY, 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(130, 92, 46, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const poses = samplePoses(tick);

    // Move FX
    for (const fx of fxList) {
      if (tick < fx.tick || tick > fx.tick + fx.dur) continue;
      const p = (tick - fx.tick) / fx.dur;
      const x1 = sx(fx.x), y1 = sy(fx.y);
      ctx.save();
      if (fx.kind === 'ring-out') {
        ctx.beginPath();
        ctx.arc(x1, y1, 10 + p * 26, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(246, 178, 52, ${1 - p})`;
        ctx.lineWidth = 4;
        ctx.stroke();
      } else if (fx.kind === 'bamboo-strike') {
        const trail = p * Math.PI;
        ctx.beginPath();
        ctx.ellipse(x1, y1, 21 + p * 16, 13 + p * 6, -.2, trail - Math.PI, trail);
        ctx.strokeStyle = `rgba(72, 152, 72, ${1 - p})`;
        ctx.lineWidth = 4;
        ctx.stroke();
      } else if (fx.kind === 'rolling-thunder') {
        ctx.beginPath();
        ctx.ellipse(x1, y1, 18 + p * 8, 11 + p * 6, p * Math.PI * 2, 0, Math.PI * 1.65);
        ctx.strokeStyle = `rgba(78, 105, 163, ${1 - p})`;
        ctx.lineWidth = 4;
        ctx.stroke();
      } else if (fx.kind === 'iron-paw') {
        ctx.beginPath();
        for (const angle of [-.7, 0, .7, Math.PI - .7, Math.PI, Math.PI + .7]) {
          const inner = 15 + p * 8, outer = 24 + p * 9;
          ctx.moveTo(x1 + inner * Math.cos(angle), y1 + inner * Math.sin(angle));
          ctx.lineTo(x1 + outer * Math.cos(angle), y1 + outer * Math.sin(angle));
        }
        ctx.strokeStyle = `rgba(212, 142, 47, ${1 - p})`;
        ctx.lineWidth = 4;
        ctx.stroke();
      } else if (fx.kind === 'hotfix') {
        ctx.font = '800 12px ui-monospace, Consolas, monospace';
        ctx.fillStyle = `rgba(20, 216, 98, ${1 - p})`;
        ctx.textAlign = 'center';
        ctx.fillText('</>', x1, y1 - 8 - p * 14);
      } else if (fx.kind === 'afterimage') {
        ctx.beginPath();
        ctx.arc(x1, y1, 16, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(90, 232, 208, ${(1 - p) * 0.45})`;
        ctx.fill();
        ctx.strokeStyle = `rgba(60, 199, 173, ${1 - p})`;
        ctx.lineWidth = 2;
        ctx.stroke();
      } else if (fx.kind === 'polar') {
        ctx.beginPath();
        ctx.ellipse(x1, y1, (1.2 + p * 3.0) * scaleX, (1.2 + p * 3.0) * scaleY, 0, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(142, 224, 247, ${(1 - p) * 0.28})`;
        ctx.fill();
        ctx.strokeStyle = `rgba(64, 196, 232, ${1 - p})`;
        ctx.lineWidth = 3;
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.ellipse(x1, y1, (1.1 + p * 3.2) * scaleX, (1.1 + p * 3.2) * scaleY, 0, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(220, 118, 42, ${1 - p})`;
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      ctx.restore();
    }

    // Draw fighters
    const order = [...spar.participants].sort((a, b) => (poses.get(a.companionId)?.y ?? 0) - (poses.get(b.companionId)?.y ?? 0));
    for (let idx = 0; idx < order.length; idx++) {
      const p = order[idx];
      const pose = poses.get(p.companionId);
      if (!pose) continue;
      const x = sx(pose.x), y = sy(pose.y);
      const isPlayer = p.companionId === spar.participants[0].companionId;
      const bob = !pose.active ? 0 : pose.poseId === 'victory' ? -Math.abs(Math.sin(tick * 0.45)) * 7 : -Math.abs(Math.sin(tick * 0.32 + idx)) * 2.5;
      ctx.save();
      if (!pose.active) ctx.globalAlpha = 0.45;
      ctx.beginPath();
      ctx.ellipse(x, y + 13, 14, 5, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(54, 38, 22, 0.25)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(x, y + bob, 16, 0, Math.PI * 2);
      ctx.fillStyle = ANIMAL_COLORS[p.animal] || '#d5e7b5';
      ctx.fill();
      ctx.lineWidth = isPlayer ? 3 : 2;
      ctx.strokeStyle = isPlayer ? '#5fc46a' : '#3a2d22';
      ctx.stroke();

      // Cute animal initial badge inside token
      ctx.fillStyle = '#1b1d20';
      ctx.font = '800 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText((p.name || 'C').slice(0, 2).toUpperCase(), x, y + bob + 1);

      // Red training headband when Warmed Up!
      if (p.warmedUp && pose.active) {
        const by = y + bob - 9;
        ctx.beginPath();
        ctx.moveTo(x - 13, by + 1);
        ctx.quadraticCurveTo(x, by - 3, x + 13, by + 1);
        ctx.strokeStyle = '#d93b2e';
        ctx.lineWidth = 3.5;
        ctx.lineCap = 'round';
        ctx.stroke();
        const fl = Math.sin(tick * 0.5) * 2;
        ctx.beginPath();
        ctx.moveTo(x + 12, by + 1);
        ctx.lineTo(x + 19, by + 4 + fl);
        ctx.strokeStyle = '#ef5548';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Name pill
      ctx.font = '700 10px system-ui, sans-serif';
      const tw = ctx.measureText(p.name).width + 10;
      ctx.fillStyle = isPlayer ? '#214229' : 'rgba(24, 28, 34, 0.86)';
      ctx.beginPath();
      ctx.roundRect(x - tw / 2, y + bob - 32, tw, 14, 5);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillText(p.name, x, y + bob - 25);
      ctx.restore();
    }

  }

  function render() {
    if (!spar) return;
    if (ctx) drawRing();
    const tps = Math.max(1, spar.ticksPerSecond || 10);
    const sec = Math.floor(tick / tps);
    const totalSec = Math.floor((spar.durationTicks || 150) / tps);
    const timeLabel = `0:${String(sec).padStart(2, '0')} / 0:${String(totalSec).padStart(2, '0')}`;
    if (timeEl && timeEl.textContent !== timeLabel) timeEl.textContent = timeLabel;

    const latestFx = [...fxList].reverse().find(f => f.tick <= tick);
    if (captionEl) {
      let caption;
      if (tick >= spar.durationTicks) {
        const winner = spar.participants.find(p => p.companionId === spar.winnerCompanionId);
        caption = `${winner?.name || 'Winner'} wins the spar!`;
      } else if (latestFx) {
        caption = latestFx.caption;
      } else {
        caption = `${spar.participants[0].name} vs ${spar.participants[1].name} — opening exchange!`;
      }
      if (captionEl.textContent !== caption) captionEl.textContent = caption;
    }
  }

  function finish() {
    tick = spar.durationTicks;
    playing = false;
    rafId = null;
    render();
    if (!finishedReported) {
      finishedReported = true;
      onFinish?.(spar);
    }
  }

  function step(ts) {
    if (!playing || !spar) return;
    if (!lastTs) lastTs = ts;
    const dt = Math.min(80, ts - lastTs);
    lastTs = ts;
    const tps = spar.ticksPerSecond || 10;
    tick = Math.min(spar.durationTicks, tick + (dt / 1000) * tps);
    if (tick >= spar.durationTicks || reducedMotion()) { finish(); return; }
    render();
    rafId = requestAnimationFrame(step);
  }

  function load(nextSpar) {
    stop();
    spar = nextSpar;
    stateFrames = [];
    fxList = [];
    names = new Map((spar.participants || []).map(p => [p.companionId, p.name]));
    for (const ev of spar.events || []) {
      if (ev.type === 'state') {
        stateFrames.push({ tick: ev.tick, poses: new Map(ev.poses.map(p => [p.companionId, p])) });
      }
    }
    for (const ev of spar.events || []) {
      if (ev.type === 'decision' || ev.type === 'effect') {
        const srcId = ev.type === 'decision' ? ev.companionId : ev.sourceCompanionId;
        const poses = samplePoses(ev.tick);
        const pos = poses.get(srcId) || { x: 0, y: 0 };
        const who = names.get(srcId) || 'Companion';
        const moveId = ev.type === 'effect' ? ev.effectId : ev.actionId;
        const pandaMove = COACHING_ANIMALS.panda.variations.find(move => move.variationId === moveId);
        const isPolar = ['belly-slide', 'frost-flurry', 'flipper-parry', 'belly-slide-hit', 'frost-chill'].includes(moveId);
        const kind = pandaMove?.variationId ?? (isPolar
          ? 'polar'
          : ev.type === 'effect'
            ? ev.effectId
            : (ev.actionId === 'hotfix' ? 'hotfix' : ['dodge-sideways', 'retreat', 'spring-forward'].includes(ev.actionId) ? 'afterimage' : 'ripple'));
        const caption = ev.type === 'effect' && ev.effectId === 'ring-out'
          ? `${who} sends ${names.get(ev.targetCompanionId) || 'rival'} over the rim!`
          : ev.type === 'effect' && ev.effectId === 'decoy-hit'
            ? `${names.get(ev.targetCompanionId) || 'Companion'} fools ${who} with Afterimage!`
            : `${who} unleashes ${pandaMove?.label ?? moveId}!`;
        fxList.push({ tick: ev.tick, dur: 14, kind, x: pos.x, y: pos.y, caption });
      }
    }
    tick = 0;
    finishedReported = false;
    pausedForAgent = false;
    playing = true;
    lastTs = 0;
    onPauseChange?.(false);
    if (reducedMotion()) { finish(); return; }
    render();
    rafId = requestAnimationFrame(step);
  }

  function pause(forAgent = false) {
    if (!playing) return false;
    playing = false;
    pausedForAgent = forAgent;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = null;
    onPauseChange?.(forAgent);
    return true;
  }

  function resume() {
    if (!spar || playing || tick >= spar.durationTicks) return;
    pausedForAgent = false;
    playing = true;
    lastTs = 0;
    onPauseChange?.(false);
    rafId = requestAnimationFrame(step);
  }

  function stop() {
    playing = false;
    pausedForAgent = false;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = null;
  }

  return {
    load,
    pause,
    resume,
    stop,
    isActive: () => playing,
    isPausedForAgent: () => pausedForAgent,
  };
}
