import { illustratedProps } from './props.mjs';

const svgNamespace = 'http://www.w3.org/2000/svg';
const ink = '#251912';
const seam = '#283b4b';
const peach = '#f6a17a';
const floor = 426;
const still = { open: 0, wide: 0, round: 0 };
const round = value => Math.round(value * 1000) / 1000;
const channel = (value, min = 0, max = 1) => Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : 0;
const mix = (from, to, amount) => from + (to - from) * amount;
const point = (from, to, amount) => from.map((value, i) => mix(value, to[i], amount));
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

function show(element, amount) {
  set(element, { opacity: round(amount), visibility: amount > .001 ? 'visible' : 'hidden' });
}

function paint(defs, id, colors, rotation = 0) {
  const gradient = add(defs, 'linearGradient', { id, x1: '0%', y1: '10%', x2: '65%', y2: '100%', gradientTransform: `rotate(${rotation} .5 .5)` });
  colors.forEach(([offset, color]) => add(gradient, 'stop', { offset, 'stop-color': color }));
  return `url(#${id})`;
}

function palette(svg, prefix) {
  const defs = add(svg, 'defs');
  return {
    defs,
    fur: paint(defs, prefix + 'fur', [[0, '#d08a50'], [.38, '#b57546'], [1, '#9e6038']], -13),
    limbs: paint(defs, prefix + 'limbs', [[0, '#ca854c'], [.48, '#b47244'], [1, '#925332']]),
    cheek: paint(defs, prefix + 'muzzle', [[0, '#ffd29b'], [.58, '#f3bb7e'], [1, '#e9a364']], 13),
    sole: paint(defs, prefix + 'sole', [[0, '#a56742'], [1, '#77442c']], 9),
    denim: paint(defs, prefix + 'denim', [[0, '#7393a9'], [.38, '#51738b'], [1, '#436078']], -16),
    hood: paint(defs, prefix + 'hood', [[0, '#7b9ab0'], [.5, '#56768e'], [1, '#3f5b73']], 20),
  };
}

function makeEar(head, colors, side, x, y, angle, scale) {
  const ear = group(head, `ear-${side}`);
  const bowl = 'M34 14 C41 -5 29 -35 5 -39 C-19 -47 -43 -31 -47 -8 C-53 12 -46 34 -30 42 C-14 51 9 44 24 34 Z';
  path(ear, bowl, colors.fur, edge(5.5));
  path(ear, 'M-44 4 C-46 -17 -31 -35 -10 -37 C8 -40 25 -28 30 -15 C15 -28 2 -33 -14 -29 C-31 -26 -41 -13 -44 4 Z', '#eca46b');
  path(ear, 'M-26 7 C-26 -13 -8 -22 5 -13 Q16 -7 18 2 Q3 7 -1 21 L-6 28 Q-16 20 -15 12 Q-20 1 -26 7 Z', '#925730');
  path(ear, 'M-27 4 Q-25 -14 -11 -16 Q6 -20 17 2 Q4 5 -2 14', 'none', edge(3.9));
  return flick => set(ear, {
    transform: `translate(${coords([x - 3 * flick, y + 4.5 * flick])}) rotate(${round(angle - 24 * flick)}) scale(${scale})`,
  });
}

function makeEye(head, side, x, y, angle, scale) {
  const eye = group(head, `eye-${side}`, { transform: `translate(${x} ${y}) rotate(${angle}) scale(${scale})` });
  const lid = path(eye, '', 'none', edge(6.7));
  const browPath = side === 'left' ? 'M-5 -20 Q7.7 -23.8 16 -13.2' : 'M-13.6 -15.6 Q-3.9 -24.7 8.2 -19';
  const brow = path(eye, browPath, 'none', { ...edge(2.7, '#693f26'), opacity: .68 });
  const pupil = group(eye, 'pupil');
  add(pupil, 'ellipse', { rx: 7.3, ry: 10.1, fill: ink });
  add(pupil, 'ellipse', { cx: -2.35, cy: -4.25, rx: 2.55, ry: 2.75, fill: '#fffdf5' });
  return (look, blink, sleep, gazeX, gazeY, joy) => {
    const opening = look * (1 - blink) * (1 - sleep);
    show(pupil, ease(opening, .12, .48));
    show(brow, ease(opening, .18, .72));
    set(pupil, { transform: `translate(${coords([gazeX, gazeY])}) scale(${round(.85 + .15 * opening)} ${round(.58 + .42 * opening)})` });
    const arch = -21 + 21 * sleep + 14 * blink - 3 * joy;
    set(lid, {
      d: `M-19 4 Q-6 ${round(arch)} 17 1`,
      opacity: round(1 - ease(opening, .0, .58)),
      'stroke-width': round(6.7 - 2.2 * sleep),
    });
  };
}

function makeMouth(head, colors) {
  const muzzle = group(head, 'muzzle');
  path(muzzle, 'M220 153 C232 132 257 126 282 130 C307 132 323 147 324 169 C326 193 311 211 289 216 C268 221 238 216 224 203 C212 192 208 173 220 153 Z', colors.cheek);
  path(muzzle, 'M222 152 C238 136 272 129 298 136 C276 131 240 147 231 158 Q222 166 216 177 Q215 165 222 152 Z', '#ffe1af', { opacity: .55 });
  const nose = group(muzzle, 'nose');
  path(nose, 'M253 149 C254 145 277 139 284 144 Q291 149 282 160 Q277 168 270 166 Q253 161 253 149 Z', '#3b271b', edge(3.65));
  path(nose, 'M257 149 Q270 143 283 146 Q276 149 259 152 Z', '#8e674a', { opacity: .53 });
  const smile = path(muzzle, '', 'none', { ...edge(3.65), 'data-part': 'closed-smile' });
  const speaking = group(muzzle, 'speech-mouth');
  path(speaking, 'M274 165 Q276 173 274 178', 'none', edge(3.65));
  const opening = path(speaking, '', '#71362f', edge(3.4));
  const tongue = path(speaking, '', '#ef9a80');
  return ({ open, wide, round: rounded }, joy = 0, sleep = 0) => {
    const openAmount = Math.max(open, joy * .9);
    const width = 17 + 10 * wide - 8 * rounded - 2 * sleep + 8 * joy;
    const drop = 5 + 21 * openAmount + 5 * rounded + 14 * joy;
    set(smile, { d: `M274 165 Q276 176 274 179 Q263 ${round(194 - 4 * sleep)} 248 ${round(184 + sleep)}
      M274 179 Q287 ${round(190 - 3 * sleep)} 294 ${round(174 + 5 * sleep)}` });
    show(smile, 1 - ease(openAmount, .045, .18));
    show(speaking, ease(openAmount, .045, .19));
    if (openAmount > .045) {
      const left = round(271 - width), right = round(271 + width);
      set(opening, { d: `M${left} 181 Q262 189 274 177 Q${round(right - 5)} 181 ${right} 174
        C${right} ${round(182 + drop)} ${round(left - 4)} ${round(188 + drop)} ${left} 181 Z` });
      set(tongue, { d: `M${round(left + 5)} ${round(184 + .42 * drop)}
        Q265 ${round(171 + .7 * drop)} ${round(right - 10)} ${round(180 + .43 * drop)}
        Q272 ${round(185 + .96 * drop)} ${round(left + 5)} ${round(184 + .42 * drop)} Z` });
    }
  };
}

