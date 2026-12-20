export const ACTIVITY_CURRENT_MS = 15000;
export const ACTIVITY_RECENT_MS = 120000;
export const ACTIVITY_SCENES = Object.freeze(['none', 'game', 'phone']);
export function validateActivityReport(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !['action', 'scene', 'sequence', 'event', 'visible'].includes(key)) ||
      value.action !== 'report-activity' || !ACTIVITY_SCENES.includes(value.scene) || !Number.isSafeInteger(value.sequence) || value.sequence < 0 ||
      !['visible', 'hidden'].includes(value.event) || typeof value.visible !== 'boolean' ||
      (value.event === 'visible') !== value.visible || (!value.visible && value.scene !== 'none')) throw new Error('Invalid companion activity report.');
}
// A renderer receipt proves only a fictional on-screen scene. It is never sensor,
// browser, gameplay, microphone or chat-context evidence.
export function createCompanionActivity({ now = Date.now } = {}) {
  let current = null, recent = null;
  return {
    clear() { current = null; recent = null; },
    report(scene) {
      if (!ACTIVITY_SCENES.includes(scene)) throw new Error('Invalid fictional companion scene.');
      const receivedAt = now();
      if (scene === 'none') current = null;
      else current = recent = { scene, receivedAt };
    },
    snapshot() {
      const time = now();
      if (current && time - current.receivedAt >= ACTIVITY_CURRENT_MS) current = null;
      if (recent && time - recent.receivedAt >= ACTIVITY_RECENT_MS) recent = null;
      const shape = item => item ? { scene: item.scene, ageMs: Math.max(0, time - item.receivedAt) } : null;
      return { fictional: true, source: 'visible-companion-renderer', current: shape(current), recent: shape(recent) };
    },
  };
}

export function modelActivitySnapshot(value) {
  const scene = entry => entry && ['game', 'phone'].includes(entry.scene) && Number.isFinite(entry.ageMs) && entry.ageMs >= 0 && entry.ageMs < ACTIVITY_RECENT_MS
    ? { scene: entry.scene, ageMs: entry.ageMs } : null;
  const current = scene(value?.current), recent = scene(value?.recent);
  return { fictional: true, source: 'visible-companion-renderer', current: current?.ageMs < ACTIVITY_CURRENT_MS ? current : null, recent };
}
