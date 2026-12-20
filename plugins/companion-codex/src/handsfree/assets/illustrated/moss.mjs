import { illustratedProps } from './props.mjs';

const SVG_NS = 'http://www.w3.org/2000/svg';
const ink = '#392821';
const edge = { stroke: ink, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
const round = value => Math.round(value * 1000) / 1000;
const channel = (value, min = 0) => Number.isFinite(value) ? Math.max(min, Math.min(1, value)) : 0;
const mix = (start, end, amount) => round(start + (end - start) * amount);
let artCount = 0;

function set(element, attributes) {
  for (const [name, value] of Object.entries(attributes)) {
    const next = String(typeof value === 'number' ? round(value) : value);
    if (element.getAttribute(name) !== next) element.setAttribute(name, next);
  }
}

function add(parent, tag, attributes = {}) {
  const element = parent.ownerDocument.createElementNS(SVG_NS, tag);
  set(element, attributes);
  parent.appendChild(element);
  return element;
}

function path(parent, d, fill, attributes = {}) {
  return add(parent, 'path', { d, fill, ...attributes });
}

function ease(phase, start, end) {
  const progress = channel((phase - start) / (end - start));
  return progress * progress * (3 - 2 * progress);
}

function pulse(phase, start, peak, hold, end) {
  return ease(phase, start, peak) * (1 - ease(phase, hold, end));
}

function show(element, amount) {
  set(element, { visibility: amount > 0 ? 'visible' : 'hidden', opacity: amount });
}

function activityPose({ activity, workFrom, reducedMotion, speaking }, tuck) {
  const { action = 'none', phase: time, intensity } = workFrom ?? activity ?? {};
  const amount = speaking || (reducedMotion && action !== 'wait') ? 0 : channel(intensity) * (1 - tuck);
  const phase = channel(time);
  const pose = { action: amount ? action : 'none', phase, amount, x: 0, y: 0, tilt: 0, width: 0,
    gazeX: 0, gazeY: 0, blink: 0, fluff: 0, bite: 0 };
  switch (pose.action) {
    case 'preen': {
      const stroke = pulse(phase, .23, .36, .37, .44) + pulse(phase, .46, .58, .59, .66);
      const grip = pulse(phase, .21, .27, .38, .44) + pulse(phase, .45, .51, .6, .66);
      const fluff = pulse(phase, .7, .78, .82, .93);
      return { ...pose, stroke, x: -(10 + 3 * stroke) * amount, y: (6 + 8 * stroke) * amount,
        tilt: (-9 - 5 * stroke) * amount, gazeX: -4 * amount, gazeY: 4 * amount, blink: .7 * grip * amount,
        fluff: .88 * fluff * amount, bite: .205 * grip * amount };
    }
    case 'tap': {
      const lift = pulse(phase, .07, .23, .57, .77);
      const contact = pulse(phase, .215, .265, .281, .339) + pulse(phase, .48, .535, .551, .617);
      const waiting = ease(phase, .61, .94);
      return { ...pose, lift, contact, x: -3 * lift * amount, y: (6 * lift + 3 * contact - 2 * waiting) * amount,
        tilt: (-3 * lift + 13 * waiting) * amount, width: .026 * (lift + contact) * amount };
    }
    case 'wait':
      return { ...pose, y: -2 * amount, tilt: 13 * amount };
    case 'game':
      return { ...pose, x: 7 * amount, y: 5 * amount, tilt: 7 * amount, gazeX: 7 * amount, gazeY: 1.8 * amount };
    case 'track': {
      const outward = ease(phase, .015, .18);
      const behind = ease(phase, .19, .49);
      const swivel = ease(phase, .13, .49) * (1 - ease(phase, .65, .96));
      const glance = ease(phase, .04, .15) * (1 - ease(phase, .78, .97));
      return { ...pose, yaw: 1.83 * swivel * amount, x: 4 * swivel * amount, y: 2 * swivel * amount,
        tilt: 3 * swivel * amount, gazeX: (6 - 4.5 * swivel) * glance * amount,
        gazeY: (2 - 3.8 * outward) * glance * amount,
        moth: [330 + 45 * outward - 96 * behind, 176 - 47 * outward + 20 * behind] };
    }
    case 'typing':
    case 'search':
    case 'edit':
    case 'test': {
      const checking = action === 'typing' ? 0 : pulse(phase, .2, .5, .76, .94);
      return { ...pose, y: (13 - 5 * checking) * amount, tilt: 4 * checking * amount,
        gazeX: 6 * checking * amount, gazeY: (5.6 - 4.1 * checking) * amount };
    }
    case 'thinking':
      return { ...pose, y: -4 * amount, tilt: -8 * amount, gazeX: 3.8 * amount, gazeY: -5.3 * amount };
    case 'sip': {
      const lift = pulse(phase, .065, .38, .59, .93);
      return { ...pose, lift, y: 7 * lift * amount, tilt: 5 * lift * amount, gazeX: 3 * amount,
        gazeY: (4 - 2 * lift) * amount, blink: .36 * lift * amount };
    }
    case 'watch':
    case 'bat': {
      const drift = ease(phase, .08, .68);
      const dart = ease(phase, .69, .93);
      const speck = [363 - 38 * drift + 54 * dart, 135 + 80 * drift - 35 * dart];
      return { ...pose, speck, tilt: (5 + 6 * drift) * amount, gazeX: (7 - 1.8 * drift + 1.8 * dart) * amount,
        gazeY: (1 + 4 * drift - 2 * dart) * amount };
    }
    case 'snack': {
      const hold = pulse(phase, .02, .16, .84, .98);
      const tearReach = pulse(phase, .10, .20, .33, .44);
      const tearPull = ease(phase, .20, .34);
      const eat = pulse(phase, .34, .44, .78, .88);
      const chomp = pulse(phase, .41, .45, .48, .53) + pulse(phase, .57, .61, .64, .69) + pulse(phase, .73, .77, .80, .85);
      const finishJoy = pulse(phase, .80, .88, .94, 1);
      return {
        ...pose, hold, tearReach, tearPull, eat, chomp,
        bite: chomp * .82 * amount,
        joy: finishJoy * .88 * amount,
        fluff: .45 * finishJoy * amount,
        y: (3 * chomp + 2 * eat) * amount,
        tilt: (-3 * tearPull * tearReach + 3.5 * chomp) * amount,
        gazeX: 2.2 * hold * amount,
        gazeY: (3.2 * hold - 2 * eat) * amount,
      };
    }
    case 'bag': {
      const guard = pulse(phase, .04, .16, .82, .96);
      const punch = Math.max(pulse(phase, .22, .28, .32, .42), pulse(phase, .50, .56, .60, .70));
      const wind = pulse(phase, .14, .21, .22, .26) + pulse(phase, .42, .49, .50, .54);
      const proud = pulse(phase, .74, .82, .90, .98);
      return {
        ...pose, guard, punch, wind,
        x: (9 * punch - 4 * wind) * amount,
        y: 3 * punch * amount,
        tilt: (6 * punch - 3.5 * wind) * amount,
        joy: proud * .85 * amount,
        fluff: .5 * proud * amount,
        gazeX: 6.8 * guard * amount,
        gazeY: -1.2 * guard * amount,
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
        ...pose, hold, press, shake,
        y: (3.5 * press - 2 * proud) * amount,
        tilt: (-4.5 * press + 3 * proud) * amount,
        joy: proud * .9 * amount,
        fluff: .55 * proud * amount,
        gazeX: 3.4 * hold * amount,
        gazeY: -4.8 * press * amount,
      };
    }
    case 'jam': {
      const env = pulse(phase, 0, .12, .86, 1);
      const beat = Math.sin(phase * Math.PI * 8);
      const sway = Math.sin(phase * Math.PI * 4);
      return {
        ...pose, env, beat, sway,
        x: 3.5 * sway * env * amount,
        y: (5.5 * Math.abs(beat) - 1.5) * env * amount,
        tilt: 7 * sway * env * amount,
        joy: .75 * env * amount,
        fluff: .32 * Math.abs(beat) * env * amount,
        gazeX: 2.6 * sway * env * amount,
      };
    }
    case 'gust': {
      const lift = pulse(phase, .04, .22, .74, .94);
      const windup = pulse(phase, .04, .20, .26, .34);
      const sweep1 = pulse(phase, .28, .40, .44, .56);
      const sweep2 = pulse(phase, .54, .66, .70, .84);
      const sweep = Math.max(sweep1, sweep2);
      const proud = pulse(phase, .80, .88, .93, 1);
      return {
        ...pose, lift, windup, sweep, sweep1, sweep2,
        x: (9 * sweep - 6 * windup) * amount,
        y: (-6 * windup + 3 * sweep - 2 * proud) * amount,
        tilt: (-7 * windup + 8 * sweep + 2 * proud) * amount,
        fluff: (.48 * windup + .52 * sweep) * amount,
        joy: .58 * proud * amount,
        gazeX: (5.5 * sweep - 2 * windup) * amount,
        gazeY: (-2.5 * windup + 1.5 * sweep) * amount,
      };
    }
    case 'silentSwoop': {
      const crouch = pulse(phase, .02, .16, .26, .36);
      const stealth = pulse(phase, .14, .28, .60, .70);
      const glide = pulse(phase, .26, .40, .58, .70);
      const snatch = pulse(phase, .66, .74, .80, .90);
      const proud = pulse(phase, .84, .91, .95, 1);
      return {
        ...pose, crouch, stealth, glide, snatch,
        x: (-12 * crouch + 10 * glide + 15 * snatch) * amount,
        y: (9 * crouch - 24 * glide + 5 * snatch - 2 * proud) * amount,
        tilt: (-5 * crouch + 11 * glide + 13 * snatch) * amount,
        blink: (.28 * crouch + .20 * glide) * amount,
        fluff: (.45 * snatch + .35 * proud) * amount,
        joy: .72 * proud * amount,
        gazeX: (4.5 * crouch + 6.5 * glide + 7 * snatch) * amount,
        gazeY: (2 * crouch - 2.5 * glide + 3.5 * snatch) * amount,
      };
    }
    default:
      return pose;
  }
}

function makePalette(defs, name) {
  const linear = (part, [x1, y1, x2, y2], ...stops) => {
    const gradient = add(defs, 'linearGradient', { id: name(part), x1, y1, x2, y2 });
    for (const [offset, color] of stops) add(gradient, 'stop', { offset, 'stop-color': color });
  };
  linear('crown', ['20%', '4%', '79%', '93%'], [0, '#d9a36a'], [.49, '#ba7b4d'], [1, '#8d523d']);
  linear('body', ['15%', '2%', '90%', '85%'], [0, '#cf975f'], [.61, '#b5784c'], [1, '#91573e']);
  linear('wing', ['16%', '5%', '78%', '94%'], [0, '#dca36b'], [.56, '#bf8452'], [1, '#965b42']);
  const mask = add(defs, 'radialGradient', { id: name('mask'), cx: '43%', cy: '39%', r: '70%' });
  for (const [offset, color] of [[0, '#fff1d5'], [.63, '#ffe4b9'], [1, '#e9b783']]) {
    add(mask, 'stop', { offset, 'stop-color': color });
  }
  linear('bib', ['40%', '4%', '64%', '96%'], [0, '#f9d49e'], [.58, '#fae0b5'], [1, '#e7b784']);
  linear('iris', ['35%', '1%', '66%', '95%'], [0, '#865131'], [1, '#d6964d']);
  linear('gold', ['26%', '5%', '78%', '100%'], [0, '#ffe1a0'], [.51, '#eeb35e'], [1, '#bf783f']);
  linear('under-scarf', ['28%', '0%', '68%', '95%'], [0, '#839454'], [1, '#4d5939']);
  linear('scarf', ['44%', '0%', '65%', '100%'], [0, '#a9b76e'], [.44, '#8d9f59'], [1, '#617343']);
  linear('tail', ['6%', '36%', '95%', '57%'], [0, '#657745'], [.37, '#93a25d'], [.72, '#819153'], [1, '#57683f']);
  const ground = add(defs, 'radialGradient', { id: name('ground') });
  for (const [offset, opacity] of [[0, .29], [.6, .125], [1, 0]]) {
    add(ground, 'stop', { offset, 'stop-color': '#554332', 'stop-opacity': opacity });
  }
}

function makeBody(svg, paint) {
  add(svg, 'ellipse', { cx: 200, cy: 348, rx: 119, ry: 14, fill: paint('ground'), 'aria-hidden': 'true' });
  const feet = add(svg, 'g', { ...edge, fill: paint('gold'), 'stroke-width': 3.6, 'data-part': 'feet' });
  path(feet, 'M164 321 Q153 320 147 332 Q137 332 130 339 C126 343 128 348 133 348 Q139 346 144 343 C139 349 143 353 147 351 Q153 349 157 343 C154 350 159 352 163 350 Q171 345 176 337 C181 328 173 321 164 321 Z', paint('gold'));
  path(feet, 'M239 321 Q249 322 253 332 Q264 332 269 338 C273 341 272 347 267 348 Q261 346 256 342 C260 349 256 352 252 351 Q247 349 243 343 C244 350 239 352 235 350 Q227 344 223 335 C221 327 228 321 239 321 Z', paint('gold'));
  path(feet, 'M139 339 Q144 336 150 337 M157 339 Q161 336 166 334 M237 338 Q233 334 231 334 M252 338 Q259 337 263 340', 'none', {
    stroke: '#fcda9a', 'stroke-width': 1.5, opacity: .7,
  });

  const body = add(svg, 'g', { ...edge, 'data-part': 'body' });
  path(body, 'M118 207 C136 187 170 184 200 185 C234 185 263 191 284 213 C309 242 304 293 277 317 C257 337 226 339 200 339 C163 339 132 333 115 314 C91 290 92 236 118 207 Z', paint('body'), { 'stroke-width': 4.7 });
  path(body, 'M153 207 C179 197 220 199 249 210 C272 231 285 261 272 287 C278 284 281 283 283 287 C279 300 269 306 262 309 L268 309 C258 322 244 322 235 326 L240 327 C228 334 214 333 207 331 L210 335 C192 337 183 333 176 332 L176 335 C161 333 150 327 143 320 L146 325 C131 319 119 308 119 302 L125 305 C112 292 115 272 120 258 C128 235 139 218 153 207 Z', paint('bib'), { stroke: 'none' });
  path(body, 'M132 232 C160 216 242 219 268 234 C265 241 252 250 235 251 C206 254 163 249 134 242 Z', '#935c43', { stroke: 'none', opacity: .17 });
  const feathers = [
    [153, 244, -18, 1], [176, 249, -9, 1.07], [201, 250, 1, 1.15], [226, 246, 8, 1], [246, 241, 18, .8],
    [145, 266, -16, .76], [166, 272, -8, .91], [189, 276, -2, .92], [213, 274, 5, 1], [237, 269, 15, .81],
    [157, 288, -18, .72], [177, 298, -9, .8], [200, 300, 3, .92], [223, 296, 12, .75], [242, 285, 23, .79],
    [174, 315, -13, .52], [198, 319, 0, .56], [221, 316, 12, .61],
  ];
  feathers.forEach(([x, y, angle, scale], index) => {
    path(body, 'M-5 -3 Q-2 2 0 3 Q3 1 5 -4 Q4 4 0 7 Q-4 5 -5 -3 Z', index % 2 ? '#ad724c' : '#a66b45', {
      transform: `translate(${x} ${y}) rotate(${angle}) scale(${scale})`, stroke: 'none', opacity: index < 10 ? .72 : .49,
    });
  });

  const leftWing = add(body, 'g', { 'data-part': 'left-wing' });
  path(leftWing, 'M126 209 C104 210 83 234 75 258 C71 270 71 282 77 284 Q84 283 91 272 C83 291 81 305 88 309 Q96 310 105 297 C102 307 105 314 111 313 C130 309 145 284 151 259 C156 235 148 217 126 209 Z', paint('wing'), { 'stroke-width': 4.4 });
  path(leftWing, 'M86 264 C95 245 106 233 123 227 M100 281 C109 265 117 256 127 252 M114 290 Q124 279 131 263', 'none', { stroke: '#8a543e', 'stroke-width': 2.7, opacity: .82 });
  path(leftWing, 'M90 254 Q102 234 115 230 M109 270 Q119 256 128 251', 'none', { stroke: '#f6ca92', 'stroke-width': 3.1, opacity: .48 });
  path(leftWing, 'M103 236 Q110 234 116 238 Q112 243 105 244 Q100 242 103 236 Z M89 249 Q95 247 97 251 Q95 255 90 256 Q87 254 89 249 Z M124 230 Q129 228 134 233 Q132 237 126 236 Q122 235 124 230 Z', '#f5cb92', { stroke: 'none', opacity: .48 });
  const rightWing = add(body, 'g', { 'data-part': 'right-wing' });
  path(rightWing, 'M127 209 C102 212 83 233 76 255 C71 269 71 280 76 282 Q83 284 91 272 C84 289 81 301 88 307 Q95 309 105 296 C102 306 104 312 110 312 C128 310 145 285 151 260 C155 237 146 216 127 209 Z', paint('wing'), { 'stroke-width': 4.4 });
  path(rightWing, 'M90 266 Q105 237 123 227 M101 281 Q111 262 128 252 M114 291 Q125 278 132 262', 'none', { stroke: '#8a543e', 'stroke-width': 2.7, opacity: .78 });
  path(rightWing, 'M90 254 Q101 235 115 230 M110 271 Q119 257 129 251', 'none', { stroke: '#f6ca92', 'stroke-width': 3.1, opacity: .42 });
  path(rightWing, 'M103 237 Q109 234 116 238 Q114 242 106 244 Q101 242 103 237 Z M90 249 Q95 247 97 252 Q94 255 90 256 Q87 254 90 249 Z M125 231 Q130 229 135 234 Q132 238 127 237 Q123 235 125 231 Z', '#f5cb92', { stroke: 'none', opacity: .44 });
  const wings = [leftWing, rightWing];
  return (fluff, tuck, breath, joy, glide = 0, opacity = 1) => {
    const scaleX = round(1 + .041 * fluff + .004 * breath);
    const scaleY = round(1 + .04 * fluff + (.005 + .009 * tuck) * breath);
    const liftY = round(-18 * glide);
    set(body, {
      transform: `${liftY ? `translate(0 ${liftY}) ` : ''}translate(200 321) scale(${scaleX} ${scaleY}) translate(-200 -321)`,
    });
    if (opacity < 1 || body.getAttribute('opacity')) set(body, { opacity });
    if (opacity < 1 || feet.getAttribute('opacity')) set(feet, { opacity });
    set(leftWing, { transform: `rotate(${round(6 * fluff + 5.12 * joy)} 124 221)` });
    set(rightWing, { transform: `translate(400 0) scale(-1 1) rotate(${round(5 * fluff)} 124 219)` });
    return wings;
  };
}

function makeEye(head, defs, name, paint, far) {
  const side = far ? 'right' : 'left';
  const eye = add(head, 'g', { 'data-part': `${side}-eye` });
  const clip = add(defs, 'clipPath', { id: name(`${side}-lid`) });
  const cutout = path(clip, '', '#000');
  const whites = path(eye, '', '#fff7e2');
  const pupils = add(eye, 'g', { 'clip-path': paint(`${side}-lid`) });
  const iris = add(pupils, 'ellipse', { cy: .45, rx: 12.5, ry: 13.1, fill: paint('iris') });
  const pupil = add(pupils, 'ellipse', { cy: -.5, rx: 8.5, ry: 10, fill: '#30211c' });
  const light = add(pupils, 'circle', { cy: -4.8, r: 3, fill: '#fff8e6' });
  const glint = add(pupils, 'circle', { cy: 5.1, r: 1.25, fill: '#fbe3ac', opacity: .8 });
  const contour = path(eye, '', 'none', { stroke: '#745038', 'stroke-width': 1.75 });
  const eyelid = path(eye, '', 'none', edge);
  const y = far ? 130 : 132;
  return (x, turn, glance, opening, joy, gazeX, gazeY, yaw) => {
    const eyeAngle = far ? .39 : -.39;
    const perspective = yaw ? Math.cos(yaw + eyeAngle) / Math.cos(eyeAngle) : 1;
    const width = round((far ? 1 - .22 * turn : 1 + .025 * turn) * Math.max(.43, perspective));
    const tilt = round((far ? 4 : -3.4) + (far ? 3 : -1) * turn);
    const top = 6 - 24 * opening;
    const bottom = 6 + 13 * opening;
    const left = mix(-14, -15, joy), right = mix(14, 15, joy);
    const start = round(3 * joy), end = round(2 * joy);
    // Both aperture edges converge on the upper arc of the smiling eye.
    const lid = `M${left} ${start} C-9 ${mix(top, -12, joy)} 8 ${mix(top, -14, joy)} ${right} ${end}`;
    const aperture = `${lid} C${mix(9, 8, joy)} ${mix(bottom, -14, joy)} -9 ${mix(bottom, -12, joy)} ${left} ${start} Z`;
    const irisX = (far ? -1 : 0) - 6.5 * glance + 2.5 * turn + gazeX;
    set(eye, { transform: `translate(${x} ${y}) rotate(${tilt}) scale(${width} 1)` });
    show(eye, far && yaw ? ease(perspective, .025, .24) : 1);
    set(cutout, { d: aperture });
    set(whites, { d: aperture });
    set(pupils, { visibility: opening ? 'visible' : 'hidden', opacity: 1 - channel((joy - .72) / .28) });
    set(iris, { cx: irisX, cy: .45 + gazeY });
    set(pupil, { cx: irisX - .8, cy: -.5 + gazeY });
    set(light, { cx: irisX - 4.2, cy: -4.8 + gazeY });
    set(glint, { cx: irisX + 4.6, cy: 5.1 + gazeY });
    set(contour, { d: aperture, opacity: opening * .52 * (1 - joy) });
    set(eyelid, { d: lid, 'stroke-width': mix(4.5 - 1.2 * opening, 5.2, joy) });
  };
}

function makeBeak(head, gold) {
  const beak = add(head, 'g', { ...edge, 'data-part': 'beak' });
  const closed = add(beak, 'g', { 'data-part': 'closed-beak' });
  const shell = path(closed, '', gold, { 'stroke-width': 3, 'data-part': 'profile-beak' });
  const seam = path(closed, '', 'none', { stroke: '#93552f', 'stroke-width': 1.55 });
  const gleam = path(closed, '', 'none', { stroke: '#fff0c1', 'stroke-width': 1.6 });
  const speech = add(beak, 'g', { 'data-part': 'speech-beak' });
  const lower = path(speech, '', gold, { 'stroke-width': 3 });
  const gap = path(speech, '', '#74392b', { 'data-part': 'beak-opening', stroke: 'none' });
  const tongue = path(speech, '', '#ee977a', { stroke: 'none' });
  const upper = add(speech, 'g');
  path(upper, 'M-12 9 C-8 5 -6 0 -2 -1 C2 -3 8 4 12 9 Q5 14 -1 13 Q-7 12 -12 9 Z', gold, { 'stroke-width': 3 });
  path(upper, 'M-5 5 Q-2 1 2 3', 'none', { stroke: '#ffebba', 'stroke-width': 1.6 });

  function drawMouth(mouth, tucked) {
    const open = mouth.open * (1 - tucked);
    const mix = channel(6 * open);
    set(closed, { opacity: 1 - mix });
    set(speech, { opacity: mix, visibility: mix ? 'visible' : 'hidden' });
    if (!mix) return;
    const jaw = round(27 + 9 * open);
    const gapEnd = round(12 + 18 * open);
    const tongueY = round(gapEnd - 3.5 * open);
    set(speech, { transform: `scale(${round(1 + (.19 * mouth.wide - .14 * mouth.round) * open)} 1)` });
    set(lower, { d: `M-10 9 C-8 16 -5 ${jaw} 0 ${jaw} C5 ${jaw} 9 19 11 9 Z` });
    set(gap, { d: `M-9 9 Q0 6 10 9 C8 17 4 ${gapEnd} 0 ${gapEnd} C-4 ${gapEnd} -8 16 -9 9 Z` });
    set(tongue, { d: `M-4 ${tongueY} Q0 ${round(tongueY - 2 * open)} 4 ${tongueY} Q3 ${gapEnd} 0 ${gapEnd} Q-3 ${gapEnd} -4 ${tongueY} Z` });
    set(upper, { transform: `translate(0 ${round(-1.6 * open)})` });
  }

  function drawBeak(x, turn, tuck, joy, yaw) {
    const width = round((1 - .1 * turn) * mix(1, 1.04, joy));
    set(beak, { transform: `translate(${x} ${round(148 + 16.7 * tuck)}) scale(${width} ${mix(1, .95, joy)})` });
    const profile = ease(yaw, .21, 1.25);
    const edgeX = (frontal, side) => mix(frontal, side, profile);
    set(shell, { d: `M${edgeX(-12, -9)} 9 C${edgeX(-8, -8)} 5 ${edgeX(-5, -4)} 0 ${edgeX(-1, 1)} -2 C${edgeX(2, 8)} -3 ${edgeX(9, 15)} 2 ${edgeX(11, 17)} 8 C${edgeX(12, 19)} 13 ${edgeX(8, 15)} 22 ${edgeX(3, 12)} 28 Q${edgeX(0, 9)} 32 ${edgeX(-3, 9)} 28 Q${edgeX(-9, 7)} 22 ${edgeX(-12, -9)} 9 Z` });
    set(seam, { d: `M${mix(-9, -9.8, joy)} ${mix(11, 10.1, joy)} Q${edgeX(-2, 8)} ${mix(edgeX(17, 14), 18.5, joy)} ${edgeX(10, 16)} ${mix(11, 9.1, joy)} M${edgeX(-6, -3)} 6 Q${edgeX(-3, 2)} 2 ${edgeX(1, 6)} 2` });
    set(gleam, { d: `M${edgeX(-7, -5)} 7 Q${edgeX(-4, 0)} 2 ${edgeX(.3, 5)} 1.5` });
    show(beak, 1 - ease(yaw, 1.46, 1.78));
    set(shell, { 'data-profile': yaw < .42 ? 'front' : yaw < 1.46 ? 'side' : 'nape' });
  }

  return { beak, drawBeak, drawMouth };
}

function makeNape(head) {
  const nape = add(head, 'g', { 'data-part': 'nape' });
  path(nape, 'M116 80 C138 57 175 47 210 50 C240 50 268 63 282 81 Q290 90 291 105 Q280 91 265 90 Q278 101 283 118 Q267 108 252 108 Q267 117 273 132 Q259 124 241 126 Q255 138 259 150 Q243 145 226 148 Q238 158 243 172 Q226 162 212 164 Q222 178 221 190 Q207 181 194 180 Q198 195 194 205 Q182 195 168 192 Q169 207 164 216 Q145 207 135 193 Q133 204 128 204 Q113 192 108 175 Q104 183 99 180 Q91 162 95 143 Q90 149 88 146 Q93 109 116 80 Z',
    '#a06546', { opacity: .46 });
  path(nape, 'M100 140 C113 111 139 99 169 99 Q196 99 218 112 M110 159 C124 135 159 130 188 139 M129 180 C144 160 170 160 188 167 M147 194 Q157 179 178 183 M120 112 Q132 83 165 76 Q193 70 217 80 M209 90 Q233 77 255 91',
    'none', { stroke: '#784732', 'stroke-width': 3.2, 'stroke-linecap': 'round', opacity: .69 });
  path(nape, 'M105 136 C124 106 151 105 165 104 M117 158 Q136 139 161 141 M131 180 Q150 165 171 169 M137 101 Q154 86 177 84 M199 105 Q221 99 241 111 M184 74 Q203 64 222 72',
    'none', { stroke: '#edb880', 'stroke-width': 3.25, 'stroke-linecap': 'round', opacity: .57 });
  path(nape, 'M118 127 Q127 113 140 116 Q135 123 126 124 Z M154 118 Q166 109 176 115 Q170 120 160 121 Z M139 149 Q149 141 159 147 Q153 153 145 154 Z M177 148 Q187 143 195 150 Q190 154 182 154 Z M178 199 Q190 196 199 202 Q192 208 181 206 Z M226 85 Q239 82 247 89 Q242 93 231 91 Z',
    '#e2a76e', { opacity: .44 });
  return nape;
}

function makeHead(parent, defs, name, paint) {
  const head = add(parent, 'g', { 'data-part': 'head' });
  const crown = 'M89 179 C83 173 85 155 87 146 C77 157 78 145 83 131 C90 111 101 97 112 86 C95 93 108 77 128 65 C139 58 154 52 166 50 C151 49 159 43 176 40 Q190 37 204 40 C199 36 208 35 222 37 Q242 40 251 49 C249 44 259 46 271 53 C288 63 298 74 298 82 C308 88 322 111 324 128 C325 139 319 137 314 132 C320 144 324 163 319 170 Q316 174 312 168 C312 183 304 199 294 208 C281 220 263 224 238 227 C200 233 155 229 132 219 C112 211 100 199 93 186 C90 190 85 185 89 179 Z';
  path(head, crown, paint('crown'), { ...edge, 'stroke-width': 5 });
  const crownClip = add(defs, 'clipPath', { id: name('crown-edge') });
  path(crownClip, crown, '#000');
  path(head, 'M129 67 C153 51 176 50 193 52 Q207 52 218 58 C206 52 206 47 217 47 C230 47 246 54 254 61 C252 52 264 56 275 64 C256 60 246 65 232 76 C215 78 199 84 190 91 Q180 78 169 73 C155 66 138 71 126 77 Z', '#8f553c', { opacity: .45 });
  path(head, 'M112 98 Q123 80 152 71 Q170 65 182 72 Q155 67 132 91 Q124 97 118 104 Z M99 124 Q103 112 116 106 Q113 118 103 128 Z M285 81 Q299 92 304 105 Q292 100 284 91 Z M306 127 Q316 136 314 150 Q307 144 306 127 Z', '#f6ca94', { opacity: .56 });
  path(head, 'M105 128 Q98 142 99 155 M111 172 Q112 184 121 190 M299 172 Q298 187 291 193', 'none', {
    stroke: '#824c3a', 'stroke-width': 2.8, 'stroke-linecap': 'round', opacity: .62,
  });
  const nape = makeNape(head);
  const faceClip = paint('crown-edge');
  const mask = path(head, '', paint('mask'), { 'data-part': 'face-mask' });
  const light = path(head, '', 'none', {
    stroke: '#fff3d8', 'stroke-width': 3.1, 'stroke-linecap': 'round', opacity: .72,
  });
  const blush = path(head, '', '#de9364', { opacity: .25 });
  const freckles = path(head, '', 'none', {
    stroke: '#bc7d59', 'stroke-width': 1.6, 'stroke-linecap': 'round', opacity: .49,
  });
  const drawLeftEye = makeEye(head, defs, name, paint, false);
  const drawRightEye = makeEye(head, defs, name, paint, true);
  const { beak, drawBeak, drawMouth } = makeBeak(head, paint('gold'));
  const glasses = illustratedProps.glasses(head, 155, 132, 244, 130, 23);
  const anchors = {
    mouth: add(beak, 'g', { 'data-anchor': 'mouth', 'aria-hidden': 'true' }),
    plaster: add(head, 'g', { 'data-anchor': 'plaster' }),
    headwear: add(head, 'g', { 'data-anchor': 'headwear', 'aria-hidden': 'true' }),
  };
  let clipFace = false;

  function draw(turn, glance, fluff, tuck, breath, opening, joy, activity) {
    const yaw = activity.yaw ?? 0;
    const clip = yaw > 0;
    if (clipFace !== clip) {
      clipFace = clip;
      for (const layer of [mask, light, blush, freckles]) set(layer, { 'clip-path': clip ? faceClip : 'none' });
    }
    const headX = round(-5 * turn - 4 * tuck + activity.x);
    const headY = round(.62 * breath - 6 * fluff + 45 * tuck + 1.1 * tuck * breath - 4.2 * joy + activity.y);
    const tilt = round(-5 * turn - 8.5 * tuck + 1.6 * fluff + activity.tilt);
    const width = round(1 - .055 * turn + .021 * fluff - .038 * tuck + activity.width);
    const liftTilt = joy ? ` rotate(${round(2.4 * joy)} 200 191)` : '';
    set(head, { transform: `translate(${headX} ${headY}) translate(200 191) rotate(${tilt}) scale(${width} 1) translate(-200 -191)${liftTilt}` });

    // Project the same face around the crown. Parts beyond its horizon collapse
    // at the silhouette, leaving the near eye and nape during the shoulder hold.
    const frontalX = x => 200 - 21 * turn + (x - 200) * (1 - (x < 200 ? .13 : .21) * turn);
    const faceX = yaw ? x => {
      const longitude = Math.asin((x - 200) / 116);
      const projection = 200 + 116 * Math.sin(Math.min(Math.PI / 2, longitude + yaw));
      return round(projection + (frontalX(x) - x) * (1 - ease(yaw, 0, .37)));
    } : x => round(frontalX(x));
    show(nape, ease(yaw, .47, 1.57));
    set(mask, { d: `M${faceX(104)} 146 C${faceX(101)} 115 ${faceX(117)} 84 ${faceX(147)} 76
      C${faceX(166)} 70 ${faceX(189)} 80 ${faceX(200)} 95
      C${faceX(213)} 77 ${faceX(236)} 68 ${faceX(257)} 77 C${faceX(282)} 84 ${faceX(300)} 110 ${faceX(301)} 136
      Q${faceX(302)} 151 ${faceX(296)} 157 Q${faceX(296)} 151 ${faceX(293)} 149 C${faceX(294)} 169 ${faceX(283)} 185 ${faceX(275)} 191
      L${faceX(276)} 183 Q${faceX(267)} 200 ${faceX(252)} 199 L${faceX(254)} 194
      C${faceX(239)} 207 ${faceX(214)} 213 ${faceX(200)} 210 C${faceX(181)} 215 ${faceX(160)} 209 ${faceX(148)} 201 L${faceX(149)} 207
      Q${faceX(131)} 203 ${faceX(125)} 189 L${faceX(124)} 195 Q${faceX(113)} 186 ${faceX(112)} 168 L${faceX(110)} 174 Q${faceX(103)} 161 ${faceX(104)} 146 Z` });
    set(light, { d: `M${faceX(110)} 136 Q${faceX(115)} 103 ${faceX(139)} 89 Q${faceX(155)} 79 ${faceX(174)} 87
      M${faceX(218)} 90 Q${faceX(235)} 77 ${faceX(252)} 84 Q${faceX(274)} 90 ${faceX(282)} 111` });
    set(blush, {
      d: `M${faceX(127)} 162 Q${faceX(133)} 157 ${faceX(143)} 159 Q${faceX(150)} 162 ${faceX(149)} 167 Q${faceX(141)} 174 ${faceX(130)} 169 Q${faceX(125)} 167 ${faceX(127)} 162 Z
        M${faceX(252)} 158 Q${faceX(262)} 153 ${faceX(270)} 157 Q${faceX(275)} 160 ${faceX(270)} 166 Q${faceX(265)} 169 ${faceX(256)} 168 Q${faceX(249)} 165 ${faceX(252)} 158 Z`,
      opacity: mix(.25, .48, joy),
      transform: `translate(0 ${round(-6.6 * joy)})`,
    });
    set(freckles, { d: `M${faceX(133)} 157 l2 -2 m4 4 l2 -2 M${faceX(259)} 156 l2 -2 m4 3 l2 -2`,
      transform: `translate(0 ${round(-5.3 * joy)})` });
    drawLeftEye(round(faceX(155) - 4 * ease(yaw, .92, 1.8)), turn, glance, opening, joy, activity.gazeX, activity.gazeY, yaw);
    drawRightEye(faceX(244), turn, glance, opening, joy, activity.gazeX, activity.gazeY, yaw);
    const beakX = round(faceX(200) - 2 * turn - 8 * ease(yaw, .7, 1.45));
    drawBeak(beakX, turn, tuck, joy, yaw);
    show(glasses, activity.action === 'typing' ? ease(activity.amount, .28, .76) : 0);
    const plasterWidth = yaw ? `scale(${mix(.69, .36, ease(yaw, .26, 1.83))} .69)` : 'scale(.69)';
    set(anchors.plaster, { transform: `translate(${faceX(132)} 110) rotate(${round(-20 - 4 * turn + 8 * yaw)}) ${plasterWidth}` });
    const headwearYaw = yaw ? ` translate(200 0) scale(${mix(1, .78, ease(yaw, .12, 1.83))} 1) translate(-200 0)` : '';
    set(anchors.headwear, { transform: `translate(${round(-8 * turn + 13 * Math.sin(yaw))} -25)${headwearYaw}` });
    // Work in world coordinates when a feather or cup touches the transformed beak.
    if (activity.action !== 'preen' && activity.action !== 'sip' && activity.action !== 'thinking' && activity.action !== 'snack') return;
    const radians = (tilt + 2.4 * joy) * Math.PI / 180;
    const beakDx = (beakX - 200) * width, beakDy = 162 + 16.7 * tuck - 191;
    return [
      200 + headX + beakDx * Math.cos(radians) - beakDy * Math.sin(radians),
      191 + headY + beakDx * Math.sin(radians) + beakDy * Math.cos(radians),
    ];
  }

  return { head, anchors, draw, drawMouth };
}

function makeScarfFront(svg, paint) {
  const tail = add(svg, 'g', { ...edge, 'stroke-width': 3.7, 'data-part': 'scarf-tail' });
  path(tail, 'M260 210 C269 206 277 210 283 214 C284 232 294 251 297 270 L299 279 Q299 284 294 283 L291 276 L291 284 Q288 290 284 285 L281 278 L281 286 Q277 290 274 286 L271 276 L270 283 Q267 286 264 282 C261 264 251 231 251 219 Z', paint('under-scarf'));
  path(tail, 'M270 218 C279 212 290 210 298 214 C304 235 313 273 318 292 L320 302 Q320 306 316 306 Q313 307 312 303 L308 294 L308 307 Q307 312 303 311 Q301 311 299 308 L295 297 L295 310 Q293 315 289 314 Q286 314 285 310 L281 298 L281 310 Q279 313 276 311 Q273 310 272 304 L269 293 C270 268 259 238 260 226 Z', paint('tail'));
  path(tail, 'M269 232 Q281 257 281 288 M280 229 Q291 259 298 288 M291 226 Q299 250 307 279', 'none', { stroke: '#cad18d', 'stroke-width': 1.5, opacity: .6 });
  path(tail, 'M271 291 Q291 295 314 286', 'none', { stroke: '#53623b', 'stroke-width': 2.1 });

  const wrap = path(svg, '', paint('scarf'), { ...edge, 'stroke-width': 4.35, 'data-part': 'scarf-rim' });
  const highlight = path(svg, '', 'none', { stroke: '#dde3a1', 'stroke-width': 2.15, 'stroke-linecap': 'round', opacity: .7 });
  const fold = path(svg, '', 'none', { stroke: '#4e6039', 'stroke-width': 2.7, 'stroke-linecap': 'round', opacity: .8 });
  const stitch = path(svg, 'M104 220 l4 1 m6 0 l4 1 m6 1 l4 1 m6 1 l4 1 m6 2 l4 1 m6 2 l4 1 m6 1 l4 1 m6 1 l4 1 m7 1 h4 m7 0 h4 m7 0 l4 -.5 m7 -.5 l4 -1 m6 -1 l4 -1 m7 -2 l4 -1 m6 -2 l4 -1 m7 -3 l4 -1 m6 -3 l4 -1 m6 -3 l4 -1 m6 -3 l4 -1 m5 -1 l3 -.5', 'none', {
    stroke: '#d6dd96', 'stroke-width': 1.4, 'stroke-linecap': 'round', opacity: .43,
  });
  return (left, rim, fluff, tuck, breath, scarfLift = 0, phase = 0, opacity = 1) => {
    const flutter = scarfLift ? -36 * scarfLift - 11 * Math.sin(phase * Math.PI * 10) * scarfLift : 0;
    set(tail, { transform: `rotate(${round(1.9 * fluff - 1.1 * tuck + .47 * breath + flutter)} 273 216)` });
    if (opacity < 1 || wrap.getAttribute('opacity')) {
      set(tail, { opacity });
      set(wrap, { opacity });
      set(highlight, { opacity: round(.7 * opacity) });
      set(fold, { opacity: round(.8 * opacity) });
      set(stitch, { opacity: round(.43 * opacity) });
    }
    set(wrap, { d: `${rim} C313 202 316 213 310 219 C297 217 275 232 252 237 C225 246 203 250 176 246 C151 243 ${left(131)} 235 ${left(111)} 234 C${left(100)} 233 ${left(95)} 235 ${left(91)} 230 C${left(86)} 224 ${left(86)} 213 ${left(94)} 205 Z` });
    set(highlight, { d: `M${left(98)} 211 C${left(114)} 203 ${left(137)} 207 164 ${round(214 - 3 * tuck)} C186 ${round(221 - 8 * tuck)} 210 ${round(224 - 6 * tuck)} 238 214 C265 206 288 197 303 203` });
    set(fold, { d: `M${left(101)} 227 C${left(124)} 227 ${left(144)} 236 179 240 C209 244 230 239 255 230 C275 223 289 215 305 214` });
  };
}

function makeWingReach(layer, paint, side) {
  const left = side === 'left';
  const group = add(layer, 'g', { ...edge, 'data-part': `${side}-active-wing` });
  const silhouette = path(group, '', paint('wing'), { 'stroke-width': 4.2 });
  const shafts = path(group, '', 'none', { stroke: '#84523b', 'stroke-width': 2.4 });
  const highlight = path(group, '', 'none', { stroke: '#f8cc93', 'stroke-width': 3.2, opacity: .63 });
  const tip = add(group, 'circle', { r: 0, 'data-part': `${side}-wingtip` });
  const shoulderX = left ? 126 : 274, shoulderY = 229;
  const restX = left ? 100 : 300, restY = 303;
  return (target, amount, width, restingWing) => {
    const reveal = ease(amount, .03, .37);
    show(restingWing, 1 - reveal);
    show(group, reveal);
    if (!reveal) return;
    const x = mix(restX, target[0], amount), y = mix(restY, target[1], amount);
    const dx = x - shoulderX, dy = y - shoulderY;
    const length = Math.max(1, Math.hypot(dx, dy));
    const sideSign = left ? 1 : -1;
    const acrossX = -dy / length * width * sideSign, acrossY = dx / length * width * sideSign;
    const pt = (along, across) => `${round(shoulderX + along * dx + across * acrossX)} ${round(shoulderY + along * dy + across * acrossY)}`;
    set(silhouette, { d: `M${pt(0, -13)} C${pt(.24, -23)} ${pt(.56, -20)} ${pt(.81, -12)}
      C${pt(.91, -8)} ${pt(.97, -5)} ${pt(1, 0)} Q${pt(1.02, 7)} ${pt(.88, 10)}
      Q${pt(.94, 18)} ${pt(.77, 17)} Q${pt(.81, 24)} ${pt(.65, 24)}
      C${pt(.44, 31)} ${pt(.20, 33)} ${pt(.04, 18)} Q${pt(-.13, 3)} ${pt(0, -13)} Z` });
    set(shafts, { d: `M${pt(.23, -8)} Q${pt(.62, -10)} ${pt(.93, 2)}
      M${pt(.25, 4)} Q${pt(.55, 1)} ${pt(.85, 10)} M${pt(.17, 15)} Q${pt(.45, 10)} ${pt(.72, 17)}` });
    set(highlight, { d: `M${pt(.13, -4)} Q${pt(.38, -15)} ${pt(.66, -8)}
      M${pt(.32, 13)} Q${pt(.43, 11)} ${pt(.52, 13)}` });
    set(tip, { cx: x, cy: y });
    return [x, y];
  };
}

function makeMoth(layer, part) {
  const moth = add(layer, 'g', { ...edge, 'data-part': part, 'aria-hidden': 'true', 'pointer-events': 'none' });
  path(moth, 'M-1 0 C-9 -3 -12 -10 -6 -10 Q-1 -11 0 -3 C1 -10 6 -12 9 -9 Q11 -4 1 0', '#f8d790', { 'stroke-width': 1.6 });
  add(moth, 'ellipse', { cy: 1, rx: 1.8, ry: 5, fill: '#8b6953', 'stroke-width': 1.1 });
  return moth;
}

function makeTrackingMoth(svg) {
  // Placed behind the clipped head, so the moth disappears behind the crown.
  const moth = makeMoth(svg, 'tracking-moth');
  return ({ moth: position, phase, amount }) => {
    show(moth, position ? ease(amount, .22, .72) * pulse(phase, 0, .13, .43, .52) : 0);
    if (!position) return;
    const [x, y] = position;
    const flutter = .88 + .25 * Math.cos(phase * 55 * Math.PI);
    set(moth, { transform: `translate(${round(x)} ${round(y)}) rotate(${mix(25, -34, ease(phase, .15, .41))}) scale(1.45 ${round(flutter)})` });
  };
}

function makeActivities(svg, defs, prefix, paint) {
  const layer = add(svg, 'g', { 'aria-hidden': 'true', 'pointer-events': 'none' });
  const monitor = illustratedProps.monitor(layer, defs, prefix);
  set(monitor.group, { 'data-part': 'game-monitor', transform: 'translate(326 146) scale(.96) translate(-413 -216)' });
  const gamepad = illustratedProps.gamepad(layer);
  set(gamepad.group, { 'data-part': 'activity-gamepad' });
  const thought = illustratedProps.thought(layer);
  set(thought.group, { transform: 'translate(-43 -5)' });
  const tools = ['search', 'edit', 'test'].map(action => [action, illustratedProps.tool(layer, action)]);
  const speck = makeMoth(layer, 'idle-speck');
  const leftWing = makeWingReach(layer, paint, 'left');
  const rightWing = makeWingReach(layer, paint, 'right');
  const rings = add(layer, 'g', { 'data-part': 'glass-contact' });
  add(rings, 'ellipse', { rx: 21, ry: 26, fill: '#d8e6d9', 'fill-opacity': .14, stroke: '#806e55', 'stroke-width': 1.6 });
  add(rings, 'ellipse', { rx: 14.5, ry: 19, fill: 'none', stroke: '#f4e3bf', 'stroke-width': 2.6 });
  path(rings, 'M-8 -22 L-11 -29 M5 -24 L6 -32 M17 -17 L23 -22', 'none',
    { stroke: '#c6a97f', 'stroke-width': 2.4, 'stroke-linecap': 'round' });
  const mug = illustratedProps.mug(layer);
  const snackbar = illustratedProps.snackbar ? illustratedProps.snackbar(layer) : null;
  const punchingBag = illustratedProps.punchingBag ? illustratedProps.punchingBag(layer) : null;
  const dumbbell = illustratedProps.dumbbell ? illustratedProps.dumbbell(layer) : null;
  const musicNotes = illustratedProps.musicNotes ? illustratedProps.musicNotes(layer) : null;
  const laptop = illustratedProps.laptop(layer);
  const gustWind = add(layer, 'g', { 'data-part': 'gust-wind', 'aria-hidden': 'true', 'pointer-events': 'none' });
  const gustStreak1 = path(gustWind, 'M105 186 Q198 158 292 178 Q326 186 350 164', 'none', { stroke: '#d9f2cc', 'stroke-width': 5.2, 'stroke-linecap': 'round', opacity: .9 });
  const gustStreak2 = path(gustWind, 'M88 228 Q195 205 308 224 Q346 232 372 210', 'none', { stroke: '#8fd49a', 'stroke-width': 4.4, 'stroke-linecap': 'round', opacity: .85 });
  const gustStreak3 = path(gustWind, 'M122 266 Q216 246 312 264 Q340 270 356 254', 'none', { stroke: '#eef8df', 'stroke-width': 3.2, 'stroke-linecap': 'round', opacity: .78 });
  const gustLeaf1 = path(gustWind, 'M0 0 Q8 -6 16 0 Q8 6 0 0 Z', '#99c97b', { stroke: '#4d6a3a', 'stroke-width': 1.4 });
  const gustLeaf2 = path(gustWind, 'M0 0 Q6 -5 13 0 Q6 5 0 0 Z', '#e4d59c', { stroke: '#6c5a37', 'stroke-width': 1.3 });
  const stealthVeil = add(layer, 'g', { 'data-part': 'stealth-veil', 'aria-hidden': 'true', 'pointer-events': 'none' });
  add(stealthVeil, 'ellipse', { cx: 200, cy: 235, rx: 128, ry: 112, fill: '#2c5b4a', 'fill-opacity': .16, stroke: '#8ad4b0', 'stroke-width': 2.4, 'stroke-dasharray': '12 10', opacity: .75 });
  const stealthFeather1 = path(stealthVeil, 'M-10 0 Q0 -5 10 0 Q0 5 -10 0 Z', '#b97e4f', { stroke: '#5a3a26', 'stroke-width': 1.4 });
  const stealthFeather2 = path(stealthVeil, 'M-8 0 Q0 -4 8 0 Q0 4 -8 0 Z', '#d9a46d', { stroke: '#5a3a26', 'stroke-width': 1.2 });
  const stealthTalons = add(layer, 'g', { 'data-part': 'stealth-talons', 'aria-hidden': 'true', 'pointer-events': 'none' });
  path(stealthTalons, 'M278 198 Q322 216 332 266', 'none', { stroke: '#fff3c4', 'stroke-width': 5.4, 'stroke-linecap': 'round' });
  path(stealthTalons, 'M296 188 Q340 212 348 260', 'none', { stroke: '#9ae2b8', 'stroke-width': 4.0, 'stroke-linecap': 'round' });
  path(stealthTalons, 'M262 212 Q302 232 312 276', 'none', { stroke: '#9ae2b8', 'stroke-width': 3.6, 'stroke-linecap': 'round' });

  return (pose, beak, restingWings, close) => {
    const { action, amount, phase } = pose;
    const gaming = action === 'game', thinking = action === 'thinking', sipping = action === 'sip';
    const snacking = action === 'snack', bagging = action === 'bag', lifting = action === 'lift', jamming = action === 'jam';
    const gusting = action === 'gust', swooping = action === 'silentSwoop';
    const working = action === 'typing' || action === 'search' || action === 'edit' || action === 'test';
    const reveal = ease(amount, .29, .8);
    const camera = ease(amount, .02, .75) * (action === 'track' ? pulse(phase, 0, .12, .68, .97) : 1);
    show(monitor.group, gaming ? reveal : 0);
    show(gamepad.group, gaming ? reveal : 0);
    show(thought.group, thinking ? reveal : 0);
    show(laptop, working ? reveal : 0);
    show(mug, sipping ? reveal : 0);
    show(speck, pose.speck ? reveal : 0);
    show(gustWind, gusting ? amount * (pose.sweep ?? 0) : 0);
    show(stealthVeil, swooping ? amount * Math.max(pose.stealth ?? 0, pose.glide ?? 0) : 0);
    show(stealthTalons, swooping ? amount * (pose.snatch ?? 0) : 0);
    if (snackbar) show(snackbar.group, snacking ? amount * (pose.hold ?? 0) : 0);
    if (punchingBag) show(punchingBag.group, bagging ? amount : 0);
    if (dumbbell) show(dumbbell.group, lifting ? amount * (pose.hold ?? 0) : 0);
    if (musicNotes) show(musicNotes.group, jamming ? amount * (pose.env ?? 0) : 0);
    let left, right, leftAmount = amount, rightAmount = amount, leftWidth = 1, rightWidth = 1;
    let room = null;

    if (action === 'preen') {
      leftAmount = amount * pulse(phase, 0, .22, .62, .77);
      left = [beak[0] + 8 - 21 * pose.stroke, beak[1] + 1 + 6 * pose.stroke];
      leftWidth = .91;
    } else if (action === 'tap') {
      leftAmount = amount * pose.lift;
      left = [113 - 7 * pose.contact, 157 - 12 * pose.contact];
      leftWidth = 1 + .21 * pose.contact;
    } else if (gaming) {
      const steer = pulse(phase, .09, .16, .19, .28) + pulse(phase, .57, .64, .67, .75);
      const press = pulse(phase, .34, .44, .47, .55) + pulse(phase, .78, .85, .89, .97);
      set(gamepad.group, { transform: `translate(205 ${round(287 - 2 * press)}) scale(1.13)` });
      gamepad.draw(steer, press);
      monitor.draw(phase, steer, press);
      left = [182 + 4 * steer, 271 + 5 * steer - 2 * press];
      right = [240 - 9 * press, 268 + 9 * press];
      leftWidth = rightWidth = .79;
      room = [52, 20, 529, close ? 333 : 365];
    } else if (action === 'track') {
      room = [53, 20, 401, close ? 278 : 365];
    } else if (working) {
      const leftKey = pulse(phase, .04, .12, .17, .24) + pulse(phase, .49, .57, .62, .69);
      const rightKey = pulse(phase, .26, .34, .39, .46) + pulse(phase, .72, .81, .86, .94);
      const top = mix(355, 247, ease(amount, .10, 1));
      set(laptop, { transform: `translate(200 ${top}) scale(1.03) translate(-200 -288)` });
      left = [159, top - 13 + 13 * leftKey];
      right = [242, top - 13 + 13 * rightKey];
      leftWidth = rightWidth = .82;
      for (const [toolAction, tool] of tools) {
        const checking = action === toolAction ? pulse(phase, .15, .41, .77, .97) : 0;
        show(tool.group, checking * reveal);
        if (!checking) continue;
        right = [mix(right[0], 317, checking), mix(right[1], 230, checking)];
        set(tool.group, { transform: `translate(${right[0]} ${right[1]}) rotate(${round(18 + 9 * Math.sin(2 * Math.PI * phase))}) scale(.97)` });
        tool.draw(phase);
      }
      room = [53, 20, action === 'typing' ? 347 : 373, Math.max(close ? 327 : 365, top + 139)];
    } else if (thinking) {
      thought.draw(phase);
      right = [beak[0] + 16, beak[1] + 18 + 2.6 * Math.sin(phase * 2 * Math.PI)];
      rightWidth = .82;
      room = [53, 20, 389, close ? 273 : 365];
    } else if (sipping) {
      const x = mix(295, beak[0] + 16, pose.lift), y = mix(295, beak[1] + 34, pose.lift);
      set(mug, { transform: `translate(${x} ${y}) rotate(${round(-8 + 14 * pose.lift)})` });
      right = [x + 25, y - 16];
      rightWidth = .82;
      room = [53, 20, 351, close ? 312 : 365];
    } else if (snacking) {
      const bx = beak ? beak[0] : 200, by = beak ? beak[1] : 162;
      const rx = mix(258, bx + 22, pose.eat);
      const ry = mix(244, by + 32 - 6 * pose.chomp, pose.eat);
      right = [rx + 18, ry + 12];
      rightAmount = amount * pose.hold;
      rightWidth = .84;
      left = [mix(230, 190, pose.tearPull), mix(236, 224, pose.tearPull)];
      leftAmount = amount * pose.tearReach;
      leftWidth = .84;
      if (snackbar) {
        set(snackbar.group, { transform: `translate(${round(rx - 2)} ${round(ry - 2)}) rotate(${round(-12 - 14 * pose.eat)}) scale(.86)` });
        snackbar.draw(phase);
      }
      room = [53, 20, 355, close ? 310 : 365];
    } else if (bagging) {
      left = [124 - 6 * pose.punch, 232 - 5 * pose.punch];
      leftAmount = amount * pose.guard;
      leftWidth = .86;
      right = [mix(298 - 10 * pose.wind, 344, pose.punch), mix(242 + 6 * pose.wind, 208, pose.punch)];
      rightAmount = amount * pose.guard;
      rightWidth = .88;
      if (punchingBag) {
        set(punchingBag.group, { transform: 'translate(362 94) scale(.94)' });
        punchingBag.draw(phase);
      }
      room = [53, 20, 412, close ? 320 : 365];
    } else if (lifting) {
      const hx = mix(298, 314 + pose.shake, pose.press);
      const hy = mix(244, 134 + pose.shake * .5, pose.press);
      right = [hx, hy + 10];
      rightAmount = amount * pose.hold;
      rightWidth = .86;
      if (dumbbell) {
        set(dumbbell.group, { transform: `translate(${round(hx)} ${round(hy)}) rotate(${round(-12 + 12 * pose.press + pose.shake * .9)}) scale(.86)` });
        dumbbell.draw(phase);
      }
      room = [53, -18, 386, close ? 310 : 365];
    } else if (jamming) {
      const tapL = Math.max(0, pose.beat);
      const tapR = Math.max(0, -pose.beat);
      left = [126, 254 - 22 * tapL];
      right = [274, 254 - 22 * tapR];
      leftAmount = rightAmount = amount * pose.env;
      leftWidth = rightWidth = .86;
      if (musicNotes) {
        set(musicNotes.group, { transform: 'translate(200 185) scale(.86)' });
        musicNotes.draw(phase);
      }
      room = [53, 0, 347, close ? 295 : 365];
    } else if (gusting) {
      const w = pose.windup ?? 0, s = pose.sweep ?? 0;
      left = [mix(44, 186, s) - 10 * w, mix(176, 250, s) - 16 * w];
      right = [mix(356, 326, s) + 12 * w, mix(176, 224, s) - 16 * w];
      leftAmount = rightAmount = amount * Math.max(w, s, pose.lift ?? 0);
      leftWidth = rightWidth = 1.06;
      const shift = round(-38 + 94 * phase);
      set(gustStreak1, { transform: `translate(${shift} ${round(-6 * s)})` });
      set(gustStreak2, { transform: `translate(${round(shift * 1.15)} ${round(4 * s)})` });
      set(gustStreak3, { transform: `translate(${round(shift * .85)} 0)` });
      set(gustLeaf1, { transform: `translate(${round(140 + 210 * phase)} ${round(190 + Math.sin(phase * 14) * 14)}) rotate(${round(phase * 320)})` });
      set(gustLeaf2, { transform: `translate(${round(115 + 230 * phase)} ${round(248 + Math.cos(phase * 12) * 12)}) rotate(${round(-phase * 260)})` });
      room = [28, 12, 392, close ? 295 : 365];
    } else if (swooping) {
      const c = pose.crouch ?? 0, g = pose.glide ?? 0, sn = pose.snatch ?? 0;
      left = [mix(116, mix(36, 152, sn), Math.max(g, sn)), mix(258, mix(194, 270, sn), Math.max(g, sn)) - 14 * g];
      right = [mix(284, mix(364, 294, sn), Math.max(g, sn)), mix(258, mix(194, 254, sn), Math.max(g, sn)) - 14 * g];
      leftAmount = rightAmount = amount * Math.max(c * .5, g, sn);
      leftWidth = rightWidth = mix(.92, 1.04, g);
      set(stealthFeather1, { transform: `translate(${round(120 - 24 * phase)} ${round(176 + 34 * phase)}) rotate(${round(-24 + 55 * phase)})` });
      set(stealthFeather2, { transform: `translate(${round(268 - 32 * phase)} ${round(202 + 28 * phase)}) rotate(${round(18 - 48 * phase)})` });
      set(stealthTalons, { transform: `translate(${round(-12 + 26 * sn)} ${round(-8 + 14 * sn)}) scale(${round(.86 + .22 * sn)})` });
      room = [24, 0, 384, close ? 295 : 365];
    } else if (pose.speck) {
      const [x, y] = pose.speck;
      set(speck, { transform: `translate(${round(x)} ${round(y)}) rotate(${round(-23 + 31 * phase)}) scale(1 ${round(.75 + .25 * Math.cos(phase * 37 * Math.PI))})` });
      if (action === 'bat') {
        right = [x - 3, y + 4];
        rightAmount = amount * pulse(phase, .36, .64, .67, .88);
      }
      room = [53, 20, 401, close ? 268 : 365];
    }

    if (!working) for (const [, tool] of tools) show(tool.group, 0);
    const leftTip = leftWing(left, left ? leftAmount : 0, leftWidth, restingWings[0]);
    rightWing(right, right ? rightAmount : 0, rightWidth, restingWings[1]);
    const impact = leftTip ? (pose.contact ?? 0) * amount : 0;
    show(rings, impact);
    if (impact) set(rings, { transform: `translate(${leftTip.join(' ')}) scale(${round(.82 + .25 * (1 - impact))})` });

    const leisure = gaming && reveal >= .45 ? 'game' : 'none';
    const attention = action === 'tap' || action === 'wait' ? action : 'none';
    set(svg, { 'data-idle-scene': leisure, 'data-attention-pose': attention });
    return { room, camera };
  };
}

export class IllustratedMossArt {
  #mouth = { open: 0, round: 0, wide: 0 };
  #tuck = 0;
  #bite = 0;
  #drawBody;
  #drawScarfFront;
  #scarfBack;
  #neckCutout;
  #headLayer;
  #face;
  #drawTrackingMoth;
  #drawActivities;

  constructor(mount) {
    this.svg = add(mount, 'svg', { class: 'cartoon-svg illustrated-moss-art', role: 'img', 'aria-label': 'Illustrated owl' });
    const prefix = `illustrated-moss-${++artCount}-`;
    const name = part => prefix + part;
    const paint = part => `url(#${name(part)})`;
    const defs = add(this.svg, 'defs');
    makePalette(defs, name);
    const neckClip = add(defs, 'clipPath', { id: name('neck') });
    this.#neckCutout = path(neckClip, '', '#000');
    this.#drawBody = makeBody(this.svg, paint);
    this.#drawTrackingMoth = makeTrackingMoth(this.svg);
    this.#scarfBack = path(this.svg, '', paint('under-scarf'), { ...edge, 'stroke-width': 4.1 });
    this.#headLayer = add(this.svg, 'g', { 'clip-path': paint('neck') });
    this.#face = makeHead(this.#headLayer, defs, name, paint);
    this.headElement = this.#face.head;
    this.anchors = this.#face.anchors;
    this.#drawScarfFront = makeScarfFront(this.svg, paint);
    this.#drawActivities = makeActivities(this.svg, defs, prefix, paint);
    this.draw();
  }

  draw(pose = {}, options = {}) {
    const { view = 'upper' } = options;
    const turn = channel(pose.turn);
    const glance = channel(pose.glance);
    const blink = channel(pose.blink);
    const tuck = channel(pose.tuck);
    const baseActivity = activityPose(options, tuck);
    const personality = pose.personality;
    const activity = personality ? {
      ...baseActivity, y: baseActivity.y + personality.nod, tilt: baseActivity.tilt + personality.tilt,
      gazeX: baseActivity.gazeX + 2.5 * personality.look,
    } : baseActivity;
    const breath = channel(pose.breath, -1);
    const joy = Math.max(channel(pose.joy), activity.joy ?? 0) * (1 - tuck);
    const fluff = Math.max(channel(pose.fluff), .68 * joy, activity.fluff);
    this.#tuck = tuck;
    this.#bite = activity.bite;
    const opening = tuck === 1 ? 0 : 1 - Math.max(blink, activity.blink);
    const stealthFade = activity.action === 'silentSwoop' ? (activity.stealth ?? 0) * activity.amount : 0;
    const owlOpacity = stealthFade > 0 ? mix(1, .38, stealthFade) : 1;
    const glideLift = activity.action === 'silentSwoop' ? (activity.glide ?? 0) * activity.amount : 0;
    const wings = this.#drawBody(fluff, tuck, breath, joy, glideLift, owlOpacity);
    this.#drawTrackingMoth(activity);
    const beak = this.#face.draw(turn, glance, fluff, tuck, breath, opening, joy, activity);
    if (owlOpacity < 1 || this.#headLayer.getAttribute('opacity')) set(this.#headLayer, { opacity: owlOpacity });
    if (owlOpacity < 1 || this.#scarfBack.getAttribute('opacity')) set(this.#scarfBack, { opacity: owlOpacity });
    this.#updateMouth();

    // The front fabric and head's clip share an edge. As the head lowers the
    // beak disappears behind the wrap, with the feet left in world coordinates.
    const left = x => round(x - 18 * tuck * Math.min(1, (165 - x) / 71));
    const rim = `M${left(94)} 205 C${left(112)} 193 ${left(142)} 201 165 ${round(207 - 3 * tuck)}
      C200 ${round(217 - 10 * tuck)} 226 ${round(212 - 7 * tuck)} 248 204 C272 195 296 192 306 199`;
    set(this.#neckCutout, { d: `${rim} Q326 191 364 194 V-110 H22 V201 Q65 200 ${left(94)} 205 Z` });
    set(this.#scarfBack, { d: `M${left(93)} 204 C${left(111)} 180 157 188 193 191 C232 192 273 184 303 189 C315 192 318 203 311 214 L${left(92)} 226 Q${left(87)} 215 ${left(93)} 204 Z` });
    const scarfLift = activity.action === 'gust' ? (activity.lift ?? 0) * activity.amount : 0;
    this.#drawScarfFront(left, rim, fluff, tuck, breath, scarfLift, activity.phase ?? 0, owlOpacity);

    const close = view === 'head';
    const { room, camera } = this.#drawActivities(activity, beak, wings, close);
    if (options.workFrom && (options.activity?.action === 'tap' || options.activity?.action === 'wait')) {
      set(this.svg, { 'data-attention-pose': options.activity.action });
    }
    const top = close ? 26 + 18 * tuck : 20;
    const decoratedTop = this.anchors.headwear.childElementCount ? -65 + 36 * tuck : top;
    const bottom = close ? top + 236 : 365;
    const neutralLeft = close ? 66 : 53, neutralRight = close ? 334 : 347;
    const leftEdge = room ? mix(neutralLeft, room[0], camera) : neutralLeft;
    const topEdge = room ? mix(decoratedTop, Math.min(decoratedTop, room[1]), camera) : decoratedTop;
    const rightEdge = room ? mix(neutralRight, Math.max(neutralRight, room[2]), camera) : neutralRight;
    const bottomEdge = room ? mix(bottom, Math.max(bottom, room[3]), camera) : bottom;
    const box = [leftEdge, topEdge, rightEdge - leftEdge, bottomEdge - topEdge];
    set(this.svg, { viewBox: box.map(round).join(' '), role: this.anchors.plaster.childElementCount ? 'group' : 'img' });
  }

  setMouth(viseme) {
    const open = channel(viseme?.open);
    this.#mouth = { open, round: channel(viseme?.round), wide: channel(viseme?.wide) };
    this.#updateMouth();
  }

  #updateMouth() {
    const mouth = this.#mouth.open || !this.#bite ? this.#mouth : { open: this.#bite, round: 0, wide: 0 };
    this.#face.drawMouth(mouth, this.#tuck);
  }

  destroy() {
    this.svg.remove();
  }
}
