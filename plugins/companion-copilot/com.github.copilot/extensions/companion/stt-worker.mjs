// Speech input helper process. Drives the speech model Copilot already downloaded for its
// chat microphone (Foundry Local + NVIDIA streaming ASR) and streams live transcripts back.
// Spawned with an IPC channel: {type:"start", language} | {type:"audio", pcm} | {type:"stop"}.
import { dirname } from "node:path";
import { pathToFileURL } from "node:url";
import { speechDependencyCandidates, validatedSpeechSelection } from "./speech-dependencies.mjs";

const ALIAS = "nemotron-3.5-asr-streaming-0.6b";
const CHUNK = 3200; // 100 ms of 16 kHz 16-bit mono
const MAX_PENDING = 300;

const send = (m) => process.connected && process.send(m);

const MARKER = /<[a-z]{2,3}-(?:[a-z]{2}|\d{3})>/gi;
const clean = (t) =>
    t.replace(MARKER, "")
        .replace(/<[a-z-]*$/i, "")
        .replace(/\bhello ?co-?p[iy]l+(?:ate|et|ot)\b/gi, "Hello Copilot")
        .replace(/\bco-?p[iy]l+(?:ate|et)\b|\bco-pilot\b/gi, "Copilot")
        .replace(/\s+/g, " ")
        .trim();

let model;
let loading;

async function loadModel() {
    const selected = validatedSpeechSelection();
    const discovered = speechDependencyCandidates();
    const dependencies = selected.validated ? selected : discovered.candidates[0];
    if (!dependencies) throw new Error(discovered.error);
    const started = Date.now();
    send({ type: "status", text: "Loading speech model…" });
    // On a Mac the runtime opens its ONNX libraries by name, so start in its folder to help it find them.
    if (process.platform === "darwin") { try { process.chdir(dirname(dependencies.libraryPath)); } catch { /* keep the current folder */ } }
    const { FoundryLocalManager } = await import(pathToFileURL(dependencies.sdkPath).href);
    const manager = await FoundryLocalManager.createAsync({
        appName: "copilot-voice-spike",
        libraryPath: dependencies.libraryPath,
        modelCacheDir: dependencies.modelCacheDir,
        disableNonessentialTelemetry: true,
        additionalSettings: { AzureCatalogFilter: "'',test" },
    });
    const cached = await manager.catalog.getCachedModels();
    const found = cached.find((m) => m.alias === ALIAS || m.id.startsWith(ALIAS));
    if (!found) throw new Error(`Speech model ${ALIAS} is not ready. Use Download required files in Setup, then retry.`);
    await found.load();
    model = found;
    send({ type: "ready", loadMs: Date.now() - started, model: found.id, config: dependencies, modelPath: found.path });
}

const ensureModel = () => (loading ??= loadModel());

let desired = null; // language the page wants, or null when stopped
let desiredAttempt = null;
let live = null; // { s, language, chain, drain }
const pending = [];
let control = Promise.resolve();

// `page` identifies the browser page that owns this stream; results are tagged with it.
async function open(language, page, attempt) {
    const s = model.createAudioClient().createLiveTranscriptionSession();
    s.settings.language = language;
    await s.start();
    const entry = { s, language, page, attempt, chain: Promise.resolve() };
    entry.drain = (async () => {
        let partial = "";
        try {
            for await (const r of s.getStream()) {
                const text = r.content?.[0]?.text ?? r.content?.[0]?.transcript ?? "";
                if (r.is_final) {
                    partial = "";
                    const final = clean(text);
                    if (final) send({ type: "final", text: final, page, attempt });
                } else if (text) {
                    partial += text;
                    send({ type: "partial", text: clean(partial), page, attempt });
                }
            }
        } catch (e) {
            send({ type: "error", message: `transcription stream: ${e.message}`, page, attempt });
        }
    })();
    return entry;
}

async function close(entry) {
    await entry.chain;
    // Trailing silence lets the model finish the last words as a final result.
    for (let i = 0; i < 8; i++) await entry.s.append(new Uint8Array(CHUNK));
    await entry.s.stop();
    await entry.drain;
    await entry.s.dispose();
}

function feed(entry, pcm) {
    entry.chain = entry.chain
        .then(() => entry.s.append(pcm))
        .catch((e) => send({ type: "error", message: `audio: ${e.message}`, page: entry.page, attempt: entry.attempt }));
}

function queueControl(step, context) {
    control = control.then(step).catch((e) => send({ type: "error", message: e.message, page: context.page, attempt: context.attempt }));
}

process.on("message", (m) => {
    if (m?.type === "audio") {
        if (m.attempt !== desiredAttempt) return;
        const pcm = m.pcm instanceof Uint8Array ? m.pcm : new Uint8Array(m.pcm);
        if (live && live.language === desired) feed(live, pcm);
        else if (desired) {
            pending.push(pcm);
            if (pending.length > MAX_PENDING) pending.shift();
        }
    } else if (m?.type === "start") {
        desired = ["auto", "en-US", "da-DK"].includes(m.language) ? m.language : "auto";
        const page = typeof m.page === "string" ? m.page : null;
        const attempt = desiredAttempt = m.attempt;
        pending.length = 0;
        queueControl(async () => {
            const language = desired;
            if (!language || desiredAttempt !== attempt) return;
            await ensureModel();
            if (desiredAttempt !== attempt) return;
            if (live?.language !== language || live?.page !== page || live?.attempt !== attempt) {
                if (live) {
                    const old = live;
                    live = null;
                    await close(old);
                }
                if (desiredAttempt !== attempt) return;
                live = await open(language, page, attempt);
            }
            if (desiredAttempt !== attempt) return;
            for (const pcm of pending.splice(0)) feed(live, pcm);
            send({ type: "listening", language, page, attempt });
        }, { page, attempt });
    } else if (m?.type === "cut") {
        // Meeting notes: end the current piece of speech at a pause, so each line can get its own
        // speaker. The old stream's last words arrive before segment_end; audio sent meanwhile waits.
        const page = typeof m.page === "string" ? m.page : null;
        const attempt = m.attempt;
        queueControl(async () => {
            if (!live || live.page !== page || live.attempt !== attempt || desiredAttempt !== attempt || !desired) {
                send({ type: "segment_end", page, attempt });
                return;
            }
            const old = live;
            live = null;
            await close(old);
            send({ type: "segment_end", page, attempt });
            if (!desired || desiredAttempt !== attempt) return;
            live = await open(desired, page, attempt);
            for (const pcm of pending.splice(0)) feed(live, pcm);
        }, { page, attempt });
    } else if (m?.type === "stop") {
        if (m.attempt && m.attempt !== desiredAttempt) return;
        const attempt = desiredAttempt;
        desired = null;
        desiredAttempt = null;
        pending.length = 0;
        const page = typeof m.page === "string" ? m.page : null;
        queueControl(async () => {
            if (live?.attempt === attempt) {
                const old = live;
                live = null;
                await close(old);
            }
            send({ type: "stopped", page, attempt });
        }, { page, attempt });
    }
});

process.on("disconnect", () => process.exit(0));
ensureModel().catch((e) => {
    send({ type: "load_error", message: e.message });
    setTimeout(() => process.exit(1), 100);
});
