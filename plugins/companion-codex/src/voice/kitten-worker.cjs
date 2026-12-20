// Isolated one-shot native process. Importing this file does not load Sherpa.
const { readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { createHash } = require('node:crypto');
const { pcmWav } = require('./kokoro-worker.cjs');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
function generateExact(tts, text, sid) { return tts.generateAsync({ text, sid, speed: 1 }); }
async function main() {
  if (process.argv.length !== 4 || process.argv[2] !== '--request') throw new Error('An explicit local request is required.');
  const { assertLocalDestination } = await import('../companion-core.mjs');
  const { verifyKittenManifest } = await import('../kitten.mjs');
  const { kittenVoice } = await import('../kitten-catalog.mjs');
  await assertLocalDestination(process.argv[3]);
  const request = JSON.parse(readFileSync(process.argv[3], 'utf8'));
  await assertLocalDestination(request.input, request.localRoot);
  await assertLocalDestination(request.output, request.localRoot);
  if (!request.input.endsWith('.txt') || request.output !== `${request.input.slice(0, -4)}.wav`) throw new Error('Invalid local output.');
  const input = readFileSync(request.input), text = input.toString('utf8'), voice = kittenVoice(request.voiceId);
  if (!text.length || text.includes('\0') || !Buffer.from(text).equals(input) || hash(input) !== request.textSha256 ||
      input.length !== request.textBytes) throw new Error('Speech input must be exact UTF-8.');
  const manifest = await verifyKittenManifest(request.manifestPath, request.localRoot);
  const sherpa = require(join(manifest.root, 'node_modules', 'sherpa-onnx-node'));
  const model = join(manifest.root, 'models', 'kitten-nano-en-v0_8-fp32');
  const lexicon = [join(manifest.root, 'models', 'lexicon-en-us.txt'), join(manifest.root, 'models', 'lexicon-extra.txt')];
  if (lexicon.some(path => path.includes(','))) throw new Error('Kitten lexicon path cannot contain a comma.');
  const tts = await sherpa.OfflineTts.createAsync({ model: { kitten: { model: join(model, 'model.fp32.onnx'),
    voices: join(model, 'voices.bin'), tokens: join(model, 'tokens.txt'), lexicon: lexicon.join(',') }, numThreads: 2, debug: 0 }, maxNumSentences: 1 });
  if (tts.numSpeakers !== 8) throw new Error('Kitten speaker inventory differs from the pinned model.');
  // No Copilot number/word/Unicode rewriting. The native engine gets file text.
  const audio = await generateExact(tts, text, voice.sid), wav = pcmWav(audio.samples, audio.sampleRate);
  writeFileSync(request.output, wav, { flag: 'wx', mode: 0o600 });
  process.stdout.write(JSON.stringify({ ok: true, voiceId: voice.id, sid: voice.sid, textSha256: hash(input), textBytes: input.length,
    audioSha256: hash(wav), sampleRate: audio.sampleRate, samples: audio.samples.length }) + '\n');
}
module.exports = { generateExact };
if (require.main === module) main().catch(() => { process.stderr.write('Local Kitten synthesis failed. Exact input is retained.\n'); process.exitCode = 1; });
