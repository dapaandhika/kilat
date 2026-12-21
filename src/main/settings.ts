import os from 'node:os';
import path from 'node:path';
import type { IndexProgress } from './indexer/progress';
import { BrowserWindow, dialog, globalShortcut, ipcMain, nativeTheme, type IpcMainInvokeEvent } from 'electron';
import { defaultConfig, mergeConfig, type Config } from './config';

export interface SettingsStatus { indexing: boolean; files: number; apps: number; progress?: IndexProgress | null }

export interface SettingsHost {
  dist: string;
  version: string;
  getConfig(): Config;
  activeHotkey(): string | null;
  status(): SettingsStatus;
  counts(): { clips: number; notes: number; timers: number };
  ratesUpdated(): number | null;
  dataDir(): string;
  save(next: Config): { activeHotkey: string | null };
  /** Kembalikan ukuran & posisi peluncur ke bawaan. */
  resetWindow(): void;
  suspendHotkey(on: boolean): void;
  reindex(): void;
  clear(kind: 'clipboard' | 'notes' | 'usage'): void;
  openDataDir(): void;
  openConfigFile(): void;
  refreshRates(): Promise<number | null>;
  /** Buka peluncur untuk mencoba pengaturan animasi. */
  tryLauncher(): void;
  /** Tanya lalu copot Kilat (jendela pengaturan sebagai induk dialog). */
  uninstall(parent: BrowserWindow | null): Promise<boolean>;
  /** Diisi oleh jendela pengaturan saat terbuka. */
  onStatus?: (s: SettingsStatus) => void;
}

let win: BrowserWindow | null = null;
let registered = false;

/** Cek apakah sebuah akselerator valid dan belum dipakai aplikasi lain. */
function probeHotkey(accel: string, current: string | null): 'ok' | 'invalid' | 'taken' {
  if (accel === current) return 'ok';
  try {
    if (!globalShortcut.register(accel, () => { /* uji */ })) return 'taken';
    globalShortcut.unregister(accel);
    return 'ok';
  } catch { return 'invalid'; }
}

export function openSettings(host: SettingsHost): void {
  if (win && !win.isDestroyed()) {
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    return;
  }
  if (!registered) { registerIpc(host); registered = true; }

  win = new BrowserWindow({
    width: 880, height: 660, minWidth: 720, minHeight: 520, show: false, title: 'Pengaturan Kilat',
    icon: path.join(host.dist, '..', 'assets', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    autoHideMenuBar: true, backgroundColor: nativeTheme.shouldUseDarkColors ? '#1b1d24' : '#f4f5f8',
    webPreferences: {
      preload: path.join(host.dist, 'preload', 'settings-preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false,
    },
  });
  win.setMenu(null);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.once('ready-to-show', () => win?.show());
  void win.loadFile(path.join(host.dist, 'settings', 'settings.html'));
  host.onStatus = s => { if (win && !win.isDestroyed()) win.webContents.send('settings-status', s); };
  win.on('closed', () => {
    win = null;
    host.onStatus = undefined;
    host.suspendHotkey(false); // jaga-jaga bila jendela ditutup saat merekam hotkey
  });
}

function registerIpc(host: SettingsHost): void {
  const ok = (e: IpcMainInvokeEvent) => !!win && !win.isDestroyed() && e.sender === win.webContents;

  ipcMain.handle('settings-get', e => {
    if (!ok(e)) return null;
    return {
      config: host.getConfig(), defaults: defaultConfig(os.homedir()), activeHotkey: host.activeHotkey(),
      status: host.status(), counts: host.counts(), ratesUpdated: host.ratesUpdated(),
      dataDir: host.dataDir(), version: host.version, platform: process.platform,
    };
  });

  ipcMain.handle('settings-save', (e, incoming: unknown) => {
    if (!ok(e)) return null;
    // Validasi ulang semuanya di proses utama: nilai yang tidak sah diganti nilai saat ini.
    const next = mergeConfig(host.getConfig(), incoming);
    // Posisi seretan (x, y) hanya diubah oleh peluncur sendiri; salinan di jendela Pengaturan bisa sudah usang.
    // Lebar, jumlah baris, dan letak (anchor) boleh diatur dari Pengaturan.
    const cur = host.getConfig().window;
    next.window = { ...next.window, x: cur.x, y: cur.y };
    if (next.window.anchor === 'custom' && cur.x === null) next.window.anchor = cur.anchor;
    const res = host.save(next);
    return { config: next, activeHotkey: res.activeHotkey };
  });

  ipcMain.handle('settings-probe-hotkey', (e, accel: unknown) => {
    if (!ok(e) || typeof accel !== 'string' || accel.length > 60) return 'invalid';
    return probeHotkey(accel, host.activeHotkey());
  });

  ipcMain.handle('settings-suspend-hotkey', (e, on: unknown) => {
    if (!ok(e)) return;
    host.suspendHotkey(on === true);
  });

  ipcMain.handle('settings-pick-folder', async e => {
    if (!ok(e) || !win) return null;
    const res = await dialog.showOpenDialog(win, { title: 'Pilih folder untuk diindeks', properties: ['openDirectory'] });
    return res.canceled ? null : res.filePaths[0] ?? null;
  });

  ipcMain.handle('settings-action', async (e, op: unknown) => {
    if (!ok(e)) return null;
    switch (op) {
      case 'reindex': host.reindex(); return true;
      case 'clear-clipboard': host.clear('clipboard'); return host.counts();
      case 'clear-notes': host.clear('notes'); return host.counts();
      case 'clear-usage': host.clear('usage'); return true;
      case 'open-data': host.openDataDir(); return true;
      case 'open-config': host.openConfigFile(); return true;
      case 'refresh-rates': return host.refreshRates();
      case 'try-launcher': host.tryLauncher(); return true;
      case 'uninstall': return host.uninstall(win);
      case 'reset-window': host.resetWindow(); return true;
      default: return null;
    }
  });
}
