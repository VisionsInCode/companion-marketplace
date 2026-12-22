// A cartoon cat drawn for this app: original artwork in plain SVG, with no outside files. The moving
// parts it shares with the other animals are in cartoon.mjs.
import { CartoonBase } from "./cartoon.mjs";

const LINE = "#2b2f3a", STRIPE = "#646a79", WHITE = "#f7f4ee";
const INK = `stroke="${LINE}" stroke-width="4" stroke-linejoin="round"`;
const TAIL = "M246 410 C 318 414 358 374 348 326 C 342 296 350 272 372 262";
const EAR = (fur) => `<path d="M110 172 C 92 128 84 84 92 50 Q 96 38 108 44 C 136 60 166 82 188 112 Z" fill="url(#${fur})" ${INK}/>
  <path d="M114 150 C 104 118 102 88 106 64 C 128 78 150 94 166 114 Z" fill="#f4b0bf"/>
  <path d="M116 130 L130 114 M118 144 L138 130" stroke="#fff" stroke-width="2.5" stroke-linecap="round" opacity="0.7"/>`;
const LEG = (fur) => `<rect x="148" y="290" width="34" height="118" rx="17" fill="url(#${fur})" ${INK}/>
  <path d="M153 334 L177 334 M153 356 L177 356" stroke="${STRIPE}" stroke-width="5" stroke-linecap="round"/>
  <ellipse cx="165" cy="410" rx="22" ry="13" fill="${WHITE}" ${INK}/>
  <path d="M159 404 L159 416 M171 404 L171 416" stroke="${LINE}" stroke-width="2.5" stroke-linecap="round"/>`;
const EYE = (side, x) => `<g data-part="eye${side}"><ellipse cx="${x}" cy="166" rx="22" ry="24" fill="#a6d86e" stroke="${LINE}" stroke-width="3"/>
      <ellipse cx="${x}" cy="171" rx="16" ry="16" fill="#7fbc4c" opacity="0.7"/>
      <g data-part="pupil${side}"><ellipse cx="${x}" cy="167" rx="7" ry="15" fill="#15171d"/>
        <circle cx="${x - 7}" cy="157" r="5" fill="#fff"/><circle cx="${x + 6}" cy="176" r="2" fill="#fff" opacity="0.8"/></g></g>`;

