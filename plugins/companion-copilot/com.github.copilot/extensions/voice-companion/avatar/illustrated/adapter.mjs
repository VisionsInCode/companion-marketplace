// Adapter wrapping the 11 illustrated SVG companion rigs (from VoiceCompanion-Codex) into the
// same interface that page.html drives on CartoonBase: HeadAudio & text lip-sync, holiday hats,
// battle-mark plaster, avatar continuity (game/phone idle scenes), reduced motion, and previews.
import { LipsyncEn } from "../talkinghead/modules/lipsync-en.mjs";
import { HOLIDAY_ART } from "../cartoon/cartoon.mjs";
import { plasterArt } from "../cartoon/awards.mjs";
import { createIllustratedMotion } from "./illustrated-motion.mjs";
import { companionGesture } from "./characters.mjs";
import { createMossMotion } from "./moss-motion.mjs";

const SVG_NS = "http://www.w3.org/2000/svg";
const VISEMES = ["sil", "PP", "FF", "TH", "DD", "kk", "CH", "SS", "nn", "RR", "aa", "E", "I", "O", "U"];
const VISEME_SHAPES = Object.freeze({
    sil: [0, 0, 0], PP: [0, 0, 0],
    aa: [0.98, 0.03, 0.22], E: [0.47, 0, 0.96], I: [0.32, 0.02, 0.85],
    O: [0.76, 0.93, 0.02], U: [0.44, 0.98, 0],
    SS: [0.11, 0.01, 0.65], TH: [0.27, 0, 0.40], DD: [0.24, 0.01, 0.54],
    FF: [0.13, 0.02, 0.46], kk: [0.27, 0.23, 0.24], nn: [0.23, 0.04, 0.59],
    RR: [0.34, 0.55, 0.04], CH: [0.38, 0.58, 0.06],
});

export const ILLUSTRATED_SPECIES = Object.freeze({
    cat: Object.freeze({ module: "./kiki.mjs", exportName: "IllustratedKikiArt", label: "Cat", preview: false }),
    owl: Object.freeze({ module: "./moss.mjs", exportName: "IllustratedMossArt", label: "Owl", preview: true }),
    dog: Object.freeze({ module: "./dog.mjs", exportName: "IllustratedDogArt", label: "Dog", preview: true }),
    octopus: Object.freeze({ module: "./tula.mjs", exportName: "IllustratedTulaArt", label: "Octopus", preview: true }),
    bear: Object.freeze({ module: "./bramble.mjs", exportName: "IllustratedBrambleArt", label: "Bear", preview: true }),
    rabbit: Object.freeze({ module: "./pip.mjs", exportName: "IllustratedPipArt", label: "Rabbit", preview: true }),
    tiger: Object.freeze({ module: "./ember.mjs", exportName: "IllustratedEmberArt", label: "Tiger", preview: true }),
    mouse: Object.freeze({ module: "./pebble.mjs", exportName: "IllustratedPebbleArt", label: "Mouse", preview: true }),
    lion: Object.freeze({ module: "./lion.mjs", exportName: "IllustratedLionArt", label: "Lion", preview: true }),
    panda: Object.freeze({ module: "./panda.mjs", exportName: "IllustratedPandaArt", label: "Panda", preview: true }),
    penguin: Object.freeze({ module: "./penguin.mjs", exportName: "IllustratedPenguinArt", label: "Penguin", preview: true }),
});

export const PREVIEW_FEEDBACK = Object.freeze({
    owl: "Playing Moss’s owl move…",
    dog: "Sniffing around…",
    octopus: "Tula is exploring…",
    bear: "Playing Bramble’s move…",
    rabbit: "Playing Pip’s binky…",
    tiger: "Playing Ember’s pounce…",
    mouse: "Pebble is peeking out from behind the mug…",
    lion: "Swishing the lion’s mane…",
    panda: "Munching fresh bamboo…",
    penguin: "Sliding through Tux’s polar move…",
});

// Crown coordinates calibrated to match each illustrated rig's `anchors.headwear` transform.
const CHRISTMAS_CROWNS = Object.freeze({
    cat: [94, "#2b2f3a"], dog: [76, "#3d2414"], owl: [86, "#3a2a1c"], rabbit: [102, "#4a4038"],
    lion: [82, "#4a2a12"], bear: [92, "#33200f"], tiger: [90, "#2b1a10"], panda: [92, "#242128"], octopus: [66, "#47335d"], mouse: [106, "#343447"], penguin: [86, "#233044"],
});
const OTHER_CROWNS = Object.freeze({
    cat: 83, dog: 66, owl: 76, rabbit: 94, lion: 83, bear: 83, tiger: 83, panda: 83, octopus: 70, mouse: 83, penguin: 83,
});
const PLASTER_INK = "#3e2928";

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const ease = (cur, target, dt, tau) => cur + (target - cur) * (1 - Math.exp(-dt / Math.max(1, tau)));

