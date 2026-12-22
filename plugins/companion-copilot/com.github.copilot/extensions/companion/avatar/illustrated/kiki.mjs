import { illustratedProps } from './props.mjs';

const SVG_NS = 'http://www.w3.org/2000/svg';
const ink = '#181512';
const stripe = '#656366';
const floor = 414;
const fullView = '17 -22 410 466';
const faceCenter = 249;
let artCount = 0;

const clamp = value => Math.max(0, Math.min(1, value));
const signed = value => Math.max(-1, Math.min(1, value));
const lerp = (from, to, amount) => from + (to - from) * amount;
const rounded = value => Math.round(value * 1000) / 1000;

function ease(time, start, end) {
  const t = clamp((time - start) / (end - start));
  return t * t * (3 - 2 * t);
}

function pulse(time, start, peak, hold, end) {
  return ease(time, start, peak) * (1 - ease(time, hold, end));
}

const gameLeftPress = phase => pulse(phase, .1, .16, .18, .26) + pulse(phase, .58, .64, .66, .74);
const gameRightPress = phase => pulse(phase, .36, .45, .47, .55) + pulse(phase, .78, .85, .87, .96);
function driftingSpeck(phase) {
  const drift = ease(phase, .06, .6);
  const dart = ease(phase, .61, .91);
  return [399 - 61 * drift + 77 * dart, 158 + 110 * drift - 66 * dart];
}

const seated = {
  headX: 0, headY: 0, tilt: 0, headHeight: 1, turn: 0, crouch: 0, sweep: 0,
  blink: 0, gazeX: 0, gazeY: 0, earNear: 0, earFar: 0,
  lift: 0, wipe: 0, lick: 0, breath: 0,
  sleepMouth: 0, sleepMarks: 0, sleepPhase: 0,
  think: 0, laptop: 0, search: 0, edit: 0, test: 0, stretch: 0, sip: 0, keepsakeSip: 0, cupLift: 0, cupHold: 0, cupAngle: 0, phone: 0, game: 0,
  bag: 0, pump: 0, jam: 0, snack: 0, chew: 0,
  curiosity: 0,
  glassLean: 0, glassReach: 0, glassContact: 0,
  tapLeft: 0, tapRight: 0, swing: 0, cycle: 0, tailBend: 0, tailFlick: 0, typingFocus: 0, deviceFocus: 0,
};
const sleeping = {
  ...seated, headX: 17, headY: 128, tilt: 11, headHeight: .81, crouch: 1, sweep: 1,
  blink: 1, earNear: -39, earFar: 27, sleepMarks: 1,
};
const looking = { ...seated, turn: 1 };
const awaiting = { ...looking, blink: .09 };
const rest = { sit: seated, wash: seated, curl: sleeping, sleep: sleeping, wake: looking, work: looking, tap: awaiting, wait: awaiting };

function poseAt(clip, time, reducedMotion, leisureWake) {
  if (!Object.hasOwn(rest, clip)) clip = 'sit';
  if (reducedMotion) return clip === 'wake' && leisureWake ? seated : rest[clip];
  const breath = (1 - Math.cos(time * Math.PI * 2)) / 2;
  if (clip === 'tap') {
    const glassLean = pulse(time, .10, .34, .71, .98);
    if (!glassLean) return awaiting;
    const glassReach = pulse(time, .24, .414, .74, .965);
    const glassContact = pulse(time, .414, .455, .478, .534) + pulse(time, .596, .642, .665, .729);
    return {
      ...awaiting, glassLean, glassReach, glassContact,
      headX: -5 * glassLean, headY: (6 + 1.8 * glassContact) * glassLean,
      headHeight: 1 + .047 * glassLean, tilt: -3 * glassLean, blink: .09 - .065 * glassLean,
      earNear: 3 * glassLean, earFar: -2 * glassLean,
    };
  }
  if (clip === 'wait') return breath ? { ...awaiting, breath: .56 * breath, headY: -1.65 * breath } : awaiting;
  if (clip === 'wash') {
    const lift = pulse(time, 0, .18, .81, 1);
    const lick = pulse(time, .18, .25, .29, .38) + pulse(time, .375, .44, .47, .56);
    const wipe = pulse(time, .53, .68, .73, .87);
    return {
      ...seated, headX: 4 * lift - 2 * wipe, headY: 14 * lift + 11 * lick - 13 * wipe,
      tilt: 11 * lift + 2 * lick - 21 * wipe,
      blink: .69 * lift + .31 * Math.max(lick, wipe),
      gazeY: 4 * lift, earNear: -6 * lift, earFar: 5 * lift,
      lift, lick, wipe,
    };
  }
  if (clip === 'curl') {
    const crouch = ease(time, 0, .83);
    const settle = ease(time, .61, 1);
    const ears = ease(time, .24, .96);
    return {
      ...seated, headX: 17 * crouch, headY: 100 * crouch + 28 * settle, tilt: -7 * crouch + 18 * settle,
      headHeight: 1 - .19 * crouch, crouch, sweep: ease(time, .23, .96),
      blink: ease(time, .45, .78), gazeY: 6 * crouch * (1 - settle),
      earNear: -39 * ears, earFar: 27 * ears, sleepMarks: ease(time, .84, 1),
    };
  }
  if (clip === 'sleep') {
    return {
      ...sleeping, breath, headY: sleeping.headY - 3.6 * breath, tilt: sleeping.tilt - .8 * breath,
      sleepMouth: pulse(time, .44, .65, .76, .99), sleepPhase: time % 1,
    };
  }
  if (clip === 'wake') {
    const ears = ease(time, 0, .69);
    const stir = ease(time, .04, .43);
    const rise = ease(time, .31, 1);
    const crouch = 1 - rise;
    return {
      ...seated, headX: 17 * crouch, headY: 128 * crouch - 10 * stir * crouch,
      tilt: 11 * (1 - stir), headHeight: lerp(.81, 1, rise), turn: leisureWake ? 0 : ease(time, .3, 1),
      crouch, sweep: 1 - ease(time, .21, .8), blink: 1 - ease(time, .07, .41),
      gazeX: 4 * stir * (1 - rise), gazeY: -2 * stir * (1 - rise),
      earNear: -39 * (1 - ears), earFar: 27 * (1 - ears),
      sleepMarks: 1 - ease(time, 0, .1),
    };
  }
  const blink = pulse(time, .391, .414, .422, .477);
  if (clip === 'work') {
    const glance = pulse(time, .62, .69, .72, .86);
    return {
      ...looking, blink, breath: .76 * breath, headY: -2.1 * breath,
      gazeX: 2 * glance, gazeY: 1.4 * glance,
    };
  }
  return {
    ...seated, blink, breath, headX: -.7 * breath, headY: -2.5 * breath,
    tilt: -.65 * breath, earNear: -1.6 * breath, earFar: 1.3 * breath,
  };
}

