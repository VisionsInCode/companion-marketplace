// A cartoon octopus drawn for this app: original artwork in plain SVG, with no outside files. The moving
// parts it shares with the other animals are in cartoon.mjs. It is a dumbo octopus: the fins on its head move
// like the other animals' ears, its two front arms do what their paws do, and the arms behind it sway like a tail.
import { CartoonBase } from "./cartoon.mjs";

const LINE = "#3a2346", LIGHT = "#e9c3f4", SUCKER = "#f6dcfb";
const INK = `stroke="${LINE}" stroke-width="4" stroke-linejoin="round"`;
// One arm: a thick line with a dark outline, and suckers along its inner side.
const ARM = (fur, d, suckers) => `<path d="${d}" fill="none" stroke="${LINE}" stroke-width="34" stroke-linecap="round"/>
  <path d="${d}" fill="none" stroke="url(#${fur})" stroke-width="26" stroke-linecap="round"/>
  ${suckers.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${SUCKER}" stroke="${LINE}" stroke-width="1.5"/>`).join("")}`;
const FIN = (fur) => `<path d="M118 112 C 98 74 62 56 46 66 C 30 78 44 116 104 142 Z" fill="url(#${fur})" ${INK}/>
  <path d="M104 116 C 88 92 68 80 58 84" fill="none" stroke="${LIGHT}" stroke-width="4" stroke-linecap="round" opacity="0.8"/>`;
const LEG = (fur) => ARM(fur, "M165 300 C 158 338 178 368 162 394 C 152 410 128 410 132 394", [[170, 336, 4.5], [172, 356, 4], [166, 376, 3.5]]);
const EYE = (side, x) => `<g data-part="eye${side}"><ellipse cx="${x}" cy="190" rx="22" ry="25" fill="#fff" stroke="${LINE}" stroke-width="3"/>
      <g data-part="pupil${side}"><ellipse cx="${x}" cy="193" rx="13" ry="16" fill="#1d1424"/>
        <circle cx="${x - 5}" cy="185" r="5" fill="#fff"/><circle cx="${x + 5}" cy="200" r="2" fill="#fff" opacity="0.8"/></g></g>`;

function art({ fur, mouth }) {
  return `<defs>
  <radialGradient id="${fur}" cx="50%" cy="30%" r="80%"><stop offset="0" stop-color="#d39cec"/><stop offset="1" stop-color="#9152b8"/></radialGradient>
  <clipPath id="${mouth}"><path data-part="mouthClip"/></clipPath>
</defs>
<ellipse cx="200" cy="426" rx="170" ry="12" fill="#000" opacity="0.25"/>
<g data-part="root">
  <g data-part="tail">
    ${ARM(fur, "M136 330 C 96 340 58 352 46 380 C 38 398 54 412 70 404", [[100, 342, 4], [70, 356, 3.5]])}
    ${ARM(fur, "M264 330 C 304 340 342 352 354 380 C 362 398 346 412 330 404", [[300, 342, 4], [330, 356, 3.5]])}
  </g>
  <g data-part="body">
    <path d="M128 262 C 110 300 112 360 124 410 L 276 410 C 288 360 290 300 272 262 Z" fill="url(#${fur})" ${INK}/>
    ${ARM(fur, "M126 370 C 112 396 92 410 80 404", [[104, 396, 3.5]])}
    ${ARM(fur, "M182 380 C 182 404 166 418 154 410", [[176, 404, 3.5]])}
    ${ARM(fur, "M218 380 C 218 404 234 418 246 410", [[224, 404, 3.5]])}
    ${ARM(fur, "M274 370 C 288 396 308 410 320 404", [[296, 396, 3.5]])}
  </g>
  <g data-part="head">
    <g data-part="earL">${FIN(fur)}</g>
    <g transform="translate(400 0) scale(-1 1)"><g data-part="earR">${FIN(fur)}</g></g>
    <path d="M200 52 C 290 52 330 128 326 196 C 322 262 278 298 200 298 C 122 298 78 262 74 196 C 70 128 110 52 200 52 Z" fill="url(#${fur})" ${INK}/>
    <g fill="${LIGHT}" opacity="0.75"><circle cx="160" cy="96" r="10"/><circle cx="236" cy="86" r="7"/><circle cx="262" cy="118" r="11"/><circle cx="130" cy="128" r="6"/><circle cx="200" cy="74" r="5"/></g>
    <ellipse cx="138" cy="232" rx="15" ry="9" fill="#ff8fb1" opacity="0.55"/>
    <ellipse cx="262" cy="232" rx="15" ry="9" fill="#ff8fb1" opacity="0.55"/>
    <ellipse data-part="muzzle" cx="200" cy="246" rx="34" ry="22" fill="${LIGHT}" opacity="0.55"/>
    <path data-part="browL" d="M136 148 Q 154 138 172 146" fill="none" stroke="${LINE}" stroke-width="5" stroke-linecap="round"/>
    <path data-part="browR" d="M228 146 Q 246 138 264 148" fill="none" stroke="${LINE}" stroke-width="5" stroke-linecap="round"/>
    ${EYE("L", 156)}
    ${EYE("R", 244)}
    <path data-part="mouth" fill="#4a1a34" stroke="${LINE}" stroke-width="3" stroke-linejoin="round"/>
    <g clip-path="url(#${mouth})"><ellipse data-part="tongue" cx="200" fill="#ec7a9a"/></g>
    <path data-part="lips" fill="none" stroke="${LINE}" stroke-width="3.5" stroke-linecap="round"/>
  </g>
  <g data-part="legL">${LEG(fur)}</g>
  <g transform="translate(400 0) scale(-1 1)"><g data-part="legR">${LEG(fur)}</g></g>
</g>`;
}

const LOOK = Object.freeze({
  name: "octopus",
  label: "Cartoon octopus",
  ink: LINE,
  paw: LIGHT,
  art,
  // The part of the drawing each view shows: x, y, width, height. The face view reaches down to the arms.
  views: { head: [24, 40, 352, 318], upper: [-10, 20, 420, 420] },
  pivots: { tail: "200 330", head: "200 292", ear: "112 120", browL: "154 144", browR: "246 144", leg: "165 304" },
  // Where a holiday hat's brim sits: the middle of the top of the head.
  crown: { x: 200, y: 66 },
  // Where a battle plaster sits on the head (see setMarks).
  marks: { plaster: { x: 260, y: 122, r: 0, s: 0.85 } },
  eyeY: 190,
  // The arms behind it sway slowly.
  tail: { amp: 0.25, hz: 0.5 },
  mouth: { y: 246, nose: 240, halfWidth: 20, depth: 24 },
  muzzle: { cy: 246, ry: 22, grow: 6, drop: 3 },
});

export class CartoonAvatar extends CartoonBase {
  constructor(node, opt = {}) {
    super(node, opt, LOOK);
  }
}
