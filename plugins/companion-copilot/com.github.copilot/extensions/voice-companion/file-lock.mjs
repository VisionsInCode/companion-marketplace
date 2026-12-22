// Helpers for files that several Copilot chats share. Each chat runs its own copy of the extension,
// so a change takes a lock file, reads the latest copy from disk, and replaces the file whole.
import { randomBytes } from "node:crypto";
import { link, mkdir, readFile, rename, rm, stat, utimes, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

// Virus scanners briefly hold new files open, which makes a rename or delete fail on Windows.
export async function patiently(fn) {
    for (let attempt = 1; ; attempt++) {
        try {
            return await fn();
        } catch (e) {
            if (attempt >= 6 || !["EPERM", "EBUSY", "EACCES"].includes(e.code)) throw e;
            await new Promise((r) => setTimeout(r, 250 * attempt));
        }
    }
}

export function alive(pid) {
    try {
        process.kill(pid, 0);
        return true;
    } catch (e) {
        return e.code === "EPERM";
    }
}

const unique = () => `${process.pid}.${randomBytes(4).toString("hex")}`;

// Writes under a name of its own first, so readers never see half a file and two writers never share a temp file.
export async function writeFileAtomic(file, text, { mode } = {}) {
    await mkdir(dirname(file), { recursive: true });
    const tmp = `${file}.${unique()}.tmp`;
    try {
        await writeFile(tmp, text, mode === undefined ? "utf8" : { encoding: "utf8", mode });
        await patiently(() => rename(tmp, file));
    } catch (e) {
        await rm(tmp, { force: true }).catch(() => {});
        throw e;
    }
}

async function readLock(file) {
    let text, info;
    try {
        [text, info] = await Promise.all([readFile(file, "utf8"), stat(file)]);
    } catch (e) {
        if (e.code === "ENOENT") return null;
        // Unreadable for now: count it as taken a moment ago.
        return { text: null, owner: null, mtimeMs: Date.now() };
    }
    let owner = null;
    try {
        owner = JSON.parse(text);
    } catch {
        // Empty or damaged: judged by its age alone.
    }
    return { text, owner, mtimeMs: info.mtimeMs };
}

// A lock is stale when its process has ended, or when nobody has refreshed it for `staleMs`
// (which also covers a process number that Windows has since given to another program).
function isStale(lock, staleMs) {
    const pid = typeof lock.owner === "number" ? lock.owner : Number(lock.owner?.pid);
    if (Number.isInteger(pid) && pid > 0 && pid !== process.pid && !alive(pid)) return true;
    return Date.now() - lock.mtimeMs > staleMs;
}

// Publishes the finished lock with a hard link, so it never exists half written.
async function publish(tmp, file, body) {
    try {
        await link(tmp, file);
        return true;
    } catch (e) {
        if (e.code === "EEXIST") return false;
    }
    // Drives without hard links: create the lock exclusively instead. It is empty for a moment,
    // which other chats treat as taken.
    try {
        await writeFile(file, body, { encoding: "utf8", flag: "wx" });
        return true;
    } catch (e) {
        if (["EEXIST", "EPERM", "EBUSY", "EACCES"].includes(e.code)) return false;
        throw e;
    }
}

// Moves a stale lock aside under a unique name, so only one chat can remove it. If the moved file
// is not the stale lock that was judged (another chat took the lock in between), it is put back.
async function breakLock(file, seen) {
    const aside = `${file}.${unique()}.stale`;
    try {
        await rename(file, aside);
    } catch {
        return;
    }
    const moved = await readLock(aside);
    if (moved && (moved.text !== seen.text || moved.mtimeMs !== seen.mtimeMs)) await link(aside, file).catch(() => {});
    await rm(aside, { force: true }).catch(() => {});
}

function holder(file, token, staleMs) {
    let timer;
    return {
        // Long holders call this so other chats do not judge the lock stale while work goes on.
        keepFresh() {
            timer ??= setInterval(() => {
                const now = new Date();
                utimes(file, now, now).catch(() => {});
            }, Math.max(1000, Math.floor(staleMs / 3)));
            timer.unref?.();
        },
        async release() {
            clearInterval(timer);
            const seen = await readLock(file);
            if (seen?.owner?.token === token) await patiently(() => rm(file, { force: true })).catch(() => {});
        },
    };
}

// Takes the lock and returns a holder, or null when a live session holds it.
export async function tryLock(file, { staleMs = 30_000 } = {}) {
    await mkdir(dirname(file), { recursive: true });
    const token = unique();
    const body = JSON.stringify({ pid: process.pid, token, at: new Date().toISOString() });
    const tmp = `${file}.${token}.tmp`;
    await writeFile(tmp, body, "utf8");
    try {
        for (let attempt = 0; attempt < 3; attempt++) {
            if (await publish(tmp, file, body)) return holder(file, token, staleMs);
            const seen = await readLock(file);
            if (!seen) continue;
            if (!isStale(seen, staleMs)) return null;
            await breakLock(file, seen);
        }
        return null;
    } finally {
        await rm(tmp, { force: true }).catch(() => {});
    }
}

// Runs `fn` while holding the lock, waiting up to `waitMs` for another chat to finish first.
export async function withLock(file, fn, { staleMs = 30_000, waitMs = 10_000 } = {}) {
    const until = Date.now() + waitMs;
    let lock;
    for (let delay = 20; !(lock = await tryLock(file, { staleMs })); delay = Math.min(delay * 2, 250)) {
        if (Date.now() >= until) {
            throw Object.assign(new Error("Another Copilot chat is saving the same file. Try again in a moment."), { status: 503, code: "ELOCKED" });
        }
        await new Promise((r) => setTimeout(r, delay));
    }
    try {
        return await fn();
    } finally {
        await lock.release();
    }
}
