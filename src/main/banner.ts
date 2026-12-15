import path from 'node:path';
import { BrowserWindow, ipcMain, screen } from 'electron';

export interface BannerMessage { title: string; body: string; kind: 'timer' | 'error' | 'info' }

const WIDTH = 380;
const ROW = 76;
const MAX = 3;

/**
 * Notifikasi kecil di pojok kanan bawah yang tidak mencuri fokus. Dipakai sebagai ganti toast Windows,
 * yang tidak muncul untuk aplikasi portabel tanpa shortcut Start Menu.
 */
export class Banner {
  private win: BrowserWindow | null = null;
  private messages: Array<BannerMessage & { id: number; until: number }> = [];
  private nextId = 1;
  private timer: NodeJS.Timeout | null = null;

  constructor(private dir: string) {
    ipcMain.on('banner-dismiss', (e, id: unknown) => {
      if (!this.win || e.sender !== this.win.webContents) return;
      this.messages = typeof id === 'number' ? this.messages.filter(m => m.id !== id) : [];
      this.update();
    });
  }

  show(msg: BannerMessage, ms = msg.kind === 'timer' ? 60_000 : 8000): void {
    this.messages.unshift({ ...msg, id: this.nextId++, until: Date.now() + ms });
    this.messages.length = Math.min(this.messages.length, MAX);
    this.update();
  }

  private ensureWindow(): BrowserWindow {
    if (this.win && !this.win.isDestroyed()) return this.win;
    const win = new BrowserWindow({
      width: WIDTH, height: ROW, show: false, frame: false, transparent: true, resizable: false, movable: false,
      minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, focusable: false,
      alwaysOnTop: true, hasShadow: false, backgroundColor: '#00000000',
      webPreferences: {
        preload: path.join(this.dir, 'preload', 'banner-preload.js'),
        contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false,
      },
    });
    win.setAlwaysOnTop(true, 'screen-saver');
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', e => e.preventDefault());
    void win.loadFile(path.join(this.dir, 'banner', 'banner.html'));
    win.on('closed', () => { this.win = null; });
    this.win = win;
    return win;
  }

  private update(): void {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    const now = Date.now();
    this.messages = this.messages.filter(m => m.until > now);
    if (!this.messages.length) { this.win?.hide(); return; }
    const win = this.ensureWindow();
    const wa = screen.getPrimaryDisplay().workArea;
    const h = ROW * this.messages.length + 16;
    win.setBounds({ x: wa.x + wa.width - WIDTH - 12, y: wa.y + wa.height - h - 12, width: WIDTH, height: h });
    const send = () => win.webContents.send('banner', this.messages.map(({ id, title, body, kind }) => ({ id, title, body, kind })));
    if (win.webContents.isLoading()) win.webContents.once('did-finish-load', send); else send();
    if (!win.isVisible()) win.showInactive();
    const next = Math.min(...this.messages.map(m => m.until)) - now;
    this.timer = setTimeout(() => this.update(), Math.max(50, next));
    this.timer.unref?.();
  }
}
