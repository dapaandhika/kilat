# Kilat ⚡ (under development)

A Spotlight-style search and launcher for Windows. Keyboard-first: press **Alt+Space**, type, and press **Enter**.

What you can search and open:
- **Apps**: everything in the Start Menu, including Microsoft Store apps.
- **Files & folders**: Desktop, Documents, Downloads, Pictures, Music, Videos, and your user folder contents.
- **Calculator**: `12*8`, `(1+2)^3`, `200*10%`, `sqrt(16)`, `2pi`.
- **Unit conversion**: `5 km to mi`, `100 c to f`, `2 gb in mb`, `3 hours to minutes`.
- **Web**: `g keyword`, or type an address like `github.com`.
- **System commands**: lock screen, sleep, restart, shut down, sign out, empty Recycle Bin, Settings, Task Manager.
- **Window switching**: type the title of an open window (for example, `youtube`), then press Enter to switch to it.
- **Clipboard history**: `c receipt` searches text you have copied. Enter pastes it back.
- **Exchange rates**: `100 usd to idr`, `50k to usd`, `€20 to rp`. Rates update online every 12 hours and remain usable offline.
- **Emoji**: `:fire`, `:smile`, `:rocket`. Enter pastes the emoji into your active app.
- **Web shortcuts**: `yt song`, `maps monas`, `wiki borobudur`, `tr good morning`, `kbbi`, `img`, `gh`. Customizable.
- **Force-quit frozen apps**: `kill chrome`, then press Enter twice.
- **Quick notes**: `note buy milk` saves a note; `note` on its own shows all notes.
- **Timers**: `timer 10m`, `timer 1h30m`, `timer 10 minutes boil eggs`. Reminders appear in the bottom-right corner of the screen.

## Installation

### Option 1 – Portable ZIP (fastest)
1. Extract `Kilat-0.3.1-win-x64.zip` to any folder, such as `C:\Users\<name>\Apps\Kilat`.
2. Open the extracted `Kilat` folder and run `Kilat.exe`. A lightning icon appears in the system tray (bottom-right corner).
3. Press **Alt+Space**.

Windows SmartScreen may show a warning because this app is not digitally signed. Click **More info → Run anyway**.

To launch Kilat automatically when Windows starts, open **Settings** (see below) and enable **Run at sign-in**.

Updating from an older version: close Kilat from the tray menu (**Exit**), then overwrite the old folder with the new `Kilat` folder. Your settings and history stay safe because they are stored separately.