export function supportsIllustrated(species) {
    return typeof species === "string" && Object.hasOwn(ILLUSTRATED_SPECIES, species);
}

export async function drawPortrait(species, node) {
    if (!supportsIllustrated(species)) return;
    const spec = ILLUSTRATED_SPECIES[species];
    const Art = (await import(spec.module))[spec.exportName];
    const art = new Art(node, "head");
    if (species === "cat") art.draw("sit", 0, {view: "head", reducedMotion: true});
    else {
        const personality = { ...companionGesture(species, "pet", 460), cue: "pet" };
        const pose = { joy: 1, blink: species === "mouse" ? 1 : 0, personality };
        art.draw(pose, {view: "head", scene: "hello", progress: .4});
    }
}

export async function loadIllustratedAvatar(species, node, opt = {}) {
    if (!supportsIllustrated(species)) throw new Error(`No illustrated rig for ${species}`);
    const spec = ILLUSTRATED_SPECIES[species];
    const mod = await import(spec.module);
    const ArtClass = mod[spec.exportName];
    if (typeof ArtClass !== "function") throw new Error(`Missing ${spec.exportName} export`);
    return new IllustratedAvatar(species, ArtClass, node, opt);
}

export class IllustratedAvatar {
    constructor(species, ArtClass, node, opt = {}) {
        this.species = species;
        this.isIllustrated = true;
        this.supportsPreview = ILLUSTRATED_SPECIES[species]?.preview === true;
        this.node = node;
        this.opt = { cameraView: "head", ...opt };
        this.viewName = this.opt.cameraView === "upper" ? "upper" : "head";
        this.audioCtx = this.opt.quiet || typeof AudioContext !== "function" ? null : new AudioContext();
        this.lipsync = { en: new LipsyncEn() };
        this.animQueue = [];
        this.animClock = 0;
        this.mtAvatar = Object.fromEntries(VISEMES.map((v) => [`viseme_${v}`, { value: 0, newvalue: 0, needsUpdate: false }]));
        this.mouth = { open: 0, round: 0, wide: 0 };
        this.stateName = "idle";
        this.isRunning = true;
        this.holiday = null;
        this._hat = null;
        this._hatMotion = null;
        this._marks = {};
        this._marksKey = "";
        this._speaking = false;
        this._lastSpeechAt = null;
        this._busyState = null;
        this._busyProp = "";
        this._toolCount = 0;
        this._resting = false;
        this._waitingForUser = false;
        this._attentionKey = null;
        this._visible = true;
        this._reducedMotion = !!this.opt.reducedMotion;
        this._lastPose = "sit";
        this._disposed = false;
        this._onPreviewChange = typeof this.opt.onPreviewChange === "function" ? this.opt.onPreviewChange : null;
        this._onSceneChange = typeof this.opt.onSceneChange === "function" ? this.opt.onSceneChange : null;

        this.art = new ArtClass(node);
        this.svg = this.art.svg;

        const nowFn = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
        const reqFrame = typeof requestAnimationFrame === "function" ? (fn) => requestAnimationFrame(fn) : (fn) => setTimeout(fn, 16);
        const cancelFrame = typeof cancelAnimationFrame === "function" ? (id) => cancelAnimationFrame(id) : (id) => clearTimeout(id);
        // Compute incremental real elapsed time independently of motion frameInterval so 32ms-throttled
        // non-cat species never double-count skipped frames in animClock or HeadAudio.
        const onSpeechFrame = () => {
            const at = nowFn();
            const dt = this._lastSpeechAt === null ? 16 : Math.max(0, at - this._lastSpeechAt);
            this._lastSpeechAt = at;
            if (dt > 0) this._stepSpeech(dt);
        };

        if (species === "cat") {
            this.motion = createIllustratedMotion({
                now: nowFn,
                requestFrame: reqFrame,
                cancelFrame,
                samplePose: (clip, progress, options) => this.art.samplePose(clip, progress, options),
                sampleSpeech: onSpeechFrame,
                draw: (clip, progress, options) => {
                    this.art.draw(clip, progress, options);
                    this._lastPose = clip;
                    if (this.svg.dataset.pose !== clip) this.svg.dataset.pose = clip;
                    return this.svg.dataset.idleScene ?? "none";
                },
                onSceneChange: (scene) => this._onSceneChange?.(scene),
            });
        } else {
            this.motion = createMossMotion({
                createMotion: createIllustratedMotion,
                species,
                now: nowFn,
                requestFrame: reqFrame,
                cancelFrame,
                sampleSpeech: onSpeechFrame,
                draw: (pose, options) => {
                    this.art.draw(pose, options);
                    this._lastPose = options.scene ?? "rest";
                    if (this.svg.dataset.pose !== this._lastPose) {
                        this.svg.dataset.pose = this._lastPose;
                        this._onPreviewChange?.();
                    }
                    return this.svg.dataset.idleScene ?? "none";
                },
                onSceneChange: (scene) => {
                    this._onSceneChange?.(scene);
                    this._onPreviewChange?.();
                },
            });
        }

        this.setHoliday(this.opt.holiday);
        this._syncMotion();
    }

