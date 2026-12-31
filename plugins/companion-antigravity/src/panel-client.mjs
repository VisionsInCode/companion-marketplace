import { App, applyDocumentTheme, applyHostStyleVariables } from '@modelcontextprotocol/ext-apps';
import {
  applySvgWardrobe,
  DEFAULT_WARDROBE,
  describeWardrobeSummary,
  isWardrobeAuraUnlocked,
  normalizeWardrobe,
  syncSvgAura,
  WARDROBE_ACCENTS,
  WARDROBE_AURAS,
  WARDROBE_COATS,
  wardrobeEquals,
} from './wardrobe-style.mjs';
import { awardIcon, plasterArt } from '../assets/art/cartoon/awards.mjs';
import { CartoonAvatar as BearClassic } from '../assets/art/cartoon/bear.mjs';
import { CartoonAvatar as CatClassic } from '../assets/art/cartoon/cat.mjs';
import { CartoonAvatar as DogClassic } from '../assets/art/cartoon/dog.mjs';
import { CartoonAvatar as LionClassic } from '../assets/art/cartoon/lion.mjs';
import { CartoonAvatar as MouseClassic } from '../assets/art/cartoon/mouse.mjs';
import { CartoonAvatar as OctopusClassic } from '../assets/art/cartoon/octopus.mjs';
import { CartoonAvatar as OwlClassic } from '../assets/art/cartoon/owl.mjs';
import { CartoonAvatar as PandaClassic } from '../assets/art/cartoon/panda.mjs';
import { CartoonAvatar as PenguinClassic } from '../assets/art/cartoon/penguin.mjs';
import { CartoonAvatar as RabbitClassic } from '../assets/art/cartoon/rabbit.mjs';
import { CartoonAvatar as TigerClassic } from '../assets/art/cartoon/tiger.mjs';
import { IllustratedBrambleArt } from '../assets/art/illustrated/bramble.mjs';
import { IllustratedDogArt } from '../assets/art/illustrated/dog.mjs';
import { IllustratedEmberArt } from '../assets/art/illustrated/ember.mjs';
import { IllustratedKikiArt } from '../assets/art/illustrated/kiki.mjs';
import { IllustratedLionArt } from '../assets/art/illustrated/lion.mjs';
import { IllustratedMossArt } from '../assets/art/illustrated/moss.mjs';
import { IllustratedPandaArt } from '../assets/art/illustrated/panda.mjs';
import { IllustratedPebbleArt } from '../assets/art/illustrated/pebble.mjs';
import { IllustratedPenguinArt } from '../assets/art/illustrated/penguin.mjs';
import { IllustratedPipArt } from '../assets/art/illustrated/pip.mjs';
import { IllustratedTulaArt } from '../assets/art/illustrated/tula.mjs';
import { illustratedProps } from '../assets/art/illustrated/props.mjs';
import { createIllustratedMotion } from '../assets/art/illustrated-motion.mjs';
import { createMossMotion } from '../assets/art/moss-motion.mjs';
import { seasonalAppearance, seasonalHeadArt } from '../assets/art/seasonal-appearance.mjs';
import {
  animalCoachingInfo,
  COACHING_CUES,
  createMiniSparPlayer,
  createOfflineSparSimulation,
  createSparImageCache,
  keepsakeSvg,
  resolvePanelCoachingVariation,
} from './play-module.mjs';

const CLASSIC_AVATARS = {
  cat: CatClassic, dog: DogClassic, owl: OwlClassic, rabbit: RabbitClassic, lion: LionClassic,
  bear: BearClassic, tiger: TigerClassic, panda: PandaClassic, octopus: OctopusClassic, mouse: MouseClassic, penguin: PenguinClassic,
};

const ILLUSTRATED_AVATARS = {
  cat: IllustratedKikiArt,
  owl: IllustratedMossArt,
  dog: IllustratedDogArt,
  octopus: IllustratedTulaArt,
  bear: IllustratedBrambleArt,
  rabbit: IllustratedPipArt,
  tiger: IllustratedEmberArt,
  mouse: IllustratedPebbleArt,
  lion: IllustratedLionArt,
  panda: IllustratedPandaArt,
  penguin: IllustratedPenguinArt,
};

const ANIMAL_LABELS = {
  cat: 'Cat', dog: 'Dog', owl: 'Owl', rabbit: 'Rabbit', lion: 'Lion',
  bear: 'Bear', tiger: 'Tiger', panda: 'Panda', octopus: 'Octopus', mouse: 'Mouse', penguin: 'Penguin',
};

