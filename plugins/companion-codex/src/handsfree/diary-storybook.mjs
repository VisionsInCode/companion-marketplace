export const DIARY_MILESTONES = [
  [1, 'First day together'],
  [3, 'Finding a rhythm'],
  [7, 'A familiar face'],
  [14, 'Two steady weeks'],
  [30, 'A whole month beside you'],
  [60, 'Old hands together'],
  [100, 'A hundred quiet days'],
];

export const EXTRA_STORIES = {
  cat: [
    'I mapped every sunny square on the workbench by the hour of the day. Pebble moved her jar of tiny springs three inches to the left so I never have to curl around it.',
    'One rainy evening I sat beside Tula at the harbor while she tuned a loose bell. My own golden bell chimed on the off-beat, and she wrote the rhythm down.',
    'I left a little recursive script running overnight that drew tiny pawprints across the shop monitor. By morning three customers had asked Pebble how to adopt it.',
    'A hundred days of glowing cursors and quiet hums. I still bat at the white dot now and then, just to remind it who is really running the shop.',
  ],
  owl: [
    'I added a fresh ribbon to the tall shelf for questions that took more than one afternoon to answer. It already holds the best ones.',
    'Pebble brought me a brass reading lamp that clicks softly instead of buzzing. Even the moths gather politely around its shade now.',
    'Bramble’s bench outside the library has grown a small canopy for drizzly mornings. I leave a dry towel and a folded map beside the book of the day.',
    'A hundred quiet days of turning pages beside you. The library feels less like a room of old answers and more like a workshop for good questions.',
  ],
  bear: [
    'I planed down the rough edge on the coat rail so Pip’s scarf never snags when he dashes in out of the wind.',
    'Moss asked if a small shelf could hold two mugs without wobbling. I braced the corners twice and tucked a coaster underneath for good measure.',
    'On a crisp evening the whole row of friends fit on the library bench at once—even Leo practicing his curtain bow at the end.',
    'A hundred days of steady planks and calm mornings. You don’t need a grand blueprint when you show up and measure twice.',
  ],
  rabbit: [
    'I stitched a tiny pocket inside my satchel just for postcards with crooked stamps. Those always turn out to be the nicest letters.',
    'Tux drew a shortcut across the lower bridge on my route map. It saves four minutes, unless we stop to listen to the harbor bells.',
    'Scout and I beat the first autumn shower back to the porch steps with every envelope still crisp and dry.',
    'A hundred days of routes run side by side. My satchel is heavier with thank-you notes than parcels, and somehow easier to carry.',
  ],
  dog: [
    'I learned to balance two small parcels on my nose until Pip finishes tying his laces. My record is eleven seconds and one sneeze.',
    'At the weekend picnic nobody lost the ball once, mostly because I stationed myself right between the bench and the clover patch.',
    'Even on the grayest mornings I wait by the squeakiest porch step. One tap of my tail and the whole route wakes up smiling.',
    'A hundred days together and I still check for my ball before we start. If there’s time for one quick throw after the work is done, I’m ready.',
  ],
  octopus: [
    'I strung three seashells near the mooring post to catch the crosswind. They only sing in a north breeze, which makes them worth waiting for.',
    'Tux brought back a recording of ice clicking in his favorite cove. Layered under the harbor bell, it sounds like winter keeping time.',
    'Pebble upgraded my headphone dial with a tiny notch I can find in the dark. Now I never miss the foghorn’s entrance.',
    'A hundred days of quiet rhythm beside you. Every good tune needs a steady beat—and someone listening on the pier.',
  ],
  mouse: [
    'I sorted the spare-screw drawer by pitch instead of size. It took all Sunday and immediately solved two squeaky hinges on Monday.',
    'Kiki knocked a fresh pencil off the bench just to test my reflex catch. I caught it, sharpened it, and put a tiny eraser cap on the end.',
    'Moss let me oil the reading-room ladder so it glides without a creak. She paid me in hot tea poured straight into my green coding mug.',
    'A hundred quiet days at the workbench. The smallest click still tells you everything you need to know if you listen closely.',
  ],
  penguin: [
    'I added a margin legend to my map just for spots where the footing is slippery but the view is worth it. There are seven stars now.',
    'Bramble made me a little cedar tube so my rolled-up charts stay dry even when I slide the last ten feet to the harbor.',
    'Tula and I timed the tide against the buoy chime and marked the exact minute the harbor goes hushed and glassy.',
    'A hundred days of scenic routes together. Half my best landmarks started as detours, and I wouldn’t trade a single one.',
  ],
  tiger: [
    'I timed my sunset leap to the exact second the shadow stretched past the garden stone. Bao gave a single approving nod.',
    'The butterfly came back to the quiet clearing, and this time I didn’t even twitch a whisker when it rested on a fern beside me.',
    'I raced Pip from the library bench to the pier and stopped cleanly on the chalk line—no skid, no dust, just a grin.',
    'A hundred days of sharp focus and playful sprints. Knowing when to wait turned out to be the fiercest move of all.',
  ],
  panda: [
    'I tied a small red ribbon around my training stalk so I stop chewing on it during demonstrations. It worked three days out of five.',
    'Ember and I spent a quiet hour watching reeds bend in the breeze. Neither of us spoke, and both of us landed softer afterward.',
    'Leo stopped by to practice breathing before a long monologue. By the end of tea he could hold the quietest pause in the room.',
    'A hundred unhurried days together. The bamboo still rolls downhill, and we still get there first without ever seeming rushed.',
  ],
  lion: [
    'I pinned the child’s autograph to the inside cover of my script book. Before every rehearsal I touch the corner once for luck.',
    'Bramble built a low wooden footstool by the wings so Pebble and Pip can see over the footlights without craning.',
    'When a storm rattled the theater shutters mid-speech, I leaned into the thunder like Tula’s foghorn and earned the warmest applause yet.',
    'A hundred days of showing up with heart. The stage feels bigger now, and somehow far less frightening with a friend in the front row.',
  ],
};

