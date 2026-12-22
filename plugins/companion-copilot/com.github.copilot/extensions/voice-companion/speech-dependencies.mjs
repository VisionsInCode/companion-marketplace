// Locate files only. SDK import, native loading and model readiness belong to the worker.
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import paths from "./paths.cjs";

export const SPEECH_MODEL = "nemotron-3.5-asr-streaming-0.6b";
export const MANAGED_RUNTIME_HASH = "ea98eddb22f5";

// Where Copilot keeps the speech SDK and runtime, and what the runtime's native files are called, per computer.
// The pinned SDK v1 runtime exists for Windows x64 and for Macs with Apple silicon only; an Intel Mac has none.
export const SPEECH_RUNTIMES = Object.freeze({
    "win32-x64": Object.freeze({ pkg: "win32-x64", rid: "win-x64", core: "Microsoft.AI.Foundry.Local.Core.dll", libs: Object.freeze(["onnxruntime.dll", "onnxruntime-genai.dll"]) }),
    "darwin-arm64": Object.freeze({ pkg: "darwin-arm64", rid: "osx-arm64", core: "Microsoft.AI.Foundry.Local.Core.dylib", libs: Object.freeze(["libonnxruntime.dylib", "libonnxruntime-genai.dylib"]) }),
});
export const speechRuntime = (platform = process.platform, arch = process.arch) => SPEECH_RUNTIMES[`${platform}-${arch}`] ?? null;
export const managedRuntimeDir = (managedHome, runtime) => join(managedHome, "voice-stt", "runtime", MANAGED_RUNTIME_HASH, runtime.rid);
// The Copilot CLI's cache folder, as the CLI itself chooses it.
export function copilotCache(env = process.env, home = homedir(), platform = process.platform) {
    if (env.COPILOT_CACHE_HOME !== undefined) return env.COPILOT_CACHE_HOME;
    if (platform === "darwin") return join(home, "Library", "Caches", "copilot");
    if (platform === "win32") return join(env.LOCALAPPDATA || join(home, ".cache"), "copilot");
    return join(env.XDG_CACHE_HOME || join(home, ".cache"), "copilot");
}

const sdkRoot = (pkg) => join(pkg, "foundry-local-sdk", "node_modules", "foundry-local-sdk");
const fileExists = (file) => { try { return statSync(file).isFile(); } catch { return false; } };

function packageInfo(pkg) {
    const root = sdkRoot(pkg), sdkPath = join(root, "dist", "index.js");
    if (!fileExists(sdkPath)) throw new Error(`Copilot speech SDK was not found in ${pkg}.`);
    let version;
    try { version = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version; }
    catch { throw new Error(`Copilot speech SDK package metadata is missing or invalid in ${pkg}.`); }
    if (typeof version !== "string" || !/^1\./.test(version)) throw new Error(`Unsupported Copilot speech SDK version ${version ?? "unknown"} in ${pkg}; this plugin supports the pinned v1 runtime layout.`);
    let deps;
    try { deps = JSON.parse(readFileSync(join(root, "deps_versions.json"), "utf8")); }
    catch { throw new Error(`Copilot speech SDK dependency manifest is missing or invalid in ${pkg}.`); }
    const artifacts = [
        { name: "Microsoft.AI.Foundry.Local.Core", version: deps["foundry-local-core"]?.nuget },
        { name: "Microsoft.ML.OnnxRuntime.Foundry", version: deps.onnxruntime?.version },
        { name: "Microsoft.ML.OnnxRuntimeGenAI.Foundry", version: deps["onnxruntime-genai"]?.version },
    ];
    if (artifacts.some((a) => typeof a.version !== "string" || !a.version.trim())) {
        throw new Error(`Unsupported Copilot speech SDK dependency manifest in ${pkg}; a pinned Foundry Core runtime is required.`);
    }
    const runtimeHash = createHash("sha256").update(JSON.stringify({ schema: 1, artifacts })).digest("hex").slice(0, 12);
    return { pkg, sdkPath, runtimeHash };
}

