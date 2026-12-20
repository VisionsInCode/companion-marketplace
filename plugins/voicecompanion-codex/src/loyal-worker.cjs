// Isolated TitaNet-S embedding only. No microphone, playback, transcription, network, or meeting models.
const path = require('node:path');
const { readFile } = require('node:fs/promises');
const { pathToFileURL } = require('node:url');
const RATE = 16000, FRAME = 480;

function voicedMask(samples) {
  const frames = Math.floor(samples.length / FRAME), keep = new Uint8Array(frames), rms = new Float32Array(frames);
  if (!frames) return keep;
  for (let frame = 0; frame < frames; frame++) {
    let energy = 0;
    for (let i = frame * FRAME; i < (frame + 1) * FRAME; i++) energy += samples[i] ** 2;
    rms[frame] = Math.sqrt(energy / FRAME);
  }
  const sorted = Float32Array.from(rms).sort();
  const threshold = Math.max(0.006, sorted[Math.floor(frames * 0.2)] * 2.5, sorted[Math.floor(frames * 0.98)] * 0.05);
  for (let frame = 0; frame < frames; frame++) {
    if (rms[frame] < threshold) continue;
    for (let near = Math.max(0, frame - 2); near <= Math.min(frames - 1, frame + 2); near++) keep[near] = 1;
  }
  return keep;
}
function voicedSamples(samples) {
  const keep = voicedMask(samples), output = new Float32Array(keep.reduce((sum, value) => sum + value, 0) * FRAME);
  let offset = 0;
  keep.forEach((value, frame) => { if (value) { output.set(samples.subarray(frame * FRAME, (frame + 1) * FRAME), offset); offset += FRAME; } });
  return output;
}
function normalize(vector) {
  const length = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  if (!length || !Array.from(vector).every(Number.isFinite)) throw new Error('Invalid speaker embedding.');
  return Array.from(vector, value => value / length);
}
function embedSamples(samples, extractor, parts) {
  const started = Date.now(), voiced = voicedSamples(samples), voicedSec = voiced.length / RATE;
  if (voicedSec < 0.5) return { voicedSec, tooShort: true, ms: Date.now() - started };
  const one = input => {
    const stream = extractor.createStream();
    stream.acceptWaveform({ sampleRate: RATE, samples: input }); stream.inputFinished();
    if (!extractor.isReady(stream)) throw new Error('Speaker embedding is not ready.');
    return normalize(extractor.compute(stream, false));
  };
  const vector = one(voiced), slices = [];
  if (parts === 3) {
    const size = Math.floor(voiced.length / parts);
    for (let part = 0; part < parts; part++) slices.push(one(voiced.subarray(part * size, (part + 1) * size)));
  }
  return { voicedSec, vector, parts: slices, ms: Date.now() - started };
}
module.exports = { voicedMask, voicedSamples, normalize, embedSamples };

if (require.main === module) (async () => {
  const args = process.argv.slice(2);
  if (args.length !== 8 || args[0] !== '--manifest' || args[2] !== '--local-root' || args[4] !== '--wav' || args[6] !== '--parts' || !['1', '3'].includes(args[7])) throw new Error();
  const { verifyLoyalManifest, MODEL_NAME } = await import(pathToFileURL(path.join(__dirname, 'loyal-core.mjs')));
  const { assertLocalDestination } = await import(pathToFileURL(path.join(__dirname, 'companion-core.mjs')));
  const { validateWav, under } = await import(pathToFileURL(path.join(__dirname, 'voice-core.mjs')));
  const manifest = await verifyLoyalManifest(args[1], args[3]);
  if (!under(path.join(args[3], 'loyal', 'temporary'), args[5])) throw new Error();
  await assertLocalDestination(args[5], args[3]);
  const wav = validateWav(await readFile(args[5])), samples = new Float32Array((wav.length - 44) / 2);
  for (let i = 0; i < samples.length; i++) samples[i] = wav.readInt16LE(44 + i * 2) / 32768;
  const sherpa = require(path.join(manifest.root, 'node_modules', 'sherpa-onnx-node'));
  const extractor = new sherpa.SpeakerEmbeddingExtractor({ model: path.join(manifest.root, 'models', 'nemo_en_titanet_small.onnx'), numThreads: 2 });
  process.stdout.write(JSON.stringify({ ok: true, model: MODEL_NAME, ...embedSamples(samples, extractor, Number(args[7])) }) + '\n');
})().catch(() => { process.stderr.write('Local speaker recognition failed.\n'); process.exitCode = 1; });
