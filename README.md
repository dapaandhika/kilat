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
