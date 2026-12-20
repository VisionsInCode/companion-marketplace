# VoiceCompanion-Codex local Kokoro upgrade

The optional local Kokoro backend uses the original Kokoro English v0.19 model and eleven voices, with official `sherpa-onnx-node` and `sherpa-onnx-win-x64` **1.12.20** packages (Apache-2.0; ONNX Runtime MIT). Exact public download sizes and SHA-256 values are recorded in `src/kokoro-catalog.mjs` and verified by `scripts/setup-kokoro.mjs`.

This backend uses the model archive's **eSpeak NG pronunciation data (GPL-3.0)** so that canonical reply text can reach the speech engine unchanged, including ordinary words and numbers. The complete archive data, original model `LICENSE` and `README.md` remain in ignored `.local/kokoro-deps`. eSpeak NG source and licence: <https://github.com/espeak-ng/espeak-ng>. This is a private local experiment; no dependency redistribution or publication has been performed.

The GPL-3.0 licence text is bundled as `LICENSE-espeak-ng`, copied exactly from <https://raw.githubusercontent.com/espeak-ng/espeak-ng/1.52.0/COPYING>. Its SHA-256 is `8ceb4b9ee5adedde47b31e975c1d90c73ad27b6b165a1dcd80c7c545eb65b903`; the source URL and hash are also pinned in `src/kokoro-catalog.mjs`. This identifies the licence-text source, not the version of pronunciation data in the separately pinned model archive.

The US English lexicon is retained with its original pin and publisher's unresolved licence statement; this backend uses the bundled eSpeak phonemizer rather than that lexicon. The original two additional pronunciations are retained as local data. No Copilot text normalizer is ported.

The accompanying THIRD_PARTY_NOTICES.md describes the original Copilot implementation. Their statement that eSpeak data is unused applies to that original 2.0.1 implementation, not to this optional local upgrade.

