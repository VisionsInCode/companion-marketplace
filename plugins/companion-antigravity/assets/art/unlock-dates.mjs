// Hosts supply their own thresholds and local calendar day. A legacy unlock has no known date.
export function unlockDates(previous, before, after, day, thresholds) {
  const dates = previous && typeof previous === 'object' && !Array.isArray(previous) ? {...previous} : {};
  for (const [id, at] of Object.entries(thresholds)) {
    if (before < at && after >= at && !Object.hasOwn(dates, id)) dates[id] = day;
  }
  return dates;
}

export function visibleDates(dates, bond, thresholds) {
  const result = {};
  for (const [id, at] of Object.entries(thresholds)) {
    const day = dates?.[id];
    if (bond < at || typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
    const parsed = new Date(day + 'T00:00:00Z');
    if (Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === day) result[id] = day;
  }
  return result;
}
