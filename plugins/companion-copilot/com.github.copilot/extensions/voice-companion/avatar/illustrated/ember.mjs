import { illustratedProps } from './props.mjs';

const svgNamespace = 'http://www.w3.org/2000/svg';
const ink = '#3e2418';
const stripe = '#693c23';
const still = { open: 0, wide: 0, round: 0 };
const round = value => Math.round(value * 1000) / 1000;
const unit = (value, min = 0, max = 1) => Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : 0;
const mix = (from, to, amount) => from + (to - from) * amount;
const xy = (...values) => values.map(round).join(' ');
const edge = (width = 5, stroke = ink) => ({ stroke, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
const toolActions = ['search', 'edit', 'test'];
const nearForepawX = 247;
const farForepawX = 342;
const mouthAnchor = [316, 195];
let instances = 0;

function ease(phase, start, end) {
  const amount = unit((phase - start) / (end - start));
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

function palette(svg, prefix) {
  const defs = add(svg, 'defs');
  const paint = (name, stops, x2 = '64%') => {
    const id = prefix + name;
    const gradient = add(defs, 'linearGradient', { id, x1: '15%', y1: '6%', x2, y2: '92%' });
    stops.forEach(([offset, color]) => add(gradient, 'stop', { offset, 'stop-color': color }));
    return `url(#${id})`;
  };
  return {
    defs,
    fur: paint('fur', [[0, '#ffb452'], [.53, '#ffa13f'], [1, '#e47e2d']]),
    flank: paint('flank', [[0, '#ffb452'], [.6, '#f7a048'], [1, '#d77a36']]),
    shade: paint('shade', [[0, '#e08637'], [1, '#b85f27']]),
    cream: paint('cream', [[0, '#fff0d4'], [.64, '#ffe7bc'], [1, '#f2c993']]),
    toe: paint('toe', [[0, '#fff0cf'], [.73, '#ffe0ad'], [1, '#edb478']]),
    ear: paint('ear', [[0, '#ffe6bc'], [.56, '#f6c995'], [1, '#dc8646']]),
    scarf: paint('scarf', [[0, '#db8068'], [.48, '#c9654e'], [1, '#a84736']], '44%'),
    eye: paint('eye', [[0, '#3a241c'], [.71, '#4d3025'], [1, '#855639']]),
  };
}

function rotate(x, y, angle) {
  const radians = angle * Math.PI / 180;
  return [x * Math.cos(radians) - y * Math.sin(radians), x * Math.sin(radians) + y * Math.cos(radians)];
}

function splitCurve([start, controlA, controlB, end], t) {
  const at = (a, b) => [mix(a[0], b[0], t), mix(a[1], b[1], t)];
  const a = at(start, controlA), b = at(controlA, controlB), c = at(controlB, end);
  const ab = at(a, b), bc = at(b, c);
  const center = at(ab, bc);
  return [[start, a, ab, center], [center, bc, c, end]];
}

const cubic = ([, a, b, end]) => `C${xy(...a, ...b, ...end)}`;
const segment = ([start, ...curve]) => `M${xy(...start)}${cubic([start, ...curve])}`;
const blendCurve = (from, to, amount) => from.map((point, i) => point.map((value, j) => mix(value, to[i][j], amount)));

function tailBand(curve, start, end) {
  const [whole] = splitCurve(curve, end);
  return segment(splitCurve(whole, start / end)[1]);
}

function makeTail(parent, colors) {
  const tail = group(parent, 'tail');
  const base = path(tail, '', 'none', { ...edge(37), 'data-part': 'tail-spine' });
  const fur = path(tail, '', 'none', edge(27, colors.fur));
  const rings = [0, 1, 2, 3].map(() => path(tail, '', 'none', { 'data-part': 'tail-ring', stroke: stripe, 'stroke-width': 27, 'stroke-linecap': 'butt' }));
  const tip = add(tail, 'circle', { r: 13.5, fill: stripe, 'data-part': 'tail-tip' });
  const sheen = path(tail, '', 'none', { ...edge(4.5, '#ffe2a8'), opacity: .31 });
  return (rumpX, rumpY, flick, sway, visibility, sleep) => {
    const bend = 27 * flick + 6 * sway;
    const aroundTip = (x, y) => {
      const [rx, ry] = rotate(x - 126, y - 154, bend);
      return [126 + rx, 154 + ry];
    };
    const low = blendCurve([[184, 344], [130, 365], [78, 333], [82, 263]],
      [[184, 344], [103, 329], [54, 343], [77, 379]], sleep);
    const rise = blendCurve([low[3], [90, 195], [124 - 4 * flick, 177], [126, 154]],
      [low[3], [103, 414], [160, 416], [196, 408]], sleep);
    const curl = blendCurve([rise[3], aroundTip(130, 99), aroundTip(57, 91), aroundTip(55, 134)],
      [rise[3], [236, 405], [255, 390], [231, 376]], sleep);
    const curlTip = blendCurve([curl[3], aroundTip(53, 147), aroundTip(61, 157), aroundTip(74, 153)],
      [curl[3], [216, 366], [201, 371], [194, 379 + 1.8 * sway]], sleep);
    const spine = segment(low) + cubic(rise) + cubic(curl) + cubic(curlTip);
    set(tail, { transform: `translate(${xy(rumpX, rumpY)})` });
    show(tail, visibility);
    set(base, { d: spine });
    set(fur, { d: spine });
    set(rings[0], { d: tailBand(low, .57, .81) });
    set(rings[1], { d: tailBand(rise, .3, .61) });
    set(rings[2], { d: tailBand(curl, .09, .29) });
    set(rings[3], { d: tailBand(curl, .73, 1) + cubic(curlTip) });
    set(tip, { cx: round(curlTip[3][0]), cy: round(curlTip[3][1]) });
    const highlight = blendCurve([aroundTip(111, 121), aroundTip(103, 113), aroundTip(94, 110), aroundTip(87, 111)],
      [[102, 392], [119, 402], [138, 404], [157, 404]], sleep);
    set(sheen, { d: segment(highlight) });
  };
}

function makeTorso(parent, colors) {
  const rump = group(parent, 'rump');
  const leftHaunch = group(rump, 'haunch-near');
  const rightHaunch = group(rump, 'haunch-far');
  set(rightHaunch, { transform: 'translate(581 0) scale(-1 1)' });
  for (const haunch of [leftHaunch, rightHaunch]) {
    path(haunch, 'M218 298 C186 283 159 299 147 326 C135 349 136 380 155 393 C174 406 209 405 226 388 C242 371 243 322 218 298 Z', colors.flank, edge(5.5));
    path(haunch, 'M144 356 C151 375 171 386 196 382 Q211 378 229 363 Q226 392 195 397 Q160 405 146 380 Z', '#d5813f', { opacity: .64 });
    path(haunch, 'M145 337 Q166 323 188 331 Q195 334 187 337 Q166 341 142 349 Z M140 354 Q158 345 179 350 Q185 353 179 355 Q163 362 142 368 Z', stripe);
  }
  const shoulders = group(parent, 'shoulders');
  path(shoulders, 'M224 243 C253 229 318 227 352 240 C379 252 394 286 389 323 C387 356 376 386 354 398 C324 413 244 409 217 387 C193 367 191 328 198 292 C201 270 209 254 224 243 Z', colors.flank, edge(5.8));
  path(shoulders, 'M227 297 Q237 272 259 263 Q275 268 285 261 Q307 253 327 270 Q359 287 366 325 C378 365 345 398 293 401 C243 403 219 374 221 333 Q221 312 227 297 Z', colors.cream, { 'data-part': 'chest-cream' });
  path(shoulders, 'M225 359 Q242 384 285 388 Q331 394 355 371 Q343 396 298 401 Q247 405 229 373 Z', '#dba779', { opacity: .49 });
  path(shoulders, 'M198 297 Q211 283 231 286 Q238 288 231 292 Q215 301 197 307 Z M195 316 Q217 303 228 310 Q228 314 221 317 L194 329 Z', stripe);
  path(shoulders, 'M383 296 Q371 283 351 286 Q344 288 351 292 Q368 303 387 307 Z M390 316 Q372 303 357 310 Q355 314 362 317 L389 329 Z', stripe);
  return { shoulders, rump };
}

// Each leg has one continuous outline. The upper control points follow the
// shoulder or hip while the lower curves rotate with the planted or reaching paw.
function makeLeg(parent, colors, prefix, name, x, y, width, height, far, shaded = far) {
  const paw = group(parent, name);
  const edgeOnFur = 'M -28 -103 C -48 -76 -44 -43 -34 -19 C -49 -6 -44 21 -27 26 C -14 30 18 31 34 25 C 48 20 52 3 39 -11 C 31 -21 29 -37 29 -61 Q 29 -76 24 -85';
  const outline = edgeOnFur + ' C 15 -102 -3 -108 -28 -103 Z';
  const clip = add(colors.defs, 'clipPath', { id: prefix + name });
  const aperture = path(clip, outline, '#fff');
  const interior = add(paw, 'g', { 'clip-path': `url(#${prefix}${name})` });
  const layers = [
    [path(interior, '', shaded ? colors.shade : colors.fur), outline],
    [path(interior, '', shaded ? '#a85627' : '#dd8037'), 'M 17 -98 C 40 -66 26 -41 37 -17 L 54 12 L 50 42 L 12 38 C 31 19 24 2 17 -13 C 10 -32 18 -50 12 -60 Z'],
    [path(interior, '', stripe), 'M -44 -63 C -28 -85 14 -89 32 -62 C 11 -73 -20 -60 -41 -37 Z'],
    [path(interior, '', stripe), 'M -39 -37 C -24 -54 -1 -55 11 -47 C 16 -44 14 -42 10 -41 C -9 -38 -24 -27 -36 -13 Z'],
    [path(interior, '', shaded ? '#eaba81' : colors.toe), 'M -51 2 C -45 -18 -25 -21 -7 -22 C 19 -23 42 -15 49 1 L 53 38 L -50 38 Z'],
    [path(interior, '', shaded ? '#cd905d' : '#efbb85', { opacity: .72 }), 'M -45 11 C -30 29 28 31 45 12 L 51 35 L -47 35 Z'],
    [path(interior, '', 'none', edge(2.8, '#ad683a')), 'M -13 7 Q -3 17 -9 28 M 13 5 Q 24 16 17 28'],
    [path(paw, '', 'none', edge(5.3)), far ? outline : edgeOnFur],
  ];
  return (dx, dy, angle, rootX, rootY, visibility = 1) => {
    const shape = source => source.replace(/(-?\d+) (-?\d+)/g, (_, sx, sy) => {
      const localX = Number(sx), localY = Number(sy);
      const fraction = unit((-localY - 19) / 83);
      const [anchoredX, anchoredY] = rotate(localX * width + rootX - dx, localY * height + rootY - dy, -angle);
      return xy(mix(localX, anchoredX / width, fraction), mix(localY, anchoredY / height, fraction));
    });
    set(paw, { transform: `translate(${xy(x + dx, y + dy)}) rotate(${round(angle)}) scale(${xy(width, height)})` });
    show(paw, visibility);
    set(aperture, { d: shape(outline) });
    layers.forEach(([element, d]) => set(element, { d: shape(d) }));
  };
}

function makeHighfivePaw(parent, colors) {
  const arm = group(parent, 'highfive-arm');
  const outline = path(arm, '', 'none', edge(65));
  const fur = path(arm, '', 'none', { ...edge(54, colors.fur), 'data-part': 'highfive-foreleg' });
  const stripes = [.26, .53].map(start => [start, path(arm, '', 'none', { ...edge(54, stripe), 'stroke-linecap': 'butt' })]);
  const paw = group(arm, 'highfive-paw');
  path(paw, 'M-39 7 C-43 -6 -37 -19 -26 -21 Q-16 -27 -8 -22 Q1 -29 11 -23 Q22 -27 31 -20 C43 -16 46 -1 40 12 Q26 31 -18 27 C-32 26 -41 18 -39 7 Z',
    colors.toe, edge(5.3));
  path(paw, 'M-18 -21 Q-15 -16 -15 -12 M5 -24 Q8 -18 7 -14 M25 -22 Q30 -17 29 -12', 'none', edge(2.8, '#ad683a'));
  add(paw, 'ellipse', { 'data-part': 'highfive-palm', cx: 0, cy: 8, rx: 17, ry: 10, fill: '#cb8d73' });
  for (const x of [-23, 0, 23]) add(paw, 'ellipse', { cx: x, cy: -8, rx: 5.4, ry: 4.7, fill: '#d3a088' });
  return (reach, tap, amount) => {
    show(arm, amount);
    if (!amount) return;
    const pawX = mix(farForepawX, 449 + 8 * tap, reach);
    const pawY = mix(385, 184 - 10 * tap, reach);
    const foreleg = [[333, 313], [365, 330], [mix(378, 425, reach), mix(351, 266, reach)], [pawX, pawY + mix(-8, 10, reach)]];
    const d = segment(foreleg);
    set(outline, { d });
    set(fur, { d });
    for (const [start, band] of stripes) {
      set(band, { d: tailBand(foreleg, start, start + .08) });
    }
    set(paw, { transform: `translate(${xy(pawX, pawY)}) rotate(${round((15 - 9 * tap) * reach)})` });
  };
}

function makeThinkingPaw(parent, colors) {
  const paw = group(parent, 'thinking-paw');
  const foreleg = [[243, 311], [223, 287], [248, 248], [267, 234]];
  const outline = segment(foreleg);
  path(paw, outline, 'none', edge(43));
  path(paw, outline, 'none', edge(34, colors.fur));
  path(paw, tailBand(foreleg, .31, .45), 'none', { ...edge(34, stripe), 'stroke-linecap': 'butt' });
  path(paw, 'M250 225 C252 212 264 206 275 208 C287 210 293 220 289 231 C286 241 278 248 269 248 C258 246 251 237 250 225 Z', colors.toe, edge(4.1));
  path(paw, 'M257 216 Q257 226 267 233 M268 211 Q268 221 277 227', 'none', edge(2.7, '#ad683a'));
  return (amount, headX, headY, tilt) => {
    show(paw, ease(amount, .42, .78));
    set(paw, { transform: `translate(${xy(headX, headY + 53 * (1 - amount))}) rotate(${round(tilt)} 287 242)` });
  };
}

function makeScarf(parent, colors) {
  const scarf = group(parent, 'scarf');
  const ties = group(scarf, 'scarf-ties');
  path(ties, 'M220 254 C237 252 250 270 246 286 C242 307 225 321 210 335 Q204 332 205 317 Q187 320 188 309 C194 290 198 267 220 254 Z', colors.scarf, edge(4.8));
  path(ties, 'M237 271 C251 274 265 287 260 303 Q256 315 244 325 Q243 306 225 299 Z', '#b75542', edge(4.2));
  path(ties, 'M208 311 Q216 291 226 284', 'none', edge(2.8, '#a84a37'));
  const bib = group(scarf, 'scarf-fold');
  path(bib, 'M204 238 Q250 250 289 241 Q342 230 386 235 C404 238 403 254 392 267 C375 279 352 293 332 308 Q322 310 305 300 C274 282 239 292 211 277 C195 269 192 252 204 238 Z', colors.scarf, edge(5.6));
  path(bib, 'M210 248 Q257 268 304 258 Q361 246 389 245 Q388 255 372 262 C316 285 262 282 212 259 Z', '#e58d73', { opacity: .53 });
  path(bib, 'M237 272 Q275 280 312 282 Q348 280 374 265', 'none', { ...edge(3.1, '#a84a39'), opacity: .8 });
  path(bib, 'M202 253 C211 245 222 251 226 261 C230 273 220 283 209 278 Q195 273 202 253 Z', colors.scarf, edge(3.9));
  return { scarf, ties };
}

function makeEar(head, colors, side, x, y, tilt, size) {
  const ear = group(head, `ear-${side}`);
  path(ear, 'M-42 5 C-46-17-35-42-9-46 C17-51 40-30 41-4 Q45 20 28 33 Q-3 50-28 33 Q-40 23-42 5 Z', '#71442c', edge(5.7));
  path(ear, 'M-35-15 Q-26-41-6-40 Q19-40 32-19 Q15-33-2-32 Q-25-31-35-15 Z', '#a66643');
  path(ear, 'M-27 4 Q-29-24-9-29 C10-34 28-14 27 3 Q25 23 10 30 Q-18 33-27 4 Z', colors.toe, edge(2.7, '#af7651'));
  path(ear, 'M-23-1 Q-22-20-9-24 Q3-29 17-11 Q2-19-3-15 Q-11-8-13 9 Z', '#fff2dd', { opacity: .62 });
  return motion => set(ear, { transform: `translate(${x} ${y}) rotate(${round(tilt + motion)}) scale(${size})` });
}

function makeEye(head, colors, side, x, y, tilt, size) {
  const eye = group(head, `eye-${side}`, { transform: `translate(${x} ${y}) rotate(${tilt}) scale(${size})` });
  const browPath = side === 'near' ? 'M-14 -28 Q-5 -39 8 -33' : 'M-8 -33 Q5 -40 14 -29';
  const brow = path(eye, browPath, 'none', { ...edge(7.5, stripe), 'data-part': 'brow' });
  const screenEye = add(eye, 'ellipse', { cx: 2, cy: 1.5, rx: 17.5, ry: 16.3, fill: '#fff0d4', ...edge(2.6), 'data-part': 'screen-eye' });
  const open = group(eye, 'open-eye');
  add(open, 'ellipse', { rx: 14.6, ry: 17.4, fill: colors.eye, ...edge(2.8) });
  add(open, 'ellipse', { cx: -3.5, cy: -5.6, rx: 3.8, ry: 4.4, fill: '#fffdf5' });
  add(open, 'circle', { cx: 4.3, cy: 5.2, r: 1.75, fill: '#f3be88' });
  const lid = path(eye, '', 'none', { ...edge(7.8), 'data-part': 'closed-eye' });
  return (blink, sleep, gazeX, gazeY, alert, play, gaming, thinking) => {
    const closing = Math.max(blink, sleep, play);
    const openAmount = 1 - ease(closing, .51, .93);
    const height = 1 - .84 * closing;
    const browLift = (side === 'near' ? 8 * thinking : 0) + 2.2 * alert;
    set(brow, { transform: `translate(0 ${round(-browLift)})`, opacity: round(1 - .39 * sleep) });
    set(screenEye, { transform: `scale(1 ${round(height)})` });
    show(screenEye, gaming * openAmount);
    set(open, { transform: `translate(${xy(gazeX, gazeY)}) scale(${xy(1 - .27 * gaming, height * (1 - .19 * gaming))})` });
    show(open, openAmount);
    const spread = mix(13, 21, play);
    set(lid, { d: `M${xy(-spread, 4)} Q-2 ${round(-9 + 15 * sleep - 20 * play)} ${xy(spread, 0)}`,
      'stroke-width': round(mix(4.8, 8, play)) });
    show(lid, ease(closing, .51, .93));
  };
}

function makeFace(head, colors) {
  const nearEar = makeEar(head, colors, 'near', 194, 102, -19, 1.08);
  const farEar = makeEar(head, colors, 'far', 386, 77, 15, .92);
  const ruff = `M183 151 C194 101 234 68 288 63 C344 57 390 70 416 106 C429 123 434 142 434 155
    Q449 165 452 176 Q453 184 440 181 Q456 199 451 209 Q448 216 436 212 Q439 232 427 238 Q419 243 410 234
    C400 253 368 271 333 271 Q313 277 286 272 C255 272 223 261 207 245 Q195 253 185 246 Q173 240 178 222
    Q163 228 157 218 Q152 208 169 190 Q155 192 155 182 Q159 171 183 151 Z`;
  path(head, ruff, colors.cream, { 'data-part': 'cheek-ruff' });
  path(head, `M183 151 C194 101 234 68 288 63 C344 57 390 70 416 106 C429 123 434 142 434 155
    Q441 161 446 171 Q437 175 428 169 C418 193 409 207 393 208 C373 209 364 187 351 174
    C333 156 304 152 283 168 C267 177 258 201 239 213 C219 227 194 217 184 196 Q173 188 161 184 Q160 175 183 151 Z`, colors.fur);
  path(head, 'M197 141 C216 99 259 76 304 71 Q355 66 388 91 Q351 76 308 80 Q242 85 208 145 Z', '#ffcf76', { opacity: .52 });
  path(head, 'M172 215 Q183 210 190 215 Q183 230 192 241 Q180 244 179 221 Q169 225 163 220 Z M216 245 Q240 261 277 262 Q327 272 375 254 Q365 269 333 271 Q312 278 286 272 Q242 274 216 245 Z', '#d7a47a', { opacity: .44 });
  path(head, ruff, 'none', edge(6));
  const stripes = group(head, 'head-stripes');
  for (const d of [
    'M283 66 Q305 61 320 64 C332 73 340 90 340 108 Q340 113 335 111 C317 91 299 76 283 66 Z',
    'M280 83 Q310 70 344 80 Q350 83 346 87 Q315 85 285 91 Q275 93 280 83 Z',
    'M177 162 C188 148 201 140 221 137 Q228 137 224 143 Q203 162 182 175 Q172 176 177 162 Z',
    'M182 190 Q195 178 233 172 Q240 172 235 178 Q214 196 193 205 Q181 203 182 190 Z',
    'M199 218 Q215 204 240 194 Q247 192 242 200 Q230 219 215 228 Q207 229 199 218 Z',
    'M432 154 C424 141 418 134 398 133 Q392 134 397 140 Q414 155 432 166 Q438 167 432 154 Z',
    'M439 183 Q428 173 397 167 Q391 166 395 173 Q412 192 432 197 Q440 197 439 183 Z',
    'M426 211 Q413 200 390 190 Q384 189 389 196 Q399 216 414 220 Q421 223 426 211 Z',
  ]) path(stripes, d, stripe);
  const leftEye = makeEye(head, colors, 'near', 249, 147, -5, 1.03);
  const rightEye = makeEye(head, colors, 'far', 369, 137, -5, .99);
  const muzzle = group(head, 'muzzle');
  path(muzzle, 'M301 164 Q310 158 327 158 Q333 159 332 163 C330 169 323 174 318 175 Q314 176 307 171 Q300 168 301 164 Z', '#64402c', { ...edge(3.2), 'data-part': 'nose' });
  path(muzzle, 'M306 164 Q317 160 327 162 Q320 166 311 167 Z', '#cf9365', { opacity: .78 });
  const smile = path(muzzle, 'M317 175 Q319 186 315 189 M284 184 Q292 198 315 189 Q337 193 350 180', 'none',
    { ...edge(3.8), 'data-part': 'closed-smile' });
  const sleepyMouth = path(muzzle, 'M317 175 Q319 184 315 189 Q306 194 300 190 M315 189 Q324 193 333 187', 'none',
    { ...edge(3.5), 'data-part': 'sleepy-mouth' });
  const grin = group(muzzle, 'pounce-grin');
  path(grin, 'M317 175 Q319 182 315 185', 'none', edge(3.7));
  path(grin, 'M277 181 Q292 193 315 182 Q335 189 354 175 C353 207 337 235 318 237 C294 238 283 212 277 181 Z', '#743b31', edge(4.7));
  path(grin, 'M292 214 C303 204 315 207 321 211 Q332 202 343 207 C338 221 330 232 317 233 Q301 233 292 214 Z', '#ef9786');
  path(grin, 'M302 217 Q312 211 320 216', 'none', edge(2.2, '#ffc1a8'));
  path(grin, 'M283 187 Q289 191 296 192 Q294 206 290 201 Q285 195 283 187 Z M336 187 Q344 184 350 181 Q349 193 343 199 Q340 201 336 187 Z', '#fff5e3');
  const speech = group(muzzle, 'speech-mouth');
  path(speech, 'M317 175 Q319 184 315 188', 'none', edge(3.7));
  const opening = path(speech, '', '#72382c', edge(4));
  const tongue = path(speech, '', '#ee937d');
  const teeth = path(speech, '', '#fff0d4');
  const drawMouth = ({ open, wide, round: curl }, play = 0, thought = 0, sleep = 0) => {
    const grinAlpha = ease(play, .04, .64);
    const speechAlpha = ease(open, .04, .16);
    const closedAlpha = 1 - Math.max(grinAlpha, speechAlpha);
    show(smile, closedAlpha * (1 - sleep));
    show(sleepyMouth, closedAlpha * sleep);
    set(smile, { d: `M317 175 Q319 184 315 189 M284 ${round(184 + 3 * thought)} Q296 201 315 189 Q336 196 350 ${round(180 + 4 * thought)}` });
    show(grin, grinAlpha);
    set(grin, { transform: `translate(0 185) scale(1 ${round(.62 + .38 * play)}) translate(0 -185)` });
    show(speech, speechAlpha);
    const left = 287 - 5 * wide + 12 * curl;
    const right = 347 + 6 * wide - 11 * curl;
    const depth = 11 + 29 * open;
    set(opening, { d: `M${xy(left, 187)} Q300 199 315 188 Q333 195 ${xy(right, 182)}
      C${xy(right - 1, 190 + depth, left + 10, 196 + depth, left, 187)} Z` });
    set(tongue, { d: `M${xy(left + 8, 188 + .59 * depth)} Q316 ${round(180 + .43 * depth)} ${xy(right - 8, 184 + .63 * depth)}
      Q317 ${round(197 + .94 * depth)} ${xy(left + 8, 188 + .59 * depth)} Z` });
    set(teeth, { d: `M${xy(left + 3, 190)} Q${xy(left + 8, 194, left + 16, 194)} Q${xy(left + 10, 207, left + 3, 190)} Z
      M${xy(right - 10, 189)} L${xy(right - 4, 186)} Q${xy(right - 5, 201, right - 10, 189)} Z` });
    show(teeth, ease(open, .46, .71) * (1 - .9 * curl));
  };
  return { nearEar, farEar, leftEye, rightEye, drawMouth };
}

const rest = [0, 0, 0, 0, 0, 0, [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];
// x travel, rump y, shoulder y, head x, head y, head angle, then four paw
// offsets [x, y, angle]. Paw y=0 keeps its neutral floor height.
const pounceFrames = [
  [.38, rest],
  [.51, [-8, -8, 39, 3, 42, 12, [12, 0, 0], [9, 0, 0], [-4, 0, 0], [-2, 0, 0]]],
  [.555, [-8, -8, 39, 3, 42, 12, [12, 0, 0], [9, 0, 0], [-4, 0, 0], [-2, 0, 0]]],
  [.60, [13, -17, -11, 6, -15, -5, [38, -31, -17], [40, -26, -19], [0, -7, 15], [2, -12, 19]]],
  [.655, [33, -29, -26, 13, -35, -7, [63, -49, -30], [65, -38, -26], [18, -33, 17], [23, -29, 22]]],
  [.72, [39, -11, 11, 8, 11, 7, [63, 0, 0], [65, 0, 0], [33, -13, 12], [35, -10, 8]]],
  [.765, [37, 5, 33, 4, 29, 10, [63, 0, 0], [65, 0, 0], [36, 0, 0], [36, 0, 0]]],
  [.82, [29, 1, 9, 3, 9, 3, [63, 0, 0], [43, -15, 11], [33, 0, 0], [18, -12, -9]]],
  [.89, [15, 0, -3, 1, -3, -2, [32, -15, 8], [0, 0, 0], [19, -11, -9], [0, 0, 0]]],
  [.97, rest],
];

function pounceAt(phase) {
  const next = pounceFrames.findIndex(([end]) => phase <= end);
  if (next <= 0) return rest;
  const [start, from] = pounceFrames[next - 1];
  const [end, to] = pounceFrames[next];
  const blend = ease(phase, start, end);
  return from.map((value, i) => Array.isArray(value) ?
    value.map((axis, j) => mix(axis, to[i][j], blend)) : mix(value, to[i], blend));
}

function pounceStage(phase) {
  if (phase < .38) return 'flick';
  if (phase < .555) return 'crouch';
  if (phase < .72) return 'spring';
  if (phase < .8) return 'land';
  return 'recover';
}

export class IllustratedEmberArt {
  #rig;
  #speaking = false;
  #gaming = false;
  #mouth = still;

  constructor(mount) {
    const prefix = `illustrated-ember-${++instances}-`;
    this.svg = add(mount, 'svg', { class: 'cartoon-svg illustrated-ember-art', role: 'img', 'aria-label': 'Illustrated tiger' });
    const colors = palette(this.svg, prefix);
    const shadow = add(this.svg, 'ellipse', { cx: 290, cy: 422, rx: 176, ry: 13, fill: '#3e291b', opacity: .28, 'data-part': 'ground-shadow' });
    const tail = makeTail(this.svg, colors);
    const { shoulders, rump } = makeTorso(this.svg, colors);
    const backNear = makeLeg(this.svg, colors, prefix, 'paw-back-near', 171, 395, .75, .58, true);
    const backFar = makeLeg(this.svg, colors, prefix, 'paw-back-far', 408, 393, .73, .57, true);
    const frontFar = makeLeg(this.svg, colors, prefix, 'paw-front-far', farForepawX, 385, .86, .93, true, false);
    const frontNear = makeLeg(this.svg, colors, prefix, 'paw-front-near', nearForepawX, 392, .92, 1, false);
    const { scarf, ties } = makeScarf(this.svg, colors);
    this.headElement = group(this.svg, 'head');
    const face = makeFace(this.headElement, colors);
    this.anchors = {
      mouth: add(this.headElement, 'g', { 'data-anchor': 'mouth', 'aria-hidden': 'true', transform: `translate(${xy(...mouthAnchor)})` }),
      plaster: add(this.headElement, 'g', { 'data-anchor': 'plaster', transform: 'translate(280 108) rotate(-17) scale(.67)' }),
      headwear: add(this.headElement, 'g', { 'data-anchor': 'headwear', 'aria-hidden': 'true', transform: 'translate(112 -8)' }),
    };
    const glasses = illustratedProps.glasses(this.headElement, 249, 149, 369, 140, 23);
    const thinkingPaw = makeThinkingPaw(this.svg, colors);
    const props = group(this.svg, 'work-props', { 'aria-hidden': 'true', 'pointer-events': 'none' });
    const thought = illustratedProps.thought(props);
    set(thought.group, { transform: 'translate(457 63) scale(1.16) translate(-396 -88)' });
    const laptop = illustratedProps.laptop(props);
    set(laptop, { transform: 'translate(312 325) scale(1.08 0.73) translate(-200 -288)' });
    const monitor = illustratedProps.monitor(props, colors.defs, prefix);
    set(monitor.group, { transform: 'translate(449 224) scale(0.94) translate(-413 -216)' });
    const gamepad = illustratedProps.gamepad(props);
    monitor.draw(0, 0, 0);
    gamepad.draw(0, 0);
    const tools = Object.fromEntries(toolActions.map(action => [action, illustratedProps.tool(props, action)]));
    const playArm = path(props, '', 'none', { ...edge(48), 'data-part': 'play-arm-front' });
    const playArmFur = path(props, '', 'none', edge(38, colors.fur));
    const playStripe = path(props, '', 'none', { ...edge(38, stripe), 'stroke-linecap': 'butt' });
    const mug = illustratedProps.mug(props);
    const snackbar = illustratedProps.snackbar ? illustratedProps.snackbar(props) : null;
    const punchingBag = illustratedProps.punchingBag ? illustratedProps.punchingBag(props) : null;
    const dumbbell = illustratedProps.dumbbell ? illustratedProps.dumbbell(props) : null;
    const musicNotes = illustratedProps.musicNotes ? illustratedProps.musicNotes(props) : null;
    // Keep prop grips in front of Ember's cheeks.
    const playPaw = group(props, 'play-paw-grip');
    path(playPaw, 'M-16 8 C-20 -4 -12 -16 2 -16 C16 -16 22 -4 18 8 C14 18 -12 18 -16 8 Z', colors.fur, edge(4.2));
    path(playPaw, 'M-7 -12 Q-4 -4 -5 4 M4 -13 Q7 -4 6 4', 'none', edge(2.4, stripe));
    const highfivePaw = makeHighfivePaw(props, colors);
    this.#rig = { shadow, tail, shoulders, rump, backNear, backFar, frontNear, frontFar, scarf, ties, thinkingPaw,
      glasses, thought, laptop, monitor, gamepad, tools, mug, playArm, playArmFur, playStripe, snackbar, punchingBag, dumbbell, musicNotes, playPaw, highfivePaw, ...face };
    this.draw();
  }

  draw(pose = {}, { view = 'upper', scene, activity, workFrom, speaking = false, reducedMotion = false, hidden = false, previewBase } = {}) {
    const frozen = reducedMotion || hidden;
    const phase = unit(activity?.phase);
    const gain = frozen || speaking || !Number.isFinite(activity?.phase) ? 0 : unit(activity.intensity);
    const pounce = activity?.action === 'pounce' && !frozen && !speaking && Number.isFinite(activity.phase);
    const basePose = pounce ? previewBase?.pose ?? pose : pose;
    const observedActivity = pounce ? previewBase?.activity : activity;
    const baseActivity = workFrom ?? observedActivity;
    const baseScene = pounce ? previewBase?.scene : scene;
    const move = pounce ? pulse(phase, 0, .08, .89, 1) * gain : 0;
    const ambient = 1 - move;
    const action = baseActivity?.action;
    const usableActivity = !frozen && !speaking && Number.isFinite(baseActivity?.phase);
    const activityGain = usableActivity ? ambient * unit(baseActivity.intensity) : 0;
    const activityPhase = unit(baseActivity?.phase);
    const thinking = action === 'thinking' ? activityGain : 0;
    const toolAction = toolActions.includes(action);
    const working = action === 'typing' || toolAction ? activityGain : 0;
    const gaming = action === 'game' ? activityGain : 0;
    const sipping = action === 'sip' ? activityGain : 0;
    const cup = illustratedProps.sipPose(activityPhase);
    const sipGrip = sipping * cup.hold;
    const sipNod = sipping * cup.lift;
    const five = action === 'highfive' ? illustratedProps.highfivePose(activityPhase) : { raise: 0, tap: 0 };
    const reach = five.raise * activityGain;
    const highfive = ease(reach, 0, .4);
    const snacking = action === 'snack' ? activityGain : 0;
    const bagging = action === 'bag' ? activityGain : 0;
    const lifting = action === 'lift' ? activityGain : 0;
    const jamming = action === 'jam' ? activityGain : 0;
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
    const gameTime = baseActivity?.gameProgress?.elapsed;
    const roadPhase = Number.isFinite(gameTime) && gameTime >= 0 ? (gameTime % 4800) / 4800 : activityPhase;
    const steer = pulse(activityPhase, 0, .13, .22, .40) + pulse(activityPhase, .62, .7, .75, .86);
    const press = pulse(activityPhase, .27, .39, .47, .61) + pulse(activityPhase, .78, .87, .92, 1);
    const wave = Math.sin(2 * Math.PI * activityPhase);
    const keys = Math.sin(12 * Math.PI * activityPhase);
    const breathe = frozen ? 0 : unit(basePose.breath, -1) * ambient;
    const turn = frozen ? 0 : unit(basePose.turn) * ambient;
    const glance = frozen ? 0 : unit(basePose.glance) * ambient;
    const sleep = frozen || speaking ? 0 : Math.max(unit(basePose.tuck), action === 'sleep' ? unit(baseActivity.intensity) : 0) * ambient;
    const waiting = !hidden && !speaking && observedActivity?.action === 'wait' && unit(observedActivity.intensity) > 0 ? ambient : 0;
    const blink = frozen ? 0 : unit(basePose.blink) * ambient;
    const character = frozen ? null : basePose.personality;
    const question = !frozen && !speaking && baseScene === 'tap' && observedActivity?.action === 'tap'
      ? pulse(unit(observedActivity.phase), .02, .19, .45, .87) : 0;
    const [travel, hip, chest, lean, nod, tilt, near, far, rear, rearFar] = pounceAt(pounce ? phase : 0);
    const canCelebrate = !speaking && !hidden && !pounce && !sleep && !waiting && baseScene !== 'wait' &&
      baseScene !== 'tap' && (!action || action === 'none');
    const personality = character?.cue === 'completed' && !canCelebrate ? null : character;
    const celebration = personality?.cue === 'completed' ? pulse(unit(personality.progress), .47, .64, .71, .98) : 0;
    const hop = -8 * celebration;
    const hips = hip * gain + 1.2 * breathe + 3 * sleep + hop;
    const shoulderY = chest * gain + 3 * breathe + 28 * sleep + hop;
    const x = travel * gain;
    const pitch = (shoulderY - hips) / 152;
    const headX = x + lean * gain + 4 * turn + 15 * sleep + 9 * gaming + (12 * bagPunch - 5 * bagWind) * bagging + 5 * jamSway * jamEnv * jamming;
    const headY = nod * gain + (2.8 - 1.4 * sleep) * breathe + 114 * sleep - 6 * waiting - 4 * thinking +
      (8 + 1.4 * wave) * working + (6 + 1.5 * press) * gaming + (4 * snackChomp + 2 * snackEat) * snacking +
      4 * bagPunch * bagging + (4 * liftPress - 2 * liftProud) * lifting + (8 * Math.abs(jamBeat) - 2) * jamEnv * jamming + (personality?.nod ?? 0) - 8 * question + 4 * sipNod + 3 * five.tap * activityGain + hop;
    const headTilt = tilt * gain + 4 * turn + 6 * sleep - 2.5 * waiting + (-6 + 1.5 * wave) * thinking +
      (2 + wave) * working + (8 + 1.8 * steer - 1.4 * press) * gaming + (-3 * snackPull * snackTear + 3 * snackChomp) * snacking +
      (5 * bagPunch - 3.5 * bagWind) * bagging + (-4.5 * liftPress + 3 * liftProud) * lifting + 7.5 * jamSway * jamEnv * jamming + (personality?.tilt ?? 0) + 3 * sipNod;
    const [mouthX, mouthY] = rotate(mouthAnchor[0] - 287, mouthAnchor[1] - 242, headTilt);
    const cupX = mix(351, 287 + headX + mouthX + 12, cup.lift);
    const cupY = mix(326, 242 + headY + mouthY + 34, cup.lift);
    // The Head view has opened out before the first flick begins.
    const pounceFlick = pounce ? gain * (pulse(phase, .083, .128, .15, .222) + pulse(phase, .226, .288, .314, .374)) : 0;
    const tailTrail = pounce ? gain * (.32 * pulse(phase, .55, .65, .71, .84)) : 0;
    const personalityJoy = (personality?.cue === 'pet' ? 1 : personality?.cue === 'completed' ? celebration : .61) * (personality?.joy ?? 0);
    const play = Math.max(pounce ? gain * pulse(phase, .616, .684, .76, .873) : 0, snackJoy * .85 * snacking, bagProud * .85 * bagging, liftProud * .9 * lifting, .72 * jamEnv * jamming, personalityJoy, .98 * reach, .95 * celebration);
    const close = view === 'head';
    const reveal = pounce && gain ? pulse(phase, 0, .081, .86, 1) : 0;
    const sleepRoom = ease(sleep, .02, .75);
    const anyPlay = Math.max(snacking, bagging, lifting, jamming, sipGrip, reach);
    const wide = close ? Math.max(reveal, .35 * thinking, .4 * working, .89 * sleepRoom, gaming, anyPlay) : 1;
    const { tail, shadow, shoulders, rump, frontNear, frontFar, backNear, backFar, scarf, ties, nearEar, farEar, leftEye, rightEye,
      drawMouth, thinkingPaw, glasses, thought, laptop, monitor, gamepad, tools, mug, playArm, playArmFur, playStripe, snackbar, punchingBag, dumbbell, musicNotes, playPaw, highfivePaw } = this.#rig;
    const tailVisibility = close ? Math.max(ease(Math.max(reveal, gaming), .1, .52), ease(wide, .92, .99), ease(sleepRoom, .36, .78)) : 1;
    tail(x, hips, pounceFlick - tailTrail + .45 * bagPunch * bagging + .35 * jamSway * jamEnv * jamming, breathe, tailVisibility, sleep);
    const compression = .19 * sleep;
    const torsoShift = hips - pitch * 136 + 367 * compression;
    const bellyBase = 412;
    const bellyOverrun = (1 - compression) * bellyBase + pitch * (pitch > 0 ? 362 : 216) + torsoShift - 415;
    // Keep the shoulder line while drawing the lower chest up into the seated landing.
    const torsoTuck = pounce ? Math.max(0, bellyOverrun) / (bellyBase - 272) : 0;
    set(shoulders, { transform: `matrix(${xy(1, pitch, 0, 1 - compression - torsoTuck, x, torsoShift + 272 * torsoTuck)})` });
    set(rump, { transform: `translate(${xy(x, hips + 360 * compression)}) scale(1 ${round(1 - compression)})` });
    const drawPaw = (paw, [dx, dy, angle], rootY, reachX = 0, reachY = 0, reachAngle = 0, visibility = 1) =>
      paw(dx * gain + reachX, dy * gain + reachY + hop, angle * gain + reachAngle, x, rootY, visibility);
    const nearTap = Math.max(0, keys), farTap = Math.max(0, -keys);
    const nearPlayX = (mix(16, -26, snackPull) * snackTear) * snacking + (16 - 8 * bagPunch) * bagGuard * bagging + 0;
    const nearPlayY = (-126 - 12 * snackPull) * snackTear * snacking - (96 + 8 * bagPunch) * bagGuard * bagging - 54 * jamTapL * jamEnv * jamming;
    const nearPlayA = (-14 - 16 * snackPull) * snackTear * snacking - 18 * bagGuard * bagging - 16 * jamTapL * jamEnv * jamming;
    drawPaw(frontNear, near, shoulderY + 68 * compression, -4 * thinking + 12 * working + 71 * sleep + (50 + 4 * steer) * gaming + nearPlayX,
      -144 * thinking + (-86 - 8 * nearTap) * working + 4 * sleep - (58 - 7 * steer) * gaming + nearPlayY,
      33 * thinking - 23 * working - 23 * sleep - 16 * gaming + nearPlayA, 1 - ease(thinking, .42, .78));
    const farX = toolAction ? 43 + 3 * wave : 15;
    const farY = toolAction ? -91 + 3 * wave : -85 - 8 * farTap;
    const farPlayX = (mix(16, 4, snackEat) * snackHold) * snacking
      + (mix(28 - 18 * bagWind, 97, bagPunch) * bagGuard) * bagging
      + (mix(48, 86 + liftShake, liftPress) * liftHold) * lifting;
    const farPlayY = (mix(-96, -138 - 6 * snackChomp, snackEat) * snackHold) * snacking
      + (mix(-106 + 8 * bagWind, -148, bagPunch) * bagGuard) * bagging
      + (mix(-112, -216 + liftShake * .5, liftPress) * liftHold) * lifting
      - 54 * jamTapR * jamEnv * jamming;
    const farPlayA = (-20 - 14 * snackEat) * snackHold * snacking
      + mix(-14, 24, bagPunch) * bagGuard * bagging
      + mix(-10, 6, liftPress) * liftHold * lifting
      + 16 * jamTapR * jamEnv * jamming;
    const propGrip = Math.max(sipGrip, snacking * snackHold, lifting * liftHold);
    drawPaw(frontFar, far, hips + pitch * (349 - 136) + 52 * compression, farX * working + 20 * sleep + (18 - 3 * press) * gaming + farPlayX,
      farY * working + 3 * sleep - (57 - 7 * press) * gaming + farPlayY, (toolAction ? 16 : 23) * working + 18 * sleep + 15 * gaming + farPlayA, 1 - Math.max(propGrip, highfive));
    drawPaw(backNear, rear, hips + 70 * compression, 22 * sleep, -1 * sleep, -24 * sleep);
    drawPaw(backFar, rearFar, hips + 70 * compression, -6 * sleep, -1 * sleep, 21 * sleep);

    set(this.headElement, { transform: `translate(${xy(headX, headY)}) rotate(${round(headTilt)} 287 242)` });
    set(scarf, { transform: `translate(${xy(headX - 2 * turn - 16 * sleep, headY - 72 * sleep)}) rotate(${round(headTilt * .81)} 287 242)` });
    set(ties, { transform: `rotate(${round(2.7 * breathe - 15 * tailTrail + 8 * jamSway * jamEnv * jamming)} 202 250)` });
    nearEar(-2.6 * breathe + 5.8 * sleep - 4 * turn + 12 * tailTrail - (9 + 2 * wave) * thinking + 6 * bagPunch * bagging + 8 * jamBeat * jamEnv * jamming - 17 * question);
    farEar(1.8 * breathe - 8 * glance - 5.5 * sleep + 9 * tailTrail + 4 * thinking - 6 * bagPunch * bagging - 8 * jamBeat * jamEnv * jamming + 10 * question);
    const alert = Math.max(waiting, question, .45 * Number(baseScene === 'work'));
    const thoughtfulGlance = pulse(activityPhase, .24, .36, .51, .67) * thinking;
    const gazeX = 3.8 * thoughtfulGlance + (toolAction ? 5 : 1) * working + (9.5 + steer) * gaming
      + 6.5 * bagGuard * bagging + 3.5 * liftHold * lifting + 2.2 * snackHold * snacking + 2.8 * jamSway * jamEnv * jamming + 3.7 * (personality?.look ?? 0);
    const gazeY = -2.4 * thinking - 3.2 * thoughtfulGlance + (toolAction ? 4.5 : 9) * working + 3.1 * gaming
      - 1.5 * bagGuard * bagging - 5 * liftPress * lifting + (3.2 * snackHold - 2 * snackEat) * snacking;
    leftEye(blink, sleep, 2.1 * glance + gazeX, gazeY, alert, play, gaming, thinking);
    rightEye(blink, sleep, 1.8 * glance + gazeX, gazeY, alert, play, gaming, thinking);
    this.#speaking = speaking && !hidden;
    if (!this.#speaking) this.#mouth = still;
    const chewMouth = !this.#speaking && snackChomp > .05
      ? { open: snackChomp * .8, wide: snackChomp * .25, round: snackChomp * .35 }
      : this.#mouth;
    drawMouth(chewMouth, play, thinking, sleep);
    if (snackbar) {
      show(snackbar.group, snacking * snackHold);
      if (snacking) {
        const sx = farForepawX + farPlayX - 16;
        const sy = 374 + farPlayY + 2;
        set(snackbar.group, { transform: `translate(${xy(sx, sy)}) rotate(${round(-12 - 14 * snackEat)}) scale(.94)` });
        snackbar.draw(activityPhase);
      }
    }
    if (punchingBag) {
      show(punchingBag.group, bagging);
      if (bagging) {
        set(punchingBag.group, { transform: 'translate(464 118) scale(1.06)' });
        punchingBag.draw(activityPhase);
      }
    }
    if (dumbbell) {
      show(dumbbell.group, lifting * liftHold);
      if (lifting) {
        const dx = farForepawX + farPlayX;
        const dy = 385 + farPlayY - 12;
        set(dumbbell.group, { transform: `translate(${xy(dx, dy)}) rotate(${round(-12 + 12 * liftPress + liftShake * .9)}) scale(.96)` });
        dumbbell.draw(activityPhase);
      }
    }
    show(mug, sipGrip);
    show(playArm, propGrip);
    show(playArmFur, propGrip);
    show(playStripe, propGrip);
    highfivePaw(reach, five.tap, highfive);
    if (sipGrip) set(mug, { transform: `translate(${xy(cupX, cupY)}) rotate(${round(cup.angle)}) scale(.87)` });
    show(playPaw, propGrip);
    if (propGrip > .01) {
      const pawX = sipping ? cupX + 23 : farForepawX + farPlayX;
      const pawY = sipping ? cupY - 16 : (snacking ? 392 : 379) + farPlayY;
      const angle = sipping ? -16 : snacking ? -14 - 10 * snackEat : -10 + 12 * liftPress;
      const curve = [[farForepawX, 306], [farForepawX + 24, 305],
        [mix(farForepawX, pawX, .7) + 10, mix(306, pawY, .7)], [pawX, pawY + 5]];
      const d = segment(curve);
      set(playArm, { d });
      set(playArmFur, { d });
      set(playStripe, { d: tailBand(curve, .39, .53) });
      set(playPaw, { transform: `translate(${xy(pawX, pawY)}) rotate(${round(angle)})${sipping ? ' scale(.74)' : ''}` });
    }
    if (musicNotes) {
      show(musicNotes.group, jamming * jamEnv);
      if (jamming) {
        set(musicNotes.group, { transform: 'translate(300 198) scale(1.02)' });
        musicNotes.draw(activityPhase);
      }
    }
    thinkingPaw(thinking, headX, headY, headTilt);
    show(thought.group, ease(thinking, .16, .84));
    thought.draw(thinking ? activityPhase : 0);
    show(laptop, ease(working, .14, .82));
    show(glasses, ease(working, .22, .82));
    const gameReveal = ease(gaming, .19, .78);
    show(monitor.group, gameReveal);
    show(gamepad.group, gameReveal);
    set(gamepad.group, { transform: `translate(${xy(330 + 2 * steer * gaming, 358 + press * gaming)}) rotate(${round(4 * (press - steer) * gaming)}) scale(1.14)` });
    if (gaming || this.#gaming) {
      monitor.draw(gaming ? roadPhase : 0, steer * gaming, press * gaming);
      gamepad.draw(steer * gaming, press * gaming);
    }
    this.#gaming = gaming > 0;
    for (const [name, tool] of Object.entries(tools)) {
      const active = name === action ? working : 0;
      show(tool.group, ease(active, .45, .90));
      set(tool.group, { transform: `translate(${xy(farForepawX + far[0] * gain + farX * active + 4, 385 + far[1] * gain + farY * active - 3)}) rotate(${round(18 + 7 * wave * active)}) scale(.9)` });
      tool.draw(active ? activityPhase : 0);
    }
    set(shadow, { cx: round(290 + x * .58), opacity: round(.28 - .11 * ease(-(hips - hop), 0, 29)), rx: round(176 + 9 * ease(shoulderY - hop, 8, 40)) });

    const hasHat = this.anchors.headwear.childElementCount > 0;
    // Account for the leading ear or a tall seasonal hat as the head lifts and tilts.
    const upperEdge = hasHat ? -34 : 24;
    const upperLeft = rotate(152 - 287, upperEdge - 242, headTilt)[1];
    const upperRight = rotate(428 - 287, upperEdge - 242, headTilt)[1];
    const safeTop = 242 + headY - hop + Math.min(upperLeft, upperRight) - 17;
    const top = Math.min(mix(mix(15, 13, wide), 69, sleep), safeTop) - 24 * ease(lifting, .04, .22);
    const left = mix(131, close ? 18 : 12, wide);
    const width = mix(333, close ? 497 : 504, wide) + (close ? 18 * thinking * (1 - wide) : 0) + Math.max(58 * ease(bagging, .04, .22), 52 * ease(lifting, .04, .22));
    const roomForMonitor = ease(gaming, .01, .19);
    const bottom = close ? mix(326, 432, Math.max(reveal, working, sleepRoom, gaming, anyPlay)) + 6 * Math.max(sleepRoom, gaming) : 443;
    const visibleScene = !pounce && scene !== 'preview' && gaming >= .78 ? 'game' : 'none';
    set(this.svg, {
      viewBox: xy(left, top, mix(width, 657 - left, roomForMonitor), bottom - top),
      role: this.anchors.plaster.childElementCount ? 'group' : 'img',
      'data-idle-scene': visibleScene,
      'data-attention-pose': waiting ? 'wait' : 'none',
      'data-pounce-stage': pounce && gain > 0 && phase > 0 && phase < 1 ? pounceStage(phase) : 'idle',
    });
    return visibleScene;
  }

  setMouth(viseme) {
    if (!this.#speaking) return;
    const open = unit(viseme?.open);
    this.#mouth = open ? { open, wide: unit(viseme?.wide), round: unit(viseme?.round) } : still;
    this.#rig.drawMouth(this.#mouth);
  }

  destroy() {
    this.svg.remove();
  }
}
