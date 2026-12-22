// Telling meeting voices apart. After every piece of speech, all the voices heard so far in the
// meeting are grouped again, so a voice that was put with the wrong person early on can move later.
// Under 8 minutes of speech, voices are grouped by average similarity; after that by spectral
// clustering that also works out how many people there are (NME-SC, Park et al. 2019). Chosen by
// replaying four AMI meeting recordings (CC BY 4.0) and scoring the labels against AMI's own answers.
// Both paths can keep short, clearly distinct voices that would otherwise be folded into larger groups.
// Group numbers change from run to run, so the "Speaker N" names are carried over to the new groups
// by the seconds of speech they share, and a number nobody holds any more is given out again.
// The grouping is slow late in a long meeting, so it runs on its own thread (see createClusterRunner).
import { readFile } from "node:fs/promises";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";

export const PRESET = Object.freeze({
    prior: 3, // weight, in pieces, of the general voice average used to centre the voiceprints
    th: 0.55, // similarity to join two groups while there is little speech
    ahcMinSec: 10, // size for keeping an early group without additional separation evidence
    ahcRel: 0.05, // ... and its share of all speech so far
    ahcSeed: true, // when no group is big yet, the biggest counts as big, so short voices do not each get a number
    scSec: 480, // seconds of speech before spectral clustering takes over
    scMin: 6, // pieces of speech needed for spectral clustering
    minDur: 1, // shorter voices are not clustered themselves; they join the nearest group
    pRatio: 0.1, // neighbours kept per voice in the similarity graph, as a share of all voices
    minP: 2,
    kWin: 5, // the speaker count is the median of the last five counts, so it does not jump about
    perK: 3, // at least three voices per counted speaker
    maxK: 8,
    minSec: 5, // minimum size for an established spectral group
});

// A local voiceprint represents speech already separated inside a recording piece.
// Allow two seconds of this evidence to stand on its own only below a conservative raw cosine
// similarity to established voices. The gap below the ordinary join threshold guards against splits.
export const SHORT_VOICE_SEC = 2;
export const DISTINCT_RAW = 0.45;
const SHORT_MATCH_MARGIN = 0.1;
const SHORT_SUPPORT_LOOKAHEAD = 32;
const SPECTRAL_ANCHORS = 3;
const DUPLICATE_RAW = 0.95;
const DUPLICATE_SCATTER_RATIO = 0.25;
const DUPLICATE_BOUNDARY_RATIO = 0.25;
const DUPLICATE_BOUNDARY_SHARE = 0.05;

export function dot(a, b) {
    let s = 0;
    for (let i = 0; i < a.length; i++) s += a[i] * b[i];
    return s;
}

export function unit(v) {
    const n = Math.sqrt(dot(v, v)) || 1;
    return Float64Array.from(v, (x) => x / n);
}

