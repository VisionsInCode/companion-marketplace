<div align="center">
  <img src="docs/images/hero-banner.png" alt="Companion League — Your coding buddy has a wild side" width="100%" />

  <h1>Companion League</h1>
  <p><strong>Adopt an illustrated animal that sits right beside your code — reacts while you work, plays when you wait, and competes in Saturday’s Battle Royale.</strong></p>

  <p>
    <a href="https://companionleague.dev/play"><img src="https://img.shields.io/badge/Try_in_browser-companionleague.dev-204d38?style=for-the-badge" alt="Try in browser" /></a>
    <a href="https://companionleague.dev/events/current"><img src="https://img.shields.io/badge/Weekly_Royale-Live_lineup-d9a12b?style=for-the-badge" alt="Weekly Battle Royale" /></a>
    <a href="https://companionleague.dev/privacy"><img src="https://img.shields.io/badge/Privacy-Local--first-3b6e52?style=for-the-badge" alt="Local-first privacy" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-4f5b52?style=for-the-badge" alt="MIT License" /></a>
    <img src="https://img.shields.io/badge/Version-0.2.96-183e30?style=for-the-badge" alt="Version 0.2.96" />
  </p>

  <p>
    <a href="#see-it-in-action">Screenshots</a> ·
    <a href="#install">Install</a> ·
    <a href="#new-in-0296">What’s new</a> ·
    <a href="#security-privacy--trust">Security &amp; Privacy</a>
  </p>
</div>

---

## Why adopt a companion?

- **Lives right beside your chat.** Choose and name one of 11 hand-inked animals inside **Codex**, **GitHub Copilot**, or **Google Antigravity**. It thinks, reads, runs tests, celebrates green builds, and naps while you pause.
- **Play & train while you wait.** Pat its head, offer snacks, run signature-move drills, play **Fetch** in the sunlit storybook den, or step into a **15-second Quick Spar** right from your coding app.
- **Compete & show it off.** Enter Saturday’s Battle Royale, send friendly cross-app challenges, track head-to-head rivalries, and pin a live animated companion card straight to your GitHub profile README.
- **Private by default.** Your code, chats, coding diary, model names, token counts, and optional voice recordings **never leave your computer**.

---

## Meet all 11 companions

<p align="center">
  <a href="https://companionleague.dev/animals">
    <img src="docs/images/roster-strip.png" alt="All 11 coding companions: Kiki, Oreo, Moss, Bramble, Pip, Pebble, Tula, Tux, Ember, Bao, and Leo" width="100%" />
  </a>
</p>

<p align="center">
  <sub>Each species has its own personality, signature move, toy, trick, adventure friend, and keepsake. <a href="https://companionleague.dev/animals">Browse all 11 animals →</a></sub>
</p>

---

## See it in action

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/images/quick-spar.png" alt="15s Quick Spar stadium arena with Oreo landing Trail Rush against Bramble" width="100%" /><br />
      <strong>15s Quick Spar &amp; Coaching</strong><br />
      <sub>Test signature moves in the animated 2.5D ring, pick your game plan, and get tactical rematch tips.</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/images/storybook-den.png" alt="Companion Life storybook coding den with Oreo playing Fetch" width="100%" /><br />
      <strong>Companion Life Storybook Den</strong><br />
      <sub>Teach species-unique tricks, offer treats, explore adventures, and sync keepsakes from phone to desktop.</sub>
    </td>
  </tr>
</table>

<p align="center">
  <a href="https://companionleague.dev/companions">
    <img src="docs/images/github-card.png" alt="Animated GitHub Profile README companion card for Ember the Tiger" width="540" />
  </a><br />
  <sub><strong>Live GitHub Profile Card</strong> — show your companion, connected coding app, and a one-click challenge button right on your GitHub profile.</sub>
</p>

---

## Install

| Coding App | Platform & Requirements | Status |
| --- | --- | --- |
| **Codex desktop** | Windows x64 · Official Node.js `v24.22.3` bundled *(macOS coming later)* | Public preview (`0.2.96`) |
| **GitHub Copilot app** | Windows x64 & macOS · Uses Copilot’s built-in extension runtime | Public preview (`0.2.96` · testing in progress) |
| **Google Antigravity** | Windows, macOS & Linux · Requires Node.js 20+ (no `npm install` needed) | Public preview (`0.2.96`) |

