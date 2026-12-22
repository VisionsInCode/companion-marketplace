// Speech output helper process. Runs apart from the extension because sherpa-onnx and
// Foundry Local each load their own onnxruntime.dll, and synthesis blocks its thread.
// One helper loads one voice model: VOICE_TTS_MODEL is "kokoro" (the default) or "kitten".
// Usage: spawned with an IPC channel, or `node tts-worker.cjs --test "text" [sid]`.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { dataHome, ttsDir } = require("./paths.cjs");

const dir = process.env.VOICE_TTS_DIR ?? ttsDir(dataHome());
const sherpa = require(path.join(dir, "node_modules", "sherpa-onnx-node"));
const models = path.join(dir, "models");
const lexiconPath = path.join(models, "lexicon-en-us.txt");
// A few common words the downloaded list lacks ("or", "her"); without them the voice skips the word.
const extraLexicon = path.join(__dirname, "lexicon-extra.txt");
// sherpa-onnx takes several lexicons as one comma-separated string.
const lexicon = extraLexicon.includes(",") ? lexiconPath : `${lexiconPath},${extraLexicon}`;

// Kokoro sounds more natural but is close to real time on a laptop; on a 12-core laptop 8 threads were
// a little faster than 4. Kitten is about five times faster than real time with 2 threads.
const MODELS = {
    kokoro: { folder: "kokoro-en-v0_19", file: "model.onnx", threads: Math.min(8, os.availableParallelism()), defaultSid: 6 },
    kitten: { folder: "kitten-nano-en-v0_8-fp32", file: "model.fp32.onnx", threads: 2, defaultSid: 0 },
};
const modelName = Object.hasOwn(MODELS, process.env.VOICE_TTS_MODEL ?? "") ? process.env.VOICE_TTS_MODEL : "kokoro";
const chosen = MODELS[modelName];
const modelDir = path.join(models, chosen.folder);

const config = {
    model: {
        [modelName]: {
            model: path.join(modelDir, chosen.file),
            voices: path.join(modelDir, "voices.bin"),
            tokens: path.join(modelDir, "tokens.txt"),
            lexicon,
        },
        numThreads: Number(process.env.VOICE_TTS_THREADS) || chosen.threads,
    },
    maxNumSentences: 1,
};

// The voice silently drops digits and words missing from its lexicon, so rewrite them first.
const words = new Set();
for (const file of lexicon.split(",")) {
    for (const line of fs.readFileSync(file, "utf8").split("\n")) {
        const key = line.split(" || ", 1)[0];
        if (key && !key.startsWith("#") && !key.includes(" ")) words.add(key);
    }
}

const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
    "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const digits = (s) => [...s].map((d) => ONES[d]).join(" ");

function under1000(n) {
    const out = [];
    if (n >= 100) {
        out.push(ONES[Math.floor(n / 100)], "hundred");
        n %= 100;
    }
    if (n >= 20) out.push(TENS[Math.floor(n / 10)] + (n % 10 ? ` ${ONES[n % 10]}` : ""));
    else if (n > 0) out.push(ONES[n]);
    return out.join(" ");
}

function numberWords(s) {
    if (s.length > 12 || (s.length > 1 && s.startsWith("0"))) return digits(s);
    let n = Number(s);
    if (n === 0) return "zero";
    const out = [];
    for (const [value, name] of [[1e9, "billion"], [1e6, "million"], [1e3, "thousand"]]) {
        if (n >= value) {
            out.push(under1000(Math.floor(n / value)), name);
            n %= value;
        }
    }
    if (n) out.push(under1000(n));
    return out.join(" ");
}

const spell = (w) => [...w.toLowerCase()].filter((c) => c >= "a" && c <= "z").join(" ");
const fold = (w) => w.toLowerCase().replace(/æ/g, "ae").replace(/[øö]/g, "o").replace(/[åä]/g, "a").replace(/é/g, "e");

// Split an unknown word into the fewest lexicon pieces ("dotnet" -> "dot net").
function segment(w) {
    if (w.length > 40) return null;
    const best = Array(w.length + 1).fill(null);
    best[0] = [];
    for (let i = 0; i < w.length; i++) {
        if (!best[i]) continue;
        for (let j = i + 2; j <= w.length; j++) {
            const piece = w.slice(i, j);
            if (words.has(piece) && (!best[j] || best[j].length > best[i].length + 1)) best[j] = [...best[i], piece];
        }
    }
    const result = best[w.length];
    return result && result.length <= Math.ceil(w.length / 3) + 1 ? result : null;
}