### Option 2 – Build the installer yourself on Windows
Requires [Node.js 22](https://nodejs.org). Open PowerShell in the source directory:

```powershell
npm install
npm run dist

```

Outputs are placed in `release\`:

* `Kilat-Setup-0.3.1.exe` (installer)
* `Kilat-0.3.1-portable.exe` (single portable executable)

To run without building an installer: `npm start`.

### Uninstalling Kilat

No need to delete the folder manually. Choose one of the following:

* right-click the lightning icon in the tray → **Uninstall Kilat…**,
* **Settings → Data & privacy → Uninstall Kilat…**, or
* open Kilat, type `uninstall`, and press Enter.

Kilat asks for confirmation first. Checking **Also delete my data** (checked by default) removes settings, notes, clipboard history, timers, and the index; uncheck it to keep them. After Kilat exits, the app is removed, "Run at sign-in" is disabled, and a "Kilat has been uninstalled" message appears. For the ZIP build, only Kilat's built-in files (listed in `resources\kilat-files.txt`) are removed; other files you placed in that folder are left untouched. Logs are written to `%TEMP%\kilat-uninstall.log`.

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `Alt+Space` | Open / close Kilat (customizable) |
| `↑` `↓` or `Ctrl+J` `Ctrl+K` | Move selection |
| `Enter` | Open selected item |
| `Ctrl+Enter` | Reveal file in File Explorer |
| `Alt+1` … `Alt+9` | Directly open results 1 … 9 |
| `Ctrl+C` | Copy file path, or calculation result |
| `Ctrl+Delete` | Delete item from clipboard history, delete note, or cancel timer |
| `PageUp` / `PageDown` | Jump 4 results |
| `Tab` / `Shift+Tab` | Cycle categories: All → Apps → Files → Windows → Clipboard → Commands |
| Hold `Tab` + `1` … `5` | Jump directly to category: 1 Apps, 2 Files, 3 Windows, 4 Clipboard, 5 Commands (order configurable) |
| Hold `Tab` + `0` | Return to All |
| `Backspace` in empty box | Exit category, return to All |
| `Ctrl+,` | Open Settings |
| `Esc` | Close |

Destructive commands (restart, shut down, sign out, empty Recycle Bin, sleep) **require pressing Enter twice** to prevent accidental triggers.

### Quick prefixes

| Type | Search only |
| --- | --- |
| `a chrome` | apps |
| `f report` | files & folders |
| `> restart` | system commands (`>` alone shows all) |
| `= 12*8` | calculator |
| `g rendang recipe` | web |
| `w word` | open windows |
| `c address` | clipboard history (`c` followed by a space shows all) |
| `:smile` | emoji |
| `kill notepad` | apps that can be force-quit |
| `note …` / `catatan …` | quick notes |
| `timer 25m focus` | timers |
| `yt`, `maps`, `wiki`, `tr`, `img`, `kbbi`, `gh` | web shortcuts |

### Search tips

* Word initials are enough: `finrep` → *Financial Report 2024.xlsx*, `vsc` → *Visual Studio Code*.
* Multiple words can be typed in any order: `rep 2024`.
* Frequently opened items rise to the top.
* When opened, Kilat shows only the search box. Pick a category (e.g., `Tab`+`1`) without typing to browse its contents: all apps, recently opened files, open windows, clipboard history, or the command list.

## Appearance

Choose a style in **Settings → Appearance** or right-click the lightning tray icon → **Appearance style**:

| Style | Characteristics |
| --- | --- |
| **Classic** (default) | Spotlight-style search capsule, clean and fast |
| **Liquid Glass** | Translucent glass that blurs whatever is behind Kilat; bouncy jelly motion when typing and switching categories |
| **Aurora Kilat** | Dark theme with flowing aurora borders, cursor-following glow, and a burst on open |
| **Retro Terminal** | Green CRT screen with scanlines and monospace typography |
| **Sketch Paper** | Ruled paper, hand-drawn strokes, and highlighter accents |

Liquid Glass includes an **Opacity / Transparency** slider (higher means clearer). Motion is configured in **Settings → Animations**: speed, bounciness (0% smooth like Spotlight, 100% fluid like water), open/close transitions, movement when switching categories and typing, plus subtle details like button tooltips. To blur the screen behind it, Kilat captures the area behind the window right before appearing, making it roughly 0.1–0.2 seconds slower to open in this style only. That capture stays only in memory and is discarded as soon as Kilat closes.

In the same section, **Category order** sets the numbers for `Tab`+number and the `Tab` cycle order.

## Settings

Open with `Ctrl+,` inside Kilat, type `settings`, or right-click the tray icon and select **Settings…**. Changes save automatically.

* **General**: hotkey (press a new key combination directly in the field), fallback hotkey, light/dark/system theme, animations, run at sign-in.
* **Appearance**: style, glass settings (Liquid Glass), and category order for `Tab`+number.
* **Search**: web search engine, indexed folders and their depth, excluded folders.
* **Features**: enable or disable individual features (clipboard, windows, exchange rates, emoji, force-quit, notes, timers), primary currency, and whether Enter pastes directly.
* **Web shortcuts**: add, edit, or remove shortcuts such as `yt`. URLs must use `https://` and include `{q}` for the query.
* **Data & privacy**: clear clipboard history, notes, or usage history; open the data folder.

Settings are stored at `%APPDATA%\Kilat\config.json`. You can still edit that file manually; afterward, select **Reload config** in the tray menu.

## Privacy

* All data (file index, clipboard history, notes, timers, usage stats) stays locally on your computer in `%APPDATA%\Kilat`.
* Clipboard history is **in-memory only** by default and disappears when Kilat closes. Saving to disk happens only if you enable it in Settings.
* Text copied from password managers (flagged as confidential in Windows) is not recorded.
* Liquid Glass captures the screen behind Kilat to blur it. That image exists only in memory while Kilat is open; it is never saved to disk or sent anywhere.
* The only built-in network request fetches exchange rates from open.er-api.com, with no personal data attached. Disable the exchange-rate feature if you prefer no network access.

## Troubleshooting

* **Alt+Space does not respond.** Another app may already claim it, such as PowerToys Run (which uses Alt+Space by default). Kilat then falls back to `Ctrl+Space`. The active hotkey is shown in the tray menu. Change `hotkey` in `config.json` if needed.
* **Some files are missing.** Make sure the folder is in `roots` and not in `exclude`. Hidden folders (starting with a dot) are skipped when `skipHidden` is `true`. The index updates automatically on file changes and performs a full rescan every 30 minutes.
* **Emoji or clipboard items do not paste automatically.** Some apps running as administrator block pastes from standard apps. The content stays in your clipboard, so press `Ctrl+V` manually. You can also turn off **Paste directly on Enter** in Settings → Features.
* **Exchange rates do not appear.** Rates must be downloaded once while online; afterward they remain available offline.
* **"Sleep" triggers hibernation instead.** That is Windows behavior when hibernation is enabled. Disable it with `powercfg /hibernate off` (in an elevated PowerShell).

## For developers

```bash
npm install
npm test           # unit tests (calculator, units, rates, timers, matcher, indexer, watcher, config, helpers)
npm run test:ui    # UI + keyboard tests in Chromium (Playwright)
npm run test:e2e   # real Electron app (on Linux: xvfb-run -a npm run test:e2e)
node tests/ui/morph-overlap.cjs   # frame-by-frame check: icons do not overlap during category morph across all styles
npm start          # run from source

```

Structure:

* `src/main/`: main process (window, tray, hotkey, IPC, search, indexer)
* `src/main/providers/`: apps, files, calculator, units, web, system commands
* `src/main/indexer/`: folder traversal (worker thread), cache, watcher
* `src/preload/`: safe bridge to renderer (contextIsolation + sandbox)
* `src/main/features/`: clipboard & notes, timers, emoji, exchange rates, windows & processes
* `src/main/win/`: Windows helpers (C# via PowerShell) for window listing, focus, paste, and Store app icons
* `src/renderer/`: launcher UI
* `src/settings/`: Settings window
* `src/banner/`: timer notifications

```

```
