import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { Worker } from 'node:worker_threads';
import {
  app, BrowserWindow, clipboard, globalShortcut, ipcMain, Menu, nativeImage, screen, shell, Tray,
  type IpcMainEvent, type IpcMainInvokeEvent,
} from 'electron';
import { loadConfig, type Config } from './config';
import { search } from './search';
import { UsageStore } from './usage';
import { FileIndex, loadCache, saveCache } from './indexer/file-index';
import { IndexWatcher } from './indexer/watcher';
import { AppIndex, scanApps } from './providers/apps';
import { nodeExec, runAction, type Mode } from './actions';
import type { Filter, Item, ItemView } from './types';

const WIDTH = 680;
const MIN_HEIGHT = 76;
const FILTERS: Filter[] = ['all', 'app', 'file', 'command'];

let win: BrowserWindow | null = null;
let tray: Tray | null = null;
let config: Config;
let configFile = '';
let watcher: IndexWatcher | null = null;
let indexing = false;
let worker: Worker | null = null;
let quitting = false;
let activeHotkey: string | null = null;

const files = new FileIndex();
const apps = new AppIndex();
let usage: UsageStore;
/** Item dari pencarian terakhir, dipakai saat renderer meminta aktivasi berdasarkan id. */
const known = new Map<string, Item>();
const iconCache = new Map<string, string | null>();

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => showWindow());
  app.whenReady().then(init);
}

app.on('window-all-closed', () => { /* tetap hidup di tray */ });
app.on('before-quit', () => { quitting = true; });
app.on('will-quit', () => { globalShortcut.unregisterAll(); usage?.flush(); watcher?.stop(); });

function init(): void {
  app.setAppUserModelId('app.kilat');
  // Tanpa menu aplikasi: menghilangkan akselerator bawaan (Ctrl+W menutup, Ctrl+R memuat ulang, dst.).
  Menu.setApplicationMenu(null);
  const userData = app.getPath('userData');
  configFile = path.join(userData, 'config.json');
  config = loadConfig(configFile, os.homedir());
  usage = new UsageStore(path.join(userData, 'usage.json'));
  files.replaceAll(loadCache(path.join(userData, 'index-cache.json')));

  createWindow();
  createTray();
  registerHotkey();
  registerIpc();
  applyLoginItem();

  void refreshApps();
  void reindex();
  // Pindai ulang penuh berkala: menangkap perubahan yang terlewat watcher (mis. folder yang dipindah).
  setInterval(() => void reindex(), 30 * 60_000).unref();
  setInterval(() => void refreshApps(), 60 * 60_000).unref();
}

