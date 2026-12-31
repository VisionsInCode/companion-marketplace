// Companion League client and local HTTP proxy for the GitHub Copilot Companion canvas.
// Talks to LEAGUE_API_ORIGIN (default https://companionleague.dev) only on explicit user action or
// best-effort appearance sync when a companion is already linked.
// Secrets (deviceToken, pollToken) stay strictly on the extension side and are never returned to page.html,
// SSE payloads, diagnostics, or Copilot prompt context.
import { createHash } from "node:crypto";
import { chmod, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { cleanDate, cleanText, MARK_KINDS, TIERS } from "./battle-marks.mjs";
import { patiently, withLock, writeFileAtomic } from "./file-lock.mjs";
import { AVATAR_LOOK_SETTING, WARDROBE_SETTING } from "./settings-store.mjs";
import { normalizeWardrobe, toCompactWardrobe } from "./avatar/wardrobe-style.mjs";

export const DEFAULT_LEAGUE_API_ORIGIN = "https://companionleague.dev";
export const LEAGUE_LINK_SCHEMA_VERSION = 1;
export const KNOWN_ANIMALS = Object.freeze([
    "dog", "cat", "owl", "rabbit", "lion", "bear", "tiger", "panda", "mouse", "octopus", "penguin",
]);
export const ILLUSTRATED_ANIMALS = new Set([
    "cat", "owl", "dog", "octopus", "bear", "rabbit", "tiger", "panda", "mouse", "lion", "penguin",
]);

const DEFAULT_ANIMAL = "dog";
const DEFAULT_TIMEOUT_MS = 10_000;
const MAX_ENTRANTS = 5000;
const MAX_MARKS_ENTRIES = 50;
const MAX_MARKS_FILE_BYTES = 64_000;
const LEAGUE_ID = /^[A-Za-z0-9_-]{1,128}$/;
const PORTRAIT_KEY = /^[a-z0-9][a-z0-9-]{0,63}$/;
const PACK_ID = /^[a-z0-9][a-z0-9_-]{0,127}$/;
const MOMENT = /^\d{1,2}:[0-5]\d$/;
const REPLAY_PATH = /^\/matches\/[A-Za-z0-9_-]{1,128}(?:\?t=\d{1,5})?$/;
const CHALLENGE_PATH = /^\/(?:challenges|invite)\/[A-Za-z0-9_-]{1,128}$/;
const MAX_CHALLENGES = 30;

const isObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);

