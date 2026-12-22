# Third-party notices: voice-companion (Preview)

The plugin's own code is MIT, like the rest of this repository. This file lists the third-party parts.

## Shipped in this plugin

| Files | Origin | Licence |
|---|---|---|
| `avatar/talkinghead/modules/lipsync-en.mjs` | [met4citizen/TalkingHead](https://github.com/met4citizen/TalkingHead), by Mika Suominen | MIT. The licence text is in `avatar/talkinghead/LICENSE`. Modified: four small code-quality fixes (a duplicate entry, a text filter that never ran, curly apostrophes in decades, a missing semicolon) |
| `avatar/headaudio/headaudio.min.mjs`, `headworklet.min.mjs`, `model-en-mixed.json` | [met4citizen/HeadAudio](https://github.com/met4citizen/HeadAudio), by Mika Suominen | MIT. The licence text is in `avatar/headaudio/LICENSE` |
| `avatar/cartoon/*.mjs` | Original artwork drawn for this plugin | MIT, as part of this plugin |
| `lexicon-extra.txt` | Two pronunciations written for this plugin ("or", "her"), which the downloaded lexicon lacks | MIT, as part of this plugin |

## Downloaded on first use (not in this repository)

Nothing on this list is in the repository or the plugin. The voice companion downloads a file only after you press **Download** in its Setup card, and that press is your agreement to the licences below.

Each file is checked against the size and SHA-256 recorded in `com.github.copilot/extensions/voice-companion/downloads.json` before it is used. Files are kept in `%LOCALAPPDATA%\VoiceCompanion` (or `VOICE_COMPANION_HOME` if that is set).

| File | Used for | Source | Size | Licence |
|---|---|---|---|---|
| `sherpa-onnx-node` 2.0.1 | Speech runtime for Node.js | [npm](https://www.npmjs.com/package/sherpa-onnx-node), from [k2-fsa/sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) | 13 KB | Apache-2.0 |
| `sherpa-onnx-win-x64` 2.0.1 | Speech runtime binaries for Windows x64 | [npm](https://www.npmjs.com/package/sherpa-onnx-win-x64) | 8.8 MB | Apache-2.0. Includes `onnxruntime.dll` and `onnxruntime_providers_shared.dll` from [Microsoft ONNX Runtime](https://github.com/microsoft/onnxruntime) (MIT) |
| `kokoro-en-v0_19` | The local voice that reads replies aloud (the default) | [sherpa-onnx release `tts-models`](https://github.com/k2-fsa/sherpa-onnx/releases/tag/tts-models), converted from [hexgrad/Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) | 320 MB | Apache-2.0. The archive's `LICENSE` is unpacked next to the model |
| `kitten-nano-en-v0_8-fp32` | An optional, faster local voice. Downloaded only if you ask for it | [sherpa-onnx release `tts-models`](https://github.com/k2-fsa/sherpa-onnx/releases/tag/tts-models), converted from [KittenML/kitten-tts-nano-0.8-fp32](https://huggingface.co/KittenML/kitten-tts-nano-0.8-fp32) ([KittenML/KittenTTS](https://github.com/KittenML/KittenTTS)) | 64 MB | Apache-2.0. The archive's `LICENSE` is unpacked next to the model |
| `lexicon-en-us.txt` | US English pronunciations for both local voices | [sherpa-onnx release `tts-models`](https://github.com/k2-fsa/sherpa-onnx/releases/tag/tts-models) | 6.3 MB | **Not stated by the publisher.** Its header says it was generated from CMUdict (BSD-style) and `en_list`, which is probably espeak-ng's word list (GPL-3.0). See the note below |
| `nemo_en_titanet_small.onnx` | Voiceprint for Loyal to me | [sherpa-onnx release `speaker-recongition-models`](https://github.com/k2-fsa/sherpa-onnx/releases/tag/speaker-recongition-models), converted from [NVIDIA TitaNet-S](https://catalog.ngc.nvidia.com/orgs/nvidia/teams/nemo/models/titanet_small) | 40 MB | Apache-2.0. The NGC model card says the licence is that of the [NeMo toolkit](https://github.com/NVIDIA/NeMo/blob/main/LICENSE) |
| `nemo_en_titanet_large.onnx` | Telling speakers apart in meeting notes | Same release, converted from [NVIDIA TitaNet-L](https://catalog.ngc.nvidia.com/orgs/nvidia/teams/nemo/models/titanet_large) | 101 MB | Apache-2.0 under the same NeMo terms. The [Hugging Face copy](https://huggingface.co/nvidia/speakerverification_en_titanet_large) is marked CC-BY-4.0, so attribution is given: *TitaNet-L by NVIDIA* |
| `silero_vad.onnx` | Finding speech in meeting audio | [sherpa-onnx release `asr-models`](https://github.com/k2-fsa/sherpa-onnx/releases/tag/asr-models), from [snakers4/silero-vad](https://github.com/snakers4/silero-vad) | 0.6 MB | MIT |
| `sherpa-onnx-pyannote-segmentation-3-0` | Who speaks when, in meeting notes | [sherpa-onnx release `speaker-segmentation-models`](https://github.com/k2-fsa/sherpa-onnx/releases/tag/speaker-segmentation-models), converted from [pyannote/segmentation-3.0](https://huggingface.co/pyannote/segmentation-3.0) | 7 MB | MIT. The archive's `LICENSE` is unpacked next to the model |

### Notes

- **espeak-ng data is not used.** The Kokoro and Kitten archives also contain `espeak-ng-data` (GPL-3.0). The voice companion unpacks only the model, voices, tokens, `LICENSE` and `README.md`. sherpa-onnx 2.x no longer uses espeak-ng: pronunciation comes from the lexicon.
- **The lexicon licence is open.** Colleagues download it straight from the sherpa-onnx release; this repository does not host or change it. The repository owners should decide whether that is acceptable.
- **Speech input is not downloaded by this plugin.** It reuses the speech model that the GitHub Copilot app installs for its own chat microphone (Foundry Local, `nemotron-3.5-asr-streaming-0.6b`), under the Copilot app's terms.
