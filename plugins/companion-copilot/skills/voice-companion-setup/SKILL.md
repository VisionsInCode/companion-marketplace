---
name: voice-companion-setup
description: Help a colleague install, set up, troubleshoot or remove Companion (Preview), a named cartoon companion beside chat in the Copilot app. Use for Companion setup, picking a companion, optional local voice, Kokoro, Kitten, Loyal to me, voiceprints, meeting transcription, speech downloads and VOICE_COMPANION_HOME. Covers Windows x64 and Mac, the data folder, privacy and removal. DO NOT USE FOR building other canvases or extensions, Copilot CLI-only sessions, Linux or Windows on ARM, or cloud speech services.
---

# Companion Setup (Preview)

The `voice-companion` plugin adds the **Companion** canvas to the GitHub Copilot app. Pick an animal and name it; the avatar, diary and helpers don't need a microphone or speech files. Optional speech recognition, the spoken voice, voice checks and meeting notes all run on the user's computer.

The plugin itself is small. The voice and speaker models (about 490 MB, plus an optional 64 MB Kitten voice) are downloaded on first use, only after the user clicks **Download** in the panel's **Setup** card.

## When to use

- A colleague wants to install or try Companion.
- The panel says files are missing, a download failed, or speech input does not work.
- Someone asks where the models or voiceprints are stored, or how to remove everything.
- Someone asks what leaves the computer.

## When NOT to use

- Writing or debugging a different Copilot app extension or canvas.
- Copilot CLI in a terminal, VS Code or Claude Code: the canvas only exists in the Copilot app.
- Linux or Windows on ARM: the downloaded runtimes are for Windows x64 and Macs only.
- Cloud speech services: the companion is local by design.

## Requirements

| Need | Why |
| --- | --- |
| Windows x64 or a Mac | The speech runtime (sherpa-onnx with ONNX Runtime) is downloaded as Windows x64 or Mac binaries. Speech input needs Windows x64 or a Mac with Apple silicon; an Intel Mac has spoken replies, speaker recognition and the avatar, but no speech input. The Mac support is not yet tested on a real Mac. |
| GitHub Copilot app | The panel is a Copilot app canvas. |
| Optional speech files | Speech input reuses Copilot's compatible local speech model (Foundry Local) when it can; otherwise Setup can fetch the pinned speech runtime and model. |
| About 500 MB free disk for optional voice files | About 560 MB with Kitten, plus the speech input model if it is not cached. |

## Install

```text
/plugin marketplace add https://github.com/VisionsInCode/companion-marketplace.git
/plugin install voice-companion@companion-league
```

Then start a **new** Copilot app chat. The canvas list is fixed when a chat starts, so an already-open chat does not show the new canvas. Open **Companion** from the canvas list.

## First-run setup

Choose an animal and a name on first use. Existing users with a saved animal and name skip that step. To talk rather than type, switch on **Enable voice** under **Talk with your companion**. **Setup** appears there when files are needed. The optional Kitten voice is shown only after the user clicks **Get the faster Kitten voice…** under **Spoken replies**. Each item shows its source, size and licence. Nothing downloads until the user clicks **Download**.

The panel shows the avatar and helpers first. **Talk with your companion** contains **Spoken replies** and **Loyal to me** when voice is on. **Meeting notes** is separate: press **Start meeting** and, if prompted, choose **Download meeting files**, then press **Start meeting** again. Meeting setup does not turn on chat voice.

| Group | Size | Unlocks | Contents |
| --- | --- | --- | --- |
| Spoken replies | about 335 MB | Copilot's replies read aloud with the local Kokoro voice (11 speakers) | sherpa-onnx runtime, Kokoro English v0.19, US English pronunciation list |
| Speaker recognition | about 158 MB | Loyal to me (owner-voice check) and speaker labels in meeting notes | sherpa-onnx runtime, NVIDIA TitaNet-S and TitaNet-L, Silero VAD, pyannote segmentation 3.0 |
| Kitten voice (optional) | about 64 MB more | A smaller, faster voice with 8 speakers. Less natural, but keeps up on a slow computer | Kitten TTS nano English v0.8; reuses the runtime and pronunciation list |

The runtime is shared, so a later group skips it if the first already installed it. Every file is checked against a pinned SHA-256 before it is used. **Cancel** stops a running download; pressing **Download** again carries on where it stopped.

Typing and reading the written replies works without either group.

## Where files are stored

On Windows: `%LOCALAPPDATA%\VoiceCompanion`. On a Mac: `~/Library/Application Support/VoiceCompanion`.

```text
%LOCALAPPDATA%\VoiceCompanion\   (on a Mac: ~/Library/Application Support/VoiceCompanion/)
  voice-tts\      runtime and voice models
  voice-id\       speaker models
  user\           settings, voiceprint (owner.json), meeting notes, league\ (battle marks: marks.json, companion.json, opens.json)
  .setup\         download markers, partial downloads, lock
```

The folder lives outside the plugin, so plugin updates keep the models and the user's settings. To use another folder, set the user environment variable `VOICE_COMPANION_HOME` to its path before starting the Copilot app. Earlier data is never migrated automatically. The user can explicitly reuse the previous installation data folder through that override, or close the app and copy the complete previous data folder into the new default. Do not inspect or copy user data without explicit authorization.

