import { createHash } from 'node:crypto';
import { isAbsolute, join, resolve } from 'node:path';
import { KOKORO_VOICES } from './kokoro-catalog.mjs';
import { KITTEN_VOICES } from './kitten-catalog.mjs';
import { synthesizeKitten } from './kitten.mjs';
import { createKittenSetup } from './kitten-setup.mjs';
import { listVoices, synthesize } from './voice-worker.mjs';
import { listMacVoices, synthesizeMacVoice } from './macos-voice.mjs';

export function windowsVoiceId(name) { return `windows:${createHash('sha256').update(name, 'utf8').digest('hex').slice(0, 24)}`; }
export function macosVoiceId(identifier) { return `macos:${createHash('sha256').update(identifier, 'utf8').digest('hex').slice(0, 24)}`; }

// Read-only verification and installed voice enumeration are the only startup work.
// Native TTS code is loaded only inside an explicit isolated render request.
export async function createSpeechEngines(config, deps = {}) {
  if (!isAbsolute(config?.projectRoot ?? '')) throw new Error('Speech engines require an absolute project root.');
  const localRoot = join(resolve(config.projectRoot), '.local');
  const manifestPath = join(localRoot, 'kitten-deps', 'manifest.json');
  const kittenSetup = await (deps.createKittenSetup ?? createKittenSetup)({ ...config, kittenManifest: config.kittenManifest ?? manifestPath }, deps.kittenSetup);
  const macOS = (deps.platform ?? process.platform) === 'darwin';
  let windows = [], mac = [], closed = false;
  const renders = new Set();
  const catalog = () => [
    ...KOKORO_VOICES.map(voice => ({ id: voice.id, label: voice.label, engine: 'kokoro', available: !closed && Boolean(deps.kokoroAvailable?.()), language: 'en' })),
    ...KITTEN_VOICES.map(voice => ({ id: voice.id, label: voice.label, engine: 'kitten', available: !closed && kittenSetup.status().ready, language: 'en' })),
    ...windows.map(name => ({ id: windowsVoiceId(name), label: name, engine: 'windows', available: !closed, language: null })),
    ...mac.map(voice => ({ id: macosVoiceId(voice.identifier), label: voice.label, engine: 'macos', available: !closed, language: voice.language })),
  ];
  const check = async () => {
    if (closed) return catalog();
    if (macOS) mac = await (deps.listMacVoices ?? listMacVoices)();
    else {
      const result = await (deps.listVoices ?? listVoices)();
      windows = result.available && Array.isArray(result.voices) ? result.voices.filter(name =>
        typeof name === 'string' && name.length > 0 && name.length <= 256 && !/[\0\r\n]/.test(name)) : [];
      if (new Set(windows).size !== windows.length || windows.length > 128) windows = [];
    }
    await kittenSetup.check();
    return catalog();
  };
  const render = async (text, prefix, voiceId, { signal } = {}) => {
    if (closed) throw new Error('Speech engines are closed.');
    signal?.throwIfAborted();
    const voice = catalog().find(item => item.id === voiceId && item.available);
    if (!voice) throw new Error('Choose an available installed voice.');
    const controller = new AbortController(); renders.add(controller);
    const workerSignal = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
    try {
      let result;
      if (voice.engine === 'kokoro') {
        if (!deps.renderKokoro) throw new Error('The existing Kokoro renderer is unavailable.');
        result = await deps.renderKokoro(text, prefix, voiceId, { signal: workerSignal });
      } else if (voice.engine === 'kitten') {
        result = await (deps.synthesizeKitten ?? synthesizeKitten)(text, prefix, { manifestPath, localRoot, voiceId, signal: workerSignal });
      } else if (voice.engine === 'macos') {
        const selected = mac.find(item => macosVoiceId(item.identifier) === voiceId);
        if (!selected) throw new Error('The selected macOS voice is no longer available.');
        result = await (deps.synthesizeMacVoice ?? synthesizeMacVoice)(text, prefix, selected.identifier, { signal: workerSignal, localRoot });
      } else {
        const name = windows.find(item => windowsVoiceId(item) === voiceId);
        if (!name) throw new Error('The selected Windows voice is no longer available.');
        result = await (deps.synthesizeWindows ?? synthesize)(text, prefix, name, undefined, { signal: workerSignal, localRoot });
      }
      workerSignal.throwIfAborted();
      return result;
    } finally { renders.delete(controller); }
  };
  await check();
  return { catalog, check, render, kittenSetup, async close() {
    closed = true; windows = []; mac = []; for (const controller of renders) controller.abort(); await kittenSetup.close();
  } };
}