function fixWord(w) {
    if (/^\d+$/.test(w)) return numberWords(w);
    const lower = w.toLowerCase();
    if (words.has(lower)) return w;
    if (/\d/.test(w)) return w.match(/\d+|\D+/g).map(fixWord).join(" ");
    const camel = w.split(/(?<=[a-z])(?=[A-Z])/);
    if (camel.length > 1) return camel.map(fixWord).join(" ");
    if (/^[A-Z]{2,6}s$/.test(w)) return spell(w.slice(0, -1));
    if (!/[aeiouyæøå]/i.test(w) || (w === w.toUpperCase() && w.length <= 6)) return spell(w);
    const folded = fold(w);
    const single = folded.replace(/([b-df-hj-np-tv-z])\1/g, "$1");
    for (const candidate of [folded, single]) {
        if (words.has(candidate)) return candidate;
        const pieces = segment(candidate);
        if (pieces) return pieces.join(" ");
    }
    return w;
}

const decimal = (a, b) => (b ? `${numberWords(a)} point ${digits(b)}` : numberWords(a));

function normalize(text) {
    return text
        // A minus before a number is read out. Hyphens inside "5-10" or "e-mail" are left alone.
        .replace(/(^|[\s(])[-\u2212](?=\d)/g, "$1minus ")
        .replace(/(\d),(?=\d{3}\b)/g, "$1")
        .replace(/(\d+)(?:\.(\d+))?\s*%/g, (_, a, b) => `${decimal(a, b)} percent`)
        .replace(/(\d+)\.(\d+)/g, (_, a, b) => decimal(a, b))
        .replace(/(\p{L})\.(?=\p{L})/gu, "$1 dot ")
        .replace(/[()[\]{}"“”«»]/g, ", ")
        .replace(/&/g, " and ")
        .replace(/[_/\\\-–—]+/g, " ")
        .replace(/[\p{L}\d']+/gu, (w) => {
            const core = w.replace(/^'+|'+$/g, "");
            return core ? fixWord(core) : " ";
        })
        .replace(/\s+/g, " ")
        .replace(/\s+([,.!?:;])/g, "$1")
        .replace(/([,;:])(?:\s*[,;:])+/g, "$1")
        .replace(/^[,;:\s]+/, "")
        .trim();
}

function toWav(samples, rate) {
    const wav = Buffer.alloc(44 + samples.length * 2);
    wav.write("RIFF", 0);
    wav.writeUInt32LE(36 + samples.length * 2, 4);
    wav.write("WAVEfmt ", 8);
    wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20);
    wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(rate, 24);
    wav.writeUInt32LE(rate * 2, 28);
    wav.writeUInt16LE(2, 32);
    wav.writeUInt16LE(16, 34);
    wav.write("data", 36);
    wav.writeUInt32LE(samples.length * 2, 40);
    for (let i = 0; i < samples.length; i++) {
        wav.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32767))), 44 + i * 2);
    }
    return wav;
}

let tts;
const queue = [];
let running = false;
let cancelEpoch = 0;

async function synth(text, sid, speed = 1) {
    const spoken = normalize(text);
    const started = Date.now();
    // Async generation keeps this process free to receive "cancel" while a sentence is being made.
    const audio = await tts.generateAsync({ text: spoken || ".", sid, speed });
    return {
        wav: toWav(audio.samples, audio.sampleRate),
        genMs: Date.now() - started,
        audioSec: audio.samples.length / audio.sampleRate,
        spoken,
    };
}

async function pump() {
    if (running || !tts) return;
    running = true;
    while (queue.length) {
        const m = queue.shift();
        const epoch = cancelEpoch;
        try {
            const result = await synth(String(m.text ?? ""), Number(m.sid) || 0, m.speed);
            if (epoch !== cancelEpoch) process.send({ type: "error", id: m.id, message: "cancelled" });
            else process.send({ type: "audio", id: m.id, ...result });
        } catch (e) {
            process.send({ type: "error", id: m.id, message: e.message });
        }
    }
    running = false;
}

async function main() {
    const testMode = process.argv[2] === "--test";
    if (!testMode) {
        process.on("message", (m) => {
            if (m?.type === "synth") {
                queue.push(m);
                pump();
            } else if (m?.type === "cancel") {
                cancelEpoch++;
                for (const q of queue.splice(0)) process.send({ type: "error", id: q.id, message: "cancelled" });
            }
        });
        process.on("disconnect", () => process.exit(0));
    }

    const started = Date.now();
    try {
        tts = await sherpa.OfflineTts.createAsync(config);
    } catch (e) {
        if (testMode) throw e;
        process.send({ type: "load_error", message: e.message });
        process.exit(1);
    }
    const loadMs = Date.now() - started;

    if (testMode) {
        const result = await synth(process.argv[3] ?? "Hello.", Number(process.argv[4] ?? chosen.defaultSid));
        fs.writeFileSync(path.join(dir, "worker-test.wav"), result.wav);
        process.stdout.write(`${JSON.stringify({ model: modelName, loadMs, genMs: result.genMs, audioSec: result.audioSec.toFixed(2), spoken: result.spoken })}\n`);
        return;
    }
    process.send({ type: "ready", model: modelName, loadMs, speakers: tts.numSpeakers, sampleRate: tts.sampleRate });
    pump();
}

main();
