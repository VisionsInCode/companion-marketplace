// Voice check helper process. Turns speech into a voiceprint (a speaker embedding) with sherpa-onnx
// and NVIDIA's NeMo TitaNet small English model (Apache-2.0; see THIRD_PARTY_NOTICES.md). It told voices apart
// best in our test, even from 1 second of speech. Runs apart from the extension, like the speech
// output helper, because sherpa-onnx loads its own onnxruntime.dll and blocks its thread.
// Spawned with an IPC channel: {type:"embed", id, pcm, parts, split} → {type:"embedding", id, ...},
// {type:"meeting", id, pcm} → {type:"meeting", id, locals, ...}, {type:"now", id, pcm} → {type:"now", id, ...},
// {type:"release", id} → {type:"released", id} (then exits if meeting models were loaded); any failure → {type:"error", id, message}.
const path = require("node:path");

const files = process.env.VOICE_FILES_DIR ?? require("./paths.cjs").dataHome();
const sherpa = require(path.join(files, "voice-tts", "node_modules", "sherpa-onnx-node"));
const MODEL = process.env.VOICE_ID_MODEL
    ?? path.join(files, "voice-id", "models", "nemo_en_titanet_small.onnx");
const MODEL_NAME = path.basename(MODEL, ".onnx");

const RATE = 16000;
const FRAME = 480; // 30 ms
const MIN_VOICED_SEC = 0.5;

// Marks the 30 ms frames that hold speech (1) or quiet (0).
function voicedMask(samples) {
    const frames = Math.floor(samples.length / FRAME);
    const keep = new Uint8Array(frames);
    if (!frames) return keep;
    const rms = new Float32Array(frames);
    for (let f = 0; f < frames; f++) {
        let e = 0;
        for (let i = f * FRAME; i < (f + 1) * FRAME; i++) e += samples[i] * samples[i];
        rms[f] = Math.sqrt(e / FRAME);
    }
    const sorted = Float32Array.from(rms).sort();
    const floor = sorted[Math.floor(frames * 0.2)];
    const peak = sorted[Math.floor(frames * 0.98)];
    const threshold = Math.max(0.006, floor * 2.5, peak * 0.05);
    for (let f = 0; f < frames; f++) {
        if (rms[f] < threshold) continue;
        for (let k = Math.max(0, f - 2); k <= Math.min(frames - 1, f + 2); k++) keep[k] = 1;
    }
    return keep;
}

function gatherFrames(samples, list) {
    const out = new Float32Array(list.length * FRAME);
    list.forEach((f, i) => out.set(samples.subarray(f * FRAME, (f + 1) * FRAME), i * FRAME));
    return out;
}

function voicedFrames(keep, from = 0, to = keep.length) {
    const list = [];
    for (let f = Math.max(0, from); f < Math.min(keep.length, to); f++) if (keep[f]) list.push(f);
    return list;
}

// Keeps only the frames with speech. The panel sends silence while Copilot talks, and pauses
// carry no voice, so both would pull the voiceprint towards "nobody".
function voicedSamples(samples) {
    const keep = voicedMask(samples);
    return gatherFrames(samples, voicedFrames(keep));
}

// Finding where the voice changes inside one meeting line. Tuned on four computer voices handing
// over with pauses from 0.5 s down to 0.06 s: no false cuts when one person talks, and changes found
// when each side has about a second of speech. Pauses are the only places it cuts, so people
// talking over each other cannot be separated.
const SPLIT = {
    win: 3, // seconds of speech compared on each side of a pause
    minSide: 0.8, // speech needed on each side to compare at all
    maxSim: 0.45, // voiceprints this alike or more count as the same voice
    apart: 1.5, // seconds between cuts
    maxCands: 40, // longest pauses tried
    maxParts: 4,
    placeWin: 1.5, // shorter windows to pick the exact pause near a found change
    placeMin: 0.7,
    pruneMin: 0.6,
};

