// The moving parts shared by the cartoon animals drawn for this app (dog, cat, owl, rabbit, lion, bear,
// tiger, panda, mouse and octopus, each in its own .mjs file). Each animal is
// original artwork in plain SVG, with no outside files. It stands in for a TalkingHead avatar, so the page
// drives it through the same members (audioCtx, mtAvatar, animQueue, opt.update, playGesture,
// speakWithHands, setView, dispose …), and HeadAudio and the text lip-sync work unchanged.
//
// An animal gives its drawing and where its parts turn (its "look"). Every drawing has the same parts:
// root, tail, body, head, earL, earR, browL, browR, eyeL, eyeR, pupilL, pupilR, muzzle, mouth,
// mouthClip, tongue, lips, legL and legR.
import { LipsyncEn } from "../talkinghead/modules/lipsync-en.mjs";
import { plasterArt } from "./awards.mjs";

const SVG_NS = "http://www.w3.org/2000/svg";
const FRAME_MS = 1000 / 30;
const VISEMES = ["sil", "PP", "FF", "TH", "DD", "kk", "CH", "SS", "nn", "RR", "aa", "E", "I", "O", "U"];
// How far each mouth shape opens the jaw, rounds the lips and widens the mouth.
const SHAPES = {
  sil: [0, 0, 0], PP: [0, 0, 0], FF: [0.1, 0, 0.3], TH: [0.25, 0, 0.3], DD: [0.3, 0, 0.4],
  kk: [0.35, 0, 0.3], CH: [0.3, 0.6, 0], SS: [0.15, 0, 0.8], nn: [0.2, 0, 0.3], RR: [0.35, 0.5, 0],
  aa: [1, 0, 0.3], E: [0.6, 0, 0.8], I: [0.45, 0, 1], O: [0.75, 1, 0], U: [0.45, 1, 0],
};
const GESTURES = new Set(["handup", "thumbup", "thumbdown", "shrug", "namaste", "ok", "index"]);
const TALKING_HANDS_MS = 3000;
// While Copilot works quietly the animal thinks (paw at the chin, a thought bubble) or types on a laptop,
// holding a tool that matches the kind of work. The face view widens a little so the laptop shows.
const PROPS = ["search", "edit", "test"];
const BUSY_ZOOM = [-28, 0, 56, 42];
const ZOOM_HOLD_MS = 2500;
const TWITCH_MS = 360;
// With nothing going on the animal gets bored and plays a game or scrolls a phone, then grows sleepy and
// dozes off. The face view widens a little so the game or the phone shows. A poke wakes it with a start.
const REST_ZOOM = [-36, 0, 72, 60];
const WAKE_MS = 900;
// Holiday accessories, drawn on top of the head so they move with it. Each is drawn around the middle of its
// brim (0, 0), and `top` is how far it reaches above that. An animal says where its brim sits (look.crown).
const heart = (x, y, s, fill, ink) => `<path d="M${x} ${y + 9 * s} C${x - 16 * s} ${y - 2 * s} ${x - 11 * s} ${y - 17 * s} ${x} ${y - 8 * s} C${x + 11 * s} ${y - 17 * s} ${x + 16 * s} ${y - 2 * s} ${x} ${y + 9 * s} Z" fill="${fill}" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>`;
const flower = (x, y, c) => `<g>${[0, 1, 2, 3, 4].map((k) => `<circle cx="${r2(x + 6 * Math.cos(k * 1.2566 - 1.5708))}" cy="${r2(y + 6 * Math.sin(k * 1.2566 - 1.5708))}" r="5.5" fill="${c}" stroke="#2b2f3a" stroke-width="1.5"/>`).join("")}<circle cx="${x}" cy="${y}" r="4" fill="#f4b400"/></g>`;
export const HOLIDAY_ART = Object.freeze({
  // A Christmas elf's hat (tomteluva) flopping to one side.
  christmas: { top: 98, art: (ink) => `<path d="M-56 -2 C -46 -58 -4 -92 40 -86 C 66 -82 84 -62 90 -38 L 74 -32 C 66 -50 52 -60 36 -56 C 34 -36 46 -16 58 -2 Z" fill="#d7263d" stroke="${ink}" stroke-width="4" stroke-linejoin="round"/>
    <path d="M-30 -42 C -18 -62 6 -76 28 -77" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".3"/>
    <rect x="-66" y="-14" width="132" height="26" rx="13" fill="#fff" stroke="${ink}" stroke-width="4"/>
    <circle cx="86" cy="-34" r="14" fill="#fff" stroke="${ink}" stroke-width="4"/>` },
  // St Nicholas (6 December): a bishop's mitre with a gold cross.
  nicholas: { top: 112, art: (ink) => `<path d="M-40 0 L -46 -60 Q -30 -94 0 -108 Q 30 -94 46 -60 L 40 0 Z" fill="#c62828" stroke="${ink}" stroke-width="4" stroke-linejoin="round"/>
    <path d="M-30 -66 Q -16 -88 0 -96" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".25"/>
    <path d="M0 -84 V -40 M-15 -66 H 15" stroke="#f2c14e" stroke-width="8" stroke-linecap="round"/>
    <path d="M-42 -16 H 42 L 40 0 H -40 Z" fill="#f2c14e" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>` },
  // A Lucia crown: a lingonberry wreath with five candles.
  lucia: { top: 58, art: (ink, motion) => `${[-40, -20, 0, 20, 40].map((x) => `<rect x="${x - 5}" y="-34" width="10" height="38" rx="2" fill="#fffbea" stroke="${ink}" stroke-width="2.5"/>
      <path d="M${x} -36 V -40" stroke="${ink}" stroke-width="2"/>
      <path d="M${x} -56 C ${x + 7} -48 ${x + 6} -40 ${x} -40 C ${x - 6} -40 ${x - 7} -48 ${x} -56 Z" fill="#ffb300" stroke="#e07a00" stroke-width="1.5">${motion ? `<animateTransform attributeName="transform" type="scale" additive="sum" values="1 1;0.92 1.08;1.05 0.95;1 1" dur="${1.1 + (x + 40) / 200}s" repeatCount="indefinite"/>` : ""}</path>`).join("")}
    <path d="M-62 0 Q 0 14 62 0" fill="none" stroke="#2e7d32" stroke-width="16" stroke-linecap="round"/>
    ${[-54, -36, -18, 0, 18, 36, 54].map((x, i) => `<ellipse cx="${x}" cy="${r2(4 * (1 - (x / 62) ** 2))}" rx="9" ry="4.5" fill="#43a047" transform="rotate(${i % 2 ? 25 : -25} ${x} ${r2(4 * (1 - (x / 62) ** 2))})"/>`).join("")}
    ${[-45, -9, 27, 50].map((x) => `<circle cx="${x}" cy="${r2(8 * (1 - (x / 62) ** 2))}" r="3.5" fill="#c62828"/>`).join("")}` },
  // A party hat for New Year.
  newyear: { top: 104, art: (ink) => `<g transform="rotate(12)"><path d="M-36 0 L 0 -86 L 36 0 Z" fill="#7b61d9" stroke="${ink}" stroke-width="4" stroke-linejoin="round"/>
    ${[[-14, -18], [12, -32], [-4, -52], [16, -10], [4, -70], [-20, -6]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5" fill="#ffd166"/>`).join("")}
    <path d="M-36 0 Q 0 10 36 0" fill="none" stroke="#ffd166" stroke-width="7" stroke-linecap="round"/>
    <circle cx="0" cy="-90" r="10" fill="#ff6b8a" stroke="${ink}" stroke-width="3"/></g>` },
  // A headband with two hearts on springs, for Valentine's Day.
  valentine: { top: 80, art: (ink) => `<path d="M-30 -6 q -7 -8 0 -15 q 7 -8 0 -15 q -7 -8 0 -15 M30 -6 q 7 -8 0 -15 q -7 -8 0 -15 q 7 -8 0 -15" fill="none" stroke="${ink}" stroke-width="3" stroke-linecap="round"/>
    <path d="M-66 8 Q 0 -30 66 8" fill="none" stroke="#e5446d" stroke-width="8" stroke-linecap="round"/>
    ${heart(-30, -64, 1.35, "#ff4d6d", ink)}${heart(30, -64, 1.35, "#ff4d6d", ink)}` },
  // An Easter chick hatching from its egg.
  easter: { top: 78, art: (ink) => `<ellipse cx="0" cy="-26" rx="24" ry="22" fill="#ffd84a" stroke="${ink}" stroke-width="3"/>
    <circle cx="0" cy="-54" r="16" fill="#ffd84a" stroke="${ink}" stroke-width="3"/>
    <path d="M-2 -69 q 1 -9 6 -3 M2 -70 q 5 -8 9 1" fill="none" stroke="${ink}" stroke-width="2.5" stroke-linecap="round"/>
    <circle cx="-6" cy="-56" r="2.6" fill="${ink}"/><circle cx="6" cy="-56" r="2.6" fill="${ink}"/>
    <path d="M-5 -50 L 0 -43 L 5 -50 Z" fill="#f4a024" stroke="${ink}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M-30 -18 L -22 -28 L -14 -18 L -6 -30 L 2 -18 L 10 -30 L 18 -18 L 26 -28 L 30 -16 C 30 4 -30 4 -30 -18 Z" fill="#fff" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>` },
  // A Midsummer flower crown.
  midsummer: { top: 26, art: (ink) => `<path d="M-70 2 Q 0 -18 70 2" fill="none" stroke="#3a7d2c" stroke-width="7" stroke-linecap="round"/>
    ${[-62, -24, 14, 50].map((x) => `<ellipse cx="${x}" cy="${r2(-9 * (1 - (x / 70) ** 2) + 2)}" rx="8" ry="4" fill="#4caf50" transform="rotate(-20 ${x} ${r2(-9 * (1 - (x / 70) ** 2) + 2)})"/>`).join("")}
    ${[-52, -32, -11, 11, 32, 52].map((x, i) => flower(x, r2(-9 * (1 - (x / 70) ** 2) - 2), ["#ffffff", "#ff8fb1", "#6aa9ff", "#ffffff", "#ffd84a", "#ff8fb1"][i])).join("")}` },
  // A witch's hat for Halloween.
  halloween: { top: 122, art: (ink) => `<g transform="rotate(-8)"><ellipse cx="0" cy="-4" rx="80" ry="15" fill="#2c1f47" stroke="${ink}" stroke-width="4"/>
    <path d="M-40 -8 C -32 -46 -14 -86 22 -112 C 14 -84 20 -44 42 -8 Z" fill="#3b2a5c" stroke="${ink}" stroke-width="4" stroke-linejoin="round"/>
    <path d="M-39 -20 Q 0 -12 40 -20 L 41 -9 Q 0 -1 -40 -9 Z" fill="#f28c28" stroke="${ink}" stroke-width="2.5" stroke-linejoin="round"/>
    <rect x="-8" y="-21" width="16" height="13" rx="2" fill="none" stroke="#ffd166" stroke-width="3"/></g>` },
});
// Battle marks earned in recorded matches. The avatar wears only the plaster, drawn like the holiday hats; trophies
// and medals are shown on a shelf behind it (see awards.mjs). An animal says where the plaster sits (look.marks).
const WEARABLE = Object.freeze({ plaster: plasterArt });
const MARK_SPOTS = Object.freeze({ plaster: { x: 260, y: 122, r: 0, s: 0.85 } });
let drawings = 0;

const ease = (cur, target, dt, tau) => cur + (target - cur) * (1 - Math.exp(-dt / Math.max(1, tau)));
const r2 = (v) => Math.round(v * 100) / 100;
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const show = (el, v) => {
  el.setAttribute("opacity", r2(clamp01(v)));
  el.setAttribute("visibility", v < 0.005 ? "hidden" : "visible");
};

// The busy drawing, in the animal's own colours. It sits in front of the body, so it moves with the root.
function busyArt(L, fur) {
  const ink = L.ink, paw = L.paw;
  const arm = (d, w) => `<path d="${d}" fill="none" stroke="${ink}" stroke-width="${w + 8}" stroke-linecap="round"/>
    <path d="${d}" fill="none" stroke="url(#${fur})" stroke-width="${w}" stroke-linecap="round"/>`;
  const toes = (x, y) => `<path d="M${x - 6} ${y - 6} L${x - 6} ${y + 5} M${x + 6} ${y - 6} L${x + 6} ${y + 5}" stroke="${ink}" stroke-width="2.5" stroke-linecap="round"/>`;
  const typing = (side, x) => `<g data-busy="type${side}"><ellipse cx="${x}" cy="284" rx="20" ry="12" fill="${paw}" stroke="${ink}" stroke-width="4"/>${toes(x, 284)}</g>`;
  const hidden = `visibility="hidden" opacity="0"`;
  return `<g data-busy="think" ${hidden}>${arm("M160 300 Q 124 444 184 278", 30)}
    <g data-busy="thinkPaw"><ellipse cx="188" cy="272" rx="21" ry="13" transform="rotate(-25 188 272)" fill="${paw}" stroke="${ink}" stroke-width="4"/>
      <path d="M178 270 L183 279 M189 265 L194 274" stroke="${ink}" stroke-width="2.5" stroke-linecap="round"/></g></g>
  <g data-busy="propArm" ${hidden}>${arm("M236 300 Q 266 296 296 266", 22)}</g>
  <g data-busy="work" ${hidden}>
    ${typing("L", 160)}${typing("R", 240)}
    <rect x="112" y="288" width="176" height="118" rx="10" fill="#c9d1dc" stroke="${ink}" stroke-width="4"/>
    <g fill="#8e99a8"><ellipse cx="200" cy="356" rx="11" ry="9"/><circle cx="186" cy="342" r="4.5"/><circle cx="195" cy="335" r="4.5"/><circle cx="205" cy="335" r="4.5"/><circle cx="214" cy="342" r="4.5"/></g>
    <rect x="100" y="404" width="200" height="12" rx="6" fill="#9aa4b2" stroke="${ink}" stroke-width="3"/>
  </g>
  <g data-busy="propHand" ${hidden}>
    <g data-busy="search" ${hidden}>
      <path d="M0 0 L0 -34" stroke="${ink}" stroke-width="14" stroke-linecap="round"/>
      <path d="M0 0 L0 -34" stroke="#8a5a2b" stroke-width="8" stroke-linecap="round"/>
      <circle cx="0" cy="-56" r="21" fill="#d6efff" fill-opacity="0.55" stroke="${ink}" stroke-width="10"/>
      <circle cx="0" cy="-56" r="21" fill="none" stroke="#9aa6b4" stroke-width="5"/>
      <path d="M-11 -62 A 12 12 0 0 1 -2 -70" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/>
    </g>
    <g data-busy="edit" ${hidden}>
      <path d="M0 0 L0 -46" stroke="${ink}" stroke-width="15" stroke-linecap="round"/>
      <path d="M-9 -72 A 15 15 0 1 0 9 -72" fill="none" stroke="${ink}" stroke-width="15" stroke-linecap="round"/>
      <path d="M0 0 L0 -46" stroke="#b8c2cc" stroke-width="9" stroke-linecap="round"/>
      <path d="M-9 -72 A 15 15 0 1 0 9 -72" fill="none" stroke="#b8c2cc" stroke-width="9" stroke-linecap="round"/>
    </g>
    <g data-busy="test" ${hidden}>
      <rect x="-10" y="-70" width="20" height="70" rx="10" fill="#eef7ff" fill-opacity="0.85" stroke="${ink}" stroke-width="3.5"/>
      <rect x="-7" y="-34" width="14" height="31" rx="7" fill="#5fd35f"/>
      <g fill="#fff" opacity="0.85"><circle data-busy="bub0" cx="-2" cy="-10" r="2.4"/><circle data-busy="bub1" cx="2.5" cy="-18" r="2.4"/><circle data-busy="bub2" cx="-1" cy="-26" r="2.4"/></g>
      <rect x="-13" y="-74" width="26" height="7" rx="3" fill="#eef7ff" stroke="${ink}" stroke-width="3"/>
    </g>
    <ellipse cx="300" cy="262" rx="15" ry="13" fill="${paw}" stroke="${ink}" stroke-width="4"/>
  </g>
  <g data-busy="bubble" ${hidden}>
    <circle cx="322" cy="124" r="4.5" fill="#fff" stroke="${ink}" stroke-width="3"/>
    <circle cx="334" cy="104" r="6.5" fill="#fff" stroke="${ink}" stroke-width="3"/>
    <ellipse cx="352" cy="68" rx="26" ry="19" fill="#fff" stroke="${ink}" stroke-width="3"/>
    <g fill="${ink}"><circle data-busy="dot0" cx="340" cy="68" r="3.6"/><circle data-busy="dot1" cx="352" cy="68" r="3.6"/><circle data-busy="dot2" cx="364" cy="68" r="3.6"/></g>
  </g>`;
}

// The resting drawing: a handheld game with a jumping hero, a phone with a feed, and the Zzz of sleep.
// It sits in front of the busy drawing. The screens are clipped, so only their inner groups move.
function restArt(L, fur) {
  const ink = L.ink, paw = L.paw;
  const hidden = `visibility="hidden" opacity="0"`;
  const pawAt = (key, x, y) => `<g data-rest="${key}"><ellipse cx="${x}" cy="${y}" rx="17" ry="11" fill="${paw}" stroke="${ink}" stroke-width="4"/>
    <path d="M${x - 5} ${y - 5} L${x - 5} ${y + 4} M${x + 5} ${y - 5} L${x + 5} ${y + 4}" stroke="${ink}" stroke-width="2.5" stroke-linecap="round"/></g>`;
  const post = (j) => {
    const y = 280 + 30 * j, c = ["#ff9f7a", "#7ac8ff", "#b9e07a"][j % 3];
    return `<circle cx="248" cy="${y + 5}" r="3" fill="${c}"/><rect x="253" y="${y + 3}" width="20" height="3" rx="1.5" fill="#c3c9d4"/>
      <rect x="245" y="${y + 11}" width="32" height="14" rx="2" fill="${c}"/>`;
  };
  const z = (i) => `<g data-rest="z${i}" ${hidden}>
    <path d="M-6 -6 H6 L-6 6 H6" fill="none" stroke="${ink}" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M-6 -6 H6 L-6 6 H6" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></g>`;
  return `<defs><clipPath id="${fur}-scr"><rect x="171" y="293" width="58" height="40" rx="3"/></clipPath>
    <clipPath id="${fur}-feed"><rect x="243" y="280" width="36" height="60" rx="3"/></clipPath></defs>
  <g data-rest="game" ${hidden}>
    <rect x="126" y="280" width="148" height="66" rx="24" fill="#7b61d9" stroke="${ink}" stroke-width="4"/>
    <rect x="166" y="288" width="68" height="50" rx="6" fill="#3b3550" stroke="${ink}" stroke-width="3"/>
    <rect x="171" y="293" width="58" height="40" rx="3" fill="#a3e38c"/>
    <g clip-path="url(#${fur}-scr)" fill="#2f5d2a">
      <rect x="171" y="326" width="58" height="2"/>
      <g data-rest="block"><rect x="0" y="319" width="7" height="7"/></g>
      <g data-rest="hero"><rect x="183" y="317" width="7" height="9"/><rect x="186" y="319" width="2" height="2" fill="#a3e38c"/></g>
    </g>
    <path d="M139 315 H153 M146 308 V322" stroke="${ink}" stroke-width="6" stroke-linecap="round"/>
    <circle cx="252" cy="320" r="5" fill="#ff6b8a" stroke="${ink}" stroke-width="2.5"/>
    <circle cx="263" cy="308" r="5" fill="#ffd166" stroke="${ink}" stroke-width="2.5"/>
    ${pawAt("thumbL", 146, 336)}${pawAt("thumbR", 256, 336)}
  </g>
  <g data-rest="phone" ${hidden}><g transform="rotate(-8 261 310)">
    <rect x="238" y="272" width="46" height="76" rx="9" fill="#2b2f3a" stroke="${ink}" stroke-width="4"/>
    <rect x="243" y="280" width="36" height="60" rx="3" fill="#f4f6fb"/>
    <g clip-path="url(#${fur}-feed)"><g data-rest="feed">${[0, 1, 2, 3, 4].map(post).join("")}</g></g>
    ${pawAt("hold", 284, 336)}${pawAt("swipe", 258, 330)}
  </g></g>
  <g data-rest="zzz" ${hidden}>${z(0)}${z(1)}${z(2)}</g>`;
}

