// A cartoon rabbit drawn for this app: original artwork in plain SVG, with no outside files. The moving
// parts it shares with the other animals are in cartoon.mjs.
import { CartoonBase } from "./cartoon.mjs";

const LINE = "#4a4038", PINK = "#f4aebf", CREAM = "#fffaf3";
const INK = `stroke="${LINE}" stroke-width="4" stroke-linejoin="round"`;
const EAR = (fur) => `<path d="M156 114 C 130 86 104 46 104 20 Q 106 4 122 8 C 150 20 178 62 186 102 Z" fill="url(#${fur})" ${INK}/>
  <path d="M158 100 C 138 78 120 48 118 26 C 140 36 162 68 172 96 Z" fill="${PINK}"/>`;
const LEG = (fur) => `<rect x="148" y="290" width="34" height="116" rx="17" fill="url(#${fur})" ${INK}/>
  <ellipse cx="165" cy="408" rx="22" ry="13" fill="${CREAM}" ${INK}/>
  <path d="M159 402 L159 414 M171 402 L171 414" stroke="${LINE}" stroke-width="2.5" stroke-linecap="round"/>`;
const EYE = (side, x) => `<g data-part="eye${side}"><ellipse cx="${x}" cy="176" rx="19" ry="22" fill="#3b2418" stroke="${LINE}" stroke-width="3"/>
      <g data-part="pupil${side}"><circle cx="${x}" cy="178" r="11" fill="#140a06"/>
        <circle cx="${x - 6}" cy="168" r="6" fill="#fff"/><circle cx="${x + 6}" cy="186" r="2.5" fill="#fff" opacity="0.8"/></g></g>`;

function art({ fur, mouth }) {
  return `<defs>
  <radialGradient id="${fur}" cx="50%" cy="35%" r="75%"><stop offset="0" stop-color="#f4efe8"/><stop offset="1" stop-color="#c9bcaa"/></radialGradient>
  <clipPath id="${mouth}"><path data-part="mouthClip"/></clipPath>
</defs>
<ellipse cx="200" cy="426" rx="146" ry="12" fill="#000" opacity="0.25"/>
<g data-part="root">
  <g data-part="tail">
    <circle cx="330" cy="378" r="22" fill="${CREAM}" ${INK}/>
    <path d="M318 372 Q 326 364 338 368" fill="none" stroke="#d9cfc2" stroke-width="3" stroke-linecap="round"/>
  </g>
  <g data-part="body">
    <path d="M152 262 C 118 300 106 366 112 422 L 288 422 C 294 366 282 300 248 262 Z" fill="url(#${fur})" ${INK}/>
    <ellipse cx="200" cy="350" rx="44" ry="60" fill="${CREAM}"/>
    <ellipse cx="120" cy="404" rx="44" ry="24" fill="url(#${fur})" ${INK}/>
    <ellipse cx="280" cy="404" rx="44" ry="24" fill="url(#${fur})" ${INK}/>
  </g>
  <g>
    <path d="M200 294 L 174 280 L 174 308 Z M200 294 L 226 280 L 226 308 Z" fill="#5aa0e6" stroke="${LINE}" stroke-width="3" stroke-linejoin="round"/>
    <circle cx="200" cy="294" r="7" fill="#3f86d0" stroke="${LINE}" stroke-width="3"/>
  </g>
  <g data-part="head">
    <g data-part="earL">${EAR(fur)}</g>
    <g transform="translate(400 0) scale(-1 1)"><g data-part="earR">${EAR(fur)}</g></g>
    <ellipse cx="200" cy="184" rx="108" ry="94" fill="url(#${fur})" ${INK}/>
    <ellipse cx="138" cy="220" rx="14" ry="8" fill="#f29cb0" opacity="0.5"/>
    <ellipse cx="262" cy="220" rx="14" ry="8" fill="#f29cb0" opacity="0.5"/>
    <ellipse data-part="muzzle" cx="200" cy="228" rx="44" ry="28" fill="${CREAM}"/>
    <path data-part="browL" d="M144 144 Q 158 136 172 142" fill="none" stroke="#8c7d6c" stroke-width="5" stroke-linecap="round"/>
    <path data-part="browR" d="M228 142 Q 242 136 256 144" fill="none" stroke="#8c7d6c" stroke-width="5" stroke-linecap="round"/>
    ${EYE("L", 158)}
    ${EYE("R", 242)}
    <path data-part="mouth" fill="#4a1a24" stroke="${LINE}" stroke-width="3" stroke-linejoin="round"/>
    <g clip-path="url(#${mouth})"><ellipse data-part="tongue" cx="200" fill="#ec7a8a"/></g>
    <path d="M193 228 L193 239 Q 193 241 195 241 L 197.5 241 Q 199.5 241 199.5 239 L 199.5 226 Z M200.5 226 L200.5 239 Q 200.5 241 202.5 241 L 205 241 Q 207 241 207 239 L 207 228 Z" fill="#fff" stroke="${LINE}" stroke-width="2" stroke-linejoin="round"/>
    <path data-part="lips" fill="none" stroke="${LINE}" stroke-width="3" stroke-linecap="round"/>
    <path d="M190 206 Q 200 200 210 206 Q 208 213 200 217 Q 192 213 190 206 Z" fill="#ef97ab" stroke="${LINE}" stroke-width="2.5" stroke-linejoin="round"/>
    <ellipse cx="196" cy="206" rx="3" ry="1.6" fill="#fff" opacity="0.6"/>
    <path d="M158 226 L104 216 M158 234 L100 238 M242 226 L296 216 M242 234 L300 238" fill="none" stroke="${LINE}" stroke-width="2.5" stroke-linecap="round" opacity="0.6"/>
  </g>
  <g data-part="legL">${LEG(fur)}</g>
  <g transform="translate(400 0) scale(-1 1)"><g data-part="legR">${LEG(fur)}</g></g>
</g>`;
}

const LOOK = Object.freeze({
  name: "rabbit",
  label: "Cartoon rabbit",
  ink: LINE,
  paw: CREAM,
  art,
  // The part of the drawing each view shows: x, y, width, height. Both views reach up for the long ears.
  views: { head: [40, -6, 320, 304], upper: [-10, -6, 420, 446] },
  pivots: { tail: "300 404", head: "200 270", ear: "172 104", browL: "158 140", browR: "242 140", leg: "165 300" },
  // Where a holiday hat's brim sits: the middle of the top of the head.
  crown: { x: 200, y: 102 },
  // Where a battle plaster sits on the head (see setMarks).
  marks: { plaster: { x: 260, y: 122, r: 0, s: 0.85 } },
  eyeY: 176,
  // A quick little twitch of the puff tail.
  tail: { amp: 0.8, hz: 1.6 },
  mouth: { y: 224, nose: 217, halfWidth: 20, depth: 28 },
  muzzle: { cy: 228, ry: 28, grow: 8, drop: 4 },
});

export class CartoonAvatar extends CartoonBase {
  constructor(node, opt = {}) {
    super(node, opt, LOOK);
  }
}
