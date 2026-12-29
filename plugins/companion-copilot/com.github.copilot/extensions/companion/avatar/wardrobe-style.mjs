// Shared Companion Style model, SVG aura motifs, SVG coat tinting, and canvas aura renderer.
// Kept dependency-free so it runs identically in Antigravity, Codex, and GitHub Copilot plugins.

export const WARDROBE_ACCENTS = Object.freeze([
  { id: 'forest', label: 'Forest', primary: '#204d38', light: '#4d8b6b', dark: '#143325', ring: '#4fae78' },
  { id: 'berry', label: 'Berry', primary: '#b23a55', light: '#de6b85', dark: '#752136', ring: '#ef6c8a' },
  { id: 'gold', label: 'Gold', primary: '#c88f1d', light: '#f4c558', dark: '#875b0d', ring: '#ffd24c' },
  { id: 'sky', label: 'Sky', primary: '#2d76b3', light: '#66aee6', dark: '#1a4c78', ring: '#63b8ff' },
  { id: 'plum', label: 'Plum', primary: '#6f428f', light: '#a375c4', dark: '#482661', ring: '#b988e0' },
  { id: 'coral', label: 'Coral', primary: '#d45e3d', light: '#f49072', dark: '#943a21', ring: '#ff8f6b' },
  { id: 'teal', label: 'Teal', primary: '#1a7f85', light: '#57bfc4', dark: '#105357', ring: '#45c7ce' },
  { id: 'charcoal', label: 'Slate', primary: '#3d4852', light: '#6d7b88', dark: '#232a31', ring: '#8a9aa8' },
]);

export const WARDROBE_COATS = Object.freeze([
  { id: 'default', label: 'Natural', swatch: 'linear-gradient(135deg, #f3e8d2 0%, #c8b698 100%)', cssFilter: '' },
  { id: 'warm', label: 'Golden', swatch: 'linear-gradient(135deg, #ffe3a6 0%, #dfa145 100%)', cssFilter: 'sepia(0.36) saturate(1.42) brightness(1.04)' },
  { id: 'ginger', label: 'Ginger', swatch: 'linear-gradient(135deg, #ffd1a3 0%, #d46d34 100%)', cssFilter: 'sepia(0.48) hue-rotate(-14deg) saturate(1.65) brightness(0.99)' },
  { id: 'cool', label: 'Frost', swatch: 'linear-gradient(135deg, #e1f2fc 0%, #83b4d8 100%)', cssFilter: 'sepia(0.34) hue-rotate(175deg) saturate(1.24) brightness(1.05)' },
  { id: 'midnight', label: 'Midnight', swatch: 'linear-gradient(135deg, #525e7a 0%, #242b3d 100%)', cssFilter: 'brightness(0.72) contrast(1.14) sepia(0.22) hue-rotate(192deg) saturate(1.18)' },
  { id: 'cream', label: 'Cream', swatch: 'linear-gradient(135deg, #fffdf6 0%, #e7decb 100%)', cssFilter: 'brightness(1.13) saturate(0.62) sepia(0.18)' },
  { id: 'rosy', label: 'Blossom', swatch: 'linear-gradient(135deg, #fcd8e2 0%, #de8ba4 100%)', cssFilter: 'sepia(0.36) hue-rotate(-40deg) saturate(1.48) brightness(1.04)' },
  { id: 'lavender', label: 'Lavender', swatch: 'linear-gradient(135deg, #e8dcf8 0%, #a586d6 100%)', cssFilter: 'sepia(0.34) hue-rotate(232deg) saturate(1.28) brightness(1.03)' },
  { id: 'mint', label: 'Mint', swatch: 'linear-gradient(135deg, #daf4e8 0%, #6fc29f 100%)', cssFilter: 'sepia(0.42) hue-rotate(102deg) saturate(0.88) brightness(1.04)' },
]);

