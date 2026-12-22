// A cartoon penguin drawn for this app: original artwork in plain SVG, with no outside files. Its small
// cheek tufts act as ears, its flippers act as legs, and its golden beak sits over the mouth. The moving
// parts it shares with the other animals are in cartoon.mjs.
import { CartoonBase } from "./cartoon.mjs";

const LINE = "#233044", BELLY = "#fffaf0", BEAK = "#f9a836", SCARF = "#359c8f", STRIPE = "#fff4de", GOLD = "#ffd275";
const INK = `stroke="${LINE}" stroke-width="4" stroke-linejoin="round"`;
const TUFT = (fur) => `<path d="M118 118 C 106 102 108 86 122 82 C 134 82 144 94 148 110 Z" fill="url(#${fur})" ${INK}/>`;
const FLIPPER = (fur) => `<path d="M148 282 C 110 294 94 340 106 384 C 112 404 128 410 142 402 C 154 394 160 364 162 334 C 164 310 160 292 148 282 Z" fill="url(#${fur})" ${INK}/>
  <path d="M118 316 C 112 342 114 370 124 388" fill="none" stroke="#9fd0f7" stroke-width="4.5" stroke-linecap="round" opacity="0.72"/>`;
const EYE = (side, x) => `<g data-part="eye${side}"><ellipse cx="${x}" cy="168" rx="22" ry="25" fill="#2b588a" stroke="${LINE}" stroke-width="4"/>
      <g data-part="pupil${side}"><ellipse cx="${x}" cy="166" rx="15" ry="17" fill="#172338"/>
        <path d="M${x - 14} 175 Q ${x} 188 ${x + 14} 175 Q ${x} 190 ${x - 14} 175 Z" fill="#9ef0ff" opacity="0.9"/>
        <circle cx="${x - 6}" cy="158" r="6" fill="#fff"/><circle cx="${x + 7}" cy="176" r="3" fill="#fff" opacity="0.95"/></g></g>`;
const FOOT = (x) => `<path d="M${x - 24} 414 Q ${x} 400 ${x + 24} 414 Q ${x + 22} 426 ${x} 421 Q ${x - 22} 426 ${x - 24} 414 Z"/>`;