## Privacy

**Known unfixed capture defect:** phrase matching does not check negation. A phrase such as “do not look at my screen” can attach an image when sharing is enabled. Keep camera and screen sharing off pending a separate fix. Read `docs/CURRENT-STATE.md` at the workspace root for the handoff.

- Speech is turned into text on the computer, by Copilot's local Foundry model.
- The spoken voice, voiceprints and meeting-note speaker labels are computed on the computer.
- Voiceprints and meeting notes are stored only in the `user\` folder.
- The only network traffic the plugin adds is the model downloads from GitHub and npm, after the user clicks **Download**.
- Replies are read aloud only by on-device voices (Kokoro, Kitten, or an offline system voice on Windows or macOS). Online browser voices are filtered out, so reply text is never sent to an online speech service.
- The text of the conversation goes to Copilot as usual, like typing in chat.
- A camera photo or screenshot is sent to Copilot only when the user asks Copilot to look.
- Meeting notes stay on the computer while recording; the transcript is sent to Copilot only when the user asks for a summary.

## Troubleshooting

| Message or symptom | Fix |
| --- | --- |
| The speech files are not downloaded yet | Go to **Setup** in **Talk with your companion** or **Meeting notes**. |
| "The speaker recognition files are not downloaded yet." | Click **Download required files** for voice or **Download meeting files** for transcription. |
| "Copilot's speech model files were not found. Use the chat microphone once to download them." | Click the microphone in an ordinary Copilot chat, wait for the model download, then reopen the panel. |
| "… did not match the expected checksum, so it was not used. Try again." | A proxy or a broken connection changed the file. Try again, or on another network. Never edit the pinned checksum. |
| "Another Copilot session is downloading these files." | Another chat is downloading. Wait for it to finish; every chat shares the same data folder. |
| "Could not unpack …" or a rename fails | Antivirus often holds new files for a moment. Click **Download** again; finished files are kept. |
| "Voice and speech files are available for Windows x64 and Macs only." | Not supported on this computer; the avatar, helpers and battle marks still work. |
| "Speech input is not available on an Intel Mac." | There is no speech runtime for Intel Macs. Type to Copilot; replies can still be read aloud. |
| No **Companion** canvas | Start a new chat after installing. Check that `copilot plugin list` shows `voice-companion`. |
| The voice is silent but text works | Check that **Spoken replies** says ready, then check the computer's sound output device. |
| The voice pauses in the middle of replies | The Kokoro voice is close to real time on many laptops. Click **Get the faster Kitten voice…** under **Spoken replies**, download it, and pick a Kitten voice. |
| The avatar does not show | Check **Avatar → Show avatar**. This setting is remembered. |
| It stops talking by itself | **Interrupt by voice** heard the companion's own voice from laptop speakers. Use a headset, or turn off **Interrupt by voice** and press **Space** to stop a reply. |
| It talks too fast or too slowly | Change **Speed** under **Spoken replies** (0.75× to 2×). |
| It says "One moment" before replies | That is the short phrase while Copilot works. Turn off **Say "One moment" while Copilot works** under **Spoken replies**. |
| A message ends with "(Voice note: I interrupted your spoken reply …)" | The panel adds this after you cut into a reply, so Copilot knows what you heard. It quotes only the reply's own words. |
| Garbled words or other alphabets in what was sent | Speech input understands English and Danish only. Speak one of those, or turn **Hands-free microphone** off and check the text before pressing **Send**. |

## Uninstall

```text
/plugin uninstall voice-companion@companion-league
```

Uninstalling removes only the plugin. To remove the models, settings, voiceprint and meeting notes as well, close the Copilot app and delete `%LOCALAPPDATA%\VoiceCompanion` on Windows or `~/Library/Application Support/VoiceCompanion` on a Mac (or the `VOICE_COMPANION_HOME` folder).

## Common mistakes

1. Looking for the canvas in a chat that was open before the install. Start a new chat.
2. Expecting speech input without enabling voice or checking Setup. Companion can reuse a compatible cached model or install the pinned files after you choose Download.
3. Sharing the `user\` folder or `owner.json` in a gist, a ticket or a shared drive. It contains the user's voiceprint.

   ❌ WRONG: attach `%LOCALAPPDATA%\VoiceCompanion` to a bug report.

   ✅ CORRECT: describe the Setup card state and quote the error text. Never share `user\`.

4. Copying model files into the data folder by hand. The panel only trusts files it downloaded and verified, so hand-copied files show as not ready.

   ❌ WRONG: download `model.onnx` from a mirror and copy it into `voice-tts\models\`.

   ✅ CORRECT: use **Download** in the Setup card, and press it again after a failure.

5. Deleting the data folder while the Copilot app is running. The speech helpers hold the model files open; close the app first.
6. Editing the pinned checksum in `downloads.json` to make a failed download pass. The pins prove the file is the one whose licence was checked.
7. Assuming uninstall removes the voiceprint. It does not; delete the data folder as well.
8. Expecting the Kitten voice to sound as natural as Kokoro. It is there only so a slow computer keeps up without pauses; on a fast computer keep Kokoro.

## Related skills

None. This is the only skill in the `voice-companion` plugin; the canvas itself is the extension in `com.github.copilot/extensions/voice-companion`.