export const WARDROBE_AURAS = Object.freeze([
  { id: 'none', label: 'Clean', source: 'starter', reaction: 'pet' },
  { id: 'stars', label: 'Starlight', source: 'starter', reaction: 'cheer' },
  { id: 'hearts', label: 'Cozy Hearts', source: 'starter', reaction: 'pet' },
  { id: 'leaves', label: 'Breeze Leaves', source: 'starter', reaction: 'pet' },
  { id: 'bubbles', label: 'Shimmer Bubbles', source: 'starter', reaction: 'jam' },
  { id: 'code-sparks', label: '</> Runes', source: 'milestone', unlockKey: 'connectedTool', unlockHint: 'Connect Codex, Copilot, or Antigravity', reaction: 'jam' },
  { id: 'fireflies', label: 'Fireflies', source: 'milestone', unlockKey: 'playedMatch', unlockHint: 'Play a match or duel', reaction: 'pet' },
  { id: 'confetti', label: 'Royale Confetti', source: 'milestone', unlockKey: 'enteredRoyale', unlockHint: 'Enter a Weekly Royale', reaction: 'cheer' },
  { id: 'podium-glow', label: 'Podium Glow', source: 'milestone', unlockKey: 'podiumFinish', unlockHint: 'Finish Top 3 in a Royale', reaction: 'cheer' },
  { id: 'champion-halo', label: 'Champion Halo', source: 'milestone', unlockKey: 'wonMatch', unlockHint: 'Win a match or Royale', reaction: 'cheer' },
]);

export const WARDROBE_ACCENT_IDS = Object.freeze(WARDROBE_ACCENTS.map(i => i.id));
export const WARDROBE_COAT_IDS = Object.freeze(WARDROBE_COATS.map(i => i.id));
export const WARDROBE_AURA_IDS = Object.freeze(WARDROBE_AURAS.map(i => i.id));

const ACCENT_MAP = new Map(WARDROBE_ACCENTS.map(i => [i.id, i]));
const COAT_MAP = new Map(WARDROBE_COATS.map(i => [i.id, i]));
const AURA_IDS = new Set(WARDROBE_AURA_IDS);
const INK = '#2b241d';
const SVG_NS = 'http://www.w3.org/2000/svg';

export const DEFAULT_WARDROBE = Object.freeze({
  accent: 'forest',
  coat: 'default',
  aura: 'none',
});

export function normalizeWardrobe(raw) {
  const input = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
  return {
    accent: typeof input?.accent === 'string' && ACCENT_MAP.has(input.accent) ? input.accent : 'forest',
    coat: typeof input?.coat === 'string' && COAT_MAP.has(input.coat) ? input.coat : 'default',
    aura: typeof input?.aura === 'string' && AURA_IDS.has(input.aura) ? input.aura : 'none',
  };
}

export function wardrobeEquals(a, b) {
  const wa = normalizeWardrobe(a);
  const wb = normalizeWardrobe(b);
  return wa.accent === wb.accent && wa.coat === wb.coat && wa.aura === wb.aura;
}

export function hasActiveWardrobe(raw) {
  const w = normalizeWardrobe(raw);
  return w.accent !== 'forest' || w.coat !== 'default' || w.aura !== 'none';
}

export function toCompactWardrobe(raw) {
  const w = normalizeWardrobe(raw);
  const out = {};
  if (w.accent !== 'forest') out.accent = w.accent;
  if (w.coat !== 'default') out.coat = w.coat;
  if (w.aura !== 'none') out.aura = w.aura;
  return Object.keys(out).length > 0 ? out : null;
}

export function getAccentPalette(accentId) {
  return (typeof accentId === 'string' && ACCENT_MAP.get(accentId)) || WARDROBE_ACCENTS[0];
}

export function getCoatStyle(coatId) {
  return (typeof coatId === 'string' && COAT_MAP.get(coatId)) || WARDROBE_COATS[0];
}

export function isWardrobeAuraUnlocked(item, ctx) {
  if (!item || item.source === 'starter') return true;
  if (!ctx || !item.unlockKey) return false;
  switch (item.unlockKey) {
    case 'connectedTool':
      return Boolean(ctx.connectedTool || (Array.isArray(ctx.harnesses) && ctx.harnesses.length > 0));
    case 'enteredRoyale':
      return Boolean(ctx.enteredRoyale || ctx.playedMatch);
    case 'playedMatch':
      return Boolean(ctx.playedMatch || ctx.wonMatch || ctx.podiumFinish);
    case 'podiumFinish':
      return Boolean(ctx.podiumFinish || ctx.wonMatch);
    case 'wonMatch':
      return Boolean(ctx.wonMatch);
    default:
      return false;
  }
}

