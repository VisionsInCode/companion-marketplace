import { illustratedProps } from './props.mjs';

const svgNamespace = 'http://www.w3.org/2000/svg';
const ink = '#492716';
const toolActions = ['search', 'edit', 'test'];
const still = { open: 0, wide: 0, round: 0 };
const unit = (value, min = 0, max = 1) => Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : 0;
const round = value => Math.round(value * 1000) / 1000;
const xy = (...values) => values.map(round).join(' ');
const mix = (from, to, amount) => from + (to - from) * amount;
const line = (width = 4.5, stroke = ink) => ({ stroke, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
let instances = 0;

function ease(phase, start, end) {
  const t = unit((phase - start) / (end - start));
  return t * t * (3 - 2 * t);
}

function pulse(phase, start, peak, release, end) {
  return ease(phase, start, peak) * (1 - ease(phase, release, end));
}

function set(element, attributes) {
  for (const [name, value] of Object.entries(attributes)) {
    if (element.getAttribute(name) !== String(value)) element.setAttribute(name, value);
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
const ellipse = (parent, cx, cy, rx, ry, fill, attributes) => add(parent, 'ellipse', { cx, cy, rx, ry, fill, ...attributes });

function show(element, amount) {
  set(element, { opacity: round(amount), visibility: amount > .001 ? 'visible' : 'hidden' });
}

function palette(svg, prefix) {
  const defs = add(svg, 'defs');
  const paint = (name, light, middle, dark, radial = false) => {
    const id = prefix + name;
    const gradient = radial
      ? add(defs, 'radialGradient', { id, cx: '44%', cy: '38%', r: '67%' })
      : add(defs, 'linearGradient', { id, x1: '12%', y1: '5%', x2: '76%', y2: '92%' });
    [light, middle, dark].forEach((color, i) => add(gradient, 'stop', { offset: [0, .66, 1][i], 'stop-color': color }));
    return `url(#${id})`;
  };
  return {
    defs,
    fur: paint('honey', '#ffc46c', '#f4ac52', '#cd853b', true),
    leg: paint('leg', '#ffc26c', '#f4b35e', '#e09a47'),
    cream: paint('cream', '#ffedca', '#ffdfa8', '#eab675', true),
    ear: paint('ear', '#ffcf91', '#e99e61', '#b86b3b'),
    mane: paint('russet', '#cd7339', '#ae562d', '#823c22'),
    browMane: paint('forelock', '#dc8744', '#c76c33', '#a65328'),
    tail: paint('tail', '#9d562d', '#814022', '#63351e'),
    scarf: paint('scarf', '#8eacc8', '#668bb4', '#496694'),
    iris: paint('iris', '#4b2817', '#613116', '#a55d2a'),
  };
}

function makeTail(parent, colors) {
  const tail = group(parent, 'tail');
  const outside = path(tail, '', 'none', line(19));
  const fur = path(tail, '', 'none', line(12, colors.leg));
  const tassel = group(tail, 'tail-tuft');
  path(tassel, 'M-1 6 C-18 7 -30-6 -30-23 Q-30-35-36-40 Q-23-44-11-36 Q-15-45-24-49 C-1-52 15-35 16-18 C17-7 11 1-1 6 Z', colors.tail, line(4.5));
  path(tassel, 'M-34-40 Q-20-45-8-34 Q-7-40-18-46 Q5-43 12-23 Q5-36-5-33 Q-3-31 0-23 Q-14-38-34-40 Z', '#c17540', { opacity: .48 });
  return (sleep, breath, motion, visibility) => {
    const x = mix(363, 239, sleep) + 2.4 * breath + 3 * motion;
    const y = mix(382, 441, sleep) + 1.6 * breath;
    const outline = `M${xy(mix(276, 322, sleep), mix(434, 405, sleep))}
      C${xy(mix(324, 369, sleep), mix(456, 423, sleep), mix(369, 367, sleep), mix(431, 470, sleep), mix(363, 316, sleep), mix(391, 472, sleep))}
      Q${xy(mix(363, 270, sleep), mix(387, 475, sleep), x, y)}`;
    set(outside, { d: outline });
    set(fur, { d: outline });
    set(tassel, { transform: `translate(${xy(x, y)}) rotate(${round(4 * breath + 7 * motion + 107 * sleep)})` });
    show(tail, visibility);
  };
}

function makeTorso(parent, colors) {
  const seated = group(parent, 'torso');
  for (const d of [
    'M128 370 C105 350 79 370 79 402 C79 426 96 443 121 444 Q147 444 151 414 Q151 390 128 370 Z',
    'M270 369 C293 350 321 370 321 400 C321 425 303 442 279 442 Q254 442 249 414 Q249 388 270 369 Z',
  ]) path(seated, d, colors.fur, line());
  path(seated, 'M159 278 Q201 254 242 277 C268 310 272 365 263 419 Q254 448 202 447 Q149 449 137 420 C127 366 134 311 159 278 Z', colors.leg, line(5));
  path(seated, 'M172 298 Q202 286 230 297 C240 339 232 396 203 416 C180 412 159 367 172 298 Z', colors.cream);
  path(seated, 'M175 342 Q180 365 191 380 Q185 378 182 372 M225 343 Q219 366 212 379 Q218 375 222 368', 'none', line(2.6, '#bb743b'));

  const curled = group(parent, 'curled-torso');
  path(curled, 'M138 401 C158 370 188 343 231 333 C267 324 307 335 324 365 C342 396 329 432 307 449 C283 469 219 461 175 453 C145 447 124 429 138 401 Z', colors.fur, line(5));
  path(curled, 'M189 368 C216 346 254 336 285 344 Q299 348 305 357 C277 348 235 355 208 374 Z', '#ffc371', { opacity: .65 });
  path(curled, 'M184 419 C196 439 239 449 269 444 C282 442 292 432 304 416 C305 435 295 450 275 458 C239 458 201 450 183 440 Z', '#cf8641', { opacity: .58 });
  path(curled, 'M269 383 C290 368 309 378 312 395 C316 413 301 429 280 435', 'none', line(3.2, '#9d5a2c'));
  return (sleep, breath) => {
    set(seated, { transform: `translate(0 ${round(130 * sleep - 2 * breath)}) scale(1 ${round(1 - .30 * sleep)})` });
    set(curled, { transform: `translate(${xy(66 * (1 - sleep), 62 * (1 - sleep) - 4.1 * breath)}) scale(${xy(.82 + .18 * sleep, .88 + .12 * sleep + .009 * breath)})` });
    show(seated, 1 - ease(sleep, .35, .72));
    show(curled, ease(sleep, .08, .55));
  };
}

function drawToes(parent, colors) {
  path(parent, 'M-32 1 C-35-12 -26-23 -10-24 Q8-28 25-18 C39-10 38 3 33 12 Q28 20 15 21 H-13 Q-28 21-32 13 Q-36 8-32 1 Z', colors.cream, line(4));
  path(parent, 'M-15-6 Q-21 6-16 17 M4-7 Q0 5 5 19 M20-5 Q22 3 23 14', 'none', line(2.7, '#83502c'));
  path(parent, 'M-26-12 Q-16-22-4-20 M8-21 Q17-20 23-15', 'none', { ...line(2.6, '#fff3d4'), opacity: .68 });
}

function makePaw(parent, colors, name, x, y, shoulderX) {
  const paw = group(parent, name);
  const leg = shoulderX == null ? null : path(paw, '', colors.leg, line(4.3));
  const toes = group(paw, 'toes');
  drawToes(toes, colors);
  return (dx = 0, dy = 0, angle = 0, sleep = 0, visibility = 1) => {
    const footX = x + dx;
    const footY = y + dy;
    set(paw, { transform: `translate(${xy(footX, footY)})` });
    set(toes, { transform: `rotate(${round(angle)})${leg ? '' : ' scale(.83)'}` });
    if (leg) {
      const shoulderY = 324 + 59 * sleep;
      const sx = shoulderX + 40 * sleep - footX;
      const sy = shoulderY - footY;
      const elbowX = (sx - 17) * .63;
      const elbowY = mix(sy, -18, .51);
      set(leg, { d: `M${xy(sx - 22, sy)} Q${xy(sx, sy - 17, sx + 20, sy)}
        C${xy(sx + 23, elbowY - 5, 23, -25, 28, -11)} Q0 2 -29 -8
        C${xy(-31, -23, elbowX, elbowY, sx - 22, sy)} Z` });
    }
    show(paw, visibility);
  };
}

function makeScarf(parent, colors) {
  const scarf = group(parent, 'scarf');
  path(scarf, 'M235 272 Q263 274 267 289 Q272 303 285 317 Q265 320 246 304 L231 290 Z', '#5878a0', line(4));
  path(scarf, 'M243 285 Q253 288 264 304', 'none', line(2.4, '#a3b8c5'));
  path(scarf, 'M150 274 C143 284 150 303 165 322 Q181 341 199 356 Q202 359 206 354 Q226 336 246 309 C258 295 261 279 251 274 Q229 290 200 293 Q171 287 150 274 Z', colors.scarf, line(5));
  path(scarf, 'M152 280 Q178 295 201 300 Q227 296 251 280 C247 292 219 311 200 309 Q172 304 153 289 Z', '#a5bad2', { opacity: .54 });
  path(scarf, 'M156 295 Q167 308 180 312 M248 294 Q237 308 224 315', 'none', line(2.7, '#3c5a85'));
  const sun = group(scarf, 'scarf-sun');
  for (let i = 0; i < 8; i++) {
    path(sun, 'M200 301 V306', 'none', { ...line(3.2, '#ffd378'), transform: `rotate(${45 * i} 200 322)` });
  }
  ellipse(sun, 200, 322, 12.5, 12.5, '#ffc86b', line(2, '#76512e'));
  path(sun, 'M192 318 Q195 313 201 313', 'none', line(2.1, '#ffe6a5'));
  return scarf;
}

function makeEar(head, colors, side, x, direction) {
  const ear = group(head, `ear-${side}`);
  const shell = add(ear, 'g', { transform: `scale(${direction} 1)` });
  path(shell, 'M-34 25 C-54 8-54-22-37-38 C-19-55 7-51 26-29 C42-11 38 15 33 27 Q-4 44-34 25 Z', colors.leg, line(4.8));
  path(shell, 'M-29 15 C-41 0-37-23-22-26 C-9-33 10-19 21 3 L22 23 Q-6 33-29 15 Z', colors.ear, line(2.5, '#9c582e'));
  path(shell, 'M-32 4 Q-34-14-22-19 Q-11-24 0-12 Q-13-15-18-10 Q-22-4-22 8 Z', '#ffe1a7', { opacity: .65 });
  path(shell, 'M12 12 Q7 9 8 5 Q15-1 26 10 M12 12 Q20 10 27 18', 'none', line(2.6, '#9b552c'));
  return tilt => set(ear, { transform: `translate(${x} 94) rotate(${round(tilt)})` });
}

function makeMane(head, colors) {
  const mane = group(head, 'mane');
  path(mane, 'M90 105 C105 62 165 62 204 76 C240 61 297 74 315 111 L337 195 Q334 264 272 298 Q204 325 133 298 C82 280 61 236 60 196 Z', colors.mane, line(5.2));
  return [-1, 1].map(side => {
    const sideMane = group(mane, side < 0 ? 'mane-left' : 'mane-right');
    const locks = add(sideMane, 'g', { transform: `translate(${side < 0 ? 0 : 400} 0) scale(${side < 0 ? 1 : -1} 1)` });
    path(locks, 'M105 132 C74 108 33 121 24 151 C13 183 37 206 68 203 C86 202 105 189 120 175 Z', colors.mane, line(4.8));
    path(locks, 'M26 166 Q29 189 56 189 Q79 193 101 178 Q84 201 66 202 Q39 199 30 185 Z', '#873f24', { opacity: .56 });
    path(locks, 'M111 185 C76 166 29 194 25 225 C19 257 48 277 76 268 Q112 257 133 218 Z', colors.mane, line(5));
    path(locks, 'M29 238 Q45 272 78 252 Q102 239 118 218 Q109 255 74 267 C51 274 30 261 29 238 Z', '#864124', { opacity: .60 });
    path(locks, 'M128 220 C98 217 72 244 73 274 C73 298 89 315 111 313 C135 309 156 282 160 251 Z', colors.mane, line(5));
    path(locks, 'M79 277 Q89 308 113 299 Q135 290 148 263 Q142 294 116 310 Q95 320 83 300 Z', '#873e24', { opacity: .63 });
    return sideMane;
  });
}

function makeEyes(parent, colors) {
  return [-1, 1].map(side => {
    const eye = group(parent, side < 0 ? 'eye-near' : 'eye-far', { transform: `translate(${200 + 52 * side} 185) rotate(${side * 3})` });
    const browPath = side < 0 ? 'M-19-45.5 Q-1-57 17-42.5' : 'M-17-42.5 Q1-57 19-45.5';
    const brow = path(eye, browPath, 'none', line(4.7));
    const open = group(eye, 'open-eye');
    path(open, 'M-25 4 C-25-16-16-30-2-31 C13-33 24-19 25 0 C26 17 17 26 2 27 C-13 28-24 18-25 4 Z', '#fff2d6', { ...line(3.5), 'data-part': 'eye-white' });
    path(open, 'M-24-4 C-23-23-13-33-2-33 C11-34 22-24 25-6 Q18-22 5-24 Q-11-25-24-4 Z', '#50270f');
    const pupil = group(open, 'pupil');
    ellipse(pupil, 0, 3, 16, 23, colors.iris, line(2.6, '#613213'));
    ellipse(pupil, 0, 1, 10.7, 16, '#331d10');
    ellipse(pupil, -4.5, -8, 4.8, 6.1, '#fffdf5');
    ellipse(pupil, 5.2, 13, 2.4, 2.8, '#d68a51', { opacity: .72 });
    const lid = path(eye, '', 'none', { ...line(4.5), 'data-part': 'closed-eye' });
    return (blink, sleep, smile, gazeX, gazeY, alert) => {
      const close = Math.max(blink, sleep, .96 * smile);
      const closed = ease(close, .47, .93);
      set(brow, { transform: `translate(0 ${round(-3 * alert + 2 * sleep)}) rotate(${round(-side * 3 * alert)} 0 -43)`, opacity: round(1 - .62 * sleep) });
      set(open, { transform: `scale(1 ${round(1 - .85 * close)})` });
      show(open, 1 - closed);
      set(pupil, { transform: `translate(${xy(gazeX, gazeY)})` });
      set(lid, { d: `M-20 4 Q0 ${round(15 * sleep - 15 * smile - 2)} 21 4` });
      show(lid, closed);
    };
  });
}

function makeMuzzle(face, colors) {
  const muzzle = group(face, 'muzzle');
  path(muzzle, 'M150 240 C154 222 177 211 199 213 C218 212 244 225 250 242 C258 264 238 285 202 286 C166 286 144 268 150 240 Z', colors.cream);
  path(muzzle, 'M187 219 Q200 214 213 220 Q214 224 201 231 Q198 232 188 224 Q185 222 187 219 Z', '#814622', { ...line(3), 'data-part': 'nose' });
  path(muzzle, 'M190 220 Q199 219 206 220 Q201 224 194 222 Z', '#cb8956');
  const smile = path(muzzle, '', 'none', { ...line(3.4), 'data-part': 'closed-smile' });
  const speech = group(muzzle, 'speech-mouth');
  const opening = path(speech, '', '#713729', line(3.3));
  const tongue = path(speech, '', '#e99a7c');
  const tooth = path(speech, '', '#fff0d0');
  const draw = ({ open, wide, round: curl }, sleep = 0, pleasure = 0) => {
    const speak = ease(open, .025, .24);
    const x = 14 + 8 * wide - 5 * curl;
    const depth = 1 + open * (18 + 5 * curl);
    set(smile, { d: `M200 232 V240 M${xy(180 + 8 * sleep, 239 - 3 * pleasure)} Q${xy(188, 254 - 5 * sleep, 200, 240)} Q${xy(213, 254 - 5 * sleep, 221 - 9 * sleep, 238 - 3 * pleasure)}` });
    set(opening, { d: `M${xy(200 - x, 239)} Q200 ${round(234 - 3 * curl)} ${xy(200 + x, 239)} Q${xy(200 + .72 * x, 240 + 1.3 * depth, 200, 241 + depth)} Q${xy(200 - .76 * x, 241 + 1.02 * depth, 200 - x, 239)} Z` });
    set(tongue, { d: `M${xy(200 - .53 * x, 240 + .69 * depth)} Q${xy(200, 237 + .52 * depth, 200 + .53 * x, 240 + .69 * depth)} Q${xy(200, 242 + 1.13 * depth, 200 - .53 * x, 240 + .69 * depth)} Z` });
    set(tooth, { d: `M${xy(200 - .65 * x, 239)} Q200 236 ${xy(200 + .65 * x, 239)} Q200 244 ${xy(200 - .65 * x, 239)} Z`, opacity: round(.72 * wide * speak) });
    show(speech, speak);
    show(smile, 1 - speak);
  };
  const drawPosition = (yaw, sleep) => set(muzzle, {
    transform: `translate(${xy(3.2 * yaw, sleep)})`,
  });
  return { draw, drawPosition };
}

function makeFace(head, colors) {
  const face = group(head, 'face');
  path(face, 'M108 194 C102 144 125 104 159 92 C183 83 208 84 235 90 C272 98 297 135 295 184 Q295 202 292 212 Q297 218 309 223 Q296 225 285 232 Q289 234 289 239 C271 271 236 290 200 290 C165 290 128 273 111 242 Q110 237 116 232 Q104 225 91 225 Q104 219 111 213 Q109 207 108 194 Z', colors.fur, line(5));
  path(face, 'M114 145 Q133 107 162 98 Q180 91 194 93 C160 101 139 126 124 150 Q118 163 114 175 Z', '#ffd17c', { opacity: .65 });
  path(face, 'M111 242 C136 266 167 281 201 282 Q244 281 281 249 Q247 290 201 290 C160 290 126 269 111 242 Z', '#d18b43', { opacity: .43 });
  const cheeks = group(face, 'cheeks');
  const blush = [-1, 1].map(side => {
    const cheek = group(cheeks, side < 0 ? 'cheek-near' : 'cheek-far');
    ellipse(cheek, 0, 0, 14, 8, '#e48857', { opacity: .36 });
    for (const [x, y] of [[-5,-1], [4,2], [-3,4]]) ellipse(cheek, x, y, 1.1, 1.1, '#9f582c', { opacity: .46 });
    return cheek;
  });
  const eyes = makeEyes(face, colors);
  const muzzle = makeMuzzle(face, colors);
  const glasses = illustratedProps.glasses(face, 148, 185, 252, 185, 30);
  const draw = (yaw, lift, sleep) => {
    set(face, { transform: `translate(${xy(10 * yaw, lift)}) translate(200 0) scale(${round(1 - .09 * Math.abs(yaw))} 1) translate(-200 0)` });
    blush.forEach((cheek, i) => set(cheek, { transform: `translate(${xy(124 + 152 * i + 5 * yaw, 224 - 3 * (i ? yaw : -yaw))}) scale(${round(.9 + (i ? .1 : -.1) * yaw)} 1)` }));
    muzzle.drawPosition(yaw, sleep);
  };
  return { face, eyes, muzzle, glasses, draw };
}

function makeForelock(head, colors) {
  const lock = group(head, 'forehead-mane');
  const fringe = path(lock, '', colors.browMane, { ...line(4.7), 'data-part': 'mane-forelock' });
  const swoop = path(lock, '', 'none', { ...line(3, '#ec9a52'), opacity: .51 });
  // Matching cubic control points let the tip unfurl across the left eye without swapping artwork.
  const upright = [
    [151,112], [130,94,137,61,159,50], [186,34,214,43,231,63], [231,46,220,32,208,25],
    [238,24,263,49,258,76], [254,99,235,116,223,134], [214,147,207,161,214,173],
    [186,171,170,153,171,131], [172,111,186,95,194,89], [177,96,164,101,156,111], [154,113,153,114,151,112],
  ];
  const fallen = [
    [134,113], [146,86,177,69,211,72], [225,72,242,76,249,86], [247,92,237,101,226,109],
    [224,112,209,128,204,146], [197,169,195,187,198,199], [180,195,163,181,163,156],
    [153,191,128,209,111,204], [119,192,123,164,132,147], [117,167,98,172,85,168], [105,156,117,135,134,113],
  ];
  return (fall, drag, sleep) => {
    const outline = upright.map((points, i) => (i === 0 ? 'M' : 'C') +
      xy(...points.map((point, j) => mix(point, fallen[i][j], fall)))).join(' ');
    set(fringe, { d: outline + ' Z' });
    set(swoop, { d: `M${xy(mix(147, 120, fall), mix(91, 135, fall))}
      C${xy(mix(151, 148, fall), mix(64, 86, fall), mix(180, 193, fall), mix(46, 67, fall), mix(203, 220, fall), mix(51, 79, fall))}` });
    set(lock, { transform: `rotate(${round(drag - 9 * sleep)} 199 93)` });
  };
}

function makeThinkingPaw(parent, colors) {
  const paw = group(parent, 'thinking-paw');
  path(paw, 'M-11 13 C-15 33-8 59 12 76 Q21 80 38 67 C19 47 17 34 20 11 Z', colors.leg, line(4.1));
  const toes = add(paw, 'g', { transform: 'rotate(-41) scale(.66)' });
  drawToes(toes, colors);
  return (amount, x, y, angle) => {
    show(paw, ease(amount, .36, .76));
    set(paw, { transform: `translate(${xy(224 + x, 251 + y + 63 * (1 - amount))}) rotate(${round(angle)})` });
  };
}

function swishStage(phase, gain) {
  if (!gain || phase <= 0 || phase >= 1) return 'idle';
  if (phase < .27) return 'swish-left';
  if (phase < .45) return 'swish-right';
  if (phase < .57) return 'forelock';
  if (phase < .79) return 'hold';
  return 'recover';
}

export class IllustratedLionArt {
  #rig;
  #speaking = false;
  #gaming = false;
  #mouth = still;

  constructor(mount) {
    const prefix = `illustrated-lion-${++instances}-`;
    this.svg = add(mount, 'svg', { class: 'cartoon-svg illustrated-lion-art', role: 'img', 'aria-label': 'Illustrated lion' });
    const colors = palette(this.svg, prefix);
    const shadow = ellipse(this.svg, 200, 474, 145, 12, '#432b20', { opacity: .26, 'data-part': 'ground-shadow' });
    const torso = makeTorso(this.svg, colors);
    const tail = makeTail(this.svg, colors);
    const backNear = makePaw(this.svg, colors, 'paw-back-near', 104, 451);
    const backFar = makePaw(this.svg, colors, 'paw-back-far', 296, 451);
    const frontNear = makePaw(this.svg, colors, 'paw-front-near', 156, 450, 160);
    const frontFar = makePaw(this.svg, colors, 'paw-front-far', 244, 450, 239);
    const scarf = makeScarf(this.svg, colors);
    const gamepad = illustratedProps.gamepad(this.svg);
    this.headElement = group(this.svg, 'head');
    const mane = makeMane(this.headElement, colors);
    const nearEar = makeEar(this.headElement, colors, 'near', 98, 1);
    const farEar = makeEar(this.headElement, colors, 'far', 302, -1);
    const face = makeFace(this.headElement, colors);
    const forelock = makeForelock(this.headElement, colors);
    this.anchors = {
      mouth: add(face.face, 'g', { 'data-anchor': 'mouth', 'aria-hidden': 'true', transform: 'translate(200 242)' }),
      plaster: add(face.face, 'g', { 'data-anchor': 'plaster', transform: 'translate(252 124) rotate(15) scale(.65)' }),
      headwear: add(this.headElement, 'g', { 'data-anchor': 'headwear', 'aria-hidden': 'true', transform: 'translate(200 48) scale(.94) translate(-200 -90)' }),
    };
    const thinkingPaw = makeThinkingPaw(this.svg, colors);
    const props = group(this.svg, 'work-props', { 'aria-hidden': 'true', 'pointer-events': 'none' });
    const laptop = illustratedProps.laptop(props);
    set(laptop, { transform: 'translate(200 351) scale(.9 .78) translate(-200 -288)' });
    const thought = illustratedProps.thought(props);
    set(thought.group, { transform: 'translate(346 106) scale(1.05) translate(-396 -88)' });
    const monitor = illustratedProps.monitor(props, colors.defs, prefix);
    set(monitor.group, { transform: 'translate(346 264) scale(.76) translate(-413 -216)' });
    const tools = Object.fromEntries(toolActions.map(action => [action, illustratedProps.tool(props, action)]));
    const mug = illustratedProps.mug(props);
    const snackbar = illustratedProps.snackbar ? illustratedProps.snackbar(props) : null;
    const punchingBag = illustratedProps.punchingBag ? illustratedProps.punchingBag(props) : null;
    const dumbbell = illustratedProps.dumbbell ? illustratedProps.dumbbell(props) : null;
    const musicNotes = illustratedProps.musicNotes ? illustratedProps.musicNotes(props) : null;
    const playArm = group(props, 'play-arm');
    const playArmPath = path(playArm, '', colors.leg, line(4.2));
    const playPawToes = add(playArm, 'g', { transform: 'scale(.72)' });
    drawToes(playPawToes, colors);
    const palm = ellipse(playPawToes, 0, -6, 12, 6, '#b37454', { 'data-part': 'highfive-palm' });
    monitor.draw(0, 0, 0);
    gamepad.draw(0, 0);
    this.#rig = { shadow, tail, torso, backNear, backFar, frontNear, frontFar, scarf, nearEar, farEar, mane, face,
      forelock, thinkingPaw, laptop, thought, monitor, gamepad, tools, mug, snackbar, punchingBag, dumbbell, musicNotes, playArm, playArmPath, playPawToes, palm };
    this.draw();
  }

  draw(pose = {}, { view = 'upper', scene, activity, workFrom, speaking = false, reducedMotion = false, hidden = false, previewBase } = {}) {
    const frozen = hidden || reducedMotion;
    const animated = !frozen && !speaking;
    const swish = animated && activity?.action === 'maneSwish' && Number.isFinite(activity.phase);
    const phase = swish ? unit(activity.phase) : 0;
    const gain = swish ? unit(activity.intensity) : 0;
    const reveal = gain * pulse(phase, 0, .105, .89, 1);
    const ambient = 1 - reveal;
    const basePose = swish ? previewBase?.pose ?? pose : pose;
    const observedActivity = swish ? previewBase?.activity : activity;
    const baseActivity = workFrom ?? observedActivity;
    const baseScene = swish ? previewBase?.scene : scene;
    const action = baseActivity?.action;
    const activityPhase = unit(baseActivity?.phase);
    const effort = animated && Number.isFinite(baseActivity?.phase) ? unit(baseActivity.intensity) * ambient : 0;
    const toolAction = toolActions.includes(action);
    const thinking = action === 'thinking' ? effort : 0;
    const working = action === 'typing' || toolAction ? effort : 0;
    const gaming = action === 'game' ? effort : 0;
    const sipping = action === 'sip' ? effort : 0;
    const cup = illustratedProps.sipPose(activityPhase);
    const sipGrip = sipping * cup.hold;
    const sipNod = sipping * cup.lift;
    const five = action === 'highfive' ? illustratedProps.highfivePose(activityPhase) : { raise: 0, tap: 0 };
    const reach = five.raise * effort;
    const highfive = ease(reach, 0, .4);
    const snacking = action === 'snack' ? effort : 0;
    const bagging = action === 'bag' ? effort : 0;
    const lifting = action === 'lift' ? effort : 0;
    const jamming = action === 'jam' ? effort : 0;
    const snackHold = snacking ? pulse(activityPhase, .02, .16, .84, .98) : 0;
    const snackTear = snacking ? pulse(activityPhase, .10, .20, .33, .44) : 0;
    const snackPull = snacking ? ease(activityPhase, .20, .34) : 0;
    const snackEat = snacking ? pulse(activityPhase, .34, .44, .78, .88) : 0;
    const snackChomp = snacking ? (pulse(activityPhase, .41, .45, .48, .53) + pulse(activityPhase, .57, .61, .64, .69) + pulse(activityPhase, .73, .77, .80, .85)) : 0;
    const snackJoy = snacking ? pulse(activityPhase, .80, .88, .94, 1) : 0;
    const bagGuard = bagging ? pulse(activityPhase, .04, .16, .82, .96) : 0;
    const bagPunch = bagging ? Math.max(pulse(activityPhase, .22, .28, .32, .42), pulse(activityPhase, .50, .56, .60, .70)) : 0;
    const bagWind = bagging ? (pulse(activityPhase, .14, .21, .22, .26) + pulse(activityPhase, .42, .49, .50, .54)) : 0;
    const bagProud = bagging ? pulse(activityPhase, .74, .82, .90, .98) : 0;
    const liftHold = lifting ? pulse(activityPhase, .02, .12, .88, .98) : 0;
    const liftRep1 = lifting ? pulse(activityPhase, .12, .22, .26, .34) : 0;
    const liftRep2 = lifting ? pulse(activityPhase, .36, .46, .50, .58) : 0;
    const liftRep3 = lifting ? pulse(activityPhase, .60, .72, .82, .90) : 0;
    const liftPress = Math.max(liftRep1, liftRep2, liftRep3);
    const liftShake = liftRep3 > .3 ? Math.sin(activityPhase * 95) * 3.2 * liftRep3 : 0;
    const liftProud = lifting ? pulse(activityPhase, .74, .82, .90, .98) : 0;
    const jamEnv = jamming ? pulse(activityPhase, 0, .12, .86, 1) : 0;
    const jamBeat = jamming ? Math.sin(activityPhase * Math.PI * 8) : 0;
    const jamSway = jamming ? Math.sin(activityPhase * Math.PI * 4) : 0;
    const jamTapL = Math.max(0, jamBeat);
    const jamTapR = Math.max(0, -jamBeat);
    const anyPlay = Math.max(snacking, bagging, lifting, jamming, sipGrip, reach);
    const waiting = !hidden && !speaking && observedActivity?.action === 'wait' && unit(observedActivity.intensity) > 0 ? ambient : 0;
    const sleep = animated ? Math.max(unit(basePose.tuck) * ambient, action === 'sleep' ? effort : 0) : 0;
    const breath = frozen ? 0 : unit(basePose.breath, -1) * ambient;
    const glance = frozen ? 0 : unit(basePose.glance, -1) * ambient;
    const blink = frozen ? 0 : unit(basePose.blink) * ambient;
    const turn = frozen ? 0 : unit(basePose.turn, -1) * ambient;
    const personality = frozen ? null : basePose.personality;
    const question = !frozen && !speaking && baseScene === 'tap' && observedActivity?.action === 'tap'
      ? pulse(unit(observedActivity.phase), .06, .30, .58, .92) : 0;
    const wave = Math.sin(activityPhase * 2 * Math.PI);
    const keys = Math.sin(activityPhase * 12 * Math.PI);
    const study = pulse(activityPhase, .14, .30, .52, .75);
    const steer = pulse(activityPhase, 0, .14, .23, .38) + pulse(activityPhase, .62, .7, .78, .87);
    const press = pulse(activityPhase, .25, .38, .48, .62) + pulse(activityPhase, .79, .88, .92, 1);

    const left = pulse(phase, .06, .20, .236, .37);
    const right = pulse(phase, .225, .36, .399, .54);
    const returnSwing = pulse(phase, .42, .51, .54, .62);
    const swing = gain * (right - left - .31 * returnSwing);
    const maneDrag = gain * (pulse(phase, .28, .42, .45, .57) - pulse(phase, .10, .25, .285, .42));
    const fall = gain * pulse(phase, .416, .57, .788, .981);
    const squint = Math.max(gain * Math.max(.96 * left, .96 * right, .4 * returnSwing) * (1 - ease(fall, .30, .91)),
      snackJoy * .96 * snacking, bagProud * .96 * bagging, liftProud * .96 * lifting, .96 * jamEnv * jamming, .42 * (personality?.joy ?? 0), .57 * reach);
    const headX = 25 * swing - 47 * sleep + 5 * turn + 10 * gaming + (12 * bagPunch - 5 * bagWind) * bagging + 5 * jamSway * jamEnv * jamming;
    const headY = -8 * Math.abs(swing) + 4 * fall + 143 * sleep + 2.2 * breath - 5 * waiting +
      (5 + 2 * wave) * working - 5 * thinking + 7 * gaming + (4 * snackChomp + 2 * snackEat) * snacking +
      4 * bagPunch * bagging + (4 * liftPress - 2 * liftProud) * lifting + (8 * Math.abs(jamBeat) - 2) * jamEnv * jamming + (personality?.nod ?? 0) - 10 * question + 4 * sipNod;
    const tilt = 18 * swing + 2.7 * fall - 19 * sleep + 3 * turn + breath -
      (6 - 1.4 * wave) * thinking + (3 + wave) * working + (9 + 1.8 * (steer - press)) * gaming +
      (-3 * snackPull * snackTear + 3 * snackChomp) * snacking + (5.5 * bagPunch - 3.5 * bagWind) * bagging +
      (-4.5 * liftPress + 3 * liftProud) * lifting + 7.5 * jamSway * jamEnv * jamming + (personality?.tilt ?? 0) - 4.1 * question + 3 * sipNod;
    const cupX = mix(254, 211 + headX, cup.lift);
    const cupY = mix(360, 276 + headY, cup.lift);
    const headScale = 1 - .18 * sleep;
    const rig = this.#rig;
    set(this.headElement, { transform: `translate(${xy(headX, headY)}) rotate(${round(tilt)} 200 230) translate(200 230) scale(${round(headScale)}) translate(-200 -230)` });
    const playDrag = (.35 * bagPunch - .2 * bagWind) * bagging + .35 * jamSway * jamEnv * jamming;
    set(rig.mane[0], { transform: `rotate(${round(-11 * (maneDrag + playDrag) + 4 * fall + 2 * sleep)} 161 168)` });
    set(rig.mane[1], { transform: `rotate(${round(-13 * (maneDrag + playDrag) - 4 * fall - 2 * sleep)} 239 168)` });
    rig.nearEar(-6 - 15 * (maneDrag + playDrag) + 4 * swing + 6 * sleep - 3 * thinking + 6 * jamBeat * jamEnv * jamming - 12 * question);
    rig.farEar(6 - 13 * (maneDrag + playDrag) + 6 * swing - 8 * sleep + 2 * breath - 6 * jamBeat * jamEnv * jamming + 9 * question);
    rig.forelock(fall, -19 * (maneDrag + playDrag) + 4 * swing, sleep);
    rig.face.draw(swing + .47 * turn + .43 * gaming + .18 * bagPunch * bagging + .15 * jamSway * jamEnv * jamming, -3 * Math.abs(swing), sleep);
    for (const eye of rig.face.eyes) {
      eye(blink, sleep, squint, 2.1 * glance + 3 * swing + 4.6 * study * thinking +
        (toolAction ? 5 : 1) * working + (7 + steer) * gaming + 6.5 * bagGuard * bagging + 3.5 * liftHold * lifting + 2.2 * snackHold * snacking + 2.8 * jamSway * jamEnv * jamming + 3.6 * (personality?.look ?? 0),
        -6.5 * thinking - 2 * study * thinking + (toolAction ? 4 : 7.5) * working + 4 * gaming - 1.5 * bagGuard * bagging - 5 * liftPress * lifting + (3.2 * snackHold - 2 * snackEat) * snacking,
        Math.max(waiting, question, .45 * Number(baseScene === 'work')));
    }
    this.#speaking = speaking && !hidden;
    if (!this.#speaking) this.#mouth = still;
    const chewMouth = !this.#speaking && snackChomp > .05
      ? { open: snackChomp * .8, wide: snackChomp * .25, round: snackChomp * .35 }
      : this.#mouth;
    rig.face.muzzle.draw(chewMouth, sleep, Math.max(.65 * fall + .4 * squint, squint * .75));

    rig.torso(sleep, breath);
    const close = view === 'head';
    const expansion = Math.max(reveal, gaming, ease(sleep, .02, .43), working, .62 * thinking, .82 * anyPlay);
    rig.tail(sleep, breath, .4 * swing + .4 * jamSway * jamEnv * jamming + .35 * bagPunch * bagging, close ? ease(expansion, .1, .61) : 1);
    rig.backNear(54 * sleep, -20 * sleep, -14 * sleep, sleep, 1 - ease(sleep, .19, .55));
    rig.backFar(-8 * sleep, -3 * sleep, 7 * sleep, sleep);
    const nearPlayX = mix(38, -2, snackPull) * snackTear * snacking + (12 - 8 * bagPunch) * bagGuard * bagging;
    const nearPlayY = (-156 - 14 * snackPull) * snackTear * snacking - (138 + 8 * bagPunch) * bagGuard * bagging - (72 + 36 * jamTapL) * jamEnv * jamming;
    const farPlayX = mix(10, -4, snackEat) * snackHold * snacking + mix(32 - 14 * bagWind, 96, bagPunch) * bagGuard * bagging + mix(76, 114 + liftShake, liftPress) * liftHold * lifting;
    const farPlayY = mix(-124, -172 - 6 * snackChomp, snackEat) * snackHold * snacking + mix(-152 + 8 * bagWind, -196, bagPunch) * bagGuard * bagging + mix(-156, -264 + liftShake * .5, liftPress) * liftHold * lifting - (72 + 36 * jamTapR) * jamEnv * jamming;
    const nearX = -2 * working - 12 * gaming - 20 * sleep + nearPlayX;
    const nearY = -(98 + 13 * Math.max(0, keys)) * working - (31 - 8 * steer) * gaming - 2 * sleep + nearPlayY;
    const farX = (toolAction ? 42 + 4 * wave : 2) * working + 14 * gaming - 54 * sleep + farPlayX;
    const farY = (toolAction ? -108 + 5 * wave : -98 - 13 * Math.max(0, -keys)) * working -
      (31 - 8 * press) * gaming - 6 * sleep + farPlayY;
    rig.frontNear(nearX, nearY, -12 * working + 12 * gaming - 20 * sleep - 16 * snackTear * snacking - 14 * bagGuard * bagging - 12 * jamTapL * jamEnv * jamming, sleep, 1 - ease(thinking, .36, .76));
    rig.frontFar(farX, farY, (toolAction ? 18 : 12) * working - 12 * gaming + 13 * sleep - 16 * snackHold * snacking + mix(-12, 22, bagPunch) * bagGuard * bagging + mix(-10, 6, liftPress) * liftHold * lifting + 12 * jamTapR * jamEnv * jamming, sleep, 1 - Math.max(snacking * snackHold, lifting * liftHold, sipGrip, highfive));
    set(rig.scarf, { transform: `translate(${xy(headX * .28 + 9 * sleep, headY * .25 + 54 * sleep)})
      rotate(${round(tilt * .46 + 11 * sleep)} 200 279) translate(200 279) scale(${xy(1 - .22 * sleep, 1 - .53 * sleep)}) translate(-200 -279)` });
    rig.thinkingPaw(thinking, headX, headY, tilt);
    show(rig.thought.group, ease(thinking, .18, .84));
    rig.thought.draw(thinking ? activityPhase : 0);
    show(rig.laptop, ease(working, .14, .82));
    show(rig.face.glasses, ease(working, .22, .82));
    for (const [name, tool] of Object.entries(rig.tools)) {
      const active = name === action ? working : 0;
      show(tool.group, ease(active, .45, .9));
      set(tool.group, { transform: `translate(${xy(244 + farX * Number(active > 0) + 6, 450 + farY * Number(active > 0) - 6)})
        rotate(${round(15 + 8 * wave * active)}) scale(.98)` });
      tool.draw(active ? activityPhase : 0);
    }
    const gameReveal = ease(gaming, .19, .78);
    show(rig.monitor.group, gameReveal);
    show(rig.gamepad.group, gameReveal);
    set(rig.gamepad.group, { transform: `translate(${xy(201 + 2 * (steer - press) * gaming, 402)})
      rotate(${round(5 * (press - steer) * gaming)}) scale(1.15)` });
    if (gaming || this.#gaming) {
      const elapsed = baseActivity?.gameProgress?.elapsed;
      const roadPhase = Number.isFinite(elapsed) && elapsed >= 0 ? (elapsed % 4800) / 4800 : activityPhase;
      rig.monitor.draw(gaming ? roadPhase : 0, steer * gaming, press * gaming);
      rig.gamepad.draw(steer * gaming, press * gaming);
    }
    this.#gaming = gaming > 0;
    if (rig.snackbar) {
      show(rig.snackbar.group, snacking * snackHold);
      if (snacking) {
        const sx = 244 + farPlayX - 18;
        const sy = 450 + farPlayY - 12;
        set(rig.snackbar.group, { transform: `translate(${xy(sx, sy)}) rotate(${round(-12 - 14 * snackEat)}) scale(.94)` });
        rig.snackbar.draw(activityPhase);
      }
    }
    if (rig.punchingBag) {
      show(rig.punchingBag.group, bagging);
      if (bagging) {
        set(rig.punchingBag.group, { transform: 'translate(364 148) scale(1.04)' });
        rig.punchingBag.draw(activityPhase);
      }
    }
    if (rig.dumbbell) {
      show(rig.dumbbell.group, lifting * liftHold);
      if (lifting) {
        const dx = 244 + farPlayX;
        const dy = 450 + farPlayY - 12;
        set(rig.dumbbell.group, { transform: `translate(${xy(dx, dy)}) rotate(${round(-12 + 12 * liftPress + liftShake * .9)}) scale(.96)` });
        rig.dumbbell.draw(activityPhase);
      }
    }
    show(rig.mug, sipGrip);
    if (sipGrip) set(rig.mug, { transform: `translate(${xy(cupX, cupY)}) rotate(${round(cup.angle)}) scale(.9)` });
    show(rig.palm, highfive);
    const playGrip = Math.max(sipGrip, snacking * snackHold, lifting * liftHold, highfive);
    if (playGrip > .01) {
      const px = highfive ? mix(243, 277 + 12 * five.tap, reach) : sipping ? cupX + 24 : 244 + farPlayX + (snacking ? 4 : 0);
      const py = highfive ? mix(443, 221 - 12 * five.tap, reach) : sipping ? cupY - 17 : 450 + farPlayY + (snacking ? 10 : 0);
      const sx = 258, sy = 336;
      const ex = mix(sx, px, .55) + 22, ey = mix(sy, py, .55) + 12;
      show(rig.playArm, playGrip);
      set(rig.playArmPath, { d: sipping || highfive
        ? `M241 324 Q${xy(ex - 16, ey - 5, px - 9, py + 5)} Q${xy(px, py - 5, px + 11, py - 1)}
          C${xy(ex + 13, ey - 7, 270, 339, 256, 346)} Q245 351 239 341 Q235 333 241 324 Z`
        : `M${xy(sx - 12, sy)} Q${xy(ex - 12, ey)} ${xy(px - 10, py + 4)} L${xy(px + 12, py - 4)} Q${xy(ex + 14, ey - 8)} ${xy(sx + 14, sy - 6)} Z` });
      const angle = highfive ? 162 + 16 * five.tap : sipping ? -16 : snacking ? -24 : -8 + 12 * liftPress;
      set(rig.playPawToes, { transform: `translate(${xy(px, py)}) rotate(${round(angle)}) scale(.72)` });
    } else {
      show(rig.playArm, 0);
    }
    if (rig.musicNotes) {
      show(rig.musicNotes.group, jamming * jamEnv);
      if (jamming) {
        set(rig.musicNotes.group, { transform: 'translate(200 205) scale(.98)' });
        rig.musicNotes.draw(activityPhase);
      }
    }
    set(rig.shadow, { cx: round(200 + 3 * sleep), rx: round(145 + 25 * sleep) });
    show(rig.shadow, .26 * (close ? ease(expansion, .21, .94) : 1));

    const hat = this.anchors.headwear.childElementCount > 0;
    const safety = gain * (17 * Math.abs(swing) + 13 * Math.abs(maneDrag));
    const x = mix(close ? 12 : 7, -49, safety / 40) - 27 * sleep;
    const upperEdge = Math.min(12 - (hat ? 48 : 0), 16 + headY - 2.04 * Math.abs(tilt) - (hat ? 43 : 0)) - 20 * ease(lifting, .04, .22);
    const top = mix(upperEdge, hat ? 119 : 171, ease(sleep, .1, .92));
    const rightEdge = Math.max(393 + safety, mix(393, 511, ease(gaming, .03, .44)), mix(393, 448, ease(bagging, .04, .22)), mix(393, 448, ease(lifting, .04, .22)));
    const bottom = close ? mix(364, 493, expansion) : 493;
    const visibleScene = !swish && scene !== 'preview' && gaming >= .78 ? 'game' : 'none';
    set(this.svg, {
      viewBox: xy(x, top, rightEdge - x, bottom - top),
      role: this.anchors.plaster.childElementCount ? 'group' : 'img',
      'data-idle-scene': visibleScene,
      'data-attention-pose': waiting ? 'wait' : 'none',
      'data-mane-swish-stage': swishStage(phase, gain),
    });
    return visibleScene;
  }

  setMouth(viseme) {
    if (!this.#speaking) return;
    const open = unit(viseme?.open);
    this.#mouth = open ? { open, wide: unit(viseme?.wide), round: unit(viseme?.round) } : still;
    this.#rig.face.muzzle.draw(this.#mouth);
  }

  destroy() {
    this.svg.remove();
  }
}