// Symmetric eigen solver: Householder tridiagonalisation and implicit QL (JAMA tred2/tql2, public domain).
// a: rows of a symmetric matrix. Returns { values (ascending), vectors } with vectors[k][j] = component k of eigenvector j.
export function eigSym(a, wantVectors = true) {
    const n = a.length;
    const V = a.map((r) => Float64Array.from(r));
    const d = new Float64Array(n), e = new Float64Array(n);
    for (let j = 0; j < n; j++) d[j] = V[n - 1][j];
    for (let i = n - 1; i > 0; i--) {
        let scale = 0, h = 0;
        for (let k = 0; k < i; k++) scale += Math.abs(d[k]);
        if (scale === 0) {
            e[i] = d[i - 1];
            for (let j = 0; j < i; j++) {
                d[j] = V[i - 1][j];
                V[i][j] = 0;
                V[j][i] = 0;
            }
        } else {
            for (let k = 0; k < i; k++) {
                d[k] /= scale;
                h += d[k] * d[k];
            }
            let f = d[i - 1], g = Math.sqrt(h);
            if (f > 0) g = -g;
            e[i] = scale * g;
            h -= f * g;
            d[i - 1] = f - g;
            for (let j = 0; j < i; j++) e[j] = 0;
            for (let j = 0; j < i; j++) {
                f = d[j];
                V[j][i] = f;
                g = e[j] + V[j][j] * f;
                for (let k = j + 1; k <= i - 1; k++) {
                    g += V[k][j] * d[k];
                    e[k] += V[k][j] * f;
                }
                e[j] = g;
            }
            f = 0;
            for (let j = 0; j < i; j++) {
                e[j] /= h;
                f += e[j] * d[j];
            }
            const hh = f / (h + h);
            for (let j = 0; j < i; j++) e[j] -= hh * d[j];
            for (let j = 0; j < i; j++) {
                f = d[j];
                g = e[j];
                for (let k = j; k <= i - 1; k++) V[k][j] -= f * e[k] + g * d[k];
                d[j] = V[i - 1][j];
                V[i][j] = 0;
            }
        }
        d[i] = h;
    }
    for (let i = 0; i < n - 1; i++) {
        V[n - 1][i] = V[i][i];
        V[i][i] = 1;
        const h = d[i + 1];
        if (h !== 0) {
            for (let k = 0; k <= i; k++) d[k] = V[k][i + 1] / h;
            for (let j = 0; j <= i; j++) {
                let g = 0;
                for (let k = 0; k <= i; k++) g += V[k][i + 1] * V[k][j];
                for (let k = 0; k <= i; k++) V[k][j] -= g * d[k];
            }
        }
        for (let k = 0; k <= i; k++) V[k][i + 1] = 0;
    }
    for (let j = 0; j < n; j++) {
        d[j] = V[n - 1][j];
        V[n - 1][j] = 0;
    }
    V[n - 1][n - 1] = 1;
    e[0] = 0;
    for (let i = 1; i < n; i++) e[i - 1] = e[i];
    e[n - 1] = 0;
    let f = 0, tst1 = 0;
    const eps = 2 ** -52;
    for (let l = 0; l < n; l++) {
        tst1 = Math.max(tst1, Math.abs(d[l]) + Math.abs(e[l]));
        let m = l;
        while (m < n && Math.abs(e[m]) > eps * tst1) m++;
        if (m === n) m = n - 1;
        if (m > l) {
            let iter = 0;
            do {
                if (++iter > 60) break;
                let g = d[l];
                let p = (d[l + 1] - g) / (2 * e[l]);
                let r = Math.hypot(p, 1);
                if (p < 0) r = -r;
                d[l] = e[l] / (p + r);
                d[l + 1] = e[l] * (p + r);
                const dl1 = d[l + 1];
                let h = g - d[l];
                for (let i = l + 2; i < n; i++) d[i] -= h;
                f += h;
                p = d[m];
                let c = 1, c2 = c, c3 = c, s = 0, s2 = 0;
                const el1 = e[l + 1];
                for (let i = m - 1; i >= l; i--) {
                    c3 = c2;
                    c2 = c;
                    s2 = s;
                    g = c * e[i];
                    h = c * p;
                    r = Math.hypot(p, e[i]);
                    e[i + 1] = s * r;
                    s = e[i] / r;
                    c = p / r;
                    p = c * d[i] - s * g;
                    d[i + 1] = h + s * (c * g + s * d[i]);
                    if (wantVectors) {
                        for (let k = 0; k < n; k++) {
                            const row = V[k];
                            h = row[i + 1];
                            row[i + 1] = s * row[i] + c * h;
                            row[i] = c * row[i] - s * h;
                        }
                    }
                }
                p = (-s * s2 * c3 * el1 * e[l]) / dl1;
                e[l] = s * p;
                d[l] = c * p;
            } while (Math.abs(e[l]) > eps * tst1);
        }
        d[l] += f;
        e[l] = 0;
    }
    const order = [...d.keys()].sort((x, y) => d[x] - d[y]);
    const values = order.map((i) => d[i]);
    if (!wantVectors) return { values };
    const vectors = V.map((row) => Float64Array.from(order, (i) => row[i]));
    return { values, vectors };
}