export function describeWardrobeSummary(raw) {
  const w = normalizeWardrobe(raw);
  const parts = [];
  if (w.coat !== 'default') parts.push(`${getCoatStyle(w.coat).label} coat`);
  if (w.accent !== 'forest') parts.push(`${getAccentPalette(w.accent).label} glow`);
  const aura = WARDROBE_AURAS.find(i => i.id === w.aura && i.id !== 'none');
  if (aura) parts.push(`${aura.label} aura`);
  return parts.length > 0 ? parts.join(' · ') : null;
}

function star4Path(cx, cy, r) {
  const inner = r * 0.34;
  return `M${cx} ${cy - r} Q${cx + inner} ${cy - inner} ${cx + r} ${cy} Q${cx + inner} ${cy + inner} ${cx} ${cy + r} Q${cx - inner} ${cy + inner} ${cx - r} ${cy} Q${cx - inner} ${cy - inner} ${cx} ${cy - r} Z`;
}

function heartPath(cx, cy, s) {
  return `M${cx} ${cy + s * 0.9} C${cx - s * 1.4} ${cy + s * 0.1} ${cx - s * 1.15} ${cy - s * 0.95} ${cx} ${cy - s * 0.25} C${cx + s * 1.15} ${cy - s * 0.95} ${cx + s * 1.4} ${cy + s * 0.1} ${cx} ${cy + s * 0.9} Z`;
}

function leafSvg(cx, cy, s, rot, fill) {
  return `<g transform="translate(${cx} ${cy}) rotate(${rot})">`
    + `<path d="M${-s} ${s * 0.2} C${-s * 0.6} ${-s * 0.9} ${s * 0.7} ${-s * 0.85} ${s * 1.05} ${-s * 0.05} C${s * 0.45} ${s * 0.9} ${-s * 0.55} ${s * 0.85} ${-s} ${s * 0.2} Z" fill="${fill}" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"/>`
    + `<path d="M${-s * 0.8} ${s * 0.15} L${s * 0.65} ${-s * 0.05}" stroke="#3e5e2e" stroke-width="0.9" stroke-linecap="round"/>`
    + '</g>';
}

function bubbleSvg(cx, cy, r, color) {
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}" fill-opacity="0.22" stroke="${color}" stroke-width="1.4"/>`
    + `<circle cx="${cx - r * 0.34}" cy="${cy - r * 0.34}" r="${r * 0.24}" fill="#fffdf7" fill-opacity="0.92"/>`;
}

function crownGlyphSvg(cx, cy, s) {
  return `<g transform="translate(${cx} ${cy})">`
    + `<path d="M${-s} ${s * 0.45} L${-s * 1.15} ${-s * 0.55} L${-s * 0.42} 0 L0 ${-s * 0.95} L${s * 0.42} 0 L${s * 1.15} ${-s * 0.55} L${s} ${s * 0.45} Z" fill="#ffd24c" stroke="#7c4e12" stroke-width="1.35" stroke-linejoin="round"/>`
    + `<circle cx="0" cy="${s * 0.22}" r="${s * 0.15}" fill="#e65344"/>`
    + '</g>';
}

