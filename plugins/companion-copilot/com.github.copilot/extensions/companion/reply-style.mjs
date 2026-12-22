// Optional per-user reply guidance ("Thoughtful replies"), stored locally in user/reply-style.json
// under a shared file lock so every Copilot chat reads the latest preference.
import { readFile } from "node:fs/promises";
import { patiently, withLock, writeFileAtomic } from "./file-lock.mjs";

export const MAX_REPLY_STYLE_LENGTH = 1000;
export const DEFAULT_REPLY_STYLE_TEXT = "Before each reply in this chat, consider two or three ways to answer. Take into account what I just said, what we already know, and what I’m trying to do. Give me the one answer that feels most natural, useful, and honest. Be warm when it helps and direct when you disagree.";

const DEFAULT_STATE = Object.freeze({ enabled: false, text: DEFAULT_REPLY_STYLE_TEXT });

export function normalizeReplyStyleText(value) {
    return typeof value === "string" ? value.replace(/\r\n?/g, "\n").trim() : "";
}

export function validReplyStyle(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    const { enabled, text } = value;
    if (typeof enabled !== "boolean" || typeof text !== "string") return false;
    const norm = normalizeReplyStyleText(text);
    if ([...norm].length > MAX_REPLY_STYLE_LENGTH) return false;
    if (enabled && !norm) return false;
    // Allow ordinary newlines and tabs; reject control/format/surrogate/line-separator characters.
    if (/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(norm.replace(/[\n\t]/g, ""))) return false;
    return true;
}

export function replyStylePromptContext(state) {
    if (!state || state.enabled !== true) return undefined;
    const text = normalizeReplyStyleText(state.text);
    if (!text || !validReplyStyle({ enabled: true, text })) return undefined;
    return `Companion user reply preference (explicitly enabled by the user on this computer): ${text}`;
}

export function createReplyStyle({ file }) {
    const lockFile = `${file}.lock`;
    let queue = Promise.resolve();

    async function read() {
        try {
            const raw = JSON.parse(await patiently(() => readFile(file, "utf8")));
            if (validReplyStyle(raw)) {
                return { enabled: raw.enabled, text: normalizeReplyStyleText(raw.text) || DEFAULT_REPLY_STYLE_TEXT };
            }
        } catch {
            // Missing or malformed file falls back to the disabled default without crashing.
        }
        return { ...DEFAULT_STATE };
    }

    async function save(next) {
        if (!validReplyStyle(next)) {
            const err = new Error(next?.enabled && !normalizeReplyStyleText(next?.text)
                ? "Enter wording for Thoughtful replies."
                : `Use up to ${MAX_REPLY_STYLE_LENGTH} characters of plain text.`);
            err.status = 400;
            throw err;
        }
        const clean = {
            enabled: next.enabled,
            text: normalizeReplyStyleText(next.text) || DEFAULT_REPLY_STYLE_TEXT,
        };
        const run = async () => withLock(lockFile, async () => {
            await writeFileAtomic(file, JSON.stringify({ schemaVersion: 1, ...clean }, null, 2));
            return clean;
        });
        const pending = queue.then(run, run);
        queue = pending.catch(() => {});
        return pending;
    }

    return { read, save };
}
