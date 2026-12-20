import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { UUID } from './contract.mjs';
import { assertLocalDestination } from './companion-core.mjs';
import { replaceJson } from './voice-core.mjs';

export const RENDERER_RESUME_PHASES = Object.freeze(['armed', 'preparing-input', 'listening', 'checking', 'transcribing']);
const markerPath = config => join(config.evidenceRoot, 'renderer-resume.json');
const sameBinding = (value, config) => value?.threadId === config.threadId && value.expectedModel === config.expectedModel && value.transcript === config.transcript;
const read = async (path, config) => {
  await assertLocalDestination(path, join(config.projectRoot, '.local'));
  if ((await stat(path)).size > 1024 * 1024) throw new Error('Resume evidence is too large.');
  return JSON.parse(await readFile(path, 'utf8'));
};

// This is a display hint for a fresh explicit start, never authority to resume
// an operation, replay speech, acknowledge recovery, or open the microphone.
export async function loadRendererResume(config) {
  if (config.verificationGrant) return null;
  try {
    let marker;
    try { marker = await read(markerPath(config), config); }
    catch (error) { if (error.code !== 'ENOENT') return null; }
    if (marker !== undefined && (!marker || typeof marker !== 'object' || Array.isArray(marker) ||
        Object.keys(marker).some(key => !['schemaVersion', 'threadId', 'expectedModel', 'transcript', 'available', 'sessionId', 'operationId'].includes(key)) ||
        marker.schemaVersion !== 1 || !sameBinding(marker, config) || marker.available !== true)) return null;
    const head = await read(join(config.evidenceRoot, 'current.json'), config);
    if (!UUID.test(head.sessionId ?? '') || !UUID.test(head.operationId ?? '') || head.mode !== false ||
        !['off', 'error'].includes(head.phase) || head.dispatchReserved !== false) return null;
    if (marker && (marker.sessionId !== head.sessionId || marker.operationId !== head.operationId)) return null;
    const directory = join(config.evidenceRoot, `operation-${head.operationId}`);
    await assertLocalDestination(directory, join(config.projectRoot, '.local'));
    const names = (await readdir(directory)).filter(name => /^stopped-[a-f0-9-]{36}\.json$/i.test(name));
    if (!names.length || names.length > 1000) return null;
    let released = false;
    for (const name of names) {
      const record = await read(join(directory, name), config), value = record.state;
      if (record.event !== 'stopped' || value?.sessionId !== head.sessionId || value.operationId !== head.operationId ||
          value.binding?.threadId !== config.threadId || value.binding.expectedModel !== config.expectedModel ||
          value.mode !== false || !['off', 'error'].includes(value.phase) || value.dispatchReserved !== false) return null;
      // A deliberate Off always wins, including legacy evidence without a
      // marker. Later plugin shutdown records may only retain the same hint.
      if (record.stopOrigin === 'user-off' || (record.fromMode === true && record.stopOrigin !== 'renderer-released')) return null;
      if (record.stopOrigin === 'renderer-released' && record.fromMode === true && RENDERER_RESUME_PHASES.includes(record.fromPhase)) released = true;
    }
    return released ? { sessionId: head.sessionId, operationId: head.operationId, stopOrigin: 'renderer-released' } : null;
  } catch { return null; }
}

export async function saveRendererResume(config, hint) {
  const path = markerPath(config);
  await assertLocalDestination(path, join(config.projectRoot, '.local'));
  await replaceJson(path, { schemaVersion: 1, threadId: config.threadId, expectedModel: config.expectedModel,
    transcript: config.transcript, available: Boolean(hint), ...(hint ? { sessionId: hint.sessionId, operationId: hint.operationId } : {}) });
}