function renderAuraMotifs(auraId, a) {
  switch (auraId) {
    case 'stars':
      return `<path d="${star4Path(16, 22, 6.2)}" fill="#ffd24c" stroke="#8a5e14" stroke-width="1.1"/>`
        + `<path d="${star4Path(84, 18, 7.2)}" fill="${a.light}" stroke="${a.dark}" stroke-width="1.1"/>`
        + `<path d="${star4Path(88, 66, 4.8)}" fill="#ffe894" stroke="#8a5e14" stroke-width="1"/>`
        + `<path d="${star4Path(12, 68, 5.2)}" fill="${a.ring}" stroke="${a.dark}" stroke-width="1"/>`
        + '<circle cx="28" cy="10" r="2.2" fill="#ffe68c"/>'
        + `<circle cx="72" cy="88" r="2" fill="${a.light}"/>`;
    case 'hearts':
      return `<path d="${heartPath(15, 22, 5.2)}" fill="#f2728e" stroke="#7d253b" stroke-width="1.1"/>`
        + `<path d="${heartPath(85, 20, 6)}" fill="${a.ring}" stroke="${a.dark}" stroke-width="1.1"/>`
        + `<path d="${heartPath(88, 68, 4.2)}" fill="#ffb1c4" stroke="#7d253b" stroke-width="1"/>`
        + `<path d="${heartPath(12, 66, 4.2)}" fill="${a.light}" stroke="${a.dark}" stroke-width="1"/>`;
    case 'leaves':
      return leafSvg(14, 24, 6.2, -28, '#88c95e')
        + leafSvg(86, 20, 6.6, 24, '#e9a23b')
        + leafSvg(88, 72, 5.2, 130, '#6db852')
        + leafSvg(13, 68, 5.2, -135, a.light);
    case 'bubbles':
      return bubbleSvg(15, 24, 6.2, a.ring)
        + bubbleSvg(85, 19, 7.2, '#7fd4f4')
        + bubbleSvg(88, 68, 5, a.light)
        + bubbleSvg(14, 69, 4.6, '#9be0ff')
        + bubbleSvg(29, 10, 3.2, '#fffdf7');
    case 'code-sparks':
      return `<text x="12" y="25" font-family="ui-monospace, Consolas, monospace" font-size="11" font-weight="800" fill="${a.primary}" stroke="#fffdf7" stroke-width="2.4" paint-order="stroke">&lt;/&gt;</text>`
        + `<text x="77" y="23" font-family="ui-monospace, Consolas, monospace" font-size="11.5" font-weight="800" fill="${a.dark}" stroke="#fffdf7" stroke-width="2.4" paint-order="stroke">{}</text>`
        + `<path d="${star4Path(87, 68, 4.5)}" fill="${a.ring}"/>`
        + `<path d="${star4Path(13, 70, 4.2)}" fill="#ffd24c"/>`;
    case 'fireflies':
      return [[16, 24, 6], [84, 18, 6.6], [88, 64, 5.2], [12, 66, 5.4], [28, 9, 4.2], [75, 86, 4.4]]
        .map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#ffe16a" fill-opacity="0.34"/>`
          + `<circle cx="${x}" cy="${y}" r="${(r * 0.44).toFixed(1)}" fill="#fff8c4" stroke="#b98614" stroke-width="0.9"/>`)
        .join('');
    case 'confetti':
      return `<rect x="11" y="18" width="8" height="3.8" rx="1.6" transform="rotate(-32 15 20)" fill="${a.ring}"/>`
        + '<rect x="81" y="15" width="9" height="4" rx="1.6" transform="rotate(28 85 17)" fill="#ffd24c"/>'
        + '<rect x="83" y="64" width="8" height="3.8" rx="1.6" transform="rotate(-24 87 66)" fill="#63b8ff"/>'
        + '<rect x="8" y="62" width="7.5" height="3.6" rx="1.6" transform="rotate(36 12 64)" fill="#f2728e"/>'
        + '<circle cx="27" cy="10" r="2.8" fill="#77c772"/>'
        + `<circle cx="72" cy="87" r="2.6" fill="${a.light}"/>`
        + '<circle cx="91" cy="40" r="2.2" fill="#ffd24c"/>';
    case 'podium-glow':
      return '<circle cx="50" cy="50" r="46" fill="none" stroke="#ffd24c" stroke-width="2" stroke-dasharray="6 5" opacity="0.72"/>'
        + `<path d="${star4Path(14, 18, 6.8)}" fill="#ffd24c" stroke="#8a5e14" stroke-width="1"/>`
        + `<path d="${star4Path(86, 18, 6.8)}" fill="#ffd24c" stroke="#8a5e14" stroke-width="1"/>`
        + `<path d="${star4Path(50, 4, 5.2)}" fill="${a.ring}" stroke="${a.dark}" stroke-width="0.9"/>`;
    case 'champion-halo':
      return '<ellipse cx="50" cy="8" rx="17" ry="4" fill="none" stroke="#ffd24c" stroke-width="2.4" opacity="0.88"/>'
        + crownGlyphSvg(50, 8, 6.2)
        + `<path d="${star4Path(15, 22, 6.5)}" fill="#ffd24c" stroke="#7c4e12" stroke-width="1"/>`
        + `<path d="${star4Path(85, 22, 6.5)}" fill="#ffd24c" stroke="#7c4e12" stroke-width="1"/>`
        + `<path d="${star4Path(89, 68, 4.8)}" fill="${a.ring}"/>`
        + `<path d="${star4Path(11, 68, 4.8)}" fill="${a.ring}"/>`;
    default:
      return '';
  }
}

