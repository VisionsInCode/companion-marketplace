# Companion League for Google Antigravity

Your coding pet (Kiki, Moss, Bramble, Pip, Ember, Pebble, Tula, Scout, Leo, Bao, and Tux) in **Google Antigravity’s side pane** — with live thinking/working tool props, seasonal outfits, private local coding diary, Play drills, 2.5D illustrated Quick Spar, and Companion League.

## Requirements

- **Google Antigravity** (Windows, macOS, or Linux)
- **Node.js 20+** available on your `PATH` (no `npm install` required — the panel is pre-built and the MCP server uses Node built-ins only)

## Install

Clone [companion-marketplace](https://github.com/VisionsInCode/companion-marketplace), then install the `plugins/companion-antigravity` folder:

### Option A: Antigravity CLI
```bash
agy plugin install ./plugins/companion-antigravity
```

### Option B: Copy or link into `~/.gemini/config/plugins/`
- **Windows (PowerShell):**
  ```powershell
  Copy-Item -Recurse .\plugins\companion-antigravity "$env:USERPROFILE\.gemini\config\plugins\companion-antigravity"
  ```
- **macOS / Linux:**
  ```bash
  cp -R ./plugins/companion-antigravity ~/.gemini/config/plugins/companion-antigravity
  ```

Then open **Companion** from the side pane’s **`+`** menu (or full-page from the left sidebar).

## Privacy & local files

- Lifecycle hooks (`hooks.json`) track live `idle` / `thinking` / `working` phase and local coding diary totals without ever storing chat text or tool arguments.
- League features default to `http://localhost:5143`; drills, local Quick Spar, diary, and coaching drafts work offline without it.
- Bundled third-party notices and licenses are in `assets/art/THIRD_PARTY_NOTICES.md` and `assets/art/talkinghead/LICENSE`.