// How the resting animal holds its head: looking down at the game or the phone, drooping when sleepy, and
// leaning over with its ears laid back when asleep.
function restPose(stage, device, p) {
  if (stage === "bored") {
    p.gazeY = 6; p.dy = 3; p.browL = p.browR = 2; p.tailAmp = 4; p.tailHz = 0.7;
    if (device === "phone") { p.gazeX = 4; p.tilt = 4; }
  } else if (stage === "sleepy") {
    p.squint = 0.55; p.earL = p.earR = -8; p.browL = p.browR = 3; p.dy = 3; p.tilt = 3; p.tailAmp = 3; p.tailHz = 0.5;
  } else if (stage === "asleep") {
    p.tilt = -8; p.dy = 6; p.earL = p.earR = -12; p.squint = 0.55; p.tailAmp = 1; p.tailHz = 0.3;
  }
}

// Where the busy animal looks and how it holds its head. The tool is held on the viewer's right.
function busyPose(state, prop, p) {
  if (state === "thinking") { p.gazeY = -6; p.gazeX = 2; p.browR = -6; p.browL = -2; p.tilt = 5; return; }
  p.gazeY = 5;
  if (prop === "search") { p.gazeX = 4; p.gazeY = -2; }
  else if (prop === "edit") p.gazeX = 3;
  else if (prop === "test") { p.gazeX = 4; p.gazeY = -3; }
}