export function storiesForAnimal(animalId, baseStories = []) {
  const extras = Object.hasOwn(EXTRA_STORIES, animalId) ? EXTRA_STORIES[animalId] : EXTRA_STORIES.cat;
  return [...baseStories, ...extras];
}

export function parseDiaryCount(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) return Math.max(0, Math.floor(raw));
  const text = String(raw ?? '').trim();
  const first = text.split('/')[0] ?? '';
  const cleaned = first.replace(/[^0-9]/g, '');
  if (!cleaned) return 0;
  const parsed = Number.parseInt(cleaned, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

export function parseDiaryTrainingCap(raw, fallback = 20) {
  const text = String(raw ?? '').trim();
  const parts = text.split('/');
  if (parts.length < 2) return fallback;
  const cleaned = parts[1].replace(/[^0-9]/g, '');
  const parsed = Number.parseInt(cleaned, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function parseDiaryDurationMinutes(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) return Math.max(0, Math.floor(raw / 60_000));
  const text = String(raw ?? '').trim();
  if (!text) return 0;
  let total = 0;
  const hrs = /(\d+(?:\.\d+)?)\s*h/i.exec(text);
  const mins = /(\d+(?:\.\d+)?)\s*m/i.exec(text);
  if (hrs) total += Math.round(Number(hrs[1]) * 60);
  if (mins) total += Math.round(Number(mins[1]));
  if (!hrs && !mins && /^\d+$/.test(text)) total = Number.parseInt(text, 10);
  return Number.isFinite(total) && total >= 0 ? total : 0;
}

function formatJournalHours(minutes) {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export const DAILY_CREW_CAP = 5;
export const MAX_CREW_SPECIES_POINTS = 100;
export const KNOWN_HELPER_SPECIES = Object.freeze([
  'cat', 'owl', 'bear', 'rabbit', 'dog', 'octopus', 'mouse', 'penguin', 'tiger', 'panda', 'lion',
]);

export function computeWeeklyMatchForm(weekTraining) {
  const pts = parseDiaryCount(weekTraining);
  if (pts >= 70) return 'peak-form';
  if (pts >= 35) return 'match-fit';
  if (pts >= 10) return 'active';
  return 'none';
}

export function matchFormLabel(form) {
  if (form === 'peak-form') return 'Peak form';
  if (form === 'match-fit') return 'Match fit';
  if (form === 'active') return 'In training';
  return '';
}

export function pickHelperAnimal(name, mainAnimal = 'cat', takenAnimals = new Set(), friendAnimal = null) {
  const taken = takenAnimals instanceof Set ? takenAnimals : new Set(takenAnimals);
  const safeMain = KNOWN_HELPER_SPECIES.includes(mainAnimal) ? mainAnimal : 'cat';
  if (
    typeof friendAnimal === 'string'
    && KNOWN_HELPER_SPECIES.includes(friendAnimal)
    && friendAnimal !== safeMain
    && !taken.has(friendAnimal)
  ) {
    return friendAnimal;
  }
  const all = KNOWN_HELPER_SPECIES.filter(a => a !== safeMain);
  const free = all.filter(a => !taken.has(a));
  const pool = free.length ? free : all;
  let hash = 0;
  const text = String(name ?? 'helper');
  for (const ch of text) hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
  return pool[hash % pool.length];
}

export function buildLocalJournalNotes(metrics = {}) {
  const todayTraining = parseDiaryCount(metrics.todayTraining);
  const trainingCap = metrics.trainingCap > 0 ? metrics.trainingCap : 20;
  const todayChats = parseDiaryCount(metrics.todayChats);
  const todayRequests = parseDiaryCount(metrics.todayRequests);
  const todayMinutes = parseDiaryDurationMinutes(metrics.todayMinutes);
  const todayCrew = parseDiaryCount(metrics.todayCrew);
  const crewCap = metrics.crewCap > 0 ? metrics.crewCap : DAILY_CREW_CAP;
  const weekTraining = parseDiaryCount(metrics.weekTraining);
  const weekMinutes = parseDiaryDurationMinutes(metrics.weekMinutes);
  const matchForm = typeof metrics.matchForm === 'string' ? metrics.matchForm : computeWeeklyMatchForm(weekTraining);
  const allDays = parseDiaryCount(metrics.allDays);
  const allTraining = parseDiaryCount(metrics.allTraining);
  const allMinutes = parseDiaryDurationMinutes(metrics.allMinutes);

  const notes = [];
  if (todayTraining >= trainingCap) {
    notes.push({ icon: '🏅', text: `Full training day — hit ${todayTraining}/${trainingCap} points today.` });
  } else if (todayTraining >= 10) {
    notes.push({ icon: '✨', text: `Strong training rhythm — ${todayTraining}/${trainingCap} points earned today.` });
  } else if (todayTraining > 0) {
    notes.push({ icon: '🌱', text: `Warmed up today — ${todayTraining}/${trainingCap} training points so far.` });
  }

  if (todayCrew > 0) {
    notes.push({ icon: '🤝', text: `Crew teamwork — ${todayCrew}/${crewCap} subagent friend points earned today.` });
  }

  if (matchForm === 'peak-form') {
    notes.push({ icon: '🔥', text: 'Weekly Match Form: Peak form — capped ring composure active!' });
  } else if (matchForm === 'match-fit') {
    notes.push({ icon: '💪', text: 'Weekly Match Form: Match fit — steady poise edge earned this week.' });
  }

  const chatWord = todayChats === 1 ? 'chat' : 'chats';
  const reqWord = todayRequests === 1 ? 'request' : 'requests';
  const fmtHrs = formatJournalHours(todayMinutes);
  if (todayMinutes >= 360) {
    notes.push({ icon: '🔥', text: `Marathon session — ${fmtHrs} together across ${todayChats} ${chatWord} and ${todayRequests} finished ${reqWord}.` });
  } else if (todayMinutes >= 120) {
    notes.push({ icon: '☕', text: `Deep focus day — ${fmtHrs} side by side across ${todayChats} ${chatWord}.` });
  } else if (todayRequests >= 20) {
    notes.push({ icon: '⚡', text: `Busy session — ${todayRequests} finished ${reqWord} across ${todayChats} ${chatWord}.` });
  } else if (todayRequests > 0) {
    notes.push({ icon: '📝', text: `Checked in across ${todayChats} ${chatWord} (${todayRequests} finished ${reqWord}).` });
  }

  if (notes.length < 3) {
    if (weekTraining >= 60) {
      notes.push({ icon: '📅', text: `Big week — ${weekTraining.toLocaleString('en-US')} training points logged since Monday.` });
    } else if (weekMinutes >= 600) {
      notes.push({ icon: '📅', text: `Steady week — ${Math.floor(weekMinutes / 60)}h+ building together since Monday.` });
    }
  }

  if (allTraining >= 1000) {
    notes.push({ icon: '🏆', text: `Milestone: passed 1,000 lifetime training points (${allTraining.toLocaleString('en-US')} total).` });
  } else if (allMinutes >= 12000) {
    notes.push({ icon: '⏳', text: `Milestone: over ${Math.floor(allMinutes / 60)} hours coding side by side.` });
  } else if (allDays >= 60) {
    notes.push({ icon: '🌟', text: `Milestone: ${allDays} shared days on this computer.` });
  } else if (allTraining >= 500) {
    notes.push({ icon: '🏆', text: `Milestone: passed 500 lifetime training points (${allTraining.toLocaleString('en-US')} total).` });
  } else if (allMinutes >= 6000) {
    notes.push({ icon: '⏳', text: 'Milestone: over 100 hours together.' });
  } else if (allDays >= 30) {
    notes.push({ icon: '🌟', text: `Milestone: ${allDays} shared days together.` });
  } else if (allTraining >= 100) {
    notes.push({ icon: '⭐', text: `Milestone: passed 100 training points together.` });
  } else if (allDays >= 7) {
    notes.push({ icon: '🌟', text: `First week together completed (${allDays} days logged).` });
  }

  if (notes.length === 0) {
    notes.push({ icon: '🐾', text: 'Ready for your first coding session — local highlights will appear here as you work.' });
  }
  return notes.slice(0, 4);
}

export function formatExactTokenCount(raw) {
  const cleaned = String(raw ?? '0').replaceAll(',', '').trim();
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n < 0) return String(raw ?? '0');
  return Math.round(n).toLocaleString('en-US');
}

export function formatCompactTokenCount(raw) {
  const text = String(raw ?? '0').trim();
  const hasComma = text.includes(',');
  const cleaned = text.replaceAll(',', '');
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n < 0) return text || '0';
  if (hasComma && n < 1_000_000) return text;
  if (n >= 1_000_000_000) return `${Number((n / 1_000_000_000).toFixed(2))}B`;
  if (n >= 1_000_000) {
    const decimals = n >= 100_000_000 ? 0 : n >= 10_000_000 ? 1 : 2;
    return `${Number((n / 1_000_000).toFixed(decimals))}M`;
  }
  if (n >= 1_000) return Math.round(n).toLocaleString('en-US');
  return String(Math.round(n));
}

export function formatRequestCount(raw) {
  const text = String(raw ?? '0').trim();
  if (text.includes(',')) return text;
  const n = Number(text);
  if (!Number.isFinite(n) || n < 0) return text || '0';
  return n >= 1_000 ? Math.round(n).toLocaleString('en-US') : String(Math.round(n));
}
