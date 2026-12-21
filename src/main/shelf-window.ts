import path from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, nativeImage, screen, shell, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron';
import { ShelfStore, type ShelfItem } from './shelf';

/** Nama tampilan fitur (nama kode di kode: "shelf"); diganti di satu tempat bila nama final dipilih. */
export const SHELF_NAME = 'Dynalit';

/**
 * Ukuran jendela. Saat tertutup jendela hanya sedikit lebih besar dari kapsul, supaya tidak menghalangi
 * klik/seretan ke jendela lain di sekitarnya. Saat terbuka jendela diperbesar DULU, lalu kapsul mengembang
 * (morph) di dalamnya; saat menutup kapsul mengecil dulu, baru jendela diperkecil.
 */
const SMALL = { width: 260, height: 64 };
const LARGE = { width: 500, height: 340 };
const TOP_GAP = 6;

export interface ShelfHost {
  dist: string;
  enabled(): boolean;
  animations(): boolean;
  /** Item baru ditambahkan (mis. untuk pemberitahuan). */
  onChange?(): void;
}

export interface ShelfView { id: string; name: string; isDir: boolean; size: number; dir: string }

function view(i: ShelfItem): ShelfView {
  const dir = path.win32.dirname(i.path) !== '.' ? path.win32.dirname(i.path) : path.dirname(i.path);
  return { id: i.id, name: i.name, isDir: i.isDir, size: i.size, dir };
}

export class ShelfWindow {
  private win: BrowserWindow | null = null;
  private expanded = false;
  private lastDir: string | null = null;
  constructor(private host: ShelfHost, readonly store: ShelfStore) {
    this.registerIpc();
    screen.on('display-metrics-changed', () => this.place());
  }

  /** Tampilkan/sembunyikan sesuai pengaturan. */
  sync(): void {
    if (this.host.enabled()) this.ensure();
    else if (this.win && !this.win.isDestroyed()) { this.win.destroy(); this.win = null; }
  }

  private bounds(size: { width: number; height: number }) {
    const wa = screen.getPrimaryDisplay().workArea;
    return { x: Math.round(wa.x + (wa.width - size.width) / 2), y: wa.y + TOP_GAP, ...size };
  }

  private ensure(): BrowserWindow {
    if (this.win && !this.win.isDestroyed()) return this.win;
    const win = new BrowserWindow({
      ...this.bounds(LARGE), show: false, frame: false, transparent: true, resizable: false, movable: false,
      minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true,
      // Tidak mencuri fokus dari aplikasi yang sedang dipakai (seperti Dynamic Island).
      focusable: false, alwaysOnTop: true, hasShadow: false, backgroundColor: '#00000000',
      webPreferences: {
        preload: path.join(this.host.dist, 'preload', 'shelf-preload.js'),
        contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, backgroundThrottling: false,
      },
    });
    win.setAlwaysOnTop(true, 'screen-saver');
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    // File yang dijatuhkan tidak boleh membuat jendela menavigasi ke file itu.
    win.webContents.on('will-navigate', e => e.preventDefault());
    win.webContents.on('render-process-gone', () => { if (!win.isDestroyed()) win.reload(); });
    void win.loadFile(path.join(this.host.dist, 'shelf', 'shelf.html'));
    win.once('ready-to-show', () => { this.place(); win.showInactive(); this.push(); });
    win.on('closed', () => { if (this.win === win) this.win = null; });
    this.win = win;
    return win;
  }

  /**
   * Jendela selalu berukuran LARGE dan tidak pernah dipindah/diubah ukurannya: mengubah ukuran jendela transparan
   * di Windows sempat menggambar satu frame dengan isi lama di posisi baru (kapsul terpotong/bergeser saat menutup).
   * Area yang bisa digambar & diklik dibatasi lewat setShape: kotak kecil di tengah atas saat diam, penuh saat terbuka.
   */
  private place(): void {
    const win = this.win;
    if (!win || win.isDestroyed()) return;
    const b = win.getBounds(), want = this.bounds(LARGE);
    if (b.x !== want.x || b.y !== want.y || b.width !== want.width || b.height !== want.height) win.setBounds(want);
    if (process.platform === 'darwin') return;
    win.setShape(this.expanded
      ? [{ x: 0, y: 0, width: LARGE.width, height: LARGE.height }]
      : [{ x: Math.round((LARGE.width - SMALL.width) / 2), y: 0, width: SMALL.width, height: SMALL.height }]);
  }

  private push(): void {
    const win = this.win;
    if (!win || win.isDestroyed()) return;
    const payload = { items: this.store.list().map(view), animations: this.host.animations(), name: SHELF_NAME };
    if (win.webContents.isLoading()) win.webContents.once('did-finish-load', () => win.webContents.send('shelf-items', payload));
    else win.webContents.send('shelf-items', payload);
  }

