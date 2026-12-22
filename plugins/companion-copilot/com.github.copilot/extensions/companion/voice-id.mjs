// Owner voice check ("Loyal to me"). Keeps one voiceprint for the person who owns this panel and
// compares each finished spoken turn with it. Only the voiceprint's numbers are stored, never audio.
// The voiceprint helper process is injected as `embed`, so this file loads without sherpa-onnx.
// Every Copilot chat runs its own copy of the extension and shares owner.json, so each use checks the
// file again, and each change re-reads it under a lock (see file-lock.mjs) before writing.
import { readdir, readFile, rm, stat } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { patiently, withLock, writeFileAtomic } from "./file-lock.mjs";

export const MODEL_NAME = basename(process.env.VOICE_ID_MODEL ?? "nemo_en_titanet_small.onnx", ".onnx");
export const DEFAULT_THRESHOLD = 0.45;
export const MIN_THRESHOLD = 0.2;
export const MAX_THRESHOLD = 0.9;
export const MAX_SAMPLES = 5;
export const ENROL_MIN_VOICED_SEC = 8;
export const ENROL_MIN_CONSISTENCY = 0.5;
export const CHECK_PURPOSES = new Set(["send", "ask", "test"]);

const round = (x, d) => Math.round(x * 10 ** d) / 10 ** d;

function dot(a, b) {
    let s = 0;
    for (let i = 0; i < a.length; i++) s += a[i] * b[i];
    return s;
}

function unit(v) {
    const n = Math.sqrt(dot(v, v)) || 1;
    return Float64Array.from(v, (x) => x / n);
}

function centroid(samples) {
    const out = new Float64Array(samples[0].vector.length);
    for (const s of samples) {
        const v = unit(s.vector);
        for (let i = 0; i < v.length; i++) out[i] += v[i];
    }
    return unit(out);
}

function validProfile(p) {
    if (!p || typeof p !== "object" || typeof p.model !== "string") return null;
    if (!Number.isFinite(p.threshold) || p.threshold < MIN_THRESHOLD || p.threshold > MAX_THRESHOLD) return null;
    if (!Array.isArray(p.samples) || !p.samples.length || p.samples.length > MAX_SAMPLES) return null;
    const dim = p.samples[0]?.vector?.length;
    if (!dim) return null;
    for (const s of p.samples) {
        if (!Array.isArray(s?.vector) || s.vector.length !== dim || !s.vector.every(Number.isFinite)) return null;
    }
    return {
        model: p.model,
        threshold: p.threshold,
        samples: p.samples.map((s) => ({
            vector: s.vector,
            voicedSec: Number(s.voicedSec) || 0,
            consistency: Number(s.consistency) || 0,
            at: typeof s.at === "string" ? s.at : "",
        })),
    };
}

/**
 * @param {{ embed: (pcm: Uint8Array, parts: number, options?: { split?: boolean }) => Promise<any>,
 *   diarize?: (pcm: Uint8Array) => Promise<any>, embedNow?: (pcm: Uint8Array) => Promise<any>,
 *   file: string, stats?: Record<string, any> }} options
 * `diarize` and `embedNow` are the meeting helpers (voice-id-worker.cjs `meeting` and `now`).
 * Every method except identify, identifyMeeting and nowCheck resolves to { status, body } for the extension to send as HTTP.
 */