function art({ fur, mouth }) {
  return `<defs>
  <radialGradient id="${fur}" cx="50%" cy="35%" r="75%"><stop offset="0" stop-color="#c9ced8"/><stop offset="1" stop-color="#8e94a3"/></radialGradient>
  <clipPath id="${mouth}"><path data-part="mouthClip"/></clipPath>
</defs>
<ellipse cx="200" cy="426" rx="150" ry="12" fill="#000" opacity="0.25"/>
<g data-part="root">
  <g data-part="tail">
    <path d="${TAIL}" fill="none" stroke="${LINE}" stroke-width="28" stroke-linecap="round"/>
    <path d="${TAIL}" fill="none" stroke="#a7adb9" stroke-width="20" stroke-linecap="round"/>
    <path d="${TAIL}" fill="none" stroke="${STRIPE}" stroke-width="20" stroke-dasharray="9 17"/>
    <circle cx="372" cy="262" r="10" fill="${STRIPE}"/>
  </g>
  <g data-part="body">
    <path d="M150 262 C 116 300 104 366 110 422 L 290 422 C 296 366 284 300 250 262 Z" fill="url(#${fur})" ${INK}/>
    <ellipse cx="200" cy="346" rx="44" ry="62" fill="${WHITE}"/>
    <path d="M122 330 Q 136 334 144 348 M118 360 Q 132 364 138 378 M278 330 Q 264 334 256 348 M282 360 Q 268 364 262 378" fill="none" stroke="${STRIPE}" stroke-width="6" stroke-linecap="round"/>
    <ellipse cx="118" cy="404" rx="42" ry="24" fill="url(#${fur})" ${INK}/>
    <ellipse cx="282" cy="404" rx="42" ry="24" fill="url(#${fur})" ${INK}/>
  </g>
  <g>
    <path d="M146 282 Q 200 316 254 282" fill="none" stroke="#2aa198" stroke-width="12" stroke-linecap="round"/>
    <circle cx="200" cy="308" r="9" fill="#f4c542" stroke="${LINE}" stroke-width="3"/>
    <path d="M200 310 L200 316" stroke="${LINE}" stroke-width="2.5" stroke-linecap="round"/>
  </g>
  <g data-part="head">
    <g data-part="earL">${EAR(fur)}</g>
    <g transform="translate(400 0) scale(-1 1)"><g data-part="earR">${EAR(fur)}</g></g>
    <ellipse cx="200" cy="178" rx="116" ry="98" fill="url(#${fur})" ${INK}/>
    <path d="M186 88 Q 190 104 187 120 M200 84 L200 120 M214 88 Q 210 104 213 120" fill="none" stroke="${STRIPE}" stroke-width="7" stroke-linecap="round"/>
    <path d="M92 168 L116 174 M94 190 L116 190 M308 168 L284 174 M306 190 L284 190" fill="none" stroke="${STRIPE}" stroke-width="6" stroke-linecap="round"/>
    <ellipse cx="136" cy="214" rx="14" ry="8" fill="#f29cb0" opacity="0.5"/>
    <ellipse cx="264" cy="214" rx="14" ry="8" fill="#f29cb0" opacity="0.5"/>
    <ellipse data-part="muzzle" cx="200" cy="226" rx="50" ry="34" fill="${WHITE}"/>
    <path data-part="browL" d="M138 128 Q 154 118 170 126" fill="none" stroke="${STRIPE}" stroke-width="5" stroke-linecap="round"/>
    <path data-part="browR" d="M230 126 Q 246 118 262 128" fill="none" stroke="${STRIPE}" stroke-width="5" stroke-linecap="round"/>
    ${EYE("L", 156)}
    ${EYE("R", 244)}
    <path data-part="mouth" fill="#4a1a24" stroke="${LINE}" stroke-width="3" stroke-linejoin="round"/>
    <g clip-path="url(#${mouth})"><ellipse data-part="tongue" cx="200" fill="#ec7a8a"/></g>
    <path data-part="lips" fill="none" stroke="${LINE}" stroke-width="3.5" stroke-linecap="round"/>
    <path d="M186 202 Q 200 196 214 202 Q 212 210 200 217 Q 188 210 186 202 Z" fill="#ec8fa3" stroke="${LINE}" stroke-width="2.5" stroke-linejoin="round"/>
    <ellipse cx="195" cy="203" rx="4" ry="2" fill="#fff" opacity="0.6"/>
    <g fill="#b9b2a6"><circle cx="170" cy="226" r="2"/><circle cx="166" cy="236" r="2"/><circle cx="230" cy="226" r="2"/><circle cx="234" cy="236" r="2"/></g>
    <path d="M152 224 L94 212 M152 232 L90 234 M154 240 L96 256 M248 224 L306 212 M248 232 L310 234 M246 240 L304 256" fill="none" stroke="${LINE}" stroke-width="2.5" stroke-linecap="round" opacity="0.75"/>
  </g>
  <g data-part="legL">${LEG(fur)}</g>
  <g transform="translate(400 0) scale(-1 1)"><g data-part="legR">${LEG(fur)}</g></g>
</g>`;
}

const LOOK = Object.freeze({
  name: "cat",
  label: "Cartoon cat",
  ink: "#2b2f3a",
  paw: "#f7f4ee",
  art,
  // The part of the drawing each view shows: x, y, width, height. The face view leaves room for the ear tips.
  views: { head: [40, 22, 320, 288], upper: [-10, 20, 420, 420] },
  pivots: { tail: "250 410", head: "200 268", ear: "140 130", browL: "154 124", browR: "246 124", leg: "165 300" },
  // Where a holiday hat's brim sits: the middle of the top of the head.
  crown: { x: 200, y: 94 },
  // Where a battle plaster sits on the head (see setMarks).
  marks: { plaster: { x: 260, y: 122, r: 0, s: 0.85 } },
  eyeY: 166,
  // A cat's tail sways slower and less than a dog's wags.
  tail: { amp: 0.6, hz: 0.6 },
  mouth: { y: 228, nose: 217, halfWidth: 22, depth: 30 },
  muzzle: { cy: 226, ry: 34, grow: 8, drop: 4 },
});

export class CartoonAvatar extends CartoonBase {
  constructor(node, opt = {}) {
    super(node, opt, LOOK);
  }
}