// Where a gesture holds the pose. a is the side the gesture uses; b is the other side. A positive ear
// angle lifts the ear; a negative one lays it back.
function gesturePose(name, a, b, p) {
  const lean = a === "L" ? -1 : 1;
  switch (name) {
    case "handup": p[`paw${a}`] = 135; p[`ear${a}`] = 14; p.tilt = 6 * lean; p.squint = 0.3; p.tailAmp = 18; p.tailHz = 2.4; break;
    case "thumbup": p.earL = p.earR = 16; p.browL = p.browR = -5; p.squint = 0.55; p.tailAmp = 30; p.tailHz = 4.5; break;
    case "thumbdown": p.earL = p.earR = -14; p.browTilt = 14; p.browL = p.browR = 2; p.dy = 7; p.gazeY = 4; p.tailAmp = 3; p.tailHz = 0.6; break;
    case "shrug": p.tilt = 12 * lean; p[`ear${a}`] = 22; p[`ear${b}`] = -4; p[`brow${a}`] = -8; p.pawL = p.pawR = 16; break;
    case "namaste": p.pawL = p.pawR = -22; p.dy = 6; p.squint = 0.8; p.earL = p.earR = -4; break;
    case "ok": p.squint = 0.45; p.earL = p.earR = 6; p.tailAmp = 18; p.tailHz = 2.4; break;
    case "index": p[`paw${a}`] = 70; p[`ear${a}`] = 20; p.browL = p.browR = -5; p.tilt = 4 * lean; break;
  }
}