export function createVoiceId({ embed, diarize, embedNow, file, stats = {} }) {
    let profile = null, mean = null, seen = null;
    let chain = Promise.resolve();
    const lockFile = `${file}.lock`;
    const escaped = basename(file).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // Temporary copies left by an interrupted write (see writeFileAtomic), plus the old fixed name.
    const leftover = new RegExp(`^${escaped}\\.(?:\\d+\\.[0-9a-f]{8}\\.)?tmp$`);

    Object.assign(stats, { checks: 0, owner: 0, other: 0, unsure: 0, enrolments: 0 });

    // Changes to the profile run one at a time, so two clicks cannot interleave their writes.
    function serial(fn) {
        const run = chain.then(fn);
        chain = run.catch(() => {});
        return run;
    }

    // Across chats, a change holds the file lock and starts from the copy on disk, so it cannot
    // bring back a voiceprint that another chat has forgotten.
    const locked = (fn) => withLock(lockFile, async () => {
        await load();
        return fn();
    });

    function setProfile(p) {
        profile = p;
        mean = p ? centroid(p.samples) : null;
    }

    // Reads owner.json again whenever it has been replaced or removed since the last read.
    async function load() {
        let info;
        try {
            info = await stat(file, { bigint: true });
        } catch (e) {
            if (e.code === "ENOENT") {
                setProfile(null);
                seen = null;
            } else stats.loadError = e.message;
            return;
        }
        const key = `${info.ino}:${info.size}:${info.mtimeNs}`;
        if (key === seen) return;
        try {
            const p = validProfile(JSON.parse(await patiently(() => readFile(file, "utf8"))));
            if (p) delete stats.loadError;
            else stats.loadError = "the saved voiceprint was not readable; teach your voice again";
            setProfile(p);
            seen = key;
        } catch (e) {
            if (e.code !== "ENOENT") stats.loadError = e.message;
            setProfile(null);
            seen = e.code === "ENOENT" ? null : key;
        }
    }

    async function save(p) {
        await writeFileAtomic(file, JSON.stringify(p));
        setProfile(p);
        seen = null;
    }

    const stale = () => !!profile && profile.model !== MODEL_NAME;

    function summary() {
        return {
            enrolled: !!profile,
            samples: profile?.samples.length ?? 0,
            maxSamples: MAX_SAMPLES,
            threshold: profile?.threshold ?? DEFAULT_THRESHOLD,
            defaultThreshold: DEFAULT_THRESHOLD,
            minThreshold: MIN_THRESHOLD,
            maxThreshold: MAX_THRESHOLD,
            voicedSec: round(profile?.samples.reduce((a, s) => a + s.voicedSec, 0) ?? 0, 1),
            model: MODEL_NAME,
            stale: stale(),
            enrolMinSec: ENROL_MIN_VOICED_SEC,
        };
    }

    async function status() {
        await load();
        return { status: 200, body: summary() };
    }

    function enrol(pcm, { add = false } = {}) {
        return serial(async () => {
            await load();
            const wantAdd = !!add && !!profile && !stale();
            const full = () => ({ status: 409, body: { error: `I already have ${MAX_SAMPLES} samples of your voice. Forget it to start again.`, ...summary() } });
            if (wantAdd && profile.samples.length >= MAX_SAMPLES) return full();
            // The voiceprint takes a few seconds, so it is made before the file lock is taken.
            const r = await embed(pcm, 3);
            const voicedSec = round(r.voicedSec ?? 0, 1);
            if (r.tooShort || !r.vector || r.voicedSec < ENROL_MIN_VOICED_SEC) {
                return { status: 422, body: { error: `I heard only ${voicedSec} seconds of speech. Please read for at least ${ENROL_MIN_VOICED_SEC} seconds.`, voicedSec } };
            }
            const vector = unit(r.vector);
            const parts = (r.parts ?? []).map(unit);
            const consistency = parts.length >= 2 ? round(Math.min(...parts.map((p) => dot(p, vector))), 3) : 0;
            if (consistency < ENROL_MIN_CONSISTENCY) {
                return { status: 422, body: { error: "The recording sounds like more than one voice, or a lot of noise. Please try again somewhere quieter.", voicedSec, consistency } };
            }
            return locked(async () => {
                const adding = wantAdd && !!profile && !stale();
                if (wantAdd && !adding) {
                    return { status: 409, body: { error: "Your saved voice was forgotten or changed in another chat while I listened, so I did not add this sample. Please try again.", ...summary() } };
                }
                if (adding && profile.samples.length >= MAX_SAMPLES) return full();
                let score;
                if (adding) {
                    score = round(dot(vector, mean), 3);
                    if (score < profile.threshold) {
                        return { status: 422, body: { error: `That does not sound like the voice I already know (score ${score}), so I did not add it.`, voicedSec, consistency, score } };
                    }
                }
                const sample = { vector: Array.from(vector, (x) => round(x, 6)), voicedSec, consistency, at: new Date().toISOString() };
                await save(adding
                    ? { ...profile, samples: [...profile.samples, sample] }
                    : { model: MODEL_NAME, threshold: profile?.threshold ?? DEFAULT_THRESHOLD, samples: [sample] });
                stats.enrolments++;
                return { status: 200, body: { ...summary(), added: adding, voicedSec, consistency, ...(score !== undefined ? { score } : {}) } };
            });
        });
    }

    function unsure(reason, extra = {}) {
        stats.checks++;
        stats.unsure++;
        stats.lastVerdict = "unsure";
        stats.lastReason = reason;
        return { status: 200, body: { verdict: "unsure", reason, threshold: profile?.threshold ?? DEFAULT_THRESHOLD, ...extra } };
    }

    async function check(pcm, purpose = "send") {
        await load();
        stats.lastPurpose = CHECK_PURPOSES.has(purpose) ? purpose : "send";
        if (!profile) return unsure("not-enrolled");
        if (stale()) return unsure("stale");
        const r = await embed(pcm, 1);
        const voicedSec = round(r.voicedSec ?? 0, 1);
        if (r.tooShort || !r.vector) return unsure("too-short", { voicedSec, ms: r.ms });
        if (r.vector.length !== mean.length) return unsure("stale", { voicedSec, ms: r.ms });
        const score = round(dot(unit(r.vector), mean), 3);
        const verdict = score >= profile.threshold ? "owner" : "other";
        stats.checks++;
        stats[verdict]++;
        Object.assign(stats, { lastVerdict: verdict, lastReason: "", lastScore: score, lastVoicedSec: voicedSec, lastMs: r.ms });
        return { status: 200, body: { verdict, score, voicedSec, threshold: profile.threshold, ms: r.ms } };
    }

    // Meeting notes: returns the voiceprint of one piece of speech so the meeting can tell voices
    // apart, plus how close it is to the owner's voice when one is taught. Leaves the owner-check counts alone.
    // With `split`, `parts` also lists the speech cut where the voice changes, each part judged the same way.
    async function identify(pcm, { split = false } = {}) {
        await load();
        const enrolled = !!profile, isStale = stale();
        const threshold = profile?.threshold ?? DEFAULT_THRESHOLD;
        const r = await embed(pcm, 1, { split });
        const voicedSec = round(r.voicedSec ?? 0, 1);
        if (r.tooShort || !r.vector) return { tooShort: true, voicedSec, ms: r.ms, enrolled, stale: isStale, threshold };
        const judge = (v) => {
            const vector = unit(v);
            const ownerScore = enrolled && !isStale && vector.length === mean.length ? round(dot(vector, mean), 3) : null;
            return { vector: Array.from(vector), ownerScore };
        };
        const out = { ...judge(r.vector), voicedSec, ms: r.ms, enrolled, stale: isStale, threshold };
        if (split && Array.isArray(r.segments) && r.segments.length > 1) {
            out.parts = r.segments.map((s) => ({
                start: round(s.start, 2),
                end: round(s.end, 2),
                voicedSec: round(s.voicedSec ?? 0, 1),
                ...(s.vector && !s.tooShort ? judge(s.vector) : { tooShort: true }),
            }));
        }
        return out;
    }

    // How close a TitaNet small voiceprint is to the owner's, or null when no usable voiceprint is taught.
    function ownerScoreOf(v) {
        if (!profile || stale() || !v || v.length !== mean.length) return null;
        return round(dot(unit(v), mean), 3);
    }

    // Meeting notes: every voice found in one piece of meeting speech, with the stretches it spoke,
    // its meeting voiceprint (TitaNet large, for grouping the meeting's voices) and its owner score.
    async function identifyMeeting(pcm) {
        if (!diarize) throw new Error("meeting voices are not available");
        await load();
        const threshold = profile?.threshold ?? DEFAULT_THRESHOLD;
        const r = await diarize(pcm);
        const base = { voicedSec: round(r.voicedSec ?? 0, 1), ms: r.ms, enrolled: !!profile, stale: stale(), threshold };
        if (r.tooShort) return { ...base, tooShort: true, locals: [] };
        const locals = (Array.isArray(r.locals) ? r.locals : []).map((l) => ({
            segs: l.segs.map(([s, e]) => [round(s, 2), round(e, 2)]),
            sec: round(l.sec, 2),
            ...(l.tooShort || !l.vector ? { tooShort: true } : { vector: Array.from(unit(l.vector)), ownerScore: ownerScoreOf(l.small) }),
        }));
        return { ...base, locals };
    }

    // "Now speaking": the voice in the last few seconds of meeting audio, shaped like one local voice.
    async function nowCheck(pcm) {
        if (!embedNow) throw new Error("meeting voices are not available");
        await load();
        const threshold = profile?.threshold ?? DEFAULT_THRESHOLD;
        const r = await embedNow(pcm);
        const base = { voicedSec: round(r.voicedSec ?? 0, 1), ms: r.ms, threshold };
        if (r.tooShort || !r.vector) return { ...base, tooShort: true };
        return { ...base, vector: Array.from(unit(r.vector)), ownerScore: ownerScoreOf(r.small) };
    }

    function setThreshold(value) {
        return serial(async () => {
            const t = Number(value);
            if (!Number.isFinite(t)) return { status: 400, body: { error: "threshold must be a number" } };
            return locked(async () => {
                if (!profile) return { status: 409, body: { error: "Teach me your voice first.", ...summary() } };
                await save({ ...profile, threshold: round(Math.min(MAX_THRESHOLD, Math.max(MIN_THRESHOLD, t)), 2) });
                return { status: 200, body: summary() };
            });
        });
    }

    function forget() {
        return serial(() => locked(async () => {
            const dir = dirname(file);
            const names = await readdir(dir).catch(() => []);
            for (const f of [file, ...names.filter((n) => leftover.test(n)).map((n) => join(dir, n))]) {
                await patiently(() => rm(f, { force: true }));
            }
            setProfile(null);
            seen = null;
            return { status: 200, body: summary() };
        }));
    }

    return { status, enrol, check, identify, identifyMeeting, nowCheck, setThreshold, forget };
}