export function renderIllustratedAuraSvg(wardrobe, viewBox) {
  const w = normalizeWardrobe(wardrobe);
  if (w.aura === 'none') return '';
  const parts = (viewBox || '0 0 400 400').trim().split(/\s+/).map(Number);
  const [vx = 0, vy = 0, vw = 400, vh = 400] = parts.length === 4 && parts.every(Number.isFinite) ? parts : [0, 0, 400, 400];
  const size = Math.min(vw, vh) * 1.02;
  const tx = vx + (vw - size) / 2;
  const ty = vy + (vh - size) / 2;
  return `<g transform="translate(${tx.toFixed(1)} ${ty.toFixed(1)}) scale(${(size / 100).toFixed(3)})">${renderAuraMotifs(w.aura, getAccentPalette(w.accent))}</g>`;
}

export function renderAuraPreviewSvg(auraId, accentId) {
  const a = getAccentPalette(accentId);
  if (auraId === 'none') {
    return {
      viewBox: '-30 -24 60 48',
      innerSvg: '<circle cx="0" cy="0" r="15" fill="none" stroke="#8a968b" stroke-width="2.8" stroke-dasharray="5 4"/>'
        + '<path d="M-9 9 L9 -9" stroke="#8a968b" stroke-width="2.8" stroke-linecap="round"/>',
    };
  }
  switch (auraId) {
    case 'stars':
      return {
        viewBox: '0 0 100 72',
        innerSvg: `<path d="${star4Path(30, 38, 17)}" fill="#ffd24c" stroke="#8a5e14" stroke-width="2.2"/>`
          + `<path d="${star4Path(67, 25, 19)}" fill="${a.light}" stroke="${a.dark}" stroke-width="2.2"/>`
          + `<path d="${star4Path(72, 54, 10)}" fill="#ffe894" stroke="#8a5e14" stroke-width="1.8"/>`,
      };
    case 'hearts':
      return {
        viewBox: '0 0 100 72',
        innerSvg: `<path d="${heartPath(32, 42, 13.5)}" fill="#f2728e" stroke="#7d253b" stroke-width="2.2"/>`
          + `<path d="${heartPath(68, 28, 15)}" fill="${a.ring}" stroke="${a.dark}" stroke-width="2.2"/>`,
      };
    case 'leaves':
      return {
        viewBox: '0 0 100 72',
        innerSvg: leafSvg(34, 42, 15, -24, '#88c95e') + leafSvg(68, 28, 15.5, 26, '#e9a23b'),
      };
    case 'bubbles':
      return {
        viewBox: '0 0 100 72',
        innerSvg: bubbleSvg(34, 42, 15, a.ring) + bubbleSvg(66, 28, 16, '#7fd4f4') + bubbleSvg(52, 56, 7.5, a.light),
      };
    case 'code-sparks':
      return {
        viewBox: '0 0 100 72',
        innerSvg: `<text x="50" y="45" text-anchor="middle" font-family="ui-monospace, Consolas, monospace" font-size="28" font-weight="800" fill="${a.primary}">&lt;/&gt;</text>`
          + `<path d="${star4Path(18, 20, 8)}" fill="#ffd24c"/>`
          + `<path d="${star4Path(84, 52, 7)}" fill="${a.ring}"/>`,
      };
    case 'fireflies':
      return {
        viewBox: '0 0 100 72',
        innerSvg: [[28, 42, 16], [68, 26, 17], [58, 54, 10]].map(([x, y, r]) =>
          `<circle cx="${x}" cy="${y}" r="${r}" fill="#ffe16a" fill-opacity="0.38"/>`
          + `<circle cx="${x}" cy="${y}" r="${r * 0.45}" fill="#fff8c4" stroke="#b98614" stroke-width="1.8"/>`,
        ).join(''),
      };
    case 'confetti':
      return {
        viewBox: '0 0 100 72',
        innerSvg: `<rect x="18" y="20" width="22" height="9" rx="4" transform="rotate(-28 29 24)" fill="${a.ring}"/>`
          + '<rect x="58" y="16" width="24" height="9.5" rx="4" transform="rotate(24 70 21)" fill="#ffd24c"/>'
          + '<rect x="44" y="44" width="22" height="9" rx="4" transform="rotate(-18 55 48)" fill="#63b8ff"/>'
          + '<circle cx="24" cy="54" r="6" fill="#77c772"/>'
          + '<circle cx="80" cy="48" r="5.5" fill="#f2728e"/>',
      };
    case 'podium-glow':
      return {
        viewBox: '0 0 100 72',
        innerSvg: '<circle cx="50" cy="36" r="24" fill="none" stroke="#ffd24c" stroke-width="4" stroke-dasharray="10 7"/>'
          + `<path d="${star4Path(50, 36, 18)}" fill="#ffd24c" stroke="#8a5e14" stroke-width="2"/>`,
      };
    case 'champion-halo':
      return {
        viewBox: '0 0 100 72',
        innerSvg: '<ellipse cx="50" cy="48" rx="30" ry="8" fill="none" stroke="#ffd24c" stroke-width="4.5"/>'
          + crownGlyphSvg(50, 34, 16)
          + `<path d="${star4Path(20, 22, 8)}" fill="${a.ring}"/>`
          + `<path d="${star4Path(80, 22, 8)}" fill="${a.ring}"/>`,
      };
    default:
      return { viewBox: '0 0 100 72', innerSvg: '' };
  }
}

