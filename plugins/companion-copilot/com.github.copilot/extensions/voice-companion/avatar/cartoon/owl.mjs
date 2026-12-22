// A cartoon owl drawn for this app: original artwork in plain SVG, with no outside files. Its ear tufts
// are its ears, its wings are its front legs and its beak sits over the mouth. The moving parts it
// shares with the other animals are in cartoon.mjs.
import { CartoonBase } from "./cartoon.mjs";

const LINE = "#3a2a1c", DISC = "#f1e2c6", BEAK = "#e9a23b", MARK = "#8a6440";
const INK = `stroke="${LINE}" stroke-width="4" stroke-linejoin="round"`;
const TUFT = (fur) => `<path d="M114 118 C 100 92 92 64 86 36 C 112 50 140 72 160 98 Z" fill="url(#${fur})" ${INK}/>
  <path d="M110 100 L 100 68 M124 96 L 112 64" stroke="${MARK}" stroke-width="3" stroke-linecap="round"/>`;
const WING = (fur) => `<path d="M168 286 C 128 288 104 330 108 378 C 110 400 122 414 140 410 C 156 406 166 380 172 350 C 176 326 176 302 168 286 Z" fill="url(#${fur})" ${INK}/>
  <path d="M124 322 Q 140 330 158 322 M118 346 Q 134 356 154 346 M120 370 Q 134 380 150 372" fill="none" stroke="${MARK}" stroke-width="3.5" stroke-linecap="round"/>
  <path d="M112 388 C 116 400 126 408 138 406" fill="none" stroke="${DISC}" stroke-width="5" stroke-linecap="round"/>`;
const EYE = (side, x) => `<g data-part="eye${side}"><circle cx="${x}" cy="166" r="32" fill="#f6c343" stroke="${LINE}" stroke-width="4"/>
      <circle cx="${x}" cy="166" r="24" fill="#f39c26" opacity="0.45"/>
      <g data-part="pupil${side}"><circle cx="${x}" cy="167" r="16" fill="#15110c"/>
        <circle cx="${x - 7}" cy="159" r="6" fill="#fff"/><circle cx="${x + 7}" cy="176" r="2.5" fill="#fff" opacity="0.8"/></g></g>`;
const TOES = (x) => `<ellipse cx="${x - 11}" cy="418" rx="7" ry="6"/><ellipse cx="${x}" cy="420" rx="7" ry="6"/><ellipse cx="${x + 11}" cy="418" rx="7" ry="6"/>`;

function art({ fur, mouth }) {
  return `<defs>
  <radialGradient id="${fur}" cx="50%" cy="35%" r="75%"><stop offset="0" stop-color="#c49a6c"/><stop offset="1" stop-color="#8a6240"/></radialGradient>
  <clipPath id="${mouth}"><path data-part="mouthClip"/></clipPath>
</defs>
<ellipse cx="200" cy="426" rx="140" ry="12" fill="#000" opacity="0.25"/>
<g data-part="root">
  <g data-part="tail"><path d="M178 404 L 168 434 L 186 428 L 200 438 L 214 428 L 232 434 L 222 404 Z" fill="${MARK}" ${INK}/></g>
  <g data-part="body">
    <path d="M144 256 C 100 296 94 372 112 422 L 288 422 C 306 372 300 296 256 256 Z" fill="url(#${fur})" ${INK}/>
    <ellipse cx="200" cy="352" rx="58" ry="68" fill="${DISC}"/>
    <path d="M176 318 l8 8 l8 -8 M208 318 l8 8 l8 -8 M160 346 l8 8 l8 -8 M192 346 l8 8 l8 -8 M224 346 l8 8 l8 -8 M176 374 l8 8 l8 -8 M208 374 l8 8 l8 -8" fill="none" stroke="${MARK}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
    <g fill="${BEAK}" stroke="${LINE}" stroke-width="3">${TOES(170)}${TOES(230)}</g>
  </g>
  <g data-part="head">
    <g data-part="earL">${TUFT(fur)}</g>
    <g transform="translate(400 0) scale(-1 1)"><g data-part="earR">${TUFT(fur)}</g></g>
    <ellipse cx="200" cy="172" rx="122" ry="100" fill="url(#${fur})" ${INK}/>
    <path d="M200 112 C 168 96 116 104 104 150 C 94 196 128 236 170 232 Q 190 230 200 240 Q 210 230 230 232 C 272 236 306 196 296 150 C 284 104 232 96 200 112 Z" fill="${DISC}" stroke="${MARK}" stroke-width="3"/>
    <ellipse data-part="muzzle" cx="200" cy="236" rx="30" ry="14" fill="${DISC}"/>
    <path data-part="browL" d="M120 130 Q 148 112 178 124" fill="none" stroke="${MARK}" stroke-width="7" stroke-linecap="round"/>
    <path data-part="browR" d="M222 124 Q 252 112 280 130" fill="none" stroke="${MARK}" stroke-width="7" stroke-linecap="round"/>
    ${EYE("L", 154)}
    ${EYE("R", 246)}
    <path data-part="mouth" fill="#5a2418" stroke="${LINE}" stroke-width="3" stroke-linejoin="round"/>
    <g clip-path="url(#${mouth})"><ellipse data-part="tongue" cx="200" fill="#e9798a"/></g>
    <path data-part="lips" fill="none" stroke="#b06a1c" stroke-width="3.5" stroke-linecap="round"/>
    <path d="M186 196 Q 200 188 214 196 Q 212 214 200 232 Q 188 214 186 196 Z" fill="${BEAK}" stroke="${LINE}" stroke-width="3" stroke-linejoin="round"/>
    <path d="M194 198 Q 200 195 206 198" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" opacity="0.6"/>
  </g>
  <g data-part="legL">${WING(fur)}</g>
  <g transform="translate(400 0) scale(-1 1)"><g data-part="legR">${WING(fur)}</g></g>
</g>`;
}

const LOOK = Object.freeze({
  name: "owl",
  label: "Cartoon owl",
  ink: LINE,
  paw: DISC,
  art,
  // The part of the drawing each view shows: x, y, width, height. The face view leaves room for the ear tufts.
  views: { head: [40, 22, 320, 288], upper: [-10, 20, 420, 420] },
  pivots: { tail: "200 404", head: "200 268", ear: "128 104", browL: "150 122", browR: "250 122", leg: "160 296" },
  // Where a holiday hat's brim sits: the middle of the top of the head.
  crown: { x: 200, y: 86 },
  // Where a battle plaster sits on the head (see setMarks).
  marks: { plaster: { x: 296, y: 146, r: 20, s: 0.85 } },
  eyeY: 166,
  // Tail feathers barely move.
  tail: { amp: 0.3, hz: 0.8 },
  mouth: { y: 226, nose: 226, halfWidth: 16, depth: 24 },
  muzzle: { cy: 236, ry: 14, grow: 6, drop: 4 },
});

export class CartoonAvatar extends CartoonBase {
  constructor(node, opt = {}) {
    super(node, opt, LOOK);
  }
}