function express(pose, clip, expression, personality) {
  if (!expression || ['tap', 'wash', 'curl', 'sleep', 'wake'].includes(clip)) return pose;
  if (clip === 'wait') return { ...pose, blink: lerp(pose.blink, 1, clamp(expression.blink ?? 0)) };
  const {
    activity, action = 'none', phase = 0, intensity = 0, blink = 0, gazeX = 0, gazeY = 0, ear = 0,
    tail = 0, tailFlick = 0, drowsy: sleepiness = 0, thinkGlance = 0, keepsake = false,
  } = expression;
  const strength = clamp(intensity);
  const cycle = clamp(phase);
  const swing = Math.sin(cycle * Math.PI * 2);
  const checking = activity === 'working' && action === 'type' ? pulse(cycle, .32, .41, .56, .71) : 0;
  const taps = activity === 'writing' ? 5 : action === 'type' ? 4 : 7;
  const tap = Math.sin(cycle * Math.PI * 2 * taps) * (1 - checking);
  const think = action === 'think' ? strength : 0;
  const upwardGlance = think * clamp(thinkGlance);
  const search = action === 'search' ? strength : 0;
  const edit = action === 'edit' ? strength : 0;
  const test = action === 'test' ? strength : 0;
  const stretch = action === 'stretch' ? strength : 0;
  const sip = action === 'sip' ? strength : 0;
  const cup = sip && keepsake ? illustratedProps.sipPose(cycle) : null;
  const sipNod = sip * (cup?.lift ?? 1);
  const phone = action === 'phone' ? strength : 0;
  const game = action === 'game' ? strength : 0;
  const bag = action === 'bag' ? strength : 0;
  const pump = action === 'lift' ? strength : 0;
  const jam = action === 'jam' ? strength : 0;
  const snack = action === 'snack' ? strength : 0;
  const snackHold = snack ? pulse(cycle, .02, .16, .84, .98) : 0;
  const snackEat = snack ? pulse(cycle, .34, .44, .78, .88) : 0;
  const snackChomp = snack ? (pulse(cycle, .41, .45, .48, .53) + pulse(cycle, .57, .61, .64, .69) + pulse(cycle, .73, .77, .80, .85)) : 0;
  const snackJoy = snack ? pulse(cycle, .80, .88, .94, 1) : 0;
  const bagGuard = bag ? pulse(cycle, .04, .16, .82, .96) : 0;
  const bagPunch = bag ? Math.max(pulse(cycle, .22, .28, .32, .42), pulse(cycle, .50, .56, .60, .70)) : 0;
  const bagWind = bag ? (pulse(cycle, .14, .21, .22, .26) + pulse(cycle, .42, .49, .50, .54)) : 0;
  const bagProud = bag ? pulse(cycle, .74, .82, .90, .98) : 0;
  const pumpPress = pump ? Math.max(pulse(cycle, .12, .22, .26, .34), pulse(cycle, .36, .46, .50, .58), pulse(cycle, .60, .72, .82, .90)) : 0;
  const pumpProud = pump ? pulse(cycle, .74, .82, .90, .98) : 0;
  const jamEnv = jam ? pulse(cycle, 0, .12, .86, 1) : 0;
  const jamBeat = jam ? Math.sin(cycle * Math.PI * 8) : 0;
  const jamSway = jam ? Math.sin(cycle * Math.PI * 4) : 0;
  const deviceFocus = Math.max(phone, game);
  const press = game * (gameRightPress(cycle) + .5 * gameLeftPress(cycle));
  const curious = clip === 'sit' && activity === 'idle' && (action === 'watch' || action === 'bat') ? strength : 0;
  const listening = curious * pulse(cycle, .025, .14, .34, .72);
  const curiosity = curious * pulse(cycle, .12, .30, .68, .94);
  const bat = action === 'bat' ? curious * pulse(cycle, .42, .56, .575, .74) : 0;
  const drowsy = clamp(sleepiness) * (1 - deviceFocus);
  const laptop = action === 'type' ? strength : Math.max(search, edit, test);
  const typingFocus = action === 'type' ? strength * (1 - .18 * checking) : 0;
  // A real blink takes over the eyes while the small relaxed lid remains at rest.
  const relaxed = activity === 'idle' || activity === 'quiet' ? .09 : .055;
  const playJoySquint = Math.max(.72 * snackJoy, .72 * bagProud, .76 * pumpProud, .14 * jamEnv);
  const squint = Math.max(relaxed + .04 * think, .58 * stretch, .31 * sip, .67 * drowsy, .19 * game, .21 * phone, playJoySquint);
  const eyeContact = personality?.eyeContact ?? 0;
  const facing = personality?.facing ?? 0;
  const glance = personality?.look ?? 0;
  const gaze = 8 * signed(gazeX + (eyeContact ? 0 : glance) + .25 * checking * strength) * (1 - .76 * typingFocus);
  const lids = eyeContact ? squint : Math.max(squint, .36 * (personality?.joy ?? 0));
  const earGlance = personality?.eyeContact === undefined ? glance : glance * eyeContact;
  return {
    ...pose, think, laptop, search, edit, test, stretch, sip, phone, game, bag, pump, jam, snack, chew: snackChomp * snack,
    keepsakeSip: Number(!!cup), cupLift: cup?.lift ?? 0, cupHold: cup?.hold ?? 0, cupAngle: cup?.angle ?? 0,
    swing, cycle, typingFocus, deviceFocus, curiosity,
    tapLeft: Math.max(0, tap), tapRight: Math.max(0, -tap),
    headX: pose.headX + 21 * game + 39 * phone + 4 * curiosity + 3 * bat + 11 * bagPunch - 5 * bagWind + 4 * jamSway * jamEnv,
    headY: pose.headY + (6 - 3 * checking) * laptop + 6 * typingFocus - 10 * stretch + 6 * sipNod + 77 * game + 109 * phone + 12 * drowsy + 1.6 * press + 4 * bat
      + 4 * snackChomp + 2 * snackEat + 5 * bagPunch + 4 * pumpPress + (8 * Math.abs(jamBeat) - 2) * jamEnv + (personality?.nod ?? 0),
    tilt: pose.tilt + 4 * think + 13 * game + 25 * phone - 3 * sipNod + 3 * drowsy + .9 * press + 4 * curiosity
      + 3 * snackChomp + 5 * bagPunch - 3.5 * bagWind - 4 * pumpPress + 3 * pumpProud + 7.5 * jamSway * jamEnv + (personality?.tilt ?? 0),
    turn: lerp(pose.turn, 1, facing) + .08 * game - .08 * phone - .05 * curiosity,
    crouch: pose.crouch + .62 * game + .81 * phone,
    sweep: pose.sweep + .36 * game + .55 * phone,
    lift: pose.lift + .56 * bat,
    wipe: pose.wipe + .48 * bat,
    headHeight: pose.headHeight + .035 * stretch - .036 * typingFocus - .075 * game - .11 * phone - .03 * pumpPress - .025 * Math.abs(jamBeat) * jamEnv,
    blink: lerp(lerp(lids, 1, clamp(eyeContact ? blink : Math.max(blink, personality?.blink ?? 0))), personality?.blink ?? 0, eyeContact),
    gazeX: lerp(lerp(gaze, -2.2, upwardGlance) + 5.5 * bagGuard + 3.2 * pump + 2.5 * snackHold + 2.5 * jamSway * jamEnv,
      8 * glance, eyeContact),
    gazeY: (lerp(lerp(6.3 * signed(gazeY), 8.6, typingFocus), -4.3, upwardGlance)
      - 1.5 * bagGuard - 5.2 * pumpPress + 3.5 * snackHold - 2.2 * snackEat) * (1 - eyeContact),
    earNear: pose.earNear + 10 * clamp(ear) + 5 * stretch - 12 * drowsy + 8 * listening + 3 * game + 6 * bagPunch + 5 * jamBeat * jamEnv - 4.5 * earGlance + 4.5 * facing,
    earFar: pose.earFar - 6 * clamp(ear) + 7 * stretch + 8 * drowsy - 14 * listening - 4 * game - 5 * bagPunch - 5 * jamBeat * jamEnv,
    tailBend: signed(tail * (1 - .65 * curiosity) + .28 * curiosity + .45 * jamSway * jamEnv + .35 * bagPunch),
    tailFlick: clamp(tailFlick + .42 * curious * pulse(cycle, .69, .76, .79, .94) + .55 * bagPunch + .35 * pumpProud),
  };
}

function aimedAtTarget(pose, [x, y], amount) {
  const angle = pose.tilt * Math.PI / 180;
  const dx = x - 253 - pose.headX, dy = y - 212 - pose.headY;
  // Invert the head transform and aim both pupils along one line from the midpoint of the eyes.
  const eyeX = lerp(274.5, 249, pose.turn);
  const eyeY = lerp(139, 143, pose.turn);
  const ahead = 253 + dx * Math.cos(angle) + dy * Math.sin(angle) - eyeX;
  const below = 212 + (dy * Math.cos(angle) - dx * Math.sin(angle)) / pose.headHeight - eyeY;
  const distance = Math.hypot(ahead, below);
  return { ...pose, gazeX: lerp(pose.gazeX, (8.4 - 2.5 * pose.phone) * ahead / distance, amount),
    gazeY: lerp(pose.gazeY, (9.4 + 3.1 * pose.phone) * below / distance, amount) };
}

function mixPose(clip, progress, { reducedMotion = false, blendFrom, expression, heldCurl, leisureWake, personality } = {}) {
  const time = Number.isFinite(progress) ? clamp(progress) : 0;
  const base = poseAt(clip, time, reducedMotion && !heldCurl, leisureWake);
  const current = reducedMotion ? base : express(base, clip, expression, personality);
  if (reducedMotion || !blendFrom) return current;
  const { weight = 0, pawWeight = weight, lickWeight = weight } = blendFrom;
  if (!(weight > 0 || pawWeight > 0 || lickWeight > 0)) return current;
  const previous = blendFrom.pose ?? mixPose(blendFrom.clip, blendFrom.progress, blendFrom);
  if (weight >= 1 && pawWeight >= 1 && lickWeight >= 1) return previous;
  const pose = Object.fromEntries(Object.keys(current).map(key => [key, lerp(current[key], previous[key], weight)]));
  for (const key of ['lift', 'wipe']) pose[key] = lerp(current[key], previous[key], pawWeight);
  pose.lick = lerp(current.lick, previous.lick, lickWeight);
  if (clip === 'wake') {
    pose.sleepMouth = previous.sleepMouth * current.sleepMarks;
    pose.sleepMarks = previous.sleepMarks * current.sleepMarks;
    pose.sleepPhase = (previous.sleepPhase + time * .24) % 1;
  }
  if (current.turn > previous.turn) {
    // Her eyes find the viewer while her face and grooming paw are still moving.
    const orient = 1 - weight;
    const openEyes = 1 - (1 - orient) ** 3;
    const glance = (current.turn - previous.turn) * pulse(orient, 0, .18, .27, .79);
    pose.blink = lerp(previous.blink, current.blink, openEyes);
    pose.gazeX -= 4 * glance;
    pose.gazeY -= 2.2 * glance;
  }
  return pose;
}

function set(element, attributes) {
  for (const [name, value] of Object.entries(attributes)) {
    const next = typeof value === 'number' ? String(rounded(value)) : value;
    if (element.getAttribute(name) !== next) element.setAttribute(name, next);
  }
  return element;
}

function add(parent, tag, attributes) {
  const element = parent.ownerDocument.createElementNS(SVG_NS, tag);
  set(element, attributes);
  parent.appendChild(element);
  return element;
}

function path(parent, d, fill, attributes = {}) {
  return add(parent, 'path', { d, fill, ...attributes });
}

const edge = (width = 5) => ({ stroke: ink, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });

function gradient(defs, id, stops, coordinates, tag = 'linearGradient') {
  const paint = add(defs, tag, { id, ...coordinates });
  for (const [offset, color] of stops) add(paint, 'stop', { offset, 'stop-color': color });
  return 'url(#' + id + ')';
}

// Paired outlines share cubic commands. The coordinates carry the silhouette and
// the markings between authored endpoints while keeping the floor and feet fixed.
function morph(from, to, alternate = to) {
  const numbers = /-?\d*\.?\d+/g;
  const start = from.match(numbers).map(Number);
  const end = to.match(numbers).map(Number);
  const accent = alternate.match(numbers).map(Number);
  return (amount, detail = 0) => {
    if (amount === 0 && detail === 0) return from;
    if (amount === 1 && detail === 0) return to;
    let position = 0;
    return from.replace(numbers, () => {
      const index = position++;
      return rounded(lerp(start[index], end[index], amount) + (accent[index] - end[index]) * detail);
    });
  };
}

function betweenPaths(from, to, amount) {
  if (amount === 0) return from;
  if (amount === 1) return to;
  return morph(from, to)(amount);
}

function mirrorFacePath(shape) {
  let coordinate = 0;
  return shape.replace(/-?\d*\.?\d+/g, value => coordinate++ % 2 ? value : 2 * faceCenter - Number(value));
}

