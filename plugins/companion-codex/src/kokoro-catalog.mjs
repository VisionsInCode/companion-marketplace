// Exact public artifacts used by the original VoiceCompanion's Kokoro backend.
export const KOKORO_ORIGINAL_DOWNLOADS = Object.freeze([
  { id: 'sherpa-onnx-node', file: 'sherpa-onnx-node-2.0.1.tgz', url: 'https://registry.npmjs.org/sherpa-onnx-node/-/sherpa-onnx-node-2.0.1.tgz', size: 12709, sha256: '06ef8dfb9ea0f3cc77c1866620cbe05bf11b7dd70a973a454b77ce4a66cbcee1', licence: 'Apache-2.0', licenceUrl: 'https://github.com/k2-fsa/sherpa-onnx/blob/master/LICENSE', target: 'node_modules/sherpa-onnx-node', archiveRoot: 'package' },
  { id: 'sherpa-onnx-win-x64', file: 'sherpa-onnx-win-x64-2.0.1.tgz', url: 'https://registry.npmjs.org/sherpa-onnx-win-x64/-/sherpa-onnx-win-x64-2.0.1.tgz', size: 8779375, sha256: '217cec234c6026dbfd2b9c06523507180796fe4227c7cc9d11cfe218260a2519', licence: 'Apache-2.0 (ONNX Runtime: MIT)', licenceUrl: 'https://github.com/k2-fsa/sherpa-onnx/blob/master/LICENSE', target: 'node_modules/sherpa-onnx-win-x64', archiveRoot: 'package' },
  { id: 'kokoro-en-v0_19', file: 'kokoro-en-v0_19.tar.bz2', url: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-en-v0_19.tar.bz2', size: 319625534, sha256: '912804855a04745fa77a30be545b3f9a5d15c4d66db00b88cbcd4921df605ac7', licence: 'Apache-2.0', licenceUrl: 'https://huggingface.co/hexgrad/Kokoro-82M', target: 'models/kokoro-en-v0_19', archiveRoot: 'kokoro-en-v0_19', members: ['model.onnx', 'voices.bin', 'tokens.txt', 'LICENSE', 'README.md'] },
  { id: 'lexicon-en-us', file: 'lexicon-en-us.txt', url: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/lexicon-en-us.txt', size: 6305773, sha256: '8b67ae549a465eee78f92ecb74644ad90c3c58ce65f19c68baf85878a10ef73a', licence: 'Not stated by the publisher (built from CMUdict and an English word list)', licenceUrl: 'https://github.com/k2-fsa/sherpa-onnx/releases/tag/tts-models', target: 'models/lexicon-en-us.txt' },
].map(Object.freeze));

// v1.12.20 retains the bundled eSpeak phonemizer. v2.0.1 ignores dataDir and
// silently loses ordinary words/numbers unless callers rewrite their text.
export const KOKORO_DOWNLOADS = Object.freeze([
  Object.freeze({ ...KOKORO_ORIGINAL_DOWNLOADS[0], file: 'sherpa-onnx-node-1.12.20.tgz', url: 'https://registry.npmjs.org/sherpa-onnx-node/-/sherpa-onnx-node-1.12.20.tgz', size: 4437, sha256: 'bee69c61f48823c4e2b88400e0d68c46d11627acbfb562ee6babeb26804fa206' }),
  Object.freeze({ ...KOKORO_ORIGINAL_DOWNLOADS[1], file: 'sherpa-onnx-win-x64-1.12.20.tgz', url: 'https://registry.npmjs.org/sherpa-onnx-win-x64/-/sherpa-onnx-win-x64-1.12.20.tgz', size: 6134968, sha256: '7734f05444ba26c8453130bca5d86598f2504798faa8f84b5634ba902a185bc8' }),
  Object.freeze({ ...KOKORO_ORIGINAL_DOWNLOADS[2], members: undefined }), KOKORO_ORIGINAL_DOWNLOADS[3],
]);

export const KOKORO_VOICES = Object.freeze([
  ['af', 'Default — US female'], ['af_bella', 'Bella — US female'], ['af_nicole', 'Nicole — US female'],
  ['af_sarah', 'Sarah — US female'], ['af_sky', 'Sky — US female'], ['am_adam', 'Adam — US male'],
  ['am_michael', 'Michael — US male'], ['bf_emma', 'Emma — UK female'], ['bf_isabella', 'Isabella — UK female'],
  ['bm_george', 'George — UK male'], ['bm_lewis', 'Lewis — UK male'],
].map(([id, label], sid) => Object.freeze({ id, label, sid })));
export const DEFAULT_KOKORO_VOICE = 'am_michael';
export const KOKORO_EXTRA_LEXICON = 'or || ˈ ɔː ɹ\nher || h ˈ ɜː ɹ\n';
export const KOKORO_ESPEAK_LICENCE = Object.freeze({
  licence: 'GPL-3.0', file: 'handsfree/assets/LICENSE-espeak-ng',
  sourceUrl: 'https://raw.githubusercontent.com/espeak-ng/espeak-ng/1.52.0/COPYING',
  sourceRepository: 'https://github.com/espeak-ng/espeak-ng',
  sha256: '8ceb4b9ee5adedde47b31e975c1d90c73ad27b6b165a1dcd80c7c545eb65b903',
});
export function kokoroVoice(id) {
  const voice = KOKORO_VOICES.find(value => value.id === id);
  if (!voice) throw new Error('Choose one of the eleven installed Kokoro voices.');
  return voice;
}
