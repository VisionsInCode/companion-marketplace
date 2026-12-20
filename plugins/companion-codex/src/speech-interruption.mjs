// Text comparison is deliberately conservative. It is not acoustic echo proof.
// Never return a rewritten utterance: accept or reject the complete raw final.
export function classifyInterruption(text, canonicalReply) {
  if (typeof text !== 'string' || typeof canonicalReply !== 'string') throw new Error('Exact candidate and canonical reply are required.');
  const tokens = value => value.normalize('NFKC').toLocaleLowerCase('und').match(/[\p{L}\p{N}]+/gu) ?? [];
  const candidate = tokens(text), reply = tokens(canonicalReply);
  if (!candidate.length || /^\s*\[(?:BLANK_AUDIO|NO_SPEECH)\]\s*$/iu.test(text)) return { accepted: false, reason: 'noise' };
  const contains = (haystack, needle) => needle.length && haystack.some((_, index) => needle.every((word, offset) => haystack[index + offset] === word));
  if (contains(reply, candidate)) return { accepted: false, reason: 'echo' };
  // Common connecting phrases are not distinctive echo evidence. Distinctive
  // canonical spans mixed with new speech remain ambiguous and are refused whole.
  const common = new Set(['a', 'an', 'and', 'are', 'as', 'at', 'be', 'but', 'by', 'can', 'could', 'do', 'for', 'from', 'have', 'i', 'if', 'in', 'is', 'it', 'me', 'my', 'of', 'on', 'or', 'that', 'the', 'then', 'this', 'to', 'was', 'we', 'what', 'will', 'with', 'would', 'you', 'your', 'att', 'av', 'de', 'den', 'det', 'du', 'en', 'ett', 'för', 'har', 'i', 'jag', 'kan', 'med', 'mig', 'och', 'om', 'på', 'som', 'till', 'vi', 'är']);
  for (let index = 0; index < candidate.length; index++) {
    const span = candidate.slice(index, index + 2);
    if (span.length === 2 && span.some(word => word.length >= 4 && !common.has(word)) && contains(reply, span)) return { accepted: false, reason: 'mixed-echo' };
  }
  if (candidate.length <= 3 && candidate.some(word => word.length >= 4 && !common.has(word) && reply.includes(word))) return { accepted: false, reason: 'ambiguous-overlap' };
  return { accepted: true, reason: 'distinct-text' };
}