const tailOutline = morph(
  'M135 308 C105 307 81 330 77 357 C69 393 98 414 152 414 C182 415 210 412 221 397 C233 381 220 364 204 363 C179 360 157 379 141 368 C130 361 132 336 135 308 Z',
  'M156 311 C112 307 73 328 66 357 C54 395 79 414 146 414 C218 418 283 413 326 396 C350 386 352 365 331 357 C310 348 292 361 268 366 C216 380 163 361 156 311 Z',
);
const tailBands = [
  morph('M117 310 C111 313 104 317 100 324 C115 318 130 326 135 338 L142 323 C136 314 129 310 117 310 Z',
    'M142 311 C131 312 120 314 110 320 C128 320 144 328 157 342 L171 333 C164 322 156 315 142 311 Z'),
  morph('M88 332 C81 339 78 346 77 354 C90 339 110 337 132 351 L137 337 C119 326 102 325 88 332 Z',
    'M92 327 C84 332 76 342 72 350 C96 339 117 344 137 359 L157 350 C137 332 118 326 92 327 Z'),
  morph('M76 366 C74 374 77 384 83 392 C88 368 106 358 134 367 L132 353 C110 341 87 349 76 366 Z',
    'M68 359 C62 369 63 379 66 386 C82 367 105 361 127 364 L136 353 C115 343 90 345 68 359 Z'),
  morph('M92 402 C99 407 105 410 114 411 C109 397 117 381 140 371 L130 365 C110 369 94 382 92 402 Z',
    'M94 404 C104 409 114 412 127 414 C111 394 125 379 164 369 L151 360 C119 366 93 379 94 404 Z'),
  morph('M132 415 C138 415 147 416 153 415 C149 398 154 383 166 369 L148 372 C134 380 130 402 132 415 Z',
    'M157 417 C168 418 177 418 188 416 C179 397 192 379 214 371 L195 366 C168 375 153 396 157 417 Z'),
  morph('M176 416 C185 415 194 415 201 410 C190 400 190 375 200 364 L180 366 C168 379 169 404 176 416 Z',
    'M217 416 C230 416 241 415 250 412 C240 393 248 372 265 364 L248 361 C226 370 215 396 217 416 Z'),
  morph('M205 413 C221 406 227 398 226 388 C224 371 214 365 205 364 L203 371 C196 386 200 403 205 413 Z',
    'M278 407 C291 406 303 403 317 399 C301 386 298 367 316 354 L289 357 C273 368 268 391 278 407 Z'),
];
const tailTip = morph(
  'M220 407 C235 394 231 374 210 362 C231 370 247 380 248 389 C248 398 234 403 220 407 Z',
  'M329 396 C352 385 353 363 330 355 C321 360 321 378 324 387 C325 391 327 394 329 396 Z',
);

function bendTail(d, bend, flick) {
  if (!bend && !flick) return d;
  const lift = ease(Math.abs(bend), 0, 1);
  // Keep the hooked base fixed at the hip and floor. Apply the same progressively
  // larger bend to the outside edge, clip, markings, and tip along the free end.
  return d.replace(/(-?\d*\.?\d+) (-?\d*\.?\d+)/g, (point, xValue, yValue) => {
    const x = Number(xValue);
    const y = Number(yValue);
    const reach = ease(x, 143, 223) * ease(y, 329, 363);
    if (!reach) return point;
    const tip = ease(x, 170, 231) * ease(y, 346, 375);
    const traverse = bend * (9 * reach + 26 * tip) + 9 * flick * tip;
    const raise = lift * (4 * reach + 24 * tip) + 23 * flick * tip;
    return `${rounded(x + traverse)} ${rounded(y - raise)}`;
  });
}

function makeTail(svg, defs, prefix, coat) {
  const clip = add(add(defs, 'clipPath', { id: prefix + 'tail' }), 'path', {});
  const tail = add(svg, 'g', { 'data-part': 'tail' });
  const fill = path(tail, '', coat);
  const bands = add(tail, 'g', { 'clip-path': 'url(#' + prefix + 'tail)' });
  const markings = tailBands.map(() => path(bands, '', stripe));
  const tip = path(bands, '', stripe);
  const outline = path(tail, '', 'none', edge());
  return (amount, bend, flick) => {
    const free = 1 - ease(amount, .03, .86);
    const swish = shape => bendTail(shape(amount), bend * free, flick * free);
    const d = swish(tailOutline);
    for (const element of [clip, fill, outline]) set(element, { d });
    markings.forEach((element, index) => set(element, { d: swish(tailBands[index]) }));
    set(tip, { d: swish(tailTip) });
  };
}

const torsoOutline = morph(
  'M135 363 C120 332 134 294 154 273 C170 256 185 241 208 229 C239 215 279 209 304 225 C328 243 327 298 318 344 C315 365 309 385 302 398 C272 413 184 408 155 397 C144 388 138 373 135 363 Z',
  'M135 363 C120 332 134 294 154 273 C170 256 185 241 208 229 C239 215 279 209 304 225 C327 241 317 269 303 291 C288 318 276 345 269 382 C249 414 184 408 155 397 C144 388 138 373 135 363 Z',
);
const plantedLegSeam = 'M207 302 C214 306 224 352 229 384 L224 385 C220 355 211 315 207 302 Z ';
const chestSeam = morph(
  'M251 299 C260 317 269 349 271 375 C277 348 285 318 296 297 C289 322 278 353 275 383 L267 386 C264 355 254 322 251 299 Z',
  'M251 299 C260 317 267 354 269 375 C270 377 270 381 270 383 C270 384 270 385 269 386 L267 386 C264 355 254 322 251 299 Z',
);

function makeBody(figure, defs, prefix, coat, cream, collarPaint, gold) {
  const body = add(figure, 'g', { 'data-part': 'torso' });
  const fill = path(body, '', coat);
  const clip = add(add(defs, 'clipPath', { id: prefix + 'torso' }), 'path', {});
  const markings = add(body, 'g', { 'clip-path': 'url(#' + prefix + 'torso)' });
  const chest = path(markings, 'M274 246 C298 236 309 249 304 273 C301 303 282 327 274 376 C270 377 267 383 264 379 C264 350 252 323 248 296 C244 271 254 255 274 246 Z', cream);
  path(markings, 'M174 253 C179 271 194 278 202 292 C188 293 167 281 161 266 Z M151 275 C158 292 177 305 186 318 C166 320 149 305 141 296 Z M136 306 C141 325 164 336 176 345 C165 353 145 349 131 339 Z', stripe);
  const seam = path(markings, '', ink);
  const outline = path(body, '', 'none', edge(5.6));
  const collar = add(figure, 'g', { 'data-part': 'collar' });
  path(collar, 'M193 218 C223 222 281 218 307 211 C315 218 317 230 310 241 C297 259 217 266 196 245 C190 239 191 227 193 218 Z', collarPaint, edge(4.7));
  path(collar, 'M198 236 C223 251 269 246 285 243 C266 255 216 258 198 236 Z', '#198e91', { opacity: '.51' });
  const bellLoop = path(collar, 'M282 228 L294 225 L296 248 L284 249 Z', gold, edge(3));
  const bell = add(collar, 'g', { 'data-part': 'bell' });
  add(bell, 'circle', { cx: 0, cy: 0, r: 18, fill: gold, ...edge(4) });
  path(bell, 'M0 17 Q6 11 4 5', 'none', edge(2.5));
  add(bell, 'circle', { cx: 4, cy: 4, r: 3.4, fill: ink });
  add(bell, 'circle', { cx: -6.8, cy: -7, r: 4.3, fill: '#fff9df' });
  return { body, collar, bell, bellLoop, updateTorso: (lift, crouch) => {
    // As the paw lifts through the lower silhouette, the old sleeve retracts
    // into the chest and the moving elbow carries its outline.
    const retract = ease(lift, 0, .63);
    const d = torsoOutline(retract);
    for (const element of [fill, clip, outline]) set(element, { d });
    set(seam, { d: plantedLegSeam + chestSeam(retract) });
    set(chest, { opacity: 1 - ease(crouch, .75, 1) });
  } };
}

function makeEar(parent, coat, pink, near) {
  const ear = add(parent, 'g', { 'data-part': near ? 'near-ear' : 'far-ear' });
  const layers = [path(ear, '', coat, edge()), path(ear, '', pink), path(ear, '', ink)];
  if (near) {
    // Keep the root under the temple as the upper cartilage folds out.
    const shapes = [
      morph('M150 151 C127 125 124 78 137 50 C140 44 143 40 148 41 C167 44 194 60 212 79 C207 99 174 143 150 151 Z',
        'M150 151 C124 140 101 120 94 98 C91 91 94 85 101 84 C124 78 178 82 213 95 C207 108 174 143 150 151 Z',
        'M143 151 C126 124 128 68 139 42 C142 35 145 30 150 31 C173 34 200 57 221 79 C211 103 174 136 143 151 Z'),
      morph('M149 143 C136 123 131 98 138 69 C140 60 144 51 147 49 C160 50 177 67 192 84 C191 95 166 118 149 143 Z',
        'M149 143 C123 132 105 114 101 98 C99 94 99 91 103 90 C126 85 159 88 188 96 C180 109 166 127 149 143 Z',
        'M146 138 C135 112 137 75 142 51 C144 43 147 38 151 39 C170 43 190 63 201 83 C192 100 166 124 146 138 Z'),
      morph('M149 47 C168 52 185 68 192 87 Q194 91 189 91 C177 75 158 55 149 47 Z',
        'M102 89 C126 84 164 86 189 96 Q194 100 187 100 C151 93 124 89 102 89 Z',
        'M151 37 C172 44 190 64 201 83 Q203 88 197 88 C181 68 167 48 151 37 Z'),
    ];
    return (angle, turn) => {
      const fold = clamp(-angle / 39) * (1 - turn);
      layers.forEach((layer, index) => set(layer, { d: shapes[index](turn + fold, turn) }));
      set(ear, { transform: `rotate(${rounded(angle + 39 * fold)} 169 122)` });
    };
  }
  const profile = [
    'M245 74 C251 49 266 26 283 17 C288 14 294 17 298 23 C310 40 318 68 321 96 C302 98 261 92 245 74 Z',
    'M272 74 C270 58 279 34 287 22 C296 23 310 54 315 86 C299 83 284 78 272 74 Z',
    'M269 72 C271 52 277 31 287 21 C279 36 276 57 274 73 Z',
  ];
  // Split the profile curves so each control point tracks the matching frontal curve.
  const shapes = [
    morph(profile[0], 'M277 79 C298 57 325 34 348 31 C353 30 356 35 359 42 C370 68 372 124 355 151 C324 136 287 103 277 79 Z'),
    morph('M272 74 C271 66 272.75 56 275.75 46.5 C278.75 37 283 28 287 22 C296 23 310 54 315 86 C299 83 284 78 272 74 Z',
      'M297 83 C308 63 328 43 347 39 C351 38 354 43 356 51 C361 75 363 112 352 138 C332 124 306 100 297 83 Z'),
    morph('M269 72 C271 52 277 31 287 21 C279 36 276 57 274 73 C273 73 271 73 269 72 Z',
      'M301 88 C317 68 331 48 347 37 C326 44 308 64 297 83 C295 86 297 88 301 88 Z'),
  ];
  return (angle, turn) => {
    layers.forEach((layer, index) => set(layer, { d: turn ? shapes[index](turn) : profile[index] }));
    set(ear, { transform: `rotate(${rounded(angle)} ${rounded(lerp(270, 326, turn))} ${rounded(lerp(76, 115, turn))})` });
  };
}