function makeHead(parent, colors) {
  const head = group(parent, 'head');
  const rightEar = makeEar(head, colors, 'right', 294, 75, 16, .95);
  const leftEar = makeEar(head, colors, 'left', 131, 109, -16, 1.03);
  const outline = `M119 143 Q118 127 136 108 C143 103 154 96 164 93
    Q179 75 188 78 L184 89 Q201 76 221 76 L216 84 C243 78 271 82 291 91
    C323 104 339 127 347 145 Q364 156 369 176 L360 173
    C370 187 371 202 365 214 L361 207 Q359 229 343 239 L346 232
    C326 242 301 253 270 266 C236 248 203 239 168 233 C143 231 116 228 110 210
    Q106 202 110 193 L103 198 Q102 184 115 170 L110 173 Q110 156 119 143 Z`;
  path(head, outline, colors.fur, edge(5.5));
  path(head, 'M137 109 Q161 99 185 82 L183 91 Q205 80 218 79 L216 85 Q246 79 267 84 L263 87 Q235 84 209 90 Q190 91 169 105 Z', '#e4a06a');
  path(head, 'M269 86 C305 91 336 120 347 144 Q358 151 364 166 Q348 150 341 149 C325 119 299 102 278 96 Q287 108 302 113 Q288 113 269 101 L276 106 Q259 101 252 92 Q262 90 269 86 Z', '#e3a06a');
  path(head, 'M116 170 Q111 182 109 190 L116 185 Q112 197 119 207 Q116 195 127 190 Q122 211 136 221 Q142 226 153 229 C130 228 114 223 111 209 Q108 202 111 195 L106 197 Q107 185 116 170 Z', '#945633');
  path(head, 'M350 229 Q359 223 362 214 Q354 239 333 242 L347 238 Q313 251 275 263 L248 252 C278 252 316 241 339 225 L337 236 Z', '#905331', { opacity: .79 });
  const leftEye = makeEye(head, 'left', 195, 154, -18, 1.14);
  const rightEye = makeEye(head, 'right', 311, 130, 9, .88);
  const mouth = makeMouth(head, colors);
  return { head, leftEar, rightEar, leftEye, rightEye, mouth };
}

function makeTorso(parent, colors) {
  const rump = group(parent, 'rump');
  path(rump, 'M118 318 C151 305 313 305 358 326 Q401 355 372 397 Q332 428 258 424 C196 432 130 424 105 395 Q87 366 118 318 Z', colors.limbs, edge(5.5));
  path(rump, 'M107 386 Q154 420 252 414 Q325 414 377 384 L367 403 Q322 426 253 423 Q146 435 105 395 Z', '#8e5032');
  const hoodBack = group(parent, 'hood-back');
  path(hoodBack, 'M116 202 Q91 210 86 230 Q82 246 91 257 Q83 271 88 284 Q96 304 123 310 L351 308 Q383 284 375 258 Q388 244 377 224 Q368 208 350 204 Z', colors.hood, edge(5.5));
  path(hoodBack, 'M90 251 Q97 271 127 268 L363 253 Q374 247 379 235 Q382 251 372 262 L377 278 Q359 303 349 304 H120 Q87 298 90 273 Z', '#36546d');
  const hoodie = group(parent, 'hoodie');
  path(hoodie, 'M140 238 C114 240 99 255 92 279 C78 303 80 333 95 350 Q118 377 151 377 C179 393 215 396 246 396 Q319 399 363 368 C389 352 401 324 392 296 Q383 264 352 245 Q313 231 268 247 Q212 228 140 238 Z', colors.denim, edge(5.5));
  path(hoodie, 'M84 316 C95 343 125 352 157 355 Q222 389 304 371 Q370 361 393 316 Q392 351 364 367 Q323 396 254 394 Q192 394 151 376 Q111 375 96 348 Q87 333 84 316 Z', '#3e5a71');
  path(hoodie, 'M152 374 Q242 410 343 367', 'none', edge(3.3, '#344c60'));
  return rump;
}

function makeNeckline(parent, colors) {
  const collar = group(parent, 'hood-down');
  path(collar, `M111 210 Q99 219 101 229 C113 242 167 229 216 251 Q250 262 267 276
    C292 245 328 235 355 220 Q363 216 360 207 C376 216 383 234 371 248 Q365 257 347 260 Q309 269 284 284 L268 286 C210 278 167 262 134 268 Q114 269 103 276 C84 269 80 243 92 227 Q101 214 111 210 Z`, colors.hood, edge(5.1));
  path(collar, 'M93 239 Q88 257 102 269 Q127 251 176 265 Q223 274 264 287 Q216 282 185 277 Q117 261 102 276 Q88 270 88 255 Z', '#3b5870');
  path(collar, 'M189 242 Q239 254 267 274 Q288 250 323 237 Q299 250 267 280 Q228 256 189 242 Z', '#8da8b9', { opacity: .79 });
  const cords = group(parent, 'hoodie-cords');
  for (const d of ['M224 273 C227 287 225 307 224 318', 'M289 271 C294 284 293 304 290 317']) {
    path(cords, d, 'none', edge(14));
    path(cords, d, 'none', edge(8, '#f8ead2'));
    path(cords, d, 'none', edge(2.1, '#fff8e9'));
  }
  return collar;
}

function makePocket(parent, colors) {
  const pocket = group(parent, 'kangaroo-pocket');
  path(pocket, 'M187 313 Q208 317 226 321 Q274 330 308 315 C325 325 342 344 346 364 Q325 379 276 382 Q208 386 155 362 Q166 336 187 313 Z', colors.denim, edge(4.6));
  path(pocket, 'M158 359 Q218 384 285 376 Q323 373 343 362 Q324 379 278 381 Q200 384 158 363 Z', '#3d5870');
  path(pocket, 'M190 320 Q174 340 166 361 M309 323 Q327 341 333 364', 'none', edge(2.7, '#385269'));
  path(pocket, 'M193 317 Q265 337 306 320', 'none', edge(2.6, '#89a4b7'));
  return pocket;
}

