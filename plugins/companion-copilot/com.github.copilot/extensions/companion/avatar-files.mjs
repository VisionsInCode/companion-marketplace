// Serves the avatar's code and mouth-shape model from the plugin's avatar folder: read-only, GET only,
// a fixed set of file types, and nothing outside that folder. Module imports cannot carry ?t=,
// so the run token is part of the path instead: /avatar/<token>/<file>.
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";

const TYPES = {
    ".mjs": "text/javascript; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json",
    ".webp": "image/webp",
};

function fileFor(root, rel) {
    if (!rel || rel.includes("\\") || rel.includes("\0") || rel.split("/").some((p) => p === ".." || p === "." || p === "")) return null;
    if (!TYPES[extname(rel).toLowerCase()]) return null;
    const file = resolve(root, rel);
    if (!file.startsWith(root + sep) || file.slice(root.length + 1).split(sep).includes("..")) return null;
    return file;
}

/** Handles /avatar/<token>/… and returns true; returns false for any other path. */
export async function serveAvatar(req, res, pathname, { token, root, trusted, onServed }) {
    const m = /^\/avatar\/([^/]+)\/(.+)$/.exec(pathname);
    if (!m) return false;
    if (!trusted || m[1] !== token) {
        res.writeHead(403).end();
        return true;
    }
    let rel = null;
    try { rel = decodeURIComponent(m[2]); } catch { /* a malformed escape is just a missing file */ }
    const base = resolve(root);
    const file = req.method === "GET" && rel != null ? fileFor(base, rel) : null;
    const info = file ? await stat(file).catch(() => null) : null;
    if (!info?.isFile()) {
        res.writeHead(404).end();
        return true;
    }
    onServed?.(rel);
    // The token changes every run, so a cached copy never outlives the files it came from.
    res.writeHead(200, {
        "Content-Type": TYPES[extname(file).toLowerCase()],
        "Content-Length": info.size,
        "Cache-Control": "private, max-age=86400",
        "X-Content-Type-Options": "nosniff",
    });
    createReadStream(file).on("error", () => res.destroy()).pipe(res);
    return true;
}
