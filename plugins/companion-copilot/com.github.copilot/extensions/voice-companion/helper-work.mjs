// Human-readable activity lines and bounded text cleanup for helper sub-agents.
// Keeps full prompts out of the UI while giving concise step logs and bounded Markdown results.

export const HELPER_STEP_MAX = 30;
export const HELPER_JOB_MAX = 240;
export const HELPER_LATEST_MAX = 180;
export const HELPER_RESULT_MAX = 64_000;
export const HELPER_ERROR_MAX = 4_000;

const CONTROL_SINGLE = /[\u0000-\u001f\u007f]+/g;
const CONTROL_MULTI = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

export function cleanSingleLine(value, max = HELPER_JOB_MAX) {
    if (typeof value !== "string") return "";
    const cleaned = value.replace(CONTROL_SINGLE, " ").replace(/\s+/g, " ").trim();
    if (!cleaned) return "";
    return cleaned.length > max ? `${cleaned.slice(0, Math.max(1, max - 1)).trimEnd()}…` : cleaned;
}

export function cleanMultiline(value, max = HELPER_RESULT_MAX) {
    if (typeof value !== "string") return "";
    const cleaned = value.replace(/\r\n?/g, "\n").replace(CONTROL_MULTI, "").trim();
    if (!cleaned) return "";
    return cleaned.length > max ? `${cleaned.slice(0, max).trimEnd()}\n\n… (truncated)` : cleaned;
}

function shortPath(raw) {
    if (typeof raw !== "string") return "";
    const norm = raw.replace(/^\\\\\?\\/, "").replace(/\\/g, "/").replace(/\/+$/, "").trim();
    if (!norm) return "";
    const parts = norm.split("/").filter(Boolean);
    if (!parts.length) return "";
    return parts.length <= 2 ? parts.join("/") : parts.slice(-2).join("/");
}

function shortUrl(raw) {
    if (typeof raw !== "string") return "";
    try {
        const u = new URL(raw.trim());
        if (u.protocol !== "http:" && u.protocol !== "https:") return "";
        const path = u.pathname && u.pathname !== "/" ? u.pathname : "";
        return cleanSingleLine(`${u.host}${path}`, 90);
    } catch {
        return "";
    }
}

function parseArgs(args) {
    if (!args) return {};
    if (typeof args === "string") {
        try {
            const parsed = JSON.parse(args);
            return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
        } catch {
            return {};
        }
    }
    return typeof args === "object" && !Array.isArray(args) ? args : {};
}

function firstString(obj, keys) {
    for (const key of keys) {
        if (typeof obj[key] === "string" && obj[key].trim()) return obj[key];
    }
    return "";
}

export function describeToolStep(toolName, rawArgs) {
    const rawName = cleanSingleLine(String(toolName ?? ""), 60);
    const name = rawName.toLowerCase();
    const args = parseArgs(rawArgs);
    const file = shortPath(firstString(args, ["path", "file_path", "filePath", "file", "target_file"]));
    const pattern = cleanSingleLine(firstString(args, ["pattern", "query", "regex", "search", "glob"]), 90);
    const desc = cleanSingleLine(firstString(args, ["description", "title", "name"]), 90);
    const cmd = cleanSingleLine(firstString(args, ["command", "cmd", "script"]).split(/\r?\n/, 1)[0] ?? "", 90);
    const url = shortUrl(firstString(args, ["url", "uri"]));

    if (/^(view|read|read_file|get_file_contents|cat)$/.test(name)) {
        return cleanSingleLine(file ? `Reading ${file}` : "Reading file", HELPER_LATEST_MAX);
    }
    if (/^(grep|ripgrep|rg|search|search_code|search_code_subagent|semantic_code_search|find_in_files)$/.test(name) || name.includes("search_code")) {
        return cleanSingleLine(pattern ? `Searching for “${pattern}”` : desc ? `Searching: ${desc}` : "Searching code", HELPER_LATEST_MAX);
    }
    if (/^(glob|find_files|list_files|list_dir)$/.test(name)) {
        return cleanSingleLine(pattern ? `Finding ${pattern}` : file ? `Listing ${file}` : "Finding files", HELPER_LATEST_MAX);
    }
    if (/^(edit|edit_file|str_replace|str_replace_editor|apply_patch|replace_in_file)$/.test(name)) {
        return cleanSingleLine(file ? `Editing ${file}` : "Editing file", HELPER_LATEST_MAX);
    }
    if (/^(create|create_file|write|write_file)$/.test(name)) {
        return cleanSingleLine(file ? `Creating ${file}` : "Creating file", HELPER_LATEST_MAX);
    }
    if (/^(powershell|bash|shell|sh|run_command|terminal|exec)$/.test(name)) {
        const detail = desc || cmd;
        return cleanSingleLine(detail ? `Running ${detail}` : `Running ${rawName || "command"}`, HELPER_LATEST_MAX);
    }
    if (/^(web_fetch|fetch_url)$/.test(name)) {
        return cleanSingleLine(url ? `Fetching ${url}` : "Fetching web page", HELPER_LATEST_MAX);
    }
    if (/^(web_search|search_web)$/.test(name)) {
        return cleanSingleLine(pattern ? `Searching web for “${pattern}”` : "Searching the web", HELPER_LATEST_MAX);
    }
    if (name === "task") {
        return cleanSingleLine(desc ? `Starting helper: ${desc}` : "Starting helper", HELPER_LATEST_MAX);
    }
    if (name === "read_agent" || name === "write_agent") {
        const who = cleanSingleLine(firstString(args, ["agent_id"]), 40);
        return cleanSingleLine(name === "read_agent"
            ? (who ? `Checking helper ${who}` : "Checking helper")
            : (who ? `Messaging helper ${who}` : "Messaging helper"), HELPER_LATEST_MAX);
    }
    if (name === "sql") {
        return cleanSingleLine(desc ? `SQL: ${desc}` : "Querying session database", HELPER_LATEST_MAX);
    }
    const hint = desc || file || pattern || url;
    if (!rawName) return hint || "Working";
    return cleanSingleLine(hint ? `${rawName}: ${hint}` : rawName, HELPER_LATEST_MAX);
}

export function appendStep(steps, text, at, max = HELPER_STEP_MAX) {
    const clean = cleanSingleLine(text, HELPER_LATEST_MAX);
    if (!clean) return steps;
    const stamp = typeof at === "number" && Number.isFinite(at) ? at : null;
    const last = steps.at(-1);
    if (last && last.text === clean) {
        last.count = (last.count ?? 1) + 1;
        if (stamp !== null) last.at = stamp;
        return steps;
    }
    steps.push({ text: clean, at: stamp, count: 1 });
    if (steps.length > max) steps.splice(0, steps.length - max);
    return steps;
}

export function normalizeProgressSteps(progress, parseTimestamp, max = HELPER_STEP_MAX) {
    if (!progress || typeof progress !== "object" || progress.type !== "agent") {
        return { steps: [], latestIntent: "" };
    }
    const steps = [];
    if (Array.isArray(progress.recentActivity)) {
        for (const item of progress.recentActivity) {
            if (!item || typeof item !== "object" || typeof item.message !== "string") continue;
            const text = cleanSingleLine(item.message.replace(/^[▸✓✕•\s]+/, ""), HELPER_LATEST_MAX);
            if (!text) continue;
            const at = typeof parseTimestamp === "function" ? parseTimestamp(item.timestamp) : null;
            appendStep(steps, text, at, max);
        }
    }
    const latestIntent = cleanSingleLine(progress.latestIntent, HELPER_LATEST_MAX);
    return { steps, latestIntent };
}
