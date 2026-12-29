import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { constants as osConstants, homedir, setPriority } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createCanvas, joinSession } from "@github/copilot-sdk/extension";
import { serveAvatar } from "./avatar-files.mjs";
import { createVoiceId } from "./voice-id.mjs";
import { AVATAR_LOOK_SETTING, createSettings, DIARY_SETTING, VOICE_SETTING, voicePreference, WARDROBE_SETTING } from "./settings-store.mjs";
import { cleanName, composePrompt } from "./prompt-note.mjs";
import { createMeetings, meetingLanguage, MEETING_LANGUAGES, summaryPrompt } from "./meeting-notes.mjs";
import { loadPrior } from "./speaker-cluster.mjs";
import { toolProp } from "./tool-prop.mjs";
import { appendStep, cleanMultiline, cleanSingleLine, describeToolStep, HELPER_ERROR_MAX, HELPER_JOB_MAX, HELPER_LATEST_MAX, HELPER_RESULT_MAX, HELPER_STEP_MAX, normalizeProgressSteps } from "./helper-work.mjs";
import { createSetup } from "./setup.mjs";
import { avatarPromptContext, createAvatarActivity, isAvatarRootHook } from "./avatar-activity.mjs";
import { createBattleMarks, MARKS_SETTING } from "./battle-marks.mjs";
import { createDiary, DIARY_FLUSH_MS } from "./diary.mjs";
import { createPlayStore } from "./play.mjs";
import { createReplyStyle, replyStylePromptContext } from "./reply-style.mjs";
import { createLeague, handleLeagueRequest } from "./league.mjs";
import { notebookIcon } from "./avatar/cartoon/awards.mjs";
import paths from "./paths.cjs";

const here = dirname(fileURLToPath(import.meta.url));
// Avatar files ship with the plugin. Downloaded speech files and the user's own settings, voiceprint and
// meeting notes live in the data home (see paths.cjs), because the plugin folder is replaced on update.
const avatarRoot = join(here, "avatar");
const home = paths.dataHome();
const userFiles = paths.userDir(home);
const token = randomBytes(16).toString("hex");

let session;
let server;
let origin;
const sseClients = new Map(); // response → pageId of the page that opened it
const eventStats = {};
const reports = {};
let avatar = { state: "idle", detail: "", prop: "" };
const avatarActivity = createAvatarActivity();

// Only one page (panel or window) may use the microphone and speak replies at a time.
const PAGE_ID = /^vs-[a-z0-9]{8,32}$/;
const pageParam = (v) => (typeof v === "string" && PAGE_ID.test(v) ? v : null);
let voiceOwner = null;
let ownerGraceTimer;
let sttPage = null; // page whose speech is being transcribed
let sttAttempt = null; // one explicit start; late results from earlier starts are ignored
let meetingVoiceOwner = null;
let voiceLease = 0;
const meetingSetupPages = new Set();
let pendingAsk = null; // ask_user question waiting for an answer

function bump(key) {
    eventStats[key] = (eventStats[key] ?? 0) + 1;
}

function broadcast(payload) {
    const line = `data: ${JSON.stringify(payload)}\n\n`;
    for (const res of sseClients.keys()) res.write(line);
}

function setAvatar(state, detail = "", prop = "") {
    avatarActivity.setBusy(state !== "idle");
    avatar = { state, detail, prop };
    broadcast({ kind: "avatar", ...avatar });
}

// Only allowlisted helper metadata reaches the page, never full prompts or raw internal exceptions.
// Detailed step logs and bounded Markdown results are fetched on demand via GET /helper, not broadcast in SSE.
const helpers = new Map(); // agentId → helper
const helperArchive = new Map(); // recently removed helpers → bounded detail snapshot for an open card
const pendingJobs = new Map(); // root task toolCallId → short job description
const HELPER_KEEP_MS = { done: 6000, cancelled: 6000, failed: 12000 };
// An idle helper (a background agent waiting for a follow-up request) has no removal timer. It stays until
// Copilot's task list no longer shows it, and only the newest HELPER_IDLE_MAX are kept.
const HELPER_IDLE_MAX = 8;
const HELPER_ARCHIVE_MAX = 24;
const helperCanStop = (h) => typeof session?.rpc?.tasks?.cancel === "function" && (h.status === "working" || h.status === "idle");
const bumpDetail = (h) => { h.detailVersion = (h.detailVersion ?? 0) + 1; };
function archiveHelper(h) {
    if (!h?.id) return;
    helperArchive.delete(h.id);
    helperArchive.set(h.id, {
        id: h.id,
        toolCallId: h.toolCallId ?? "",
        taskId: h.taskId ?? null,
        status: h.status,
        job: h.job ?? "",
        latest: h.latest ?? "",
        steps: Array.isArray(h.steps) ? h.steps.map((s) => ({ ...s })) : [],
        result: h.result ?? "",
        error: h.error ?? "",
    });
    while (helperArchive.size > HELPER_ARCHIVE_MAX) helperArchive.delete(helperArchive.keys().next().value);
}
// touchedAt is this extension's own clock, used only to avoid overwriting newer event data with an older task list.
// viaTasks marks a helper that only the task list told this extension about, so no end event will ever come for it.
// idleNoticeAt marks an idle notice for a working helper that waits for the task list to confirm it.
// parent is the helper that started this one (Copilot's task ID for it, shown under the helper's own ID when it is known).
const helperList = () => [...helpers.values()].map(({ timer, touchedAt, viaTasks, idleNoticeAt, taskId, steps, result, error, ...h }) => ({
    ...h,
    stepCount: Array.isArray(steps) ? steps.length : 0,
    hasResult: Boolean(result || error),
    detailVersion: h.detailVersion ?? 0,
    canStop: helperCanStop(h),
    parent: h.parent ? helperById(h.parent)?.id ?? h.parent : null,
}));
const sendHelpers = () => broadcast({ kind: "helpers", list: helperList() });

// A helper keeps the ID it was first shown with, so an open detail card stays with it. An agent ID that events use
// for a helper first found under another ID, such as its task list ID or tool call ID, is an alias for it.
const helperAliases = new Map();
function aliasHelper(agentId, id) {
    if (typeof agentId !== "string" || !agentId) return;
    helperAliases.delete(agentId);
    if (agentId !== id) helperAliases.set(agentId, id);
    while (helperAliases.size > 100) helperAliases.delete(helperAliases.keys().next().value);
}
const helperById = (agentId) => typeof agentId === "string" && agentId
    ? helpers.get(helperAliases.get(agentId)) ?? helpers.get(agentId) : undefined;

// Agents that reported their end, by agent ID and tool call ID. A task list read that began before such an end
// can still show the agent running, and must not bring it back.
const endedAgents = new Map();
function noteEnded(event) {
    for (const key of [event.agentId, event.data?.toolCallId, helperFor(event)?.id]) {
        if (typeof key !== "string" || !key) continue;
        endedAgents.delete(key);
        endedAgents.set(key, Date.now());
    }
    while (endedAgents.size > 100) endedAgents.delete(endedAgents.keys().next().value);
}

function helperFor(event) {
    const h = helperById(event.agentId);
    if (h) return h;
    const call = event.type.startsWith("subagent.") ? event.data?.toolCallId : undefined;
    return call ? [...helpers.values()].find((h) => h.toolCallId === call) : undefined;
}

function helperTimestamp(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(value)) return null;
    const time = Date.parse(value), day = Date.parse(`${value.slice(0, 10)}T00:00:00Z`);
    return Number.isFinite(time) && Number.isFinite(day) && new Date(day).toISOString().slice(0, 10) === value.slice(0, 10) ? time : null;
}

const helperModel = (value) => typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$/.test(value) ? value : null;
const helperCount = (value) => Number.isSafeInteger(value) && value >= 0 ? value : null;
const helperDuration = (value) => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER ? value : null;

// What a completion or failure event reports about the run: when it ended, how long it took, its model and token total.
function endDetails(h, event) {
    const d = event.data ?? {};
    const endedAt = helperTimestamp(event.timestamp);
    return {
        endedAt,
        durationMs: helperDuration(d.durationMs) ?? (h.startedAt !== null && endedAt !== null && endedAt >= h.startedAt ? endedAt - h.startedAt : null),
        model: helperModel(d.model) ?? h.model,
        totalTokens: helperCount(d.totalTokens),
    };
}

function endHelper(h, status, event) {
    const terminal = event?.type === "subagent.completed" || event?.type === "subagent.failed";
    // A helper that went idle before its end event arrived can still fail or be cancelled. An inferred stop needs a working one.
    if (h.status !== "working" && !(terminal && h.status === "idle")) return false;
    const details = terminal ? endDetails(h, event) : { endedAt: null, durationMs: null, model: h.model, totalTokens: null };
    const totalTools = terminal ? helperCount(event.data?.totalToolCalls) : null;
    if (totalTools !== null && totalTools > h.tools) h.tools = totalTools;
    if (event?.type === "subagent.failed" && typeof event.data?.error === "string" && event.data.error.trim()) {
        h.error = cleanMultiline(event.data.error, HELPER_ERROR_MAX);
        bumpDetail(h);
    }
    Object.assign(h, { status, state: null, prop: "", ...details, endObservedAt: Date.now(), touchedAt: Date.now() });
    archiveHelper(h);
    clearTimeout(h.timer);
    h.timer = setTimeout(() => {
        archiveHelper(h);
        helpers.delete(h.id);
        sendHelpers();
    }, HELPER_KEEP_MS[status]);
    return true;
}

// The run ended and the agent now waits for a follow-up request. An agent that already reported its completion
// just turns idle. `endedAt` and `activeMs` come only from Copilot's task list: the notification that says an agent
// is idle can arrive late, so its own timestamp is never taken as the end of the run.
function idleHelper(h, { endedAt = null, activeMs = null } = {}) {
    const was = h.status;
    if (was !== "working" && was !== "done" && was !== "idle") return false;
    h.idleNoticeAt = undefined;
    let changed = was !== "idle";
    if (was === "working") Object.assign(h, { state: null, prop: "", tool: "", endedAt: null, endObservedAt: Date.now(), durationMs: null, totalTokens: null });
    if (was !== "idle") {
        clearTimeout(h.timer);
        h.timer = undefined;
        h.status = "idle";
    }
    if (endedAt !== null && h.endedAt === null) {
        h.endedAt = endedAt;
        changed = true;
    }
    // A duration is worked out from timestamps only for a run this extension saw start.
    const duration = (activeMs !== null && activeMs > 0 ? activeMs : null) ?? h.durationMs
        ?? (was === "working" && h.startedAt !== null && h.endedAt !== null && h.endedAt >= h.startedAt ? h.endedAt - h.startedAt : null);
    if (duration !== h.durationMs) {
        h.durationMs = duration;
        changed = true;
    }
    if (changed) h.touchedAt = Date.now();
    return changed;
}

// A follow-up request starts a new run of an agent that had finished. Its usage and timing start again.
function wakeHelper(h, { startedAt = null, mode = "background" } = {}) {
    clearTimeout(h.timer);
    const now = Date.now();
    Object.assign(h, { status: "working", state: "thinking", prop: "", tool: "", tools: 0, latest: "", steps: [], result: "", error: "",
        detailVersion: (h.detailVersion ?? 0) + 1,
        mode, startedAt, observedAt: now, touchedAt: now,
        endedAt: null, endObservedAt: null, durationMs: null, totalTokens: null, lastRequestUsage: null, timer: undefined, idleNoticeAt: undefined });
}