// The moving part of a gesture, k ms after it started. Every movement is zero at k = 0.
function gestureMotion(name, a, k) {
  const m = { dy: 0, hop: 0, pawL: 0, pawR: 0 };
  if (name === "handup") m[`paw${a}`] = 14 * Math.sin(k / 110);
  else if (name === "thumbup") m.hop = 7 * Math.abs(Math.sin(k / 170));
  else if (name === "ok") m.dy = 7 * Math.sin((Math.min(k, 1300) / 1300) * 4 * Math.PI);
  else if (name === "index") m[`paw${a}`] = 6 * Math.sin(k / 180);
  return m;
}

export class CartoonBase {
  constructor(node, opt, look) {
    this.node = node;
    this.look = look;
    this.opt = { ...opt };
    this.viewName = opt?.cameraView === "upper" ? "upper" : "head";
    this.avatar = null;
    // Small helper animals never talk, so they need no sound of their own.
    this.audioCtx = opt?.quiet ? null : new AudioContext();
    this.mtAvatar = Object.fromEntries(VISEMES.map((v) => [`viseme_${v}`, { value: 0, newvalue: null, needsUpdate: false }]));
    this.lipsync = { en: new LipsyncEn() };
    this.animQueue = [];
    this.animClock = 0;
    this.isSpeaking = false;
    this.stateName = "idle";
    this.gesture = null;
    this.gestureTimeout = null;
    this.isRunning = true;
    this.mouth = { open: 0, round: 0, wide: 0 };
    this.pose = { tilt: 0, dy: 0, earL: 0, earR: 0, browL: 0, browR: 0, browTilt: 0, pawL: 0, pawR: 0, squint: 0, gazeX: 0, gazeY: 0, tailAmp: 8, tailHz: 1.1 };
    this.motion = { dy: 0, hop: 0, pawL: 0, pawR: 0 };
    this._fading = null;
    this._env = 0;
    this._moveMs = 800;
    this._talk = 0;
    this._tail = 0;
    this._gaze = [0, 0];
    this._gazeTarget = [0, 0];
    this._nextGaze = 1500;
    this._holdGazeUntil = 0;
    this._blinkAt = -1000;
    this._nextBlink = 2000;
    this._box = [...look.views[this.viewName]];
    // Busy: the page says when Copilot thinks or works. A long wait brings a yawn or a stretch.
    this.busy = { state: null, prop: "", since: null, nextLong: null, held: null };
    this.propHoldMs = 2000;
    this.busyStats = { twitches: 0, yawns: 0, stretches: 0 };
    this.longWaitMs = 60000;
    this.longGapMs = [25000, 40000];
    this.longActMs = 2400;
    this._act = false;
    this._actAt = -Infinity;
    this._think = 0;
    this._work = 0;
    this._tools = Object.fromEntries(PROPS.map((k) => [k, 0]));
    this._propEnv = 0;
    this._zoom = 0;
    this._long = null;
    this._yawn = 0;
    this._stretch = 0;
    this._twitchAt = -Infinity;
    this._twitchSide = "R";
    this._calm = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? 0.3 : 1;
    // Rest: the page says when nothing is going on. The times count from the last thing that happened.
    this.rest = { on: false, since: null, nextYawn: null, stage: "awake" };
    this.restStats = { bouts: 0, yawns: 0, naps: 0, wakes: 0 };
    this.restBoredMs = 30000;
    this.restSleepyMs = 120000;
    this.restSleepMs = 180000;
    this.boredSwitchMs = 25000;
    // An animal given restNapMs (a helper waiting for a follow-up) naps that long, wakes to play for restPlayMs
    // and naps again. Without it (the main avatar) a sleeping animal stays asleep until something happens.
    this.restNapMs = opt?.restNapMs > 0 ? opt.restNapMs : 0;
    this.restPlayMs = opt?.restPlayMs > 0 ? opt.restPlayMs : 90000;
    this.sleepyYawnGapMs = [9000, 14000];
    this._game = 0;
    this._phone = 0;
    this._sleepy = 0;
    this._asleep = 0;
    this._restZoom = 0;
    this._wakeAt = -Infinity;
    this._breath = 0;
    // The holiday accessory on the head, if any (see setHoliday).
    this.holiday = null;
    this._hat = null;
    this._hatTop = 0;
    // The battle plaster being worn, if any (see setMarks).
    this._marks = {};
    this._marksKey = "[null]";

    const n = ++drawings, fur = `cartoon-${look.name}-fur-${n}`;
    this.svg = document.createElementNS(SVG_NS, "svg");
    this.svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    this.svg.setAttribute("role", "img");
    this.svg.setAttribute("aria-label", look.label);
    this.svg.style.cssText = "display:block;width:100%;height:100%";
    this.svg.innerHTML = look.art({ fur, mouth: `cartoon-${look.name}-mouth-${n}` });
    this.parts = Object.fromEntries([...this.svg.querySelectorAll("[data-part]")].map((el) => [el.dataset.part, el]));
    this.parts.root.insertAdjacentHTML("beforeend", busyArt(look, fur));
    // The laptop screen's light on the face: soft at the edges, so it tints the muzzle without a visible outline.
    this.svg.insertAdjacentHTML("afterbegin", `<defs><radialGradient id="${fur}-glow"><stop offset="0" stop-color="#9edcff" stop-opacity="1"/><stop offset="1" stop-color="#9edcff" stop-opacity="0"/></radialGradient></defs>`);
    const glow = document.createElementNS(SVG_NS, "ellipse");
    for (const [k, v] of Object.entries({ "data-busy": "glow", cx: 200, cy: look.mouth.y + 10, rx: 78, ry: 40, fill: `url(#${fur}-glow)`, opacity: 0, visibility: "hidden" })) glow.setAttribute(k, v);
    this.parts.head.appendChild(glow);
    this.busyParts = Object.fromEntries([...this.svg.querySelectorAll("[data-busy]")].map((el) => [el.dataset.busy, el]));
    this.parts.root.insertAdjacentHTML("beforeend", restArt(look, fur));
    this.restParts = Object.fromEntries([...this.svg.querySelectorAll("[data-rest]")].map((el) => [el.dataset.rest, el]));
    this.setHoliday(opt?.holiday);
    node.appendChild(this.svg);
    this._draw(0);

    this._last = null;
    this._tick = this._tick.bind(this);
    this._raf = requestAnimationFrame(this._tick);
  }

  // Nothing to download: the drawing is ready at once.
  async showAvatar(avatar) {
    this.avatar = { ...avatar };
  }

  convertRange(value, r1, r2v) {
    return ((value - r1[0]) * (r2v[1] - r2v[0])) / (r1[1] - r1[0]) + r2v[0];
  }

