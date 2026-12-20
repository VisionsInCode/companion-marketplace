// The moving parts shared by the cartoon animals drawn for this app (dog, cat, owl, rabbit, lion, bear and
// tiger, each in its own .mjs file). Each animal is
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

// Silent idle toys use the same outlines, paws and soft device colours as the busy art.
function idleArt(L, fur) {
  const ink = L.ink, paw = L.paw, hidden = 'visibility="hidden" opacity="0"';
  const arm = d => `<path d="${d}" fill="none" stroke="${ink}" stroke-width="30" stroke-linecap="round"/><path d="${d}" fill="none" stroke="url(#${fur})" stroke-width="22" stroke-linecap="round"/>`;
  const hand = (name, x, y) => `<g data-busy="${name}"><ellipse cx="${x}" cy="${y}" rx="19" ry="14" fill="${paw}" stroke="${ink}" stroke-width="4"/><path d="M${x - 5} ${y - 7}v10m10-10v10" fill="none" stroke="${ink}" stroke-width="2.5" stroke-linecap="round"/></g>`;
  return `<g data-busy="idleGame" ${hidden}>
    ${arm('M161 301 Q144 319 133 314')}${arm('M239 301 Q256 319 267 314')}
    <rect x="126" y="278" width="148" height="63" rx="18" fill="#c9d1dc" stroke="${ink}" stroke-width="4"/>
    <rect x="163" y="287" width="74" height="44" rx="5" fill="#485344" stroke="${ink}" stroke-width="3"/>
    <path d="M170 322h60" stroke="#bfd2aa" stroke-width="3"/>
    <g fill="#bfd2aa"><circle cx="178" cy="295" r="2"/><circle cx="221" cy="300" r="2"/></g>
    <g data-busy="idleGameSprite"><rect x="191" y="306" width="13" height="13" rx="3" fill="#f6e4ad"/><path d="M194 309v2m7-2v2" stroke="${ink}" stroke-width="2"/></g>
    <path d="M144 295v18m-9-9h18" stroke="${ink}" stroke-width="5" stroke-linecap="round"/>
    <circle cx="251" cy="299" r="4" fill="#b8887c"/><circle cx="260" cy="309" r="4" fill="#b8887c"/>
    ${hand('idleGameL', 131, 320)}${hand('idleGameR', 269, 320)}
  </g>
  <g data-busy="idlePhone" ${hidden}>
    ${arm('M162 301 Q170 332 187 324')}${arm('M239 302 Q257 304 240 289')}
    <rect x="173" y="257" width="64" height="94" rx="11" fill="#9aa4b2" stroke="${ink}" stroke-width="4"/>
    <rect x="180" y="267" width="50" height="72" rx="5" fill="#eeece5"/>
    <defs><clipPath id="${fur}-idle-feed"><rect x="182" y="270" width="46" height="65" rx="3"/></clipPath></defs>
    <g clip-path="url(#${fur}-idle-feed)"><g data-busy="idlePhoneFeed">
      ${[0, 1, 2, 3].map(i => `<g transform="translate(0 ${i * 28})"><rect x="184" y="272" width="42" height="16" rx="3" fill="${i % 2 ? '#d6c6ad' : '#bfd2aa'}"/><circle cx="194" cy="279" r="4" fill="#fffef9"/><path d="M202 278h18m-33 14h33" stroke="#626b5d" stroke-width="2" stroke-linecap="round"/></g>`).join('')}
    </g></g>
    <path d="M199 262h12" stroke="${ink}" stroke-width="2.5" stroke-linecap="round"/>
    ${hand('idlePhoneHold', 176, 327)}${hand('idlePhoneThumb', 237, 301)}
  </g>`;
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
    this.audioCtx = new AudioContext();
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
    this.idle = { enabled: false, scene: null, nextAt: null, until: null, since: 0, awakeAt: 0, stage: 'awake', index: 0 };

    const n = ++drawings, fur = `cartoon-${look.name}-fur-${n}`;
    this.svg = document.createElementNS(SVG_NS, "svg");
    this.svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    this.svg.setAttribute("role", "img");
    this.svg.setAttribute("aria-label", look.label);
    this.svg.style.cssText = "display:block;width:100%;height:100%";
    this.svg.innerHTML = look.art({ fur, mouth: `cartoon-${look.name}-mouth-${n}` });
    this.parts = Object.fromEntries([...this.svg.querySelectorAll("[data-part]")].map((el) => [el.dataset.part, el]));
    this.parts.root.insertAdjacentHTML("beforeend", busyArt(look, fur) + idleArt(look, fur));
    // The laptop screen's light on the face: soft at the edges, so it tints the muzzle without a visible outline.
    this.svg.insertAdjacentHTML("afterbegin", `<defs><radialGradient id="${fur}-glow"><stop offset="0" stop-color="#9edcff" stop-opacity="1"/><stop offset="1" stop-color="#9edcff" stop-opacity="0"/></radialGradient></defs>`);
    const glow = document.createElementNS(SVG_NS, "ellipse");
    for (const [k, v] of Object.entries({ "data-busy": "glow", cx: 200, cy: look.mouth.y + 10, rx: 78, ry: 40, fill: `url(#${fur}-glow)`, opacity: 0, visibility: "hidden" })) glow.setAttribute(k, v);
    this.parts.head.appendChild(glow);
    this.busyParts = Object.fromEntries([...this.svg.querySelectorAll("[data-busy]")].map((el) => [el.dataset.busy, el]));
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

  setPlaster(id, headwear = null) {
    if ((this.plaster?.dataset.mark ?? null) === id) return;
    this.plaster?.remove();
    this.plaster = null;
    this.svg.setAttribute("role", id ? "group" : "img");
    if (!id) return;
    const { x, y, r, s } = this.look.marks.plaster;
    const plaster = document.createElementNS(SVG_NS, "g");
    plaster.setAttribute("data-mark", id);
    plaster.setAttribute("class", "battle-plaster");
    plaster.setAttribute("transform", `translate(${x} ${y}) rotate(${r}) scale(${s})`);
    plaster.setAttribute("role", "button");
    plaster.setAttribute("tabindex", "0");
    plaster.setAttribute("aria-controls", "battle-mark-details");
    plaster.insertAdjacentHTML("beforeend", plasterArt(this.look.ink));
    if (headwear) this.parts.head.insertBefore(plaster, headwear);
    else this.parts.head.appendChild(plaster);
    this.plaster = plaster;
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
    this.setIdle(false);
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

  setIdle(enabled) {
    const I = this.idle;
    const next = !!enabled && this._calm === 1;
    if (I.enabled === next) return;
    I.enabled = next; I.scene = null; I.until = null;
    I.awakeAt = this.animClock; I.stage = 'awake';
    I.nextAt = next ? this.animClock + 8000 : null;
    if (next) this._last = null; // A hidden-tab frame gap is not visible idle time.
    // Clear toys now, without waiting for another animation frame or touching lips.
    if (!next) this.render();
  }

  wakeIdle() {
    const I = this.idle;
    I.awakeAt = this.animClock; I.stage = 'awake'; I.scene = null; I.until = null;
    I.nextAt = I.enabled ? this.animClock + 8000 : null;
    this.render();
  }

  _idleStep(t, quiet) {
    const I = this.idle;
    if (!I.enabled || !quiet) { I.scene = null; if (I.enabled) I.nextAt = t + 8000; return; }
    const elapsed = t - I.awakeAt;
    I.stage = elapsed >= 300000 ? 'asleep' : elapsed >= 180000 ? 'sleepy' : elapsed >= 8000 ? 'bored' : 'awake';
    if (I.stage === 'asleep' || I.stage === 'sleepy') { I.scene = null; return; }
    if (I.scene && t >= I.until) { I.scene = null; I.nextAt = t + 15000 + Math.random() * 15000; }
    if (!I.scene && I.nextAt !== null && t >= I.nextAt) {
      I.scene = I.index++ % 2 ? 'phone' : 'game'; I.since = t;
      I.until = t + 6000 + Math.random() * 4000; I.nextAt = null;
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
    this.setIdle(false);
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
  _longWait(t, act, dt) {
    const B = this.busy;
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
    let yawn = 0, stretch = 0;
    if (this._long) {
      const k = (t - this._long.t0) / this.longActMs;
      if (k >= 1 || !act) this._long = null;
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
    this._idleStep(t, !act && !this.isSpeaking && !g);
    const idle = this.idle.scene, idleTime = t - this.idle.since;
    if (act || idle) this._actAt = t;
    this._longWait(t, act, dt);
    const yawn = this._yawn, stretch = this._stretch, still = 1 - stretch;

    let sum = 0, open = 0, round = 0, wide = 0;
    for (const v of VISEMES) {
      const x = vals[v];
      if (!(x > 0)) continue;
      sum += x; open += x * SHAPES[v][0]; round += x * SHAPES[v][1]; wide += x * SHAPES[v][2];
    }
    let openT = Math.min(1, open * 1.4), roundT = sum > 0.05 ? round / sum : 0, wideT = sum > 0.05 ? wide / sum : 0;
    if (yawn > 0.001) { openT = Math.max(openT, yawn); roundT += (0.6 - roundT) * yawn; wideT *= 1 - yawn; }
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
    } else if (this.idle.enabled && ['sleepy', 'asleep'].includes(this.idle.stage)) {
      const asleep = this.idle.stage === 'asleep';
      target.squint = asleep ? 1.7 : .85;
      target.tilt = asleep ? 12 : 5; target.dy = asleep ? 7 : 3;
      target.earL = target.earR = asleep ? -12 : -5;
      target.tailAmp = asleep ? 1 : 3; target.tailHz = .35;
    } else if (idle) {
      target.gazeY = idle === 'game' ? 6 : 9;
      target.gazeX = idle === 'game' ? 0 : 3;
      target.tilt = idle === 'game' ? 3 * Math.sin(idleTime / 650) : -5;
      target.browL = idle === 'game' ? -4 : -6; target.browR = idle === 'game' ? -4 : 1;
      target.squint = idle === 'game' ? .15 + .2 * Math.max(0, Math.sin(idleTime / 700)) : .3;
      target.earL = idle === 'game' ? 8 : 0; target.earR = idle === 'game' ? 8 : -4;
      target.tailAmp = idle === 'game' ? 13 : 5;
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
    const bp = (t - this._blinkAt) / 160, blink = bp >= 0 && bp < 1 ? Math.sin(Math.PI * bp) : 0;
    if (t >= this._nextGaze) { this._nextGaze = t + 1200 + Math.random() * 2800; this._gazeTarget = [(Math.random() * 2 - 1) * 5, (Math.random() * 2 - 1) * 3]; }
    const hold = this.isSpeaking || t < this._holdGazeUntil, roam = 1 - 0.8 * busy;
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

    const p = this.pose, e = this._env, m = this.motion, breath = Math.sin(t / 480);
    const tilt = p.tilt + 1.5 * Math.sin(t / 1400) + this._talk * 2.5 * Math.sin(t / 650) + handsEnv * 4 * Math.sin(hk / 500);
    const dy = p.dy + 1.2 * breath - 2.5 * mo.open + e * m.dy + this._work * still * 1.2 * calm * Math.sin(t / 140);
    const flap = 4 * mo.open;
    this._tail += (dt / 1000) * p.tailHz * L.tail.hz * 2 * Math.PI;

    P.root.setAttribute("transform", `translate(0 ${r2(-e * m.hop - 6 * stretch)})`);
    P.body.setAttribute("transform", `translate(200 422) scale(1 ${r2(1 + 0.012 * breath)}) translate(-200 -422)`);
    P.tail.setAttribute("transform", `rotate(${r2(p.tailAmp * L.tail.amp * Math.sin(this._tail))} ${at.tail})`);
    P.head.setAttribute("transform", `rotate(${r2(tilt)} ${at.head}) translate(0 ${r2(dy)})`);
    P.earL.setAttribute("transform", `rotate(${r2(p.earL + 2 * Math.sin(t / 900) + flap + twL)} ${at.ear})`);
    P.earR.setAttribute("transform", `rotate(${r2(p.earR + 2 * Math.sin(t / 900 + 1) + flap + twR)} ${at.ear})`);
    P.browL.setAttribute("transform", `translate(0 ${r2(p.browL - 2 * mo.open)}) rotate(${r2(-p.browTilt)} ${at.browL})`);
    P.browR.setAttribute("transform", `translate(0 ${r2(p.browR - 2 * mo.open)}) rotate(${r2(p.browTilt)} ${at.browR})`);
    const s = Math.max(0.06, (1 - 0.94 * blink) * (1 - 0.55 * p.squint));
    const eye = `matrix(1 0 0 ${r2(s)} 0 ${r2(L.eyeY * (1 - s))})`;
    P.eyeL.setAttribute("transform", eye);
    P.eyeR.setAttribute("transform", eye);
    const look = `translate(${r2(this._gaze[0])} ${r2(this._gaze[1])})`;
    P.pupilL.setAttribute("transform", look);
    P.pupilR.setAttribute("transform", look);
    P.legL.setAttribute("transform", `rotate(${r2(p.pawL + e * m.pawL + handsEnv * 12 * Math.max(0, Math.sin(hk / 260)))} ${at.leg})`);
    P.legR.setAttribute("transform", `rotate(${r2(p.pawR + e * m.pawR + handsEnv * 12 * Math.max(0, Math.sin(hk / 260 + Math.PI)))} ${at.leg})`);
    this._drawBusy(t, still, calm);
    this._drawIdle(t);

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

    const view = L.views[this.viewName], z = this.viewName === "head" ? this._zoom : 0;
    const goal = view.map((v, i) => v + z * BUSY_ZOOM[i]);
    this._box = this._box.map((v, i) => (dt ? ease(v, goal[i], dt, 180) : v));
    this.svg.setAttribute("viewBox", this._box.map(r2).join(" "));
    this.svg.setAttribute('data-idle-stage', this.idle.enabled ? this.idle.stage : 'awake');
    this.opt.afterDraw?.(this);
  }

  _drawIdle(t) {
    const Q = this.busyParts, scene = this.idle.scene, k = t - this.idle.since;
    this.svg.setAttribute('data-idle-scene', scene ?? 'none');
    show(Q.idleGame, scene === 'game' ? 1 : 0);
    show(Q.idlePhone, scene === 'phone' ? 1 : 0);
    if (!scene) return;
    show(this.parts.legL, 0); show(this.parts.legR, 0);
    if (scene === 'game') {
      Q.idleGameL.setAttribute('transform', `translate(0 ${r2(-2 * Math.max(0, Math.sin(k / 85)))})`);
      Q.idleGameR.setAttribute('transform', `translate(0 ${r2(-2 * Math.max(0, Math.sin(k / 95 + 1)))})`);
      Q.idleGameSprite.setAttribute('transform', `translate(${r2(12 * Math.sin(k / 650))} ${r2(-6 * Math.max(0, Math.sin(k / 240)))})`);
    } else {
      Q.idlePhoneFeed.setAttribute('transform', `translate(0 ${r2(-((k / 95) % 28))})`);
      Q.idlePhoneThumb.setAttribute('transform', `translate(0 ${r2(-5 * Math.max(0, Math.sin(k / 240)))})`);
    }
  }

  // The thinking arm and bubble, the laptop with its typing paws, and the tool in the other paw.
  _drawBusy(t, still, calm) {
    const P = this.parts, Q = this.busyParts, tools = this._tools;
    show(P.legL, 1 - Math.max(this._think, this._work) * still);
    show(P.legR, 1 - this._work * still);

    show(Q.think, this._think * still);
    if (this._think > 0.005) Q.thinkPaw.setAttribute("transform", `translate(0 ${r2(2 * calm * Math.sin(t / 240))})`);
    show(Q.bubble, this._think);
    for (let i = 0; i < 3; i++) {
      const v = Math.max(0, Math.sin(t / 220 - i * 0.9));
      Q[`dot${i}`].setAttribute("opacity", r2(0.35 + 0.65 * v));
      Q[`dot${i}`].setAttribute("transform", `translate(0 ${r2(-2 * calm * v)})`);
    }

    show(Q.work, this._work);
    show(Q.glow, 0.3 * this._work);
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
}