function createWindow(): void {
  win = new BrowserWindow({
    width: WIDTH, height: MIN_HEIGHT, show: false, frame: false, transparent: true, resizable: false,
    movable: false, minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true,
    alwaysOnTop: true, hasShadow: false, backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false,
    },
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  void win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  // Tidak ada navigasi atau jendela baru dari renderer.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.on('blur', () => hideWindow());
  // Jendela hanya disembunyikan, tidak pernah ditutup, kecuali saat keluar dari aplikasi.
  win.on('close', e => { if (!quitting) { e.preventDefault(); hideWindow(); } });
  // Bila renderer crash, muat ulang agar hotkey tetap berguna.
  win.webContents.on('render-process-gone', () => { if (!quitting) win?.reload(); });
  win.on('closed', () => { win = null; });
}

function showWindow(): void {
  if (!win) return;
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const wa = display.workArea;
  win.setBounds({
    x: Math.round(wa.x + (wa.width - WIDTH) / 2),
    y: Math.round(wa.y + wa.height * 0.18),
    width: WIDTH, height: MIN_HEIGHT,
  });
  win.show();
  win.focus();
  win.webContents.send('show');
  sendStatus();
}

function hideWindow(): void {
  if (win?.isVisible()) win.hide();
  known.clear();
}

function toggleWindow(): void {
  if (win?.isVisible()) hideWindow(); else showWindow();
}

function registerHotkey(): void {
  globalShortcut.unregisterAll();
  activeHotkey = null;
  for (const accel of [config.hotkey, config.fallbackHotkey]) {
    try {
      if (globalShortcut.register(accel, toggleWindow)) {
        activeHotkey = accel;
        console.log(`[kilat] hotkey aktif: ${accel}`);
        return;
      }
    } catch (e) {
      console.warn(`[kilat] hotkey tidak valid: ${accel}`, e);
    }
    console.warn(`[kilat] hotkey ${accel} sedang dipakai aplikasi lain`);
  }
  console.error('[kilat] tidak ada hotkey yang bisa didaftarkan; gunakan ikon tray');
}

function createTray(): void {
  const icon = nativeImage.createFromPath(path.join(__dirname, '..', '..', 'assets', 'tray.png'));
  tray = new Tray(icon);
  tray.setToolTip('Kilat');
  tray.on('click', () => showWindow());
  const menu = () => Menu.buildFromTemplate([
    { label: activeHotkey ? `Buka (${activeHotkey})` : 'Buka (hotkey tidak aktif)', click: () => showWindow() },
    { label: 'Muat ulang konfigurasi && indeks', click: () => { reloadConfig(); tray?.setContextMenu(menu()); } },
    { label: 'Buka file konfigurasi', click: () => void shell.openPath(configFile) },
    { type: 'separator' },
    { label: 'Jalankan saat login', type: 'checkbox', checked: app.getLoginItemSettings().openAtLogin,
      click: item => { config.launchAtLogin = item.checked; app.setLoginItemSettings({ openAtLogin: item.checked }); } },
    { type: 'separator' },
    { label: 'Keluar', click: () => app.quit() },
  ]);
  tray.setContextMenu(menu());
}

/** Baca ulang config.json (hotkey, folder, mesin pencari), lalu pindai ulang. */
function reloadConfig(): void {
  config = loadConfig(configFile, os.homedir());
  registerHotkey();
  watcher?.stop();
  void refreshApps();
  void reindex();
}

function applyLoginItem(): void {
  // Hanya terapkan bila config meminta; pilihan lewat tray tetap berlaku dari pengaturan OS.
  if (config.launchAtLogin) app.setLoginItemSettings({ openAtLogin: true });
}

function sendStatus(): void {
  win?.webContents.send('status', { indexing, files: files.size, apps: apps.size });
}

async function refreshApps(): Promise<void> {
  try { apps.setApps(await scanApps()); } catch (e) { console.warn('[kilat] gagal memindai aplikasi', e); }
  sendStatus();
}

function reindex(): Promise<void> {
  if (indexing) return Promise.resolve();
  indexing = true;
  sendStatus();
  return new Promise<void>(resolve => {
    const finish = () => { indexing = false; worker = null; sendStatus(); resolve(); };
    try {
      // Worker dikeluarkan dari app.asar saat dipaketkan (asarUnpack) agar selalu bisa dimuat.
      const workerFile = path.join(__dirname, 'indexer-worker.js').replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');
      worker = new Worker(workerFile, {
        workerData: {
          roots: config.roots.filter(r => r.path), exclude: config.exclude,
          skipHidden: config.skipHidden, maxEntries: config.maxIndexEntries,
        },
      });
    } catch (e) { console.warn('[kilat] worker gagal', e); return finish(); }
    worker.on('message', (m: { type: string; entries?: never[]; message?: string }) => {
      if (m.type === 'done' && m.entries) {
        files.replaceAll(m.entries);
        saveCache(path.join(app.getPath('userData'), 'index-cache.json'), m.entries);
        watcher?.stop();
        watcher = new IndexWatcher(files, { roots: config.roots, exclude: config.exclude, skipHidden: config.skipHidden });
        watcher.start();
        console.log(`[kilat] indeks selesai: ${m.entries.length} entri`);
      } else if (m.type === 'error') console.warn('[kilat] indeks error', m.message);
    });
    worker.on('error', e => { console.warn('[kilat] worker error', e); finish(); });
    worker.on('exit', finish);
  });
}

function trusted(e: IpcMainEvent | IpcMainInvokeEvent): boolean {
  return !!win && e.sender === win.webContents;
}

function toView(it: Item): ItemView {
  return {
    id: it.id, category: it.category, title: it.title, subtitle: it.subtitle,
    confirm: !!it.confirm, canReveal: !!it.path, canCopy: !!it.path || it.category === 'calc',
    hasIcon: it.category === 'file' || (it.category === 'app' && !!it.path),
  };
}

function registerIpc(): void {
  ipcMain.handle('search', (e, query: unknown, filter: unknown, seq: unknown) => {
    if (!trusted(e) || typeof query !== 'string' || typeof seq !== 'number') return { seq: 0, results: [] };
    const f: Filter = FILTERS.includes(filter as Filter) ? (filter as Filter) : 'all';
    const items = search(query.slice(0, 300), f, {
      files, apps, usage, searchEngine: config.searchEngine, exists: p => fs.existsSync(p),
    });
    for (const it of items) known.set(it.id, it);
    return { seq, results: items.map(toView) };
  });

  ipcMain.handle('activate', async (e, id: unknown, mode: unknown, confirmed: unknown) => {
    if (!trusted(e) || typeof id !== 'string') return { ok: false, error: 'ditolak' };
    const item = known.get(id);
    if (!item) return { ok: false, error: 'hasil sudah kedaluwarsa' };
    const m: Mode = mode === 'reveal' || mode === 'copy' ? mode : 'open';
    const out = await runAction(item, m, confirmed === true, {
      openPath: p => shell.openPath(p),
      openExternal: u => shell.openExternal(u),
      showItemInFolder: p => shell.showItemInFolder(p),
      copy: t => clipboard.writeText(t),
      exec: nodeExec,
    });
    if (out.ok) {
      if (m === 'open') usage.record(item);
      hideWindow();
    }
    return out;
  });

  ipcMain.handle('icon', async (e, id: unknown) => {
    if (!trusted(e) || typeof id !== 'string') return null;
    const item = known.get(id);
    if (!item?.path) return null;
    if (iconCache.has(item.path)) return iconCache.get(item.path)!;
    try {
      const img = await app.getFileIcon(item.path, { size: 'normal' });
      const url = img.isEmpty() ? null : img.toDataURL();
      if (iconCache.size > 500) iconCache.clear();
      iconCache.set(item.path, url);
      return url;
    } catch { return null; }
  });

  ipcMain.on('resize', (e, height: unknown) => {
    if (!trusted(e) || typeof height !== 'number' || !win) return;
    const h = Math.max(MIN_HEIGHT, Math.min(640, Math.round(height)));
    const b = win.getBounds();
    if (b.height !== h) win.setBounds({ ...b, height: h });
  });
  ipcMain.on('hide', e => { if (trusted(e)) hideWindow(); });
}