function findCuts(keep, embedList, o = SPLIT) {
    const sec = FRAME / RATE;
    const first = keep.indexOf(1), last = keep.lastIndexOf(1);
    if (first < 0) return [];
    const gaps = [];
    for (let f = first; f <= last; f++) {
        if (keep[f]) continue;
        let e = f;
        while (e <= last && !keep[e]) e++;
        gaps.push({ start: f, end: e, len: e - f, mid: (f + e) / 2 });
        f = e;
    }
    const before = (at, lo, n) => {
        const l = [];
        for (let f = at - 1; f >= lo && l.length < n; f--) if (keep[f]) l.unshift(f);
        return l;
    };
    const after = (at, hi, n) => {
        const l = [];
        for (let f = at; f < hi && l.length < n; f++) if (keep[f]) l.push(f);
        return l;
    };
    const seen = new Map();
    // How alike the speech just before and just after pause `g` is, looking no further than lo..hi.
    function sim(g, lo, hi, winSec, minSec) {
        const key = `${g.start}:${lo}:${hi}:${winSec}`;
        if (seen.has(key)) return seen.get(key);
        const n = Math.round(winSec / sec), need = minSec / sec;
        const l = before(g.start, lo, n), r = after(g.end, hi, n);
        let s = null;
        if (l.length >= need && r.length >= need) {
            const a = embedList(l), b = embedList(r);
            if (a && b) s = cosine(a, b);
        }
        seen.set(key, s);
        return s;
    }
    const cands = [...gaps].sort((a, b) => b.len - a.len).slice(0, o.maxCands).sort((a, b) => a.start - b.start);
    // 1. Pauses where the voice before and after sounds different, most different first.
    const scored = cands.map((g) => ({ g, s: sim(g, first, last + 1, o.win, o.minSide) })).filter((c) => c.s !== null && c.s < o.maxSim);
    let cuts = [];
    for (const c of scored.sort((a, b) => a.s - b.s)) {
        if (cuts.length >= o.maxParts - 1) break;
        if (cuts.some((x) => Math.abs(x.g.mid - c.g.mid) * sec < o.apart)) continue;
        cuts.push(c);
    }
    cuts.sort((a, b) => a.g.start - b.g.start);
    // 2. Long windows find a change but blur where it is: pick the nearby pause where short windows differ most.
    cuts = cuts.map((c, i) => {
        const lo = i ? cuts[i - 1].g.end : first, hi = i + 1 < cuts.length ? cuts[i + 1].g.start : last + 1;
        let best = c, bestS = sim(c.g, lo, hi, o.placeWin, o.placeMin) ?? c.s;
        for (const g of cands) {
            if (g === c.g || Math.abs(g.mid - c.g.mid) * sec > o.apart || g.start <= lo || g.end >= hi) continue;
            const s = sim(g, lo, hi, o.placeWin, o.placeMin);
            if (s !== null && s < bestS) {
                best = { g, s: c.s };
                bestS = s;
            }
        }
        return best;
    });
    // 3. Compare the pieces each cut separates; drop the cut between the most alike pieces until all differ.
    for (;;) {
        let worst = -1, worstS = -Infinity;
        cuts.forEach((c, i) => {
            const lo = i ? cuts[i - 1].g.end : first, hi = i + 1 < cuts.length ? cuts[i + 1].g.start : last + 1;
            const s = sim(c.g, lo, hi, o.win, o.pruneMin) ?? Infinity;
            if (s > worstS) {
                worstS = s;
                worst = i;
            }
        });
        if (worst < 0 || worstS < o.maxSim) break;
        cuts.splice(worst, 1);
    }
    return cuts.map((c) => c.g.mid * sec);
}

function pcm16ToFloat(bytes) {
    // Bytes that arrive over IPC can start at an odd offset, which a 16-bit view cannot use.
    if (bytes.byteOffset % 2) bytes = bytes.slice();
    const view = new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2));
    const out = new Float32Array(view.length);
    for (let i = 0; i < view.length; i++) out[i] = view[i] / 32768;
    return out;
}

function normalize(v) {
    let s = 0;
    for (const x of v) s += x * x;
    const n = Math.sqrt(s) || 1;
    return Float32Array.from(v, (x) => x / n);
}

function cosine(a, b) {
    let dot = 0, na = 0, nb = 0;
    for (let i = 0; i < a.length; i++) {
        dot += a[i] * b[i];
        na += a[i] * a[i];
        nb += b[i] * b[i];
    }
    return dot / (Math.sqrt(na * nb) || 1);
}

function mean(vectors) {
    const out = new Float32Array(vectors[0].length);
    for (const v of vectors) for (let i = 0; i < v.length; i++) out[i] += v[i];
    return normalize(out);
}