const idleOrder = (h) => h.endedAt ?? h.endObservedAt ?? 0;
function trimIdle() {
    const idle = [...helpers.values()].filter((h) => h.status === "idle").sort((a, b) => idleOrder(b) - idleOrder(a));
    for (const old of idle.slice(HELPER_IDLE_MAX)) helpers.delete(old.id);
}

function onHelperEvent(event) {
    const d = event.data ?? {};
    if (event.type === "session.background_tasks_changed") {
        syncSoon();
        return;
    }
    // Root task tool calls supply the short job description at launch and the final result on completion.
    if (!event.agentId && event.type === "tool.execution_start" && d.toolName === "task" && typeof d.toolCallId === "string" && d.toolCallId) {
        const desc = cleanSingleLine(d.arguments?.description, HELPER_JOB_MAX);
        if (desc) {
            pendingJobs.delete(d.toolCallId);
            pendingJobs.set(d.toolCallId, desc);
            while (pendingJobs.size > 60) pendingJobs.delete(pendingJobs.keys().next().value);
            const existing = [...helpers.values()].find((x) => x.toolCallId === d.toolCallId);
            if (existing && !existing.job) {
                existing.job = desc;
                existing.touchedAt = Date.now();
                sendHelpers();
            }
        }
        return;
    }
    if (!event.agentId && event.type === "tool.execution_complete" && typeof d.toolCallId === "string" && d.toolCallId) {
        const existing = [...helpers.values()].find((x) => x.toolCallId === d.toolCallId)
            ?? [...helperArchive.values()].find((x) => x.toolCallId === d.toolCallId);
        if (existing) {
            const content = typeof d.result === "string" ? d.result : typeof d.result?.content === "string" ? d.result.content : "";
            const err = typeof d.error?.message === "string" ? d.error.message : typeof d.error === "string" ? d.error : "";
            let updated = false;
            // Background task tool calls complete immediately with a launch notice, not the sub-agent's final output.
            if (existing.mode !== "background" && existing.status !== "working" && !existing.result && content.trim()) {
                existing.result = cleanMultiline(content, HELPER_RESULT_MAX);
                updated = true;
            }
            if (!existing.error && err.trim()) {
                existing.error = cleanMultiline(err, HELPER_ERROR_MAX);
                updated = true;
            }
            if (updated) {
                bumpDetail(existing);
                if (helpers.has(existing.id)) {
                    existing.touchedAt = Date.now();
                    sendHelpers();
                }
            }
        }
        return;
    }
    if (event.type === "subagent.completed" || event.type === "subagent.failed") noteEnded(event);
    // Only the notification's kind and agent ID are read. Its text, description and prompt never are.
    if (event.type === "system.notification" && d.kind?.type === "agent_idle") {
        const h = helperById(d.kind.agentId);
        // A helper that already reported its completion is idle. One still working could be on a newer run than the
        // one this notice is about, so Copilot's task list decides, unless there is no list or it cannot be read.
        const tasks = helperStats.tasks;
        if (h?.status === "working" && !tasks.unsupported && !tasks.failing) h.idleNoticeAt = Date.now();
        else if (h && (h.status === "done" || h.status === "working") && idleHelper(h)) {
            trimIdle();
            sendHelpers();
        }
        syncSoon();
        return;
    }
    if (event.type === "subagent.started") {
        const call = typeof d.toolCallId === "string" ? d.toolCallId : "";
        const byCall = call ? helpers.get(call) ?? [...helpers.values()].find((h) => h.toolCallId === call) : undefined;
        const byAgent = helperById(event.agentId);
        // A tool call ID names one run, so an agent ID whose helper belongs to another call is not that helper.
        const known = byCall ?? (byAgent && !(call && byAgent.toolCallId && byAgent.toolCallId !== call) ? byAgent : undefined);
        const startedAt = helperTimestamp(event.timestamp);
        // A start that is already shown, such as a repeated or replayed event, changes nothing but the alias.
        if (known && startedAt !== null && known.startedAt !== null && startedAt <= known.startedAt) {
            aliasHelper(event.agentId, known.id);
            return;
        }
        const id = known?.id ?? event.agentId ?? call;
        if (!id) return;
        clearTimeout(helpers.get(id)?.timer);
        // A new run under an ID used before: the other IDs kept for the old run, such as its task ID, are not this run's.
        if (!known) for (const [alias, to] of helperAliases) if (to === id && alias !== event.agentId) helperAliases.delete(alias);
        aliasHelper(event.agentId, id);
        // Copilot names the helper that started this one by its task ID. Only that ID is read.
        const parent = typeof d.parentId === "string" && d.parentId && d.parentId.length <= 200 && d.parentId !== id ? d.parentId : null;
        const job = pendingJobs.get(call) || known?.job || cleanSingleLine(d.agentDescription, HELPER_JOB_MAX);
        helpers.set(id, {
            id,
            toolCallId: call,
            taskId: known?.taskId ?? null,
            parent,
            name: String(d.agentDisplayName || d.agentName || "helper").slice(0, 60),
            type: String(d.agentName ?? ""),
            job,
            latest: "",
            steps: [],
            result: "",
            error: "",
            detailVersion: 0,
            mode: d.executionMode ?? "",
            model: helperModel(d.model),
            status: "working",
            state: "thinking",
            prop: "",
            tool: "",
            tools: 0,
            startedAt,
            observedAt: Date.now(), // Observation order only; never presented as the actual start.
            touchedAt: Date.now(),
            endedAt: null,
            endObservedAt: null,
            durationMs: null,
            totalTokens: null,
            lastRequestUsage: null,
        });
        sendHelpers();
        return;
    }
    // A finished agent can be sent a follow-up request. Only the event's agent ID and timestamp are read.
    if (event.type === "user.message" && event.agentId) {
        const h = helperById(event.agentId);
        if (h && (h.status === "idle" || h.status === "done")) {
            wakeHelper(h, { startedAt: helperTimestamp(event.timestamp) });
            sendHelpers();
        } else if (h) h.idleNoticeAt = undefined; // a newer request than any idle notice kept for it
        return;
    }
    const h = helperFor(event);
    if (!h) return;
    // An idle helper that starts working again is confirmed against Copilot's task list.
    if (h.status === "idle" && helperById(event.agentId) === h && (event.type === "assistant.turn_start" || event.type === "tool.execution_start")) {
        syncSoon();
        return;
    }
    switch (event.type) {
        case "subagent.completed":
        case "subagent.failed": {
            const status = event.type === "subagent.failed" ? "failed" : d.cancelled ? "cancelled" : "done";
            if (h.status === "idle" && status === "done") {
                // The idle notice came first. The helper stays idle and keeps what its end reports.
                const details = endDetails(h, event);
                const totalTools = helperCount(d.totalToolCalls);
                if (totalTools !== null && totalTools > h.tools) h.tools = totalTools;
                Object.assign(h, { endedAt: details.endedAt ?? h.endedAt, durationMs: h.durationMs ?? details.durationMs,
                    model: details.model, totalTokens: details.totalTokens ?? h.totalTokens });
                break;
            }
            if (!endHelper(h, status, event)) return;
            break;
        }
        case "subagent.configured":
            if (h.status !== "working" || !helperModel(d.model)) return;
            h.model = helperModel(d.model);
            break;
        case "assistant.usage": {
            // An ephemeral request is not a run total. Never merge calls, count cache tokens twice,
            // or attribute a root/session usage event to a child through a tool call.
            if (h.status !== "working" || helperById(event.agentId) !== h) return;
            const inputTokens = helperCount(d.inputTokens), outputTokens = helperCount(d.outputTokens);
            if (inputTokens !== null || outputTokens !== null) h.lastRequestUsage = { inputTokens, outputTokens };
            h.model = helperModel(d.model) ?? h.model;
            break;
        }
        case "assistant.message": {
            if ((h.status !== "working" && h.status !== "idle") || helperById(event.agentId) !== h) return;
            if (typeof d.content !== "string" || !d.content.trim()) return;
            const nextResult = cleanMultiline(d.content, HELPER_RESULT_MAX);
            if (nextResult === h.result) return;
            const hadResult = Boolean(h.result || h.error);
            h.result = nextResult;
            bumpDetail(h);
            if (hadResult && h.status === "working") return;
            break;
        }
        // Work after an idle notice means the notice is out of date, so a failing task list cannot apply it.
        case "tool.execution_start": {
            if (h.status !== "working") return;
            const step = describeToolStep(d.toolName, d.arguments);
            if (!Array.isArray(h.steps)) h.steps = [];
            appendStep(h.steps, step, helperTimestamp(event.timestamp) ?? Date.now(), HELPER_STEP_MAX);
            bumpDetail(h);
            Object.assign(h, { state: "working", tool: String(d.toolName ?? ""), latest: step, prop: toolProp(d.toolName, d.arguments), tools: h.tools + 1, idleNoticeAt: undefined });
            break;
        }
        case "assistant.turn_start":
            if (h.status !== "working") return;
            Object.assign(h, { state: "thinking", prop: "", tool: "", idleNoticeAt: undefined });
            break;
        default:
            return;
    }
    h.touchedAt = Date.now();
    sendHelpers();
}

// Copilot's own task list (an experimental call) shows helpers that were already there when this extension
// started, which of them are idle, and their short job description / result when requested.
// A task's full prompt is never read, stored or sent. Without the call, only events are used.
const taskText = (value, max) => (typeof value === "string" ? value.slice(0, max) : "");

function taskInfo(t) {
    if (!t || typeof t !== "object" || t.type !== "agent" || (t.status !== "running" && t.status !== "idle")) return null;
    if (typeof t.id !== "string" || !t.id || t.id.length > 200) return null;
    return {
        id: t.id,
        status: t.status,
        toolCallId: taskText(t.toolCallId, 200),
        name: taskText(t.displayName, 60) || taskText(t.agentType, 60) || "helper",
        type: taskText(t.agentType, 60),
        job: cleanSingleLine(t.description, HELPER_JOB_MAX),
        result: cleanMultiline(typeof t.result === "string" && t.result.trim() ? t.result : t.latestResponse, HELPER_RESULT_MAX),
        error: cleanMultiline(t.error, HELPER_ERROR_MAX),
        mode: t.executionMode === "sync" || t.executionMode === "background" ? t.executionMode : "",
        model: helperModel(t.resolvedModel) ?? helperModel(t.model),
        startedAt: helperTimestamp(t.startedAt),
        activeStartedAt: helperTimestamp(t.activeStartedAt),
        idleAt: helperTimestamp(t.idleSince),
        activeMs: helperDuration(t.activeTimeMs),
    };
}

