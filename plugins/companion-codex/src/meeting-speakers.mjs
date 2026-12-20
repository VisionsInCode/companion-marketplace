const enoughForNewGroup = 1.97; // The pinned worker measures speech in 30 ms frames.
const maxGroups = 12;
const embedTimeoutMs = 3500;

const dot = (a, b) => a.reduce((score, value, index) => score + value * b[index], 0);
function normalized(vector) {
  if (!Array.isArray(vector) || !vector.length || vector.length > 4096 || !vector.every(Number.isFinite)) return null;
  const length = Math.sqrt(dot(vector, vector));
  return length > 0 && Number.isFinite(length) ? vector.map(value => value / length) : null;
}

export function createMeetingSpeakers(embed, { firstNumber = 1, timeoutMs = embedTimeoutMs } = {}) {
  const groups = [];
  let nextNumber = firstNumber, unavailable = !embed;
  return {
    get nextNumber() { return nextNumber; },
    async sample(audio, { signal, behind = false } = {}) {
      if (unavailable || behind || signal?.aborted || audio.length < 16000) return null;
      const deadline = AbortSignal.timeout(timeoutMs);
      const bounded = signal ? AbortSignal.any([signal, deadline]) : deadline;
      let result, onAbort;
      try {
        result = await Promise.race([
          new Promise((_, reject) => {
            onAbort = () => reject(bounded.reason);
            bounded.addEventListener('abort', onAbort, { once: true });
          }),
          embed(audio, { signal: bounded }),
        ]);
      } catch {
        if (!deadline.aborted && !signal?.aborted) unavailable = true;
        return null;
      } finally { bounded.removeEventListener('abort', onAbort); }

      const voicedSec = result?.voicedSec;
      if (result?.tooShort || !Number.isFinite(voicedSec) || voicedSec < 0.5 || voicedSec > audio.length / 32000) return null;
      const vector = normalized(result.vector);
      return vector && { voicedSec, vector };
    },
    label(sample) {
      if (!sample || (groups.length && sample.vector.length !== groups[0].vector.length)) return '?';
      const { voicedSec, vector } = sample;
      const enoughToLearn = voicedSec >= enoughForNewGroup;
      const [best, second] = groups.map(group => ({ group, score: dot(vector, group.vector) })).sort((a, b) => b.score - a.score);
      const minimumScore = enoughToLearn ? 0.58 : second ? 0.58 : 0.72;
      const winnerMargin = enoughToLearn ? 0.15 : 0.17;
      if (best && best.score >= minimumScore && (!second || best.score - second.score >= winnerMargin)) {
        // Brief matches can label a reply, but only clear longer speech can move a group.
        if (enoughToLearn && best.score >= 0.72) {
          best.group.vector = normalized(best.group.vector.map((value, index) => 0.85 * value + 0.15 * vector[index]));
        }
        return best.group.label;
      }
      if (!enoughToLearn || (best && best.score > 0.37) || groups.length >= maxGroups) return '?';
      const label = `Speaker ${nextNumber++}`;
      groups.push({ label, vector });
      return label;
    },
  };
}
