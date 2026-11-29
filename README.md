# Productivity App (Gato & Typewriter)

Minimalist, always-on-top pixel-art desktop widgets built with Electron and connected directly to **Obsidian** via plain Markdown files.

## Apps

1. **`apps/gato` (Gato Pomodoro)** — A compact `144×108 px` transparent desktop widget (`192×144` pixel-art SVG) featuring a ginger pixel cat at a retro 2000s CRT desk with a hover/click AMOLED control flyout. Logs completed and abandoned focus sessions as `#pomodoro` Markdown checklist items into your Obsidian note or Daily Notes folder.
2. **`apps/typewriter` (Coming in Phase 2)** — A matching retro pixel-art checklist runner synced with your Obsidian Markdown plans.

## Running on Windows

From the repository root:

```powershell
npm.cmd install
npm.cmd --workspace=apps/gato start
```

*(Uses `npm.cmd` so PowerShell script execution policies don't block `npm.ps1`.)*

### Gato Controls

* **First launch:** Choose either a single Obsidian `.md` file or your Obsidian Daily Notes folder (`YYYY-MM-DD.md`).
* **Hover or click CRT screen:** Open the AMOLED flyout panel for presets (`15/25/45/60m`), custom duration (`1–180m`), task label, alarm mute toggle, and Obsidian log destination.
* **Right-click anywhere on Gato:** Switch your Obsidian log destination, mute/unmute the alarm sound, reset window position, or quit.
* **Keyboard & Mouse:**
  * `Enter` — Start timer / stop alarm / log session
  * `Click countdown` or `Space` — Pause / resume
  * `Ctrl+C` — Abandon active timer
  * `Escape` — Skip logging (or close flyout)

## Running Tests

```powershell
npm.cmd --workspace=apps/gato test
```

## GitHub Repo Structure Note

This repository currently holds both widgets as npm workspaces under `apps/`. If you'd prefer two separate GitHub repositories (`gato` and `typewriter`), `apps/gato` is self-contained (just copy its contents with its own `package.json` and `.gitignore`).