  lipsyncPreProcessText(s, lang) {
    return (this.lipsync[lang] ?? this.lipsync.en).preProcessText(s);
  }

  lipsyncWordsToVisemes(word, lang) {
    return (this.lipsync[lang] ?? this.lipsync.en).wordsToVisemes(word);
  }

  lookAtCamera(ms) {
    this._holdGazeUntil = this.animClock + ms;
  }

  setView(view) {
    this.viewName = view === "upper" ? "upper" : "head";
  }

  // Puts on the accessory for a holiday (a key of HOLIDAY_ART), or takes it off with anything else.
  // The view widens upwards while it is on, so a tall hat is not cut off.
  setHoliday(id) {
    const next = typeof id === "string" && Object.hasOwn(HOLIDAY_ART, id) ? id : null;
    if (next === this.holiday) return;
    this._hat?.remove();
    this._hat = null;
    this._hatTop = 0;
    this.holiday = next;
    if (!next) return;
    const c = this.look.crown ?? { x: 200, y: 90, s: 1 }, s = c.s ?? 1;
    const g = document.createElementNS(SVG_NS, "g");
    g.setAttribute("data-holiday", next);
    g.setAttribute("transform", `translate(${c.x ?? 200} ${c.y}) scale(${s})`);
    g.innerHTML = HOLIDAY_ART[next].art(this.look.ink, this._calm === 1);
    this.parts.head.appendChild(g);
    this._hat = g;
    this._hatTop = HOLIDAY_ART[next].top * s;
  }

  // How far the view grows upwards for the accessory, in drawing units.
  _hatRoom(view) {
    if (!this._hat) return 0;
    return Math.max(0, view[1] - ((this.look.crown?.y ?? 90) - this._hatTop) + 8);
  }

  _markSpot(kind) {
    return { ...MARK_SPOTS[kind], ...(this.look.marks?.[kind] ?? {}) };
  }

  // Wears the battle marks the page chose, each { id, kind }: only a plaster is worn, the first one listed, on the
  // head under any holiday hat. Anything else is ignored, and an empty list takes it off.
  setMarks(list) {
    const want = {};
    for (const m of Array.isArray(list) ? list : []) {
      if (!m || typeof m.id !== "string" || !m.id || !Object.hasOwn(WEARABLE, m.kind) || want[m.kind]) continue;
      want[m.kind] = { id: m.id, kind: m.kind };
    }
    const key = JSON.stringify(Object.keys(WEARABLE).map((kind) => want[kind] ?? null));
    if (key === this._marksKey) return;
    this._marksKey = key;
    for (const g of Object.values(this._marks)) g.remove();
    this._marks = {};
    for (const m of Object.values(want)) {
      const at = this._markSpot(m.kind), g = document.createElementNS(SVG_NS, "g");
      g.setAttribute("data-mark", m.id);
      g.setAttribute("data-mark-kind", m.kind);
      g.setAttribute("transform", `translate(${at.x} ${at.y}) rotate(${at.r ?? 0}) scale(${at.s ?? 1})`);
      g.setAttribute("style", "cursor:pointer");
      g.innerHTML = WEARABLE[m.kind](this.look.ink);
      if (this._hat) this.parts.head.insertBefore(g, this._hat); else this.parts.head.appendChild(g);
      this._marks[m.kind] = g;
    }
  }

  marksInfo() {
    return Object.fromEntries(Object.entries(this._marks).map(([kind, g]) => [kind, g.getAttribute("data-mark")]));
  }

  // state is "thinking", "working" or null; prop is "search", "edit", "test" or "". newTool twitches an ear.
  setBusy(state, prop = "", newTool = false) {
    const B = this.busy;
    const s = state === "thinking" || state === "working" ? state : null;
    if (!s) {
      Object.assign(B, { state: null, prop: "", since: null, nextLong: null, held: null });
      this._long = null;
      return;
    }
    if (!B.state) { B.since = this.animClock; B.nextLong = null; }
    B.state = s;
    B.prop = s === "working" && PROPS.includes(prop) ? prop : "";
    if (B.prop) B.held = { prop: B.prop, until: this.animClock + this.propHoldMs };
    if (newTool && s === "working") {
      this._twitchAt = this.animClock;
      this._twitchSide = this._twitchSide === "L" ? "R" : "L";
      this.busyStats.twitches++;
    }
  }

  // Most tools end in a split second, so the last prop stays in the paw a little longer unless a new tool starts.
  _shownBusy(t) {
    const B = this.busy;
    if (B.state && !B.prop && B.held && t < B.held.until) return { state: "working", prop: B.held.prop };
    return { state: B.state, prop: B.prop };
  }

  busyInfo() {
    const tools = Object.fromEntries(PROPS.map((k) => [k, r2(this._tools[k])]));
    return {
      state: this.busy.state, prop: this.busy.prop, shownProp: this._shownBusy(this.animClock).prop, active: this._act, ...this.busyStats, long: this._long?.kind ?? null,
      think: r2(this._think), work: r2(this._work), tools, yawn: r2(this._yawn), stretch: r2(this._stretch), zoom: r2(this._zoom),
    };
  }

  // on is true while nothing is going on. Turning it off, or a poke, wakes the animal and restarts the clock.
  setRest(on) {
    const R = this.rest;
    if (!!on === R.on) return;
    if (!on) this._wake();
    R.on = !!on;
    R.since = on ? this.animClock : null;
    R.nextYawn = null;
  }

  poke() {
    if (!this.rest.on) return;
    this._wake();
    this.rest.since = this.animClock;
    this.rest.nextYawn = null;
  }

  _wake() {
    const R = this.rest;
    if (R.stage === "sleepy" || R.stage === "asleep") {
      this._wakeAt = this.animClock;
      this.restStats.wakes++;
      R.stage = "awake";
    }
  }

  _restStage(t) {
    const R = this.rest;
    if (!R.on || R.since === null) return "awake";
    const quiet = t - R.since;
    if (quiet >= this.restSleepMs) {
      return this.restNapMs && (quiet - this.restSleepMs) % (this.restNapMs + this.restPlayMs) >= this.restNapMs ? "bored" : "asleep";
    }
    if (quiet >= this.restSleepyMs) return "sleepy";
    if (quiet >= this.restBoredMs) return "bored";
    return "awake";
  }

  // When the current bored spell began: the first after restBoredMs of quiet, later ones at the end of each nap.
  _boredSince(t) {
    const R = this.rest, quiet = t - R.since;
    if (!this.restNapMs || quiet < this.restSleepMs) return R.since + this.restBoredMs;
    const cycle = this.restNapMs + this.restPlayMs;
    return R.since + this.restSleepMs + Math.floor((quiet - this.restSleepMs) / cycle) * cycle + this.restNapMs;
  }

  _setRestStage(stage, t) {
    const R = this.rest;
    if (stage === R.stage) return;
    if (stage === "bored") this.restStats.bouts++;
    if (stage === "asleep") this.restStats.naps++;
    // Waking from a nap to play again gives the same small start as a poke.
    if (R.stage === "asleep" && stage === "bored") {
      this._wakeAt = t;
      this.restStats.wakes++;
    }
    R.stage = stage;
  }

  // The first bored spell plays the game; after that the game and the phone take turns.
  _restDevice(t) {
    const R = this.rest;
    if (R.stage !== "bored") return null;
    const spell = Math.max(0, Math.floor((t - this._boredSince(t)) / this.boredSwitchMs));
    return (spell + this.restStats.bouts - 1) % 2 ? "phone" : "game";
  }