const AWARD_RANKS = ['trophy:gold', 'trophy:silver', 'trophy:bronze', 'medal:gold', 'medal:silver', 'medal:bronze'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

import { bindTouch, createShelf } from '../assets/art/interactions.mjs';
import { companionCharacter } from '../assets/art/characters.mjs';
import {
  DIARY_MILESTONES,
  storiesForAnimal,
  buildLocalJournalNotes,
  computeWeeklyMatchForm,
  matchFormLabel,
  pickHelperAnimal,
  formatCompactTokenCount,
  formatExactTokenCount,
  formatRequestCount,
  parseDiaryCount,
  parseDiaryTrainingCap,
} from './diary-storybook.mjs';
const $ = id => document.getElementById(id);

const app = new App({ name: 'Companion', version: '0.1.0' }, {});

const DEFAULT_REPLY_STYLE_TEXT = 'Before each reply in this chat, consider two or three ways to answer. Take into account what I just said, what we already know, and what I’m trying to do. Give me the one answer that feels most natural, useful, and honest. Be warm when it helps and direct when you disagree.';

let state = {
  profile: {
    companionName: 'Kiki',
    userName: '',
    avatarId: 'cat',
    look: 'illustrated',
    view: 'upper',
    season: 'auto',
    showAvatar: true,
    showMarks: true,
    keepDiary: true,
    wardrobe: { ...DEFAULT_WARDROBE },
    replyStyle: { enabled: false, text: DEFAULT_REPLY_STYLE_TEXT },
  },
  activity: { phase: 'idle', toolKind: null, toolLabel: null },
  marks: { shown: true, file: false, marks: [], worn: [] },
  diary: {
    enabled: true,
    today: { training: '0/20', play: '0/5', chats: '0', requests: '0', time: '0m' },
    week: { training: '0', play: '0', chats: '0', requests: '0', time: '0m' },
    allTime: { days: '0', training: '0', play: '0', time: '0m' },
    play: {
      todayPlay: 0, dailyPlayCap: 5, bond: 0, bondLevel: 1, bestStreak: 0,
      totalDrills: 0, totalSpars: 0, warmedUpThisWeek: false, keepsakes: [],
      unlockedCues: ['balanced'], scoutingNotes: [], draftCoaching: { variationId: null, cueId: null },
    },
    models: [],
  },
  versions: null,
  leagueOrigin: 'https://companionleague.dev',
};

let avatar = null;
let illustratedMotion = null;
const helperPets = new Map();
let mountedKey = '';
let lastWorking = false, toastRevision = 0;
let seasonalHead = null;
let drawnSeason = '';
let leagueData = null;
let leaguePairing = null;
let leagueLoading = false;
let leagueBusy = false;
let leagueActionStatus = '';
let leagueActionCopied = false;
let leagueShowShareUrl = false;
let leaguePollTimer = null;
let royaleTickTimer = null;
let lastRoyaleAutoPollMs = 0;
let lastRoyalePhase = '';
let royalePodiumRevealedMatchId = '';
let statePollTimer = null;
let stateRefreshInFlight = false;
let connected = false;
let lastToolCount = 0;
let profileEditSeq = 0;
let profileSaveInFlight = 0;
let wasAgentBusy = false;
let busySinceMs = 0;
let lastGestureLogMs = 0;
let playToastTimer = null;
let snackOverlayRaf = null;
let snackOverlayNode = null;
let selectedVariation = null;
let selectedCueId = null;
let trainStatusText = '';
let drillState = null;
let sparBusy = false;
let lastSparRival = null;
let lastSparCoachingTip = null;
let activeLeagueTab = 'royale';
let challengesData = null;
let challengesBusy = false;
let challengesStatus = '';
let sparChallengeStatus = '';
const snoozedChallenges = new Set();
const seenResultChallenges = new Set();
let lastChallengePollMs = 0;
let lastNervousToastMs = 0;
let moodTimer = null;
let prefNameDirty = false;
let prefNameStatus = '';
let prefReplyDraft = null;
let prefReplyStatus = '';
let prefCopyStatus = '';
let aboutBusy = false;
let aboutError = '';
let styleSyncNote = '';
let styleSaveInFlight = 0;
const reducedMotionMedia = window.matchMedia?.('(prefers-reduced-motion: reduce)');
const sparArtwork = createSparImageCache(async key => {
  if (!connected) return null;
  const res = await callTool('arena_art', { key });
  return res?.structuredContent?.dataUrl ?? null;
});
const sparPlayer = createMiniSparPlayer($('spar-canvas'), $('spar-caption'), $('spar-time'), {
  artwork: sparArtwork,
  reducedMotion: () => reducedMotionMedia?.matches === true,
  onFinish(spar) {
    const won = spar?.winnerCompanionId === spar?.participants?.[0]?.companionId;
    const name = state.profile.companionName || 'Companion';
    const rivalName = spar?.participants?.[1]?.name || 'rival';
    const info = animalCoachingInfo(state.profile.avatarId);
    playCompanionMood(won ? 'victory' : 'defeat', rivalName);
    lastSparCoachingTip = spar?.coachingTip ?? buildOfflineCoachingTip(spar, won, info);
    renderSparCoachingTip();
    void logPlay('spar', {
      score: won ? 5 : 3,
      streak: won ? 1 : 0,
      warmedUp: true,
      scoutingNote: info.scoutingNote,
    }, won ? `🏆 ${name} defeated ${rivalName}! Warmed up!` : `${name} finished the spar vs ${rivalName}. Warmed up!`);
    renderSparChallengeButton();
  },
  onPauseChange(forAgent) {
    $('spar-agent-ready').hidden = !forAgent;
  },
});

function applyHostTheme(ctx) {
  if (!ctx) return;
  if (ctx.theme) applyDocumentTheme(ctx.theme);
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
}

function safeHttpUrl(value) {
  if (typeof value !== 'string' || !value || value.length > 2048) return null;
  try {
    const u = new URL(value);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : null;
  } catch {
    return null;
  }
}

function safeReplayUrl(value) {
  const safe = safeHttpUrl(value);
  if (!safe || /[\u0000-\u001f\u007f-\u009f\s\\]/.test(safe) || safe.includes('..')) return null;
  try {
    const u = new URL(safe);
    if (u.username || u.password || u.hash) return null;
    if (!/^\/matches\/[A-Za-z0-9_-]{1,128}(?:\?t=\d{1,5})?$/.test(`${u.pathname}${u.search}`)) return null;
    return u.toString();
  } catch {
    return null;
  }
}

function formatDate(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return String(day ?? '');
  const [y, m, d] = day.split('-').map(Number);
  return `${d} ${MONTHS[m - 1] ?? ''} ${y}`;
}

const utcDateFmt = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const utcTimeFmt = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC' });
const localDateFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
const localTimeFmt = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
function formatLocalSchedule(iso) {
  const d = new Date(iso);
  if (!Number.isFinite(d.valueOf())) return String(iso ?? '');
  return `${localDateFmt.format(d)} · ${localTimeFmt.format(d)}`;
}

function formatCountdown(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSec / 86_400);
  const hours = Math.floor((totalSec % 86_400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = n => String(n).padStart(2, '0');
  if (days >= 1) return `${days}d ${hours}h ${mins}m`;
  if (hours >= 1) return `${hours}h ${pad(mins)}m ${pad(secs)}s`;
  return `${pad(mins)}:${pad(secs)}`;
}

function formatShortRemaining(ms) {
  const totalMin = Math.max(0, Math.floor(ms / 60_000));
  if (totalMin < 1) return '< 1m';
  const days = Math.floor(totalMin / (24 * 60));
  const hours = Math.floor((totalMin % (24 * 60)) / 60);
  const mins = totalMin % 60;
  if (days >= 1) return `${days}d ${hours}h`;
  if (hours >= 1) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

function computeRoyalePhase(lineup, settledMatch, nowMs) {
  if (settledMatch) return 'settled';
  if (!lineup) return 'none';
  const startMs = Date.parse(lineup.startsAt);
  const cutoffMs = Date.parse(lineup.cutoffAt);
  if (!Number.isFinite(startMs) || !Number.isFinite(cutoffMs)) return 'open';
  if (nowMs >= startMs) return 'settling';
  if (nowMs >= cutoffMs) return 'locked';
  return 'open';
}

function updateRoyaleClock(fromTick = false) {
  const btn = $('league-royale');
  const label = $('league-royale-label');
  const lineup = leagueData?.status === 'available' ? leagueData.lineup : null;
  const settledMatch = leagueData?.settledMatch ?? null;
  const nowMs = Date.now();
  const phase = computeRoyalePhase(lineup, settledMatch, nowMs);

  if (btn && label) {
    btn.classList.toggle('is-ready', phase === 'settled');
    btn.classList.toggle('is-countdown', phase === 'locked' || phase === 'settling');
    if (phase === 'settled') {
      label.textContent = '🏆 Watch Royale!';
    } else if (phase === 'settling') {
      label.textContent = '🔔 Royale live!';
    } else if (phase === 'locked' && lineup) {
      const rem = Date.parse(lineup.startsAt) - nowMs;
      label.textContent = `⏱️ Royale in ${rem < 3_600_000 ? formatCountdown(rem) : formatShortRemaining(rem)}`;
    } else {
      label.textContent = 'This week’s Royale';
    }
  }

  if (lineup) {
    const startMs = Date.parse(lineup.startsAt);
    const cutoffMs = Date.parse(lineup.cutoffAt);
    const startsEl = $('league-starts');
    const cutoffEl = $('league-cutoff');
    const countdownEl = $('league-countdown');
    const countdownOpenBtn = $('league-countdown-open');
    const publicUrl = safeHttpUrl(leagueData?.publicEventUrl);
    const resultCard = $('league-result-card');

    if (phase === 'settled' && settledMatch) {
      startsEl.textContent = `Finished · ${formatLocalSchedule(lineup.startsAt)}`;
      cutoffEl.className = 'league-closed-pill';
      cutoffEl.textContent = 'Entries closed · Battle Royale complete';
      countdownEl.hidden = true;
      countdownOpenBtn.hidden = true;
      resultCard.hidden = false;
      const revealed = royalePodiumRevealedMatchId === settledMatch.matchId;
      const spoilersEl = $('league-result-spoilers');
      const revealBtn = $('league-result-reveal');
      spoilersEl.hidden = !revealed;
      revealBtn.textContent = revealed ? 'Hide podium' : 'Reveal podium';
      revealBtn.setAttribute('aria-expanded', String(revealed));
      const compName = (leagueData?.link?.linked && leagueData.link.name) || state.profile?.name || 'Your companion';
      const ownEl = $('league-result-own');
      if (Number.isFinite(settledMatch.ownPlacement) && settledMatch.ownPlacement > 0) {
        ownEl.textContent = `${compName} finished #${settledMatch.ownPlacement}!`;
        ownEl.hidden = false;
      } else {
        ownEl.hidden = true;
      }
      const podiumEl = $('league-result-podium');
      const medals = ['🥇', '🥈', '🥉'];
      podiumEl.replaceChildren(...(settledMatch.podium ?? []).map((p, idx) => {
        const li = document.createElement('li');
        li.textContent = `${medals[idx] ?? `#${p.placement}`} ${p.name}`;
        return li;
      }));
      $('league-result-watch').disabled = !safeHttpUrl(settledMatch.replayUrl);
    } else if (phase === 'settling') {
      resultCard.hidden = true;
      startsEl.textContent = `Started ${formatLocalSchedule(lineup.startsAt)}`;
      cutoffEl.className = 'league-closed-pill';
      cutoffEl.textContent = 'Entries closed';
      countdownEl.hidden = false;
      countdownEl.textContent = '🔔 Battle Royale is starting…';
      countdownOpenBtn.hidden = !publicUrl;
    } else if (phase === 'locked') {
      resultCard.hidden = true;
      startsEl.textContent = `Starts ${formatLocalSchedule(lineup.startsAt)}`;
      cutoffEl.className = 'league-closed-pill';
      cutoffEl.textContent = 'Entries closed';
      countdownEl.hidden = false;
      countdownEl.textContent = `⏱️ Battle Royale starts in ${formatCountdown(startMs - nowMs)}`;
      countdownOpenBtn.hidden = !publicUrl;
    } else {
      resultCard.hidden = true;
      startsEl.textContent = `Starts ${formatLocalSchedule(lineup.startsAt)}`;
      cutoffEl.className = '';
      const rem = cutoffMs - nowMs;
      cutoffEl.textContent = rem > 0
        ? `Entries open · closes in ${rem < 3_600_000 ? formatCountdown(rem) : formatShortRemaining(rem)}`
        : `Entries close ${formatLocalSchedule(lineup.cutoffAt)}`;
      countdownEl.hidden = true;
      countdownOpenBtn.hidden = true;
    }

    if (fromTick && connected && !document.hidden && !leagueLoading) {
      const crossedBoundary = lastRoyalePhase && lastRoyalePhase !== phase && (phase === 'locked' || phase === 'settling');
      const needsPoll = phase === 'settling' && (nowMs - lastRoyaleAutoPollMs >= 15_000);
      if (crossedBoundary || needsPoll) {
        lastRoyaleAutoPollMs = nowMs;
        void refreshLeague();
      }
    }
    lastRoyalePhase = phase;
  }
}

function formatUtc(iso) {
  const d = new Date(iso);
  if (!Number.isFinite(d.valueOf())) return String(iso ?? '');
  return `${utcDateFmt.format(d)} · ${utcTimeFmt.format(d)} UTC`;
}

function toolActivityProps(activity) {
  if (!activity || activity.phase === 'idle') return { busy: false, activity: undefined, prop: '' };
  if (activity.phase === 'thinking') return { busy: true, activity: 'thinking', prop: '' };
  const map = { search: 'search', edit: 'edit', terminal: 'test', browser: 'search', read: 'search', subagent: 'edit' };
  return { busy: true, activity: 'working', prop: map[activity.toolKind] ?? '' };
}

function destroyAvatar() {
  artShelf.stop();
  lastWorking = false;
  stopPropOverlay();
  try { illustratedMotion?.destroy?.(); } catch {}
  try { avatar?.dispose?.(); } catch {}
  try { avatar?.destroy?.(); } catch {}
  illustratedMotion = null;
  avatar = null;
  seasonalHead = null;
  drawnSeason = '';
  mountedKey = '';
  $('avatar').replaceChildren();
}

function mountAvatarIfNeeded() {
  const { profile } = state;
  $('stage').hidden = !profile.showAvatar;
  $('avatar-scene').dataset.view = profile.view === 'head' ? 'head' : 'upper';
  if (!profile.showAvatar) {
    destroyAvatar();
    return;
  }

  const hasIllustrated = Object.hasOwn(ILLUSTRATED_AVATARS, profile.avatarId);
  const effectiveLook = hasIllustrated && profile.look === 'illustrated' ? 'illustrated' : 'classic';
  const key = `${profile.avatarId}:${effectiveLook}:${profile.view}`;

  if (key !== mountedKey) {
    destroyAvatar();
    mountedKey = key;
    const container = $('avatar');
    const reduced = reducedMotionMedia?.matches === true;

    if (effectiveLook === 'illustrated') {
      const Art = ILLUSTRATED_AVATARS[profile.avatarId];
      if (profile.avatarId === 'cat') {
        avatar = new Art(container);
        illustratedMotion = createIllustratedMotion({
          now: () => performance.now(),
          requestFrame: requestAnimationFrame,
          cancelFrame: cancelAnimationFrame,
          samplePose: (clip, progress, options) => avatar.samplePose(clip, progress, options),
          sampleSpeech: () => null,
          draw(clip, progress, options) {
            avatar.draw(clip, progress, options);
            syncSvgAura(avatar, state.profile.wardrobe, document);
            return avatar.svg?.dataset?.idleScene;
          },
        });
      } else {
        avatar = profile.avatarId === 'rabbit' ? new Art(container, profile.view) : new Art(container);
        illustratedMotion = createMossMotion({
          createMotion: createIllustratedMotion,
          species: profile.avatarId,
          now: () => performance.now(),
          requestFrame: requestAnimationFrame,
          cancelFrame: cancelAnimationFrame,
          sampleSpeech: () => null,
          draw(pose, options) {
            const scene = avatar.draw(pose, options);
            syncSvgAura(avatar, state.profile.wardrobe, document);
            if (profile.avatarId === 'panda') renderPandaPreviewStatus();
            return scene;
          },
        });
      }
      if (avatar.svg) avatar.svg.setAttribute('class', 'cartoon-svg');
    } else {
      const Classic = CLASSIC_AVATARS[profile.avatarId] || CatClassic;
      avatar = new Classic(container, { avatarView: profile.view === 'head' ? 'head' : 'upper' });
      if (avatar.svg) avatar.svg.setAttribute('class', 'cartoon-svg');
    }
  }

  // Apply live activity with full working/thinking/idle poses, laptop, glasses, and tool props
  const { busy, activity: mode, prop } = toolActivityProps(state.activity);
  const toolCount = Number.isSafeInteger(state.activity?.toolCount) ? state.activity.toolCount : 0;
  const reduced = reducedMotionMedia?.matches === true;
  if (illustratedMotion) {
    const completedTurn = lastWorking && !busy;
    lastWorking = busy;
    const motionOpts = {
      visible: !document.hidden,
      intent: busy ? 'work' : 'idle',
      activity: mode,
      prop: busy && mode === 'working' ? prop : '',
      toolCount: busy ? toolCount : 0,
      view: profile.view === 'head' ? 'head' : 'upper',
      reducedMotion: reduced,
      speaking: false,
      waitingForUser: false,
      waitingMoves: true,
      attentionSeen: true,
      finishing: false,
      completedTurn,
      awaitingStatus: false,
    };
    if (profile.avatarId !== 'cat') {
      illustratedMotion.set({ ...motionOpts, activityIdle: !busy, previewBlocked: busy, reportsActivity: false });
    } else {
      illustratedMotion.set(motionOpts);
    }
  } else if (avatar?.setBusy) {
    avatar.setBusy(busy ? mode : null, prop, toolCount > lastToolCount);
    avatar.setIdle?.(!busy && !document.hidden);
  }
  lastToolCount = toolCount;

  // Apply seasonal headwear + snow
  const w = normalizeWardrobe(profile.wardrobe);
  $('stage').dataset.accent = w.accent;
  applySvgWardrobe(avatar, w, document);
  const season = seasonalAppearance(profile.season ?? 'auto', new Date());
  $('season-snow').hidden = season === 'off' || document.hidden;
  if (season !== drawnSeason && avatar) {
    seasonalHead?.remove?.();
    seasonalHead = null;
    drawnSeason = season;
    const art = seasonalHeadArt(season, profile.avatarId);
    if (art) {
      const host = avatar.anchors?.headwear ?? avatar.parts?.head;
      if (host) {
        const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        g.setAttribute('class', 'season-head');
        g.setAttribute('aria-hidden', 'true');
        g.setAttribute('data-season', season);
        g.insertAdjacentHTML('beforeend', art);
        host.appendChild(g);
        seasonalHead = g;
      }
    }
    illustratedMotion?.redraw?.();
  }

  // Apply worn plaster
  const plaster = profile.showMarks ? (state.marks?.worn ?? []).find(w => w.kind === 'plaster') : null;
  if (avatar) {
    if (illustratedMotion && avatar.anchors?.plaster) {
      const existing = avatar.plaster;
      if ((existing?.dataset?.mark ?? null) !== (plaster?.id ?? null)) {
        existing?.remove?.();
        avatar.plaster = null;
        if (plaster) {
          const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
          g.setAttribute('data-mark', plaster.id);
          g.setAttribute('class', 'battle-plaster');
          g.setAttribute('role', 'button');
          g.setAttribute('tabindex', '0');
          g.insertAdjacentHTML('beforeend', plasterArt('#3e2928'));
          g.addEventListener('click', () => openDrawer('marks', plaster.id));
          avatar.anchors.plaster.appendChild(g);
          avatar.plaster = g;
        }
      }
    } else if (avatar.setPlaster) {
      avatar.setPlaster(plaster?.id ?? null, seasonalHead);
    }
  }
}

function formatChallengeExpiryShort(iso) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '48h window';
  const hrs = Math.ceil((ms - Date.now()) / 3_600_000);
  if (hrs <= 0) return 'Expired';
  return hrs === 1 ? '1h left' : `${hrs}h left`;
}

function findPendingChallengeForRival(rivalId) {
  if (!rivalId || !challengesData) return null;
  const all = [...(challengesData.outgoing ?? []), ...(challengesData.incoming ?? [])];
  return all.find(c => c.status === 'pending' && (c.targetCompanionId === rivalId || c.challengerCompanionId === rivalId)) ?? null;
}

function findRivalryRecord(rivalId) {
  if (!rivalId || !challengesData) return null;
  const fromList = (challengesData.rivalries ?? []).find(r => r.rivalCompanionId === rivalId);
  if (fromList) return { wins: fromList.wins, losses: fromList.losses, totalMatches: fromList.totalMatches };
  const fromRivals = (challengesData.rivals ?? []).find(r => r.companionId === rivalId)?.headToHead;
  if (fromRivals && fromRivals.totalMatches > 0) return fromRivals;
  return null;
}

function formatRecordShort(rec) {
  if (!rec || rec.totalMatches <= 0) return 'Never played';
  return `${rec.wins}W · ${rec.losses}L`;
}

function getUnseenCompletedChallenges() {
  const recent = challengesData?.recent ?? [];
  const cutoffMs = Date.now() - 24 * 3_600_000;
  return recent.filter(ch => {
    if (ch.status !== 'accepted' || !ch.matchUrl || seenResultChallenges.has(ch.challengeId)) return false;
    const ts = Date.parse(ch.createdAt || '');
    return !Number.isFinite(ts) || ts >= cutoffMs;
  });
}

function playCompanionMood(mood, rivalName = '', record = null) {
  const el = $('avatar');
  if (!el || !state.profile.showAvatar) return;
  clearTimeout(moodTimer);
  el.dataset.mood = '';
  void el.offsetWidth;
  if (!reducedMotionMedia?.matches) {
    el.dataset.mood = mood;
    if (mood === 'victory') {
      illustratedMotion?.playReaction?.('highfive');
      spawnStagePop('🏆✨', 50, 26);
    } else if (mood === 'defeat') {
      spawnStagePop('💦', 54, 30);
    } else if (mood === 'nervous') {
      spawnStagePop('😅💦', 58, 28);
    }
    moodTimer = setTimeout(() => { el.dataset.mood = ''; }, 950);
  }
  if (mood === 'nervous' && rivalName && record) {
    const nowMs = Date.now();
    if (nowMs - lastNervousToastMs >= 3500) {
      lastNervousToastMs = nowMs;
      const name = state.profile.companionName || 'Companion';
      showPlayToast(`${name} looks nervous facing ${rivalName} (${record.wins}W · ${record.losses}L)…`);
    }
  }
}

function maybeReactNervousToRival(rivalId, rivalName, explicitRecord = null) {
  const rec = explicitRecord ?? findRivalryRecord(rivalId);
  if (!rec || rec.losses < 2 || rec.losses <= rec.wins) return;
  playCompanionMood('nervous', rivalName, rec);
}

function buildOfflineCoachingTip(spar, won, info) {
  const rivalName = spar?.participants?.[1]?.name || 'your rival';
  const alt = info.variations.find(v => v.variationId !== activeVariation(info).variationId) ?? null;
  if (won) {
    return {
      headline: `${state.profile.companionName || 'Companion'} controlled the ring`,
      advice: alt
        ? `Great pace against ${rivalName}! Keep this setup, or test ${alt.label} next spar.`
        : `Great pace against ${rivalName}! Your timing looked sharp.`,
      recommendedVariationId: alt?.variationId ?? null,
      recommendedVariationLabel: alt?.label ?? null,
    };
  }
  return {
    headline: `${rivalName} took the key exchanges`,
    advice: alt
      ? `Try Wait for a heavy move or switch to ${alt.label} before your rematch with ${rivalName}.`
      : `Try Wait for a heavy move to counter ${rivalName}'s opener on the rematch.`,
    recommendedCueId: 'heavy-commit',
    recommendedCueLabel: 'Wait for a heavy move',
    recommendedVariationId: alt?.variationId ?? null,
    recommendedVariationLabel: alt?.label ?? null,
  };
}

function renderSparCoachingTip() {
  const card = $('spar-tip-card');
  if (!card) return;
  const tip = lastSparCoachingTip;
  if (!tip?.headline || !tip?.advice) {
    card.hidden = true;
    return;
  }
  card.hidden = false;
  $('spar-tip-headline').textContent = `🎯 ${tip.headline}`;
  $('spar-tip-advice').textContent = tip.advice;
  const applyBtn = $('spar-tip-apply');
  const unlockedCues = new Set(state.diary?.play?.unlockedCues ?? ['balanced']);
  const canApplyCue = Boolean(tip.recommendedCueId && unlockedCues.has(tip.recommendedCueId));
  const info = animalCoachingInfo(state.profile.avatarId);
  const canApplyVar = Boolean(tip.recommendedVariationId && info.variations.some(v => v.variationId === tip.recommendedVariationId));
  applyBtn.hidden = !canApplyCue && !canApplyVar;
  applyBtn.textContent = canApplyVar && tip.recommendedVariationLabel
    ? `Try ${tip.recommendedVariationLabel}`
    : canApplyCue && tip.recommendedCueLabel
      ? `Use ${tip.recommendedCueLabel}`
      : 'Use tip';
}

function renderChallengeEnvelope() {
  const act = state.activity;
  const busy = act?.phase === 'thinking' || act?.phase === 'working';
  const incoming = (challengesData?.incoming ?? []).filter(c => c.status === 'pending' && !snoozedChallenges.has(c.challengeId));
  const newResults = getUnseenCompletedChallenges();
  const btn = $('challenge-envelope');
  const totalBadge = incoming.length + newResults.length;
  const shouldShow = !busy && state.profile.showAvatar && totalBadge > 0;
  btn.hidden = !shouldShow;
  if (shouldShow) {
    const isIncoming = incoming.length > 0;
    btn.dataset.kind = isIncoming ? 'incoming' : 'result';
    $('challenge-envelope-label').textContent = isIncoming ? 'Challenge' : 'Result!';
    $('challenge-envelope-count').textContent = String(isIncoming ? incoming.length : newResults.length);
    if (isIncoming) {
      const first = incoming[0];
      btn.title = incoming.length === 1
        ? `${first.challengerName} wants to challenge your companion!`
        : `${incoming.length} friendly challenges waiting`;
    } else {
      const latest = newResults[0];
      const ownId = challengesData?.companionId;
      const won = ownId && latest.winnerCompanionId === ownId;
      btn.title = won
        ? `${state.profile.companionName || 'Companion'} defeated ${latest.challengerCompanionId === ownId ? latest.targetName : latest.challengerName}!`
        : `Match finished: ${latest.challengerName} vs ${latest.targetName}`;
    }
    btn.style.top = $('warmed-badge').hidden ? '10px' : '40px';
  }
  const tabBadge = $('league-tab-ch-badge');
  if (tabBadge) {
    tabBadge.hidden = totalBadge === 0;
    tabBadge.textContent = String(totalBadge);
  }
}

function renderSparChallengeButton() {
  const btn = $('spar-challenge-btn');
  const statusEl = $('spar-challenge-status');
  statusEl.textContent = sparChallengeStatus;
  const linked = Boolean((leagueData?.link?.linked && !leagueData?.link?.authExpired) || (challengesData?.linked && !challengesData?.authExpired));
  const rival = lastSparRival;
  if (!linked || !rival?.companionId || rival.companionId.startsWith('spar-')) {
    btn.hidden = true;
    return;
  }
  const existing = findPendingChallengeForRival(rival.companionId);
  const rec = findRivalryRecord(rival.companionId);
  const capped = (challengesData?.activePendingOutgoing ?? 0) >= (challengesData?.maxPendingOutgoing ?? 3);
  btn.hidden = false;
  if (existing) {
    btn.disabled = false;
    btn.textContent = existing.targetCompanionId === challengesData?.companionId
      ? `Accept ${rival.name}`
      : `Pending · ${rival.name}`;
    btn.dataset.pending = 'true';
  } else if (capped) {
    btn.disabled = true;
    btn.textContent = '3/3 pending';
    delete btn.dataset.pending;
  } else {
    btn.disabled = challengesBusy;
    btn.textContent = rec && rec.totalMatches > 0 ? `⚔️ Rematch ${rival.name}` : `⚔️ Challenge ${rival.name}`;
    delete btn.dataset.pending;
  }
}

function appendHarnessPills(container, harnesses) {
  const labels = { antigravity: 'Antigravity', codex: 'Codex', copilot: 'Copilot' };
  for (const h of harnesses ?? []) {
    if (!labels[h]) continue;
    const pill = document.createElement('span');
    pill.className = `league-harness league-harness-${h}`;
    pill.textContent = labels[h];
    container.append(pill);
  }
}

function appendRecordChip(container, rec) {
  const chip = document.createElement('span');
  chip.className = 'record-chip';
  if (rec && rec.totalMatches > 0) {
    if (rec.losses > rec.wins) chip.classList.add('record-chip-trailing');
    else if (rec.wins > rec.losses) chip.classList.add('record-chip-leading');
    chip.textContent = `${rec.wins}W · ${rec.losses}L`;
  } else {
    chip.textContent = 'Never played';
  }
  container.append(chip);
}

function renderChallengesDrawer() {
  if ($('league-drawer').hidden || activeLeagueTab !== 'challenges') return;
  $('league-refresh').disabled = challengesBusy || leagueLoading || leagueBusy;
  $('challenges-status').textContent = challengesStatus;
  const data = challengesData;
  const linked = Boolean(data?.linked && !data?.authExpired);
  const compName = state.profile.companionName || 'Companion';
  const incoming = (data?.incoming ?? []).filter(c => c.status === 'pending');
  const outgoing = (data?.outgoing ?? []).filter(c => c.status === 'pending');
  const recent = (data?.recent ?? []).filter(c => c.status === 'accepted');
  const maxOut = data?.maxPendingOutgoing ?? 3;

  // Mark unseen completed results as seen once opened on Challenges tab
  for (const ch of recent) seenResultChallenges.add(ch.challengeId);
  renderChallengeEnvelope();

  // Open to challenges opt-in card
  const openCard = $('challenges-open-card');
  openCard.hidden = !linked;
  if (linked) {
    const isOpen = data?.openToChallenges === true;
    openCard.dataset.open = isOpen ? 'true' : 'false';
    $('challenges-open-dot').dataset.open = isOpen ? 'true' : 'false';
    $('challenges-open-label').textContent = `Open to challenges · ${isOpen ? 'ON' : 'OFF'}`;
    $('challenges-open-note').textContent = isOpen
      ? `Other coaches across Codex, Antigravity & Copilot can challenge ${compName}.`
      : `Turn on so other coaches can challenge ${compName} between weekly Royales.`;
    const toggleBtn = $('challenges-open-toggle');
    toggleBtn.disabled = challengesBusy;
    toggleBtn.textContent = isOpen ? 'Turn OFF' : 'Turn ON';
  }

  $('challenges-outgoing-head').textContent = `Outgoing (${outgoing.length}/${maxOut})`;
  $('challenges-no-incoming').hidden = incoming.length > 0;
  $('challenges-no-outgoing').hidden = outgoing.length > 0;

  $('challenges-incoming').replaceChildren(...incoming.map(ch => {
    const li = document.createElement('li');
    li.className = 'challenge-item';
    const head = document.createElement('div');
    head.className = 'challenge-item-head';
    const title = document.createElement('span');
    title.className = 'challenge-item-title';
    title.textContent = `${ch.challengerName} wants to challenge ${ch.targetName}!`;
    const exp = document.createElement('span');
    exp.className = 'challenge-item-meta';
    exp.textContent = formatChallengeExpiryShort(ch.expiresAt);
    head.append(title, exp);
    const meta = document.createElement('div');
    meta.className = 'challenge-item-meta';
    meta.textContent = [ch.challengerCoachName && `Coached by ${ch.challengerCoachName}`, ch.arenaName].filter(Boolean).join(' · ');
    const actions = document.createElement('div');
    actions.className = 'challenge-item-actions';
    const viewBtn = document.createElement('button');
    viewBtn.type = 'button';
    viewBtn.className = 'play-pill play-pill-accent';
    viewBtn.textContent = 'Accept & Watch';
    viewBtn.addEventListener('click', () => { void openExternalLink(ch.challengeUrl); });
    const laterBtn = document.createElement('button');
    laterBtn.type = 'button';
    laterBtn.className = 'subtle-btn';
    laterBtn.textContent = 'Later';
    laterBtn.addEventListener('click', () => {
      snoozedChallenges.add(ch.challengeId);
      renderChallengeEnvelope();
      closeDrawers();
    });
    actions.append(viewBtn, laterBtn);
    if (!ch.localOnly && ch.canDecline) {
      const decBtn = document.createElement('button');
      decBtn.type = 'button';
      decBtn.className = 'subtle-btn';
      decBtn.disabled = challengesBusy;
      decBtn.textContent = 'Decline';
      decBtn.addEventListener('click', () => { void handleDeclineChallenge(ch.challengeId); });
      actions.append(decBtn);
    }
    li.append(head, meta, actions);
    return li;
  }));

  // Available opponents (open to challenges)
  const oppGroup = $('challenges-opponents-group');
  oppGroup.hidden = !linked;
  if (linked) {
    const rivals = Array.isArray(data?.rivals) ? data.rivals : [];
    $('challenges-opponents-head').textContent = `Available opponents (${rivals.length})`;
    $('challenges-no-opponents').hidden = rivals.length > 0;
    const capped = outgoing.length >= maxOut;
    $('challenges-opponents').replaceChildren(...rivals.map(r => {
      const li = document.createElement('li');
      li.className = 'opponent-row';
      const main = document.createElement('div');
      main.className = 'opponent-main';
      const thumb = document.createElement('div');
      thumb.className = 'opponent-thumb';
      renderPortraitThumb(thumb, r.portraitKey, r.name);
      const meta = document.createElement('div');
      meta.className = 'opponent-meta';
      const nameRow = document.createElement('div');
      nameRow.className = 'opponent-name-row';
      const nameSpan = document.createElement('span');
      nameSpan.textContent = r.name;
      nameRow.append(nameSpan);
      appendHarnessPills(nameRow, r.harnesses);
      const sub = document.createElement('div');
      sub.className = 'opponent-sub';
      const coachSpan = document.createElement('span');
      coachSpan.textContent = r.coachName ? `by ${r.coachName}` : '';
      sub.append(coachSpan);
      appendRecordChip(sub, r.headToHead);
      meta.append(nameRow, sub);
      main.append(thumb, meta);

      const pending = r.pendingChallenge ?? findPendingChallengeForRival(r.companionId);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tile-challenge-btn';
      btn.style.flex = 'none';
      if (pending) {
        const isIncoming = pending.direction === 'incoming' || pending.targetCompanionId === data.companionId;
        btn.dataset.pending = 'true';
        btn.textContent = isIncoming ? 'Accept' : 'Pending';
        btn.addEventListener('click', () => { void openExternalLink(pending.challengeUrl); });
      } else if (capped) {
        btn.disabled = true;
        btn.textContent = '3/3';
      } else {
        const hasPlayed = Boolean(r.headToHead && r.headToHead.totalMatches > 0);
        btn.disabled = challengesBusy;
        btn.textContent = hasPlayed ? 'Rematch' : '⚔️ Challenge';
        btn.addEventListener('mouseenter', () => { maybeReactNervousToRival(r.companionId, r.name, r.headToHead); });
        btn.addEventListener('focus', () => { maybeReactNervousToRival(r.companionId, r.name, r.headToHead); });
        btn.addEventListener('click', () => {
          maybeReactNervousToRival(r.companionId, r.name, r.headToHead);
          void handleSendChallenge(r.companionId, r.name, 'challenges');
        });
      }
      li.append(main, btn);
      return li;
    }));
  }

  $('challenges-outgoing').replaceChildren(...outgoing.map(ch => {
    const li = document.createElement('li');
    li.className = 'challenge-item';
    const head = document.createElement('div');
    head.className = 'challenge-item-head';
    const title = document.createElement('span');
    title.className = 'challenge-item-title';
    title.textContent = `${ch.challengerName} → ${ch.targetName}`;
    const exp = document.createElement('span');
    exp.className = 'challenge-item-meta';
    exp.textContent = formatChallengeExpiryShort(ch.expiresAt);
    head.append(title, exp);
    const meta = document.createElement('div');
    meta.className = 'challenge-item-meta';
    meta.textContent = [
      ch.targetCoachName && `Coached by ${ch.targetCoachName}`,
      ch.arenaName,
      ch.isSeededTarget ? 'Ready to accept on site' : 'Waiting for reply',
    ].filter(Boolean).join(' · ');
    const actions = document.createElement('div');
    actions.className = 'challenge-item-actions';
    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.className = 'small-btn';
    openBtn.textContent = ch.isSeededTarget ? `Open (${ch.targetName} ready)` : 'Open';
    openBtn.addEventListener('click', () => { void openExternalLink(ch.challengeUrl); });
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'subtle-btn';
    cancelBtn.disabled = challengesBusy;
    cancelBtn.textContent = 'Cancel';
    cancelBtn.addEventListener('click', () => { void handleDeclineChallenge(ch.challengeId); });
    actions.append(openBtn, cancelBtn);
    li.append(head, meta, actions);
    return li;
  }));

  // Rivalries & recent completed results with Watch replay + Rematch
  const rivalries = Array.isArray(data?.rivalries) ? data.rivalries : [];
  const recentGroup = $('challenges-recent-group');
  recentGroup.hidden = rivalries.length === 0 && recent.length === 0;
  if (!recentGroup.hidden) {
    const ownId = data?.companionId;
    const capped = outgoing.length >= maxOut;
    const seenRivalIds = new Set();
    const items = [];
    for (const r of rivalries.slice(0, 8)) {
      if (r.rivalCompanionId) seenRivalIds.add(r.rivalCompanionId);
      const li = document.createElement('li');
      li.className = 'challenge-item';
      const head = document.createElement('div');
      head.className = 'opponent-name-row';
      const title = document.createElement('span');
      title.className = 'challenge-item-title';
      title.textContent = `${r.rivalName} · ${r.wins}W – ${r.losses}L`;
      head.append(title);
      if (Array.isArray(r.rivalHarnesses) && r.rivalHarnesses.length > 0) {
        appendHarnessPills(head, r.rivalHarnesses);
      }
      const actions = document.createElement('div');
      actions.className = 'challenge-item-actions';
      if (r.lastMatchUrl) {
        const watchBtn = document.createElement('button');
        watchBtn.type = 'button';
        watchBtn.className = 'subtle-btn';
        watchBtn.textContent = 'Watch replay';
        watchBtn.addEventListener('click', () => { void openExternalLink(r.lastMatchUrl); });
        actions.append(watchBtn);
      }
      if (linked) {
        const pending = r.pendingChallenge ?? findPendingChallengeForRival(r.rivalCompanionId);
        if (pending) {
          const pendingBtn = document.createElement('button');
          pendingBtn.type = 'button';
          pendingBtn.className = 'small-btn';
          pendingBtn.textContent = pending.direction === 'incoming' ? 'Accept' : 'Pending';
          pendingBtn.addEventListener('click', () => { void openExternalLink(pending.challengeUrl); });
          actions.append(pendingBtn);
        } else if (!capped && r.rivalCompanionId) {
          const rematchBtn = document.createElement('button');
          rematchBtn.type = 'button';
          rematchBtn.className = 'small-btn';
          rematchBtn.disabled = challengesBusy;
          rematchBtn.textContent = 'Rematch';
          rematchBtn.addEventListener('click', () => {
            maybeReactNervousToRival(r.rivalCompanionId, r.rivalName, r);
            void handleSendChallenge(r.rivalCompanionId, r.rivalName, 'challenges');
          });
          actions.append(rematchBtn);
        }
      }
      li.append(head, actions);
      items.push(li);
    }
    for (const ch of recent.slice(0, 6)) {
      const rivalId = ch.challengerCompanionId === ownId ? ch.targetCompanionId : ch.challengerCompanionId;
      if (rivalId && seenRivalIds.has(rivalId)) continue;
      const li = document.createElement('li');
      li.className = 'challenge-item';
      const rivalName = ch.challengerCompanionId === ownId ? ch.targetName : ch.challengerName;
      const won = Boolean(ownId && ch.winnerCompanionId === ownId);
      const title = document.createElement('span');
      title.className = 'challenge-item-title';
      title.textContent = won
        ? `🏆 ${compName} defeated ${rivalName}!`
        : `${ch.winnerName || rivalName} won vs ${compName}`;
      const actions = document.createElement('div');
      actions.className = 'challenge-item-actions';
      if (ch.matchUrl) {
        const watchBtn = document.createElement('button');
        watchBtn.type = 'button';
        watchBtn.className = 'small-btn';
        watchBtn.textContent = 'Watch replay';
        watchBtn.addEventListener('click', () => { void openExternalLink(ch.matchUrl); });
        actions.append(watchBtn);
      }
      if (linked && rivalId && !capped && !findPendingChallengeForRival(rivalId)) {
        const rematchBtn = document.createElement('button');
        rematchBtn.type = 'button';
        rematchBtn.className = 'subtle-btn';
        rematchBtn.disabled = challengesBusy;
        rematchBtn.textContent = 'Rematch';
        rematchBtn.addEventListener('click', () => { void handleSendChallenge(rivalId, rivalName, 'challenges'); });
        actions.append(rematchBtn);
      }
      li.append(title, actions);
      items.push(li);
    }
    $('challenges-recent').replaceChildren(...items);
  }
}

function renderMyLeagueTab() {
  if ($('league-drawer').hidden || activeLeagueTab !== 'myleague') return;
  const rivalries = Array.isArray(challengesData?.rivalries) ? challengesData.rivalries : [];
  const linked = Boolean((leagueData?.link?.linked && !leagueData?.link?.authExpired) || (challengesData?.linked && !challengesData?.authExpired));
  const capped = (challengesData?.activePendingOutgoing ?? 0) >= (challengesData?.maxPendingOutgoing ?? 3);

  $('myleague-no-rivalries').hidden = rivalries.length > 0;
  $('myleague-rivalries').replaceChildren(...rivalries.map(r => {
    const li = document.createElement('li');
    li.className = 'opponent-row';
    const main = document.createElement('div');
    main.className = 'opponent-main';
    const thumb = document.createElement('div');
    thumb.className = 'opponent-thumb';
    renderPortraitThumb(thumb, r.rivalPortraitKey, r.rivalName);
    const meta = document.createElement('div');
    meta.className = 'opponent-meta';
    const nameRow = document.createElement('div');
    nameRow.className = 'opponent-name-row';
    const nameSpan = document.createElement('span');
    nameSpan.textContent = r.rivalName;
    nameRow.append(nameSpan);
    appendHarnessPills(nameRow, r.rivalHarnesses);
    const sub = document.createElement('div');
    sub.className = 'opponent-sub';
    appendRecordChip(sub, r);
    if (r.lastMatchUrl) {
      const replayBtn = document.createElement('button');
      replayBtn.type = 'button';
      replayBtn.className = 'subtle-btn';
      replayBtn.style.minHeight = '20px';
      replayBtn.style.padding = '0 5px';
      replayBtn.style.fontSize = '10px';
      replayBtn.textContent = 'Replay';
      replayBtn.addEventListener('click', () => { void openExternalLink(r.lastMatchUrl); });
      sub.append(replayBtn);
    }
    meta.append(nameRow, sub);
    main.append(thumb, meta);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tile-challenge-btn';
    btn.style.flex = 'none';
    const pending = r.pendingChallenge ?? findPendingChallengeForRival(r.rivalCompanionId);
    if (pending) {
      btn.dataset.pending = 'true';
      btn.textContent = pending.direction === 'incoming' ? 'Accept' : 'Pending';
      btn.addEventListener('click', () => { void openExternalLink(pending.challengeUrl); });
    } else if (!linked || capped) {
      btn.disabled = true;
      btn.textContent = capped ? '3/3' : 'Link';
    } else {
      btn.disabled = challengesBusy;
      btn.textContent = 'Rematch';
      btn.addEventListener('mouseenter', () => { maybeReactNervousToRival(r.rivalCompanionId, r.rivalName, r); });
      btn.addEventListener('click', () => {
        maybeReactNervousToRival(r.rivalCompanionId, r.rivalName, r);
        void handleSendChallenge(r.rivalCompanionId, r.rivalName, 'challenges');
      });
    }
    li.append(main, btn);
    return li;
  }));

  const marks = state.marks?.marks ?? [];
  $('myleague-no-marks').hidden = marks.length > 0;
  $('myleague-marks').replaceChildren(...marks.slice(0, 8).map(mark => {
    const li = document.createElement('li');
    const icon = document.createElement('span');
    icon.className = 'battle-mark-icon';
    icon.innerHTML = awardIcon(mark.kind, mark.tier);
    const body = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = `${mark.label} · ${mark.event}`;
    const meta = document.createElement('div');
    meta.className = 'muted';
    meta.textContent = [formatDate(mark.date), mark.result].filter(Boolean).join(' · ');
    body.append(title, meta);
    const replayHref = safeReplayUrl(mark.replayUrl);
    if (replayHref) {
      const wrap = document.createElement('div');
      wrap.className = 'battle-mark-replay';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'battle-mark-replay-btn';
      btn.textContent = 'Watch replay';
      btn.addEventListener('click', () => { void openExternalLink(replayHref); });
      wrap.append(btn);
      body.append(wrap);
    }
    li.append(icon, body);
    return li;
  }));

  const lifeSummary = leagueData?.lifeSummary;
  const lifeGroup = $('myleague-life-group');
  if (lifeGroup) {
    lifeGroup.hidden = false;
    if (lifeSummary) {
      const bits = [];
      if (lifeSummary.trickLearned) bits.push('Trick learned ✓');
      if (lifeSummary.equippedKeepsake) bits.push(`Keepsake: ${lifeSummary.equippedKeepsake}`);
      if (lifeSummary.sharedDaysCount > 0) bits.push(`${lifeSummary.sharedDaysCount} shared ${lifeSummary.sharedDaysCount === 1 ? 'day' : 'days'}`);
      $('myleague-life-summary').textContent = bits.length > 0 ? bits.join(' · ') : 'Ready to play in the storybook den.';
    } else {
      $('myleague-life-summary').textContent = 'Play mini-games, collect keepsakes, and unlock diary memories on Companion League.';
    }
  }

  const profileUrl = safeHttpUrl(leagueData?.link?.profileUrl);
  $('myleague-open-profile').hidden = !profileUrl;
  $('myleague-sync-btn').hidden = !linked;
  $('myleague-sync-btn').disabled = leagueBusy;
}

async function handleToggleOpenToChallenges() {
  if (!connected || challengesBusy || !challengesData?.linked) return;
  const next = !(challengesData.openToChallenges === true);
  challengesBusy = true;
  challengesStatus = next ? 'Opening to friendly challenges…' : 'Closing friendly challenges…';
  renderChallengesDrawer();
  try {
    const res = await callTool('challenge_open', { openToChallenges: next });
    const payload = res?.structuredContent;
    if (payload?.challenges) challengesData = payload.challenges;
    if (payload?.result?.status === 'ok') {
      const openNow = payload.result.openToChallenges === true;
      challengesStatus = openNow
        ? '✓ Open to challenges! Other coaches can now challenge your companion.'
        : 'Open to challenges turned OFF. Past rivals can still request a rematch.';
      showPlayToast(openNow ? '🟢 Open to challenges ON' : 'Open to challenges OFF');
    } else {
      challengesStatus = payload?.result?.reason || 'Could not update availability.';
    }
  } catch {
    challengesStatus = 'Could not reach Companion League.';
  } finally {
    challengesBusy = false;
    renderAll();
  }
}

async function refreshChallenges({ includeRivals = false, silent = false } = {}) {
  if (!connected) return;
  lastChallengePollMs = Date.now();
  if (!silent) {
    challengesBusy = true;
    renderChallengesDrawer();
  }
  try {
    const res = await callTool('challenges_list', { includeRivals });
    if (res?.structuredContent) {
      challengesData = res.structuredContent;
    }
  } catch {
    if (!silent) challengesStatus = 'Could not reach Companion League.';
  } finally {
    if (!silent) challengesBusy = false;
    renderChallengeEnvelope();
    renderChallengesDrawer();
    renderMyLeagueTab();
    renderSparChallengeButton();
    if (!$('league-drawer').hidden && activeLeagueTab === 'royale') renderLeague();
  }
}

async function handleSendChallenge(targetCompanionId, targetName, source = 'challenges') {
  if (!connected || challengesBusy || !targetCompanionId) return;
  challengesBusy = true;
  if (source === 'league') leagueActionStatus = `Sending challenge to ${targetName || 'rival'}…`;
  else if (source === 'spar') sparChallengeStatus = `Sending challenge to ${targetName || 'rival'}…`;
  else challengesStatus = `Sending challenge to ${targetName || 'rival'}…`;
  renderAll();
  try {
    const res = await callTool('challenge_send', { targetCompanionId });
    const payload = res?.structuredContent;
    if (payload?.challenges) challengesData = payload.challenges;
    const r = payload?.result;
    let msg = 'Could not send challenge.';
    if (r?.status === 'created') {
      msg = `✓ Challenge sent to ${targetName || r.challenge?.targetName || 'rival'}! (48h)`;
      showPlayToast(msg);
    } else if (r?.reason) {
      msg = r.reason;
    }
    if (source === 'league') { leagueActionStatus = msg; leagueActionCopied = r?.status === 'created'; }
    else if (source === 'spar') sparChallengeStatus = msg;
    else challengesStatus = msg;
  } catch {
    const msg = 'Could not reach Companion League.';
    if (source === 'league') leagueActionStatus = msg;
    else if (source === 'spar') sparChallengeStatus = msg;
    else challengesStatus = msg;
  } finally {
    challengesBusy = false;
    renderAll();
  }
}

async function handleDeclineChallenge(challengeId) {
  if (!connected || challengesBusy || !challengeId) return;
  challengesBusy = true;
  challengesStatus = 'Updating challenge…';
  renderChallengesDrawer();
  try {
    const res = await callTool('challenge_decline', { challengeId });
    const payload = res?.structuredContent;
    if (payload?.challenges) challengesData = payload.challenges;
    challengesStatus = payload?.result?.status === 'declined' ? 'Challenge updated.' : (payload?.result?.reason || 'Could not update challenge.');
  } catch {
    challengesStatus = 'Could not reach Companion League.';
  } finally {
    challengesBusy = false;
    renderAll();
  }
}

function renderStatusHeader() {
  const name = state.profile.companionName || 'Kiki';
  const act = state.activity;
  const busy = act?.phase === 'thinking' || act?.phase === 'working';
  if (busy && !wasAgentBusy) {
    busySinceMs = Date.now();
  } else if (!busy && wasAgentBusy) {
    busySinceMs = 0;
    pausePlayForAgentReady();
  }
  wasAgentBusy = busy;
  const waitedLong = busy && busySinceMs > 0 && Date.now() - busySinceMs >= 10_000;
  const drillOpen = !$('drill-overlay').hidden;
  const sparOpen = !$('spar-drawer').hidden;
  $('wait-hint').hidden = !waitedLong || drillOpen || sparOpen;
  $('play-strip-wrap').hidden = !state.profile.showAvatar;
  $('brand-badge').dataset.busy = busy ? 'true' : 'false';
  let verb = 'is idle';
  let sub = '';
  if (act?.phase === 'thinking') {
    verb = 'is thinking';
  } else if (act?.phase === 'working') {
    verb = 'is working';
    sub = act.toolLabel || 'task';
  }
  $('status-heading').textContent = `${name} ${verb}`;
  $('status-sub').textContent = sub;
}

function renderShelfAndMarks() {
  const { profile, marks } = state;
  $('diary-notebook').hidden = !profile.keepDiary;
  const playMeta = state.diary?.play ?? {};
  const warmed = Boolean(playMeta.warmedUpThisWeek || leagueData?.owner?.warmedUp);
  $('warmed-badge').hidden = !warmed;

  artShelf.render(playMeta);

  const list = marks?.marks ?? [];
  const awards = list.filter(m => m.kind === 'trophy' || m.kind === 'medal');
  const plasters = list.filter(m => m.kind === 'plaster');
  const showTrophy = profile.showMarks && awards.length > 0;
  const trophyBtn = $('battle-trophy');
  trophyBtn.hidden = !showTrophy;

  if (showTrophy) {
    const best = awards.reduce((acc, m) => {
      const rank = AWARD_RANKS.indexOf(`${m.kind}:${m.tier}`);
      const accRank = acc ? AWARD_RANKS.indexOf(`${acc.kind}:${acc.tier}`) : 999;
      return rank >= 0 && rank < accRank ? m : acc;
    }, null) ?? awards[0];
    $('battle-trophy-icon').innerHTML = awardIcon(best.kind, best.tier);
    $('battle-trophy-count').textContent = awards.length > 1 ? String(awards.length) : '';
    trophyBtn.title = awards.length > 1 ? `${awards.length} awards` : `${best.label}: ${best.event}`;
  }

  // Render Marks drawer if open
  if (!$('marks-drawer').hidden) {
    $('marks-title').textContent = awards.length ? `Trophies (${awards.length})` : 'Battle marks';
    const items = [...awards, ...plasters];
    $('marks-empty').hidden = items.length > 0;
    const ul = $('marks-list');
    ul.replaceChildren(...items.map(mark => {
      const li = document.createElement('li');
      const icon = document.createElement('span');
      icon.className = 'battle-mark-icon';
      icon.innerHTML = awardIcon(mark.kind, mark.tier);
      const body = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = `${mark.label} · ${mark.event}`;
      const meta = document.createElement('div');
      meta.className = 'muted';
      meta.textContent = [
        formatDate(mark.date),
        mark.result,
        mark.score,
        mark.moment && `at ${mark.moment}`,
        mark.healsOn && `heals on ${formatDate(mark.healsOn)}`,
      ].filter(Boolean).join(' · ');
      body.append(title, meta);
      if (mark.story) {
        const story = document.createElement('div');
        story.className = 'muted';
        story.textContent = mark.story;
        body.append(story);
      }
      const replayHref = safeReplayUrl(mark.replayUrl);
      if (replayHref) {
        const wrap = document.createElement('div');
        wrap.className = 'battle-mark-replay';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'battle-mark-replay-btn';
        btn.textContent = 'Watch replay';
        btn.addEventListener('click', () => { void openExternalLink(replayHref); });
        wrap.append(btn);
        body.append(wrap);
      }
      li.append(icon, body);
      return li;
    }));
  }
}

let diaryHighWater = null;
let diaryNewMilestone = 0;

function diaryMilestoneCount(d) {
  const days = parseDiaryCount(d?.allTime?.days);
  return DIARY_MILESTONES.filter(([threshold]) => days >= threshold).length;
}

function updateDiaryNotebookBadge() {
  const btn = $('diary-notebook');
  if (!btn) return;
  const isNew = diaryNewMilestone > 0 && !btn.hidden;
  btn.dataset.storyNew = String(isNew);
}

function renderDiary() {
  const d = state.diary;
  if (!d) return;
  const count = diaryMilestoneCount(d);
  if (diaryHighWater === null) {
    diaryHighWater = count;
  } else if (count > diaryHighWater) {
    diaryHighWater = count;
    diaryNewMilestone = count;
  }
  updateDiaryNotebookBadge();
  const storiesEl = $('diary-stories');
  if (storiesEl) {
    const stories = storiesForAnimal(state.profile.avatarId, companionCharacter(state.profile.avatarId).stories);
    storiesEl.replaceChildren(...DIARY_MILESTONES.slice(0, count).map(([, title], idx) => {
      const li = document.createElement('li');
      const heading = document.createElement('strong');
      heading.textContent = title;
      const body = document.createElement('p');
      body.textContent = stories[idx] ?? '';
      li.append(heading, body);
      return li;
    }));
    const next = DIARY_MILESTONES[count]?.[0];
    $('diary-next-story').textContent = next === undefined
      ? ''
      : next === 1 ? 'The first story opens after one day of recorded work.' : `The next story opens after ${next} days of recorded work.`;
    const newest = diaryNewMilestone && DIARY_MILESTONES[diaryNewMilestone - 1];
    const celText = newest && count >= diaryNewMilestone ? `New story unlocked · ${newest[1]}` : '';
    const celEl = $('diary-celebration');
    if (celEl) {
      celEl.hidden = !celText;
      celEl.textContent = celText;
    }
  }
  const journalEl = $('diary-journal');
  if (journalEl) {
    const notes = buildLocalJournalNotes({
      todayTraining: d.today?.training,
      trainingCap: parseDiaryTrainingCap(d.today?.training, 20),
      todayChats: d.today?.chats,
      todayRequests: d.today?.requests,
      todayMinutes: d.today?.time,
      todayCrew: d.crew?.todayCrew ?? 0,
      crewCap: d.crew?.dailyCrewCap ?? 5,
      weekTraining: d.week?.training,
      weekMinutes: d.week?.time,
      matchForm: d.matchForm ?? computeWeeklyMatchForm(d.week?.training),
      allDays: d.allTime?.days,
      allTraining: d.allTime?.training,
      allMinutes: d.allTime?.time,
    });
    journalEl.replaceChildren(...notes.map(note => {
      const li = document.createElement('li');
      const icon = document.createElement('span');
      icon.className = 'diary-journal-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = note.icon;
      const text = document.createElement('span');
      text.textContent = note.text;
      li.append(icon, text);
      return li;
    }));
  }
  const p = d.play ?? { todayPlay: 0, dailyPlayCap: 5, bond: 0, bondLevel: 1 };
  $('diary-today-training').textContent = d.today.training;
  $('diary-today-play').textContent = d.today.play ?? `${p.todayPlay ?? 0}/${p.dailyPlayCap ?? 5}`;
  if ($('diary-today-crew')) $('diary-today-crew').textContent = `${d.crew?.todayCrew ?? 0}/${d.crew?.dailyCrewCap ?? 5}`;
  $('diary-bond').textContent = `Lv.${p.bondLevel ?? 1} · ${p.bond ?? 0}`;
  $('diary-today-chats').textContent = d.today.chats;
  $('diary-today-requests').textContent = d.today.requests;
  $('diary-today-time').textContent = d.today.time;
  $('diary-week-training').textContent = d.week.training;
  if ($('diary-week-form')) {
    const form = d.matchForm ?? computeWeeklyMatchForm(d.week?.training);
    $('diary-week-form').textContent = matchFormLabel(form) || 'Warming up';
  }
  $('diary-week-chats').textContent = d.week.chats;
  $('diary-week-requests').textContent = d.week.requests;
  $('diary-week-time').textContent = d.week.time;
  $('diary-all-days').textContent = d.allTime.days;
  $('diary-all-training').textContent = d.allTime.training;
  $('diary-all-time').textContent = d.allTime.time;
  const list = $('diary-models');
  const models = d.models ?? [];
  $('diary-no-models').hidden = models.length > 0;
  list.replaceChildren(...models.flatMap(m => {
    const dt = document.createElement('dt');
    dt.textContent = m.name;
    const dd = document.createElement('dd');
    const reqText = `${formatRequestCount(m.requests)} ${Number(m.requests) === 1 ? 'req' : 'reqs'}`;
    if (m.inputTokens !== undefined || m.outputTokens !== undefined) {
      const inTok = formatCompactTokenCount(m.inputTokens ?? 0);
      const outTok = formatCompactTokenCount(m.outputTokens ?? 0);
      dd.textContent = `${reqText} · ${inTok} in / ${outTok} out`;
      dd.title = `${formatExactTokenCount(m.inputTokens ?? 0)} in / ${formatExactTokenCount(m.outputTokens ?? 0)} out`;
    } else {
      dd.textContent = reqText;
    }
    return [dt, dd];
  }));
}

function renderSettings() {
  const p = state.profile;
  const animalLabel = ANIMAL_LABELS[p.avatarId] || 'Cat';
  const viewLabel = p.view === 'head' ? 'head' : 'upper body';
  const character = companionCharacter(p.avatarId);
  $('animal-tip').textContent = character.traits + '. Tap the head for a pat or a paw for a high-five.';
  $('suggest-name').textContent = 'Use ' + character.name;
  $('suggest-name').hidden = p.companionName === character.name;
  const lookLabel = p.look === 'illustrated' ? 'Illustrated' : 'Classic';
  const expOff = document.documentElement.dataset.experimentalFeatures === 'off';
  $('settings-summary-title').textContent = `Avatar · ${p.companionName || 'Kiki'}`;
  $('settings-summary-meta').textContent = expOff
    ? `${animalLabel} · ${viewLabel}`
    : `${animalLabel} · ${viewLabel} · ${lookLabel}`;
  $('opt-show-avatar').checked = p.showAvatar;
  if (document.activeElement !== $('opt-name')) $('opt-name').value = p.companionName;
  if (document.activeElement !== $('opt-avatar')) $('opt-avatar').value = p.avatarId;
  const hasIllustrated = Object.hasOwn(ILLUSTRATED_AVATARS, p.avatarId);
  $('opt-look').disabled = !hasIllustrated;
  if (document.activeElement !== $('opt-look')) $('opt-look').value = hasIllustrated ? p.look : 'classic';
  if (document.activeElement !== $('opt-view')) $('opt-view').value = p.view;
  if (document.activeElement !== $('opt-season')) $('opt-season').value = p.season;
  $('opt-show-marks').checked = p.showMarks;
  $('opt-keep-diary').checked = p.keepDiary;
  const canPreview = hasIllustrated && p.look === 'illustrated' && p.avatarId !== 'cat' && typeof illustratedMotion?.preview === 'function';
  $('opt-preview-row').hidden = !canPreview;
  const canChoosePandaMove = canPreview && p.avatarId === 'panda';
  $('opt-preview-move-row').hidden = !canChoosePandaMove;
  $('opt-preview-btn').disabled = !canPreview || Boolean(illustratedMotion?.previewUnavailable?.());
  $('opt-preview-move').disabled = !canChoosePandaMove || $('opt-preview-btn').disabled;
  renderPandaPreviewStatus();
  renderStylePicker();
}

function styleUnlockContext() {
  const marks = state.marks?.marks ?? [];
  const hasTrophy = marks.some(m => m.kind === 'trophy' || m.kind === 'medal');
  const wonAny = marks.some(m => m.kind === 'trophy' || m.tier === 'gold' || /won|1st/i.test(m.result || ''));
  const podiumAny = marks.some(m => ['gold', 'silver', 'bronze'].includes(m.tier));
  return {
    connectedTool: true,
    enteredRoyale: Boolean(leagueData?.owner?.isEntered || hasTrophy),
    playedMatch: Boolean(marks.length > 0 || (state.diary?.play?.totalSpars ?? 0) > 0),
    podiumFinish: Boolean(podiumAny),
    wonMatch: Boolean(wonAny),
  };
}

function renderStylePicker() {
  const current = normalizeWardrobe(state.profile.wardrobe);
  const ctx = styleUnlockContext();
  const coatGrid = $('style-coat-grid');
  const accentGrid = $('style-accent-grid');
  const auraGrid = $('style-aura-grid');
  if (!coatGrid || !accentGrid || !auraGrid) return;

  coatGrid.replaceChildren(...WARDROBE_COATS.map(coat => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'style-swatch-btn';
    btn.title = coat.label;
    btn.setAttribute('aria-label', `${coat.label} coat`);
    btn.setAttribute('aria-pressed', current.coat === coat.id ? 'true' : 'false');
    const dot = document.createElement('span');
    dot.className = `style-swatch-dot style-coat-${coat.id}`;
    dot.setAttribute('aria-hidden', 'true');
    btn.appendChild(dot);
    btn.addEventListener('click', () => {
      void saveStylePatch({ ...current, coat: coat.id });
    });
    return btn;
  }));

  accentGrid.replaceChildren(...WARDROBE_ACCENTS.map(accent => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'style-swatch-btn';
    btn.title = accent.label;
    btn.setAttribute('aria-label', `${accent.label} signature color`);
    btn.setAttribute('aria-pressed', current.accent === accent.id ? 'true' : 'false');
    const dot = document.createElement('span');
    dot.className = `style-swatch-dot style-accent-${accent.id}`;
    dot.setAttribute('aria-hidden', 'true');
    btn.appendChild(dot);
    btn.addEventListener('click', () => {
      void saveStylePatch({ ...current, accent: accent.id });
    });
    return btn;
  }));

  auraGrid.replaceChildren(...WARDROBE_AURAS.map(aura => {
    const unlocked = isWardrobeAuraUnlocked(aura, ctx) || current.aura === aura.id;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'style-aura-btn';
    btn.disabled = !unlocked;
    btn.setAttribute('aria-pressed', current.aura === aura.id ? 'true' : 'false');
    btn.textContent = unlocked ? aura.label : `🔒 ${aura.label}`;
    btn.title = unlocked ? aura.label : (aura.unlockHint || 'Locked milestone aura');
    btn.addEventListener('click', () => {
      if (!unlocked) return;
      void saveStylePatch({ ...current, aura: aura.id });
    });
    return btn;
  }));

  const summary = describeWardrobeSummary(current);
  $('style-sync-note').textContent = styleSyncNote || summary || 'Natural look';
}

