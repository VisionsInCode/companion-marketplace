// A cartoon tiger drawn for this app: original artwork in plain SVG, with no outside files. The moving
// parts it shares with the other animals are in cartoon.mjs.
import { CartoonBase } from "./cartoon.mjs";

const LINE = "#2b1a10", WHITE = "#fff4e6", STRIPE = "#22150c";
const INK = `stroke="${LINE}" stroke-width="4" stroke-linejoin="round"`;
const TAIL = "M262 410 C 330 416 362 376 352 330 C 346 304 352 284 366 272";
const EAR = (fur) => `<path d="M120 128 C 104 94 114 64 140 60 C 164 58 180 80 176 104 Z" fill="url(#${fur})" ${INK}/>
  <path d="M130 112 C 122 90 128 74 142 72 C 156 72 166 86 162 102 Z" fill="${WHITE}"/>`;
const LEG = (fur) => `<rect x="146" y="286" width="38" height="122" rx="19" fill="url(#${fur})" ${INK}/>
  <path d="M148 318 Q 160 322 170 316 M148 344 Q 158 348 168 342 M148 370 Q 158 374 168 368" fill="none" stroke="${STRIPE}" stroke-width="5" stroke-linecap="round"/>
  <ellipse cx="165" cy="410" rx="26" ry="15" fill="${WHITE}" ${INK}/>
  <path d="M157 404 L157 418 M173 404 L173 418" stroke="${LINE}" stroke-width="3" stroke-linecap="round"/>`;
const EYE = (side, x) => `<g data-part="eye${side}"><ellipse cx="${x}" cy="168" rx="19" ry="20" fill="#d8e86a" stroke="${LINE}" stroke-width="3"/>
      <g data-part="pupil${side}"><ellipse cx="${x}" cy="170" rx="6" ry="13" fill="#140c06"/>
        <circle cx="${x - 6}" cy="162" r="4" fill="#fff"/></g></g>`;

