import { illustratedProps } from './props.mjs';

const svgNamespace = 'http://www.w3.org/2000/svg';
const ink = '#463332';
const still = { open: 0, wide: 0, round: 0 };
const unit = (value, min = 0, max = 1) => Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : 0;
const round = value => Math.round(value * 1000) / 1000;
const mix = (from, to, amount) => from + (to - from) * amount;
const xy = (...values) => values.map(round).join(' ');
const edge = (width = 4.7, stroke = ink) => ({ stroke, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
const tools = ['search', 'edit', 'test'];
const playActions = new Set(['snack', 'bag', 'lift', 'jam', 'highfive']);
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
  const paint = (name, stops, direction = {}) => {
    const id = prefix + name;
    const gradient = add(defs, 'linearGradient', { id, x1: '17%', y1: '7%', x2: '76%', y2: '91%', ...direction });
    stops.forEach(([offset, color]) => add(gradient, 'stop', { offset, 'stop-color': color }));
    return `url(#${id})`;
  };
  const horizontal = { x1: '0%', y1: '0%', x2: '100%', y2: '0%' };
  return {
    defs,
    face: paint('face', [[0, '#e3d4ca'], [.49, '#cbbab2'], [1, '#ac9894']]),
    body: paint('body', [[0, '#cbb9b0'], [.58, '#ac9b98'], [1, '#8e7c7e']]),
    paw: paint('paw', [[0, '#e2cdc2'], [.55, '#cab4ac'], [1, '#a08a86']]),
    outerEar: paint('outer-ear', [[0, '#e3cdc4'], [.57, '#bca8a3'], [1, '#988587']]),
    ear: paint('ear', [[0, '#ffd0bb'], [.57, '#f3a89a'], [1, '#d9827d']]),
    pink: paint('pink', [[0, '#ffcab6'], [.55, '#f2a59a'], [1, '#cf807c']]),
    cream: paint('cream', [[0, '#fff0d9'], [.55, '#f3dac2'], [1, '#dfbca8']]),
    mug: paint('mug', [[0, '#acc775'], [.53, '#8ca852'], [1, '#647f44']], { x2: '95%' }),
    eye: paint('eye', [[0, '#312421'], [.59, '#4d3025'], [1, '#906046']]),
    nearWhiskers: paint('near-whiskers', [[0, '#be9a87'], [.24, '#aa8371'], [.44, '#614b42'], [1, '#614b42']], horizontal),
    farWhiskers: paint('far-whiskers', [[0, '#59433d'], [.39, '#59433d'], [.66, '#aa8371'], [1, '#be9a87']], horizontal),
  };
}

function makeTail(parent, colors) {
  const tail = group(parent, 'tail');
  const curve = 'M142 343 C101 354 65 336 62 302 C59 274 82 245 75 225 C70 209 55 204 44 211 Q36 216 33 226';
  path(tail, curve, 'none', edge(21));
  path(tail, curve, 'none', edge(13, colors.pink));
  path(tail, 'M40 220 C52 201 78 212 77 236 M65 276 Q51 318 84 338', 'none', { ...edge(2.8, '#ffe0c9'), opacity: .63 });
  return tail;
}

function makeTorso(parent, colors) {
  const body = group(parent, 'body');
  path(body, 'M166 216 C145 227 131 250 123 280 C112 305 111 331 127 349 C145 369 176 370 196 365 C220 371 252 369 269 365 C297 371 321 356 326 336 C334 308 318 278 304 255 Q294 224 275 214 Z', colors.body, edge(5.2));
  path(body, 'M174 253 Q215 225 267 241 C293 258 306 296 288 337 Q276 362 250 365 C229 370 202 365 187 351 C163 329 156 283 174 253 Z', colors.cream);
  path(body, 'M186 322 C220 345 266 352 291 317 Q282 365 248 366 C220 367 195 362 183 345 Z', '#c99586', { opacity: .35 });
  path(body, 'M133 296 C151 283 173 293 187 311 Q202 330 195 356 Q159 372 131 351 Q116 336 121 316', colors.paw, edge(3.2, '#8e7775'));
  path(body, 'M292 304 Q318 302 324 324 Q326 344 309 356 Q291 366 271 357 C268 339 275 318 292 304 Z', colors.body);
  path(body, 'M274 350 Q290 329 310 344 Q322 351 319 360 Q315 368 294 366 L272 365 Q267 359 274 350 Z', colors.pink, edge(4.2));
  path(body, 'M295 351 Q304 355 302 364', 'none', edge(2.6, '#a75d55'));
  path(body, 'M133 357 C141 343 160 336 178 341 Q193 345 198 358 C202 367 189 370 163 369 Q141 370 133 365 Q130 363 133 357 Z', colors.pink, edge(4.5));
  path(body, 'M159 350 Q172 357 169 368 M178 349 Q188 355 185 367', 'none', edge(2.8, '#a75d55'));
  return body;
}

function makeEar(head, colors, side, x, y, tilt, size) {
  const ear = group(head, `ear-${side}`);
  // The paths converge near (0, 0), the attachment hidden by the cheek.
  path(ear, 'M5 8 C-18 25-60 28-91 8 C-122-12-123-56-101-84 C-80-112-43-124-17-108 C8-91 14-50 13-27 Q15-8 5 8 Z', colors.outerEar, edge(5.4));
  path(ear, 'M-1 1 C-29 21-62 19-87 2 C-113-20-111-53-92-78 C-75-101-47-109-26-96 C-8-84 2-59 3-32 Q6-10-1 1 Z', colors.ear, edge(2.7, '#ac7974'));
  path(ear, 'M-99-52 C-91-82-69-98-44-99 C-28-97-23-90-17-84 Q-39-95-56-86 Q-82-78-90-52 Z', '#ffd6bd', { opacity: .63 });
  path(ear, 'M-57-2 Q-38 8-20 1 Q-26-20-43-21 Q-53-19-47-9 Q-39 1-24 0', 'none', { ...edge(3.6, '#c67773'), opacity: .75 });
  return (turn, depth = 1) => set(ear, {
    transform: `translate(${xy(x, y)}) rotate(${round(tilt + turn)}) scale(${xy(size * depth, size)})`,
  });
}

function makeEye(head, colors, side, x, y, tilt, size) {
  const eye = group(head, `eye-${side}`, { transform: `translate(${xy(x, y)}) rotate(${tilt}) scale(${size})` });
  const browPath = side === 'near' ? 'M-12-25.5 Q-1-32.5 11-23.5' : 'M-11-23.5 Q1-32.5 12-25.5';
  const brow = path(eye, browPath, 'none', edge(3.5, '#ab9085'));
  const opening = group(eye, 'open-eye');
  add(opening, 'ellipse', { rx: 12, ry: 15.1, fill: colors.eye, ...edge(2.3, '#4a3027') });
  const gaze = group(opening, 'gaze');
  add(gaze, 'ellipse', { rx: 7.8, ry: 10.1, fill: '#3b2724' });
  add(gaze, 'ellipse', { cx: -3.2, cy: -4.6, rx: 3.05, ry: 3.45, fill: '#fffdf7' });
  add(gaze, 'circle', { cx: 3.8, cy: 4.7, r: 1.25, fill: '#f3c4a4' });
  const lid = path(eye, '', 'none', { ...edge(3.9), 'data-part': 'closed-eye' });
  return (blink, gazeX, gazeY, attention, sleep, smile, gaming) => {
    const closing = Math.max(blink, smile);
    const closed = ease(closing, .53, .97);
    const across = gaming * (side === 'near' ? 8 : 3.2);
    const width = size * (1 - (side === 'far' ? .19 : .05) * gaming);
    set(eye, { transform: `translate(${xy(x + across, y)}) rotate(${tilt}) scale(${xy(width, size)})` });
    set(brow, { transform: `translate(0 ${round(-2.1 * attention - 1.7 * smile)})`, opacity: round(.94 - .39 * sleep) });
    set(opening, { transform: `scale(1 ${round(1 + .055 * attention - .85 * closing)})` });
    set(gaze, { transform: `translate(${xy(gazeX, gazeY)})` });
    set(lid, { d: `M-11 0 Q-2 ${round(-4.5 + 9 * sleep - 13 * smile)} 11 1` });
    show(opening, 1 - closed);
    show(lid, closed);
  };
}

function makeFace(head, colors) {
  const farEar = makeEar(head, colors, 'far', 251, 128, 99, .91);
  const nearEar = makeEar(head, colors, 'near', 170, 143, -1, 1);
  path(head, `M141 143 C149 110 172 91 198 83 C231 72 257 79 277 95 C299 110 313 141 315 168
    C318 197 304 216 275 228 C250 240 210 244 180 234 C150 226 133 209 131 184 Q129 162 141 143 Z`, colors.face, edge(5.3));
  path(head, 'M142 162 C150 119 177 94 204 87 Q243 74 269 93 C229 82 190 96 166 122 Q151 142 142 162 Z', '#f3e0d2', { opacity: .66 });
  path(head, 'M134 182 C138 208 163 224 185 225 C216 237 267 232 295 212 Q280 233 240 239 Q200 242 172 232 Q136 221 134 182 Z', '#a28c87', { opacity: .57 });
  path(head, 'M155 188 Q161 182 175 185 M293 171 Q302 167 307 171', 'none', { ...edge(3.2, '#e6b1a3'), opacity: .56 });
  const nearEye = makeEye(head, colors, 'near', 181, 154, 1, 1);
  const farEye = makeEye(head, colors, 'far', 269, 144, -2, .91);
  const muzzle = group(head, 'muzzle');
  path(muzzle, 'M197 194 C196 177 208 164 226 164 Q243 153 261 161 C282 163 296 176 293 192 C292 214 270 226 244 227 C221 231 198 220 197 194 Z', colors.cream);
  path(muzzle, 'M205 203 C212 220 240 224 260 219 Q273 215 281 210 Q270 225 245 227 Q213 229 205 203 Z', '#d2a596', { opacity: .43 });
  const expression = group(muzzle, 'expression');
  const nose = group(expression, 'nose');
  path(nose, 'M224 169 C226 164 237 161 245 163 Q254 164 251 170 Q247 178 240 179 Q232 178 224 172 Q222 170 224 169 Z', colors.pink, edge(2.6, '#9f655c'));
  path(nose, 'M228 168 Q236 164 244 165 Q237 170 230 170 Z', '#ffd8bc');
  path(expression, 'M239 178 Q241 185 239 187', 'none', edge(3.1));
  const smile = path(expression, '', 'none', { ...edge(3.35), 'data-part': 'closed-smile' });
  const opening = path(expression, '', '#754641', { ...edge(3.1), 'data-part': 'speech-mouth' });
  const tongue = path(expression, '', '#ea9e95');
  const whiskers = group(muzzle, 'whiskers');
  const leftWhiskers = path(whiskers, '', 'none', { ...edge(3.5, colors.nearWhiskers), 'data-part': 'whiskers-near' });
  const rightWhiskers = path(whiskers, '', 'none', { ...edge(3.4, colors.farWhiskers), 'data-part': 'whiskers-far' });
  return {
    nearEar, farEar, nearEye, farEye,
    drawFace(twitch, thinking, gaming) {
      set(muzzle, { transform: `translate(${xy(10 * gaming, gaming)})` });
      set(expression, { transform: `translate(${xy(-1.5 * twitch, -4.2 * twitch)})` });
      set(nose, { transform: `translate(239 171) scale(${xy(1 - .16 * twitch, 1 + .18 * twitch)}) translate(-239 -171)` });
      set(leftWhiskers, { d: `M${xy(200 - twitch, 191 - 3 * twitch)}
        Q158 ${round(176 - 4 * twitch - 10 * thinking)} 113 ${round(186 - 9 * twitch - 10 * thinking)}
        M${xy(201 - twitch, 202 - 3 * twitch)}
        Q162 ${round(196 + 3 * twitch - 21 * thinking)} 120 ${round(216 + 7 * twitch - 24 * thinking)}` });
      set(rightWhiskers, { d: `M${xy(283 - twitch, 180 - 3 * twitch)} Q325 ${round(158 - 5 * twitch)} 352 ${round(164 - 9 * twitch)}
        M${xy(285 - twitch, 190 - 3 * twitch)} Q320 ${round(176 + 3 * twitch)} 350 ${round(187 + 6 * twitch)}` });
    },
    drawMouth({ open, wide, round: curl }, joy = 0) {
      const speaking = ease(open, .035, .15);
      set(smile, { d: `M${xy(220 - 4 * joy, 191 - 5 * joy)} Q228 ${round(199 + joy * 1.5)} 239 187 Q251 ${round(196 + joy * 1.5)} ${xy(261 + 5 * joy, 185 - 6 * joy)}` });
      show(smile, 1 - speaking);
      const left = 223 - 7 * wide + 8 * curl;
      const right = 260 + 7 * wide - 8 * curl;
      const depth = 7 + 18 * open;
      set(opening, { d: `M${xy(left, 190)} Q231 195 239 187 Q250 194 ${xy(right, 188)} C${xy(right - 2, 188 + depth, left + 6, 191 + depth, left, 190)} Z` });
      set(tongue, { d: `M${xy(left + 8, 193 + .44 * depth)} Q240 ${round(186 + .63 * depth)} ${xy(right - 8, 193 + .44 * depth)} Q240 ${round(198 + .74 * depth)} ${xy(left + 8, 193 + .44 * depth)} Z` });
      show(opening, speaking);
      show(tongue, speaking * ease(open, .26, .64));
    },
  };
}

function makeMug(parent, colors) {
  const hold = group(parent, 'mug-and-grip');
  const highfiveArm = group(hold, 'highfive-arm', { 'aria-hidden': 'true' });
  const armOutline = path(highfiveArm, '', 'none', edge(26));
  const armFur = path(highfiveArm, '', 'none', edge(18, colors.paw));
  const mug = group(hold, 'coding-mug', { 'aria-hidden': 'true' });
  path(mug, 'M201 232 C172 219 153 233 155 258 C157 281 176 292 203 284 L199 270 C180 276 169 263 170 253 Q171 239 200 245 Z', colors.mug, edge(4.6, '#435737'));
  path(mug, 'M197 219 Q246 207 299 218 C303 237 300 277 294 299 Q289 310 250 311 Q212 312 202 300 C198 285 194 248 197 219 Z', colors.mug, edge(5.1, '#435737'));
  path(mug, 'M204 234 Q210 239 219 239 L224 289 Q217 286 213 280 Q206 264 204 234 Z', '#c7d98f', { opacity: .52 });
  path(mug, 'M208 298 Q249 307 294 293 Q292 308 251 309 Q216 309 208 298 Z', '#51683a', { opacity: .54 });
  add(mug, 'ellipse', { cx: 248, cy: 219, rx: 51, ry: 9.4, fill: '#bed48a', ...edge(4.1, '#435737') });
  add(mug, 'ellipse', { cx: 248, cy: 219, rx: 42, ry: 4.7, fill: '#594135' });
  path(mug, 'M211 220 Q244 215 284 219', 'none', { ...edge(1.9, '#ac7654'), opacity: .7 });
  path(mug, 'M238 250 227 259 238 268 M254 245 246 273 M263 250 275 259 263 268', 'none',
    { ...edge(5.6, '#fff2d6'), 'data-part': 'mug-code' });
  const steam = group(mug, 'steam', { 'aria-hidden': 'true' });
  path(steam, 'M281 214 C282 196 303 196 304 180 C305 172 299 168 300 161 M290 214 C303 205 319 198 317 189 Q317 181 313 178', 'none',
    { ...edge(3.7, '#fae0b5'), opacity: .86 });

  const near = group(hold, 'paw-near');
  const nearFur = path(near, '', colors.paw, edge(4.1));
  const nearLight = path(near, '', '#f1d8c6', { opacity: .54 });
  const nearFingers = path(near, 'M189 242 Q198 238 204 242 M193 253 Q202 249 207 254 M192 264 Q199 261 204 265', 'none', edge(2.5, '#95766d'));
  const far = group(hold, 'paw-far');
  const farFur = path(far, '', colors.paw, edge(4));
  const farFingers = path(far, 'M300 242 Q304 239 310 242 M298 253 Q303 249 309 253 M298 263 Q303 260 307 263', 'none', edge(2.5, '#95766d'));
  const palm = group(hold, 'highfive-palm', { 'aria-hidden': 'true' });
  path(palm, 'M-10 15 C-18 12 -22 5 -19 -4 L-17 -12 Q-17 -19 -12 -19 Q-7 -19 -7 -12 Q-7 -23 0 -23 Q7 -23 7 -12 Q8 -19 13 -18 Q19 -17 19 -10 L20 1 C21 11 15 18 7 19 Q-3 21 -10 15 Z',
    colors.paw, edge(4));
  add(palm, 'ellipse', { cx: 1, cy: 7, rx: 8.3, ry: 6.2, fill: '#d89a8d' });
  for (const [cx, cy] of [[-12, -9], [0, -13], [13, -9]]) {
    add(palm, 'ellipse', { cx, cy, rx: 3.1, ry: 3.9, fill: '#d89a8d' });
  }
  const folded = group(parent, 'sleep-paws');
  path(folded, 'M162 278 C154 291 158 313 171 324 C180 333 196 335 207 327 Q216 319 207 313 Q194 306 182 294', colors.paw, edge(4));
  path(folded, 'M269 282 C283 290 287 309 276 319 C269 327 253 330 242 322 Q233 312 245 307 Q257 304 261 293', colors.paw, edge(4));
  path(folded, 'M195 318 Q201 322 199 328 M249 316 Q246 320 248 325', 'none', edge(2.3, '#95766d'));
  // Match each grip's path commands so the same opaque shoulder and paw can
  // move into the folded silhouette while the mug travels independently.
  const foldedNear = [
    162, 278, 154, 291, 158, 313, 171, 324, 180, 333, 196, 335, 207, 327,
    212, 323, 212, 319, 212, 315, 207, 313, 202, 311, 197, 308, 189, 301, 182, 294, 182, 294, 182, 294,
  ];
  const foldedFar = [
    269, 282, 291, 297, 276, 319, 269, 327, 253, 330, 242, 322,
    237, 317, 239, 313, 241, 309, 245, 307, 257, 304, 261, 293, 261, 293, 261, 293,
  ];
  function foldArm(d, points, amount, x, y) {
    let coordinate = 0;
    return amount ? d.replace(/-?\d+(?:\.\d+)?/g, value => {
      const offset = coordinate % 2 ? y : x;
      return round(mix(Number(value), points[coordinate++] - offset, amount));
    }) : d;
  }

  return ({ drop, breath, look, thinking, stow, cheek, sleep, sipLift, highfive }) => {
    const x = -2.7 * look + 9 * thinking + 78 * sleep - 6 * sipLift;
    const y = drop + 2.1 * breath * (1 - sleep) + 5 * thinking + 53 * sleep - 24 * sipLift;
    const settled = sleep === 1;
    const foldedY = round(4 * sleep + 1.4 * sleep * breath);
    const nearFold = ease(sleep, .24, .93);
    const farFold = ease(sleep, .48, 1);
    const raise = highfive?.raise ?? 0;
    const raised = raise > .015 && !settled;
    show(hold, 1 - stow);
    show(folded, Number(settled));
    show(near, Number(!settled));
    show(far, Number(!settled && !raised));
    show(highfiveArm, Number(raised));
    show(palm, Number(raised));
    set(folded, { transform: `translate(0 ${foldedY})` });
    set(hold, { transform: `translate(${xy(x, y)})` });
    const tip = 6 * sipLift;
    const gripRotation = tip ? `rotate(${round(tip)} 248 219) ` : '';
    set(mug, { transform: gripRotation.trimEnd() });
    show(steam, (.71 - .43 * look - .37 * sleep) * (1 - sipLift));
    set(steam, { transform: `rotate(${round(4 * breath - 3 * look)} 281 214)` });
    // Keep the shoulder roots in body space while the grip follows the cup.
    const nearX = (-26 - x) * thinking;
    const nearY = (-39 - y + cheek) * thinking;
    const radians = tip * Math.PI / 180;
    const cosine = Math.cos(radians), sine = Math.sin(radians);
    const gripPoint = (px, py) => xy(248 + (px - 248) * cosine - (py - 219) * sine,
      219 + (px - 248) * sine + (py - 219) * cosine);
    const nearTip = (px, py) => gripPoint(px + nearX, py + nearY);
    const farX = -8 * thinking;
    const farY = 37 * thinking;
    const farTip = (px, py) => gripPoint(px + farX, py + farY);
    const elbow = (px, py) => xy(px - 8 * thinking, py - 23 * thinking);
    const nearArm = `M${xy(155 - x, 232 - y)}
      C${xy(140 - x, 242 - .86 * y, 132 - .7 * x, 276 - .52 * y - 25 * thinking, 148 - .4 * x, 285 - .27 * y - 31 * thinking)}
      C${elbow(163, 296)} ${nearTip(181, 285)} ${nearTip(190, 274)}
      Q${nearTip(203, 274)} ${nearTip(205, 265)} Q${nearTip(213, 259)} ${nearTip(205, 251)}
      Q${nearTip(212, 241)} ${nearTip(202, 235)} Q${nearTip(194, 228)} ${nearTip(182, 234)}
      Q${nearTip(172, 237)} ${xy(166 - .9 * x - 13 * thinking, 248 - .78 * y - 21 * thinking)}`;
    set(nearFur, { d: foldArm(nearArm, foldedNear, nearFold, x, y - foldedY) });
    set(nearLight, { opacity: round(.54 * (1 - nearFold)), d: `M${xy(151 - x, 245 - .86 * y)}
      Q${xy(143 - x, 256 - .7 * y - 13 * thinking, 149 - .4 * x, 271 - .32 * y - 34 * thinking)}
      Q${elbow(168, 259)} ${nearTip(180, 242)} Q${xy(164, 245 - .54 * y - 26 * thinking)}
      ${xy(162 - .89 * x - 10 * thinking, 254 - .69 * y - 23 * thinking)} Z` });
    set(nearFingers, { opacity: round(1 - nearFold), transform: `${gripRotation}translate(${xy(nearX, nearY)})` });
    const farArm = `M${xy(298 - x, 226 - y)}
      Q${xy(319 - x, 229 - .82 * y, 321 - .5 * x, 247 - .45 * y)}
      C${xy(324, 261 + 14 * thinking)} ${farTip(315, 275)} ${farTip(302, 274)}
      Q${farTip(295, 272)} ${farTip(297, 264)} Q${farTip(291, 260)} ${farTip(296, 253)}
      Q${farTip(293, 246)} ${farTip(298, 242)} Q${farTip(295, 235)} ${farTip(304, 233)}`;
    if (raised) {
      // Move the elbow outward before the wrist rises, keeping the shoulder behind the cup.
      const outward = ease(raise, 0, .66);
      const lift = ease(raise, .12, 1);
      const palmX = mix(307, 344.5, outward) + 1.5 * highfive.tap;
      const palmY = mix(254, 211, lift) - 3 * highfive.tap;
      const elbowX = mix(305, 340, outward);
      const elbowY = mix(252, 258, outward);
      const d = `M300 247 Q${xy(elbowX - 20, elbowY - 1, elbowX - 8, elbowY)}
        Q${xy(elbowX, elbowY + 1, mix(elbowX, palmX, .68), elbowY - 8 * lift)}
        Q${xy(palmX, mix(elbowY, palmY + 10, .45), palmX, palmY + 10)}`;
      set(armOutline, { d });
      set(armFur, { d });
      set(palm, { transform: `translate(${xy(palmX, palmY)})` });
    }
    set(farFur, { d: foldArm(farArm, foldedFar, farFold, x, y - foldedY) });
    set(farFingers, { opacity: round(1 - farFold), transform: `${gripRotation}translate(${xy(farX, farY)})` });
  };
}

function makeWorkPaw(parent, colors, side, shoulderX, shoulderY, inward) {
  const paw = group(parent, `work-paw-${side}`);
  const arm = path(paw, '', colors.paw, edge(4.1));
  const fingers = path(paw, 'M-7 0 Q-6 4-5 5 M1-1 Q3 2 3 4 M8 0 Q10 2 10 5', 'none', edge(2.3, '#95766d'));
  return (x, y) => {
    const inner = amount => shoulderX + inward * amount;
    const elbowY = Math.max(y + 17, shoulderY + 27);
    set(arm, { d: `M${xy(shoulderX, shoulderY)}
      C${xy(inner(-13), shoulderY + 9, inner(-20), elbowY, x - inward * 6, y + 15)}
      C${xy(x - inward * 16, y + 13, x - inward * 17, y - 6, x - inward * 7, y - 9)}
      Q${xy(x + inward * 8, y - 15, x + inward * 14, y - 4)}
      C${xy(x + inward * 18, y + 5, x + inward * 11, y + 10, x + inward * 4, y + 12)}
      Q${xy(inner(9), shoulderY + 29, inner(12), shoulderY + 8)}` });
    set(fingers, { transform: `translate(${xy(x, y)})` });
  };
}

function makeActivities(parent, head, colors) {
  const props = group(parent, 'activity-props', { 'aria-hidden': 'true', 'pointer-events': 'none' });
  const work = group(props, 'laptop-and-paws');
  const near = makeWorkPaw(work, colors, 'near', 155, 232, 1);
  const far = makeWorkPaw(work, colors, 'far', 298, 226, -1);
  const laptop = illustratedProps.laptop(work);
  const glasses = illustratedProps.glasses(head, 181, 154, 269, 144, 19.5);
  const thought = illustratedProps.thought(props);
  set(thought.group, { transform: 'translate(26 -5) scale(.93)' });
  // The tool crosses the far paw. Put the grip on top of it as it lifts.
  const items = Object.fromEntries(tools.map(action => [action, illustratedProps.tool(work, action)]));
  const toolGrip = group(work, 'tool-grip');
  path(toolGrip, 'M-10-4 Q-14-10-5-12 Q2-13 8-7 Q14-4 12 3 Q9 10 2 8 L-6 7 Q-12 5-10-4 Z', colors.paw, edge(3.2));
  path(toolGrip, 'M-5-8 Q-1-6 0-3 M2-9 Q6-7 7-4 M1 1 Q5 1 7 3', 'none', edge(2, '#95766d'));

  return ({ action, phase, thinking, working, keys, wave }) => {
    const laptopTop = mix(265, 253, working);
    const item = items[action];
    const toolX = 330 + 2 * wave;
    const toolY = 253 + 3 * wave;
    show(work, ease(working, .42, .88));
    show(glasses, ease(working, .51, .90));
    show(toolGrip, item ? 1 : 0);
    show(thought.group, ease(thinking, .23, .86));
    // Update retained artwork even as a pose recedes so Preview boundaries match.
    thought.draw(thinking ? phase : 0);
    set(laptop, { transform: `translate(219 ${round(laptopTop)}) scale(.94 .93) translate(-200 -288)` });
    near(176 + 2 * keys, laptopTop - 1 - 8 * Math.max(0, keys));
    far(item ? toolX - 3 : 264 + 2 * keys, item ? toolY : laptopTop - 1 - 8 * Math.max(0, -keys));
    set(toolGrip, { transform: `translate(${xy(toolX, toolY)})` });
    for (const [name, prop] of Object.entries(items)) {
      const active = name === action;
      show(prop.group, active ? 1 : 0);
      set(prop.group, { transform: `translate(${xy(active ? toolX : 330, active ? toolY : 253)}) rotate(${round(active ? 15 + 7 * wave : 15)}) scale(.78)` });
      prop.draw(active ? phase : 0);
    }
  };
}

function makeGame(svg, colors, prefix) {
  const layer = group(svg, 'mouse-game', { 'aria-hidden': 'true', 'pointer-events': 'none' });
  const monitor = illustratedProps.monitor(layer, colors.defs, prefix);
  set(monitor.group, { transform: 'translate(32 42) scale(.8 .78)' });
  const pad = illustratedProps.gamepad(layer);
  const near = makeWorkPaw(layer, colors, 'game-near', 155, 232, 1);
  const far = makeWorkPaw(layer, colors, 'game-far', 298, 226, -1);
  return (amount, phase) => {
    show(layer, amount);
    if (!amount) return;
    const steer = Math.sin(2 * Math.PI * phase);
    const left = Math.max(0, steer);
    const right = Math.max(0, -steer);
    const x = 225 + 3 * steer;
    const y = 282 + 1.5 * Math.sin(4 * Math.PI * phase);
    set(pad.group, { transform: `translate(${xy(x, y)}) rotate(${round(4 * steer)}) scale(.97)` });
    near(x - 43, y + 4 + 3 * left);
    far(x + 43, y + 4 + 3 * right);
    pad.draw(left, right);
    monitor.draw(phase, left, right);
  };
}

function makePlayProps(svg, colors) {
  const layer = group(svg, 'mouse-play', { 'aria-hidden': 'true', 'pointer-events': 'none' });
  const punchingBag = illustratedProps.punchingBag ? illustratedProps.punchingBag(layer) : null;
  const dumbbell = illustratedProps.dumbbell ? illustratedProps.dumbbell(layer) : null;
  const snackbar = illustratedProps.snackbar ? illustratedProps.snackbar(layer) : null;
  const musicNotes = illustratedProps.musicNotes ? illustratedProps.musicNotes(layer) : null;
  const near = makeWorkPaw(layer, colors, 'play-near', 155, 232, 1);
  const far = makeWorkPaw(layer, colors, 'play-far', 298, 226, -1);
  return (action, phase, gain) => {
    const active = gain > .001 && playActions.has(action);
    show(layer, active ? 1 : 0);
    if (punchingBag) show(punchingBag.group, 0);
    if (dumbbell) show(dumbbell.group, 0);
    if (snackbar) show(snackbar.group, 0);
    if (musicNotes) show(musicNotes.group, 0);
    if (!active) {
      return { headX: 0, headY: 0, tilt: 0, earNear: 0, earFar: 0, gazeX: 0, gazeY: 0, chew: 0, joy: 0, nose: 0, roomRight: 0, roomTop: 0 };
    }
    if (action === 'highfive') {
      const { raise, tap } = illustratedProps.highfivePose(phase);
      const reach = gain * raise;
      show(layer, 0);
      return {
        headX: -3 * reach, headY: 3 * tap, tilt: -3 * reach, earNear: -7 * tap, earFar: 6 * tap,
        gazeX: 3 * reach, gazeY: -2 * reach, chew: 0, joy: .62 * reach, nose: 0,
        roomRight: 0, roomTop: 0, stow: 0, highfive: { raise: reach, tap: gain * tap },
      };
    }
    if (action === 'snack') {
      const hold = pulse(phase, .02, .16, .84, .98);
      const tearReach = pulse(phase, .10, .20, .33, .44);
      const tearPull = ease(phase, .20, .34);
      const eat = pulse(phase, .34, .44, .78, .88);
      const chomp = pulse(phase, .41, .45, .48, .53) + pulse(phase, .57, .61, .64, .69) + pulse(phase, .73, .77, .80, .85);
      const finishJoy = pulse(phase, .80, .88, .94, 1);
      const fx = mix(284, 256, eat);
      const fy = mix(260, 214 - 6 * chomp, eat);
      near(mix(234, 188, tearPull), mix(244, 232, tearPull));
      far(fx, fy);
      if (snackbar) {
        show(snackbar.group, gain * hold);
        set(snackbar.group, { transform: `translate(${xy(fx - 18, fy - 12)}) rotate(${round(-12 - 14 * eat)}) scale(.86)` });
        snackbar.draw(phase);
      }
      return {
        headX: 0, headY: (3 * chomp + 2 * eat) * gain, tilt: (-3 * tearPull * tearReach + 3 * chomp) * gain,
        earNear: 6 * finishJoy * gain, earFar: -5 * finishJoy * gain,
        gazeX: 2.2 * hold * gain, gazeY: (2.8 * hold - 1.8 * eat) * gain,
        chew: chomp * gain, joy: finishJoy * .9 * gain, nose: .55 * tearReach * gain, roomRight: 16 * gain, roomTop: 0,
      };
    }
    if (action === 'bag') {
      const guard = pulse(phase, .04, .16, .82, .96);
      const punch = Math.max(pulse(phase, .22, .28, .32, .42), pulse(phase, .50, .56, .60, .70));
      const wind = pulse(phase, .14, .21, .22, .26) + pulse(phase, .42, .49, .50, .54);
      const proud = pulse(phase, .74, .82, .90, .98);
      near(188 - 8 * punch, 256 - 6 * punch);
      far(mix(302 - 14 * wind, 356, punch), mix(246 + 6 * wind, 206, punch));
      if (punchingBag) {
        show(punchingBag.group, gain);
        set(punchingBag.group, { transform: 'translate(374 100) scale(.92)' });
        punchingBag.draw(phase);
      }
      return {
        headX: (8 * punch - 4 * wind) * gain, headY: 3 * punch * gain, tilt: (5.5 * punch - 3.5 * wind) * gain,
        earNear: -10 * punch * gain, earFar: 8 * punch * gain,
        gazeX: 5.5 * guard * gain, gazeY: -1.2 * guard * gain,
        chew: 0, joy: proud * .88 * gain, nose: 0, roomRight: 76 * gain, roomTop: 0,
      };
    }
    if (action === 'lift') {
      const hold = pulse(phase, .02, .12, .88, .98);
      const rep1 = pulse(phase, .12, .22, .26, .34);
      const rep2 = pulse(phase, .36, .46, .50, .58);
      const rep3 = pulse(phase, .60, .72, .82, .90);
      const press = Math.max(rep1, rep2, rep3);
      const shake = rep3 > .3 ? Math.sin(phase * 95) * 3 * rep3 : 0;
      const proud = pulse(phase, .74, .82, .90, .98);
      const fx = mix(308, 322 + shake, press);
      const fy = mix(246, 134 + shake * .5, press);
      near(178, 286);
      far(fx, fy);
      if (dumbbell) {
        show(dumbbell.group, gain * hold);
        set(dumbbell.group, { transform: `translate(${xy(fx, fy - 10)}) rotate(${round(-10 + 10 * press + shake * .9)}) scale(.86)` });
        dumbbell.draw(phase);
      }
      return {
        headX: 0, headY: (3 * press - 2 * proud) * gain, tilt: (-4.5 * press + 3 * proud) * gain,
        earNear: -8 * press * gain, earFar: 8 * press * gain,
        gazeX: 3.2 * hold * gain, gazeY: -4.2 * press * gain,
        chew: 0, joy: proud * .92 * gain, nose: 0, roomRight: 36 * gain, roomTop: 28 * gain,
      };
    }
    const env = pulse(phase, 0, .12, .86, 1);
    const beat = Math.sin(phase * Math.PI * 8);
    const sway = Math.sin(phase * Math.PI * 4);
    const tapL = Math.max(0, beat);
    const tapR = Math.max(0, -beat);
    near(176, 266 - 20 * tapL);
    far(286, 262 - 20 * tapR);
    if (musicNotes) {
      show(musicNotes.group, gain * env);
      set(musicNotes.group, { transform: 'translate(220 176) scale(.86)' });
      musicNotes.draw(phase);
    }
    return {
      headX: 3.5 * sway * env * gain, headY: (6 * Math.abs(beat) - 2) * env * gain, tilt: 7 * sway * env * gain,
      earNear: 10 * beat * env * gain, earFar: -10 * beat * env * gain,
      gazeX: 2.5 * sway * env * gain, gazeY: 0,
      chew: 0, joy: .8 * env * gain, nose: 0, roomRight: 24 * gain, roomTop: 12 * gain,
    };
  };
}

function peekStage(phase) {
  if (phase < .07 || phase >= 1) return 'idle';
  if (phase < .23) return 'swivel';
  if (phase < .465) return 'reveal';
  if (phase < .625) return 'sniff';
  if (phase < .77) return 'smile';
  return 'recover';
}

function makeHotfixTrail(svg) {
  const trail = group(svg, 'hotfix-pixel-trail', { 'aria-hidden': 'true', 'pointer-events': 'none' });
  const colors = ['#869db8', '#e3b182', '#9cb48c', '#ba8b99'];
  const tiles = [[86, 108, 13], [54, 117, 8], [109, 136, 16], [64, 154, 11], [88, 174, 19], [34, 186, 9],
    [109, 203, 12], [65, 217, 14], [83, 242, 11], [43, 258, 8], [108, 259, 16], [72, 278, 10]];
  const pixels = tiles.map(([x, y, size], i) => add(trail, 'rect', { x, y, width: size, height: size, rx: 1, fill: colors[i % colors.length] }));
  return (phase, gain) => {
    const reveal = gain * pulse(phase, .239, .36, .44, .68);
    show(trail, reveal);
    if (!reveal) return;
    const drift = ease(phase, .26, .68);
    pixels.forEach((tile, i) => {
      const skew = i % 4;
      set(tile, { transform: `translate(${xy((40 + 7 * skew) * (1 - drift), (skew - 1.5) * 9 * drift)})`,
        opacity: round(.35 + .65 * pulse(phase, .24 + skew * .014, .34 + skew * .02, .44 + skew * .018, .62 + skew * .02)) });
    });
  };
}

export class IllustratedPebbleArt {
  #rig;
  #speaking = false;
  #mouth = still;

  constructor(mount) {
    const prefix = `illustrated-pebble-${++instances}-`;
    this.svg = add(mount, 'svg', { class: 'cartoon-svg illustrated-pebble-art', role: 'img', 'aria-label': 'Illustrated mouse' });
    const colors = palette(this.svg, prefix);
    const shadow = add(this.svg, 'ellipse', { cx: 207, cy: 370, rx: 137, ry: 10, fill: '#5d4135', opacity: .25, 'data-part': 'ground-shadow' });
    const hotfixTrail = makeHotfixTrail(this.svg);
    const rig = group(this.svg, 'mouse-rig');
    const tail = makeTail(rig, colors);
    const body = makeTorso(rig, colors);
    this.headElement = group(rig, 'head');
    const face = makeFace(this.headElement, colors);
    const mug = makeMug(rig, colors);
    const activities = makeActivities(this.svg, this.headElement, colors);
    const playProps = makePlayProps(this.svg, colors);
    const game = makeGame(this.svg, colors, prefix);
    this.anchors = {
      mouth: add(this.headElement, 'g', { 'data-anchor': 'mouth', 'aria-hidden': 'true', transform: 'translate(239 190)' }),
      plaster: add(this.headElement, 'g', { 'data-anchor': 'plaster', transform: 'translate(211 112) rotate(-13) scale(.64)' }),
      headwear: add(this.headElement, 'g', { 'data-anchor': 'headwear', 'aria-hidden': 'true', transform: 'translate(217 78) scale(.72) translate(-200 -95)' }),
    };
    this.#rig = { shadow, rig, hotfixTrail, tail, body, mug, activities, playProps, game, ...face };
    this.draw();
  }

  draw(pose = {}, { view = 'upper', scene, activity, workFrom, speaking = false, reducedMotion = false, hidden = false, previewBase } = {}) {
    const frozen = hidden || reducedMotion;
    const peeking = (scene === 'preview' || scene === 'peek') && activity?.action === 'peek';
    const leisure = scene === undefined || scene === 'rest' || scene === 'idle' || scene === 'game';
    const phase = unit(activity?.phase);
    const gain = peeking && !frozen && !speaking && Number.isFinite(activity?.phase) ? unit(activity.intensity) : 0;
    const hotfix = activity?.action === 'hotfix' && !frozen && !speaking ? unit(activity.intensity) : 0;
    const blinkWindup = hotfix * pulse(phase, 0, .185, .229, .335);
    const blinkDash = hotfix * pulse(phase, .234, .39, .55, .955);
    const blinkHop = hotfix * pulse(phase, .23, .373, .41, .61);
    const blinkCam = hotfix * pulse(phase, 0, .18, .835, 1);
    const blinkX = 83 * blinkDash - 23 * blinkWindup;
    const swivel = gain * pulse(phase, .07, .165, .218, .37);
    const lower = gain * pulse(phase, .23, .435, .766, .985);
    const look = gain * pulse(phase, .305, .445, .796, .975);
    const twitch = gain * (pulse(phase, .465, .497, .508, .544) + .86 * pulse(phase, .55, .578, .589, .625));
    const smile = gain * pulse(phase, .625, .715, .822, .984);
    const basePose = peeking ? previewBase?.pose ?? pose : pose;
    const baseScene = peeking ? previewBase?.scene : scene;
    const observedActivity = peeking ? previewBase?.activity : activity;
    const baseActivity = workFrom ?? observedActivity;
    const stillness = 1 - gain * pulse(phase, .07, .26, .795, 1);
    const breathe = frozen ? 0 : unit(basePose.breath, -1) * stillness;
    const turn = frozen ? 0 : unit(basePose.turn, -1) * stillness;
    const glance = frozen ? 0 : unit(basePose.glance, -1) * stillness;
    const joy = frozen ? 0 : unit(basePose.joy) * stillness;
    const work = baseScene === 'work' || !!workFrom;
    const waiting = !hidden && !speaking && observedActivity?.action === 'wait' && unit(observedActivity.intensity) > 0;
    const action = baseActivity?.action;
    const personality = frozen ? null : basePose.personality;
    const tapPhase = unit(observedActivity?.phase);
    const question = !frozen && !speaking && baseScene === 'tap' && observedActivity?.action === 'tap'
      ? pulse(tapPhase, 0, .13, .25, .48) + .75 * pulse(tapPhase, .54, .62, .68, .89) : 0;
    const strength = work && !hidden && !speaking ? unit(baseActivity?.intensity) : 0;
    const focus = (reducedMotion && strength > 0 ? 1 : strength) * stillness;
    const thinking = action === 'thinking' ? focus : 0;
    const working = action === 'typing' || tools.includes(action) ? focus : 0;
    const playAct = !frozen && !speaking && playActions.has(activity?.action) ? activity.action : undefined;
    const playGain = playAct ? unit(activity?.intensity) : 0;
    const sipLift = !frozen && !speaking && activity?.action === 'sip'
      ? illustratedProps.sipPose(phase).lift * unit(activity.intensity) : 0;
    const gaming = !frozen && !speaking && leisure && activity?.action === 'game' ? unit(activity.intensity) : 0;
    const gameAmount = ease(gaming, .25, .79);
    const cycle = frozen ? 0 : unit(baseActivity?.phase);
    const wave = Math.sin(2 * Math.PI * cycle);
    const keys = Math.sin(12 * Math.PI * cycle);
    const sleep = frozen || speaking || work || waiting || gaming || playGain || scene === 'wait' || scene === 'tap' ? 0
      : Math.max(unit(basePose.tuck), action === 'sleep' ? unit(baseActivity.intensity) : 0) * stillness;
    const blink = frozen || speaking ? 0 : Math.max(sleep, unit(basePose.blink) * stillness,
      .88 * gain * pulse(phase, .23, .268, .28, .318), hotfix * pulse(phase, .23, .296, .35, .43));
    const { shadow, rig, hotfixTrail, tail, body, mug, activities, playProps, game, nearEar, farEar, nearEye, farEye, drawFace, drawMouth } = this.#rig;
    const play = playProps(playAct, phase, playGain);
    const baseGazeX = .45 + 1.45 * glance + 2.05 * unit(basePose.gazeX, -1) * stillness + .39 * breathe + 3.6 * (personality?.look ?? 0);
    const baseGazeY = (work || waiting ? .15 : 0) + .76 * breathe + .62 * glance + 1.3 * unit(basePose.gazeY, -1) * stillness;
    const gazeX = mix(baseGazeX, -.45, look) + thinking * (2.1 + 1.4 * wave) + working * (1.7 * keys + 1.4 * wave) + 4.7 * gaming + play.gazeX + 4.9 * blinkDash;
    const gazeY = mix(baseGazeY, -1.3, look) - thinking * (4.6 + 1.5 * wave) + working * (5.9 + .66 * keys) + 3.2 * gaming + play.gazeY;
    const close = view === 'head';
    const reveal = gain > 0 ? pulse(phase, 0, .07, .91, 1) : 0;
    const hasHat = this.anchors.headwear.childElementCount > 0;
    show(shadow, close ? 0 : .25);
    show(tail, close ? 0 : 1);
    set(shadow, { cx: round(207 + blinkX) });
    set(rig, { transform: `translate(${xy(blinkX, 5 * blinkWindup - 20 * blinkHop)}) rotate(${xy(8 * blinkHop - 7 * blinkWindup, 220, 340)})` });
    hotfixTrail(phase, hotfix);
    set(body, { transform: `translate(0 365) scale(1 ${round(1 + .012 * breathe - (.13 - .013 * breathe) * sleep)}) translate(0 -365)` });
    const headX = 3 * turn - 4.1 * look - 6 * thinking + 8 * gaming + 19 * sleep + play.headX;
    const headY = 2.7 * breathe - 7.6 * look + (37 + 1.9 * breathe) * sleep + (3 + 1.3 * wave) * thinking + (8 + 1.2 * keys) * working + 4 * gaming + play.headY + (personality?.nod ?? 0) - 6 * question + 3 * sipLift;
    const tilt = 2 * turn + 11 * sleep - 2.3 * look - (8 + 1.6 * wave) * thinking + (1.5 + .55 * keys) * working + 6 * gaming + play.tilt + (personality?.tilt ?? 0) + 3 * sipLift;
    set(this.headElement, { transform: `translate(${xy(headX, headY)}) rotate(${xy(tilt, 220, 210)})` });
    nearEar(1.8 * breathe - 2.2 * turn - 23 * swivel + 1.5 * look - 13 * sleep + play.earNear - 19 * question, 1 - .12 * swivel - .08 * sleep);
    farEar(-1.6 * breathe + 2 * turn + 1.6 * look + 17 * sleep + play.earFar + 8 * question, 1 - .11 * sleep);
    const attention = Math.max(look, thinking, .42 * working, question);
    const totalSmile = Math.max(smile, play.joy, .58 * hotfix * pulse(phase, .54, .69, .79, 1), .75 * (personality?.joy ?? 0));
    nearEye(blink, gazeX, gazeY, attention, sleep, totalSmile, gaming);
    farEye(blink, .84 * gazeX, .88 * gazeY, attention, sleep, totalSmile, gaming);
    const nosePulse = twitch + play.nose + (.09 + .08 * breathe) * sleep;
    drawFace(nosePulse, thinking, gaming);
    set(this.anchors.mouth, { transform: `translate(${xy(239 - 1.5 * nosePulse + 10 * gaming, 190 - 4.2 * nosePulse + gaming)})` });
    this.#speaking = speaking && !hidden;
    if (!this.#speaking) this.#mouth = still;
    const chewMouth = !this.#speaking && play.chew > .05
      ? { open: play.chew * .8, wide: play.chew * .25, round: play.chew * .35 }
      : this.#mouth;
    drawMouth(chewMouth, Math.max(totalSmile, .46 * joy * (1 - Math.max(thinking, working))));
    mug({ drop: 35 * lower, breath: breathe, look, thinking,
      stow: Math.max(ease(working, .05, .42), ease(gaming, .04, .25), play.stow ?? ease(playGain, .02, .18)),
      cheek: headY + 1.4 * wave, sleep, sipLift, highfive: play.highfive });
    activities({ action: working ? action : undefined, phase: cycle, thinking, working, keys: working * keys, wave: working * wave });
    game(gameAmount, phase);

    const thoughtRoom = ease(thinking, 0, .35);
    const gameRoom = ease(gaming, 0, .24);
    const top = (hasHat ? -31 : 9) - Math.max(25 * thoughtRoom, play.roomTop, 33 * blinkCam);
    const left = (close ? mix(32, 24, reveal) : 14) - 42 * blinkCam;
    const width = (close ? mix(339, 354, reveal) : 364) + Math.max(52 * thoughtRoom, 172 * gameRoom, 24 * sleep, play.roomRight,
      109 * blinkCam + .65 * Math.max(0, blinkX));
    const playRoom = play.highfive ? 0 : 54 * playGain;
    const focusBottom = 319 + Math.max(19 * thoughtRoom, 62 * ease(working, 0, .42), 64 * gameRoom, 64 * sleep, playRoom);
    const bottom = close ? Math.max(mix(319, 381, Math.max(reveal, blinkCam)), focusBottom) : 390;
    set(this.svg, {
      viewBox: xy(left, top, width, bottom - top),
      role: this.anchors.plaster.childElementCount ? 'group' : 'img',
      'data-idle-scene': gameAmount >= .82 ? 'game' : 'none',
      'data-peek-stage': gain ? peekStage(phase) : 'idle',
    });
    return gameAmount >= .82 ? 'game' : 'none';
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