async function saveStylePatch(nextWardrobe) {
  const clean = normalizeWardrobe(nextWardrobe);
  styleSaveInFlight++;
  styleSyncNote = 'Saving…';
  state = { ...state, profile: { ...state.profile, wardrobe: clean } };
  $('stage').dataset.accent = clean.accent;
  applySvgWardrobe(avatar, clean, document);
  renderStylePicker();
  if (!connected) {
    styleSaveInFlight = Math.max(0, styleSaveInFlight - 1);
    styleSyncNote = 'Saved locally';
    renderStylePicker();
    return;
  }
  try {
    const res = await callTool('set_profile', { wardrobe: clean });
    const sc = res?.structuredContent;
    if (sc) {
      state = { ...state, profile: sc.profile ?? state.profile };
      if (sc.styleSync?.synced) styleSyncNote = 'Synced to Companion League';
      else if (sc.styleSync?.reason === 'not-linked') styleSyncNote = 'Saved locally';
      else styleSyncNote = 'Saved locally (offline)';
    }
    renderAll();
  } catch {
    styleSyncNote = 'Saved locally';
    renderStylePicker();
  } finally {
    styleSaveInFlight = Math.max(0, styleSaveInFlight - 1);
  }
}

async function syncSettingsFromLeague() {
  if (!connected || styleSaveInFlight > 0 || profileSaveInFlight > 0) return;
  try {
    const res = await callTool('sync_settings', {});
    const sc = res?.structuredContent;
    if (sc?.synced && styleSaveInFlight === 0 && profileSaveInFlight === 0 && sc.profile) {
      const changed = sc.profile.companionName !== state.profile.companionName
        || sc.profile.avatarId !== state.profile.avatarId
        || !wardrobeEquals(state.profile.wardrobe, sc.profile.wardrobe);
      if (changed) {
        state = { ...state, profile: sc.profile };
        styleSyncNote = 'Synced from Companion League';
        renderAll();
      }
    }
  } catch {
  }
}