// Unnormalised graph Laplacian: degree (without the voice itself) on the diagonal.
function laplacian(A) {
    const n = A.length;
    const deg = A.map((row, i) => {
        let s = 0;
        for (let j = 0; j < n; j++) if (j !== i) s += row[j];
        return s;
    });
    return A.map((row, i) => Float64Array.from(row, (x, j) => (j === i ? deg[i] : -x)));
}

// Keeps the p most similar other voices for each voice, then makes the graph symmetric.
function binarize(S, p) {
    const n = S.length, X = S.map(() => new Float64Array(n));
    for (let i = 0; i < n; i++) {
        const idx = [...S[i].keys()].filter((j) => j !== i).sort((a, b) => S[i][b] - S[i][a]).slice(0, p);
        for (const j of idx) X[i][j] = 1;
    }
    return X.map((row, i) => Float64Array.from(row, (x, j) => 0.5 * (x + X[j][i])));
}

// The speaker count is where the gap between neighbouring eigenvalues is largest.
function gaps(values, maxK) {
    let best = 0, k = 1;
    for (let i = 0; i < Math.min(maxK, values.length - 1); i++) {
        const g = values[i + 1] - values[i];
        if (g > best) {
            best = g;
            k = i + 1;
        }
    }
    return { best, k };
}

// k-means++ with a fixed seed, so the same voices always give the same groups.
function kmeans(X, k, inits = 10, seed = 7) {
    const n = X.length, d = X[0].length;
    let rnd = seed;
    const rand = () => ((rnd = (rnd * 1103515245 + 12345) % 2147483648) / 2147483648);
    const dist = (a, b) => {
        let s = 0;
        for (let i = 0; i < d; i++) s += (a[i] - b[i]) ** 2;
        return s;
    };
    let bestLab = null, bestIn = Infinity;
    for (let t = 0; t < inits; t++) {
        const C = [Float64Array.from(X[Math.floor(rand() * n)])];
        while (C.length < k) {
            const ds = X.map((x) => Math.min(...C.map((c) => dist(x, c))));
            const tot = ds.reduce((a, b) => a + b, 0);
            let r = rand() * tot, i = 0;
            while (i < n - 1 && (r -= ds[i]) > 0) i++;
            C.push(Float64Array.from(X[i]));
        }
        const lab = new Int32Array(n).fill(-1);
        for (let it = 0; it < 100; it++) {
            let moved = false;
            for (let i = 0; i < n; i++) {
                let b = 0, bd = Infinity;
                for (let c = 0; c < k; c++) {
                    const v = dist(X[i], C[c]);
                    if (v < bd) {
                        bd = v;
                        b = c;
                    }
                }
                if (lab[i] !== b) {
                    lab[i] = b;
                    moved = true;
                }
            }
            if (!moved) break;
            for (let c = 0; c < k; c++) {
                const s = new Float64Array(d);
                let m = 0;
                for (let i = 0; i < n; i++) {
                    if (lab[i] !== c) continue;
                    m++;
                    for (let j = 0; j < d; j++) s[j] += X[i][j];
                }
                if (m) C[c] = s.map((x) => x / m);
            }
        }
        let inertia = 0;
        for (let i = 0; i < n; i++) inertia += dist(X[i], C[lab[i]]);
        if (inertia < bestIn) {
            bestIn = inertia;
            bestLab = lab;
        }
    }
    return Array.from(bestLab);
}

/**
 * Spectral clustering of unit vectors with the speaker count found from the eigenvalue gap.
 * o: { pRatio, minP, maxK, minN, pickK }. Returns { labels, k, kRaw, p }.
 * With one neighbour count (pRatio) there is nothing to choose between, so the eigenvalues-only
 * search pass of NME-SC is skipped; the result is the same.
 */