const tintedBySvg = new WeakMap();

export const COAT_FILTER_CSS = WARDROBE_COATS
  .filter(c => c.cssFilter)
  .map(c => `[data-coat-tint="${c.id}"] { filter: ${c.cssFilter}; }`)
  .join('\n');

export function syncSvgAura(avatar, wardrobe, doc) {
  const svg = avatar?.svg;
  if (!svg) return;
  const w = normalizeWardrobe(wardrobe);
  const existing = svg.querySelector?.(':scope > g.wardrobe-aura') ?? null;
  if (w.aura === 'none') {
    existing?.remove?.();
    return;
  }
  const vb = svg.getAttribute?.('viewBox') || '0 0 400 400';
  const key = `${w.aura}|${w.accent}|${vb}`;
  if (existing && existing.dataset?.auraKey === key) return;
  existing?.remove?.();
  const markup = renderIllustratedAuraSvg(w, vb);
  if (!markup) return;
  const ownerDoc = doc || svg.ownerDocument || globalThis.document;
  if (!ownerDoc?.createElementNS) return;
  const g = ownerDoc.createElementNS(SVG_NS, 'g');
  g.setAttribute('class', 'wardrobe-aura');
  g.setAttribute('aria-hidden', 'true');
  g.dataset.auraKey = key;
  g.insertAdjacentHTML('beforeend', markup);
  svg.appendChild(g);
}