function renderPandaPreviewStatus() {
  const status = $('opt-preview-status');
  const preview = state.profile.avatarId === 'panda' && !$('opt-preview-move-row').hidden ? illustratedMotion?.previewStatus?.({ includeReactions: false }) : '';
  const action = preview === 'playing' ? illustratedMotion.previewAction?.() : null;
  const move = animalCoachingInfo('panda').variations.find(choice => choice.animation === action);
  const message = move ? `Playing ${move.label}…`
    : action === 'bamboo' ? 'Munching fresh bamboo…'
      : preview === 'complete' ? 'Preview complete.' : '';
  status.hidden = !message;
  if (status.textContent !== message) status.textContent = message;
}

function renderPortraitThumb(container, portraitKey, name) {
  container.replaceChildren();
  const base = typeof portraitKey === 'string' && portraitKey.endsWith('-illustrated')
    ? portraitKey.slice(0, -12)
    : portraitKey;
  if (Object.hasOwn(ILLUSTRATED_AVATARS, base)) {
    const Art = ILLUSTRATED_AVATARS[base];
    const preview = base === 'rabbit' ? new Art(container, 'head') : new Art(container);
    if (base === 'cat') preview.draw('sit', 0, { view: 'head', reducedMotion: true });
    else preview.draw({}, { view: 'head', reducedMotion: true });
    preview.destroy();
    if (preview.svg) preview.svg.setAttribute('class', 'cartoon-svg');
    container.appendChild(preview.svg);
  } else {
    const span = document.createElement('span');
    span.className = 'league-portrait-initial';
    span.textContent = Array.from(name || '·')[0]?.toUpperCase() || '·';
    container.appendChild(span);
  }
}