// A helper first seen in the task list, so no event told this extension when it started and none will say when it ends.
// A running helper starts at the current active period. Without one, the task's own start is used only when no
// earlier active time is recorded, because a resumed helper's first start would overstate this run. An idle helper
// is shown as it was reported: its active time is Copilot's own figure, never worked out from timestamps.
function addTaskHelper(t) {
    const now = Date.now();
    const idle = t.status === "idle";
    helpers.set(t.id, {
        id: t.id,
        toolCallId: t.toolCallId,
        taskId: t.id,
        parent: null, // the task list does not say which helper started a task
        name: t.name,
        type: t.type,
        job: t.job,
        latest: "",
        steps: [],
        result: idle ? t.result : "",
        error: idle ? t.error : "",
        detailVersion: idle && (t.result || t.error) ? 1 : 0,
        mode: t.mode,
        model: t.model,
        status: idle ? "idle" : "working",
        state: idle ? null : "thinking",
        prop: "",
        tool: "",
        tools: 0,
        startedAt: idle ? t.startedAt : t.activeStartedAt ?? (t.activeMs ? null : t.startedAt),
        observedAt: now,
        touchedAt: now,
        viaTasks: true,
        endedAt: idle ? t.idleAt : null,
        endObservedAt: idle ? now : null,
        durationMs: idle && t.activeMs > 0 ? t.activeMs : null,
        totalTokens: null,
        lastRequestUsage: null,
    });
}

function backfillTaskOutcome(target, t) {
    let changed = false;
    const job = cleanSingleLine(t.description, HELPER_JOB_MAX);
    const result = cleanMultiline(typeof t.result === "string" && t.result.trim() ? t.result : t.latestResponse, HELPER_RESULT_MAX);
    const error = cleanMultiline(t.error, HELPER_ERROR_MAX);
    if (job && !target.job) { target.job = job; changed = true; }
    if (result && !target.result) { target.result = result; bumpDetail(target); changed = true; }
    if (error && !target.error) { target.error = error; bumpDetail(target); changed = true; }
    return changed;
}

async function readTasks() {
    const stats = helperStats.tasks;
    if (typeof session?.rpc?.tasks?.list !== "function") {
        stats.unsupported = true;
        return;
    }
    const asked = Date.now();
    let list;
    try {
        list = (await session.rpc.tasks.list())?.tasks;
    } catch {
        list = undefined;
    }
    if (!Array.isArray(list)) {
        // A list that cannot be read cannot confirm an idle notice, so the notices kept for it are trusted.
        stats.errors++; // a count only: an error's own text is never kept
        stats.failing = true;
        let idled = false;
        for (const h of helpers.values()) {
            if (h.idleNoticeAt !== undefined && idleHelper(h)) idled = true;
        }
        if (idled) {
            trimIdle();
            sendHelpers();
        }
        return;
    }
    stats.unsupported = false;
    stats.failing = false;
    stats.syncs++;
    const live = new Map();
    const endedTasks = [];
    for (const t of list) {
        const info = taskInfo(t);
        if (info) live.set(info.id, info);
        else if (t && typeof t === "object" && t.type === "agent" && typeof t.id === "string" && t.id && t.id.length <= 200) {
            endedTasks.push(t);
        }
    }
    const taskOf = (h) => live.get(h.id) ?? (h.toolCallId ? [...live.values()].find((t) => t.toolCallId === h.toolCallId) : undefined);
    const helperOf = (t) => {
        const h = helperById(t.id);
        // A task ID kept as another helper's alias names one run, so a helper now on another tool call is not this task.
        if (h && (h.id === t.id || !t.toolCallId || !h.toolCallId || h.toolCallId === t.toolCallId)) return h;
        if (h) helperAliases.delete(t.id);
        return helpers.get(t.id) ?? (t.toolCallId ? [...helpers.values()].find((x) => x.toolCallId === t.toolCallId) : undefined);
    };
    // A helper changed after the list was asked for is newer than the list, so the list never overwrites it.
    const unchangedSince = (h) => (h.touchedAt ?? 0) < asked;
    let changed = false, retry = false;
    // The list has now decided on every idle notice that came before it was asked for.
    for (const h of helpers.values()) {
        if (h.idleNoticeAt !== undefined && h.idleNoticeAt < asked) h.idleNoticeAt = undefined;
    }
    const terminalStatus = { completed: "done", failed: "failed", cancelled: "cancelled" };
    const findEndedTask = (h) => endedTasks.find((t) =>
        t.id === h.id || t.id === h.taskId || (h.toolCallId && taskText(t.toolCallId, 200) === h.toolCallId));
    // An idle helper that Copilot no longer lists is gone, and so is a running one that only this list ever showed.
    // Preserve terminal status and outcome from endedTasks before archiving a list-only helper.
    for (const h of [...helpers.values()]) {
        if (!unchangedSince(h) || taskOf(h) || !(h.status === "idle" || (h.status === "working" && h.viaTasks))) continue;
        clearTimeout(h.timer);
        const ended = findEndedTask(h);
        if (ended) {
            if (h.status === "working" && terminalStatus[ended.status]) h.status = terminalStatus[ended.status];
            backfillTaskOutcome(h, ended);
        }
        archiveHelper(h);
        helpers.delete(h.id);
        stats.removed++;
        changed = true;
    }
    // Backfill result/error/job on finished or archived helpers from completed/failed tasks without re-adding them.
    for (const t of endedTasks) {
        const call = taskText(t.toolCallId, 200);
        const match = helperOf({ id: t.id, toolCallId: call });
        if (match && match.status !== "working") {
            if (backfillTaskOutcome(match, t)) changed = true;
        }
        const archived = helperArchive.get(t.id)
            ?? (match ? helperArchive.get(match.id) : undefined)
            ?? (call ? [...helperArchive.values()].find((x) => x.toolCallId === call) : undefined);
        if (archived) backfillTaskOutcome(archived, t);
    }
    const recentIdle = new Set([...live.values()].filter((t) => t.status === "idle")
        .sort((a, b) => (b.idleAt ?? 0) - (a.idleAt ?? 0)).slice(0, HELPER_IDLE_MAX).map((t) => t.id));
    for (const t of live.values()) {
        const h = helperOf(t);
        // A child names its parent by the task ID, which can differ from the ID the parent is shown under.
        // A child already shown under that task ID moves under its parent, so the page is told.
        if (h && h.id !== t.id && helperAliases.get(t.id) !== h.id) {
            aliasHelper(t.id, h.id);
            if ([...helpers.values()].some((c) => c.parent === t.id)) changed = true;
        }
        if (!h) {
            if (t.status === "idle" && !recentIdle.has(t.id)) continue;
            // An end reported while the list was being read means the list is out of date about this agent.
            if (t.status === "running" && Math.max(endedAgents.get(t.id) ?? 0, endedAgents.get(t.toolCallId) ?? 0) >= asked) continue;
            addTaskHelper(t);
            stats.added++;
            changed = true;
        } else {
            h.taskId = t.id;
            if (t.job && !h.job) { h.job = t.job; changed = true; }
            if (unchangedSince(h)) {
                // A helper moved to the background keeps running when its turn ends, so its mode follows the list.
                if (t.mode && h.mode !== t.mode) {
                    h.mode = t.mode;
                    h.touchedAt = Date.now();
                    changed = true;
                }
                if (t.status === "idle") {
                    const wasIdle = h.status === "idle";
                    if (idleHelper(h, { endedAt: t.idleAt, activeMs: t.activeMs })) {
                        if (!wasIdle) stats.idled++;
                        changed = true;
                    }
                    if (t.result && t.result !== h.result) { h.result = t.result; bumpDetail(h); changed = true; }
                    if (t.error && t.error !== h.error) { h.error = t.error; bumpDetail(h); changed = true; }
                } else if (h.status !== "working") {
                    wakeHelper(h, { startedAt: t.activeStartedAt, mode: t.mode || "background" });
                    stats.woken++;
                    changed = true;
                } else if (h.startedAt === null && t.activeStartedAt !== null) {
                    h.startedAt = t.activeStartedAt;
                    h.touchedAt = Date.now();
                    changed = true;
                }
            } else if (t.status === "idle" && h.status === "done") {
                // The helper reported its completion while the list was being read. The next read can show it idle
                // before its removal timer ends.
                retry = true;
            }
        }
    }
    if (changed) {
        trimIdle();
        sendHelpers();
    }
    if (retry) syncSoon();
}

async function readHelperDetail(id) {
    if (typeof id !== "string" || !id || id.length > 200) return null;
    const live = helperById(id);
    const h = live ?? helperArchive.get(id);
    if (!h) return null;
    if (live && live.status === "working" && (!Array.isArray(live.steps) || live.steps.length === 0)
        && typeof session?.rpc?.tasks?.getProgress === "function") {
        try {
            const res = await session.rpc.tasks.getProgress({ id: live.taskId ?? live.id });
            const { steps, latestIntent } = normalizeProgressSteps(res?.progress, helperTimestamp, HELPER_STEP_MAX);
            if (latestIntent && !live.latest) live.latest = latestIntent;
            if (steps.length && (!Array.isArray(live.steps) || live.steps.length === 0)) {
                live.steps = steps;
                if (!live.latest) live.latest = steps.at(-1)?.text ?? "";
            }
        } catch {
            // Optional progress call failed; keep event-derived steps only.
        }
    }
    if (h.status !== "working" && !h.result && !h.error && typeof session?.rpc?.tasks?.list === "function") {
        try {
            const list = (await session.rpc.tasks.list())?.tasks;
            if (Array.isArray(list)) {
                const targetId = h.taskId ?? h.id;
                const match = list.find((t) => t && t.type === "agent" && (t.id === targetId || (h.toolCallId && t.toolCallId === h.toolCallId)));
                if (match) backfillTaskOutcome(h, match);
            }
        } catch {
            // Ignore; show whatever events already captured.
        }
    }
    return {
        id: h.id,
        status: h.status,
        job: h.job ?? "",
        latest: h.latest ?? "",
        steps: Array.isArray(h.steps) ? h.steps : [],
        result: h.result ?? "",
        error: h.error ?? "",
        canStop: Boolean(live && helperCanStop(live)),
    };
}

async function stopHelper(id) {
    if (typeof id !== "string" || !id || id.length > 200) {
        return { status: 400, body: { cancelled: false, error: "Bad helper id." } };
    }
    let h = helperById(id);
    if (!h || (h.status !== "working" && h.status !== "idle")) {
        return { status: 409, body: { cancelled: false, error: "This helper is no longer active." } };
    }
    if (typeof session?.rpc?.tasks?.cancel !== "function") {
        return { status: 501, body: { cancelled: false, supported: false, error: "Stopping helpers is not available in this version of Copilot." } };
    }
    if (!h.taskId && typeof session?.rpc?.tasks?.list === "function") {
        await syncTasks();
        h = helperById(id);
        if (!h || (h.status !== "working" && h.status !== "idle")) {
            return { status: 409, body: { cancelled: false, error: "This helper is no longer active." } };
        }
    }
    try {
        const r = await session.rpc.tasks.cancel({ id: h.taskId ?? h.id });
        syncSoon();
        if (r?.cancelled === true) return { status: 200, body: { cancelled: true } };
        return { status: 200, body: { cancelled: false, error: "Copilot could not stop this helper. It may have already finished." } };
    } catch {
        helperStats.tasks.errors++;
        return { status: 502, body: { cancelled: false, error: "Could not stop this helper." } };
    }
}

