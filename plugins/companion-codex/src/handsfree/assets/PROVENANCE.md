# Original local avatar and sound model

Initially copied byte-for-byte from the original Copilot Companion avatar folder on 2026-11-10. That workspace was prepared from the supplied source snapshot (source commit `0e083bb`). No downloads were made.

On 2026-11-14, `../panel.html` reused the original plugin's inline purple cat/speech-bubble waveform SVG from the original Copilot Companion `page.html` (the `orb` SVG, lines 102–107). Its geometry, gradient and white waveform bars are unchanged; the SVG SHA-256 after LF newline normalization is `c86969ce6b9174914ac203efb7675e94681b0c641f9c1e8a597acc72616dbec5`. The mark remains decorative and uses this panel's existing activity hooks; no reference controls or handlers were copied. The existing plugin-code MIT notice applies.

The seven cartoon animals and common cartoon renderer are original MIT artwork from that plugin. The copied `THIRD_PARTY_NOTICES.md` states its license and ownership. The six additional animal modules were copied unchanged from the same local source on 2026-11-11. HeadAudio and TalkingHead are by Mika Suominen; their original MIT licenses are alongside the unchanged files. The model's own provenance names HeadAudio commit `c6d8af35034068b1c98dcc0fa3ec9602d711e784`.

On 2026-11-20, `cartoon/panda.mjs`, `cartoon/octopus.mjs` and `cartoon/mouse.mjs` were drawn locally as original SVG artwork under the same repository MIT terms. They extend the existing cartoon family and common rig; no outside artwork, downloads, fonts or assets were used. The octopus has eight individually identified fixed arm paths: six rear arms share the tail sway, and two front arms use the gesture rig.

The original copied `cartoon/cartoon.mjs` SHA-256 was `bb5c986aad14eb7d378087245c7153406892e69c1cef8a3f31e1556501fafe31`. On 2026-11-13, this shared renderer was locally modified to add silent handheld-game and phone-scroll idle scenes, their existing-frame-clock scheduling, eligibility and interruption handling. On 2026-11-14, it gained quiet sleepy/asleep poses, interaction wake, fixed idle-stage metadata, and an after-draw callback so activity reports describe the scene actually rendered.

On 2026-11-22, `cartoon/awards.mjs` reused the original Copilot companion's MIT SVG artwork from its local `avatar/cartoon/awards.mjs`. The artwork is unchanged. Local changes limit tier lookup to the fixed tier names, attach the plaster to the moving head under seasonal accessories, and add a plaster position to each animal module. The current asset hashes below also pin the cartoon modules in `../panel-bundle.mjs`.

| Current asset path | SHA-256 |
| --- | --- |
| cartoon/cartoon.mjs | 1fc5547bb4e1ba940b5519a2e8f49a1ef05198896b22941d1e486582ac5984af |
| cartoon/cat.mjs | 41d8ca3f81d994b4b5364ea3cd537d990181306690e33a4dd6d5317ac22c1f7c |
| cartoon/dog.mjs | 749252a41f24f8b76f6c49f46fcd51e5de6004c266909e7ae4ef9edd76b2b3bc |
| cartoon/owl.mjs | cc5122cfd11d352e8edd0c3b4a52fd41ff3a2548e57602cc27e449fff0372925 |
| cartoon/rabbit.mjs | 170bfc3f73743a7129575a0384f448424d81686b3a13bd0438b3f797ec0613ed |
| cartoon/lion.mjs | 85531a35d3b2e1f3e6a9c7d63f12aa4d3fd5e340da677b55930d2ff0fa1855e5 |
| cartoon/bear.mjs | 8d0b6567aa6f9c82fc0627caf451c70b2bfe2a967dd6688184a10b869c8aa1c5 |
| cartoon/tiger.mjs | 14a1f53c3695638fbd843c06151862a0dbd8239d520a2b874bbb3a20bda67222 |
| cartoon/panda.mjs | f3b94a66e8807118af66afd90ad7c7d908671fd09db0770b1a30b2146f497731 |
| cartoon/octopus.mjs | 711a16f475bf32cb5197317f3fc5edfe3ae60a877fb3e8e6f1224fe2ceba018c |
| cartoon/mouse.mjs | 8b8f6837964757c861f309865db80ef2b7d996e9235b99d6be8fd93e151955b7 |
| cartoon/awards.mjs | 16a7c7cefbc905297d4541b42af529dcaac6defe7adac3db0f82517026c19ae2 |
| talkinghead/modules/lipsync-en.mjs | a616b77f45597a5aa79d67cad98d3b0ce7be927f460966411e9cc68261eeb1f6 |
| talkinghead/LICENSE | a168d1f90b70b313fb594ddb07e03c9dea08fe2a43df2b4f607db6920ce69cfa |
| headaudio/headworklet.min.mjs | 2c31bb9b85d56f16ced68b64b02827237573beb7a5f6435ca8374469770a400d |
| headaudio/headaudio.min.mjs | 112ce8a1ae40f7ec8bfbcd12251d834bdbdb39656a3992a9738d1f53d1fd0a7b |
| headaudio/model-en-mixed.json | f70260a0b1ac7f34d50031c0bd95376edce5b5b020c4a318e35f56100726d3a3 |
| headaudio/LICENSE | d45d4192f4e7502846c6b01d743eddbff20b3752e4c350a88418f59e4587a60f |
| THIRD_PARTY_NOTICES.md | ff048c3c2d4243ff8cb365e1e0390222e23f34a54a9ccf96a6501e50e3d7b76a |

Quick Spar uses the painted venue and fighter artwork from `CompanionLeague/site/assets/arena/`. `arena/stadium-bg.webp` and the unmodified fighter WebPs were copied byte-for-byte on 2026-12-20. Each fighter strip has stance, motion, signature and hit drawings in four 256 × 256 cells. The panel loads the venue and selected fighters on demand through its existing local artwork tool.

`arena/tiger.webp` is a Codex-specific replacement drawn with AI using the original League Ember, Kiki and Leo drawings as visual references. It has a ready stance, a low prowl for the tail flick, a full-body Ember Pounce and a recoil pose. SHA-256 `abc88878c905bc2e5bccdf0fbd2c4511ee70aa9349d0e31305ae658db7a1fb4b`.

`arena/rabbit.webp` uses the original League Pip strip with an AI-assisted repair to the motion frame, using the supplied League rabbit as reference. Pixel comparison confirmed identical transparency and visible pixels in the other three frames. SHA-256 `614512cd7ecb1e7abb406af75a8b88fbfeec3a9e35128d555eb5db4edf9feff2`.

The decoded 14,352-byte model SHA-256 is `0358f68989b5861f9b7d18871b010fa6cbf88a53bda4954a954d8c548bbcf251`.

`../lipsync.mjs` runs the pinned original worklet MFCC/prototype classifier offline in a Node VM. It adapts only AudioWorklet registration and message delivery, and applies the reference player's 90 ms lead to the returned sound timeline. It does not infer phonemes from text. Silence and ending rest are explicit.

`../panel-bundle.mjs` resolves the ten animal modules, award artwork, locally modified common renderer and unchanged lip-sync dependency into one static inline bundle. In that derived bundle only, it removes module declarations, replaces the renderer's eager AudioContext allocation with `null`, and replaces its inline SVG sizing style with a CSS class. Each animal retains its module-local scope. The panel owns the one gesture-unlocked audio context. The shared-renderer modifications are described above; no eval, module URL, network fetch, or text lip-sync fallback runs in the panel.
