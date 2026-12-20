export const APPEARANCE_SEASONS = ['auto', 'off', 'st-nicholas', 'christmas', 'lucia', 'new-year', 'valentine', 'easter', 'midsummer', 'halloween'];

// Gregorian computus gives Western Easter Sunday in the local calendar.
export function westernEaster(year) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return new Date(year, Math.floor(n / 31) - 1, n % 31 + 1);
}

// Use the computer's local calendar, without a network or location lookup.
export function seasonalAppearance(selection = 'auto', date = new Date()) {
  if (!APPEARANCE_SEASONS.includes(selection)) return 'off';
  if (selection !== 'auto') return selection;
  const month = date.getMonth(), day = date.getDate();
  if ((month === 11 && day === 31) || (month === 0 && day === 1)) return 'new-year';
  if (month === 11 && day === 6) return 'st-nicholas';
  if (month === 11 && day === 13) return 'lucia';
  if (month === 1 && day === 14) return 'valentine';
  const easter = westernEaster(date.getFullYear());
  const friday = new Date(easter), monday = new Date(easter);
  friday.setDate(easter.getDate() - 2); monday.setDate(easter.getDate() + 1);
  const today = new Date(date.getFullYear(), month, day);
  if (today >= friday && today <= monday) return 'easter';
  if (month === 11 && day <= 26) return 'christmas';
  if ((month === 9 && day >= 24) || (month === 10 && day === 1)) return 'halloween';
  if (month === 5) {
    const eve = new Date(date.getFullYear(), 5, 19);
    eve.setDate(19 + (5 - eve.getDay() + 7) % 7);
    if (day >= eve.getDate() && day <= eve.getDate() + 2) return 'midsummer';
  }
  return 'off';
}