let extractor;
function load() {
    if (!extractor) {
        extractor = new sherpa.SpeakerEmbeddingExtractor({ model: MODEL, numThreads: Number(process.env.VOICE_ID_THREADS) || 2 });
    }
    return extractor;
}

function embedOne(samples, sampleRate = RATE) {
    const ex = load();
    const stream = ex.createStream();
    stream.acceptWaveform({ sampleRate, samples });
    stream.inputFinished();
    if (!ex.isReady(stream)) return null;
    return normalize(ex.compute(stream, false));
}

// `parts` > 1 also returns one voiceprint per equal slice of the speech (used when enrolling,
// to check the recording is consistent). `split` also returns `segments`: the speech cut where the
// voice changes, each with its start and end in seconds and its own voiceprint (meeting notes).
function embed(samples, { sampleRate = RATE, parts = 1, split = false } = {}) {
    const started = Date.now();
    const keep = voicedMask(samples);
    const voiced = gatherFrames(samples, voicedFrames(keep));
    const voicedSec = voiced.length / sampleRate;
    const result = { totalSec: samples.length / sampleRate, voicedSec, model: MODEL_NAME };
    if (voicedSec < MIN_VOICED_SEC) return { ...result, tooShort: true, ms: Date.now() - started };
    const whole = embedOne(voiced, sampleRate);
    const slices = [];
    if (parts > 1) {
        const size = Math.floor(voiced.length / parts);
        for (let p = 0; p < parts; p++) {
            const v = embedOne(voiced.subarray(p * size, (p + 1) * size), sampleRate);
            if (v) slices.push(v);
        }
    }
    const out = { ...result, vector: whole, parts: slices };
    if (split && sampleRate === RATE) out.segments = segmentsOf(samples, keep, whole, voicedSec);
    return { ...out, ms: Date.now() - started };
}

function segmentsOf(samples, keep, whole, voicedSec) {
    const sec = FRAME / RATE, totalSec = samples.length / RATE;
    const cuts = voicedSec >= 2 * SPLIT.minSide
        ? findCuts(keep, (list) => embedOne(gatherFrames(samples, list)))
        : [];
    if (!cuts.length) return [{ start: 0, end: totalSec, voicedSec, vector: whole }];
    const edges = [0, ...cuts, totalSec];
    return cuts.concat(totalSec).map((end, k) => {
        const list = voicedFrames(keep, Math.round(edges[k] / sec), Math.round(end / sec));
        const partSec = list.length * sec;
        const vector = partSec >= MIN_VOICED_SEC ? embedOne(gatherFrames(samples, list)) : null;
        return vector ? { start: edges[k], end, voicedSec: partSec, vector } : { start: edges[k], end, voicedSec: partSec, tooShort: true };
    });
}

// Meeting notes. A piece of meeting speech goes through pyannote's segmentation model, which finds
// who speaks when inside the piece (also when people answer each other without a pause), and each
// voice it finds gets a TitaNet large voiceprint for telling the meeting's voices apart, plus a
// TitaNet small one for the owner check (the owner's taught voiceprint is TitaNet small). Settings
// as tested on four AMI meetings and our own recordings. Loaded only when a meeting runs.
const MODELS_DIR = path.join(files, "voice-id", "models");
const MEETING = {
    large: process.env.VOICE_ID_LARGE_MODEL ?? path.join(MODELS_DIR, "nemo_en_titanet_large.onnx"),
    segmentation: path.join(MODELS_DIR, "pyannote-segmentation-3-0", "model.onnx"),
    vad: path.join(MODELS_DIR, "silero_vad.onnx"),
    threads: Number(process.env.VOICE_ID_MEETING_THREADS) || 4,
    clusterThreshold: 0.35,
    minLocalSamples: RATE / 2,
    nowWindowSec: 3,
    nowMinVoicedSec: 1.5,
};
let large, diarizer;
const meetingLoaded = () => !!(large || diarizer);

function loadMeeting() {
    large ??= new sherpa.SpeakerEmbeddingExtractor({ model: MEETING.large, numThreads: MEETING.threads });
    diarizer ??= new sherpa.OfflineSpeakerDiarization({
        segmentation: { pyannote: { model: MEETING.segmentation }, numThreads: MEETING.threads },
        embedding: { model: MEETING.large, numThreads: MEETING.threads },
        clustering: { numClusters: -1, threshold: MEETING.clusterThreshold },
        minDurationOn: 0.3,
        minDurationOff: 0.5,
    });
    return { large, diarizer };
}

