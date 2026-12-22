// The short note the panel adds to what it sends: a photo, what to call the user, and the companion's
// name. Copilot sees the note; the chat shows only the user's own words (displayPrompt).
export const MAX_NAME_LENGTH = 40;

// A name fit to quote inside the note: one short line, without quotes or brackets that could end it.
export function cleanName(value) {
    if (typeof value !== "string") return "";
    return value
        .replace(/[\p{C}"“”„«»()[\]{}<>\\]/gu, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, MAX_NAME_LENGTH)
        .trim();
}

/**
 * @param {string} text the user's words
 * @param {{ userName?: string, companionName?: string, photoNote?: string }} [extra]
 * @returns {{ prompt: string, displayPrompt?: string }}
 */
export function composePrompt(text, { userName, companionName, photoNote } = {}) {
    const parts = [];
    if (photoNote) parts.push(photoNote);
    const you = cleanName(userName);
    const me = cleanName(companionName);
    if (you) parts.push(`call me "${you}" now and then, not in every reply`);
    if (me) parts.push(`I call you "${me}"`);
    if (!parts.length) return { prompt: text };
    return { prompt: `${text}\n\n(Voice panel: ${parts.join("; ")}.)`, displayPrompt: text };
}