    get isSpeaking() { return this._speaking; }
    set isSpeaking(on) {
        const next = !!on;
        if (next === this._speaking) return;
        this._speaking = next;
        this._lastSpeechAt = null;
        this.stateName = next ? "speaking" : "idle";
        if (!next) this.resetLips();
        this._syncMotion();
    }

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

    lookAtCamera() {}

    setView(view) {
        const next = view === "upper" ? "upper" : "head";
        if (next === this.viewName) return;
        this.viewName = next;
        this._syncMotion();
    }

    setVisible(visible) {
        const next = !!visible;
        if (next === this._visible) return;
        this._visible = next;
        this._syncMotion();
    }

    setReducedMotion(reduced) {
        const next = !!reduced;
        if (next === this._reducedMotion) return;
        this._reducedMotion = next;
        if (this.holiday) this.setHoliday(this.holiday);
        this._syncMotion();
    }

    setWaiting(waiting, key = null) {
        const next = !!waiting;
        if (next === this._waitingForUser && key === this._attentionKey) return;
        this._waitingForUser = next;
        this._attentionKey = next ? (key ?? "ask") : null;
        this._syncMotion();
    }

    setBusy(state, prop = "", newTool = false) {
        const s = state === "thinking" || state === "working" || state === "writing" ? state : null;
        const p = s === "working" ? String(prop ?? "") : "";
        if (newTool && s === "working") this._toolCount++;
        if (s === this._busyState && p === this._busyProp && !newTool) return;
        const finished = !!this._busyState && !s;
        this._busyState = s;
        this._busyProp = p;
        this._syncMotion(finished);
    }

    setRest(on) {
        const next = !!on;
        if (next === this._resting) return;
        this._resting = next;
        this._syncMotion();
    }

    poke() {
        if (!this._disposed && this.previewStatus() !== "playing") this.motion?.wakeIdle?.();
    }

    restInfo() {
        const drawnScene = this.svg?.dataset?.idleScene ?? "none";
        const device = drawnScene === "game" || drawnScene === "phone" ? drawnScene : null;
        const stage = device ? "bored"
            : this._lastPose === "sleep" ? "asleep"
            : this._lastPose === "curl" ? "sleepy"
            : "awake";
        return {
            on: this._resting,
            stage,
            device,
            game: device === "game" ? 1 : 0,
            phone: device === "phone" ? 1 : 0,
        };
    }

    setHoliday(id) {
        const next = typeof id === "string" && Object.hasOwn(HOLIDAY_ART, id) ? id : null;
        const motionOn = !this._reducedMotion;
        if (next === this.holiday && (!next || this._hatMotion === motionOn)) return;
        this._hat?.remove();
        this._hat = null;
        this._hatMotion = null;
        this.holiday = next;
        if (next && this.art.anchors?.headwear) {
            const [y, ink] = next === "christmas"
                ? (CHRISTMAS_CROWNS[this.species] ?? CHRISTMAS_CROWNS.cat)
                : [OTHER_CROWNS[this.species] ?? 83, (CHRISTMAS_CROWNS[this.species] ?? CHRISTMAS_CROWNS.cat)[1]];
            const g = this.svg.ownerDocument.createElementNS(SVG_NS, "g");
            g.setAttribute("data-holiday", next);
            g.setAttribute("transform", `translate(200 ${y})`);
            g.innerHTML = HOLIDAY_ART[next].art(ink, motionOn);
            this.art.anchors.headwear.appendChild(g);
            this._hat = g;
            this._hatMotion = motionOn;
        }
        this.motion?.redraw?.();
    }

