import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import vm from 'node:vm';

// The original MFCC/prototype classifier runs unchanged. Only the browser's
// AudioWorklet registration/port is adapted; no words or text enter analysis.
export const MODEL_SHA256 = '0358f68989b5861f9b7d18871b010fa6cbf88a53bda4954a954d8c548bbcf251';
const WORKLET_SHA256 = '2c31bb9b85d56f16ced68b64b02827237573beb7a5f6435ca8374469770a400d';
const MODEL_FILE_SHA256 = 'f70260a0b1ac7f34d50031c0bd95376edce5b5b020c4a318e35f56100726d3a3';
const MAX_BYTES = 16 * 1024 * 1024;
const MAX_SECONDS = 180;
const LEAD_MS = 90; // The reference player feeds HeadAudio 90 ms ahead.
const VISEMES = ['aa', 'E', 'I', 'O', 'U', 'PP', 'SS', 'TH', 'DD', 'FF', 'kk', 'nn', 'RR', 'CH', 'sil'];
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
let trustedAssets;

function decodePcm(wav) {
  if (!(wav instanceof Uint8Array) || wav.byteLength < 44 || wav.byteLength > MAX_BYTES) throw new Error('Lip sync requires a bounded PCM WAV.');
  const bytes = Buffer.from(wav.buffer, wav.byteOffset, wav.byteLength);
  if (bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WAVE' || bytes.readUInt32LE(4) !== bytes.length - 8) throw new Error('Invalid WAV container.');
  let format = null, data = null, offset = 12;
  while (offset < bytes.length) {
    if (offset + 8 > bytes.length) throw new Error('Truncated WAV chunk.');
    const name = bytes.toString('ascii', offset, offset + 4), size = bytes.readUInt32LE(offset + 4);
    const start = offset + 8, end = start + size;
    if (end + (size % 2) > bytes.length) throw new Error('Truncated WAV chunk.');
    if (name === 'fmt ') {
      if (format || ![16, 18].includes(size) || (size === 18 && bytes.readUInt16LE(start + 16) !== 0)) throw new Error('Only standard PCM WAV is supported.');
      format = { codec: bytes.readUInt16LE(start), channels: bytes.readUInt16LE(start + 2), sampleRate: bytes.readUInt32LE(start + 4), byteRate: bytes.readUInt32LE(start + 8), align: bytes.readUInt16LE(start + 12), bits: bytes.readUInt16LE(start + 14) };
    } else if (name === 'data') {
      if (data) throw new Error('Duplicate WAV audio chunk.');
      data = bytes.subarray(start, end);
    }
    offset = end + (size % 2);
  }
  if (!format || !data || !data.length || format.codec !== 1 || ![1, 2].includes(format.channels) || format.bits !== 16 || format.sampleRate < 16000 || format.sampleRate > 96000 || format.align !== format.channels * 2 || format.byteRate !== format.sampleRate * format.align || data.length % format.align) throw new Error('Lip sync requires valid 16-bit mono or stereo PCM at 16–96 kHz.');
  const count = data.length / format.align;
  if (count / format.sampleRate > MAX_SECONDS) throw new Error('WAV exceeds the lip sync duration limit.');
  const samples = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    let sum = 0;
    for (let channel = 0; channel < format.channels; channel++) sum += data.readInt16LE(i * format.align + channel * 2) / 32768;
    samples[i] = sum / format.channels;
  }
  return { samples, sampleRate: format.sampleRate, durationMs: count / format.sampleRate * 1000 };
}

async function loadAssets() {
  const [worklet, modelFile] = await Promise.all([
    readFile(new URL('./assets/headaudio/headworklet.min.mjs', import.meta.url)),
    readFile(new URL('./assets/headaudio/model-en-mixed.json', import.meta.url)),
  ]);
  if (sha256(worklet) !== WORKLET_SHA256 || sha256(modelFile) !== MODEL_FILE_SHA256) throw new Error('Lip sync source integrity check failed.');
  const encoded = JSON.parse(modelFile.toString('utf8'));
  const binary = Buffer.from(encoded.base64, 'base64');
  if (binary.length !== encoded.bytes || binary.length % 368 || sha256(binary) !== MODEL_SHA256) throw new Error('Lip sync model integrity check failed.');
  const model = [];
  for (let offset = 0; offset < binary.length; offset += 368) {
    const floats = new Float32Array(90);
    for (let i = 0; i < 90; i++) floats[i] = binary.readFloatLE(offset + 8 + i * 4);
    const cp = binary.readUInt32BE(offset);
    model.push({ phoneme: cp & 65535 ? String.fromCodePoint(cp >>> 16, cp & 65535) : String.fromCodePoint(cp >>> 16), group: binary[offset + 5], viseme: binary[offset + 7], mu: floats.subarray(0, 12), sigmaInvLower: floats.subarray(12) });
  }
  const source = worklet.toString('utf8');
  const tail = 'export{HeadWorklet};';
  if (!source.trimEnd().endsWith(tail)) throw new Error('Unexpected HeadAudio module format.');
  return { source: source.slice(0, source.lastIndexOf(tail)), model };
}

export async function analyzeWav(wav) {
  const { samples, sampleRate, durationMs } = decodePcm(wav);
  trustedAssets ??= loadAssets();
  const { source, model } = await trustedAssets;
  const frames = [{ timeMs: 0, viseme: 'sil' }];
  const emit = event => {
    const viseme = event.event === 'ended' ? 'sil' : event.event === 'viseme' ? VISEMES[event.viseme] : null;
    if (!viseme || !Number.isFinite(event.t)) return;
    const timeMs = Math.min(durationMs, Math.max(0, Math.round((event.t * 1000 - LEAD_MS) * 1000) / 1000));
    if (frames.at(-1).viseme === viseme) return;
    // Keep the initial explicit rest even for audio beginning mid-phoneme.
    frames.push({ timeMs: Math.max(0.001, timeMs, frames.at(-1).timeMs), viseme });
  };
  const context = vm.createContext({
    sampleRate, samples, model,
    AudioWorkletProcessor: class { constructor() { this.port = { postMessage: emit }; } },
    registerProcessor: () => {},
  }, { codeGeneration: { strings: false, wasm: false } });
  // Only pinned local source executes. Audio bytes are data, never source code.
  vm.runInContext(`${source}\nconst detector = new HeadWorklet({ parameterData: { vadMode: 1, silMode: 0 } }); detector.processor._onmessage({ data: { event: 'model', model } }); for (let offset = 0; offset < samples.length; offset += 128) detector.processor.process(samples.subarray(offset, offset + 128));`, context, { timeout: 20000, filename: 'trusted-headworklet-offline.mjs' });
  if (frames.at(-1).timeMs === durationMs) frames.at(-1).viseme = 'sil';
  else frames.push({ timeMs: durationMs, viseme: 'sil' });
  return { frames, durationMs, source: 'headaudio', modelSha256: MODEL_SHA256, sampleRate };
}