const directories = (base) => {
    try { return readdirSync(base, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => join(base, e.name)); }
    catch { return []; }
};
function versionOrder(a, b) {
    const av = basename(a), bv = basename(b), stable = (v) => /^\d+\.\d+\.\d+$/.test(v);
    if (stable(av) !== stable(bv)) return stable(av) ? -1 : 1;
    return bv.localeCompare(av, "en", { numeric: true });
}

export function discoverSpeechDependencies({ env = process.env, home = homedir(), platform = process.platform, arch = process.arch } = {}) {
    const modelCacheDir = join(home, ".github-copilot-cli", "cache", "models");
    try {
        const runtime = speechRuntime(platform, arch);
        if (!runtime) throw new Error(`Speech input is not available on this computer (${platform}-${arch}). Typing, spoken replies and the avatar still work.`);
        const CORE = runtime.core, DLLS = [CORE, ...runtime.libs];
        if (env.COPILOT_CACHE_HOME !== undefined && !env.COPILOT_CACHE_HOME.trim()) throw new Error("COPILOT_CACHE_HOME is empty; set a valid Copilot cache directory or remove the override.");
        const cache = copilotCache(env, home, platform);
        let info;
        if (env.CLI_PKG !== undefined) {
            if (!env.CLI_PKG.trim()) throw new Error("CLI_PKG is empty; set a valid Copilot package directory or remove the override.");
            info = packageInfo(resolve(env.CLI_PKG)); // explicit overrides never fall back silently
        } else {
            const candidates = [...new Set([
                ...directories(join(cache, "pkg", runtime.pkg)),
                ...(platform === "win32" ? directories(join(env.LOCALAPPDATA || join(home, "AppData", "Local"), "copilot", "pkg", runtime.pkg)) : []),
                ...directories(join(home, ".copilot", "pkg", runtime.pkg)),
            ])].sort(versionOrder);
            let lastError;
            for (const pkg of candidates) {
                try { info = packageInfo(pkg); break; } catch (e) { lastError ??= e; }
            }
            if (!info) throw lastError ?? new Error("Copilot speech SDK was not found in the installed Copilot packages. Set up speech in Copilot CLI (/voice on), then reopen this panel.");
        }
        let libraryPath;
        if (env.FOUNDRY_LIB !== undefined) {
            if (!env.FOUNDRY_LIB.trim()) throw new Error("FOUNDRY_LIB is empty; set a valid runtime path or remove the override.");
            const override = resolve(env.FOUNDRY_LIB);
            libraryPath = basename(override).toLowerCase() === CORE.toLowerCase() ? override : join(override, CORE);
            if (!DLLS.every((dll) => fileExists(join(dirname(libraryPath), dll)))) {
                throw new Error(`FOUNDRY_LIB does not contain the required Copilot speech runtime ${platform === "win32" ? "DLLs" : "libraries"}: ${override}. Correct or remove this override.`);
            }
        } else {
            const dir = join(cache, "foundry", info.runtimeHash, runtime.rid);
            if (!fileExists(join(dir, ".complete")) || !DLLS.every((dll) => fileExists(join(dir, dll)))) {
                throw new Error(`The matching Copilot speech runtime is missing: ${dir}. Open Copilot CLI /voice on to review its runtime setup, then reopen this panel.`);
            }
            libraryPath = join(dir, CORE);
        }
        return { found: true, ...info, libraryPath, modelCacheDir, error: null };
    } catch (e) {
        return { found: false, modelCacheDir, error: e.message };
    }
}