function makeEye(head, defs, id, near, irisPaint) {
  const eye = add(head, 'g', { 'data-part': near ? 'near-eye' : 'far-eye' });
  const clip = add(add(defs, 'clipPath', { id }), 'path', {});
  const open = near
    ? 'M204 150 C202 135 216 122 230 123 C243 122 253 132 256 144 C261 158 247 171 234 171 C220 172 205 164 204 150 Z'
    : 'M300 129 C300 117 307 109 315 109 C325 106 333 115 336 125 C340 137 333 151 324 152 C313 153 302 143 300 129 Z';
  const closed = near
    ? 'M204 149 C211 156 221 160 231 160 C242 160 250 156 256 150 C250 156 242 162 231 162 C220 162 210 157 204 149 Z'
    : 'M300 133 C304 139 310 143 318 143 C325 143 331 140 336 134 C332 140 327 145 318 145 C309 144 304 140 300 133 Z';
  const center = near ? 202 : 296;
  const x = offset => center + offset;
  const openAt = morph(open,
    `M${x(-25)} 145 C${x(-26)} 131 ${x(-14)} 119 ${x(0)} 119 C${x(14)} 119 ${x(26)} 131 ${x(25)} 145 C${x(24)} 159 ${x(13)} 168 ${x(0)} 168 C${x(-13)} 168 ${x(-24)} 159 ${x(-25)} 145 Z`);
  const closedAt = morph(closed,
    `M${x(-25)} 147 C${x(-20)} 153 ${x(-8)} 157 ${x(0)} 157 C${x(8)} 157 ${x(20)} 153 ${x(25)} 147 C${x(21)} 155 ${x(10)} 160 ${x(0)} 160 C${x(-10)} 160 ${x(-21)} 155 ${x(-25)} 147 Z`);
  const creaseAt = morph(near
    ? 'M204 149 C211 156 221 161 231 161 C242 161 250 156 256 150'
    : 'M300 133 C304 139 310 144 318 144 C325 144 331 140 336 134',
    `M${x(-25)} 147 C${x(-20)} 153 ${x(-8)} 159 ${x(0)} 159 C${x(8)} 159 ${x(20)} 153 ${x(25)} 147`);
  const iris = path(eye, open, irisPaint);
  const inside = add(eye, 'g', { 'clip-path': 'url(#' + id + ')' });
  const pupil = add(inside, 'g', {});
  const ellipse = add(pupil, 'ellipse', { fill: ink });
  const glint = add(pupil, 'circle', { fill: '#fffdf1' });
  const outline = path(eye, open, 'none', edge(3.7));
  const crease = path(eye, '', 'none', { ...edge(4.35), 'data-part': 'eyelid' });
  return ({ turn, blink, gazeX, gazeY, typingFocus, deviceFocus }) => {
    const d = blink === 0 ? openAt(turn) : betweenPaths(openAt(turn), closedAt(turn), blink);
    for (const element of [clip, iris, outline]) set(element, { d });
    const shut = ease(blink, .79, .97);
    for (const element of [iris, inside, outline]) {
      set(element, { opacity: 1 - shut, visibility: shut === 1 ? 'hidden' : 'visible' });
    }
    set(crease, { d: creaseAt(turn), opacity: shut, visibility: shut === 0 ? 'hidden' : 'visible' });
    const profileX = near ? 240 : 320.5;
    const focusShift = (near ? -4 : -2) * (1 - turn) * deviceFocus;
    const cx = rounded(lerp(profileX, center, turn) + focusShift);
    const cy = rounded(lerp(near ? 145 : 128.5, 143, turn));
    // The downward gaze foreshortens the pupil so its lower edge fits in the iris.
    const focus = Math.max(typingFocus, .28 * deviceFocus);
    set(ellipse, { cx, cy, rx: lerp(near ? 16.3 : 12.5, 14.7, turn) * (1 - .09 * focus),
      ry: lerp(near ? 21 : 19.5, 20.8, turn) * (1 - .43 * focus),
      transform: `rotate(${rounded(lerp(near ? -13 : -10, 0, turn))} ${cx} ${cy})` });
    set(glint, { cx: lerp(lerp(near ? 228.5 : 313, center - 7.5, turn) + focusShift, cx, .14 * focus),
      cy: lerp(lerp(near ? 138 : 123, 135.5, turn), cy, .32 * focus),
      r: lerp(near ? 4.4 : 3.4, 4.15, turn) * (1 - .12 * focus) });
    set(outline, { 'stroke-width': 3.7 + 1.1 * blink });
    set(pupil, { transform: 'translate(' + rounded(gazeX) + ' ' + rounded(gazeY) + ')' });
  };
}

const headOutlineAt = morph(
  'M147 147 C153 126 164 107 182 91 C198 77 220 70 244 70 C278 67 299 75 318 91 C337 104 351 124 358 148 C370 184 346 210 316 224 C285 240 241 242 206 230 C164 217 136 187 147 147 Z',
  'M139 162 C139 132 160 95 187 84 C208 74 228 69 249 69 C270 69 290 74 311 84 C338 95 359 132 359 162 C359 192 344 210 322 221 C279 243 219 243 176 221 C154 210 139 192 139 162 Z',
);
const muzzleAt = morph(
  'M247 231 C234 222 229 210 230 200 C231 183 243 171 258 164 C270 157 271 144 283 142 C295 139 303 147 314 148 C336 150 346 164 344 184 C342 204 322 219 301 227 C284 234 265 236 247 231 Z',
  'M216 231 C199 226 183 206 184 188 C185 170 204 164 221 156 C232 150 238 148 249 148 C260 148 266 150 277 156 C294 164 313 170 314 188 C315 206 299 226 282 231 C264 236 234 236 216 231 Z',
);
const noseAt = morph(
  'M283.8 155 C287 152 298 150 301 152 C304 154 298 160 295 162 C292 163 284 160 283.8 155 Z',
  'M239 156 C242 151 256 151 259 156 C259 160 253 166 249 166 C245 166 239 160 239 156 Z',
);
const frontWhiskers = 'M178 174 C159 169 139 169 119 177 Q115 179 118 181 C140 175 158 175 177 178 Q180 177 178 174 Z M178 185 C158 185 136 192 120 205 Q115 210 119 209 C140 198 158 191 178 188 Q181 186 178 185 Z';
const whiskersAt = morph(
  'M184 174 C166 172 148 175 130 189 Q126 192 129 193 C149 182 166 179 184 178 Q187 176 184 174 Z M189 187 C172 189 151 199 138 212 Q133 218 137 216 C155 203 173 196 190 190 Q192 188 189 187 Z M343 152 C362 140 377 136 388 137 Q391 138 388 140 C373 140 362 145 345 154 Q342 154 343 152 Z M338 163 C359 158 378 160 391 167 Q394 170 391 171 C372 165 354 163 339 165 Q336 165 338 163 Z',
  frontWhiskers + ' ' + mirrorFacePath(frontWhiskers),
);

const profileStripes = [
  'M210 76 C224 80 235 97 245 111 C251 116 241 91 233 84 L224 73 Z',
  'M234 71 C248 81 259 98 272 113 C276 110 265 84 247 70 Z',
  'M260 70 C273 78 281 93 287 103 C289 100 283 79 273 72 Z',
  'M145 159 C168 156 181 163 191 168 C193 174 167 180 148 181 Z',
  'M153 196 C169 190 192 183 210 184 C217 185 204 190 198 194 C185 202 177 210 174 212 Z',
  'M351 148 Q349 156 359 157 L361 150 Z',
  'M348 166 L362 165 L361 172 Z',
];
const stripeShapes = [
  morph(profileStripes[0], 'M209 75 C224 83 231 95 236 108 C237 101 229 83 222 73 L219 73 Z'),
  morph(profileStripes[1], 'M242 70 C244 85 246 101 249 113 C252 101 254 85 256 70 Z'),
  morph(profileStripes[2], mirrorFacePath('M209 75 C224 83 231 95 236 108 C237 101 229 83 222 73 Z')),
  morph(profileStripes[3], 'M138 158 C154 156 170 163 186 166 C184 173 154 177 139 178 Z'),
  morph(profileStripes[4], 'M143 189 C157 185 174 182 189 183 C186 189 169 190 164 197 C157 201 154 202 154 206 Z'),
  morph('M351 148 C349.667 153.333 352.333 156.333 359 157 C360 155 360 152 361 150 C357.667 149.333 354.333 148.667 351 148 Z',
    'M312 166 C314 173 344 177 359 178 C359.333 171.333 359.667 164.667 360 158 C344 156 328 163 312 166 Z'),
  morph('M348 166 C353 166 357 165 362 165 C362 167 361 170 361 172 C358 171 355 169 352 168 C351 167 349 166 348 166 Z',
    'M309 183 C324 182 341 185 355 189 C351.333 194.667 347.667 200.333 344 206 C344 202 341 201 334 197 C329 190 312 189 309 183 Z'),
];

