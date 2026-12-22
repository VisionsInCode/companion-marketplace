// First-use downloads. Nothing is fetched until the user presses Download in the panel. Each file comes
// from the public source listed in downloads.json, is checked against its pinned size and SHA-256, and is
// unpacked into the data home (see paths.cjs). Only the listed archive members are unpacked.
// A lock file stops two Copilot sessions (each runs its own copy of the extension) downloading at once.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, readFileSync } from "node:fs";
import { mkdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { patiently, tryLock, writeFileAtomic } from "./file-lock.mjs";
import { discoverSpeechDependencies, managedRuntimeDir, SPEECH_MODEL, speechCandidateSignature, speechDependencyCandidates, speechRuntime, speechValidationSignature, validatedSpeechSelection } from "./speech-dependencies.mjs";

const httpError = (status, message) => Object.assign(new Error(message), { status });

// The computers the voice companion runs on (platform-arch, as Node.js names them). Speech input also needs its
// runtime (see speech-dependencies.mjs), which an Intel Mac does not have; everything else works there without it.
export const SUPPORTED_PLATFORMS = Object.freeze({ "win32-x64": "Windows x64", "darwin-arm64": "Mac with Apple silicon", "darwin-x64": "Intel Mac" });

export function runSpeechSetup(config, { download = false, signal, onProgress = () => {} } = {}) {
    if (signal?.aborted) return Promise.reject(new Error("cancelled"));
    return new Promise((resolveResult, reject) => {
        const node = /^node(\.exe)?$/i.test(basename(process.execPath)) ? process.execPath : "node";
        const child = spawn(node, [fileURLToPath(new URL("./speech-setup-worker.mjs", import.meta.url))], {
            stdio: ["ignore", "ignore", "ignore", "ipc"], windowsHide: true,
        });
        let result, timer, killTimer;
        const stop = () => {
            if (child.connected) child.send({ type: "cancel" });
            killTimer ??= setTimeout(() => child.kill(), 2000);
        };
        const watchdog = () => {
            clearTimeout(timer);
            timer = setTimeout(() => { result = { error: "Speech setup stopped responding. Retry the download." }; stop(); }, 120000);
        };
        signal?.addEventListener("abort", stop, { once: true });
        child.on("message", (m) => {
            watchdog();
            if (m?.type === "progress") onProgress(m);
            else if (m?.type === "result") result = m;
        });
        const cleanup = () => { clearTimeout(timer); clearTimeout(killTimer); signal?.removeEventListener("abort", stop); };
        child.on("error", (e) => { cleanup(); reject(e); });
        child.on("exit", () => {
            cleanup();
            if (signal?.aborted) reject(new Error("cancelled"));
            else if (result?.error) reject(new Error(result.error));
            else if (result) resolveResult(result);
            else reject(new Error("Speech setup helper exited before reporting a result. Retry setup."));
        });
        child.send({ type: "prepare", config, download });
        watchdog();
    });
}

// File discovery only; the worker separately checks the cached model and loads it.
export function speechInputFound(env = process.env) {
    return discoverSpeechDependencies({ env }).found;
}

export function createSetup({
    home,
    manifest,
    fetchImpl = globalThis.fetch,
    onChange = () => {},
    platform = process.platform,
    arch = process.arch,
    env = process.env,
    speechRunner = runSpeechSetup,
    tar = platform === "win32" ? join(env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe") : "/usr/bin/tar",
}) {
    home = resolve(home);
    const setupDir = join(home, ".setup");
    const downloadsDir = join(setupDir, "downloads");
    const stagingDir = join(setupDir, "staging");
    const lockFile = join(setupDir, "lock");
    const here = `${platform}-${arch}`;
    const supported = Object.hasOwn(SUPPORTED_PLATFORMS, here);
    const runtime = speechRuntime(platform, arch);
    const speechAvailable = supported && !!runtime;
    // An item with "platforms" is downloaded only on those computers.
    const forHere = (item) => !item.platforms || item.platforms.includes(here);

    const inHome = (rel) => {
        const p = resolve(home, rel);
        if (!p.startsWith(home + sep)) throw new Error(`download target outside the data folder: ${rel}`);
        return p;
    };
    const items = new Map();
    for (const item of manifest.items) {
        if (!/^[a-z0-9_-]+$/i.test(item.id) || !item.url.startsWith("https://") || !/^[0-9a-f]{64}$/.test(item.sha256)) {
            throw new Error(`bad download entry: ${item.id}`);
        }
        if (!["file", "npm", "tar", "zip"].includes(item.unpack)) throw new Error(`bad unpack type for ${item.id}`);
        inHome(item.target);
        item.check.forEach(inHome);
        if (item.unpack === "zip") {
            if (!item.members?.length) throw new Error(`no archive members for ${item.id}`);
            for (const member of item.members) {
                if (typeof member.source !== "string" || !/^[a-zA-Z0-9_.\-/]+$/.test(member.source) || member.source.split("/").includes("..") || member.source.startsWith("/")) throw new Error(`bad archive member for ${item.id}`);
                inHome(member.target);
            }
        }
        if (item.platforms !== undefined && (!Array.isArray(item.platforms) || !item.platforms.every((p) => typeof p === "string"))) throw new Error(`bad platforms for ${item.id}`);
        items.set(item.id, item);
    }
    for (const g of manifest.groups) {
        for (const id of g.items) if (!items.has(id)) throw new Error(`group ${g.id} lists unknown item ${id}`);
    }
    // Each group keeps only this computer's items; a group left with none (speech input on an Intel Mac) is not offered.
    const groups = new Map(manifest.groups.map((g) => [g.id, { ...g, items: g.items.filter((id) => forHere(items.get(id))) }]).filter(([, g]) => g.items.length));

    let running = null;
    let error = null;
    let errorGroup = null;
    let abort = null;
    let jobGroup = null;
    let lastEmit = 0;
    let emitTimer;
    let speech = { ready: false, checking: false, error: null };
    let refreshing = null, refreshAbort = null, refreshForMeeting = false, lastProbeKey = null;
    const speechOptions = { env, managedHome: home, platform, arch };
    const speechMarker = join(setupDir, "speech-input.json");

    const marker = (item) => join(setupDir, `${item.id}.json`);

    function itemReady(item) {
        try {
            if (JSON.parse(readFileSync(marker(item), "utf8")).sha256 !== item.sha256) return false;
        } catch {
            return false;
        }
        return item.check.every((rel) => existsSync(inHome(rel)));
    }

    function groupReady(id) {
        if (id === "speech") return !!validatedSpeechSelection(speechOptions).validated;
        const g = groups.get(id);
        return !!g && g.items.every((i) => itemReady(items.get(i)));
    }

    function status() {
        const selected = speechAvailable ? validatedSpeechSelection(speechOptions) : null;
        const discovered = speechAvailable ? speechDependencyCandidates(speechOptions) : null;
        const speechReady = !!selected?.validated;
        return {
            supported,
            platform: here,
            platformLabel: SUPPORTED_PLATFORMS[here] ?? here,
            speechAvailable,
            home,
            speechInput: speechReady,
            speechInputError: speechReady ? null : speechAvailable ? speech.error ?? discovered?.error : supported ? `Speech input is not available on an ${SUPPORTED_PLATFORMS[here]}.` : null,
            checkingSpeech: speech.checking,
            running: running && { ...running },
            error,
            errorGroup,
            groups: [...groups.values()].map((g) => {
                const list = g.items.map((id) => items.get(id));
                const ready = list.map((item) => g.id === "speech" && discovered?.candidates.length ? true : itemReady(item));
                return {
                    id: g.id,
                    label: g.label,
                    purpose: g.purpose,
                    optional: !!g.optional,
                    model: g.model ?? null,
                    ready: g.id === "speech" ? speechReady : ready.every(Boolean),
                    downloadBytes: g.id === "speech" && discovered?.candidates.length ? 0 : list.reduce((n, item, i) => n + (ready[i] ? 0 : item.size), 0),
                    totalBytes: list.reduce((n, item) => n + item.size, 0),
                    items: list.map((item, i) => ({
                        id: item.id,
                        label: item.label,
                        host: new URL(item.url).host,
                        url: item.url,
                        size: item.size,
                        licence: item.licence,
                        licenceUrl: item.licenceUrl,
                        ready: ready[i],
                    })),
                };
            }),
        };
    }

    async function markSpeechReady(result) {
        const signature = speechValidationSignature(result.config, result.modelPath);
        if (!signature) throw new Error("Speech loaded, but its model files could not be validated. Refresh Setup to check again.");
        await writeFileAtomic(speechMarker, JSON.stringify({ config: result.config, model: SPEECH_MODEL, modelPath: result.modelPath, signature }));
        speech = { ready: true, checking: false, error: null };
        if (errorGroup === "speech" || [...groups.values()].filter((g) => !g.optional).every((g) => groupReady(g.id))) { error = null; errorGroup = null; }
        lastProbeKey = null;
        changed(true);
    }

    async function probeSpeech(signal) {
        const discovered = speechDependencyCandidates(speechOptions);
        if (!discovered.candidates.length) { speech = { ready: false, checking: false, error: discovered.error }; return false; }
        for (const config of discovered.candidates) {
            if (!existsSync(config.modelCacheDir)) continue; // cached-only probes never create a new cache
            try {
                const result = await speechRunner(config, { signal });
                if (result.ready) { await markSpeechReady(result); return true; }
            } catch (e) {
                if (signal.aborted) throw e;
                speech.error = e.message;
            }
        }
        speech = { ready: false, checking: false, error: "The speech model is not ready. Use Download required files." };
        return false;
    }

    async function refresh({ meeting = false } = {}) {
        if (!supported || running || abort) return status();
        if (!speechAvailable) {
            // Nothing to probe without speech input; an old error goes once every required file is ready.
            if ([...groups.values()].filter((g) => !g.optional).every((g) => groupReady(g.id))) { error = null; errorGroup = null; }
            return status();
        }
        if (validatedSpeechSelection(speechOptions).validated) {
            speech.error = null;
            if ([...groups.values()].filter((g) => !g.optional).every((g) => groupReady(g.id))) { error = null; errorGroup = null; }
            return status();
        }
        if (refreshing) {
            refreshForMeeting ||= meeting;
            return refreshing;
        }
        const discovered = speechDependencyCandidates(speechOptions);
        const key = JSON.stringify(discovered.candidates.map(speechCandidateSignature));
        if (key === lastProbeKey && !speech.checking) return status();
        lastProbeKey = key;
        refreshAbort = new AbortController();
        refreshForMeeting = meeting;
        refreshing = (async () => {
            const lock = await tryLock(lockFile, { staleMs: 60_000 });
            if (!lock) { lastProbeKey = null; return status(); }
            lock.keepFresh();
            speech.checking = true;
            changed(true);
            try { await probeSpeech(refreshAbort.signal); }
            catch (e) { speech.error = e.message; }
            finally { speech.checking = false; await lock.release(); changed(true); }
            return status();
        })().finally(() => { refreshing = null; refreshAbort = null; refreshForMeeting = false; });
        return refreshing;
    }

    function emit() {
        lastEmit = Date.now();
        try {
            onChange(status());
        } catch {
            // A listener problem must not stop a download.
        }
    }

    // Progress is sent about twice a second; state changes go out at once.
    function changed(now = false) {
        const wait = 500 - (Date.now() - lastEmit);
        if (now || wait <= 0) {
            clearTimeout(emitTimer);
            emitTimer = undefined;
            emit();
        } else if (!emitTimer) {
            emitTimer = setTimeout(() => {
                emitTimer = undefined;
                emit();
            }, wait);
            emitTimer.unref?.();
        }
    }

    // The lock is published whole (see file-lock.mjs), so another session never reads it half written.
    // It is kept fresh while the download runs, and a lock whose session has ended is taken over.
    async function takeLock() {
        const lock = await tryLock(lockFile, { staleMs: 60_000 });
        if (!lock) throw httpError(409, "Another Copilot session is downloading these files. Try again when it has finished.");
        lock.keepFresh();
        return lock;
    }

    function runTar(args, label, signal) {
        return new Promise((done, fail) => {
            const child = spawn(tar, args, { stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
            let stderr = "";
            child.stderr.on("data", (c) => {
                stderr = (stderr + c).slice(-2000);
            });
            const stop = () => child.kill();
            signal.addEventListener("abort", stop, { once: true });
            child.on("error", (e) => fail(new Error(`Could not unpack ${label}: ${e.message}`)));
            child.on("close", (code) => {
                signal.removeEventListener("abort", stop);
                if (signal.aborted) fail(new Error("cancelled"));
                else if (code === 0) done();
                else {
                    const lines = stderr.trim().split("\n").filter((l) => l.trim() && !/Error exit delayed/i.test(l));
                    fail(new Error(`Could not unpack ${label}: ${lines.pop()?.trim() || `tar exited with ${code}`}`));
                }
            });
        });
    }

    async function download(item, part, signal) {
        const hash = createHash("sha256");
        let have = 0;
        try {
            have = (await stat(part)).size;
        } catch {
            // No earlier partial download.
        }
        if (have >= item.size) {
            await rm(part, { force: true });
            have = 0;
        }
        // Carry on from an earlier partial download when the server allows it.
        if (have) for await (const chunk of createReadStream(part)) hash.update(chunk);
        const res = await fetchImpl(item.url, { signal, redirect: "follow", headers: have ? { Range: `bytes=${have}-` } : {} });
        if (!res.ok || !res.body) throw new Error(`${item.label}: the server answered ${res.status}.`);
        let received = have;
        let fresh = hash;
        if (have && res.status !== 206) {
            received = 0;
            fresh = createHash("sha256");
        }
        running.received = received;
        const count = new Transform({
            transform(chunk, _enc, cb) {
                received += chunk.length;
                if (received > item.size) return cb(new Error(`${item.label} is larger than expected, so it was not used.`));
                fresh.update(chunk);
                running.received = received;
                changed();
                cb(null, chunk);
            },
        });
        await pipeline(Readable.fromWeb(res.body), count, createWriteStream(part, { flags: received ? "a" : "w" }), { signal });
        if (received !== item.size || fresh.digest("hex") !== item.sha256) {
            await rm(part, { force: true });
            throw new Error(`${item.label} did not match the expected checksum, so it was not used. Try again.`);
        }
    }

    async function install(item, signal) {
        await mkdir(downloadsDir, { recursive: true });
        const part = join(downloadsDir, `${item.id}.part`);
        await download(item, part, signal);
        running.received = item.size;
        running.unpacking = item.unpack !== "file";
        changed(true);
        const target = inHome(item.target);
        await mkdir(dirname(target), { recursive: true });
        if (item.unpack === "file") {
            await patiently(() => rm(target, { force: true }));
            await patiently(() => rename(part, target));
        } else if (item.unpack === "zip") {
            const staging = join(stagingDir, item.id);
            await patiently(() => rm(staging, { recursive: true, force: true }));
            await mkdir(staging, { recursive: true });
            await runTar(["-xf", part, "-C", staging, ...item.members.map((m) => m.source)], item.label, signal);
            for (const member of item.members) {
                if (signal.aborted) throw new Error("cancelled");
                const destination = inHome(member.target);
                await mkdir(dirname(destination), { recursive: true });
                await patiently(() => rm(destination, { force: true }));
                await patiently(() => rename(join(staging, member.source), destination));
            }
            await rm(part, { force: true });
        } else {
            const staging = join(stagingDir, item.id);
            await patiently(() => rm(staging, { recursive: true, force: true }));
            await mkdir(staging, { recursive: true });
            const members = item.unpack === "tar" ? item.members ?? [] : [];
            await runTar(["-xf", part, "-C", staging, "--strip-components", "1", ...members], item.label, signal);
            await patiently(() => rm(target, { recursive: true, force: true }));
            await patiently(() => rename(staging, target));
            await patiently(() => rm(part, { force: true }));
        }
        const missing = item.check.filter((rel) => !existsSync(inHome(rel)));
        if (missing.length) throw new Error(`${item.label} was unpacked but ${missing[0]} is missing.`);
        await writeFile(marker(item), JSON.stringify({ id: item.id, url: item.url, size: item.size, sha256: item.sha256, installedAt: new Date().toISOString() }, null, 2));
    }

    async function run(group, todo, signal, lock) {
        try {
            for (const [i, item] of todo.entries()) {
                if (signal.aborted) throw new Error("cancelled");
                if (itemReady(item)) continue;
                running = { group: group.id, item: item.id, label: item.label, index: i + 1, count: todo.length, received: 0, total: item.size };
                changed(true);
                await install(item, signal);
            }
            if (group.speech && !groupReady("speech")) {
                const managedRuntime = managedRuntimeDir(home, runtime);
                if (groups.get("speech")?.items.every((id) => itemReady(items.get(id)))) await writeFile(join(managedRuntime, ".complete"), "complete");
                if (!(await probeSpeech(signal))) {
                    const discovered = speechDependencyCandidates(speechOptions);
                    if (!discovered.canInstall || !discovered.candidates.length) throw new Error(discovered.error);
                    const managedCache = join(home, "voice-stt", "models");
                    const config = { ...discovered.candidates[0], modelCacheDir: managedCache };
                    running = { group: "speech", label: "Speech input model", phase: "model-download", percent: 0 };
                    changed(true);
                    const result = await speechRunner(config, { download: true, signal, onProgress: (p) => { Object.assign(running, p); changed(); } });
                    if (!result.ready) throw new Error(result.reason ?? "The speech model could not be validated.");
                    await markSpeechReady(result);
                }
            }
            error = null;
            errorGroup = null;
        } catch (e) {
            error = signal.aborted ? "Download cancelled. Press Download to carry on." : e.message;
            errorGroup = running?.group ?? group.id;
        } finally {
            running = null;
            abort = null;
            jobGroup = null;
            await rm(stagingDir, { recursive: true, force: true }).catch(() => {});
            await lock.release();
            changed(true);
        }
    }

    // Starts the downloads for one group and returns at once; progress arrives through onChange.
    async function start(groupId) {
        const group = groupId === "required" ? { id: "required", speech: speechAvailable, items: [...groups.values()].filter((g) => !g.optional).flatMap((g) => g.items) }
            : groupId === "meeting" && speechAvailable ? { id: "meeting", speech: true, items: ["speech", "speaker"].flatMap((id) => groups.get(id)?.items ?? []) }
            : groupId === "speech-speaker" && speechAvailable ? { id: "speech-speaker", speech: true, items: ["speech", "speaker"].flatMap((id) => groups.get(id)?.items ?? []) }
            : groupId === "speech-voice" ? { id: "speech-voice", speech: speechAvailable, items: ["speech", "voice"].flatMap((id) => groups.get(id)?.items ?? []) }
            : groups.get(groupId) && { ...groups.get(groupId), speech: groupId === "speech" };
        if (!supported) throw httpError(400, "The Companion's speech files are available for Windows x64 and Macs only.");
        if (!group) throw httpError(400, "unknown download group");
        if (running || abort) throw httpError(409, "A download is already running.");
        const controller = abort = new AbortController();
        jobGroup = group.id;
        let lock;
        try {
            if (refreshing) { refreshAbort?.abort(); await refreshing; }
            if (controller.signal.aborted) throw httpError(409, "Download cancelled.");
            const discovered = speechDependencyCandidates(speechOptions);
            if (group.speech && !discovered.canInstall) throw httpError(400, discovered.error);
            const speechItems = new Set(groups.get("speech")?.items ?? []);
            const todo = [...new Set(group.items)].map((id) => items.get(id)).filter((item) => !itemReady(item) && !(speechItems.has(item.id) && discovered.candidates.length));
            if (!todo.length && (!group.speech || groupReady("speech"))) { error = null; errorGroup = null; return status(); }
            if (typeof fetchImpl !== "function") throw httpError(500, "This Node.js has no fetch.");
            lock = await takeLock();
            if (controller.signal.aborted) throw httpError(409, "Download cancelled.");
            error = null;
            errorGroup = null;
            running = { group: group.id, label: "Preparing required files", index: 0, count: todo.length, received: 0, total: 0 };
            void run(group, todo, controller.signal, lock);
            lock = null; // run owns it now
            return status();
        } finally {
            if (lock) await lock.release();
            if (!running) {
                abort = null;
                jobGroup = null;
            }
        }
    }

    function cancel({ preserveMeeting = false } = {}) {
        if (!preserveMeeting || jobGroup !== "meeting") abort?.abort();
        if (!preserveMeeting || !refreshForMeeting) refreshAbort?.abort();
        return status();
    }

    return { status, refresh, start, cancel, markSpeechReady, groupReady, itemReady: (id) => itemReady(items.get(id)) };
}