  restInfo() {
    return {
      on: this.rest.on, stage: this.rest.stage, device: this._restDevice(this.animClock), ...this.restStats,
      game: r2(this._game), phone: r2(this._phone), sleepy: r2(this._sleepy), asleep: r2(this._asleep), yawn: r2(this._yawn),
    };
  }

  playGesture(name, dur = 3, mirror = false, ms = 1000) {
    if (!GESTURES.has(name)) return;
    if (this.gestureTimeout) { clearTimeout(this.gestureTimeout); this.gestureTimeout = null; }
    for (const a of this.animQueue) if (a.template?.name === "talkinghands") a.ts = a.ts.map(() => 0);
    this.gesture = { name, mirror: !!mirror, t0: this.animClock };
    this._moveMs = ms;
    if (dur && Number.isFinite(dur)) this.gestureTimeout = setTimeout(() => this.stopGesture(ms), 1000 * dur);
  }

  stopGesture(ms = 1000) {
    if (this.gestureTimeout) { clearTimeout(this.gestureTimeout); this.gestureTimeout = null; }
    if (!this.gesture) return;
    this._fading = this.gesture;
    this.gesture = null;
    this._moveMs = ms;
  }

  // Paws that bounce a little while talking, as TalkingHead's free hand movements.
  speakWithHands(delay = 0, prob = 0.5) {
    if (this.gesture || Math.random() > prob) return;
    const t = this.animClock + delay;
    this.animQueue.push({ template: { name: "talkinghands" }, ts: [t, t + TALKING_HANDS_MS], vs: {} });
  }

  resetLips() {
    for (const m of Object.values(this.mtAvatar)) Object.assign(m, { value: 0, newvalue: 0, needsUpdate: false });
    Object.assign(this.mouth, { open: 0, round: 0, wide: 0 });
  }

  render() {
    if (this.isRunning) this._draw(0);
  }

  dispose() {
    this.isRunning = false;
    cancelAnimationFrame(this._raf);
    if (this.gestureTimeout) { clearTimeout(this.gestureTimeout); this.gestureTimeout = null; }
    this.gesture = null;
    this._fading = null;
    this.animQueue = [];
    this.svg.remove();
  }

  _tick(now) {
    if (!this.isRunning) return;
    this._raf = requestAnimationFrame(this._tick);
    if (this._last === null) { this._last = now; return; }
    const dt = now - this._last;
    if (dt < FRAME_MS - 2) return;
    this._last = now;
    this.animClock += dt;
    this.opt.update?.(dt);
    this._draw(Math.min(dt, 100));
  }

  // Mouth shapes from the sound (HeadAudio writes mtAvatar) and from the text (queued in animQueue).
  _visemes(t) {
    const vals = {};
    for (const v of VISEMES) {
      const m = this.mtAvatar[`viseme_${v}`];
      if (m.needsUpdate) { m.value = Number(m.newvalue) || 0; m.needsUpdate = false; }
      vals[v] = m.value;
    }
    let hands = null;
    this.animQueue = this.animQueue.filter((a) => {
      const ts = a.ts ?? [];
      if (t >= ts[ts.length - 1]) return false;
      if (!(t >= ts[0])) return true;
      if (a.template?.name === "viseme") {
        for (const [key, arr] of Object.entries(a.vs ?? {})) {
          const v = key.slice(7), level = Number(arr?.[1]) || 0;
          const x = t < ts[1] ? (t - ts[0]) / Math.max(1, ts[1] - ts[0]) : 1 - (t - ts[1]) / Math.max(1, ts[2] - ts[1]);
          if (v in vals) vals[v] = Math.max(vals[v], level * x);
        }
      } else if (a.template?.name === "talkinghands") hands = a;
      return true;
    });
    return { vals, hands };
  }

  // After a minute of quiet work the animal yawns, then stretches, taking turns every half minute or so.
  // A sleepy animal at rest only yawns, every ten seconds or so.
  _longWait(t, act, sleepy, dt) {
    const B = this.busy, R = this.rest;
    if (act && B.since !== null) {
      B.nextLong ??= B.since + this.longWaitMs;
      if (!this._long && t >= B.nextLong) {
        const kind = this.busyStats.yawns > this.busyStats.stretches ? "stretch" : "yawn";
        this._long = { kind, t0: t };
        this.busyStats[kind === "yawn" ? "yawns" : "stretches"]++;
        const [lo, hi] = this.longGapMs;
        B.nextLong = t + this.longActMs + lo + Math.random() * (hi - lo);
      }
    }
    if (sleepy) {
      R.nextYawn ??= t + 600;
      if (!this._long && t >= R.nextYawn) {
        this._long = { kind: "yawn", t0: t };
        this.restStats.yawns++;
        const [lo, hi] = this.sleepyYawnGapMs;
        R.nextYawn = t + this.longActMs + lo + Math.random() * (hi - lo);
      }
    } else R.nextYawn = null;
    let yawn = 0, stretch = 0;
    if (this._long) {
      const k = (t - this._long.t0) / this.longActMs;
      if (k >= 1 || !(act || sleepy)) this._long = null;
      else {
        const x = clamp01(Math.min(k / 0.3, (1 - k) / 0.25)), s = x * x * (3 - 2 * x);
        if (this._long.kind === "yawn") yawn = s; else stretch = s;
      }
    }
    this._yawn = dt ? ease(this._yawn, yawn, dt, 120) : this._yawn;
    this._stretch = dt ? ease(this._stretch, stretch, dt, 120) : this._stretch;
  }