// Decorations share the animated head's coordinate system, so a hat stays
// perched on the character when it tilts, changes view, or looks at its work.
export function seasonalHeadArt(season, animal) {
  const crown = { cat: 83, dog: 66, owl: 76, rabbit: 94, lion: 83, bear: 83, tiger: 83, panda: 83, octopus: 70, mouse: 83, penguin: 83 }[animal] ?? 83;
  const transform = `translate(200 ${crown})`;
  if (season === 'st-nicholas') return `<g transform="${transform}"><path d="M-49 5-48-47 0-89 48-47 49 5Z" fill="#c9343e" stroke="#7e2430" stroke-width="3" stroke-linejoin="round"/><path d="M-42-45 0-81 42-45M-43-3H43" fill="none" stroke="#eecb6a" stroke-width="5"/><path d="M0-61V-17M-17-43H17" fill="none" stroke="#f6d778" stroke-width="9"/><path d="M-43 8-54 42M43 8 54 42" stroke="#c9343e" stroke-width="13"/><path d="M-57 40-49 43M49 43 57 40" stroke="#eecb6a" stroke-width="5"/></g>`;
  if (season === 'christmas') {
    // Preserve the Copilot cartoon's tomteluva and crown anchors, using the
    // outline colours of the animal drawings bundled with this panel.
    const crowns = { cat: [94, '#2b2f3a'], dog: [76, '#3d2414'], owl: [86, '#3a2a1c'], rabbit: [102, '#4a4038'], lion: [82, '#4a2a12'], bear: [92, '#33200f'], tiger: [90, '#2b1a10'], panda: [92, '#2b2f3a'], octopus: [66, '#47335d'], mouse: [106, '#343447'], penguin: [86, '#233044'] };
    const [y, ink] = Object.hasOwn(crowns, animal) ? crowns[animal] : crowns.cat;
    return `<g transform="translate(200 ${y})"><path d="M-56 -2 C -46 -58 -4 -92 40 -86 C 66 -82 84 -62 90 -38 L 74 -32 C 66 -50 52 -60 36 -56 C 34 -36 46 -16 58 -2 Z" fill="#d7263d" stroke="${ink}" stroke-width="4" stroke-linejoin="round"/>
    <path d="M-30 -42 C -18 -62 6 -76 28 -77" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".3"/>
    <rect x="-66" y="-14" width="132" height="26" rx="13" fill="#fff" stroke="${ink}" stroke-width="4"/>
    <circle cx="86" cy="-34" r="14" fill="#fff" stroke="${ink}" stroke-width="4"/></g>`;
  }
  if (season === 'lucia') return `<g transform="${transform}">${[-48, -24, 0, 24, 48].map((x, i) => `<g transform="translate(${x} ${i === 0 || i === 4 ? 3 : -2})"><path d="M-5-5V-56H5V-5" fill="#fff8e8" stroke="#c7c4af" stroke-width="2"/><path d="M0-61C-14-68-4-80 0-85C9-75 12-67 0-61Z" fill="#e8a52c"/><path d="M0-65C-6-69-2-74 0-77C4-71 5-68 0-65Z" fill="#fff2a0"/></g>`).join('')}<path d="M-69 10Q0-20 69 10" fill="none" stroke="#3f7044" stroke-width="15" stroke-linecap="round"/>${[-55, -31, -7, 17, 41, 60].map((x, i) => `<ellipse cx="${x}" cy="${i % 2 ? 3 : -3}" rx="11" ry="5" transform="rotate(${i % 2 ? -25 : 25} ${x} 0)" fill="#719451"/>`).join('')}<circle cx="-32" cy="5" r="4" fill="#bf4245"/><circle cx="32" cy="5" r="4" fill="#bf4245"/></g>`;
  if (season === 'new-year') return `<g transform="${transform}"><g transform="rotate(12)"><path d="M-48 4 5-92 47 4Z" fill="#76519c" stroke="#49345e" stroke-width="3" stroke-linejoin="round"/><g fill="#f3d36e"><circle cx="-5" cy="-60" r="5"/><circle cx="13" cy="-40" r="5"/><circle cx="-24" cy="-20" r="5"/><circle cx="3" cy="-14" r="5"/><circle cx="30" cy="-8" r="4"/></g><ellipse cy="4" rx="54" ry="9" fill="#f3d36e" stroke="#b7913a" stroke-width="3"/><circle cx="5" cy="-94" r="10" fill="#e799bb" stroke="#ba668f" stroke-width="2"/></g></g>`;
  if (season === 'valentine') return `<g transform="${transform}"><path d="M-66 10Q-53-18-32-19M66 10Q53-18 32-19" fill="none" stroke="#ad4770" stroke-width="7" stroke-linecap="round"/>${[-32, 32].map(x => `<path transform="translate(${x} -26)" d="M0 8C-37-12-28-40-10-36Q-2-35 0-27Q5-38 15-36C37-32 29-6 0 8Z" fill="#d75b86" stroke="#9b385f" stroke-width="3"/>`).join('')}</g>`;
  if (season === 'easter') return `<g transform="${transform}"><ellipse cy="2" rx="40" ry="10" fill="#e5b74d" opacity=".3"/><ellipse cy="-26" rx="30" ry="29" fill="#f2cf59" stroke="#b49637" stroke-width="3"/><path d="M-7-53-13-66M0-54 2-68M7-53 14-64" stroke="#e1b541" stroke-width="5" stroke-linecap="round"/><ellipse cx="-10" cy="-31" rx="3" ry="4" fill="#40372d"/><ellipse cx="10" cy="-31" rx="3" ry="4" fill="#40372d"/><path d="M-6-22 0-14 7-22Z" fill="#dd8a35"/><path d="M-33-14-20-5-9-15 2-5 14-16 24-6 34-14Q38 18 0 18Q-37 17-33-14Z" fill="#fff6df" stroke="#c8bda1" stroke-width="3" stroke-linejoin="round"/></g>`;
  if (season === 'midsummer') return `<g transform="${transform}"><path d="M-66 9 Q0-17 66 9" fill="none" stroke="#467c45" stroke-width="12" stroke-linecap="round"/>${[-49, -24, 1, 26, 51].map((x, i) => `<g transform="translate(${x} ${i === 0 || i === 4 ? 5 : -1})"><path d="M0-12C13-19 20-2 9 4C16 17-4 22-7 9C-23 12-23-7-10-8C-9-21 6-24 0-12Z" fill="${i % 2 ? '#e5a6c4' : '#fff7dc'}"/><circle r="5" fill="#e6b73e"/></g>`).join('')}</g>`;
  if (season === 'halloween') return `<g transform="${transform}"><path d="M-48-1 0-52 39-4Z" fill="#54405f" stroke="#31273a" stroke-width="3"/><path d="M-35-15 29-14 35-4-44-3Z" fill="#db8f39"/><ellipse cy="3" rx="73" ry="12" fill="#54405f" stroke="#31273a" stroke-width="3"/><path d="M-2-47Q19-38 34-48L21-24Z" fill="#54405f" stroke="#31273a" stroke-width="3"/></g>`;
  return '';
}