function makePads(parent, colors, isFoot) {
  const sole = group(parent, 'paw-pads');
  path(sole, 'M-25 16 C-35 2 -32 -19 -20 -27 C-8 -36 9 -34 22 -23 C36 -11 37 8 26 23 Q14 39 -5 36 Q-19 34 -25 16 Z', colors.sole);
  path(sole, 'M-14 19 C-20 8 -11 -1 2 -1 C15 0 23 8 20 19 C17 28 3 33 -7 28 Q-12 25 -14 19 Z', peach);
  for (const [cx, cy, angle] of [[-19, -10, -27], [-4, -19, -13], [14, -17, 16]]) {
    add(sole, 'ellipse', { cx, cy, rx: 5.2, ry: isFoot ? 7.5 : 6.8, fill: peach, transform: `rotate(${angle} ${cx} ${cy})` });
  }
  return sole;
}

function makeFoot(parent, colors, side) {
  const foot = group(parent, `foot-${side}`);
  const outline = 'M-48 24 C-58 5 -55 -13 -43 -30 C-30 -49 -2 -54 21 -45 C44 -36 58 -15 54 7 C50 26 39 40 20 44 C0 52 -33 46 -48 24 Z';
  path(foot, outline, colors.limbs, edge(5.4));
  path(foot, 'M-51 -6 Q-48 -34 -19 -42 Q10 -51 34 -32 Q12 -43 -9 -39 Q-36 -34 -51 -6 Z', '#e7a36a');
  const pads = makePads(foot, colors, true);
  const toes = path(foot, 'M-31 34 Q-30 20 -22 16 M-10 43 Q-12 28 -4 23 M12 44 Q13 32 19 26', 'none', { ...edge(3.4), 'data-part': 'grounded-toes' });
  return ([x, y, angle, scaleX, scaleY], plant) => {
    set(foot, { transform: `translate(${coords([x, y])}) rotate(${round(angle)}) scale(${coords([scaleX, scaleY])})` });
    const facing = 1 - ease(plant, .03, .76);
    set(pads, { transform: facing === 1 ? 'translate(-4 7) scale(1.17)' : `translate(-4 7) scale(1.17 ${round(1.17 * facing)})` });
    show(pads, facing > .08 ? 1 : 0);
    show(toes, ease(plant, .76, 1));
  };
}

function inNormal([ax, ay], [bx, by]) {
  const length = Math.hypot(bx - ax, by - ay) || 1;
  return [(ay - by) / length, (bx - ax) / length];
}

function offset([x, y], [nx, ny], width) {
  return [x + nx * width, y + ny * width];
}

function makeArm(backParent, frontParent, colors, side) {
  const backArm = group(backParent, `arm-${side}`);
  const frontArm = group(frontParent, `arm-${side}-over`);
  const top = side === 'left' ? [136, 269] : [351, 266];
  const sleeve = path(backArm, '', colors.denim, edge(4.5));
  const seamLine = path(backArm, '', 'none', edge(3.2, '#39536a'));
  const foreSleeve = path(frontArm, '', colors.denim, edge(4.5));
  const foreSeamLine = path(frontArm, '', 'none', edge(3.2, '#39536a'));
  const hand = group(backArm, `hand-${side}`);
  const cuff = path(hand, '', '#46627b', edge(3.8));
  const paw = group(hand, `paw-${side}`);
  path(paw, 'M-24 0 C-28 -11 -21 -24 -11 -28 C-1 -34 12 -31 21 -20 C30 -10 28 4 25 12 Q22 25 6 26 Q-18 25 -24 0 Z', colors.limbs, edge(4.35));
  path(paw, 'M-21 -10 Q-17 -25 -5 -27 Q8 -31 17 -21 Q7 -26 -4 -21 Q-15 -19 -21 -10 Z', '#e3a06a');
  const toes = path(paw, 'M-16 -23 Q-21 -16 -18 -11 M-5 -28 Q-10 -23 -9 -17 M7 -28 Q4 -25 4 -19', 'none', edge(2.4, '#74462f'));
  const pads = makePads(paw, colors, false);
  set(pads, { transform: 'translate(0 -5) scale(.71)' });

  const frontCuff = path(frontArm, '', '#46627b', edge(3.8));
  const frontPaw = group(frontArm, `paw-${side}-over`);
  path(frontPaw, 'M-24 0 C-28 -11 -21 -24 -11 -28 C-1 -34 12 -31 21 -20 C30 -10 28 4 25 12 Q22 25 6 26 Q-18 25 -24 0 Z', colors.limbs, edge(4.35));
  path(frontPaw, 'M-21 -10 Q-17 -25 -5 -27 Q8 -31 17 -21 Q7 -26 -4 -21 Q-15 -19 -21 -10 Z', '#e3a06a');
  const frontToes = path(frontPaw, 'M-16 -23 Q-21 -16 -18 -11 M-5 -28 Q-10 -23 -9 -17 M7 -28 Q4 -25 4 -19', 'none', edge(2.4, '#74462f'));
  const frontPads = group(frontPaw, `paw-pads-${side}-over`);
  add(frontPads, 'ellipse', { cx: 1, cy: 10, rx: 14.5, ry: 11, fill: '#f6a17a' });
  for (const [cx, cy, rx, ry, rot] of [[-13, -7, 4.7, 6.2, -20], [-4.5, -12, 4.6, 6.5, -5], [4.5, -12, 4.6, 6.5, 6], [13, -6.5, 4.7, 6.1, 20]]) {
    add(frontPads, 'ellipse', { cx, cy, rx, ry, fill: '#f6a17a', transform: `rotate(${rot} ${cx} ${cy})` });
  }
  set(frontPads, { transform: 'translate(0 -5) scale(.71)' });
  show(frontArm, 0);
  let overCollar = false;

  return ([ex, ey, x, y, angle, palm]) => {
    const elbow = [ex, ey];
    const cuffPoint = [x, y];
    const wrist = point(cuffPoint, elbow, .14);
    const bicep = inNormal(top, elbow);
    const forearm = inNormal(elbow, wrist);
    const leftWrist = offset(cuffPoint, forearm, 23);
    const rightWrist = offset(cuffPoint, forearm, -23);
    const shouldLift = y < 295;
    if (shouldLift !== overCollar) {
      overCollar = shouldLift;
      show(hand, overCollar ? 0 : 1);
      show(frontArm, overCollar ? 1 : 0);
      show(seamLine, overCollar ? 0 : 1);
    }
    if (overCollar) {
      const uL0 = offset(top, bicep, 28);
      const uR0 = offset(top, bicep, -28);
      const uL1 = offset(elbow, bicep, 25);
      const uR1 = offset(elbow, bicep, -25);
      set(sleeve, { d: `M${coords(uL0)} L${coords(uL1)} L${coords(uR1)} L${coords(uR0)}
        Q${coords(point(top, elbow, -.57))} ${coords(uL0)} Z` });
      const dx = wrist[0] - elbow[0];
      const dy = wrist[1] - elbow[1];
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      const fL0 = offset(elbow, forearm, 28);
      const fR0 = offset(elbow, forearm, -28);
      const fLMid = offset(point(fL0, leftWrist, .5), forearm, 2);
      const fRMid = offset(point(fR0, rightWrist, .5), forearm, -2);
      const capR = [fR0[0] - ux * 22, fR0[1] - uy * 22];
      const capL = [fL0[0] - ux * 22, fL0[1] - uy * 22];
      set(foreSleeve, { d: `M${coords(fL0)}
        Q${coords(fLMid)} ${coords(leftWrist)}
        Q${coords(point(cuffPoint, elbow, -.10))} ${coords(rightWrist)}
        Q${coords(fRMid)} ${coords(fR0)}
        C${coords(capR)} ${coords(capL)} ${coords(fL0)} Z` });
      const inner = side === 'left' ? fL0 : fR0;
      const innerWrist = side === 'left' ? leftWrist : rightWrist;
      set(foreSeamLine, { d: `M${coords(point(elbow, inner, .45))}
        Q${coords(point(point(elbow, wrist, .35), inner, .4))} ${coords(point(wrist, innerWrist, .35))}` });
    } else {
      const bend = inNormal(top, wrist);
      const leftRoot = offset(top, bicep, 29);
      const leftBend = offset(elbow, bend, 39);
      const rightRoot = offset(top, bicep, -29);
      const rightBend = offset(elbow, bend, -31);
      set(sleeve, { d: `M${coords(leftRoot)}
        C${coords(point(leftRoot, leftBend, .6))} ${coords(leftBend)} ${coords(point(leftBend, leftWrist, .27))}
        Q${coords(point(leftBend, leftWrist, .69))} ${coords(leftWrist)}
        Q${coords(point(cuffPoint, elbow, -.10))} ${coords(rightWrist)}
        Q${coords(point(rightBend, rightWrist, .56))} ${coords(point(rightRoot, rightBend, .63))}
        Q${coords(rightBend)} ${coords(rightRoot)} Q${coords(point(top, elbow, -.57))} ${coords(leftRoot)} Z` });
      const fold = side === 'left' ? rightBend : leftBend;
      set(seamLine, { d: `M${coords(point(top, fold, .59))} Q${coords(point(elbow, fold, .53))} ${coords(point(fold, wrist, .48))}` });
    }
    const cuffD = `M${coords(offset(wrist, forearm, 22))} Q${coords(point(wrist, elbow, .21))} ${coords(offset(wrist, forearm, -22))}
      L${coords(rightWrist)} Q${coords(point(cuffPoint, elbow, -.13))} ${coords(leftWrist)} Z`;
    const pawTransform = `translate(${coords(cuffPoint)}) rotate(${round(angle)}) scale(${coords([1 + .19 * palm, 1 + .12 * palm])})`;
    set(cuff, { d: cuffD });
    set(frontCuff, { d: cuffD });
    set(paw, { transform: pawTransform });
    set(frontPaw, { transform: pawTransform });
    show(pads, palm);
    show(frontPads, palm);
    show(toes, 1 - palm);
    show(frontToes, 1 - palm);
  };
}

