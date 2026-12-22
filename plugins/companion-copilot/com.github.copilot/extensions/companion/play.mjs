// Local Milestone 3 Play Bonus (+5/day), Bond, keepsakes, scouting notes, and coaching draft store.
// Shares user/league/diary.json safely under diary.json.lock while preserving all existing & unknown fields.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { unlockDates, visibleDates } from "./avatar/illustrated/unlock-dates.mjs";
import { localDate } from "./battle-marks.mjs";
import { patiently, withLock, writeFileAtomic } from "./file-lock.mjs";

export const DAILY_PLAY_CAP = 5;
export const PLAY_KINDS = Object.freeze(["pet", "highfive", "ball", "bag", "lift", "jam", "snack", "drill", "spar"]);
export const VALID_CUES = Object.freeze(["balanced", "heavy-commit", "open-aggressive", "edge-guard"]);

const PLAY_KIND_SET = new Set(PLAY_KINDS);
const VALID_CUE_SET = new Set(VALID_CUES);
const isObject = (v) => Boolean(v) && typeof v === "object" && !Array.isArray(v);

function localWeekKey(date) {
    const copy = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const day = copy.getUTCDay() || 7;
    copy.setUTCDate(copy.getUTCDate() + 4 - day);
    const yearStart = new Date(Date.UTC(copy.getUTCFullYear(), 0, 1));
    const week = Math.ceil((((copy - yearStart) / 86_400_000) + 1) / 7);
    return `${copy.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

function cleanShortText(value, maxLen = 140) {
    if (typeof value !== "string") return null;
    const cleaned = value.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ").replace(/\s+/g, " ").trim();
    return cleaned ? cleaned.slice(0, maxLen) : null;
}

const bondLevels = { mug: 3, dumbbell: 7, cone: 12 };
export function keepsakesForBond(bond) {
    return Object.keys(bondLevels).filter(id => bond >= bondLevels[id]);
}

export function summarizePlayData(raw, date = new Date()) {
    const days = isObject(raw?.days) ? raw.days : {};
    const meta = isObject(raw?.play) ? raw.play : {};
    const todayKey = localDate(date);
    const weekKey = localWeekKey(date);
    const todayDay = isObject(days[todayKey]) ? days[todayKey] : {};
    const todayPlay = Number.isSafeInteger(todayDay.playTraining) && todayDay.playTraining >= 0
        ? Math.min(DAILY_PLAY_CAP, todayDay.playTraining)
        : 0;
    const bond = Number.isSafeInteger(meta.bond) && meta.bond >= 0 ? meta.bond : 0;
    const bestStreak = Number.isSafeInteger(meta.bestStreak) && meta.bestStreak >= 0 ? meta.bestStreak : 0;
    const totalDrills = Number.isSafeInteger(meta.totalDrills) && meta.totalDrills >= 0 ? meta.totalDrills : 0;
    const totalSpars = Number.isSafeInteger(meta.totalSpars) && meta.totalSpars >= 0 ? meta.totalSpars : 0;
    const unlockedCues = Array.isArray(meta.unlockedCues)
        ? [...new Set(["balanced", ...meta.unlockedCues.filter((c) => typeof c === "string" && VALID_CUE_SET.has(c))])]
        : ["balanced"];
    const scoutingNotes = Array.isArray(meta.scoutingNotes)
        ? meta.scoutingNotes.filter((n) => typeof n === "string" && n.trim()).slice(0, 12)
        : [];
    const draft = isObject(meta.draftCoaching) ? meta.draftCoaching : {};
    return {
        todayPlay,
        dailyPlayCap: DAILY_PLAY_CAP,
        bond,
        bondLevel: 1 + Math.floor(bond / 5),
        bestStreak,
        totalDrills,
        totalSpars,
        warmedUpThisWeek: meta.warmedUpWeekKey === weekKey,
        keepsakes: keepsakesForBond(bond),
        keepsakeDates: visibleDates(meta.keepsakeDates, bond, bondLevels),
        unlockedCues,
        scoutingNotes,
        draftCoaching: {
            variationId: typeof draft.variationId === "string" && draft.variationId.trim() ? draft.variationId.trim() : null,
            cueId: typeof draft.cueId === "string" && VALID_CUE_SET.has(draft.cueId) ? draft.cueId : null,
        },
    };
}

export function createPlayStore({ dir, now = () => Date.now() }) {
    const file = join(dir, "diary.json");
    const lockFile = `${file}.lock`;

    async function readRaw() {
        try {
            const text = await patiently(() => readFile(file, "utf8"));
            const parsed = JSON.parse(text.replace(/^\uFEFF/, ""));
            return isObject(parsed) ? parsed : {};
        } catch (err) {
            if (err?.code === "ENOENT") return {};
            throw err;
        }
    }

    async function readPlay() {
        const date = new Date(now());
        try {
            const raw = await readRaw();
            return summarizePlayData(raw, date);
        } catch {
            return summarizePlayData({}, date);
        }
    }

    async function recordPlay({ kind = "drill", score = 0, streak = 0, warmedUp = false, scoutingNote = null, unlockedCue = null } = {}) {
        const safeKind = PLAY_KIND_SET.has(kind) ? kind : "drill";
        const date = new Date(now());
        const dateKey = localDate(date);
        const weekKey = localWeekKey(date);

        return withLock(lockFile, async () => {
            const existing = await readRaw();
            const days = isObject(existing.days) ? { ...existing.days } : {};
            const rawDay = isObject(days[dateKey]) ? days[dateKey] : {};
            const prevPlay = Number.isSafeInteger(rawDay.playTraining) && rawDay.playTraining >= 0 ? rawDay.playTraining : 0;
            const prevSessions = Number.isSafeInteger(rawDay.playSessions) && rawDay.playSessions >= 0 ? rawDay.playSessions : 0;
            const awardsPoint = ["drill", "spar", "ball", "bag", "lift", "jam", "snack"].includes(safeKind) || prevPlay === 0;
            const nextPlay = awardsPoint ? Math.min(DAILY_PLAY_CAP, prevPlay + 1) : prevPlay;

            days[dateKey] = {
                ...rawDay,
                playTraining: nextPlay,
                playSessions: prevSessions + 1,
            };

            const prevMeta = isObject(existing.play) ? existing.play : {};
            const bondDelta = safeKind === "spar" ? 3 : safeKind === "drill" ? 2 : 1;
            const nextBond = (Number.isSafeInteger(prevMeta.bond) && prevMeta.bond >= 0 ? prevMeta.bond : 0) + bondDelta;
            const safeStreak = Number.isSafeInteger(streak) && streak >= 0 ? streak : 0;
            const bestStreak = Math.max(
                Number.isSafeInteger(prevMeta.bestStreak) && prevMeta.bestStreak >= 0 ? prevMeta.bestStreak : 0,
                safeStreak,
            );
            const totalDrills = (Number.isSafeInteger(prevMeta.totalDrills) && prevMeta.totalDrills >= 0 ? prevMeta.totalDrills : 0)
                + (safeKind === "drill" ? 1 : 0);
            const totalSpars = (Number.isSafeInteger(prevMeta.totalSpars) && prevMeta.totalSpars >= 0 ? prevMeta.totalSpars : 0)
                + (safeKind === "spar" ? 1 : 0);

            const notes = Array.isArray(prevMeta.scoutingNotes)
                ? prevMeta.scoutingNotes.filter((x) => typeof x === "string")
                : [];
            const cleanNote = cleanShortText(scoutingNote, 140);
            if (cleanNote && !notes.includes(cleanNote)) notes.unshift(cleanNote);

            const cues = new Set(
                Array.isArray(prevMeta.unlockedCues)
                    ? prevMeta.unlockedCues.filter((c) => typeof c === "string" && VALID_CUE_SET.has(c))
                    : ["balanced"],
            );
            cues.add("balanced");
            if (typeof unlockedCue === "string" && VALID_CUE_SET.has(unlockedCue)) cues.add(unlockedCue);
            if (totalDrills >= 1) cues.add("heavy-commit");
            if (totalDrills >= 2 || totalSpars >= 1) cues.add("open-aggressive");
            if (nextBond >= 6 || totalSpars >= 2) cues.add("edge-guard");

            const warmedUpWeekKey = (warmedUp || safeKind === "drill" || safeKind === "spar")
                ? weekKey
                : (typeof prevMeta.warmedUpWeekKey === "string" ? prevMeta.warmedUpWeekKey : null);

            const nextFile = {
                ...existing,
                version: existing.version ?? 1,
                firstDay: existing.firstDay ?? dateKey,
                days,
                updatedAt: date.toISOString(),
                play: {
                    ...prevMeta,
                    bond: nextBond,
                    keepsakeDates: unlockDates(prevMeta.keepsakeDates, nextBond - bondDelta, nextBond, dateKey, bondLevels),
                    bestStreak,
                    totalDrills,
                    totalSpars,
                    lastScore: Number.isFinite(score) ? Math.max(0, Math.round(score)) : 0,
                    warmedUpWeekKey,
                    scoutingNotes: notes.slice(0, 12),
                    unlockedCues: [...cues],
                    updatedAt: date.toISOString(),
                },
            };

            await writeFileAtomic(file, JSON.stringify(nextFile));
            return {
                playEarned: nextPlay - prevPlay,
                play: summarizePlayData(nextFile, date),
            };
        }, { waitMs: 2000 });
    }

    async function saveDraftCoaching({ variationId = null, cueId = null } = {}) {
        const date = new Date(now());
        return withLock(lockFile, async () => {
            const existing = await readRaw();
            const prevMeta = isObject(existing.play) ? existing.play : {};
            const prevDraft = isObject(prevMeta.draftCoaching) ? prevMeta.draftCoaching : {};
            const nextDraft = {
                ...prevDraft,
                ...(typeof variationId === "string" && variationId.trim() ? { variationId: variationId.trim().slice(0, 40) } : {}),
                ...(typeof cueId === "string" && VALID_CUE_SET.has(cueId) ? { cueId } : {}),
                updatedAt: date.toISOString(),
            };
            const nextFile = {
                ...existing,
                version: existing.version ?? 1,
                days: isObject(existing.days) ? existing.days : {},
                updatedAt: date.toISOString(),
                play: {
                    ...prevMeta,
                    draftCoaching: nextDraft,
                },
            };
            await writeFileAtomic(file, JSON.stringify(nextFile));
            return summarizePlayData(nextFile, date);
        }, { waitMs: 2000 });
    }

    return { readPlay, recordPlay, saveDraftCoaching };
}