    setMarks(list) {
        const plaster = (Array.isArray(list) ? list : []).find((m) => m && typeof m.id === "string" && m.id && m.kind === "plaster") ?? null;
        const key = plaster?.id ?? "";
        if (key === this._marksKey) return;
        this._marksKey = key;
        for (const g of Object.values(this._marks)) g.remove();
        this._marks = {};
        if (plaster && this.art.anchors?.plaster) {
            const g = this.svg.ownerDocument.createElementNS(SVG_NS, "g");
            g.setAttribute("data-mark", plaster.id);
            g.setAttribute("data-mark-kind", "plaster");
            g.setAttribute("role", "button");
            g.setAttribute("tabindex", "0");
            g.setAttribute("aria-controls", "markDetails");
            g.setAttribute("style", "cursor:pointer");
            g.innerHTML = plasterArt(PLASTER_INK);
            this.art.anchors.plaster.appendChild(g);
            this._marks.plaster = g;
        }
        this.motion?.redraw?.();
    }

    marksInfo() {
        return Object.fromEntries(Object.entries(this._marks).map(([kind, g]) => [kind, g.getAttribute("data-mark")]));
    }

    preview(animation) {
        if (!this.supportsPreview || this._disposed) return false;
        const ok = !!this.motion?.preview?.(animation);
        this._onPreviewChange?.();
        return ok;
    }

    previewUnavailable() {
        if (!this.supportsPreview || this._disposed) return "hidden";
        return this.motion?.previewUnavailable?.() ?? "hidden";
    }

    previewStatus(options) {
        if (!this.supportsPreview || this._disposed) return "";
        return this.motion?.previewStatus?.(options) ?? "";
    }

    previewAction() {
        return this.motion?.previewAction?.();
    }

    playReaction(kind, variationId = "") {
        if (this._disposed || this._speaking) return false;
        const playing = !!this.motion?.playReaction?.(kind, variationId);
        if (playing && this.supportsPreview) this._onPreviewChange?.();
        return playing;
    }

    playGesture() {}
    stopGesture() {}
    speakWithHands() {}

    resetLips() {
        this._lastSpeechAt = null;
        this.animQueue = this.animQueue.filter((x) => x.template?.name !== "viseme");
        for (const m of Object.values(this.mtAvatar)) Object.assign(m, { value: 0, newvalue: 0, needsUpdate: false });
        Object.assign(this.mouth, { open: 0, round: 0, wide: 0 });
        this.art?.setMouth?.();
    }

    render() {
        if (!this._disposed) this.motion?.redraw?.();
    }

    _stepSpeech(dt) {
        const step = Math.min(Math.max(0, dt || 16), 100);
        this.animClock += step;
        this.opt.update?.(step);
        const t = this.animClock;
        const vals = {};
        for (const v of VISEMES) {
            const m = this.mtAvatar[`viseme_${v}`];
            if (m.needsUpdate) { m.value = Number(m.newvalue) || 0; m.needsUpdate = false; }
            vals[v] = m.value;
        }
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
            }
            return true;
        });
        let open = 0, round = 0, wide = 0, weight = 0;
        for (const v of VISEMES) {
            const w = vals[v];
            if (!(w > 0.001)) continue;
            const [o, r, wd] = VISEME_SHAPES[v];
            open += o * w; round += r * w; wide += wd * w; weight += w;
        }
        const norm = weight > 1 ? weight : 1;
        this.mouth.open = ease(this.mouth.open, clamp01(open / norm), step, 38);
        this.mouth.round = ease(this.mouth.round, clamp01(round / norm), step, 45);
        this.mouth.wide = ease(this.mouth.wide, clamp01(wide / norm), step, 45);
        this.art.setMouth(this.mouth.open > 0.01 ? this.mouth : undefined);
    }

    _syncMotion(finishing = false) {
        if (this._disposed || !this.motion) return;
        const work = !!this._busyState && !this._waitingForUser;
        const intent = work ? "work" : this._resting ? "idle" : "quiet";
        const options = {
            visible: this._visible,
            intent,
            activity: work ? this._busyState : undefined,
            prop: work && this._busyState === "working" ? this._busyProp : "",
            toolCount: this._toolCount,
            view: this.viewName,
            reducedMotion: this._reducedMotion,
            speaking: this._speaking,
            waitingForUser: this._waitingForUser,
            waitingMoves: this._visible,
            attentionKey: this._attentionKey,
            attentionSeen: !this._waitingForUser || this._reducedMotion || this._speaking,
            finishing: !!finishing,
            completedTurn: !!finishing,
        };
        if (this.species !== "cat") {
            options.activityIdle = intent === "idle";
            options.previewBlocked = work || this._speaking || this._waitingForUser;
            options.reportsActivity = true;
            options.awaitingStatus = false;
        }
        this.motion.set(options);
        this._onPreviewChange?.();
    }

    dispose() {
        if (this._disposed) return;
        this._disposed = true;
        this.isRunning = false;
        this.animQueue = [];
        try { this.motion?.destroy?.(); } catch {}
        try { this.art?.destroy?.(); } catch {}
        this.motion = null;
        this.art = null;
    }
}
