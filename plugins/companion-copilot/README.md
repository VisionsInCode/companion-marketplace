# Companion (Preview)

Pick a cartoon animal and give it a name. **Companion** lives beside your GitHub Copilot chat: its diary grows as you code together, helper animals show what your agents are doing, and recorded matches can bring home a trophy or a plaster. You can type as usual. Voice and meeting notes are optional.

Speech recognition, the voice, voice checks and meeting notes all run on your computer.

> **Preview.** The GitHub Copilot app on Windows x64 or a Mac only. On an Intel Mac, talking to Copilot by voice (speech input) is not available; everything else is. The Mac support has not yet been tested on a real Mac. It is not available in Copilot CLI in a terminal, VS Code or Claude Code. Report problems to Goran; read the [current handoff](../../docs/CURRENT-STATE.md) before changing or testing this copy.

<p align="center"><img src="../../docs/images/voice-companion/voice.png" width="760" alt="Voice mode, side by side: on the left the panel is listening and shows your words as you speak; on the right it reads Copilot's reply aloud, then listens again"></p>

## The idea

I wanted the agents I work with to have a face. Mine is a cat named Kiki. A canvas gives her a place beside the chat, with a shelf for her diary and trophies and room for helper animals below. I can type to Copilot or choose to talk and hear it answer in a local voice. There is no external speech service, extra account or API key. See the [workspace README](../../README.md) for provenance.

## Contents