// One read at a time. A request that arrives while one is running gets one more read afterwards,
// and its returned promise settles only once that follow-up read finishes.
let tasksSync = null, tasksSyncNext = null, syncTimer = null;
function runTasksSync() {
    const current = readTasks().catch(() => { helperStats.tasks.errors++; }).finally(() => {
        if (tasksSync === current) tasksSync = null;
    });
    tasksSync = current;
    return current;
}
function syncTasks() {
    if (tasksSyncNext) return tasksSyncNext;
    if (!tasksSync) return runTasksSync();
    tasksSyncNext = tasksSync.then(() => {
        tasksSyncNext = null;
        return tasksSync ?? runTasksSync();
    });
    return tasksSyncNext;
}

// Several changes close together, such as a notice and the task change it comes with, share one read.
function syncSoon() {
    if (syncTimer || helperStats.tasks.unsupported) return;
    syncTimer = setTimeout(() => {
        syncTimer = null;
        void syncTasks();
    }, 250);
}

const pageConnected = (pageId) => [...sseClients.values()].includes(pageId);

function setOwner(pageId, reason, forMeeting = false) {
    clearTimeout(ownerGraceTimer);
    const nextMeetingOwner = forMeeting ? pageId : null;
    if (voiceOwner === pageId && meetingVoiceOwner === nextMeetingOwner) return;
    const wasMeeting = !!meetingVoiceOwner;
    meetingVoiceOwner = nextMeetingOwner;
    if (sttPage && (sttPage !== pageId || (wasMeeting && !nextMeetingOwner))) {
        stt?.child?.send({ type: "stop", page: sttPage });
        sttPage = null;
    }
    voiceOwner = pageId;
    helperStats.voice.owner = pageId;
    helperStats.voice.ownerChanges++;
    broadcast({ kind: "voice_owner", pageId, reason, lease: ++voiceLease });
    if (wasMeeting && !pageId && appliedVoicePreference === false) retireSpeechInput();
}

function sendJson(res, status, value) {
    res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(JSON.stringify(value));
}

async function persistResults() {
    await mkdir(userFiles, { recursive: true });
    await writeFile(
        join(userFiles, "results.json"),
        JSON.stringify({ updatedAt: new Date().toISOString(), reports, eventStats, helperStats }, null, 2),
    );
}

function readBinary(req, limit) {
    return new Promise((resolve, reject) => {
        const parts = [];
        let size = 0;
        req.on("data", (c) => {
            size += c.length;
            if (size > limit) {
                req.destroy();
                reject(new Error("request body too large"));
            } else parts.push(c);
        });
        req.on("end", () => resolve(Buffer.concat(parts)));
        req.on("error", reject);
    });
}

// Too-large bodies are drained, not destroyed, so the page still gets a 413 answer.
function readJson(req, limit = 64_000) {
    return new Promise((resolve, reject) => {
        let body = "";
        let tooLarge = false;
        req.on("data", (c) => {
            if (tooLarge) return;
            body += c;
            if (body.length > limit) {
                tooLarge = true;
                body = "";
            }
        });
        req.on("end", () => {
            if (tooLarge) {
                reject(Object.assign(new Error("request body too large"), { status: 413 }));
                return;
            }
            try {
                resolve(body ? JSON.parse(body) : {});
            } catch (e) {
                reject(Object.assign(e, { status: 400 }));
            }
        });
        req.on("error", reject);
    });
}