export function applySvgWardrobe(avatar, wardrobe, doc) {
  const svg = avatar?.svg;
  if (!svg) return;
  const w = normalizeWardrobe(wardrobe);
  const prevTinted = tintedBySvg.get(svg);
  if (prevTinted) {
    for (const el of prevTinted) {
      el?.removeAttribute?.('data-coat-tint');
    }
  }
  const nextTinted = new Set();
  const headRoot = avatar.face?.head ?? avatar.headElement ?? avatar.parts?.head ?? null;
  const coatFilter = getCoatStyle(w.coat).cssFilter || '';
  if (coatFilter) {
    const skip = el => {
      if (!el || typeof el.setAttribute !== 'function') return true;
      const tag = el.tagName?.toLowerCase?.();
      if (tag === 'defs' || tag === 'style' || tag === 'title' || tag === 'desc') return true;
      if (el.getAttribute?.('data-part') === 'shadow') return true;
      if (el.hasAttribute?.('data-mark')) return true;
      if (el === avatar.anchors?.headwear || el === avatar.anchors?.plaster) return true;
      const cls = el.classList;
      if (cls?.contains?.('wardrobe-aura') || cls?.contains?.('season-head') || cls?.contains?.('battle-plaster')) return true;
      return false;
    };
    const tintChildren = parent => {
      if (!parent?.children) return;
      for (const child of parent.children) {
        if (child === headRoot) {
          tintChildren(headRoot);
          continue;
        }
        if (skip(child)) continue;
        child.setAttribute('data-coat-tint', w.coat);
        nextTinted.add(child);
      }
    };
    const rootLayer = avatar.figure ?? svg;
    tintChildren(rootLayer);
    if (headRoot && !rootLayer?.contains?.(headRoot)) {
      tintChildren(headRoot);
    }
  }
  tintedBySvg.set(svg, nextTinted);
  syncSvgAura(avatar, w, doc);
}

function drawStar4(ctx, x, y, r) {
  const ir = r * 0.34;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x + ir, y - ir, x + r, y);
  ctx.quadraticCurveTo(x + ir, y + ir, x, y + r);
  ctx.quadraticCurveTo(x - ir, y + ir, x - r, y);
  ctx.quadraticCurveTo(x - ir, y - ir, x, y - r);
  ctx.closePath();
}

function drawHeart(ctx, x, y, s) {
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.9);
  ctx.bezierCurveTo(x - s * 1.4, y + s * 0.1, x - s * 1.15, y - s * 0.95, x, y - s * 0.25);
  ctx.bezierCurveTo(x + s * 1.15, y - s * 0.95, x + s * 1.4, y + s * 0.1, x, y + s * 0.9);
  ctx.closePath();
}

