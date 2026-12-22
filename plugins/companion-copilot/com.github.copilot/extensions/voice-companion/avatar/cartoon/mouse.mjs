// A cartoon mouse drawn for this app: original artwork in plain SVG, with no outside files. The moving
// parts it shares with the other animals are in cartoon.mjs.
import { CartoonBase } from "./cartoon.mjs";

const LINE = "#2b2f3a", BELLY = "#f3eee8", PINK = "#f6a9b9";
const INK = `stroke="${LINE}" stroke-width="4" stroke-linejoin="round"`;
const TAIL = "M262 410 C 330 420 372 392 366 350 C 360 312 330 304 330 280 C 330 262 348 252 364 258";
// Big round ears, pink inside.
const EAR = (fur) => `<circle cx="98" cy="104" r="54" fill="url(#${fur})" ${INK}/>
  <circle cx="102" cy="108" r="34" fill="${PINK}"/>
  <path d="M84 96 Q 92 86 104 86" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity="0.6"/>`;
const LEG = (fur) => `<rect x="150" y="292" width="32" height="116" rx="16" fill="url(#${fur})" ${INK}/>
  <ellipse cx="166" cy="410" rx="22" ry="12" fill="${PINK}" ${INK}/>
  <path d="M160 404 L160 415 M172 404 L172 415" stroke="${LINE}" stroke-width="2.5" stroke-linecap="round"/>`;
const EYE = (side, x) => `<g data-part="eye${side}"><ellipse cx="${x}" cy="172" rx="16" ry="19" fill="#fff" stroke="${LINE}" stroke-width="3"/>
      <g data-part="pupil${side}"><ellipse cx="${x}" cy="175" rx="11" ry="13" fill="#1b1d22"/>
        <circle cx="${x - 4}" cy="168" r="4" fill="#fff"/><circle cx="${x + 4}" cy="181" r="1.8" fill="#fff" opacity="0.8"/></g></g>`;

function art({ fur, mouth }) {
  return `<defs>
  <radialGradient id="${fur}" cx="50%" cy="35%" r="75%"><stop offset="0" stop-color="#c8c4c0"/><stop offset="1" stop-color="#8f8a86"/></radialGradient>
  <clipPath id="${mouth}"><path data-part="mouthClip"/></clipPath>
</defs>
<ellipse cx="200" cy="426" rx="146" ry="12" fill="#000" opacity="0.25"/>
<g data-part="root">
  <g data-part="tail">
    <path d="${TAIL}" fill="none" stroke="${LINE}" stroke-width="12" stroke-linecap="round"/>
    <path d="${TAIL}" fill="none" stroke="${PINK}" stroke-width="6" stroke-linecap="round"/>
  </g>
  <g data-part="body">
    <path d="M154 266 C 120 302 108 366 114 422 L 286 422 C 292 366 280 302 246 266 Z" fill="url(#${fur})" ${INK}/>
    <ellipse cx="200" cy="350" rx="46" ry="60" fill="${BELLY}"/>
    <ellipse cx="122" cy="406" rx="40" ry="22" fill="url(#${fur})" ${INK}/>
    <ellipse cx="278" cy="406" rx="40" ry="22" fill="url(#${fur})" ${INK}/>
  </g>
  <g>
    <path d="M160 286 Q 200 304 240 286" fill="none" stroke="#e0533d" stroke-width="10" stroke-linecap="round"/>
    <path d="M200 296 L 188 314 L 200 310 L 212 314 Z" fill="#e0533d" stroke="${LINE}" stroke-width="2.5" stroke-linejoin="round"/>
  </g>
  <g data-part="head">
    <g data-part="earL">${EAR(fur)}</g>
    <g transform="translate(400 0) scale(-1 1)"><g data-part="earR">${EAR(fur)}</g></g>
    <ellipse cx="200" cy="186" rx="104" ry="90" fill="url(#${fur})" ${INK}/>
    <ellipse cx="140" cy="224" rx="13" ry="8" fill="#f29cb0" opacity="0.55"/>
    <ellipse cx="260" cy="224" rx="13" ry="8" fill="#f29cb0" opacity="0.55"/>
    <ellipse data-part="muzzle" cx="200" cy="230" rx="44" ry="30" fill="${BELLY}"/>
    <path data-part="browL" d="M144 140 Q 158 132 172 138" fill="none" stroke="#6d6863" stroke-width="5" stroke-linecap="round"/>
    <path data-part="browR" d="M228 138 Q 242 132 256 140" fill="none" stroke="#6d6863" stroke-width="5" stroke-linecap="round"/>
    ${EYE("L", 160)}
    ${EYE("R", 240)}
    <path data-part="mouth" fill="#4a1a24" stroke="${LINE}" stroke-width="3" stroke-linejoin="round"/>
    <g clip-path="url(#${mouth})"><ellipse data-part="tongue" cx="200" fill="#ec7a8a"/></g>
    <path data-part="lips" fill="none" stroke="${LINE}" stroke-width="3.5" stroke-linecap="round"/>
    <ellipse cx="200" cy="212" rx="12" ry="9" fill="#ef8aa0" stroke="${LINE}" stroke-width="2.5"/>
    <ellipse cx="196" cy="209" rx="4" ry="2.5" fill="#fff" opacity="0.6"/>
    <path d="M158 226 L 104 214 M158 234 L 100 236 M160 242 L 106 258 M242 226 L 296 214 M242 234 L 300 236 M240 242 L 294 258" fill="none" stroke="${LINE}" stroke-width="2.5" stroke-linecap="round" opacity="0.7"/>
  </g>
  <g data-part="legL">${LEG(fur)}</g>
  <g transform="translate(400 0) scale(-1 1)"><g data-part="legR">${LEG(fur)}</g></g>
</g>`;
}

const LOOK = Object.freeze({
  name: "mouse",
  label: "Cartoon mouse",
  ink: LINE,
  paw: PINK,
  art,
  // The part of the drawing each view shows: x, y, width, height. The face view leaves room for the big ears.
  views: { head: [34, 40, 332, 282], upper: [-10, 20, 420, 420] },
  pivots: { tail: "262 410", head: "200 272", ear: "132 140", browL: "158 136", browR: "242 136", leg: "166 304" },
  // Where a holiday hat's brim sits: the middle of the top of the head.
  crown: { x: 200, y: 106 },
  // Where a battle plaster sits on the head (see setMarks).
  marks: { plaster: { x: 260, y: 122, r: 0, s: 0.85 } },
  eyeY: 172,
  // A long thin tail that sways slowly.
  tail: { amp: 0.7, hz: 0.7 },
  mouth: { y: 232, nose: 221, halfWidth: 20, depth: 26 },
  muzzle: { cy: 230, ry: 30, grow: 7, drop: 4 },
});

export class CartoonAvatar extends CartoonBase {
  constructor(node, opt = {}) {
    super(node, opt, LOOK);
  }
}