function makeImpact(parent) {
  const dust = group(parent, 'stomp-dust', { 'aria-hidden': 'true', 'pointer-events': 'none' });
  const shape = 'M-36 1 C-48 -2 -47 -15 -36 -16 Q-36 -27 -22 -26 Q-12 -26 -10 -17 Q1 -19 6 -11 Q15 -10 14 -3 Q6 4 -9 3 Z';
  path(dust, shape, '#e1b58a', edge(2.5, '#ab7b55'));
  path(dust, 'M-40 -8 Q-37 -15 -30 -13 Q-33 -23 -23 -22 Q-14 -22 -12 -16 Q-20 -17 -21 -10 Q-29 -14 -34 -6 Z', '#f9debc', { opacity: .78 });
  for (const [cx, cy, rx, ry] of [[-45, -32, 4, 5], [-29, -39, 3.8, 6], [28, 1, 5, 2.4], [-59, 2, 6, 2.7]]) {
    add(dust, 'ellipse', { cx, cy, rx, ry, fill: '#e9c099', ...edge(1.7, '#ac7f59') });
  }
  const line = path(parent, 'M-27 4 Q-12 9 10 5 M26 1 L38 3', 'none', { ...edge(2.4, '#c5986f'), 'data-part': 'stomp-ground-line' });
  return (amount, drift, x) => {
    show(dust, amount);
    show(line, amount * .78);
    set(dust, { transform: `translate(${coords([x - 37 - 12 * drift, floor - 8 - 13 * drift])}) scale(${round(.67 + .55 * drift)})` });
    set(line, { transform: `translate(${coords([x, floor + 1])}) scale(${round(.55 + .9 * drift)} 1)` });
  };
}

