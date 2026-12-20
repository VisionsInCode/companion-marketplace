// Original SVG panda, drawn locally for this app in the existing cartoon family.
// Its black ears, eye patches and forelegs share the common animation rig.
import { CartoonBase } from "./cartoon.mjs";

const LINE = "#2b2f3a", DARK = "#3c4351", CREAM = "#fff9ed";
const INK = `stroke="${LINE}" stroke-width="4" stroke-linejoin="round"`;
const EAR = `<circle cx="116" cy="99" r="35" fill="${DARK}" ${INK}/>
  <circle cx="116" cy="100" r="20" fill="#626b79"/>`;
const LEG = `<path d="M147 286 Q133 337 143 397 Q145 418 165 419 Q187 418 188 398 L184 299Z" fill="${DARK}" ${INK}/>
  <ellipse cx="165" cy="407" rx="22" ry="14" fill="#626b79"/>
  <path d="M156 399v12m9-14v14m9-12v12" stroke="${LINE}" stroke-width="2.5" stroke-linecap="round"/>`;
const EYE = (side, x, angle) => `<ellipse cx="${x}" cy="168" rx="28" ry="35" transform="rotate(${angle} ${x} 168)" fill="${DARK}"/>
  <g data-part="eye${side}"><ellipse cx="${x}" cy="165" rx="14" ry="18" fill="#fff" stroke="${LINE}" stroke-width="2.5"/>
    <g data-part="pupil${side}"><ellipse cx="${x}" cy="167" rx="9" ry="12" fill="#171c26"/>
      <circle cx="${x - 4}" cy="160" r="4" fill="#fff"/><circle cx="${x + 4}" cy="172" r="1.8" fill="#fff"/></g></g>`;

function art({ fur, mouth }) {
  return `<defs>
  <radialGradient id="${fur}" cx="45%" cy="30%" r="75%"><stop offset="0" stop-color="#fffdf5"/><stop offset="1" stop-color="#d9dedb"/></radialGradient>
  <clipPath id="${mouth}"><path data-part="mouthClip"/></clipPath>
</defs>
<ellipse cx="200" cy="426" rx="150" ry="12" fill="#000" opacity="0.25"/>
<g data-part="root">
  <g data-part="tail"><circle cx="300" cy="386" r="19" fill="url(#${fur})" ${INK}/></g>
  <g data-part="body">
    <path d="M146 258 C104 295 91 368 101 422 L299 422 C309 368 296 295 254 258Z" fill="url(#${fur})" ${INK}/>
    <path d="M146 258 Q200 277 254 258 Q273 281 282 311 Q200 348 118 311 Q128 281 146 258Z" fill="${DARK}"/>
    <ellipse cx="200" cy="366" rx="50" ry="48" fill="${CREAM}"/>
    <ellipse cx="112" cy="404" rx="45" ry="26" fill="${DARK}" ${INK}/>
    <ellipse cx="288" cy="404" rx="45" ry="26" fill="${DARK}" ${INK}/>
  </g>
  <path d="M155 278 Q200 300 245 278" fill="none" stroke="#75a482" stroke-width="11" stroke-linecap="round"/>
  <path d="M196 294 L208 315 L222 299" fill="#75a482" stroke="${LINE}" stroke-width="2.5" stroke-linejoin="round"/>
  <g data-part="head">
    <g data-part="earL">${EAR}</g>
    <g transform="translate(400 0) scale(-1 1)"><g data-part="earR">${EAR}</g></g>
    <ellipse cx="200" cy="178" rx="116" ry="98" fill="url(#${fur})" ${INK}/>
    <ellipse cx="132" cy="215" rx="16" ry="9" fill="#e7a4a8" opacity="0.55"/>
    <ellipse cx="268" cy="215" rx="16" ry="9" fill="#e7a4a8" opacity="0.55"/>
    <ellipse data-part="muzzle" cx="200" cy="227" rx="52" ry="36" fill="${CREAM}"/>
    <path data-part="browL" d="M139 124 Q155 116 170 125" fill="none" stroke="${DARK}" stroke-width="6" stroke-linecap="round"/>
    <path data-part="browR" d="M230 125 Q245 116 261 124" fill="none" stroke="${DARK}" stroke-width="6" stroke-linecap="round"/>
    ${EYE("L", 155, 22)}
    ${EYE("R", 245, -22)}
    <path data-part="mouth" fill="#502033" stroke="${LINE}" stroke-width="3" stroke-linejoin="round"/>
    <g clip-path="url(#${mouth})"><ellipse data-part="tongue" cx="200" fill="#ec7a8a"/></g>
    <path data-part="lips" fill="none" stroke="${LINE}" stroke-width="3.5" stroke-linecap="round"/>
    <path d="M181 203 Q200 193 219 203 Q220 214 200 220 Q180 214 181 203Z" fill="${LINE}"/>
    <ellipse cx="193" cy="203" rx="6" ry="3" fill="#fff" opacity="0.55"/>
  </g>
  <g data-part="legL">${LEG}</g>
  <g transform="translate(400 0) scale(-1 1)"><g data-part="legR">${LEG}</g></g>
</g>`;
}

const LOOK = Object.freeze({
  name: "panda", label: "Cartoon panda", ink: LINE, paw: DARK, art,
  views: { head: [40, 36, 320, 280], upper: [-10, 20, 420, 420] },
  pivots: { tail: "290 396", head: "200 268", ear: "130 119", browL: "155 122", browR: "245 122", leg: "165 300" },
  marks: { plaster: { x: 260, y: 118, r: 0, s: 0.82 } },
  eyeY: 165,
  tail: { amp: 0.35, hz: 0.8 },
  mouth: { y: 232, nose: 219, halfWidth: 24, depth: 28 },
  muzzle: { cy: 227, ry: 36, grow: 8, drop: 4 },
});

export class CartoonAvatar extends CartoonBase {
  constructor(node, opt = {}) {
    super(node, opt, LOOK);
  }
}
