import { illustratedProps } from './props.mjs';

const SVG_NS = 'http://www.w3.org/2000/svg';
const ink = '#502818';
const creamShade = '#efc6a9';
const scarfShade = '#ab523e';
const floor = 394;
const still = { open: 0, wide: 0, round: 0 };
const toolActions = ['search', 'edit', 'test'];
const workActions = new Set(['typing', ...toolActions]);
const playActions = new Set(['snack', 'bag', 'lift', 'jam', 'sip', 'highfive']);
const round = value => Math.round(value * 1000) / 1000;
const channel = (value, min = 0) => Number.isFinite(value) ? Math.min(1, Math.max(min, value)) : 0;
const mix = (from, to, amount) => round(from + (to - from) * amount);
const edge = (width = 3.8, stroke = ink) => ({ stroke, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
let instances = 0;

function ease(phase, start, end) {
  const t = channel((phase - start) / (end - start));
  return t * t * (3 - 2 * t);
}

const pulse = (phase, start, peak, release, end) => ease(phase, start, peak) * (1 - ease(phase, release, end));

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
const group = (parent, part) => add(parent, 'g', { 'data-part': part });
const show = (element, amount) => set(element, { opacity: amount, visibility: amount > 0 ? 'visible' : 'hidden' });

function gradient(defs, id, colors, coordinates) {
  const fill = add(defs, 'linearGradient', { id, ...coordinates });
  colors.forEach(([offset, color]) => add(fill, 'stop', { offset, 'stop-color': color }));
  return `url(#${id})`;
}

// Each curved layer keeps the same control points across poses.
// Interpolate the contours together so the crease and toe lines stay on the paw.
function makeLimb(parent, name, layers) {
  const part = group(parent, name);
  const contours = layers.map(([rest, leap, fill, attributes = {}, gestures = {}]) => {
    const numbers = /-?\d+(?:\.\d+)?/g;
    const poses = Object.fromEntries(Object.entries({ leap, ...gestures }).map(([name, d]) =>
      [name, { d, points: [...d.matchAll(numbers)].map(match => Number(match[0])) }]));
    return {
      element: path(part, rest, fill, attributes), rest, poses,
    };
  });
  return (weight, name = 'leap', opacity = 1) => {
    show(part, opacity);
    for (const { element, rest, poses } of contours) {
      const { d: target, points } = poses[name];
      let index = 0;
      const d = weight === 0 ? rest : weight === 1 ? target : rest.replace(/-?\d+(?:\.\d+)?/g,
        value => mix(Number(value), points[index++], weight));
      set(element, { d });
    }
  };
}

function makeBody(rig, paint) {
  const body = group(rig, 'body');
  const tail = group(body, 'tail');
  path(tail, 'M130 326 C124 311 107 312 103 330 C91 329 86 349 98 357 C89 367 102 380 116 375 C120 384 135 379 141 366 C146 357 141 337 130 326 Z', '#fff9ee', edge());
  path(tail, 'M96 354 C104 364 117 360 122 345 C129 338 138 342 140 350 C145 364 134 380 119 376 C113 374 107 380 99 372 C95 367 94 360 96 354 Z', '#ecdbc9');
  const farHind = makeLimb(body, 'far-hind-leg', [
    ['M236 306 C265 301 284 328 282 357 C300 362 307 377 301 385 C294 392 273 391 256 390 C230 387 221 357 222 334 C223 319 228 312 236 306 Z',
      'M220 308 C243 297 257 298 269 306 C293 285 316 271 333 277 C345 282 345 295 332 301 C309 315 299 336 283 339 C269 337 245 349 239 356 C227 349 219 324 220 308 Z', paint.body, edge(),
      { sleep: 'M157 308 C181 295 217 313 222 334 C230 345 228 358 221 367 C218 380 205 384 191 384 C174 386 158 379 151 365 C143 350 148 320 157 308 Z' }],
    ['M233 359 C251 379 264 383 276 381 C288 382 296 379 301 376 C305 391 285 390 270 390 C252 390 241 384 233 359 Z',
      'M239 333 C257 326 269 329 283 330 C293 326 314 302 329 297 C335 293 339 289 342 288 C343 301 313 309 299 327 C281 346 270 336 239 355 Z', creamShade, {},
      { sleep: 'M151 346 C158 356 178 365 192 366 C204 368 213 366 221 364 C225 376 213 383 196 384 C174 386 154 369 151 346 Z' }],
    ['M283 376 C287 380 289 384 288 388 M295 373 C299 378 300 381 298 385',
      'M327 285 C328 291 323 295 319 297 M337 282 C339 288 335 292 331 294', 'none', edge(2.1, '#a8694d'),
      { sleep: 'M197 370 C201 373 202 379 200 381 M207 369 C211 372 212 377 210 379' }],
  ]);
  const farPad = group(body, 'far-paw-pad');
  add(farPad, 'ellipse', { cx: 310, cy: 304, rx: 7.6, ry: 4.1, transform: 'rotate(-29 310 304)', fill: '#e49d87' });
  add(farPad, 'ellipse', { cx: 325, cy: 290, rx: 3.1, ry: 2, transform: 'rotate(-29 325 290)', fill: '#e49d87' });
  const torso = makeLimb(body, 'torso', [
    ['M156 242 C179 225 232 220 267 234 C288 255 285 289 273 323 C267 345 262 365 250 379 C227 395 168 396 138 380 C112 367 112 333 126 302 C135 282 151 262 156 242 Z',
      'M158 242 C179 224 232 220 266 234 C280 254 276 284 264 305 C256 322 259 340 251 354 C230 377 181 385 153 367 C126 350 115 320 129 291 C137 273 152 255 158 242 Z', paint.body, edge(),
      { sleep: 'M121 290 C153 257 199 265 237 290 C267 305 295 324 307 352 C322 370 308 386 283 391 C247 396 183 395 137 392 C101 389 84 373 91 340 C96 317 103 305 121 290 Z' }],
    ['M127 302 C125 326 131 347 154 362 C178 382 213 371 243 372 C228 396 159 393 137 378 C112 364 113 333 127 302 Z',
      'M129 291 C125 321 145 349 169 355 C197 369 223 365 251 346 C239 378 181 386 153 366 C126 348 116 320 129 291 Z', creamShade, {},
      { sleep: 'M92 336 C94 358 112 366 145 373 C182 381 251 385 299 375 C290 398 190 395 138 392 C104 388 84 370 92 336 Z' }],
    ['M186 294 C192 313 200 327 216 339 C210 318 201 303 186 294 Z M222 322 C240 326 252 309 261 291 C257 313 244 338 222 342 Z',
      'M185 284 C193 298 200 310 211 320 C207 305 198 292 185 284 Z M227 310 C241 313 249 292 260 282 C256 301 245 325 227 332 Z', '#f4d5ba', {},
      { sleep: 'M197 300 C212 307 226 319 233 331 C224 315 213 306 197 300 Z M230 356 C250 366 273 366 290 360 C273 377 249 376 230 371 Z' }],
  ]);
  const farFront = makeLimb(body, 'far-forepaw', [
    ['M257 280 C265 294 265 311 261 330 C256 345 255 361 255 371 C263 383 261 392 252 393 C242 397 231 392 229 383 C228 365 233 346 231 326',
      'M255 248 C268 247 277 258 278 274 C281 287 276 296 269 297 C265 307 254 311 249 304 C244 305 239 302 239 295 C237 282 244 265 250 255', paint.fur, edge(3.2),
      {
        work: 'M257 280 C266 283 267 296 267 302 C271 296 277 293 282 297 C293 305 285 318 275 319 C265 323 253 321 249 315 C243 308 246 300 246 297',
        tool: 'M257 280 C266 283 269 294 273 298 C282 297 288 291 294 288 C304 283 316 290 318 297 C320 307 310 313 301 311 C283 316 261 324 252 309',
        game: 'M257 280 C268 284 274 304 273 315 C279 313 288 314 292 320 C299 330 291 340 280 340 C270 344 261 339 257 332 C252 325 249 305 249 299',
        sleep: 'M285 339 C302 350 308 361 317 369 C327 369 337 367 345 371 C354 375 354 383 346 387 C335 393 318 389 310 386 C299 381 294 370 291 360',
      }],
    ['M246 380 C249 383 249 388 248 392 M254 379 C258 382 259 387 257 390',
      'M250 294 C248 298 248 302 250 305 M258 293 C255 297 255 302 256 305', 'none', edge(1.95, '#a8694d'),
      {
        work: 'M271 310 C272 312 272 315 271 318 M280 308 C282 310 282 313 281 315',
        tool: 'M299 291 C301 294 300 298 299 300 M306 290 C309 293 309 298 308 301',
        game: 'M277 320 C281 324 281 328 279 331 M285 318 C289 322 288 326 287 329',
        sleep: 'M335 375 C338 378 338 382 336 387 M344 376 C347 378 347 382 345 385',
      }],
  ]);
  const nearHind = makeLimb(body, 'near-hind-leg', [
    ['M151 314 C169 304 189 308 200 327 C208 341 214 355 207 369 C224 374 229 387 224 394 C216 401 177 400 150 397 C128 394 119 373 122 356 C122 339 137 321 151 314 Z',
      'M150 304 C168 294 187 301 200 319 C212 332 222 347 231 355 C248 365 261 381 258 392 C253 402 243 407 228 401 C203 390 199 367 177 355 C161 349 147 338 145 325 Z', paint.fur, {},
      { sleep: 'M125 304 C144 287 168 285 184 296 C198 306 204 326 197 342 C205 350 214 368 207 382 C198 394 153 397 126 391 C106 387 93 367 98 344 C100 325 109 316 125 304 Z' }],
    ['M123 356 C124 375 145 385 161 373 C175 361 191 359 208 369 C191 370 177 378 171 393 C184 395 213 392 223 388 C228 400 190 400 150 397 C129 394 121 377 123 356 Z',
      'M149 331 C161 347 174 348 187 349 C207 352 217 368 227 387 C237 399 250 399 258 390 C257 402 244 408 228 401 C203 391 198 367 177 355 C164 349 155 342 149 331 Z', creamShade, {},
      { sleep: 'M98 345 C110 365 133 379 151 367 C167 355 185 347 198 343 C190 354 187 373 176 384 C184 393 196 385 206 381 C201 393 153 397 126 391 C105 385 96 365 98 345 Z' }],
    ['M151 314 C169 304 189 308 200 327 C208 341 214 355 207 369 C224 374 229 387 224 394 C216 401 177 400 150 397 C128 394 119 373 122 356',
      'M150 304 C168 294 187 301 200 319 C212 332 222 347 231 355 C248 365 261 381 258 392 C253 402 243 407 228 401 C203 390 199 367 177 355', 'none', edge(3.65),
      { sleep: 'M125 304 C144 287 168 285 184 296 C198 306 204 326 197 342 C205 350 214 368 207 382 C198 394 153 397 126 391 C106 387 93 367 98 344' }],
    ['M207 369 C195 368 184 372 176 378 M196 385 C201 390 201 394 201 398 M210 383 C215 388 216 393 215 396',
      'M231 355 C221 348 216 347 213 345 M231 386 C238 389 241 395 243 402 M242 380 C250 383 254 390 255 396', 'none', edge(2.2, '#a8694d'),
      { sleep: 'M197 342 C188 340 177 346 169 354 M186 382 C188 385 188 387 187 389 M196 378 C198 381 198 384 197 387' }],
  ]);
  const nearFront = makeLimb(body, 'near-forepaw', [
    ['M214 305 C223 318 229 329 229 345 C230 355 229 366 231 374 C235 382 236 390 231 394 C225 399 215 396 211 388 C207 379 211 369 211 358',
      'M172 266 C190 262 210 275 219 290 C225 298 228 309 220 316 C214 323 202 322 196 315 C188 310 183 309 177 311 C170 310 165 306 162 300', paint.fur, edge(3.35), {
        work: 'M214 305 C220 309 221 313 223 318 C235 303 244 299 251 305 C259 312 251 322 243 326 C234 333 219 334 211 329 C203 324 205 315 208 310',
        game: 'M211 293 C218 296 218 307 216 313 C210 312 204 316 201 320 C196 328 199 337 207 340 C216 346 226 342 230 333 C235 325 231 307 226 300',
        sleep: 'M267 348 C274 353 280 364 289 368 C300 370 316 367 327 370 C338 374 341 383 333 389 C324 395 308 392 296 389 C284 384 276 374 268 365',
      }],
    ['M216 381 C218 386 219 391 217 393 M225 380 C228 384 229 390 227 395',
      'M202 309 C205 311 206 316 205 319 M213 308 C216 310 219 315 217 319', 'none', edge(2.15, '#a8694d'), {
        work: 'M240 315 C243 317 244 321 242 325 M247 312 C250 314 250 319 248 321',
        game: 'M203 324 C206 325 207 330 205 332 M211 321 C215 323 215 327 214 330',
        sleep: 'M315 377 C318 380 318 385 316 390 M327 376 C330 379 330 384 329 388',
      }],
  ]);

  return {
    body, tail,
    drawLimbs(weight, kick, work, thinking, nearTap, tool, gaming, sleeping, steer, hideNear = 0, hideFar = 0) {
      torso(sleeping || weight, sleeping ? 'sleep' : 'leap');
      nearHind(sleeping || weight, sleeping ? 'sleep' : 'leap');
      farHind(sleeping || kick, sleeping ? 'sleep' : 'leap');
      if (gaming) {
        nearFront(gaming * (.94 + .06 * steer), 'game');
        farFront(gaming * (.94 - .06 * steer), 'game');
      } else if (sleeping) {
        nearFront(sleeping, 'sleep');
        farFront(sleeping, 'sleep');
      } else {
        nearFront(work * (.82 + .18 * nearTap) || weight, work ? 'work' : 'leap', (1 - ease(thinking, .08, .68)) * (1 - hideNear));
        farFront(tool ? work : work * (1 - .18 * nearTap) || weight, tool ? 'tool' : work ? 'work' : 'leap', 1 - hideFar);
      }
      const reveal = ease(kick, .64, .94);
      show(farPad, reveal);
      set(farPad, { transform: `translate(${mix(-12, 0, reveal)} ${mix(6, 0, reveal)})` });
    },
  };
}

function makeScarf(head, paint) {
  const scarf = group(head, 'neckerchief');
  const ribbons = group(scarf, 'scarf-ties');
  path(ribbons, 'M157 239 C138 220 113 216 89 230 C100 246 119 252 154 249 Z', paint, edge());
  path(ribbons, 'M148 245 C118 246 105 258 103 286 C114 281 124 280 137 273 C148 267 153 254 156 249 Z', paint, edge());
  path(ribbons, 'M124 230 Q141 231 153 241 Q135 243 124 230 Z M125 267 Q132 253 150 248 Q141 258 125 267 Z', scarfShade);
  path(scarf, 'M148 231 C176 221 228 236 266 228 C275 231 282 236 280 245 C277 260 267 277 251 289 C215 263 182 254 148 246 Z', paint, edge());
  path(scarf, 'M158 240 Q205 240 233 253 Q215 251 199 248 Q182 245 158 244 Z M203 249 Q234 255 250 262 Q238 268 203 249 Z', scarfShade);
  path(scarf, 'M148 228 C155 224 165 229 169 236 C172 244 165 251 157 251 C147 249 141 242 144 235 Z', paint, edge(3.4));
  path(scarf, 'M155 233 Q148 244 160 246 C155 239 163 237 155 233 Z', scarfShade);
  return { scarf, ribbons };
}

function makeEars(head, paint) {
  const far = group(head, 'far-ear');
  path(far, 'M205 140 C193 108 197 68 214 44 C226 26 240 20 250 29 C267 46 264 103 243 132 Z', paint.fur, edge());
  path(far, 'M224 129 C212 103 220 61 235 47 C246 36 254 46 254 65 C255 89 250 110 240 130 Z', paint.ear);
  path(far, 'M224 126 C217 111 218 88 222 77 C221 98 224 112 230 123 C235 109 240 107 239 119 L238 133 Z', '#df957e');
  const near = group(head, 'near-ear');
  path(near, 'M169 153 C143 148 108 117 103 86 C97 61 106 47 124 48 C155 49 186 83 195 125 C197 134 198 139 196 142 Z', paint.fur, edge());
  path(near, 'M175 139 C152 133 125 107 119 87 C114 71 117 62 128 65 C151 70 170 95 179 122 C182 132 183 136 175 139 Z', paint.ear);
  path(near, 'M164 125 C171 126 179 130 182 137 C168 132 158 124 149 112 C156 118 159 122 164 125 Z', '#de9178');
  path(near, 'M130 65 C151 71 176 100 181 134 C178 131 178 130 176 126 C168 94 149 74 130 65 Z', '#d7826d');
  return { near, far };
}

function makeOpenEye(head, side, center) {
  const eye = group(head, `open-${side}-eye`);
  const open = add(eye, 'g');
  path(open, 'M-10.8 1.6 C-11.2 -4.1 -7.3 -8.8 -1.2 -9.3 C4.8 -9.9 9.5 -6.6 10.2 -1.4 C11 4.3 7.3 9.2 1.6 9.9 C-4.9 10.7 -10.2 7.5 -10.8 1.6 Z', '#79513a');
  path(open, 'M-10.6 -.4 C-9.9 -5.7 -5.4 -9.3 -.5 -9.3 C4.2 -9.5 7.6 -7.5 9.4 -4.3', 'none', { ...edge(1.3, '#8c6048'), opacity: .65 });
  const gaze = add(open, 'g');
  add(gaze, 'ellipse', { rx: 6.3, ry: 6.7, fill: '#573625', 'data-part': `${side}-pupil` });
  add(gaze, 'circle', { cx: -2.9, cy: -3.4, r: 2.85, fill: '#fffdf6' });
  add(gaze, 'circle', { cx: 3.2, cy: 3.3, r: 1.2, fill: '#f8d2b2', opacity: .88 });
  const lid = path(eye, 'M-10 0 Q0 5 10 0', 'none', edge(2.9, '#68422e'));
  const browPath = side === 'near' ? 'M-10.5 -15 Q-1 -20.5 9.5 -14.5' : 'M-9.5 -14.5 Q1 -20.5 10.5 -15';
  const brow = path(eye, browPath, 'none', edge(2.35, '#9d6a4c'));

  return ({ x, y, gazeX, gazeY, blink, opacity }) => {
    set(eye, { transform: `translate(${round(center + x)} ${round(172 + y)})` });
    set(open, { transform: `scale(1 ${round(1 - .92 * blink)})` });
    set(gaze, { transform: `translate(${round(gazeX)} ${round(gazeY)})` });
    show(eye, opacity);
    show(open, 1 - ease(blink, .75, .93));
    show(lid, ease(blink, .72, .89));
    show(brow, .78 * (1 - .45 * ease(blink, .72, .89)));
  };
}

function makeWorkProps(rig, head, paint, nearEye, farEye) {
  const layer = group(rig, 'work-props');
  set(layer, { 'aria-hidden': 'true', 'pointer-events': 'none' });
  const laptop = illustratedProps.laptop(layer);
  const glasses = illustratedProps.glasses(head, ...nearEye, ...farEye, 17);
  const thought = illustratedProps.thought(layer);
  set(thought.group, { transform: 'translate(-30 37) scale(.95)' });
  const paw = group(layer, 'thinking-paw');
  path(paw, 'M213 303 C198 316 181 307 174 290 C169 276 173 253 170 241 C162 238 155 226 161 219 C166 211 178 214 183 220 C192 219 196 227 192 235 C197 250 187 268 200 280 Q206 287 216 284', paint.fur, edge(3.35));
  path(paw, 'M163 220 Q168 221 171 226 M171 217 Q178 219 180 224', 'none', edge(2.15, '#a8694d'));
  const tools = Object.fromEntries(toolActions.map(action => [action, illustratedProps.tool(layer, action)]));
  const grip = group(layer, 'tool-grip');
  path(grip, 'M-10-3 Q-12-10-4-10 Q4-12 10-5 Q14 1 9 7 Q2 11-7 6 Q-12 3-10-3 Z', paint.fur, edge(2.85));
  path(grip, 'M-5-7 Q-2-5-1-2 M1-8 Q5-6 6-3', 'none', edge(1.95, '#a8694d'));

  return ({ action, phase, work, thinking, headY }) => {
    const reveal = ease(work, .24, .93);
    const pondering = ease(thinking, .08, .68);
    const item = tools[action];
    show(laptop, reveal);
    show(glasses, reveal);
    set(laptop, { transform: `translate(243 ${mix(322, 310, reveal)}) scale(.70 .66) translate(-200 -288)` });
    show(thought.group, ease(thinking, .28, .82));
    thought.draw(thinking ? phase : 0);
    show(paw, pondering);
    set(paw, { transform: `translate(0 ${round(headY * .28)})` });
    const x = mix(253, 306, work);
    const y = mix(376, 296, work);
    for (const [name, prop] of Object.entries(tools)) {
      show(prop.group, name === action ? reveal : 0);
      set(prop.group, { transform: `translate(${x} ${y}) rotate(${round(13 + 6 * Math.sin(2 * Math.PI * phase))}) scale(.76)` });
      prop.draw(name === action ? phase : 0);
    }
    show(grip, item ? reveal : 0);
    set(grip, { transform: `translate(${x} ${y})` });
  };
}

function makeGame(rig, defs, prefix, paint) {
  const layer = group(rig, 'rabbit-game');
  set(layer, { 'aria-hidden': 'true', 'pointer-events': 'none' });
  const monitor = illustratedProps.monitor(layer, defs, prefix);
  set(monitor.group, { transform: 'translate(56 127) scale(.67 .64)' });
  const pad = illustratedProps.gamepad(layer);
  const fingers = [-1, 1].map(side => {
    const paw = group(layer, side < 0 ? 'game-paw-near' : 'game-paw-far');
    path(paw, 'M-12-5 Q-11-11-3-10 Q7-11 12-4 C15 4 10 8 4 8 Q-1 12-7 7 Q-13 4-12-5 Z', paint.fur, edge(2.65));
    path(paw, 'M-1-3 Q3-1 3 6 M6-4 Q10-1 9 4', 'none', edge(1.7, '#a8694d'));
    return paw;
  });
  return (amount, phase, steer) => {
    show(layer, amount);
    if (!amount) return;
    const left = Math.max(0, steer);
    const right = Math.max(0, -steer);
    set(pad.group, { transform: `translate(${round(245 + 2.4 * steer)} 340) rotate(${round(3.2 * steer)}) scale(.94)` });
    set(fingers[0], { transform: `translate(${round(214 + 3 * left)} ${round(326 + 3 * left)}) rotate(-16)` });
    set(fingers[1], { transform: `translate(${round(277 - 3 * right)} ${round(325 + 3 * right)}) rotate(19) scale(-1 1)` });
    pad.draw(left, right);
    monitor.draw(phase, left, right);
  };
}

function makePlayPaw(parent, paint, side, shoulderX, shoulderY) {
  const paw = group(parent, `play-paw-${side}`);
  const arm = path(paw, '', paint.fur, edge(3.2));
  const fingers = path(paw, 'M-6 -2 Q-2 0 -1 4 M1 -3 Q5 -1 5 4', 'none', edge(1.9, '#a8694d'));
  return (x, y, amount) => {
    show(paw, amount);
    if (!amount) return;
    const dx = x - shoulderX, dy = y - shoulderY;
    const len = Math.max(12, Math.hypot(dx, dy));
    const nx = (-dy / len) * 11, ny = (dx / len) * 11;
    const ex = mix(shoulderX, x, .52) + (side === 'near' ? -10 : 10);
    const ey = mix(shoulderY, y, .52) + 8;
    set(arm, {
      d: `M${round(shoulderX + nx)} ${round(shoulderY + ny)} Q${round(ex + nx * .9)} ${round(ey + ny * .9)} ${round(x + nx * .75)} ${round(y + ny * .75)}
        C${round(x + dx / len * 13 + nx * .6)} ${round(y + dy / len * 13 + ny * .6)} ${round(x + dx / len * 13 - nx * .6)} ${round(y + dy / len * 13 - ny * .6)} ${round(x - nx * .75)} ${round(y - ny * .75)}
        Q${round(ex - nx * .9)} ${round(ey - ny * .9)} ${round(shoulderX - nx)} ${round(shoulderY - ny)}`,
    });
    const angle = Math.atan2(dy, dx) * 180 / Math.PI;
    set(fingers, { transform: `translate(${round(x)} ${round(y)}) rotate(${round(angle * .25)})` });
  };
}

function makePlayProps(rig, paint) {
  const layer = group(rig, 'rabbit-play');
  set(layer, { 'aria-hidden': 'true', 'pointer-events': 'none' });
  const punchingBag = illustratedProps.punchingBag ? illustratedProps.punchingBag(layer) : null;
  const dumbbell = illustratedProps.dumbbell ? illustratedProps.dumbbell(layer) : null;
  const snackbar = illustratedProps.snackbar ? illustratedProps.snackbar(layer) : null;
  const musicNotes = illustratedProps.musicNotes ? illustratedProps.musicNotes(layer) : null;
  const mug = illustratedProps.mug(layer);
  const nearPaw = makePlayPaw(layer, paint, 'near', 214, 296);
  const farPaw = makePlayPaw(layer, paint, 'far', 258, 282);
  const highfive = group(layer, 'highfive-arm');
  const armOutline = path(highfive, '', 'none', edge(23));
  const armFur = path(highfive, '', 'none', edge(16.6, paint.fur));
  const palm = group(highfive, 'highfive-palm');
  path(palm, 'M-8 12 C-14 10 -17 5 -15 -3 L-13 -10 Q-13 -15 -9 -15 Q-5 -15 -5 -10 Q-6 -18 0 -18 Q6 -18 5 -10 Q7 -15 11 -14 Q15 -14 15 -8 L16 1 C17 9 10 15 3 15 Q-3 17 -8 12 Z',
    paint.fur, edge(3.2));
  add(palm, 'ellipse', { cx: .5, cy: 5.5, rx: 6.4, ry: 4.8, fill: '#e49d87' });
  for (const [cx, cy] of [[-9, -7], [0, -10], [10, -7]]) {
    add(palm, 'ellipse', { cx, cy, rx: 2.4, ry: 2.9, fill: '#e49d87' });
  }
  return (playAction, phase, gain) => {
    const active = gain > .001 && playActions.has(playAction);
    show(layer, active ? 1 : 0);
    if (punchingBag) show(punchingBag.group, 0);
    if (dumbbell) show(dumbbell.group, 0);
    if (snackbar) show(snackbar.group, 0);
    if (musicNotes) show(musicNotes.group, 0);
    show(mug, 0);
    show(highfive, 0);
    if (!active) {
      nearPaw(214, 340, 0);
      farPaw(258, 340, 0);
      return { hideNear: 0, hideFar: 0, headX: 0, headY: 0, tilt: 0, earNear: 0, earFar: 0, gazeX: 0, gazeY: 0, chew: 0, joy: 0, sniff: 0, roomRight: 0, roomTop: 0 };
    }
    if (playAction === 'highfive') {
      const { raise, tap } = illustratedProps.highfivePose(phase);
      const reach = gain * raise;
      const raised = reach > .015;
      nearPaw(214, 340, 0);
      farPaw(258, 340, 0);
      show(highfive, Number(raised));
      if (raised) {
        const swing = ease(reach, 0, .69);
        const lift = ease(reach, .08, 1);
        const x = mix(246, 307 + 3 * tap, swing);
        const y = mix(382, 190 - 6 * tap, lift);
        const elbowX = mix(253, 299, swing);
        const elbowY = mix(333, 267, lift);
        const wristY = round(y + mix(-10, 8, lift));
        const d = `M258 283 Q${round(elbowX - 18)} ${round(elbowY - 5)} ${round(elbowX - 7)} ${elbowY}
          Q${round(elbowX + 1)} ${round(elbowY + 1)} ${mix(elbowX, x, .65)} ${round(elbowY - 8 * lift)}
          Q${x} ${mix(elbowY, wristY, .5)} ${x} ${wristY}`;
        set(armOutline, { d });
        set(armFur, { d });
        set(palm, { transform: `translate(${x} ${y})` });
      }
      return {
        hideNear: 0, hideFar: Number(raised), headX: -4 * reach, headY: 3 * tap, tilt: -3 * reach,
        earNear: -9 * tap, earFar: 5 * tap, gazeX: 2 * reach, gazeY: -2 * reach,
        chew: 0, joy: .6 * reach, sniff: 0, roomRight: 20 * reach, roomTop: 0, roomBottom: 92 * ease(reach, 0, .4),
      };
    }
    if (playAction === 'sip') {
      const { hold, lift, angle } = illustratedProps.sipPose(phase);
      const x = mix(256, 224, lift);
      const y = mix(290, 226, lift);
      const grip = hold * gain;
      nearPaw(214, 340, 0);
      farPaw(x + 22, y - 16, grip);
      show(mug, grip);
      set(mug, { transform: `translate(${round(x)} ${round(y)}) rotate(${round(angle)}) scale(.78)` });
      return {
        hideNear: 0, hideFar: grip, headX: 0, headY: 3 * lift * gain, tilt: 3 * lift * gain,
        earNear: 0, earFar: -2 * lift * gain, gazeX: 2 * grip, gazeY: 3 * grip - 2 * lift * gain,
        chew: 0, joy: 0, sniff: 0, roomRight: 0, roomTop: 0,
      };
    }
    if (playAction === 'snack') {
      const hold = pulse(phase, .02, .16, .84, .98);
      const tearReach = pulse(phase, .10, .20, .33, .44);
      const tearPull = ease(phase, .20, .34);
      const eat = pulse(phase, .34, .44, .78, .88);
      const chomp = pulse(phase, .41, .45, .48, .53) + pulse(phase, .57, .61, .64, .69) + pulse(phase, .73, .77, .80, .85);
      const finishJoy = pulse(phase, .80, .88, .94, 1);
      const fx = mix(274, 246, eat);
      const fy = mix(268, 214 - 6 * chomp, eat);
      farPaw(fx, fy, gain * hold);
      nearPaw(mix(242, 200, tearPull), mix(252, 238, tearPull), gain * tearReach);
      if (snackbar) {
        show(snackbar.group, gain * hold);
        set(snackbar.group, { transform: `translate(${round(fx - 12)} ${round(fy - 10)}) rotate(${round(-12 - 14 * eat)}) scale(.82)` });
        snackbar.draw(phase);
      }
      return {
        hideNear: gain * tearReach, hideFar: gain * hold,
        headX: 0, headY: (3 * chomp + 2 * eat) * gain, tilt: (-3 * tearPull * tearReach + 3 * chomp) * gain,
        earNear: 6 * finishJoy * gain, earFar: -5 * finishJoy * gain,
        gazeX: 2.2 * hold * gain, gazeY: (2.8 * hold - 1.8 * eat) * gain,
        chew: chomp * gain, joy: finishJoy * .88 * gain, sniff: .65 * tearReach * gain, roomRight: 20 * gain, roomTop: 0,
      };
    }
    if (playAction === 'bag') {
      const guard = pulse(phase, .04, .16, .82, .96);
      const punch = Math.max(pulse(phase, .22, .28, .32, .42), pulse(phase, .50, .56, .60, .70));
      const wind = pulse(phase, .14, .21, .22, .26) + pulse(phase, .42, .49, .50, .54);
      const proud = pulse(phase, .74, .82, .90, .98);
      nearPaw(232 - 8 * punch, 272 - 6 * punch, gain * guard);
      farPaw(mix(276 - 12 * wind, 326, punch), mix(264 + 6 * wind, 224, punch), gain * guard);
      if (punchingBag) {
        show(punchingBag.group, gain);
        set(punchingBag.group, { transform: 'translate(346 116) scale(.92)' });
        punchingBag.draw(phase);
      }
      return {
        hideNear: gain * guard, hideFar: gain * guard,
        headX: (8 * punch - 4 * wind) * gain, headY: 3 * punch * gain, tilt: (5.5 * punch - 3.5 * wind) * gain,
        earNear: (-12 * punch + 6 * proud) * gain, earFar: (-10 * punch - 5 * proud) * gain,
        gazeX: 5.5 * guard * gain, gazeY: -1 * guard * gain,
        chew: 0, joy: proud * .85 * gain, sniff: 0, roomRight: 86 * gain, roomTop: 0,
      };
    }
    if (playAction === 'lift') {
      const hold = pulse(phase, .02, .12, .88, .98);
      const rep1 = pulse(phase, .12, .22, .26, .34);
      const rep2 = pulse(phase, .36, .46, .50, .58);
      const rep3 = pulse(phase, .60, .72, .82, .90);
      const press = Math.max(rep1, rep2, rep3);
      const shake = rep3 > .3 ? Math.sin(phase * 95) * 3 * rep3 : 0;
      const proud = pulse(phase, .74, .82, .90, .98);
      const fx = mix(284, 294 + shake, press);
      const fy = mix(258, 146 + shake * .5, press);
      nearPaw(214, 340, 0);
      farPaw(fx, fy, gain * hold);
      if (dumbbell) {
        show(dumbbell.group, gain * hold);
        set(dumbbell.group, { transform: `translate(${round(fx)} ${round(fy - 8)}) rotate(${round(-10 + 10 * press + shake * .9)}) scale(.84)` });
        dumbbell.draw(phase);
      }
      return {
        hideNear: 0, hideFar: gain * hold,
        headX: 0, headY: (3 * press - 2 * proud) * gain, tilt: (-4.5 * press + 3 * proud) * gain,
        earNear: (-10 * press + 6 * proud) * gain, earFar: (8 * press - 4 * proud) * gain,
        gazeX: 3.2 * hold * gain, gazeY: -4.2 * press * gain,
        chew: 0, joy: proud * .9 * gain, sniff: 0, roomRight: 44 * gain, roomTop: 26 * gain,
      };
    }
    const env = pulse(phase, 0, .12, .86, 1);
    const beat = Math.sin(phase * Math.PI * 8);
    const sway = Math.sin(phase * Math.PI * 4);
    const tapL = Math.max(0, beat);
    const tapR = Math.max(0, -beat);
    nearPaw(204, 286 - 20 * tapL, gain * env);
    farPaw(276, 282 - 20 * tapR, gain * env);
    if (musicNotes) {
      show(musicNotes.group, gain * env);
      set(musicNotes.group, { transform: 'translate(216 184) scale(.86)' });
      musicNotes.draw(phase);
    }
    return {
      hideNear: gain * env, hideFar: gain * env,
      headX: 3 * sway * env * gain, headY: (6 * Math.abs(beat) - 2) * env * gain, tilt: 7 * sway * env * gain,
      earNear: (14 * beat - 6 * sway) * env * gain, earFar: (-14 * beat + 6 * sway) * env * gain,
      gazeX: 2.4 * sway * env * gain, gazeY: 0,
      chew: 0, joy: .75 * env * gain, sniff: 0, roomRight: 28 * gain, roomTop: 12 * gain,
    };
  };
}

function pastime({ scene, activity, speaking, hidden, reducedMotion }) {
  const intensity = speaking || hidden || reducedMotion ? 0 : channel(activity?.intensity);
  const gaming = activity?.action === 'game' && (scene === 'game' || scene === 'rest' || scene === 'idle' || scene === undefined) ? intensity : 0;
  const sleeping = activity?.action === 'sleep' && (scene === 'curl' || scene === 'sleep' || scene === 'wake' || scene === undefined) ? intensity : 0;
  return { gaming, sleeping, gameAmount: ease(gaming, .25, .79) };
}

function viewportAspect(width, height) {
  return width > 0 && height > 0 ? width / height : 0;
}

function napAspect(svg, observed) {
  return observed || viewportAspect(Number(svg.getAttribute('width')), Number(svg.getAttribute('height'))) || 1;
}

function napViewBox(x, top, width, bottom, sleeping, aspect, close, restTop) {
  if (!sleeping) return [x, top, width, round(bottom - top)];
  const restHeight = (close ? 297 : 409) - restTop;
  const restViewport = Math.max(restHeight, (close ? 226 : 244) / aspect);
  const restGround = .5 + (floor - restTop - restHeight / 2) / restViewport;
  // Keep the ground where the standing view put it. In Head the floor starts
  // below the portrait and is brought into view as the whole body comes down.
  const ground = close ? mix(restGround, .961, ease(sleeping, 0, .66)) : restGround;
  const height = Math.max(bottom - top, width / aspect);
  return [x, round(floor - ground * height), width, round(height)];
}

function makeHead(rig, paint) {
  const head = group(rig, 'head');
  const ears = makeEars(head, paint);
  const { scarf, ribbons } = makeScarf(head, paint.scarf);
  path(head, 'M142 179 C143 165 151 150 162 145 C174 135 185 128 197 127 C204 121 211 116 222 117 C221 120 217 124 214 126 C245 118 271 137 284 159 C292 165 304 175 304 191 C305 198 303 202 302 201 C304 220 285 233 270 240 C243 253 195 246 170 240 C150 235 136 219 141 204 C136 207 136 214 134 209 C128 198 135 186 142 179 Z', paint.fur, edge());
  path(head, 'M141 204 C139 213 147 225 156 230 C168 239 195 242 217 242 C241 242 268 243 288 227 C274 245 242 251 214 246 C184 244 154 243 143 226 Q136 213 141 204 Z', '#f3d9bd');
  path(head, 'M147 190 Q148 181 154 178 Q147 188 146 199 Q141 200 147 190 Z M290 178 Q300 183 301 193 L301 198 Q297 187 290 178 Z', '#efd1b5');
  const nearCheek = add(head, 'ellipse', { cx: 166, cy: 190, rx: 18, ry: 8, transform: 'rotate(-12 166 190)', fill: '#ee9a80' });
  const farCheek = add(head, 'ellipse', { cx: 283, cy: 183, rx: 13, ry: 7, transform: 'rotate(11 283 183)', fill: '#ee9a80' });
  const nearEye = path(head, '', 'none', { ...edge(5.8), 'data-part': 'near-eye' });
  const farEye = path(head, '', 'none', { ...edge(5.3), 'data-part': 'far-eye' });
  const drawNearEye = makeOpenEye(head, 'near', 183);
  const drawFarEye = makeOpenEye(head, 'far', 253);
  const muzzle = group(head, 'muzzle');
  path(muzzle, 'M235 170 C232 164 251 161 253 165 C255 169 245 175 240 173 Z', '#e88970', { 'data-part': 'nose' });
  path(muzzle, 'M237 166 Q243 162 249 165 Q244 167 237 166 Z', '#f8ae93');
  return { head, ears, scarf, ribbons, nearCheek, farCheek, nearEye, farEye, drawNearEye, drawFarEye, muzzle };
}

function makeMouth(head, defs, prefix) {
  const upperLip = 'M221 181 C225 187 232 186 240 179 C246 182 251 182 254 176';
  const quietMouth = path(head, upperLip, 'none', { ...edge(2.85), 'data-part': 'quiet-mouth' });
  const grin = group(head, 'binky-grin');
  const grinClip = add(add(defs, 'clipPath', { id: prefix + 'grin' }), 'path');
  const grinInterior = add(grin, 'g', { 'clip-path': `url(#${prefix}grin)` });
  add(grinInterior, 'rect', { x: 216, y: 174, width: 43, height: 42, fill: '#934432' });
  const grinTongue = path(grinInterior, 'M225 197 C231 188 247 187 251 199 C248 208 242 212 235 209 Q228 205 225 197 Z', '#f5a090');
  path(grinInterior, 'M236 181 L240 178 L247 180 Q247 185 243 187 Q237 189 236 181 Z', '#fffaee', edge(1.25, '#743321'));
  const grinLine = path(grin, '', 'none', edge(2.85));
  const speech = group(head, 'speech-mouth');
  const clip = add(add(defs, 'clipPath', { id: prefix + 'speech' }), 'path');
  const aperture = path(speech, '', '#873f31', edge(2.8));
  const interior = add(speech, 'g', { 'clip-path': `url(#${prefix}speech)` });
  const tongue = add(interior, 'ellipse', { fill: '#eb9280' });
  const tooth = path(interior, 'M235 178 H247 V185 Q242 190 235 185 Z', '#fffaee');

  return ({ open, wide, round: rounded }, smile) => {
    const talking = open > .045;
    const grinning = !talking && smile > .01;
    show(quietMouth, !talking && !grinning ? 1 : 0);
    show(grin, grinning ? 1 : 0);
    show(speech, talking ? 1 : 0);
    if (grinning) {
      const lowerLip = `C${mix(251, 256, smile)} ${mix(182, 191, smile)} ${mix(246, 251, smile)} ${mix(182, 207, smile)} ${mix(240, 243, smile)} ${mix(179, 210, smile)}
        C${mix(232, 231, smile)} ${mix(186, 215, smile)} ${mix(225, 220, smile)} ${mix(187, 198, smile)} 221 181 Z`;
      const grinD = `${upperLip} ${lowerLip}`;
      set(grinClip, { d: grinD });
      set(grinLine, { d: grinD });
      set(grinTongue, { transform: `translate(0 ${mix(-17, 0, smile)})` });
    }
    const horizontal = 9 + 12 * wide - 4.4 * rounded;
    const bottom = 181 + 28 * open;
    const d = `M${round(240 - horizontal)} 181 Q240 ${round(181 - 7 * open)} ${round(240 + horizontal)} 180 C${round(246 + horizontal)} ${round(183 + 7 * open)} 249 ${round(bottom)} 240 ${round(bottom)} C229 ${round(bottom)} ${round(234 - horizontal)} ${round(184 + 7 * open)} ${round(240 - horizontal)} 181 Z`;
    set(aperture, { d });
    set(clip, { d });
    set(tongue, { cx: 241, cy: bottom + 1, rx: .7 * horizontal, ry: 5 + 6 * open });
    show(tooth, open > .2 && rounded < .75 ? 1 : 0);
  };
}

function normalExpression(pose, { scene, progress, activity, workFrom, speaking = false, reducedMotion = false, hidden = false }) {
  const muted = reducedMotion || hidden;
  const source = workFrom ?? activity;
  const workAction = workActions.has(source?.action);
  const thinkingAction = source?.action === 'thinking';
  const engaged = speaking || scene === 'work' || scene === 'tap' || scene === 'wait' || workAction || thinkingAction;
  const intensity = speaking || muted || scene !== 'work' && !workFrom ? 0 : channel(source?.intensity);
  const phase = channel(source?.phase);
  const thinking = thinkingAction ? intensity : 0;
  const ambient = !engaged && !muted;
  const greet = scene === 'hello' && !speaking && !muted
    ? channel(pose.joy) * pulse(channel(progress), .1, .32, .62, .97) : 0;
  return {
    action: intensity ? source.action : undefined,
    phase,
    work: workAction ? intensity : 0,
    thoughtLift: thinking * (.72 + .28 * pulse(phase, 0, .22, .58, .92)),
    thinking,
    nearTap: (1 + Math.cos(phase * 12 * Math.PI)) / 2,
    turn: ambient ? channel(pose.turn, -1) : 0,
    glance: ambient ? channel(pose.glance, -1) : 0,
    ear: ambient ? channel(pose.ear) : 0,
    sniff: ambient ? channel(pose.sniff) : 0,
    breath: muted ? 0 : channel(pose.breath, -1),
    blink: muted ? 0 : channel(pose.blink),
    greet,
  };
}

const binkyCrouchStart = .105;
const binkyTwitchEnd = .894;

function binkyAt(phase, gain) {
  // The feet stay planted until the spring finishes. Once airborne the
  // shoulders twist one way and the far hind paw flicks the other way.
  const prep = pulse(phase, binkyCrouchStart, .29, .322, .39) * gain;
  const flight = channel((phase - .351) / (.637 - .351));
  const lift = 4 * flight * (1 - flight) * gain;
  const twist = pulse(phase, .352, .481, .512, .637) * gain;
  const kick = pulse(phase, .396, .491, .526, .613) * gain;
  const impact = pulse(phase, .627, .662, .683, .751) * gain;
  const recovery = pulse(phase, .633, .688, .77, .97) * gain;
  const firstSniff = pulse(phase, .743, .759, .775, .797);
  const secondSniff = pulse(phase, .842, .857, .874, binkyTwitchEnd);
  const alertEar = pulse(phase, .037, .145, .317, .435) * gain;
  // Keep the framing through both nose twitches as the preview's motion fades.
  const room = gain > 0 ? pulse(phase, .035, .304, binkyTwitchEnd, 1) : 0;
  return { prep, lift, twist, kick, impact, recovery, twitch: (firstSniff + secondSniff) * gain, alertEar, room };
}

export class IllustratedPipArt {
  #rig;
  #body;
  #face;
  #shadow;
  #workProps;
  #playProps;
  #game;
  #resizeObserver;
  #viewportAspect = 0;
  #mouthPart;
  #drawMouth;
  #lastExpression;
  #mouth = still;
  #smile = 0;
  #speaking = false;

  constructor(mount, view) {
    this.svg = add(mount, 'svg', { class: 'cartoon-svg illustrated-pip-art', role: 'img', 'aria-label': 'Illustrated rabbit' });
    const ResizeObserver = mount.ownerDocument.defaultView?.ResizeObserver;
    if (ResizeObserver) {
      this.#resizeObserver = new ResizeObserver(([entry]) => {
        this.#viewportAspect = viewportAspect(entry.contentRect.width, entry.contentRect.height);
      });
      this.#resizeObserver.observe(this.svg);
    }
    const prefix = `illustrated-pip-${++instances}-`;
    const defs = add(this.svg, 'defs');
    const paint = {
      fur: gradient(defs, prefix + 'fur', [[0, '#fff3de'], [.55, '#fff0dc'], [1, '#f4d4b8']], { x1: 0, y1: 0, x2: .85, y2: 1 }),
      body: gradient(defs, prefix + 'body', [[0, '#fff3df'], [.65, '#ffe9d0'], [1, '#f0ceaf']]),
      ear: gradient(defs, prefix + 'ear', [[0, '#ffb99f'], [1, '#f5a08a']]),
      scarf: gradient(defs, prefix + 'scarf', [[0, '#df8262'], [1, '#c46a4f']]),
    };
    this.#shadow = add(this.svg, 'ellipse', { cy: floor, ry: 10, fill: '#a66336', 'data-part': 'shadow' });
    this.#rig = group(this.svg, 'rig');
    this.#body = makeBody(this.#rig, paint);
    this.#face = makeHead(this.#rig, paint);
    const { head } = this.#face;
    this.#mouthPart = group(head, 'mouth-pose');
    this.#drawMouth = makeMouth(this.#mouthPart, defs, prefix);
    this.#workProps = makeWorkProps(this.#rig, head, paint, [183, 172], [253, 172]);
    this.#playProps = makePlayProps(this.#rig, paint);
    this.#game = makeGame(this.#rig, defs, prefix, paint);
    this.headElement = head;
    this.anchors = {
      mouth: add(head, 'g', { 'data-anchor': 'mouth', 'aria-hidden': 'true', transform: 'translate(240 182)' }),
      plaster: add(head, 'g', { 'data-anchor': 'plaster', transform: 'translate(257 145) rotate(17) scale(.57)' }),
      headwear: add(head, 'g', { 'data-anchor': 'headwear', 'aria-hidden': 'true', transform: 'translate(42 46) scale(.83)' }),
    };
    this.draw({}, { view });
  }

  draw(pose = {}, options = {}) {
    const { view = 'upper', speaking = false, scene, activity, reducedMotion = false, hidden = false, previewBase } = options;
    const { head, ears, scarf, ribbons, nearCheek, farCheek, nearEye, farEye, drawNearEye, drawFarEye, muzzle } = this.#face;
    const { body, tail, drawLimbs } = this.#body;
    const muted = reducedMotion || hidden;
    const phase = channel(activity?.phase);
    const personality = muted || speaking ? null : pose.personality;
    const question = !muted && !speaking && scene === 'tap' && activity?.action === 'tap'
      ? pulse(phase, 0, .18, .52, .94) : 0;
    const playAct = !speaking && !muted && playActions.has(activity?.action) ? activity.action : undefined;
    const playGain = playAct ? channel(activity?.intensity) : 0;
    const binky = activity?.action === 'binky' && (scene === 'preview' || scene === 'binky' || scene === undefined);
    const preview = !playAct && (scene === 'preview' || binky);
    const { gaming, sleeping, gameAmount } = pastime(options);
    const aspect = sleeping ? napAspect(this.svg, this.#viewportAspect) : 1;
    const steer = gaming ? Math.sin(2 * Math.PI * phase) : 0;
    if (!preview) this.#lastExpression = normalExpression(pose, options);
    const blendsPreview = preview && previewBase && !muted && !speaking;
    const binkyFace = blendsPreview ? pulse(phase, 0, binkyCrouchStart, binkyTwitchEnd, 1) : Number(preview);
    // Leave the last painted expression at the start and follow the current panel expression at the end.
    const normal = blendsPreview && phase > binkyTwitchEnd
      ? normalExpression(previewBase.pose, previewBase) : this.#lastExpression;
    const normalWeight = 1 - binkyFace;
    const work = playAct ? 0 : normal.work * normalWeight;
    const thoughtLift = playAct ? 0 : normal.thoughtLift * normalWeight;
    const thinking = playAct ? 0 : normal.thinking * normalWeight;
    const tool = work > 0 && toolActions.includes(normal.action);
    const nearTap = normal.nearTap;
    const turn = playAct ? 0 : normal.turn * normalWeight;
    const glance = playAct ? 0 : normal.glance * normalWeight;
    const ear = playAct ? 0 : normal.ear * normalWeight;
    const sniff = normal.sniff * normalWeight;
    const gain = binky && !speaking && !muted ? channel(activity.intensity) : 0;
    const { prep, lift, twist, kick, impact, recovery, twitch, alertEar, room } = binkyAt(phase, gain);
    const breath = normal.breath * normalWeight + (muted ? 0 : channel(pose.breath, -1) * (1 - .8 * room) * binkyFace);
    const greet = normal.greet * normalWeight;
    const play = this.#playProps(playAct, phase, playGain);
    const closedForNap = ease(sleeping, .15, .81);
    const profile = ease(sleeping, .36, .94);
    const blink = Math.max(normal.blink * normalWeight + (muted ? 0 : channel(pose.blink) * (1 - lift) * binkyFace), impact * .6, closedForNap);
    const squeeze = prep * .23 + impact * .115;
    const moveX = 44 * lift + 13 * twist;
    const moveY = -79 * lift + .44 * Math.min(0, personality?.nod ?? 0);
    const roll = -15 * twist;

    set(this.#shadow, { cx: 197 + .52 * moveX + 13 * sleeping, rx: 111 - 25 * lift + 29 * sleeping, ry: 10 - 3 * lift, opacity: .23 - .13 * lift });
    set(this.#rig, { transform: `translate(${round(moveX)} ${round(moveY)}) rotate(${round(roll)} 200 ${floor})` });
    set(body, { transform: `translate(198 ${floor}) scale(${round(1 - .075 * twist + .008 * sleeping * breath)} ${round(1 - squeeze + (.009 + .009 * sleeping) * breath)}) translate(-198 -${floor})` });
    set(tail, { transform: `translate(${round(-24 * sleeping)} ${round(8 * sleeping)}) rotate(${round(13 * twist + 6.5 * impact + 7 * sleeping)} 131 351)` });
    drawLimbs(twist, kick, work, thinking, nearTap, tool, gaming, sleeping, steer, play.hideNear, play.hideFar);

    const headX = -7 * prep + 8.5 * twist + 4 * greet + 8 * turn - 4 * glance + 6 * gaming + 61 * sleeping + play.headX;
    const headY = 146 * squeeze - 7 * twist - 3 * greet - 1.4 * breath - 8 * thoughtLift + work * (3.4 + 1.8 * nearTap) + 4 * gaming + (123 + .85 * breath) * sleeping + play.headY + .56 * (personality?.nod ?? 0) - 5 * question;
    const headTilt = -5 * prep + 6.7 * twist + 3 * recovery - 4 * greet - 5 * thoughtLift + 6 * turn - 4.5 * glance + 3 * gaming + 17 * sleeping + play.tilt + (personality?.tilt ?? 0) - 2.5 * question;
    set(head, { transform: `translate(${round(headX)} ${round(headY)}) rotate(${round(headTilt)} 204 226)` });
    const nearSwivel = 18 * thoughtLift + 10 * turn - 4 * glance + 14 * ear + work * (3 + 2 * nearTap) - 70 * sleeping + play.earNear + 24 * question + 7 * (personality?.joy ?? 0);
    const farSwivel = -7 * thoughtLift - 12 * turn + 8 * glance - 8 * ear - 4 * work - 100 * sleeping + play.earFar - 15 * question;
    set(ears.near, { transform: `translate(0 ${round(8 * sleeping)}) rotate(${round(-19 * alertEar - 41 * twist + 8 * recovery + 3.5 * greet + .8 * breath + nearSwivel)} 171 144)` });
    set(ears.far, { transform: `translate(${round(-7 * sleeping)} ${round(8 * sleeping)}) rotate(${round(-18 * twist - 7 * impact + 2.4 * recovery - 4.5 * greet - .55 * breath + farSwivel)} 224 128)` });
    set(scarf, { transform: `translate(0 231) scale(1 ${round(1 - .52 * sleeping)}) translate(0 -231)` });
    set(ribbons, { transform: `rotate(${round(15 * twist - 8 * impact + 3 * recovery + 14 * sleeping)} 151 241)` });

    const happyEyes = Math.max(binkyFace, ease(play.joy, .15, .65));
    set(nearCheek, { opacity: mix(.30, .42, happyEyes) });
    set(farCheek, { opacity: mix(.27, .39, happyEyes) });
    set(nearEye, { d: `M178 178 C182 ${mix(161, 181, blink)} 198 ${mix(160, 179, blink)} 209 171` });
    set(farEye, { d: `M247 168 C249 ${mix(155, 171, blink)} 263 ${mix(151, 169, blink)} 272 162` });
    show(nearEye, happyEyes);
    show(farEye, happyEyes);
    const gazeX = 3.1 * turn - 3.2 * glance + 2.2 * thinking + work * (nearTap * 2 - 1) + (4.8 + .6 * steer) * gaming + play.gazeX;
    const gazeY = 1.2 * turn - 1.2 * glance - 3.3 * thoughtLift + work * (3.4 + .45 * nearTap) + 2.3 * gaming + play.gazeY;
    drawNearEye({ x: 6 * turn - 4 * glance + 45 * profile, y: 1.5 * turn + 14 * profile, gazeX, gazeY, blink, opacity: 1 - happyEyes });
    drawFarEye({ x: 7 * turn - 3 * glance, y: -3 * turn, gazeX, gazeY, blink, opacity: (1 - profile) * (1 - happyEyes) });
    const faceX = -26 * normalWeight + 15 * turn - 8 * glance + 9 * gaming + 70 * profile;
    const faceY = 14 * normalWeight + 2 * turn + 14 * profile;
    const nosePulse = twitch + sniff + play.sniff + (.12 + .11 * breath) * sleeping;
    set(muzzle, { transform: `translate(${round(244 + faceX)} ${round(168 + faceY - 3.4 * twitch - 4.2 * (sniff + play.sniff) - .85 * breath * sleeping)}) scale(${round(1 + .22 * nosePulse)} ${round(1 - .14 * nosePulse)}) translate(-244 -168)` });
    set(this.#mouthPart, { transform: `translate(${round(faceX)} ${round(faceY)})` });
    set(this.anchors.mouth, { transform: `translate(${round(240 + faceX)} ${round(182 + faceY)})` });
    this.#workProps({ action: tool ? normal.action : undefined, phase: normal.phase, work, thinking, headY });
    this.#game(gameAmount, phase, steer);

    this.#smile = Math.max(greet * .85, pulse(phase, .365, .451, .589, .729) * gain, play.joy * .85);
    this.#speaking = speaking && !hidden;
    const chewMouth = !this.#speaking && play.chew > .05
      ? { open: play.chew * .8, wide: play.chew * .25, round: play.chew * .35 }
      : still;
    this.#drawMouth(this.#speaking ? this.#mouth : chewMouth, this.#smile);
    const close = view === 'head';
    const hat = this.anchors.headwear.childElementCount > 0;
    // Keep the ears inside the standing crop through pats and greetings without moving the camera.
    const restTop = hat ? -20 : -2;
    const napRoom = ease(sleeping, 0, .8);
    const x = mix(close ? 90 : 76, 52, room) - (close ? 23 : 20) * napRoom;
    const top = mix(mix(restTop, hat ? -92 : -70, room), hat ? 174 : 208, ease(sleeping, .36, 1)) - play.roomTop;
    const workRoom = ease(work, 0, .22);
    const thoughtRoom = ease(thinking, 0, .34);
    const gameRoom = ease(gaming, 0, .24);
    const width = mix(close ? 226 : 244, 328, room) + Math.max(70 * thoughtRoom, 30 * workRoom, 174 * gameRoom, 100 * napRoom, play.roomRight);
    const bottom = mix(close ? 297 + Math.max(114 * workRoom, 114 * gameRoom, 109 * napRoom, play.roomBottom ?? 92 * playGain) : 409, 410, room);
    const binkyPose = !gain || phase === 0 || phase === 1 ? 'rest' : twitch > 0 ? 'twitch' : lift > 0 ? 'airborne'
      : prep > 0 ? 'crouch' : impact > 0 ? 'land' : phase >= .637 ? 'settle' : alertEar > 0 ? 'alert' : 'rest';
    set(this.svg, { viewBox: napViewBox(x, top, width, bottom, sleeping, aspect, close, restTop).join(' '),
      role: this.anchors.plaster.childElementCount ? 'group' : 'img', 'data-idle-scene': gameAmount >= .82 ? 'game' : 'none', 'data-binky-pose': binkyPose });
    return gameAmount >= .82 ? 'game' : 'none';
  }

  setMouth(viseme) {
    this.#mouth = { open: channel(viseme?.open), wide: channel(viseme?.wide), round: channel(viseme?.round) };
    this.#drawMouth(this.#speaking ? this.#mouth : still, this.#smile);
  }

  destroy() {
    this.#resizeObserver?.disconnect();
    this.svg.remove();
  }
}
