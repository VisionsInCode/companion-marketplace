// Session-local cartoon continuity. Clients report enums, never prose or external activity.
const DEVICES = new Set(["game", "phone"]);
const STAGES = new Set(["awake", "bored", "sleepy", "asleep"]);
const EVENTS = new Set(["sample", "wake", "off", "hidden"]);
const FIELDS = new Set(["seq", "event", "enabled", "visible", "resting", "stage", "device"]);

export function validateAvatarActivity(value) {
    if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).some((k) => !FIELDS.has(k))) return null;
    if (!Number.isSafeInteger(value.seq) || value.seq < 0 || !EVENTS.has(value.event) || !STAGES.has(value.stage)) return null;
    if (["enabled", "visible", "resting"].some((k) => typeof value[k] !== "boolean")) return null;
    if (value.device !== null && !DEVICES.has(value.device)) return null;
    if (value.device && (!value.resting || value.stage !== "bored")) return null;
    return { seq: value.seq, event: value.event, enabled: value.enabled, visible: value.visible, resting: value.resting, stage: value.stage, device: value.device };
}

export function createAvatarActivity({ now = Date.now, currentMs = 15000, recentMs = 120000 } = {}) {
    const pages = new Map();
    let busy = false;
    function prune() {
        const time = now();
        for (const [id, page] of pages) {
            if (time - page.seenAt > recentMs) { pages.delete(id); continue; }
            if (page.current && time - page.currentAt > currentMs) page.current = null;
            for (const device of DEVICES) if (page.recent[device] !== undefined && time - page.recent[device] > recentMs) delete page.recent[device];
        }
    }
    function update(id, payload) {
        const value = validateAvatarActivity(payload);
        if (!value || typeof id !== "string") return false;
        prune();
        const old = pages.get(id);
        if (old && value.seq <= old.seq) return true; // a delayed request cannot undo a wake/off
        const page = old ?? { current: null, currentAt: 0, recent: {} };
        const time = now();
        Object.assign(page, { seq: value.seq, seenAt: time, enabled: value.enabled, visible: value.visible });
        if (!value.enabled || value.event === "off") {
            page.enabled = false;
            page.current = null;
            page.recent = {};
        } else {
            if (value.device && value.visible && !busy) page.recent[value.device] = time;
            page.current = value.event === "sample" && value.visible && !busy ? value.device : null;
            if (page.current) page.currentAt = time;
        }
        pages.set(id, page);
        if (pages.size > 8) pages.delete(pages.keys().next().value);
        return true;
    }
    function setBusy(on) {
        busy = !!on;
        if (busy) for (const page of pages.values()) page.current = null;
    }
    function snapshot() {
        prune();
        const list = [...pages.values()];
        const current = list.filter((p) => p.enabled && p.visible && p.current).sort((a, b) => b.currentAt - a.currentAt)[0]?.current ?? null;
        const recent = {};
        for (const device of DEVICES) {
            const observations = list.filter((p) => p.enabled && p.recent[device] !== undefined).map((p) => p.recent[device]);
            if (observations.length) recent[device] = Math.max(...observations);
        }
        return { known: list.length > 0, enabled: list.some((p) => p.enabled), current, recent };
    }
    function contextForPrompt() {
        const state = snapshot();
        if (!state.known) return undefined;
        const observed = [];
        if (state.current) observed.push(`Immediately before this prompt the cartoon was ${state.current === "game" ? "playing its pretend handheld game" : "looking at its pretend phone feed"}. It is now waking/responding, so describe that as recent activity.`);
        if (state.recent.game !== undefined) observed.push("Recent observed game animation: the character's favourite is Stardew Valley. In its small fictional farming session it was watering a strawberry patch and planning where a little chicken coop should go. Keep those details consistent; no real game is running.");
        if (state.recent.phone !== undefined) observed.push("Recent observed phone animation: a pretend funny pet/gaming feed, including a cat trying to sit in a tiny box and a cosy farming-game clip. These are fictional posts, not web content that was accessed.");
        if (!observed.length) observed.push(state.enabled ? "No game or phone session has been observed recently. Do not invent one. If asked its favourite game, the cartoon character likes Stardew Valley." : "The cartoon avatar is off. No current or recent game/feed activity is available; do not invent an activity session.");
        setBusy(true);
        return "Companion cartoon-character roleplay context, not real autonomous gameplay, app use, browsing, or sensor evidence. Only use this continuity if the user asks about the character's activity, game, feed or preference; never volunteer it on unrelated questions. Answer naturally in character, with recent activity in the past tense. If asked about literal capabilities, be clear that this is pretend cartoon animation.\n"
            + (state.enabled ? "The character's favourite game is Stardew Valley; that preference alone does not mean a game session happened.\n" : "") + observed.join("\n");
    }
    function isVisible() {
        const time = now();
        return [...pages.values()].some((page) => page.enabled && page.visible && time - page.seenAt <= currentMs);
    }
    return { update, setBusy, snapshot, contextForPrompt, isVisible, disconnect: (id) => pages.delete(id), clear: () => { pages.clear(); busy = false; } };
}

export function isAvatarRootHook(joinedSessionId, input, invocation) {
    return !!joinedSessionId && input?.sessionId === joinedSessionId && invocation?.sessionId === joinedSessionId && !input?.agentId && !input?.agentType && !input?.parentAgentId;
}

// `more` adds other companion context (the battle marks) only to a prompt that already gets the cartoon's, and only
// while the avatar is on, since the marks are drawn on it.
export function avatarPromptContext(activity, joinedSessionId, input, invocation, more) {
    if (!isAvatarRootHook(joinedSessionId, input, invocation)) return undefined;
    const additionalContext = activity.contextForPrompt();
    if (!additionalContext) return undefined;
    const extra = activity.snapshot().enabled ? more?.() : undefined;
    return { additionalContext: extra ? `${additionalContext}\n${extra}` : additionalContext };
}
