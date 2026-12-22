// Battle mark art, shared by the avatar (the plaster it wears), the trophy on the shelf behind it and the marks card.
// Original artwork in plain SVG, with no outside files. Only fixed kinds and tiers are drawn.
export const AWARD_TIERS = Object.freeze({
  gold: Object.freeze({ label: "Gold", face: "#f2c14e", rim: "#a87a12", ribbon: "#d7263d" }),
  silver: Object.freeze({ label: "Silver", face: "#dfe4ea", rim: "#7d8896", ribbon: "#2f6fd6" }),
  bronze: Object.freeze({ label: "Bronze", face: "#d9925a", rim: "#8a4f22", ribbon: "#2e8b57" }),
});
export const AWARD_KINDS = Object.freeze(["trophy", "medal"]);
const ICON_INK = "#3a2f28";
const r2 = (v) => Math.round(v * 100) / 100;

const strip = (rot, ink) => `<g transform="rotate(${rot})"><rect x="-27" y="-8.5" width="54" height="17" rx="8.5" fill="#f4cfa6" stroke="${ink}" stroke-width="3"/>
    <rect x="-8" y="-6" width="16" height="12" rx="2.5" fill="#e2a878"/>
    <g fill="#c98c5c"><circle cx="-19" cy="-2.5" r="1.5"/><circle cx="-14" cy="2.5" r="1.5"/><circle cx="14" cy="-2.5" r="1.5"/><circle cx="19" cy="2.5" r="1.5"/></g></g>`;
// A crossed plaster centred on (0, 0), in the animal's own outline colour.
export const plasterArt = (ink) => `${strip(-35, ink)}${strip(35, ink)}`;

const star = (cx, cy, outer, inner) => `M${Array.from({ length: 10 }, (_, i) => {
  const a = (-90 + 36 * i) * (Math.PI / 180), r = i % 2 ? inner : outer;
  return `${r2(cx + r * Math.cos(a))} ${r2(cy + r * Math.sin(a))}`;
}).join(" L")} Z`;

const ICONS = Object.freeze({
  plaster: () => `<g transform="translate(24 30) scale(0.62)">${plasterArt(ICON_INK)}</g>`,
  trophy: (t) => `<path d="M13 12 C4 12 4 25 14 26 M35 12 C44 12 44 25 34 26" fill="none" stroke="${t.rim}" stroke-width="3.5" stroke-linecap="round"/>
    <path d="M12 5 H36 V16 C36 27 30 33 24 33 C18 33 12 27 12 16 Z" fill="${t.face}" stroke="${ICON_INK}" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M16 9 V17 C16 22 18 26 21 28" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" opacity=".55"/>
    <path d="${star(24, 18, 5.5, 2.4)}" fill="${t.rim}"/>
    <rect x="21.5" y="32" width="5" height="8" fill="${t.face}" stroke="${ICON_INK}" stroke-width="2"/>
    <rect x="15" y="39" width="18" height="6" rx="2" fill="${t.face}" stroke="${ICON_INK}" stroke-width="2.5"/>
    <rect x="11" y="45" width="26" height="8" rx="2" fill="#7a5233" stroke="${ICON_INK}" stroke-width="2.5"/>`,
  medal: (t) => `<path d="M13 3 L20 28 L28 28 L35 3 L28 3 L24 18 L20 3 Z" fill="${t.ribbon}" stroke="${ICON_INK}" stroke-width="2.5" stroke-linejoin="round"/>
    <circle cx="24" cy="38" r="13" fill="${t.face}" stroke="${ICON_INK}" stroke-width="2.5"/>
    <circle cx="24" cy="38" r="9" fill="none" stroke="${t.rim}" stroke-width="2"/>
    <path d="${star(24, 38, 5.5, 2.4)}" fill="${t.rim}"/>`,
});

// A small picture of a mark for the shelf: a plaster, or a trophy or medal of a tier. Anything else is empty.
export function awardIcon(kind, tier) {
  if (!Object.hasOwn(ICONS, kind)) return "";
  const t = kind === "plaster" ? null : AWARD_TIERS[tier];
  if (kind !== "plaster" && !t) return "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 56" aria-hidden="true" focusable="false">${ICONS[kind](t)}</svg>`;
}

export const notebookIcon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 56" aria-hidden="true" focusable="false">
  <g transform="rotate(-5 24 52)" stroke="${ICON_INK}" stroke-width="2.2" stroke-linejoin="round">
    <rect x="10" y="13" width="28" height="39" rx="3" fill="#f4dfb3"/>
    <rect x="9" y="11" width="26" height="38" rx="3" fill="#699c91"/>
    <path d="M15 12 V47" fill="none" stroke="#3e7268" stroke-width="2"/>
    <rect x="19" y="18" width="12" height="11" rx="2" fill="#f4dfb3" stroke-width="1.4"/>
    <path d="M22 22 H28 M22 25 H26" stroke="#8d644c" stroke-width="1.1" stroke-linecap="round"/>
    <path d="M6 18 H12 M6 28 H12 M6 38 H12" stroke="#d8ad66" stroke-width="2.8" stroke-linecap="round"/>
  </g>
</svg>`;