export function drawCanvasAura(ctx, wardrobe, opts) {
  const w = normalizeWardrobe(wardrobe);
  if (w.aura === 'none') return;
  const a = getAccentPalette(w.accent);
  const t = opts.t ?? 0;
  const s = opts.scale ?? 1;

  ctx.save();
  ctx.filter = 'none';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const slots = [
    [-0.92, -0.58, 0],
    [0.92, -0.62, 1.3],
    [0.96, 0.32, 2.5],
    [-0.94, 0.30, 3.8],
    [-0.44, -0.98, 4.9],
    [0.48, -0.94, 5.7],
  ];

  if (w.aura === 'podium-glow' || w.aura === 'champion-halo') {
    ctx.save();
    ctx.strokeStyle = '#ffd24c';
    ctx.globalAlpha = 0.56 + 0.16 * Math.sin(t * 2.2);
    ctx.lineWidth = Math.max(1.8, 2.8 * s);
    ctx.setLineDash([7 * s, 6 * s]);
    ctx.beginPath();
    ctx.ellipse(opts.cx, opts.cy, opts.rx * 1.04, opts.ry * 0.96, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  if (w.aura === 'champion-halo') {
    const bob = Math.sin(t * 2.4) * 3.5 * s;
    const kx = opts.cx;
    const ky = opts.cy - opts.ry * 1.04 + bob;
    const cs = 11 * s;
    ctx.fillStyle = '#ffd24c';
    ctx.strokeStyle = '#7c4e12';
    ctx.lineWidth = Math.max(1.2, 1.8 * s);
    ctx.beginPath();
    ctx.moveTo(kx - cs, ky + cs * 0.45);
    ctx.lineTo(kx - cs * 1.15, ky - cs * 0.55);
    ctx.lineTo(kx - cs * 0.42, ky);
    ctx.lineTo(kx, ky - cs * 0.95);
    ctx.lineTo(kx + cs * 0.42, ky);
    ctx.lineTo(kx + cs * 1.15, ky - cs * 0.55);
    ctx.lineTo(kx + cs, ky + cs * 0.45);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  for (let i = 0; i < slots.length; i += 1) {
    const [dx, dy, ph] = slots[i];
    const bob = Math.sin(t * 1.9 + ph) * 4.2 * s;
    const sway = Math.cos(t * 1.2 + ph) * 2.6 * s;
    const pulse = 0.85 + 0.18 * Math.sin(t * 2.8 + ph * 1.3);
    const x = opts.cx + dx * opts.rx + sway;
    const y = opts.cy + dy * opts.ry + bob;

    if (w.aura === 'stars' || w.aura === 'podium-glow' || w.aura === 'champion-halo') {
      const r = (i % 2 === 0 ? 8.5 : 10) * s * pulse;
      ctx.fillStyle = i % 2 === 0 ? '#ffd24c' : a.light;
      ctx.strokeStyle = i % 2 === 0 ? '#8a5e14' : a.dark;
      ctx.lineWidth = Math.max(1, 1.4 * s);
      drawStar4(ctx, x, y, r);
      ctx.fill();
      ctx.stroke();
    } else if (w.aura === 'hearts' && i < 4) {
      ctx.fillStyle = i % 2 === 0 ? '#f2728e' : a.ring;
      ctx.strokeStyle = i % 2 === 0 ? '#7d253b' : a.dark;
      ctx.lineWidth = Math.max(1, 1.4 * s);
      drawHeart(ctx, x, y, 7.2 * s * pulse);
      ctx.fill();
      ctx.stroke();
    } else if (w.aura === 'leaves' && i < 4) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.sin(t * 1.5 + ph) * 0.4 + i * 0.9);
      const ls = 8.5 * s;
      ctx.fillStyle = ['#88c95e', '#e9a23b', '#6db852', a.light][i];
      ctx.strokeStyle = INK;
      ctx.lineWidth = Math.max(1, 1.4 * s);
      ctx.beginPath();
      ctx.ellipse(0, 0, ls, ls * 0.52, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (w.aura === 'bubbles' && i < 5) {
      const r = (i % 2 === 0 ? 8 : 6.5) * s * pulse;
      ctx.fillStyle = i % 2 === 0 ? a.ring : '#7fd4f4';
      ctx.globalAlpha = 0.28;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = i % 2 === 0 ? a.ring : '#59b9e6';
      ctx.lineWidth = Math.max(1.2, 1.6 * s);
      ctx.stroke();
      ctx.fillStyle = '#fffdf7';
      ctx.beginPath();
      ctx.arc(x - r * 0.34, y - r * 0.34, r * 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    } else if (w.aura === 'code-sparks' && i < 4) {
      if (i < 2) {
        ctx.font = `800 ${Math.round(13 * s)}px ui-monospace, Consolas, monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.strokeStyle = '#fffdf7';
        ctx.lineWidth = Math.max(2, 3.2 * s);
        const token = i === 0 ? '</>' : '{}';
        ctx.strokeText(token, x, y);
        ctx.fillStyle = i === 0 ? a.primary : a.dark;
        ctx.fillText(token, x, y);
      } else {
        ctx.fillStyle = i === 2 ? a.ring : '#ffd24c';
        drawStar4(ctx, x, y, 6 * s * pulse);
        ctx.fill();
      }
    } else if (w.aura === 'fireflies') {
      const glow = 0.28 + 0.24 * Math.sin(t * 3.1 + ph);
      ctx.fillStyle = '#ffe16a';
      ctx.globalAlpha = glow;
      ctx.beginPath();
      ctx.arc(x, y, 10 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#fff9c8';
      ctx.strokeStyle = '#b98614';
      ctx.lineWidth = Math.max(0.9, 1.1 * s);
      ctx.beginPath();
      ctx.arc(x, y, 4 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (w.aura === 'confetti') {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(t * 1.4 + ph);
      ctx.fillStyle = [a.ring, '#ffd24c', '#63b8ff', '#f2728e', '#77c772', a.light][i];
      ctx.fillRect(-5 * s, -2.5 * s, 10 * s, 5 * s);
      ctx.restore();
    }
  }

  ctx.restore();
}
