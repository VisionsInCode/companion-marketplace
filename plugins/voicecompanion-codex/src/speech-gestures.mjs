const NEGATION = /\b(?:not|no|never|nothing|cannot)\b|n['’]t\b/iu;
const RULES = [
  ['thumbdown', /\b(?:fail(?:ed|s|ing)?|(?:does|did)(?:n['’]t| not) work|broken|bad news|went wrong)\b/iu],
  ['shrug', /\b(?:not sure|(?:do|does)(?:n['’]t| not) know|no idea|maybe|perhaps|unclear|hard to say)\b/iu],
  ['thumbup', /\b(?:done|great|perfect|passed|all green|it works|fixed|excellent)\b/iu, true],
  ['namaste', /\b(?:thank you|thanks)\b/iu],
  ['handup', /\b(?:hello|hi|hey|welcome|bye|goodbye)\b/iu],
  ['ok', /\b(?:okay|ok|got it|sounds good|all right|alright)\b/iu, true],
  ['index', /\b(?:important|one thing|note that|remember|careful)\b/iu],
];

// Estimates word position from the ORIGINAL speech chunk. It never returns or
// rewrites speech text. Callers drive this plan using their AudioContext clock.
export function planSpeechGesture(text, durationMs, { lastAtMs = -Infinity, startAtMs = 0 } = {}) {
  if (typeof text !== 'string' || !text || !Number.isFinite(durationMs) || durationMs <= 0 || !Number.isFinite(startAtMs)) return null;
  const sentences = text.matchAll(/[^.!?\n]+[.!?]?/gu);
  for (const sentence of sentences) {
    const lower = sentence[0];
    for (const [name, pattern, positive] of RULES) {
      if (positive && (lower.includes('?') || NEGATION.test(lower))) continue;
      const match = pattern.exec(lower);
      if (!match) continue;
      const at = sentence.index + match.index;
      const delayMs = Math.max(0, Math.round(durationMs * at / text.length) - 200);
      if (startAtMs + delayMs - lastAtMs < 6000) continue;
      return { name, delayMs, durationMs: 2500, endMs: Math.min(durationMs, delayMs + 2500) };
    }
  }
  return null;
}