function makeProps(svg, head, colors, prefix, backing) {
  const monitor = illustratedProps.monitor(backing, colors.defs, prefix);
  set(monitor.group, { transform: 'translate(101 98) scale(.77 .71)' });
  const props = group(svg, 'activity-props', { 'aria-hidden': 'true', 'pointer-events': 'none' });
  const thought = illustratedProps.thought(props);
  set(thought.group, { transform: 'translate(66 -7) scale(.91)' });
  const glasses = illustratedProps.glasses(head, 195, 154, 311, 130, 23);
  const laptop = illustratedProps.laptop(props);
  set(laptop, { transform: 'translate(46 112) scale(.98 .74)' });
  const phone = illustratedProps.phone(props, colors.defs, prefix);
  set(phone.group, { transform: 'translate(39 86) scale(.8)' });
  const gamepad = illustratedProps.gamepad(props);
  set(gamepad.group, { transform: 'translate(248 351) scale(1.2)' });
  const mug = illustratedProps.mug(props);
  const snackbar = illustratedProps.snackbar(props);
  const punchingBag = illustratedProps.punchingBag(props);
  set(punchingBag.group, { transform: 'translate(412 68) scale(.92)' });
  const dumbbell = illustratedProps.dumbbell(props);
  const musicNotes = illustratedProps.musicNotes(props);
  set(musicNotes.group, { transform: 'translate(248 164)' });
  const tools = Object.fromEntries(['search', 'edit', 'test'].map(action => [action, illustratedProps.tool(props, action)]));
  const toy = group(props, 'activity-toy');
  add(toy, 'circle', { r: 12, fill: '#acbb77', ...edge(3.2) });
  path(toy, 'M-8 -7 Q7 -9 9 2 M-10 2 Q-1 3 2 10', 'none', edge(2, '#e0e5b3'));
  const taps = path(props, 'M-37 -11 L-45 -16 M-30 -27 L-35 -34 M20 -30 L23 -38', 'none', {
    ...edge(3.3, '#a7b968'), 'data-part': 'tap-contact',
  });

  return (action, phase, gain, motion, offsetY) => {
    const reveal = ease(gain, .18, .8);
    const gaming = action === 'game';
    const watching = action === 'watch';
    const working = action === 'typing' || action === 'search' || action === 'edit' || action === 'test';
    show(monitor.group, gaming || watching ? reveal : 0);
    show(thought.group, action === 'thinking' ? reveal : 0);
    show(glasses, working ? reveal : 0);
    show(laptop, working ? reveal : 0);
    show(phone.group, action === 'phone' ? reveal : 0);
    show(gamepad.group, gaming ? reveal : 0);
    show(mug, action === 'sip' ? reveal * (motion.cupHold ?? 1) : 0);
    show(snackbar.group, action === 'snack' ? reveal : 0);
    show(punchingBag.group, action === 'bag' ? reveal : 0);
    show(dumbbell.group, action === 'lift' ? reveal : 0);
    show(musicNotes.group, action === 'jam' ? reveal : 0);
    show(toy, action === 'bat' ? reveal : 0);
    show(taps, (motion.tap || 0) * gain);
    if (motion.tap) set(taps, { transform: `translate(${coords([motion.left[2], motion.left[3] + offsetY])})` });
    if (gaming || watching) monitor.draw(phase, motion.leftPress ?? 0, motion.rightPress ?? 0);
    if (gaming) gamepad.draw(motion.leftPress, motion.rightPress);
    if (action === 'phone') phone.draw(-12 * motion.swipe);
    if (action === 'thinking') thought.draw(phase);
    if (action === 'sip') {
      const { cupHold, cupAngle, right } = motion;
      const cupX = right[2] + (cupHold === undefined ? 8 : -23);
      set(mug, { transform: `translate(${coords([cupX, right[3] + 18 + offsetY])}) rotate(${round(cupAngle ?? 0)})` });
    }
    if (action === 'snack') {
      const tiltBar = -18 - 16 * ease(phase, .34, .44) + 12 * ease(phase, .82, .94);
      set(snackbar.group, { transform: `translate(${coords([motion.right[2] - 4, motion.right[3] + 4 + offsetY])}) rotate(${round(tiltBar)})` });
      snackbar.draw(phase);
    }
    if (action === 'bag') punchingBag.draw(phase);
    if (action === 'lift') {
      const tiltBar = -14 + 10 * Math.sin(phase * Math.PI * 6);
      set(dumbbell.group, { transform: `translate(${coords([motion.right[2], motion.right[3] - 12 + offsetY])}) rotate(${round(tiltBar)}) scale(.86)` });
      dumbbell.draw(phase);
    }
    if (action === 'jam') musicNotes.draw(phase);
    if (action === 'bat') set(toy, { transform: `translate(${coords([367 + 37 * motion.roll, 390 - 8 * Math.sin(Math.PI * motion.roll)])})` });
    for (const [name, { group: tool, draw }] of Object.entries(tools)) {
      show(tool, action === name ? reveal : 0);
      if (action === name) {
        set(tool, { transform: `translate(${coords([motion.right[2], motion.right[3] - 13 + offsetY])}) rotate(19)` });
        draw(phase);
      }
    }
  };
}

// Each arm frame contains the elbow, wrist, rotation and the amount of palm facing out.
// The first and last private-animation frames share the same seated pose.
const restLeft = [113, 315, 217, 353, 113, 0];
const restRight = [370, 310, 287, 351, -103, 0];
const footLeft = [129, 379, 17, 1.05, 1.04];
const footRight = [369, 381, -22, .9, 1.02];

function makeScratch(phase) {
  const out = ease(phase, .045, .235);
  const reach = ease(phase, .22, .405);
  const lower = ease(phase, .683, .86);
  const tuck = ease(phase, .84, .986);
  const pressure = pulse(phase, .407, .454, .459, .498) + pulse(phase, .50, .548, .556, .594) +
    pulse(phase, .595, .64, .648, .685);
  let left = point(restLeft, [117, 298, 162, 312, 68, 0], out);
  left = point(left, [80, 233, 91 + 11 * pressure, 157 - 20 * pressure, -19 + 17 * pressure, 0], reach);
  left = point(left, [107, 301, 159, 304, 62, 0], lower);
  left = point(left, restLeft, tuck);
  return {
    left, scratch: pressure, tilt: (4.6 - 6.1 * pressure) * reach * (1 - lower),
    dx: -4 * reach * (1 - lower), nod: (2 + 6.2 * pressure) * reach * (1 - lower),
  };
}

function makeGroundbeat(phase) {
  const land = .655;
  const plant = pulse(phase, .04, .174, .852, .988);
  const stance = pulse(phase, .065, .188, .81, .988);
  const ready = pulse(phase, .105, .192, .23, .365);
  const balance = pulse(phase, .21, .395, .598, .712);
  const extension = pulse(phase, .258, .415, .603, .689);
  const raise = ease(phase, .282, .435);
  const dropTime = channel((phase - .578) / (land - .578));
  const drop = dropTime * dropTime;
  const tuck = raise * (1 - drop);
  const roll = ease(tuck, .02, .72);
  const stomp = pulse(phase, .623, .679, .691, .745);
  const recoil = pulse(phase, .696, .765, .787, .891);
  const impact = pulse(phase, land, .677, .692, .817);
  const drift = ease(phase, land, .817);
  const wideFoot = [91, 405, 7, 1.01, .41];
  const raisedFoot = [52, 244, -57, .98, .86];
  const leftFoot = point(point(wideFoot, raisedFoot, raise), wideFoot, drop);
  const leftBrace = [97, 322, 108, 367, 171, 0];
  const rightBrace = [381, 320, 365, 364, -156, 0];
  const left = point(point(restLeft, leftBrace, stance), [100, 283, 106, 304, 156, .04], balance);
  const right = point(point(restRight, rightBrace, stance), [367, 320, 350, 367, -148, .04], balance);
  return {
    left, right, plant, stance, tuck, impact, drift, leftPlant: plant * (1 - roll),
    lift: -25 * stance + 8 * ready - 35 * extension + 17 * stomp - 12 * recoil,
    bodyX: 50 * balance - 6 * stomp,
    bodyTilt: 16 * balance - 4.5 * stomp + 2.3 * recoil,
    squash: .023 * extension - .058 * ready - .07 * stomp + .025 * recoil,
    leftFoot: point(footLeft, leftFoot, plant),
    rightFoot: point(footRight, [372, 405, -6, .99, .41], plant),
    tilt: -8 * balance - 3 * stomp + 3 * recoil, nod: 8 * ready + 13 * stomp - 3 * balance,
    dx: 5 * balance - 6 * stomp,
    look: .88 * stance, gazeX: -3.4 * stance, gazeY: 4.2 * stance, joy: .32 * tuck + .3 * recoil,
    framing: pulse(phase, .042, .265, .85, .988),
  };
}

