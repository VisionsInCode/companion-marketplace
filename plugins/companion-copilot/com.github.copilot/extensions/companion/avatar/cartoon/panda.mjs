// A cartoon panda drawn for this app: original artwork in plain SVG, with no outside files. The moving
// parts it shares with the other animals are in cartoon.mjs.
import { CartoonBase } from "./cartoon.mjs";

const LINE = "#22252b", BLACK = "#2c2f36", PAD = "#5b5f69";
const INK = `stroke="${LINE}" stroke-width="4" stroke-linejoin="round"`;
const EAR = (fur) => `<circle cx="118" cy="98" r="34" fill="url(#${fur}-black)" ${INK}/>
  <circle cx="120" cy="100" r="17" fill="${PAD}"/>`;
const LEG = (fur) => `<rect x="144" y="286" width="42" height="122" rx="21" fill="url(#${fur}-black)" ${INK}/>
  <ellipse cx="165" cy="410" rx="27" ry="15" fill="${BLACK}" ${INK}/>
  <ellipse cx="165" cy="412" rx="9" ry="6" fill="${PAD}"/>
  <g fill="${PAD}"><circle cx="151" cy="403" r="3.5"/><circle cx="160" cy="400" r="3.5"/><circle cx="170" cy="400" r="3.5"/><circle cx="179" cy="403" r="3.5"/></g>`;
// The dark patch round each eye is a tilted teardrop that droops outwards, like a panda's.
const EYE = (side, x) => {
  const lean = side === "L" ? -28 : 28;
  return `<ellipse cx="${x}" cy="174" rx="33" ry="25" fill="${BLACK}" transform="rotate(${lean} ${x} 174)"/>
    <g data-part="eye${side}"><ellipse cx="${x}" cy="166" rx="13" ry="15" fill="#fff" stroke="${LINE}" stroke-width="2.5"/>
      <g data-part="pupil${side}"><circle cx="${x}" cy="168" r="8.5" fill="#15171c"/><circle cx="${x - 3}" cy="163" r="3" fill="#fff"/></g></g>`;
};

function art({ fur, mouth }) {
  return `<defs>
  <radialGradient id="${fur}" cx="50%" cy="35%" r="75%"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#d9dce3"/></radialGradient>
  <radialGradient id="${fur}-black" cx="50%" cy="35%" r="75%"><stop offset="0" stop-color="#4a4e58"/><stop offset="1" stop-color="#23262c"/></radialGradient>
  <clipPath id="${mouth}"><path data-part="mouthClip"/></clipPath>
</defs>
<ellipse cx="200" cy="426" rx="160" ry="12" fill="#000" opacity="0.25"/>
<g data-part="root">
  <g data-part="tail"><circle cx="322" cy="384" r="15" fill="url(#${fur})" ${INK}/></g>
  <g data-part="body">
    <path d="M146 258 C 104 296 90 366 98 422 L 302 422 C 310 366 296 296 254 258 Z" fill="url(#${fur})" ${INK}/>
    <path d="M146 258 C 128 274 116 292 108 312 Q 200 296 292 312 C 284 292 272 274 254 258 Z" fill="url(#${fur}-black)" ${INK}/>
    <ellipse cx="112" cy="404" rx="48" ry="26" fill="url(#${fur}-black)" ${INK}/>
    <ellipse cx="288" cy="404" rx="48" ry="26" fill="url(#${fur}-black)" ${INK}/>
  </g>
  <g>
    <path d="M232 292 Q 244 270 262 262" fill="none" stroke="#5c8f2e" stroke-width="7" stroke-linecap="round"/>
    <path d="M262 262 C 278 252 292 256 298 264 C 284 270 272 270 262 262 Z" fill="#7cbf45" stroke="${LINE}" stroke-width="2.5"/>
  </g>
  <g data-part="head">
    <g data-part="earL">${EAR(fur)}</g>
    <g transform="translate(400 0) scale(-1 1)"><g data-part="earR">${EAR(fur)}</g></g>
    <ellipse cx="200" cy="178" rx="118" ry="100" fill="url(#${fur})" ${INK}/>
    <ellipse cx="128" cy="220" rx="14" ry="8" fill="#f2a0b0" opacity="0.5"/>
    <ellipse cx="272" cy="220" rx="14" ry="8" fill="#f2a0b0" opacity="0.5"/>
    <ellipse data-part="muzzle" cx="200" cy="228" rx="54" ry="38" fill="#ffffff" stroke="#c9ccd4" stroke-width="2"/>
    <path data-part="browL" d="M128 128 Q 144 118 160 124" fill="none" stroke="${BLACK}" stroke-width="6" stroke-linecap="round"/>
    <path data-part="browR" d="M240 124 Q 256 118 272 128" fill="none" stroke="${BLACK}" stroke-width="6" stroke-linecap="round"/>
    ${EYE("L", 150)}
    ${EYE("R", 250)}
    <path data-part="mouth" fill="#5b1d22" stroke="${LINE}" stroke-width="3" stroke-linejoin="round"/>
    <g clip-path="url(#${mouth})"><ellipse data-part="tongue" cx="200" fill="#ec7a8a"/></g>
    <path data-part="lips" fill="none" stroke="${LINE}" stroke-width="4" stroke-linecap="round"/>
    <path d="M182 202 Q 200 192 218 202 Q 218 212 200 219 Q 182 212 182 202 Z" fill="#15171c"/>
    <ellipse cx="194" cy="201" rx="6" ry="3" fill="#fff" opacity="0.5"/>
  </g>
  <g data-part="legL">${LEG(fur)}</g>
  <g transform="translate(400 0) scale(-1 1)"><g data-part="legR">${LEG(fur)}</g></g>
</g>`;
}

const LOOK = Object.freeze({
  name: "panda",
  label: "Cartoon panda",
  ink: LINE,
  paw: BLACK,
  art,
  // The part of the drawing each view shows: x, y, width, height.
  views: { head: [40, 36, 320, 280], upper: [-10, 20, 420, 420] },
  pivots: { tail: "296 404", head: "200 268", ear: "136 118", browL: "144 124", browR: "256 124", leg: "165 300" },
  // Where a holiday hat's brim sits: the middle of the top of the head.
  crown: { x: 200, y: 92 },
  // Where a battle plaster sits on the head (see setMarks).
  marks: { plaster: { x: 260, y: 122, r: 0, s: 0.85 } },
  eyeY: 166,
  // A short tail: a small wiggle.
  tail: { amp: 0.5, hz: 1 },
  mouth: { y: 232, nose: 219, halfWidth: 24, depth: 30 },
  muzzle: { cy: 228, ry: 38, grow: 8, drop: 4 },
});

export class CartoonAvatar extends CartoonBase {
  constructor(node, opt = {}) {
    super(node, opt, LOOK);
  }
}
