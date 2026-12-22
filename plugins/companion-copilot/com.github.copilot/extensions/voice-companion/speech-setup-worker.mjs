// A short-lived public-SDK client. Native state stays out of the extension process.
import { dirname } from "node:path";
import { pathToFileURL } from "node:url";
import { SPEECH_MODEL } from "./speech-dependencies.mjs";

export async function prepareSpeech({ config, download = false, signal, progress = () => {}, importSdk = (file) => import(pathToFileURL(file).href) }) {
    const { FoundryLocalManager } = await importSdk(config.sdkPath);
    const manager = await FoundryLocalManager.createAsync({
        appName: "copilot-voice-spike", libraryPath: config.libraryPath, modelCacheDir: config.modelCacheDir,
        disableNonessentialTelemetry: true, additionalSettings: { AzureCatalogFilter: "'',test" },
    });
    const find = (list) => list.find((m) => m.alias === SPEECH_MODEL || m.id?.startsWith(SPEECH_MODEL));
    let model = find(await manager.catalog.getCachedModels());
    if (!model && download) {
        if (signal.aborted) throw Object.assign(new Error("cancelled"), { name: "AbortError" });
        const available = await manager.catalog.getModel(SPEECH_MODEL);
        await available.download((percent) => progress({ phase: "model-download", percent }), signal);
        model = find(await manager.catalog.getCachedModels());
    }
    if (!model) return { ready: false, reason: "The speech model is not downloaded yet." };
    if (signal.aborted) throw Object.assign(new Error("cancelled"), { name: "AbortError" });
    try {
        progress({ phase: "model-validation" });
        await model.load();
        if (signal.aborted) throw Object.assign(new Error("cancelled"), { name: "AbortError" });
        return { ready: true, model: SPEECH_MODEL, modelPath: model.path, config };
    } finally {
        await model.unload().catch(() => {});
    }
}

if (process.send) {
    const abort = new AbortController();
    let started = false;
    const send = (m) => process.connected && process.send(m);
    process.on("message", (m) => {
        if (m?.type === "cancel") { abort.abort(); return; }
        if (m?.type !== "prepare" || started) return;
        started = true;
        // On a Mac the runtime opens its ONNX libraries by name, so start in its folder to help it find them.
        if (process.platform === "darwin" && typeof m.config?.libraryPath === "string") { try { process.chdir(dirname(m.config.libraryPath)); } catch { /* keep the current folder */ } }
        prepareSpeech({ ...m, signal: abort.signal, progress: (p) => send({ type: "progress", ...p }) })
            .then((result) => send({ type: "result", ...result }))
            .catch((e) => send({ type: "result", ready: false, error: abort.signal.aborted ? "cancelled" : e.message }))
            .finally(() => setTimeout(() => process.exit(0), 20));
    });
    process.on("disconnect", () => process.exit(0));
}