function activityPose(action, phase, keepsake) {
  const wave = Math.sin(2 * Math.PI * phase);
  switch (action) {
    case 'scratch':
      return makeScratch(phase);
    case 'groundbeat':
      return makeGroundbeat(phase);
    case 'thinking':
      return { right: [372, 294, 302, 221 + 3 * wave, -36, 0], tilt: 6 + 2 * wave, nod: -3, look: 1, gazeX: 2.6, gazeY: -5.8 };
    case 'typing': {
      const keys = Math.sin(12 * Math.PI * phase);
      return {
        left: [126, 313, 169 + 3 * keys, 326 - 9 * Math.max(0, keys), 91, 0],
        right: [356, 319, 317 + 3 * keys, 323 + 9 * Math.min(0, keys), -73, 0],
        tilt: -2 + 1.2 * wave, nod: 7 + 2 * wave, look: 1, gazeY: 6,
      };
    }
    case 'tap': {
      const reach = pulse(phase, .18, .399, .76, .97);
      const touch = pulse(phase, .41, .455, .482, .535) + pulse(phase, .586, .627, .654, .716);
      return {
        left: point(restLeft, [108, 292, 132, 232 - 12 * touch, -20 + 13 * touch, .49], reach),
        nod: 3 + 4 * touch, look: .55, tap: touch,
      };
    }
    case 'wait':
      return { look: .58, tilt: -2, nod: -2 };
    case 'game': {
      const leftPress = pulse(phase, .04, .16, .21, .29) + pulse(phase, .56, .64, .7, .77);
      const rightPress = pulse(phase, .27, .38, .44, .54) + pulse(phase, .8, .89, .93, 1);
      return { leftPress, rightPress,
        left: [112, 324, 196 + 4 * leftPress, 344 - 4 * leftPress, 77, 0],
        right: [368, 322, 301 - 4 * rightPress, 343 - 4 * rightPress, -78, 0],
        look: 1, gazeX: 6.7, gazeY: 3.5, tilt: 3.6,
      };
    }
    case 'watch':
      return { look: .89, gazeX: 6.2, gazeY: 3, tilt: 3.7 };
    case 'phone': {
      const swipe = ease(phase, .29, .59);
      const reach = pulse(phase, .12, .29, .62, .83);
      return { swipe, right: [373, 326, 333 - 12 * reach, 374 + 17 * reach - 11 * swipe * reach, -121, 0],
        look: .98, gazeX: 2.5, gazeY: 6, nod: 5 };
    }
    case 'search':
    case 'edit':
    case 'test':
      return { right: [375, 288, 381 + 4 * wave, 244 + 4 * wave, 16, 0], look: 1, gazeX: 6, gazeY: 2.7, tilt: 3.5 };
    case 'sip': {
      if (keepsake) {
        const { hold, lift, angle } = illustratedProps.sipPose(phase);
        return { right: point(restRight, [368 - 6 * lift, 296 - 12 * lift, 357 - 49 * lift, 339 - 142 * lift, -66 - 15 * lift, 0], hold),
          cupHold: hold, cupAngle: angle, look: .78 * hold * (1 - lift), gazeX: 3 * hold, gazeY: 4 * hold, nod: 4 * lift, tilt: 3 * lift };
      }
      const sip = pulse(phase, .12, .43, .58, .93);
      return { right: [368 - 6 * sip, 296 - 12 * sip, 319 - 53 * sip, 339 - 130 * sip, -66 - 15 * sip, 0],
        look: .78 * (1 - sip), gazeX: 3, gazeY: 4, nod: 3 * sip };
    }
    case 'snack': {
      const hold = pulse(phase, .02, .16, .84, .98);
      const tearReach = pulse(phase, .10, .20, .33, .44);
      const tearPull = ease(phase, .20, .34);
      const eat = pulse(phase, .34, .44, .78, .88);
      const chomp = pulse(phase, .41, .45, .48, .53) + pulse(phase, .57, .61, .64, .69) + pulse(phase, .73, .77, .80, .85);
      const finishJoy = pulse(phase, .80, .88, .94, 1);
      const rightHold = point(restRight, [372, 294, 308, 256, -42, 0], hold);
      const right = point(rightHold, [368, 286, 282, 214 - 7 * chomp, -64, 0], eat);
      const left = point(restLeft, [122, 294, 260 - 38 * tearPull, 248 - 10 * tearPull, 38 - 16 * tearPull, 0], tearReach);
      return {
        left,
        right,
        chew: chomp,
        joy: finishJoy * .85,
        look: Math.max(0, .92 * hold * (1 - finishJoy * .95) * (1 - chomp * .35)),
        gazeX: 2.2 * hold,
        gazeY: 3.4 * hold - 2 * eat,
        nod: 4 * chomp + 2 * eat,
        tilt: -2.5 * tearPull * tearReach + 3 * chomp,
      };
    }
    case 'bag': {
      const guard = pulse(phase, .04, .16, .82, .96);
      const strike1 = pulse(phase, .22, .28, .32, .42);
      const strike2 = pulse(phase, .50, .56, .60, .70);
      const punch = Math.max(strike1, strike2);
      const wind = pulse(phase, .14, .21, .22, .26) + pulse(phase, .42, .49, .50, .54);
      const proud = pulse(phase, .74, .82, .90, .98);
      const left = point(restLeft, [114, 294, 152 - 6 * punch, 258 - 6 * punch, 24, 0], guard);
      const rightBase = point(restRight, [372, 294, 336 - 12 * wind, 256 + 6 * wind, -24, 0], guard);
      const right = point(rightBase, [376, 282, 392, 218, 22, 0], punch);
      return {
        left,
        right,
        bodyX: 10 * punch - 4 * wind,
        bodyTilt: 5.5 * punch - 3 * wind,
        tilt: 4 * punch - 3 * wind,
        nod: 4 * punch,
        joy: proud * .85,
        look: Math.max(0, .95 * guard * (1 - proud * .85)),
        gazeX: 6.5 * guard,
        gazeY: -1.5 * guard,
      };
    }
    case 'lift': {
      const hold = pulse(phase, .02, .12, .88, .98);
      const rep1 = pulse(phase, .12, .22, .26, .34);
      const rep2 = pulse(phase, .36, .46, .50, .58);
      const rep3 = pulse(phase, .60, .72, .82, .90);
      const press = Math.max(rep1, rep2, rep3);
      const shake = rep3 > .3 ? Math.sin(phase * 95) * 3.2 * rep3 : 0;
      const proud = pulse(phase, .74, .82, .90, .98);
      const rightLow = point(restRight, [372, 294, 338, 264, -18, 0], hold);
      const right = point(rightLow, [370, 268, 352 + shake, 174 + shake * .5, -4, 0], press);
      return {
        right,
        squash: -.035 * press,
        bodyTilt: -3.5 * press,
        tilt: -4 * press + 3 * proud,
        nod: 4 * press - 2 * proud,
        joy: proud * .9,
        look: Math.max(0, .92 * hold * (1 - proud * .9)),
        gazeX: 3.5 * hold,
        gazeY: -4.5 * press,
      };
    }
    case 'jam': {
      const env = pulse(phase, 0, .12, .86, 1);
      const beat = Math.sin(phase * Math.PI * 8);
      const sway = Math.sin(phase * Math.PI * 4);
      const tapL = Math.max(0, beat);
      const tapR = Math.max(0, -beat);
      return {
        left: point(restLeft, [118, 298, 172, 274 - 16 * tapL, 46, 0], env),
        right: point(restRight, [368, 298, 316, 274 - 16 * tapR, -46, 0], env),
        bodyTilt: 4.5 * sway * env,
        tilt: 7 * sway * env,
        nod: (7 * Math.abs(beat) - 2) * env,
        squash: -.028 * Math.abs(beat) * env,
        joy: .72 * env,
        look: .35 * env,
        gazeX: 2.5 * sway * env,
      };
    }
    case 'bat': {
      const bat = pulse(phase, .13, .39, .44, .79);
      const roll = ease(phase, .43, .89);
      return { roll, right: point(restRight, [362, 323, 345 + 36 * roll, 367, 141, 0], bat), look: .83,
        gazeX: 6, gazeY: 6, nod: 5 * bat };
    }
    default:
      return {};
  }
}

