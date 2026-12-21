import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import { Worker } from 'node:worker_threads';
import {
  app, BrowserWindow, clipboard, desktopCapturer, dialog, globalShortcut, ipcMain, Menu, nativeImage, nativeTheme, net, screen, shell, Tray,
  type Display, type IpcMainEvent, type IpcMainInvokeEvent, type Rectangle,
} from 'electron';
import { DEFAULT_WINDOW, loadConfig, saveConfig, STYLE_LABELS, STYLES, type Config, type Style } from './config';
import { parseQuery, search } from './search';
import { UsageStore } from './usage';
import { FileIndex, loadCache, saveCache } from './indexer/file-index';
import { IndexWatcher } from './indexer/watcher';
import { estimate, type IndexProgress, type WalkProgress } from './indexer/progress';
import { AppIndex, scanApps } from './providers/apps';
import { nodeExec, runAction, type InternalAction, type Mode, type Outcome } from './actions';
import { pickIconSource } from './icons';
import { TextStore } from './features/text-store';
import { TimerManager, formatDuration } from './features/timers';
import { RatesStore } from './features/currency';
import { WinHelper, windowsPowerShell, type ProcInfo, type WinInfo } from './win/helper';
import { Banner } from './banner';
import { openSettings, type SettingsHost } from './settings';
import { detectInstall, isSafeToRemoveDir, powershellArgs, type InstallKind } from './uninstall';
import uninstallScript from './win/uninstall.ps1';
import { launcherBounds, resizeFrom, windowSize, PAD_X, PAD_TOP, type Rect } from './geometry';
import { canInspect, inspectItem, INSPECT_OPS, revealPath, type InspectDeps, type InspectInfo, type InspectOp } from './inspect';
import { ShelfStore } from './shelf';
import { ShelfWindow, SHELF_NAME } from './shelf-window';
import { FILTERS, type Filter, type Item, type ItemView, type Removable } from './types';

/** Batas waktu mengambil potongan layar untuk Liquid Glass; lewat dari ini Kilat tampil dengan kaca pekat. */
const SNAPSHOT_TIMEOUT_MS = 600;
/** Gambar layar untuk kaca diambil 1/SNAP_SCALE ukuran layar. */
const SNAP_SCALE = 4;
const IS_WIN = process.platform === 'win32';
const DIST = path.join(__dirname, '..');

let win: BrowserWindow | null = null;
let tray: Tray | null = null;
let config: Config;
let configFile = '';
let userData = '';
let watcher: IndexWatcher | null = null;
let indexing = false;
/** Progres indeks ulang yang sedang berjalan (null bila tidak mengindeks). */
let indexProgress: IndexProgress | null = null;
/** Ukuran indeks sebelum pemindaian ini, untuk memperkirakan persen. */
let indexPrevTotal = 0;
let worker: Worker | null = null;
let quitting = false;
let activeHotkey: string | null = null;
let hotkeySuspended = false;
let hiding = false;
let hideTimer: NodeJS.Timeout | null = null;
/** Jendela yang aktif sebelum Kilat dibuka; tujuan tempel dari clipboard/emoji. */
let prevHwnd = 0;
let windowsCache: WinInfo[] = [];
let procsCache: { at: number; list: ProcInfo[] } | null = null;
let lastClip = '';

const files = new FileIndex();
const apps = new AppIndex();
let usage: UsageStore;
let clips: TextStore;
let notes: TextStore;
let timers: TimerManager;
let rates: RatesStore;
let helper: WinHelper | null = null;
let banner: Banner;
let shelf: ShelfWindow | null = null;
/** Item dari pencarian terakhir, dipakai saat renderer meminta aktivasi berdasarkan id. */
const known = new Map<string, Item>();
const iconCache = new Map<string, string | null>();

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => void showWindow());
  app.whenReady().then(init);
}

app.on('window-all-closed', () => { /* tetap hidup di tray */ });
app.on('before-quit', () => { quitting = true; });
app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  usage?.flush(); clips?.flush(); notes?.flush();
  timers?.stopAll(); watcher?.stop(); helper?.stop(); shelf?.destroy();
});

function init(): void {
  app.setAppUserModelId('app.kilat');
  // Tanpa menu aplikasi: menghilangkan akselerator bawaan (Ctrl+W menutup, Ctrl+R memuat ulang, dst.).
  Menu.setApplicationMenu(null);
  userData = app.getPath('userData');
  configFile = path.join(userData, 'config.json');
  config = loadConfig(configFile, os.homedir());
  nativeTheme.themeSource = config.theme;
  usage = new UsageStore(path.join(userData, 'usage.json'));
  clips = new TextStore({ file: clipFile(), max: 200 });
  notes = new TextStore({ file: path.join(userData, 'notes.json'), max: 1000, maxChars: 5000 });
  timers = new TimerManager(path.join(userData, 'timers.json'), onTimer);
  rates = new RatesStore(path.join(userData, 'rates.json'));
  rates.load();
  banner = new Banner(DIST, () => config.animations);
  files.replaceAll(loadCache(path.join(userData, 'index-cache.json')));

  createWindow();
  const shelfStore = new ShelfStore(undefined, path.join(userData, 'shelf.json'));
  shelfStore.load();
  shelf = new ShelfWindow({ dist: DIST, enabled: () => config.features.shelf, animations: () => config.animations }, shelfStore);
  shelf.sync();
  createTray();
  registerHotkey();
  registerIpc();
  applyLoginItem();
  timers.restore();
  startHelper();

  lastClip = safeReadClipboard();
  setInterval(pollClipboard, 750).unref();
  void refreshApps();
  void reindex();
  refreshRates();
  // Pindai ulang penuh berkala: menangkap perubahan yang terlewat watcher (mis. folder yang dipindah).
  setInterval(() => void reindex(), 30 * 60_000).unref();
  setInterval(() => void refreshApps(), 60 * 60_000).unref();
  setInterval(refreshRates, 60 * 60_000).unref();
}

