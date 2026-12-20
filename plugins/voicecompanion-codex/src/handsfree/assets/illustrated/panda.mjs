import { illustratedProps } from './props.mjs';

const svgNamespace = 'http://www.w3.org/2000/svg';
const ink = '#2c221b';
const floor = 418;
const still = { open: 0, wide: 0, round: 0 };
const round = value => Math.round(value * 1000) / 1000;
const channel = (value, min = 0, max = 1) => Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : 0;
const mix = (from, to, amount) => from + (to - from) * amount;
const coords = values => values.map(round).join(' ');
const edge = (width = 5, stroke = ink) => ({ stroke, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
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

function paint(defs, id, colors, x1 = '12%', y1 = '6%', x2 = '84%', y2 = '98%') {
  const gradient = add(defs, 'linearGradient', { id, x1, y1, x2, y2 });
  colors.forEach(([offset, color]) => add(gradient, 'stop', { offset, 'stop-color': color }));
  return `url(#${id})`;
}

function palette(svg, prefix) {
  const defs = add(svg, 'defs');
  const blushId = prefix + 'blush';
  const blush = add(defs, 'radialGradient', { id: blushId });
  add(blush, 'stop', { offset: 0, 'stop-color': '#ee9276', 'stop-opacity': .72 });
  add(blush, 'stop', { offset: .62, 'stop-color': '#f4a987', 'stop-opacity': .45 });
  add(blush, 'stop', { offset: 1, 'stop-color': '#f4a987', 'stop-opacity': 0 });
  return {
    defs,
    fur: paint(defs, prefix + 'fur', [[0, '#fffbef'], [.53, '#fbf1df'], [1, '#efdfc9']], '15%', '5%', '82%', '96%'),
    dark: paint(defs, prefix + 'dark', [[0, '#685a4e'], [.45, '#554941'], [1, '#372d28']], '14%', '4%', '84%', '96%'),
    patch: paint(defs, prefix + 'patch', [[0, '#64574b'], [.55, '#51443a'], [1, '#3e332a']], '20%', '5%', '80%', '95%'),
    iris: paint(defs, prefix + 'iris', [[0, '#382216'], [.53, '#533118'], [1, '#ac7040']], '30%', '8%', '70%', '98%'),
    blush: `url(#${blushId})`,
    pad: paint(defs, prefix + 'pad', [[0, '#c4977b'], [1, '#946c57']], '20%', '10%', '80%', '90%'),
    bamboo: paint(defs, prefix + 'bamboo', [[0, '#b9e386'], [.5, '#7ebb5c'], [1, '#558b43']], '10%', '0%', '90%', '100%'),
    wicker: paint(defs, prefix + 'wicker', [[0, '#e9b569'], [.42, '#dea250'], [1, '#9d5923']], '12%', '12%', '100%', '80%'),
    leather: paint(defs, prefix + 'leather', [[0, '#b87941'], [.5, '#935328'], [1, '#663919']], '12%', '8%', '96%', '100%'),
    flap: paint(defs, prefix + 'flap', [[0, '#a49751'], [.55, '#827b40'], [1, '#55562e']], '12%', '8%', '86%', '94%'),
    brass: paint(defs, prefix + 'brass', [[0, '#fae198'], [.45, '#e2af59'], [1, '#9f652c']], '20%', '12%', '80%', '100%'),
    shoot: paint(defs, prefix + 'shoot', [[0, '#adc451'], [.5, '#869c3a'], [1, '#53622c']], '5%', '18%', '92%', '80%'),
  };
}

function makeEar(head, colors, side, cx, cy, baseRot) {
  const ear = group(head, `ear-${side}`);
  path(ear, `M-28 9 C-36 -9 -24 -28 -6 -31 L-9 -34 Q0 -34 9 -30
    C25 -27 34 -13 32 2 C31 20 17 31 0 32 C-14 32 -24 23 -28 9 Z`, colors.dark, edge(4.5));
  path(ear, 'M-23 -7 C-18 -25 4 -29 18 -18 C3 -23 -12 -18 -23 -7 Z', '#a28c78', { opacity: .45 });
  path(ear, 'M-14 9 C-20 -6 -4 -16 7 -10 C19 -6 21 9 10 18 C1 25 -11 19 -14 9 Z', '#352922', { opacity: .76 });
  path(ear, 'M-11 0 Q-10 -9 0 -11 M11 17 Q7 22 0 22', 'none', { ...edge(2, '#877064'), opacity: .55 });
  return flick => set(ear, {
    transform: `translate(${coords([cx + (side === 'left' ? -2 : 2) * flick, cy + 3 * flick])}) rotate(${round(baseRot + (side === 'left' ? -18 : 18) * flick)})`,
  });
}

function makeEye(head, colors, prefix, side, cx, cy, scale, patchAngle) {
  const eye = group(head, `eye-${side}`, { transform: `translate(${cx} ${cy}) scale(${scale})` });
  const patchG = group(eye, `patch-${side}`, { transform: `rotate(${patchAngle})` });
  path(patchG, `M-25 3 C-20 -9 -15 -19 -6 -25 C4 -33 15 -31 22 -23
    C28 -16 29 -6 27 3 C25 15 18 26 5 31 C-5 35 -17 33 -23 27 C-30 21 -30 12 -25 3 Z`,
  colors.patch, edge(1.7, '#4b3b32'));
  path(patchG, 'M-13 -13 Q-1 -30 12 -25 Q0 -25 -13 -13 Z', '#a58a70', { opacity: .3 });

  const clipId = `${prefix}eye-${side}-clip`;
  const clip = add(colors.defs, 'clipPath', { id: clipId });
  add(clip, 'ellipse', { cx: 0, cy: 1, rx: 11.6, ry: 14.0 });

  const open = group(eye, 'open-eye');
  add(open, 'ellipse', { cx: 0, cy: 1, rx: 12.4, ry: 14.9, fill: '#fff7e6' });
  const irisClip = add(open, 'g', { 'clip-path': `url(#${clipId})` });
  const gaze = group(irisClip, 'gaze');
  add(gaze, 'ellipse', { cx: 1.1, cy: 1.8, rx: 9.5, ry: 12.3, fill: colors.iris });
  add(gaze, 'ellipse', { cx: 1.3, cy: .4, rx: 5.7, ry: 8.6, fill: '#271a12' });
  add(gaze, 'ellipse', { cx: -2.4, cy: -4.7, rx: 3.1, ry: 3.9, fill: '#fffaf2' });
  add(gaze, 'circle', { cx: 5.3, cy: 5.8, r: 1.5, fill: '#ffe9d0', opacity: .92 });
  add(open, 'ellipse', { cx: 0, cy: 1, rx: 12.4, ry: 14.9, fill: 'none', ...edge(2.5, '#312219') });
  path(open, 'M-10 -7 Q-5 -17 5 -13', 'none', edge(2.7, '#312219'));

  const lidShadow = path(eye, '', 'none', edge(6, '#292019'));
  const lid = path(eye, '', 'none', edge(3.5, '#f3dbc1'));
  const brow = path(eye, side === 'left' ? 'M-14 -24 Q-4 -25 10 -19' : 'M-10 -19 Q4 -25 14 -24',
    'none', { ...edge(3.5, '#38271c'), 'data-part': 'focused-brow' });

  return (blink, sleep, gazeX, gazeY, joy, focus) => {
    const closing = Math.max(blink, sleep, joy * .95, .15 * focus);
    const squishY = Math.max(.08, 1 - .92 * closing);
    const lidReveal = ease(closing, .66, .88);
    show(open, 1 - lidReveal);
    set(open, { transform: `scale(1 ${round(squishY)})` });
    set(gaze, { transform: `translate(${coords([channel(gazeX * .45, -3.4, 3.4), channel(gazeY * .43, -3.3, 3.3)])})` });
    const smileArch = joy > .3 && !sleep ? -11 : (sleep ? 8.5 : 3.5);
    const d = `M-12 2 Q0 ${smileArch} 12 2`;
    set(lidShadow, { d });
    set(lid, { d });
    show(lidShadow, lidReveal * .7);
    show(lid, lidReveal);
    show(brow, focus);
  };
}

function makeMouth(head) {
  const muzzle = group(head, 'muzzle');
  path(muzzle, 'M231 185 C232 180 242 178 248 179 C257 179 265 182 264 186 C263 190 254 195 248 198 C242 196 231 191 231 185 Z',
    '#423127', edge(3.1));
  path(muzzle, 'M236 184 Q245 180 258 184', 'none', { ...edge(2.4, '#ae9380'), opacity: .7 });

  // Sweet closed "w" smile
  const closed = path(muzzle, '', 'none', { ...edge(3.6), 'data-part': 'closed-smile' });

  // Happy open chirp / chew / speaking mouth
  const openG = group(muzzle, 'open-mouth');
  path(openG, 'M248 198 V204', 'none', edge(3.4));
  const cavity = path(openG, '', '#6f2f38', edge(3.4));
  const tongue = path(openG, '', '#f5918f');

  return ({ open = 0, wide = 0, round: rnd = 0 }, joy = 0, sleep = 0) => {
    const openAmt = Math.max(open, joy * .75) * (1 - sleep);
    const showingOpen = openAmt > .08;
    show(closed, showingOpen ? 0 : 1);
    show(openG, showingOpen ? 1 : 0);
    set(closed, {
      d: `M248 198 V206 M248 206 Q237 ${round(218 - 4 * sleep)} 228 ${round(209 + 2 * sleep)} M248 206 Q259 ${round(218 - 4 * sleep)} 268 ${round(209 + 2 * sleep)}`,
    });
    if (showingOpen) {
      const w = 16 + 8 * wide - 5 * rnd + 4 * joy;
      const drop = 6 + 20 * openAmt + 4 * rnd + 6 * joy;
      const l = round(248 - w), r = round(248 + w);
      set(cavity, {
        d: `M${l} 207 Q239 213 248 204 Q257 213 ${r} 207 C${round(r - 1)} ${round(210 + drop)} ${round(l + 1)} ${round(210 + drop)} ${l} 207 Z`,
      });
      set(tongue, {
        d: `M${round(l + 5)} ${round(209 + .46 * drop)} Q248 ${round(200 + .62 * drop)} ${round(r - 5)} ${round(209 + .46 * drop)} Q248 ${round(213 + .96 * drop)} ${round(l + 5)} ${round(209 + .46 * drop)} Z`,
      });
    }
  };
}

function makeFoot(body, colors, side) {
  const left = side === 'left';
  const foot = group(body, `foot-${side}`);
  const cx = left ? 162 : 332;
  const cy = 380;
  const rot = left ? -14 : 14;
  // Plump dark sitting paw turned toward viewer with adorable pink toe beans
  add(foot, 'ellipse', { cx: 0, cy: 0, rx: 43, ry: 34, fill: colors.dark, ...edge(5.0) });
  path(foot, 'M-28 -18 C-16 -28 14 -28 28 -16 C12 -22 -14 -22 -28 -18 Z', '#a08a75', { opacity: .42 });
  path(foot, 'M-35 7 q2 8 6 11 m54 -2 q4 -4 5 -10', 'none', { ...edge(2, '#291e19'), opacity: .55 });
  // Warm brown paw pad and toe beans.
  path(foot, 'M-15 6 C-17 -6 -7 -12 0 -10 C7 -12 17 -6 15 6 C14 16 6 20 0 19 C-6 20 -14 16 -15 6 Z', colors.pad, edge(2.4, '#36262a'));
  for (const [bx, by, br] of [[-17, -14, 7.2], [0, -19, 7.6], [17, -14, 7.2]]) {
    add(foot, 'circle', { cx: bx, cy: by, r: br, fill: colors.pad, ...edge(2.2, '#36262a') });
  }
  return (dx = 0, dy = 0, extraRot = 0) => set(foot, {
    transform: `translate(${coords([cx + dx, cy + dy])}) rotate(${round(rot + extraRot)})`,
  });
}

function makeRestingArm(body, colors, side) {
  const left = side === 'left';
  const arm = group(body, `arm-${side}`);
  const pivX = left ? 148 : 346;
  const pivY = 266;
  const d = left
    ? 'M148 260 C123 264 110 282 106 301 L103 300 Q105 307 103 313 C101 328 105 341 111 350 C120 364 140 364 152 346 C164 328 164 288 158 266 Z'
    : 'M346 260 C371 264 384 282 388 301 L392 299 Q389 307 391 313 C393 328 389 341 383 350 C374 364 354 364 342 346 C330 328 330 288 336 266 Z';
  path(arm, d, colors.dark, edge(4.5));
  path(arm, left
    ? 'M130 278 C118 289 114 304 115 320 M115 325 l3 10'
    : 'M364 278 C376 289 380 304 379 320 M379 325 l-3 10',
    'none', { ...edge(2.8, '#a08a75'), opacity: .45 });
  path(arm, left ? 'M121 350 q-4 -5 -4 -9 m14 13 q-4 -5 -3 -9' : 'M373 350 q4 -5 4 -9 m-14 13 q4 -5 3 -9',
    'none', { ...edge(2.1, '#2b211b'), opacity: .78 });
  return {
    el: arm,
    draw(dx = 0, dy = 0, angle = 0) {
      set(arm, { transform: `translate(${coords([dx, dy])}) rotate(${round(angle)} ${pivX} ${pivY})` });
    },
  };
}

function makeArmReach(layer, colors, side) {
  const left = side === 'left';
  const g = group(layer, `${side}-active-arm`);
  const silhouette = path(g, '', colors.dark, edge(4.8));
  const highlight = path(g, '', 'none', { ...edge(3.2, '#a08a75'), opacity: .48 });
  const padGroup = group(g, `${side}-paw-pad`);
  add(padGroup, 'ellipse', { cx: 0, cy: 2, rx: 9.5, ry: 7.5, fill: colors.pad });
  for (const [tx, ty] of [[-8, -7], [0, -10], [8, -7]]) {
    add(padGroup, 'circle', { cx: tx, cy: ty, r: 3.4, fill: colors.pad });
  }
  const shoulderX = left ? 156 : 338;
  const shoulderY = 266;
  const restX = left ? 128 : 366;
  const restY = 342;
  return (target, amount, width = 1, restingArm = null, showPads = 0) => {
    const reveal = ease(amount, .03, .34);
    if (restingArm) show(restingArm, 1 - reveal);
    show(g, reveal);
    if (!reveal) return null;
    const x = mix(restX, target[0], amount);
    const y = mix(restY, target[1], amount);
    const dx = x - shoulderX;
    const dy = y - shoulderY;
    const len = Math.max(1, Math.hypot(dx, dy));
    const sign = left ? 1 : -1;
    const acrossX = (-dy / len) * width * sign;
    const acrossY = (dx / len) * width * sign;
    const pt = (along, across) => `${round(shoulderX + along * dx + across * acrossX)} ${round(shoulderY + along * dy + across * acrossY)}`;
    set(silhouette, {
      d: `M${pt(0, -19)} C${pt(.28, -24)} ${pt(.68, -22)} ${pt(.90, -16)}
        C${pt(1.06, -12)} ${pt(1.10, 0)} ${pt(1.04, 14)}
        C${pt(.94, 24)} ${pt(.74, 24)} ${pt(.52, 22)}
        C${pt(.28, 22)} ${pt(.08, 24)} ${pt(-.04, 16)}
        Q${pt(-.14, 2)} ${pt(0, -19)} Z`,
    });
    set(highlight, { d: `M${pt(.18, -11)} Q${pt(.54, -15)} ${pt(.84, -7)}` });
    show(padGroup, showPads * reveal);
    if (showPads > .02) {
      const ang = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
      set(padGroup, { transform: `translate(${coords([x, y])}) rotate(${round(ang)})` });
    }
    return [x, y];
  };
}

function makeBackpack(body, colors, prefix) {
  const pack = group(body, 'backpack');
  const shoot = group(pack, 'backpack-bamboo');
  path(shoot, 'M117 197 C103 186 78 184 63 210 C86 207 105 212 117 197 Z', colors.shoot, edge(2.9, '#3e4525'));
  path(shoot, 'M111 194 C97 190 77 179 56 160 C82 153 103 166 111 194 Z', colors.shoot, edge(3.2, '#3e4525'));
  path(shoot, 'M64 162 Q91 169 105 188 M72 204 Q92 194 110 197', 'none', { ...edge(1.7, '#c2ce75'), opacity: .76 });
  const cane = group(shoot, 'packed-cane');
  path(cane, 'M119 230 C116 199 106 163 93 131 Q98 122 110 125 C124 163 130 198 136 228 Z',
    colors.shoot, edge(3.1, '#3e4525'));
  add(cane, 'ellipse', { cx: 102, cy: 127, rx: 9.2, ry: 3.8, transform: 'rotate(-18 102 127)', fill: '#59642e', ...edge(1.8, '#c0ce70') });
  path(cane, 'M100 135 Q115 174 124 220', 'none', { ...edge(2.1, '#d1da80'), opacity: .68 });
  path(cane, 'M105 165 Q112 158 122 160 M116 200 Q123 194 131 196', 'none', edge(4.2, '#4e5627'));
  path(cane, 'M106 164 Q113 160 121 161 M117 199 Q123 196 130 196', 'none', edge(1.7, '#b8c662'));

  const shape = 'M91 235 C111 223 149 224 165 241 C177 254 183 293 171 315 C158 338 114 346 87 330 C66 317 67 276 77 252 Q83 240 91 235 Z';
  path(pack, shape, colors.wicker, edge(4.4, '#54341f'));
  const weaveId = prefix + 'backpack-weave';
  const weaveClip = add(colors.defs, 'clipPath', { id: weaveId });
  path(weaveClip, shape, '#fff');
  const weave = group(pack, 'backpack-weave', { 'clip-path': `url(#${weaveId})` });
  const rows = `M72 251 Q121 275 178 249 M68 266 Q118 287 180 266 M67 280 Q116 303 180 282
    M69 295 Q117 319 177 298 M74 311 Q118 333 174 313 M83 327 Q118 342 163 329`;
  const stakes = `M94 229 C75 254 77 308 96 335 M108 225 C88 259 90 310 109 339 M122 226 C103 257 104 312 123 341
    M137 226 C120 255 118 316 137 340 M150 230 C137 256 133 312 150 338 M165 235 C153 264 149 313 162 334`;
  path(weave, rows, 'none', edge(3.4, '#8e542c'));
  path(weave, rows, 'none', { transform: 'translate(0 3)', ...edge(1.8, '#f5cb81'), opacity: .8 });
  path(weave, stakes, 'none', { ...edge(2.3, '#784728'), opacity: .88 });
  path(weave, stakes, 'none', { transform: 'translate(2.6 0)', ...edge(1.3, '#f4c578'), opacity: .69 });
  path(weave, `M79 268 Q84 271 89 272 M94 288 Q99 291 104 292 M107 278 Q112 281 118 281
    M81 301 Q86 305 92 307 M111 308 Q118 311 124 311 M94 319 Q101 323 106 324`,
  'none', { ...edge(2.6, '#ffe1a0'), opacity: .71 });
  path(pack, `M77 249 C83 229 102 218 123 217 C138 217 155 223 164 232
    C171 239 168 247 160 251 C149 256 144 247 134 250 C125 252 126 261 114 263
    C103 265 100 254 89 257 Q79 260 77 249 Z`, colors.flap, edge(3.7, '#4a3922'));
  path(pack, 'M83 250 Q87 231 111 224 Q133 217 154 230', 'none', { ...edge(1.9, '#c2a969'), opacity: .7 });
  path(pack, 'M85 249 Q98 245 104 253 Q112 259 119 253 Q126 243 135 245 Q141 243 151 248', 'none',
    { ...edge(1.4, '#e1c17c'), 'stroke-dasharray': '2 3', opacity: .7 });
  path(pack, 'M96 249 C99 245 106 247 107 252 L102 269 Q96 277 91 270 Q90 266 96 249 Z',
    colors.flap, edge(2.7, '#50381e'));
  add(pack, 'ellipse', { cx: 100, cy: 253.5, rx: 3.2, ry: 3.8, fill: colors.brass, ...edge(1.4, '#71502a') });
  add(pack, 'circle', { cx: 95.5, cy: 266, r: 1.6, fill: '#d2ab5d' });
  return { pack, cane };
}

function makeBuckle(strap, colors, x, y, angle) {
  const buckle = group(strap, 'strap-buckle', { transform: `translate(${x} ${y}) rotate(${angle})` });
  path(buckle, 'M-9 -12 H9 Q12 -12 12 -9 V9 Q12 12 9 12 H-9 Q-12 12 -12 9 V-9 Q-12 -12 -9 -12 Z M-7 -7 V7 H7 V-7 Z',
    colors.brass, { ...edge(1.8, '#4e301a'), 'fill-rule': 'evenodd' });
  path(buckle, 'M0 -7 V3', 'none', edge(2.2, '#f3c874'));
}

function makeBackpackStraps(body, colors) {
  const straps = group(body, 'backpack-straps');
  path(straps, `M127 238 C143 236 159 249 169 270 C179 294 167 323 152 336
    C141 347 125 349 110 344 L112 332 C125 337 138 333 145 325 C155 314 164 290 158 274
    C150 254 139 247 126 249 Z`, colors.leather, edge(3, '#432a1c'));
  path(straps, `M311 241 C332 247 346 269 354 292 C360 309 361 325 357 342 L345 345
    C348 330 347 316 341 297 C333 275 323 258 308 251 Z`, colors.leather, edge(3, '#432a1c'));
  path(straps, 'M132 242 C148 244 160 263 165 277 C169 297 159 321 149 329 Q134 344 116 339 M314 246 C332 254 343 273 350 296 Q356 320 352 337',
    'none', { ...edge(1.45, '#e5a464'), 'stroke-dasharray': '2 3', opacity: .8 });
  makeBuckle(straps, colors, 165, 286, -13);
  makeBuckle(straps, colors, 348, 291, -20);
}

function makeBambooStalk(parent, colors) {
  const stalk = group(parent, 'activity-bamboo');
  // Segmented green bamboo shoot + two crispy leaves
  path(stalk, 'M-7 48 L-5 -44 Q0 -48 5 -44 L7 48 Q0 52 -7 48 Z', colors.bamboo, edge(3.6));
  path(stalk, 'M-8 14 Q0 18 8 14 M-7 -14 Q0 -10 7 -14', 'none', edge(3.2, '#3d6833'));
  path(stalk, 'M-2 36 V-34', 'none', { stroke: '#dcf7b5', 'stroke-width': 2.4, 'stroke-linecap': 'round', opacity: .75 });
  path(stalk, 'M5 -22 C20 -34 34 -34 42 -26 C32 -16 18 -14 5 -22 Z', '#8ad06c', edge(3.0));
  path(stalk, 'M-5 -28 C-20 -42 -32 -40 -40 -32 C-30 -22 -16 -20 -5 -28 Z', '#a2dd7e', edge(3.0));
  return stalk;
}

// Grip positions and unwrapped angles keep the cane in Panda's paw through the spin.
const caneFrames = [
  // Phase, paw x and y, angle, amount drawn from the pack
  [.15, 126, 223, -14, 0],
  [.29, 111, 163, -19, 1],
  [.38, 124, 219, -86, 1],
  [.46, 151, 283, -185, 1],
  [.54, 206, 300, -274, 1],
  [.59, 224, 298, -244, 1],
  [.67, 315, 266, -303, 1],
  [.73, 301, 286, -283, 1],
  [.83, 171, 288, -434, 1],
  [.94, 126, 223, -374, 0],
];

function caneFrameAt(phase) {
  const next = caneFrames.findIndex(([time]) => phase <= time);
  if (next === 0) return caneFrames[0].slice(1);
  if (next === -1) return caneFrames.at(-1).slice(1);
  const [start, ...from] = caneFrames[next - 1];
  const [end, ...to] = caneFrames[next];
  const progress = ease(phase, start, end);
  return from.map((value, i) => mix(value, to[i], progress));
}

function makeSignatureMoves(body, effects, colors, packedCane, restingArms) {
  const dust = group(effects, 'rolling-thunder-dust');
  path(dust, 'M-118 6 Q-55 -16 49 -6 Q89 -9 103 8 Q63 25 -17 23 Q-79 22 -118 6 Z', '#e3b67d', { opacity: .3 });
  path(dust, 'M-125 -15 Q-93 -21 -65 -18 M-95 -34 Q-69 -38 -48 -37 M-56 4 Q-20 -6 22 -2',
    'none', edge(5, '#d2a46d'));
  path(dust, 'M-39 11 Q-19 1 4 5 M-87 5 Q-72 -2 -56 1', 'none', edge(3.6, '#fff3d4'));
  add(dust, 'ellipse', { cx: -109, cy: 1, rx: 9, ry: 5, fill: '#f1d0a1' });
  add(dust, 'ellipse', { cx: -135, cy: -22, rx: 5, ry: 3.5, fill: '#e8b880' });

  const moves = group(body, 'signature-moves', { 'aria-hidden': 'true', 'pointer-events': 'none' });
  const sweep = group(moves, 'bamboo-strike-sweep');
  path(sweep, 'M-119 17 Q-46 -25 115 -7 Q28 -2 -42 12 Q-90 25 -119 17 Z', '#aad66b', { opacity: .55 });
  path(sweep, 'M-127 15 Q-58 -23 81 -11 M-120 27 Q-91 13 -67 10',
    'none', { ...edge(3.4, '#67874c'), opacity: .76 });
  path(sweep, 'M-99 12 Q-58 -7 -12 -10', 'none', edge(4, '#ebf5c2'));
  path(sweep, 'M83 -17 Q99 -30 113 -27 Q105 -13 83 -17 Z M102 5 Q114 0 124 6 Q116 14 102 5 Z',
    '#a3c96c', edge(1.7, '#67874c'));

  const cane = group(moves, 'bamboo-strike-cane');
  const caneTip = group(cane, 'cane-tip');
  path(caneTip, 'M-7 11 L-8 -95 Q0 -101 8 -95 L8 11 Q0 16 -7 11 Z', colors.shoot, edge(3.2, '#3e4525'));
  add(caneTip, 'ellipse', { cx: 0, cy: -96, rx: 7.8, ry: 3.4, fill: '#586132', ...edge(1.7, '#c6d17b') });
  path(caneTip, 'M-4 -87 L-3 7', 'none', { ...edge(2.4, '#d8e797'), opacity: .9 });
  path(caneTip, 'M-8 -62 Q0 -66 8 -62 M-8 -27 Q0 -31 8 -27', 'none', edge(3.4, '#505b2e'));
  path(caneTip, 'M-6 -63 Q0 -65 7 -63 M-6 -28 Q0 -30 7 -28', 'none', edge(1.4, '#b9cb69'));
  const caneEnd = group(cane, 'cane-handle');
  path(caneEnd, 'M-7 5 Q0 10 8 5 L7 51 Q0 56 -7 51 Z', colors.shoot, edge(3.2, '#3e4525'));
  path(caneEnd, 'M-7 26 Q0 29 7 26 M-4 12 V47', 'none', edge(2.2, '#aebf66'));
  add(caneEnd, 'ellipse', { cx: 0, cy: 51, rx: 6.8, ry: 2.8, fill: '#59642e', ...edge(1.5, '#c0ce70') });

  const impact = group(moves, 'iron-paw-impact');
  path(impact, 'M36 -53 Q70 -29 65 13 Q62 39 40 56 M50 -48 Q80 -31 83 -8',
    'none', { ...edge(4.4, '#d4a36a'), opacity: .78 });
  path(impact, 'M24 -42 L37 -61 M48 -17 L68 -29 M51 10 L74 15 M42 31 L61 47',
    'none', edge(5.2, '#f2cc82'));
  path(impact, 'M89 -18 Q89 -12 96 -11 Q89 -9 87 -3 Q87 -9 81 -12 Q87 -12 89 -18 Z',
    '#ffeba9', edge(1.9, '#c39460'));

  const leftArm = makeArmReach(moves, colors, 'left');
  const rightArm = makeArmReach(moves, colors, 'right');
  const palm = group(moves, 'iron-paw-open-palm');
  path(palm, `M-28 25 C-41 21 -45 8 -40 -3 Q-37 -11 -28 -8 C-36 -23 -25 -34 -13 -26
    C-15 -41 5 -46 13 -30 C20 -43 36 -35 36 -20 C48 -22 52 -9 47 4
    L42 19 C35 37 15 43 -5 39 Q-23 36 -28 25 Z`, colors.dark, edge(4.7));
  path(palm, 'M-6 28 C-22 26 -18 13 -11 8 Q-1 -1 9 2 Q24 -1 31 12 C39 35 6 35 -6 28 Z',
    colors.pad, edge(2.2, '#382b28'));
  for (const [cx, cy, rx, ry] of [[-26, 4, 7, 9], [-15, -14, 7, 9], [1, -24, 7.5, 9.5], [20, -23, 7.5, 9.5], [35, -11, 6.5, 8.5]]) {
    add(palm, 'ellipse', { cx, cy, rx, ry, fill: colors.pad, ...edge(2, '#382b28') });
  }
  path(palm, 'M-10 15 Q0 5 13 7 M-18 -16 q2 -4 5 -5 M-2 -26 q2 -4 5 -5 M17 -25 q2 -4 5 -5',
    'none', { ...edge(1.9, '#e6bca0'), opacity: .85 });

  return (action, phase, gain, motion, bodyX) => {
    const caneMove = action === 'bambooStrike';
    const iron = action === 'ironPaw';
    const rolling = action === 'rollingThunder';
    const moveVisible = (caneMove || iron) && motion.move > 0;
    show(moves, moveVisible ? 1 : 0);
    show(dust, rolling ? gain * motion.rollDust : 0);
    if (rolling) {
      set(dust, { transform: `translate(${coords([248 + bodyX - 18, floor - 15])}) scale(${round(.75 + .25 * motion.rollProgress)})` });
    }

    const caneInPaw = caneMove ? gain * pulse(phase, .15, .235, .875, .94) : 0;
    show(packedCane, 1 - caneInPaw);
    show(cane, caneInPaw);
    show(sweep, caneMove ? gain * motion.sweep : 0);
    show(impact, iron ? gain * motion.pawImpact : 0);
    const palmReveal = iron ? gain * ease(motion.pawPush, .05, .72) : 0;
    show(palm, palmReveal);
    if (!moveVisible) return;

    if (caneMove) {
      const [x, y, angle, drawn] = caneFrameAt(phase);
      const grip = leftArm([x, y], gain * motion.move, .91, restingArms[0]);
      rightArm([322 + 25 * motion.sweep, 288 - 8 * motion.sweep], gain * motion.move, .88, restingArms[1]);
      if (grip) {
        set(cane, { transform: `translate(${coords(grip)}) rotate(${round(angle)})` });
        set(caneEnd, { transform: `scale(1 ${round(drawn)})` });
        set(sweep, { transform: `translate(${coords([grip[0] + 14, grip[1] + 8])}) rotate(${round(-26 - 30 * motion.strike)})` });
      }
    } else {
      const push = motion.pawPush;
      leftArm([178 - 5 * push, 253 + 22 * push], gain * motion.move, .9, restingArms[0], .6);
      const grip = rightArm([355 + 47 * push, 260 - 40 * push], gain * motion.move, 1 + .26 * push, restingArms[1]);
      if (grip) {
        const recoil = ease(phase, .45, .61);
        const position = `translate(${coords(grip)}) rotate(${round(12 + 12 * push)})`;
        set(palm, { transform: `${position} scale(${round(.63 + .54 * push)})` });
        set(impact, {
          transform: `translate(${coords([grip[0] + 21, grip[1] - 13])}) rotate(13) scale(${round(.76 + .38 * recoil)})`,
        });
      }
    }
  };
}

function makeProps(svg, head, colors, prefix, backing, restingArms) {
  const behindArms = group(svg, 'activity-props-back', { 'aria-hidden': 'true', 'pointer-events': 'none' });
  const monitor = illustratedProps.monitor(backing, colors.defs, prefix);
  // Moss-matched grounded full-sized monitor on Panda's floor
  set(monitor.group, { 'data-part': 'game-monitor', transform: 'translate(362 194) scale(1.09) translate(-413 -216)' });
  const gamepad = illustratedProps.gamepad(behindArms);
  set(gamepad.group, { 'data-part': 'activity-gamepad' });
  const phone = illustratedProps.phone(behindArms, colors.defs, prefix);
  set(phone.group, { transform: 'translate(370 302) rotate(-14) scale(.86) translate(-388 -380)' });
  const thought = illustratedProps.thought(behindArms);
  set(thought.group, { transform: 'translate(22 14) scale(1.02)' });
  const tools = Object.fromEntries(['search', 'edit', 'test'].map(name => [name, illustratedProps.tool(behindArms, name)]));
  const punchingBag = illustratedProps.punchingBag ? illustratedProps.punchingBag(behindArms) : null;
  const dumbbell = illustratedProps.dumbbell ? illustratedProps.dumbbell(behindArms) : null;
  const musicNotes = illustratedProps.musicNotes ? illustratedProps.musicNotes(behindArms) : null;
  const bamboo = makeBambooStalk(behindArms, colors);

  // Drifting bamboo leaf for idle watch / bat
  const leaf = group(behindArms, 'idle-leaf');
  path(leaf, 'M-12 2 C-4 -10 10 -10 16 -2 C8 8 -4 10 -12 2 Z', '#96d878', edge(2.2, '#325a2b'));
  path(leaf, 'M-9 2 Q2 -2 12 -2', 'none', { stroke: '#d8f5c4', 'stroke-width': 1.8, 'stroke-linecap': 'round' });

  // Reaching arms sit above gamepad/tools/bag/dumbbell/bamboo and behind mug/laptop/snackbar
  const armLayer = group(svg, 'active-arms', { 'aria-hidden': 'true', 'pointer-events': 'none' });
  const leftArm = makeArmReach(armLayer, colors, 'left');
  const rightArm = makeArmReach(armLayer, colors, 'right');

  const frontProps = group(svg, 'activity-props-front', { 'aria-hidden': 'true', 'pointer-events': 'none' });
  const mug = illustratedProps.mug(frontProps);
  const laptop = illustratedProps.laptop(frontProps);
  const snackbar = illustratedProps.snackbar ? illustratedProps.snackbar(frontProps) : null;
  const glasses = illustratedProps.glasses(head, 198, 170, 298, 168, 25);

  const rings = group(frontProps, 'glass-contact');
  add(rings, 'ellipse', { rx: 22, ry: 27, fill: '#daf2e4', 'fill-opacity': .16, stroke: '#5a8f6f', 'stroke-width': 1.8 });
  add(rings, 'ellipse', { rx: 14.5, ry: 19, fill: 'none', stroke: '#e8faef', 'stroke-width': 2.6 });
  path(rings, 'M-8 -22 L-11 -29 M5 -24 L6 -32 M17 -17 L23 -22', 'none', { stroke: '#a9e2be', 'stroke-width': 2.4, 'stroke-linecap': 'round' });

  return (action, phase, gain, motion, bodyY, worldMouth) => {
    const working = action === 'typing' || action === 'search' || action === 'edit' || action === 'test';
    const gaming = action === 'game';
    const scrolling = action === 'phone';
    const thinking = action === 'thinking';
    const sipping = action === 'sip';
    const snacking = action === 'snack';
    const bagging = action === 'bag';
    const lifting = action === 'lift';
    const jamming = action === 'jam';
    const bambooing = action === 'bamboo';
    const watching = action === 'watch';
    const batting = action === 'bat';
    const reveal = ease(gain, .18, .76);

    show(monitor.group, gaming ? reveal : 0);
    show(gamepad.group, gaming ? reveal : 0);
    show(phone.group, scrolling ? reveal : 0);
    show(laptop, working ? reveal : 0);
    show(glasses, working ? ease(gain, .26, .74) : 0);
    show(thought.group, thinking ? reveal : 0);
    show(mug, sipping ? reveal : 0);
    show(bamboo, bambooing ? gain * (motion.bambooHold ?? 0) : 0);
    show(leaf, (watching || batting) ? reveal : 0);
    if (snackbar) show(snackbar.group, snacking ? gain * (motion.snackHold ?? 0) : 0);
    if (punchingBag) show(punchingBag.group, bagging ? gain : 0);
    if (dumbbell) show(dumbbell.group, lifting ? gain * (motion.liftHold ?? 0) : 0);
    if (musicNotes) show(musicNotes.group, jamming ? gain * (motion.jamEnv ?? 0) : 0);

    let leftTarget = null, rightTarget = null;
    let leftAmt = gain, rightAmt = gain, leftW = .92, rightW = .92;
    let leftPads = 0, rightPads = 0;

    if (action === 'tap') {
      const liftAmt = pulse(phase, .08, .24, .58, .78);
      const contact = pulse(phase, .22, .27, .29, .35) + pulse(phase, .48, .54, .56, .62);
      leftTarget = [124 - 8 * contact, 206 - 14 * contact];
      leftAmt = gain * liftAmt;
      leftW = 1 + .16 * contact;
      leftPads = liftAmt;
      show(rings, contact * gain);
      if (contact) set(rings, { transform: `translate(${coords(leftTarget)}) scale(${round(.82 + .24 * (1 - contact))})` });
    } else {
      show(rings, 0);
    }

    if (gaming) {
      const steer = pulse(phase, .09, .16, .19, .28) + pulse(phase, .57, .64, .67, .75);
      const press = pulse(phase, .34, .44, .47, .55) + pulse(phase, .78, .85, .89, .97);
      set(gamepad.group, { transform: `translate(254 ${round(344 - 2 * press + bodyY * .3)}) scale(1.24)` });
      gamepad.draw(steer, press);
      monitor.draw(phase, steer, press);
      leftTarget = [226 + 4 * steer, 326 + 5 * steer - 2 * press + bodyY * .3];
      rightTarget = [292 - 9 * press, 322 + 9 * press + bodyY * .3];
      leftW = rightW = .82;
    } else if (scrolling) {
      phone.draw(-12 * (motion.swipe ?? 0));
      rightTarget = [356 - 10 * (motion.swipe ?? 0), 300 - 16 * (motion.swipe ?? 0)];
      rightW = .84;
    } else if (working) {
      const leftKey = pulse(phase, .04, .12, .17, .24) + pulse(phase, .49, .57, .62, .69);
      const rightKey = pulse(phase, .26, .34, .39, .46) + pulse(phase, .72, .81, .86, .94);
      const top = mix(412, 294, ease(gain, .10, 1));
      set(laptop, { transform: `translate(248 ${round(top)}) scale(1.05) translate(-200 -288)` });
      leftTarget = [196, top - 14 + 14 * leftKey];
      rightTarget = [300, top - 14 + 14 * rightKey];
      leftW = rightW = .84;
      for (const [name, tool] of Object.entries(tools)) {
        const checking = action === name ? pulse(phase, .15, .41, .77, .97) : 0;
        show(tool.group, checking * reveal);
        if (!checking) continue;
        rightTarget = [mix(rightTarget[0], 374, checking), mix(rightTarget[1], 254, checking)];
        set(tool.group, { transform: `translate(${coords(rightTarget)}) rotate(${round(18 + 9 * Math.sin(2 * Math.PI * phase))}) scale(.98)` });
        tool.draw(phase);
      }
    } else {
      for (const tool of Object.values(tools)) show(tool.group, 0);
    }

    if (thinking) {
      thought.draw(phase);
      rightTarget = [worldMouth[0] + 22, worldMouth[1] + 22 + 3 * Math.sin(phase * 2 * Math.PI)];
      rightW = .84;
    } else if (sipping) {
      const sipLift = motion.sipLift ?? 0;
      const mx = mix(326, worldMouth[0] + 18, sipLift);
      const my = mix(340, worldMouth[1] + 28, sipLift);
      set(mug, { transform: `translate(${coords([mx, my])}) rotate(${round(-8 + 14 * sipLift)})` });
      rightTarget = [mx + 25, my - 15];
      rightW = .84;
    } else if (bambooing) {
      const hold = motion.bambooHold ?? 0;
      const lift = motion.bambooLift ?? 0;
      const chomp = motion.chew ?? 0;
      const bx = mix(330, worldMouth[0] + 26, lift);
      const by = mix(320, worldMouth[1] + 22 - 7 * chomp, lift);
      rightTarget = [bx + 12, by + 22];
      rightAmt = gain * hold;
      rightW = .84;
      set(bamboo, { transform: `translate(${coords([bx, by])}) rotate(${round(-24 - 12 * lift + 5 * chomp)})` });
    } else if (snacking) {
      const hold = motion.snackHold ?? 0;
      const tearReach = motion.snackTear ?? 0;
      const tearPull = motion.snackPull ?? 0;
      const eat = motion.snackEat ?? 0;
      const chomp = motion.chew ?? 0;
      const rx = mix(320, worldMouth[0] + 24, eat);
      const ry = mix(314, worldMouth[1] + 28 - 7 * chomp, eat);
      rightTarget = [rx + 18, ry + 14];
      rightAmt = gain * hold;
      rightW = .84;
      leftTarget = [mix(rx - 22, rx - 58, tearPull), mix(ry - 14, ry - 26, tearPull)];
      leftAmt = gain * tearReach;
      leftW = .84;
      if (snackbar) {
        set(snackbar.group, { transform: `translate(${coords([rx - 2, ry - 2])}) rotate(${round(-12 - 14 * eat)}) scale(.94)` });
        snackbar.draw(phase);
      }
    } else if (bagging) {
      const guard = motion.bagGuard ?? 0;
      const punch = motion.bagPunch ?? 0;
      const wind = motion.bagWind ?? 0;
      leftTarget = [166 - 6 * punch, 290 - 8 * punch];
      leftAmt = gain * guard;
      leftW = .86;
      rightTarget = [mix(346 - 12 * wind, 408, punch), mix(286 + 6 * wind, 240, punch)];
      rightAmt = gain * guard;
      rightW = .92;
      if (punchingBag) {
        set(punchingBag.group, { transform: 'translate(432 126) scale(1.04)' });
        punchingBag.draw(phase);
      }
    } else if (lifting) {
      const hold = motion.liftHold ?? 0;
      const press = motion.liftPress ?? 0;
      const shake = motion.liftShake ?? 0;
      const hx = mix(356, 388 + shake, press);
      const hy = mix(292, 174 + shake * .5, press);
      rightTarget = [hx, hy + 10];
      rightAmt = gain * hold;
      rightW = .88;
      if (dumbbell) {
        set(dumbbell.group, { transform: `translate(${coords([hx, hy])}) rotate(${round(-12 + 12 * press + shake * .9)}) scale(.94)` });
        dumbbell.draw(phase);
      }
    } else if (jamming) {
      const env = motion.jamEnv ?? 0;
      const tapL = motion.jamTapL ?? 0;
      const tapR = motion.jamTapR ?? 0;
      leftTarget = [166, 306 - 24 * tapL];
      rightTarget = [330, 306 - 24 * tapR];
      leftAmt = rightAmt = gain * env;
      leftW = rightW = .88;
      if (musicNotes) {
        set(musicNotes.group, { transform: 'translate(248 214) scale(.96)' });
        musicNotes.draw(phase);
      }
    } else if (watching || batting) {
      const drift = ease(phase, .08, .68);
      const dart = ease(phase, .69, .93);
      const lx = 386 - 42 * drift + 48 * dart;
      const ly = 160 + 78 * drift - 34 * dart;
      set(leaf, { transform: `translate(${coords([lx, ly])}) rotate(${round(-24 + 42 * phase)}) scale(${round(.9 + .15 * Math.sin(phase * 14))})` });
      if (batting) {
        rightTarget = [lx - 8, ly + 8];
        rightAmt = gain * pulse(phase, .36, .62, .66, .86);
        rightW = .86;
      }
    }

    leftArm(leftTarget, leftTarget ? leftAmt : 0, leftW, restingArms[0], leftPads);
    rightArm(rightTarget, rightTarget ? rightAmt : 0, rightW, restingArms[1], rightPads);
  };
}

function activityPose(action, phase) {
  const wave = Math.sin(2 * Math.PI * phase);
  switch (action) {
    case 'bamboo': {
      const hold = pulse(phase, .04, .18, .82, .96);
      const lift = pulse(phase, .14, .28, .72, .88);
      const chomp = pulse(phase, .34, .40, .44, .50) + pulse(phase, .56, .62, .66, .72);
      const joy = pulse(phase, .74, .84, .92, 1);
      return {
        bambooHold: hold, bambooLift: lift, chew: chomp, joy: joy * .9,
        nod: 5 * chomp + 2 * lift, tilt: 4 * chomp - 2 * lift, gazeX: 2.2 * hold, gazeY: 2.8 * hold - 2 * lift,
      };
    }
    case 'bambooStrike': {
      const move = pulse(phase, 0, .13, .94, 1);
      const reach = pulse(phase, .02, .15, .29, .41);
      const twirl = pulse(phase, .35, .43, .5, .59);
      const strike = pulse(phase, .59, .66, .72, .8);
      const sweep = Math.max(.62 * twirl, pulse(phase, .61, .66, .70, .77));
      const proud = pulse(phase, .76, .83, .91, 1);
      return {
        move, strike, sweep, camera: pulse(phase, 0, .12, .91, 1),
        bodyX: -11 * reach + 9 * twirl + 20 * strike,
        bodyY: 3 * reach - 7 * strike, bodyTilt: -6 * reach - 7 * twirl + 9 * strike,
        headX: -6 * reach, tilt: -5 * reach + 6 * strike, nod: 3 * reach,
        leftFootX: -9 * move, rightFootX: 11 * move, rightFootY: -9 * twirl,
        joy: .59 * proud, gazeX: -5.8 * reach + 6.4 * strike, gazeY: -3 * reach + 3.2 * twirl,
        earBeat: .2 * twirl, focus: .85 * strike,
      };
    }
    case 'rollingThunder': {
      const tuck = pulse(phase, .03, .25, .72, .88);
      const rollProgress = ease(phase, .24, .73);
      const windup = pulse(phase, .03, .18, .24, .36);
      const travel = pulse(phase, .24, .73, .81, 1);
      const landing = pulse(phase, .74, .82, .85, .96);
      const cheer = pulse(phase, .78, .87, .92, 1);
      return {
        camera: pulse(phase, 0, .17, .9, 1),
        rollTuck: tuck, rollProgress, rollDust: pulse(phase, .34, .46, .74, .92),
        bodyX: -36 * windup + 76 * travel, bodyY: 34 * tuck + 7 * landing, bodyTilt: -14 * windup + 8 * landing,
        tilt: 12 * tuck - 5 * landing, headX: 15 * tuck, nod: 54 * tuck,
        leftFootX: 57 * tuck, rightFootX: -53 * tuck,
        leftFootY: -79 * tuck, rightFootY: -87 * tuck,
        joy: .75 * cheer, sipBlink: .87 * tuck, gazeX: 5.2 * travel, gazeY: 3 * tuck,
      };
    }
    case 'ironPaw': {
      const move = pulse(phase, 0, .15, .73, .96);
      const crouch = pulse(phase, .03, .16, .30, .43);
      const pawPush = pulse(phase, .32, .43, .53, .78);
      const pawImpact = pulse(phase, .385, .445, .49, .63);
      const proud = pulse(phase, .75, .83, .9, 1);
      return {
        move, pawPush, pawImpact, camera: pulse(phase, 0, .15, .84, 1),
        bodyX: 17 * pawPush - 9 * crouch, bodyY: -9 * move + 11 * crouch,
        bodyTilt: 7 * pawPush - 6 * crouch, headX: -5 * pawPush,
        tilt: 4 * pawPush - 6 * crouch, nod: 6 * crouch - 2 * pawPush,
        leftFootX: -24 * move, rightFootX: 22 * move, leftFootY: 5 * move, rightFootY: -11 * pawPush,
        joy: .7 * proud, focus: .93 * pawPush, gazeX: 5.8 * pawPush, gazeY: 1.8 * crouch,
      };
    }
    case 'bag': {
      const guard = pulse(phase, .04, .16, .82, .96);
      const punch = Math.max(pulse(phase, .22, .28, .32, .42), pulse(phase, .50, .56, .60, .70));
      const wind = pulse(phase, .14, .21, .22, .26) + pulse(phase, .42, .49, .50, .54);
      const proud = pulse(phase, .74, .82, .90, .98);
      return {
        bagGuard: guard, bagPunch: punch, bagWind: wind,
        bodyX: 11 * punch - 4 * wind, bodyTilt: 5.5 * punch - 3 * wind,
        tilt: 5 * punch - 3.5 * wind, nod: 4 * punch,
        joy: proud * .88, gazeX: 6.5 * guard, gazeY: -1.4 * guard,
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
      return {
        liftHold: hold, liftPress: press, liftShake: shake,
        bodyTilt: -3.5 * press, tilt: -4.5 * press + 3 * proud, nod: 4 * press - 2 * proud,
        joy: proud * .92, gazeX: 3.5 * hold, gazeY: -4.6 * press,
      };
    }
    case 'jam': {
      const env = pulse(phase, 0, .12, .86, 1);
      const beat = Math.sin(phase * Math.PI * 8);
      const sway = Math.sin(phase * Math.PI * 4);
      return {
        jamEnv: env, jamTapL: Math.max(0, beat), jamTapR: Math.max(0, -beat),
        bodyTilt: 4.5 * sway * env, tilt: 7 * sway * env, nod: (7 * Math.abs(beat) - 2) * env,
        earBeat: .6 * beat * env, joy: .8 * env, gazeX: 2.5 * sway * env,
      };
    }
    case 'snack': {
      const hold = pulse(phase, .02, .16, .84, .98);
      const tearReach = pulse(phase, .10, .20, .33, .44);
      const tearPull = ease(phase, .20, .34);
      const eat = pulse(phase, .34, .44, .78, .88);
      const chomp = pulse(phase, .41, .45, .48, .53) + pulse(phase, .57, .61, .64, .69) + pulse(phase, .73, .77, .80, .85);
      const finishJoy = pulse(phase, .80, .88, .94, 1);
      return {
        snackHold: hold, snackTear: tearReach, snackPull: tearPull, snackEat: eat, chew: chomp,
        joy: finishJoy * .88, gazeX: 2.2 * hold, gazeY: 3.2 * hold - 2 * eat,
        nod: 4 * chomp + 2 * eat, tilt: -2.8 * tearPull * tearReach + 3 * chomp,
      };
    }
    case 'sip': {
      const sipLift = pulse(phase, .08, .38, .58, .92);
      return { sipLift, nod: 5 * sipLift, tilt: 4 * sipLift, gazeX: 3, gazeY: 3.5 - 1.5 * sipLift, sipBlink: .38 * sipLift };
    }
    case 'typing':
      return { nod: 10 + 1.5 * Math.sin(phase * 12 * Math.PI), tilt: 1.5 * wave, gazeY: 6 };
    case 'search':
    case 'edit':
    case 'test': {
      const checking = pulse(phase, .2, .5, .76, .94);
      return { nod: 10 - 4 * checking, tilt: 4.5 * checking, gazeX: 6 * checking, gazeY: 5.5 - 4 * checking };
    }
    case 'thinking':
      return { tilt: -7 + 2 * wave, nod: -4, gazeX: 3.8, gazeY: -5.2 };
    case 'tap': {
      const lift = pulse(phase, .08, .24, .58, .78);
      const contact = pulse(phase, .22, .27, .29, .35) + pulse(phase, .48, .54, .56, .62);
      return { headX: -4 * lift, nod: 5 * lift + 3 * contact, tilt: -4 * lift };
    }
    case 'game': {
      const steer = Math.sin(2 * Math.PI * phase);
      return { headX: 9, nod: 6, tilt: 7 + 2 * steer, gazeX: 8, gazeY: 2.2 };
    }
    case 'phone': {
      const swipe = pulse(phase, .18, .3, .45, .58) + pulse(phase, .62, .74, .82, .94);
      return { tilt: 8, nod: 10, swipe, gazeX: 7, gazeY: 8 };
    }
    case 'watch':
    case 'bat': {
      const drift = ease(phase, .08, .68);
      const dart = ease(phase, .69, .93);
      return { tilt: 4 + 5 * drift, gazeX: 7 - 2 * drift + 2 * dart, gazeY: 1 + 4 * drift - 2 * dart };
    }
    case 'wait':
      return { tilt: 4 * wave, nod: -2 };
    case 'sleep':
      return { nod: 14, tilt: -6 };
    default:
      return {};
  }
}

export class IllustratedPandaArt {
  #body;
  #shadow;
  #backpack;
  #leftEar;
  #rightEar;
  #leftEye;
  #rightEye;
  #mouth;
  #leftFoot;
  #rightFoot;
  #leftArm;
  #rightArm;
  #blushLeft;
  #blushRight;
  #props;
  #moves;
  #speaking = false;

  constructor(mount) {
    this.svg = add(mount, 'svg', {
      class: 'cartoon-svg illustrated-panda-art', role: 'img', 'aria-label': 'Illustrated panda',
    });
    const prefix = `illustrated-panda-${++instances}-`;
    const colors = palette(this.svg, prefix);
    this.#shadow = add(this.svg, 'ellipse', { cx: 248, cy: floor, rx: 146, ry: 14, fill: '#1f1d24', opacity: .30, 'data-part': 'ground-shadow' });
    const backing = group(this.svg, 'distant-props', { 'aria-hidden': 'true', 'pointer-events': 'none' });
    const effects = group(this.svg, 'signature-effects', { 'aria-hidden': 'true', 'pointer-events': 'none' });

    const body = group(this.svg, 'body');
    this.#body = body;
    const { pack, cane } = makeBackpack(body, colors, prefix);
    this.#backpack = pack;

    const torso = group(body, 'torso');
    path(torso, `M152 252 C122 286 121 348 151 382 C171 403 207 411 236 410 L233 414
      Q245 411 253 411 L260 414 L267 410 C300 408 329 399 344 381 C374 351 373 286 344 252 C320 226 176 226 152 252 Z`,
    colors.fur, edge(4.7));
    path(torso, `M154 361 C183 385 206 392 222 393 L218 389 Q235 398 256 396 L252 392
      Q281 399 332 365 C309 396 283 407 249 407 C210 408 177 396 154 361 Z`, '#d8bda4', { opacity: .43 });
    path(torso, `M152 252 C178 228 318 228 344 252 C357 266 365 284 367 303
      C347 308 325 297 308 291 Q285 282 269 290 L274 295 L261 291 Q255 291 248 296
      L251 290 Q238 293 229 298 L232 293 C214 294 194 299 179 306 Q151 309 129 303 C131 284 140 265 152 252 Z`,
    colors.dark);
    path(torso, 'M155 255 Q169 250 188 258 M189 283 q12 -5 25 -4 m61 -3 q18 0 29 6', 'none', { ...edge(2.5, '#a08771'), opacity: .37 });
    path(torso, 'M273 303 q7 3 9 9 m-3 -13 q8 1 11 8 M184 357 q4 10 11 14 m-5 -14 q4 6 8 8',
      'none', { ...edge(2, '#c6a689'), opacity: .48 });

    this.#leftArm = makeRestingArm(body, colors, 'left');
    this.#rightArm = makeRestingArm(body, colors, 'right');
    makeBackpackStraps(body, colors);

    this.#leftFoot = makeFoot(body, colors, 'left');
    this.#rightFoot = makeFoot(body, colors, 'right');

    const head = group(body, 'head');
    this.#leftEar = makeEar(head, colors, 'left', 150, 88, -16);
    this.#rightEar = makeEar(head, colors, 'right', 344, 88, 14);

    const headShape = `M130 158 C135 114 173 79 218 69 Q230 61 237 60 L235 67
      Q247 55 260 51 Q257 61 250 67 Q262 58 273 61 L267 68 Q278 64 284 72
      C327 79 358 114 366 154 C371 174 367 188 370 196 L374 203 L370 202
      Q374 211 368 216 L367 210 C358 237 311 255 253 257 C194 259 146 240 133 216
      L131 221 Q127 214 130 209 L124 213 Q123 204 129 197 L123 200 Q127 191 129 185 Q127 172 130 158 Z`;
    path(head, headShape, colors.fur, edge(4.5));
    path(head, `M147 185 Q141 213 172 231 Q207 251 255 251 C299 250 334 235 354 214
      C338 239 294 253 255 254 C193 256 151 236 137 207 Q132 199 147 185 Z`, '#dfc6ad', { opacity: .52 });
    path(head, 'M157 111 Q183 84 220 79 Q184 89 157 111 Z', '#fffdf5', { opacity: .88 });
    path(head, 'M245 71 q7 -3 13 0 m4 1 q6 -1 11 4 M147 190 q-5 5 -5 10 m9 -6 q-4 5 -3 9 M352 189 q6 6 5 11',
      'none', { ...edge(1.9, '#c8a384'), opacity: .59 });

    this.#blushLeft = group(head, 'blush-left');
    add(this.#blushLeft, 'ellipse', { cx: 166, cy: 204, rx: 24, ry: 16, fill: colors.blush });
    this.#blushRight = group(head, 'blush-right');
    add(this.#blushRight, 'ellipse', { cx: 333, cy: 203, rx: 23, ry: 15, fill: colors.blush });

    this.#leftEye = makeEye(head, colors, prefix, 'left', 198, 168, 1, 0);
    this.#rightEye = makeEye(head, colors, prefix, 'right', 298, 167, .92, -35);
    this.#mouth = makeMouth(head);
    path(head, 'M237 233 Q247 237 258 232', 'none', { ...edge(1.8, '#d4af94'), opacity: .76 });

    this.headElement = head;
    const restingArms = [this.#leftArm.el, this.#rightArm.el];
    this.#moves = makeSignatureMoves(body, effects, colors, cane, restingArms);
    this.#props = makeProps(this.svg, this.headElement, colors, prefix, backing, restingArms);
    this.anchors = {
      mouth: group(this.headElement, 'mouth-anchor', { 'data-anchor': 'mouth', 'aria-hidden': 'true', transform: 'translate(248 206)' }),
      plaster: group(this.headElement, 'plaster-anchor', { 'data-anchor': 'plaster', transform: 'translate(246 106) rotate(-12) scale(.70)' }),
      headwear: group(this.headElement, 'headwear-anchor', { 'data-anchor': 'headwear', 'aria-hidden': 'true', transform: 'translate(48 -14)' }),
    };
    this.draw();
  }

  draw(pose = {}, { view = 'upper', speaking = false, activity, workFrom, reducedMotion = false, hidden = false, scene } = {}) {
    const frozen = reducedMotion || hidden;
    const source = workFrom ?? activity;
    const requested = source?.action;
    const gain = speaking || hidden || reducedMotion && requested !== 'wait' ? 0 : channel(source?.intensity);
    const action = gain ? (requested === 'scroll' ? 'phone' : requested === 'preen' ? 'bamboo' : requested ?? 'none') : 'none';
    const phase = channel(source?.phase);
    const motion = activityPose(action, phase);
    const amount = name => (motion[name] ?? 0) * gain;
    const breath = frozen ? 0 : channel(pose.breath, -1);
    const sleep = speaking || frozen ? 0 : Math.max(channel(pose.tuck), action === 'sleep' ? gain : 0);
    const turn = frozen ? 0 : channel(pose.turn);
    const glance = frozen ? 0 : channel(pose.glance);
    const joy = Math.max(frozen ? 0 : channel(pose.joy), amount('joy'));
    const blink = Math.max(frozen ? 0 : channel(pose.blink), amount('sipBlink'));

    const bodyX = amount('bodyX');
    const bodyY = 1.4 * breath + 8 * sleep - 2 * joy + amount('bodyY');
    const bodyTilt = amount('bodyTilt');
    const tuck = amount('rollTuck');
    const width = 1 + .035 * sleep + .008 * breath;
    const height = 1 + .012 * breath - .05 * sleep;
    const turnProgress = motion.rollProgress ?? 0;
    // At low gain, rock gently instead of starting a turn the pose cannot finish.
    const roll = turnProgress >= 1 ? 0 : gain >= .7
      ? 360 * turnProgress : 28 * gain * Math.sin(2 * Math.PI * turnProgress);
    const dx = amount('headX') + 4 * turn - 6 * sleep;
    const dy = amount('nod') + 1.4 * breath + 16 * sleep - 2.5 * joy + (pose.personality?.nod ?? 0);
    const tilt = 1.6 + amount('tilt') + 4 * turn - 7 * sleep + 2.5 * joy + (pose.personality?.tilt ?? 0);

    set(this.#body, {
      transform: `translate(${coords([bodyX, bodyY])}) rotate(${round(roll)} 248 254)
        translate(248 254) scale(${coords([1 - .18 * tuck, 1 - .2 * tuck])}) translate(-248 -254)
        rotate(${round(bodyTilt)} 248 364)
        translate(248 380) scale(${coords([width, height])}) translate(-248 -380)`,
    });
    set(this.headElement, { transform: `translate(${coords([dx, dy])}) rotate(${round(tilt)} 248 228)` });

    const earBeat = amount('earBeat');
    this.#leftEar(.07 * breath + earBeat + .12 * joy);
    this.#rightEar(-.07 * breath - earBeat + .15 * glance + .12 * joy);

    const waddle = action === 'jam' ? Math.sin(phase * Math.PI * 8) * 5 * gain : 0;
    set(this.#backpack, {
      transform: `translate(${coords([40 * tuck, -1.3 * breath + .32 * waddle + 29 * tuck])})
        rotate(${round(-2.2 * breath - .6 * bodyTilt + .45 * waddle - 16 * tuck)} 143 257)`,
    });
    this.#leftFoot(amount('leftFootX'), amount('leftFootY') + Math.min(0, -waddle), -waddle * 1.2 + 25 * tuck);
    this.#rightFoot(amount('rightFootX'), amount('rightFootY') + Math.min(0, waddle), waddle * 1.2 - 25 * tuck);
    this.#leftArm.draw(22 * tuck, -14 * tuck, 3 * breath - 60 * tuck + (action === 'none' ? 8 * joy : 0));
    this.#rightArm.draw(-22 * tuck, -14 * tuck, -3 * breath + 60 * tuck - (action === 'none' ? 8 * joy : 0));

    const gazeX = amount('gazeX') + 3.6 * glance;
    const gazeY = amount('gazeY');
    const focus = amount('focus');
    this.#leftEye(blink, sleep, gazeX, gazeY, joy, focus);
    this.#rightEye(blink, sleep, gazeX, gazeY, joy, focus);
    set(this.#blushLeft, { transform: `translate(0 ${round(-3.5 * joy)})` });
    set(this.#blushRight, { transform: `translate(0 ${round(-3.5 * joy)})` });

    const chew = amount('chew');
    const speaks = speaking && !hidden;
    if (!this.#speaking || !speaks) {
      const mouthShape = chew > .05 ? { open: chew * .82, wide: chew * .25, round: chew * .35 } : still;
      const smileJoy = action === 'sip' ? 0 : (scene === 'hello' ? Math.max(.65, joy) : joy);
      this.#mouth(mouthShape, smileJoy, sleep);
    }
    this.#speaking = speaks;

    set(this.#shadow, {
      cx: round(248 + bodyX * (action === 'rollingThunder' ? 1 : .24)),
      opacity: round(.30 - .06 * sleep - .06 * tuck), rx: round(146 + 8 * sleep - 32 * tuck),
    });
    const rad = (tilt * Math.PI) / 180;
    const mdx = 0, mdy = 204 - 228;
    const worldMouth = [
      248 + dx + bodyX + mdx * Math.cos(rad) - mdy * Math.sin(rad),
      228 + dy + bodyY + mdx * Math.sin(rad) + mdy * Math.cos(rad),
    ];
    this.#props(action, phase, gain, motion, bodyY, worldMouth);
    this.#moves(action, phase, gain, motion, bodyX);

    const tight = view === 'head';
    const moveCam = amount('camera');
    const top = (tight ? 22 : 14) - (this.anchors.headwear.childElementCount ? 50 : 0)
      - (action === 'lift' ? 24 * ease(gain, .04, .22) : 0) - (action === 'rollingThunder' ? 12 * moveCam : 0);
    const gameCam = action === 'game' ? ease(gain, .06, .84) : 0;
    const moveWidth = action === 'ironPaw' ? 144 : action === 'rollingThunder' ? 112 : 64;
    const extraSide = gameCam * 162
      + (action === 'bag' ? ease(gain, .04, .22) * 82 : 0)
      + (action === 'lift' ? ease(gain, .04, .22) * 56 : 0) + moveCam * moveWidth;
    const baseLeft = (tight ? 42 : 34) - 32 * moveCam;
    const rollHat = action === 'rollingThunder' && this.anchors.headwear.childElementCount ? 42 : 0;
    const bottom = (tight ? 314 : 434) + (tight ? 134 : 15) * moveCam + rollHat * moveCam;
    const visibleScene = gain >= .76 && (action === 'game' || action === 'phone') ? action : 'none';
    set(this.svg, {
      viewBox: coords([baseLeft, top, (tight ? 396 : 428) + extraSide, bottom - top]),
      role: this.anchors.plaster.childElementCount ? 'group' : 'img',
      'data-idle-scene': visibleScene,
      'data-attention-pose': !speaking && !hidden && channel(activity?.intensity) && (activity.action === 'tap' || activity.action === 'wait') ? activity.action : 'none',
      'data-panda-action': action,
    });
    return visibleScene;
  }

  setMouth(viseme) {
    if (!this.#speaking && !viseme?.open) return;
    const open = channel(viseme?.open);
    this.#mouth(open ? { open, wide: channel(viseme.wide), round: channel(viseme.round) } : still, 0, 0);
  }

  destroy() {
    this.svg.remove();
  }
}