  private ok(e: IpcMainEvent | IpcMainInvokeEvent): boolean {
    return !!this.win && !this.win.isDestroyed() && e.sender === this.win.webContents;
  }

  private ids(x: unknown): string[] {
    return Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string').slice(0, 100) : [];
  }

  private registerIpc(): void {
    ipcMain.on('shelf-size', (e, big: unknown) => {
      if (!this.ok(e)) return;
      this.expanded = big === true;
      this.place();
      if (!this.expanded) this.win?.setIgnoreMouseEvents(false);
      else void this.store.prune().then(changed => { if (changed) this.push(); });
    });
    ipcMain.on('shelf-mouse', (e, over: unknown) => {
      if (!this.ok(e) || process.platform === 'linux') return;
      // Saat terbuka, area transparan di sekitar panel meneruskan klik ke jendela di belakangnya.
      this.win!.setIgnoreMouseEvents(this.expanded && over !== true, { forward: true });
    });
    ipcMain.handle('shelf-add', async (e, paths: unknown) => {
      if (!this.ok(e) || !Array.isArray(paths)) return 0;
      const added = await this.store.add(paths.filter((p): p is string => typeof p === 'string').slice(0, 200));
      this.push();
      if (added.length) this.host.onChange?.();
      return added.length;
    });
    ipcMain.on('shelf-remove', (e, ids: unknown) => { if (this.ok(e)) { this.store.remove(this.ids(ids)); this.push(); } });
    ipcMain.on('shelf-clear', e => { if (this.ok(e)) { this.store.clear(); this.push(); } });
    ipcMain.on('shelf-prune', e => { if (this.ok(e)) void this.store.prune().then(c => { if (c) this.push(); }); });
    ipcMain.on('shelf-open', (e, id: unknown, how: unknown) => {
      if (!this.ok(e) || typeof id !== 'string') return;
      const it = this.store.get(id);
      if (!it) return;
      if (how === 'reveal') shell.showItemInFolder(it.path); else void shell.openPath(it.path);
    });
    ipcMain.on('shelf-drag', async (e, ids: unknown) => {
      if (!this.ok(e)) return;
      const items = this.ids(ids).map(id => this.store.get(id)).filter((x): x is ShelfItem => !!x);
      if (!items.length) return;
      const icon = (await this.iconImage(items[0]!)) ?? nativeImage.createFromPath(path.join(this.host.dist, '..', 'assets', 'tray.png'));
      // Seret keluar: Explorer/aplikasi tujuan yang memutuskan pindah atau salin (Shift = pindah, Ctrl = salin).
      e.sender.startDrag({ file: items[0]!.path, files: items.map(i => i.path), icon });
    });
    ipcMain.handle('shelf-transfer', async (e, ids: unknown, mode: unknown) => {
      if (!this.ok(e) || (mode !== 'move' && mode !== 'copy')) return null;
      const list = this.ids(ids);
      if (!list.length) return null;
      const res = await dialog.showOpenDialog({
        title: mode === 'move' ? `Pindahkan ${list.length} item ke…` : `Salin ${list.length} item ke…`,
        defaultPath: this.lastDir ?? app.getPath('desktop'),
        properties: ['openDirectory', 'createDirectory'],
        buttonLabel: mode === 'move' ? 'Pindahkan ke sini' : 'Salin ke sini',
      });
      const dest = res.canceled ? null : res.filePaths[0];
      if (!dest) return null;
      this.lastDir = dest;
      const out = await this.store.transfer(list, dest, mode);
      this.push();
      return { done: out.done.length, failed: out.failed.map(f => f.error), dest };
    });
    ipcMain.handle('shelf-icon', async (e, id: unknown) => {
      if (!this.ok(e) || typeof id !== 'string') return null;
      const it = this.store.get(id);
      if (!it) return null;
      const img = await this.iconImage(it);
      return img ? img.toDataURL() : null;
    });
  }

  private async iconImage(it: ShelfItem): Promise<Electron.NativeImage | null> {
    try {
      const img = await app.getFileIcon(it.path, { size: 'large' });
      return img.isEmpty() ? null : img;
    } catch { return null; }
  }

  /** Untuk tray / perintah: buka panel sebentar (mis. setelah item ditambah dari tempat lain). */
  toggle(): void {
    if (!this.host.enabled()) return;
    const win = this.ensure();
    win.webContents.send('shelf-toggle');
  }

  destroy(): void { if (this.win && !this.win.isDestroyed()) this.win.destroy(); this.win = null; }
}