function art({ fur, mouth }) {
  return `<defs>
  <radialGradient id="${fur}" cx="50%" cy="35%" r="75%"><stop offset="0" stop-color="#f8a952"/><stop offset="1" stop-color="#d86c1c"/></radialGradient>
  <clipPath id="${mouth}"><path data-part="mouthClip"/></clipPath>
</defs>
<ellipse cx="200" cy="426" rx="156" ry="12" fill="#000" opacity="0.25"/>
<g data-part="root">
  <g data-part="tail">
    <path d="${TAIL}" fill="none" stroke="${LINE}" stroke-width="20" stroke-linecap="round"/>
    <path d="${TAIL}" fill="none" stroke="#e98a32" stroke-width="12" stroke-linecap="round"/>
    <path d="${TAIL}" fill="none" stroke="${STRIPE}" stroke-width="12" stroke-dasharray="7 18"/>
    <circle cx="366" cy="272" r="9" fill="${STRIPE}"/>
  </g>
  <g data-part="body">
    <path d="M146 258 C 106 296 94 366 102 422 L 298 422 C 306 366 294 296 254 258 Z" fill="url(#${fur})" ${INK}/>
    <ellipse cx="200" cy="350" rx="46" ry="60" fill="${WHITE}"/>
    <path d="M118 316 Q 138 322 148 312 M108 352 Q 132 358 146 346 M282 316 Q 262 322 252 312 M292 352 Q 268 358 254 346" fill="none" stroke="${STRIPE}" stroke-width="6" stroke-linecap="round"/>
    <ellipse cx="116" cy="404" rx="46" ry="26" fill="url(#${fur})" ${INK}/>
    <ellipse cx="284" cy="404" rx="46" ry="26" fill="url(#${fur})" ${INK}/>
  </g>
  <g data-part="head">
    <g data-part="earL">${EAR(fur)}</g>
    <g transform="translate(400 0) scale(-1 1)"><g data-part="earR">${EAR(fur)}</g></g>
    <ellipse cx="200" cy="176" rx="116" ry="100" fill="url(#${fur})" ${INK}/>
    <path d="M86 196 C 96 242 136 268 170 262 L 160 236 Z M314 196 C 304 242 264 268 230 262 L 240 236 Z" fill="${WHITE}"/>
    <path d="M200 84 L 192 104 L 200 118 L 208 104 Z" fill="${STRIPE}"/>
    <path d="M172 90 Q 178 102 172 114 M228 90 Q 222 102 228 114" fill="none" stroke="${STRIPE}" stroke-width="6" stroke-linecap="round"/>
    <path d="M86 150 Q 106 156 118 150 M88 176 Q 110 182 124 174 M314 150 Q 294 156 282 150 M312 176 Q 290 182 276 174" fill="none" stroke="${STRIPE}" stroke-width="6" stroke-linecap="round"/>
    <ellipse cx="146" cy="138" rx="18" ry="9" fill="${WHITE}"/>
    <ellipse cx="254" cy="138" rx="18" ry="9" fill="${WHITE}"/>
    <ellipse data-part="muzzle" cx="200" cy="226" rx="50" ry="34" fill="${WHITE}"/>
    <path data-part="browL" d="M138 132 Q 156 122 174 130" fill="none" stroke="${STRIPE}" stroke-width="6" stroke-linecap="round"/>
    <path data-part="browR" d="M226 130 Q 244 122 262 132" fill="none" stroke="${STRIPE}" stroke-width="6" stroke-linecap="round"/>
    ${EYE("L", 158)}
    ${EYE("R", 242)}
    <path data-part="mouth" fill="#5b1d22" stroke="${LINE}" stroke-width="3" stroke-linejoin="round"/>
    <g clip-path="url(#${mouth})"><ellipse data-part="tongue" cx="200" fill="#ec7a8a"/></g>
    <path data-part="lips" fill="none" stroke="${LINE}" stroke-width="3.5" stroke-linecap="round"/>
    <path d="M184 204 Q 200 196 216 204 Q 212 214 200 220 Q 188 214 184 204 Z" fill="#e98a96" stroke="${LINE}" stroke-width="2.5" stroke-linejoin="round"/>
    <ellipse cx="195" cy="204" rx="4" ry="2" fill="#fff" opacity="0.6"/>
    <g fill="${LINE}" opacity="0.55"><circle cx="170" cy="230" r="2.2"/><circle cx="166" cy="240" r="2.2"/><circle cx="176" cy="240" r="2.2"/><circle cx="230" cy="230" r="2.2"/><circle cx="234" cy="240" r="2.2"/><circle cx="224" cy="240" r="2.2"/></g>
  </g>
  <g data-part="legL">${LEG(fur)}</g>
  <g transform="translate(400 0) scale(-1 1)"><g data-part="legR">${LEG(fur)}</g></g>
</g>`;
}

const LOOK = Object.freeze({
  name: "tiger",
  label: "Cartoon tiger",
  ink: LINE,
  paw: WHITE,
  art,
  // The part of the drawing each view shows: x, y, width, height.
  views: { head: [40, 30, 320, 282], upper: [-10, 20, 420, 420] },
  pivots: { tail: "262 410", head: "200 268", ear: "150 104", browL: "156 128", browR: "244 128", leg: "165 300" },
  // Where a holiday hat's brim sits: the middle of the top of the head.
  crown: { x: 200, y: 90 },
  // Where a battle plaster sits on the head (see setMarks).
  marks: { plaster: { x: 260, y: 122, r: 0, s: 0.85 } },
  eyeY: 168,
  tail: { amp: 0.8, hz: 0.6 },
  mouth: { y: 230, nose: 220, halfWidth: 24, depth: 30 },
  muzzle: { cy: 226, ry: 34, grow: 8, drop: 4 },
});

export class CartoonAvatar extends CartoonBase {
  constructor(node, opt = {}) {
    super(node, opt, LOOK);
  }
}