export function nmesc(vs, o = {}) {
    const n = vs.length, maxK = o.maxK ?? 8;
    if (n < (o.minN ?? 4)) return { labels: vs.map(() => 0), k: 1, kRaw: 1, p: 0 };
    const S = vs.map((a) => Float64Array.from(vs, (b) => dot(a, b)));
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
            if (i === j) continue;
            lo = Math.min(lo, S[i][j]);
            hi = Math.max(hi, S[i][j]);
        }
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) S[i][j] = i === j ? 1 : (S[i][j] - lo) / (hi - lo || 1);
    const p = Math.max(o.minP ?? 1, Math.min(n - 1, Math.round(n * o.pRatio)));
    const { values, vectors } = eigSym(laplacian(binarize(S, p)), true);
    const kRaw = Math.max(1, gaps(values, maxK).k);
    const k = o.pickK ? o.pickK(kRaw) : kRaw;
    if (k === 1) return { labels: vs.map(() => 0), k, kRaw, p };
    return { labels: kmeans(vectors.map((row) => row.slice(0, k)), k, 10, 7), k, kRaw, p };
}

// Average-linkage grouping weighted by seconds (Lance-Williams updates).
function clusterCore(vs, raw, ws, P) {
    const N = vs.length;
    const L = new Float64Array(N * N), W = ws.slice();
    for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) L[i * N + j] = L[j * N + i] = dot(vs[i], vs[j]);
    const members = vs.map((_, i) => [i]);
    const alive = vs.map(() => true);
    for (;;) {
        let bi = -1, bj = -1, bs = -Infinity;
        for (let i = 0; i < N; i++) {
            if (!alive[i]) continue;
            for (let j = i + 1; j < N; j++) {
                if (alive[j] && L[i * N + j] > bs) {
                    bs = L[i * N + j];
                    bi = i;
                    bj = j;
                }
            }
        }
        if (bi < 0 || bs < P.th) break;
        const wi = W[bi], wj = W[bj];
        for (let k = 0; k < N; k++) {
            if (!alive[k] || k === bi || k === bj) continue;
            L[bi * N + k] = L[k * N + bi] = (wi * L[bi * N + k] + wj * L[bj * N + k]) / (wi + wj);
        }
        W[bi] = wi + wj;
        members[bi] = members[bi].concat(members[bj]);
        alive[bj] = false;
    }
    const roots = [...alive.keys()].filter((i) => alive[i]);
    const need = Math.max(P.ahcMinSec, (P.ahcRel ?? 0) * roots.reduce((a, r) => a + W[r], 0));
    const keep = roots.filter((r) => W[r] >= need);
    if (!keep.length && P.ahcSeed) keep.push(roots.reduce((a, b) => (W[b] > W[a] ? b : a)));
    const kept = new Set(keep);
    const longest = (indices) => indices.reduce((a, b) => (ws[b] > ws[a] ? b : a));
    const anchors = keep.map((r) => raw[longest(members[r])]);
    const short = roots.filter((r) => !kept.has(r) && W[r] >= SHORT_VOICE_SEC).sort((a, b) => W[b] - W[a]);
    for (const r of short) {
        if (!keep.length || keep.length >= P.maxK) break;
        const distinct = members[r].filter((i) => ws[i] >= P.minDur
            && anchors.every((anchor) => dot(raw[i], anchor) < DISTINCT_RAW));
        if (distinct.reduce((sec, i) => sec + ws[i], 0) < SHORT_VOICE_SEC) continue;
        keep.push(r);
        kept.add(r);
        anchors.push(raw[longest(distinct)]);
    }

    const out = new Array(N);
    for (const r of roots) {
        let t = r;
        if (!kept.has(r) && keep.length) {
            const b = keep.reduce((a, b) => (L[r * N + b] > L[r * N + a] ? b : a));
            if (L[r * N + b] >= (P.ahcJoin ?? -Infinity)) t = b;
        }
        for (const i of members[r]) out[i] = t;
    }
    return out;
}

// Start with a voiceprint close to each group's raw centre. Cover variation with additional pieces
// that match the first voiceprint and differ most from the already chosen representatives.
function spectralAnchors(vs, ws, out, established, byDuration, P) {
    const groups = new Map(established.map((g) => [g.c, { centre: g.raw, reps: [] }]));
    for (let pass = 0; pass < SPECTRAL_ANCHORS; pass++) {
        const next = new Map();
        for (const i of byDuration) {
            if (ws[i] < P.minDur) break;
            const group = groups.get(out[i]);
            if (!group || group.reps.length !== pass) continue;
            const v = vs[i];
            if (pass && dot(v, group.reps[0]) < P.th) continue;
            const score = pass
                ? -Math.max(...group.reps.map((rep) => dot(v, rep)))
                : dot(v, group.centre);
            if (pass && score <= -1 + 1e-8) continue;
            if (!next.has(group) || score > next.get(group).score) next.set(group, { v, score });
        }
        for (const [group, { v }] of next) group.reps.push(v);
    }
    return [...groups.values()].flatMap(({ reps }) => reps);
}