function renderLeague() {
  if ($('league-drawer').hidden) return;
  const busy = leagueLoading || leagueBusy;
  $('league-refresh').disabled = busy;
  const name = state.profile.companionName || 'Kiki';

  if (!leagueData) {
    $('league-status').textContent = leagueLoading ? 'Loading this week’s lineup…' : 'Select Refresh lineup to load this week’s Royale.';
    $('league-event-body').hidden = true;
    $('league-pairing-box').hidden = true;
    $('league-owner-section').hidden = true;
    return;
  }

  if (leagueData.status === 'available' && leagueData.lineup) {
    $('league-status').textContent = leagueLoading ? 'Refreshing lineup…'
      : leagueData.ownerUnavailable ? 'Could not confirm your companion’s entry status.' : '';
    $('league-event-body').hidden = false;
    $('league-event-title').textContent = leagueData.lineup.title;
    const entrants = leagueData.lineup.entrants ?? [];
    $('league-count').textContent = `${entrants.length} ${entrants.length === 1 ? 'entrant' : 'entrants'}`;
    updateRoyaleClock();
    $('league-empty').hidden = entrants.length > 0;

    const linkedId = leagueData.link?.linked && !leagueData.link?.authExpired ? leagueData.link.companionId : null;
    const owned = linkedId ? entrants.find(e => e.companionId === linkedId) ?? null : null;
    const rivals = owned ? entrants.filter(e => e.companionId !== owned.companionId) : entrants;

    const ul = $('league-entrants');
    ul.hidden = rivals.length === 0;
    ul.replaceChildren(...rivals.map(e => {
      const li = document.createElement('li');
      li.className = 'league-tile';
      const p = document.createElement('div');
      p.className = 'league-portrait';
      renderPortraitThumb(p, e.portraitKey, e.name);
      const n = document.createElement('span');
      n.className = 'league-tile-name';
      n.textContent = e.name;
      const c = document.createElement('span');
      c.className = 'league-tile-coach';
      c.textContent = e.coachName ? `Coached by ${e.coachName}` : '';
      li.append(p, n, c);
      if ((Array.isArray(e.harnesses) && e.harnesses.length > 0) || e.warmedUp) {
        const labels = { antigravity: 'Antigravity', codex: 'Codex', copilot: 'Copilot' };
        const wrap = document.createElement('div');
        wrap.className = 'league-harnesses';
        for (const h of e.harnesses ?? []) {
          if (!labels[h]) continue;
          const pill = document.createElement('span');
          pill.className = `league-harness league-harness-${h}`;
          pill.textContent = labels[h];
          wrap.append(pill);
        }
        if (e.warmedUp) {
          const pill = document.createElement('span');
          pill.className = 'league-harness';
          pill.style.cssText = 'background:rgba(217,59,46,.22);border-color:rgba(242,118,106,.48);color:#ffd3ce';
          pill.textContent = 'Warmed up';
          wrap.append(pill);
        }
        if (e.matchForm === 'peak-form' || e.matchForm === 'match-fit') {
          const pill = document.createElement('span');
          pill.className = 'league-form-pill';
          pill.dataset.form = e.matchForm;
          pill.textContent = matchFormLabel(e.matchForm);
          wrap.append(pill);
        }
        if (wrap.childElementCount > 0) li.append(wrap);
      }
      if (linkedId) {
        const existing = findPendingChallengeForRival(e.companionId);
        const capped = (challengesData?.activePendingOutgoing ?? 0) >= (challengesData?.maxPendingOutgoing ?? 3);
        const cBtn = document.createElement('button');
        cBtn.type = 'button';
        cBtn.className = 'tile-challenge-btn';
        if (existing) {
          cBtn.dataset.pending = 'true';
          cBtn.textContent = 'Pending';
          cBtn.title = `Open pending challenge with ${e.name}`;
          cBtn.addEventListener('click', () => { void openExternalLink(existing.challengeUrl); });
        } else if (capped) {
          cBtn.disabled = true;
          cBtn.textContent = '3/3 pending';
        } else {
          cBtn.disabled = challengesBusy;
          cBtn.textContent = '⚔️ Challenge';
          cBtn.title = `Send a 48h friendly challenge to ${e.name}`;
          cBtn.addEventListener('click', () => { void handleSendChallenge(e.companionId, e.name, 'league'); });
        }
        li.append(cBtn);
      }
      return li;
    }));

    $('league-owned-card').hidden = !owned;
    if (owned) {
      renderPortraitThumb($('league-owned-portrait'), owned.portraitKey, owned.name);
      $('league-owned-name').textContent = owned.name;
    }
  } else {
    $('league-event-body').hidden = true;
    $('league-status').textContent = leagueLoading ? 'Refreshing lineup…'
      : leagueData.status === 'not-found' ? 'No Battle Royale is published for this week yet.'
      : leagueData.errorDetail
        ? `Companion League is unavailable (${state.leagueOrigin} · ${leagueData.errorDetail}).`
        : `Companion League is unavailable (${state.leagueOrigin}).`;
  }

  const link = leagueData.link ?? { linked: false };
  const owner = leagueData.owner ?? null;
  const linked = link.linked === true;
  const authExpired = linked && link.authExpired === true;
  const displayName = (linked && (leagueData.remoteSettings?.name || name || link.name)) || name;
  const isEntered = linked && !authExpired && (owner?.isEntered === true || Boolean(leagueData.lineup?.entrants?.some(e => e.companionId === link.companionId)));
  const cutoffPassed = owner?.cutoffPassed === true;
  const pairingActive = Boolean(leaguePairing && ['pending', 'unavailable'].includes(leaguePairing.status));
  const publicUrl = safeHttpUrl(leagueData.publicEventUrl);
  const profileUrl = safeHttpUrl(link.profileUrl);

  $('league-pairing-box').hidden = !pairingActive;
  $('league-owner-section').hidden = false;
  $('league-owner-heading').hidden = true;
  $('league-owner-copy').hidden = true;
  $('league-register').hidden = true;
  $('league-enter').hidden = true;
  $('league-share').hidden = true;
  $('league-secondary-actions').hidden = true;
  $('league-open-challenges').hidden = true;
  $('league-open-profile').hidden = true;
  $('league-sync-marks').hidden = true;
  $('league-share-secondary').hidden = true;
  $('league-open-public').hidden = true;
  $('league-unlink').hidden = true;

  if (pairingActive) {
    $('league-pairing-note').textContent = `Confirm ${name}’s public profile in your browser, then return here.`;
    $('league-pairing-url').textContent = leaguePairing.confirmUrl;
    $('league-pairing-status').textContent = leaguePairing.status === 'unavailable'
      ? 'Could not reach Companion League. Try Check now.'
      : 'Waiting for browser confirmation…';
  } else if (authExpired) {
    $('league-owner-heading').textContent = `${displayName}’s league link expired.`;
    $('league-owner-heading').hidden = false;
    $('league-register').textContent = `Re-link ${name}`;
    $('league-register').hidden = false;
    $('league-register').disabled = busy;
    $('league-secondary-actions').hidden = false;
    $('league-unlink').hidden = false;
  } else if (!linked) {
    $('league-register').textContent = `Register ${name}`;
    $('league-register').hidden = false;
    $('league-register').disabled = busy || leagueData.status === 'unavailable';
    $('league-secondary-actions').hidden = false;
    $('league-open-public').textContent = publicUrl ? 'View public lineup ↗' : 'Open Companion League ↗';
    $('league-open-public').hidden = false;
    $('league-open-challenges').textContent = 'Challenges';
    $('league-open-challenges').hidden = false;
  } else if (!isEntered) {
    $('league-owner-heading').textContent = `${displayName} is sitting out this week.`;
    $('league-owner-heading').hidden = false;
    if (cutoffPassed) {
      $('league-owner-copy').textContent = `The entry cutoff has passed for this week’s Royale.`;
      $('league-owner-copy').hidden = false;
    } else if (leagueData.status === 'available') {
      $('league-enter').textContent = `Enter ${displayName}`;
      $('league-enter').hidden = false;
      $('league-enter').disabled = busy;
    }
    $('league-secondary-actions').hidden = false;
    const totalPending = (challengesData?.incoming?.length ?? 0) + (challengesData?.outgoing?.length ?? 0);
    $('league-open-challenges').textContent = totalPending > 0 ? `Challenges (${totalPending})` : 'Challenges';
    $('league-open-challenges').hidden = false;
    if (profileUrl) {
      $('league-open-profile').textContent = `View ${displayName}’s league profile`;
      $('league-open-profile').hidden = false;
    }
    $('league-sync-marks').hidden = false;
    $('league-sync-marks').disabled = busy;
    if (publicUrl) {
      $('league-share-secondary').hidden = false;
      $('league-open-public').hidden = false;
    }
    $('league-unlink').hidden = false;
  } else {
    if (publicUrl) {
      $('league-share').hidden = false;
      $('league-share').disabled = busy;
    }
    $('league-secondary-actions').hidden = false;
    const totalPending = (challengesData?.incoming?.length ?? 0) + (challengesData?.outgoing?.length ?? 0);
    $('league-open-challenges').textContent = totalPending > 0 ? `Challenges (${totalPending})` : 'Challenges';
    $('league-open-challenges').hidden = false;
    if (profileUrl) {
      $('league-open-profile').textContent = `View ${displayName}’s league profile`;
      $('league-open-profile').hidden = false;
    }
    $('league-sync-marks').hidden = false;
    $('league-sync-marks').disabled = busy;
    if (publicUrl) $('league-open-public').hidden = false;
    $('league-unlink').hidden = false;
  }

  $('league-action-status').textContent = leagueActionStatus;
  if (leagueActionCopied && leagueActionStatus) $('league-action-status').dataset.copied = 'true';
  else delete $('league-action-status').dataset.copied;
  $('league-share-url').hidden = !leagueShowShareUrl || !publicUrl;
  if (publicUrl) $('league-share-url').textContent = publicUrl;
}

function setLeagueTab(tab) {
  activeLeagueTab = ['royale', 'challenges', 'myleague'].includes(tab) ? tab : 'royale';
  $('league-tab-royale').setAttribute('aria-selected', String(activeLeagueTab === 'royale'));
  $('league-tab-challenges').setAttribute('aria-selected', String(activeLeagueTab === 'challenges'));
  $('league-tab-myleague').setAttribute('aria-selected', String(activeLeagueTab === 'myleague'));
  $('league-pane-royale').hidden = activeLeagueTab !== 'royale';
  $('league-pane-challenges').hidden = activeLeagueTab !== 'challenges';
  $('league-pane-myleague').hidden = activeLeagueTab !== 'myleague';
  if (activeLeagueTab === 'royale') {
    renderLeague();
    void refreshLeague();
  } else if (activeLeagueTab === 'challenges') {
    renderChallengesDrawer();
    void refreshChallenges({ includeRivals: true });
  } else {
    renderMyLeagueTab();
    void refreshChallenges({ includeRivals: false, silent: true });
  }
}

function sameReplyStyle(a, b) {
  return Boolean(a) && Boolean(b) && a.enabled === b.enabled && (a.text ?? '') === (b.text ?? '');
}

function currentSavedReplyStyle() {
  const saved = state.profile.replyStyle;
  if (saved && typeof saved === 'object') {
    return {
      enabled: saved.enabled === true,
      text: typeof saved.text === 'string' ? saved.text : DEFAULT_REPLY_STYLE_TEXT,
    };
  }
  return { enabled: false, text: DEFAULT_REPLY_STYLE_TEXT };
}

function buildChatInstruction() {
  const savedName = (state.profile.userName || '').trim();
  const savedReply = currentSavedReplyStyle();
  const nameLine = savedName ? `Please call me ${JSON.stringify(savedName)} now and then.` : '';
  const replyLine = savedReply.enabled && savedReply.text.trim() ? savedReply.text.trim() : '';
  return [nameLine, replyLine].filter(Boolean).join('\n\n');
}

function renderPreferences() {
  const savedName = state.profile.userName || '';
  const savedReply = currentSavedReplyStyle();
  const companionName = state.profile.companionName || 'your companion';
  const nameInput = $('pref-user-name');
  if (!prefNameDirty && document.activeElement !== nameInput) {
    nameInput.value = savedName;
  }
  const draftName = nameInput.value.replace(/\s+/g, ' ').trim();
  $('pref-save-name').disabled = draftName === savedName;
  $('pref-name-status').textContent = prefNameStatus;

  if (sameReplyStyle(prefReplyDraft, savedReply)) {
    prefReplyDraft = null;
  }
  const shown = prefReplyDraft ?? savedReply;
  $('pref-reply-heading').textContent = `How ${companionName} replies`;
  $('pref-reply-toggle').setAttribute('aria-checked', String(shown.enabled === true));
  $('pref-reply-editor').hidden = shown.enabled !== true;
  const replyTextarea = $('pref-reply-text');
  if (!prefReplyDraft && document.activeElement !== replyTextarea) {
    replyTextarea.value = savedReply.text;
  }
  $('pref-save-reply').disabled = !prefReplyDraft;
  $('pref-reply-status').textContent = prefReplyStatus || (prefReplyDraft ? 'Unsaved reply preference.' : '');

  const instruction = buildChatInstruction();
  $('pref-instruction-group').hidden = !instruction;
  if ($('pref-instruction').textContent !== instruction) {
    $('pref-instruction').textContent = instruction;
    prefCopyStatus = '';
  }
  $('pref-copy-status').textContent = prefCopyStatus;
  $('pref-summary-meta').textContent = [savedName, savedReply.enabled ? 'Thoughtful replies' : ''].filter(Boolean).join(' · ');
}

function renderAbout() {
  const v = state.versions;
  $('about-running').textContent = v?.runningVersion || 'Unknown';
  $('about-installed').textContent = v?.installedVersion || 'Unknown';
  $('about-check').disabled = aboutBusy;
  if (aboutBusy) {
    $('about-status').textContent = 'Checking versions…';
  } else if (aboutError) {
    $('about-status').textContent = aboutError;
  } else if (!v) {
    $('about-status').textContent = '';
  } else if (v.match) {
    $('about-status').textContent = 'Running and installed versions match.';
  } else if (v.status === 'mismatch') {
    $('about-status').textContent = 'Installed version differs from the running server. Toggle Companion off and on in Antigravity Plugins to reload.';
  } else {
    $('about-status').textContent = 'The installed version could not be verified.';
  }
}

async function checkCompanionVersions() {
  if (aboutBusy) return;
  aboutBusy = true;
  aboutError = '';
  renderAbout();
  if (!connected) {
    aboutBusy = false;
    aboutError = 'Connect to Companion to check versions.';
    renderAbout();
    return;
  }
  try {
    const res = await callTool('check_versions', {});
    if (res?.structuredContent) {
      state = { ...state, versions: res.structuredContent };
    } else {
      aboutError = 'Could not read version info right now.';
    }
  } catch {
    aboutError = 'Could not read version info right now.';
  } finally {
    aboutBusy = false;
    renderAbout();
  }
}

function disposeHelperSlot(id, slot) {
  try { slot.motion?.destroy?.(); } catch {}
  try { slot.art?.destroy?.(); } catch {}
  slot.el?.remove?.();
  helperPets.delete(id);
}

// Subagent & swarm helpers ALWAYS render as Illustrated animals — NEVER Classic.
function renderHelpers() {
  const container = $('helpers');
  if (!container) return;
  const list = state.profile.showAvatar && Array.isArray(state.helpers) ? state.helpers : [];
  const shown = list.slice(0, 4);
  const keep = new Set(shown.map(h => h.id));
  for (const [id, slot] of helperPets) {
    if (!keep.has(id)) disposeHelperSlot(id, slot);
  }
  if (!shown.length) {
    container.replaceChildren();
    container.hidden = true;
    return;
  }
  const mainAnimal = state.profile.avatarId || 'cat';
  const friendAnimal = companionCharacter(mainAnimal)?.friend ?? null;
  const season = seasonalAppearance(state.profile.season ?? 'auto', new Date());
  const reduced = reducedMotionMedia?.matches === true;

  let row = container.querySelector('.helper-row');
  if (!row) {
    row = document.createElement('div');
    row.className = 'helper-row';
    container.replaceChildren(row);
  }
  const nodes = [];
  for (const h of shown) {
    let slot = helperPets.get(h.id);
    if (!slot) {
      const taken = new Set([...helperPets.values()].map(s => s.animal));
      const animal = Object.hasOwn(ILLUSTRATED_AVATARS, h.animal) && h.animal !== mainAnimal
        ? h.animal
        : pickHelperAnimal(h.name || h.id, mainAnimal, taken, friendAnimal);
      const el = document.createElement('div');
      el.className = 'helper';
      el.setAttribute('role', 'group');
      el.dataset.look = 'illustrated';
      el.dataset.animal = animal;
      const petBox = document.createElement('div');
      petBox.className = 'helper-pet';
      petBox.setAttribute('aria-hidden', 'true');
      const badge = document.createElement('span');
      badge.className = 'helper-badge';
      badge.setAttribute('aria-hidden', 'true');
      const nameEl = document.createElement('div');
      nameEl.className = 'helper-name';
      const roleEl = document.createElement('div');
      roleEl.className = 'helper-role';
      const statusEl = document.createElement('span');
      statusEl.className = 'helper-status';
      el.append(petBox, badge, nameEl, roleEl, statusEl);

      const Art = ILLUSTRATED_AVATARS[animal] || IllustratedBrambleArt;
      const art = animal === 'rabbit' ? new Art(petBox, 'upper') : new Art(petBox);
      if (art.svg) art.svg.setAttribute('class', 'cartoon-svg');
      const motion = animal === 'cat'
        ? createIllustratedMotion({
            now: () => performance.now(),
            requestFrame: requestAnimationFrame,
            cancelFrame: cancelAnimationFrame,
            samplePose: (clip, progress, options) => art.samplePose(clip, progress, options),
            sampleSpeech: () => null,
            draw(clip, progress, options) { art.draw(clip, progress, options); return art.svg?.dataset?.idleScene; },
          })
        : createMossMotion({
            createMotion: createIllustratedMotion,
            species: animal,
            now: () => performance.now(),
            requestFrame: requestAnimationFrame,
            cancelFrame: cancelAnimationFrame,
            sampleSpeech: () => null,
            draw(pose, options) { return art.draw(pose, options); },
          });
      slot = { el, petBox, badge, nameEl, roleEl, statusEl, animal, art, motion, season: '', seasonalHead: null };
      helperPets.set(h.id, slot);
    }
    const status = h.status === 'done' || h.status === 'failed' ? h.status : 'working';
    slot.el.dataset.status = status;
    slot.el.dataset.look = 'illustrated';
    slot.nameEl.textContent = h.name || 'Helper';
    slot.roleEl.textContent = h.role || 'Subagent';
    slot.statusEl.textContent = status === 'done' ? 'Done' : status === 'failed' ? 'Failed' : 'Working';
    slot.badge.textContent = status === 'done' ? '✓' : status === 'failed' ? '!' : '…';
    slot.el.title = `${h.name || 'Helper'} (${h.role || 'Subagent'}): ${slot.statusEl.textContent}`;
    if (slot.season !== season) {
      slot.seasonalHead?.remove?.();
      slot.seasonalHead = null;
      slot.season = season;
      const hat = seasonalHeadArt(season, slot.animal);
      const host = slot.art?.anchors?.headwear ?? slot.art?.parts?.head;
      if (hat && host) {
        const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        g.setAttribute('class', 'season-head');
        g.setAttribute('aria-hidden', 'true');
        g.setAttribute('data-season', season);
        g.insertAdjacentHTML('beforeend', hat);
        host.appendChild(g);
        slot.seasonalHead = g;
      }
    }
    const isWorking = status === 'working';
    const motionOpts = {
      visible: !document.hidden,
      intent: isWorking ? 'work' : 'idle',
      activity: isWorking ? 'working' : undefined,
      prop: isWorking ? 'edit' : '',
      toolCount: isWorking ? 1 : 0,
      view: 'upper',
      reducedMotion: reduced,
      speaking: false,
      waitingForUser: false,
      waitingMoves: false,
      attentionSeen: true,
      finishing: status === 'done',
      completedTurn: status === 'done',
      awaitingStatus: false,
    };
    if (slot.animal !== 'cat') {
      slot.motion?.set?.({ ...motionOpts, activityIdle: !isWorking, previewBlocked: isWorking, reportsActivity: false });
    } else {
      slot.motion?.set?.(motionOpts);
    }
    nodes.push(slot.el);
  }
  row.replaceChildren(...nodes);
  const existingMore = container.querySelector('.helper-more');
  if (list.length > 4) {
    const more = existingMore || document.createElement('div');
    more.className = 'helper-more';
    more.textContent = `+${list.length - 4}`;
    if (!existingMore) container.append(more);
  } else if (existingMore) {
    existingMore.remove();
  }
  container.hidden = false;
}

