# Companion League for GitHub Copilot

Adopt one of 11 illustrated animals right beside your GitHub Copilot chat. **Companion League** reacts as your agent works, shows helper animals for subagents, tracks your private local coding diary, and connects optionally to **[companionleague.dev](https://companionleague.dev)**.

> **Public preview:** Designed for the GitHub Copilot desktop app on Windows x64 and macOS *(macOS testing in progress)*. Uses Copilot’s built-in extension runtime — no separate Node.js install needed.

## What’s included

- **11 illustrated coding companions** — Kiki (cat), Oreo (dog), Moss (owl), Bramble (bear), Pip (rabbit), Pebble (mouse), Tula (octopus), Tux (penguin), Ember (tiger), Bao (panda), and Leo (lion), with seasonal holiday outfits.
- **Live coding & helper reactions** — reacts while Copilot thinks, searches, edits, runs tests, or finishes tasks. Up to four helper animals show active subagents with a `+N` overflow badge.
- **Play, Drills & 2.5D Quick Spar** — pat its head, offer snacks, practice signature-move timing drills, and run 15-second Quick Spar matches with coaching tips.
- **Friendly Challenges, Weekly Royale & Companion Life** — browse **This week’s Royale**, manage **Open to challenges**, track head-to-head rivalries, sync trophies and battle marks, and view Companion Life status from `companionleague.dev/play?life=1`.
- **Private local diary & preferences** — click the notebook on the shelf for daily/weekly/lifetime totals (stored only on your computer). Save your preferred name and **Thoughtful replies** instruction under **Your preferences**.

## Install

```bash
/plugin marketplace add https://github.com/VisionsInCode/companion-marketplace.git
/plugin install companion-league@companion-league
```

<sub>*(Previously installed `voice-companion@companion-league`? Uninstall it first — your saved companion, diary, and settings stay intact.)*</sub>

1. Start a **new** GitHub Copilot app chat.
2. Accept Copilot’s standard one-time local extension approval (`Run plugin:companion-league:companion?` → **Always allow**).
3. Open **Companion** from the canvas list, pick and name your animal, and try **Play → Spar**.

## Privacy & local architecture

- **Local-first:** Source code, prompts, chat transcripts, coding diary details, helper counts, model names, and token counts **never leave your computer**.
- **Why Copilot asks for extension approval:** The extension serves the Companion canvas from a local HTTP/SSE server bound strictly to loopback (`127.0.0.1`) with a per-run random token.
- **Optional League sync:** Drills, local Quick Spar, and coaching work offline. When linked, the plugin connects to **[companionleague.dev](https://companionleague.dev)** using read-only public GitHub profile identity. Read the full policy or delete your League data anytime at **[companionleague.dev/privacy](https://companionleague.dev/privacy)**.
- **Focused public preview:** Experimental features still under development are hidden by default while they are finalized (code preserved; set `COMPANION_EXPERIMENTAL_FEATURES=1` before launching Copilot to opt in for local development).

## Update & uninstall

```bash
/plugin update companion-league@companion-league
/plugin uninstall companion-league@companion-league
```

Updating keeps your saved companion, diary, and preferences.