// Spectral clustering can fold a short voice into a large group before the size check even runs.
// Recover distinct voices without changing the spectral speaker count or spending slots on fragments.
function recoverShortVoices(vs, ws, out, established, P) {
    const slots = P.maxK - established.length;
    if (slots <= 0) return;
    const byDuration = ws.map((_, i) => i).sort((a, b) => ws[b] - ws[a]);
    const known = spectralAnchors(vs, ws, out, established, byDuration, P);
    const knownScores = vs.map((v) => Math.max(...known.map((anchor) => dot(v, anchor))));
    const novel = byDuration.filter((i) => ws[i] >= P.minDur && knownScores[i] < DISTINCT_RAW);
    const restored = [];
    for (let j = 0; j < novel.length && restored.length < slots; j++) {
        const i = novel[j];
        const v = vs[i];
        if (restored.some((rep) => dot(v, rep) >= DISTINCT_RAW)) continue;
        let support = ws[i];
        const end = Math.min(novel.length, j + 1 + SHORT_SUPPORT_LOOKAHEAD);
        for (let k = j + 1; k < end && support < SHORT_VOICE_SEC; k++) {
            const other = novel[k];
            if (dot(v, vs[other]) >= P.th) support += ws[other];
        }
        if (support >= SHORT_VOICE_SEC) restored.push(v);
    }
    if (!restored.length) return;
    for (let i = 0; i < vs.length; i++) {
        // A repeat may match an established voice weakly. Reassign only if it confidently matches
        // a recovered voice and that match beats every other voice by a clear margin.
        let best = -1, score = -Infinity, second = knownScores[i];
        for (let j = 0; j < restored.length; j++) {
            const s = dot(vs[i], restored[j]);
            if (s > score) {
                second = Math.max(second, score);
                best = j;
                score = s;
            } else {
                second = Math.max(second, s);
            }
        }
        if (score >= P.th && score - second >= SHORT_MATCH_MARGIN) out[i] = P.maxK + best;
    }
}

// A single varied voice can form several spectral groups. Collapse the original groups only when
// their raw centres are close compared with the variation within them. Recovered voices stay separate.
function collapseDuplicateGroups(vs, ws, out, P) {
    const groups = new Map();
    for (let i = 0; i < vs.length; i++) {
        const label = out[i];
        if (label >= P.maxK || ws[i] < P.minDur) continue;
        if (!groups.has(label)) groups.set(label, { sum: new Float64Array(vs[i].length), sec: 0 });
        const g = groups.get(label);
        g.sec += ws[i];
        for (let j = 0; j < g.sum.length; j++) g.sum[j] += vs[i][j] * ws[i];
    }
    const centres = [...groups].map(([label, g]) => {
        const v = unit(g.sum);
        // For unit vectors, the weighted sum of squared distances to v is 2 * (sec - sum · v).
        const scatter = 2 * Math.max(0, g.sec - dot(g.sum, v));
        return { label, sec: g.sec, v, scatter };
    });
    if (centres.length < 2) return;
    const links = new Map(centres.map(({ label }) => [label, new Set()]));
    for (let i = 0; i < centres.length; i++) {
        for (let j = i + 1; j < centres.length; j++) {
            const a = centres[i], b = centres[j];
            const similarity = dot(a.v, b.v);
            if (similarity < DUPLICATE_RAW) return;
            const margin = (1 - similarity) * DUPLICATE_BOUNDARY_RATIO;
            // Only count evidence along the direction that separates these groups. Variation
            // perpendicular to it can be large even when there are clearly two voices. A single
            // short ambiguous turn is also too little evidence when the groups are established.
            const need = margin <= 1e-8 ? 0 : DUPLICATE_BOUNDARY_SHARE * Math.min(a.sec, b.sec);
            let support = 0;
            for (let k = 0; k < vs.length && support < need; k++) {
                if (ws[k] < P.minDur || (out[k] !== a.label && out[k] !== b.label)) continue;
                const delta = dot(vs[k], a.v) - dot(vs[k], b.v);
                if ((out[k] === a.label ? delta : -delta) < margin) support += ws[k];
            }
            if (support >= need) {
                links.get(a.label).add(b.label);
                links.get(b.label).add(a.label);
            }
        }
    }
    const connected = new Set([centres[0].label]);
    for (const label of connected) for (const next of links.get(label)) connected.add(next);
    if (connected.size !== centres.length) return;
    const total = new Float64Array(vs[0].length);
    for (const { sum } of groups.values()) {
        for (let i = 0; i < total.length; i++) total[i] += sum[i];
    }
    const sec = centres.reduce((sum, g) => sum + g.sec, 0);
    const within = centres.reduce((sum, g) => sum + g.scatter, 0);
    const pooled = 2 * Math.max(0, sec - dot(total, unit(total)));
    // The improvement from separate centres measures how much the groups differ.
    const between = pooled - within;
    if (within + 1e-8 * sec < between * DUPLICATE_SCATTER_RATIO) return;

    const largest = centres.reduce((a, b) => (b.sec > a.sec ? b : a));
    for (let i = 0; i < out.length; i++) if (out[i] < P.maxK) out[i] = largest.label;
}