function renderAll() {
  renderStatusHeader();
  mountAvatarIfNeeded();
  renderHelpers();
  renderShelfAndMarks();
  renderChallengeEnvelope();
  renderDiary();
  renderSettings();
  renderPreferences();
  renderAbout();
  renderLeague();
  renderChallengesDrawer();
  renderMyLeagueTab();
  renderTrainDrawer();
  renderSparChallengeButton();
  renderSparCoachingTip();
  populateSparRivals();
}

function closeDrawers() {
  const diaryWasOpen = !$('diary-drawer').hidden;
  $('league-drawer').hidden = true;
  $('marks-drawer').hidden = true;
  $('diary-drawer').hidden = true;
  if (diaryWasOpen && diaryNewMilestone > 0) {
    diaryNewMilestone = 0;
    updateDiaryNotebookBadge();
  }
  $('spar-drawer').hidden = true;
  $('train-drawer').hidden = true;
  $('league-royale').setAttribute('aria-expanded', 'false');
  $('challenge-envelope').setAttribute('aria-expanded', 'false');
  $('battle-trophy').setAttribute('aria-expanded', 'false');
  $('diary-notebook').setAttribute('aria-expanded', 'false');
  sparPlayer.stop();
  stopPairingPoll();
}

function openDrawer(kind, markId = null, leagueTab = null) {
  if (kind === 'challenges') {
    kind = 'league';
    leagueTab = 'challenges';
  }
  const map = {
    league: 'league-drawer',
    marks: 'marks-drawer',
    diary: 'diary-drawer',
    spar: 'spar-drawer',
    train: 'train-drawer',
  };
  const targetId = map[kind] || 'diary-drawer';
  const wasOpen = !$(targetId).hidden;
  if (wasOpen && kind === 'league' && leagueTab && leagueTab !== activeLeagueTab) {
    setLeagueTab(leagueTab);
    return;
  }
  closeDrawers();
  if (wasOpen) return;
  $(targetId).hidden = false;
  if (kind === 'league') {
    $('league-royale').setAttribute('aria-expanded', 'true');
    $('challenge-envelope').setAttribute('aria-expanded', String((leagueTab || activeLeagueTab) === 'challenges'));
    leagueActionStatus = '';
    leagueActionCopied = false;
    leagueShowShareUrl = false;
    challengesStatus = '';
    setLeagueTab(leagueTab || 'royale');
  } else if (kind === 'marks') {
    $('battle-trophy').setAttribute('aria-expanded', 'true');
    renderShelfAndMarks();
    const id = markId || state.marks?.marks?.[0]?.id;
    if (id && connected) void callTool('mark_opened', { markId: id }).catch(() => {});
  } else if (kind === 'spar') {
    sparChallengeStatus = '';
    lastSparCoachingTip = null;
    renderSparCoachingTip();
    populateSparRivals();
    void refreshChallenges({ silent: true });
    void startQuickSpar();
  } else if (kind === 'train') {
    trainStatusText = '';
    renderTrainDrawer();
    if (!leagueData && connected) void refreshLeague();
  } else {
    $('diary-notebook').setAttribute('aria-expanded', 'true');
    renderDiary();
  }
}

async function callTool(name, args = {}) {
  return app.callServerTool({ name, arguments: args });
}

async function openExternalLink(url) {
  const safe = safeHttpUrl(url);
  if (!safe) return false;
  try {
    await app.openLink({ url: safe });
    return true;
  } catch {
    return false;
  }
}

async function copyUrl(url, okMsg, showShareBox = false) {
  const safe = safeHttpUrl(url);
  if (!safe) return;
  let copied = false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(safe);
      copied = true;
    }
  } catch {}
  leagueActionStatus = copied ? okMsg : 'Clipboard unavailable. Copy the link below.';
  leagueActionCopied = copied;
  if (showShareBox) leagueShowShareUrl = !copied;
  renderLeague();
}

async function refreshState() {
  if (!connected || document.hidden || stateRefreshInFlight) return;
  stateRefreshInFlight = true;
  const seqAtStart = profileEditSeq;
  try {
    const res = await callTool('get_state', {});
    if (res?.structuredContent) {
      const next = res.structuredContent;
      if (profileSaveInFlight > 0 || seqAtStart !== profileEditSeq) {
        // Keep optimistic local profile while a profile save is in flight or superseded.
        state = { ...state, ...next, profile: state.profile };
      } else {
        state = { ...state, ...next };
      }
      renderAll();
    }
  } catch {
  } finally {
    stateRefreshInFlight = false;
  }
}

async function saveProfilePatch(patch) {
  const seq = ++profileEditSeq;
  profileSaveInFlight++;
  state = { ...state, profile: { ...state.profile, ...patch } };
  renderAll();
  if (!connected) {
    profileSaveInFlight--;
    return;
  }
  try {
    const res = await callTool('set_profile', patch);
    if (res?.structuredContent && seq === profileEditSeq) {
      state = { ...state, ...res.structuredContent };
      renderAll();
    }
  } catch {
  } finally {
    profileSaveInFlight = Math.max(0, profileSaveInFlight - 1);
  }
}

async function refreshLeague() {
  if (!connected) return;
  leagueLoading = true;
  renderLeague();
  try {
    const res = await callTool('lineup', {});
    if (res?.isError) {
      leagueData = {
        status: 'unavailable',
        lineup: null,
        link: { linked: false },
        errorDetail: res?.content?.[0]?.text || 'tool error',
      };
    } else if (res?.structuredContent) {
      leagueData = res.structuredContent;
      if (leagueData.pendingPairing) {
        leaguePairing = { status: 'pending', ...leagueData.pendingPairing };
        schedulePairingPoll();
      } else if (leagueData.link?.linked && !leagueData.link?.authExpired) {
        leaguePairing = null;
        stopPairingPoll();
      }
      if (leagueData.marksSync?.updated) void refreshState();
      if (leagueData.remoteSettings && styleSaveInFlight === 0 && profileSaveInFlight === 0) {
        const rs = leagueData.remoteSettings;
        const patch = {};
        if (rs.name && rs.name !== state.profile.companionName) patch.companionName = rs.name;
        if (rs.animal && rs.animal !== state.profile.avatarId) patch.avatarId = rs.animal;
        if (rs.wardrobe && !wardrobeEquals(state.profile.wardrobe, rs.wardrobe)) patch.wardrobe = normalizeWardrobe(rs.wardrobe);
        if (Object.keys(patch).length > 0) {
          state = { ...state, profile: { ...state.profile, ...patch } };
          styleSyncNote = 'Synced from Companion League';
          renderAll();
        }
      }
    } else {
      leagueData = { status: 'unavailable', lineup: null, link: { linked: false }, errorDetail: 'empty response' };
    }
  } catch (err) {
    leagueData = {
      status: 'unavailable',
      lineup: null,
      link: { linked: false },
      errorDetail: err?.message ? String(err.message).slice(0, 260) : 'call failed',
    };
  } finally {
    leagueLoading = false;
    renderLeague();
    renderTrainDrawer();
  }
}

function stopPairingPoll() {
  clearTimeout(leaguePollTimer);
  leaguePollTimer = null;
}

function schedulePairingPoll(delayMs = 2500) {
  stopPairingPoll();
  if ($('league-drawer').hidden || !leaguePairing) return;
  leaguePollTimer = setTimeout(() => { void pollPairing(false); }, delayMs);
}

async function startPairing() {
  if (leagueBusy) return;
  leagueBusy = true;
  leagueActionStatus = 'Starting registration…';
  leagueActionCopied = false;
  renderLeague();
  try {
    const res = await callTool('pair_start', {});
    const pairing = res?.structuredContent?.pairing;
    if (pairing?.status === 'pending' && pairing.confirmUrl) {
      leaguePairing = pairing;
      leagueActionStatus = '';
      renderLeague();
      schedulePairingPoll();
      void openExternalLink(pairing.confirmUrl);
    } else {
      leagueActionStatus = 'Could not start registration. Is Companion League running?';
    }
  } catch {
    leagueActionStatus = 'Could not start registration.';
  } finally {
    leagueBusy = false;
    renderLeague();
  }
}

async function pollPairing(manual) {
  if (!leaguePairing || leagueBusy) return;
  stopPairingPoll();
  if (manual) {
    leagueBusy = true;
    leagueActionStatus = 'Checking registration…';
    renderLeague();
  }
  try {
    const res = await callTool('pair_poll', {});
    const payload = res?.structuredContent;
    const p = payload?.pairing;
    if (p?.status === 'confirmed') {
      leaguePairing = null;
      leagueData = payload;
      const n = leagueData?.link?.name || state.profile.companionName || 'Kiki';
      leagueActionStatus = `${n} is registered! Choose Enter ${n} to join this week’s Royale.`;
      void refreshState();
    } else if (p?.status === 'pending') {
      leaguePairing = p;
      if (manual) leagueActionStatus = 'Still waiting for browser confirmation…';
      schedulePairingPoll(2500);
    } else if (p?.status === 'expired') {
      leaguePairing = null;
      leagueActionStatus = 'Registration link expired. Try Register again.';
    } else {
      leaguePairing = { ...leaguePairing, status: 'unavailable' };
      schedulePairingPoll(5000);
    }
  } catch {
    schedulePairingPoll(5000);
  } finally {
    if (manual) leagueBusy = false;
    renderLeague();
  }
}

async function enterEvent() {
  const eventId = leagueData?.lineup?.eventId;
  if (!eventId || leagueBusy) return;
  leagueBusy = true;
  leagueActionStatus = 'Entering this week’s Royale…';
  leagueActionCopied = false;
  renderLeague();
  try {
    const res = await callTool('enter_event', { eventId });
    const payload = res?.structuredContent;
    if (payload) leagueData = payload;
    const entry = payload?.entry;
    if (entry?.status === 'confirmed') {
      leagueActionStatus = entry.created === false ? 'Already entered in this week’s Royale.' : '';
    } else if (entry?.status === 'conflict') {
      leagueActionStatus = entry.reason || 'Entry cutoff has passed.';
    } else {
      leagueActionStatus = 'Could not enter right now.';
    }
  } catch {
    leagueActionStatus = 'Could not enter right now.';
  } finally {
    leagueBusy = false;
    renderLeague();
  }
}

async function syncTrophies() {
  if (leagueBusy) return;
  leagueBusy = true;
  leagueActionStatus = 'Syncing trophies…';
  leagueActionCopied = false;
  renderLeague();
  try {
    const res = await callTool('sync_marks', {});
    const payload = res?.structuredContent;
    if (payload?.marks) state = { ...state, marks: payload.marks };
    const sync = payload?.marksSync;
    if (sync?.status === 'ok') {
      const n = sync.synced ?? 0;
      leagueActionStatus = n === 0 ? 'No league marks yet.' : `Synced ${n} league ${n === 1 ? 'mark' : 'marks'}.`;
    } else {
      leagueActionStatus = 'Could not sync trophies right now.';
    }
  } catch {
    leagueActionStatus = 'Could not sync trophies right now.';
  } finally {
    leagueBusy = false;
    renderAll();
  }
}

async function unlinkLeague() {
  if (leagueBusy) return;
  leagueBusy = true;
  stopPairingPoll();
  leagueActionStatus = 'Unlinking…';
  renderLeague();
  try {
    const res = await callTool('unlink', {});
    leaguePairing = null;
    if (res?.structuredContent) leagueData = res.structuredContent;
    leagueActionStatus = 'Unlinked from this computer.';
  } catch {
    leagueActionStatus = 'Could not unlink locally.';
  } finally {
    leagueBusy = false;
    renderLeague();
  }
}

// --- Play, Toybox, Signature-Move Drills, Quick Spar & Train ---

function showPlayToast(message) {
  toastRevision++;
  const el = $('play-toast');
  if (!message) { el.hidden = true; return; }
  el.textContent = message;
  el.hidden = false;
  clearTimeout(playToastTimer);
  playToastTimer = setTimeout(() => { el.hidden = true; }, 2400);
}

function bounceAvatar() {
  const el = $('avatar');
  el.dataset.bounce = 'false';
  void el.offsetWidth;
  el.dataset.bounce = 'true';
  setTimeout(() => { el.dataset.bounce = 'false'; }, 360);
}

function rattleShelf() {
  const el = $('shelf-wrap');
  el.dataset.rattle = 'false';
  void el.offsetWidth;
  el.dataset.rattle = 'true';
  setTimeout(() => { el.dataset.rattle = 'false'; }, 400);
}

function spawnStagePop(text, xPct, yPct) {
  const el = document.createElement('span');
  el.className = 'fx-pop';
  el.textContent = text;
  el.style.left = `${xPct}%`;
  el.style.top = `${yPct}%`;
  $('stage-fx').append(el);
  setTimeout(() => el.remove(), 1000);
}

async function logPlay(kind, payload = {}, customToast = null, revision = null) {
  if (!connected) {
    if (customToast) showPlayToast(customToast);
    return;
  }
  try {
    const res = await callTool('play_log', { kind, ...payload });
    if (res?.isError || !res?.structuredContent?.playResult) throw new Error('Unconfirmed Play result');
    if (res?.structuredContent) {
      const { playResult, ...rest } = res.structuredContent;
      if (rest.diary || rest.profile) state = { ...state, ...rest };
      renderAll();
      if (revision !== null && revision !== toastRevision) return;
      if (customToast) {
        const bonus = playResult?.playEarned > 0 ? ` (+1 Play · ${playResult.todayPlay}/${playResult.dailyPlayCap})` : '';
        showPlayToast(`${customToast}${bonus}`);
      } else if (playResult?.playEarned > 0) {
        showPlayToast(`+1 Play bonus (${playResult.todayPlay}/${playResult.dailyPlayCap}) · Bond ${playResult.bond}`);
      }
    }
  } catch {
    if (revision !== null) {
      if (revision === toastRevision) showPlayToast('Could not confirm the Play bonus.');
    } else if (customToast) showPlayToast(customToast);
  }
}

function stopPropOverlay() {
  if (snackOverlayRaf) cancelAnimationFrame(snackOverlayRaf);
  snackOverlayRaf = null;
  snackOverlayNode?.remove?.();
  snackOverlayNode = null;
}