function makeLegs(parent, colors) {
  const legs = group(parent, 'groundbeat-legs');
  const left = path(legs, '', colors.limbs, { ...edge(4.7), 'data-part': 'hind-leg-left' });
  const right = path(legs, '', colors.limbs, { ...edge(4.7), 'data-part': 'hind-leg-right' });
  return (amount, tuck, atHip, leftFoot, rightFoot) => {
    show(legs, amount);
    if (!amount) return;
    const leftHip = atHip(169, 358);
    const rightHip = atHip(305, 356);
    const leftKnee = [mix(leftHip[0], leftFoot[0], .62) - 8, mix(leftHip[1], leftFoot[1], .52) - 49 * tuck];
    const rightKnee = [mix(rightHip[0], rightFoot[0], .55) + 8, mix(rightHip[1], rightFoot[1], .5)];
    for (const [leg, hip, knee, foot] of [[left, leftHip, leftKnee, leftFoot], [right, rightHip, rightKnee, rightFoot]]) {
      const ankle = point(foot.slice(0, 2), knee, .14);
      const thigh = inNormal(hip, knee);
      const shin = inNormal(knee, ankle);
      const outerHip = offset(hip, thigh, 39);
      const innerHip = offset(hip, thigh, -36);
      const outerKnee = offset(knee, thigh, 30);
      const innerKnee = offset(knee, thigh, -27);
      const outerAnkle = offset(ankle, shin, 25);
      const innerAnkle = offset(ankle, shin, -25);
      set(leg, { d: `M${coords(outerHip)} Q${coords(outerKnee)} ${coords(point(outerKnee, outerAnkle, .43))}
        Q${coords(point(knee, outerAnkle, .79))} ${coords(outerAnkle)} L${coords(innerAnkle)}
        Q${coords(innerKnee)} ${coords(point(innerKnee, innerHip, .45))} L${coords(innerHip)} Z` });
    }
  };
}

export class IllustratedBrambleArt {
  #body;
  #rump;
  #shadow;
  #head;
  #neckline;
  #leftArm;
  #rightArm;
  #leftFoot;
  #rightFoot;
  #legs;
  #impact;
  #props;
  #speaking = false;

  constructor(mount) {
    this.svg = add(mount, 'svg', {
      class: 'cartoon-svg illustrated-bramble-art', role: 'img', 'aria-label': 'Illustrated bear',
    });
    const prefix = `illustrated-bramble-${++instances}-`;
    const colors = palette(this.svg, prefix);
    this.#shadow = add(this.svg, 'ellipse', { cx: 246, cy: floor, rx: 177, ry: 18, fill: '#171b17', opacity: .43, 'data-part': 'ground-shadow' });
    const backing = group(this.svg, 'distant-props', { 'aria-hidden': 'true', 'pointer-events': 'none' });
    this.#legs = makeLegs(this.svg, colors);
    const body = group(this.svg, 'body');
    this.#body = body;
    this.#rump = makeTorso(body, colors);
    this.#head = makeHead(body, colors);
    const backArms = group(body, 'arms-back');
    this.#neckline = makeNeckline(body, colors);
    makePocket(body, colors);
    const frontArms = group(body, 'arms-front');
    this.#leftArm = makeArm(backArms, frontArms, colors, 'left');
    this.#rightArm = makeArm(backArms, frontArms, colors, 'right');
    this.#leftFoot = makeFoot(this.svg, colors, 'left');
    this.#rightFoot = makeFoot(this.svg, colors, 'right');
    this.#impact = makeImpact(this.svg);
    this.headElement = this.#head.head;
    this.#props = makeProps(this.svg, this.headElement, colors, prefix, backing);
    this.anchors = {
      mouth: group(this.headElement, 'mouth-anchor', { 'data-anchor': 'mouth', 'aria-hidden': 'true', transform: 'translate(274 178)' }),
      plaster: group(this.headElement, 'plaster-anchor', { 'data-anchor': 'plaster', transform: 'translate(226 112) rotate(-17) scale(.71)' }),
      headwear: group(this.headElement, 'headwear-anchor', { 'data-anchor': 'headwear', 'aria-hidden': 'true', transform: 'translate(31 -6)' }),
    };
    this.draw();
  }