// A camera photo or a screenshot from the page. The page sends one only when the user asked Copilot to look.
const MAX_PHOTO_BYTES = 3 * 1024 * 1024; // the models' image size limit
const PHOTO_SOURCES = {
    camera: { displayName: "Camera photo", note: "a photo from my camera, taken as I said this, is attached" },
    screen: { displayName: "Screen capture", note: "a screenshot of the screen or window I shared, taken as I said this, is attached" },
};
function cameraPhoto(image) {
    if (!image || typeof image !== "object") return { error: "photo is missing" };
    const source = image.source ?? "camera";
    const kind = Object.hasOwn(PHOTO_SOURCES, source) ? PHOTO_SOURCES[source] : null;
    if (!kind) return { error: "photo source must be camera or screen" };
    if (image.mimeType !== "image/jpeg") return { error: "photo must be a JPEG" };
    const data = image.data;
    if (typeof data !== "string" || !data) return { error: "photo data is missing" };
    if (data.length * 0.75 > MAX_PHOTO_BYTES) return { error: "photo is larger than 3 MB" };
    if (!data.startsWith("/9j/") || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return { error: "photo is not a JPEG" };
    return { source, note: kind.note, attachment: { type: "blob", data, mimeType: "image/jpeg", displayName: kind.displayName } };
}

// Loopback only, but any local web page could still try to call us: require
// the per-run token, our exact Host, and (when present) our exact Origin.
function isTrustedRequest(req) {
    if (req.headers.host !== origin.replace("http://", "")) return false;
    const reqOrigin = req.headers.origin;
    if (reqOrigin && reqOrigin !== origin) return false;
    return true;
}

// A small app window (Edge, or on a Mac Edge or Chrome) showing the same page. On a Mac without either browser
// the page opens in the default browser instead.
function openEdgeWindow() {
    const url = `${origin}/?t=${token}&ctx=window`;
    if (process.platform === "darwin") {
        const app = ["Microsoft Edge", "Google Chrome"].find((name) => [join("/Applications", `${name}.app`), join(homedir(), "Applications", `${name}.app`)].some((p) => existsSync(p)));
        const child = spawn("open", app ? ["-na", app, "--args", `--app=${url}`, "--window-size=380,620"] : [url], { detached: true, stdio: "ignore" });
        child.on("error", () => {});
        child.unref();
        return url;
    }
    const child = spawn("cmd.exe", ["/c", "start", "", "msedge", `--app=${url}`, "--window-size=380,620"], {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
    });
    child.unref();
    return url;
}

// Opens a validated HTTP/HTTPS league URL in the system default browser without invoking a shell.
function openExternalUrl(targetUrl) {
    let parsed;
    try {
        parsed = new URL(targetUrl);
    } catch {
        return false;
    }
    if ((parsed.protocol !== "http:" && parsed.protocol !== "https:") || !league.apiOrigin || parsed.origin !== league.apiOrigin) {
        return false;
    }
    const href = parsed.toString();
    try {
        const child = process.platform === "darwin"
            ? spawn("open", [href], { detached: true, stdio: "ignore" })
            : process.platform === "win32"
                ? spawn("rundll32.exe", ["url.dll,FileProtocolHandler", href], { detached: true, stdio: "ignore", windowsHide: true })
                : spawn("xdg-open", [href], { detached: true, stdio: "ignore" });
        child.on("error", () => {});
        child.unref();
        return true;
    } catch {
        return false;
    }
}

// ---- Local speech helpers: separate Node processes (see tts-worker.cjs and stt-worker.mjs) ----
const nodeBin = /^node(\.exe)?$/i.test(basename(process.execPath)) ? process.execPath : "node";
const KOKORO_SPEAKERS = [
    ["af", "Default — US female"], ["af_bella", "Bella — US female"], ["af_nicole", "Nicole — US female"],
    ["af_sarah", "Sarah — US female"], ["af_sky", "Sky — US female"], ["am_adam", "Adam — US male"],
    ["am_michael", "Michael — US male"], ["bf_emma", "Emma — UK female"], ["bf_isabella", "Isabella — UK female"],
    ["bm_george", "George — UK male"], ["bm_lewis", "Lewis — UK male"],
].map(([name, label], sid) => ({ sid, name, label }));
const KITTEN_SPEAKERS = [
    ["expr-voice-2-m", "Jasper — male"], ["expr-voice-2-f", "Bella — female"], ["expr-voice-3-m", "Bruno — male"],
    ["expr-voice-3-f", "Luna — female"], ["expr-voice-4-m", "Hugo — male"], ["expr-voice-4-f", "Rosie — female"],
    ["expr-voice-5-m", "Leo — male"], ["expr-voice-5-f", "Kiki — female"],
].map(([name, label], sid) => ({ sid, name, label }));
// Kokoro is the default voice. Kitten is an optional, faster download for slow computers (see downloads.json).
const VOICES = {
    kokoro: { label: "Kokoro", group: "voice", speakers: KOKORO_SPEAKERS, defaultSid: 6 },
    kitten: { label: "Kitten", group: "kitten", optional: true, speakers: KITTEN_SPEAKERS, defaultSid: 0 },
};
const voiceModel = (v) => (typeof v === "string" && Object.hasOwn(VOICES, v) ? v : "kokoro");
const helperStats = {
    tts: { requests: 0, cancelled: 0, totalGenMs: 0, totalAudioSec: 0 },
    stt: { partials: 0, finals: 0 },
    voice: { owner: null, ownerChanges: 0 },
    ask: { asked: 0, answered: 0, failed: 0 },
    camera: { photosSent: 0, screensSent: 0, rejected: 0 },
    voiceId: {},
    settings: {},
    meeting: {},
    tasks: { syncs: 0, added: 0, idled: 0, woken: 0, removed: 0, errors: 0 }, // counts only, never task content
    marks: {},
    league: {},
};

// Per-user settings live in the data home so they follow the user across sessions, restarts and updates.
const settings = createSettings({
    file: join(userFiles, "settings.json"),
    stats: helperStats.settings,
});
const replyStyle = createReplyStyle({
    file: join(userFiles, "reply-style.json"),
});

const diaryEnabled = async () => (await settings.diaryPreference()).enabled;
const diary = createDiary({
    dir: join(userFiles, "league"), getSessionId: () => session?.sessionId,
    readPreference: settings.diaryPreference, withPreference: settings.withDiaryPreference,
});
const playStore = createPlayStore({ dir: join(userFiles, "league") });
const diarySent = new WeakMap();
let diaryPublishing = Promise.resolve();
function refreshDiary() {
    const clients = [...sseClients.keys()];
    diaryPublishing = diaryPublishing.then(async () => {
        const data = await diary.refresh();
        // A different chat can switch the diary off while this one is reading or saving.
        const snapshot = data.enabled && await diaryEnabled().catch(() => false) ? data : { enabled: false };
        const line = `data: ${JSON.stringify({ kind: "diary", ...snapshot })}\n\n`;
        for (const res of clients) {
            if (!sseClients.has(res) || line === diarySent.get(res)) continue;
            diarySent.set(res, line);
            res.write(line);
        }
    });
    return diaryPublishing;
}

// Battle marks (see battle-marks.mjs) are read from the data home's user\league folder and never sent anywhere.
// Every chat's extension reads the same files; the page is told only when what it shows changes.
const battleMarks = createBattleMarks({
    dir: join(userFiles, "league"),
    shown: async () => (await settings.load())[MARKS_SETTING] !== "off",
    stats: helperStats.marks,
});
let marksSent = "";
async function refreshMarks() {
    try {
        await battleMarks.refresh();
    } catch (e) {
        helperStats.marks.refreshError = String(e?.message ?? e).slice(0, 200);
        return;
    }
    const line = `data: ${JSON.stringify({ kind: "marks", ...battleMarks.forPage() })}\n\n`;
    if (line === marksSent) return;
    marksSent = line;
    for (const res of sseClients.keys()) res.write(line);
}

// Meeting notes are Markdown files in the data home's user\meetings folder, one per meeting.
// Voices are regrouped as the meeting goes on; the panels then correct the lines they show.
const meetings = createMeetings({
    dir: join(userFiles, "meetings"),
    stats: helperStats.meeting,
    prior: loadPrior(join(here, "speaker-prior.json")),
    onRelabel: () => broadcast({ kind: "meeting", ...meetings.status().body }),
});

// First-use downloads (see setup.mjs and downloads.json). Nothing is fetched until the user presses Download.
const setup = createSetup({
    home,
    manifest: JSON.parse(readFileSync(join(here, "downloads.json"), "utf8")),
    onChange: (s) => broadcast({ kind: "setup", ...s }),
});

// Companion League client (see league.mjs). Makes zero network calls unless the user opens This week's Royale,
// runs a league action, or changes appearance while already linked.
const league = createLeague({
    dir: join(userFiles, "league"),
    getLocalCompanionId: () => battleMarks.companion(),
    readSettings: () => settings.load(),
    onMarksUpdated: () => refreshMarks(),
    stats: helperStats.league,
});
const NOT_DOWNLOADED = "The speech files are not downloaded yet. Use Setup in Talk with your companion or Meeting notes.";
const VOICE_OFF = "Voice is off. Switch it on under Talk with your companion.";

// Speech input and speaker files are also installed by meeting-only users.
const allowVoice = (values) => voicePreference(values, async () =>
    ["voice", "kitten"].some((group) => setup.groupReady(group)) ||
    (await voiceIds().status()).body.enrolled);
const readVoice = async () => allowVoice(await settings.load({ strict: true }));
const voiceNotSwitchedOff = async () => (await settings.load({ strict: true }))[VOICE_SETTING] !== "0";

let appliedVoicePreference;
function applyVoicePreference(enabled) {
    if (enabled === appliedVoicePreference) return;
    appliedVoicePreference = enabled;
    broadcast({ kind: "voice_preference", enabled });
    if (enabled) return;
    retireTts();
    setup.cancel({ preserveMeeting: true });
    if (meetingVoiceOwner) return;
    setOwner(null, "voice off");
    retireSpeechInput();
}

function retireSpeechInput() {
    for (const h of [stt, voiceIdHelper]) {
        if (!h?.child) continue;
        h.retiring = true;
        h.child.kill();
        h.child = undefined;
        h.rejectReady?.(new Error("cancelled"));
        for (const p of h.pending.values()) p.reject(new Error("cancelled"));
        h.pending.clear();
    }
    stt = voiceIdHelper = undefined;
}

let voicePreferenceRead;
function syncVoicePreference() {
    voicePreferenceRead ??= settings.load({ strict: true }).then((values) => {
        // The legacy inference is for a new panel; only an explicit switch changes a running one.
        if (Object.hasOwn(values, VOICE_SETTING)) applyVoicePreference(values[VOICE_SETTING] === "1");
    }).catch(() => applyVoicePreference(false)).finally(() => { voicePreferenceRead = null; });
    return voicePreferenceRead;
}

function needFiles(group) {
    if (!setup.groupReady(group)) throw new Error(NOT_DOWNLOADED);
}

async function panelNames() {
    const { values } = await settings.snapshot();
    return { userName: values["voice-spike-user-name"], companionName: values["voice-spike-name"] };
}

function startHelper(name, file, onMessage, extraEnv = {}) {
    const helper = { name, stderr: "", pending: new Map() };
    const child = spawn(nodeBin, [join(here, file)], {
        stdio: ["ignore", "ignore", "pipe", "ipc"],
        serialization: "advanced",
        windowsHide: true,
        env: { ...process.env, VOICE_COMPANION_HOME: home, VOICE_TTS_DIR: paths.ttsDir(home), VOICE_FILES_DIR: home, ...extraEnv },
    });
    helper.child = child;
    child.stderr.on("data", (c) => {
        helper.stderr = (helper.stderr + c).slice(-4000);
    });
    child.on("message", (m) => { if (helper.child === child) onMessage(helper, m); });
    const gone = (why) => {
        if (helper.child !== child) return;
        helper.child = undefined;
        helper.failed = why;
        for (const p of helper.pending.values()) p.reject(new Error(why));
        helper.pending.clear();
        helper.onGone?.(why);
    };
    child.on("error", (e) => gone(`${name} helper failed to start: ${e.message}`));
    child.on("exit", (code, signal) => {
        // A helper asked to leave (to free memory) is not news.
        if (!helper.retiring) {
            const tail = helper.stderr.split("\n").filter((l) => l.trim() && !l.includes("OOV word")).slice(-4).join(" | ");
            session?.log(`companion: ${name} helper exited (${code ?? signal})${tail ? `: ${tail}` : ""}`, {
                level: code ? "warning" : "info",
                ephemeral: true,
            });
        }
        gone(`${name} helper exited (${code ?? signal})`);
    });
    return helper;
}

let tts;
let ttsSeq = 0;
const ttsLoadErrors = {};

// Stops the speech helper so another voice model can load; its open requests end as "cancelled".
function retireTts() {
    const h = tts;
    tts = undefined;
    if (!h?.child) return;
    h.retiring = true;
    h.rejectReady(new Error("cancelled"));
    for (const p of h.pending.values()) p.reject(new Error("cancelled"));
    h.pending.clear();
    h.child.kill();
}

// One speech helper runs at a time and loads one voice model; choosing another model replaces it.
function ensureTts(model = "kokoro") {
    if (tts?.child && tts.model === model) return tts.ready;
    try {
        needFiles(VOICES[model].group);
    } catch (e) {
        return Promise.reject(e);
    }
    retireTts();
    const h = startHelper("speech output", "tts-worker.cjs", (_h, m) => {
        if (m.type === "ready") {
            helperStats.tts.loadMs = m.loadMs;
            helperStats.tts.model = model;
            delete ttsLoadErrors[model];
            h.resolveReady(m);
        } else if (m.type === "load_error") {
            helperStats.tts.lastError = m.message;
            ttsLoadErrors[model] = m.message;
            h.rejectReady(new Error(m.message));
        } else {
            const p = h.pending.get(m.id);
            if (!p) return;
            h.pending.delete(m.id);
            if (m.type === "audio") p.resolve(m);
            else p.reject(new Error(m.message));
        }
    }, { VOICE_TTS_MODEL: model });
    h.model = model;
    // At normal priority any other busy process slows the voice below real time (measured r 1.5-1.6
    // against 0.97 at above normal), which leaves pauses inside sentences.
    if (h.child?.pid) {
        try {
            setPriority(h.child.pid, osConstants.priority.PRIORITY_ABOVE_NORMAL);
            helperStats.tts.priority = "above normal";
        } catch (e) {
            helperStats.tts.priority = `normal (${e.message})`;
        }
    }
    h.ready = new Promise((resolve, reject) => {
        h.resolveReady = resolve;
        h.rejectReady = reject;
    });
    h.ready.catch(() => {});
    h.onGone = (why) => h.rejectReady(new Error(why));
    tts = h;
    return h.ready;
}

// Speaking speed asked for by the page: from half to twice the normal speed, otherwise normal.
const ttsSpeed = (v) => (typeof v === "number" && Number.isFinite(v) && v >= 0.5 && v <= 2 ? v : 1);

async function synthesize(text, sid, model, speed = 1) {
    await ensureTts(model);
    const h = tts;
    if (h?.child && h.model !== model) throw new Error("cancelled");
    if (!h?.child) throw new Error(h?.failed ?? "speech output helper is not running");
    const id = ++ttsSeq;
    const result = await new Promise((resolve, reject) => {
        h.pending.set(id, { resolve, reject });
        h.child.send({ type: "synth", id, text, sid, speed });
    });
    const s = helperStats.tts;
    s.requests++;
    s.totalGenMs += result.genMs;
    s.totalAudioSec = Number((s.totalAudioSec + result.audioSec).toFixed(2));
    s.last = { genMs: result.genMs, audioSec: Number(result.audioSec.toFixed(2)), spoken: result.spoken };
    return { ...result, wav: Buffer.from(result.wav.buffer, result.wav.byteOffset, result.wav.byteLength) };
}

let stt;

function ensureStt() {
    if (stt?.child && !stt.rootError) return stt;
    const h = startHelper("speech input", "stt-worker.mjs", (_h, m) => {
        if (_h !== stt || (m.attempt && m.attempt !== sttAttempt)) return;
        const s = helperStats.stt;
        if (m.type === "ready") {
            s.loadMs = m.loadMs;
            s.lastError = null;
            if (m.config && m.modelPath) setup.markSpeechReady(m).catch(() => {});
        }
        else if (m.type === "partial") s.partials++;
        else if (m.type === "final") {
            s.finals++;
            s.lastFinal = m.text;
        } else if (m.type === "error" || m.type === "load_error") {
            failStt(_h, m.message, m.type);
            _h.child?.kill();
            return;
        }
        broadcast({ kind: "stt", ...m, page: m.page ?? sttPage, attempt: m.attempt ?? sttAttempt });
    });
    stt = h;
    helperStats.stt.lastError = null;
    helperStats.stt.loadMs = null;
    h.onGone = (why) => failStt(h, why);
    return stt;
}

function failStt(h, message, type = "error") {
    if (h !== stt || h.rootError) return;
    h.rootError = message;
    helperStats.stt.lastError = message;
    broadcast({ kind: "stt", type, message, page: sttPage, attempt: sttAttempt });
    sttPage = sttAttempt = null;
}

// Owner voice check ("Loyal to me"): voiceprints come from voice-id-worker.cjs; voice-id.mjs keeps
// the owner's voiceprint in the data home's user folder and judges each finished spoken turn.
const MAX_TURN_AUDIO = 2_000_000; // about 60 seconds of 16 kHz 16-bit speech
let voiceIdHelper;
let voiceIdSeq = 0;
let voiceIdStore;

function ensureVoiceId() {
    if (voiceIdHelper?.child) return voiceIdHelper.ready;
    try {
        needFiles("speaker");
    } catch (e) {
        return Promise.reject(e);
    }
    const h = startHelper("voice check", "voice-id-worker.cjs", (_h, m) => {
        const s = helperStats.voiceId;
        if (m.type === "ready") {
            s.loadMs = m.loadMs;
            s.model = m.model;
            h.resolveReady(m);
        } else if (m.type === "load_error") {
            s.lastError = m.message;
            h.rejectReady(new Error(m.message));
        } else {
            const p = h.pending.get(m.id);
            if (!p) return;
            h.pending.delete(m.id);
            // Replies: embedding, meeting, now, released.
            if (m.type === "error") p.reject(new Error(m.message));
            else p.resolve(m);
        }
    });
    h.ready = new Promise((resolve, reject) => {
        h.resolveReady = resolve;
        h.rejectReady = reject;
    });
    h.ready.catch(() => {});
    h.onGone = (why) => h.rejectReady(new Error(why));
    voiceIdHelper = h;
    return h.ready;
}

// Meeting pieces and "Now speaking" checks load the larger meeting models in the same helper.
async function sendMeetingVoice(type, pcm) {
    await ensureVoiceId();
    const h = voiceIdHelper;
    if (!h?.child) throw new Error(h?.failed ?? "voice check helper is not running");
    h.meetingLoaded = true;
    const id = ++voiceIdSeq;
    return new Promise((resolve, reject) => {
        h.pending.set(id, { resolve, reject });
        h.child.send({ type, id, pcm: new Uint8Array(pcm) });
    });
}

const meetingVoice = (pcm) => sendMeetingVoice("meeting", pcm);
const nowVoice = (pcm) => sendMeetingVoice("now", pcm);

// After a meeting the helper with the meeting models leaves; the next voice check starts a small one.
function releaseMeetingVoices() {
    const h = voiceIdHelper;
    if (!h?.child || !h.meetingLoaded) return;
    h.retiring = true;
    voiceIdHelper = undefined;
    helperStats.meeting.releases = (helperStats.meeting.releases ?? 0) + 1;
    try {
        h.child.send({ type: "release", id: ++voiceIdSeq });
    } catch {
        h.child?.kill();
    }
}

async function embedVoice(pcm, parts, { split = false } = {}) {
    await ensureVoiceId();
    const h = voiceIdHelper;
    if (!h?.child) throw new Error(h?.failed ?? "voice check helper is not running");
    const id = ++voiceIdSeq;
    return new Promise((resolve, reject) => {
        h.pending.set(id, { resolve, reject });
        h.child.send({ type: "embed", id, pcm: new Uint8Array(pcm), parts, split });
    });
}

function voiceIds() {
    voiceIdStore ??= createVoiceId({
        embed: embedVoice,
        diarize: meetingVoice,
        embedNow: nowVoice,
        file: join(userFiles, "owner.json"),
        stats: helperStats.voiceId,
    });
    return voiceIdStore;
}

process.on("exit", () => {
    avatarActivity.clear();
    setup.cancel();
    tts?.child?.kill();
    stt?.child?.kill();
    voiceIdHelper?.child?.kill();
    meetings.close();
});
process.once("beforeExit", () => {
    if (diary.hasPending()) void diary.flushForExit();
});
process.once("SIGTERM", () => {
    const deadline = setTimeout(() => process.exit(0), 4500);
    void diary.flushForExit().finally(() => { clearTimeout(deadline); process.exit(0); });
});

async function handle(req, res) {
    const url = new URL(req.url, origin);
    if (await serveAvatar(req, res, url.pathname, { token, root: avatarRoot, trusted: isTrustedRequest(req), onServed: () => bump("avatarFiles") })) return;
    if (!isTrustedRequest(req) || url.searchParams.get("t") !== token) {
        res.writeHead(403).end();
        return;
    }

    if (req.method === "GET" && url.pathname === "/") {
        const [snapshot, savedReplyStyle] = await Promise.all([settings.snapshot(), replyStyle.read()]);
        const saved = JSON.stringify({ ...snapshot, voiceEnabled: await allowVoice(snapshot.values), replyStyle: savedReplyStyle }).replace(/</g, "\\u003c");
        const rawHtml = readFileSync(join(here, "page.html"), "utf8");
        const gatedHtml = process.env.COMPANION_EXPERIMENTAL_FEATURES === "1"
            ? rawHtml.replace('data-experimental-features="off"', 'data-experimental-features="on"')
            : rawHtml;
        const html = gatedHtml
            .replaceAll("__TOKEN__", token)
            .replace("__NOTEBOOK_ICON__", () => notebookIcon)
            .replace("__SETTINGS__", () => saved);
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
        res.end(html);
        return;
    }

    if (req.method === "GET" && url.pathname === "/events") {
        const pageId = pageParam(url.searchParams.get("page"));
        const enabled = await readVoice().catch(() => false);
        applyVoicePreference(enabled);
        res.writeHead(200, {
            "Content-Type": "text/event-stream",
            "Cache-Control": "no-store",
            Connection: "keep-alive",
        });
        res.write(`data: ${JSON.stringify({ kind: "avatar", ...avatar })}\n\n`);
        res.write(`data: ${JSON.stringify({ kind: "helpers", list: helperList() })}\n\n`);
        res.write(`data: ${JSON.stringify({ kind: "voice_preference", enabled })}\n\n`);
        res.write(`data: ${JSON.stringify({ kind: "voice_owner", pageId: voiceOwner, reason: "connect", lease: voiceLease })}\n\n`);
        if (pendingAsk) res.write(`data: ${JSON.stringify({ kind: "ask", ...pendingAsk, replay: true })}\n\n`);
        res.write(`data: ${JSON.stringify({ kind: "meeting", ...meetings.status().body })}\n\n`);
        res.write(`data: ${JSON.stringify({ kind: "marks", ...battleMarks.forPage() })}\n\n`);
        sseClients.set(res, pageId);
        void syncTasks(); // a new page may be the first to look: pick up helpers this extension has not heard about
        void refreshMarks(); // the files may have changed since the last read; a change reaches this page too
        void refreshDiary();
        if (pageId && pageId === voiceOwner) clearTimeout(ownerGraceTimer);
        req.on("close", () => {
            sseClients.delete(res);
            if (pageId && !pageConnected(pageId)) {
                avatarActivity.disconnect(pageId);
                // Keep consent through the same short reconnect grace as the microphone lease.
                setTimeout(() => {
                    if (!pageConnected(pageId)) meetingSetupPages.delete(pageId);
                }, 4000).unref?.();
            }
            // The owner page closed. Give it a few seconds to come back (a reload), then free the mic.
            if (pageId && pageId === voiceOwner && !pageConnected(pageId)) {
                clearTimeout(ownerGraceTimer);
                ownerGraceTimer = setTimeout(() => {
                    if (voiceOwner === pageId && !pageConnected(pageId)) setOwner(null, "gone");
                }, 4000);
            }
        });
        return;
    }

    if (req.method === "GET" && url.pathname === "/worklet.js") {
        res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-store" });
        res.end(readFileSync(join(here, "worklet.js"), "utf8"));
        return;
    }

    if (req.method === "GET" && url.pathname === "/tts/voices") {
        if (!(await readVoice())) return sendJson(res, 403, { error: VOICE_OFF });
        // Each model reports whether it is downloaded; the page warms the one it will use (POST /tts/warm).
        const voices = Object.entries(VOICES).map(([id, v]) => {
            const ready = setup.groupReady(v.group);
            const { label, optional = false, speakers, defaultSid } = v;
            return { id, label, optional, ready, speakers, defaultSid, loadError: ready ? ttsLoadErrors[id] : NOT_DOWNLOADED };
        });
        res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
        res.end(JSON.stringify({ voices }));
        return;
    }

    if (req.method === "GET" && url.pathname === "/helper") {
        const detail = await readHelperDetail(url.searchParams.get("id"));
        if (!detail) return sendJson(res, 404, { error: "helper not found" });
        sendJson(res, 200, detail);
        return;
    }

    if (req.method === "GET" && url.pathname.startsWith("/league/")) {
        if (await handleLeagueRequest(req, res, url, { league, playStore, readJson, sendJson, openExternalUrl })) return;
    }

    if (req.method === "GET" && url.pathname === "/play/state") {
        sendJson(res, 200, { play: await playStore.readPlay() });
        return;
    }

    if (req.method === "GET" && url.pathname === "/setup/status") {
        const meeting = url.searchParams.get("meeting") === "1" && meetingSetupPages.has(pageParam(url.searchParams.get("page")));
        if (!meeting && !(await readVoice())) {
            return sendJson(res, 403, { error: VOICE_OFF });
        }
        sendJson(res, 200, await setup.refresh({ meeting }));
        return;
    }

    // Binary microphone audio. The custom header and content type force a CORS preflight,
    // which we never answer, so other local pages cannot post audio to us.
    if (req.method === "POST" && url.pathname === "/audio") {
        if (req.headers["content-type"] !== "application/octet-stream" || req.headers["x-voice-spike"] !== "1") {
            res.writeHead(415).end();
            return;
        }
        const pcm = await readBinary(req, 64_000);
        const pageId = pageParam(url.searchParams.get("page"));
        if (pageId && pageId === sttPage && pageId !== meetingVoiceOwner && !(await voiceNotSwitchedOff().catch(() => false))) {
            applyVoicePreference(false);
            return sendJson(res, 403, { error: VOICE_OFF });
        }
        // Only the page being transcribed may feed the speech model.
        if (stt?.child && pcm.length && sttPage && pageId === sttPage && url.searchParams.get("attempt") === sttAttempt) {
            stt.child.send({ type: "audio", pcm, attempt: sttAttempt });
        }
        res.writeHead(204).end();
        return;
    }

    if (req.method === "GET" && url.pathname === "/voice-id/status") {
        if (!(await readVoice())) return sendJson(res, 403, { error: VOICE_OFF });
        const r = await voiceIds().status();
        // The page asks to warm up when Loyal to me is on, so the first check is not slowed by loading.
        if (url.searchParams.get("warm") === "1" && r.body.enrolled && await readVoice()) ensureVoiceId().catch(() => {});
        sendJson(res, r.status, { ...r.body, files: setup.groupReady("speaker"), helper: voiceIdHelper?.child ? "running" : voiceIdHelper?.failed ?? "not started" });
        return;
    }

    // A finished spoken turn (or the reading used to learn the owner's voice) as 16 kHz PCM.
    // Same preflight protection as /audio.
    if (req.method === "POST" && (url.pathname === "/voice-id/check" || url.pathname === "/voice-id/enrol")) {
        if (req.headers["content-type"] !== "application/octet-stream" || req.headers["x-voice-spike"] !== "1") {
            res.writeHead(415).end();
            return;
        }
        const pcm = await readBinary(req, MAX_TURN_AUDIO);
        if (!(await readVoice())) return sendJson(res, 403, { error: VOICE_OFF });
        let r;
        try {
            r = url.pathname === "/voice-id/check"
                ? await voiceIds().check(pcm, url.searchParams.get("purpose") ?? "send")
                : await voiceIds().enrol(pcm, { add: url.searchParams.get("add") === "1" });
        } catch (e) {
            helperStats.voiceId.lastError = e.message;
            r = { status: 503, body: { error: e.message } };
        }
        sendJson(res, r.status, r.body);
        return;
    }

    // Meeting notes: who said one piece of meeting speech (16 kHz PCM). Same preflight protection as /audio.
    if (req.method === "POST" && url.pathname === "/meeting/speaker") {
        if (req.headers["content-type"] !== "application/octet-stream" || req.headers["x-voice-spike"] !== "1") {
            res.writeHead(415).end();
            return;
        }
        const pcm = await readBinary(req, MAX_TURN_AUDIO);
        const pageId = pageParam(url.searchParams.get("page"));
        if (!pageId || pageId !== meetingVoiceOwner) {
            sendJson(res, 409, { error: "another window has the microphone", owner: voiceOwner });
            return;
        }
        let r;
        try {
            const identified = await voiceIds().identifyMeeting(pcm);
            r = await meetings.speaker(identified, cleanName((await panelNames()).userName) || "Me");
        } catch (e) {
            helperStats.meeting.lastError = e.message;
            r = { status: 503, body: { error: e.message } };
        }
        sendJson(res, r.status, r.body);
        return;
    }

    // Meeting notes: who is speaking now, from the last few seconds of meeting audio (16 kHz PCM).
    if (req.method === "POST" && url.pathname === "/meeting/now") {
        if (req.headers["content-type"] !== "application/octet-stream" || req.headers["x-voice-spike"] !== "1") {
            res.writeHead(415).end();
            return;
        }
        const pcm = await readBinary(req, MAX_TURN_AUDIO);
        const pageId = pageParam(url.searchParams.get("page"));
        if (!pageId || pageId !== meetingVoiceOwner) {
            sendJson(res, 409, { error: "another window has the microphone", owner: voiceOwner });
            return;
        }
        let r;
        try {
            const heard = await voiceIds().nowCheck(pcm);
            r = meetings.nowSpeaking(heard, cleanName((await panelNames()).userName) || "Me");
        } catch (e) {
            helperStats.meeting.lastError = e.message;
            r = { status: 503, body: { error: e.message } };
        }
        sendJson(res, r.status, r.body);
        return;
    }

    if (req.method === "POST") {
        // JSON content type forces a CORS preflight for cross-origin callers, which we never answer.
        if (!(req.headers["content-type"] ?? "").startsWith("application/json")) {
            res.writeHead(415).end();
            return;
        }
        const body = await readJson(req, url.pathname === "/send" ? 5_000_000 : 64_000);

        if (url.pathname === "/avatar/activity") {
            const pageId = pageParam(body?.pageId);
            if (!pageId || !pageConnected(pageId)) {
                sendJson(res, 409, { error: "avatar page is not connected" });
                return;
            }
            const { pageId: _page, ...metadata } = body;
            if (!avatarActivity.update(pageId, metadata)) {
                sendJson(res, 400, { error: "invalid avatar activity metadata" });
                return;
            }
            res.writeHead(204).end();
            return;
        }

        if (url.pathname === "/report") {
            const ctx = body.context === "window" ? "window" : "panel";
            reports[ctx] = { ...(reports[ctx] ?? {}), ...body.results, reportedAt: new Date().toISOString() };
            await persistResults();
            res.writeHead(204).end();
            return;
        }
        if (url.pathname === "/settings") {
            const r = await settings.patch(body.values);
            if (r.status === 200 && body.values && Object.hasOwn(body.values, MARKS_SETTING)) void refreshMarks();
            if (r.status === 200 && body.values && Object.hasOwn(body.values, DIARY_SETTING)) void refreshDiary();
            if (r.status === 200 && body.values && Object.hasOwn(body.values, VOICE_SETTING)) {
                applyVoicePreference(await readVoice().catch(() => false));
            }
            if (r.status === 200 && body.values && (Object.hasOwn(body.values, "voice-spike-avatar-model") || Object.hasOwn(body.values, AVATAR_LOOK_SETTING) || Object.hasOwn(body.values, "voice-spike-name"))) {
                void league.syncAppearance();
            }
            if (r.status === 200 && body.values && (
                Object.hasOwn(body.values, WARDROBE_SETTING)
                || Object.hasOwn(body.values, "voice-spike-avatar-model")
                || Object.hasOwn(body.values, AVATAR_LOOK_SETTING)
                || Object.hasOwn(body.values, "voice-spike-name")
                || Object.hasOwn(body.values, "voice-spike-avatar-view")
                || Object.hasOwn(body.values, "voice-spike-holiday")
                || Object.hasOwn(body.values, MARKS_SETTING)
            )) {
                void league.syncSettings?.();
            }
            sendJson(res, r.status, r.body);
            return;
        }
        if (url.pathname.startsWith("/league/")) {
            if (await handleLeagueRequest(req, res, url, { league, playStore, body, sendJson, openExternalUrl })) return;
        }
        if (url.pathname === "/play/log") {
            const r = await playStore.recordPlay({
                kind: typeof body?.kind === "string" ? body.kind : "drill",
                score: Number.isFinite(body?.score) ? body.score : 0,
                streak: Number.isFinite(body?.streak) ? body.streak : 0,
                warmedUp: body?.warmedUp === true,
                scoutingNote: typeof body?.scoutingNote === "string" ? body.scoutingNote : null,
                unlockedCue: typeof body?.unlockedCue === "string" ? body.unlockedCue : null,
            });
            sendJson(res, 200, r);
            return;
        }
        if (url.pathname === "/reply-style") {
            try {
                const savedStyle = await replyStyle.save({ enabled: body.enabled, text: body.text });
                broadcast({ kind: "reply_style", ...savedStyle });
                sendJson(res, 200, savedStyle);
            } catch (e) {
                sendJson(res, e.status ?? 400, { error: e.message });
            }
            return;
        }
        // The page opened a mark's card. Only the count is kept (user\league\opens.json).
        if (url.pathname === "/marks/open") {
            try {
                const counted = await battleMarks.opened(typeof body.id === "string" ? body.id : "");
                res.writeHead(counted ? 204 : 404).end();
            } catch (e) {
                sendJson(res, e.status ?? 500, { error: "could not count the opening" });
            }
            return;
        }
        if (url.pathname === "/send" && typeof body.text === "string" && body.text.trim()) {
            const text = body.text.trim();
            const names = await panelNames();
            if (body.spoken === true && !(await readVoice())) return sendJson(res, 403, { error: VOICE_OFF });
            if (body.image === undefined) {
                await session.send(composePrompt(text, names));
                res.writeHead(204).end();
                return;
            }
            const photo = cameraPhoto(body.image);
            if (photo.error) {
                helperStats.camera.rejected++;
                helperStats.camera.lastError = photo.error;
                sendJson(res, 422, { error: photo.error });
                return;
            }
            await session.send({
                ...composePrompt(text, { ...names, photoNote: photo.note }),
                attachments: [photo.attachment],
            });
            helperStats.camera[photo.source === "screen" ? "screensSent" : "photosSent"]++;
            helperStats.camera.lastSentAt = new Date().toISOString();
            sendJson(res, 200, { photo: true });
            return;
        }
        if (url.pathname === "/stop") {
            await session.abort();
            res.writeHead(204).end();
            return;
        }
        if (url.pathname === "/open-window") {
            openEdgeWindow();
            res.writeHead(204).end();
            return;
        }
        if (url.pathname === "/meeting/prepare") {
            const pageId = pageParam(body.pageId);
            if (!pageId) return sendJson(res, 400, { error: "bad page id" });
            meetingSetupPages.add(pageId);
            sendJson(res, 200, await setup.refresh({ meeting: true }));
            return;
        }
        if (url.pathname === "/setup/start") {
            const group = typeof body.group === "string" ? body.group : "";
            const allowed = group === "meeting" ? meetingSetupPages.has(pageParam(body.pageId)) : await readVoice();
            if (!allowed) return sendJson(res, 403, { error: VOICE_OFF });
            const s = await setup.start(group);
            sendJson(res, 202, s);
            return;
        }
        if (url.pathname === "/setup/cancel") {
            sendJson(res, 200, setup.cancel());
            return;
        }
        if (url.pathname === "/tts" && typeof body.text === "string" && body.text.trim()) {
            if (!(await readVoice())) return sendJson(res, 403, { error: VOICE_OFF });
            try {
                const model = voiceModel(body.voice);
                const { speakers, defaultSid } = VOICES[model];
                const sid = Number.isInteger(body.sid) && body.sid >= 0 && body.sid < speakers.length ? body.sid : defaultSid;
                const r = await synthesize(body.text.slice(0, 1000), sid, model, ttsSpeed(body.speed));
                res.writeHead(200, {
                    "Content-Type": "audio/wav",
                    "Cache-Control": "no-store",
                    "X-Gen-Ms": String(r.genMs),
                    "X-Audio-Sec": r.audioSec.toFixed(2),
                    "X-Spoken": encodeURIComponent(r.spoken),
                });
                res.end(r.wav);
            } catch (e) {
                res.writeHead(e.message === "cancelled" ? 409 : 503, { "Content-Type": "text/plain" }).end(e.message);
            }
            return;
        }
        if (url.pathname === "/tts/warm") {
            if (!(await readVoice())) return sendJson(res, 403, { error: VOICE_OFF });
            const model = voiceModel(body.voice);
            if (setup.groupReady(VOICES[model].group)) ensureTts(model).catch(() => {});
            res.writeHead(204).end();
            return;
        }
        if (url.pathname === "/tts/cancel") {
            if (tts?.child) {
                tts.child.send({ type: "cancel" });
                helperStats.tts.cancelled++;
            }
            res.writeHead(204).end();
            return;
        }
        if (url.pathname === "/stt/start") {
            const pageId = pageParam(body.pageId);
            if (body.meeting === true ? pageId !== meetingVoiceOwner : !(await readVoice())) {
                return sendJson(res, 403, { error: VOICE_OFF });
            }
            if (!pageId || pageId !== voiceOwner) {
                sendJson(res, 409, { error: "another window has the microphone", owner: voiceOwner });
                return;
            }
            const language = ["auto", "en-US", "da-DK"].includes(body.language) ? body.language : "auto";
            if (typeof body.attempt !== "string" || !/^[a-z0-9-]{1,80}$/.test(body.attempt)) {
                sendJson(res, 400, { error: "bad speech input attempt" });
                return;
            }
            sttPage = pageId;
            sttAttempt = body.attempt;
            await setup.refresh({ meeting: body.meeting === true });
            const permitted = body.meeting === true ? pageId === meetingVoiceOwner : await readVoice();
            if (!permitted || sttPage !== pageId || sttAttempt !== body.attempt || voiceOwner !== pageId) {
                sendJson(res, 409, { error: "speech input start was cancelled", cancelled: true });
                return;
            }
            ensureStt().child?.send({ type: "start", language, page: pageId, attempt: sttAttempt });
            res.writeHead(204).end();
            return;
        }
        if (url.pathname === "/stt/stop") {
            const pageId = pageParam(body.pageId);
            if (pageId && pageId === sttPage && (!body.attempt || body.attempt === sttAttempt)) {
                stt?.child?.send({ type: "stop", page: pageId, attempt: sttAttempt });
                sttPage = null;
            }
            res.writeHead(204).end();
            return;
        }
        if (url.pathname === "/stt/cut") {
            const pageId = pageParam(body.pageId);
            if (!pageId || pageId !== sttPage || body.attempt !== sttAttempt || !stt?.child) {
                sendJson(res, 409, { error: "this window is not being transcribed" });
                return;
            }
            stt.child.send({ type: "cut", page: pageId, attempt: sttAttempt });
            res.writeHead(204).end();
            return;
        }
        if (url.pathname === "/meeting/replies" || url.pathname === "/meeting/reply/assign") {
            const pageId = pageParam(body?.pageId);
            if (!pageId || !pageConnected(pageId)) {
                sendJson(res, 409, { error: "The meeting panel is not connected." });
                return;
            }
            const ownerName = cleanName((await panelNames()).userName);
            if (!pageConnected(pageId)) {
                sendJson(res, 409, { error: "The meeting panel is not connected." });
                return;
            }
            const input = { file: body.file, lineId: body.lineId, ownerName };
            const review = url.pathname === "/meeting/replies";
            const r = review
                ? await meetings.reviewReplies({ ...input, before: body.before })
                : await meetings.assignReply({ ...input, version: body.version, assignment: body.assignment });
            if (review && !pageConnected(pageId)) {
                sendJson(res, 409, { error: "The meeting panel is not connected." });
                return;
            }
            if (!review && r.status === 200 && !r.body.unchanged) broadcast({ kind: "meeting", ...meetings.status().body });
            sendJson(res, r.status, r.body);
            return;
        }
        if (url.pathname === "/meeting/rename") {
            // Any window may name a voice, during the meeting or after it.
            if (!pageParam(body.pageId)) {
                sendJson(res, 400, { error: "bad page id" });
                return;
            }
            const r = await meetings.rename({ file: body.file, voice: body.voice, name: body.name });
            if (r.status === 200 && !r.body.unchanged) broadcast({ kind: "meeting", ...meetings.status().body });
            sendJson(res, r.status, r.body);
            return;
        }
        if (url.pathname === "/meeting/start" || url.pathname === "/meeting/line" || url.pathname === "/meeting/stop") {
            const pageId = pageParam(body.pageId);
            // Starting and writing need the microphone; any window may stop a meeting.
            if (!pageId || (url.pathname !== "/meeting/stop" && pageId !== meetingVoiceOwner)) {
                sendJson(res, 409, { error: "another window has the microphone", owner: voiceOwner });
                return;
            }
            // The meeting's language comes with Stop, from whichever window stops it. Older pages send none.
            const asked = body.language ?? "auto";
            if (url.pathname === "/meeting/stop" && !MEETING_LANGUAGES.includes(asked)) {
                sendJson(res, 400, { error: "bad language" });
                return;
            }
            let r;
            if (url.pathname === "/meeting/start") r = await meetings.start();
            else if (url.pathname === "/meeting/line") r = await meetings.line({ text: body.text, speaker: body.speaker, voice: body.voice, ref: body.ref, at: body.at });
            else r = await meetings.stop();
            const reply = { ...r.body };
            if (url.pathname === "/meeting/stop" && r.status === 200) {
                releaseMeetingVoices();
                // The recording panel uses this lease when it handles the meeting-ended event.
                if (meetingVoiceOwner) setOwner(appliedVoicePreference ? voiceOwner : null, "meeting ended");
                reply.voiceOwner = { pageId: voiceOwner, lease: voiceLease };
            }
            if (r.status === 200) broadcast({ kind: "meeting", ...meetings.status().body });
            delete reply.transcript;
            if (url.pathname === "/meeting/stop" && r.status === 200 && body.summarise === true && r.body.lines > 0) {
                const names = await panelNames();
                const language = asked === "auto" ? meetingLanguage(r.body.transcript) : asked;
                const prompt = summaryPrompt({ ...r.body, userLabel: cleanName(names.userName) || "Me", language });
                await session.send({
                    prompt: composePrompt(prompt, names).prompt,
                    displayPrompt: `Summarise my meeting notes (${r.body.lines} line${r.body.lines === 1 ? "" : "s"}, ${r.body.file})`,
                });
                helperStats.meeting.summaries++;
                reply.summarised = true;
                reply.summaryLanguage = language;
            }
            sendJson(res, r.status, reply);
            return;
        }
        if (url.pathname === "/helper/stop") {
            const r = await stopHelper(body.id);
            sendJson(res, r.status, r.body);
            return;
        }
        if (url.pathname === "/voice/claim") {
            const pageId = pageParam(body.pageId);
            if (!pageId) {
                sendJson(res, 400, { error: "bad page id" });
                return;
            }
            const forMeeting = body.meeting === true;
            if (forMeeting ? !meetingSetupPages.has(pageId) : !(await readVoice())) {
                return sendJson(res, 403, { error: VOICE_OFF });
            }
            // An older ordinary claim must not demote a meeting claim from this page.
            if (meetingVoiceOwner !== pageId && (body.force === true || !voiceOwner || voiceOwner === pageId)) {
                setOwner(pageId, "claimed", forMeeting);
            }
            sendJson(res, 200, { owner: voiceOwner, lease: voiceLease });
            return;
        }
        if (url.pathname === "/voice/release") {
            const pageId = pageParam(body.pageId);
            if (pageId && pageId === voiceOwner && body.lease === voiceLease) setOwner(null, "released");
            res.writeHead(204).end();
            return;
        }
        if (url.pathname === "/voice-id/threshold" || url.pathname === "/voice-id/forget") {
            const r = url.pathname === "/voice-id/forget" ? await voiceIds().forget() : await voiceIds().setThreshold(body.threshold);
            sendJson(res, r.status, r.body);
            return;
        }
        if (url.pathname === "/answer") {
            if (body.spoken === true && !(await readVoice())) return sendJson(res, 403, { error: VOICE_OFF });
            const ask = pendingAsk;
            const answer = typeof body.answer === "string" ? body.answer.trim().slice(0, 2000) : "";
            if (!ask || body.requestId !== ask.requestId || !answer) {
                sendJson(res, 409, { success: false, error: "no matching question is waiting" });
                return;
            }
            try {
                const r = await session.rpc.ui.handlePendingUserInput({
                    requestId: ask.requestId,
                    response: { answer, wasFreeform: body.wasFreeform === true },
                });
                const success = r?.success === true;
                helperStats.ask[success ? "answered" : "failed"]++;
                if (!success) helperStats.ask.lastError = "the app did not accept the answer";
                sendJson(res, 200, { success, error: success ? undefined : helperStats.ask.lastError });
            } catch (e) {
                helperStats.ask.failed++;
                helperStats.ask.lastError = e.message;
                sendJson(res, 200, { success: false, error: e.message });
            }
            return;
        }
    }

    res.writeHead(404).end();
}

async function ensureServer() {
    if (server) return;
    server = createServer((req, res) => {
        handle(req, res).catch((err) => {
            session?.log(`companion: ${err.message}`, { level: "error" });
            if (!res.headersSent) sendJson(res, err.status ?? 500, { error: err.message });
            else res.end();
        });
    });
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    origin = `http://127.0.0.1:${server.address().port}`;
}

const voiceCanvas = createCanvas({
    id: "companion",
    displayName: "Companion",
    description: "A named cartoon companion with a diary, trophies and helper animals beside Copilot chat, plus optional local voice, meeting notes, camera and a floating window.",
    open: async () => {
        await ensureServer();
        return { title: "Companion", status: "ready", url: `${origin}/?t=${token}&ctx=panel` };
    },
    actions: [
        {
            name: "get_results",
            description: "Return the test reports from the panel/window pages and the counts of session events seen by the extension.",
            handler: async () => {
                await refreshDiary();
                return { reports, eventStats, avatar, helperStats, helpers: helperList(), avatarActivity: avatarActivity.snapshot(), marks: await battleMarks.diagnostics(), diary: diary.diagnostics(), league: await league.diagnostics() };
            },
        },
        {
            name: "open_window",
            description: "Open the same page in a small Microsoft Edge app window (floating-window fallback).",
            handler: async () => {
                await ensureServer();
                return { opened: openEdgeWindow() };
            },
        },
    ],
});

session = await joinSession({
    streaming: true,
    canvases: [voiceCanvas],
    hooks: {
        onUserPromptSubmitted: async (input, invocation) => {
            if (!isAvatarRootHook(session?.sessionId, input, invocation)) return undefined;
            let more;
            let context = avatarPromptContext(avatarActivity, session?.sessionId, input, invocation, () => {
                more = true;
                return battleMarks.contextForPrompt();
            });
            if (more && avatarActivity.isVisible() && await diaryEnabled().catch(() => false)) {
                const extra = diary.contextForPrompt();
                if (extra) context.additionalContext += `\n${extra}`;
            }
            const style = replyStylePromptContext(await replyStyle.read().catch(() => null));
            if (style) {
                context = context ? { additionalContext: `${context.additionalContext}\n${style}` } : { additionalContext: style };
            }
            return context;
        },
        onSessionEnd: async (input, invocation) => {
            if (!isAvatarRootHook(session?.sessionId, input, invocation)) return;
            avatarActivity.clear();
            await diary.flushForExit();
        },
    },
});

session.on((event) => {
    const recorded = diary.record(event); // root and helper events, even without a canvas client
    const root = !event.agentId;
    bump(root ? event.type : `subagent:${event.type}`);
    onHelperEvent(event);

    // Questions from ask_user (also from sub-agents): the page can read them aloud and answer them.
    if (event.type === "user_input.requested") {
        const d = event.data;
        pendingAsk = {
            requestId: d.requestId,
            question: String(d.question ?? ""),
            choices: Array.isArray(d.choices) ? d.choices.map(String) : [],
            allowFreeform: d.allowFreeform !== false,
        };
        helperStats.ask.asked++;
        setAvatar("needs-you", "question for you");
        broadcast({ kind: "ask", ...pendingAsk });
        return;
    }
    if (event.type === "user_input.completed") {
        if (pendingAsk?.requestId === event.data.requestId) pendingAsk = null;
        broadcast({ kind: "ask_done", requestId: event.data.requestId });
        setAvatar("thinking");
        return;
    }
    if (!root) return;

    if (event.type === "session.idle" || event.type === "session.task_complete") {
        void recorded.then(() => { if (diary.hasPending()) void refreshDiary(); });
    }
    switch (event.type) {
        case "user.message":
        case "assistant.turn_start":
            setAvatar("thinking");
            break;
        case "assistant.message_delta":
            // Reply text is arriving; the page shows "speaking" only while the voice plays.
            if (avatar.state !== "writing") setAvatar("writing");
            broadcast({ kind: "delta", text: event.data.deltaContent, messageId: event.data.messageId });
            break;
        case "assistant.message":
            broadcast({
                kind: "message_end",
                messageId: event.data.messageId,
                hasTools: (event.data.toolRequests?.length ?? 0) > 0,
            });
            break;
        case "tool.execution_start":
            setAvatar("working", event.data.toolName, toolProp(event.data.toolName, event.data.arguments));
            break;
        case "permission.requested":
            setAvatar("needs-you", event.data.permissionRequest?.kind ?? "");
            break;
        case "session.idle": {
            setAvatar("idle");
            // A sync helper always ends before its turn does, so one still working here was stopped.
            let stopped = false;
            for (const h of helpers.values()) if (h.mode === "sync" && endHelper(h, "cancelled", event)) stopped = true;
            if (stopped) sendHelpers();
            break;
        }
        case "session.error":
            setAvatar("error", event.data.errorType ?? "");
            break;
    }
});

setInterval(() => {
    if (sseClients.size || diary.hasPending()) void refreshDiary();
}, DIARY_FLUSH_MS).unref?.();

// Helpers that were already running or idle when this extension started never sent a start event.
// Copilot's task change event normally prompts a new read; the slow read while a page is open is only a safety net.
void syncTasks();
setInterval(() => {
    if (sseClients.size) void syncTasks();
}, 30_000).unref?.();
setInterval(() => {
    if (sseClients.size || appliedVoicePreference) void syncVoicePreference();
}, 1000).unref?.();
// Marks are re-read while a page is open, so a new or changed marks.json, or a plaster that healed today, shows up.
void refreshMarks();
setInterval(() => {
    if (sseClients.size) void refreshMarks();
}, 30_000).unref?.();
