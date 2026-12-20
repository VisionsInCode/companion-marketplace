// Original SVG mouse, drawn locally for this app in the existing cartoon family.
// Oversized round ears, a pink nose and a slender tail keep its silhouette distinct.
import { CartoonBase } from "./cartoon.mjs";

const LINE = "#343447", CREAM = "#f7eee9", PINK = "#e6a4b4";
const INK = `stroke="${LINE}" stroke-width="4" stroke-linejoin="round"`;
const TAIL = "M270 402 C327 425 377 390 365 351 C356 322 335 338 344 353";
const EAR = (fur) => `<circle cx="110" cy="100" r="56" fill="url(#${fur})" ${INK}/>
  <circle cx="110" cy="100" r="40" fill="${PINK}"/>
  <path d="M86 100 Q86 76 109 74" fill="none" stroke="#f9ced7" stroke-width="6" stroke-linecap="round"/>`;
const LEG = (fur) => `<rect x="151" y="288" width="29" height="115" rx="14.5" fill="url(#${fur})" ${INK}/>
  <ellipse cx="165" cy="409" rx="23" ry="13" fill="${PINK}" ${INK}/>
  <path d="M158 404v11m12-11v11" stroke="${LINE}" stroke-width="2.5" stroke-linecap="round"/>`;
const EYE = (side, x) => `<g data-part="eye${side}"><ellipse cx="${x}" cy="164" rx="18" ry="22" fill="#fff" stroke="${LINE}" stroke-width="3"/>
  <g data-part="pupil${side}"><ellipse cx="${x}" cy="167" rx="12" ry="15" fill="#292839"/>
    <circle cx="${x - 4}" cy="159" r="4.5" fill="#fff"/><circle cx="${x + 5}" cy="173" r="2" fill="#fff"/></g></g>`;

function art({ fur, mouth }) {
  return `<defs>
  <radialGradient id="${fur}" cx="45%" cy="30%" r="75%"><stop offset="0" stop-color="#c7ccda"/><stop offset="1" stop-color="#9299af"/></radialGradient>
  <clipPath id="${mouth}"><path data-part="mouthClip"/></clipPath>
</defs>
<ellipse cx="200" cy="426" rx="148" ry="12" fill="#000" opacity="0.25"/>
<g data-part="root">
  <g data-part="tail">
    <path d="${TAIL}" fill="none" stroke="${LINE}" stroke-width="15" stroke-linecap="round"/>
    <path d="${TAIL}" fill="none" stroke="${PINK}" stroke-width="9" stroke-linecap="round"/>
  </g>
  <g data-part="body">
    <path d="M155 259 C124 296 110 369 116 422 L284 422 C290 369 276 296 245 259Z" fill="url(#${fur})" ${INK}/>
    <ellipse cx="200" cy="351" rx="44" ry="62" fill="${CREAM}"/>
    <ellipse cx="127" cy="407" rx="35" ry="19" fill="url(#${fur})" ${INK}/>
    <ellipse cx="273" cy="407" rx="35" ry="19" fill="url(#${fur})" ${INK}/>
  </g>
  <path d="M155 276 Q200 301 245 276" fill="none" stroke="#669aaf" stroke-width="10" stroke-linecap="round"/>
  <circle cx="200" cy="297" r="7" fill="#f4d27a" stroke="${LINE}" stroke-width="2.5"/>
  <g data-part="head">
    <g data-part="earL">${EAR(fur)}</g>
    <g transform="translate(400 0) scale(-1 1)"><g data-part="earR">${EAR(fur)}</g></g>
    <ellipse cx="200" cy="180" rx="103" ry="97" fill="url(#${fur})" ${INK}/>
    <path d="M186 90 Q198 96 202 108 Q206 97 215 94" fill="none" stroke="#e4e7ee" stroke-width="5" stroke-linecap="round"/>
    <ellipse cx="137" cy="212" rx="14" ry="9" fill="${PINK}" opacity="0.7"/>
    <ellipse cx="263" cy="212" rx="14" ry="9" fill="${PINK}" opacity="0.7"/>
    <ellipse data-part="muzzle" cx="200" cy="226" rx="49" ry="35" fill="${CREAM}"/>
    <path data-part="browL" d="M140 128 Q155 119 171 128" fill="none" stroke="#656b81" stroke-width="5" stroke-linecap="round"/>
    <path data-part="browR" d="M229 128 Q245 119 260 128" fill="none" stroke="#656b81" stroke-width="5" stroke-linecap="round"/>
    ${EYE("L", 156)}
    ${EYE("R", 244)}
    <path data-part="mouth" fill="#57253a" stroke="${LINE}" stroke-width="3" stroke-linejoin="round"/>
    <g clip-path="url(#${mouth})"><ellipse data-part="tongue" cx="200" fill="#ec7a8a"/>
      <path d="M192 235h16v9q-8 4-16 0Z" fill="#fffdf5" stroke="${LINE}" stroke-width="1.5"/><path d="M200 235v10" stroke="${LINE}" stroke-width="1.5"/></g>
    <path data-part="lips" fill="none" stroke="${LINE}" stroke-width="3.5" stroke-linecap="round"/>
    <ellipse cx="200" cy="207" rx="14" ry="10" fill="${PINK}" stroke="${LINE}" stroke-width="2.5"/>
    <ellipse cx="196" cy="203" rx="4.5" ry="2.5" fill="#fff" opacity="0.65"/>
    <path d="M154 223 L103 212 M153 233 L96 236 M155 241 L105 260 M246 223 L297 212 M247 233 L304 236 M245 241 L295 260" fill="none" stroke="${LINE}" stroke-width="2.5" stroke-linecap="round" opacity="0.7"/>
  </g>
  <g data-part="legL">${LEG(fur)}</g>
  <g transform="translate(400 0) scale(-1 1)"><g data-part="legR">${LEG(fur)}</g></g>
</g>`;
}

const LOOK = Object.freeze({
  name: "mouse", label: "Cartoon mouse", ink: LINE, paw: PINK, art,
  views: { head: [30, 22, 340, 294], upper: [-10, 20, 420, 420] },
  pivots: { tail: "272 401", head: "200 268", ear: "135 132", browL: "156 126", browR: "244 126", leg: "165 300" },
  marks: { plaster: { x: 258, y: 119, r: 0, s: 0.85 } },
  eyeY: 164,
  tail: { amp: 0.65, hz: 0.7 },
  mouth: { y: 231, nose: 215, halfWidth: 21, depth: 27 },
  muzzle: { cy: 226, ry: 35, grow: 8, drop: 4 },
});

export class CartoonAvatar extends CartoonBase {
  constructor(node, opt = {}) {
    super(node, opt, LOOK);
  }
}
