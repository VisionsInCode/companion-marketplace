// A cartoon lion drawn for this app: original artwork in plain SVG, with no outside files. The mane is
// part of the head, so it tilts with it. The moving parts it shares with the other animals are in
// cartoon.mjs.
import { CartoonBase } from "./cartoon.mjs";

const LINE = "#4a2a12", CREAM = "#fbe7c0", MANE = "#b9601f", MANE_DARK = "#8f4314";
const INK = `stroke="${LINE}" stroke-width="4" stroke-linejoin="round"`;
const TAIL = "M248 412 C 316 420 356 384 352 336 C 350 312 356 294 366 284";
// Scallops round the edge with an outline, then one fill over their inner edges.
const MANE_RING = Array.from({ length: 16 }, (_, i) => {
  const a = (i / 16) * 2 * Math.PI;
  return `<circle cx="${(200 + 124 * Math.cos(a)).toFixed(1)}" cy="${(178 + 108 * Math.sin(a)).toFixed(1)}" r="32" fill="${MANE}" ${INK}/>`;
}).join("");
const EAR = (fur) => `<path d="M128 124 C 110 92 122 62 146 62 C 170 62 184 84 176 104 Z" fill="url(#${fur})" ${INK}/>
  <path d="M136 108 C 128 88 136 74 148 74 C 160 74 168 86 164 100 Z" fill="#e3a27a"/>`;
const LEG = (fur) => `<rect x="146" y="286" width="38" height="122" rx="19" fill="url(#${fur})" ${INK}/>
  <ellipse cx="165" cy="410" rx="26" ry="15" fill="${CREAM}" ${INK}/>
  <path d="M157 404 L157 418 M173 404 L173 418" stroke="${LINE}" stroke-width="3" stroke-linecap="round"/>`;
const EYE = (side, x) => `<g data-part="eye${side}"><ellipse cx="${x}" cy="170" rx="19" ry="21" fill="#fff" stroke="${LINE}" stroke-width="3"/>
      <g data-part="pupil${side}"><circle cx="${x}" cy="172" r="12" fill="#c98a1e"/><circle cx="${x}" cy="172" r="6.5" fill="#1a0f08"/>
        <circle cx="${x - 5}" cy="166" r="4" fill="#fff"/></g></g>`;

function art({ fur, mouth }) {
  return `<defs>
  <radialGradient id="${fur}" cx="50%" cy="35%" r="75%"><stop offset="0" stop-color="#f4c873"/><stop offset="1" stop-color="#d4953a"/></radialGradient>
  <clipPath id="${mouth}"><path data-part="mouthClip"/></clipPath>
</defs>
<ellipse cx="200" cy="426" rx="156" ry="12" fill="#000" opacity="0.25"/>
<g data-part="root">
  <g data-part="tail">
    <path d="${TAIL}" fill="none" stroke="${LINE}" stroke-width="20" stroke-linecap="round"/>
    <path d="${TAIL}" fill="none" stroke="#dca04a" stroke-width="12" stroke-linecap="round"/>
    <path d="M366 286 C 350 272 354 250 372 252 C 386 240 402 260 390 272 C 398 288 380 298 366 286 Z" fill="${MANE_DARK}" ${INK}/>
  </g>
  <g data-part="body">
    <path d="M146 258 C 106 296 94 366 102 422 L 298 422 C 306 366 294 296 254 258 Z" fill="url(#${fur})" ${INK}/>
    <ellipse cx="200" cy="350" rx="46" ry="60" fill="${CREAM}"/>
    <ellipse cx="116" cy="404" rx="46" ry="26" fill="url(#${fur})" ${INK}/>
    <ellipse cx="284" cy="404" rx="46" ry="26" fill="url(#${fur})" ${INK}/>
  </g>
  <g data-part="head">
    ${MANE_RING}
    <ellipse cx="200" cy="178" rx="128" ry="112" fill="${MANE}"/>
    <path d="M110 120 Q 96 178 116 236 M290 120 Q 304 178 284 236 M150 62 Q 132 86 128 108 M250 62 Q 268 86 272 108 M134 268 Q 160 292 186 300 M266 268 Q 240 292 214 300" fill="none" stroke="${MANE_DARK}" stroke-width="5" stroke-linecap="round"/>
    <g data-part="earL">${EAR(fur)}</g>
    <g transform="translate(400 0) scale(-1 1)"><g data-part="earR">${EAR(fur)}</g></g>
    <ellipse cx="200" cy="182" rx="104" ry="94" fill="url(#${fur})" ${INK}/>
    <ellipse cx="138" cy="222" rx="14" ry="8" fill="#e98a6a" opacity="0.45"/>
    <ellipse cx="262" cy="222" rx="14" ry="8" fill="#e98a6a" opacity="0.45"/>
    <ellipse data-part="muzzle" cx="200" cy="230" rx="54" ry="36" fill="${CREAM}"/>
    <path data-part="browL" d="M136 136 Q 156 124 176 134" fill="none" stroke="${MANE_DARK}" stroke-width="7" stroke-linecap="round"/>
    <path data-part="browR" d="M224 134 Q 244 124 264 136" fill="none" stroke="${MANE_DARK}" stroke-width="7" stroke-linecap="round"/>
    ${EYE("L", 158)}
    ${EYE("R", 242)}
    <path data-part="mouth" fill="#5b1d22" stroke="${LINE}" stroke-width="3" stroke-linejoin="round"/>
    <g clip-path="url(#${mouth})"><ellipse data-part="tongue" cx="200" fill="#ec7a8a"/></g>
    <path data-part="lips" fill="none" stroke="${LINE}" stroke-width="3.5" stroke-linecap="round"/>
    <path d="M182 206 Q 200 198 218 206 Q 214 218 200 224 Q 186 218 182 206 Z" fill="#7a3f22" stroke="${LINE}" stroke-width="2.5" stroke-linejoin="round"/>
    <ellipse cx="194" cy="206" rx="5" ry="2.5" fill="#fff" opacity="0.5"/>
    <g fill="#b98a5a"><circle cx="168" cy="230" r="2.2"/><circle cx="164" cy="240" r="2.2"/><circle cx="174" cy="240" r="2.2"/><circle cx="232" cy="230" r="2.2"/><circle cx="236" cy="240" r="2.2"/><circle cx="226" cy="240" r="2.2"/></g>
  </g>
  <g data-part="legL">${LEG(fur)}</g>
  <g transform="translate(400 0) scale(-1 1)"><g data-part="legR">${LEG(fur)}</g></g>
</g>`;
}

const LOOK = Object.freeze({
  name: "lion",
  label: "Cartoon lion",
  ink: LINE,
  paw: CREAM,
  art,
  // The part of the drawing each view shows: x, y, width, height. The face view is wider for the mane.
  views: { head: [36, 24, 328, 300], upper: [-10, 20, 420, 420] },
  pivots: { tail: "250 410", head: "200 272", ear: "152 104", browL: "156 130", browR: "244 130", leg: "165 300" },
  // Where a holiday hat's brim sits: the middle of the top of the head.
  crown: { x: 200, y: 82 },
  // Where a battle plaster sits on the head (see setMarks).
  marks: { plaster: { x: 260, y: 122, r: 0, s: 0.85 } },
  eyeY: 170,
  tail: { amp: 0.7, hz: 0.7 },
  mouth: { y: 232, nose: 223, halfWidth: 24, depth: 32 },
  muzzle: { cy: 230, ry: 36, grow: 8, drop: 4 },
});

export class CartoonAvatar extends CartoonBase {
  constructor(node, opt = {}) {
    super(node, opt, LOOK);
  }
}
