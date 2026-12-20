import { KOKORO_ORIGINAL_DOWNLOADS, KOKORO_EXTRA_LEXICON } from './kokoro-catalog.mjs';

// Runtime 2.0.1 is independent of the older Kokoro runtime. These archives and
// their complete regular-file inventories were checked against cached artifacts.
export const KITTEN_DOWNLOADS = Object.freeze([
  KOKORO_ORIGINAL_DOWNLOADS[0], KOKORO_ORIGINAL_DOWNLOADS[1],
  Object.freeze({ id: 'kitten-nano-en-v0_8-fp32', file: 'kitten-nano-en-v0_8-fp32.tar.bz2',
    url: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kitten-nano-en-v0_8-fp32.tar.bz2',
    size: 63815222, sha256: '16092117bfe591ddcd58d078e1454603b8e1caea46f85653b2c2efae76bd883e',
    licence: 'Apache-2.0', licenceUrl: 'https://github.com/KittenML/KittenTTS/blob/main/LICENSE',
    target: 'models/kitten-nano-en-v0_8-fp32', archiveRoot: 'kitten-nano-en-v0_8-fp32',
    members: Object.freeze(['model.fp32.onnx', 'voices.bin', 'tokens.txt', 'LICENSE', 'README.md']) }),
  KOKORO_ORIGINAL_DOWNLOADS[3],
]);
export const KITTEN_RELEASE = 'kitten-nano-en-v0_8-fp32/sherpa-onnx-2.0.1';
export const KITTEN_EXTRA_LEXICON = KOKORO_EXTRA_LEXICON;
// Derived from the exact SHA-256-verified model archive, not a runtime manifest.
export const KITTEN_MODEL_FILES = Object.freeze({
  'model.fp32.onnx': '2174dbf67b58b7b50d7b65294f89c2c53c172834533519b853c579879a04cc22',
  'voices.bin': 'd520519c4a3519d44fcfcd943ed0b1e3c5da5cee0eea501d922fac1a93cd24dc',
  'tokens.txt': '934a4188addc7665dd3410256bb622169242357fbb99d840d9351209b486dabb',
  LICENSE: 'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30',
  'README.md': 'e8751a029481521364265c7c95acf0394fa3580671f19e99c1e9ce51c74ba9d6',
});
export const KITTEN_VOICES = Object.freeze(['Jasper', 'Bella', 'Bruno', 'Luna', 'Hugo', 'Rosie', 'Leo', 'Kiki']
  .map((label, sid) => Object.freeze({ id: `kitten:${label.toLowerCase()}`, label, sid })));
export function kittenVoice(id) {
  const voice = KITTEN_VOICES.find(value => value.id === id);
  if (!voice) throw new Error('Choose one of the eight Kitten voices.');
  return voice;
}