export function speechDependencyCandidates({ env = process.env, home = homedir(), managedHome = paths.dataHome(env), platform = process.platform, arch = process.arch } = {}) {
    const runtime = speechRuntime(platform, arch);
    const installed = discoverSpeechDependencies({ env, home, platform, arch });
    if (!runtime) return { candidates: [], error: installed.error, canInstall: false, available: false };
    const explicit = env.CLI_PKG !== undefined || env.FOUNDRY_LIB !== undefined || env.COPILOT_CACHE_HOME === "";
    if (explicit && !installed.found) return { candidates: [], error: installed.error, canInstall: false };
    const modelCacheDir = join(managedHome, "voice-stt", "models");
    const managedRuntime = managedRuntimeDir(managedHome, runtime);
    const managed = fileExists(join(managedRuntime, ".complete")) ? discoverSpeechDependencies({ home, platform, arch, env: {
        ...env, CLI_PKG: join(managedHome, "voice-stt", "sdk"), FOUNDRY_LIB: managedRuntime,
    } }) : null;
    const stacks = explicit ? [installed] : [installed, managed].filter((s) => s?.found);
    const candidates = [], seen = new Set();
    for (const stack of stacks) {
        for (const cache of [stack.modelCacheDir, modelCacheDir]) {
            const candidate = { ...stack, modelCacheDir: cache };
            const key = JSON.stringify([candidate.sdkPath, candidate.libraryPath, cache]);
            if (!seen.has(key)) { seen.add(key); candidates.push(candidate); }
        }
    }
    return { candidates, canInstall: true, error: candidates.length ? null : "Speech input files are not installed. Use Download required files in Setup." };
}

function fileTree(root, required = true) {
    const out = [];
    let visited = 0;
    function visit(file) {
        let info;
        try { info = lstatSync(file); } catch { if (required) throw new Error("speech files changed"); return; }
        if (++visited > 10000 || info.isSymbolicLink()) throw new Error("speech file tree is not supported");
        if (info.isDirectory()) {
            for (const name of readdirSync(file).sort()) visit(join(file, name));
        } else if (info.isFile()) out.push([file, info.size, info.mtimeMs]);
    }
    visit(root);
    return out;
}

export function speechCandidateSignature(config) {
    try {
        return createHash("sha256").update(JSON.stringify([
            config.sdkPath, config.libraryPath, config.modelCacheDir,
            fileTree(dirname(dirname(config.sdkPath))), fileTree(dirname(config.libraryPath)), fileTree(config.modelCacheDir, false),
        ])).digest("hex");
    } catch { return null; }
}

export function speechValidationSignature(config, modelPath) {
    try {
        const cache = resolve(config.modelCacheDir), model = resolve(modelPath);
        if (model !== cache && !model.startsWith(cache + (process.platform === "win32" ? "\\" : "/"))) return null;
        const info = statSync(model);
        const modelFiles = fileTree(info.isDirectory() ? model : dirname(model));
        if (!modelFiles.length || (info.isFile() && info.size <= 0)) return null;
        return createHash("sha256").update(JSON.stringify([
            config.sdkPath, config.libraryPath, config.modelCacheDir,
            fileTree(dirname(dirname(config.sdkPath))), fileTree(dirname(config.libraryPath)), model, modelFiles,
        ])).digest("hex");
    } catch { return null; }
}

export function validatedSpeechSelection(options = {}) {
    const managedHome = options.managedHome ?? paths.dataHome(options.env);
    const discovered = speechDependencyCandidates({ ...options, managedHome });
    try {
        const marker = JSON.parse(readFileSync(join(managedHome, ".setup", "speech-input.json"), "utf8"));
        const config = discovered.candidates.find((c) => c.sdkPath === marker.config?.sdkPath && c.libraryPath === marker.config?.libraryPath && c.modelCacheDir === marker.config?.modelCacheDir);
        if (config && marker.model === SPEECH_MODEL && marker.signature && marker.signature === speechValidationSignature(config, marker.modelPath)) return { ...config, validated: true, modelPath: marker.modelPath };
    } catch { /* No completed validation, or files changed since it. */ }
    return { ...discovered, found: false, validated: false };
}