function clipFile(): string | null {
  return config.features.clipboardPersist ? path.join(userData, 'clipboard.json') : null;
}

// ---------------------------------------------------------------- jendela peluncur

function createWindow(): void {
  const size = windowSize(config.window);
  win = new BrowserWindow({
    width: size.width, height: size.height, show: false, frame: false, transparent: true, resizable: false,
    movable: false, minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true,
    alwaysOnTop: true, hasShadow: false, backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(DIST, 'preload', 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false,
      // Renderer tetap berjalan saat tersembunyi: menyiapkan keadaan kosong sebelum jendela muncul lagi.
      backgroundThrottling: false,
    },
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  void win.loadFile(path.join(DIST, 'renderer', 'index.html'));
  // Tidak ada navigasi atau jendela baru dari renderer.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.on('blur', () => { stopGesture(); hideWindow(); });
  // Jendela hanya disembunyikan, tidak pernah ditutup, kecuali saat keluar dari aplikasi.
  win.on('close', e => { if (!quitting) { e.preventDefault(); hideWindow(true); } });
  // Bila renderer crash, muat ulang agar hotkey tetap berguna.
  win.webContents.on('render-process-gone', () => { if (!quitting) win?.reload(); });
  win.on('closed', () => { win = null; });
}

async function showWindow(): Promise<void> {
  if (!win) return;
  if (hiding) {
    // Hotkey ditekan lagi saat animasi menutup: batalkan penutupan.
    if (hideTimer) clearTimeout(hideTimer);
    hiding = false;
    win.webContents.send('show', showOpts(null));
    win.focus();
    return;
  }
  if (win.isVisible()) { win.focus(); return; }
  if (helper?.isReady) prevHwnd = (await helper.request<number>('fg', '', 80)) ?? 0;
  const cursorDisplay = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const displays = screen.getAllDisplays();
  const placed = launcherBounds(config.window, displays.map(d => d.workArea), cursorDisplay.workArea);
  const display = displays.find(d => sameRect(d.workArea, placed.area)) ?? cursorDisplay;
  const bounds = placed.bounds;
  layoutNow = { cardWidth: placed.cardWidth, rows: config.window.rows };
  win.setBounds(bounds);
  // Liquid Glass: ambil gambar layar dulu, baru tampil (screenshot tetap normal).
  // Efek kaca mati (atau intensitas 0): tidak ada gambar layar sama sekali, jadi tidak ada jeda membuka.
  const wantsSnap = config.style === 'glass' && config.glass.effect && config.glass.intensity > 0;
  const snapshot = wantsSnap ? await captureDisplay(display) : null;
  snapDisplay = snapshot ? display : null;
  if (!win || win.isVisible()) return;
  // Area transparan di sekitar kartu meneruskan klik ke jendela di belakangnya (Windows/macOS).
  if (process.platform !== 'linux') win.setIgnoreMouseEvents(true, { forward: true });
  win.webContents.send('show', showOpts(snapshot));
  win.show();
  win.focus();
  sendStatus();
  void refreshWindows();
  refreshRates();
}

function sameRect(a: Rect, b: Rect): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

/** Ukuran kartu yang sedang dipakai (bisa lebih sempit dari config bila layarnya kecil). */
let layoutNow = { cardWidth: 680, rows: 9 };
/** Layar tempat gambar kaca diambil; posisi jendela dikirim relatif terhadapnya. */
let snapDisplay: Display | null = null;

/** Posisi jendela relatif terhadap gambar kaca; null bila jendela sudah pindah ke layar lain. */
function snapOrigin(): { x: number; y: number } | null {
  if (!win || !snapDisplay) return null;
  const b = win.getBounds(), d = snapDisplay.bounds;
  const cx = b.x + b.width / 2, cy = b.y + PAD_TOP + 28;
  if (cx < d.x || cx >= d.x + d.width || cy < d.y || cy >= d.y + d.height) return null;
  return { x: b.x - d.x, y: b.y - d.y };
}

function showOpts(snapshot: string | null) {
  const d = snapDisplay?.bounds;
  return {
    animations: config.animations, style: config.style, order: config.categoryOrder, glass: config.glass, motion: config.motion,
    layout: layoutNow,
    snapshot: snapshot && d ? { url: snapshot, width: d.width, height: d.height, origin: snapOrigin() } : null,
  };
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return new Promise(resolve => {
    const t = setTimeout(() => resolve(null), ms);
    p.then(v => { clearTimeout(t); resolve(v); }, () => { clearTimeout(t); resolve(null); });
  });
}

/**
 * Gambar seluruh layar (JPEG data URL) untuk kaca, dalam ukuran DIP layar itu. Satu layar penuh, bukan
 * hanya area jendela, supaya kaca tetap benar saat jendela diseret. Null bila gagal atau terlalu lama.
 */
async function captureDisplay(display: Display): Promise<string | null> {
  try {
    // Seperempat ukuran sudah cukup: gambar ini akan diburamkan. Jauh lebih cepat diambil, dikodekan,
    // dan dikirim daripada ukuran penuh (1920×1080 → 480×270).
    const thumb = { width: Math.max(64, Math.round(display.bounds.width / SNAP_SCALE)), height: Math.max(36, Math.round(display.bounds.height / SNAP_SCALE)) };
    const sources = await withTimeout(desktopCapturer.getSources({ types: ['screen'], thumbnailSize: thumb }), SNAPSHOT_TIMEOUT_MS);
    if (!sources?.length) return null;
    const src = sources.find(s => s.display_id === String(display.id)) ?? (sources.length === 1 ? sources[0] : undefined);
    if (!src || src.thumbnail.isEmpty()) return null;
    return `data:image/jpeg;base64,${src.thumbnail.toJPEG(85).toString('base64')}`;
  } catch (e) {
    console.warn('[kilat] gambar layar untuk kaca gagal', e);
    return null;
  }
}

// ---------------------------------------------------------------- seret & ubah ukuran

/**
 * Selama seretan, proses utama membaca posisi kursor sendiri (~60 Hz) dan menggeser jendela. Lebih mulus
 * daripada mengandalkan event dari renderer, yang berhenti begitu kursor keluar dari kartu.
 */
let gesture: { kind: 'move' | 'resize'; cursor: Electron.Point; bounds: Rect; layout: typeof layoutNow; timer: NodeJS.Timeout } | null = null;

function startGesture(kind: 'move' | 'resize'): void {
  if (!win?.isVisible()) return;
  stopGesture();
  // Selama seretan seluruh jendela menerima mouse, supaya lepasnya tombol tetap sampai ke renderer.
  if (process.platform !== 'linux') win.setIgnoreMouseEvents(false);
  gesture = { kind, cursor: screen.getCursorScreenPoint(), bounds: win.getBounds(), layout: { ...layoutNow }, timer: setInterval(stepGesture, 16) };
}

function stepGesture(): void {
  if (!gesture || !win) return;
  const c = screen.getCursorScreenPoint();
  const dx = c.x - gesture.cursor.x, dy = c.y - gesture.cursor.y;
  if (gesture.kind === 'move') {
    const b = gesture.bounds;
    const area = screen.getDisplayNearestPoint(c).workArea;
    // Minimal 120 px kartu tetap terlihat, supaya bisa diraih lagi.
    const cardW = b.width - 2 * PAD_X;
    const x = Math.max(area.x + 120 - cardW - PAD_X, Math.min(area.x + area.width - 120 - PAD_X, b.x + dx));
    const y = Math.max(area.y - PAD_TOP, Math.min(area.y + area.height - PAD_TOP - 56, b.y + dy));
    const cur = win.getBounds();
    if (cur.x !== x || cur.y !== y) {
      win.setBounds({ x, y, width: cur.width, height: cur.height });
      win.webContents.send('moved', snapOrigin());
    }
  } else {
    const area = screen.getDisplayMatching(gesture.bounds).workArea;
    const maxW = area.x + area.width - (gesture.bounds.x + PAD_X);
    const next = resizeFrom(gesture.layout, dx, dy, maxW);
    if (next.cardWidth === layoutNow.cardWidth && next.rows === layoutNow.rows) return;
    layoutNow = next;
    const size = windowSize(next);
    const b = win.getBounds();
    win.setBounds({ x: b.x, y: b.y, width: size.width, height: Math.max(200, Math.min(size.height, area.y + area.height - b.y)) });
    win.webContents.send('layout', layoutNow);
  }
}

function stopGesture(save = false): void {
  if (!gesture) return;
  clearInterval(gesture.timer);
  const { kind, bounds: before } = gesture;
  gesture = null;
  if (!save || !win) return;
  const b = win.getBounds();
  // Klik tanpa geser tidak boleh mengubah "tengah layar" menjadi posisi tetap.
  if (sameRect(b, before)) return;
  const next = kind === 'move'
    ? { ...config.window, x: b.x + PAD_X, y: b.y + PAD_TOP, anchor: 'custom' as const }
    : { ...config.window, cardWidth: layoutNow.cardWidth, rows: layoutNow.rows };
  config = { ...config, window: next };
  saveConfig(configFile, config);
}

/** Klik ganda: posisi kembali ke tengah (kapsul) atau ukuran kembali ke bawaan (pegangan). */
function resetWindow(what: 'position' | 'size' | 'all'): void {
  stopGesture();
  const d = DEFAULT_WINDOW;
  const w = config.window;
  const next = {
    cardWidth: what === 'position' ? w.cardWidth : d.cardWidth, rows: what === 'position' ? w.rows : d.rows,
    x: what === 'size' ? w.x : null, y: what === 'size' ? w.y : null,
    anchor: what === 'size' ? w.anchor : d.anchor,
  };
  config = { ...config, window: next };
  saveConfig(configFile, config);
  if (!win?.isVisible()) return;
  const cursorDisplay = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const placed = launcherBounds(next, screen.getAllDisplays().map(x => x.workArea), cursorDisplay.workArea);
  layoutNow = { cardWidth: placed.cardWidth, rows: next.rows };
  win.setBounds(placed.bounds);
  win.webContents.send('layout', layoutNow);
  win.webContents.send('moved', snapOrigin());
}

/** Tutup dengan animasi singkat; `immediate` melewati animasi. */
function hideWindow(immediate = false): void {
  if (!win?.isVisible()) return;
  if (immediate || !config.animations) { finishHide(); return; }
  if (hiding) return;
  hiding = true;
  win.webContents.send('animate-out');
  // Cadangan bila renderer tidak menjawab: selalu lebih lama dari animasi tutup terlama (190 ms × 1/Kecepatan).
  hideTimer = setTimeout(finishHide, Math.round((240 * 100) / config.motion.speed));
}

function finishHide(): void {
  stopGesture(true);
  if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; }
  hiding = false;
  if (win?.isVisible()) win.hide();
  // Renderer mengosongkan diri selagi tersembunyi, jadi isi lama tidak sempat terlihat saat dibuka lagi.
  win?.webContents.send('hidden');
  known.clear();
  inspected.clear();
}

function toggleWindow(): void {
  if (win?.isVisible() && !hiding) hideWindow(); else void showWindow();
}

function registerHotkey(): void {
  globalShortcut.unregisterAll();
  activeHotkey = null;
  if (hotkeySuspended) return;
  for (const accel of [config.hotkey, config.fallbackHotkey]) {
    if (!accel) continue;
    try {
      if (globalShortcut.register(accel, toggleWindow)) {
        activeHotkey = accel;
        console.log(`[kilat] hotkey aktif: ${accel}`);
        refreshTrayMenu();
        return;
      }
    } catch (e) {
      console.warn(`[kilat] hotkey tidak valid: ${accel}`, e);
    }
    console.warn(`[kilat] hotkey ${accel} sedang dipakai aplikasi lain`);
  }
  console.error('[kilat] tidak ada hotkey yang bisa didaftarkan; gunakan ikon tray');
  refreshTrayMenu();
}

function trayMenu(): Menu {
  return Menu.buildFromTemplate([
    { label: activeHotkey ? `Buka (${activeHotkey})` : 'Buka (hotkey tidak aktif)', click: () => void showWindow() },
    { label: 'Pengaturan…', click: () => showSettings() },
    {
      label: 'Gaya tampilan',
      submenu: STYLES.map(st => ({ label: STYLE_LABELS[st], type: 'radio' as const, checked: config.style === st, click: () => setStyle(st) })),
    },
    { label: `Tampilkan ${SHELF_NAME}`, type: 'checkbox', checked: config.features.shelf, click: () => toggleShelfFeature() },
    { type: 'separator' },
    { label: 'Indeks ulang file', click: () => void reindex() },
    { label: 'Muat ulang konfigurasi', click: () => reloadConfig() },
    { type: 'separator' },
    { label: 'Copot Kilat…', click: () => void confirmUninstall() },
    { label: 'Keluar', click: () => app.quit() },
  ]);
}

function toggleShelfFeature(): void {
  const next = { ...config, features: { ...config.features, shelf: !config.features.shelf } };
  saveConfig(configFile, next);
  applyConfig(next);
}

function refreshTrayMenu(): void { tray?.setContextMenu(trayMenu()); }

function setStyle(st: Style): void {
  if (config.style === st) return;
  const next = { ...config, style: st };
  saveConfig(configFile, next);
  applyConfig(next);
}

function createTray(): void {
  // Di Windows, ICO multi-ukuran tetap tajam di tray pada scaling 125–200%.
  const icon = nativeImage.createFromPath(path.join(DIST, '..', 'assets', IS_WIN ? 'icon.ico' : 'tray.png'));
  tray = new Tray(icon);
  tray.setToolTip('Kilat');
  tray.on('click', () => void showWindow());
  refreshTrayMenu();
}

/** Baca ulang config.json dari disk lalu terapkan. */
function reloadConfig(): void {
  applyConfig(loadConfig(configFile, os.homedir()), true);
}

/** Terapkan konfigurasi baru; hanya bagian yang berubah yang dijalankan ulang. */
function applyConfig(next: Config, full = false): void {
  const prev = config;
  config = next;
  nativeTheme.themeSource = config.theme;
  if (prev.hotkey !== next.hotkey || prev.fallbackHotkey !== next.fallbackHotkey || !activeHotkey) registerHotkey();
  if (prev.launchAtLogin !== next.launchAtLogin) app.setLoginItemSettings({ openAtLogin: next.launchAtLogin });
  if (prev.features.clipboardPersist !== next.features.clipboardPersist) clips.setFile(clipFile());
  if (!next.features.clipboard) lastClip = safeReadClipboard();
  const indexChanged = JSON.stringify([prev.roots, prev.exclude, prev.skipHidden, prev.maxIndexEntries])
    !== JSON.stringify([next.roots, next.exclude, next.skipHidden, next.maxIndexEntries]);
  if (indexChanged || full) { watcher?.stop(); void reindex(true); }
  if (full) void refreshApps();
  if (next.features.currency) refreshRates();
  if (prev.features.shelf !== next.features.shelf || prev.animations !== next.animations) shelf?.sync();
  refreshTrayMenu();
}

function applyLoginItem(): void {
  // Hanya terapkan bila config meminta; pilihan lewat Pengaturan tetap berlaku dari pengaturan OS.
  if (config.launchAtLogin) app.setLoginItemSettings({ openAtLogin: true });
}

function status() {
  return { indexing, files: files.size, apps: apps.size, progress: indexing ? indexProgress : null };
}

function sendStatus(): void {
  const s = status();
  win?.webContents.send('status', s);
  settingsHost.onStatus?.(s);
}

// ---------------------------------------------------------------- latar belakang

async function refreshApps(): Promise<void> {
  try { apps.setApps(await scanApps()); } catch (e) { console.warn('[kilat] gagal memindai aplikasi', e); }
  sendStatus();
}

let reindexQueued = false;
function reindex(force = false): Promise<void> {
  if (indexing) {
    // Folder berubah saat sedang mengindeks: ulangi setelah selesai agar perubahan tidak hilang.
    if (force) reindexQueued = true;
    return Promise.resolve();
  }
  indexing = true;
  indexPrevTotal = files.size;
  indexProgress = { count: 0, pct: indexPrevTotal >= 500 ? 0 : null, dir: '', root: 0, roots: config.roots.length };
  sendStatus();
  return new Promise<void>(resolve => {
    const finish = () => {
      indexing = false; indexProgress = null; worker = null; sendStatus(); resolve();
      if (reindexQueued) { reindexQueued = false; void reindex(); }
    };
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
    worker.on('message', (m: { type: string; entries?: never[]; message?: string; progress?: WalkProgress }) => {
      if (m.type === 'progress' && m.progress) {
        indexProgress = estimate(m.progress, indexPrevTotal);
        sendStatus();
      } else if (m.type === 'done' && m.entries) {
        files.replaceAll(m.entries);
        saveCache(path.join(userData, 'index-cache.json'), m.entries);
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

function startHelper(): void {
  if (!IS_WIN) return;
  helper = new WinHelper({
    command: windowsPowerShell(),
    args: f => ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', f],
    scriptFile: path.join(userData, 'helper', 'kilat-helper.ps1'),
  });
  helper.start();
}

async function refreshWindows(): Promise<void> {
  if (!helper?.isReady || !config.features.windows) return;
  const list = await helper.request<WinInfo[]>('windows', String(process.pid), 1500);
  if (!Array.isArray(list)) return;
  const changed = JSON.stringify(list.map(w => [w.hwnd, w.title])) !== JSON.stringify(windowsCache.map(w => [w.hwnd, w.title]));
  windowsCache = list;
  if (changed) win?.webContents.send('refresh');
}

async function getProcs(): Promise<ProcInfo[] | null> {
  if (procsCache && Date.now() - procsCache.at < 3000) return procsCache.list;
  if (!helper) return null;
  if (!helper.isReady && !(await helper.waitReady(5000))) return null;
  const list = await helper.request<ProcInfo[]>('procs', '', 4000);
  if (!Array.isArray(list)) return procsCache?.list ?? null;
  procsCache = { at: Date.now(), list };
  return list;
}

function refreshRates(): void {
  if (!config.features.currency || !rates.stale) return;
  void rates.refresh(async url => {
    const res = await net.fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }).then(() => settingsHost.onStatus?.(status()));
}

function safeReadClipboard(): string {
  try { return clipboard.readText(); } catch { return ''; }
}

async function pollClipboard(): Promise<void> {
  if (!config.features.clipboard) return;
  const text = safeReadClipboard();
  if (text === lastClip) return;
  lastClip = text;
  if (!text.trim()) return;
  // Salinan kata sandi dari pengelola kata sandi tidak dicatat.
  if (helper?.isReady && (await helper.request<boolean>('clipok', '', 500)) === false) return;
  clips.add(text);
}

/** Teks yang disalin/ditempel lewat Kilat sendiri. */
function recordClip(text: string): void {
  lastClip = text;
  if (config.features.clipboard) clips.add(text);
}

function onTimer(t: { label: string; ms: number }, late: boolean): void {
  banner.show({
    kind: 'timer', title: t.label ? `Waktunya: ${t.label}` : 'Timer selesai',
    body: late ? `Terlewat saat Kilat tidak berjalan · ${formatDuration(t.ms)}` : `${formatDuration(t.ms)} sudah berlalu`,
  });
  shell.beep();
  setTimeout(() => shell.beep(), 400).unref();
}

// ---------------------------------------------------------------- ikon, aksi, IPC

/** Logo untuk sebuah item: PNG logo Store, target asli shortcut .lnk, ikon exe jendela, atau ikon bawaan file. */
async function loadIcon(item: Item): Promise<string | null> {
  try {
    if (item.iconPath) {
      const img = nativeImage.createFromPath(item.iconPath);
      if (!img.isEmpty()) return img.resize({ width: 64, height: 64, quality: 'best' }).toDataURL();
    }
    let source = item.iconFile ?? item.path;
    if (!source) return null;
    if (IS_WIN && /\.lnk$/i.test(source)) {
      let info = null;
      try { info = shell.readShortcutLink(source); } catch { /* shortcut rusak: pakai .lnk */ }
      source = pickIconSource(source, info, p => fs.existsSync(p));
    }
    const img = await app.getFileIcon(source, { size: 'large' });
    return img.isEmpty() ? null : img.toDataURL();
  } catch { return null; }
}

function trusted(e: IpcMainEvent | IpcMainInvokeEvent): boolean {
  return !!win && e.sender === win.webContents;
}

const VERBS: Partial<Record<Item['action']['type'], string>> = {
  copy: 'salin', paste: 'tempel', focusWindow: 'pindah', kill: 'tutup paksa', addNote: 'simpan',
  startTimer: 'mulai', cancelTimer: 'batalkan', system: 'jalankan', kilat: 'jalankan',
};

function toView(it: Item): ItemView {
  const a = it.action;
  return {
    id: it.id, category: it.category, title: it.title, subtitle: it.subtitle,
    confirm: !!it.confirm, confirmText: it.confirmText,
    canReveal: !!it.path,
    canCopy: !!it.path || it.category === 'calc' || a.type === 'copy' || a.type === 'paste',
    canDelete: !!it.removable,
    canInspect: canInspect(it),
    hasIcon: !it.glyph && (!!it.iconPath || !!it.iconFile || it.category === 'file' || (it.category === 'app' && !!it.path)),
    glyph: it.glyph,
    verb: a.type === 'none' ? undefined : VERBS[a.type] ?? 'buka',
  };
}

function killProcess(image: string): Promise<Outcome> {
  return new Promise(resolve => {
    execFile('taskkill.exe', ['/F', '/IM', `${image}.exe`], { windowsHide: true }, (err, _out, stderr) => {
      procsCache = null;
      if (err) {
        const msg = /access is denied|akses ditolak/i.test(String(stderr)) ? 'butuh hak administrator' : String(stderr).trim().slice(0, 140) || err.message;
        banner.show({ kind: 'error', title: `Gagal menutup ${image}`, body: msg });
        resolve({ ok: false, error: msg });
      } else resolve({ ok: true });
    });
  });
}

async function runInternal(a: InternalAction): Promise<Outcome> {
  switch (a.type) {
    case 'paste':
      clipboard.writeText(a.text);
      recordClip(a.text);
      // Helper kembali ke jendela sebelumnya lalu menekan Ctrl+V; di luar Windows cukup disalin.
      if (helper?.isReady) void helper.request('paste', String(prevHwnd), 3000);
      return { ok: true };
    case 'focusWindow': {
      if (!helper?.isReady) return { ok: false, error: 'helper belum siap' };
      const ok = await helper.request<boolean>('focus', String(a.hwnd), 1500);
      if (!ok) { void refreshWindows(); return { ok: false, error: 'jendela sudah ditutup' }; }
      return { ok: true };
    }
    case 'kill':
      if (!IS_WIN) return { ok: false, error: 'hanya di Windows' };
      return killProcess(a.image);
    case 'addNote':
      return notes.add(a.text) ? { ok: true } : { ok: false, error: 'catatan kosong' };
    case 'startTimer':
      timers.add(a.ms, a.label);
      return { ok: true };
    case 'cancelTimer':
      return timers.cancel(a.id) ? { ok: true } : { ok: false, error: 'timer sudah selesai' };
    case 'kilat':
      if (a.op === 'settings') { hideWindow(true); showSettings(); return { ok: true }; }
      if (a.op === 'shelf') { toggleShelfFeature(); return { ok: true }; }
      if (a.op === 'uninstall') { hideWindow(true); setTimeout(() => void confirmUninstall(), 50); return { ok: true }; }
      void reindex(true);
      return { ok: true };
  }
}

function removeEntry(r: Removable): boolean {
  if (r.store === 'clip') return clips.remove(r.id);
  if (r.store === 'note') return notes.remove(r.id);
  return timers.cancel(r.id);
}

// ---------------------------------------------------------------- inspeksi cepat

const inspectDeps: InspectDeps = {
  stat: async p => { try { return await fs.promises.stat(p); } catch { return null; } },
  countDir: async (p, max) => {
    let n = 0;
    try { const d = await fs.promises.opendir(p); for await (const _ of d) { if (++n >= max) { await d.close().catch(() => {}); break; } } } catch { /* akses ditolak */ }
    return n;
  },
  shortcutTarget: p => { if (!IS_WIN) return null; try { return shell.readShortcutLink(p).target || null; } catch { return null; } },
  driveKind: async p => (helper?.isReady ? await helper.request<string>('drive', p, 1500) : null),
  version: async p => (helper?.isReady ? await helper.request<{ product?: string; company?: string; version?: string }>('ver', p, 1500) : null),
  findUninstaller: async (exe, name) => (helper?.isReady ? await helper.request<{ name: string; key: string }>('uninst', `${exe}|${name}`, 4000) : null),
};
/** Hasil inspeksi terakhir per id: aksi memakai data ini, bukan apa pun dari renderer. */
const inspected = new Map<string, { info: InspectInfo; uninstallKey: string | null }>();
/** File yang baru dipindah ke Recycle Bin (untuk Urungkan). */
let lastTrashed: { path: string; at: number } | null = null;

async function runInspectOp(id: string, op: InspectOp): Promise<{ ok: boolean; error?: string; keepOpen?: boolean }> {
  if (op === 'undo') {
    const t = lastTrashed;
    if (!t || Date.now() - t.at > 5 * 60_000) return { ok: false, error: 'tidak ada yang bisa diurungkan', keepOpen: true };
    if (!helper?.isReady) return { ok: false, error: 'helper belum siap', keepOpen: true };
    const ok = await helper.request<boolean>('untrash', t.path, 6000);
    if (!ok) return { ok: false, error: 'tidak ketemu di Recycle Bin; pulihkan dari Recycle Bin', keepOpen: true };
    lastTrashed = null;
    const st = await inspectDeps.stat(t.path);
    if (st) files.add({ name: path.basename(t.path), path: t.path, isDir: st.isDirectory(), mtime: st.mtimeMs });
    if (st?.isDirectory()) void reindex(true); // isi folder ikut kembali
    return { ok: true, keepOpen: true };
  }
  const rec = inspected.get(id);
  if (!rec) return { ok: false, error: 'hasil sudah kedaluwarsa', keepOpen: true };
  const { info } = rec;
  switch (op) {
    case 'reveal': {
      const p = revealPath(info);
      if (!p) return { ok: false, error: 'tidak ada lokasi', keepOpen: true };
      shell.showItemInFolder(p);
      return { ok: true };
    }
    case 'explorer-delete':
      // Explorer terbuka dengan item tersorot; pengguna menekan Delete sendiri di sana.
      if (!info.path || info.kind === 'app' || info.kind === 'store-app') return { ok: false, error: 'tidak ada lokasi', keepOpen: true };
      shell.showItemInFolder(info.path);
      return { ok: true };
    case 'properties': {
      const p = info.path;
      if (!p || !info.canProps || !helper?.isReady) return { ok: false, error: 'Properti tidak tersedia', keepOpen: true };
      hideWindow(true);
      const ok = await helper.request<boolean>('props', p, 3000);
      return ok ? { ok: true } : { ok: false, error: 'Properti gagal dibuka' };
    }
    case 'trash': {
      if (info.kind !== 'file' && info.kind !== 'folder') return { ok: false, error: 'bukan file', keepOpen: true };
      // Periksa ulang saat ini juga: drive bisa saja sudah dicabut sejak menu dibuka.
      const drive = await inspectDeps.driveKind(info.path!);
      if (drive !== 'Fixed') return { ok: false, error: 'drive ini tidak punya Recycle Bin; hapus lewat File Explorer', keepOpen: true };
      try { await shell.trashItem(info.path!); } catch (e) { return { ok: false, error: `gagal: ${String((e as Error).message ?? e).slice(0, 120)}`, keepOpen: true }; }
      lastTrashed = { path: info.path!, at: Date.now() };
      files.remove(info.path!);
      inspected.delete(id);
      return { ok: true, keepOpen: true };
    }
    case 'uninstall': {
      if (!info.uninstall) return { ok: false, error: 'bukan aplikasi', keepOpen: true };
      if (rec.uninstallKey && helper?.isReady) {
        hideWindow(true);
        const ok = await helper.request<boolean>('uninstrun', rec.uninstallKey, 4000);
        if (ok) return { ok: true };
      }
      hideWindow(true);
      await shell.openExternal('ms-settings:appsfeatures');
      return { ok: true };
    }
  }
}

function registerIpc(): void {
  ipcMain.handle('inspect', async (e, id: unknown) => {
    if (!trusted(e) || typeof id !== 'string') return null;
    const item = known.get(id);
    if (!item) return null;
    const res = await inspectItem(item, inspectDeps);
    if (!res) return null;
    inspected.set(id, res);
    return res.info;
  });
  ipcMain.handle('inspect-op', async (e, id: unknown, op: unknown) => {
    if (!trusted(e) || typeof id !== 'string' || !INSPECT_OPS.includes(op as InspectOp)) return { ok: false, error: 'ditolak' };
    const out = await runInspectOp(id, op as InspectOp);
    if (out.ok && !out.keepOpen) hideWindow();
    return out;
  });

  ipcMain.handle('search', async (e, query: unknown, filter: unknown, seq: unknown) => {
    if (!trusted(e) || typeof query !== 'string' || typeof seq !== 'number') return { seq: 0, results: [] };
    const f: Filter = FILTERS.includes(filter as Filter) ? (filter as Filter) : 'all';
    const q = query.slice(0, 1000);
    const procs = parseQuery(q, f, config.features).mode === 'kill' ? await getProcs() : null;
    const items = search(q, f, {
      files, apps, usage, searchEngine: config.searchEngine, exists: p => fs.existsSync(p),
      features: config.features, windows: config.features.windows ? windowsCache : [], procs,
      clips, notes, timers, rates, baseCurrency: config.baseCurrency, shortcuts: config.webShortcuts,
      pasteOnEnter: config.pasteOnEnter,
    });
    for (const it of items) known.set(it.id, it);
    return { seq, results: items.map(toView) };
  });

  ipcMain.handle('activate', async (e, id: unknown, mode: unknown, confirmed: unknown) => {
    if (!trusted(e) || typeof id !== 'string') return { ok: false, error: 'ditolak' };
    const item = known.get(id);
    if (!item) return { ok: false, error: 'hasil sudah kedaluwarsa' };
    const m: Mode = mode === 'reveal' || mode === 'copy' || mode === 'delete' ? mode : 'open';
    const out = await runAction(item, m, confirmed === true, {
      openPath: p => shell.openPath(p),
      openExternal: u => shell.openExternal(u),
      showItemInFolder: p => shell.showItemInFolder(p),
      copy: t => { clipboard.writeText(t); recordClip(t); },
      exec: nodeExec,
      internal: runInternal,
      remove: removeEntry,
    });
    if (out.ok && !out.keepOpen) {
      if (m === 'open') usage.record(item);
      hideWindow();
    }
    return out;
  });

  ipcMain.handle('icon', async (e, id: unknown) => {
    if (!trusted(e) || typeof id !== 'string') return null;
    const item = known.get(id);
    if (!item) return null;
    const key = item.iconPath ?? item.iconFile ?? item.path;
    if (!key) return null;
    if (iconCache.has(key)) return iconCache.get(key)!;
    const url = await loadIcon(item);
    if (iconCache.size > 800) iconCache.clear();
    iconCache.set(key, url);
    return url;
  });

  ipcMain.on('mouse', (e, over: unknown) => {
    if (!trusted(e) || !win || process.platform === 'linux') return;
    win.setIgnoreMouseEvents(over !== true, { forward: true });
  });
  ipcMain.on('gesture', (e, kind: unknown, phase: unknown) => {
    if (!trusted(e)) return;
    if (phase === 'start' && (kind === 'move' || kind === 'resize')) startGesture(kind);
    else if (phase === 'end') { stepGesture(); stopGesture(true); }
  });
  ipcMain.on('reset-window', (e, what: unknown) => {
    if (trusted(e) && (what === 'position' || what === 'size')) resetWindow(what);
  });
  ipcMain.on('hide', e => { if (trusted(e)) hideWindow(); });
  ipcMain.on('hidden', e => { if (trusted(e) && hiding) finishHide(); });
  ipcMain.on('open-settings', e => { if (trusted(e)) { hideWindow(true); showSettings(); } });
}

// ---------------------------------------------------------------- pengaturan

const settingsHost: SettingsHost = {
  dist: DIST,
  getConfig: () => config,
  activeHotkey: () => activeHotkey,
  status,
  counts: () => ({ clips: clips.size, notes: notes.size, timers: timers.list().length }),
  ratesUpdated: () => rates.data?.updated ?? null,
  dataDir: () => userData,
  save(next) {
    saveConfig(configFile, next);
    applyConfig(next);
    return { activeHotkey };
  },
  suspendHotkey(on) {
    hotkeySuspended = on;
    registerHotkey();
  },
  reindex: () => void reindex(true),
  clear(kind) {
    if (kind === 'clipboard') clips.clear();
    else if (kind === 'notes') notes.clear();
    else if (kind === 'usage') usage.clear();
  },
  openDataDir: () => void shell.openPath(userData),
  openConfigFile: () => void shell.openPath(configFile),
  refreshRates: async () => {
    await rates.refresh(async url => {
      const res = await net.fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    }, true);
    return rates.data?.updated ?? null;
  },
  tryLauncher: () => void showWindow(),
  uninstall: parent => confirmUninstall(parent),
  resetWindow: () => resetWindow('all'),
  version: app.getVersion(),
};

// ---------------------------------------------------------------- copot Kilat

let uninstalling = false;

/** Tanya dulu (data ikut dihapus secara bawaan), lalu copot. True bila pencopotan dimulai. */
async function confirmUninstall(parent?: BrowserWindow | null): Promise<boolean> {
  if (uninstalling) return false;
  const install = detectInstall({ execPath: process.execPath, env: process.env, isPackaged: app.isPackaged, exists: p => fs.existsSync(p) });
  const show = (o: Electron.MessageBoxOptions) => (parent && !parent.isDestroyed() ? dialog.showMessageBox(parent, o) : dialog.showMessageBox(o));
  if (install.kind === 'dev' || !IS_WIN) {
    await show({ type: 'info', title: 'Copot Kilat', message: 'Copot Kilat hanya tersedia di aplikasi yang sudah dipasang di Windows.' });
    return false;
  }
  const res = await show({
    type: 'warning',
    title: 'Copot Kilat',
    message: 'Copot Kilat dari komputer ini?',
    detail: 'Kilat akan ditutup, lalu dihapus:\n• aplikasi Kilat\n• "Jalankan saat login"\n• pintasan Start Menu (bila ada)',
    buttons: ['Batal', 'Copot Kilat'],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
    checkboxLabel: 'Hapus juga data saya (pengaturan, catatan, riwayat clipboard, timer, indeks)',
    checkboxChecked: true,
  });
  if (res.response !== 1) return false;
  try {
    startUninstall(install, res.checkboxChecked);
    return true;
  } catch (e) {
    uninstalling = false;
    console.error('[kilat] gagal memulai pencopotan', e);
    await show({ type: 'error', title: 'Copot Kilat', message: 'Kilat gagal dicopot.', detail: String(e) });
    return false;
  }
}

function startUninstall(install: Exclude<InstallKind, { kind: 'dev' }>, deleteData: boolean): void {
  uninstalling = true;
  app.setLoginItemSettings({ openAtLogin: false });
  const script = path.join(os.tmpdir(), `kilat-uninstall-${crypto.randomBytes(6).toString('hex')}.ps1`);
  // BOM supaya Windows PowerShell 5.1 membaca skrip sebagai UTF-8.
  fs.writeFileSync(script, '\ufeff' + uninstallScript, 'utf8');
  const safe = (d: string) => isSafeToRemoveDir(d, {
    home: os.homedir(), programFiles: [process.env.ProgramFiles ?? '', process.env['ProgramFiles(x86)'] ?? ''],
  });
  const args = powershellArgs({
    script, parentPid: process.pid, install, dataDir: userData, deleteData,
    startMenuDir: path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    removeAppDir: install.kind === 'folder' && safe(install.dir),
    removeParentDir: install.kind === 'folder' && safe(path.dirname(install.dir)),
  });
  const child = spawn(windowsPowerShell(), args, { detached: true, stdio: 'ignore', windowsHide: true });
  child.unref();
  app.quit();
}

function showSettings(): void {
  openSettings(settingsHost);
}