> **No install required to try it:** Open **[companionleague.dev/play](https://companionleague.dev/play)** in your browser to meet any of the 11 animals, run Quick Spar, and explore Companion Life right away.

### Codex desktop (Windows x64)

1. Open **Plugins → Add → Add a marketplace**.
2. Paste `https://github.com/VisionsInCode/companion-marketplace.git` into **Source** (leave **Git ref** and **Sparse paths** empty) and select **Add marketplace**.
3. Search for **Companion League** in **Plugins → Browse directory** and select **+**.
4. Open an existing local chat (or send your first message in a new local chat), then pick **Companion** from that chat’s panel menu.
5. Choose and name your animal, then check **About Companion → Check versions** shows **0.2.96** (restart Codex if needed).

<details>
<summary>Upgrade an existing Codex Git install, migrate older marketplace, or new-chat handoff tips</summary>

#### Upgrade from `0.2.88+` (`companion-codex-marketplace`)
Pause voice and close the Companion panel. In **Plugins → Marketplace**, select **Upgrade** next to **Companion League** (or **Companion** on `0.2.88`). If missing from **Plugins**, re-add it from **Browse directory**. Return to an existing chat (or send your first message in a new chat) and confirm **About Companion → Check versions** shows **0.2.96**.

#### Migrate the older `voicecompanion-codex-marketplace`
In **Plugins**, turn off the old **Companion** plugin and remove `voicecompanion-codex-marketplace` (keep your local Companion data folder). Add the same Git URL above — it registers as `companion-codex-marketplace` (**Companion League**) and keeps your existing animal, name, diary, Play progress, and preferences.

#### Connecting to a new Codex chat
Send your first message in a new chat before opening Companion. If you opened Companion too soon, close and reopen just the Companion tab in the same chat after sending. **Tools & connection** reports whether chat verification is still pending; once confirmed, live reactions start automatically.

</details>

### GitHub Copilot app (Windows x64 & macOS)

1. Register the marketplace and install in the Copilot app or Copilot CLI:
   ```bash
   /plugin marketplace add https://github.com/VisionsInCode/companion-marketplace.git
   /plugin install companion-league@companion-league
   ```
   <sub>*(Previously installed `voice-companion@companion-league`? Uninstall it first — your saved companion, diary, and models stay intact.)*</sub>
2. Start a **new** Copilot app chat and accept Copilot’s standard one-time local extension prompt (`Run plugin:companion-league:companion?` → **Always allow**). All code runs locally on loopback and never uploads your chats.
3. Open **Companion** from the canvas list, name your animal, and try **Play → Spar**.

See [plugins/companion-copilot/README.md](plugins/companion-copilot/README.md) for optional local voice, meeting notes, and macOS notes.

### Google Antigravity (Windows, macOS & Linux)

Requires **Node.js 20+** on your `PATH` (the MCP App panel is pre-built).

1. Clone this repository:
   ```bash
   git clone https://github.com/VisionsInCode/companion-marketplace.git
   cd companion-marketplace
   ```
2. Install `plugins/companion-antigravity`:
   ```bash
   # Antigravity CLI
   agy plugin install ./plugins/companion-antigravity

   # Or copy manually:
   # Windows PowerShell: Copy-Item -Recurse .\plugins\companion-antigravity "$env:USERPROFILE\.gemini\config\plugins\companion-antigravity"
   # macOS / Linux:      cp -R ./plugins/companion-antigravity ~/.gemini/config/plugins/companion-antigravity
   ```
3. Open **Companion** from the side pane’s **`+`** menu (or full-page from the left sidebar).

See [plugins/companion-antigravity/README.md](plugins/companion-antigravity/README.md) for details.

---

## New in 0.2.96

- All three plugins now connect to **[companionleague.dev](https://companionleague.dev)** by default.
- Cross-app **Friendly Challenges**, **Open to challenges**, **Rivalries**, Quick Spar **Coaching tips**, and global companion name sync.
- Read-only **Companion Life** status sync (shows synced keepsake, trick learned, and shared days from `companionleague.dev/play?life=1` when linked).
- **Antigravity parity:** Added **Your preferences** (preferred name, **Thoughtful replies** toggle & custom instruction copy) and **About Companion** (version check).
- **Focused public preview:** Classic look, Voice/Talk, Meeting notes, and Camera are hidden by default while they are finalized (code preserved; set `COMPANION_EXPERIMENTAL_FEATURES=1` to opt in for local development).
- Codex keeps clear guidance when opened before the first message or while confirming a saved chat.

---

## Security, Privacy & Trust

- **Local-first privacy:** Source code, prompts, chat transcripts, coding diary details, helper counts, model names, token counts, and optional voice recordings **never leave your computer**. Read the full policy or delete your League data anytime at **[companionleague.dev/privacy](https://companionleague.dev/privacy)**.
- **Why Copilot prompts for extension approval:** The GitHub Copilot plugin runs a local HTTP/SSE extension server bound strictly to loopback (`127.0.0.1`) with a per-run random token so the canvas can animate locally without uploading your chats.
- **Why Codex bundles `node.exe`:** For a zero-prerequisite Windows x64 install, `plugins/companion-codex/runtime/node.exe` is the official Node.js `v24.22.3` binary extracted directly from `nodejs.org`. Its archive and executable SHA-256 checksums are recorded in `plugins/companion-codex/runtime/distribution.json` alongside `runtime/LICENSE`.
- **Optional diary & voice:** **Keep a diary** stores local totals only (no conversation text or audio) and can be turned off anytime. Voice in Codex and GitHub Copilot starts off and only downloads speech models (~157 MB) when you explicitly click **Enable voice / Download**.
- **Optional League connection:** Drills, local Spar, and coaching work completely offline. When linked, plugins connect to **[companionleague.dev](https://companionleague.dev)** with read-only public GitHub profile identity.
- **License & notices:** MIT License — see [LICENSE](LICENSE). Bundled third-party licenses remain intact inside each plugin ([Codex](plugins/companion-codex), [GitHub Copilot](plugins/companion-copilot), [Antigravity](plugins/companion-antigravity)).