  _draw(dt) {
    const t = this.animClock, P = this.parts, L = this.look, at = L.pivots, B = this.busy, calm = this._calm;
    const { vals, hands } = this._visemes(t);
    const g = this.gesture, shown = g ?? this._fading;

    // Busy only while quiet: speaking or a gesture puts the laptop and the bubble away.
    const act = !!B.state && !this.isSpeaking && !g;
    this._act = act;
    if (act) this._actAt = t;
    // Rest only while nothing at all goes on; anything else restarts the clock and wakes a sleepy animal.
    const R = this.rest;
    if (R.on && (B.state || this.isSpeaking || g)) {
      this._wake();
      R.since = t;
    }
    const stage = this._restStage(t);
    this._setRestStage(stage, t);
    const device = this._restDevice(t), sleepyOn = stage === "sleepy" || stage === "asleep", asleepOn = stage === "asleep";
    this._game = ease(this._game, device === "game" ? 1 : 0, dt, 260);
    this._phone = ease(this._phone, device === "phone" ? 1 : 0, dt, 260);
    this._restZoom = ease(this._restZoom, device ? 1 : 0, dt, 450);
    this._sleepy = ease(this._sleepy, sleepyOn ? 1 : 0, dt, sleepyOn ? 600 : 150);
    this._asleep = ease(this._asleep, asleepOn ? 1 : 0, dt, asleepOn ? 900 : 150);
    const asleep = this._asleep;
    this._breath += dt / (480 + 1000 * asleep);
    const breath = Math.sin(this._breath);
    this._longWait(t, act, stage === "sleepy", dt);
    const yawn = this._yawn, stretch = this._stretch, still = 1 - stretch;

    let sum = 0, open = 0, round = 0, wide = 0;
    for (const v of VISEMES) {
      const x = vals[v];
      if (!(x > 0)) continue;
      sum += x; open += x * SHAPES[v][0]; round += x * SHAPES[v][1]; wide += x * SHAPES[v][2];
    }
    let openT = Math.min(1, open * 1.4), roundT = sum > 0.05 ? round / sum : 0, wideT = sum > 0.05 ? wide / sum : 0;
    if (yawn > 0.001) { openT = Math.max(openT, yawn); roundT += (0.6 - roundT) * yawn; wideT *= 1 - yawn; }
    // Asleep, a small round mouth opens a little with each slow breath.
    if (asleep > 0.01) { openT = Math.max(openT, 0.16 * asleep * Math.max(0, breath)); roundT += (1 - roundT) * asleep * (1 - yawn); }
    const mo = this.mouth;
    mo.open = ease(mo.open, openT, dt, 35);
    mo.round = ease(mo.round, roundT, dt, 35);
    mo.wide = ease(mo.wide, wideT, dt, 35);

    const target = { tilt: 0, dy: 0, earL: 0, earR: 0, browL: 0, browR: 0, browTilt: 0, pawL: 0, pawR: 0, squint: 0, gazeX: 0, gazeY: 0, tailAmp: this.isSpeaking ? 14 : 8, tailHz: this.isSpeaking ? 1.8 : 1.1 };
    const side = (x) => (x.mirror ? ["R", "L"] : ["L", "R"]);
    const S = this._shownBusy(t);
    if (g) gesturePose(g.name, ...side(g), target);
    else if (act) {
      busyPose(S.state, S.prop, target);
      target.squint = Math.max(target.squint, 0.85 * yawn, 0.6 * stretch);
      target.earL += 10 * (stretch - yawn);
      target.earR += 10 * (stretch - yawn);
      target.browL -= 4 * yawn;
      target.browR -= 4 * yawn;
      target.pawL = target.pawR = 150 * stretch;
      target.dy -= 4 * stretch;
    } else if (R.on) {
      restPose(stage, device, target);
      target.squint = Math.max(target.squint, 0.85 * yawn);
      target.earL -= 10 * yawn;
      target.earR -= 10 * yawn;
      target.browL -= 4 * yawn;
      target.browR -= 4 * yawn;
    }
    const tau = shown ? Math.max(60, this._moveMs / 3) : 160;
    for (const k of Object.keys(target)) this.pose[k] = ease(this.pose[k], target[k], dt, k.startsWith("tail") ? 400 : tau);
    this._env = ease(this._env, g ? 1 : 0, dt, Math.max(60, this._moveMs / 4));
    if (!g && this._fading && this._env < 0.01) this._fading = null;
    this.motion = shown ? gestureMotion(shown.name, side(shown)[0], t - shown.t0) : { dy: 0, hop: 0, pawL: 0, pawR: 0 };
    let handsEnv = 0, hk = 0;
    if (hands) { hk = t - hands.ts[0]; handsEnv = Math.max(0, Math.min(1, hk / 300, (hands.ts[1] - t) / 300)); }
    this._talk = ease(this._talk, this.isSpeaking ? 1 : 0, dt, 300);

    const workOn = act && S.state === "working";
    this._think = ease(this._think, act && S.state === "thinking" ? 1 : 0, dt, 200);
    this._work = ease(this._work, workOn ? 1 : 0, dt, 200);
    for (const k of PROPS) this._tools[k] = ease(this._tools[k], workOn && S.prop === k ? 1 : 0, dt, 200);
    this._propEnv = Math.max(...PROPS.map((k) => this._tools[k]));
    this._zoom = ease(this._zoom, t - this._actAt < ZOOM_HOLD_MS ? 1 : 0, dt, 450);
    const busy = Math.max(this._think, this._work);

    if (t >= this._nextBlink) { this._blinkAt = t; this._nextBlink = t + 2500 + Math.random() * 4000; }
    const bp = (t - this._blinkAt) / (160 + 300 * this._sleepy), blink = bp >= 0 && bp < 1 ? Math.sin(Math.PI * bp) : 0;
    if (t >= this._nextGaze) { this._nextGaze = t + 1200 + Math.random() * 2800; this._gazeTarget = [(Math.random() * 2 - 1) * 5, (Math.random() * 2 - 1) * 3]; }
    const hold = this.isSpeaking || t < this._holdGazeUntil, roam = 1 - 0.8 * Math.max(busy, this._game, this._phone, asleep);
    this._gaze = [
      ease(this._gaze[0], (hold ? 0 : this._gazeTarget[0] * roam) + this.pose.gazeX, dt, 60),
      ease(this._gaze[1], (hold ? 0 : this._gazeTarget[1] * roam) + this.pose.gazeY, dt, 60),
    ];

    // A short double flick of one ear each time a tool starts.
    let twL = 0, twR = 0;
    const tk = t - this._twitchAt;
    if (act && tk >= 0 && tk < TWITCH_MS) {
      const v = 18 * Math.abs(Math.sin((2 * Math.PI * tk) / TWITCH_MS));
      if (this._twitchSide === "L") twL = v; else twR = v;
    }

    // Nodding off: the head sinks slowly with the eyes closing, then snaps back up. A poke makes it jump.
    const nk = ((t - (R.since ?? 0)) % 6000) / 6000;
    const nod = (nk < 0.95 ? (nk / 0.95) ** 2 : (1 - nk) / 0.05) * this._sleepy * (1 - asleep) * (1 - yawn) * calm;
    const wk = (t - this._wakeAt) / WAKE_MS, jolt = wk >= 0 && wk < 1 ? Math.sin(Math.PI * wk) : 0;

    const p = this.pose, e = this._env, m = this.motion;
    const tilt = p.tilt + 1.5 * Math.sin(t / 1400) + this._talk * 2.5 * Math.sin(t / 650) + handsEnv * 4 * Math.sin(hk / 500) + 2 * calm * this._game * Math.sin(t / 300);
    const dy = p.dy + (1.2 + 2.4 * asleep) * breath - 2.5 * mo.open + e * m.dy + this._work * still * 1.2 * calm * Math.sin(t / 140) + 7 * nod;
    const flap = 4 * mo.open;
    this._tail += (dt / 1000) * p.tailHz * L.tail.hz * 2 * Math.PI;

    P.root.setAttribute("transform", `translate(0 ${r2(-e * m.hop - 6 * stretch - 8 * calm * jolt)})`);
    P.body.setAttribute("transform", `translate(200 422) scale(1 ${r2(1 + (0.012 + 0.03 * asleep) * breath)}) translate(-200 -422)`);
    P.tail.setAttribute("transform", `rotate(${r2(p.tailAmp * L.tail.amp * Math.sin(this._tail))} ${at.tail})`);
    P.head.setAttribute("transform", `rotate(${r2(tilt)} ${at.head}) translate(0 ${r2(dy)})`);
    P.earL.setAttribute("transform", `rotate(${r2(p.earL + 2 * Math.sin(t / 900) + flap + twL + 18 * jolt)} ${at.ear})`);
    P.earR.setAttribute("transform", `rotate(${r2(p.earR + 2 * Math.sin(t / 900 + 1) + flap + twR + 18 * jolt)} ${at.ear})`);
    P.browL.setAttribute("transform", `translate(0 ${r2(p.browL - 2 * mo.open - 8 * jolt)}) rotate(${r2(-p.browTilt)} ${at.browL})`);
    P.browR.setAttribute("transform", `translate(0 ${r2(p.browR - 2 * mo.open - 8 * jolt)}) rotate(${r2(p.browTilt)} ${at.browR})`);
    const shut = Math.max(blink, asleep, 0.8 * nod);
    const s = Math.max(0.06, (1 - 0.94 * shut) * (1 - 0.55 * p.squint * (1 - jolt)) * (1 + 0.15 * jolt));
    const eye = `matrix(1 0 0 ${r2(s)} 0 ${r2(L.eyeY * (1 - s))})`;
    P.eyeL.setAttribute("transform", eye);
    P.eyeR.setAttribute("transform", eye);
    const look = `translate(${r2(this._gaze[0])} ${r2(this._gaze[1])})`;
    P.pupilL.setAttribute("transform", look);
    P.pupilR.setAttribute("transform", look);
    P.legL.setAttribute("transform", `rotate(${r2(p.pawL + e * m.pawL + handsEnv * 12 * Math.max(0, Math.sin(hk / 260)))} ${at.leg})`);
    P.legR.setAttribute("transform", `rotate(${r2(p.pawR + e * m.pawR + handsEnv * 12 * Math.max(0, Math.sin(hk / 260 + Math.PI)))} ${at.leg})`);
    this._drawBusy(t, still, calm);
    this._drawRest(t, calm);

    // The lips are a "w" under the nose; the open mouth hangs from them, rounder for O and U, wider for E and I.
    const { y, nose, halfWidth, depth } = L.mouth;
    const h = depth * mo.open, hw = halfWidth * (1 + mo.open * (0.3 * mo.wide - 0.45 * mo.round));
    const top = `M${r2(200 - hw)} ${y + 2} Q${r2(200 - hw / 2)} ${y + 14} 200 ${y} Q${r2(200 + hw / 2)} ${y + 14} ${r2(200 + hw)} ${y + 2}`;
    const shape = `${top} C${r2(200 + hw)} ${r2(y + 2 + h)} ${r2(200 + hw / 2)} ${r2(y + 8 + h)} 200 ${r2(y + 8 + h)} C${r2(200 - hw / 2)} ${r2(y + 8 + h)} ${r2(200 - hw)} ${r2(y + 2 + h)} ${r2(200 - hw)} ${y + 2} Z`;
    P.mouth.setAttribute("d", shape);
    P.mouth.setAttribute("visibility", h > 1.5 ? "visible" : "hidden");
    P.mouthClip.setAttribute("d", shape);
    P.tongue.setAttribute("cy", r2(y + 8 + h * 0.85));
    P.tongue.setAttribute("rx", r2(hw * 0.55));
    P.tongue.setAttribute("ry", r2(Math.max(0.5, h * 0.4)));
    P.lips.setAttribute("d", `M200 ${nose} L200 ${y} ${top}`);
    P.muzzle.setAttribute("ry", r2(L.muzzle.ry + L.muzzle.grow * mo.open));
    P.muzzle.setAttribute("cy", r2(L.muzzle.cy + L.muzzle.drop * mo.open));

    const view = L.views[this.viewName], head = this.viewName === "head";
    const zb = head ? this._zoom : 0, zr = head ? this._restZoom * (1 - zb) : 0;
    const room = this._hatRoom(view), aspect = view[2] / view[3];
    const hat = [-room * aspect / 2, -room, room * aspect, room];
    const goal = view.map((v, i) => v + zb * BUSY_ZOOM[i] + zr * REST_ZOOM[i] + hat[i]);
    this._box = this._box.map((v, i) => (dt ? ease(v, goal[i], dt, 180) : v));
    this.svg.setAttribute("viewBox", this._box.map(r2).join(" "));
  }

