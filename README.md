# Companion League by VisionsInCode

Choose and name an illustrated animal that sits beside your chat, reacts while you work and plays with you when your chat is idle.

| App | Availability |
| --- | --- |
| Codex desktop on Windows x64 | Public preview (0.2.96 · Node.js bundled) |
| GitHub Copilot app (Windows x64 & macOS) | Public preview (0.2.96 · installation testing in progress) |
| Google Antigravity (Windows, macOS & Linux) | Public preview (0.2.96 · requires Node.js 20+) |

## New in 0.2.96

- All three plugins now connect to **[companionleague.dev](https://companionleague.dev)** by default.
- Cross-app **Friendly Challenges**, **Open to challenges**, **Rivalries**, Quick Spar **Coaching tips**, and global companion name sync.
- Read-only **Companion Life** status sync (displays synced keepsake, trick learned, and shared days from `companionleague.dev/play?life=1` when linked).
- Codex continues to show guidance when opened before the first chat message or while confirming the saved chat. Open **Play → Spar** for the 15-second illustrated practice match.

## Install for Codex desktop

Use Codex desktop on an Intel or AMD Windows x64 PC. Official Node.js `v24.22.3` is bundled (see [Security, Privacy & Trust](#security-privacy--trust) below). *(macOS builds for Codex are not yet published in this marketplace.)*

If Companion is already installed through a setup program or local marketplace folder, use a separate Codex test profile for the Git marketplace install. If you already installed from this Git repository, follow the upgrade steps below.

1. In Codex desktop, open **Plugins → Add → Add a marketplace**.
2. Paste `https://github.com/VisionsInCode/companion-marketplace.git` into **Source**. Leave **Git ref** and **Sparse paths** empty, then select **Add marketplace**.
3. In **Plugins → Browse directory**, search for **Companion League** and select **+** to install it.
4. Open an existing local chat, or send your first message in a new local chat. Then choose **Companion** from that chat's panel menu.
5. Choose and name your animal, then select **Meet your companion**. Open **About Companion → Check versions** and confirm both versions show **0.2.96**. If the panel menu still omits Companion or About still shows the old version, restart Codex.

### Upgrade an existing Git installation

For installations under `companion-codex-marketplace` (0.2.88 or later), pause voice and close the Companion panel. In **Plugins → Marketplace**, select **Upgrade** next to **Companion** on 0.2.88 or **Companion League** on later versions. If the plugin is missing from **Plugins** after the upgrade, find **Companion League** in **Browse directory** and select **+**.

Return to an existing local chat, or send your first message in a new local chat. Then open **Companion** from that chat's panel menu. Use **About Companion → Check versions** to confirm **0.2.96**. Restart Codex if About still shows the old version.

#### Migrate the older marketplace

Use these steps only for the earlier `voicecompanion-codex-marketplace` registration. In **Plugins**, verify that the old marketplace `voicecompanion-codex-marketplace` points to the Git URL above. Turn off its **Companion** plugin, then remove that old marketplace in Codex. Keep the local Companion data folder.

Add the same Git URL again using the steps above. It registers as `companion-codex-marketplace` and displays as **Companion League**. In **Plugins → Browse directory**, search for **Companion League** and select **+**. Open an existing local chat, or send your first message in a new local chat. Then open **Companion** from that chat's panel menu. If the panel menu still omits Companion, restart Codex. Your animal, name, diary, Play progress and preferences should still be there. If onboarding appears, stop before saving a new profile.

## Connecting to a new chat

Open Companion in an existing local Codex chat, or send your first message in a new chat before opening it. If you opened Companion too soon, close and reopen just the Companion tab in the same chat after your first message. You don’t need to send it again.

If you leave the tab open, Companion can try to verify the saved chat. The handoff check reads a limited portion of the Windows Store Codex desktop logs on your PC to confirm that the panel moved to the saved chat. **Tools & connection** can show whether the log changed, an entry is incomplete, or confirmation is still pending. If the first reply has already finished when the handoff verifies, you may briefly see **Connected to this chat**.

## Install in GitHub Copilot app

Available for the GitHub Copilot app on Windows x64 and macOS (uses Copilot's built-in extension runtime; optional local voice files download only when you choose **Download** in **Setup**).

1. In the Copilot app (or Copilot CLI), register the marketplace and install the plugin:
   ```bash
   /plugin marketplace add https://github.com/VisionsInCode/companion-marketplace.git
   /plugin install companion-league@companion-league
   ```
   *(If you previously installed the `voice-companion@companion-league` preview, uninstall `voice-companion` first and install `companion-league@companion-league`; your saved companion, diary, and models stay intact.)*
2. Start a **new** Copilot app chat. Copilot will show its standard one-time extension approval prompt (`Run plugin:companion-league:companion?`) because the panel runs a local extension server on your computer — choose **Always allow this extension to run for this location** (all source code is readable in `plugins/companion-copilot` and runs locally without uploading your chats).
3. Open **Companion** from the canvas list, choose and name your animal, then try **Play → Spar** for the 15-second illustrated Quick Spar.

See [plugins/companion-copilot/README.md](plugins/companion-copilot/README.md) for optional local voice, meeting notes, and macOS notes.

## Install in Google Antigravity

Available for Google Antigravity on Windows, macOS, and Linux. Requires **Node.js 20+** on your `PATH` (no `npm install` needed — the MCP App panel is pre-built).

1. Clone this repository:
   ```bash
   git clone https://github.com/VisionsInCode/companion-marketplace.git
   cd companion-marketplace
   ```
2. Install `plugins/companion-antigravity` using the Antigravity CLI or by copying it into `~/.gemini/config/plugins/`:
   - **Antigravity CLI:**
     ```bash
     agy plugin install ./plugins/companion-antigravity
     ```
   - **Manual copy (Windows PowerShell):**
     ```powershell
     Copy-Item -Recurse .\plugins\companion-antigravity "$env:USERPROFILE\.gemini\config\plugins\companion-antigravity"
     ```
   - **Manual copy (macOS / Linux):**
     ```bash
     cp -R ./plugins/companion-antigravity ~/.gemini/config/plugins/companion-antigravity
     ```
3. Open **Companion** from the side pane's **`+`** menu (or full-page from the left sidebar).

See [plugins/companion-antigravity/README.md](plugins/companion-antigravity/README.md) for details.

## Security, Privacy & Trust

- **Local-first privacy:** Source code, prompts, chat transcripts, coding diary details, helper counts, model names, token counts, and optional voice recordings **never leave your computer**. Read the full policy and manage/delete your League data at **[companionleague.dev/privacy](https://companionleague.dev/privacy)**.
- **Why Copilot prompts for extension approval:** The GitHub Copilot plugin runs a local HTTP/SSE extension server bound strictly to loopback (`127.0.0.1`) with a per-run random token so the canvas can animate locally without sending your chats anywhere.
- **Why Codex bundles `node.exe`:** To give Windows x64 users a zero-prerequisite install, `plugins/companion-codex/runtime/node.exe` is the official Node.js `v24.22.3` binary extracted directly from `nodejs.org`. Its archive and executable SHA-256 checksums are recorded in `plugins/companion-codex/runtime/distribution.json` alongside the original `runtime/LICENSE`.
- **License:** MIT License — see [LICENSE](LICENSE). Third-party bundled notices remain intact in each plugin folder.

## Local access, diary and voice

- Companion needs read access to local session records to react to your chat. It saves your companion profile and Play progress on this PC.
- **Keep a diary** in **Avatar** starts on for new companions. It counts supported activity, including earlier chats, and saves local totals without conversation text or audio. Turn it off to stop counting and keep existing totals. If you ask your assistant about the diary, selected summary totals can enter the conversation.
- Voice in Codex and GitHub Copilot starts off for new companions. In **Talk**, select **Enable voice** and follow the setup. The first local microphone setup downloads about 157 MB. The microphone test transcribes locally and leaves your chat untouched. To send a voice message in Codex, verify the chat in **Tools & connection** and explicitly start the **Hands-free microphone**. **Read replies aloud** is a separate choice. Select **Pause** or disable voice when you finish. If you're unsure whether a message was sent, check that chat before speaking it again.
- League in this beta expects a local service at `http://localhost:5143`. Drills, local Spar and coaching work without it.

Bundled third-party licenses and notices are included with each plugin ([Codex](plugins/companion-codex), [GitHub Copilot](plugins/companion-copilot), [Antigravity](plugins/companion-antigravity)).
