import { illustratedProps } from './props.mjs';

const SVG_NS = 'http://www.w3.org/2000/svg';
const ink = '#281820';
const shade = '#ad6383';
const pink = '#eba4ba';
const headPivot = [248, 260];
const forwardFace = { leftX: 205, rightX: 303, eyeY: 190, mouthX: 254, mouthY: 228 };
const workActions = new Set(['thinking', 'typing', 'search', 'edit', 'test']);
const still = { open: 0, wide: 0, round: 0 };
const round = value => Math.round(value * 1000) / 1000;
const unit = value => Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
const mix = (from, to, amount) => round(from + (to - from) * amount);
const edge = width => ({ stroke: ink, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
let instance = 0;

function ease(phase, start, end) {
  const t = unit((phase - start) / (end - start));
  return t * t * (3 - 2 * t);
}

const pulse = (phase, start, attack, hold, release) => ease(phase, start, attack) * (1 - ease(phase, hold, release));

function pathBetween(rest, forward, amount) {
  if (!amount) return rest;
  if (amount === 1) return forward;
  // Both outlines have matching path commands and only the control points move.
  const coordinates = forward.match(/\d+/g).map(Number);
  let index = 0;
  return rest.replace(/\d+/g, value => mix(Number(value), coordinates[index++], amount));
}

function set(element, attributes) {
  for (const [key, value] of Object.entries(attributes)) {
    const next = String(typeof value === 'number' ? round(value) : value);
    if (element.getAttribute(key) !== next) element.setAttribute(key, next);
  }
  return element;
}

function add(parent, name, attributes = {}) {
  const element = parent.ownerDocument.createElementNS(SVG_NS, name);
  parent.appendChild(set(element, attributes));
  return element;
}

const path = (parent, d, fill, attributes = {}) => add(parent, 'path', { d, fill, ...attributes });
const group = (parent, part, attributes = {}) => add(parent, 'g', { 'data-part': part, ...attributes });

function show(element, amount) {
  set(element, { opacity: amount, visibility: amount > 0 ? 'visible' : 'hidden' });
}

function paintSkin(defs, prefix) {
  const skin = add(defs, 'linearGradient', { id: prefix + 'skin', gradientUnits: 'userSpaceOnUse', x1: 134, y1: 91, x2: 276, y2: 368 });
  for (const [offset, color] of [[0, '#f2b1bf'], [.61, pink], [1, '#e99fb7']]) add(skin, 'stop', { offset, 'stop-color': color });
  return `url(#${prefix}skin)`;
}

function makeSucker(parent, [cx, cy, rx, ry, angle]) {
  const part = group(parent, 'sucker');
  add(part, 'ellipse', { rx, ry, fill: '#ffe0c5' });
  add(part, 'ellipse', { rx: rx * .42, ry: ry * .36, fill: '#eea394' });
  set(part, { transform: `translate(${cx} ${cy}) rotate(${angle})` });
  return part;
}

function fixedArm(parent, name, skin, shape, underside, suckers = []) {
  const arm = group(parent, 'arm-' + name);
  path(arm, shape, skin);
  path(arm, underside, shade);
  path(arm, shape, 'none', edge(5.5));
  for (const sucker of suckers) makeSucker(arm, sucker);
}

const frontRest = [
  [203, 304], [215, 287], [243, 277], [263, 286], [285, 291], [299, 306], [297, 324],
  [298, 339], [286, 350], [270, 345], [259, 344], [258, 360], [245, 369],
  [228, 384], [178, 390], [175, 368], [171, 349], [193, 330], [199, 313],
];

const frontBeat = [
  [211, 305], [213, 319], [207, 330], [200, 339], [198, 348], [205, 351], [212, 351],
  [230, 350], [240, 365], [231, 374], [222, 387], [196, 385], [184, 377],
  [171, 369], [170, 351], [175, 338], [181, 321], [195, 307], [205, 306],
];

const frontAttention = [
  [203, 304], [227, 279], [291, 288], [326, 253], [346, 229], [351, 194], [368, 168],
  [379, 149], [399, 152], [407, 170], [417, 197], [388, 233], [379, 253],
  [366, 283], [345, 313], [303, 332], [262, 348], [224, 336], [199, 323],
];
const attentionTip = [387, 173];

const frontShade = 'M175 361 C187 374 207 376 223 365 C239 353 234 339 255 326 C263 320 271 323 279 330 Q290 337 296 329 C294 344 283 349 271 346 C258 345 259 359 245 369 C223 388 165 385 175 361 Z';

const outerRest = [
  [350, 248], [364, 256], [383, 269], [394, 248], [402, 231], [400, 211], [419, 207],
  [440, 199], [462, 207], [469, 227], [478, 246], [462, 255], [452, 250],
  [446, 261], [451, 269], [448, 280], [445, 295], [426, 310], [406, 307],
];

const earLift = [
  [350, 248], [361, 244], [368, 233], [377, 223], [391, 210], [421, 190], [418, 173],
  [417, 160], [397, 161], [395, 146], [393, 135], [403, 127], [414, 128],
  [435, 129], [451, 146], [450, 168], [446, 225], [398, 237], [394, 289],
];

function curve(points) {
  const [start, ...controls] = points;
  let d = `M${start.join(' ')}`;
  for (let i = 0; i < controls.length; i += 3) d += ` C${controls.slice(i, i + 3).map(p => p.join(' ')).join(' ')}`;
  return d;
}

// Skin and suckers follow the same contour. The cap can flatten on contact and
// uncurl a little at a time as the suckers release from the floor.
function reachContour([x, y], [tx, ty, curl = 0, press = 0, tipRadius = 10], width, side) {
  const dx = tx - x, dy = ty - y;
  const length = Math.hypot(dx, dy) || 1;
  const ux = dx / length, uy = dy / length;
  const point = (t, across, forward = 0) => [
    round(x + dx * t - uy * side * across + ux * forward),
    round(y + dy * t + ux * side * across + uy * forward),
  ];
  const tip = tipRadius + press * 2.8;
  return [
    point(0, -width), point(.13, -width - curl), point(.27, -width - curl), point(.42, -width * .69 - curl),
    point(.63, -width * .58 - curl), point(.79, -tip - curl * .4), point(1, -tip),
    point(1, -tip, tip), point(1, tip, tip), point(1, tip),
    point(.86, tip), point(.69, width * .44 - curl), point(.57, width * .58 - curl),
    point(.41, width * .8 - curl), point(.27, width * .92 - curl), point(.12, width),
    point(.04, width), point(-.09, width * .84), point(-.14, width * .7),
  ];
}

function makeArm(parent, defs, prefix, name, skin, rest, root, side, pads) {
  const arm = group(parent, 'arm-' + name);
  const clip = add(add(defs, 'clipPath', { id: prefix + name + '-arm' }), 'path');
  const fill = path(arm, '', skin);
  const underside = add(arm, 'g', { 'clip-path': `url(#${prefix}${name}-arm)` });
  const under = path(underside, '', shade);
  const restUnder = rest === frontRest ? path(underside, frontShade, shade) : null;
  const outline = path(arm, '', 'none', edge(5.6));
  const suckers = pads.map(pad => makeSucker(arm, pad));
  const pigment = pads.map(() => add(underside, 'ellipse', { rx: 11, ry: 4.2, fill: '#a8537b', 'data-part': 'chromatophore' }));
  const attentionPads = restUnder && group(underside, 'attention-pads');
  if (attentionPads) {
    path(attentionPads, 'M-12 -7 C-5 -18 9 -15 14 -5 C24 12 7 28 -4 45 C-16 65 -29 74 -29 63 C-23 45 -14 33 -12 23 C-10 11 -18 3 -12 -7 Z', shade);
    for (const pad of [[0, 0, 8.5, 7.5, 13], [-1, 21, 7.7, 6.7, 20], [-13, 40, 6.9, 5.7, 28], [-22, 56, 5.3, 4.4, 33]]) {
      makeSucker(attentionPads, pad);
    }
  }
  return ({ target, amount = 0, lift = 0, wave = 0, contact = 0, peel = 0, tap = 0, tapped = false, attention = null, cover = 0 } = {}) => {
    show(arm, 1 - cover);
    let next = rest;
    if (tapped) next = frontBeat.map(([x, y], i) => [x, y - (1 - tap) * Math.max(0, 19 - Math.abs(9 - i) * 2.85)]);
    else if (attention !== null) {
      const [tipX, tipY] = attentionTip;
      next = frontAttention.map(([x, y], i) => {
        const push = attention * Math.max(0, 1 - Math.abs(8 - i) / 8);
        return [x + push * (7 + .25 * (x - tipX)), y + push * (-9 + .18 * (y - tipY))];
      });
    } else if (target && amount) {
      next = reachContour(root, target, target[5] ?? (name === 'front' ? 23 : 21), side);
      if (peel) {
        // Curl the tip first. The inner bend holds at floor level until its pad releases.
        const curl = ease(peel, .08, .42);
        next = next.map(([x, y], i) => {
          const tipCurl = curl * Math.max(0, 1 - Math.abs(7.5 - i) / 4);
          return [x - 6 * tipCurl, y - 11 * tipCurl];
        });
      }
    }
    const weight = next === rest ? 0 : amount;
    const raised = attention !== null ? weight : 0;
    if (attentionPads) {
      show(attentionPads, ease(raised, .62, .96));
      const [tipX, tipY] = attentionTip;
      const push = (attention ?? 0) * raised;
      set(attentionPads, { transform: `translate(${mix(281, tipX, raised) + 7 * push} ${mix(332, tipY, raised) - 9 * push}) scale(${mix(.5, 1, raised) + .25 * push} ${mix(.5, 1, raised) + .18 * push})` });
    }
    const points = rest.map(([x, y], i) => [mix(mix(x, next[i][0], weight), earLift[i][0], lift), mix(mix(y, next[i][1], weight), earLift[i][1], lift)]);
    const outlineD = curve(points);
    set(fill, { d: outlineD + ' Z' });
    set(clip, { d: outlineD + ' Z' });
    set(outline, { d: outlineD });
    const undersideEdge = points.slice(9);
    const inset = undersideEdge.map(([x, y], i) => {
      const opposite = points[[6, 5, 5, 4, 3, 3, 2, 1, 0, 0][i]];
      return [mix(x, opposite[0], .27), mix(y, opposite[1], .27)];
    }).reverse();
    set(under, { d: curve(undersideEdge) + ` L${inset[0].join(' ')}` + curve(inset).slice(curve([inset[0]]).length) + ' Z' });
    show(under, restUnder ? ease(weight, .03, .4) : 1);
    if (restUnder) show(restUnder, 1 - ease(weight, .03, .4));
    pads.forEach(([cx, cy, rx, ry, angle, knot, liftX, liftY], index) => {
      const neutral = rest[knot], current = points[knot];
      const release = ease(peel, .08 + index * .26, .37 + index * .25);
      const opposite = points[knot - 3];
      const padX = mix(mix(cx + current[0] - neutral[0], mix(current[0], opposite[0], .27), weight), liftX, lift);
      const padY = mix(mix(cy + current[1] - neutral[1], mix(current[1], opposite[1], .27), weight) - release * 8, liftY, lift);
      const pressure = contact * (1 - release);
      const squash = 1 - .27 * pressure;
      const scale = target?.[4] ? mix(1, .71, weight) : 1;
      set(suckers[index], { transform: `translate(${round(padX)} ${round(padY)}) rotate(${mix(angle, -7, weight)}) scale(${round((1 + .14 * pressure) * scale)} ${round(squash * scale)})` });
      show(suckers[index], (1 - ease(lift, .55, .91)) * (1 - ease(raised, .18, .64)));
      set(pigment[index], { cx: padX - 7, cy: padY - ry - 4 });
      show(pigment[index], .76 * Math.max(0, 1 - Math.abs(wave - .27 - index * .3) * 3.8) * ease(wave, 0, .18));
    });
  };
}

function makeBody(figure, defs, prefix, skin) {
  fixedArm(figure, 'rear-left-inner', '#ba7791', 'M125 291 C141 282 162 290 189 319 Q222 360 174 363 C145 361 113 345 116 315 Z',
    'M126 332 Q145 353 181 354 L174 363 Q118 361 116 332 Z');
  fixedArm(figure, 'rear-right-inner', '#ba7791', 'M234 318 Q272 293 315 314 Q360 340 350 354 C337 374 297 358 261 355 Q228 351 234 318 Z',
    'M237 335 Q304 359 347 345 L350 354 Q333 370 261 356 Z');
  fixedArm(figure, 'rear-left', skin, 'M164 258 C144 279 126 287 112 277 C87 255 62 263 49 274 C24 294 29 318 42 326 C54 332 66 325 73 318 C82 312 89 311 101 317 C124 330 158 309 179 278 Z',
    'M32 307 C43 319 51 324 58 314 C66 299 77 295 88 300 C109 306 132 305 154 288 L179 278 C158 310 124 330 101 317 C90 312 81 313 73 318 C55 336 33 332 32 307 Z',
    [[66, 315, 8.5, 6, -45], [83, 311, 7.5, 5.5, -12]]);
  const outer = makeArm(figure, defs, prefix, 'outer-right', skin, outerRest, [362, 272], 1, [
    [442, 248, 7, 9.5, 19, 12, 405, 151], [439, 278, 8, 12, 14, 15, 409, 166],
  ]);

  // The mantle and these three planted arms share a continuous outer contour.
  const body = group(figure, 'body');
  const silhouette = 'M133 174 C138 140 151 115 205 92 C257 72 310 84 346 111 C367 128 375 146 378 173 C384 209 371 243 355 261 C346 271 369 285 390 287 C427 289 448 306 454 331 C462 350 451 366 430 367 C408 368 403 360 392 353 C378 355 365 350 356 341 C361 350 365 362 360 370 C351 382 315 381 298 372 C280 362 271 349 266 334 L202 329 C193 341 172 349 157 353 C138 353 136 372 112 373 C87 375 75 366 74 351 C68 332 85 310 105 302 C120 295 136 295 153 291 C164 287 171 281 175 277 C153 267 140 253 133 232 C124 207 128 189 133 174 Z';
  const mantle = [
    [silhouette, skin, { ...edge(5.9), 'data-part': 'mantle-outline' }],
    ['M140 236 C150 242 151 261 175 268 Q189 278 186 280 Q180 284 175 277 C153 266 144 255 140 236 Z', shade, { opacity: .8 }],
    ['M363 244 Q346 267 354 274 Q363 281 385 287 Q358 284 351 275 Q348 269 351 261 Z', '#b76d89'],
  ].map(([d, fill, attrs]) => [path(body, d, fill, attrs), d]);
  path(body, 'M78 342 C79 361 102 370 117 357 C131 335 143 330 162 331 Q191 331 203 304 C199 327 181 345 158 350 C137 349 137 370 112 370 C92 372 78 365 78 342 Z', shade);
  path(body, 'M272 332 C292 350 291 371 326 371 C345 371 352 369 358 362 Q362 374 347 376 Q308 383 289 362 Q275 350 272 332 Z', '#bd7191');
  path(body, 'M329 305 C341 327 361 329 382 329 C411 325 423 339 429 355 Q437 361 452 348 C451 361 444 365 429 365 C410 365 405 360 391 352 C359 358 339 340 329 305 Z', shade);
  path(body, 'M203 306 C202 325 189 341 169 348 Q195 330 203 306 Z M329 304 C338 331 348 335 358 347 Q331 335 329 304 Z', ink);
  const shine = 'M179 119 C190 105 212 99 223 104 C234 111 219 123 206 128 C194 135 173 134 179 119 Z';
  mantle.push([path(body, shine, '#ffc2b3', { opacity: .65 }), shine]);
  for (const [name, pads] of [
    ['front-left', [[130, 356, 12.5, 9, -34], [157, 344, 10.5, 7.5, -13]]],
    ['front-right-inner', []],
    ['front-right', [[388, 343, 12, 8.5, 9], [410, 357, 10, 7.5, 28]]],
  ]) {
    const arm = group(body, 'arm-' + name);
    for (const pad of pads) makeSucker(arm, pad);
  }
  return {
    drawArm: outer,
    drawMantle(dx, dy, tilt, sx, sy) {
      const [px, py] = headPivot;
      const radians = tilt * Math.PI / 180;
      const cos = Math.cos(radians), sin = Math.sin(radians);
      for (const [layer, d] of mantle) {
        set(layer, { d: d.replace(/(\d+) (\d+)/g, (pair, xText, yText) => {
          const x = Number(xText), y = Number(yText);
          if (y >= 294) return pair;
          // Blend the upper transform into the original contour at the arm roots.
          const amount = 1 - ease(y, 235, 294);
          const tx = (x - px) * sx, ty = (y - py) * sy;
          return `${mix(x, px + dx + tx * cos - ty * sin, amount)} ${mix(y, py + dy + tx * sin + ty * cos, amount)}`;
        }) });
      }
    },
  };
}

function makeCup(parent, name) {
  const cup = group(parent, name);
  path(cup, 'M-15-51 C4-62 32-56 46-32 C64-4 60 41 36 56 C23 64 1 61-16 52 C-46 34-46-34-15-51 Z', '#4b4547', edge(5.7));
  path(cup, 'M2-51 C19-55 42-38 49-18 C56 1 54 18 42 17 C26 16 28-8 17-28 Q11-40 2-51 Z', '#615b59');
  path(cup, 'M-13-56 C8-57 26-35 31-4 C36 26 23 54 7 59 C-18 66-44 53-51 26 C-59 0-51-28-39-43 Q-28-55-13-56 Z', '#a8a791', edge(5.2));
  path(cup, 'M-36-38 C-18-51 3-37 12-10 C22 15 14 43 2 50 C-17 63-41 48-47 23 Q-56-14-36-38 Z', '#92927e');
  path(cup, 'M-37-39 C-19-52 3-37 12-10 C22 15 14 43 2 50 Q-9 57-21 56', 'none', { ...edge(3.8), stroke: '#4d4e40' });
  path(cup, 'M31 2 Q33 12 28 25 Q22 28 16 26 Q20 10 14-4 Q24 3 31 2 Z', '#bdbaa1', { opacity: .46 });
  return cup;
}

function makeHeadphones(back, defs, prefix) {
  const band = group(back, 'headphone-band');
  const bandShapes = [
    ['M99 143 C115 79 174 44 230 44 C292 39 337 69 356 112 L335 120 C315 77 275 59 232 63 C187 64 139 93 131 149 Z',
      'M102 153 C116 84 177 43 254 43 C331 43 392 84 406 153 L381 156 C366 98 317 64 254 64 C191 64 142 98 127 156 Z', '#605b57', edge(5.8)],
    ['M104 137 Q109 121 120 106 Q141 100 146 112 Q135 128 131 145 Z',
      'M106 145 Q110 128 120 113 Q134 108 146 118 Q132 136 127 155 Z', '#aba991', edge(3.8)],
    ['M309 89 Q324 88 329 79 Q346 91 356 112 L335 120 Q325 102 309 89 Z',
      'M362 118 Q374 108 388 113 Q398 128 402 145 L381 155 Q376 136 362 118 Z', '#a4a28a', edge(3.8)],
    ['M327 94 Q338 102 343 114 L339 115 Q332 102 322 98 Z',
      'M386 122 Q394 132 397 144 L392 145 Q387 132 381 126 Z', '#c4bfa5'],
  ].map(([rest, forward, fill, attributes]) => ({ node: path(band, rest, fill, attributes), rest, forward }));
  const farMask = add(add(defs, 'clipPath', { id: prefix + 'far-cup' }), 'path');
  return figure => {
    const farLayer = add(figure, 'g', { 'clip-path': `url(#${prefix}far-cup)` });
    const far = makeCup(farLayer, 'far-earcup');
    const near = makeCup(figure, 'near-earcup');
    const grip = group(figure, 'earcup-grip');
    path(grip, 'M436 165 C438 149 431 134 419 130 C407 125 397 130 396 138 C393 147 401 152 409 151 C418 150 422 159 421 170 Z', pink);
    path(grip, 'M436 165 C438 149 431 134 419 130 C407 125 397 130 396 138 C393 147 401 152 409 151 C418 150 422 159 421 170', 'none', edge(5.2));
    makeSucker(grip, [412, 153, 5.3, 7.3, -18]);
    makeSucker(grip, [420, 163, 5.4, 7.8, 24]);
    return (lift, forward) => {
      for (const shape of bandShapes) set(shape.node, { d: pathBetween(shape.rest, shape.forward, forward) });
      show(grip, ease(lift, .67, .97));
      set(near, { transform: `translate(${mix(120, 116, forward)} ${mix(195, 188, forward)}) rotate(4)` });
      const farCup = [mix(mix(362, 383, lift), 392, forward), mix(mix(161, 130, lift), 188, forward)];
      const farScale = forward ? `${mix(-.73, -1, forward)} ${mix(.91, 1, forward)}` : '-.73 .91';
      set(far, { transform: `translate(${farCup.join(' ')}) rotate(${mix(mix(-19, -36, lift), -4, forward)}) scale(${farScale})` });
      const maskX = (rest, raised) => mix(mix(rest, raised, lift), 315, forward);
      set(farMask, { d: `M${maskX(334, 309)} 62 V106 C${maskX(360, 312)} 123 ${maskX(372, 316)} 142 ${maskX(377, 321)} 170 Q${maskX(383, 320)} 198 ${maskX(369, 329)} 222 L462 251 V62 Z` });
    };
  };
}

function makeEye(face, prefix, name, x, y, angle, scale, forwardX) {
  const eye = group(face, name);
  const clip = add(add(eye, 'defs'), 'clipPath', { id: prefix + name });
  const aperture = path(clip, '', '#fff');
  const white = path(eye, '', '#fff3de', { ...edge(2.4), 'data-part': 'eye-opening' });
  const pupilLayer = add(eye, 'g', { 'clip-path': `url(#${prefix}${name})` });
  const pupil = group(pupilLayer, 'eye-glint');
  const iris = add(pupil, 'ellipse', { rx: 8.3, ry: 10.8, transform: 'rotate(-12)', fill: ink });
  add(pupil, 'ellipse', { cx: -2.4, cy: -4.4, rx: 2.6, ry: 2.9, fill: '#fff3de' });
  add(pupil, 'circle', { cx: 3.1, cy: 3.5, r: 1.5, fill: '#e8b3bf' });
  const lid = path(eye, '', 'none', edge(7.5));
  return (blink, focus, gazeX, gazeY, sleep, forward) => {
    set(eye, { transform: `translate(${mix(x, forwardX, forward)} ${mix(y, forwardFace.eyeY, forward)}) rotate(${mix(angle, 0, forward)}) scale(${mix(scale, 1, forward)})` });
    const opening = ease(focus + (1 - focus) * forward, .12, .78) * (1 - blink);
    const left = mix(mix(7, 5, blink), 5, forward), right = mix(mix(4, 5, blink), 5, forward);
    const upperLeft = mix(mix(-20, 4, blink), mix(-24, -23, forward), opening);
    const upperRight = mix(mix(-28, 1, blink), mix(-27, -23, forward), opening);
    const upper = `M-23 ${left} C-21 ${upperLeft} 8 ${upperRight} 22 ${right}`;
    const shape = `${upper} C8 ${mix(upperRight, 16, opening)} -21 ${mix(upperLeft, 15, opening)} -23 ${left} Z`;
    set(aperture, { d: shape });
    set(white, { d: shape });
    // Reveal the lid opening before the pupil so a closing eye never leaves a stray dark mark.
    show(white, ease(opening, .12, .42));
    show(pupil, ease(opening, .43, .71));
    set(lid, { d: sleep ? `M-22 3 Q0 ${mix(8, 18, sleep)} 22 3` : `${upper} Q24 ${left} 24 ${mix(8, 5, blink)}`,
      'stroke-width': mix(7.5, 5.2, Math.max(blink, opening)) });
    set(pupil, { transform: `translate(${mix(1 + .68 * gazeX, 0, forward)} ${mix(-2 + .75 * gazeY, 0, forward)})` });
    set(iris, { rx: mix(8.3, 10.8, forward), ry: mix(10.8, 12.1, forward) });
  };
}

function makeFace(figure, prefix) {
  const face = group(figure, 'face');
  const near = makeEye(face, prefix, 'near-eye', 233, 201, -10, 1.02, forwardFace.leftX);
  const far = makeEye(face, prefix, 'far-eye', 338, 176, -6, .77, forwardFace.rightX);
  const restBlush = 'M198 236 L206 227 M212 236 L220 227 M351 206 L357 197 M362 203 L367 195';
  const forwardBlush = 'M183 227 L190 220 M195 227 L202 220 M306 227 L313 220 M318 227 L325 220';
  const blush = path(face, restBlush, 'none',
    { ...edge(5), stroke: '#d4798a', opacity: .74, 'data-part': 'blush' });
  const quiet = path(face, '', 'none', { ...edge(3.75), 'data-part': 'quiet-mouth' });
  const grin = group(face, 'grin-mouth');
  path(grin, 'M278 209 Q295 213 312 202 C312 219 306 232 296 232 Q284 231 278 209 Z', '#783b48', edge(3.75));
  path(grin, 'M281 211 Q297 214 309 206 L308 213 Q297 220 284 216 Z', '#fff3de');
  path(grin, 'M287 224 Q295 221 305 224 Q301 231 296 230 Q291 230 287 224 Z', '#f99b8c');
  const speech = group(face, 'speech-mouth');
  const shape = path(speech, '', '#713748', edge(4.5));
  const tongue = path(speech, '', '#f89788');
  return {
    drawEyes(blink, nearLook, farLook, gazeX, gazeY, sleep, forward) {
      near(blink, nearLook, gazeX, gazeY, sleep, forward);
      far(blink, farLook, gazeX, gazeY, sleep, forward);
      set(blush, { d: pathBetween(restBlush, forwardBlush, forward), opacity: .74 - .3 * sleep });
    },
    drawMouth({ open, wide, round: vowel }, grinWeight, sleep, forward = 0) {
      const speechWeight = sleep < .85 ? ease(open, .06, .16) : 0;
      show(speech, speechWeight);
      show(grin, grinWeight);
      show(quiet, sleep > .68 ? .8 : 1 - Math.max(speechWeight, grinWeight));
      const mouthShift = `translate(${mix(0, forwardFace.mouthX - 295, forward)} ${mix(0, forwardFace.mouthY - 219, forward)})`;
      const smile = pathBetween('M286 212 Q295 219 304 208', 'M281 211 Q295 226 309 211', forward);
      set(quiet, { transform: mouthShift, d: sleep > .68 ? 'M287 217 Q295 219 301 215' : smile });
      if (!speechWeight) return;
      const w = mix(10, 23 + 5 * wide - 8 * vowel, open);
      const h = mix(4, 38 + 5 * vowel, open);
      const y = 215 + h;
      set(shape, { d: `M${round(295 - w)} 215 Q295 ${round(216 - 11 * vowel * open)} ${round(295 + w)} 211 Q${round(296 + w * .84)} ${round(y - 2)} 299 ${round(y)} Q${round(293 - w * .55)} ${round(y + 1)} ${round(295 - w)} 215 Z` });
      set(tongue, { d: `M${round(298 - w * .52)} ${round(y - h * .31)} Q299 ${round(y - h * .54)} ${round(298 + w * .46)} ${round(y - h * .27)} Q299 ${round(y - 1)} ${round(298 - w * .52)} ${round(y - h * .31)} Z` });
    },
  };
}

function makeProps(distant, figure, head, defs, prefix, skin) {
  const stage = group(figure, 'activity-props', { 'aria-hidden': 'true', 'pointer-events': 'none' });
  const monitor = illustratedProps.monitor(distant, defs, prefix);
  const finishFlag = group(monitor.group, 'game-finish', { transform: 'translate(506 255) rotate(4.5)' });
  path(finishFlag, 'M0 25 V0', 'none', { ...edge(2.6), stroke: '#fff3de' });
  path(finishFlag, 'M0 0 H27 V18 H0 Z', '#fff3de', edge(1.7));
  path(finishFlag, 'M0 0 H9 V9 H0 Z M18 0 H27 V9 H18 Z M9 9 H18 V18 H9 Z', ink);
  const gamepad = illustratedProps.gamepad(stage);
  const phone = illustratedProps.phone(stage, defs, prefix);
  const support = makeSupport(figure, skin);
  const laptop = illustratedProps.laptop(figure);
  const glasses = illustratedProps.glasses(head, forwardFace.leftX, forwardFace.eyeY, forwardFace.rightX, forwardFace.eyeY, 29);
  const [temples, bridge, ...rims] = glasses.children;
  set(temples, { 'stroke-width': 5.2 });
  set(bridge, { 'stroke-width': 6.1 });
  for (const rim of rims) set(rim, { 'stroke-width': 6.6 });
  const thought = illustratedProps.thought(stage);
  const mug = illustratedProps.mug(stage);
  const snackbar = illustratedProps.snackbar ? illustratedProps.snackbar(stage) : null;
  const punchingBag = illustratedProps.punchingBag ? illustratedProps.punchingBag(stage) : null;
  const dumbbell = illustratedProps.dumbbell ? illustratedProps.dumbbell(stage) : null;
  const musicNotes = illustratedProps.musicNotes ? illustratedProps.musicNotes(stage) : null;
  const tools = Object.fromEntries(['search', 'edit', 'test'].map(action => [action, illustratedProps.tool(stage, action)]));
  const toy = group(stage, 'activity-toy');
  add(toy, 'circle', { r: 12, fill: '#aabc80', ...edge(3) });
  path(toy, 'M-9-6 Q4-10 8 7 M-10 2 Q2-4 5 10', 'none', { ...edge(2.4), stroke: '#dde1a9' });
  const mark = path(stage, '', 'none', { ...edge(3.5), 'data-part': 'tap-contact' });
  set(monitor.group, { transform: 'translate(54 55) scale(.91 .8)' });
  set(gamepad.group, { transform: 'translate(355 355) scale(.95)' });
  set(phone.group, { transform: 'translate(45 -69) rotate(-17 388 380)' });
  set(laptop, { transform: 'translate(151 96) scale(.93 .68)', 'aria-hidden': 'true', 'pointer-events': 'none' });
  set(thought.group, { transform: 'translate(56 22)' });

  return (action, phase, gain, pose, finish, reveal) => {
    const gaming = action === 'game';
    const scrolling = action === 'phone';
    const working = action === 'typing' || action === 'search' || action === 'edit' || action === 'test';
    const thinking = action === 'thinking';
    const watching = action === 'watch';
    const batting = action === 'bat';
    show(monitor.group, gaming || watching ? reveal : 0);
    show(finishFlag, finish);
    show(gamepad.group, gaming ? reveal : 0);
    show(phone.group, scrolling ? reveal : 0);
    show(laptop, working ? reveal : 0);
    show(glasses, action === 'typing' ? reveal : 0);
    show(thought.group, thinking ? reveal : 0);
    show(mug, action === 'sip' ? reveal : 0);
    if (snackbar) {
      show(snackbar.group, action === 'snack' ? gain * (pose.snackHold ?? 0) : 0);
      if (action === 'snack' && pose.bar) {
        set(snackbar.group, { transform: `translate(${pose.bar.join(' ')}) rotate(${round(-12 - 14 * (pose.snackEat ?? 0))}) scale(.94)` });
        snackbar.draw(phase);
      }
    }
    if (punchingBag) {
      show(punchingBag.group, action === 'bag' ? gain : 0);
      if (action === 'bag') {
        set(punchingBag.group, { transform: 'translate(476 112) scale(1.04)' });
        punchingBag.draw(phase);
      }
    }
    if (dumbbell) {
      show(dumbbell.group, action === 'lift' ? gain * (pose.liftHold ?? 0) : 0);
      if (action === 'lift' && pose.outer) {
        set(dumbbell.group, { transform: `translate(${round(pose.outer[0])} ${round(pose.outer[1] - 10)}) rotate(${round(-12 + 12 * (pose.liftPress ?? 0) + (pose.liftShake ?? 0) * .9)}) scale(.96)` });
        dumbbell.draw(phase);
      }
    }
    if (musicNotes) {
      show(musicNotes.group, action === 'jam' ? gain * (pose.jamEnv ?? 0) : 0);
      if (action === 'jam') {
        set(musicNotes.group, { transform: 'translate(260 165) scale(.96)' });
        musicNotes.draw(phase);
      }
    }
    show(toy, batting ? reveal : 0);
    show(mark, pose.tapMark * gain);
    support(action, gain, pose.outer ?? undefined);
    if (gaming || watching) monitor.draw(phase, pose.leftPress, pose.rightPress);
    if (gaming) gamepad.draw(pose.leftPress, pose.rightPress);
    if (scrolling) phone.draw(-12 * pose.scroll);
    if (thinking) thought.draw(phase);
    if (action === 'sip') set(mug, { transform: `translate(${pose.cup.join(' ')}) rotate(${round(pose.cupAngle ?? 0)}) scale(.97)` });
    if (batting) set(toy, { transform: `translate(${pose.toy.join(' ')}) rotate(${round(pose.toy[0] - 398)})` });
    if (pose.tapMark) {
      const [tipX, tipY] = attentionTip;
      set(mark, action === 'beat' ? { d: 'M-15 3 Q-19 1-23-4 M12 2 Q17 1 22-4', stroke: '#849455', transform: 'translate(230 383)' } :
        { d: 'M-26 -21 L-31 -28 M25 -17 L32 -23 M34 -3 L42 -4', stroke: '#9f5670',
          transform: `translate(${tipX + 7 * pose.attention} ${tipY - 9 * pose.attention})` });
    }
    for (const [name, { group: tool, draw }] of Object.entries(tools)) {
      show(tool, action === name ? reveal : 0);
      if (action !== name) continue;
      const [x, y] = pose.outer;
      set(tool, { transform: `translate(${x} ${y}) rotate(${round(16 + 6 * Math.sin(phase * 2 * Math.PI))})` });
      draw(phase);
    }
  };
}

function makeSupport(figure, skin) {
  const support = group(figure, 'working-arm');
  const fill = path(support, '', skin);
  const outline = path(support, '', 'none', edge(4.5));
  const pad = makeSucker(support, [0, 0, 5.5, 3.9, 0]);
  return (action, amount, [x, y, , press] = []) => {
    const reveal = ['game', 'phone', 'typing', 'thinking'].includes(action) ? ease(amount, .25, .75) : 0;
    show(support, reveal);
    if (!reveal) return;
    const thinking = action === 'thinking';
    const typing = action === 'typing';
    const rootX = thinking ? 355 : 438;
    const rootY = thinking ? 245 : 349;
    const r = 9 + 2 * press;
    // At the keyboard this arm approaches from behind the lid, with a round cap on the keys.
    const d = typing ? `M413 312 C399 300 ${x + 20} ${y + 12} ${x + 2} ${y + 9}
      C${x - 10} ${y + 9} ${x - r - 3} ${y + 1} ${x - r} ${y - 7}
      C${x - 6} ${y - 18} 398 272 417 302` :
      `M${rootX} ${rootY + 9} C${rootX - 18} ${rootY + 5} ${x + 24} ${y + 13} ${x + 3} ${y + 8}
      C${x - r} ${y + 10} ${x - r - 3} ${y - 2} ${x - 3} ${y - 7}
      C${x + 13} ${y - 14} ${rootX - 9} ${rootY - 5} ${rootX + 5} ${rootY - 5}`;
    set(fill, { d: d + ' Z' });
    set(outline, { d });
    set(pad, { transform: `translate(${x} ${y + 2}) rotate(-28)` });
  };
}

function makeBeatSweep(svg) {
  const layer = group(svg, 'beat-sweep-effects', { 'aria-hidden': 'true', 'pointer-events': 'none' });
  const low = group(layer, 'beat-sweep-low-ripple');
  path(low, 'M-55 -62 Q-9 -39 31 -38 Q62 -41 75 -54 M-29 -52 Q9 -33 57 -39',
    'none', { ...edge(4.6), stroke: '#c685ad', opacity: .8 });
  path(low, 'M-28 1 C-15 -13 14 -16 29 -7 C51 6 21 15 -2 14 C-16 13 -25 8 -28 1 Z M-18 2 Q-5 -4 9 -3 Q35 2 14 7',
    'none', { ...edge(3.2), stroke: '#93a7c3' });
  add(low, 'ellipse', { cx: 43, cy: -10, rx: 5, ry: 2.8, fill: '#92abc5' });

  const high = group(layer, 'beat-sweep-high-ripple');
  path(high, 'M-34 -40 Q6 -48 36 -20 Q60 1 43 41 M-19 -47 Q24 -49 48 -22',
    'none', { ...edge(4.5), stroke: '#bc83ae' });
  path(high, 'M45 10 Q63 23 54 46 M2 -46 L9 -57 M20 -45 L30 -52',
    'none', { ...edge(3), stroke: '#91a5c1' });
  add(high, 'ellipse', { cx: 43, cy: -40, rx: 4.5, ry: 3, fill: '#d99cac', transform: 'rotate(21 43 -40)' });

  return (phase, gain, motion) => {
    const first = gain * pulse(phase, .22, .335, .4, .535);
    const second = gain * pulse(phase, .54, .665, .72, .89);
    show(low, first);
    show(high, second);
    if (first) {
      const progress = ease(phase, .22, .535);
      set(low, { transform: `translate(${mix(352, 427, progress)} ${mix(340, 365, progress)}) scale(${mix(.68, 1.08, progress)})` });
    }
    if (second) {
      const scale = mix(.72, 1.1, motion.secondSwing);
      set(high, { transform: `translate(${mix(400, 466, motion.secondSwing)} ${mix(172, 201, motion.secondSwing)}) scale(${scale})` });
    }
  };
}

function activityPose(action, phase, gain, keepsake) {
  const pose = { lift: 0, contact: 0, peel: 0, ripple: 0, tapMark: 0, nearLook: 0, farLook: 0, gazeX: 0, gazeY: 0, tilt: 0, nod: 0, lean: 0,
    front: null, frontWeight: gain, outer: null, beatTap: 0, attention: null, leftPress: 0, rightPress: 0, scroll: 0 };
  switch (action) {
    case 'beatSweep': {
      const firstWind = pulse(phase, 0, .185, .24, .38);
      const firstSwing = ease(phase, .21, .415);
      const secondWind = pulse(phase, .38, .52, .57, .69);
      const secondSwing = ease(phase, .535, .74);
      const firstArc = pulse(phase, .045, .18, .42, .61);
      const secondArc = pulse(phase, .43, .535, .75, .97);
      pose.sweepRoom = pulse(phase, 0, .18, .855, 1);
      pose.secondSwing = secondSwing;
      pose.frontWeight *= firstArc;
      pose.front = [mix(286, 453, firstSwing), mix(286, 351, firstSwing) - 25 * Math.sin(Math.PI * firstSwing), mix(-23, 24, firstSwing), 0, 9.5];
      pose.outer = [mix(405, 475, secondSwing), mix(169, 222, secondSwing) - 23 * Math.sin(Math.PI * secondSwing), mix(-10, 18, secondSwing), 0, 15, 29];
      pose.outerWeight = secondArc * gain;
      pose.ripple = firstSwing * firstArc * gain;
      pose.lean = .41 * firstArc + .15 * secondArc;
      pose.nod = 9 * firstWind + 6 * secondWind - 7 * secondArc;
      pose.tilt = -7 * firstWind + 5.2 * firstArc - 7.5 * secondWind + 5.1 * secondArc;
      pose.gazeX = 7.5 * Math.max(firstArc, secondArc);
      pose.gazeY = 3.2 * firstArc - 3.9 * secondArc;
      pose.joy = .67 * pulse(phase, .75, .85, .91, 1);
      break;
    }
    case 'explore': {
      const reach = pulse(phase, .04, .23, .79, .985);
      const settle = ease(phase, .14, .26);
      const slide = ease(phase, .23, .48);
      const peel = ease(phase, .625, .87);
      const withdraw = ease(peel, .49, .99);
      pose.contact = settle * reach * gain;
      pose.peel = peel * reach * gain;
      pose.ripple = ease(phase, .43, .83) * reach * gain;
      pose.frontWeight *= reach;
      pose.front = [mix(286, 393, slide) - 32 * withdraw, mix(352, 372, settle) - 16 * withdraw,
        mix(8, 24, slide) + 10 * withdraw, 1.5 * pose.contact * (1 - peel)];
      pose.gazeX = mix(1, 8, slide) * reach;
      pose.gazeY = 4 * reach;
      pose.farLook = .82 * reach;
      pose.nearLook = .29 * reach;
      break;
    }
    case 'beat': {
      pose.lift = pulse(phase, .04, .29, .75, .99) * gain;
      const first = pulse(phase, .32, .43, .46, .52);
      const second = pulse(phase, .56, .66, .69, .77);
      pose.tapMark = ease(first + second, .74, .94);
      pose.frontWeight *= pulse(phase, .23, .42, .7, .95);
      pose.beatTap = first + second;
      pose.farLook = .99 * pose.lift;
      pose.gazeX = 1.5 * pose.lift;
      pose.tilt = -2.5 * pose.lift;
      break;
    }
    case 'tap': {
      const reach = pulse(phase, .24, .414, .74, .965);
      pose.lean = pulse(phase, .10, .34, .71, .98);
      const touch = pulse(phase, .414, .455, .478, .534) + pulse(phase, .596, .642, .665, .729);
      const recoil = pulse(phase, .478, .542, .588, .642);
      pose.attention = touch - .66 * recoil;
      pose.frontWeight *= reach;
      pose.tapMark = .82 * ease(touch * pose.frontWeight, .72, 1);
      pose.nearLook = pose.farLook = .59 + .16 * reach;
      pose.tilt = -2.6 * pose.lean;
      pose.nod = (3 + 2 * pose.attention) * pose.lean;
      break;
    }
    case 'game': {
      pose.leftPress = pulse(phase, .02, .10, .16, .21) + pulse(phase, .57, .66, .72, .79);
      pose.rightPress = pulse(phase, .26, .36, .44, .54) + pulse(phase, .84, .9, .93, 1);
      pose.front = [335 + 3 * pose.leftPress, 343 + 3 * pose.leftPress, 7, pose.leftPress, 7.6];
      pose.outer = [376 + 4 * pose.rightPress, 341 + 3 * pose.rightPress, 15, pose.rightPress];
      pose.nearLook = .66;
      pose.farLook = .9;
      pose.gazeX = 8;
      pose.gazeY = 2;
      break;
    }
    case 'phone': {
      const contact = ease(phase, .16, .3);
      const drag = ease(phase, .3, .56);
      const release = ease(phase, .59, .79);
      pose.scroll = drag;
      pose.front = [mix(386, mix(437, 425, drag), contact * (1 - release)), mix(376, mix(342, 325, drag), contact * (1 - release)), -23, contact * (1 - release), 6.5];
      pose.outer = [455, 326, 16, 0];
      pose.nearLook = .52;
      pose.farLook = .76;
      pose.gazeX = 4.5;
      pose.gazeY = 7.5;
      break;
    }
    case 'thinking': {
      const thought = (1 - Math.cos(phase * 2 * Math.PI)) / 2;
      pose.outer = [322, 243, 17, 0];
      pose.tilt = mix(-.55, .8, thought);
      pose.nod = -5 * thought;
      break;
    }
    case 'typing': {
      const keys = Math.sin(phase * 10 * Math.PI);
      const leftLift = Math.max(0, keys), rightLift = Math.max(0, -keys);
      pose.front = [293 + 3 * leftLift, 295 - 8 * leftLift, 12, 1 - leftLift];
      pose.outer = [369 - 2 * rightLift, 284 - 7 * rightLift, 0, 1 - rightLift];
      const dip = (1 - Math.cos(phase * 2 * Math.PI)) / 2;
      pose.nod = mix(2, 7, dip);
      pose.tilt = mix(-.35, .63, dip);
      break;
    }
    case 'search':
    case 'edit':
    case 'test':
      pose.outer = [417 + 5 * Math.sin(phase * 4 * Math.PI), 261 + 5 * Math.sin(phase * 2 * Math.PI), 22, .45];
      pose.tilt = .6;
      break;
    case 'sip': {
      const sip = pulse(phase, .08, .42, .58, .98);
      pose.cup = [mix(333, 313, sip), mix(351, 252, sip)];
      pose.front = [pose.cup[0] + 30, pose.cup[1] - 16, 9, .8];
      pose.gazeY = 5;
      pose.farLook = .49 * (1 - sip);
      if (keepsake) {
        pose.cupAngle = -9 * sip;
        pose.nod = 3 * sip;
        pose.tilt = 3 * sip;
      }
      break;
    }
    case 'watch':
      pose.farLook = .84;
      pose.nearLook = .66;
      pose.gazeX = 8;
      pose.gazeY = 4;
      break;
    case 'bat': {
      const bat = pulse(phase, .14, .39, .44, .74);
      const roll = ease(phase, .44, .82);
      pose.frontWeight *= bat;
      pose.front = [mix(366, 416, bat) + 35 * roll, 374, 11, bat];
      pose.toy = [431 + 36 * roll, 378 - 7 * Math.sin(Math.PI * roll)];
      pose.farLook = .73;
      pose.gazeX = 6;
      pose.gazeY = 7;
      break;
    }
    case 'snack': {
      const hold = pulse(phase, .02, .16, .84, .98);
      const tearReach = pulse(phase, .10, .20, .33, .44);
      const tearPull = ease(phase, .20, .34);
      const eat = pulse(phase, .34, .44, .78, .88);
      const chomp = pulse(phase, .41, .45, .48, .53) + pulse(phase, .57, .61, .64, .69) + pulse(phase, .73, .77, .80, .85);
      const finishJoy = pulse(phase, .80, .88, .94, 1);
      const bx = mix(348, 314, eat);
      const by = mix(298, 240 - 6 * chomp, eat);
      pose.snackHold = hold;
      pose.snackEat = eat;
      pose.chew = chomp;
      pose.joy = finishJoy * .88;
      pose.bar = [bx, by];
      pose.frontWeight *= hold;
      pose.front = [bx + 18, by + 16, 8, .75];
      pose.outer = tearReach > .02 ? [mix(368, 414, tearPull), mix(266, 244, tearPull), 16, .5] : null;
      pose.nearLook = .52 * hold * (1 - finishJoy);
      pose.farLook = .72 * hold * (1 - finishJoy);
      pose.gazeX = 3.2 * hold;
      pose.gazeY = 3.4 * hold - 2 * eat;
      pose.nod = 4 * chomp + 2 * eat;
      pose.tilt = -2.5 * tearPull * tearReach + 3 * chomp;
      break;
    }
    case 'bag': {
      const guard = pulse(phase, .04, .16, .82, .96);
      const punch = Math.max(pulse(phase, .22, .28, .32, .42), pulse(phase, .50, .56, .60, .70));
      const wind = pulse(phase, .14, .21, .22, .26) + pulse(phase, .42, .49, .50, .54);
      const proud = pulse(phase, .74, .82, .90, .98);
      pose.frontWeight *= guard;
      pose.front = [318 - 10 * punch, 304 - 8 * punch, 8, .55];
      pose.outer = [mix(408 - 16 * wind, 456, punch), mix(284 + 8 * wind, 224, punch), mix(10, 26, punch), punch];
      pose.joy = proud * .85;
      pose.nearLook = .62 * guard * (1 - proud);
      pose.farLook = .88 * guard * (1 - proud);
      pose.gazeX = 7.5 * guard;
      pose.gazeY = -1.5 * guard;
      pose.tilt = 5.5 * punch - 3.5 * wind;
      pose.nod = 3.5 * punch;
      break;
    }
    case 'lift': {
      const hold = pulse(phase, .02, .12, .88, .98);
      const rep1 = pulse(phase, .12, .22, .26, .34);
      const rep2 = pulse(phase, .36, .46, .50, .58);
      const rep3 = pulse(phase, .60, .72, .82, .90);
      const press = Math.max(rep1, rep2, rep3);
      const shake = rep3 > .3 ? Math.sin(phase * 95) * 3.2 * rep3 : 0;
      const proud = pulse(phase, .74, .82, .90, .98);
      pose.liftHold = hold;
      pose.liftPress = press;
      pose.liftShake = shake;
      pose.joy = proud * .9;
      pose.outer = [mix(406, 418 + shake, press), mix(284, 152 + shake * .5, press), 12, press];
      pose.nearLook = .54 * hold * (1 - proud);
      pose.farLook = .82 * hold * (1 - proud);
      pose.gazeX = 4.2 * hold;
      pose.gazeY = -4.8 * press;
      pose.tilt = -4.5 * press + 3 * proud;
      pose.nod = 4 * press - 2 * proud;
      break;
    }
    case 'jam': {
      const env = pulse(phase, 0, .12, .86, 1);
      const beat = Math.sin(phase * Math.PI * 8);
      const sway = Math.sin(phase * Math.PI * 4);
      const tapL = Math.max(0, beat);
      const tapR = Math.max(0, -beat);
      pose.jamEnv = env;
      pose.lift = .52 * Math.abs(beat) * env * gain;
      pose.frontWeight *= env;
      pose.front = [318, 314 - 24 * tapL, 12, tapL];
      pose.outer = [408, 306 - 24 * tapR, 14, tapR];
      pose.joy = .8 * env;
      pose.tilt = 7 * sway * env;
      pose.nod = (6.5 * Math.abs(beat) - 1.5) * env;
      pose.gazeX = 2.5 * sway * env;
      break;
    }
    case 'wait':
      pose.farLook = .34;
      pose.nearLook = .22;
      break;
  }
  return pose;
}

export class IllustratedTulaArt {
  #front;
  #body;
  #headphoneMount;
  #cup;
  #face;
  #props;
  #beatSweep;
  #mouth = still;
  #speaking = false;
  #sleep = 0;

  constructor(mount) {
    this.svg = add(mount, 'svg', { class: 'cartoon-svg illustrated-tula-art', role: 'img', 'aria-label': 'Illustrated octopus' });
    const prefix = `illustrated-tula-${++instance}-`;
    const defs = add(this.svg, 'defs');
    const skin = paintSkin(defs, prefix);
    add(this.svg, 'ellipse', { cx: 248, cy: 367, rx: 212, ry: 23, fill: '#725057', opacity: .25 });
    const distant = group(this.svg, 'distant-props', { 'aria-hidden': 'true', 'pointer-events': 'none' });
    this.#headphoneMount = add(this.svg, 'g');
    const finishHeadphones = makeHeadphones(this.#headphoneMount, defs, prefix);
    this.#body = makeBody(this.svg, defs, prefix, skin);
    const head = group(this.svg, 'head');
    this.#cup = finishHeadphones(head);
    this.#face = makeFace(head, prefix);
    this.#props = makeProps(distant, this.svg, head, defs, prefix, skin);
    this.#beatSweep = makeBeatSweep(this.svg);
    this.#front = makeArm(this.svg, defs, prefix, 'front', skin, frontRest, [209, 315], 1, [
      [269, 333, 7.5, 6.5, -8, 9, 269, 333], [249, 348, 11.5, 8.3, -50, 12, 249, 348],
    ]);
    this.headElement = head;
    this.anchors = {
      mouth: add(head, 'g', { 'data-anchor': 'mouth', 'aria-hidden': 'true', transform: 'translate(295 219)' }),
      plaster: add(head, 'g', { 'data-anchor': 'plaster', transform: 'translate(215 125) rotate(-17) scale(.8)' }),
      headwear: add(head, 'g', { 'data-anchor': 'headwear', 'aria-hidden': 'true', transform: 'translate(45 -14)' }),
    };
    this.draw();
  }

  draw(pose = {}, { view = 'upper', speaking = false, scene, progress, activity, workFrom, reducedMotion = false, hidden = false, headFrom } = {}) {
    const frozen = reducedMotion || hidden;
    const quiet = speaking || hidden || reducedMotion && activity?.action !== 'wait';
    const hello = !quiet && scene === 'hello' && Number.isFinite(progress);
    const requested = hello ? 'beat' : activity?.action ?? 'none';
    const action = quiet ? 'none' : requested === 'scroll' ? 'phone' : requested;
    const gain = quiet ? 0 : hello ? 1 : unit(activity?.intensity);
    const phase = unit(hello ? progress : activity?.phase);
    const motion = activityPose(action, phase, gain, activity?.keepsake);
    const carry = !quiet && !frozen ? unit(headFrom?.weight) : 0;
    const previousGain = carry ? unit(headFrom.activity.intensity) : 0;
    const previous = carry ? activityPose(headFrom.activity.action, unit(headFrom.activity.phase), previousGain) : motion;
    const headValue = name => carry ? mix(motion[name] * gain, previous[name] * previousGain, carry) : motion[name] * gain;
    const expression = name => mix(pose.personality?.[name] ?? 0, headFrom?.personality?.[name] ?? 0, carry);
    const working = !speaking && !hidden && (scene === 'work' || !scene && workActions.has(action));
    const forward = working ? 1 : workActions.has(headFrom?.activity.action) ? carry : workFrom?.intensity ?? 0;
    const sleep = speaking || frozen ? 0 : Math.max(unit(pose.tuck) * (1 - forward), action === 'sleep' ? gain : 0);
    const breath = frozen || !Number.isFinite(pose.breath) ? 0 : Math.max(-1, Math.min(1, pose.breath));
    const blink = frozen ? 0 : Math.max(sleep, unit(pose.blink));
    const glance = frozen ? 0 : unit(pose.glance);
    const turn = frozen ? 0 : unit(pose.turn) * (1 - forward);
    const game = action === 'game' ? activity.gameProgress : null;
    const reveal = ease(gain, .18, .86);
    // The driving loop repeats, but the finish belongs to the whole interlude.
    const finish = game ? gain * pulse(game.duration - game.elapsed, 0, 220, 1000, 1320) : 0;
    const grin = Math.max(hello ? unit(pose.joy) : finish * reveal, (motion.joy ?? 0) * gain, expression('joy')) * (1 - sleep);
    this.#sleep = sleep;
    this.#speaking = speaking && !hidden;
    if (!this.#speaking) this.#mouth = still;
    const chewMouth = !this.#speaking && (motion.chew ?? 0) * gain > .05
      ? { open: motion.chew * gain * .8, wide: motion.chew * gain * .25, round: motion.chew * gain * .35 }
      : this.#mouth;
    const farGlance = (action === 'thinking' ? .24 : .54) * glance;
    this.#face.drawEyes(blink, Math.max(speaking ? .37 : 0, headValue('nearLook'), .24 * glance),
      Math.max(speaking ? .56 : 0, headValue('farLook'), farGlance), headValue('gazeX') + 3.2 * glance + 3.6 * expression('look'), headValue('gazeY'), sleep, forward);
    this.#face.drawMouth(chewMouth, grin, sleep, forward);
    set(this.anchors.mouth, { transform: `translate(${mix(295, forwardFace.mouthX, forward)} ${mix(219, forwardFace.mouthY, forward)})` });
    this.#cup(motion.lift, forward);
    const bodyAction = workFrom?.action ?? action;
    const bodyPhase = workFrom?.phase ?? phase;
    const bodyGain = workFrom?.intensity ?? gain;
    const bodyMotion = workFrom ? activityPose(bodyAction, bodyPhase, bodyGain) : motion;
    this.#props(bodyAction, bodyPhase, bodyGain, bodyMotion, finish, ease(bodyGain, .18, .86));
    const typing = bodyAction === 'typing';
    // The fold behind the mantle fades into the working pose of the same arm.
    const fold = typing ? ease(bodyGain, .06, .55) : 0;
    this.#beatSweep(phase, action === 'beatSweep' ? gain : 0, motion);
    this.#body.drawArm({ lift: bodyMotion.lift, target: typing ? [331, 299, 4, 0, 8] : bodyMotion.outer,
      amount: typing ? fold : bodyMotion.outerWeight ?? bodyGain, cover: fold });
    this.#front({ target: bodyMotion.front, amount: bodyMotion.frontWeight, contact: bodyMotion.contact, peel: bodyMotion.peel, wave: bodyMotion.ripple,
      tapped: bodyAction === 'beat', tap: bodyMotion.beatTap, attention: bodyMotion.attention });

    const awake = 1 - sleep;
    const lean = headValue('lean');
    const dx = round((3 * turn - 4 * lean) * awake);
    const dy = round(mix(2.4, .9, sleep) * breath + 8 * sleep + (headValue('nod') + expression('nod')) * awake);
    const tilt = round((4.6 * turn + headValue('tilt') + expression('tilt')) * awake);
    const sx = round(1 + .025 * sleep + .055 * lean);
    const sy = round(1 + .009 * breath - .075 * sleep + .035 * lean);
    const [px, py] = headPivot;
    const headTransform = `translate(${dx} ${dy}) translate(${px} ${py}) rotate(${tilt}) scale(${sx} ${sy}) translate(${-px} ${-py})`;
    set(this.headElement, { transform: headTransform });
    set(this.#headphoneMount, { transform: headTransform });
    this.#body.drawMantle(dx, dy, tilt, sx, sy);

    // The tight view still includes her planted arms and the floor contacts.
    const close = view === 'head';
    const monitor = action === 'game' || action === 'watch';
    const props = ['game', 'phone', 'typing', 'sip', 'watch', 'bat', 'snack', 'bag', 'lift', 'jam'].includes(bodyAction) ? bodyGain : 0;
    const outgoingThoughtRoom = carry && headFrom.activity.action === 'thinking' ? 23 * previousGain * carry : 0;
    const extraRoom = monitor ? 158 * ease(gain, .06, .69)
      : action === 'bag' ? 62 * ease(gain, .04, .22)
      : ['thinking', 'phone', 'lift'].includes(action) ? 23 * gain : outgoingThoughtRoom;
    const extraFloor = Math.max(props, action === 'beat' ? motion.tapMark * gain : 0, action === 'explore' ? gain : 0);
    const cameraLeft = close && !monitor ? mix(23, 16, extraFloor) : 14;
    const sweepRoom = (motion.sweepRoom ?? 0) * gain;
    const top = (this.anchors.headwear.childElementCount ? -54 : close ? 32 : 23)
      - (action === 'lift' ? 24 * ease(gain, .04, .22) : 0) - 12 * sweepRoom;
    const box = [cameraLeft, top, (close ? 458 : 477) + extraRoom + 76 * sweepRoom, 399 + 12 * extraFloor - top];
    const visibleScene = gain >= .76 && (action === 'game' || action === 'phone') ? action : 'none';
    set(this.svg, { viewBox: box.map(round).join(' '), role: this.anchors.plaster.childElementCount ? 'group' : 'img',
      'data-idle-scene': visibleScene, 'data-attention-pose': gain && (action === 'tap' || action === 'wait') ? action : 'none' });
    return visibleScene;
  }

  setMouth(viseme) {
    if (!this.#speaking) return;
    const open = unit(viseme?.open);
    this.#mouth = open ? { open, wide: unit(viseme.wide), round: unit(viseme.round) } : still;
    this.#face.drawMouth(this.#mouth, 0, this.#sleep);
  }

  destroy() {
    this.svg.remove();
  }
}
