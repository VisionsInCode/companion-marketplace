import { illustratedProps } from './props.mjs';

const svgNamespace = 'http://www.w3.org/2000/svg';
const ink = '#332b29';
const floor = 414;
const beakX = 275;
const beakY = 187;
const still = { open: 0, wide: 0, round: 0 };
const round = value => Math.round(value * 1000) / 1000;
const channel = (value, min = 0, max = 1) => Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : 0;
const mix = (from, to, amount) => round(from + (to - from) * amount);
const coords = values => values.map(round).join(' ');
const edge = (width = 4.8, stroke = ink) => ({ stroke, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
let instances = 0;

function ease(phase, start, end) {
  const amount = channel((phase - start) / (end - start));
  return amount * amount * (3 - 2 * amount);
}

function pulse(phase, start, peak, release, end) {
  return ease(phase, start, peak) * (1 - ease(phase, release, end));
}

function set(element, attributes) {
  for (const [name, value] of Object.entries(attributes)) {
    const next = String(typeof value === 'number' ? round(value) : value);
    if (element.getAttribute(name) !== next) element.setAttribute(name, next);
  }
}

function add(parent, tag, attributes = {}) {
  const element = parent.ownerDocument.createElementNS(svgNamespace, tag);
  set(element, attributes);
  parent.appendChild(element);
  return element;
}

const group = (parent, name, attributes) => add(parent, 'g', { 'data-part': name, ...attributes });
const path = (parent, d, fill, attributes) => add(parent, 'path', { d, fill, ...attributes });

function show(element, amount) {
  set(element, { opacity: round(amount), visibility: amount > .001 ? 'visible' : 'hidden' });
}

function paint(defs, id, colors, rotation = 0) {
  const gradient = add(defs, 'linearGradient', { id, x1: '12%', y1: '6%', x2: '78%', y2: '98%', gradientTransform: `rotate(${rotation} .5 .5)` });
  colors.forEach(([offset, color]) => add(gradient, 'stop', { offset, 'stop-color': color }));
  return `url(#${id})`;
}

function palette(svg, prefix) {
  const defs = add(svg, 'defs');
  return {
    defs,
    coat: paint(defs, prefix + 'coat', [[0, '#667084'], [.45, '#4a5365'], [1, '#333d50']], -8),
    belly: paint(defs, prefix + 'belly', [[0, '#fff9ec'], [.68, '#f8ead8'], [1, '#eddbc4']], 10),
    beak: paint(defs, prefix + 'beak', [[0, '#ffcb79'], [.52, '#f6a64c'], [1, '#dd7b33']], 8),
    foot: paint(defs, prefix + 'foot', [[0, '#ffc477'], [.58, '#f3a14c'], [1, '#d17b36']], 12),
    knit: paint(defs, prefix + 'knit', [[0, '#448389'], [.48, '#326970'], [1, '#244c53']], -8),
    rib: paint(defs, prefix + 'rib', [[0, '#61a4a6'], [.55, '#458a91'], [1, '#2f6970']], 30),
    cream: '#fff1cc',
    gold: '#edc478',
    frost: paint(defs, prefix + 'frost', [[0, '#e8fbff'], [.6, '#92e3fa'], [1, '#4cb8e0']], 15),
  };
}

function makeEye(head, side, x, y, scale, tiltDeg) {
  const eye = group(head, `eye-${side}`, { transform: `translate(${x} ${y}) rotate(${tiltDeg}) scale(${scale})` });
  const gaze = group(eye, 'pupil');
  add(gaze, 'ellipse', { rx: 11.6, ry: 14.8, fill: '#3d2c23' });
  add(gaze, 'ellipse', { cx: 2.4, cy: -5.1, rx: 3.3, ry: 4.1, fill: '#fffcf2' });
  const brow = path(eye, side === 'left' ? 'M-12 -20 Q-2 -15 12 -9' : 'M-10 -10 Q-1 -14 10 -22', 'none', edge(3.2));
  const lid = path(eye, '', 'none', edge(4));

  return (openAmt, blink, sleep, gazeX, gazeY, joy, effort) => {
    const smileClose = ease(joy, .55, .86);
    const closing = Math.max(1 - openAmt, blink, sleep, smileClose);
    const lidReveal = ease(closing, .66, .88);
    show(gaze, 1 - lidReveal);
    set(gaze, {
      transform: `translate(${coords([channel(gazeX * .44, -3.4, 3.4), channel(gazeY * .4, -3, 3)])})
        scale(1 ${round(Math.max(.14, 1 - .86 * closing))})`,
    });
    show(brow, effort * (1 - lidReveal));
    const archY = smileClose > .35 ? mix(-5, -12, smileClose) : sleep > .35 ? mix(3, 8, sleep) : mix(-3, 5, blink);
    const endY = smileClose > .35 ? 4 : 1;
    show(lid, lidReveal);
    set(lid, {
      d: `M-11 ${endY} Q0 ${round(archY)} 11 ${endY}`,
      'stroke-width': round(4 - .7 * sleep),
    });
  };
}

function makeBeak(head, colors) {
  const beak = group(head, 'beak', { transform: `translate(${beakX - 248} ${beakY - 184})` });
  const closed = path(beak, 'M230 184 Q248 183 266 184 C262 193 253 202 247 202 C239 201 233 194 230 184 Z', colors.beak, edge(3.3));
  const lower = path(beak, '', colors.beak, edge(3.8));
  const mouthIn = path(beak, '', '#8c3335');
  const tongue = path(beak, '', '#ff968a');
  const upper = group(beak, 'upper-beak');
  path(upper, 'M226 184 C234 181 242 168 249 168 C258 168 267 176 270 184 Q247 194 226 184 Z', colors.beak, edge(3.6));
  path(upper, 'M239 178 Q247 171 254 174', 'none', edge(2.2, '#ffe1a0'));
  add(upper, 'ellipse', { cx: 258, cy: 178, rx: 1.45, ry: .95, fill: '#a66336' });

  return ({ open = 0, wide = 0 }, joy = 0) => {
    const gap = Math.max(open, ease(joy, .32, .92) * .78);
    const showOpen = ease(gap, .04, .18);
    const w = 15 + 4.5 * wide + 2 * joy;
    const drop = 192 + 21 * gap;
    show(closed, 1 - showOpen);
    show(lower, showOpen);
    show(mouthIn, showOpen);
    show(tongue, showOpen);
    if (showOpen > .001) {
      set(lower, { d: `M${round(248 - w)} 185 C${round(248 - w + 3)} ${round(drop + 11)} ${round(248 + w - 3)} ${round(drop + 11)} ${round(248 + w)} 185 Z` });
      set(mouthIn, { d: `M${round(248 - w + 3)} 186 C${round(248 - w + 5)} ${round(drop + 6)} ${round(248 + w - 5)} ${round(drop + 6)} ${round(248 + w - 3)} 186 Z` });
      set(tongue, { d: `M${round(248 - w * .56)} ${round(192 + 6 * gap)} Q248 ${round(187 + 4 * gap)} ${round(248 + w * .56)} ${round(192 + 6 * gap)} Q248 ${round(drop + 6)} ${round(248 - w * .56)} ${round(192 + 6 * gap)} Z` });
    }
    set(upper, { transform: `translate(0 ${round(-2.2 * gap)})` });
  };
}

function makeFoot(parent, colors, side) {
  const foot = group(parent, `foot-${side}`);
  const x = side === 'left' ? 192 : 302;
  const dir = side === 'left' ? -1 : 1;
  path(foot, `M${x - 16 * dir} 388 C${x + 6 * dir} 382 ${x + 34 * dir} 388 ${x + 42 * dir} 400
    C${x + 45 * dir} 408 ${x + 35 * dir} 413 ${x + 25 * dir} 410
    C${x + 21 * dir} 416 ${x + 7 * dir} 417 ${x + 1 * dir} 411
    C${x - 7 * dir} 416 ${x - 22 * dir} 413 ${x - 24 * dir} 404
    C${x - 26 * dir} 396 ${x - 22 * dir} 390 ${x - 16 * dir} 388 Z`, colors.foot, edge(4.5));
  path(foot, `M${x - 8 * dir} 395 Q${x + 12 * dir} 391 ${x + 28 * dir} 399`, 'none', {
    stroke: '#ffe59e', 'stroke-width': 3.0, 'stroke-linecap': 'round', opacity: .78,
  });
  path(foot, `M${x + dir} 411 Q${x} 406 ${x - 4 * dir} 404 M${x + 25 * dir} 410 Q${x + 24 * dir} 404 ${x + 16 * dir} 402`, 'none', edge(2.4, '#a35c36'));
  return (dx = 0, dy = 0, angle = 0) => set(foot, {
    transform: `translate(${coords([dx, dy])}) rotate(${round(angle)} ${x} 398)`,
  });
}

function makeSleeve(parent, colors, side) {
  const sleeve = group(parent, `sweater-sleeve-${side}`);
  path(sleeve, 'M-14 -14 Q0 -21 15 -13 C25 -9 27 9 26 21 Q5 34 -24 24 C-26 7 -23 -8 -14 -14 Z', colors.knit, edge(4));
  path(sleeve, 'M-24 15 Q2 25 26 12 L26 22 Q3 36 -24 26 Z', colors.rib, edge(2.5, '#25484b'));
  path(sleeve, 'M-16 18 L-16 27 M-8 20 L-8 29 M1 21 L1 29 M10 20 L10 27 M18 17 L18 25', 'none', edge(1.7, '#28565d'));
  path(sleeve, 'M-17 2 Q-6 -10 14 -6', 'none', { ...edge(2.5, '#86b9ae'), opacity: .6 });
  return sleeve;
}

function makeFlipper(parent, colors, side) {
  const flipper = group(parent, `flipper-${side}`);
  const rootX = side === 'left' ? 151 : 349;
  const rootY = 268;
  const dir = side === 'left' ? -1 : 1;
  const restTilt = side === 'left' ? 9 : -9;
  const blade = add(flipper, 'g', { transform: `scale(${dir} 1)` });
  path(blade, 'M-12 -11 C9 -24 30 1 43 26 C54 48 59 72 51 84 C46 91 35 86 23 75 C6 58 -12 30 -18 13 C-22 2 -19 -6 -12 -11 Z', colors.coat, edge(4.6));
  path(blade, 'M-8 17 C2 42 21 68 41 82 Q47 86 51 84 C38 73 22 47 13 27 Z', colors.belly, { opacity: .92 });
  path(blade, 'M4 13 Q33 29 44 60', 'none', { ...edge(2.6, '#9ba6b7'), opacity: .52 });
  const sleeve = makeSleeve(flipper, colors, side);
  set(sleeve, { transform: `rotate(${-24 * dir})` });
  return {
    el: flipper,
    draw: (dx = 0, dy = 0, angle = 0, scaleY = 1) => set(flipper, {
      transform: `translate(${coords([rootX + dx, rootY + dy])}) rotate(${round(restTilt + angle)}) scale(1 ${round(scaleY)})`,
    }),
  };
}

function makeFlipperReach(layer, colors, side) {
  const left = side === 'left';
  const part = group(layer, `reach-flipper-${side}`);
  const silhouette = path(part, '', colors.coat, edge(4.5));
  const innerShade = path(part, '', '#a4a9b5', { opacity: .24 });
  const sheen = path(part, '', 'none', { ...edge(2.6, '#a2adbe'), opacity: .52 });
  const sleeve = makeSleeve(part, colors, side);
  const shoulderX = left ? 152 : 342;
  const shoulderY = 268;
  const restX = left ? 112 : 382;
  const restY = 338;

  return (target, amount, widthScale, restingEl, offsetY = 0) => {
    const reveal = target ? ease(amount, .03, .36) : 0;
    show(restingEl, 1 - reveal);
    show(part, reveal);
    if (!reveal || !target) return null;
    const sx = shoulderX;
    const sy = shoulderY + offsetY;
    const tx = mix(restX, target[0], amount);
    const ty = mix(restY + offsetY, target[1], amount);
    const dx = tx - sx;
    const dy = ty - sy;
    const len = Math.max(1, Math.hypot(dx, dy));
    const sign = left ? 1 : -1;
    const nx = (-dy / len) * widthScale * sign;
    const ny = (dx / len) * widthScale * sign;
    const pt = (along, across) => `${round(sx + along * dx + across * nx)} ${round(sy + along * dy + across * ny)}`;

    set(silhouette, {
      d: `M${pt(0, -13)} C${pt(.24, -22)} ${pt(.58, -20)} ${pt(.84, -12)}
        C${pt(.98, -7)} ${pt(1.04, 5)} ${pt(.92, 13)}
        C${pt(.72, 23)} ${pt(.30, 26)} ${pt(.04, 15)}
        Q${pt(-.11, 2)} ${pt(0, -13)} Z`,
    });
    set(innerShade, {
      d: `M${pt(.08, 12)} C${pt(.34, 22)} ${pt(.70, 20)} ${pt(.90, 11)} C${pt(.66, 15)} ${pt(.34, 15)} ${pt(.08, 12)} Z`,
    });
    set(sheen, { d: `M${pt(.16, -9)} Q${pt(.50, -14)} ${pt(.82, -5)}` });
    const sleeveAngle = -Math.atan2(dx, dy) * 180 / Math.PI;
    set(sleeve, { transform: `translate(${coords([sx, sy])}) rotate(${round(sleeveAngle)}) scale(.8 ${round(channel(len / 95, .48, .85))})` });
    return [tx, ty];
  };
}

function knitBand(parent, colors, prefix, part, shape, first, last, spacing, top, depth, crown) {
  const band = group(parent, part);
  const id = prefix + part;
  path(add(colors.defs, 'clipPath', { id }), shape, '#fff');
  path(band, shape, colors.rib);
  const ribs = add(band, 'g', { 'clip-path': `url(#${id})` });
  const middle = (first + last) / 2;
  for (let x = first; x <= last; x += spacing) {
    const offset = (x - middle) / (last - middle);
    const lean = 12 * offset;
    const y = top + crown * (1 - offset * offset);
    const rib = `M${round(x)} ${round(y)} q${round(-8 + lean / 2)} 15 ${round(lean)} ${depth}`;
    path(ribs, rib, 'none', { ...edge(2.5, '#27555a'), opacity: .83 });
    path(ribs, rib, 'none', { ...edge(1.65, '#88b6b3'), transform: 'translate(3 0)', opacity: .67 });
  }
  path(band, shape, 'none', edge(4.1));
  return band;
}

function makeSweater(parent, colors, prefix) {
  const sweater = group(parent, 'nordic-sweater');
  path(sweater, 'M149 236 C175 225 321 226 342 239 C358 253 370 292 366 321 C364 347 337 361 255 364 C173 364 140 350 137 323 C133 285 138 250 149 236 Z', colors.knit, edge(4.7));
  path(sweater, 'M150 255 C166 276 170 309 171 341 C149 335 144 315 146 290 Q145 273 150 255 Z M345 253 Q366 282 361 318 Q356 337 340 344 Q352 304 345 253 Z', '#1d464c', { opacity: .31 });
  path(sweater, 'M154 271 Q249 298 346 270 M152 322 Q250 351 353 322 M162 328 Q253 353 342 329', 'none', {
    ...edge(1.6, '#89b6aa'), 'stroke-dasharray': '1 5', opacity: .53,
  });

  const star = group(sweater, 'sweater-snow-star', { transform: 'translate(259 303)' });
  for (let i = 0; i < 8; i++) {
    const arm = group(star, 'snow-star-ray', { transform: `rotate(${i * 45})` });
    path(arm, 'M0 -3 L-7 -16 L0 -31 L7 -16 Z M0 -34 L-2 -30 L2 -30 Z', colors.cream);
  }
  for (const [x, scale] of [[198, 1], [320, -.82]]) {
    const diamond = group(sweater, 'sweater-diamond', { transform: `translate(${x} 301) scale(${scale} ${Math.abs(scale)}) rotate(-7)` });
    path(diamond, 'M0 -19 L19 0 L0 19 L-19 0 Z M0 -12 L-12 0 L0 12 L12 0 Z M0 -5 L5 0 L0 5 L-5 0 Z', colors.gold, { 'fill-rule': 'evenodd' });
    path(diamond, 'M-16 -14 l-5 -4 -4 5 m6 18 l-5 5 5 5 m35 -2 l5 5 4 -5 m-5 -18 l4 -5 -5 -5', 'none', edge(2.4, colors.gold));
  }

  knitBand(sweater, colors, prefix, 'sweater-hem',
    'M140 322 C173 341 218 348 260 346 C304 344 339 335 362 316 C370 324 366 339 354 346 C333 365 188 384 145 349 C137 342 134 330 140 322 Z',
    136, 364, 10.4, 307, 43, 35);
}

function makeCollar(parent, colors, prefix) {
  return knitBand(parent, colors, prefix, 'sweater-collar',
    'M148 219 C172 233 216 242 254 242 C292 242 325 234 347 218 C356 226 355 242 345 251 C324 270 284 272 254 272 C214 271 169 263 149 247 C140 240 139 227 148 219 Z',
    141, 356, 11.6, 212, 41, 28);
}

function makeIceFx(parent, backing, colors) {
  const ice = group(backing, 'ice-slide-fx', { 'aria-hidden': 'true', 'pointer-events': 'none' });
  path(ice, 'M46 402 C130 388 181 385 256 392 C321 397 395 397 444 403 Q364 424 243 421 Q121 421 46 402 Z', colors.frost, { opacity: .7 });
  const trail = path(ice, 'M61 383 L118 383 M45 394 L143 394 M84 407 L177 407 M225 411 L277 411 M345 407 L408 404', 'none', {
    ...edge(3.2, '#edfaff'), 'data-part': 'ice-slide-trail', opacity: .88,
  });
  const snowball = group(parent, 'frost-snowball', { 'aria-hidden': 'true', 'pointer-events': 'none' });
  add(snowball, 'circle', { r: 22, fill: colors.frost, ...edge(4.0, '#2e5d75') });
  path(snowball, 'M-10 -8 Q-2 -14 8 -10 M-8 4 Q2 10 10 2', 'none', { stroke: '#ffffff', 'stroke-width': 3, 'stroke-linecap': 'round' });
  return { ice, trail, snowball };
}

function makeProps(svg, head, colors, prefix, backing, restingFlippers) {
  // Exact Moss the Owl monitor proportion & placement: full un-squashed TV right beside Tux's right side on the same floor!
  const monitor = illustratedProps.monitor(backing, colors.defs, prefix);
  set(monitor.group, { transform: 'translate(362 194) scale(1.09) translate(-413 -216)' });
  const props = group(svg, 'activity-props', { 'aria-hidden': 'true', 'pointer-events': 'none' });
  const thought = illustratedProps.thought(props);
  set(thought.group, { transform: 'translate(42 -10) scale(.92)' });
  const glasses = illustratedProps.glasses(head, 230, 160, 321, 155, 22);

  // Cute drifting snowflake speck for idle 'watch' (mirrors Moss's moth instead of a controller-less TV!)
  const flake = group(props, 'idle-flake');
  path(flake, 'M0 -9 V9 M-8 -4.5 L8 4.5 M-8 4.5 L8 -4.5', 'none', { stroke: '#b8f0ff', 'stroke-width': 2.6, 'stroke-linecap': 'round' });
  add(flake, 'circle', { r: 2.6, fill: '#ffffff' });

  // Layer order matches Moss the Owl (moss.mjs lines 446-461):
  // 1) gamepad, phone, tools, punchingBag, dumbbell sit UNDER the reaching flipper tips so Tux grips them!
  const phone = illustratedProps.phone(props, colors.defs, prefix);
  set(phone.group, { transform: 'translate(34 78) scale(.82)' });
  const gamepad = illustratedProps.gamepad(props);
  const tools = Object.fromEntries(['search', 'edit', 'test'].map(action => [action, illustratedProps.tool(props, action)]));
  const punchingBag = illustratedProps.punchingBag ? illustratedProps.punchingBag(props) : null;
  if (punchingBag) set(punchingBag.group, { transform: 'translate(434 86) scale(.90)' });
  const dumbbell = illustratedProps.dumbbell ? illustratedProps.dumbbell(props) : null;

  // 2) Reaching flippers sit OVER held tools/gamepad/phone and UNDER mug, laptop lid & snackbar!
  const leftReach = makeFlipperReach(props, colors, 'left');
  const rightReach = makeFlipperReach(props, colors, 'right');

  // 3) Mug, laptop, snackbar, musicNotes, and tap rings sit cleanly in front!
  const mug = illustratedProps.mug(props);
  const laptop = illustratedProps.laptop(props);
  const snackbar = illustratedProps.snackbar ? illustratedProps.snackbar(props) : null;
  const musicNotes = illustratedProps.musicNotes ? illustratedProps.musicNotes(props) : null;
  if (musicNotes) set(musicNotes.group, { transform: 'translate(248 154)' });
  const taps = path(props, 'M-30 -14 L-40 -20 M-18 -28 L-24 -37 M16 -28 L22 -37', 'none', {
    ...edge(3.4, '#6fd1c4'), 'data-part': 'tap-contact',
  });
  const { ice, trail, snowball } = makeIceFx(props, backing, colors);

  return (action, phase, gain, motion, offsetY, beakPos) => {
    const reveal = ease(gain, .16, .78);
    const gaming = action === 'game';
    const watching = action === 'watch';
    const working = action === 'typing' || action === 'search' || action === 'edit' || action === 'test';
    show(monitor.group, gaming ? reveal : 0);
    show(flake, watching ? reveal : 0);
    show(thought.group, action === 'thinking' ? reveal : 0);
    show(glasses, working ? reveal : 0);
    show(laptop, working ? reveal : 0);
    show(phone.group, action === 'phone' ? reveal : 0);
    show(gamepad.group, gaming ? reveal : 0);
    show(mug, action === 'sip' ? reveal : 0);
    if (snackbar) show(snackbar.group, action === 'snack' ? reveal : 0);
    if (punchingBag) show(punchingBag.group, action === 'bag' ? reveal : 0);
    if (dumbbell) show(dumbbell.group, action === 'lift' ? reveal : 0);
    if (musicNotes) show(musicNotes.group, action === 'jam' ? reveal : 0);
    show(ice, action === 'bellySlide' ? reveal * pulse(phase, .1, .28, .75, .96) : 0);
    if (action === 'bellySlide') {
      set(trail, { transform: `translate(${round(22 - 42 * ease(phase, .16, .79))} 0)` });
    }
    show(snowball, action === 'frostFlurry' ? reveal * pulse(phase, .08, .22, .8, .96) : 0);

    let leftTarget = null, rightTarget = null;
    let leftAmt = gain, rightAmt = gain;
    let leftWidth = .86, rightWidth = .86;
    const [beakX, beakY] = beakPos;

    if (gaming) {
      // Exact Moss the Owl gaming posture & gamepad hold: big controller at chest-right with wingtips angled down onto the top grips!
      const steer = pulse(phase, .09, .16, .19, .28) + pulse(phase, .57, .64, .67, .75);
      const press = pulse(phase, .34, .44, .47, .55) + pulse(phase, .78, .85, .89, .97);
      set(gamepad.group, { transform: `translate(254 ${round(344 - 2 * press + offsetY)}) scale(1.24)` });
      gamepad.draw(steer, press);
      monitor.draw(phase, steer, press);
      leftTarget = [226 + 4 * steer, 326 + 5 * steer - 2 * press + offsetY];
      rightTarget = [292 - 9 * press, 322 + 9 * press + offsetY];
      leftWidth = rightWidth = .79;
    } else if (watching) {
      const drift = ease(phase, .08, .68);
      const dart = ease(phase, .69, .93);
      const fx = 398 - 36 * drift + 46 * dart;
      const fy = 152 + 72 * drift - 32 * dart;
      set(flake, { transform: `translate(${coords([fx, fy])}) rotate(${round(phase * 180)})` });
    } else if (action === 'phone') {
      const sw = motion.swipe || 0;
      phone.draw(-12 * sw);
      rightTarget = [362, 366 - 10 * sw + offsetY];
      rightWidth = .82;
    } else if (action === 'thinking') {
      // Exact Moss thinking pose: right flipper rests gently beside beak/chin!
      thought.draw(phase);
      rightTarget = [beakX + 18, beakY + 20 + 2.6 * Math.sin(phase * Math.PI * 2)];
      rightWidth = .82;
    } else if (action === 'sip') {
      // Exact Moss coffee-sip choreography: mug rim kisses the lower tip of Tux's beak while right flipper grips the handle!
      const lift = motion.sip || 0;
      const mugX = mix(336, beakX + 20, lift);
      const mugY = mix(336 + offsetY, beakY + 42, lift);
      set(mug, { transform: `translate(${coords([mugX, mugY])}) rotate(${round(-8 + 14 * lift)})` });
      rightTarget = [mugX + 25, mugY - 16];
      rightWidth = .82;
    } else if (working) {
      // Exact Moss laptop & tool choreography (moss.mjs lines 498-512):
      // Full paw-print laptop slides up to chest height, both flipper tips type at the top edge,
      // and right flipper lifts smoothly out to hold search / edit / test tools!
      const leftKey = pulse(phase, .04, .12, .17, .24) + pulse(phase, .49, .57, .62, .69);
      const rightKey = pulse(phase, .26, .34, .39, .46) + pulse(phase, .72, .81, .86, .94);
      const top = mix(390, 292, ease(gain, .10, 1)) + offsetY;
      set(laptop, { transform: `translate(248 ${round(top)}) scale(1.03) translate(-200 -288)` });
      leftTarget = [206, top - 13 + 13 * leftKey];
      rightTarget = [290, top - 13 + 13 * rightKey];
      leftWidth = rightWidth = .82;
      for (const [name, { group: tool, draw }] of Object.entries(tools)) {
        const checking = action === name ? pulse(phase, .15, .41, .77, .97) : 0;
        show(tool, checking * reveal);
        if (!checking) continue;
        rightTarget = [mix(rightTarget[0], 372, checking), mix(rightTarget[1], 256, checking)];
        set(tool, { transform: `translate(${coords([rightTarget[0], rightTarget[1]])}) rotate(${round(18 + 9 * Math.sin(2 * Math.PI * phase))}) scale(.97)` });
        draw(phase);
      }
    } else if (action === 'tap') {
      const reach = motion.reach || 0;
      const touch = motion.tap || 0;
      leftTarget = [128 - 7 * touch, 198 - 10 * touch + offsetY];
      leftAmt = gain * reach;
      leftWidth = .92 + .16 * touch;
    } else if (snackbar && action === 'snack') {
      const tear = pulse(phase, .08, .22, .26, .36);
      const eat = pulse(phase, .34, .44, .78, .88);
      const chomp = motion.chew || 0;
      const sx = mix(264, beakX + 14, eat);
      const sy = mix(296 + offsetY, beakY + 34, eat) - 5 * chomp;
      set(snackbar.group, { transform: `translate(${coords([sx, sy])}) rotate(${round(-10 - 16 * eat)})` });
      snackbar.draw(phase);
      rightTarget = [sx + 18, sy + 2];
      rightWidth = .84;
      if (tear > .04) {
        leftTarget = [sx - 20, sy - 10];
        leftAmt = gain * tear;
        leftWidth = .82;
      }
    } else if (punchingBag && action === 'bag') {
      punchingBag.draw(phase);
      const guard = motion.guard || 0;
      const punch = motion.punch || 0;
      leftTarget = [208, 262 + offsetY];
      leftAmt = gain * guard;
      rightTarget = [mix(326, 418, punch), mix(260, 246, punch) + offsetY];
      rightAmt = gain * Math.max(guard, punch);
      leftWidth = rightWidth = .86;
    } else if (dumbbell && action === 'lift') {
      const press = motion.press || 0;
      const shake = motion.shake || 0;
      const hold = motion.hold || 0;
      const dx = 384 + shake;
      const dy = 262 - 86 * press + offsetY;
      set(dumbbell.group, { transform: `translate(${coords([dx, dy])}) rotate(${round(-8 + 8 * press)}) scale(.86)` });
      dumbbell.draw(phase);
      rightTarget = [dx, dy + 4];
      rightAmt = gain * Math.max(hold, press);
      rightWidth = .88;
    } else if (musicNotes && action === 'jam') {
      musicNotes.draw(phase);
    } else if (action === 'frostFlurry') {
      const scoop = pulse(phase, .08, .28, .48, .60);
      const toss = pulse(phase, .48, .62, .82, .94);
      const throwT = ease(phase, .50, .92);
      if (scoop > .04) {
        leftTarget = [228, 286 + offsetY];
        leftAmt = gain * scoop;
        rightTarget = [268, 286 + offsetY];
        rightAmt = gain * scoop;
      }
      if (toss > .04) {
        rightTarget = [354, 224 + offsetY];
        rightAmt = gain * toss;
      }
      const ballX = throwT > 0 ? mix(332, 444, throwT) : 248;
      const ballY = (throwT > 0 ? 236 - 48 * Math.sin(throwT * Math.PI) : 282) + offsetY;
      set(snowball, { transform: `translate(${coords([ballX, ballY])}) scale(${round(.85 + .22 * (1 - throwT))})` });
    }

    if (!working) {
      for (const { group: tool } of Object.values(tools)) show(tool, 0);
    }

    const leftTip = leftReach(leftTarget, leftTarget ? leftAmt : 0, leftWidth, restingFlippers[0], offsetY);
    rightReach(rightTarget, rightTarget ? rightAmt : 0, rightWidth, restingFlippers[1], offsetY);

    const tapShow = leftTip ? (motion.tap || 0) * gain : 0;
    show(taps, tapShow);
    if (tapShow && leftTip) {
      set(taps, { transform: `translate(${coords([leftTip[0], leftTip[1]])})` });
    }
  };
}

function activityPose(action, phase) {
  const wave = Math.sin(2 * Math.PI * phase);
  switch (action) {
    case 'thinking':
      return { tilt: -6 + 2 * wave, nod: -3, open: 1, gazeX: 4, gazeY: -6 };
    case 'typing':
      return { tilt: 1.5 * wave, nod: 7 + 1.5 * wave, open: 1, gazeY: 6 };
    case 'search':
    case 'edit':
    case 'test':
      return { tilt: 4, nod: 3, open: 1, gazeX: 6, gazeY: 2 };
    case 'tap': {
      const reach = pulse(phase, .16, .36, .76, .96);
      const touch = pulse(phase, .40, .46, .50, .56) + pulse(phase, .60, .66, .70, .76);
      return { reach, tap: touch, tilt: -6 * reach, nod: 3 * touch, joy: .38 * reach + .52 * touch, open: 1 };
    }
    case 'bellySlide': {
      const slide = pulse(phase, .13, .36, .76, .97);
      const launch = pulse(phase, .02, .10, .14, .28);
      const travel = ease(phase, .20, .79);
      return {
        slide,
        launch,
        effort: .92 * slide,
        bodyX: (-27 + 45 * travel) * slide - 6 * launch,
        bodyY: 41 * slide + 6 * launch,
        bodyTilt: 80 * slide - 8 * launch,
        headX: -11 * slide,
        nod: 10 * slide - 5 * launch,
        lAng: 28 * slide + 12 * launch,
        rAng: -140 * slide - 10 * launch,
        tilt: -64 * slide + 4 * launch,
        joy: .48 * slide,
        gazeX: 7 * slide,
        open: 1,
      };
    }
    case 'frostFlurry': {
      const scoop = pulse(phase, .08, .28, .50, .64);
      const toss = pulse(phase, .50, .64, .78, .92);
      return {
        bodyTilt: -4 * scoop + 9 * toss,
        nod: 8 * scoop - 4 * toss,
        effort: .45 * scoop,
        joy: .78 * toss,
        open: 1,
      };
    }
    case 'flipperParry': {
      const guard = pulse(phase, .06, .18, .82, .96);
      const slap = Math.sin(phase * Math.PI * 10) * guard;
      return {
        lAng: 72 * guard + 26 * slap,
        rAng: -72 * guard - 26 * slap,
        bodyTilt: 7 * slap,
        tilt: -5 * slap,
        effort: .83 * guard,
        open: 1,
      };
    }
    case 'bag': {
      const guard = pulse(phase, .04, .16, .82, .96);
      const strike1 = pulse(phase, .22, .28, .32, .42);
      const strike2 = pulse(phase, .50, .56, .60, .70);
      const punch = Math.max(strike1, strike2);
      const proud = pulse(phase, .74, .82, .90, .98);
      return {
        guard,
        punch,
        bodyX: 10 * punch,
        bodyTilt: 6 * punch,
        tilt: 5 * punch,
        joy: proud * .92,
        open: 1,
        gazeX: 7 * guard,
      };
    }
    case 'lift': {
      const hold = pulse(phase, .02, .12, .88, .98);
      const rep1 = pulse(phase, .12, .22, .26, .34);
      const rep2 = pulse(phase, .36, .46, .50, .58);
      const rep3 = pulse(phase, .60, .72, .82, .90);
      const press = Math.max(rep1, rep2, rep3);
      const shake = rep3 > .3 ? Math.sin(phase * 95) * 3 * rep3 : 0;
      const proud = pulse(phase, .74, .82, .90, .98);
      return {
        hold,
        lAng: 18 * hold,
        bodyTilt: -4 * press,
        nod: -4 * press,
        press,
        shake,
        joy: proud * .92,
        open: 1,
      };
    }
    case 'jam': {
      const dance = Math.sin(phase * Math.PI * 8);
      const bounce = Math.abs(Math.cos(phase * Math.PI * 8));
      return {
        bodyY: -10 * bounce,
        bodyTilt: 7 * dance,
        lAng: 54 + 28 * dance,
        rAng: -54 + 28 * dance,
        tilt: 8 * dance,
        joy: .92,
        open: 1,
      };
    }
    case 'snack': {
      const eat = pulse(phase, .34, .44, .78, .88);
      const chew = eat > .2 ? Math.abs(Math.sin(phase * Math.PI * 14)) * eat : 0;
      const yum = pulse(phase, .74, .84, .92, .99);
      return {
        nod: 5 * eat - 3 * chew,
        chew,
        joy: Math.max(.45 * eat, .95 * yum),
        open: 1,
      };
    }
    case 'sip': {
      // Exact Moss the Owl coffee-sip curve: gentle tilt, nod & cozy satisfied smile as Tux sips!
      const lift = pulse(phase, .065, .38, .59, .93);
      return {
        tilt: 5 * lift,
        nod: 7 * lift,
        sip: lift,
        gazeX: 3,
        gazeY: 5 - 2 * lift,
        joy: .88 * pulse(phase, .28, .44, .62, .82),
        open: 1,
      };
    }
    case 'game': {
      // Exact Moss the Owl head lean & eager gaze toward the driving monitor!
      const steer = Math.sin(2 * Math.PI * phase);
      return { headX: 9, nod: 6, tilt: 7 + 2 * steer, gazeX: 8, gazeY: 2.2, open: 1 };
    }
    case 'phone': {
      const swipe = pulse(phase, .18, .3, .45, .58) + pulse(phase, .62, .74, .82, .94);
      return { tilt: 8, nod: 10, swipe, gazeX: 7, gazeY: 8, open: 1 };
    }
    case 'watch': {
      const drift = ease(phase, .08, .68);
      const dart = ease(phase, .69, .93);
      return { tilt: 4 + 5 * drift, gazeX: 8 - 2 * drift + 2 * dart, gazeY: 1 + 4 * drift - 2 * dart, open: 1 };
    }
    case 'wait':
      return { lAng: 14, rAng: -14, tilt: 4 * wave, open: 1 };
    case 'sleep':
      return { nod: 14, tilt: -6, open: 0 };
    default:
      return {};
  }
}

export class IllustratedPenguinArt {
  #body;
  #shadow;
  #collar;
  #leftEye;
  #rightEye;
  #beak;
  #leftFoot;
  #rightFoot;
  #leftFlipper;
  #rightFlipper;
  #blushLeft;
  #blushRight;
  #props;
  #speaking = false;

  constructor(mount) {
    this.svg = add(mount, 'svg', {
      class: 'cartoon-svg illustrated-penguin-art', role: 'img', 'aria-label': 'Illustrated penguin',
    });
    const prefix = `illustrated-penguin-${++instances}-`;
    const colors = palette(this.svg, prefix);
    this.#shadow = add(this.svg, 'ellipse', { cx: 247, cy: floor, rx: 136, ry: 14, fill: '#192333', opacity: .32, 'data-part': 'ground-shadow' });
    const backing = group(this.svg, 'distant-props', { 'aria-hidden': 'true', 'pointer-events': 'none' });

    const body = group(this.svg, 'body');
    this.#body = body;
    this.#leftFoot = makeFoot(body, colors, 'left');
    this.#rightFoot = makeFoot(body, colors, 'right');

    const torso = group(body, 'torso');
    path(torso, 'M154 318 C137 334 126 354 112 348 L115 359 Q105 358 98 352 C99 374 119 390 157 391 Z', colors.coat, edge(4.5));
    path(torso, 'M146 240 C127 268 126 326 140 360 C154 392 188 404 239 406 C300 408 340 393 356 360 C373 327 366 263 347 240 C319 219 175 219 146 240 Z', colors.coat, edge(5.1));
    path(torso, 'M172 338 C171 360 172 383 193 394 C216 407 275 405 309 393 C332 385 346 366 349 335 Z', colors.belly);
    path(torso, 'M181 377 Q196 396 232 394 L239 398 Q286 397 317 381 L313 387 Q329 379 340 367 Q329 393 291 400 C256 408 203 403 190 393 Q182 386 181 377 Z', '#d2b8a4', { opacity: .51 });
    path(torso, 'M151 368 Q155 381 171 389 M136 375 Q146 390 163 393', 'none', { ...edge(2.5, '#8290a1'), opacity: .57 });

    makeSweater(body, colors, prefix);
    this.#rightFlipper = makeFlipper(body, colors, 'right');
    this.#collar = makeCollar(body, colors, prefix);

    const head = group(body, 'head');
    path(head, `M218 65 Q232 58 253 44 Q252 54 244 61 Q259 55 274 57 L262 65
      C315 66 356 108 360 158 C366 174 372 184 367 202
      C358 231 328 246 286 250 C226 259 162 241 141 215
      C120 191 129 148 145 117 C161 88 189 69 218 65 Z`, colors.coat, edge(5.1));
    path(head, 'M141 195 C130 158 155 112 182 96 Q165 118 155 144 C148 164 144 180 141 195 Z', '#8795ab', { opacity: .24 });
    path(head, 'M172 102 Q200 76 233 73 M251 71 Q291 73 319 91 M255 77 l10 5 m-5 -7 10 5 m-4 -6 9 5', 'none', { ...edge(2.7, '#8996aa'), opacity: .56 });
    path(head, `M174 177 C174 140 194 113 225 112 C249 111 269 133 278 155
      Q285 170 289 160 C292 142 300 119 313 114 C333 106 352 119 357 143
      C360 155 357 160 363 173 C379 203 354 229 326 240
      C298 251 246 251 211 237 C185 226 171 206 174 177 Z`, colors.belly, edge(2.1, '#4b4039'));
    path(head, 'M179 194 C193 224 229 240 272 242 Q326 245 356 218 Q340 247 285 249 C229 253 188 229 179 194 Z', '#d7bca9', { opacity: .53 });

    this.#blushLeft = group(head, 'blush-left');
    add(this.#blushLeft, 'ellipse', { cx: 204, cy: 184, rx: 16, ry: 10.1, fill: '#f5ae96', opacity: .65, transform: 'rotate(11 204 184)' });

    this.#blushRight = group(head, 'blush-right');
    add(this.#blushRight, 'ellipse', { cx: 345, cy: 180, rx: 12.8, ry: 9, fill: '#f5ae96', opacity: .68, transform: 'rotate(-12 345 180)' });

    this.#leftEye = makeEye(head, 'left', 230, 160, 1, 7);
    this.#rightEye = makeEye(head, 'right', 321, 155, .84, 5);
    this.#beak = makeBeak(head, colors);

    this.#leftFlipper = makeFlipper(body, colors, 'left');

    this.headElement = head;
    this.#props = makeProps(this.svg, this.headElement, colors, prefix, backing, [this.#leftFlipper.el, this.#rightFlipper.el]);
    this.anchors = {
      mouth: group(this.headElement, 'mouth-anchor', { 'data-anchor': 'mouth', 'aria-hidden': 'true', transform: `translate(${beakX} ${beakY + 4})` }),
      plaster: group(this.headElement, 'plaster-anchor', { 'data-anchor': 'plaster', transform: 'translate(216 98) rotate(-14) scale(.70)' }),
      headwear: group(this.headElement, 'headwear-anchor', { 'data-anchor': 'headwear', 'aria-hidden': 'true', transform: 'translate(48 -20)' }),
    };
    this.draw();
  }

  draw(pose = {}, { view = 'upper', speaking = false, activity, workFrom, reducedMotion = false, hidden = false, scene } = {}) {
    const frozen = reducedMotion || hidden;
    const source = workFrom ?? activity;
    const requested = source?.action;
    const gain = speaking || hidden || reducedMotion && requested !== 'wait' ? 0 : channel(source?.intensity);
    const action = gain ? (requested === 'scroll' ? 'phone' : requested === 'preen' ? 'bellySlide' : requested ?? 'none') : 'none';
    const phase = channel(source?.phase);
    const motion = activityPose(action, phase);
    const amount = name => (motion[name] ?? 0) * gain;
    const breath = frozen ? 0 : channel(pose.breath, -1);
    const sleep = speaking || frozen ? 0 : Math.max(channel(pose.tuck), action === 'sleep' ? gain : 0);
    const turn = frozen ? 0 : channel(pose.turn);
    const glance = frozen ? 0 : channel(pose.glance);
    const joy = Math.max(frozen ? 0 : channel(pose.joy), amount('joy'));
    const blink = Math.max(frozen ? 0 : channel(pose.blink), amount('sipBlink'));

    const slide = amount('slide');
    const lean = 4 * slide * (1 - slide);
    const bodyX = amount('bodyX');
    const bodyY = amount('bodyY') - 32 * lean + 1.4 * breath + 8 * sleep - 2 * joy;
    const bodyTilt = amount('bodyTilt') + .42 * (pose.personality?.tilt ?? 0);
    const bodyPivot = 364 - 79 * slide;
    const slideWidth = 1 - .37 * slide;
    const slideHeight = 1 + .07 * slide;
    const width = slideWidth + .035 * sleep + .008 * breath;
    const height = slideHeight + .012 * breath - .05 * sleep;
    const dx = amount('headX') + 4 * turn - 6 * sleep;
    const dy = amount('nod') + 1.4 * breath + 16 * sleep - 2.5 * joy + (pose.personality?.nod ?? 0);
    const restTilt = frozen ? 1.8 : 2.2;
    const tilt = restTilt + amount('tilt') + 4 * turn - 7 * sleep + 2.5 * joy + .58 * (pose.personality?.tilt ?? 0);

    set(this.#body, {
      transform: `translate(${coords([bodyX, bodyY])}) rotate(${round(bodyTilt)} 247 ${round(bodyPivot)})
        translate(247 378) scale(${coords([width, height])}) translate(-247 -378)`,
    });
    // Keep the head round as the body flattens into the slide.
    set(this.headElement, {
      transform: `translate(${coords([247 + dx, 224 + dy])}) scale(${coords([1 / slideWidth, 1 / slideHeight])})
        rotate(${round(tilt)}) translate(-247 -224)`,
    });
    set(this.#collar, { transform: `translate(${coords([dx * .18, dy * .28])})` });

    const waddle = action === 'jam' ? Math.sin(phase * Math.PI * 8) * 6 * gain : 0;
    this.#leftFoot(47 * slide, 8 * slide + Math.min(0, -waddle), 24 * slide - waddle * 1.4);
    this.#rightFoot(-44 * slide, 13 * slide + Math.min(0, waddle), 54 * slide + waddle * 1.4);
    this.#leftFlipper.draw(40 * slide, 4 * slide, amount('lAng') + 3.2 * breath + (action === 'none' ? 10 * joy : 0));
    this.#rightFlipper.draw(-38 * slide, -79 * slide, amount('rAng') - 3.2 * breath - (action === 'none' ? 10 * joy : 0));

    const openAmt = Math.max(motion.open ?? 1, .9);
    const gazeX = amount('gazeX') + 3.6 * glance;
    const gazeY = amount('gazeY');
    this.#leftEye(openAmt, blink, sleep, gazeX, gazeY, joy, amount('effort'));
    this.#rightEye(openAmt, blink, sleep, gazeX, gazeY, joy, amount('effort'));
    set(this.#blushLeft, { transform: `translate(0 ${round(-3.5 * joy)})` });
    set(this.#blushRight, { transform: `translate(0 ${round(-3.5 * joy)})` });

    const chew = amount('chew');
    const speaks = speaking && !hidden;
    if (!this.#speaking || !speaks) {
      const mouthShape = chew > .05 ? { open: chew * .85, wide: chew * .2 } : still;
      // Keep beak closed while sipping coffee so Tux sips neatly from the rim!
      const beakJoy = action === 'sip' ? 0 : (scene === 'hello' ? Math.max(.65, joy) : joy);
      this.#beak(mouthShape, beakJoy);
    }
    this.#speaking = speaks;

    set(this.#shadow, {
      cx: round(247 + bodyX * slide), opacity: round(.32 - .06 * sleep - .22 * slide), rx: round(136 + 8 * sleep + 18 * slide),
    });
    // Match the head and body transforms so held props meet the beak.
    const rad = (tilt * Math.PI) / 180;
    const bdx = beakX - 247, bdy = beakY - 224;
    const headBeakX = (bdx * Math.cos(rad) - bdy * Math.sin(rad)) / slideWidth;
    const headBeakY = (bdx * Math.sin(rad) + bdy * Math.cos(rad)) / slideHeight;
    const scaledX = width * (dx + headBeakX);
    const scaledY = 378 - bodyPivot + height * (224 - 378 + dy + headBeakY);
    const bodyRad = bodyTilt * Math.PI / 180;
    const worldBeak = [
      247 + bodyX + scaledX * Math.cos(bodyRad) - scaledY * Math.sin(bodyRad),
      bodyPivot + bodyY + scaledX * Math.sin(bodyRad) + scaledY * Math.cos(bodyRad),
    ];
    this.#props(action, phase, gain, motion, bodyY, worldBeak);

    const tight = view === 'head';
    const top = (tight ? 22 : 14) + 52 * slide * slide - 27 * lean - (this.anchors.headwear.childElementCount ? 50 : 0);
    const slideCam = action === 'bellySlide' ? pulse(phase, .13, .25, .89, .98) * gain : 0;
    const launchPad = tight ? 12 * amount('launch') : 0;
    const gameCam = action === 'game' ? ease(gain, .06, .84) : 0;
    const gameTailPad = tight ? 24 * gameCam : 0;
    const extraSide = gameCam * 118 + (tight ? 88 : 63) * slideCam + launchPad + gameTailPad
      + (action === 'bag' ? ease(gain, .04, .22) * 82 : 0)
      + ((action === 'lift' || action === 'frostFlurry') ? ease(gain, .04, .22) * 54 : 0);
    const baseLeft = (tight ? 62 : 36) + gameCam * 44 - (tight ? 26 : 8) * slideCam - launchPad - gameTailPad;
    const bottom = tight ? 350 + Math.max(100 * slideCam, 76 * gameCam) : 434 + 16 * slideCam;
    const visibleScene = gain >= .76 && (action === 'game' || action === 'phone') ? action : 'none';
    set(this.svg, {
      viewBox: coords([baseLeft, top, (tight ? 372 : 422) + extraSide, bottom - top]),
      role: this.anchors.plaster.childElementCount ? 'group' : 'img',
      'data-idle-scene': visibleScene,
      'data-attention-pose': !speaking && !hidden && channel(activity?.intensity) && (activity.action === 'tap' || activity.action === 'wait') ? activity.action : 'none',
      'data-penguin-action': action,
    });
    return visibleScene;
  }

  setMouth(viseme) {
    if (!this.#speaking && !viseme?.open) return;
    const open = channel(viseme?.open);
    this.#beak(open ? { open, wide: channel(viseme.wide) } : still, 0);
  }

  destroy() {
    this.svg.remove();
  }
}