function makeSpeechMouth(head, defs, prefix) {
  const aperture = path(head, '', '#633525', { 'data-part': 'speech-mouth' });
  const speechAperture = path(add(defs, 'clipPath', { id: prefix + 'speech-mouth' }), '', '#fff');
  const tongue = path(head, '', '#f5a398', {
    'clip-path': `url(#${prefix}speech-mouth)`, 'data-part': 'speech-tongue',
  });
  const speechOutline = path(head, '', 'none', { ...edge(3.4), 'data-part': 'speech-outline' });
  const sleepingMouth = path(head, '', '#3d2728', { ...edge(2.2), 'data-part': 'sleep-mouth' });
  const sleepAperture = path(add(defs, 'clipPath', { id: prefix + 'sleep-mouth' }), '', '#fff');
  const sleepingTongue = path(head, '', '#ec969f', {
    'clip-path': `url(#${prefix}sleep-mouth)`, 'data-part': 'sleep-tongue',
  });
  const groomingMouth = path(head, '', '#422a29', { ...edge(2), 'data-part': 'grooming-mouth' });
  const groomingTongue = path(head, '', 'none', {
    stroke: '#ed9692', 'stroke-linecap': 'round', 'data-part': 'grooming-tongue',
  });
  const philtrum = path(head, '', 'none', edge(3.1));
  const profileSmile = 'M294.8 162 C296 174 281 182 272.5 174 M294.8 163 C298 173 311 178 317 164';
  const frontSmile = 'M249 166 C249 177 238 185 227 177 M249 166 C249 177 260 185 271 177';
  const restingSmileAt = morph(profileSmile, frontSmile);
  const smile = path(head, profileSmile, 'none', edge(3.4));
  let lastTurn, lastOpen, lastRound, lastWide, lastSleep, lastLick;

  return (turn, { open: inputOpen, round, wide }, sleepOpen, groomingLick) => {
    const open = inputOpen * ease(turn, .17, .83);
    const lick = inputOpen || sleepOpen ? 0 : groomingLick * (1 - ease(turn, .17, .64));
    if (turn === lastTurn && open === lastOpen && round === lastRound && wide === lastWide && sleepOpen === lastSleep && lick === lastLick) return;
    lastTurn = turn;
    lastOpen = open;
    lastRound = round;
    lastWide = wide;
    lastSleep = sleepOpen;
    lastLick = lick;

    const center = rounded(lerp(294.8, faceCenter, turn));
    const sleepAlpha = ease(sleepOpen, .03, .24);
    const sleepSpan = rounded(8.4 * sleepOpen);
    const sleepTop = rounded(173 - 3.7 * sleepOpen);
    const sleepBottom = rounded(173 + 13 * sleepOpen);
    const left = rounded(center - sleepSpan);
    const right = rounded(center + sleepSpan);
    const mouthOutline = `M${left} 173 Q${center} ${sleepTop} ${right} 173 C${right} 178 ${right} ${sleepBottom} ${center} ${sleepBottom} C${left} ${sleepBottom} ${left} 178 ${left} 173 Z`;
    set(sleepingMouth, { opacity: sleepAlpha, d: mouthOutline });
    set(sleepAperture, { d: mouthOutline });
    const tongueLeft = rounded(center - .64 * sleepSpan);
    const tongueRight = rounded(center + .64 * sleepSpan);
    const tongueTop = rounded(173 + 4.3 * sleepOpen);
    const tongueBase = rounded(173 + 9.2 * sleepOpen);
    set(sleepingTongue, {
      d: `M${tongueLeft} ${tongueBase} Q${center} ${tongueTop} ${tongueRight} ${tongueBase} Q${center} ${sleepBottom} ${tongueLeft} ${tongueBase} Z`,
      opacity: ease(sleepOpen, .18, .61),
    });
    // The tongue starts inside a small central opening. The raised paw
    // overlays the rounded tip at contact, while the philtrum meets the lip.
    const groomAlpha = ease(lick, .035, .35);
    const mouthLeft = rounded(center - 6.3 * groomAlpha), mouthRight = rounded(center + 6.3 * groomAlpha);
    const tongueGain = ease(lick, .16, .69);
    set(groomingMouth, {
      opacity: groomAlpha,
      d: `M${mouthLeft} 174 Q${center} 170.4 ${mouthRight} 174 C${mouthRight} 178 ${rounded(center + 3.4 * groomAlpha)} 182 ${center} 182 C${rounded(center - 3.4 * groomAlpha)} 182 ${mouthLeft} 178 ${mouthLeft} 174 Z`,
    });
    set(groomingTongue, {
      opacity: tongueGain, 'stroke-width': rounded(5.5 * tongueGain),
      d: `M${center} 176 Q${rounded(center + .9 * tongueGain)} ${rounded(176 + 5.2 * tongueGain)} ${rounded(center + 4.3 * tongueGain)} ${rounded(176 + 10.1 * tongueGain)}`,
    });

    // Audio strength already scales the viseme. Give ordinary vowels more room
    // to read at panel size while letting low-energy transitions fade closed.
    const opening = Math.sqrt(open);
    const speechAlpha = ease(open, .02, .15);
    const span = (24 + 14 * wide - 10 * round) * opening;
    const depth = (36 + 13 * round - 16 * wide) * opening;
    const top = 177 + 4 * opening + (1 - turn) * 2;
    const x = distance => rounded(center + span * distance);
    const y = distance => rounded(top + depth * distance);
    const upperLip = y(-.3);
    const leftCorner = `${x(-1)} ${y(0)}`;
    const rightCorner = `${x(1)} ${y(0)}`;
    const contour = `M${leftCorner} C${x(-.65)} ${y(.04)} ${x(-.21)} ${y(-.08)} ${center} ${upperLip}
      C${x(.21)} ${y(-.08)} ${x(.65)} ${y(.04)} ${rightCorner}
      C${x(.89)} ${y(.35)} ${x(.43)} ${y(1)} ${center} ${y(1)}
      C${x(-.43)} ${y(1)} ${x(-.89)} ${y(.35)} ${leftCorner} Z`;
    const curlY = rounded(y(-.19) - 3);
    const curlLeft = rounded(center - span - 11);
    const curlRight = rounded(center + span + 11);
    const curls = `M${leftCorner} Q${rounded(curlLeft + 2)} ${y(.02)} ${curlLeft} ${curlY}
      M${rightCorner} Q${rounded(curlRight - 2)} ${y(.02)} ${curlRight} ${curlY}`;
    const lipJoin = rounded(lerp(open ? upperLip : lerp(162, 166, turn), 172.4, groomAlpha));
    set(smile, {
      d: restingSmileAt(turn), opacity: (1 - .68 * sleepAlpha) * (1 - groomAlpha) * (1 - speechAlpha),
    });
    set(philtrum, {
      opacity: Math.max(speechAlpha, groomAlpha),
      d: `M${center} ${rounded(lerp(162, 166, turn))} L${center} ${lipJoin}`,
    });
    set(aperture, { d: contour, opacity: speechAlpha });
    set(speechAperture, { d: contour });
    set(tongue, {
      opacity: speechAlpha * ease(open, .11, .38),
      d: `M${x(-.73)} ${y(.78)} C${x(-.48)} ${y(.49)} ${x(.29)} ${y(.52)} ${x(.65)} ${y(.8)}
        L${x(.65)} ${y(1.12)} H${x(-.73)} Z`,
    });
    set(speechOutline, { d: `${contour} ${curls}`, opacity: speechAlpha });
  };
}

function makeGlasses(head) {
  const glasses = add(head, 'g', { 'data-part': 'laptop-glasses', 'aria-hidden': 'true' });
  const frame = { ...edge(3.4), stroke: '#48373d' };
  const temples = path(glasses, '', 'none', { ...frame, 'stroke-width': 2.8 });
  const bridge = path(glasses, '', 'none', frame);
  const near = path(glasses, '', 'none', frame);
  const far = path(glasses, '', 'none', frame);
  const armsAt = morph('M198 138 Q183 135 168 145 M340 127 Q349 123 353 126',
    'M171 139 Q156 138 148 146 M327 139 Q342 138 350 146');
  const bridgeAt = morph('M260 143 Q276 131 294 136', 'M232 141 Q249 134 266 141');
  const nearAt = morph(
    'M197 148 C196 127 210 116 229 115 C246 114 261 127 263 144 C265 164 253 176 235 177 C215 178 198 167 197 148 Z',
    'M169 142 C169 124 181 115 202 115 C222 115 235 123 235 142 C235 159 222 174 202 174 C182 174 169 159 169 142 Z',
  );
  const farAt = morph(
    'M293 127 C292 112 301 103 314 102 C329 101 339 110 342 124 C345 141 338 155 325 158 C310 161 295 145 293 127 Z',
    'M263 142 C263 124 275 115 296 115 C316 115 329 123 329 142 C329 159 316 174 296 174 C276 174 263 159 263 142 Z',
  );
  return (turn, amount) => {
    showArt(glasses, amount);
    if (!amount) return;
    set(temples, { d: armsAt(turn) });
    set(bridge, { d: bridgeAt(turn) });
    set(near, { d: nearAt(turn) });
    set(far, { d: farAt(turn) });
  };
}

function makeHead(figure, defs, prefix, coat, cream, pink, iris) {
  const head = add(figure, 'g', { 'data-part': 'head' });
  const farEar = makeEar(head, coat, pink, false);
  const nearEar = makeEar(head, coat, pink, true);
  const headMask = add(add(defs, 'clipPath', { id: prefix + 'head-mask' }), 'path', {});
  const face = path(head, '', coat, { 'data-part': 'face' });
  const muzzle = path(head, '', cream, { 'data-part': 'muzzle' });
  const tuft = path(head, 'M160 125 C164 110 171 105 177 101 L167 102 Q160 102 179 94 L172 92 Q170 88 194 91 L192 85 L206 86 Z', coat);
  const stripes = path(head, '', stripe, { 'data-part': 'stripes', 'clip-path': 'url(#' + prefix + 'head-mask)' });
  const outline = path(head, '', 'none', edge(5.3));
  const nearEye = makeEye(head, defs, prefix + 'near-eye', true, iris);
  const farEye = makeEye(head, defs, prefix + 'far-eye', false, iris);
  const drawGlasses = makeGlasses(head);
  const nose = path(head, '', '#eb837b', { ...edge(2.6), 'data-part': 'nose' });
  const drawSpeech = makeSpeechMouth(head, defs, prefix);
  const whiskers = path(head, '', ink, { 'data-part': 'whiskers' });
  return { head, drawSpeech, draw: (pose, glassesAmount) => {
    const { turn, earNear, earFar } = pose;
    const d = headOutlineAt(turn);
    for (const layer of [headMask, face, outline]) set(layer, { d });
    set(muzzle, { d: muzzleAt(turn) });
    set(tuft, { opacity: 1 - turn });
    set(stripes, { d: (turn ? stripeShapes.map(shape => shape(turn)) : profileStripes).join(' ') });
    set(nose, { d: noseAt(turn) });
    set(whiskers, { d: whiskersAt(turn) });
    nearEar(earNear, turn);
    farEar(earFar, turn);
    nearEye(pose);
    farEye(pose);
    drawGlasses(turn, glassesAmount);
  } };
}

function makePaw(parent, part, cream) {
  const paw = add(parent, 'g', { 'data-part': part });
  path(paw, 'M-28 5 C-28-8-17-18-2-20 C14-22 25-15 28-4 C32 9 28 14 15 16 C2 18-16 17-24 13 C-27 11-29 9-28 5 Z', cream, edge(4.5));
  const toes = path(paw, 'M-5 16 Q-3 10-5 0 M12 16 Q15 9 12-1', 'none', edge(2.4));
  return { paw, toes };
}

function makePawPads(paw, pink) {
  const pads = add(paw, 'g', { 'data-part': 'glass-paw-pads', 'aria-hidden': 'true' });
  path(pads, 'M-10 10 C-16 7-9-3-4-3 C-2-3 0-1 2-2 C8-6 16 4 12 9 C9 13 5 11 1 11 C-4 10-7 13-10 10 Z', pink, edge(1.4));
  for (const [cx, cy, rotate] of [[-17, -5, -29], [-8, -11, -12], [3, -12, 10], [15, -8, 29]]) {
    add(pads, 'ellipse', { cx, cy, rx: 4.05, ry: 4.8, transform: `rotate(${rotate} ${cx} ${cy})`, fill: pink, ...edge(1.15) });
  }
  path(pads, 'M-7 5 Q-6 2-4 2', 'none', { stroke: '#fff0dc', 'stroke-linecap': 'round', 'stroke-width': 1.45 });
  return pads;
}

