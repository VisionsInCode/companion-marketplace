import { illustratedProps } from './props.mjs';

const SVG_NS = 'http://www.w3.org/2000/svg';
const ink = '#392820';
const edge = { stroke: ink, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
const still = { open: 0, wide: 0, round: 0 };
let artCount = 0;

const rounded = value => Math.round(value * 1000) / 1000;
const channel = (value, min = 0) => Number.isFinite(value) ? Math.max(min, Math.min(1, value)) : 0;
const lerp = (a, b, amount) => rounded(a + (b - a) * amount);
const ease = (value, from, to) => {
  const phase = channel((value - from) / (to - from));
  return phase ** 3 * (10 + phase * (-15 + 6 * phase));
};
const pulse = (time, start, rise, hold, end) => ease(time, start, rise) * (1 - ease(time, hold, end));

function set(element, attributes) {
  for (const [name, value] of Object.entries(attributes)) {
    const next = String(typeof value === 'number' ? rounded(value) : value);
    if (element.getAttribute(name) !== next) element.setAttribute(name, next);
  }
  return element;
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

function show(element, amount) {
  set(element, { opacity: amount, visibility: amount > 0 ? 'visible' : 'hidden' });
}

function makeDog(svg, prefix, paint) {
  const defs = add(svg, 'defs');
  const furGradient = add(defs, 'linearGradient', { id: prefix + 'fur', x1: '20%', y1: '7%', x2: '83%', y2: '94%' });
  add(furGradient, 'stop', { 'stop-color': '#f0bd80' });
  add(furGradient, 'stop', { offset: 0.52, 'stop-color': '#d89a61' });
  add(furGradient, 'stop', { offset: 1, 'stop-color': '#af7048' });
  const bodyGradient = add(defs, 'linearGradient', { id: prefix + 'body', x1: '17%', y1: '5%', x2: '88%', y2: '91%' });
  add(bodyGradient, 'stop', { 'stop-color': '#e0a66d' });
  add(bodyGradient, 'stop', { offset: 0.57, 'stop-color': '#c88a54' });
  add(bodyGradient, 'stop', { offset: 1, 'stop-color': '#9f603f' });
  const earGradient = add(defs, 'linearGradient', { id: prefix + 'ear', x1: '15%', y1: '5%', x2: '92%', y2: '92%' });
  add(earGradient, 'stop', { 'stop-color': '#bf885c' });
  add(earGradient, 'stop', { offset: 0.45, 'stop-color': '#975d42' });
  add(earGradient, 'stop', { offset: 1, 'stop-color': '#784934' });
  const creamGradient = add(defs, 'linearGradient', { id: prefix + 'cream', x1: '25%', y1: '10%', x2: '65%', y2: '98%' });
  add(creamGradient, 'stop', { 'stop-color': '#fff5df' });
  add(creamGradient, 'stop', { offset: 0.6, 'stop-color': '#f9e3be' });
  add(creamGradient, 'stop', { offset: 1, 'stop-color': '#deb58a' });
  const collarGradient = add(defs, 'linearGradient', { id: prefix + 'collar', x2: '18%', y2: '100%' });
  add(collarGradient, 'stop', { 'stop-color': '#db8c71' });
  add(collarGradient, 'stop', { offset: 0.53, 'stop-color': '#b95d4e' });
  add(collarGradient, 'stop', { offset: 1, 'stop-color': '#86423a' });
  const goldGradient = add(defs, 'linearGradient', { id: prefix + 'gold', x1: '18%', y1: '4%', x2: '84%', y2: '96%' });
  add(goldGradient, 'stop', { 'stop-color': '#ffe2a5' });
  add(goldGradient, 'stop', { offset: 0.53, 'stop-color': '#e5ad5d' });
  add(goldGradient, 'stop', { offset: 1, 'stop-color': '#a96c3e' });
  const irisGradient = add(defs, 'linearGradient', { id: prefix + 'iris', x1: '23%', y1: '2%', x2: '66%', y2: '97%' });
  add(irisGradient, 'stop', { 'stop-color': '#704635' });
  add(irisGradient, 'stop', { offset: 1, 'stop-color': '#bf8750' });
  const noseGradient = add(defs, 'linearGradient', { id: prefix + 'nose', x1: '29%', y1: '4%', x2: '73%', y2: '100%' });
  add(noseGradient, 'stop', { 'stop-color': '#664740' });
  add(noseGradient, 'stop', { offset: 0.52, 'stop-color': '#402925' });
  add(noseGradient, 'stop', { offset: 1, 'stop-color': '#2a1e1b' });
  const groundGradient = add(defs, 'radialGradient', { id: prefix + 'ground' });
  add(groundGradient, 'stop', { 'stop-color': '#151a16', 'stop-opacity': 0.47 });
  add(groundGradient, 'stop', { offset: 0.64, 'stop-color': '#151a16', 'stop-opacity': 0.28 });
  add(groundGradient, 'stop', { offset: 1, 'stop-color': '#151a16', 'stop-opacity': 0 });
  const faceClip = add(defs, 'clipPath', { id: prefix + 'face' });
  add(faceClip, 'path', { d: 'M97 152 C95 133 102 110 113 96 C105 100 105 93 114 83 C134 64 156 57 178 55 C167 52 172 46 186 45 Q206 44 221 52 C216 46 225 45 235 48 Q264 55 279 72 C282 69 291 75 295 82 C308 100 312 123 310 141 C320 156 320 177 315 191 C313 212 298 226 277 235 C254 246 223 251 197 251 C169 251 140 244 121 233 C99 221 86 202 86 182 C82 171 87 156 97 152 Z' });

  const shadow = add(svg, 'ellipse', { cx: 208, cy: 382, rx: 152, ry: 16, fill: paint('ground') });
  const speed = add(svg, 'g', { 'data-part': 'trail-rush-streaks', 'aria-hidden': 'true', 'pointer-events': 'none' });
  path(speed, 'M19 240 Q70 214 126 222 M33 273 Q63 255 109 255 M13 326 Q56 303 117 302',
    'none', { stroke: '#c88d5a', 'stroke-width': 5, 'stroke-linecap': 'round' });
  path(speed, 'M34 238 Q73 220 107 222 M49 273 Q66 267 82 266 M31 325 Q64 312 94 311',
    'none', { stroke: '#efd09b', 'stroke-width': 3, 'stroke-linecap': 'round' });
  add(speed, 'ellipse', { cx: 25, cy: 289, rx: 7, ry: 4, fill: '#e5b580' });
  add(speed, 'ellipse', { cx: 58, cy: 337, rx: 9, ry: 4, fill: '#e5b580' });
  const rig = add(svg, 'g', { 'data-part': 'dog-rig' });

  const tail = add(rig, 'g', { ...edge, transform: 'rotate(0 273 335)', 'stroke-width': 4.65, 'data-part': 'tail' });
  add(tail, 'path', { d: 'M270 333 C291 325 305 313 320 292 C333 273 344 261 359 262 C370 262 376 272 372 284 C365 302 347 306 335 324 C321 345 303 354 278 354 Q269 348 270 333 Z', fill: paint('body') });
  add(tail, 'path', { d: 'M332 277 C343 263 350 261 359 262 C371 262 375 272 371 284 Q365 297 351 306 C350 297 344 291 338 291 Q343 286 332 277 Z', fill: paint('cream'), stroke: 'none' });
  add(tail, 'path', { d: 'M283 337 Q311 329 325 309 M342 280 Q353 270 361 274', stroke: '#f6c995', 'stroke-width': 2.7, fill: 'none', opacity: 0.58 });
  add(tail, 'path', { d: 'M270 333 C291 325 305 313 320 292 C333 273 344 261 359 262 C370 262 376 272 372 284 C365 302 347 306 335 324 C321 345 303 354 278 354 Q269 348 270 333 Z', fill: 'none' });

  const rearFeet = add(rig, 'g', { ...edge, 'data-part': 'rear-feet' });
  add(rearFeet, 'path', { d: 'M104 330 C88 335 76 346 80 358 Q83 370 109 370 Q127 371 142 359 C159 344 142 326 104 330 Z', fill: paint('body'), 'stroke-width': 4.3 });
  add(rearFeet, 'path', { d: 'M82 352 C89 345 102 346 112 353 Q122 360 128 365 C113 374 88 371 82 361 Z', fill: paint('cream'), stroke: 'none' });
  add(rearFeet, 'path', { d: 'M93 355 Q91 358 92 364 M105 356 Q104 360 105 365', fill: 'none', stroke: '#865b45', 'stroke-width': 2.1 });
  add(rearFeet, 'path', { d: 'M282 329 C299 330 311 344 309 355 C307 370 288 374 264 369 C246 365 245 349 259 340 Z', fill: paint('body'), 'stroke-width': 4.3 });
  add(rearFeet, 'path', { d: 'M295 351 Q300 350 308 356 C305 370 282 373 269 367 Q278 354 295 351 Z', fill: paint('cream'), stroke: 'none' });

  const body = add(rig, 'g', { ...edge, transform: 'translate(201 364) scale(1 1) translate(-201 -364)', 'data-part': 'body' });
  add(body, 'path', { d: 'M149 220 C166 206 222 201 254 218 C275 232 284 254 289 275 Q300 293 300 311 C302 336 291 352 272 361 C242 371 212 369 190 365 C166 370 135 364 116 354 C96 344 91 325 100 298 Q109 269 126 243 Z', fill: paint('body'), 'stroke-width': 4.8 });
  add(body, 'path', { d: 'M167 234 Q203 226 241 236 C257 255 265 270 263 289 L254 282 Q262 301 253 324 L249 313 C243 333 227 355 201 361 C174 354 155 344 146 328 L151 329 Q140 319 140 300 L147 304 Q139 285 146 269 C148 252 156 239 167 234 Z', fill: paint('cream'), stroke: 'none' });
  add(body, 'path', { d: 'M105 326 C112 309 123 303 134 306 C148 311 151 327 147 342 M264 340 C266 322 280 308 290 312', fill: 'none', stroke: '#805038', 'stroke-width': 3.15, opacity: 0.74 });
  add(body, 'path', { d: 'M116 321 Q124 313 134 315 M277 331 Q281 323 290 322', fill: 'none', stroke: '#efb87e', 'stroke-width': 3.15, opacity: 0.58 });
  add(body, 'path', { d: 'M162 268 Q175 286 190 289 L185 283 Q200 294 216 293 Q229 290 239 284 C230 300 206 310 184 301 Q166 291 162 268 Z', fill: '#c9956c', stroke: 'none', opacity: 0.36 });

  const feet = add(rig, 'g', { ...edge, 'data-part': 'feet' });
  const leftPaw = add(feet, 'g', { 'data-part': 'left-paw' });
  add(leftPaw, 'path', { d: 'M149 293 C160 289 173 293 178 302 C183 316 179 334 171 347 L164 359 C162 371 151 381 134 382 C114 383 99 378 96 367 C94 356 103 346 119 341 C132 328 130 307 149 293 Z', fill: paint('fur'), 'stroke-width': 4.55 });
  add(leftPaw, 'path', { d: 'M118 343 C126 341 134 345 140 348 Q147 344 156 349 C161 350 163 352 165 357 C163 372 151 380 134 382 C114 383 100 377 97 367 C95 358 104 347 118 343 Z', fill: paint('cream'), stroke: 'none' });
  add(leftPaw, 'path', { d: 'M149 293 C160 289 173 293 178 302 C183 316 179 334 171 347 L164 359 C162 371 151 381 134 382 C114 383 99 378 96 367 C94 356 103 346 119 341 C132 328 130 307 149 293 Z', fill: 'none', 'stroke-width': 4.55 });
  add(leftPaw, 'path', { d: 'M112 360 Q108 366 111 373 M127 361 Q122 368 125 377 M143 361 Q139 367 141 373', fill: 'none', stroke: '#865b45', 'stroke-width': 2.4 });
  add(leftPaw, 'path', { d: 'M147 303 Q140 309 138 320', fill: 'none', stroke: '#f6cc92', 'stroke-width': 3, opacity: 0.66 });
  const rightPaw = add(feet, 'g', { 'data-part': 'right-paw' });
  add(rightPaw, 'path', { d: 'M233 296 C239 286 251 287 260 296 C274 308 274 329 272 343 Q283 352 281 365 C277 377 260 380 244 378 Q225 377 217 368 C211 359 216 347 223 341 C227 325 226 306 233 296 Z', fill: paint('fur'), 'stroke-width': 4.55 });
  add(rightPaw, 'path', { d: 'M223 342 Q230 337 241 344 Q254 338 272 343 Q283 353 281 365 C277 377 260 380 244 378 Q225 377 217 368 C211 359 216 348 223 342 Z', fill: paint('cream'), stroke: 'none' });
  add(rightPaw, 'path', { d: 'M233 296 C239 286 251 287 260 296 C274 308 274 329 272 343 Q283 352 281 365 C277 377 260 380 244 378 Q225 377 217 368 C211 359 216 347 223 341 C227 325 226 306 233 296 Z', fill: 'none', 'stroke-width': 4.55 });
  add(rightPaw, 'path', { d: 'M228 357 Q225 364 229 369 M243 358 Q240 368 244 375 M258 356 Q257 366 261 372', fill: 'none', stroke: '#865b45', 'stroke-width': 2.4 });

  const collar = add(rig, 'g', { ...edge, transform: 'rotate(0 202 238)', 'data-part': 'collar' });
  add(collar, 'path', { d: 'M125 231 C144 222 163 231 199 234 C236 238 263 230 280 230 C286 239 282 251 273 258 C241 276 162 276 132 256 Q122 246 125 231 Z', fill: paint('collar'), 'stroke-width': 4.45 });
  add(collar, 'path', { d: 'M132 246 C167 264 243 268 275 246', fill: 'none', stroke: '#f0aa8c', 'stroke-width': 1.9, opacity: 0.73 });
  add(collar, 'path', { d: 'M147 253 Q177 264 206 263 Q242 264 269 254', fill: 'none', stroke: '#f0aa8c', 'stroke-width': 1.05, 'stroke-dasharray': '3 4.5', opacity: 0.54 });
  const tag = add(collar, 'g', { transform: 'rotate(0 203 261)' });
  add(tag, 'path', { d: 'M199 255 C199 251 207 251 207 255 L207 266 Q204 270 199 266 Z', fill: paint('gold'), 'stroke-width': 2 });
  add(tag, 'path', { d: 'M202 267 C210 265 220 272 219 281 C218 287 211 292 203 291 C195 291 189 286 189 280 C188 274 195 268 202 267 Z', fill: paint('gold'), 'stroke-width': 3.35 });
  add(tag, 'path', { d: 'M194 277 Q196 272 201 272', fill: 'none', stroke: '#fff1ce', 'stroke-width': 2, opacity: 0.77 });
  add(tag, 'path', { d: 'M203 279 L207 282 L204 285 L200 282 Z', fill: '#8f5838', stroke: 'none' });

  const head = add(rig, 'g', { transform: 'translate(0 0) rotate(-2 201 215)', 'data-part': 'head' });
  const farEar = add(head, 'g', { ...edge, transform: 'translate(0 0) rotate(0 269 90)', 'data-part': 'far-ear' });
  add(farEar, 'path', { d: 'M266 71 C286 66 302 75 310 86 C319 101 321 112 324 128 C327 146 335 153 336 170 C339 186 333 202 319 210 C306 218 292 211 287 198 C278 180 284 160 280 141 C277 126 269 116 260 106 C250 96 254 78 266 71 Z', fill: paint('ear'), 'stroke-width': 4.8 });
  add(farEar, 'path', { d: 'M276 83 C294 85 303 96 307 116 C312 143 315 157 320 171 C324 183 317 196 311 200 C313 188 306 177 303 163 C298 137 298 106 278 96 Z', fill: '#d79c73', stroke: 'none', opacity: 0.41 });
  add(farEar, 'path', { d: 'M288 115 Q303 132 301 151 M318 175 Q320 182 317 188', fill: 'none', stroke: '#653e2c', 'stroke-width': 2.65, opacity: 0.75 });
  add(head, 'path', { ...edge, d: 'M97 152 C95 133 102 110 113 96 C105 100 105 93 114 83 C134 64 156 57 178 55 C167 52 172 46 186 45 Q206 44 221 52 C216 46 225 45 235 48 Q264 55 279 72 C282 69 291 75 295 82 C308 100 312 123 310 141 C320 156 320 177 315 191 C313 212 298 226 277 235 C254 246 223 251 197 251 C169 251 140 244 121 233 C99 221 86 202 86 182 C82 171 87 156 97 152 Z', fill: paint('fur'), 'stroke-width': 5.1 });
  const faceMarkings = add(head, 'g', { 'clip-path': paint('face') });
  const blaze = path(faceMarkings, '', paint('cream'));
  add(faceMarkings, 'path', { d: 'M128 91 C141 74 161 66 176 69 Q163 75 156 86 C146 86 139 93 131 103 Z M242 64 Q260 66 275 82 L275 91 Q260 77 245 74 Z', fill: '#ffd7a3', opacity: 0.53 });
  const blush = add(faceMarkings, 'path', { d: 'M120 171 Q128 163 137 166 Q146 170 142 176 Q135 183 125 181 Q118 179 120 171 Z M280 171 Q272 163 263 166 Q254 170 258 176 Q265 183 275 181 Q282 179 280 171 Z', fill: '#e99778', opacity: 0.19 });
  const nearEar = add(head, 'g', { ...edge, transform: 'rotate(0 122 90)', 'data-part': 'near-ear' });
  add(nearEar, 'path', { d: 'M127 71 C107 62 89 73 78 87 C62 108 55 133 54 154 C52 178 57 202 72 220 C84 235 100 233 111 222 C123 209 120 190 117 173 C114 149 118 127 129 111 C137 100 143 79 127 71 Z', fill: paint('ear'), 'stroke-width': 4.85 });
  add(nearEar, 'path', { d: 'M126 81 C109 79 94 93 86 113 C74 139 72 174 79 194 Q85 210 94 209 C88 199 84 182 86 168 C85 146 94 115 108 102 Q115 95 126 96 Z', fill: '#d69973', stroke: 'none', opacity: 0.49 });
  add(nearEar, 'path', { d: 'M89 99 Q76 114 71 135 M78 156 Q76 174 80 185 M99 206 Q108 194 104 179', fill: 'none', stroke: '#613d2e', 'stroke-width': 2.6, opacity: 0.64 });
  add(nearEar, 'path', { d: 'M77 119 Q84 98 99 89 M65 155 Q65 144 68 135', fill: 'none', stroke: '#f4bf92', 'stroke-width': 2.9, opacity: 0.56 });
  const brows = add(head, 'path', { d: 'M138 117 Q151 108 165 117 M231 117 Q246 108 258 117', fill: 'none', stroke: '#684430', 'stroke-width': 4.5, 'stroke-linecap': 'round' });
  const nearEye = add(head, 'g', { transform: 'translate(152 144) rotate(2) scale(1 1)', 'data-part': 'near-eye' });
  const nearDefs = add(nearEye, 'defs');
  const nearClip = add(nearDefs, 'clipPath', { id: prefix + 'left' });
  const nearAperture = add(nearClip, 'path', { d: 'M-16 0 C-11 -22.5 10 -22.5 16 0 C9 23 -9 23 -16 0 Z' });
  const nearWhites = add(nearEye, 'path', { d: 'M-16 0 C-11 -22.5 10 -22.5 16 0 C9 23 -9 23 -16 0 Z', fill: '#fff3dc', stroke: '#67442f', 'stroke-width': 1.8, 'stroke-opacity': 0.6 });
  const nearIris = add(nearEye, 'g', { 'clip-path': paint('left'), opacity: 1 });
  add(nearIris, 'ellipse', { cx: 0, cy: 0, rx: 14.6, ry: 17.5, fill: paint('iris') });
  add(nearIris, 'ellipse', { cx: 0.6, cy: -0.1, rx: 10.8, ry: 14.3, fill: '#2f211e' });
  add(nearIris, 'circle', { cx: -4.7, cy: -5.9, r: 4, fill: '#fff9ec' });
  add(nearIris, 'circle', { cx: 6.7, cy: 6.3, r: 1.65, fill: '#edcf9f' });
  const nearLid = add(nearEye, 'path', { ...edge, d: 'M-16 0 C-11 -22.5 10 -22.5 16 0', fill: 'none', 'stroke-width': 3.4 });
  const farEye = add(head, 'g', { transform: 'translate(244 143) rotate(-3) scale(1 1)', 'data-part': 'far-eye' });
  const farDefs = add(farEye, 'defs');
  const farClip = add(farDefs, 'clipPath', { id: prefix + 'right' });
  const farAperture = add(farClip, 'path', { d: 'M-16 0 C-11 -22.5 10 -22.5 16 0 C9 23 -9 23 -16 0 Z' });
  const farWhites = add(farEye, 'path', { d: 'M-16 0 C-11 -22.5 10 -22.5 16 0 C9 23 -9 23 -16 0 Z', fill: '#fff3dc', stroke: '#67442f', 'stroke-width': 1.8, 'stroke-opacity': 0.6 });
  const farIris = add(farEye, 'g', { 'clip-path': paint('right'), opacity: 1 });
  add(farIris, 'ellipse', { cx: 0, cy: 0, rx: 14.6, ry: 17.5, fill: paint('iris') });
  add(farIris, 'ellipse', { cx: 0.6, cy: -0.1, rx: 10.8, ry: 14.3, fill: '#2f211e' });
  add(farIris, 'circle', { cx: -4.7, cy: -5.9, r: 4, fill: '#fff9ec' });
  add(farIris, 'circle', { cx: 6.7, cy: 6.3, r: 1.65, fill: '#edcf9f' });
  const farLid = add(farEye, 'path', { ...edge, d: 'M-16 0 C-11 -22.5 10 -22.5 16 0', fill: 'none', 'stroke-width': 3.4 });
  const snout = add(head, 'g', { 'data-part': 'snout' });
  add(snout, 'path', { d: 'M160 177 C172 166 188 168 198 174 Q203 174 208 173 C225 165 242 170 254 181 Q268 192 266 204 C264 222 252 233 234 238 C217 247 186 246 168 238 C152 235 140 223 138 208 C136 196 145 185 160 177 Z', fill: paint('cream'), 'data-part': 'muzzle' });
  add(snout, 'path', { d: 'M148 195 C154 182 169 178 185 181 M219 180 Q239 176 252 188', fill: 'none', stroke: '#fff7e2', 'stroke-width': 3.3, 'stroke-linecap': 'round', opacity: 0.7 });
  add(snout, 'path', { d: 'M155 199 q2 -2 4 -1 M163 204 q2 -2 4 0 M240 198 q2 -2 4 -1 M246 205 q2 -2 4 -1', fill: 'none', stroke: '#b37c60', 'stroke-width': 2, 'stroke-linecap': 'round', opacity: 0.72 });
  const smile = add(snout, 'path', { ...edge, d: 'M199 199 Q200 210 200 212 M200 211 C190 223 173 221 171 210 M200 211 C209 222 225 219 230 209', fill: 'none', 'stroke-width': 3.75, 'data-part': 'quiet-mouth' });
  add(snout, 'path', { d: 'M193 228 Q200 231 207 228', fill: 'none', stroke: '#d3a474', 'stroke-width': 2, 'stroke-linecap': 'round', opacity: 0.64 });
  const groundMark = path(snout, '', 'none', {
    ...edge, stroke: '#ba8b64', 'stroke-width': 3.15, 'data-part': 'ground-scent', 'aria-hidden': 'true',
  });
  add(snout, 'path', { ...edge, d: 'M183 181 C190 175 209 174 217 180 C224 185 218 193 211 198 Q202 206 194 200 C185 195 177 187 183 181 Z', fill: paint('nose'), 'stroke-width': 2.8 });
  add(snout, 'path', { d: 'M187 183 Q193 179 202 180', fill: 'none', stroke: '#e0b29d', 'stroke-width': 2.65, 'stroke-linecap': 'round', opacity: 0.73 });

  return { defs, shadow, speed, rig, tail, body, leftPaw, rightPaw, collar, tag, head, nearEar, farEar, blush, brows, smile, snout, blaze, groundMark,
    nearEye: { group: nearEye, aperture: nearAperture, whites: nearWhites, iris: nearIris, lid: nearLid },
    farEye: { group: farEye, aperture: farAperture, whites: farWhites, iris: farIris, lid: farLid } };
}

const wagBeats = [[.38, 0], [.45, -.31], [.54, 1], [.61, .21], [.68, -.32], [.77, .95], [.84, .22], [.92, 0]];

function greetingAt(progress, joy) {
  if (!Number.isFinite(progress)) return { gaze: joy, perk: joy, tip: joy, wag: 0 };
  const index = wagBeats.findIndex(([time]) => time > progress);
  let wag = 0;
  if (index > 0) {
    const [from, a] = wagBeats[index - 1], [to, b] = wagBeats[index];
    wag = lerp(a, b, ease(progress, from, to));
  }
  return {
    gaze: pulse(progress, 0, .13, .78, 1),
    perk: pulse(progress, .035, .175, .57, .86),
    tip: pulse(progress, .17, .37, .76, 1),
    wag,
  };
}

function drawEye(eye, opening, tip, irisX, irisY, far) {
  const top = rounded(6 - 28.5 * opening);
  const bottom = rounded(6 + 17 * opening);
  const lid = `M-16 0 C-11 ${top} 10 ${top} 16 0`;
  const aperture = `${lid} C9 ${bottom} -9 ${bottom} -16 0 Z`;
  const width = rounded(far ? 1 - .07 * tip : 1 + .02 * tip);
  set(eye.group, { transform: `translate(${far ? '244 143' : '152 144'}) rotate(${far ? -3 : 2}) scale(${width} 1)` });
  set(eye.aperture, { d: aperture });
  set(eye.whites, { d: aperture, 'stroke-opacity': .6 * opening });
  set(eye.lid, { d: lid, 'stroke-width': 4.5 - 1.1 * opening });
  set(eye.iris, { opacity: channel(4 * opening) });
  const [iris, pupil, light, glint] = eye.iris.children;
  set(iris, { cx: irisX, cy: irisY });
  set(pupil, { cx: irisX + .6, cy: irisY - .1 });
  set(light, { cx: irisX - 4.7, cy: irisY - 5.9 });
  set(glint, { cx: irisX + 6.7, cy: irisY + 6.3 });
}

function makeLiftedPaw(parent, paint, planted, left) {
  const group = add(parent, 'g', { 'data-part': left ? 'lifted-left-paw' : 'lifted-right-paw' });
  const arm = path(group, '', paint('body'));
  const outline = path(group, '', 'none', { ...edge, 'stroke-width': 3.8 });
  const highlight = path(group, '', 'none', { ...edge, stroke: '#efb77d', 'stroke-width': 2.75, opacity: .63 });
  const paw = add(group, 'g');
  path(paw, 'M-25 -3 Q-24 -13 -14 -15 Q-8 -17 -3 -12 Q2 -18 10 -16 Q17 -15 20 -10 C26 -8 29 3 26 10 C21 21 -20 20 -25 9 Q-28 4 -25 -3 Z',
    paint('cream'), { ...edge, 'stroke-width': 4 });
  path(paw, 'M-13 5 Q-16 11 -14 15 M0 6 Q-2 12 0 17 M13 5 Q11 11 13 15',
    'none', { ...edge, stroke: '#966349', 'stroke-width': 2.3 });
  const palm = left ? null : add(paw, 'g', { 'data-part': 'highfive-palm' });
  if (palm) {
    add(palm, 'ellipse', { cx: 0, cy: -1, rx: 9, ry: 5.5, fill: '#ad735d' });
    for (const x of [-13, 0, 13]) add(palm, 'ellipse', { cx: x, cy: 7, rx: 3.4, ry: 2.8, fill: '#ad735d' });
  }
  const sx = left ? 139 : 265;
  const sy = left ? 283 : 284;
  const homeX = left ? 132 : 248;
  const homeY = left ? 363 : 359;
  return (pose, strength) => {
    const lift = pose ? channel(pose[3] * strength) : 0;
    const visible = ease(lift, 0, .29);
    show(planted, 1 - visible);
    show(group, visible);
    if (!lift) return;
    const [x, y, angle, , pawSize = 1, highfive = false] = pose;
    if (palm) show(palm, highfive ? 1 : 0);
    const px = lerp(homeX, x, lift);
    const py = lerp(homeY, y, lift);
    const dx = px - sx, dy = py - sy;
    const length = Math.max(12, Math.hypot(dx, dy));
    const nx = rounded(-dy / length * 15), ny = rounded(dx / length * 15);
    const elbow = left ? -17 : 15;
    const elbowX = lerp(sx, px, .49) + elbow;
    const elbowY = lerp(sy, py, .47) + 13;
    const shoulderX = rounded(nx * 1.15), shoulderY = rounded(ny * 1.15);
    const size = lerp(1, pawSize, lift);
    const wristX = rounded(nx * .79 * size), wristY = rounded(ny * .79 * size);
    set(arm, { d: `M${sx + shoulderX} ${sy + shoulderY} Q${elbowX + nx} ${elbowY + ny} ${px + wristX} ${py + wristY}
      L${px - wristX} ${py - wristY} Q${elbowX - nx} ${elbowY - ny} ${sx - shoulderX} ${sy - shoulderY}
      Q${sx} ${sy - 13} ${sx + shoulderX} ${sy + shoulderY} Z` });
    // Start the ink along each side, with the shoulder left open into the coat.
    set(outline, { d: [-1, 1].map(side => {
      const baseX = sx + side * shoulderX, baseY = sy + side * shoulderY;
      const turnX = elbowX + side * nx, turnY = elbowY + side * ny;
      const endX = px + side * wristX, endY = py + side * wristY;
      const controlX = lerp(turnX, endX, .24), controlY = lerp(turnY, endY, .24);
      const startX = lerp(lerp(baseX, turnX, .24), controlX, .24);
      const startY = lerp(lerp(baseY, turnY, .24), controlY, .24);
      return `M${startX} ${startY} Q${controlX} ${controlY} ${endX} ${endY}`;
    }).join(' ') });
    set(highlight, { d: `M${lerp(sx, elbowX, .57) - 3} ${lerp(sy, elbowY, .57) - 8} Q${elbowX - 3} ${elbowY - 6} ${px - 4} ${py - 7}` });
    set(paw, { transform: `translate(${px} ${py}) rotate(${rounded(lift * angle)}) scale(${size})` });
  };
}

function makeDogMouth(head, smile) {
  const mouth = add(head, 'g', { 'data-part': 'mouth', 'aria-hidden': 'true' });
  const cavity = path(mouth, '', '#58312c', { ...edge, 'stroke-width': 3.4, 'data-part': 'speech-mouth' });
  const tongue = path(mouth, '', '#c97773', { 'data-part': 'speech-tongue' });
  return (viseme, smileAmount, bite) => {
    const { open, wide, round } = viseme;
    show(mouth, channel(open * 10));
    show(cavity, channel(open * 10));
    show(tongue, channel(open * 7));
    show(smile, 1 - channel(open * 10));
    set(smile, {
      d: `M199 199 Q200 210 200 ${rounded(212 + 3.8 * bite)} M200 ${rounded(211 + 3.8 * bite)}
        C190 ${rounded(223 + 4.9 * bite)} 173 ${rounded(221 - 3 * smileAmount)} 171 ${rounded(210 - 4.4 * smileAmount)}
        M200 ${rounded(211 + 3.8 * bite)} C209 ${rounded(222 + 4.9 * bite)} 225 ${rounded(219 - 3.5 * smileAmount)} 230 ${rounded(209 - 4.6 * smileAmount)}`,
    });
    if (!open) return;
    const width = rounded(16 + (6 + 9 * wide - 5 * round) * open);
    const floor = rounded(223 + (5 + 9 * round) * open);
    const center = 200;
    set(cavity, { d: `M${center - width} 211 Q189 215 200 211 Q213 214 ${center + width} 210 C${center + width - 2} ${floor} 210 ${floor + 4} 200 ${floor + 4}
      C190 ${floor + 4} ${center - width + 3} ${floor} ${center - width} 211 Z` });
    set(tongue, { d: `M190 ${floor - 2} Q198 ${floor - 8} 211 ${floor - 2} Q208 ${floor + 2} 200 ${floor + 2} Q194 ${floor + 2} 190 ${floor - 2} Z` });
  };
}

function dogActivity(action, phase, keepsake) {
  const pose = { left: null, right: null, blink: 0, gazeX: 0, gazeY: 0, tilt: 0, nod: 0, perk: 0, boop: 0,
    pressLeft: 0, pressRight: 0, cup: 0, sniff: 0, ground: 0, groundX: 0, twitch: 0, chew: 0, bite: 0, roll: 0,
    snackHold: 0, snackEat: 0, chomp: 0, liftHold: 0, liftPress: 0, liftShake: 0, jamEnv: 0, playJoy: 0, playWag: 0 };
  switch (action) {
    case 'trailRush': {
      const windup = pulse(phase, 0, .18, .24, .38);
      const rush = pulse(phase, .25, .48, .57, .96);
      const airborne = pulse(phase, .25, .45, .49, .69);
      const landing = pulse(phase, .61, .68, .71, .84);
      const pride = pulse(phase, .62, .75, .87, 1);
      pose.rushX = 77 * rush - 24 * windup;
      pose.rushY = -40 * airborne + 6 * landing;
      pose.rushTilt = 13 * airborne - 9 * windup + 5 * landing;
      pose.rushCrouch = windup;
      pose.rushTrail = pulse(phase, .27, .39, .53, .76);
      pose.rushCamera = pulse(phase, 0, .115, .85, 1);
      pose.nod = 37 * windup - 3 * airborne;
      pose.tilt = -7 * windup - 4 * airborne;
      pose.gazeX = 7.5 * rush;
      pose.gazeY = 3.2 * windup;
      pose.perk = .39 * rush;
      pose.playWag = .8 * airborne + .23 * pride * Math.sin(phase * 28);
      pose.playJoy = .52 * pride;
      pose.left = [168, 325, 29, airborne];
      pose.right = [302, 307, -29, Math.max(.74 * windup, airborne)];
      break;
    }
    case 'sniff': {
      const lower = pulse(phase, .04, .27, .7, .91);
      const follow = ease(phase, .38, .61);
      pose.ground = lower;
      pose.groundX = lerp(-35, 29, follow) * lower;
      pose.twitch = lower * (pulse(phase, .265, .294, .335, .384) + pulse(phase, .575, .617, .65, .699));
      pose.blink = .18 * lower;
      pose.gazeX = lerp(-3.3, 3.3, follow) * lower;
      pose.gazeY = 6.35 * lower;
      pose.tilt = lerp(-8, 8, follow) * lower;
      pose.perk = pulse(phase, .75, .91, .94, 1);
      break;
    }
    case 'tap':
      pose.boop = pulse(phase, .08, .22, .29, .41) + .85 * pulse(phase, .46, .52, .57, .72);
      pose.perk = pulse(phase, .6, .76, .9, 1) + .19;
      pose.tilt = 7 * ease(phase, .6, .9);
      pose.blink = .32 * pose.boop;
      break;
    case 'highfive': {
      const { raise, tap } = illustratedProps.highfivePose(phase);
      pose.right = [282 + 12 * tap, 187 - 10 * tap, -154 + 14 * tap, raise, .86 + .09 * tap, true];
      pose.playWag = .72 * raise;
      pose.perk = .53 * raise;
      pose.playJoy = .64 * raise;
      pose.nod = 3 * tap;
      break;
    }
    case 'wait':
      pose.perk = .53;
      pose.tilt = 5;
      pose.gazeY = -2.55;
      break;
    case 'watch':
    case 'bat': {
      pose.sniff = .55 + .45 * Math.sin(phase * Math.PI * 6);
      const follow = ease(phase, .14, .8);
      pose.gazeX = 4.5 - 6 * follow;
      pose.gazeY = -1.7 + 3 * follow;
      pose.tilt = 7 - 12 * follow;
      pose.perk = .75;
      pose.nod = -3.4 * pose.sniff;
      if (action === 'bat') pose.right = [290 - 39 * follow, 220 + 31 * follow, 35, pulse(phase, .27, .57, .74, .96)];
      break;
    }
    case 'game':
      pose.pressLeft = pulse(phase, .06, .12, .17, .23) + pulse(phase, .54, .62, .68, .78);
      pose.pressRight = pulse(phase, .27, .38, .44, .51) + pulse(phase, .81, .87, .92, .99);
      pose.left = [160 + 7 * pose.pressLeft, 339 - 10 * pose.pressLeft, 29, 1, .77];
      pose.right = [242 - 8 * pose.pressRight, 342 - 12 * pose.pressRight, -37, 1, .77];
      pose.gazeX = 6.4;
      pose.gazeY = 4.1;
      pose.tilt = 7;
      pose.nod = 2.6;
      break;
    case 'chew': {
      pose.chew = pulse(phase, .03, .24, .89, 1);
      pose.bite = pulse(phase, .26, .29, .31, .34) + pulse(phase, .38, .41, .43, .46) +
        pulse(phase, .51, .54, .56, .59) + pulse(phase, .65, .68, .69, .73);
      pose.roll = pulse(phase, .66, .76, .78, .92);
      pose.groundX = 12 * pose.roll;
      pose.nod = pose.chew * (3 * pose.roll + 2.5 * pose.bite);
      pose.gazeX = pose.roll * 3;
      pose.gazeY = 5 * pose.chew;
      pose.blink = .42 * pose.chew;
      pose.tilt = 5 * pose.roll;
      break;
    }
    case 'thinking':
      pose.left = [170, 239, -29, .75];
      pose.gazeX = 2.5;
      pose.gazeY = -4.4;
      pose.tilt = -5;
      break;
    case 'typing': {
      const tap = Math.sin(phase * Math.PI * 10);
      pose.left = [140 + 4 * tap, 292 - 11 * Math.max(0, tap), -11, 1];
      pose.right = [261 + 3 * tap, 292 + 11 * Math.min(0, tap), 10, 1];
      pose.gazeY = 7.6;
      pose.nod = 9 + 1.4 * tap;
      pose.tilt = 3;
      break;
    }
    case 'search':
    case 'edit':
    case 'test': {
      const bob = Math.sin(phase * Math.PI * 4);
      pose.right = [279 + 7 * bob, 274 - 4 * bob, 17, 1];
      pose.gazeX = 4.8;
      pose.gazeY = action === 'search' ? -1.1 : 3.8;
      pose.tilt = 4;
      pose.perk = .27;
      break;
    }
    case 'sip':
      {
        const cup = keepsake ? illustratedProps.sipPose(phase) : null;
        const lift = cup?.lift ?? pulse(phase, .03, .38, .56, .93);
        pose.cup = cup?.hold ?? lift;
        pose.heldCup = cup && [lerp(240, 212, lift), lerp(322, 249, lift), cup.angle];
        pose.right = cup ? [pose.heldCup[0] + 21, pose.heldCup[1] - 15, -20, cup.hold] : [242, 329 - 88 * lift, -20, 1];
        pose.gazeY = 2 + lift * 2;
        pose.blink = .62 * lift;
        pose.nod = 4 * lift;
      }
      break;
    case 'snack': {
      const hold = pulse(phase, .02, .16, .84, .98);
      const tearReach = pulse(phase, .10, .20, .33, .44);
      const tearPull = ease(phase, .20, .34);
      const eat = pulse(phase, .34, .44, .78, .88);
      const chomp = pulse(phase, .41, .45, .48, .53) + pulse(phase, .57, .61, .64, .69) + pulse(phase, .73, .77, .80, .85);
      const finishJoy = pulse(phase, .80, .88, .94, 1);
      pose.snackHold = hold;
      pose.snackEat = eat;
      pose.chomp = chomp;
      pose.playJoy = finishJoy * .9;
      pose.playWag = Math.sin(phase * Math.PI * 10) * finishJoy * .45;
      pose.right = [lerp(248, 224, eat), lerp(282, 232 - 6 * chomp, eat), -22, hold];
      pose.left = [lerp(202, 166, tearPull), lerp(266, 252, tearPull), 24, tearReach];
      pose.gazeX = 2.2 * hold;
      pose.gazeY = 3.2 * hold - 2 * eat;
      pose.nod = 4 * chomp + 2 * eat;
      pose.tilt = -3 * tearPull * tearReach + 3 * chomp;
      pose.blink = .42 * finishJoy;
      break;
    }
    case 'bag': {
      const guard = pulse(phase, .04, .16, .82, .96);
      const punch = Math.max(pulse(phase, .22, .28, .32, .42), pulse(phase, .50, .56, .60, .70));
      const wind = pulse(phase, .14, .21, .22, .26) + pulse(phase, .42, .49, .50, .54);
      const proud = pulse(phase, .74, .82, .90, .98);
      pose.left = [160 - 8 * punch, 276 - 6 * punch, -16, guard];
      pose.right = [lerp(264 - 14 * wind, 326, punch), lerp(272 + 8 * wind, 218, punch), lerp(-18, 24, punch), guard];
      pose.gazeX = 6.5 * guard;
      pose.gazeY = -1.2 * guard;
      pose.tilt = 6 * punch - 3.5 * wind;
      pose.nod = 3.5 * punch;
      pose.perk = .65 * guard;
      pose.playJoy = proud * .85;
      pose.playWag = Math.sin(phase * Math.PI * 10) * proud * .45;
      break;
    }
    case 'lift': {
      const hold = pulse(phase, .02, .12, .88, .98);
      const rep1 = pulse(phase, .12, .22, .26, .34);
      const rep2 = pulse(phase, .36, .46, .50, .58);
      const rep3 = pulse(phase, .60, .72, .82, .90);
      const press = Math.max(rep1, rep2, rep3);
      const shake = rep3 > .3 ? Math.sin(phase * 95) * 3 * rep3 : 0;
      const proud = pulse(phase, .74, .82, .90, .98);
      pose.liftHold = hold;
      pose.liftPress = press;
      pose.liftShake = shake;
      pose.right = [lerp(286, 316 + shake, press), lerp(272, 146 + shake * .5, press), lerp(-14, 8, press), hold];
      pose.gazeX = 3.4 * hold;
      pose.gazeY = -4.6 * press;
      pose.tilt = -4.5 * press + 3 * proud;
      pose.nod = 3.5 * press - 2 * proud;
      pose.perk = .45 * proud;
      pose.playJoy = proud * .9;
      pose.playWag = Math.sin(phase * Math.PI * 10) * proud * .5;
      break;
    }
    case 'jam': {
      const env = pulse(phase, 0, .12, .86, 1);
      const beat = Math.sin(phase * Math.PI * 8);
      const sway = Math.sin(phase * Math.PI * 4);
      const tapL = Math.max(0, beat);
      const tapR = Math.max(0, -beat);
      pose.jamEnv = env;
      pose.left = [152, 286 - 24 * tapL, -18, env];
      pose.right = [248, 286 - 24 * tapR, 18, env];
      pose.tilt = 7 * sway * env;
      pose.nod = (6.5 * Math.abs(beat) - 1.5) * env;
      pose.gazeX = 2.6 * sway * env;
      pose.perk = .55 * Math.abs(beat) * env;
      pose.playJoy = .8 * env;
      pose.playWag = .45 * sway * env;
      break;
    }
  }
  return pose;
}

function makeProps(svg, figure, prefix) {
  const layer = add(svg, 'g', { 'aria-hidden': 'true', 'pointer-events': 'none' });
  const monitor = illustratedProps.monitor(layer, figure.defs, prefix);
  set(monitor.group, { transform: 'translate(-11 28) scale(.8 .88)' });
  const gamepad = illustratedProps.gamepad(layer);
  set(gamepad.group, { transform: 'translate(200 321) scale(.88)' });
  const bone = add(layer, 'g', { 'data-part': 'activity-bone' });
  path(bone, 'M-29 -6 Q-31 -9 -32 -12 C-35 -20 -45 -17 -46 -10 Q-47 -5 -42 -2 C-48 2 -46 10 -41 13 Q-34 16 -29 8 C-10 5 10 5 29 8 Q34 16 41 13 C46 10 48 2 42 -2 Q47 -5 46 -10 C45 -17 35 -20 32 -12 Q31 -9 29 -6 Q0 -3 -29 -6 Z',
    '#eed7af', { ...edge, stroke: '#634837', 'stroke-width': 3.75 });
  path(bone, 'M-40 -9 Q-39 -14 -35 -11 M-27 -1 Q-1 2 25 -1 M35 -11 Q40 -13 41 -8',
    'none', { ...edge, stroke: '#fff3d8', 'stroke-width': 2.6 });
  const mug = illustratedProps.mug(layer);
  const snackbar = illustratedProps.snackbar ? illustratedProps.snackbar(layer) : null;
  const punchingBag = illustratedProps.punchingBag ? illustratedProps.punchingBag(layer) : null;
  const dumbbell = illustratedProps.dumbbell ? illustratedProps.dumbbell(layer) : null;
  const musicNotes = illustratedProps.musicNotes ? illustratedProps.musicNotes(layer) : null;
  const thought = illustratedProps.thought(layer);
  set(thought.group, { transform: 'translate(-37 2)' });
  const tools = Object.fromEntries(['search', 'edit', 'test'].map(action => [action, illustratedProps.tool(layer, action)]));
  const glasses = illustratedProps.glasses(figure.head, 152, 144, 244, 143, 21);
  const sniffMark = path(layer, 'M0 5 Q6 -2 12 4 M2 13 Q9 8 15 13', 'none',
    { ...edge, stroke: '#cda779', 'stroke-width': 3, 'data-part': 'scent-trail' });
  const contact = path(layer, 'M-27 -3 Q-33 -5 -36 -11 M28 -3 Q34 -5 37 -11 M-28 6 Q-36 8 -40 6 M29 6 Q37 8 41 6',
    'none', { ...edge, stroke: '#b67c53', 'stroke-width': 3.6, 'data-part': 'nose-boop-contact' });

  const upperPaws = add(svg, 'g', { 'aria-hidden': 'true', 'pointer-events': 'none' });
  const leftPaw = makeLiftedPaw(upperPaws, part => `url(#${prefix}${part})`, figure.leftPaw, true);
  const rightPaw = makeLiftedPaw(upperPaws, part => `url(#${prefix}${part})`, figure.rightPaw, false);
  const laptop = illustratedProps.laptop(add(svg, 'g', { 'aria-hidden': 'true', 'pointer-events': 'none' }));
  set(laptop, { transform: 'translate(10 40) scale(.95 .85)' });

  return (action, phase, gain, pose, rigTransform) => {
    const gaming = action === 'game' ? gain : 0;
    const chewing = action === 'chew' ? gain : 0;
    const working = (action === 'typing' || action === 'search' || action === 'edit' || action === 'test') ? gain : 0;
    const thinking = action === 'thinking' ? gain : 0;
    const sipping = pose.cup * gain;
    const sniffing = pose.sniff * gain;
    show(monitor.group, gaming);
    show(gamepad.group, gaming);
    show(bone, chewing);
    show(laptop, working);
    show(glasses, working);
    show(thought.group, thinking);
    show(mug, sipping);
    show(sniffMark, sniffing * .76);
    show(contact, ease(pose.boop * gain, .69, .83));
    if (gaming) {
      monitor.draw(phase, pose.pressLeft, pose.pressRight);
      gamepad.draw(pose.pressLeft, pose.pressRight);
    }
    if (chewing) set(bone, {
      transform: `translate(${rounded(199 + (17 * pose.roll - 1.8 * pose.bite) * gain)} ${rounded(368 - 3.5 * pose.bite * gain)}) rotate(${rounded(-9 + (27 * pose.roll - 5 * pose.bite) * gain)}) scale(.79)`,
    });
    if (thinking) thought.draw(phase);
    if (sipping) set(mug, {
      transform: pose.heldCup
        ? `translate(${pose.heldCup[0]} ${pose.heldCup[1]}) rotate(${rounded(pose.heldCup[2])}) scale(.78)`
        : `translate(${lerp(240, 218, sipping)} ${lerp(322, 242, sipping)}) rotate(${rounded(-12 * sipping)}) scale(.78)`,
    });
    if (snackbar) {
      show(snackbar.group, action === 'snack' ? gain * pose.snackHold : 0);
      if (action === 'snack' && pose.right) {
        set(snackbar.group, { transform: `translate(${rounded(pose.right[0] - 14)} ${rounded(pose.right[1] - 12)}) rotate(${rounded(-12 - 14 * pose.snackEat)}) scale(.86)` });
        snackbar.draw(phase);
      }
    }
    if (punchingBag) {
      show(punchingBag.group, action === 'bag' ? gain : 0);
      if (action === 'bag') {
        set(punchingBag.group, { transform: 'translate(352 108) scale(.96)' });
        punchingBag.draw(phase);
      }
    }
    if (dumbbell) {
      show(dumbbell.group, action === 'lift' ? gain * pose.liftHold : 0);
      if (action === 'lift' && pose.right) {
        set(dumbbell.group, { transform: `translate(${rounded(pose.right[0])} ${rounded(pose.right[1] - 10)}) rotate(${rounded(-12 + 12 * pose.liftPress + pose.liftShake * .9)}) scale(.88)` });
        dumbbell.draw(phase);
      }
    }
    if (musicNotes) {
      show(musicNotes.group, action === 'jam' ? gain * pose.jamEnv : 0);
      if (action === 'jam') {
        set(musicNotes.group, { transform: 'translate(200 175) scale(.92)' });
        musicNotes.draw(phase);
      }
    }
    if (pose.boop) set(contact, { transform: `translate(200 ${lerp(189, 184, pose.boop)})` });
    if (sniffing) set(sniffMark, { transform: `translate(${lerp(345, 316, phase)} ${lerp(119, 133, phase)})` });
    for (const [name, tool] of Object.entries(tools)) {
      const active = name === action ? gain : 0;
      show(tool.group, active);
      if (!active) continue;
      const [x, y] = pose.right;
      set(tool.group, { transform: `translate(${lerp(248, x, gain)} ${lerp(359, y, gain)}) rotate(${rounded(13 * Math.sin(phase * 2 * Math.PI))}) scale(.83)` });
      tool.draw(phase);
    }
    set(upperPaws, { transform: rigTransform });
    leftPaw(pose.left, gain);
    rightPaw(pose.right, gain);
  };
}

export class IllustratedDogArt {
  #figure;
  #drawProps;
  #drawMouth;
  #mouth = still;
  #smile = 0;
  #sleep = 0;
  #bite = 0;

  constructor(mount) {
    this.svg = add(mount, 'svg', { class: 'cartoon-svg illustrated-dog-art', role: 'img', 'aria-label': 'Illustrated dog' });
    const prefix = `illustrated-dog-${++artCount}-`;
    const paint = part => `url(#${prefix}${part})`;
    const figure = makeDog(this.svg, prefix, paint);
    this.#figure = figure;
    this.#drawMouth = makeDogMouth(figure.snout, figure.smile);
    this.#drawProps = makeProps(this.svg, figure, prefix);
    this.headElement = figure.head;
    this.anchors = {
      mouth: add(figure.head, 'g', { 'data-anchor': 'mouth', 'aria-hidden': 'true', transform: 'translate(200 215)' }),
      plaster: add(figure.head, 'g', { 'data-anchor': 'plaster', transform: 'translate(249 99) rotate(19) scale(.66)' }),
      headwear: add(figure.head, 'g', { 'data-anchor': 'headwear', 'aria-hidden': 'true', transform: 'translate(0 -14)' }),
    };
    this.draw();
  }

  draw(pose = {}, { view = 'upper', speaking = false, scene, progress, activity, workFrom, reducedMotion = false, hidden = false } = {}) {
    const { shadow, speed, rig, tail, body, collar, tag, head, nearEar, farEar, blush, brows, nearEye, farEye, snout, blaze, groundMark } = this.#figure;
    const motion = workFrom ?? activity;
    const action = speaking || hidden || reducedMotion && motion?.action !== 'wait' ? 'none' : motion?.action ?? 'none';
    const gain = channel(motion?.intensity);
    const phase = channel(motion?.phase);
    const expression = dogActivity(action, phase, motion?.keepsake);
    const breath = channel(pose.breath, -1);
    const sleep = Math.max(channel(pose.tuck), action === 'sleep' ? gain : 0);
    const joy = channel(pose.joy) * (1 - sleep);
    const hello = greetingAt(scene === 'hello' ? progress : undefined, joy);
    const gaze = Math.max(channel(pose.glance), hello.gaze);
    const perk = Math.max(channel(pose.glance) * .79, hello.perk);
    const tip = Math.max(channel(pose.turn), hello.tip);
    const ear = channel(perk + expression.perk * gain) * (1 - sleep);
    const blink = Math.max(channel(pose.blink), sleep, expression.blink * gain);
    const boop = expression.boop * gain;
    const ground = expression.ground * gain;
    const chewing = expression.chew * gain;
    const low = Math.max(ground, .96 * chewing);
    const noseTwitch = expression.twitch * gain;
    const wag = (hello.wag + expression.playWag * gain) * (1 - sleep);
    const fluff = channel(pose.fluff);
    const smile = Math.max(joy, .61 * tip, expression.playJoy * gain) * (1 - sleep);
    const nod = expression.nod * gain;
    const rushCrouch = (expression.rushCrouch ?? 0) * gain;
    const rushX = (expression.rushX ?? 0) * gain;
    const rushY = (expression.rushY ?? 0) * gain;
    const rushTilt = (expression.rushTilt ?? 0) * gain;
    const rushCam = (expression.rushCamera ?? 0) * gain;
    const rigTransform = `translate(${rounded(rushX)} ${rounded(rushY)}) rotate(${rounded(rushTilt)} 201 364)`;
    const crouch = Math.max(sleep, .94 * low, .46 * rushCrouch);
    const bodyWidth = rounded(1 + .008 * breath + .008 * smile + .035 * fluff + .11 * crouch);
    const bodyHeight = rounded(1 + .012 * breath + .016 * smile + .041 * fluff - .29 * crouch);
    const headX = rounded(5 * tip + 10 * sleep + expression.groundX * gain);
    const headY = rounded(.9 * breath - 5.2 * tip + 111 * sleep + nod - 3.2 * fluff + 4 * boop + 123 * low + 4.1 * noseTwitch + (pose.personality?.nod ?? 0));
    const tilt = rounded(-2 + 11 * tip - 9 * sleep + expression.tilt * gain + (pose.personality?.tilt ?? 0));

    set(rig, { transform: rigTransform });
    set(shadow, { cx: 208 + rushX, rx: 152 + 12 * sleep + .58 * rushY, opacity: 1 + .009 * rushY });
    show(speed, (expression.rushTrail ?? 0) * gain);
    if (rushCam) set(speed, { transform: `translate(${rounded(.43 * rushX - 18 * phase)} ${rounded(.35 * rushY)})` });
    set(tail, { transform: `rotate(${rounded(1.2 * breath + 51 * wag + 37 * sleep)} 273 335)` });
    set(body, { transform: `translate(201 364) scale(${bodyWidth} ${bodyHeight}) translate(-201 -364)` });
    const collarTransform = `rotate(${rounded(.9 * breath + 3.2 * tip)} 202 238)`;
    set(collar, { transform: crouch ? `translate(0 ${rounded(79 * crouch)}) ${collarTransform}` : collarTransform, opacity: 1 - .78 * crouch });
    set(tag, { transform: `rotate(${rounded(1.8 * breath - 8 * tip + 4.3 * wag)} 203 261)` });
    const headScale = sleep || boop || low ? ` translate(201 215) scale(${rounded(1 - .065 * sleep + .125 * boop - .13 * low)} ${rounded(1 - .085 * sleep + .11 * boop - .2 * low)}) translate(-201 -215)` : '';
    set(head, { transform: `translate(${headX} ${headY}) rotate(${tilt} 201 215)${headScale}` });
    // Lengthen the existing blaze as the nose lowers, keeping it joined to the muzzle.
    set(blaze, { d: `M185 49 Q206 42 220 54 C206 70 206 84 207 96 C208 114 213 122 212 139
      C210 ${lerp(152, 169, low)} 219 ${lerp(164, 213, low)} 230 ${lerp(174, 233, low)}
      Q218 ${lerp(181, 240, low)} 196 ${lerp(182, 241, low)} Q177 ${lerp(180, 239, low)} 167 ${lerp(171, 230, low)}
      C177 ${lerp(155, 212, low)} 177 ${lerp(147, 168, low)} 180 132 Q185 112 183 97 C177 73 190 69 185 49 Z` });
    set(snout, { transform: `translate(200 ${rounded(189 + 40 * low)}) scale(${rounded(1 + .095 * boop + .105 * noseTwitch)} ${rounded(1 + .095 * boop - .34 * low - .031 * noseTwitch)}) translate(-200 -189)` });
    show(groundMark, ease(ground, .66, .97) * (.37 + .56 * noseTwitch));
    if (ground) {
      // Draw in nose coordinates so the wisps follow both scent points and pull inward on each inhale.
      set(groundMark, { d: `M${lerp(138, 152, noseTwitch)} ${lerp(219, 214, noseTwitch)}
        C${lerp(141, 156, noseTwitch)} 202 161 209 172 198 Q176 193 181 190
        M${lerp(261, 247, noseTwitch)} ${lerp(216, 212, noseTwitch)}
        C${lerp(258, 243, noseTwitch)} 201 239 207 229 196 Q224 193 220 189` });
    }
    const earLag = expression.groundX * gain * .18;
    set(nearEar, { transform: `rotate(${rounded(1.4 * breath + 4 * tip + 3 * sleep + earLag)} 122 90)` });
    set(farEar, { transform: `translate(${rounded(3.2 * ear)} 0) rotate(${rounded(-1.3 * breath - 21 * ear + 3.8 * wag - earLag)} 269 90)` });
    set(brows, { d: `M138 ${rounded(117 - 3 * gaze)} Q151 ${rounded(108 - 4 * gaze)} 165 117 M231 117 Q246 ${rounded(108 - 6 * ear)} 258 ${rounded(117 - 3 * ear)}` });
    set(blush, { opacity: .19 + .08 * smile });
    const irisX = 5.2 * gaze + expression.gazeX * gain;
    const irisY = -1.2 * gaze + expression.gazeY * gain;
    drawEye(nearEye, 1 - blink, tip, irisX, irisY, false);
    drawEye(farEye, 1 - blink, tip, irisX, irisY, true);

    this.#sleep = sleep;
    this.#smile = smile;
    this.#bite = expression.bite * gain;
    const chewMouth = sleep < .92 && expression.chomp * gain > .05
      ? { open: expression.chomp * gain * .8, wide: expression.chomp * gain * .25, round: expression.chomp * gain * .35 }
      : (sleep >= .92 ? still : this.#mouth);
    this.#drawMouth(chewMouth, smile, this.#bite);
    this.#drawProps(action, phase, gain, expression, rigTransform);

    const close = view === 'head';
    const device = ['game', 'typing', 'sip', 'chew', 'snack', 'bag', 'lift', 'jam'].includes(action) ? gain : 0;
    const room = action === 'game' ? 119 * gain : action === 'bag' ? 62 * gain : action === 'lift' ? 48 * gain : action === 'thinking' ? 28 * gain : 0;
    const narrow = close ? (1 - Math.max(device, sleep, ground, rushCam)) : 0;
    const extraTop = (this.anchors.headwear.childElementCount ? 76 : 0) + (action === 'lift' ? 28 * gain : 0) + 52 * rushCam;
    const box = [lerp(30, 43, narrow) - (42 + Math.max(0, -rushX) * .68) * rushCam, 25 - extraTop,
      lerp(380, 330, narrow) + room + (112 + .9 * Math.max(0, rushX)) * rushCam,
      lerp(384, 276, narrow) + extraTop];
    const visibleScene = gain >= .76 && action === 'game' ? action : 'none';
    set(this.svg, { viewBox: box.map(rounded).join(' '), role: this.anchors.plaster.childElementCount ? 'group' : 'img',
      'data-idle-scene': visibleScene, 'data-attention-pose': !speaking && !hidden && channel(activity?.intensity) && (activity.action === 'tap' || activity.action === 'wait') ? activity.action : 'none',
      'data-sniff-pose': ground > .65 ? 'ground' : 'none' });
    return visibleScene;
  }

  setMouth(viseme) {
    const open = channel(viseme?.open);
    this.#mouth = open ? { open, round: channel(viseme?.round), wide: channel(viseme?.wide) } : still;
    this.#drawMouth(this.#sleep >= .92 ? still : this.#mouth, this.#smile, this.#bite);
  }

  destroy() {
    this.svg.remove();
  }
}