function art({ fur, mouth }) {
  return `<defs>
  <radialGradient id="${fur}" cx="45%" cy="28%" r="78%"><stop offset="0" stop-color="#74aee0"/><stop offset="0.55" stop-color="#4d82b8"/><stop offset="1" stop-color="#365e8d"/></radialGradient>
  <clipPath id="${mouth}"><path data-part="mouthClip"/></clipPath>
</defs>
<ellipse cx="200" cy="426" rx="134" ry="12" fill="#192333" opacity="0.24"/>
<g data-part="root">
  <g data-part="tail"><path d="M182 396 L 172 424 L 200 432 L 228 424 L 218 396 Z" fill="url(#${fur})" ${INK}/></g>
  <g data-part="body">
    <path d="M142 258 C 104 296 100 370 120 418 L 280 418 C 300 370 296 296 258 258 Z" fill="url(#${fur})" ${INK}/>
    <ellipse cx="200" cy="350" rx="64" ry="64" fill="${BELLY}"/>
    <path d="M180 322 Q 186 329 192 322 M208 322 Q 214 329 220 322 M194 344 Q 200 351 206 344" fill="none" stroke="#d6c2a5" stroke-width="3" stroke-linecap="round"/>
    <g fill="${BEAK}" stroke="${LINE}" stroke-width="3.5" stroke-linejoin="round">${FOOT(166)}${FOOT(234)}</g>
    <path d="M236 262 C 254 274 264 300 260 330 L 234 326 C 236 300 232 280 222 268 Z" fill="${SCARF}" ${INK}/>
    <path d="M235 288 L 260 292 M235 308 L 259 312" fill="none" stroke="${STRIPE}" stroke-width="6"/>
    <path d="M132 252 C 166 274 234 274 268 252 C 276 266 270 282 252 290 C 222 302 178 302 148 290 C 130 282 124 266 132 252 Z" fill="${SCARF}" ${INK}/>
    <path d="M164 270 L 166 291 M200 274 L 200 296" fill="none" stroke="${STRIPE}" stroke-width="6"/>
    <path d="M172 271 L 174 292" fill="none" stroke="${GOLD}" stroke-width="2.8"/>
    <circle cx="242" cy="276" r="14" fill="#46b5a6" ${INK}/>
  </g>
  <g data-part="head">
    <g data-part="earL">${TUFT(fur)}</g>
    <g transform="translate(400 0) scale(-1 1)"><g data-part="earR">${TUFT(fur)}</g></g>
    <path d="M192 74 C 188 62 195 58 201 66 C 207 58 215 62 211 74 C 274 78 320 118 320 172 C 320 226 272 258 200 258 C 128 258 80 226 80 172 C 80 118 126 78 192 74 Z" fill="url(#${fur})" ${INK}/>
    <path d="M136 106 Q 172 86 220 86" fill="none" stroke="#b8e0ff" stroke-width="4" stroke-linecap="round" opacity="0.7"/>
    <path d="M200 124 C 174 106 118 112 104 156 C 92 204 128 246 200 248 C 272 246 308 204 296 156 C 282 112 226 106 200 124 Z" fill="${BELLY}"/>
    <ellipse cx="126" cy="198" rx="16" ry="9.5" fill="#ff9892" opacity="0.6"/>
    <ellipse cx="274" cy="198" rx="16" ry="9.5" fill="#ff9892" opacity="0.6"/>
    <ellipse data-part="muzzle" cx="200" cy="224" rx="26" ry="13" fill="${BELLY}"/>
    <path data-part="browL" d="M134 134 Q 154 124 174 132" fill="none" stroke="#365c8a" stroke-width="4.5" stroke-linecap="round"/>
    <path data-part="browR" d="M226 132 Q 246 124 266 134" fill="none" stroke="#365c8a" stroke-width="4.5" stroke-linecap="round"/>
    ${EYE("L", 154)}
    ${EYE("R", 246)}
    <path data-part="mouth" fill="#8c3335" stroke="${LINE}" stroke-width="3" stroke-linejoin="round"/>
    <g clip-path="url(#${mouth})"><ellipse data-part="tongue" cx="200" fill="#ff968a"/></g>
    <path data-part="lips" fill="none" stroke="#d47316" stroke-width="3.5" stroke-linecap="round"/>
    <path d="M182 188 C 186 176 194 173 200 173 C 206 173 214 176 218 188 Q 209 198 200 198 Q 191 198 182 188 Z" fill="${BEAK}" stroke="${LINE}" stroke-width="3.5" stroke-linejoin="round"/>
    <path d="M191 181 Q 200 176 209 181" fill="none" stroke="#fff2c4" stroke-width="3" stroke-linecap="round" opacity="0.85"/>
  </g>
  <g data-part="legL">${FLIPPER(fur)}</g>
  <g transform="translate(400 0) scale(-1 1)"><g data-part="legR">${FLIPPER(fur)}</g></g>
</g>`;
}

const LOOK = Object.freeze({
  name: "penguin",
  label: "Cartoon penguin",
  ink: LINE,
  paw: BELLY,
  art,
  views: { head: [44, 24, 312, 286], upper: [-10, 20, 420, 420] },
  pivots: { tail: "200 396", head: "200 266", ear: "136 106", browL: "154 128", browR: "246 128", leg: "148 292" },
  crown: { x: 200, y: 86 },
  marks: { plaster: { x: 288, y: 146, r: 18, s: 0.85 } },
  eyeY: 168,
  tail: { amp: 0.4, hz: 1.0 },
  mouth: { y: 214, nose: 214, halfWidth: 16, depth: 22 },
  muzzle: { cy: 224, ry: 13, grow: 6, drop: 4 },
});

export class CartoonAvatar extends CartoonBase {
  constructor(node, opt = {}) {
    super(node, opt, LOOK);
  }
}