/**
 * Groups all the voices heard so far in one meeting.
 * vs: voiceprints (all the same length), ws: seconds of speech for each, prior: the general voice
 * average for this model (used only when its length matches), hist: the speaker counts of earlier runs
 * in this meeting. Returns { labels: a group number per voice, hist: the counts including this run }.
 */
export function clusterVoices(vs, ws, { prior = null, hist = [] } = {}, P = PRESET) {
    const N = vs.length;
    const nextHist = hist.slice();
    if (!N) return { labels: [], hist: nextHist };
    const d = vs[0].length;
    const n0 = prior && prior.length === d ? P.prior : 0;
    let cv = vs;
    if (N + n0 >= 2) {
        const m = new Float64Array(d);
        for (const v of vs) for (let i = 0; i < d; i++) m[i] += v[i];
        if (n0) for (let i = 0; i < d; i++) m[i] += prior[i] * n0;
        for (let i = 0; i < d; i++) m[i] /= N + n0;
        cv = vs.map((v) => unit(Array.from(v, (x, i) => x - m[i])));
    }
    const big = ws.map((_, i) => i).filter((i) => ws[i] >= P.minDur);
    const bigSec = big.reduce((a, i) => a + ws[i], 0);
    if (big.length < P.scMin || bigSec < P.scSec) {
        return { labels: clusterCore(P.ahcCentred ? cv : vs, vs, ws, P), hist: nextHist };
    }
    const pickK = (kRaw) => {
        nextHist.push(kRaw);
        const w = nextHist.slice(-P.kWin).sort((a, b) => a - b);
        return w[Math.floor(w.length / 2)];
    };
    const res = nmesc(big.map((i) => cv[i]), {
        pRatio: P.pRatio,
        minP: P.minP,
        maxK: Math.min(P.maxK, Math.max(1, Math.floor(big.length / P.perK))),
        minN: 2,
        pickK,
    });
    const out = new Array(N).fill(-1);
    big.forEach((i, j) => (out[i] = res.labels[j]));
    const sums = new Map();
    for (const i of big) {
        if (!sums.has(out[i])) sums.set(out[i], { w: 0, s: new Float64Array(d), raw: new Float64Array(d) });
        const g = sums.get(out[i]);
        g.w += ws[i];
        for (let k = 0; k < d; k++) {
            g.s[k] += cv[i][k] * ws[i];
            g.raw[k] += vs[i][k] * ws[i];
        }
    }
    const C = [...sums].map(([c, g]) => ({ c, w: g.w, v: unit(g.s), raw: unit(g.raw) }));
    const near = (v, pool) => pool.reduce((a, b) => (dot(v, b.v) > dot(v, a.v) ? b : a));
    for (let i = 0; i < N; i++) if (out[i] < 0) out[i] = near(cv[i], C).c;
    const keep = C.filter((g) => g.w >= P.minSec);
    recoverShortVoices(vs, ws, out, keep.length ? keep : C, P);
    if (keep.length && keep.length < C.length) {
        const to = new Map(C.map((g) => [g.c, g.w >= P.minSec ? g.c : near(g.v, keep).c]));
        for (let i = 0; i < N; i++) out[i] = to.get(out[i]) ?? out[i];
    }
    if ((keep.length || C.length) > 1) collapseDuplicateGroups(vs, ws, out, P);
    return { labels: out, hist: nextHist };
}