// The elbow and wrist curl around an open base that overlaps the shoulder.
const loweredForeleg = 'M298 281 C313 276 324 309 316 332 C312 348 310 370 313 387 C299 391 289 392 280 385 C285 365 284 347 293 327 C299 312 299 293 298 281';
const forelegAt = morph(loweredForeleg,
  'M296 294 C311 296 325 292 333 275 C341 255 339 241 331 227 C318 226 308 230 299 237 C304 253 307 268 301 275 C298 281 294 284 291 286',
  'M296 294 C319 292 341 263 350 242 C357 225 358 208 355 197 C346 191 334 190 321 197 C325 214 322 230 315 242 C308 257 299 269 291 286',
);
const glassForelegAt = morph(loweredForeleg,
  'M296 294 C318 297 336 283 346 270 C356 258 359 246 354 230 C345 226 336 226 328 233 C328 248 325 261 314 271 C306 280 298 284 291 286',
  'M296 294 C318 297 341 283 354 266 C364 253 369 235 363 218 C353 212 341 214 333 222 C335 239 329 256 316 268 C307 278 299 283 291 286',
);

function showArt(element, amount) {
  set(element, { opacity: amount, visibility: amount > 0 ? 'visible' : 'hidden' });
}

const afterimagePaths = {
  sideways: { x: 50, y: -51, hop: 13 },
  retreat: { x: -95, y: 6, hop: 26 },
  'spring-forward': { x: 108, y: 3, hop: 31 },
};

function afterimageFrame(effect) {
  if (!Number.isFinite(effect?.phase)) return null;
  const { phase, variationId } = effect;
  const path = Object.hasOwn(afterimagePaths, variationId) ? afterimagePaths[variationId] : afterimagePaths.sideways;
  const windup = pulse(phase, 0, .13, .17, .27);
  const travel = pulse(phase, .17, .37, .59, .98);
  const rise = pulse(phase, .17, .33, .39, .59);
  return {
    x: path.x * travel - Math.sign(path.x) * 8 * windup,
    y: path.y * travel - path.hop * rise + 7 * windup,
    tilt: Math.sign(path.x) * (8 * rise - 5 * windup),
    blink: pulse(phase, .07, .14, .19, .29),
    windup, rise,
    ghost: pulse(phase, .15, .29, .46, .8),
    room: pulse(phase, .04, .23, .62, .99),
    path,
  };
}

function makeAfterimages(svg) {
  const layer = add(svg, 'g', { 'data-part': 'afterimages', 'aria-hidden': 'true', 'pointer-events': 'none' });
  const copies = [
    path(layer, '', '#58d8bd', { 'data-part': 'afterimage-trail' }),
    path(layer, '', '#87ebd1', { 'data-part': 'afterimage-decoy' }),
  ];
  const ears = 'M149 142 C129 113 128 64 144 41 C155 39 189 54 207 77 L205 103 Z '
    + 'M272 86 C290 66 314 48 330 51 C348 57 344 101 328 130 L289 116 Z ';
  return (frame, pose) => {
    const opacity = frame?.ghost ?? 0;
    showArt(layer, opacity);
    if (!opacity) return;
    const silhouette = ears + headOutlineAt(pose.turn) + torsoOutline(0) + tailOutline(0);
    set(copies[0], { d: silhouette, opacity: .27, transform: `translate(${rounded(frame.x * .48)} ${rounded(frame.y * .48)})` });
    set(copies[1], { d: silhouette, opacity: .48 });
  };
}

function makeSleepMarks(svg) {
  const layer = add(svg, 'g', { 'data-part': 'sleep-marks', 'aria-hidden': 'true', 'pointer-events': 'none' });
  const marks = [.1, .43, .76].map(offset => {
    const mark = add(layer, 'g', {});
    const z = 'M-6 -6 H6 L-6 6 H6';
    path(mark, z, 'none', { ...edge(4.8), stroke: '#293c3b' });
    path(mark, z, 'none', { ...edge(2.4), stroke: '#d9eee6' });
    return { mark, offset };
  });
  return (amount, phase) => {
    showArt(layer, amount);
    for (const { mark, offset } of marks) {
      const drift = ((amount > 0 ? phase : 0) + offset) % 1;
      const x = rounded(403 + 11 * drift + 2 * Math.sin(drift * 2 * Math.PI));
      const y = rounded(299 - 94 * drift);
      const size = rounded(.75 + .38 * drift);
      const angle = rounded(-9 + 13 * drift);
      showArt(mark, .82 * ease(drift, 0, .12) * (1 - ease(drift, .68, 1)));
      set(mark, { transform: `translate(${x} ${y}) rotate(${angle}) scale(${size})` });
    }
  };
}