function embedLarge(samples) {
    const ex = loadMeeting().large;
    const stream = ex.createStream();
    stream.acceptWaveform({ sampleRate: RATE, samples });
    stream.inputFinished();
    if (!ex.isReady(stream)) return null;
    return normalize(ex.compute(stream, false));
}

// The voices in one piece: for each, the stretches it spoke (seconds from the piece start), its
// seconds of speech, and its two voiceprints, or `tooShort` under half a second. Every piece goes
// through the diarizer: far-off speakers are often too quiet for the loudness check, yet their
// voices are found there.
function meetingPiece(samples) {
    const started = Date.now();
    const voicedSec = voicedFrames(voicedMask(samples)).length * FRAME / RATE;
    const result = { totalSec: samples.length / RATE, voicedSec };
    if (samples.length < MEETING.minLocalSamples) return { ...result, tooShort: true, locals: [], ms: Date.now() - started };
    const segs = loadMeeting().diarizer.process(samples);
    const at = (sec) => Math.min(samples.length, Math.max(0, Math.round(sec * RATE)));
    const locals = [];
    for (const spk of [...new Set(segs.map((s) => s.speaker))]) {
        const mine = segs.filter((s) => s.speaker === spk);
        const joined = new Float32Array(mine.reduce((n, s) => n + at(s.end) - at(s.start), 0));
        let off = 0;
        for (const s of mine) {
            joined.set(samples.subarray(at(s.start), at(s.end)), off);
            off += at(s.end) - at(s.start);
        }
        const local = { segs: mine.map((s) => [s.start, s.end]), sec: joined.length / RATE };
        const vector = joined.length >= MEETING.minLocalSamples ? embedLarge(joined) : null;
        const small = vector ? embedOne(joined) : null;
        locals.push(vector && small ? { ...local, vector, small } : { ...local, tooShort: true });
    }
    const filled = fillGaps(samples, locals);
    return { ...result, locals, filled, ms: Date.now() - started };
}

// The segmentation model leaves out quiet or far-off speech (often a whole piece start, or all of a
// short piece). Silero VAD finds that speech again, and each stretch of it, longest first:
// joins the piece's voice it sounds like; is a voice of its own when it is 2 s or longer and sounds
// like none of them; joins a voice right next to it when it is too short to tell; else is left out.
// Measured on four AMI meetings and our own recordings: right +2% on every set, unlabelled 6.9% → 4.3%.
const FILL = { joinSec: 0.3, minSec: 0.5, same: 0.3, ownSec: 2, nearSec: 0.5 };

function fillGaps(samples, locals) {
    const fs = FRAME / RATE;
    const mask = speechMask(samples);
    const covered = new Uint8Array(mask.length);
    for (const l of locals) {
        for (const [s, e] of l.segs) covered.fill(1, Math.max(0, Math.floor(s / fs)), Math.min(covered.length, Math.ceil(e / fs)));
    }
    const runs = [];
    for (let f = 0; f < mask.length; f++) {
        if (!mask[f] || covered[f]) continue;
        const last = runs.at(-1);
        if (last && (f - last.to) * fs <= FILL.joinSec) {
            last.to = f + 1;
            last.frames.push(f);
        } else runs.push({ from: f, to: f + 1, frames: [f] });
    }
    const done = { same: 0, own: 0, near: 0, left: 0 };
    for (const r of runs) r.sec = r.frames.length * fs;
    for (const r of runs.sort((a, b) => b.sec - a.sec)) {
        const seg = [r.from * fs, r.to * fs];
        const pcm = r.sec >= FILL.minSec ? gatherFrames(samples, r.frames) : null;
        const vector = pcm ? embedLarge(pcm) : null;
        let best = null, bestScore = -Infinity;
        if (vector) {
            for (const l of locals) {
                if (!l.vector) continue;
                const s = cosine(vector, l.vector);
                if (s > bestScore) [best, bestScore] = [l, s];
            }
        }
        if (best && bestScore >= FILL.same) {
            best.segs.push(seg);
            done.same += r.sec;
            continue;
        }
        const small = vector && r.sec >= FILL.ownSec ? embedOne(pcm) : null;
        if (small) {
            locals.push({ segs: [seg], sec: r.sec, vector, small });
            done.own += r.sec;
            continue;
        }
        let near = null, gap = Infinity;
        for (const l of locals) {
            for (const [s, e] of l.segs) {
                const g = Math.max(0, s - seg[1], seg[0] - e);
                if (g < gap) [near, gap] = [l, g];
            }
        }
        if (near && gap <= FILL.nearSec) {
            near.segs.push(seg);
            done.near += r.sec;
        } else done.left += r.sec;
    }
    for (const l of locals) l.segs.sort((a, b) => a[0] - b[0]);
    return Object.fromEntries(Object.entries(done).map(([k, v]) => [k, Math.round(v * 10) / 10]));
}