/**
 * Carries the names over to new groups: each group keeps the name it shares the most seconds with,
 * one group per name, biggest overlaps first; a group with no name gets a number. Without `reuse`
 * that is the next new number, so numbers are never used twice; with `reuse` it is the lowest number
 * no group has now and `keep` (names that must not move to another voice) does not hold.
 * keys: a stable key per voice, names: Map key → name (updated).
 * Returns { next, flips } where flips counts voices whose name changed.
 */
export function carryNames(keys, labels, ws, names, next, { reuse = false, keep = null } = {}) {
    const groups = new Map();
    keys.forEach((_, i) => {
        if (!groups.has(labels[i])) groups.set(labels[i], []);
        groups.get(labels[i]).push(i);
    });
    const pairs = [];
    for (const [g, idx] of groups) {
        const by = new Map();
        for (const i of idx) {
            const nm = names.get(keys[i]);
            if (nm) by.set(nm, (by.get(nm) ?? 0) + ws[i]);
        }
        for (const [nm, w] of by) pairs.push({ g, nm, w });
    }
    pairs.sort((a, b) => b.w - a.w);
    const gName = new Map(), taken = new Set();
    for (const q of pairs) {
        if (gName.has(q.g) || taken.has(q.nm)) continue;
        gName.set(q.g, q.nm);
        taken.add(q.nm);
    }
    for (const g of groups.keys()) {
        if (gName.has(g)) continue;
        let k = next;
        if (reuse) {
            k = 1;
            while (taken.has(`Speaker ${k}`) || keep?.has(`Speaker ${k}`)) k++;
        }
        const nm = `Speaker ${k}`;
        gName.set(g, nm);
        taken.add(nm);
        next = Math.max(next, k + 1);
    }
    let flips = 0;
    keys.forEach((key, i) => {
        const nm = gName.get(labels[i]);
        const old = names.get(key);
        if (old && old !== nm) flips++;
        names.set(key, nm);
    });
    return { next, flips };
}

/**
 * What "now speaking" compares with: the centring average and, per name, a centred voiceprint (`v`,
 * which tells the people apart) and a plain one (`u`, on the same scale the grouping uses, which tells
 * whether a voice is like anyone at all; centred scores are low for everyone while there are few groups).
 */
export function voiceSnapshot(vs, ws, keys, names, prior = null, P = PRESET) {
    if (!vs.length) return null;
    const d = vs[0].length;
    const n0 = prior && prior.length === d ? P.prior : 0;
    const m = new Float64Array(d);
    for (const v of vs) for (let i = 0; i < d; i++) m[i] += v[i];
    for (let i = 0; i < d; i++) m[i] = (m[i] + (n0 ? prior[i] * n0 : 0)) / (vs.length + n0);
    const acc = new Map();
    vs.forEach((v, j) => {
        const nm = names.get(keys[j]);
        if (!nm) return;
        const c = unit(Array.from(v, (x, i) => x - m[i]));
        const r = unit(Array.from(v));
        const a = acc.get(nm) ?? { sum: new Float64Array(d), raw: new Float64Array(d), sec: 0 };
        for (let i = 0; i < d; i++) {
            a.sum[i] += c[i] * ws[j];
            a.raw[i] += r[i] * ws[j];
        }
        a.sec += ws[j];
        acc.set(nm, a);
    });
    return { m, cents: [...acc].map(([name, a]) => ({ name, sec: a.sec, v: unit(a.sum), u: unit(a.raw) })) };
}

