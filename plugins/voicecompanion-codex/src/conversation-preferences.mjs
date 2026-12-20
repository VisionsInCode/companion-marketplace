export const WAKE_MODES = Object.freeze(['off', 'start', 'every']);
export const INPUT_LANGUAGES = Object.freeze(['auto', 'en-US', 'da-DK']);
export const FOLLOW_UP_MS = 30000;
const greetings = new Set(['hey', 'hi', 'hello', 'ok', 'okay', 'oh', 'so', 'hej', 'hallo', 'um', 'uh']);
const calls = new Set(['hey', 'hi', 'hello', 'hej', 'hallo']);

export function inputLanguage(value = 'auto') {
  if (!INPUT_LANGUAGES.includes(value)) throw new Error('Invalid recognition language.');
  return value;
}
export function conversationPreferences(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some(key => !['wakeMode', 'language'].includes(key)) || !WAKE_MODES.includes(value.wakeMode) || typeof value.language !== 'string') {
    throw new Error('Invalid conversation preferences.');
  }
  return { wakeMode: value.wakeMode, language: inputLanguage(value.language) };
}
// Comparison only. Never use these normalized letters as a dispatch/speech input.
const nameKey = value => {
  const letters = value.toLowerCase().replace(/[^\p{L}]/gu, '').replace(/ph/g, 'f').replace(/c/g, 'k').replace(/z/g, 's');
  return (letters.slice(0, 1) + letters.slice(1).replace(/h/g, '')).replace(/(\p{L})\1+/gu, '$1');
};
function oneEdit(a, b) {
  const left = [...a], right = [...b];
  if (Math.abs(left.length - right.length) > 1) return false;
  const grid = Array.from({ length: left.length + 1 }, (_, i) => [i, ...Array(right.length).fill(0)]);
  for (let j = 1; j <= right.length; j++) grid[0][j] = j;
  for (let i = 1; i <= left.length; i++) for (let j = 1; j <= right.length; j++) {
    grid[i][j] = Math.min(grid[i - 1][j] + 1, grid[i][j - 1] + 1, grid[i - 1][j - 1] + (left[i - 1] === right[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && left[i - 1] === right[j - 2] && left[i - 2] === right[j - 1]) grid[i][j] = Math.min(grid[i][j], grid[i - 2][j - 2] + 1);
  }
  return grid[left.length][right.length] <= 1;
}
export function detectAddress(text, name) {
  const key = nameKey(name), words = text.match(/[\p{L}\p{N}']+/gu) ?? [];
  if (!key || !words.length) return null;
  const count = Math.max(1, (name.match(/[\p{L}\p{N}']+/gu) ?? []).length), sizes = [...new Set([1, count, count + 1])];
  const match = (from, size) => {
    const heard = nameKey(words.slice(from, from + size).join(''));
    return heard === key || ([...key].length >= 4 && oneEdit(heard, key));
  };
  for (let greeting = 0; greeting <= 2 && greeting < words.length; greeting++) {
    if (greeting > 0 && !greetings.has(words[greeting - 1].toLowerCase())) break;
    for (const size of sizes) if (greeting + size <= words.length && match(greeting, size)) {
      return { nameOnly: greeting + size === words.length };
    }
  }
  for (const size of sizes) {
    const from = words.length - size;
    if (from < 1 || !match(from, size)) continue;
    let before = from;
    while (before > 0 && from - before < 2 && calls.has(words[before - 1].toLowerCase())) before--;
    return { nameOnly: before === 0 };
  }
  return null;
}

export function createWakeGate({ now = Date.now } = {}) {
  let until = null, from = null, kind = null, notice;
  const clear = () => { until = null; from = null; kind = null; notice = undefined; };
  const arm = source => { from = now(); until = from + FOLLOW_UP_MS; kind = source; };
  return {
    clear,
    snapshot() { const armed = until !== null && now() < until; return { armed, followUpUntil: armed ? until : null, ...(notice ? { notice } : {}) }; },
    completed(preferences) { if (preferences.wakeMode === 'start') arm('reply'); },
    decide(text, preferences, name, utteranceAt = now()) {
      if (preferences.wakeMode === 'off' || !nameKey(name)) { notice = 'accepted'; return { accepted: true, reason: 'gate-off' }; }
      const hit = detectAddress(text, name);
      if (hit?.nameOnly) { arm('name'); notice = 'name-acknowledged'; return { accepted: false, reason: 'name-only' }; }
      if (hit || (until !== null && utteranceAt >= from && utteranceAt < until && (preferences.wakeMode === 'start' || kind === 'name'))) {
        notice = 'accepted';
        if (preferences.wakeMode === 'start') arm('input');
        else { until = null; from = null; kind = null; }
        return { accepted: true, reason: hit ? 'addressed' : 'follow-up' };
      }
      notice = 'name-required'; return { accepted: false, reason: 'name-required' };
    },
  };
}