// Speech frames found by Silero VAD (sharper than the energy mask when people talk without pauses).
function speechMask(samples) {
    const vad = new sherpa.Vad({
        sileroVad: { model: MEETING.vad, threshold: 0.35, minSilenceDuration: 0.25, minSpeechDuration: 0.25, windowSize: 512, maxSpeechDuration: 30 },
        sampleRate: RATE,
        numThreads: 1,
        debug: 0,
    }, 60);
    const frames = Math.floor(samples.length / FRAME), mask = new Uint8Array(frames), found = [];
    const drain = () => {
        while (!vad.isEmpty()) {
            const s = vad.front(false);
            found.push([s.start, s.start + s.samples.length]);
            vad.pop();
        }
    };
    for (let i = 0; i + 512 <= samples.length; i += 512) {
        vad.acceptWaveform(samples.subarray(i, i + 512));
        drain();
    }
    vad.flush();
    drain();
    for (const [a, b] of found) {
        for (let f = Math.max(0, Math.floor(a / FRAME) - 2); f < Math.min(frames, Math.ceil(b / FRAME) + 2); f++) mask[f] = 1;
    }
    return mask;
}

// "Now speaking": the speech in the last few seconds of the clip (the panel sends a little more,
// so the speech detector has some lead-in), as two voiceprints.
function nowWindow(samples) {
    const started = Date.now();
    const keep = speechMask(samples);
    const from = Math.max(0, keep.length - Math.round(MEETING.nowWindowSec * RATE / FRAME));
    const list = voicedFrames(keep, from);
    const voicedSec = list.length * FRAME / RATE;
    if (voicedSec < MEETING.nowMinVoicedSec) return { voicedSec, tooShort: true, ms: Date.now() - started };
    const pcm = gatherFrames(samples, list);
    const vector = embedLarge(pcm), small = embedOne(pcm);
    if (!vector || !small) return { voicedSec, tooShort: true, ms: Date.now() - started };
    return { voicedSec, vector, small, ms: Date.now() - started };
}

module.exports = { voicedSamples, voicedMask, findCuts, SPLIT, pcm16ToFloat, normalize, cosine, mean, embed, load, meetingPiece, nowWindow, speechMask, MEETING, MODEL, MODEL_NAME };

if (require.main === module && process.send) {
    const send = (m) => process.connected && process.send(m);
    try {
        const started = Date.now();
        const ex = load();
        send({ type: "ready", loadMs: Date.now() - started, model: MODEL_NAME, dim: ex.dim });
    } catch (e) {
        send({ type: "load_error", message: e.message });
        setTimeout(() => process.exit(1), 100);
    }
    process.on("message", (m) => {
        if (m?.type === "release") {
            // The meeting models take several hundred MB; leaving lets the extension start a small helper again.
            send({ type: "released", id: m.id, meetingLoaded: meetingLoaded() });
            if (meetingLoaded()) setTimeout(() => process.exit(0), 50);
            return;
        }
        if (m?.type !== "embed" && m?.type !== "meeting" && m?.type !== "now") return;
        try {
            const pcm = m.pcm instanceof Uint8Array ? m.pcm : new Uint8Array(m.pcm);
            const samples = pcm16ToFloat(pcm);
            if (m.type === "meeting") return send({ type: "meeting", id: m.id, ...meetingPiece(samples) });
            if (m.type === "now") return send({ type: "now", id: m.id, ...nowWindow(samples) });
            const parts = Number.isInteger(m.parts) && m.parts > 1 && m.parts <= 6 ? m.parts : 1;
            const r = embed(samples, { parts, split: m.split === true });
            send({ type: "embedding", id: m.id, ...r });
        } catch (e) {
            send({ type: "error", id: m.id, message: e.message });
        }
    });
    process.on("disconnect", () => process.exit(0));
}