function makeActivity(group, laptopLayer, defs, prefix, coat) {
  const scene = name => add(group, 'g', { 'data-part': `activity-${name}` });
  const forearm = name => {
    const arm = scene(name);
    const outline = path(arm, '', 'none', edge(34));
    const fill = path(arm, '', 'none', { stroke: coat, 'stroke-width': 27, 'stroke-linecap': 'round' });
    return (x, y, amount, right, pose) => {
      showArt(arm, ease(amount, .05, .58));
      if (!amount) return;
      const grounded = pose.deviceFocus;
      // The short foreleg emerges low in the crouched chest and rests along the floor.
      const startX = lerp(right ? 296 : 229, right ? 293 : 259, grounded);
      const startY = lerp(306, 376 + 15 * pose.phone, grounded);
      const elbowX = lerp(startX, x, .74) + (right ? 11 : -9) * (1 - grounded);
      const elbowY = lerp(Math.max(y + 23, 299), y - 10, grounded);
      const d = `M${rounded(startX)} ${rounded(startY)} Q${rounded(elbowX)} ${rounded(elbowY)} ${rounded(x)} ${rounded(y)}`;
      set(outline, { d, 'stroke-width': 34 - 6 * grounded });
      set(fill, { d, 'stroke-width': 27 - 5 * grounded });
    };
  };
  const leftArm = forearm('left-arm');
  const rightArm = forearm('right-arm');

  const laptopMask = add(add(defs, 'clipPath', { id: prefix + 'laptop' }), 'rect', { x: 65, y: 190, width: 340 });
  set(laptopLayer, { 'clip-path': `url(#${prefix}laptop)` });
  const laptop = illustratedProps.laptop(laptopLayer);

  const { group: search } = illustratedProps.tool(group, 'search');
  const { group: edit } = illustratedProps.tool(group, 'edit');
  const { group: test, draw: drawTest } = illustratedProps.tool(group, 'test');
  const tools = [['search', search, 23, 7], ['edit', edit, 25, 17], ['test', test, 17, 5]];

  const { group: thought, draw: drawThought } = illustratedProps.thought(group);

  const { group: game, draw: drawGamepad } = illustratedProps.gamepad(group);
  const { group: monitor, draw: drive } = illustratedProps.monitor(group, defs, prefix);

  const { group: phone, draw: scrollPhone } = illustratedProps.phone(group, defs, prefix);
  const speck = add(group, 'ellipse', { 'data-part': 'idle-speck', rx: 3.3, ry: 2.25, fill: '#e2c990', ...edge(1.6) });

  const mug = illustratedProps.mug(group);
  const snackbar = illustratedProps.snackbar ? illustratedProps.snackbar(group) : null;
  const punchingBag = illustratedProps.punchingBag ? illustratedProps.punchingBag(group) : null;
  const dumbbell = illustratedProps.dumbbell ? illustratedProps.dumbbell(group) : null;
  const musicNotes = illustratedProps.musicNotes ? illustratedProps.musicNotes(group) : null;

  return (pose, view, showingCuriosity) => {
    const { lift, think, laptop: typing, stretch, sip, bag, pump, jam, snack, tapLeft, tapRight, swing, cycle, turn } = pose;
    const room = 1 - ease(lift, .08, .63);
    const tasks = Math.max(pose.search, pose.edit, pose.test);
    const phoneAmount = pose.phone;
    const gameAmount = pose.game;
    const close = view === 'head';
    const toolX = 348 + 3 * swing;
    const toolY = 252 + 4 * swing;
    const { keepsakeSip, cupLift, cupHold, cupAngle } = pose;
    const cupX = keepsakeSip ? lerp(311, lerp(293, faceCenter, turn) + 11 + pose.headX, cupLift) : lerp(294, 249, turn) + 13;
    const cupY = keepsakeSip ? lerp(328, lerp(171, 177, turn) + 36 + pose.headY, cupLift) : 222 + 3 * swing;
    const cupGripY = keepsakeSip ? 16 : 5;
    const cupOpacity = sip * (keepsakeSip ? cupHold : 1);

    let leftX = 250, leftY = 395, rightX = 300, rightY = 392, leftAngle = 0, rightAngle = 0;
    let leftReach = 0, rightReach = 0;
    function reach(right, x, y, angle, weight) {
      const amount = weight * room;
      if (right) {
        rightX = lerp(rightX, x, amount);
        rightY = lerp(rightY, y, amount);
        rightAngle = lerp(rightAngle, angle, amount);
        rightReach = Math.max(rightReach, amount);
      } else {
        leftX = lerp(leftX, x, amount);
        leftY = lerp(leftY, y, amount);
        leftAngle = lerp(leftAngle, angle, amount);
        leftReach = Math.max(leftReach, amount);
      }
    }
    const laptopScale = close ? .94 : 1.04;
    const laptopBottom = close ? 288 : floor + 2;
    const laptopTop = lerp(laptopBottom + 4, close ? 245 : floor - 128 * laptopScale, ease(typing * room, .06, 1));
    reach(false, faceCenter - 40 * laptopScale, laptopTop - (4 + 5 * tapLeft) * laptopScale, -3, typing);
    reach(true, faceCenter + 40 * laptopScale, laptopTop - (4 + 5 * tapRight) * laptopScale, 3, typing);
    reach(true, toolX, toolY, 15, tasks);
    reach(true, lerp(325, 317, turn), 217 + 3 * swing, -32, think);
    reach(false, 171, 274, -26, stretch);
    reach(true, 347, 273, 26, stretch);
    reach(true, cupX + 24, cupY - cupGripY, 19, cupOpacity);
    if (snack) {
      const hold = pulse(cycle, .02, .16, .84, .98);
      const tearReach = pulse(cycle, .10, .20, .33, .44);
      const tearPull = ease(cycle, .20, .34);
      const eat = pulse(cycle, .34, .44, .78, .88);
      const chomp = pulse(cycle, .41, .45, .48, .53) + pulse(cycle, .57, .61, .64, .69) + pulse(cycle, .73, .77, .80, .85);
      const holdX = lerp(338, 304, eat);
      const holdY = lerp(262, 214 - 7 * chomp, eat);
      reach(true, holdX, holdY, -24 - 16 * eat, snack * hold);
      reach(false, lerp(254, 216, tearPull), lerp(246, 234, tearPull), -18 - 18 * tearPull, snack * tearReach);
      if (snackbar) {
        const barX = holdX - 16 - 4 * eat;
        const barY = holdY - 12 - 4 * eat;
        showArt(snackbar.group, room * snack * hold);
        set(snackbar.group, { transform: `translate(${rounded(barX)} ${rounded(barY)}) rotate(${rounded(-12 - 14 * eat)}) scale(.94)` });
        snackbar.draw(cycle);
      }
    } else if (snackbar) {
      showArt(snackbar.group, 0);
    }
    if (bag) {
      const guard = pulse(cycle, .04, .16, .82, .96);
      const punch = Math.max(pulse(cycle, .22, .28, .32, .42), pulse(cycle, .50, .56, .60, .70));
      const wind = pulse(cycle, .14, .21, .22, .26) + pulse(cycle, .42, .49, .50, .54);
      reach(false, 224 - 10 * punch, 294 - 8 * punch, -16, bag * guard);
      reach(true, lerp(336 - 14 * wind, 402, punch), lerp(286 + 6 * wind, 238, punch), lerp(-18, 22, punch), bag * guard);
      if (punchingBag) {
        showArt(punchingBag.group, room * bag);
        set(punchingBag.group, { transform: 'translate(426 112) scale(1.06)' });
        punchingBag.draw(cycle);
      }
    } else if (punchingBag) {
      showArt(punchingBag.group, 0);
    }
    if (pump) {
      const hold = pulse(cycle, .02, .12, .88, .98);
      const rep1 = pulse(cycle, .12, .22, .26, .34);
      const rep2 = pulse(cycle, .36, .46, .50, .58);
      const rep3 = pulse(cycle, .60, .72, .82, .90);
      const press = Math.max(rep1, rep2, rep3);
      const shake = rep3 > .3 ? Math.sin(cycle * 95) * 3.2 * rep3 : 0;
      const hx = lerp(358, 386 + shake, press);
      const hy = lerp(278, 158 + shake * .5, press);
      reach(true, hx, hy, lerp(-12, 8, press), pump * hold);
      if (dumbbell) {
        showArt(dumbbell.group, room * pump * hold);
        set(dumbbell.group, { transform: `translate(${rounded(hx)} ${rounded(hy - 10)}) rotate(${rounded(-12 + 12 * press + shake * .9)}) scale(.94)` });
        dumbbell.draw(cycle);
      }
    } else if (dumbbell) {
      showArt(dumbbell.group, 0);
    }
    if (jam) {
      const env = pulse(cycle, 0, .12, .86, 1);
      const beat = Math.sin(cycle * Math.PI * 8);
      const tapL = Math.max(0, beat);
      const tapR = Math.max(0, -beat);
      reach(false, 222, 316 - 24 * tapL, -16 * tapL, jam * env);
      reach(true, 326, 314 - 24 * tapR, 16 * tapR, jam * env);
      if (musicNotes) {
        showArt(musicNotes.group, room * jam * env);
        set(musicNotes.group, { transform: 'translate(254 190) scale(.96)' });
        musicNotes.draw(cycle);
      }
    } else if (musicNotes) {
      showArt(musicNotes.group, 0);
    }
    let gameTarget, phoneTarget;
    // Give the camera room before the accessories fade in along its edges.
    const reveal = strength => room * (close ? ease(strength, .66, .96) : ease(strength, .4, .79));
    showArt(game, reveal(gameAmount));
    showArt(monitor, reveal(gameAmount));
    showArt(phone, reveal(phoneAmount));
    if (gameAmount) {
      const leftPress = gameLeftPress(cycle), rightPress = gameRightPress(cycle);
      const kick = 2 * rightPress;
      reach(false, 279 + 7 * leftPress, 379 - 3 * leftPress - kick, -9, gameAmount);
      reach(true, 367 - 7 * rightPress, 379 - 3 * rightPress, 11, gameAmount);
      set(game, { transform: `translate(323 ${rounded(376 - kick)}) rotate(${rounded(-7 + 3 * rightPress)}) scale(1.13)` });
      drawGamepad(leftPress, rightPress);
      gameTarget = drive(cycle, leftPress, rightPress);
    }
    if (phoneAmount) {
      const contact = ease(cycle, .15, .30);
      const drag = ease(cycle, .30, .51);
      const release = ease(cycle, .57, .74);
      const liftOff = pulse(cycle, .51, .58, .61, .77);
      const contactX = 320 + (39 * contact - 8 * drag) * (1 - release);
      const contactY = 408 - (13 * contact + 8 * drag) * (1 - release) - 9 * liftOff;
      reach(false, contactX, contactY, 5 - 18 * contact * (1 - release), phoneAmount);
      reach(true, 293, 402, 5, phoneAmount);
      scrollPhone(-10 * drag - 2 * ease(cycle, .51, .65));
      phoneTarget = [384, 379];
    }
    const speckPosition = pose.curiosity ? driftingSpeck(cycle) : null;
    showArt(speck, showingCuriosity ? .72 * pose.curiosity : 0);
    if (speckPosition) set(speck, { cx: rounded(speckPosition[0]), cy: rounded(speckPosition[1]) });

    leftArm(leftX, leftY, leftReach, false, pose);
    rightArm(rightX, rightY, rightReach, true, pose);
    set(laptopMask, { height: laptopBottom - 190 });
    // The laptop stays opaque as it slides behind the lower edge. Its front lid
    // covers the paws below the rim, and the body view sets the base at floor level.
    const laptopVisible = laptopTop - 2 * laptopScale < laptopBottom;
    showArt(laptop, laptopVisible ? 1 : 0);
    if (laptopVisible) set(laptop, { transform: `translate(${faceCenter} ${rounded(laptopTop)}) scale(${laptopScale}) translate(-200 -288)` });
    const glassesAmount = laptopVisible ? ease(pose.typingFocus * room, .11, .79) : 0;
    for (const [name, tool, angle, range] of tools) {
      const amount = pose[name] * room;
      showArt(tool, amount);
      if (amount) set(tool, { transform: `translate(${rounded(rightX)} ${rounded(rightY)}) rotate(${rounded(angle + range * swing)})` });
    }
    if (pose.test) drawTest(cycle);
    showArt(thought, room * think);
    if (think) drawThought(cycle);
    showArt(mug, room * cupOpacity);
    if (sip) set(mug, { transform: `translate(${rounded(rightX - 24)} ${rounded(rightY + cupGripY)}) rotate(${rounded(keepsakeSip ? cupAngle : -8 + 17 * sip)})` });
    const deviceAmount = Math.max(gameAmount, phoneAmount) * room;
    const gaming = gameAmount > phoneAmount;
    const idleScene = deviceAmount > (close ? .84 : .67) ? (gaming ? 'game' : 'phone') : 'none';
    return { leftX, leftY, leftAngle, leftReach, rightX, rightY, rightAngle, rightReach, idleScene, glassesAmount,
      deviceAmount, focusTarget: (gaming ? gameTarget : phoneTarget) ?? speckPosition };
  };
}

export class IllustratedKikiArt {
  #mouth = { open: 0, round: 0, wide: 0 };
  #sleepOpen = 0;
  #groomingLick = 0;
  #turn = 0;

  constructor(mount) {
    this.svg = add(mount, 'svg', {
      class: 'cartoon-svg illustrated-kiki-art', role: 'img', 'aria-label': 'Illustrated cat',
    });
    const prefix = 'illustrated-kiki-' + ++artCount + '-';
    const defs = add(this.svg, 'defs', {});
    const coat = gradient(defs, prefix + 'coat', [['0%', '#bcbabe'], ['65%', '#aaa8aa'], ['100%', '#9b999c']], { x1: '7%', y1: '8%', x2: '94%', y2: '100%' });
    const cream = gradient(defs, prefix + 'cream', [['0%', '#fff9ef'], ['100%', '#efe6d8']], { x2: '88%', y2: '93%' });
    const pink = gradient(defs, prefix + 'ear', [['0%', '#ffd0b9'], ['100%', '#ed9e8d']], { x2: '89%', y2: '100%' });
    const iris = gradient(defs, prefix + 'iris', [['0%', '#e1eb9a'], ['70%', '#c6d873'], ['100%', '#91ad50']], { x1: '27%', y1: '100%', x2: '73%', y2: '3%' });
    const collarPaint = gradient(defs, prefix + 'teal', [['0%', '#27b7bb'], ['100%', '#13979c']], { x2: '80%', y2: '100%' });
    const gold = gradient(defs, prefix + 'gold', [['0%', '#fff29a'], ['41%', '#ffca3b'], ['100%', '#ee9413']], { cx: '33%', cy: '27%', r: '75%' }, 'radialGradient');
    this.shadow = add(this.svg, 'ellipse', {
      cx: 211, cy: floor, rx: 148, ry: 8, fill: '#060604', opacity: '.20', 'aria-hidden': 'true',
    });
    this.drawAfterimages = makeAfterimages(this.svg);
    this.figure = add(this.svg, 'g', { 'data-part': 'figure' });
    this.body = makeBody(this.figure, defs, prefix, coat, cream, collarPaint, gold);
    this.face = makeHead(this.figure, defs, prefix, coat, cream, pink, iris);
    this.anchors = {
      mouth: add(this.face.head, 'g', { 'data-anchor': 'mouth', 'aria-hidden': 'true' }),
      plaster: add(this.face.head, 'g', { 'data-anchor': 'plaster' }),
      headwear: add(this.face.head, 'g', { 'data-anchor': 'headwear', 'aria-hidden': 'true' }),
    };
    this.arm = path(this.figure, '', coat, { ...edge(4.5), 'data-part': 'washing-leg' });
    const activityLayer = add(this.figure, 'g', { 'aria-hidden': 'true', 'pointer-events': 'none' });
    const { paw: farPaw, toes: farPawToes } = makePaw(this.figure, 'far-paw', cream);
    this.farPaw = farPaw;
    this.farPawToes = farPawToes;
    this.glassPads = makePawPads(this.farPaw, pink);
    this.nearPaw = makePaw(this.figure, 'near-paw', cream).paw;
    this.drawTail = makeTail(this.figure, defs, prefix, coat);
    const laptopLayer = add(this.figure, 'g', { 'aria-hidden': 'true', 'pointer-events': 'none' });
    this.drawActivity = makeActivity(activityLayer, laptopLayer, defs, prefix, coat);
    this.glassFlecks = path(this.svg, 'M389 197 Q395 192 398 185 M402 212 Q409 210 415 205', 'none', {
      'aria-hidden': 'true', 'data-part': 'glass-contact', stroke: '#e6b78f', 'stroke-linecap': 'round', 'stroke-width': 3.8,
    });
    this.drawSleepMarks = makeSleepMarks(this.svg);
    this.draw('sit', 0, { view: 'upper' });
  }