/**
 * The closest known voice to one window of speech, or null when there is nothing to compare with.
 * `score` is the centred similarity to that person; `second` is the centred similarity to the next
 * closest person (null when only one voice is known); `raw` is the best plain similarity to anyone.
 */
export function nearestVoice(snapshot, vector) {
    if (!snapshot?.cents.length || !vector || vector.length !== snapshot.m.length) return null;
    const c = unit(Array.from(vector, (x, i) => x - snapshot.m[i]));
    const r = unit(Array.from(vector));
    let best = null, second = null, raw = -Infinity;
    for (const x of snapshot.cents) {
        const s = dot(c, x.v);
        raw = Math.max(raw, dot(r, x.u));
        if (!best || s > best.score) {
            if (best) second = best.score;
            best = { name: x.name, score: s };
        } else if (second == null || s > second) second = s;
    }
    return { ...best, second, raw };
}

/** Reads the general voice average saved next to the models; null when it is missing or unreadable. */
export async function loadPrior(file) {
    try {
        const p = JSON.parse(await readFile(file, "utf8"));
        return Array.isArray(p?.mean) && p.mean.length && p.mean.every(Number.isFinite) ? Float64Array.from(p.mean) : null;
    } catch {
        return null;
    }
}

/**
 * Runs clusterVoices on a separate thread, one run at a time, so a long meeting does not hold up the
 * panel. If the thread fails, the run is done here instead and `stats.clusterThreadErrors` counts it.
 * `inline: true` always runs here (tests).
 */
export function createClusterRunner({ inline = false, stats = {} } = {}) {
    let worker = null, nextId = 1;
    const waiting = new Map();
    Object.assign(stats, { clusterRuns: 0, clusterThreadErrors: 0, clusterLastMs: 0, clusterMaxMs: 0 });

    function failAll(err) {
        for (const w of waiting.values()) w.reject(err);
        waiting.clear();
        worker = null;
    }

    function start() {
        const w = new Worker(new URL(import.meta.url), { workerData: { role: "speaker-cluster" } });
        w.unref();
        w.on("message", (msg) => {
            const job = waiting.get(msg?.id);
            if (!job) return;
            waiting.delete(msg.id);
            if (msg.error) job.reject(new Error(msg.error));
            else job.resolve({ labels: msg.labels, hist: msg.hist });
        });
        w.on("error", (e) => {
            if (worker === w) failAll(e);
        });
        w.on("exit", () => {
            if (worker === w) failAll(new Error("the voice grouping thread stopped"));
        });
        return w;
    }

    function onThread(vs, ws, opts) {
        worker ??= start();
        const id = nextId++;
        return new Promise((resolve, reject) => {
            waiting.set(id, { resolve, reject });
            worker.postMessage({ id, vs, ws, prior: opts.prior, hist: opts.hist });
        });
    }

    async function run(vs, ws, opts = {}) {
        const started = Date.now();
        let r;
        if (inline) r = clusterVoices(vs, ws, opts);
        else {
            try {
                r = await onThread(vs, ws, opts);
            } catch (e) {
                stats.clusterThreadErrors++;
                stats.clusterThreadError = e?.message ?? String(e);
                r = clusterVoices(vs, ws, opts);
            }
        }
        const ms = Date.now() - started;
        stats.clusterRuns++;
        stats.clusterLastMs = ms;
        stats.clusterMaxMs = Math.max(stats.clusterMaxMs, ms);
        return r;
    }

    function close() {
        const w = worker;
        failAll(new Error("closed"));
        return w ? w.terminate() : Promise.resolve();
    }

    return { run, close };
}

if (!isMainThread && workerData?.role === "speaker-cluster") {
    parentPort.on("message", ({ id, vs, ws, prior, hist }) => {
        try {
            const r = clusterVoices(vs, ws, { prior, hist });
            parentPort.postMessage({ id, labels: r.labels, hist: r.hist });
        } catch (e) {
            parentPort.postMessage({ id, error: e?.message ?? String(e) });
        }
    });
}