  draw(pose = {}, { view = 'upper', speaking = false, activity, workFrom, reducedMotion = false, hidden = false, scene } = {}) {
    const frozen = reducedMotion || hidden;
    const source = workFrom ?? activity;
    const requested = source?.action;
    const gain = speaking || hidden || reducedMotion && requested !== 'wait' ? 0 : channel(source?.intensity);
    const action = gain ? requested === 'scroll' ? 'phone' : requested === 'preen' ? 'scratch' : requested ?? 'none' : 'none';
    const phase = channel(source?.phase);
    const motion = activityPose(action, phase, source?.keepsake);
    const amount = name => (motion[name] ?? 0) * gain;
    const breath = frozen ? 0 : channel(pose.breath, -1);
    const sleep = speaking || frozen ? 0 : Math.max(channel(pose.tuck), action === 'sleep' ? gain : 0);
    const turn = frozen ? 0 : channel(pose.turn);
    const glance = frozen ? 0 : channel(pose.glance);
    const joy = frozen ? 0 : channel(pose.joy);
    const blink = frozen ? 0 : channel(pose.blink);
    const lift = amount('lift');
    const bodyX = amount('bodyX');
    const bodyY = lift + 1.2 * breath + 8 * sleep;
    const bodyTilt = amount('bodyTilt');
    const width = 1 + .046 * sleep - .027 * ease(-lift, 0, 58) + .006 * breath;
    const height = 1 + .012 * breath - .06 * sleep + amount('squash');
    const dx = amount('dx') + 4 * turn - 8 * sleep;
    const dy = amount('nod') + 1.3 * breath + 20 * sleep + (pose.personality?.nod ?? 0);
    const tilt = amount('tilt') + 4 * turn - 7 * sleep + (pose.personality?.tilt ?? 0);
    const attention = .2 * glance + .45 * Number(speaking && !hidden);
    const look = Math.max(amount('look'), attention);
    const scratch = amount('scratch');
    const plant = amount('plant');
    const stance = amount('stance');

    set(this.#body, { transform: `translate(${coords([bodyX, bodyY])}) rotate(${round(bodyTilt)} 245 375)
      translate(245 386) scale(${coords([width, height])}) translate(-245 -386)` });
    set(this.#rump, { transform: `translate(245 350) scale(${coords([1 - .09 * stance, 1 - .46 * stance])}) translate(-245 -350)` });
    set(this.headElement, { transform: `translate(${coords([dx, dy])}) rotate(${round(tilt)} 244 237)` });
    set(this.#neckline, { transform: `translate(${coords([dx * .12, 3 * sleep + dy * .13])})` });
    this.#head.leftEar(scratch + .065 * breath);
    this.#head.rightEar(-.07 * breath + .16 * glance);
    const gazeX = amount('gazeX') + 3.8 * glance + 3.4 * (pose.personality?.look ?? 0);
    const gazeY = amount('gazeY');
    this.#head.leftEye(look, blink, sleep, gazeX, gazeY, joy);
    this.#head.rightEye(look, blink, sleep, gazeX * .84, gazeY, joy);
    const smile = Math.max((scene === 'hello' ? .64 : .21) * joy, amount('joy')) * (1 - sleep);
    const chew = amount('chew');
    const speaks = speaking && !hidden;
    if (!this.#speaking || !speaks) {
      const mouthShape = chew > .05 ? { open: chew * .82, wide: chew * .25, round: chew * .35 } : still;
      this.#head.mouth(mouthShape, smile, sleep);
    }
    this.#speaking = speaks;

    const left = motion.left ? point(restLeft, motion.left, gain) : restLeft;
    const right = motion.right ? point(restRight, motion.right, gain) : restRight;
    this.#leftArm(left);
    this.#rightArm(right);
    const leftStep = motion.leftFoot ? point(footLeft, motion.leftFoot, gain) : footLeft;
    const rightStep = motion.rightFoot ? point(footRight, motion.rightFoot, gain) : footRight;
    this.#leftFoot(leftStep, amount('leftPlant'));
    this.#rightFoot(rightStep, plant);
    // Leg roots follow the scaled and rotated hoodie, while the feet stay in floor coordinates.
    const angle = bodyTilt * Math.PI / 180;
    const atHip = (x, y) => {
      const localX = (x - 245) * width;
      const localY = (y - 386) * height + 11;
      return [
        245 + bodyX + localX * Math.cos(angle) - localY * Math.sin(angle),
        375 + bodyY + localX * Math.sin(angle) + localY * Math.cos(angle),
      ];
    };
    this.#legs(plant, amount('tuck'), atHip, leftStep, rightStep);
    this.#impact(amount('impact'), motion.drift ?? 0, motion.leftFoot ? leftStep[0] : 143);
    set(this.#shadow, { opacity: round(.43 - .1 * ease(-lift, 0, 58)), rx: round(177 + 6 * sleep - 8 * plant) });
    this.#props(action, phase, gain, motion, bodyY);

    const tight = view === 'head';
    const framing = amount('framing');
    const top = (tight ? 21 : 12) - 63 * framing - (this.anchors.headwear.childElementCount ? 51 : 0);
    const extraSide = (action === 'game' || action === 'watch') ? ease(gain, .06, .84) * 130
      : action === 'bag' ? ease(gain, .04, .22) * 58 : 0;
    const visibleScene = gain >= .76 && (action === 'game' || action === 'phone') ? action : 'none';
    set(this.svg, {
      viewBox: coords([(tight ? 42 : 30) - 58 * framing, top, (tight ? 400 : 430) + 99 * framing + extraSide,
        (tight ? 438 : 451) - top]),
      role: this.anchors.plaster.childElementCount ? 'group' : 'img',
      'data-idle-scene': visibleScene,
      'data-attention-pose': !speaking && !hidden && channel(activity?.intensity) && (activity.action === 'tap' || activity.action === 'wait') ? activity.action : 'none',
      'data-bramble-action': action,
    });
    return visibleScene;
  }

  setMouth(viseme) {
    if (!this.#speaking) return;
    const open = channel(viseme?.open);
    this.#head.mouth(open ? { open, wide: channel(viseme.wide), round: channel(viseme.round) } : still);
  }

  destroy() {
    this.svg.remove();
  }
}
