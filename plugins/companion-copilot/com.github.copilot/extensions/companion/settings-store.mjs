// The panel's settings (companion name, Loyal to me, voice, ...), kept in one small JSON file in the
// user's Copilot folder. The page's own browser storage is lost whenever the server gets a new port,
// which happens on every app restart, so this file is what makes the settings stick.
// Every Copilot chat runs its own copy of the extension and shares this file, so each read comes from
// disk and each change is merged into the latest copy under a lock (see file-lock.mjs).
import { readFile } from "node:fs/promises";
import { patiently, withLock, writeFileAtomic } from "./file-lock.mjs";

export const DIARY_SETTING = "voice-spike-diary";
export const VOICE_SETTING = "voice-spike-voice-enabled";
export const READ_ALOUD_SETTING = "voice-spike-read-aloud";
export const AVATAR_LOOK_SETTING = "voice-spike-avatar-look";
export const WARDROBE_SETTING = "voice-spike-wardrobe";
export const PICKED_SETTING = "voice-spike-companion-picked";
export const SETTING_KEYS = Object.freeze([
    VOICE_SETTING,
    READ_ALOUD_SETTING,
    AVATAR_LOOK_SETTING,
    PICKED_SETTING,
    "voice-spike-mode",
    "voice-spike-barge",
    "voice-spike-idle",
    "voice-spike-lang",
    "voice-spike-name",
    "voice-spike-name-mode",
    "voice-spike-user-name",
    "voice-spike-user-say",
    "voice-spike-amount",
    "voice-spike-speed",
    "voice-spike-ack",
    "voice-spike-voice",
    "voice-spike-voice-v",
    "voice-spike-lipsync",
    "voice-spike-avatar",
    "voice-spike-avatar-model",
    "voice-spike-avatar-view",
    "voice-spike-holiday",
    WARDROBE_SETTING,
    "voice-spike-marks",
    DIARY_SETTING,
    "voice-spike-loyal",
    "voice-spike-meeting-summary",
    "voice-spike-meeting-speak",
    "voice-spike-meeting-lang",
    "voice-spike-sections",
]);
export const MAX_VALUE_LENGTH = 200;

const KEY_SET = new Set(SETTING_KEYS);
const validValue = (v) => typeof v === "string" && v.length <= MAX_VALUE_LENGTH;

export async function voicePreference(values, hasLegacyVoice) {
    if (Object.hasOwn(values, VOICE_SETTING)) return values[VOICE_SETTING] === "1";
    if (["mode", "read-aloud", "loyal"].some((k) => values[`voice-spike-${k}`] === "1")) return true;
    if (["voice", "amount", "speed", "lang", "barge", "idle", "ack"].some((k) => values[`voice-spike-${k}`]?.trim())) return true;
    return !!(await hasLegacyVoice());
}

function cleanValues(raw) {
    const out = {};
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
    for (const [k, v] of Object.entries(raw)) if (KEY_SET.has(k) && validValue(v)) out[k] = v;
    return out;
}

/**
 * @param {{ file: string, stats?: Record<string, any> }} options
 */
export function createSettings({ file, stats = {} }) {
    const lockFile = `${file}.lock`;
    let queue = Promise.resolve();
    stats.file = file;
    stats.writes ??= 0;

    async function read({ strict = false } = {}) {
        try {
            const raw = JSON.parse(await patiently(() => readFile(file, "utf8")));
            if (strict && (!raw?.values || typeof raw.values !== "object" || Array.isArray(raw.values))) throw new Error("Invalid settings format");
            const values = cleanValues(raw?.values);
            const diaryRevision = Number.isSafeInteger(raw?.diaryRevision) ? raw.diaryRevision : 0;
            const diaryChangedAt = Number.isSafeInteger(raw?.diaryChangedAt) ? raw.diaryChangedAt : 0;
            delete stats.loadError;
            return { values, diaryRevision, diaryChangedAt };
        } catch (e) {
            if (e.code !== "ENOENT") {
                stats.loadError = e.message;
                if (strict) throw e;
            }
            return { values: {}, diaryRevision: 0, diaryChangedAt: 0 };
        }
    }

    const load = async (options) => (await read(options)).values;
    async function diaryPreference() {
        const { values, diaryRevision, diaryChangedAt } = await read({ strict: true });
        return { enabled: values[DIARY_SETTING] !== "off", revision: diaryRevision, changedAt: diaryChangedAt };
    }

    // Waits for queued writes, so a window opened right after a change already sees it.
    async function snapshot() {
        await queue;
        return { values: await load(), keys: SETTING_KEYS };
    }

    // `changes` maps a setting to its new text, or to null to remove it. Unknown settings and
    // values that are not short text are ignored. Writes run one at a time, in arrival order, and
    // only the settings named in `changes` are touched, so another chat's changes are kept.
    function patch(changes) {
        const run = queue.then(async () => {
            if (!changes || typeof changes !== "object" || Array.isArray(changes)) {
                return { status: 400, body: { error: "values must be an object" } };
            }
            try {
                return await withLock(lockFile, async () => {
                    let { values, diaryRevision, diaryChangedAt } = await read({ strict: true });
                    const wasOff = values[DIARY_SETTING] === "off";
                    let changed = 0;
                    let ignored = 0;
                    for (const [k, v] of Object.entries(changes)) {
                        if (!KEY_SET.has(k)) ignored++;
                        else if (v === null) {
                            if (Object.hasOwn(values, k)) {
                                delete values[k];
                                changed++;
                            }
                        } else if (!validValue(v)) ignored++;
                        else if (values[k] !== v) {
                            values[k] = v;
                            changed++;
                        }
                    }
                    if (changed) {
                        if (wasOff !== (values[DIARY_SETTING] === "off")) {
                            diaryRevision++;
                            diaryChangedAt = Date.now();
                        }
                        await writeFileAtomic(file, JSON.stringify({ values, ...(diaryRevision && { diaryRevision, diaryChangedAt }) }, null, 2));
                        stats.writes++;
                        stats.savedAt = new Date().toISOString();
                    }
                    return { status: 200, body: { values, changed, ignored } };
                });
            } catch (e) {
                stats.saveError = e.message;
                return { status: e.status ?? 500, body: { error: `could not save settings: ${e.message}` } };
            }
        });
        queue = run.catch(() => {});
        return run;
    }

    const withDiaryPreference = (fn) => withLock(lockFile, async () => fn(await diaryPreference()), { waitMs: 2000 });
    return { load, snapshot, patch, file, diaryPreference, withDiaryPreference };
}
