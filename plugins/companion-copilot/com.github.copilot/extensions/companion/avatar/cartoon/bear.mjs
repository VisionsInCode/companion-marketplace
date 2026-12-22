// A cartoon bear drawn for this app: original artwork in plain SVG, with no outside files. The moving
// parts it shares with the other animals are in cartoon.mjs.
import { CartoonBase } from "./cartoon.mjs";

const LINE = "#33200f", CREAM = "#ecd3ad", SCARF = "#3f8f5a";
const INK = `stroke="${LINE}" stroke-width="4" stroke-linejoin="round"`;
const SCARF_PATH = "M138 276 Q 200 314 262 276";
const EAR = (fur) => `<circle cx="116" cy="96" r="36" fill="url(#${fur})" ${INK}/>
  <circle cx="118" cy="98" r="20" fill="#d6ad80"/>`;
const LEG = (fur) => `<rect x="144" y="286" width="42" height="122" rx="21" fill="url(#${fur})" ${INK}/>
  <ellipse cx="165" cy="410" rx="27" ry="15" fill="${CREAM}" ${INK}/>
  <ellipse cx="165" cy="412" rx="9" ry="6" fill="#b88c62"/>
  <g fill="#b88c62"><circle cx="151" cy="403" r="3.5"/><circle cx="160" cy="400" r="3.5"/><circle cx="170" cy="400" r="3.5"/><circle cx="179" cy="403" r="3.5"/></g>`;
const EYE = (side, x) => `<g data-part="eye${side}"><ellipse cx="${x}" cy="164" rx="15" ry="17" fill="#fff" stroke="${LINE}" stroke-width="3"/>
      <g data-part="pupil${side}"><circle cx="${x}" cy="166" r="10" fill="#1e140c"/><circle cx="${x - 4}" cy="161" r="3.5" fill="#fff"/></g></g>`;

function art({ fur, mouth }) {
  return `<defs>
  <radialGradient id="${fur}" cx="50%" cy="35%" r="75%"><stop offset="0" stop-color="#ad7a4e"/><stop offset="1" stop-color="#734729"/></radialGradient>
  <clipPath id="${mouth}"><path data-part="mouthClip"/></clipPath>
</defs>
<ellipse cx="200" cy="426" rx="160" ry="12" fill="#000" opacity="0.25"/>
<g data-part="root">
  <g data-part="tail"><circle cx="322" cy="382" r="17" fill="url(#${fur})" ${INK}/></g>
  <g data-part="body">
    <path d="M146 258 C 104 296 90 366 98 422 L 302 422 C 310 366 296 296 254 258 Z" fill="url(#${fur})" ${INK}/>
    <ellipse cx="200" cy="346" rx="52" ry="64" fill="${CREAM}"/>
    <ellipse cx="112" cy="404" rx="48" ry="26" fill="url(#${fur})" ${INK}/>
    <ellipse cx="288" cy="404" rx="48" ry="26" fill="url(#${fur})" ${INK}/>
  </g>
  <g>
    <path d="${SCARF_PATH}" fill="none" stroke="${LINE}" stroke-width="24" stroke-linecap="round"/>
    <path d="${SCARF_PATH}" fill="none" stroke="${SCARF}" stroke-width="16" stroke-linecap="round"/>
    <path d="${SCARF_PATH}" fill="none" stroke="#e8c14a" stroke-width="16" stroke-dasharray="6 16"/>
  </g>
  <g data-part="head">
    <g data-part="earL">${EAR(fur)}</g>
    <g transform="translate(400 0) scale(-1 1)"><g data-part="earR">${EAR(fur)}</g></g>
    <ellipse cx="200" cy="178" rx="118" ry="100" fill="url(#${fur})" ${INK}/>
    <ellipse cx="134" cy="214" rx="15" ry="9" fill="#e9897a" opacity="0.45"/>
    <ellipse cx="266" cy="214" rx="15" ry="9" fill="#e9897a" opacity="0.45"/>
    <ellipse data-part="muzzle" cx="200" cy="226" rx="58" ry="42" fill="${CREAM}" stroke="${LINE}" stroke-width="3"/>
    <path data-part="browL" d="M140 134 Q 156 124 172 132" fill="none" stroke="#4a2c16" stroke-width="7" stroke-linecap="round"/>
    <path data-part="browR" d="M228 132 Q 244 124 260 134" fill="none" stroke="#4a2c16" stroke-width="7" stroke-linecap="round"/>
    ${EYE("L", 158)}
    ${EYE("R", 242)}
    <path data-part="mouth" fill="#5b1d22" stroke="${LINE}" stroke-width="3" stroke-linejoin="round"/>
    <g clip-path="url(#${mouth})"><ellipse data-part="tongue" cx="200" fill="#ec7a8a"/></g>
    <path data-part="lips" fill="none" stroke="${LINE}" stroke-width="4" stroke-linecap="round"/>
    <path d="M178 200 Q 200 188 222 200 Q 224 212 200 220 Q 176 212 178 200 Z" fill="#1e140c"/>
    <ellipse cx="192" cy="199" rx="7" ry="3.5" fill="#fff" opacity="0.55"/>
  </g>
  <g data-part="legL">${LEG(fur)}</g>
  <g transform="translate(400 0) scale(-1 1)"><g data-part="legR">${LEG(fur)}</g></g>
</g>`;
}

const LOOK = Object.freeze({
  name: "bear",
  label: "Cartoon bear",
  ink: LINE,
  paw: CREAM,
  art,
  // The part of the drawing each view shows: x, y, width, height.
  views: { head: [40, 36, 320, 280], upper: [-10, 20, 420, 420] },
  pivots: { tail: "296 404", head: "200 268", ear: "136 118", browL: "156 128", browR: "244 128", leg: "165 300" },
  // Where a holiday hat's brim sits: the middle of the top of the head.
  crown: { x: 200, y: 92 },
  // Where a battle plaster sits on the head (see setMarks).
  marks: { plaster: { x: 260, y: 122, r: 0, s: 0.85 } },
  eyeY: 164,
  // A short tail: a small wiggle.
  tail: { amp: 0.5, hz: 1 },
  mouth: { y: 232, nose: 219, halfWidth: 26, depth: 32 },
  muzzle: { cy: 226, ry: 42, grow: 8, drop: 4 },
});

export class CartoonAvatar extends CartoonBase {
  constructor(node, opt = {}) {
    super(node, opt, LOOK);
  }
}