export const KITTEN_RUNTIME_FILES = Object.freeze({
  "node_modules/sherpa-onnx-node/addon-static-import.js": "5eb1b8b13b33735f95e80dcb9b5a40d9725f7d41394c1496ce61d1d087667c9c",
  "node_modules/sherpa-onnx-node/addon.js": "ccdfdd81775611bb1b4de2f30fc22a987f9d6936b280c91b6a0c597e02f3c839",
  "node_modules/sherpa-onnx-node/audio-tagg.js": "4f38deacb6fd0dddc6adb717f54f515079a2bb8c7c077d45a4f59d7ed88664a5",
  "node_modules/sherpa-onnx-node/keyword-spotter.js": "de79f3c50dba37be650e8f3688f56cd1a6c400f1074d9034ed99f82941e74439",
  "node_modules/sherpa-onnx-node/non-streaming-asr.js": "768f5afe411e1f960c0e5c59d6bec8120520461704f2786fb110667ed3eeefea",
  "node_modules/sherpa-onnx-node/non-streaming-speaker-diarization.js": "ec2d8bae9365d6d1d6b43bb6ae31d641c7c7bce3cf31f1adb96cfed0d53b9233",
  "node_modules/sherpa-onnx-node/non-streaming-speech-denoiser.js": "86b2562f53078f6bfa39895b77984e43556717de94cdf38b39cb9b4d0670ae52",
  "node_modules/sherpa-onnx-node/non-streaming-tts.js": "0e59318cefbfaaf3d9247ee0b772595f2afcac039ffa79f91b2aa31bfc92e56f",
  "node_modules/sherpa-onnx-node/online-speech-denoiser.js": "40c060d62e8080e4d37fbc4bce37273afaadd42ad19ff3f6ce35c008755b7eef",
  "node_modules/sherpa-onnx-node/punctuation.js": "723f7fd4920906418067ad5b63f1e5bdd12ccbce6f9af49c5dfc74e767bbaa2f",
  "node_modules/sherpa-onnx-node/resampler.js": "49f0eeaed2d256ad442e56a74182b3848dd276b96351a1adf9ff9a0928162dae",
  "node_modules/sherpa-onnx-node/sherpa-onnx.js": "120bb60c0f9042236573236abf44935c8403fa7e27cd6cbb3cbd08fe3900271a",
  "node_modules/sherpa-onnx-node/speaker-identification.js": "811ab1d07005c110593bbf3a3e17deeb6b1763b4f46f25c793554a41afa01aa2",
  "node_modules/sherpa-onnx-node/spoken-language-identification.js": "d7faace010316d0eb200e5afbef9fe3a6d2a2dbeab317c7f23fa2e685cb65a26",
  "node_modules/sherpa-onnx-node/streaming-asr.js": "e201af0cf90abbfdd6cb4336c2262d4d85142de09829f7f0f0efe546412d110a",
  "node_modules/sherpa-onnx-node/types.js": "3fa418208be9c6439152511a1daa89b869f4c001bacdeff1d2253ee377e7a4c2",
  "node_modules/sherpa-onnx-node/vad.js": "516759499cfd4479f6feaf8dd81452d8189c4909ad402923dd983fba71496c38",
  "node_modules/sherpa-onnx-node/package.json": "ddecdea9a1216cf8b25f09d13fef1dcb0aef5cbf50fb8bdb388c9a8303a9350b",
  "node_modules/sherpa-onnx-node/README.md": "5706568eaac6a98ce8c7da76c5676086010b68254d0a0c307b742cb6357afb0b",
  "node_modules/sherpa-onnx-win-x64/onnxruntime_providers_shared.dll": "551d0e1fe4c227d8542314ba718d52f4379e0c7bfe729a37c59833a884e27b4d",
  "node_modules/sherpa-onnx-win-x64/onnxruntime.dll": "7f66f939a881baf4f46a2216496798edf4a1429878b646d12674aa62f27d8a25",
  "node_modules/sherpa-onnx-win-x64/sherpa-onnx-c-api.dll": "97dab91a51a9ae279ef6e18936fef652b5ecb881d63880de883a16f1a63d15cb",
  "node_modules/sherpa-onnx-win-x64/sherpa-onnx-cxx-api.dll": "869d7c22ddc788f102f3d1850f738f31d31864e033640fddc8176b96bfac402b",
  "node_modules/sherpa-onnx-win-x64/index.js": "b6db53e997183ee97dd3f565ac0caea4d98f8f8d931c22ba91e0986700f760bc",
  "node_modules/sherpa-onnx-win-x64/package.json": "ad7d51b57cdc6c3ef402c3e6516939aa4960d4e96b2d32af2d008937d5f075d6",
  "node_modules/sherpa-onnx-win-x64/README.md": "33cc04186235622d194a4bfe157e50dfa5f99079ceed97d19ace4cb54067d2ed",
  "node_modules/sherpa-onnx-win-x64/sherpa-onnx.node": "62fdf07d99ecb56054d868a7cf21f994c1cc729814dcdefcaf32eab34f8cb1f7"
});
