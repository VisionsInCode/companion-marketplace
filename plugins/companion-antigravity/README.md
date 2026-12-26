# Companion League for Antigravity

Your coding companion (Kiki, Moss, Bramble, Pip, Ember, Pebble, Tula, Scout, Leo, Bao, and Tux) in **Google Antigravity’s side pane**, connected to **[companionleague.dev](https://companionleague.dev)**.

## What’s inside
- **MCP App (`aux_pane` + `global`)**: Single-file `ui://companion/panel.html` built with `@modelcontextprotocol/ext-apps`, featuring all 11 illustrated animals, seasonal holiday outfits, wooden shelf (Diary, Trophies, This week’s Royale, Challenges), and live settings.
- **Lifecycle Hooks (`hooks.json`)**: `SessionStart`, `PreInvocation`, `PreToolUse`, `PostToolUse`, `PostInvocation`, and `Stop` update your companion’s live state (`idle` / `thinking` / `working` with tool props) and private local coding diary (1 training point per finished tool-using request + 2 daily bonus, capped at 20/day — chat text and tool arguments stay private and are never stored).
- **Play & Companion League**: Petting and high-fives, toys, timing drills, 2.5D Quick Spar with coaching tips, Friendly Challenges, **My League** (with Companion Life status), weekly Battle Royale lineup, browser GitHub pairing, and **Sync trophies**.
- **Your preferences & About Companion**: Save your preferred name, toggle **Thoughtful replies** with editable guidance, copy the one-time chat instruction, and check running vs. installed versions.

## Artwork and Play
Tap the head or press `Enter` for a pat. Tap a paw, wing, or tentacle or press `Shift+Enter` for a high-five. Earned keepsakes at Bond 3, 8, and 15 replay a sip, a lift, or an agility move without awarding extra points. Only newly unlocked items have dates.

## Build & test (from source)
```powershell
npm install
npm run build
npm test
```

## Install into Antigravity
Requires **Node.js 20+** on your `PATH` (the panel is pre-built).

```bash
agy plugin install ./plugins/companion-antigravity
```

Or copy `plugins/companion-antigravity` into `~/.gemini/config/plugins/companion-antigravity`. Open **Companion** from the side pane’s **`+`** menu (or full-page from the left sidebar).

## Privacy
Source code, prompts, chat transcripts, coding diary totals, helper counts, model names, and token counts stay on your computer. When you link Companion League, only public lineup fields are shared with **[companionleague.dev](https://companionleague.dev)**. See **[companionleague.dev/privacy](https://companionleague.dev/privacy)**.
