# Companion for Antigravity (`VoiceCompanion-Antigravity`)

With the projects checked out side by side, open the [shared Companion brain](../VoiceCompanion-Codex/docs/COMPANION-BRAIN.md) for product decisions, character direction and the latest checks across all four projects.

Your coding companion (Kiki, Moss, Bramble, Pip, Ember, Pebble, Tula, Scout, Leo, Bao, and Tux) in **Google Antigravity’s side pane**, connected to the shared **Companion League** API.

## What’s inside
- **MCP App (`aux_pane` + `global`)**: Single-file `ui://companion/panel.html` built with `@modelcontextprotocol/ext-apps`, featuring all 11 animals in Illustrated and Classic, seasonal holiday outfits, wooden shelf (Diary, Trophies, This week’s Royale), and Companion settings.
- **Lifecycle Hooks (`hooks.json`)**: `SessionStart`, `PreInvocation`, `PreToolUse`, `PostToolUse`, `PostInvocation`, and `Stop` update Kiki’s live state (`idle` / `thinking` / `working` with tool props) and private local coding diary (1 training point per finished tool-using request + 2 daily bonus, capped at 20/day — chat text and tool arguments stay private and are never stored).
- **Companion League Sync**: Weekly Battle Royale lineup, browser GitHub registration/pairing, weekly entry, **Sync trophies** into `user/league/marks.json`, **View league profile**, and clickable **Watch replay** links.

## Artwork and Play

The app bundles a pinned Companion art release locally. In the VoiceCompanion-Codex checkout run `node companion-art/release.mjs sync antigravity ../VoiceCompanion-Antigravity`, then rebuild and test here. The release includes the personality and motion modules. The app owns its UI, local diary and League connection.

Tap the head or press Enter for a pat. Tap a paw, wing or tentacle or press Shift+Enter for a high-five. Earned keepsakes at Bond 3, 8 and 15 replay a sip, a lift or an agility move without awarding extra points. Only newly unlocked items have dates.

## Build & test
```powershell
npm install
npm run build
npm test
```

## Link into Antigravity
Install this plugin from `https://github.com/VisionsInCode/companion-marketplace` using `agy plugin install ./plugins/companion-antigravity` or copy it into `~/.gemini/config/plugins/companion-antigravity`.
Open the **Companion** tab from the side pane’s **`+`** menu (or full-page from the left sidebar).
