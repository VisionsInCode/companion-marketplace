// A cartoon dog drawn for this app: original artwork in plain SVG, with no outside files. The moving
// parts it shares with the other animals are in cartoon.mjs.
import { CartoonBase } from "./cartoon.mjs";

const INK = `stroke="#3d2414" stroke-width="4" stroke-linejoin="round"`;
const EAR = `<path d="M150 72 C 106 60 62 88 55 146 C 49 198 58 240 80 260 C 101 276 124 258 122 232 C 120 190 122 140 146 98 Z" fill="#8a5530" ${INK}/>
  <path d="M136 92 C 104 92 80 116 76 156 C 72 196 78 226 92 240" fill="none" stroke="#a96c3f" stroke-width="6" stroke-linecap="round" opacity="0.7"/>`;
const LEG = (fur) => `<rect x="146" y="286" width="38" height="122" rx="19" fill="url(#${fur})" ${INK}/>
  <ellipse cx="165" cy="410" rx="26" ry="15" fill="#fff3dd" ${INK}/>
  <path d="M157 404 L157 418 M173 404 L173 418" stroke="#3d2414" stroke-width="3" stroke-linecap="round"/>`;

function art({ fur, mouth }) {
  return `<defs>
  <radialGradient id="${fur}" cx="50%" cy="35%" r="75%"><stop offset="0" stop-color="#eab274"/><stop offset="1" stop-color="#c47f45"/></radialGradient>
  <clipPath id="${mouth}"><path data-part="mouthClip"/></clipPath>
</defs>
<ellipse cx="200" cy="426" rx="160" ry="12" fill="#000" opacity="0.25"/>
<g data-part="root">
  <g data-part="tail"><path d="M262 398 C 300 390 326 362 332 322 C 334 306 352 304 354 320 C 356 364 322 404 276 416 Z" fill="#c47f45" ${INK}/></g>
  <g data-part="body">
    <path d="M146 258 C 106 296 92 366 100 422 L 300 422 C 308 366 294 296 254 258 Z" fill="url(#${fur})" ${INK}/>
    <ellipse cx="200" cy="340" rx="48" ry="66" fill="#fff3dd"/>
    <ellipse cx="114" cy="404" rx="46" ry="26" fill="url(#${fur})" ${INK}/>
    <ellipse cx="286" cy="404" rx="46" ry="26" fill="url(#${fur})" ${INK}/>
  </g>
  <g>
    <path d="M140 276 Q 200 312 260 276" fill="none" stroke="#d84a4a" stroke-width="14" stroke-linecap="round"/>
    <circle cx="200" cy="304" r="10" fill="#f4c542" stroke="#3d2414" stroke-width="3"/>
  </g>
  <g data-part="head">
    <ellipse cx="200" cy="168" rx="116" ry="106" fill="url(#${fur})" ${INK}/>
    <path d="M186 66 C 182 106 176 150 168 196 L 232 196 C 224 150 218 106 214 66 Q 200 58 186 66 Z" fill="#fff3dd"/>
    <g data-part="earL">${EAR}</g>
    <g transform="translate(400 0) scale(-1 1)"><g data-part="earR">${EAR}</g></g>
    <ellipse cx="140" cy="216" rx="15" ry="9" fill="#f29c9c" opacity="0.6"/>
    <ellipse cx="260" cy="216" rx="15" ry="9" fill="#f29c9c" opacity="0.6"/>
    <ellipse data-part="muzzle" cx="200" cy="222" rx="64" ry="46" fill="#fff3dd" stroke="#3d2414" stroke-width="3"/>
    <path data-part="browL" d="M140 124 Q 156 112 172 124" fill="none" stroke="#5a3418" stroke-width="7" stroke-linecap="round"/>
    <path data-part="browR" d="M228 124 Q 244 112 260 124" fill="none" stroke="#5a3418" stroke-width="7" stroke-linecap="round"/>
    <g data-part="eyeL"><ellipse cx="156" cy="160" rx="20" ry="24" fill="#fff" stroke="#3d2414" stroke-width="3"/>
      <g data-part="pupilL"><circle cx="156" cy="163" r="14" fill="#241510"/><circle cx="151" cy="157" r="5" fill="#fff"/></g></g>
    <g data-part="eyeR"><ellipse cx="244" cy="160" rx="20" ry="24" fill="#fff" stroke="#3d2414" stroke-width="3"/>
      <g data-part="pupilR"><circle cx="244" cy="163" r="14" fill="#241510"/><circle cx="239" cy="157" r="5" fill="#fff"/></g></g>
    <path data-part="mouth" fill="#5b1d22" stroke="#3d2414" stroke-width="3" stroke-linejoin="round"/>
    <g clip-path="url(#${mouth})"><ellipse data-part="tongue" cx="200" fill="#ec7a8a"/></g>
    <path data-part="lips" fill="none" stroke="#3d2414" stroke-width="4" stroke-linecap="round"/>
    <path d="M178 196 Q 200 184 222 196 Q 226 208 207 216 Q 200 220 193 216 Q 174 208 178 196 Z" fill="#1e1410"/>
    <ellipse cx="192" cy="196" rx="7" ry="3.5" fill="#fff" opacity="0.6"/>
  </g>
  <g data-part="legL">${LEG(fur)}</g>
  <g transform="translate(400 0) scale(-1 1)"><g data-part="legR">${LEG(fur)}</g></g>
</g>`;
}

const LOOK = Object.freeze({
  name: "dog",
  label: "Cartoon dog",
  ink: "#3d2414",
  paw: "#fff3dd",
  art,
  // The part of the drawing each view shows: x, y, width, height.
  views: { head: [40, 40, 320, 272], upper: [-10, 20, 420, 420] },
  pivots: { tail: "268 404", head: "200 268", ear: "146 84", browL: "156 120", browR: "244 120", leg: "165 300" },
  // Where a holiday hat's brim sits: the middle of the top of the head.
  crown: { x: 200, y: 76 },
  // Where a battle plaster sits on the head (see setMarks).
  marks: { plaster: { x: 260, y: 122, r: 0, s: 0.85 } },
  eyeY: 160,
  tail: { amp: 1, hz: 1 },
  mouth: { y: 230, nose: 214, halfWidth: 28, depth: 30 },
  muzzle: { cy: 222, ry: 46, grow: 8, drop: 4 },
});

export class CartoonAvatar extends CartoonBase {
  constructor(node, opt = {}) {
    super(node, opt, LOOK);
  }
}
