// Original SVG octopus, drawn locally for this app in the existing cartoon family.
// Six rear arms share the gentle tail sway; two front arms use the gesture rig.
// Each of the eight arms has its own fixed path and suction cups, never a generated limb.
import { CartoonBase } from "./cartoon.mjs";

const LINE = "#47335d", CREAM = "#e0c9f4";
const INK = `stroke="${LINE}" stroke-width="4" stroke-linejoin="round"`;
const ARM = (id, d, cups, fur, part = "") => `<g data-arm="${id}"${part ? ` data-part="${part}"` : ""}>
  <path d="${d}" fill="none" stroke="${LINE}" stroke-width="31" stroke-linecap="round"/>
  <path d="${d}" fill="none" stroke="url(#${fur})" stroke-width="23" stroke-linecap="round"/>
  <g fill="${CREAM}" stroke="#8e6bb1" stroke-width="1.5">${cups.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join("")}</g>
</g>`;
const EYE = (side, x) => `<g data-part="eye${side}"><ellipse cx="${x}" cy="166" rx="21" ry="25" fill="#fff9f3" stroke="${LINE}" stroke-width="3"/>
  <g data-part="pupil${side}"><ellipse cx="${x}" cy="169" rx="13" ry="17" fill="#47334e"/>
    <circle cx="${x - 5}" cy="160" r="5" fill="#fff"/><circle cx="${x + 5}" cy="176" r="2" fill="#fff"/></g></g>`;

function art({ fur, mouth }) {
  const rear = [
    [1, "M133 277 C93 282 67 285 48 307 C31 328 42 349 65 341", [[102, 289, 4.5], [77, 295, 4], [53, 313, 3.5], [52, 334, 3]]],
    [2, "M141 298 C113 321 87 335 79 359 C71 381 80 398 99 389", [[123, 325, 4.5], [103, 343, 4], [87, 365, 3.5], [88, 384, 3]]],
    [3, "M153 320 C140 347 119 372 119 394 C119 413 131 425 143 410", [[142, 349, 4.5], [130, 372, 4], [127, 393, 3.5]]],
  ];
  const front = "M165 291 C158 329 160 351 163 375 C165 396 174 407 183 397";
  const frontCups = [[165, 324, 4.5], [166, 348, 4], [169, 372, 3.5], [177, 390, 3]];
  return `<defs>
  <radialGradient id="${fur}" cx="45%" cy="30%" r="75%"><stop offset="0" stop-color="#bc9fe0"/><stop offset="1" stop-color="#8e68b6"/></radialGradient>
  <clipPath id="${mouth}"><path data-part="mouthClip"/></clipPath>
</defs>
<ellipse cx="200" cy="426" rx="165" ry="12" fill="#000" opacity="0.25"/>
<g data-part="root">
  <g data-part="tail">
    ${rear.map(([id, d, cups]) => ARM(id, d, cups, fur)).join("\n    ")}
    <g transform="translate(400 0) scale(-1 1)">${rear.map(([id, d, cups]) => ARM(9 - id, d, cups, fur)).join("\n    ")}</g>
  </g>
  <g data-part="body"><path d="M135 257 Q200 236 265 257 L271 314 Q200 353 129 314Z" fill="url(#${fur})" ${INK}/>
    <path d="M155 304 Q200 326 245 304" fill="none" stroke="${CREAM}" stroke-width="8" stroke-linecap="round" opacity="0.7"/></g>
  <g data-part="head">
    <path d="M85 192 C85 121 132 70 200 70 C268 70 315 121 315 192 Q315 239 278 269 Q200 300 122 269 Q85 239 85 192Z" fill="url(#${fur})" ${INK}/>
    <g data-part="earL"><path d="M116 128 Q126 111 141 105" fill="none" stroke="#e0c9f4" stroke-width="7" stroke-linecap="round" opacity="0.8"/></g>
    <g transform="translate(400 0) scale(-1 1)"><g data-part="earR"><g fill="#e0c9f4" opacity="0.85"><circle cx="119" cy="119" r="5"/><circle cx="135" cy="106" r="3.5"/><circle cx="112" cy="137" r="3"/></g></g></g>
    <ellipse cx="127" cy="212" rx="17" ry="10" fill="#d4a7dc" opacity="0.7"/>
    <ellipse cx="273" cy="212" rx="17" ry="10" fill="#d4a7dc" opacity="0.7"/>
    <ellipse data-part="muzzle" cx="200" cy="230" rx="50" ry="31" fill="#c7abe0"/>
    <path data-part="browL" d="M138 128 Q155 117 172 128" fill="none" stroke="${LINE}" stroke-width="5" stroke-linecap="round"/>
    <path data-part="browR" d="M228 128 Q245 117 262 128" fill="none" stroke="${LINE}" stroke-width="5" stroke-linecap="round"/>
    ${EYE("L", 155)}
    ${EYE("R", 245)}
    <path data-part="mouth" fill="#632c50" stroke="${LINE}" stroke-width="3" stroke-linejoin="round"/>
    <g clip-path="url(#${mouth})"><ellipse data-part="tongue" cx="200" fill="#f18f9e"/></g>
    <path data-part="lips" fill="none" stroke="${LINE}" stroke-width="3.5" stroke-linecap="round"/>
  </g>
  ${ARM(4, front, frontCups, fur, "legL")}
  <g transform="translate(400 0) scale(-1 1)">${ARM(5, front, frontCups, fur, "legR")}</g>
</g>`;
}

const LOOK = Object.freeze({
  name: "octopus", label: "Cartoon octopus", ink: LINE, paw: CREAM, art,
  views: { head: [35, 22, 330, 296], upper: [-10, 20, 420, 420] },
  pivots: { tail: "200 290", head: "200 268", ear: "135 125", browL: "155 125", browR: "245 125", leg: "165 300" },
  marks: { plaster: { x: 260, y: 110, r: 0, s: 0.85 } },
  eyeY: 166,
  tail: { amp: 0.2, hz: 0.6 },
  mouth: { y: 227, nose: 227, halfWidth: 25, depth: 30 },
  muzzle: { cy: 230, ry: 31, grow: 8, drop: 4 },
});

export class CartoonAvatar extends CartoonBase {
  constructor(node, opt = {}) {
    super(node, opt, LOOK);
  }
}
