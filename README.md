# Gatodoro & Typewriter

Two cozy, always-on-top pixel-art desktop widgets for Windows that sync directly with plain **Markdown (`.md`) files** — whether you use **Obsidian, Logseq, VS Code, Typora, iA Writer**, or plain local folders — and work together seamlessly.

## Meet the Widgets

* **Gatodoro (`gato + pomodoro`)** — A tiny ginger cat at a retro CRT desk with a Pomodoro & break timer (`5m` / `15m` / custom), daily focus counter, gentle alarm, and automatic `#pomodoro` logging to your Markdown notes.
* **Typewriter** — A tactile pixel-art checklist runner that turns any Markdown plan (`.md`) into a focused step-by-step sheet. Check off tasks, edit inline, undo with `Ctrl+Z`, and click the **cat icon** on any task to send it straight to Gatodoro for a timed focus sprint.

Both apps share three synced themes (**Cozy Gato Ginger**, **Classic Red**, and **Midnight AMOLED**), snap magnetically to screen edges, and stay out of your taskbar while giving you quick access from the **Windows System Tray**.

---

## Quick Start (Windows)

### Option 1: Install as Desktop Apps (Recommended)
1. Download **`Gatodoro-and-Typewriter-Setup-1.0.0.exe`** (or the portable **`Gatodoro-and-Typewriter-1.0.0-win-portable.zip`**) from the Releases page — or build it yourself with `npm.cmd run package:win`.
2. Run the installer (no admin prompt required). It creates Start Menu and Desktop shortcuts for both **Gatodoro** and **Typewriter**.
3. Open either app:
   * **Gatodoro** asks where to log your `#pomodoro` sessions (a single `.md` file or a daily-notes folder using `YYYY-MM-DD.md`).
   * **Typewriter** asks where to keep your plan files (`Documents\Typewriter` or any Markdown notes folder).

### Useful Shortcuts & Tips

#### Gatodoro
* **Hover or click the CRT screen** — Open controls for focus timers (`15/25/45/60m` or custom), break timers (`5/15/30m`), task label, and today's Pomodoro count.
* **Click countdown / `Space`** — Pause or resume.
* **`Enter`** — Start timer, stop alarm, or log session.
* **`Ctrl+C`** — Cancel active timer (`Escape` closes controls or skips logging).
* **`Ctrl+Alt+G`** — Global shortcut to hide or show Gatodoro anytime (customizable).
* **Right-click widget or System Tray icon** — Switch themes, change Markdown log target, mute alarm, toggle **Start on Windows login**, reset position, or quit.

#### Typewriter
* **Load or write a plan** — Drag & drop a `.md` file, paste Markdown (`Ctrl+V`), click `open`, pick from **Recent Plans**, or type tasks directly and press `Ctrl+Enter`.
* **`Space` / `Enter`** — Check off the current task.
* **`↑` / `↓` (or `‹` / `›`)** — Skip between incomplete tasks in Focused mode.
* **`Tab`** — Switch between **Focused** mode and **Full-List** view.
* **`N` (or `+ add`)** — Add a new task directly to your `.md` file.
* **Cat button / `F`** — Send the selected task to Gatodoro (`Shift+Click` starts the timer right away).
* **`Ctrl+Z`** — Undo the last check-off or deleted task.
* **Two orbs beside the spacebar** — Click either orb to switch themes (automatically syncs with Gatodoro).
* **`Ctrl+Alt+T`** — Global shortcut to hide or show Typewriter anytime (customizable).
* **Right-click widget or System Tray icon** — Open/reload plans, switch themes, mute sound effects, toggle **Start on Windows login**, reset position, or quit.

---

## For Developers

### Run from Source (Windows PowerShell)

```powershell
npm.cmd install
npm.cmd run start:gato
npm.cmd run start:typewriter
```

*(Uses `npm.cmd` so PowerShell script execution policies don't block `npm.ps1`.)*

### Run Tests

```powershell
npm.cmd run test:all
```

### Build Windows Installer & Portable ZIP

Generates high-detail pixel-art icons and outputs `Gatodoro-and-Typewriter-Setup-1.0.0.exe` and `Gatodoro-and-Typewriter-1.0.0-win-portable.zip` into `dist/`:

```powershell
npm.cmd run package:win
```

### Project Layout

* `apps/gato` — Gatodoro Electron app + local bridge server
* `apps/typewriter` — Typewriter Electron app + Markdown/sidecar sync + bridge client
* `scripts/` — Pixel-art icon generator and Windows packaging script
* `build/` — Suite installer icon and NSIS shortcut script