  // The thinking arm and bubble, the laptop with its typing paws, and the tool in the other paw.
  _drawBusy(t, still, calm) {
    const P = this.parts, Q = this.busyParts, tools = this._tools, hands = Math.max(this._game, this._phone);
    show(P.legL, 1 - Math.max(this._think, this._work, hands) * still);
    show(P.legR, 1 - Math.max(this._work, hands) * still);

    show(Q.think, this._think * still);
    if (this._think > 0.005) Q.thinkPaw.setAttribute("transform", `translate(0 ${r2(2 * calm * Math.sin(t / 240))})`);
    show(Q.bubble, this._think);
    for (let i = 0; i < 3; i++) {
      const v = Math.max(0, Math.sin(t / 220 - i * 0.9));
      Q[`dot${i}`].setAttribute("opacity", r2(0.35 + 0.65 * v));
      Q[`dot${i}`].setAttribute("transform", `translate(0 ${r2(-2 * calm * v)})`);
    }

    show(Q.work, this._work);
    show(Q.glow, Math.max(0.3 * this._work, 0.25 * this._game, 0.2 * this._phone));
    const tap = (ph) => `translate(0 ${r2(-5 * calm * Math.max(0, Math.sin(t / 75 + ph)))})`;
    Q.typeL.setAttribute("transform", tap(0));
    Q.typeR.setAttribute("transform", tap(Math.PI));
    show(Q.typeL, still);
    show(Q.typeR, (1 - this._propEnv) * still);

    show(Q.propArm, this._work * this._propEnv * still);
    show(Q.propHand, this._work * this._propEnv * still);
    const angle = { search: 30 + 8 * calm * Math.sin(t / 500), edit: 25 + 20 * calm * Math.sin(t / 260), test: 18 + 5 * calm * Math.sin(t / 420) };
    for (const k of PROPS) {
      show(Q[k], tools[k]);
      if (tools[k] > 0.005) Q[k].setAttribute("transform", `translate(300 262) rotate(${r2(angle[k])})`);
    }
    if (tools.test > 0.005) for (let i = 0; i < 3; i++) Q[`bub${i}`].setAttribute("cy", r2(-6 - ((t * 0.04 * calm + i * 8.7) % 24)));
  }

  // The game's hero jumps over the blocks, the phone feed flicks up a post at a time, and the Zzz float up.
  _drawRest(t, calm) {
    const Q = this.restParts;
    show(Q.game, this._game);
    if (this._game > 0.005) {
      const bx = 232 - ((t * 0.045 * calm) % 68), k = (196 - bx) / 24, jump = k > 0 && k < 1 ? Math.sin(Math.PI * k) : 0;
      Q.block.setAttribute("transform", `translate(${r2(bx)} 0)`);
      Q.hero.setAttribute("transform", `translate(0 ${r2(-13 * jump)})`);
      Q.thumbL.setAttribute("transform", `translate(0 ${r2(-3 * calm * Math.max(0, Math.sin(t / 110)))})`);
      Q.thumbR.setAttribute("transform", `translate(0 ${r2(3 * Math.min(1, 3 * jump))})`);
    }
    show(Q.phone, this._phone);
    if (this._phone > 0.005) {
      const u = t % 1600, f = Math.min(1, u / 350), off = 30 * (Math.floor(t / 1600) + 1 - (1 - f) ** 3);
      Q.feed.setAttribute("transform", `translate(0 ${r2(-(off % 90))})`);
      const lift = u < 350 ? Math.sin((Math.PI / 2) * f) : u < 800 ? 1 - (u - 350) / 450 : 0;
      Q.swipe.setAttribute("transform", `translate(0 ${r2(-22 * calm * lift)})`);
    }
    show(Q.zzz, this._asleep);
    if (this._asleep > 0.005) {
      const [vx, vy, vw, vh] = this.look.views.head;
      for (let i = 0; i < 3; i++) {
        const ph = (t / 3600 + i / 3) % 1, z = Q[`z${i}`];
        const x = vx + vw * (0.78 + 0.15 * ph) + 4 * Math.sin(3 * Math.PI * ph), y = vy + vh * (0.26 - 0.23 * ph);
        z.setAttribute("transform", `translate(${r2(x)} ${r2(y)}) scale(${r2(0.8 + 1.4 * ph)})`);
        show(z, clamp01(Math.min(ph / 0.15, (1 - ph) / 0.3)));
      }
    }
  }
}