  samplePose(clip, progress, options) {
    const pose = mixPose(clip, progress, options);
    const held = options?.heldCurl;
    if (!held || options.reducedMotion) return pose;
    const breath = lerp(pose.breath, .9 * held.breath, held.weight);
    const restingBlink = poseAt('curl', progress, false).blink;
    return {
      ...pose, breath, headY: pose.headY - 1.8 * (breath - pose.breath),
      blink: lerp(lerp(pose.blink, restingBlink, held.weight), 1, held.blink),
    };
  }

  setMouth(viseme) {
    const channel = value => Number.isFinite(value) ? clamp(value) : 0;
    const open = channel(viseme?.open);
    this.#mouth = { open, round: open ? channel(viseme?.round) : 0, wide: open ? channel(viseme?.wide) : 0 };
    this.face.drawSpeech(this.#turn, this.#mouth, open ? 0 : this.#sleepOpen, this.#groomingLick);
  }

  draw(clip, progress, options = {}) {
    const { view, speaking } = options;
    const afterimage = afterimageFrame(options.reducedMotion || speaking ? null : options.afterimage);
    const basePose = this.samplePose(clip, progress, options);
    const pose = afterimage ? {
      ...basePose,
      headY: basePose.headY + 9 * afterimage.windup,
      blink: Math.max(basePose.blink, afterimage.blink),
      earNear: basePose.earNear - 18 * afterimage.windup,
      earFar: basePose.earFar + 13 * afterimage.windup,
    } : basePose;
    this.drawAfterimages(afterimage, pose);
    set(this.figure, { transform: afterimage
      ? `translate(${rounded(afterimage.x)} ${rounded(afterimage.y)}) rotate(${rounded(afterimage.tilt)} 250 270)` : '' });
    const { headX, headY, tilt, headHeight, turn, crouch, sweep, lift, wipe, breath } = pose;
    const { glassLean, glassReach, glassContact } = pose;
    const { body, collar, bell, bellLoop, updateTorso } = this.body;
    const { leftX, leftY, leftAngle, leftReach, rightX, rightY, rightAngle, rightReach, idleScene, glassesAmount, deviceAmount, focusTarget } =
      this.drawActivity(pose, view, clip === 'sit' && !speaking);

    updateTorso(Math.max(lift, rightReach, glassReach), crouch);
    set(body, { transform: 'translate(256 ' + floor + ') scale('
      + rounded(1 + .17 * crouch + .024 * glassLean) + ' ' + rounded(1 - .47 * crouch + (.013 + .025 * crouch) * breath) + ') translate(-256 -' + floor + ')' });
    set(collar, {
      transform: 'translate(' + rounded(254 + headX * .65) + ' ' + rounded(227 + headY * .8 + 11 * crouch) + ') rotate('
        + rounded(tilt * .7) + ') scale(1 ' + rounded(1 - .34 * crouch) + ') translate(-254 -227)',
    });
    set(bell, { transform: 'translate(' + rounded(lerp(293, 266, turn)) + ' 262) rotate(' + rounded(-8 * lift + 14 * wipe - 10 * crouch + 3 * breath) + ')' });
    set(bellLoop, { transform: 'translate(' + rounded(-27 * turn) + ' 0)' });

    set(this.face.head, { transform: 'translate(' + rounded(253 + headX) + ' ' + rounded(212 + headY) + ') rotate('
      + rounded(tilt) + ') scale(' + rounded(1 + .076 * glassLean) + ' ' + rounded(headHeight) + ') translate(-253 -212)' });
    this.face.draw(focusTarget ? aimedAtTarget(pose, focusTarget, Math.max(deviceAmount, pose.curiosity)) : pose, glassesAmount);
    this.#turn = turn;
    this.#sleepOpen = speaking ? 0 : pose.sleepMouth;
    this.#groomingLick = speaking ? 0 : pose.lick;
    const chewMouth = !speaking && pose.chew > .05
      ? { open: pose.chew * .82, round: pose.chew * .35, wide: pose.chew * .25 }
      : this.#mouth;
    this.face.drawSpeech(turn, chewMouth, chewMouth.open ? 0 : this.#sleepOpen, this.#groomingLick);
    set(this.anchors.mouth, { transform: `translate(${rounded(lerp(293, faceCenter, turn))} ${rounded(lerp(171, 177, turn))}) scale(1.55)` });
    set(this.anchors.plaster, { transform: `translate(${rounded(lerp(179, 163, turn))} ${rounded(lerp(128, 133, turn))}) rotate(${rounded(lerp(-19, -14, turn))}) scale(.76)` });
    set(this.anchors.headwear, { transform: `translate(${rounded(lerp(247, faceCenter, turn))} ${rounded(lerp(70, 69, turn))}) rotate(${rounded(-7 * (1 - turn))}) scale(1.05) translate(-200 -89)` });

    set(this.arm, { d: glassReach > 0 ? glassForelegAt(glassReach, glassContact) : forelegAt(lift, wipe),
      opacity: ease(Math.max(lift, glassReach), 0, .23) });
    const tucked = 1 - ease(sweep, .81, .99);
    const handling = Math.max(leftReach, rightReach);
    const closeDevice = view === 'head' ? pose.laptop * .24 : 0;
    const rightScale = rightReach ? rounded(.92 - rightReach * (.15 + closeDevice) - .08 * deviceAmount) : '.92';
    const rightHeight = rightReach ? rounded(.94 - rightReach * (.16 + closeDevice) - .1 * deviceAmount) : '.94';
    const tapWidth = glassReach ? rounded(Number(rightScale) + .23 * glassReach + .25 * glassContact) : rightScale;
    const tapHeight = glassReach ? rounded(Number(rightHeight) + .45 * glassReach + .34 * glassContact) : rightHeight;
    const pawX = rightX + 13 * lift + 23 * wipe + 42 * glassReach + 8 * glassContact;
    const pawY = rightY - 157 * lift - 42 * wipe - 158 * glassReach - 15 * glassContact;
    const pawAngle = rightAngle - 12 * lift + 30 * wipe - 23 * glassReach + 13 * glassContact;
    const showPads = ease(glassReach, .60, 1);
    set(this.farPaw, { transform: `translate(${rounded(pawX)} ${rounded(pawY)}) rotate(${rounded(pawAngle)}) scale(${tapWidth} ${tapHeight})`, opacity: tucked });
    set(this.farPawToes, { opacity: 1 - showPads });
    showArt(this.glassPads, showPads);
    showArt(this.glassFlecks, .76 * ease(glassContact, .85, 1));
    const leftScale = rounded(1 - leftReach * (.19 + closeDevice) - .06 * deviceAmount);
    const leftTurn = handling ? ` rotate(${rounded(leftAngle)}) scale(${leftScale})` : '';
    set(this.nearPaw, { transform: `translate(${rounded(leftX)} ${rounded(leftY)})${leftTurn}`, opacity: tucked });
    this.drawTail(sweep, pose.tailBend, pose.tailFlick);
    set(this.shadow, {
      cx: 211 + (afterimage?.x ?? 0),
      rx: (148 + sweep * 4) * (1 - .22 * (afterimage?.rise ?? 0)),
    });
    this.drawSleepMarks(speaking ? 0 : pose.sleepMarks, pose.sleepPhase);

    const hasHat = this.anchors.headwear.childElementCount > 0;
    // A close crop follows the lowered face with a pan and keeps the same zoom.
    const pan = rounded(115 * Math.max(0, crouch - .62 * pose.game - .81 * pose.phone));
    const gameRoom = rounded(211 * ease(pose.game, .04, .46));
    const bagRoom = rounded(82 * ease(pose.bag, .04, .22));
    const liftRoom = rounded(54 * ease(pose.pump, .04, .22));
    const extraRoom = Math.max(gameRoom, bagRoom, liftRoom, rounded(22 * ease(pose.phone, .04, .5)));
    const topShift = (hasHat ? -55 : -22) - rounded(24 * ease(pose.pump, .04, .22));
    let box = extraRoom || topShift !== (hasHat ? -55 : -22)
      ? `17 ${topShift} ${410 + extraRoom} ${444 - topShift}`
      : hasHat ? '17 -55 410 499' : fullView;
    if (view === 'head') {
      const headView = hasHat ? [84, -55 + pan, 346, 346] : [98, -2 + pan, 330, 290];
      const deviceView = hasHat ? [80, -55, 366 + gameRoom, 487] : [89, -7, 354 + gameRoom, 439];
      const widen = ease(deviceAmount, 0, .75);
      box = headView.map((value, index) => rounded(lerp(value, deviceView[index], widen))).join(' ');
    }
    if (afterimage?.room) {
      const [left, top, width, height] = box.split(' ').map(Number);
      const { x, y, hop } = afterimage.path;
      const leftRoom = Math.max(12, -x) * afterimage.room;
      const rightRoom = Math.max(12, x) * afterimage.room;
      const upperRoom = (hop + Math.max(0, -y) + 10) * afterimage.room;
      box = [left - leftRoom, top - upperRoom, width + leftRoom + rightRoom, height + upperRoom + 12 * afterimage.room]
        .map(rounded).join(' ');
    }
    const attentionPose = clip === 'tap' ? 'tap' : clip === 'wait' ? 'wait' : 'none';
    set(this.svg, { viewBox: box, role: this.anchors.plaster.childElementCount ? 'group' : 'img', 'data-idle-scene': idleScene,
      'data-attention-pose': attentionPose });
  }

  destroy() {
    this.svg.remove();
  }
}