// Validates an HTTP/HTTPS origin with no path, query, hash, or credentials.
// Empty/unset values fall back to DEFAULT_LEAGUE_API_ORIGIN; invalid non-empty values return null.
export function normalizeApiOrigin(raw) {
    if (raw === undefined || raw === null) return DEFAULT_LEAGUE_API_ORIGIN;
    const text = String(raw).trim();
    if (!text) return DEFAULT_LEAGUE_API_ORIGIN;
    if (/[?#\s]/.test(text)) return null;
    let parsed;
    try {
        parsed = new URL(text);
    } catch {
        return null;
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (parsed.username || parsed.password) return null;
    const afterScheme = text.slice(parsed.protocol.length + 2);
    const authority = afterScheme.split("/")[0];
    if (!authority || authority.includes("@")) return null;
    if (parsed.pathname !== "/" || afterScheme.includes("/")) return null;
    return parsed.origin;
}

export function isLeagueId(value) {
    return typeof value === "string" && LEAGUE_ID.test(value);
}

export function isLeagueEventId(value) {
    return isLeagueId(value) && value !== "current";
}

export function isPortraitKey(value) {
    return typeof value === "string" && PORTRAIT_KEY.test(value);
}

export function sanitizeAppearancePack(value) {
    if (!isObject(value)) return null;
    if (typeof value.packId !== "string" || !PACK_ID.test(value.packId)) return null;
    if (!Number.isSafeInteger(value.version) || value.version < 1) return null;
    return { packId: value.packId, version: value.version };
}

export function parseAvatarLooks(raw) {
    const out = {};
    if (typeof raw !== "string" || !raw.trim()) return out;
    const trimmed = raw.trim();
    if (trimmed === "illustrated" || trimmed === "classic") {
        out.cat = trimmed;
        return out;
    }
    for (const part of trimmed.split(",")) {
        const idx = part.indexOf(":");
        if (idx <= 0) continue;
        const animal = part.slice(0, idx).trim();
        const look = part.slice(idx + 1).trim();
        if (ILLUSTRATED_ANIMALS.has(animal) && (look === "classic" || look === "illustrated")) {
            out[animal] = look;
        }
    }
    return out;
}

export function wardrobeFromSettings(values = {}) {
    const raw = values?.[WARDROBE_SETTING];
    if (typeof raw === "string" && raw.trim()) {
        try {
            return normalizeWardrobe(JSON.parse(raw));
        } catch {
            return normalizeWardrobe(null);
        }
    }
    return normalizeWardrobe(raw);
}

export function companionAppearanceFromSettings(values = {}) {
    const rawAnimal = values["voice-spike-avatar-model"];
    const animal = KNOWN_ANIMALS.includes(rawAnimal) ? rawAnimal : DEFAULT_ANIMAL;
    const looks = parseAvatarLooks(values[AVATAR_LOOK_SETTING]);
    const look = ILLUSTRATED_ANIMALS.has(animal) && looks[animal] === "illustrated" ? "illustrated" : "classic";
    const cleanedName = cleanText(values["voice-spike-name"], 80);
    const fallbackName = animal[0].toUpperCase() + animal.slice(1);
    return {
        name: cleanedName || fallbackName,
        animal,
        look,
        portraitKey: animal,
        appearancePack: { packId: `${animal}-${look}`, version: 1 },
    };
}

export function resolveConfirmUrl(confirmPath, apiOrigin) {
    if (typeof confirmPath !== "string" || !confirmPath.startsWith("/")) return null;
    if (confirmPath.startsWith("//") || confirmPath.startsWith("/\\")) return null;
    if (/[\u0000-\u001f\u007f]/.test(confirmPath)) return null;
    try {
        const resolved = new URL(confirmPath, apiOrigin);
        if (resolved.origin !== apiOrigin) return null;
        return resolved.toString();
    } catch {
        return null;
    }
}

export function publicEventUrlFor(eventId, apiOrigin) {
    if (!apiOrigin || !isLeagueEventId(eventId)) return null;
    return new URL(`/events/${encodeURIComponent(eventId)}`, apiOrigin).toString();
}

export function publicProfileUrlFor(companionId, apiOrigin) {
    if (!apiOrigin || !isLeagueId(companionId)) return null;
    return new URL(`/companions/${encodeURIComponent(companionId)}`, apiOrigin).toString();
}

export function resolveReplayUrl(replayPath, apiOrigin) {
    if (!apiOrigin || typeof replayPath !== "string" || !REPLAY_PATH.test(replayPath)) return null;
    try {
        const resolved = new URL(replayPath, apiOrigin);
        if (resolved.origin !== apiOrigin) return null;
        if (`${resolved.pathname}${resolved.search}` !== replayPath || resolved.hash) return null;
        return resolved.toString();
    } catch {
        return null;
    }
}

export function leagueMarkId(rawId) {
    if (typeof rawId !== "string" || !rawId.trim()) return null;
    return `lg-${createHash("sha256").update(rawId).digest("hex").slice(0, 16)}`;
}

export function mapLeagueMark(raw, apiOrigin) {
    if (!isObject(raw)) return null;
    const id = leagueMarkId(raw.id);
    const kind = MARK_KINDS.includes(raw.kind) ? raw.kind : null;
    const tier = kind && kind !== "plaster" ? (TIERS.includes(raw.tier) ? raw.tier : null) : undefined;
    const event = cleanText(raw.event, 60);
    const date = cleanDate(raw.date);
    if (!id || !kind || tier === null || !event || !date) return null;

    const mark = { id, kind, event, date };
    if (tier) mark.tier = tier;
    const result = cleanText(raw.result, 40);
    if (result) mark.result = result;
    const score = cleanText(raw.score, 40);
    if (score) mark.score = score;
    if (typeof raw.moment === "string" && MOMENT.test(raw.moment)) mark.moment = raw.moment;
    const story = cleanText(raw.story, 160);
    if (story) mark.story = story;
    if (kind === "plaster") {
        const healsOn = cleanDate(raw.healsOn);
        if (healsOn) mark.healsOn = healsOn;
    }
    const replayUrl = resolveReplayUrl(raw.replayPath, apiOrigin);
    if (replayUrl) mark.replayUrl = replayUrl;
    return mark;
}

export function sanitizeLink(link) {
    if (!isObject(link)) return null;
    const origin = normalizeApiOrigin(link.apiOrigin);
    return {
        companionId: link.companionId,
        pluginLinkId: link.pluginLinkId ?? null,
        localCompanionId: link.localCompanionId,
        name: link.name,
        coachName: link.coachName ?? "",
        animal: link.animal ?? "",
        portraitKey: link.portraitKey ?? "",
        appearancePack: sanitizeAppearancePack(link.appearancePack),
        expiresAt: link.expiresAt ?? null,
        linkedAt: link.linkedAt ?? null,
        apiOrigin: link.apiOrigin,
        profileUrl: publicProfileUrlFor(link.companionId, origin),
    };
}

function sanitizePending(pending) {
    if (!isObject(pending)) return null;
    return {
        pairingId: pending.pairingId,
        confirmUrl: pending.confirmUrl,
        expiresAt: pending.expiresAt ?? null,
        name: pending.name ?? "",
    };
}

function sanitizeEntrant(raw) {
    if (!isObject(raw)) return null;
    if (!isLeagueId(raw.companionId)) return null;
    const name = cleanText(raw.name, 80);
    if (!name) return null;
    const coachName = cleanText(raw.coachName ?? "", 80);
    const portraitKey = isPortraitKey(raw.portraitKey) ? raw.portraitKey : "";
    const appearancePack = sanitizeAppearancePack(raw.appearancePack);
    const harnesses = Array.isArray(raw.harnesses)
        ? raw.harnesses.filter((h) => typeof h === "string" && ["antigravity", "codex", "copilot"].includes(h))
        : [];
    return {
        companionId: raw.companionId,
        name,
        coachName,
        portraitKey,
        harnesses,
        warmedUp: raw.warmedUp === true,
        matchForm: ["active", "match-fit", "peak-form"].includes(raw.matchForm) ? raw.matchForm : null,
        crewFriends: Array.isArray(raw.crewFriends) ? raw.crewFriends.filter((s) => KNOWN_ANIMALS.includes(s)).slice(0, 3) : [],
        ...(appearancePack ? { appearancePack } : {}),
    };
}

function sanitizeLineup(raw) {
    if (!isObject(raw)) return null;
    if (!isLeagueEventId(raw.eventId)) return null;
    const title = cleanText(raw.title, 120);
    const startsAt = cleanText(raw.startsAt, 64);
    const cutoffAt = cleanText(raw.cutoffAt, 64);
    if (!title || !startsAt || !cutoffAt || !Array.isArray(raw.entrants)) return null;
    const entrants = [];
    for (const item of raw.entrants.slice(0, MAX_ENTRANTS)) {
        const cleaned = sanitizeEntrant(item);
        if (cleaned) entrants.push(cleaned);
    }
    return { eventId: raw.eventId, title, startsAt, cutoffAt, entrants };
}

function sanitizeOwner(raw, eventId, companionId) {
    if (!isObject(raw) || !isLeagueEventId(raw.eventId)) return null;
    return {
        eventId: raw.eventId,
        coachDisplayName: cleanText(raw.coachDisplayName ?? "", 80),
        registered: raw.registered === true,
        companionId: isLeagueId(raw.companionId) ? raw.companionId : null,
        companionName: raw.companionName ? cleanText(raw.companionName, 80) : null,
        coachName: raw.coachName ? cleanText(raw.coachName, 80) : null,
        portraitKey: isPortraitKey(raw.portraitKey) ? raw.portraitKey : null,
        ...(raw.registered === true && raw.isEntered === true && raw.eventId === eventId && raw.companionId === companionId &&
            typeof raw.variationId === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(raw.variationId) ? { variationId: raw.variationId } : {}),
        isEntered: raw.isEntered === true,
        canEnter: raw.canEnter === true,
        cutoffPassed: raw.cutoffPassed === true,
    };
}

function parseStoredLink(raw) {
    if (!isObject(raw) || raw.schemaVersion !== LEAGUE_LINK_SCHEMA_VERSION) return null;
    const apiOrigin = normalizeApiOrigin(raw.apiOrigin);
    if (!apiOrigin) return null;
    if (raw.plugin !== "copilot") return null;
    if (typeof raw.localCompanionId !== "string" || !raw.localCompanionId.trim() || raw.localCompanionId.length > 128) return null;
    if (!isLeagueId(raw.companionId)) return null;
    if (typeof raw.deviceToken !== "string" || !raw.deviceToken.trim() || raw.deviceToken.length > 512) return null;
    const name = cleanText(raw.name, 80);
    if (!name) return null;
    const animal = KNOWN_ANIMALS.includes(raw.animal) ? raw.animal : "";
    const portraitKey = isPortraitKey(raw.portraitKey) ? raw.portraitKey : animal;
    return {
        schemaVersion: LEAGUE_LINK_SCHEMA_VERSION,
        apiOrigin,
        plugin: "copilot",
        localCompanionId: raw.localCompanionId.trim(),
        companionId: raw.companionId,
        pluginLinkId: isLeagueId(raw.pluginLinkId) ? raw.pluginLinkId : null,
        name,
        coachName: cleanText(raw.coachName ?? "", 80),
        animal,
        portraitKey,
        appearancePack: sanitizeAppearancePack(raw.appearancePack),
        deviceToken: raw.deviceToken.trim(),
        expiresAt: typeof raw.expiresAt === "string" ? cleanText(raw.expiresAt, 64) : null,
        linkedAt: typeof raw.linkedAt === "string" ? cleanText(raw.linkedAt, 64) : null,
    };
}

/**
 * @param {{
 *   dir: string,
 *   env?: Record<string, string | undefined>,
 *   apiOrigin?: string,
 *   fetchImpl?: typeof fetch,
 *   getLocalCompanionId: () => Promise<string | null>,
 *   readSettings: () => Promise<Record<string, string>>,
 *   onMarksUpdated?: () => Promise<void> | void,
 *   now?: () => Date,
 *   timeoutMs?: number,
 *   stats?: Record<string, any>,
 * }} options
 */
export function createLeague({
    dir,
    env = process.env,
    apiOrigin: explicitOrigin,
    fetchImpl = (...args) => globalThis.fetch(...args),
    getLocalCompanionId,
    readSettings,
    onMarksUpdated,
    now = () => new Date(),
    timeoutMs = DEFAULT_TIMEOUT_MS,
    stats = {},
}) {
    const rawOrigin = explicitOrigin !== undefined ? explicitOrigin : env.LEAGUE_API_ORIGIN;
    const apiOrigin = normalizeApiOrigin(rawOrigin);
    const configError = apiOrigin ? null : "LEAGUE_API_ORIGIN must be an HTTP or HTTPS origin with no path, query, hash, or credentials.";
    const linkFile = join(dir, "league-link.json");
    const lockFile = `${linkFile}.lock`;
    const marksFile = join(dir, "marks.json");
    const marksLockFile = `${marksFile}.lock`;
    const challengesFile = join(dir, "challenges.json");

    let pendingPairing = null;
    let pendingPersistLink = null;
    let pairingGeneration = 0;
    let pollInFlight = null;
    let marksSyncInFlight = null;
    let appearanceSyncActive = null;
    let appearanceSyncQueued = false;

    stats.apiOrigin = apiOrigin;
    stats.configError = configError;
    stats.requests ??= 0;
    stats.pairingStarts ??= 0;
    stats.pairingConfirmations ??= 0;
    stats.entries ??= 0;
    stats.appearanceSyncs ??= 0;
    stats.appearanceSyncErrors ??= 0;
    stats.marksSyncs ??= 0;
    stats.marksSyncErrors ??= 0;

    async function readStoredLink() {
        try {
            const text = await patiently(() => readFile(linkFile, "utf8"));
            return parseStoredLink(JSON.parse(text.replace(/^\uFEFF/, "")));
        } catch {
            return null;
        }
    }

    async function readMatchingLink() {
        if (!apiOrigin) return null;
        const [localCompanionId, stored] = await Promise.all([
            getLocalCompanionId().catch(() => null),
            readStoredLink(),
        ]);
        if (!localCompanionId || !stored) return null;
        if (stored.apiOrigin !== apiOrigin || stored.localCompanionId !== localCompanionId) return null;
        return stored;
    }

    async function writeLinkFile(stored) {
        await writeFileAtomic(linkFile, JSON.stringify(stored, null, 2), { mode: 0o600 });
        await chmod(linkFile, 0o600).catch(() => {});
    }

    async function apiRequest(path, { method = "GET", body, bearerToken } = {}) {
        if (!apiOrigin) {
            return { ok: false, networkError: true, status: 0, error: configError };
        }
        stats.requests++;
        const headers = { Accept: "application/json" };
        if (body !== undefined) headers["Content-Type"] = "application/json";
        if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        timer.unref?.();
        try {
            const response = await fetchImpl(`${apiOrigin}${path}`, {
                method,
                headers,
                body: body !== undefined ? JSON.stringify(body) : undefined,
                redirect: "error",
                signal: controller.signal,
            });
            let data = null;
            try {
                data = await response.json();
            } catch {
                data = null;
            }
            const apiError = isObject(data) && typeof data.error === "string" ? cleanText(data.error, 160) : null;
            return { ok: response.ok, status: response.status, data, error: apiError, networkError: false };
        } catch {
            return { ok: false, networkError: true, status: 0, data: null, error: "Companion League is temporarily unavailable." };
        } finally {
            clearTimeout(timer);
        }
    }

    async function getLineup({ eventId } = {}) {
        const link = await readMatchingLink();
        if (!apiOrigin) {
            return {
                status: "unavailable",
                error: configError,
                lineup: null,
                link: null,
                owner: null,
                ownerError: null,
                authRequired: false,
                pendingPairing: null,
                publicEventUrl: null,
                apiOrigin: null,
            };
        }

        const requestedEvent = eventId === undefined || eventId === null || eventId === "" || eventId === "current"
            ? "current"
            : isLeagueEventId(eventId) ? eventId : null;
        if (!requestedEvent) {
            return {
                status: "not-found",
                error: "Event not found.",
                lineup: null,
                link: sanitizeLink(link),
                owner: null,
                ownerError: null,
                authRequired: false,
                pendingPairing: sanitizePending(pendingPairing),
                publicEventUrl: null,
                apiOrigin,
            };
        }

        const lineupPath = requestedEvent === "current"
            ? "/api/v1/events/current/lineup"
            : `/api/v1/events/${encodeURIComponent(requestedEvent)}/lineup`;
        const res = await apiRequest(lineupPath);
        if (res.networkError || res.status === 503 || res.status >= 500) {
            return {
                status: "unavailable",
                error: "Companion League is temporarily unavailable.",
                lineup: null,
                link: sanitizeLink(link),
                owner: null,
                ownerError: null,
                authRequired: false,
                pendingPairing: sanitizePending(pendingPairing),
                publicEventUrl: null,
                apiOrigin,
            };
        }
        if (res.status === 404) {
            return {
                status: "not-found",
                error: null,
                lineup: null,
                link: sanitizeLink(link),
                owner: null,
                ownerError: null,
                authRequired: false,
                pendingPairing: sanitizePending(pendingPairing),
                publicEventUrl: null,
                apiOrigin,
            };
        }
        const lineup = res.status === 200 ? sanitizeLineup(res.data) : null;
        if (!lineup) {
            return {
                status: "unavailable",
                error: "Companion League returned an unexpected lineup response.",
                lineup: null,
                link: sanitizeLink(link),
                owner: null,
                ownerError: null,
                authRequired: false,
                pendingPairing: sanitizePending(pendingPairing),
                publicEventUrl: null,
                apiOrigin,
            };
        }

        let owner = null;
        let ownerError = null;
        let authRequired = false;
        if (link) {
            const ownerRes = await apiRequest(`/api/v1/owner/events/${encodeURIComponent(lineup.eventId)}`, {
                bearerToken: link.deviceToken,
            });
            if (ownerRes.status === 200) {
                owner = sanitizeOwner(ownerRes.data, lineup.eventId, link.companionId);
                if (!owner) ownerError = "Could not read your companion's event status.";
            } else if (ownerRes.status === 401 || ownerRes.status === 403) {
                authRequired = true;
                ownerError = "Your companion link expired or was revoked. Re-link to continue.";
            } else {
                ownerError = "Could not check your companion's entry status right now.";
            }
        }

        let settledMatch = null;
        const startMs = Date.parse(lineup.startsAt);
        if (Number.isFinite(startMs) && Date.now() >= startMs) {
            try {
                const matchRes = await apiRequest(`/api/v1/matches/${encodeURIComponent(lineup.eventId)}`);
                if (matchRes.status === 200 && matchRes.data && typeof matchRes.data === "object" && typeof matchRes.data.matchId === "string" && Array.isArray(matchRes.data.placements)) {
                    const matchId = matchRes.data.matchId;
                    settledMatch = {
                        matchId,
                        title: typeof matchRes.data.title === "string" && matchRes.data.title.trim() ? matchRes.data.title.trim().slice(0, 120) : lineup.title,
                        replayUrl: new URL(`/matches/${encodeURIComponent(matchId)}`, apiOrigin).toString(),
                        podium: [...matchRes.data.placements]
                            .sort((a, b) => Number(a.placement) - Number(b.placement))
                            .slice(0, 3)
                            .map((p) => ({
                                companionId: String(p.companionId ?? ""),
                                name: typeof p.name === "string" ? p.name.trim().slice(0, 80) : "",
                                placement: Number(p.placement),
                            })),
                        ownPlacement: link && !authRequired
                            ? (matchRes.data.placements.find((p) => p.companionId === link.companionId)?.placement ?? null)
                            : null,
                    };
                }
            } catch {
                // Settled match lookup is fail-soft.
            }
        }

        return {
            status: "ok",
            error: null,
            lineup,
            settledMatch,
            link: sanitizeLink(link),
            owner,
            ownerError,
            authRequired,
            pendingPairing: sanitizePending(pendingPairing),
            publicEventUrl: publicEventUrlFor(lineup.eventId, apiOrigin),
            siteOrigin: apiOrigin,
            apiOrigin,
        };
    }

    async function startPairing() {
        if (!apiOrigin) return { status: 503, body: { error: configError } };
        const gen = ++pairingGeneration;
        pendingPersistLink = null;
        const localCompanionId = await getLocalCompanionId().catch(() => null);
        if (!localCompanionId) {
            return { status: 500, body: { error: "Companion ID is unavailable." } };
        }
        const values = await readSettings().catch(() => ({}));
        const profile = companionAppearanceFromSettings(values);
        const res = await apiRequest("/api/v1/pairings", {
            method: "POST",
            body: {
                plugin: "copilot",
                localCompanionId,
                name: profile.name,
                animal: profile.animal,
                portraitKey: profile.portraitKey,
                appearancePack: profile.appearancePack,
            },
        });
        if (pairingGeneration !== gen) {
            return { status: 409, body: { error: "Registration was cancelled." } };
        }
        if (res.networkError || res.status === 503 || res.status >= 500) {
            return { status: 503, body: { error: "Companion League is temporarily unavailable." } };
        }
        if (res.status !== 201 || !isObject(res.data)) {
            return { status: res.status || 502, body: { error: res.error || "Could not start registration." } };
        }
        const { pairingId, confirmPath, pollToken, expiresAt } = res.data;
        const confirmUrl = resolveConfirmUrl(confirmPath, apiOrigin);
        if (!isLeagueId(pairingId) || !confirmUrl || typeof pollToken !== "string" || !pollToken.trim()) {
            return { status: 502, body: { error: "Companion League returned an invalid pairing response." } };
        }
        const cleanExpires = typeof expiresAt === "string" ? cleanText(expiresAt, 64) : null;
        pendingPairing = {
            generation: gen,
            pairingId,
            pollToken: pollToken.trim(),
            confirmUrl,
            expiresAt: cleanExpires,
            apiOrigin,
            localCompanionId,
            name: profile.name,
            animal: profile.animal,
            portraitKey: profile.portraitKey,
            appearancePack: profile.appearancePack,
        };
        stats.pairingStarts++;
        return {
            status: 201,
            body: {
                pairingId: pendingPairing.pairingId,
                confirmUrl: pendingPairing.confirmUrl,
                expiresAt: pendingPairing.expiresAt,
            },
        };
    }

    async function persistConfirmedLink(stored, pending, eventId) {
        let written = false;
        try {
            await withLock(lockFile, async () => {
                if (pairingGeneration !== pending.generation) return;
                await writeLinkFile(stored);
                if (pairingGeneration !== pending.generation) {
                    await patiently(() => rm(linkFile, { force: true })).catch(() => {});
                    return;
                }
                written = true;
            });
        } catch {
            return { status: 503, body: { pairingStatus: "unavailable", error: "Confirmed, but could not save companion link locally. Select Check now to retry.", pendingPairing: sanitizePending(pending) } };
        }
        if (!written) {
            return { status: 409, body: { pairingStatus: "cancelled", error: "Registration was cancelled." } };
        }
        if (pendingPairing === pending) pendingPairing = null;
        if (pendingPersistLink?.pending === pending) pendingPersistLink = null;
        stats.pairingConfirmations++;

        // Reconcile any Classic <-> Illustrated or animal change saved while browser pairing was in progress.
        const latestSettings = await readSettings().catch(() => null);
        if (latestSettings) {
            const latestProfile = companionAppearanceFromSettings(latestSettings);
            if (latestProfile.portraitKey !== stored.portraitKey
                || latestProfile.appearancePack?.packId !== stored.appearancePack?.packId) {
                void syncAppearance();
            }
        }

        const refreshed = await getLineup({ eventId });
        if (refreshed.link && !refreshed.authRequired && refreshed.status !== "unavailable") {
            await syncMarks().catch(() => {});
        }
        return {
            status: 200,
            body: {
                pairingStatus: "confirmed",
                ...refreshed,
            },
        };
    }

    async function executePollPairing({ pairingId, eventId }) {
        // Retry persisting a previously exchanged token if an earlier disk write failed transiently.
        if (pendingPersistLink) {
            const { stored, pending } = pendingPersistLink;
            if (!pairingId || pairingId === pending.pairingId) {
                return persistConfirmedLink(stored, pending, eventId);
            }
        }
        const pending = pendingPairing;
        if (!pending) {
            return { status: 404, body: { pairingStatus: "none", error: "No registration is in progress." } };
        }
        if (pairingId && pairingId !== pending.pairingId) {
            return { status: 404, body: { pairingStatus: "mismatch", error: "Registration session no longer matches." } };
        }
        const res = await apiRequest(`/api/v1/pairings/${encodeURIComponent(pending.pairingId)}/exchange`, {
            method: "POST",
            body: { pollToken: pending.pollToken },
        });
        if (pairingGeneration !== pending.generation) {
            return { status: 409, body: { pairingStatus: "cancelled", error: "Registration was cancelled." } };
        }
        if (res.networkError || res.status === 503 || res.status >= 500) {
            return { status: 503, body: { pairingStatus: "unavailable", error: "Companion League is temporarily unavailable.", pendingPairing: sanitizePending(pending) } };
        }
        if (res.status === 202) {
            return { status: 200, body: { pairingStatus: "pending", pendingPairing: sanitizePending(pending) } };
        }
        if (res.status === 409) {
            if (pendingPairing === pending) pendingPairing = null;
            return { status: 409, body: { pairingStatus: "already-exchanged", error: "This registration link was already completed or used. Refresh or register again if needed." } };
        }
        if (res.status === 410) {
            if (pendingPairing === pending) pendingPairing = null;
            return { status: 410, body: { pairingStatus: "expired", error: "This registration link expired. Choose Register to start a new one." } };
        }
        if (res.status !== 200 || !isObject(res.data) || res.data.status !== "confirmed") {
            if (res.status === 401 || res.status === 404) {
                if (pendingPairing === pending) pendingPairing = null;
            }
            return { status: res.status || 502, body: { pairingStatus: "error", error: res.error || "Could not complete registration." } };
        }

        const data = res.data;
        const deviceToken = typeof data.deviceToken === "string" ? data.deviceToken.trim() : "";
        if (!isLeagueId(data.companionId) || !deviceToken) {
            return { status: 502, body: { pairingStatus: "error", error: "Companion League returned an incomplete confirmation." } };
        }

        const stored = {
            schemaVersion: LEAGUE_LINK_SCHEMA_VERSION,
            apiOrigin: pending.apiOrigin,
            plugin: "copilot",
            localCompanionId: pending.localCompanionId,
            companionId: data.companionId,
            pluginLinkId: isLeagueId(data.pluginLinkId) ? data.pluginLinkId : null,
            name: cleanText(data.name, 80) || pending.name,
            coachName: cleanText(data.coachName ?? "", 80),
            animal: KNOWN_ANIMALS.includes(data.animal) ? data.animal : pending.animal,
            portraitKey: isPortraitKey(data.portraitKey) ? data.portraitKey : pending.portraitKey,
            appearancePack: sanitizeAppearancePack(data.appearancePack) ?? pending.appearancePack,
            deviceToken,
            expiresAt: typeof data.expiresAt === "string" ? cleanText(data.expiresAt, 64) : null,
            linkedAt: now().toISOString(),
        };

        pendingPersistLink = { stored, pending };
        return persistConfirmedLink(stored, pending, eventId);
    }

    function pollPairing({ pairingId, eventId } = {}) {
        if (pollInFlight) {
            if (pairingId && pollInFlight.pairingId && pairingId !== pollInFlight.pairingId) {
                return Promise.resolve({ status: 404, body: { pairingStatus: "mismatch", error: "Registration session no longer matches." } });
            }
            return pollInFlight.promise;
        }
        const activeId = pairingId ?? pendingPairing?.pairingId ?? pendingPersistLink?.pending?.pairingId ?? null;
        const promise = executePollPairing({ pairingId, eventId }).finally(() => {
            if (pollInFlight?.promise === promise) pollInFlight = null;
        });
        pollInFlight = { pairingId: activeId, promise };
        return promise;
    }

    function cancelPairing() {
        pairingGeneration++;
        pendingPairing = null;
        pendingPersistLink = null;
        return { status: 200, body: { cancelled: true } };
    }

    async function unlink() {
        pairingGeneration++;
        pendingPairing = null;
        pendingPersistLink = null;
        await withLock(lockFile, async () => {
            await patiently(() => rm(linkFile, { force: true }));
        });
        return { status: 200, body: { unlinked: true } };
    }

    async function enterEvent({ eventId } = {}) {
        if (!apiOrigin) return { status: 503, body: { error: configError } };
        const link = await readMatchingLink();
        if (!link) {
            return { status: 401, body: { error: "Companion is not linked to Companion League.", authRequired: true } };
        }

        let targetEventId = eventId;
        if (!targetEventId || targetEventId === "current") {
            const current = await getLineup();
            if (current.status !== "ok" || !current.lineup?.eventId) {
                return { status: current.status === "not-found" ? 404 : 503, body: { error: current.error || "No weekly Battle Royale is open right now." } };
            }
            targetEventId = current.lineup.eventId;
        }
        if (!isLeagueEventId(targetEventId)) {
            return { status: 400, body: { error: "Invalid event ID." } };
        }

        const res = await apiRequest(`/api/v1/events/${encodeURIComponent(targetEventId)}/entries/${encodeURIComponent(link.companionId)}`, {
            method: "PUT",
            bearerToken: link.deviceToken,
        });
        if (res.networkError || res.status === 503 || res.status >= 500) {
            return { status: 503, body: { error: "Companion League is temporarily unavailable." } };
        }
        if (res.status === 401 || res.status === 403) {
            const refreshed = await getLineup({ eventId: targetEventId });
            return {
                status: res.status,
                body: {
                    ...refreshed,
                    authRequired: true,
                    error: "Your companion link expired or was revoked. Re-link to continue.",
                },
            };
        }
        if (res.status === 409) {
            const refreshed = await getLineup({ eventId: targetEventId });
            return {
                status: 409,
                body: {
                    ...refreshed,
                    error: res.error || "Entry cutoff has passed.",
                },
            };
        }
        if (res.status === 404) {
            return { status: 404, body: { error: res.error || "Event not found." } };
        }
        if ((res.status !== 200 && res.status !== 201) || !isObject(res.data)) {
            return { status: res.status || 502, body: { error: res.error || "Could not enter this week's Royale." } };
        }

        stats.entries++;
        const entry = {
            eventId: isLeagueEventId(res.data.eventId) ? res.data.eventId : targetEventId,
            companionId: isLeagueId(res.data.companionId) ? res.data.companionId : link.companionId,
            status: cleanText(res.data.status ?? "confirmed", 32) || "confirmed",
            created: res.data.created === true,
        };
        const refreshed = await getLineup({ eventId: targetEventId });
        return {
            status: res.status,
            body: {
                ...refreshed,
                entry,
            },
        };
    }

    async function runAppearanceSyncOnce() {
        if (!apiOrigin) return { skipped: true };
        const link = await readMatchingLink();
        if (!link) return { skipped: true };
        const values = await readSettings().catch(() => ({}));
        const profile = companionAppearanceFromSettings(values);
        const res = await apiRequest(`/api/v1/companions/${encodeURIComponent(link.companionId)}/appearance`, {
            method: "PATCH",
            bearerToken: link.deviceToken,
            body: {
                portraitKey: profile.portraitKey,
                appearancePack: profile.appearancePack,
                ...(profile.name ? { name: profile.name } : {}),
            },
        });
        if (res.status !== 200 || !isObject(res.data)) {
            stats.appearanceSyncErrors++;
            return { synced: false, status: res.status };
        }
        const nextPortrait = isPortraitKey(res.data.portraitKey) ? res.data.portraitKey : profile.portraitKey;
        const nextPack = sanitizeAppearancePack(res.data.appearancePack) ?? profile.appearancePack;
        const nextName = cleanText(res.data.name ?? profile.name ?? "", 80) || link.name;
        try {
            await withLock(lockFile, async () => {
                const latest = await readStoredLink();
                if (!latest || latest.companionId !== link.companionId || latest.pluginLinkId !== link.pluginLinkId) return;
                const updated = {
                    ...latest,
                    name: nextName,
                    animal: profile.animal,
                    portraitKey: nextPortrait,
                    appearancePack: nextPack,
                };
                await writeLinkFile(updated);
            });
        } catch {
            // Best-effort local cache update; remote profile is already updated.
        }
        stats.appearanceSyncs++;
        return { synced: true, name: nextName, portraitKey: nextPortrait, appearancePack: nextPack };
    }

    // Coalesced best-effort appearance sync: never throws, never blocks local settings saves.
    function syncAppearance() {
        if (appearanceSyncActive) {
            appearanceSyncQueued = true;
            return appearanceSyncActive;
        }
        const run = (async () => {
            let last = { skipped: true };
            do {
                appearanceSyncQueued = false;
                try {
                    last = await runAppearanceSyncOnce();
                } catch {
                    stats.appearanceSyncErrors++;
                    last = { synced: false };
                }
            } while (appearanceSyncQueued);
            return last;
        })().finally(() => {
            if (appearanceSyncActive === run) appearanceSyncActive = null;
        });
        appearanceSyncActive = run;
        return run;
    }

    let settingsSyncActive = null;
    let settingsSyncQueued = false;

    function sanitizeRemoteSettings(raw, expectedId) {
        if (!isObject(raw) || raw.companionId !== expectedId) return null;
        const name = cleanText(raw.name ?? "", 80);
        if (!name || !KNOWN_ANIMALS.includes(raw.animal) || !isPortraitKey(raw.portraitKey)) return null;
        return {
            companionId: raw.companionId,
            name,
            animal: raw.animal,
            portraitKey: raw.portraitKey,
            openToChallenges: raw.openToChallenges === true,
            look: raw.look === "classic" ? "classic" : "illustrated",
            view: raw.view === "head" ? "head" : "upper",
            season: typeof raw.season === "string" ? raw.season : "auto",
            showMarks: raw.showMarks !== false,
            wardrobe: normalizeWardrobe(raw.wardrobe),
            harnesses: Array.isArray(raw.harnesses) ? raw.harnesses.filter((h) => typeof h === "string" && ["antigravity", "codex", "copilot"].includes(h)) : [],
            updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : null,
        };
    }

    async function getSettings() {
        if (!apiOrigin) return null;
        const link = await readMatchingLink();
        if (!link) return null;
        try {
            const res = await apiRequest(`/api/v1/companions/${encodeURIComponent(link.companionId)}/settings`, {
                bearerToken: link.deviceToken,
            });
            if (res.status === 200 && isObject(res.data)) {
                const sanitized = sanitizeRemoteSettings(res.data, link.companionId);
                if (sanitized && (sanitized.name !== link.name || sanitized.portraitKey !== link.portraitKey)) {
                    try {
                        await writeLinkFile({ ...link, name: sanitized.name, portraitKey: sanitized.portraitKey });
                    } catch {
                        // Best-effort refresh of cached display name.
                    }
                }
                return sanitized;
            }
            return null;
        } catch {
            return null;
        }
    }

    async function runSettingsSyncOnce() {
        if (!apiOrigin) return { skipped: true };
        const link = await readMatchingLink();
        if (!link) return { skipped: true, reason: "not-linked" };
        const values = await readSettings().catch(() => ({}));
        const profile = companionAppearanceFromSettings(values);
        const wardrobe = wardrobeFromSettings(values);
        const res = await apiRequest(`/api/v1/companions/${encodeURIComponent(link.companionId)}/settings`, {
            method: "PATCH",
            bearerToken: link.deviceToken,
            body: {
                ...(profile.name ? { name: profile.name } : {}),
                animal: profile.animal,
                portraitKey: profile.portraitKey,
                appearancePack: profile.appearancePack,
                look: profile.look,
                view: values["voice-spike-avatar-view"] === "upper" ? "upper" : "head",
                season: typeof values["voice-spike-holiday"] === "string" && values["voice-spike-holiday"] ? values["voice-spike-holiday"] : "auto",
                showMarks: values["voice-spike-marks"] !== "off",
                wardrobe,
            },
        });
        if (res.status !== 200 || !isObject(res.data)) {
            return { synced: false, status: res.status };
        }
        return { synced: true, remoteSettings: sanitizeRemoteSettings(res.data, link.companionId) };
    }

    function syncSettings() {
        if (settingsSyncActive) {
            settingsSyncQueued = true;
            return settingsSyncActive;
        }
        const run = (async () => {
            let last = { skipped: true };
            do {
                settingsSyncQueued = false;
                try {
                    last = await runSettingsSyncOnce();
                } catch {
                    last = { synced: false };
                }
            } while (settingsSyncQueued);
            return last;
        })().finally(() => {
            if (settingsSyncActive === run) settingsSyncActive = null;
        });
        settingsSyncActive = run;
        return run;
    }

    async function executeSyncMarks() {
        if (!apiOrigin) return { status: 503, body: { synced: false, error: configError } };
        const link = await readMatchingLink();
        if (!link) {
            return { status: 401, body: { synced: false, error: "Companion is not linked to Companion League.", authRequired: true } };
        }
        const res = await apiRequest(`/api/v1/companions/${encodeURIComponent(link.companionId)}/marks`);
        if (res.networkError || res.status === 503 || res.status >= 500) {
            stats.marksSyncErrors++;
            return { status: 503, body: { synced: false, error: "Companion League is temporarily unavailable." } };
        }
        if (res.status === 404) {
            stats.marksSyncErrors++;
            return { status: 404, body: { synced: false, error: res.error || "Companion profile was not found in Companion League." } };
        }
        if (res.status !== 200 || !isObject(res.data) || !Array.isArray(res.data.marks)) {
            stats.marksSyncErrors++;
            return { status: res.status || 502, body: { synced: false, error: res.error || "Companion League returned an unexpected marks response." } };
        }

        const seenIds = new Set();
        const syncedMarks = [];
        for (const item of res.data.marks) {
            const mapped = mapLeagueMark(item, apiOrigin);
            if (!mapped || seenIds.has(mapped.id)) continue;
            seenIds.add(mapped.id);
            syncedMarks.push(mapped);
        }
        syncedMarks.sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? 1 : -1));

        let mergeOutcome;
        try {
            mergeOutcome = await withLock(marksLockFile, async () => {
                const latestLink = await readMatchingLink();
                if (!latestLink || latestLink.companionId !== link.companionId) {
                    return { errorStatus: 409, error: "Companion was unlinked." };
                }
                const localCompanionId = latestLink.localCompanionId;
                let existing = null;
                let existingText = null;
                try {
                    existingText = await patiently(() => readFile(marksFile, "utf8"));
                    try {
                        existing = JSON.parse(existingText.replace(/^\uFEFF/, ""));
                    } catch {
                        return { errorStatus: 409, error: "Could not update marks.json because the existing file is not valid JSON." };
                    }
                    if (!isObject(existing) || !Array.isArray(existing.marks)) {
                        return { errorStatus: 409, error: "Could not update marks.json because the existing file has an invalid format." };
                    }
                    if (existing.companionId !== undefined && existing.companionId !== localCompanionId) {
                        return { errorStatus: 409, error: "marks.json belongs to another companion." };
                    }
                } catch (e) {
                    if (e.code !== "ENOENT") {
                        return { errorStatus: 500, error: "Could not read existing marks.json." };
                    }
                }

                const localMarks = existing
                    ? existing.marks.filter((m) => !(isObject(m) && typeof m.id === "string" && m.id.startsWith("lg-")))
                    : [];
                if (!existing && syncedMarks.length === 0) {
                    return { written: false, keptCount: 0 };
                }

                const room = Math.max(0, MAX_MARKS_ENTRIES - localMarks.length);
                let leagueSlice = syncedMarks.slice(0, room);
                let nextText = JSON.stringify({ companionId: localCompanionId, marks: [...localMarks, ...leagueSlice] }, null, 2);
                while (Buffer.byteLength(nextText, "utf8") > MAX_MARKS_FILE_BYTES && leagueSlice.length > 0) {
                    leagueSlice = leagueSlice.slice(0, -1);
                    nextText = JSON.stringify({ companionId: localCompanionId, marks: [...localMarks, ...leagueSlice] }, null, 2);
                }
                if (Buffer.byteLength(nextText, "utf8") > MAX_MARKS_FILE_BYTES) {
                    return { errorStatus: 409, error: "marks.json exceeds the maximum file size." };
                }
                if (nextText !== existingText) {
                    await writeFileAtomic(marksFile, nextText);
                    return { written: true, keptCount: leagueSlice.length };
                }
                return { written: false, keptCount: leagueSlice.length };
            });
        } catch {
            stats.marksSyncErrors++;
            return { status: 503, body: { synced: false, error: "Could not save synced marks locally. Try again in a moment." } };
        }

        if (mergeOutcome.errorStatus) {
            stats.marksSyncErrors++;
            return { status: mergeOutcome.errorStatus, body: { synced: false, error: mergeOutcome.error } };
        }

        stats.marksSyncs++;
        if (typeof onMarksUpdated === "function") {
            await Promise.resolve(onMarksUpdated()).catch(() => {});
        }
        return {
            status: 200,
            body: {
                synced: true,
                count: mergeOutcome.keptCount,
                marks: syncedMarks.slice(0, mergeOutcome.keptCount),
            },
        };
    }

    function syncMarks() {
        if (marksSyncInFlight) return marksSyncInFlight;
        const promise = executeSyncMarks().finally(() => {
            if (marksSyncInFlight === promise) marksSyncInFlight = null;
        });
        marksSyncInFlight = promise;
        return promise;
    }

    function resolveChallengeUrl(rawPath) {
        if (!apiOrigin || typeof rawPath !== "string") return null;
        try {
            const url = new URL(rawPath, apiOrigin);
            if (url.origin !== apiOrigin || url.username || url.password || url.search || url.hash) return null;
            if (!CHALLENGE_PATH.test(url.pathname)) return null;
            return url.toString();
        } catch {
            return null;
        }
    }

    function sanitizeChallenge(raw) {
        if (!isObject(raw)) return null;
        const challengeId = isLeagueId(raw.challengeId) ? raw.challengeId : (isLeagueId(raw.id) ? raw.id : null);
        if (!challengeId) return null;
        const challengerName = cleanText(raw.challengerName ?? raw.fromCompanion ?? "", 80);
        if (!challengerName) return null;
        const isFriendInvite = raw.isFriendInvite === true;
        const challengeUrl = resolveChallengeUrl(raw.challengePath ?? raw.url ?? (isFriendInvite ? `/invite/${challengeId}` : `/challenges/${challengeId}`));
        if (!challengeUrl) return null;
        const challengerAnimal = KNOWN_ANIMALS.includes(raw.challengerAnimal)
            ? raw.challengerAnimal
            : (KNOWN_ANIMALS.includes(raw.animal) ? raw.animal : "cat");
        const targetAnimal = KNOWN_ANIMALS.includes(raw.targetAnimal) ? raw.targetAnimal : "cat";
        const status = ["pending", "accepted", "declined", "expired"].includes(raw.status) ? raw.status : "pending";
        return {
            challengeId,
            challengerCompanionId: isLeagueId(raw.challengerCompanionId) ? raw.challengerCompanionId : null,
            challengerName,
            challengerCoachName: cleanText(raw.challengerCoachName ?? raw.fromCoach ?? "", 80),
            challengerAnimal,
            challengerPortraitKey: isPortraitKey(raw.challengerPortraitKey) ? raw.challengerPortraitKey : challengerAnimal,
            targetCompanionId: isLeagueId(raw.targetCompanionId) ? raw.targetCompanionId : null,
            targetName: cleanText(raw.targetName ?? raw.toCompanion ?? "Your companion", 80) || "Your companion",
            targetCoachName: cleanText(raw.targetCoachName ?? "", 80),
            targetAnimal,
            targetPortraitKey: isPortraitKey(raw.targetPortraitKey) ? raw.targetPortraitKey : targetAnimal,
            arenaName: cleanText(raw.arenaName ?? raw.arena ?? "League Ring", 40) || "League Ring",
            status,
            createdAt: typeof raw.createdAt === "string" ? cleanText(raw.createdAt, 64) : "",
            expiresAt: typeof raw.expiresAt === "string" ? cleanText(raw.expiresAt, 64) : "",
            challengeUrl,
            matchUrl: raw.matchPath ? resolveReplayUrl(raw.matchPath, apiOrigin) : null,
            matchPath: typeof raw.matchPath === "string" && REPLAY_PATH.test(raw.matchPath) ? raw.matchPath : null,
            winnerCompanionId: isLeagueId(raw.winnerCompanionId) ? raw.winnerCompanionId : null,
            winnerName: raw.winnerName ? cleanText(raw.winnerName, 80) : null,
            canAccept: raw.canAccept === true,
            canDecline: raw.canDecline !== false && status === "pending",
            isSeededTarget: raw.isSeededTarget === true,
            isFriendInvite,
            targetGithubLogin: typeof raw.targetGithubLogin === "string" ? (cleanText(raw.targetGithubLogin, 60) || null) : null,
        };
    }

    function sanitizeHarnesses(raw) {
        return Array.isArray(raw)
            ? raw.filter((h) => typeof h === "string" && ["antigravity", "codex", "copilot"].includes(h))
            : [];
    }

    function sanitizeRivalRecord(raw) {
        if (!isObject(raw)) return null;
        const wins = Number.isInteger(raw.wins) && raw.wins >= 0 ? raw.wins : 0;
        const losses = Number.isInteger(raw.losses) && raw.losses >= 0 ? raw.losses : 0;
        const totalMatches = Number.isInteger(raw.totalMatches) && raw.totalMatches >= 0 ? raw.totalMatches : wins + losses;
        return {
            wins,
            losses,
            totalMatches,
            lastPlayedAt: typeof raw.lastPlayedAt === "string" ? cleanText(raw.lastPlayedAt, 64) : null,
            lastResult: raw.lastResult === "win" || raw.lastResult === "loss" ? raw.lastResult : null,
            lastMatchPath: typeof raw.lastMatchPath === "string" && REPLAY_PATH.test(raw.lastMatchPath) ? raw.lastMatchPath : null,
        };
    }

    function sanitizePendingSummary(raw) {
        if (!isObject(raw) || !isLeagueId(raw.challengeId)) return null;
        const challengeUrl = resolveChallengeUrl(raw.challengePath ?? `/challenges/${raw.challengeId}`);
        if (!challengeUrl) return null;
        return {
            challengeId: raw.challengeId,
            direction: raw.direction === "incoming" ? "incoming" : "outgoing",
            challengeUrl,
            expiresAt: typeof raw.expiresAt === "string" ? cleanText(raw.expiresAt, 64) : "",
        };
    }

    function sanitizeRivalry(raw) {
        if (!isObject(raw) || !isLeagueId(raw.rivalCompanionId)) return null;
        const rivalName = cleanText(raw.rivalName ?? "", 80);
        if (!rivalName) return null;
        const rivalAnimal = KNOWN_ANIMALS.includes(raw.rivalAnimal) ? raw.rivalAnimal : "cat";
        const wins = Number.isInteger(raw.wins) && raw.wins >= 0 ? raw.wins : 0;
        const losses = Number.isInteger(raw.losses) && raw.losses >= 0 ? raw.losses : 0;
        const totalMatches = Number.isInteger(raw.totalMatches) && raw.totalMatches >= 0 ? raw.totalMatches : wins + losses;
        return {
            rivalCompanionId: raw.rivalCompanionId,
            rivalName,
            rivalCoachName: cleanText(raw.rivalCoachName ?? "", 80),
            rivalAnimal,
            rivalPortraitKey: isPortraitKey(raw.rivalPortraitKey) ? raw.rivalPortraitKey : rivalAnimal,
            rivalHarnesses: sanitizeHarnesses(raw.rivalHarnesses),
            rivalOpenToChallenges: raw.rivalOpenToChallenges === true,
            isSeeded: raw.isSeeded === true,
            wins,
            losses,
            totalMatches,
            lastPlayedAt: typeof raw.lastPlayedAt === "string" ? cleanText(raw.lastPlayedAt, 64) : null,
            lastResult: raw.lastResult === "win" || raw.lastResult === "loss" ? raw.lastResult : null,
            lastMatchPath: typeof raw.lastMatchPath === "string" && REPLAY_PATH.test(raw.lastMatchPath) ? raw.lastMatchPath : null,
            pendingChallenge: sanitizePendingSummary(raw.pendingChallenge),
        };
    }

    async function readLocalChallenges() {
        try {
            const text = await patiently(() => readFile(challengesFile, "utf8"));
            if (Buffer.byteLength(text, "utf8") > 64_000) return [];
            const parsed = JSON.parse(text.replace(/^\uFEFF/, ""));
            if (!isObject(parsed)) return [];
            const items = Array.isArray(parsed.incoming) ? parsed.incoming
                : (Array.isArray(parsed.challenges) ? parsed.challenges : []);
            const nowMs = now().valueOf();
            const out = [];
            for (const item of items.slice(0, MAX_CHALLENGES)) {
                const clean = sanitizeChallenge(item);
                if (!clean || clean.status !== "pending") continue;
                if (clean.expiresAt && Number.isFinite(Date.parse(clean.expiresAt)) && Date.parse(clean.expiresAt) <= nowMs) continue;
                out.push({ ...clean, localOnly: true });
            }
            return out;
        } catch {
            return [];
        }
    }

    async function listRivals(excludeId = null, bearerToken = null) {
        if (!apiOrigin) return [];
        const res = await apiRequest("/api/v1/companions?openToChallenges=true", bearerToken ? { bearerToken } : {});
        if (!res.ok || !isObject(res.data) || !Array.isArray(res.data.companions)) return [];
        return res.data.companions
            .filter((c) => isObject(c) && isLeagueId(c.companionId) && c.companionId !== excludeId)
            .slice(0, 100)
            .map((c) => ({
                companionId: c.companionId,
                name: cleanText(c.name ?? "", 80),
                coachName: cleanText(c.coachName ?? "", 80),
                animal: KNOWN_ANIMALS.includes(c.animal) ? c.animal : "cat",
                portraitKey: isPortraitKey(c.portraitKey) ? c.portraitKey : "cat",
                harnesses: sanitizeHarnesses(c.harnesses),
                openToChallenges: c.openToChallenges !== false,
                isSeeded: c.isSeeded === true,
                headToHead: sanitizeRivalRecord(c.headToHead),
                pendingChallenge: sanitizePendingSummary(c.pendingChallenge),
            }))
            .filter((c) => Boolean(c.name));
    }

    async function setOpenToChallenges({ openToChallenges } = {}) {
        if (!apiOrigin) return { status: 503, body: { status: "offline", error: configError } };
        const link = await readMatchingLink();
        if (!link) return { status: 401, body: { status: "not-linked", error: "Register your companion first." } };
        const res = await apiRequest(`/api/v1/companions/${encodeURIComponent(link.companionId)}/challenge-settings`, {
            method: "PATCH",
            bearerToken: link.deviceToken,
            body: { openToChallenges: Boolean(openToChallenges) },
        });
        if (res.ok && isObject(res.data)) {
            return { status: 200, body: { status: "ok", openToChallenges: res.data.openToChallenges === true } };
        }
        if (res.status === 401 || res.status === 403) {
            return { status: res.status, body: { status: "unauthorized", error: "Re-link your companion to update availability." } };
        }
        if (res.networkError) {
            return { status: 503, body: { status: "offline", error: "Companion League is unreachable." } };
        }
        return { status: res.status || 502, body: { status: "unavailable", error: res.error ?? "Could not update availability." } };
    }

    async function listChallenges({ includeRivals = false } = {}) {
        const localIncoming = await readLocalChallenges();
        const challengesUrl = apiOrigin ? new URL("/challenges", apiOrigin).toString() : null;
        if (!apiOrigin) {
            return {
                status: 200,
                body: {
                    status: localIncoming.length ? "local" : "unavailable",
                    linked: false,
                    companionId: null,
                    openToChallenges: false,
                    maxPendingOutgoing: 3,
                    activePendingOutgoing: 0,
                    incoming: localIncoming,
                    outgoing: [],
                    recent: [],
                    rivalries: [],
                    rivals: [],
                    challengesUrl,
                },
            };
        }
        const link = await readMatchingLink();
        if (!link) {
            return {
                status: 200,
                body: {
                    status: localIncoming.length ? "local" : "not-linked",
                    linked: false,
                    companionId: null,
                    openToChallenges: false,
                    maxPendingOutgoing: 3,
                    activePendingOutgoing: 0,
                    incoming: localIncoming,
                    outgoing: [],
                    recent: [],
                    rivalries: [],
                    rivals: [],
                    challengesUrl,
                },
            };
        }
        const [res, rivals] = await Promise.all([
            apiRequest("/api/v1/challenges", { bearerToken: link.deviceToken }),
            includeRivals ? listRivals(link.companionId, link.deviceToken) : Promise.resolve([]),
        ]);
        if (res.status === 401 || res.status === 403) {
            return {
                status: 200,
                body: {
                    status: "unauthorized",
                    linked: true,
                    authExpired: true,
                    companionId: link.companionId,
                    openToChallenges: false,
                    maxPendingOutgoing: 3,
                    activePendingOutgoing: 0,
                    incoming: localIncoming,
                    outgoing: [],
                    recent: [],
                    rivalries: [],
                    rivals,
                    challengesUrl,
                },
            };
        }
        if (!res.ok || !isObject(res.data)) {
            return {
                status: 200,
                body: {
                    status: localIncoming.length ? "local" : "offline",
                    linked: true,
                    companionId: link.companionId,
                    openToChallenges: false,
                    maxPendingOutgoing: 3,
                    activePendingOutgoing: 0,
                    incoming: localIncoming,
                    outgoing: [],
                    recent: [],
                    rivalries: [],
                    rivals,
                    challengesUrl,
                },
            };
        }
        const apiIncoming = (Array.isArray(res.data.incoming) ? res.data.incoming : [])
            .map(sanitizeChallenge)
            .filter(Boolean);
        const seen = new Set(apiIncoming.map((c) => c.challengeId));
        const mergedIncoming = [...apiIncoming, ...localIncoming.filter((c) => !seen.has(c.challengeId))].slice(0, MAX_CHALLENGES);
        const outgoing = (Array.isArray(res.data.outgoing) ? res.data.outgoing : [])
            .map(sanitizeChallenge)
            .filter(Boolean)
            .slice(0, MAX_CHALLENGES);
        const recent = (Array.isArray(res.data.recent) ? res.data.recent : [])
            .map(sanitizeChallenge)
            .filter(Boolean)
            .slice(0, 12);
        const rivalries = (Array.isArray(res.data.rivalries) ? res.data.rivalries : [])
            .map(sanitizeRivalry)
            .filter(Boolean)
            .slice(0, 50);
        return {
            status: 200,
            body: {
                status: "ok",
                linked: true,
                companionId: isLeagueId(res.data.companionId) ? res.data.companionId : link.companionId,
                openToChallenges: res.data.openToChallenges === true,
                maxPendingOutgoing: Number.isInteger(res.data.maxPendingOutgoing) ? res.data.maxPendingOutgoing : 3,
                activePendingOutgoing: Number.isInteger(res.data.activePendingOutgoing) ? res.data.activePendingOutgoing : outgoing.length,
                incoming: mergedIncoming,
                outgoing,
                recent,
                rivalries,
                rivals,
                challengesUrl,
            },
        };
    }

    async function createChallenge({ targetCompanionId } = {}) {
        if (!apiOrigin) return { status: 503, body: { status: "offline", error: configError } };
        const link = await readMatchingLink();
        if (!link) return { status: 401, body: { status: "not-linked", error: "Register your companion first." } };
        if (!isLeagueId(targetCompanionId)) return { status: 400, body: { status: "invalid", error: "Choose a valid rival companion." } };
        if (targetCompanionId === link.companionId) return { status: 400, body: { status: "invalid", error: "Your companion cannot challenge itself." } };
        const res = await apiRequest("/api/v1/challenges", {
            method: "POST",
            bearerToken: link.deviceToken,
            body: { targetCompanionId },
        });
        if (res.status === 201 && isObject(res.data)) {
            return { status: 201, body: { status: "created", challenge: sanitizeChallenge(res.data) } };
        }
        if (res.status === 401 || res.status === 403) {
            return { status: res.status, body: { status: "unauthorized", error: "Re-link your companion to send challenges." } };
        }
        if (res.status === 409) {
            return { status: 409, body: { status: "conflict", error: res.error ?? "Challenge already pending or limit reached." } };
        }
        if (res.networkError) {
            return { status: 503, body: { status: "offline", error: "Companion League is unreachable." } };
        }
        return { status: res.status || 502, body: { status: "unavailable", error: res.error ?? "Could not send challenge." } };
    }

    async function declineChallenge({ challengeId } = {}) {
        if (!apiOrigin) return { status: 503, body: { status: "offline", error: configError } };
        const link = await readMatchingLink();
        if (!link) return { status: 401, body: { status: "not-linked", error: "Companion is not linked." } };
        if (!isLeagueId(challengeId)) return { status: 400, body: { status: "invalid", error: "Invalid challenge ID." } };
        const res = await apiRequest(`/api/v1/challenges/${encodeURIComponent(challengeId)}/decline`, {
            method: "POST",
            bearerToken: link.deviceToken,
        });
        if (res.ok && isObject(res.data)) {
            return { status: 200, body: { status: "declined", challenge: sanitizeChallenge(res.data) } };
        }
        if (res.status === 401 || res.status === 403) {
            return { status: res.status, body: { status: "unauthorized", error: "Re-link your companion first." } };
        }
        if (res.status === 409) {
            return { status: 409, body: { status: "conflict", error: res.error ?? "Challenge is already closed." } };
        }
        if (res.networkError) {
            return { status: 503, body: { status: "offline", error: "Companion League is unreachable." } };
        }
        return { status: res.status || 502, body: { status: "unavailable", error: res.error ?? "Could not update challenge." } };
    }

    function getOpenTarget({ kind, eventId, challengeId, matchPath } = {}) {
        if (kind === "confirm") {
            return pendingPairing?.confirmUrl ?? null;
        }
        if (kind === "event") {
            return publicEventUrlFor(eventId, apiOrigin);
        }
        if (kind === "invite" && isLeagueId(challengeId) && apiOrigin) {
            return new URL(`/invite/${encodeURIComponent(challengeId)}`, apiOrigin).toString();
        }
        if (kind === "challenge" && isLeagueId(challengeId) && apiOrigin) {
            const path = challengeId.startsWith("inv_") ? `/invite/${encodeURIComponent(challengeId)}` : `/challenges/${encodeURIComponent(challengeId)}`;
            return new URL(path, apiOrigin).toString();
        }
        if (kind === "challenges" && apiOrigin) {
            return new URL("/challenges", apiOrigin).toString();
        }
        if (kind === "match" && typeof matchPath === "string" && apiOrigin) {
            return resolveReplayUrl(matchPath, apiOrigin);
        }
        return null;
    }

    async function diagnostics() {
        const link = await readMatchingLink();
        return {
            apiOrigin,
            configError,
            linked: Boolean(link),
            pendingPairing: Boolean(pendingPairing),
            requests: stats.requests,
            pairingStarts: stats.pairingStarts,
            pairingConfirmations: stats.pairingConfirmations,
            entries: stats.entries,
            appearanceSyncs: stats.appearanceSyncs,
            appearanceSyncErrors: stats.appearanceSyncErrors,
            marksSyncs: stats.marksSyncs,
            marksSyncErrors: stats.marksSyncErrors,
        };
    }

    async function equipCoaching({ eventId = "current", variationId, cueId, warmedUp, matchForm, crewFriends } = {}) {
        if (configError || !apiOrigin) {
            return { status: 503, body: { status: "offline", error: configError ?? "League API origin unavailable." } };
        }
        const link = await readMatchingLink();
        if (!link) return { status: 200, body: { status: "not-linked" } };
        const safeEventId = isLeagueId(eventId) ? eventId : "current";
        const payload = {};
        if (typeof variationId === "string" && variationId.trim()) payload.variationId = variationId.trim().slice(0, 64);
        if (typeof cueId === "string" && cueId.trim()) payload.cueId = cueId.trim().slice(0, 64);
        if (warmedUp === true) payload.warmedUp = true;
        if (["none", "active", "match-fit", "peak-form"].includes(matchForm)) payload.matchForm = matchForm;
        if (Array.isArray(crewFriends)) {
            const cleanCrew = [...new Set(crewFriends.filter((s) => KNOWN_ANIMALS.includes(s)))].slice(0, 3);
            if (cleanCrew.length > 0) payload.crewFriends = cleanCrew;
        }
        try {
            const res = await apiRequest(
                `/api/v1/events/${encodeURIComponent(safeEventId)}/entries/${encodeURIComponent(link.companionId)}/coaching`,
                { method: "PUT", body: payload, bearerToken: link.deviceToken },
            );
            if (res.networkError) return { status: 200, body: { status: "offline" } };
            if (res.ok && isObject(res.data)) {
                return { status: 200, body: { status: "equipped", coaching: res.data } };
            }
            if (res.status === 401 || res.status === 403) {
                return { status: 401, body: { status: "unauthorized", error: "Re-link companion to equip coaching." } };
            }
            if (res.status === 409) {
                return { status: 409, body: { status: "conflict", reason: res.error ?? "Entry locked." } };
            }
            return { status: 200, body: { status: "unavailable", reason: res.error ?? `HTTP ${res.status}` } };
        } catch {
            return { status: 200, body: { status: "offline" } };
        }
    }

    async function runQuickSpar({ animal, name, variationId, cueId, warmedUp = false, matchForm = null, crewFriends = null, rivalCompanionId = null, seed = null, wardrobe = null } = {}) {
        if (configError || !apiOrigin) {
            return { status: 200, body: { status: "offline" } };
        }
        const link = await readMatchingLink();
        const safeAnimal = KNOWN_ANIMALS.includes(animal) ? animal : DEFAULT_ANIMAL;
        const resolvedWardrobe = wardrobe ? toCompactWardrobe(wardrobe) : toCompactWardrobe(wardrobeFromSettings(await readSettings().catch(() => ({}))));
        const safeForm = ["active", "match-fit", "peak-form"].includes(matchForm) ? matchForm : null;
        const safeCrew = Array.isArray(crewFriends)
            ? [...new Set(crewFriends.filter((s) => KNOWN_ANIMALS.includes(s) && s !== safeAnimal))].slice(0, 3)
            : null;
        const payload = {
            ...(link ? { companionId: link.companionId } : { animal: safeAnimal, name: cleanText(name || "Companion", 80) || "Companion" }),
            ...(typeof variationId === "string" && variationId.trim() ? { variationId: variationId.trim().slice(0, 64) } : {}),
            ...(typeof cueId === "string" && cueId.trim() ? { cueId: cueId.trim().slice(0, 64) } : {}),
            warmedUp: warmedUp === true,
            ...(safeForm ? { matchForm: safeForm } : {}),
            ...(safeCrew && safeCrew.length > 0 ? { crewFriends: safeCrew } : {}),
            ...(typeof rivalCompanionId === "string" && isLeagueId(rivalCompanionId) ? { rivalCompanionId } : {}),
            ...(typeof seed === "string" && seed.trim() ? { seed: seed.trim().slice(0, 64) } : {}),
            ...(resolvedWardrobe ? { wardrobe: resolvedWardrobe } : {}),
        };
        try {
            const res = await apiRequest("/api/v1/matches/spar", { method: "POST", body: payload });
            if (res.ok && isObject(res.data) && Array.isArray(res.data.events)) {
                return { status: 200, body: { status: "ok", spar: res.data } };
            }
            return { status: 200, body: { status: "offline", reason: res.error ?? `HTTP ${res.status}` } };
        } catch {
            return { status: 200, body: { status: "offline" } };
        }
    }

    async function getCompanionLife() {
        if (!apiOrigin) return null;
        const link = await readMatchingLink();
        if (!link) return null;
        try {
            const res = await apiRequest(`/api/v1/companions/${encodeURIComponent(link.companionId)}/life`, {
                bearerToken: link.deviceToken,
            });
            if (!res.ok || !isObject(res.data)) return null;
            const sharedDays = Array.isArray(res.data.sharedDays) ? res.data.sharedDays : [];
            const keepsakes = Array.isArray(res.data.keepsakes) ? res.data.keepsakes : [];
            const equipped = keepsakes.find(k => isObject(k) && k.equipped === true && typeof k.label === 'string') ?? null;
            return {
                sharedDaysCount: sharedDays.length,
                trickLearned: res.data.returnPassLearned === true,
                equippedKeepsake: equipped ? cleanText(equipped.label, 80) : null,
                lifeUrl: new URL("/play?life=1", apiOrigin).toString(),
            };
        } catch {
            return null;
        }
    }

    return {
        get apiOrigin() { return apiOrigin; },
        get configError() { return configError; },
        getLineup,
        getCompanionLife,
        startPairing,
        pollPairing,
        cancelPairing,
        unlink,
        enterEvent,
        syncAppearance,
        getSettings,
        syncSettings,
        syncMarks,
        equipCoaching,
        runQuickSpar,
        listChallenges,
        setOpenToChallenges,
        createChallenge,
        declineChallenge,
        getOpenTarget,
        diagnostics,
    };
}

// Local extension HTTP route handler for /league/* endpoints.
// Expects the caller to have already verified isTrustedRequest(req) and the per-run token.
export async function handleLeagueRequest(req, res, url, { league, playStore, readJson, sendJson, openExternalUrl, body: preloadedBody }) {
    if (!url.pathname.startsWith("/league/")) return false;

    if (req.method === "GET" && url.pathname === "/league/settings") {
        const remoteSettings = typeof league.getSettings === "function"
            ? await league.getSettings().catch(() => null)
            : null;
        sendJson(res, 200, { linked: Boolean(remoteSettings), remoteSettings });
        return true;
    }

    if (req.method === "GET" && url.pathname === "/league/lineup") {
        const eventId = url.searchParams.get("eventId") || undefined;
        const data = await league.getLineup({ eventId });
        if (data.link && !data.authRequired && data.status !== "unavailable") {
            await league.syncMarks().catch(() => {});
            const [lifeSummary, remoteSettings] = await Promise.all([
                typeof league.getCompanionLife === "function" ? league.getCompanionLife().catch(() => null) : Promise.resolve(null),
                typeof league.getSettings === "function" ? league.getSettings().catch(() => null) : Promise.resolve(null),
            ]);
            if (lifeSummary) data.lifeSummary = lifeSummary;
            if (remoteSettings) data.remoteSettings = remoteSettings;
        }
        sendJson(res, 200, data);
        return true;
    }

    if (req.method === "GET" && url.pathname === "/league/challenges") {
        const includeRivals = url.searchParams.get("rivals") === "1";
        const r = await league.listChallenges({ includeRivals });
        sendJson(res, r.status, r.body);
        return true;
    }

    if (req.method !== "POST") return false;

    let body = preloadedBody;
    if (body === undefined) {
        if (!(req.headers["content-type"] ?? "").startsWith("application/json")) {
            res.writeHead(415).end();
            return true;
        }
        body = await readJson(req, 64_000);
    }

    if (url.pathname === "/league/pair/start") {
        const r = await league.startPairing();
        sendJson(res, r.status, r.body);
        return true;
    }
    if (url.pathname === "/league/pair/poll") {
        const r = await league.pollPairing({
            pairingId: typeof body?.pairingId === "string" ? body.pairingId : undefined,
            eventId: typeof body?.eventId === "string" ? body.eventId : undefined,
        });
        sendJson(res, r.status, r.body);
        return true;
    }
    if (url.pathname === "/league/pair/cancel") {
        const r = league.cancelPairing();
        sendJson(res, r.status, r.body);
        return true;
    }
    if (url.pathname === "/league/unlink") {
        const r = await league.unlink();
        sendJson(res, r.status, r.body);
        return true;
    }
    if (url.pathname === "/league/enter") {
        const r = await league.enterEvent({
            eventId: typeof body?.eventId === "string" ? body.eventId : undefined,
        });
        sendJson(res, r.status, r.body);
        return true;
    }
    if (url.pathname === "/league/marks/sync") {
        const r = await league.syncMarks();
        sendJson(res, r.status, r.body);
        return true;
    }
    if (url.pathname === "/league/spar") {
        const r = await league.runQuickSpar({
            animal: typeof body?.animal === "string" ? body.animal : undefined,
            name: typeof body?.name === "string" ? body.name : undefined,
            variationId: typeof body?.variationId === "string" ? body.variationId : undefined,
            cueId: typeof body?.cueId === "string" ? body.cueId : undefined,
            warmedUp: body?.warmedUp === true,
            rivalCompanionId: typeof body?.rivalCompanionId === "string" ? body.rivalCompanionId : undefined,
            seed: typeof body?.seed === "string" ? body.seed : undefined,
            wardrobe: body?.wardrobe && typeof body.wardrobe === "object" ? body.wardrobe : undefined,
        });
        let playSummary = null;
        if (playStore) {
            const logged = await playStore.recordPlay({ kind: "spar", warmedUp: true, scoutingNote: body?.scoutingNote }).catch(() => null);
            playSummary = logged?.play ?? null;
        }
        sendJson(res, r.status, { ...r.body, ...(playSummary ? { play: playSummary } : {}) });
        return true;
    }
    if (url.pathname === "/league/coaching") {
        const variationId = typeof body?.variationId === "string" ? body.variationId : undefined;
        const cueId = typeof body?.cueId === "string" ? body.cueId : undefined;
        let playSummary = null;
        if (playStore) {
            playSummary = await playStore.saveDraftCoaching({ variationId, cueId }).catch(() => null);
        }
        const r = await league.equipCoaching({
            eventId: typeof body?.eventId === "string" ? body.eventId : "current",
            variationId,
            cueId,
            warmedUp: body?.warmedUp === true || playSummary?.warmedUpThisWeek === true,
        });
        sendJson(res, r.status, { ...r.body, ...(playSummary ? { play: playSummary } : {}) });
        return true;
    }
    if (url.pathname === "/league/challenges/send") {
        const created = await league.createChallenge({
            targetCompanionId: typeof body?.targetCompanionId === "string" ? body.targetCompanionId : undefined,
        });
        const refreshed = await league.listChallenges({ includeRivals: true });
        sendJson(res, created.status, { ...created.body, challenges: refreshed.body });
        return true;
    }
    if (url.pathname === "/league/challenges/decline") {
        const declined = await league.declineChallenge({
            challengeId: typeof body?.challengeId === "string" ? body.challengeId : undefined,
        });
        const refreshed = await league.listChallenges({ includeRivals: true });
        sendJson(res, declined.status, { ...declined.body, challenges: refreshed.body });
        return true;
    }
    if (url.pathname === "/league/challenges/open") {
        const updated = await league.setOpenToChallenges({
            openToChallenges: body?.openToChallenges === true,
        });
        const refreshed = await league.listChallenges({ includeRivals: true });
        sendJson(res, updated.status, { ...updated.body, challenges: refreshed.body });
        return true;
    }
    if (url.pathname === "/league/open") {
        const target = league.getOpenTarget({
            kind: typeof body?.kind === "string" ? body.kind : undefined,
            eventId: typeof body?.eventId === "string" ? body.eventId : undefined,
            challengeId: typeof body?.challengeId === "string" ? body.challengeId : undefined,
            matchPath: typeof body?.matchPath === "string" ? body.matchPath : undefined,
        });
        if (!target) {
            sendJson(res, 404, { opened: false, error: "Link is no longer available." });
            return true;
        }
        const opened = typeof openExternalUrl === "function" ? openExternalUrl(target) === true : false;
        sendJson(res, 200, { opened });
        return true;
    }

    return false;
}