- [The idea](#the-idea)
- [What you can do](#what-you-can-do)
- [Requirements](#requirements)
- [Install](#install)
- [First use, step by step](#first-use-step-by-step)
- [Using it](#using-it)
- [How it works](#how-it-works)
- [First-run downloads](#first-run-downloads)
- [Where your files are kept](#where-your-files-are-kept)
- [Privacy](#privacy)
- [Known limits](#known-limits)
- [Troubleshooting](#troubleshooting)
- [Update and uninstall](#update-and-uninstall)

## What you can do

| Feature | What it does |
|---|---|
| **Hands-free microphone** | Sends your message when you pause and listens again for your next one. Defaults to written replies so it skips voice playback downloads. |
| **Read replies aloud** | Independent switch: speaks Copilot's replies in addition to showing them in chat. |
| **Talk by voice** | With Hands-free microphone off, press **Listen** and speak. The button turns into **Done**; press it when you finish. Your words stay in the text box so you can fix them, then press **Send**. With Hands-free microphone on, it sends by itself when you pause. |
| **Spoken replies** | Reads the whole reply, or only the first two sentences, in the local Kokoro voice, or in the optional, faster Kitten voice. It can start speaking before the whole reply has arrived. **Speed** goes from 0.75× to 2×. While Copilot works on something you said, it can say a short "One moment." |
| **Show avatar** | Ten cartoon animals (dog, cat, owl, rabbit, lion, bear, tiger, panda, mouse, octopus) whose mouths follow the voice, plus **Illustrated** vector artwork with rich idle animations and motion previews for 9 of the 10 animals (all except panda). On holidays they wear seasonal headwear. Drawn for this app; nothing is downloaded. |
| **Quiet-time animation** | An idle avatar plays a game or checks its phone after 30 seconds, gets sleepy after two minutes, and sleeps after three. Activity wakes it. |
| **Helper animals** | Up to four small animals show Copilot's subagents thinking, working, waiting or idle, with a `+N` count for more and a tick, cross or dash when they finish. A helper started by another helper sits under it. Click one for its start time, run time, model and token counts; anything Copilot did not report says **Unavailable**. |
| **Battle marks** | Marks from recorded matches, read from a file on your computer: a plaster the avatar wears for a week, and a shelf behind it where its best trophy stands. Click the trophy for every trophy and medal with its match stats. See [Battle marks](#battle-marks). |
| **Companion diary** | Select the notebook on the avatar's shelf for time together, chats, finished requests, training, and private model counts. |
| **This week’s Royale** | Optional shelf button beside the notebook and trophies: browse the weekly Companion League lineup, register your companion in the browser, enter the weekly Battle Royale, and copy the public lineup link. Voice is not required. |
| **Settings sections** | A closed section shows its current setting in its header. Voice settings are hidden unless you switch on **Enable voice**. |
| **Name your companion** | Give it a name and start with "Hey &lt;name&gt;", so it ignores talk that is not meant for it. |
| **Your preferences** | Your name (plus pronunciation for spoken replies) and an optional **Thoughtful replies** preference that automatically guides Copilot's replies across your chats on this computer. |
| **Copilot asks** | When Copilot asks you a question, it is read aloud. Click a choice, or say its number or the answer. |
| **Loyal to me** | Sends only spoken words that sound like you. Other voices are held in the panel, not sent. |
| **Meeting notes** | Writes down who says what in a Markdown file on your computer. Nothing is sent while recording. |
| **Camera and screen** | Say "look at this" or "look at my screen" and one photo or screenshot goes with your message. Never at any other time. |
| **Floating window** | Opens the panel as a small app window you can keep on top while you work: Edge on Windows, Edge or Chrome on a Mac (otherwise a browser tab). |

## Requirements

- The GitHub Copilot app on Windows x64 or a Mac. On an Intel Mac speech input is not available (there is no speech runtime for it); you type to Copilot, and replies can still be read aloud.
- No microphone, speech files or audio devices are needed for the companion, its diary or typed chat.
- For optional speech input, Setup can reuse Copilot's compatible cached Foundry Local files, or download the pinned runtime and model on supported computers. A headset helps if you use voice (see [Known limits](#known-limits)).

## Install

Register the Companion League marketplace in the GitHub Copilot app with the commands below. The canvas itself runs only in the app:

```bash
/plugin marketplace add https://github.com/VisionsInCode/companion-marketplace.git
/plugin install companion-league@companion-league
```

The plugin also installs the `companion-setup` skill, so you can ask Copilot "help me set up Companion" at any time.

## First use, step by step

1. **Start a new chat** after installing. Pick **Companion** from the canvas list.
2. **Pick an animal and give it a name.** Select **Meet your companion**. The avatar is on and your selection follows you to other chats. If you already have a saved animal and name, you go straight to your companion with your settings intact.
3. **Type or use the main chat composer.** To use voice, open **Talk with Kiki** (or your own companion's name) and switch on **Enable voice**. Use **Hands-free microphone** to speak and get written replies (skipping voice playback downloads), and independently switch on **Read replies aloud** if you also want replies spoken. In **Setup**, review only the files needed for your chosen switches and choose Download if needed.

Existing voice users keep voice enabled if Kokoro or Kitten is ready, they have an enrolled voiceprint, **Hands-free microphone**, **Read replies aloud**, or **Loyal to me** was on, or they saved a choice for voice, reading amount, speed, language, interruption, silence timeout or the short waiting phrase. Speech input and speaker-recognition files alone do not count because meetings also use them. An explicit **Enable voice** choice takes precedence and does not erase downloaded files, voiceprints or preferences.

## Using it

### Talk with your companion

With **Enable voice** and **Hands-free microphone** on (and **Read replies aloud** off by default), just talk. What you say appears in italics as you speak; when you pause for about 1.5 seconds it is sent, the reply appears written in chat, and the panel listens again for your next message. Switch on **Read replies aloud** separately if you also want Copilot's replies spoken aloud. The collapsed **Talk with &lt;name&gt;** header shows **Listening · written replies** (or **spoken replies** / **Mic paused** / **Mic off**) with a one-click **Pause mic** / **Resume mic** / **Start mic** button right beside it. With **Enable voice** off, there are no speech helpers, downloads or microphone prompts for chat.

<img src="../../docs/images/voice-companion/listening.png" width="420" alt="The Talk by voice card while listening, showing the words heard so far">

- **Language:** *Auto* understands English and Danish. Pick one if you only speak that language.
- **Interrupt by voice:** start talking while it speaks to stop it. Turn this off if you use laptop speakers.
- **Stop the voice:** press **Space** (outside a text box) or click the round orb at the top.
- **What you heard:** when you cut into a reply by talking, **Space** or the orb, your next message tells Copilot where you stopped it, for example *(Voice note: I interrupted your spoken reply while it was saying "The build passed,"; the rest was not read aloud.)*. Only the reply's own words are quoted; with a Windows voice, which does not say how far it got, there is no quote. The note is dropped once another reply is read aloud, or after two minutes.
- **Say "One moment" while Copilot works** (under **Spoken replies**, on by default): if no reply text has arrived 2.5 seconds after you spoke, the voice says a short phrase such as "One moment." or "Let me check." once. A reply that arrives first replaces it. Turn it off if you prefer silence.
- **Speed** (under **Spoken replies**): 0.75× to 2×. The local voices make the audio at that speed, so the pitch stays natural.
- **Pause mic after silence:** the mic stops after this long without speech. Press **Listen**, **Space** or the orb to talk again.
- With **Hands-free microphone** off, press **Listen** and speak. The button turns into **Done**; press it when you finish. Fix the text in the box if needed, then press **Send** (or Ctrl+Enter).

### Settings sections

Below your companion and its helpers are collapsible sections for **Avatar · &lt;name&gt;** (appearance, look, preview, companion name, marks and diary), **Talk with &lt;name&gt;**, **Your preferences** (your name and optional **Thoughtful replies**), **Meeting notes**, and **Camera, screen and window**. **Spoken replies** and **Loyal to me** are nested inside **Talk with &lt;name&gt;** when voice is enabled. Click a folding header to open or close it; the open sections are remembered.

A section opens by itself when it needs you: when you teach it your voice, start a meeting or have a speaker still to name, turn on the camera or share the screen, or when the avatar fails to load. It also opens to show what you would otherwise miss: a meeting that stopped recording or needs a click, blocked sound, and what was or was not sent with a photo or screenshot. The header turns red while something is on, for example "● Recording". If you close the section again, it stays closed until that need comes back, and a section opened this way is not remembered.

### Show avatar

The animal you pick is shown automatically. To change it or hide it, open **Avatar**. Every animal is drawn for this app; nothing is downloaded.

<img src="../../docs/images/voice-companion/talking.png" width="420" alt="The Companion panel reading a reply aloud, with the dog avatar shown and Voice mode on">

- **Look:** *Classic* (default) or *Illustrated* for 9 of the 10 animals (Cat/Kiki, Owl/Moss, Dog, Octopus/Tula, Bear/Bramble, Rabbit/Pip, Tiger/Ember, Mouse/Pebble, and Lion; each remembers its own look). Illustrated Kiki grooms, watches/bats, plays a palm-lined driving game on her TV, checks a cushion phone, and curls up to nap with floating Zs. Illustrated Owl, Dog, Octopus, Bear, Rabbit, Tiger, Mouse and Lion also offer a **Preview** button (including **Ear scratch** and **Groundbeat (sumo stamp)** for Bear). Holiday headwear, battle-mark plasters, and lip-sync work in both looks.
- **View:** *Face close-up* shows the lips best. *Upper body with hands* also shows the hands, which move while it talks.
- **Mouth follows:** *the sound* picks the mouth shapes from what the local voice actually says; *the text* guesses them from the written words. Built-in system voices (Windows or macOS) move only the face.
- **At rest:** after 30 seconds of quiet, the avatar alternates between a handheld game and a phone. After two minutes it yawns and nods off; after three minutes it sleeps. Moving the pointer, clicking, typing, scrolling or speaking wakes it and restarts the clock. Active work, spoken replies, meetings and working helpers keep it awake; idle helpers and hands-free listening can still count as quiet.
- **Helpers:** Copilot's subagents appear as small animals below the avatar, or below the status line when **Show avatar** is off. Up to four are shown, with `+N` for any more: working helpers first, then finished ones, then idle ones. A finished helper gives a thumbs-up and a tick; a failed one gives a thumbs-down and a cross; a cancelled one shrugs and shows a dash. Finished and cancelled helpers stay briefly, while failed helpers stay longer. A word under each name says Working, Waiting, Idle, Done, Failed or Cancelled. A helper started by another helper sits in a row under it, joined by a line; the parent says **Waiting** (with an amber **…**) while a helper it runs in the foreground works. See [Helpers](#helpers).
- **Status:** reply text arriving from Copilot shows **writing**; **speaking** appears while the voice plays. A companion name, when set, appears in the status line. The panel and plugin use a cat-shaped speech-bubble icon.

These v57 additions are imported from the supplied snapshot. Their appearance and event handling in the real Copilot app remain unverified; see [TESTING.md](../../docs/TESTING.md).

#### Helpers

Click a helper (or focus it and press Enter or Space) to open its card. It shows only what Copilot reported:

- **Header:** helper name, model (when reported), and a status pill (**Thinking**, **Working**, **Waiting**, **Done**, **Idle**, **Failed**, or **Cancelled**).
- **Job & Latest:** the short task description (**Job**) and a concise summary of the latest tool step (**Latest**) while the helper is working.
- **Timing & usage:** start time, running/active/finished duration, tool-call count, total tokens (or partial input/output tokens from the last request while running), and whether Copilot waits for it or runs it in the background. If the connection is lost, elapsed time freezes as last observed.
- **View work / View result:** while a helper is working, **View work** opens a scrollable timestamped log of up to 30 recent tool steps (collapsing repeated consecutive steps like `(×2)`). Once finished or idle with output, **View result** renders the helper's bounded result as safe Markdown (no raw HTML; only `http`/`https` links), with a **Work** tab to switch back to its step log.
- **Stop helper:** for active working or idle helpers (when supported by Copilot), pressing **Stop helper** arms a red **Press again to stop** confirmation for 5 seconds; pressing a second time asks Copilot to cancel that sub-agent (`tasks.cancel`).

Full prompts are never read or shown, and detailed steps/results are fetched on demand for the open card rather than broadcast in every SSE update or stored in diagnostics. Press **×** or **Esc**, or click the helper again, to close the card. A finished helper's card stays readable after its animal disappears.

A background helper that finished but can still take a follow-up request is **idle**. It shows a blue **z**, stays on screen, plays a game or checks its phone, then falls asleep. After a 3-minute nap it wakes to play for about 90 seconds, then naps again, and so on until a new request comes. The **z** stays the whole time it is idle. Its card shows active time when Copilot reports it. A new request wakes it and starts a fresh run, resetting its timing, steps, result and token counts. It goes away when Copilot no longer lists it.

The extension also reads Copilot's task list (`tasks.list`, an experimental Copilot call) to pick up helpers that were already running or idle, and uses `tasks.getProgress` (when available) to backfill recent activity for mid-run helpers when you open **View work**. Full prompts are never read, and diagnostics keep counts only. If the call is missing or fails, only live events are used.

These behaviours are covered by simulated-event tests only; how they look and behave in the real Copilot app remains unverified.

#### Battle marks

Marks the companion earned in recorded matches. The avatar wears a **plaster** for a while. Its best **trophy** or **medal** stands on the upper-left shelf beside the diary notebook, with a count when there are more. The helpers keep the space below. Select the trophy, or the plaster on the avatar, to open a card like a helper's: every trophy and medal, newest first, then the plaster, each with its event and date and, when the file gives them, the result, score, moment, up to four match stats and a short story. Ask "How did the match go?" and Copilot answers from the same recorded facts while the avatar is shown. The switch **Show battle marks** is under **Avatar**; it is on at first and shows no marks until there is a marks file.

The league site will own the results. For now the marks come from a file you write yourself, `user\league\marks.json` in the data folder (see [Where your files are kept](#where-your-files-are-kept)); later the league provides the same data. The panel re-reads it every 30 seconds while it is open.

```json
{
  "companionId": "vc-…",
  "marks": [
    { "id": "bridge-plaster", "kind": "plaster", "event": "Bridge exhibition", "date": "2026-11-22",
      "moment": "0:16", "story": "Tumbled against the bridge rail while intercepting Pip." },
    { "id": "bridge-silver", "kind": "trophy", "tier": "silver", "event": "Bridge exhibition", "date": "2026-11-22",
      "result": "2nd of 2", "score": "Pip 19 – Moss 18", "stats": [{ "label": "Beacon time", "value": "18 s" }] }
  ]
}
```

- **kind** is `plaster`, `trophy` or `medal`; a trophy or medal needs a **tier**: `gold`, `silver` or `bronze`. **id** is letters, digits, `-` and `_`, unique in the file. **event** and **date** (`YYYY-MM-DD`) are required; a date after today is not used yet.
- Optional: **result** and **score** (up to 40 characters), **moment** (`m:ss`), **story** (up to 160 characters), **stats** (up to four `label`/`value` pairs) and, for a plaster, **healsOn** (`YYYY-MM-DD`). A plaster heals a week after its date unless **healsOn** says otherwise; a healed plaster is no longer shown. Trophies and medals stay.
- **companionId** is optional. When it is there, the file is used only by the companion with that ID. The ID is made once, in `user\league\companion.json`, and is shown in the panel results (`get_results`).
- An entry with any field that is wrong is skipped whole. The panel says when the file cannot be read or belongs to another companion. At most 12 marks are shown.
- Opening the card adds one to a count for the trophy or plaster selected, in `user\league\opens.json`. Only counts are kept.

These behaviours are covered by tests with simulated events and a fake page; how they look in the real Copilot app remains unverified.

#### Companion diary

Select the **notebook** on the shelf to open your companion's diary. It is there even if you have no trophies. **Today** and **This week** (starting Monday) show training, distinct contributing chats, finished requests, and time together. **All time** shows how much you've worked together; **Models (private)** shows all-time model requests and input/output tokens by model, including helper usage.

Training measures finished work, not model use: one point per finished request that used a main-agent tool, no matter how many steps it took. That includes work started by another agent in its own chat request. The diary does not count helper completions. The first point each day earns two extra, and the total is capped at 20 per local calendar day. Time together adds up finished requests, not idle time between requests. The diary counts work from local Copilot chats where the plugin is enabled, including nested sessions. You do not need to open the panel or add the companion separately to each chat. Turn off **Avatar → Keep a diary** to stop counting and hide the notebook without deleting past entries.

#### This week’s Royale (Companion League)

Select **This week’s Royale** on the shelf beside the notebook and trophies to view the weekly Battle Royale lineup without voice, a microphone, or a chat message. It defaults to `LEAGUE_API_ORIGIN` (`https://companionleague.dev` when unset; must be an HTTP/HTTPS origin with no path, query, hash, or credentials).

- **Browse unlinked:** view the event title, UTC start time, UTC entry cutoff, entrant count, and entrant list before linking.
- **Register:** choose **Register &lt;Name&gt;** to create a browser confirmation link, sign in and confirm your companion's public profile on the league site, then return to the panel. Registration keeps your companion sitting out until you explicitly enter.
- **Enter & share:** choose **Enter &lt;Name&gt;** to join this week's Battle Royale (idempotent if repeated before cutoff) and **Share lineup** to copy the public event link. Switching between **Classic** and **Illustrated** under **Avatar** syncs your linked companion's appearance pack automatically in the background.
- **Link storage:** the companion link is stored locally in `user\league\league-link.json`. Choose **Unlink** inside the card at any time to remove it.

### Name your companion

Open **Avatar** and give it a name, for example "Sarah". Then (under **Talk with &lt;name&gt;** when voice is enabled):

| Setting | Behaviour |
|---|---|
| Needed to start a conversation | Say "Hey Sarah" to start. For 30 seconds after it answers, carry on without the name. |
| Needed every time | Start or end everything with the name. Anything else is not sent. |
| Not needed | Everything it hears with Hands-free microphone is sent. |

Typing, the **Listen** button and answers to Copilot's questions never need the name.

### Loyal to me

1. Download **Speaker recognition**.
2. Open **Loyal to me**, press **Teach my voice** and read the text shown, for about 30 seconds. **Add another sample** makes it more reliable; **Check my voice** tests it.
3. Switch on **Loyal to me**.

Only spoken words that sound like you are sent. Anything else appears under **Others said (not sent)**, kept only in this window, with **It was me — send**, **Share as theirs** and **Dismiss**. Move the **Strictness** slider right to need a closer match. Typed text is never checked. **Forget my voice** deletes the voiceprint.

### Meeting notes

Open **Meeting notes** and press **Start meeting**. Voice chat can stay off. If files are missing, Setup appears here; choose **Download meeting files**, then press **Start meeting** again after they're ready. A paused meeting can be resumed with **Continue here**. Each pause starts a new line, with who said it. The panel stays quiet and sends nothing while it records. **Ask people before you record them.**

<img src="../../docs/images/voice-companion/meeting.png" width="420" alt="Meeting notes recording, with lines from Speaker 1, Speaker 2 and the user, and boxes to name each speaker">

- Your own lines get your name once you have taught it your voice (see [Loyal to me](#loyal-to-me)). Other people are *Speaker 1*, *Speaker 2* and so on.
- **Now speaking** shows who is talking, checked again every 1.5 seconds. It names someone only when the voice clearly matches one person; when it is close to more than one person it shows *not sure who* instead of guessing. A voice that matches nobody heard so far shows as *a new voice*. A clearly distinct speaker can get their own number with as little as two seconds of clear speech. Labels can change early in a meeting while the panel learns the voices. A number that is no longer in use (for example, when two groups turn out to be the same person) is given out again, so the numbers stay close to the number of people.
- Brief replies use the voice match. A `?` in the notes means the speaker was uncertain or there was too little timing information to split a line between speakers. The words are still saved.
- To correct an uncertain reply, click its **?** or open **Review replies** for older lines. Choose a guest, **Me**, or type a name for just that line, then select **Save**. Choose **Unknown (?)** to clear a correction. If the selected speaker changes while the editor is open, reopen the reply before saving. Corrections can be made while recording or on the most recent meeting after Stop. A correction after Stop updates the local notes. Any summary already sent stays as it was.
- Type a name next to a speaker and press Enter to rename them in the notes. The same name on two voices joins them.
- Press **Stop** to finish. The notes are saved as a Markdown file in `user\meetings\` (see [Where your files are kept](#where-your-files-are-kept)).
- Tick **Summarise when I stop** to send the notes to Copilot for a short summary. If voice is enabled, tick **Read it aloud** to hear it. Without the summary tick, nothing from the meeting is sent.

### Camera and screen

**Known unfixed defect:** capture phrases are matched without checking negation. For example, “do not look at my screen” can still attach a screenshot while sharing is enabled. Keep camera and screen sharing off pending a separate fix; see the [handoff](../../docs/CURRENT-STATE.md).

In **Camera, screen and window**, press **Turn camera on** or **Share screen**. Then say "look at this" (camera) or "look at my screen", and one photo or screenshot goes with that message. A red badge shows while the camera or screen is on. Nothing is sent at any other time.

### Floating window

In **Camera, screen and window**, press **Open in a small window** to get a small window you can keep beside other apps. On Windows it is an Edge app window; with PowerToys installed, Win+Ctrl+T keeps it on top. On a Mac it is an Edge or Chrome app window, or a tab in your default browser when neither is installed.

## How it works

The big picture. Everything runs on your computer except **Copilot chat**.

```mermaid
flowchart LR
    mic([Microphone]) --> panel[Companion panel]
    panel -->|audio| stt["Speech to text<br/>Copilot's Foundry Local model"]
    stt -->|text| loyal{"Loyal to me on?"}
    panel -.->|"audio for the voice check<br/>(TitaNet-S)"| loyal
    loyal -->|"off, or your voice"| chat[Copilot chat]
    loyal -->|"someone else"| held["Held in the panel<br/>you send, share or drop it"]
    chat -->|reply text| tts["Local voice<br/>Kokoro or Kitten, sherpa-onnx"]
    tts --> out([Speakers and avatar])

    panel -->|meeting audio| meet["Meeting notes<br/>Silero VAD, pyannote, TitaNet-L"]
    stt -->|meeting text| meet
    meet -->|"who said what"| notes[("Markdown file<br/>in user\meetings")]
    notes -.->|"only when you ask<br/>for a summary"| chat
```

One spoken turn with Hands-free microphone and Read replies aloud:

```mermaid
sequenceDiagram
    actor You
    participant Panel as Companion panel
    participant STT as Speech to text (Foundry Local)
    participant Chat as Copilot chat
    participant TTS as Local voice (sherpa-onnx)
    You->>Panel: speak
    Panel->>STT: microphone audio
    STT-->>Panel: words, shown as you talk
    Note over Panel: you pause for about 1.5 s
    Panel->>Chat: the text, as if you typed it
    Chat-->>Panel: the reply, streamed
    Panel->>TTS: the reply, a sentence at a time
    TTS-->>Panel: audio
    Panel-->>You: voice, and the avatar's mouth moves
    Note over Panel: then it listens again
```

The panel is a Copilot app canvas. The extension serves it from a small server on `127.0.0.1` that needs a secret token. Speech features, when in use, run helpers on your computer for speech to text, the local voice, and speaker checks.

## First-run downloads

The plugin itself is under 0.5 MB. The **Setup** card appears after you enable voice or start a meeting that needs files. Voice setup offers speech input where supported, spoken replies, speaker recognition, and the optional Kitten voice. Meeting setup offers only the files needed to transcribe and label speakers. **Nothing is downloaded until you click Download.** Every file is checked against a pinned SHA-256 before use. **Cancel** stops a download; pressing **Download** again carries on.

Typing to Copilot and reading the written replies work without either group.

**Spoken replies** (about 335 MB): Copilot's replies are read aloud with the Kokoro voice.

| File | What it is | Source | Size | Licence | Stored in |
|---|---|---|---|---|---|
| `sherpa-onnx-node` 2.0.1 | Speech runtime for Node.js | [npm](https://registry.npmjs.org/sherpa-onnx-node/-/sherpa-onnx-node-2.0.1.tgz) | 13 KB | Apache-2.0 | `voice-tts\node_modules\` |
| `sherpa-onnx-win-x64` 2.0.1 | Windows x64 binaries, including ONNX Runtime (Windows only) | [npm](https://registry.npmjs.org/sherpa-onnx-win-x64/-/sherpa-onnx-win-x64-2.0.1.tgz) | 8.8 MB | Apache-2.0 (ONNX Runtime: MIT) | `voice-tts\node_modules\` |
| `sherpa-onnx-darwin-arm64` 2.0.1 | Mac (Apple silicon) binaries, including ONNX Runtime (instead, on such a Mac) | [npm](https://registry.npmjs.org/sherpa-onnx-darwin-arm64/-/sherpa-onnx-darwin-arm64-2.0.1.tgz) | 10 MB | Apache-2.0 (ONNX Runtime: MIT) | `voice-tts/node_modules/` |
| `sherpa-onnx-darwin-x64` 2.0.1 | Mac (Intel) binaries, including ONNX Runtime (instead, on such a Mac) | [npm](https://registry.npmjs.org/sherpa-onnx-darwin-x64/-/sherpa-onnx-darwin-x64-2.0.1.tgz) | 11 MB | Apache-2.0 (ONNX Runtime: MIT) | `voice-tts/node_modules/` |
| Kokoro English v0.19 | Voice model, voices and tokens | [sherpa-onnx release](https://github.com/k2-fsa/sherpa-onnx/releases/tag/tts-models) | 320 MB | Apache-2.0 | `voice-tts\models\kokoro-en-v0_19\` |
| `lexicon-en-us.txt` | US English pronunciation list | [sherpa-onnx release](https://github.com/k2-fsa/sherpa-onnx/releases/tag/tts-models) | 6.3 MB | Not stated by the publisher (built from CMUdict and an English word list) | `voice-tts\models\` |

**Speaker recognition** (about 158 MB): Loyal to me and the speaker labels in meeting notes.

| File | What it is | Source | Size | Licence | Stored in |
|---|---|---|---|---|---|
| `sherpa-onnx-node` and this computer's binaries | Same runtime as above; skipped if already installed | npm | 8.8–11 MB | Apache-2.0 | `voice-tts\node_modules\` |
| NVIDIA TitaNet-S | Voiceprint model for Loyal to me | [sherpa-onnx release](https://github.com/k2-fsa/sherpa-onnx/releases/tag/speaker-recongition-models) | 40 MB | Apache-2.0 ([NeMo](https://catalog.ngc.nvidia.com/orgs/nvidia/teams/nemo/models/titanet_small)) | `voice-id\models\` |
| NVIDIA TitaNet-L | Voiceprint model for meeting notes | [sherpa-onnx release](https://github.com/k2-fsa/sherpa-onnx/releases/tag/speaker-recongition-models) | 101 MB | Apache-2.0 ([NeMo](https://catalog.ngc.nvidia.com/orgs/nvidia/teams/nemo/models/titanet_large)) | `voice-id\models\` |
| Silero VAD | Finds speech in a recording | [sherpa-onnx release](https://github.com/k2-fsa/sherpa-onnx/releases/tag/asr-models) | 0.6 MB | MIT | `voice-id\models\` |
| pyannote segmentation 3.0 | Finds who speaks when | [sherpa-onnx release](https://github.com/k2-fsa/sherpa-onnx/releases/tag/speaker-segmentation-models) | 7.0 MB | MIT | `voice-id\models\pyannote-segmentation-3-0\` |

**Kitten voice, optional** (about 64 MB more): a smaller, faster voice with 8 speakers. It sounds less natural, but it keeps up on a slow computer where the Kokoro voice pauses in the middle of replies. It is offered only when you click **Get the faster Kitten voice…** under **Spoken replies**.

| File | What it is | Source | Size | Licence | Stored in |
|---|---|---|---|---|---|
| Runtime and `lexicon-en-us.txt` | Same as **Spoken replies**; skipped if already installed | as above | 15 MB | as above | `voice-tts\` |
| Kitten TTS nano English v0.8 | Voice model, voices and tokens | [sherpa-onnx release](https://github.com/k2-fsa/sherpa-onnx/releases/tag/tts-models) | 64 MB | Apache-2.0 | `voice-tts\models\kitten-nano-en-v0_8-fp32\` |

Attribution and licence details are in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

## Where your files are kept

On Windows the folder is `%LOCALAPPDATA%\VoiceCompanion`; on a Mac it is `~/Library/Application Support/VoiceCompanion`.

```text
%LOCALAPPDATA%\VoiceCompanion\   (on a Mac: ~/Library/Application Support/VoiceCompanion/)
  voice-tts\      speech runtime and voice models
  voice-id\       speaker models
  user\           settings, your voiceprint (owner.json), meetings\, league\ (battle marks)
  .setup\         download markers and partial downloads
```

The folder is outside the plugin, so plugin updates keep the models and your settings. Set the user environment variable `VOICE_COMPANION_HOME` before starting the Copilot app to use another folder. This copy does not migrate earlier data automatically. Explicitly point that override at the previous installation data folder, or close the app and copy the complete previous data folder into the new default. See the [handoff](../../docs/CURRENT-STATE.md) before doing so.

**Never share the `user\` folder.** It holds your voiceprint.

## Privacy

- Speech-to-text, the voice, voiceprints and speaker labels are all computed on your computer.
- Your voiceprint, settings and meeting notes are stored only in the `user\` folder. Other people's voiceprints are kept in memory only.
- Copilot receives the text you choose to send, as when typing. A photo or screenshot is sent only when you ask Copilot to look. A meeting transcript is sent only when you ask for a summary.
- The only network traffic the plugin adds is the downloads above (after you click **Download**) and optional Companion League requests to `LEAGUE_API_ORIGIN` (only when you open **This week’s Royale**, run a league action, or change appearance while already linked). Replies are read aloud only by voices that run on your computer: Kokoro, Kitten, or an offline Windows voice. Online voices are not offered.
- Companion League requests carry only public companion profile/appearance fields (`plugin`, local companion ID, name, animal, portrait key, appearance pack) and event entry actions. Chat messages, diary totals, model names, and token counts are never sent. Pairing and device tokens stay on the local extension server in `user\league\league-link.json` and are never exposed to the panel page, SSE stream, diagnostics, or Copilot prompts.
- Battle marks are read from `user\league\marks.json` on your computer; nothing about them is sent anywhere. Copilot gets their recorded facts only in the chat where the panel is open and the avatar is shown, so it can answer when you ask about them.
- The diary is saved in `user\league\diary.json` on your computer. It keeps daily counts and duration, model identifiers with request and token totals, and bounded fingerprints to deduplicate events and chats—not prompts, tool arguments, or replies. No diary data is uploaded to a league or other service. When the panel is open with the avatar shown, Copilot gets only days together, time together this week, and today's training, for questions like “How long have we worked together?”; it does not get model names or token totals from the diary.

## Known limits

This is a Preview. These are known from testing:

| Limit | What to do |
|---|---|
| Speech input understands **English and Danish** only. Other languages, for example Swedish, come out as garbled text, sometimes in other alphabets, and Hands-free microphone still sends it. | Speak English or Danish. To use another language, turn **Hands-free microphone** off and check the text before you press **Send**. |
| With laptop speakers, **Interrupt by voice** can hear the companion's own voice and stop the reply by itself. | Use a headset, or turn off **Interrupt by voice** and press **Space** to stop it. |
| A short or unusual companion name can be misheard. | Choose a clear English name, or set the name to **Not needed**. |
| The local voices speak English only. Replies in other languages sound wrong, and a Danish meeting summary is shown in the chat but not read aloud. The **Spoken replies** list offers only English voices. | Ask Copilot to reply in English. |
| On many laptops the Kokoro voice is only just faster than real time, so a reply can pause for a few seconds after the first sentence. | Get the faster Kitten voice under **Spoken replies** and pick it. It sounds less natural but does not pause. |
| Telling voices apart in meeting notes can make mistakes, especially in the first minutes and with short turns. | Check the notes, and rename speakers, before you share them. |
| The panel listens only while it is open. | Keep it open, or use the **Floating window**. |
| The Mac support has not been tried on a real Mac yet. On a Mac the panel may run in Safari's engine rather than Edge's, so the microphone, sound and system voices there are unverified. An Intel Mac has no speech input. | Report what works and what does not to Goran. On an Intel Mac, type to Copilot. |

## Troubleshooting

Ask Copilot "help me with Companion" to use the setup skill. The most common problems:

| Message or symptom | Fix |
|---|---|
| No **Companion** canvas | Start a new chat after installing. Check that `copilot plugin list` shows `voice-companion`. |
| "Copilot's speech model files were not found. Use the chat microphone once to download them." | Click the microphone in an ordinary Copilot chat, wait for the model download, then reopen the panel. |
| The speech files are not downloaded yet | Use **Setup** in Talk with your companion or Meeting notes. |
| "… did not match the expected checksum, so it was not used. Try again." | A proxy or a broken connection changed the file. Try again, or on another network. |
| The avatar does not show | Open **Avatar** and switch on **Show avatar**. If its header says *failed*, the message under **Show avatar** says why; "not being served yet" means restart the Copilot app once. |
| It stops talking by itself | Speaker echo. Use a headset or turn off **Interrupt by voice**. |
| Strange words or letters in what was sent | You spoke a language other than English or Danish. See [Known limits](#known-limits). |

## Update and uninstall

```bash
/plugin update companion-league@companion-league
/plugin uninstall companion-league@companion-league
```

Updating keeps your downloads and settings. Uninstalling removes only the plugin. To remove the models, settings, voiceprint and meeting notes too, close the Copilot app and delete `%LOCALAPPDATA%\VoiceCompanion` on Windows or `~/Library/Application Support/VoiceCompanion` on a Mac (or your `VOICE_COMPANION_HOME` folder).
