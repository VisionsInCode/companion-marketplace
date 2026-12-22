const SVG_NS = 'http://www.w3.org/2000/svg';
const ink = '#181512';
const clamp = value => Math.max(0, Math.min(1, value));
const rounded = value => Math.round(value * 1000) / 1000;

function ease(time, start, end) {
  const t = clamp((time - start) / (end - start));
  return t * t * (3 - 2 * t);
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

function gradient(defs, id, stops, coordinates) {
  const paint = add(defs, 'linearGradient', { id, ...coordinates });
  for (const [offset, color] of stops) add(paint, 'stop', { offset, 'stop-color': color });
  return 'url(#' + id + ')';
}

function makeDrivingScreen(monitor, defs, prefix) {
  const screen = add(monitor, 'g', { transform: 'matrix(.96 .075 0 1 423 235)' });
  const sky = gradient(defs, prefix + 'street-sky', [['0%', '#78acb3'], ['60%', '#e7aaa5'], ['100%', '#f1c7a0']],
    { x1: '0%', y1: '0%', x2: '0%', y2: '100%' });
  add(screen, 'rect', { width: 178, height: 124, rx: 2.5, fill: '#525663', 'data-part': 'monitor-screen' });
  add(add(defs, 'clipPath', { id: prefix + 'street-view' }), 'rect', { width: 178, height: 124, rx: 2.5 });
  const world = add(screen, 'g', { 'clip-path': `url(#${prefix}street-view)` });
  add(world, 'rect', { width: 178, height: 66, fill: sky });
  add(world, 'circle', { cx: 123, cy: 36, r: 15, fill: '#ffdfae' });
  path(world, 'M0 61 V50 H12 V29 H21 V35 H28 V23 H35 V40 H46 V34 H54 V49 H63 V42 H70 V55 H79 V49 H92 V55 H103 V45 H114 V50 H126 V24 H138 V32 H147 V15 H155 V23 H164 V36 H178 V61 Z',
    '#7b7884', { 'data-part': 'game-skyline' });
  path(world, 'M0 55 H25 L33 42 H48 V59 H60 V45 H69 V53 H79 V62 H104 V51 H115 V62 H127 V48 L134 41 H146 V51 H156 V30 H168 V51 H178 V80 H0 Z',
    '#b37e83');
  path(world, 'M10 59 H27 M37 48 H44 M39 54 H44 M55 57 H58 M143 54 H149 M160 40 H164 M160 46 H165',
    'none', { stroke: '#ebc1a5', 'stroke-width': 1.8 });
  add(world, 'rect', { y: 65, width: 178, height: 59, fill: '#a38e94' });
  const shoulder = path(world, '', '#dcb4a1');
  const road = path(world, '', '#565967', { 'data-part': 'game-road' });
  const stripes = add(world, 'g', { fill: '#ead3ad', 'data-part': 'game-lanes' });
  const markers = Array.from({ length: 7 }, () => path(stripes, '', '#ead3ad'));
  const palmShape = 'M-2 0 Q2-16 0-34 L3-36 Q6-22 2 0 Z M1-34 C-5-44-16-44-20-38 Q-11-40-3-34 C-15-40-22-34-22-30 Q-10-35-1-32 C-7-35-14-27-11-24 Q-5-32 2-30 C6-33 14-32 19-26 C17-35 9-39 4-35 Q11-43 18-39 C13-48 5-44 1-34 Z';
  const palms = [
    path(world, palmShape, '#4d635f', { transform: 'translate(39 72) scale(.7)' }),
    path(world, palmShape, '#3d5657', { 'data-part': 'game-roadside-palm' }),
  ];

  const car = add(world, 'g', { 'data-part': 'game-car' });
  add(car, 'ellipse', { cy: 12, rx: 33, ry: 8, fill: '#2c3039', opacity: '.75' });
  for (const x of [-27, 17]) add(car, 'rect', { x, y: 1, width: 10, height: 16, rx: 2.6, fill: '#242431' });
  path(car, 'M-29 6 L-28-6 Q-26-11-16-13 L-12-21 Q-9-24 0-24 Q10-24 13-21 L17-13 Q28-11 29-6 L30 6 Q27 13 21 13 H-22 Q-27 13-29 6 Z',
    '#6e8497', { stroke: '#303340', 'stroke-width': 2, 'stroke-linejoin': 'round' });
  path(car, 'M-12-19 Q-10-22 0-22 Q9-22 12-19 L16-12 H-17 Z', '#354a59');
  path(car, 'M-23-9 Q0-14 23-9 L24-6 Q1-9-23-6 Z', '#a8b1b6');
  path(car, 'M-27 3 H27 L24 10 H-24 Z', '#455065');
  path(car, 'M-25-4 L-13-3 V1 L-26 1 Z M25-4 L13-3 V1 L26 1 Z', '#ff9477', { 'data-part': 'game-rear-lights' });
  add(car, 'rect', { x: -5, y: 2, width: 10, height: 4, rx: 1.2, fill: '#e2d1ac' });

  return (phase, leftPress, rightPress) => {
    const bend = 9 * Math.sin(phase * 2 * Math.PI) + 3 * (leftPress - rightPress);
    const pathEdge = (edge, spread) => `M${rounded(89 + bend - edge)} 63 H${rounded(89 + bend + edge)} Q125 84 ${178 + spread} 125 H${-spread} Q56 91 ${rounded(89 + bend - edge)} 63 Z`;
    set(shoulder, { d: pathEdge(15, 22) });
    set(road, { d: pathEdge(10, 9) });
    for (const [index, mark] of markers.entries()) {
      const distance = (phase + index / markers.length) % 1;
      const depth = distance ** 1.8;
      const length = 1 + 11 * depth;
      const x = 89 + bend * (1 - depth);
      const y = 63 + depth * 62;
      const halfWidth = .5 + 1.6 * depth;
      const stripe = side => {
        const laneX = x + side * (3 + 26 * depth);
        return `M${rounded(laneX - halfWidth)} ${rounded(y)} h${rounded(2 * halfWidth)} l${rounded(side * 2 * depth)} ${rounded(length)} h${rounded(-3 * halfWidth)} Z`;
      };
      set(mark, { d: stripe(-1) + stripe(1), opacity: ease(distance, 0, .12) * (1 - ease(distance, .87, 1)) });
    }
    const depth = (.2 + phase) % 1;
    set(palms[1], { transform: `translate(${rounded(127 + 62 * depth)} ${rounded(64 + 57 * depth ** 2)}) scale(${rounded(.38 + 1.08 * depth)})`,
      opacity: ease(depth, 0, .16) * (1 - ease(depth, .81, 1)) });
    const x = 88 + .53 * bend + 5 * (rightPress - leftPress);
    const y = 99 - 2.2 * rightPress;
    set(car, { transform: `translate(${rounded(x)} ${rounded(y)}) rotate(${rounded(-.55 * bend + 4 * (rightPress - leftPress))})` });
    return [423 + .96 * x, 235 + .075 * x + y - 5];
  };
}

function scene(parent, name) {
  return add(parent, 'g', { 'data-part': `activity-${name}` });
}

function laptop(parent) {
  const laptop = add(parent, 'g', { 'data-part': 'activity-laptop' });
  const laptopInk = '#2b2f3a';
  add(laptop, 'rect', { x: 112, y: 288, width: 176, height: 118, rx: 10, fill: '#c9d1dc', stroke: laptopInk, 'stroke-width': 4 });
  const logo = add(laptop, 'g', { fill: '#8e99a8' });
  add(logo, 'ellipse', { cx: 200, cy: 356, rx: 11, ry: 9 });
  for (const [cx, cy] of [[186, 342], [195, 335], [205, 335], [214, 342]]) {
    add(logo, 'circle', { cx, cy, r: 4.5 });
  }
  add(laptop, 'rect', { x: 100, y: 404, width: 200, height: 12, rx: 6, fill: '#9aa4b2', stroke: laptopInk, 'stroke-width': 3 });
  return laptop;
}

function searchTool(parent) {
  const search = scene(parent, 'search');
  path(search, 'M0 2 V-32', 'none', edge(13));
  path(search, 'M0 2 V-32', 'none', { stroke: '#996745', 'stroke-width': 8, 'stroke-linecap': 'round' });
  add(search, 'circle', { cx: 0, cy: -50, r: 20, fill: '#c7e5e5', ...edge(5) });
  add(search, 'circle', { cx: 0, cy: -50, r: 16, fill: 'none', stroke: '#8faab1', 'stroke-width': 2.3 });
  path(search, 'M-11 -53 Q-10 -59 -4 -62', 'none', { stroke: '#fffdfa', 'stroke-width': 3, 'stroke-linecap': 'round' });
  return search;
}

function editTool(parent) {
  const edit = scene(parent, 'edit');
  path(edit, 'M-6 2 V-34 C-20 -40 -21 -53 -13 -64 L-7 -66 L-7 -51 L7 -51 L7 -66 L13 -64 C21 -53 20 -40 6 -34 V2 Q0 7 -6 2 Z', '#aebec6', edge(4));
  path(edit, 'M-2 -31 V-7', 'none', { stroke: '#e3ece9', 'stroke-width': 2.6, 'stroke-linecap': 'round' });
  return edit;
}

function testTool(parent) {
  const test = scene(parent, 'test');
  add(test, 'rect', { x: -11, y: -64, width: 22, height: 65, rx: 10, fill: '#eff1e6', ...edge(3.8) });
  path(test, 'M-8 -28 Q0 -32 8 -28 V-11 Q8 -3 0 -3 Q-8 -3 -8 -11 Z', '#71bd75');
  const bubbles = [-3, 3, -1].map(cx => add(test, 'circle', { cx, r: 2.2, fill: '#eff9e4' }));
  add(test, 'rect', { x: -14, y: -66, width: 28, height: 8, rx: 3, fill: '#e1e8e4', ...edge(3) });
  return { group: test, draw: phase => bubbles.forEach((bubble, i) => set(bubble, { cy: -5 - ((phase * 87 + i * 7) % 22) })) };
}

function tool(parent, action) {
  if (action === 'test') return testTool(parent);
  if (action === 'search') return { group: searchTool(parent), draw() {} };
  if (action === 'edit') return { group: editTool(parent), draw() {} };
  throw new RangeError('Unexpected illustrated tool');
}

function thought(parent) {
  const thought = scene(parent, 'thought');
  add(thought, 'circle', { cx: 373, cy: 132, r: 3.7, fill: '#f9f4e7', ...edge(2.5) });
  add(thought, 'circle', { cx: 382, cy: 113, r: 5.3, fill: '#f9f4e7', ...edge(2.5) });
  add(thought, 'ellipse', { cx: 396, cy: 88, rx: 25, ry: 17, fill: '#f9f4e7', ...edge(3.2) });
  const dots = [384, 396, 408].map(cx => add(thought, 'circle', { cx, cy: 89, r: 3, fill: '#536660' }));
  return { group: thought, draw(phase) {
    dots.forEach((dot, i) => {
      const bounce = Math.max(0, Math.sin(phase * Math.PI * 8 - i * .9));
      set(dot, { opacity: .38 + .62 * bounce, cy: 89 - 3 * bounce });
    });
  } };
}

function gamepad(parent) {
  const game = scene(parent, 'game');
  path(game, 'M-30 -20 Q-24 -23 -14 -18 L14 -18 Q25 -24 32 -19 C40 -14 51 12 45 22 C39 32 28 23 16 12 L-16 12 C-28 24 -40 31 -45 21 C-52 10 -39 -15 -30 -20 Z',
    '#768395', { 'data-part': 'gamepad-case', ...edge(4.3) });
  path(game, 'M-30 -17 Q-24 -19 -16 -14 L17 -14 Q25 -20 32 -16', 'none',
    { stroke: '#b4bdc7', 'stroke-width': 3.6, 'stroke-linecap': 'round' });
  path(game, 'M-40 9 Q-42 26 -31 21 M34 20 Q44 26 42 11', 'none',
    { stroke: '#a0adbd', 'stroke-width': 3, 'stroke-linecap': 'round' });
  const stick = add(game, 'g', { 'data-part': 'gamepad-stick' });
  add(stick, 'ellipse', { rx: 7, ry: 5.8, fill: '#292f38', ...edge(2) });
  add(game, 'ellipse', { cx: 10, cy: 7, rx: 6, ry: 4.8, fill: '#313640', ...edge(2) });
  const buttons = add(game, 'g', { 'data-part': 'gamepad-buttons' });
  for (const [cx, cy] of [[22, -10], [28, -4], [16, -4], [22, 2]]) {
    add(buttons, 'circle', { cx, cy, r: 3.1, fill: '#d7c6a1', ...edge(1.1) });
  }
  return { group: game, draw(leftPress, rightPress) {
    set(stick, { transform: `translate(${rounded(-20 + 3 * leftPress)} ${rounded(-9 - 2 * leftPress)})` });
    set(buttons, { opacity: 1 - .36 * rightPress });
  } };
}

function monitor(parent, defs, prefix) {
  const monitor = scene(parent, 'monitor');
  path(monitor, 'M505 357 L522 361 L521 402 L555 405 Q562 407 561 413 H472 Q467 409 475 406 L503 402 Z',
    '#656a71', { 'data-part': 'monitor-stand', ...edge(3.6) });
  path(monitor, 'M414 224 L425 216 L608 231 L613 358 L602 382 L413 368 Z', '#495057', edge(4.2));
  path(monitor, 'M414 224 L604 238 L602 382 L413 368 Z', '#9c9ca5', edge(4.2));
  const drive = makeDrivingScreen(monitor, defs, prefix);
  return { group: monitor, draw: drive };
}

function phone(parent, defs, prefix) {
  const phone = scene(parent, 'phone');
  path(phone, 'M341 381 C350 374 389 369 408 372 Q423 373 429 390 Q436 408 417 413 Q382 420 345 412 Q330 411 338 394 Z',
    '#827488', { 'data-part': 'phone-cushion', ...edge(3.7) });
  path(phone, 'M339 397 Q371 407 415 394 Q422 391 427 389', 'none',
    { stroke: '#c4aebf', 'stroke-width': 2.6, 'stroke-linecap': 'round' });
  path(phone, 'M361 373 L381 358 Q387 354 391 360 L417 388 Q422 393 416 397 L393 410 Q388 413 383 408 L357 383 Q352 378 361 373 Z',
    '#514958', { 'data-part': 'phone-case', ...edge(3.4) });
  // Sketch a shallow, face-up screen in its own plane so swipes move along the glass.
  const glass = add(phone, 'g', { transform: 'matrix(.8 -.49 .52 .57 364 377)' });
  add(glass, 'rect', { x: 0, y: 0, width: 25, height: 45, rx: 3.5, fill: '#b9c8c4', 'data-part': 'phone-screen', ...edge(2) });
  add(add(defs, 'clipPath', { id: prefix + 'phone-glass' }), 'rect', { x: 2, y: 2, width: 21, height: 41, rx: 2.5 });
  const feed = add(add(glass, 'g', { 'clip-path': `url(#${prefix}phone-glass)` }), 'g', { 'data-part': 'phone-feed' });
  for (const y of [3, 15, 27, 39, 51]) {
    add(feed, 'rect', { x: 2, y, width: 21, height: 10, rx: 2, fill: '#dfe4d5' });
    add(feed, 'circle', { cx: 6, cy: y + 4, r: 2, fill: '#7c8f83' });
    path(feed, `M10 ${y + 3} H19 M10 ${y + 6} H16`, 'none', { stroke: '#71847a', 'stroke-width': 1.3, 'stroke-linecap': 'round' });
  }
  return { group: phone, draw: scroll => set(feed, { transform: `translate(0 ${rounded(scroll)})` }) };
}

function mug(parent) {
  const mug = scene(parent, 'cup');
  path(mug, 'M18 -29 C45 -38 43 -8 20 -9', 'none', edge(10));
  path(mug, 'M18 -29 C45 -38 43 -8 20 -9', 'none', { stroke: '#e5a84e', 'stroke-width': 6, 'stroke-linecap': 'round' });
  path(mug, 'M-22 -35 H22 L18 -8 Q16 2 0 2 Q-16 2 -18 -8 Z', '#e5a84e', edge(4));
  add(mug, 'ellipse', { cx: 0, cy: -34, rx: 22, ry: 6, fill: '#78594b', ...edge(3.4) });
  path(mug, 'M-13 -25 L-11 -12', 'none', { stroke: '#ffdc91', 'stroke-width': 3.1, 'stroke-linecap': 'round' });
  return mug;
}

function sipPose(phase) {
  const hold = ease(phase, 0, .13) * (1 - ease(phase, .85, 1));
  const lift = ease(phase, .09, .43) * (1 - ease(phase, .59, .93));
  return { hold, lift, angle: -9 * lift };
}

function highfivePose(phase) {
  const raise = ease(phase, 0, .29) * (1 - ease(phase, .65, .98));
  const tap = ease(phase, .31, .43) * (1 - ease(phase, .50, .61));
  return { raise, tap };
}

function glasses(parent, leftX, leftY, rightX, rightY, radius = 18) {
  const group = add(parent, 'g', { 'data-part': 'laptop-glasses', 'aria-hidden': 'true' });
  const frame = { ...edge(3.2), stroke: '#48373d' };
  const middleX = (leftX + rightX) / 2;
  const middleY = (leftY + rightY) / 2;
  path(group, `M${leftX - radius} ${leftY} l-13 -6 M${rightX + radius} ${rightY} l13 -6`, 'none', frame);
  path(group, `M${leftX + radius} ${leftY - 2} Q${middleX} ${middleY - 9} ${rightX - radius} ${rightY - 2}`, 'none', frame);
  for (const [cx, cy] of [[leftX, leftY], [rightX, rightY]]) {
    add(group, 'circle', { cx, cy, r: radius, fill: '#d9efdf', 'fill-opacity': .10, ...frame });
  }
  return group;
}

function snackbar(parent) {
  const snack = scene(parent, 'snackbar');
  const bar = path(snack, '', '#8c522c', edge(3.6));
  const drizzle = path(snack, '', 'none', { stroke: '#4d2712', 'stroke-width': 3.2, 'stroke-linecap': 'round' });
  const oats = add(snack, 'g', { fill: '#e8c682' });
  const oatDots = [[-7, -42], [4, -47], [-2, -33], [6, -36], [-6, -24], [3, -25]].map(([cx, cy]) =>
    add(oats, 'circle', { cx, cy, r: 2.1 }));

  // Lower metallic foil wrapper gripped by the paw
  const wrapper = add(snack, 'g', { 'data-part': 'snackbar-wrapper' });
  path(wrapper, 'M-17 -20 L-10 -15 L-3 -20 L4 -15 L11 -20 L17 -16 L16 14 L10 19 L4 15 L-2 19 L-9 15 L-16 18 Z',
    '#e45b3e', edge(3.4));
  path(wrapper, 'M-15 -7 H15 V3 H-15 Z', '#f7ebd0');
  path(wrapper, 'M-9 -2 H9', 'none', { stroke: '#8c3722', 'stroke-width': 2.6, 'stroke-linecap': 'round' });
  path(wrapper, 'M-12 -14 L-11 11', 'none', { stroke: '#ffad96', 'stroke-width': 2.4, 'stroke-linecap': 'round', opacity: .65 });

  // Peeling top foil flap that tears open & floats off
  const flap = add(snack, 'g', { 'data-part': 'snackbar-flap' });
  path(flap, 'M-17 -19 L-16 -54 L-10 -59 L-4 -55 L3 -59 L10 -55 L16 -58 L17 -16 L11 -20 L4 -15 L-3 -20 L-10 -15 Z',
    '#e45b3e', edge(3.4));
  path(flap, 'M-14 -43 H14 V-35 H-14 Z', '#f7ebd0');
  path(flap, 'M-11 -50 L-10 -24', 'none', { stroke: '#ffad96', 'stroke-width': 2.4, 'stroke-linecap': 'round', opacity: .65 });

  // Tear sparks + flying crumbs on chomps
  const sparks = path(snack, 'M-22 -24 L-32 -29 M-19 -36 L-29 -44 M20 -26 L30 -33', 'none', {
    stroke: '#fff0a8', 'stroke-width': 2.8, 'stroke-linecap': 'round',
  });
  const crumbs = [
    add(snack, 'circle', { r: 2.8, fill: '#d6a45c', stroke: ink, 'stroke-width': 1.2 }),
    add(snack, 'circle', { r: 2.3, fill: '#7d4623', stroke: ink, 'stroke-width': 1.1 }),
    add(snack, 'circle', { r: 2.6, fill: '#ebd094', stroke: ink, 'stroke-width': 1.1 }),
  ];

  // Bar shapes for 0, 1, 2, and 3 bites taken
  const barShapes = [
    'M-14 -16 V-50 Q-14 -56 -8 -56 H8 Q14 -56 14 -50 V-16 Z',
    'M-14 -16 V-41 Q-7 -35 0 -41 Q7 -36 14 -42 V-16 Z',
    'M-14 -16 V-30 Q-6 -24 1 -30 Q8 -25 14 -31 V-16 Z',
    'M-14 -16 V-21 Q0 -18 14 -21 V-16 Z',
  ];
  const drizzleShapes = [
    'M-10 -47 Q0 -43 10 -48 M-10 -37 Q0 -33 10 -38 M-10 -27 Q0 -23 10 -28',
    'M-10 -34 Q0 -30 10 -35 M-10 -25 Q0 -22 10 -26',
    'M-10 -24 Q0 -21 10 -25',
    '',
  ];
  const oatCutoffs = [-56, -42, -31, -18];

  return {
    group: snack,
    draw(phase) {
      const tear = ease(phase, .16, .35);
      const bites = phase >= .76 ? 3 : phase >= .60 ? 2 : phase >= .44 ? 1 : 0;
      const barVisible = phase < .84;
      set(bar, { d: barShapes[bites], opacity: barVisible ? 1 : 0 });
      set(drizzle, { d: drizzleShapes[bites], opacity: barVisible && drizzleShapes[bites] ? 1 : 0 });
      oatDots.forEach(dot => {
        const cy = Number(dot.getAttribute('cy'));
        set(dot, { opacity: barVisible && cy > oatCutoffs[bites] + 3 ? 1 : 0 });
      });

      // Peel top foil flap left/up and fade out as it tears open
      const flapOp = 1 - ease(phase, .28, .38);
      set(flap, {
        transform: `translate(${rounded(-36 * tear)} ${rounded(-18 * tear)}) rotate(${rounded(-48 * tear)} -14 -20)`,
        opacity: flapOp,
      });
      const sparkOp = ease(phase, .17, .24) * (1 - ease(phase, .26, .35));
      set(sparks, { opacity: sparkOp });

      // Crumb burst right after each of the 3 bites (.44, .60, .76)
      const biteTimes = [.44, .60, .76];
      let burst = -1;
      for (const bt of biteTimes) {
        if (phase >= bt && phase < bt + .14) burst = (phase - bt) / .14;
      }
      crumbs.forEach((c, i) => {
        if (burst < 0) {
          set(c, { opacity: 0 });
        } else {
          const dir = (i - 1) * 18;
          const cx = dir * burst + (i === 1 ? 6 * burst : 0);
          const cy = -34 - 16 * Math.sin(burst * Math.PI) + 22 * burst * burst;
          set(c, { cx, cy, opacity: 1 - burst });
        }
      });
    },
  };
}

function punchingBag(parent) {
  const root = scene(parent, 'punching-bag');
  const pivot = add(root, 'g', { 'data-part': 'bag-pivot' });
  // Chain & swivel bracket
  path(pivot, 'M0 0 V46', 'none', { stroke: '#8c99a8', 'stroke-width': 5, 'stroke-dasharray': '6 4', 'stroke-linecap': 'round' });
  path(pivot, 'M-14 48 Q0 34 14 48', 'none', { stroke: '#4d3b32', 'stroke-width': 4, 'stroke-linecap': 'round' });
  // Leather heavy bag body
  path(pivot, 'M-24 54 Q-24 44 0 44 Q24 44 24 54 L26 140 Q26 158 0 158 Q-26 158 -26 140 Z', '#c84232', edge(4.2));
  path(pivot, 'M-15 56 Q-15 50 -8 50 L-9 144 Q-16 144 -16 136 Z', '#e86f5c', { opacity: .65 });
  // Reinforcement straps
  add(pivot, 'rect', { x: -24, y: 62, width: 48, height: 10, rx: 3, fill: '#3d2820', ...edge(2.6) });
  add(pivot, 'rect', { x: -25, y: 126, width: 50, height: 10, rx: 3, fill: '#3d2820', ...edge(2.6) });
  // Impact star burst
  const burst = add(root, 'g', { 'data-part': 'bag-impact' });
  path(burst, 'M-26 112 L-40 100 L-22 104 L-26 88 L-14 102 L0 94 L-8 109 L4 118 L-12 118 L-18 132 L-22 117 L-38 122 Z',
    '#ffda5c', edge(2.6));

  return {
    group: root,
    draw(phase) {
      const drop = ease(phase, 0, .14) * (1 - ease(phase, .84, 1));
      // Two crisp impacts at 0.28 and 0.56 with damped pendulum swing!
      let swing = 0;
      let hit = 0;
      for (const hitAt of [.28, .56]) {
        if (phase >= hitAt) {
          const dt = phase - hitAt;
          swing += Math.sin(dt * 26) * Math.exp(-dt * 8.5) * -32;
          if (dt < .14) hit = Math.max(hit, 1 - dt / .14);
        }
      }
      set(root, { opacity: drop });
      set(pivot, { transform: `translate(0 ${rounded(-90 * (1 - drop))}) rotate(${rounded(swing)} 0 0)` });
      set(burst, {
        opacity: hit,
        transform: `translate(${rounded(-6 - hit * 6)} ${rounded(hit * -4)}) scale(${rounded(.7 + .45 * hit)})`,
      });
    },
  };
}

function dumbbell(parent) {
  const root = scene(parent, 'dumbbell');
  // Grip bar
  add(root, 'rect', { x: -26, y: -5.5, width: 52, height: 11, rx: 4, fill: '#c9d4de', ...edge(3.2) });
  // Inner + outer weight plates
  for (const [x, w, h] of [[-35, 11, 30], [-44, 9, 24], [24, 11, 30], [35, 9, 24]]) {
    add(root, 'rect', { x, y: -h / 2, width: w, height: h, rx: 4, fill: '#5f778d', ...edge(3.4) });
    path(root, `M${x + 3} ${-h / 2 + 4} V${h / 2 - 4}`, 'none', { stroke: '#9db5c9', 'stroke-width': 2.2, 'stroke-linecap': 'round' });
  }
  // Effort sparkles on triumphant finish
  const sparkles = path(root, 'M-48 -24 L-56 -32 M0 -26 V-38 M48 -24 L56 -32', 'none', {
    stroke: '#ffe27a', 'stroke-width': 3.2, 'stroke-linecap': 'round',
  });
  return {
    group: root,
    draw(phase) {
      const shine = ease(phase, .76, .84) * (1 - ease(phase, .90, 1));
      set(sparkles, { opacity: shine });
    },
  };
}

function musicNotes(parent) {
  const root = scene(parent, 'music-notes');
  const noteColors = ['#b79dff', '#8fe8b8', '#ff9c8a', '#ffe07d'];
  const specs = [
    { baseX: -120, baseY: -20, phaseOff: 0, double: true },
    { baseX: 115, baseY: -35, phaseOff: .24, double: false },
    { baseX: -95, baseY: 20, phaseOff: .5, double: false },
    { baseX: 132, baseY: 10, phaseOff: .72, double: true },
  ];
  const nodes = specs.map((s, i) => {
    const g = add(root, 'g', { fill: noteColors[i % noteColors.length] });
    if (s.double) {
      path(g, 'M-8 10 V-14 L12 -19 V5', 'none', { stroke: noteColors[i % noteColors.length], 'stroke-width': 3.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
      add(g, 'ellipse', { cx: -12, cy: 11, rx: 6.5, ry: 4.8, transform: 'rotate(-20 -12 11)' });
      add(g, 'ellipse', { cx: 8, cy: 6, rx: 6.5, ry: 4.8, transform: 'rotate(-20 8 6)' });
    } else {
      path(g, 'M0 10 V-16 Q10 -14 13 -6', 'none', { stroke: noteColors[i % noteColors.length], 'stroke-width': 3.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
      add(g, 'ellipse', { cx: -4, cy: 11, rx: 6.5, ry: 4.8, transform: 'rotate(-20 -4 11)' });
    }
    return { g, ...s };
  });
  return {
    group: root,
    draw(phase) {
      const envelope = ease(phase, 0, .12) * (1 - ease(phase, .86, 1));
      nodes.forEach((n, i) => {
        const local = (phase * 1.45 + n.phaseOff) % 1;
        const x = n.baseX + Math.sin(local * Math.PI * 2 + i) * 16;
        const y = n.baseY - local * 95;
        const op = envelope * ease(local, 0, .18) * (1 - ease(local, .74, 1));
        const rot = Math.sin(local * Math.PI * 2) * 14;
        set(n.g, { transform: `translate(${rounded(x)} ${rounded(y)}) rotate(${rounded(rot)}) scale(${rounded(.75 + .25 * Math.sin(local * Math.PI))})`, opacity: op });
      });
    },
  };
}

// Each prop is painted once. The figure owns prop placement, layering and limb motion.
export const illustratedProps = Object.freeze({ monitor, gamepad, phone, laptop, glasses, thought, mug, sipPose, highfivePose, snackbar, punchingBag, dumbbell, musicNotes, tool });