function playPropOverlay(kind) {
  stopPropOverlay();
  const svg = avatar?.svg;
  if (!svg) return false;
  const vb = (svg.getAttribute('viewBox') || '0 0 430 451').trim().split(/\s+/).map(Number);
  const vx = Number.isFinite(vb[0]) ? vb[0] : 0;
  const vy = Number.isFinite(vb[1]) ? vb[1] : 0;
  const vw = Number.isFinite(vb[2]) ? vb[2] : 430;
  const vh = Number.isFinite(vb[3]) ? vb[3] : 451;
  const scale = Math.max(0.55, Math.min(1.25, vw / 430));

  const host = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  host.setAttribute('data-part', `interactive-${kind}`);
  let prop = null;
  let duration = 2800;

  if (kind === 'snack') {
    prop = illustratedProps.snackbar(host);
    duration = 2900;
  } else if (kind === 'bag') {
    prop = illustratedProps.punchingBag(host);
    duration = 2600;
  } else if (kind === 'lift') {
    prop = illustratedProps.dumbbell(host);
    duration = 2850;
  } else if (kind === 'jam') {
    prop = illustratedProps.musicNotes(host);
    duration = 3000;
  } else {
    return false;
  }

  svg.appendChild(host);
  snackOverlayNode = host;
  const start = performance.now();

  const step = ts => {
    const p = Math.min(1, (ts - start) / duration);
    if (kind === 'snack') {
      const cx = vx + vw * 0.57, cy = vy + vh * 0.56;
      const lift = Math.sin(Math.min(1, p / 0.16) * Math.PI * 0.5) * (1 - Math.max(0, (p - 0.85) / 0.15));
      const eatLift = p > 0.34 && p < 0.84 ? Math.sin(Math.min(1, (p - 0.34) / 0.1) * Math.PI * 0.5) * (1 - Math.max(0, (p - 0.78) / 0.06)) : 0;
      const chomp = [0.44, 0.60, 0.76].reduce((acc, t) => acc + Math.max(0, 1 - Math.abs(p - t) / 0.055), 0);
      const y = cy + 36 * (1 - lift) - 28 * eatLift - 6 * chomp;
      const x = cx - 14 * eatLift;
      const rot = -16 - 14 * eatLift;
      host.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${rot.toFixed(1)}) scale(${scale.toFixed(2)})`);
      host.setAttribute('opacity', String(Math.max(0, Math.min(1, lift * 1.4))));
      prop.draw(p);
      if (typeof avatar?.setMouth === 'function') {
        avatar.setMouth(chomp > 0.05 ? { open: chomp * 0.75, wide: chomp * 0.25, round: chomp * 0.35 } : { open: 0, wide: 0, round: 0 });
      }
    } else if (kind === 'bag') {
      const bx = vx + vw * 0.82, by = vy + vh * 0.12;
      host.setAttribute('transform', `translate(${bx.toFixed(1)} ${by.toFixed(1)}) scale(${(scale * 0.88).toFixed(2)})`);
      prop.draw(p);
    } else if (kind === 'lift') {
      const lx = vx + vw * 0.72, ly = vy + vh * 0.56;
      const rep = [0.22, 0.46, 0.74].reduce((acc, t) => Math.max(acc, Math.max(0, 1 - Math.abs(p - t) / 0.11)), 0);
      const shake = p > 0.62 && p < 0.84 ? Math.sin(p * 95) * 3 : 0;
      const env = Math.min(1, p / 0.12) * Math.min(1, (1 - p) / 0.12);
      host.setAttribute('transform', `translate(${(lx + shake).toFixed(1)} ${(ly - 78 * rep).toFixed(1)}) rotate(${(-10 + 10 * rep).toFixed(1)}) scale(${(scale * 0.85).toFixed(2)})`);
      host.setAttribute('opacity', String(Math.max(0, Math.min(1, env))));
      prop.draw(p);
    } else if (kind === 'jam') {
      const mx = vx + vw * 0.5, my = vy + vh * 0.38;
      host.setAttribute('transform', `translate(${mx.toFixed(1)} ${my.toFixed(1)}) scale(${scale.toFixed(2)})`);
      prop.draw(p);
    }

    if (p < 1) {
      snackOverlayRaf = requestAnimationFrame(step);
    } else {
      stopPropOverlay();
    }
  };
  snackOverlayRaf = requestAnimationFrame(step);
  return true;
}

function hasNativePlayRigs() {
  return state.profile.look === 'illustrated' && Boolean(ILLUSTRATED_AVATARS[state.profile.avatarId]);
}

function triggerToyBag() {
  if (!$('drill-overlay').hidden) return;
  const name = state.profile.companionName || 'Companion';
  if (hasNativePlayRigs() && illustratedMotion?.playReaction?.('bag')) {
    // Built-in two-punch heavy bag animation.
  } else {
    illustratedMotion?.playReaction?.('bag');
    if (!playPropOverlay('bag')) bounceAvatar();
  }
  spawnStagePop('POW! 💥', 74, 42);
  void logPlay('bag', {}, `${name} works the heavy bag!`);
}

function triggerToyLift() {
  if (!$('drill-overlay').hidden) return;
  const name = state.profile.companionName || 'Companion';
  if (hasNativePlayRigs() && illustratedMotion?.playReaction?.('lift')) {
    // Built-in 3-rep overhead dumbbell lift.
  } else {
    illustratedMotion?.playReaction?.('lift');
    if (!playPropOverlay('lift')) bounceAvatar();
  }
  spawnStagePop('💪✨', 68, 34);
  void logPlay('lift', {}, `${name} pumps out 3 dumbbell reps!`);
}

function triggerToyJam() {
  if (!$('drill-overlay').hidden) return;
  const name = state.profile.companionName || 'Companion';
  if (hasNativePlayRigs() && illustratedMotion?.playReaction?.('jam')) {
    // Built-in lo-fi head-bobbing groove + floating notes.
  } else {
    illustratedMotion?.playReaction?.('jam');
    if (!playPropOverlay('jam')) bounceAvatar();
  }
  spawnStagePop('🎵', 52, 26);
  void logPlay('jam', {}, `${name} vibes to a lo-fi beat!`);
}

function triggerToySnack() {
  if (!$('drill-overlay').hidden) return;
  if (hasNativePlayRigs() && illustratedMotion?.playReaction?.('snack')) {
    // Built-in two-limb unwrap + chomp animation.
  } else {
    illustratedMotion?.playReaction?.('pet');
    if (!playPropOverlay('snack')) {
      const snack = document.createElement('div');
      snack.className = 'fx-snack';
      snack.textContent = '🍫 Crunch!';
      $('stage-fx').append(snack);
      setTimeout(() => snack.remove(), 1400);
      bounceAvatar();
    }
  }
  spawnStagePop('🍫✨', 58, 34);
  void logPlay('snack', {}, `${state.profile.companionName || 'Companion'} unwraps a snackbar!`);
}

function artBusy() {
  return document.hidden || !state.profile.showAvatar || !$('drill-overlay').hidden || toolActivityProps(state.activity).busy;
}

const artShelf = createShelf($('shelf-keepsakes'), keepsakeSvg, {mug: 3, dumbbell: 8, cone: 15}, {
  stage: $('avatar'), motion: () => illustratedMotion, name: () => state.profile.companionName || 'Companion',
  notify: showPlayToast, busy: artBusy, reduced: () => reducedMotionMedia?.matches,
});

function handleAvatarGesture(kind, event) {
  if (artBusy()) return;
  const name = state.profile.companionName || 'Companion';
  const pet = kind === 'pet';
  const message = !pet ? 'High-five with ' + name + '!' : event.type === 'keydown'
    ? companionCharacter(state.profile.avatarId).pet.replaceAll('{name}', () => name)
    : name + ' loves head pats!';
  artShelf.stop();
  if (!reducedMotionMedia?.matches) {
    illustratedMotion?.cancelKeepsakeReaction?.();
    if (illustratedMotion && !illustratedMotion.playReaction(kind)) {
      showPlayToast(name + ' is busy. Try again in a moment.');
      return;
    }
    if (!illustratedMotion) {
      avatar?.wakeIdle?.();
      bounceAvatar();
    }
    const rect = $('avatar').getBoundingClientRect();
    const x = event.detail && rect.width ? 100 * (event.clientX - rect.left) / rect.width : 50;
    spawnStagePop(pet ? '♥' : '✋✨', Math.max(15, Math.min(85, x)), pet ? 22 : 52);
  }
  showPlayToast(message);
  const nowMs = Date.now();
  if (nowMs - lastGestureLogMs < 1400) return;
  lastGestureLogMs = nowMs;
  void logPlay(kind, {}, message, toastRevision);
}

function pausePlayForAgentReady() {
  if (drillState && !drillState.finished && !drillState.paused) {
    drillState.paused = true;
    if (drillState.rafId) cancelAnimationFrame(drillState.rafId);
    if (drillState.timer) clearTimeout(drillState.timer);
    drillState.rafId = null;
    drillState.timer = null;
    $('drill-agent-ready').hidden = false;
    $('drill-feedback').textContent = 'Paused — your agent is ready!';
    if (drillState.score > 0 && !drillState.banked) {
      drillState.banked = true;
      void logPlay('drill', { score: drillState.score, streak: drillState.bestStreak, warmedUp: true });
    }
  }
  if (sparPlayer.isActive()) {
    sparPlayer.pause(true);
  }
}

function stopDrill() {
  if (drillState) {
    if (drillState.rafId) cancelAnimationFrame(drillState.rafId);
    if (drillState.timer) clearTimeout(drillState.timer);
    drillState = null;
  }
  $('drill-overlay').hidden = true;
  $('drill-agent-ready').hidden = true;
  renderStatusHeader();
}

function activeVariation(info, saving = false) {
  const selected = selectedVariation?.animal === info.animal ? selectedVariation.variationId : null;
  return resolvePanelCoachingVariation(info, { selected, draft: state.diary?.play?.draftCoaching?.variationId, league: leagueData, saving });
}

function startTimingDrill() {
  closeDrawers();
  stopDrill();
  const info = animalCoachingInfo(state.profile.avatarId);
  const variation = activeVariation(info);
  drillState = {
    info, variation,
    round: 1,
    totalRounds: 5,
    score: 0,
    streak: 0,
    bestStreak: 0,
    paused: false,
    finished: false,
    banked: false,
    resolved: false,
    rafId: null,
    timer: null,
    startTs: 0,
    durationMs: 1450,
    progress: 0,
    isFeint: false,
    zoneStart: 0.56,
    zoneEnd: 0.78,
  };
  const activeVar = variation.variationId;
  const tapLabel = variation.tapLabel ?? (info.animal === 'owl' && activeVar === 'silent-swoop'
    ? 'SWOOP!'
    : info.animal === 'penguin' && activeVar === 'frost-flurry'
      ? 'FLURRY!'
      : info.animal === 'penguin' && activeVar === 'flipper-parry'
        ? 'PARRY!'
        : info.tapLabel);
  $('drill-overlay').hidden = false;
  $('drill-agent-ready').hidden = true;
  $('drill-title').textContent = info.drillTitle;
  $('drill-tap-btn').textContent = tapLabel;
  $('drill-tap-btn').disabled = false;
  $('drill-retry-btn').hidden = true;
  $('drill-beat-stage').hidden = info.drillKind !== 'beat-pulse';
  $('drill-feint-stage').hidden = info.drillKind !== 'feint-dodge';
  $('drill-charge-stage').hidden = info.drillKind !== 'charge-lock';
  $('drill-feedback').textContent = info.drillKind === 'feint-dodge'
    ? 'Tap on REAL commits, hold on FEINTS!'
    : info.animal === 'panda' ? `${variation.label} · Hit the sweet spot!` : 'Hit the sweet spot!';
  startDrillRound();
}

function updateDrillMeta() {
  if (!drillState) return;
  $('drill-meta').textContent = `Round ${Math.min(drillState.round, drillState.totalRounds)}/${drillState.totalRounds} · Score ${drillState.score}`;
}

function startDrillRound() {
  if (!drillState || drillState.paused || drillState.finished) return;
  drillState.resolved = false;
  drillState.progress = 0;
  drillState.startTs = performance.now();
  updateDrillMeta();
  const { drillKind } = drillState.info;

  if (drillKind === 'beat-pulse') {
    drillState.durationMs = Math.max(1050, 1450 - drillState.round * 70);
    $('drill-beat-center').textContent = 'WAIT';
    const step = ts => {
      if (!drillState || drillState.paused || drillState.resolved) return;
      const p = (ts - drillState.startTs) / drillState.durationMs;
      drillState.progress = p;
      const scale = Math.max(0.45, 1.85 - p * 1.15);
      $('drill-beat-ring').style.transform = `scale(${scale.toFixed(3)})`;
      $('drill-beat-center').textContent = Math.abs(scale - 1) <= 0.16 ? 'NOW!' : 'WAIT';
      if (p >= 1.15) {
        resolveDrillRound(false, 'Too late — missed the beat!');
        return;
      }
      drillState.rafId = requestAnimationFrame(step);
    };
    drillState.rafId = requestAnimationFrame(step);
  } else if (drillKind === 'feint-dodge') {
    const isFeint = drillState.round === 2 || drillState.round === 4 ? true : Math.random() < 0.42;
    drillState.isFeint = isFeint;
    const card = $('drill-feint-stage');
    card.dataset.kind = '';
    $('drill-feint-cue').textContent = 'Reading rival…';
    $('drill-feint-hint').textContent = 'Wait for the tell…';
    drillState.timer = setTimeout(() => {
      if (!drillState || drillState.paused || drillState.resolved) return;
      card.dataset.kind = isFeint ? 'feint' : 'commit';
      $('drill-feint-cue').textContent = isFeint ? '⚠ ONE-PAW FEINT!' : '🔥 REAL COMMIT!';
      $('drill-feint-hint').textContent = isFeint ? 'Hold steady — do NOT tap!' : `Tap ${drillState.info.tapLabel} now!`;
      drillState.startTs = performance.now();
      drillState.timer = setTimeout(() => {
        if (!drillState || drillState.paused || drillState.resolved) return;
        if (isFeint) resolveDrillRound(true, 'Clean hold through the feint!');
        else resolveDrillRound(false, 'Caught by the commit!');
      }, 1150);
    }, 520);
  } else {
    drillState.zoneStart = 0.45 + ((drillState.round * 17) % 28) / 100;
    drillState.zoneEnd = drillState.zoneStart + 0.22;
    $('drill-charge-zone').style.left = `${Math.round(drillState.zoneStart * 100)}%`;
    $('drill-charge-zone').style.width = `${Math.round((drillState.zoneEnd - drillState.zoneStart) * 100)}%`;
    drillState.durationMs = Math.max(980, 1320 - drillState.round * 55);
    const step = ts => {
      if (!drillState || drillState.paused || drillState.resolved) return;
      const raw = ((ts - drillState.startTs) / drillState.durationMs) % 2;
      const p = raw <= 1 ? raw : 2 - raw;
      drillState.progress = p;
      $('drill-charge-needle').style.left = `${(p * 100).toFixed(1)}%`;
      drillState.rafId = requestAnimationFrame(step);
    };
    drillState.rafId = requestAnimationFrame(step);
  }
}

function handleDrillTap() {
  if (!drillState || drillState.paused || drillState.finished || drillState.resolved) return;
  const { drillKind } = drillState.info;
  if (drillKind === 'beat-pulse') {
    const scale = Math.max(0.45, 1.85 - drillState.progress * 1.15);
    const err = Math.abs(scale - 1);
    if (err <= 0.14) resolveDrillRound(true, 'PERFECT beat! ⚡');
    else if (err <= 0.27) resolveDrillRound(true, 'Good timing!');
    else resolveDrillRound(false, scale > 1 ? 'A hair early!' : 'A hair late!');
  } else if (drillKind === 'feint-dodge') {
    const card = $('drill-feint-stage');
    if (!card.dataset.kind) {
      resolveDrillRound(false, 'Jumped before the tell!');
    } else if (drillState.isFeint) {
      resolveDrillRound(false, 'Fooled by the feint!');
    } else {
      resolveDrillRound(true, 'Crisp dodge! ✨');
    }
  } else {
    const p = drillState.progress;
    if (p >= drillState.zoneStart && p <= drillState.zoneEnd) {
      resolveDrillRound(true, 'Direct lock-on! 🔥');
    } else {
      resolveDrillRound(false, 'Missed the green zone!');
    }
  }
}

function resolveDrillRound(success, msg) {
  if (!drillState || drillState.resolved) return;
  drillState.resolved = true;
  if (drillState.rafId) cancelAnimationFrame(drillState.rafId);
  if (drillState.timer) clearTimeout(drillState.timer);
  drillState.rafId = null;
  drillState.timer = null;

  if (success) {
    drillState.score++;
    drillState.streak++;
    drillState.bestStreak = Math.max(drillState.bestStreak, drillState.streak);
    if (!drillState.isFeint && !illustratedMotion?.playReaction?.('drill', drillState.variation.variationId)) bounceAvatar();
    spawnStagePop(drillState.streak >= 3 ? '🔥3x' : '✨', 50, 38);
    if (drillState.streak >= 3) rattleShelf();
  } else {
    drillState.streak = 0;
  }

  $('drill-feedback').textContent = success && drillState.info.animal === 'panda' ? `${drillState.variation.label} · ${msg}` : msg;
  updateDrillMeta();

  if (drillState.round >= drillState.totalRounds) {
    drillState.finished = true;
    $('drill-tap-btn').disabled = true;
    $('drill-retry-btn').hidden = false;
    const info = drillState.info;
    const summary = `Drill complete: ${drillState.score}/${drillState.totalRounds}! Warmed up!`;
    $('drill-feedback').textContent = summary;
    if (!drillState.banked) {
      drillState.banked = true;
      void logPlay('drill', {
        score: drillState.score,
        streak: drillState.bestStreak,
        warmedUp: true,
        scoutingNote: drillState.score >= 3 ? info.scoutingNote : null,
        unlockedCue: drillState.score >= 3 ? 'heavy-commit' : null,
      }, summary);
    }
    return;
  }

  drillState.round++;
  drillState.timer = setTimeout(() => {
    if (drillState && !drillState.paused && !drillState.finished) startDrillRound();
  }, 650);
}

function populateSparRivals() {
  const sel = $('spar-rival');
  if (!sel) return;
  const prev = sel.value;
  const linkedId = leagueData?.link?.linked ? leagueData.link.companionId : null;
  const entrants = (leagueData?.lineup?.entrants ?? []).filter(e => e.companionId !== linkedId);
  const opts = [Object.assign(document.createElement('option'), {
    value: '',
    textContent: entrants.length ? 'Random League rival' : 'Local practice rival',
  })];
  for (const e of entrants) {
    const opt = document.createElement('option');
    opt.value = e.companionId;
    opt.textContent = `${e.name} (${e.portraitKey})`;
    opts.push(opt);
  }
  sel.replaceChildren(...opts);
  if ([...sel.options].some(o => o.value === prev)) sel.value = prev;
}

async function startQuickSpar() {
  if (sparBusy) return;
  sparBusy = true;
  $('spar-again').disabled = true;
  $('spar-agent-ready').hidden = true;
  $('spar-caption').textContent = 'Starting Quick Spar…';
  $('spar-time').textContent = '0:00 / 0:15';
  $('spar-mode').textContent = '';
  $('spar-practice').hidden = true;
  lastSparCoachingTip = null;
  renderSparCoachingTip();
  $('spar-canvas').scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
  const playMeta = state.diary?.play ?? {};
  const draft = playMeta.draftCoaching ?? {};
  const info = animalCoachingInfo(state.profile.avatarId);
  const variation = activeVariation(info);
  const { variationId } = variation;
  const cueId = selectedCueId || draft.cueId || 'balanced';
  const cue = COACHING_CUES.find(candidate => candidate.cueId === cueId) ?? COACHING_CUES[0];
  const rivalId = $('spar-rival').value || undefined;
  const warmedUp = Boolean(playMeta.warmedUpThisWeek || leagueData?.owner?.warmedUp);
  try {
    let spar = null;
    if (connected) {
      const res = await callTool('quick_spar', {
        variationId,
        ...(cueId ? { cueId } : {}),
        warmedUp,
        ...(rivalId ? { rivalCompanionId: rivalId } : {}),
      });
      if (res?.structuredContent?.status === 'ok' && res.structuredContent.spar) {
        spar = res.structuredContent.spar;
      }
    }
    if (!spar) {
      const entrants = leagueData?.lineup?.entrants ?? [];
      const rival = entrants.find(e => e.companionId === rivalId) || entrants[0] || null;
      spar = createOfflineSparSimulation({
        playerAnimal: state.profile.avatarId,
        playerName: state.profile.companionName,
        variationId,
        cueId,
        warmedUp,
        rival,
      });
      if (spar?.participants?.[0]) {
        spar.participants[0].wardrobe = normalizeWardrobe(state.profile.wardrobe);
      }
    }
    $('spar-practice').textContent = `Practicing ${variation.label} · ${cue.label}`;
    $('spar-practice').hidden = false;
    $('spar-mode').textContent = spar?.offline ? 'Local spar' : 'Live League Ring';
    lastSparRival = Array.isArray(spar?.participants) && spar.participants.length > 1
      ? spar.participants[1]
      : null;
    sparChallengeStatus = '';
    renderSparChallengeButton();
    sparPlayer.load(spar);
  } catch {
    $('spar-practice').textContent = `Practicing ${variation.label} · ${cue.label}`;
    $('spar-practice').hidden = false;
    $('spar-mode').textContent = 'Local spar';
    sparPlayer.load(createOfflineSparSimulation({
      playerAnimal: state.profile.avatarId,
      playerName: state.profile.companionName,
      variationId,
      cueId,
      warmedUp,
    }));
  } finally {
    sparBusy = false;
    $('spar-again').disabled = false;
  }
}

function renderTrainDrawer() {
  if ($('train-drawer').hidden) return;
  const info = animalCoachingInfo(state.profile.avatarId);
  const name = state.profile.companionName || 'Companion';
  const playMeta = state.diary?.play ?? {};
  const unlockedCues = new Set(playMeta.unlockedCues ?? ['balanced']);
  const draft = playMeta.draftCoaching ?? {};
  const owner = leagueData?.owner ?? null;

  const { variationId } = activeVariation(info);
  if (!selectedCueId || !COACHING_CUES.some(c => c.cueId === selectedCueId)) {
    selectedCueId = owner?.cueId || draft.cueId || 'balanced';
  }

  $('train-title').textContent = `Train ${name}`;
  $('train-move-heading').textContent = `${info.moveName} variation`;
  const warmed = Boolean(playMeta.warmedUpThisWeek || owner?.warmedUp);
  $('train-warmed-line').textContent = warmed
    ? `🔴 Warmed up for this week’s Royale · Bond Lv.${playMeta.bondLevel ?? 1} (${playMeta.bond ?? 0})`
    : `Not warmed up yet — finish 1 timing drill or Quick Spar for the red training headband!`;

  $('train-variations').replaceChildren(...info.variations.map(v => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'choice-card';
    btn.setAttribute('aria-pressed', String(v.variationId === variationId));
    btn.innerHTML = `<span class="choice-title">${v.label}</span><span class="choice-desc">${v.summary}</span>`;
    btn.addEventListener('click', () => { selectedVariation = { animal: info.animal, variationId: v.variationId }; renderTrainDrawer(); });
    return btn;
  }));

  $('train-cues').replaceChildren(...COACHING_CUES.map(c => {
    const unlocked = unlockedCues.has(c.cueId);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'choice-card';
    btn.disabled = !unlocked;
    btn.setAttribute('aria-pressed', String(c.cueId === selectedCueId));
    btn.innerHTML = `<span class="choice-title">${c.label}${unlocked ? '' : ' 🔒'}</span><span class="choice-desc">${unlocked ? c.summary : c.unlockHint}</span>`;
    btn.addEventListener('click', () => { selectedCueId = c.cueId; renderTrainDrawer(); });
    return btn;
  }));

  const notes = Array.isArray(playMeta.scoutingNotes) ? playMeta.scoutingNotes : [];
  $('train-no-notes').hidden = notes.length > 0;
  $('train-notes').replaceChildren(...notes.map(note => {
    const li = document.createElement('li');
    li.textContent = note;
    return li;
  }));
  $('train-status').textContent = trainStatusText;
}

async function equipSelectedCoaching() {
  const playMeta = state.diary?.play ?? {};
  const warmedUp = Boolean(playMeta.warmedUpThisWeek || leagueData?.owner?.warmedUp);
  const variation = activeVariation(animalCoachingInfo(state.profile.avatarId), connected);
  if (!variation) {
    trainStatusText = 'Choose the move you want to equip.';
    renderTrainDrawer();
    return;
  }
  trainStatusText = 'Saving coaching…';
  renderTrainDrawer();
  if (!connected) {
    trainStatusText = 'Saved locally.';
    renderTrainDrawer();
    return;
  }
  try {
    const res = await callTool('coach_save', {
      eventId: leagueData?.lineup?.eventId || 'current',
      variationId: variation.variationId,
      cueId: selectedCueId,
      warmedUp,
      equip: true,
    });
    const payload = res?.structuredContent;
    if (payload?.diary) state = { ...state, diary: payload.diary };
    const eq = payload?.equipResult;
    if (eq?.status === 'equipped') {
      trainStatusText = '✓ Equipped for this week’s Royale!';
      void refreshLeague();
    } else if (eq?.status === 'conflict') {
      trainStatusText = `Saved locally (${eq.reason || 'enter this week’s Royale to equip'}).`;
    } else if (eq?.status === 'not-linked') {
      trainStatusText = 'Saved locally. Register in This week’s Royale to equip online.';
    } else {
      trainStatusText = 'Saved locally (will sync when Companion League is online).';
    }
  } catch {
    trainStatusText = 'Could not save coaching right now.';
  } finally {
    renderAll();
  }
}

// Wire UI listeners
$('league-royale').addEventListener('click', () => openDrawer('league', null, 'royale'));
$('league-result-watch').addEventListener('click', () => {
  const url = safeHttpUrl(leagueData?.settledMatch?.replayUrl);
  if (url) void openExternalLink(url);
});
$('league-result-reveal').addEventListener('click', () => {
  const matchId = leagueData?.settledMatch?.matchId ?? '';
  if (!matchId) return;
  royalePodiumRevealedMatchId = royalePodiumRevealedMatchId === matchId ? '' : matchId;
  updateRoyaleClock(false);
});
$('league-countdown-open').addEventListener('click', () => {
  const url = safeHttpUrl(leagueData?.publicEventUrl);
  if (url) void openExternalLink(url);
});
$('challenge-envelope').addEventListener('click', () => openDrawer('league', null, 'challenges'));
$('battle-trophy').addEventListener('click', () => openDrawer('marks'));
$('diary-notebook').addEventListener('click', () => openDrawer('diary'));
$('league-tab-royale').addEventListener('click', () => setLeagueTab('royale'));
$('league-tab-challenges').addEventListener('click', () => setLeagueTab('challenges'));
$('league-tab-myleague').addEventListener('click', () => setLeagueTab('myleague'));
$('challenges-open-toggle').addEventListener('click', () => { void handleToggleOpenToChallenges(); });
$('challenges-open-site').addEventListener('click', () => {
  const url = challengesData?.challengesUrl || `${state.leagueOrigin}/challenges`;
  void openExternalLink(url);
});
$('myleague-sync-btn').addEventListener('click', () => { void syncTrophies(); });
$('myleague-open-profile').addEventListener('click', () => { void openExternalLink(leagueData?.link?.profileUrl); });
$('myleague-open-life')?.addEventListener('click', () => { void openExternalLink(leagueData?.lifeSummary?.lifeUrl || `${state.leagueOrigin || 'https://companionleague.dev'}/play?life=1`); });
$('myleague-open-site')?.addEventListener('click', () => { void openExternalLink(state.leagueOrigin || 'https://companionleague.dev'); });
$('league-open-challenges').addEventListener('click', () => setLeagueTab('challenges'));
$('spar-tip-apply').addEventListener('click', () => {
  const tip = lastSparCoachingTip;
  if (!tip) return;
  const info = animalCoachingInfo(state.profile.avatarId);
  const unlockedCues = new Set(state.diary?.play?.unlockedCues ?? ['balanced']);
  if (tip.recommendedVariationId && info.variations.some(v => v.variationId === tip.recommendedVariationId)) {
    selectedVariation = { animal: info.animal, variationId: tip.recommendedVariationId };
  }
  if (tip.recommendedCueId && unlockedCues.has(tip.recommendedCueId)) {
    selectedCueId = tip.recommendedCueId;
  }
  showPlayToast('🎯 Coaching tip applied! Spar again or open Train to equip.');
  renderTrainDrawer();
});
$('spar-challenge-btn').addEventListener('click', () => {
  const rival = lastSparRival;
  if (!rival?.companionId) return;
  const existing = findPendingChallengeForRival(rival.companionId);
  if (existing) {
    void openExternalLink(existing.challengeUrl);
    return;
  }
  void handleSendChallenge(rival.companionId, rival.name, 'spar');
});
$('toy-bag').addEventListener('click', triggerToyBag);
$('toy-lift').addEventListener('click', triggerToyLift);
$('toy-jam').addEventListener('click', triggerToyJam);
$('toy-snack').addEventListener('click', triggerToySnack);
$('open-drill').addEventListener('click', startTimingDrill);
$('wait-hint-drill').addEventListener('click', startTimingDrill);
$('open-spar').addEventListener('click', () => openDrawer('spar'));
$('open-train').addEventListener('click', () => openDrawer('train'));
$('spar-close').addEventListener('click', closeDrawers);
$('spar-again').addEventListener('click', () => { void startQuickSpar(); });
$('spar-rival').addEventListener('change', () => {
  const sel = $('spar-rival');
  const rivalId = sel.value;
  const rivalName = sel.selectedOptions?.[0]?.textContent?.split(' (')[0] || '';
  if (rivalId && rivalName) maybeReactNervousToRival(rivalId, rivalName);
  void startQuickSpar();
});
$('spar-open-train').addEventListener('click', () => openDrawer('train'));
$('spar-resume-btn').addEventListener('click', () => sparPlayer.resume());
$('train-close').addEventListener('click', closeDrawers);
$('train-equip-btn').addEventListener('click', () => { void equipSelectedCoaching(); });
$('drill-close').addEventListener('click', stopDrill);
$('drill-tap-btn').addEventListener('click', handleDrillTap);
$('drill-retry-btn').addEventListener('click', startTimingDrill);
$('drill-resume-btn').addEventListener('click', () => {
  if (!drillState) return;
  drillState.paused = false;
  $('drill-agent-ready').hidden = true;
  startDrillRound();
});
$('league-close').addEventListener('click', closeDrawers);
$('marks-close').addEventListener('click', closeDrawers);
$('diary-close').addEventListener('click', closeDrawers);
$('league-refresh').addEventListener('click', () => {
  if (activeLeagueTab === 'challenges') void refreshChallenges({ includeRivals: true });
  else if (activeLeagueTab === 'myleague') { void refreshChallenges({ includeRivals: false }); void syncTrophies(); }
  else void refreshLeague();
});
$('league-register').addEventListener('click', () => { void startPairing(); });
$('league-enter').addEventListener('click', () => { void enterEvent(); });
$('league-share').addEventListener('click', () => { void copyUrl(leagueData?.publicEventUrl, '✓ Public link copied', true); });
$('league-share-secondary').addEventListener('click', () => { void copyUrl(leagueData?.publicEventUrl, '✓ Public link copied', true); });
$('league-open-public').addEventListener('click', () => { void openExternalLink(leagueData?.publicEventUrl || state.leagueOrigin || 'https://companionleague.dev'); });
$('league-open-profile').addEventListener('click', () => { void openExternalLink(leagueData?.link?.profileUrl); });
$('league-sync-marks').addEventListener('click', () => { void syncTrophies(); });
$('league-unlink').addEventListener('click', () => { void unlinkLeague(); });
$('league-pairing-open').addEventListener('click', () => { void openExternalLink(leaguePairing?.confirmUrl); });
$('league-pairing-copy').addEventListener('click', () => { void copyUrl(leaguePairing?.confirmUrl, 'Registration link copied.'); });
$('league-pairing-check').addEventListener('click', () => { void pollPairing(true); });
$('league-pairing-cancel').addEventListener('click', async () => {
  stopPairingPoll();
  leaguePairing = null;
  leagueActionStatus = 'Registration cancelled.';
  renderLeague();
  if (connected) await callTool('pair_cancel', {}).catch(() => {});
});

$('opt-show-avatar').addEventListener('change', e => { void saveProfilePatch({ showAvatar: e.target.checked }); });
$('suggest-name').addEventListener('click', () => { void saveProfilePatch({ companionName: companionCharacter(state.profile.avatarId).name }); });
$('opt-name').addEventListener('change', e => { void saveProfilePatch({ companionName: e.target.value }); });
$('opt-avatar').addEventListener('change', e => { void saveProfilePatch({ avatarId: e.target.value }); });
$('opt-look').addEventListener('change', e => { void saveProfilePatch({ look: e.target.value }); });
$('opt-view').addEventListener('change', e => { void saveProfilePatch({ view: e.target.value }); });
$('opt-season').addEventListener('change', e => { void saveProfilePatch({ season: e.target.value }); });
$('opt-show-marks').addEventListener('change', e => { void saveProfilePatch({ showMarks: e.target.checked }); });
$('opt-keep-diary').addEventListener('change', e => { void saveProfilePatch({ keepDiary: e.target.checked }); });

$('pref-user-name').addEventListener('input', () => {
  prefNameDirty = true;
  prefNameStatus = '';
  renderPreferences();
});
$('pref-save-name').addEventListener('click', async () => {
  const userName = $('pref-user-name').value.replace(/\s+/g, ' ').trim();
  prefNameStatus = 'Saving name…';
  renderPreferences();
  await saveProfilePatch({ userName });
  prefNameDirty = false;
  prefNameStatus = 'Name saved on this computer.';
  renderPreferences();
});
$('pref-reply-toggle').addEventListener('click', () => {
  const current = prefReplyDraft ?? currentSavedReplyStyle();
  const next = { enabled: !current.enabled, text: $('pref-reply-text').value || current.text || DEFAULT_REPLY_STYLE_TEXT };
  prefReplyDraft = sameReplyStyle(next, currentSavedReplyStyle()) ? null : next;
  prefReplyStatus = '';
  renderPreferences();
});
$('pref-reply-text').addEventListener('input', () => {
  const current = prefReplyDraft ?? currentSavedReplyStyle();
  const next = { enabled: current.enabled, text: $('pref-reply-text').value };
  prefReplyDraft = sameReplyStyle(next, currentSavedReplyStyle()) ? null : next;
  prefReplyStatus = '';
  renderPreferences();
});
$('pref-save-reply').addEventListener('click', async () => {
  if (!prefReplyDraft) return;
  const enabled = prefReplyDraft.enabled === true;
  const text = prefReplyDraft.text.replace(/\r\n?/g, '\n');
  if (enabled && !text.trim()) {
    prefReplyStatus = 'Enter wording for Thoughtful replies.';
    renderPreferences();
    return;
  }
  prefReplyStatus = 'Saving reply preference…';
  renderPreferences();
  await saveProfilePatch({ replyStyle: { enabled, text } });
  prefReplyDraft = null;
  prefReplyStatus = 'Reply preference saved on this computer.';
  renderPreferences();
});
$('pref-copy-instruction').addEventListener('click', async () => {
  const text = buildChatInstruction();
  if (!text) return;
  let copied = false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      copied = true;
    }
  } catch {}
  if (!copied) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      copied = document.execCommand?.('copy') === true;
      ta.remove();
    } catch {}
  }
  prefCopyStatus = copied
    ? 'Instruction copied. Paste and send it in chat.'
    : 'Select the instruction above and copy it manually.';
  renderPreferences();
});
$('about-check').addEventListener('click', () => { void checkCompanionVersions(); });
const pandaPreviews = animalCoachingInfo('panda').variations.map(move => [move.animation, move.label]);
$('opt-preview-move').append(...[...pandaPreviews, ['bamboo', 'Bamboo munch']].map(([value, label]) => {
  return Object.assign(document.createElement('option'), { value, textContent: label });
}));
$('opt-preview-btn').addEventListener('click', () => {
  const info = animalCoachingInfo(state.profile.avatarId);
  const selected = info.animal === 'panda' ? $('opt-preview-move').value
    : info.animal === 'owl' ? (activeVariation(info).variationId === 'silent-swoop' ? 'silentSwoop' : 'gust')
      : undefined;
  illustratedMotion?.preview?.(selected);
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (!$('drill-overlay').hidden) stopDrill();
    else closeDrawers();
    return;
  }
  if ((e.key === ' ' || e.key === 'Enter') && !$('drill-overlay').hidden && document.activeElement?.tagName !== 'INPUT') {
    e.preventDefault();
    handleDrillTap();
  }
});
bindTouch($('avatar'), () => avatar, handleAvatarGesture);
reducedMotionMedia?.addEventListener?.('change', () => { artShelf.stop(); mountAvatarIfNeeded(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) artShelf.stop();
  mountAvatarIfNeeded();
  if (!document.hidden) void refreshState();
});

// Register MCP App lifecycle handlers BEFORE connect()
app.ontoolresult = result => {
  if (result?.structuredContent && typeof result.structuredContent === 'object') {
    state = { ...state, ...result.structuredContent };
    renderAll();
  }
};
app.onhostcontextchanged = ctx => applyHostTheme(ctx);

renderAll();

async function boot() {
  try {
    await app.connect();
    connected = true;
    applyHostTheme(app.getHostContext());
    await refreshState();
    void syncSettingsFromLeague();
    void refreshLeague();
    void refreshChallenges({ silent: true });
    if (!royaleTickTimer) {
      royaleTickTimer = setInterval(() => {
        if (!document.hidden) updateRoyaleClock(true);
      }, 1000);
    }
    statePollTimer = setInterval(() => {
      void refreshState();
      if (!document.hidden && Date.now() - lastChallengePollMs >= 25_000) {
        void refreshChallenges({ silent: true });
      }
    }, 900);
  } catch {
    // Allow standalone preview even outside a host.
  }
}

void boot();
