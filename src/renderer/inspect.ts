/**
 * Inspeksi cepat (Shift+Enter) di peluncur: menu kecil di samping baris terpilih, dialog konfirmasi
 * di dalam jendela Kilat, dan notifikasi "Urungkan" setelah file dipindah ke Recycle Bin.
 * Semua aksi dijalankan proses utama berdasarkan id hasil; renderer tidak pernah mengirim path.
 */
import type { ItemView } from '../main/types';
import type { InspectInfo, InspectOp, KilatApi } from '../preload/preload';

export interface InspectHost {
  api: KilatApi;
  card: HTMLElement;
  /** Posisi atas baris terpilih di dalam kartu (px). */
  rowTop(): number;
  /** Lebar kartu saat ini. */
  width(): number;
  /** Muat ulang hasil (setelah file dipindah/dikembalikan). */
  refresh(): void;
  /** Tampilkan pesan singkat di footer; `undo` menambahkan tombol Urungkan. */
  notify(text: string, undo?: () => void): void;
  /** Kembalikan fokus ke kotak pencarian. */
  focus(): void;
}

interface Entry { op: InspectOp; label: string; key?: string; danger?: boolean; disabled?: string }

const fmtDate = (ms?: number) => (ms ? new Date(ms).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '');

export function formatSize(n: number): string {
  if (n < 1024) return `${n} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = n / 1024, i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${v.toLocaleString('id-ID', { maximumFractionDigits: v < 10 ? 1 : 0 })} ${units[i]}`;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** Daftar menu sesuai jenis item (urutan = urutan tampil). */
export function menuFor(info: InspectInfo): Entry[] {
  const out: Entry[] = [];
  if (info.kind !== 'store-app') out.push({ op: 'reveal', label: info.kind === 'app' ? 'Buka lokasi file' : 'Buka lokasi di File Explorer', key: 'Ctrl Enter' });
  if (info.canProps) out.push({ op: 'properties', label: 'Properti Windows', key: 'Alt Enter' });
  if (info.kind === 'file' || info.kind === 'folder') {
    const why = info.trash === 'no-recycle' ? 'drive ini tidak punya Recycle Bin'
      : info.trash === 'missing' ? 'item sudah tidak ada'
      : info.trash === 'unknown' ? 'jenis drive belum diketahui' : undefined;
    out.push({ op: 'trash', label: 'Pindahkan ke Recycle Bin…', key: 'Del', danger: true, disabled: why });
    if (info.trash !== 'missing') out.push({ op: 'explorer-delete', label: 'Hapus di File Explorer…', danger: true });
  } else if (info.uninstall) {
    out.push({ op: 'uninstall', label: info.uninstall.via === 'uninstaller' ? 'Copot aplikasi…' : 'Copot lewat Pengaturan…', key: 'Del', danger: true });
  }
  return out;
}

/** Baris info di bawah judul menu. */
export function detailsFor(info: InspectInfo): Array<[string, string]> {
  const d: Array<[string, string]> = [];
  if (info.kind === 'folder' && info.items !== undefined) d.push(['Isi', `${info.items >= 10_000 ? '10.000+' : info.items.toLocaleString('id-ID')} item`]);
  if (info.size !== undefined) d.push(['Ukuran', formatSize(info.size)]);
  if (info.version) d.push(['Versi', info.version]);
  if (info.company) d.push(['Pembuat', info.company]);
  if (info.mtime) d.push(['Diubah', fmtDate(info.mtime)]);
  if (info.ctime && info.kind !== 'app') d.push(['Dibuat', fmtDate(info.ctime)]);
  const loc = info.kind === 'app' ? info.target ?? info.path : info.path;
  if (loc) d.push(['Lokasi', loc]);
  if (info.kind === 'store-app') d.push(['Jenis', 'Aplikasi Microsoft Store']);
  return d;
}

export class Inspector {
  private menu: HTMLElement | null = null;
  private dlg: HTMLElement | null = null;
  private entries: Entry[] = [];
  private sel = 0;
  private item: ItemView | null = null;
  private info: InspectInfo | null = null;
  private seq = 0;

  constructor(private host: InspectHost) {}

  get isOpen(): boolean { return !!this.menu || !!this.dlg; }

  async open(item: ItemView): Promise<void> {
    if (!item.canInspect) return;
    const token = ++this.seq;
    const info = await this.host.api.inspect(item.id);
    if (token !== this.seq) return;
    if (!info) { this.host.notify('Item ini tidak bisa diinspeksi'); return; }
    this.close();
    this.item = item;
    this.info = info;
    this.entries = menuFor(info);
    this.sel = Math.max(0, this.entries.findIndex(e => !e.disabled));
    this.render();
  }

  close(): void {
    this.seq++;
    this.menu?.remove(); this.menu = null;
    this.dlg?.remove(); this.dlg = null;
    document.body.classList.remove('inspecting', 'confirming');
  }

  private render(): void {
    const info = this.info!;
    const m = el('div', 'surf insp');
    m.id = 'insp';
    m.setAttribute('role', 'menu');
    m.setAttribute('aria-label', `Inspeksi ${info.title}`);
    m.append(el('div', 'ih', info.title));
    const dl = el('dl', 'id');
    for (const [k, v] of detailsFor(info)) {
      const dd = el('dd', undefined, v);
      if (k === 'Lokasi') dd.className = 'loc';
      dl.append(el('dt', undefined, k), dd);
    }
    m.append(dl);
    this.entries.forEach((e, i) => {
      if (i > 0 && e.danger && !this.entries[i - 1]!.danger) m.append(el('hr'));
      const b = el('button', 'ii' + (e.danger ? ' danger' : '') + (i === this.sel ? ' on' : ''));
      b.type = 'button';
      b.setAttribute('role', 'menuitem');
      b.dataset.op = e.op;
      const lbl = el('span', 'il', e.label);
      b.append(lbl);
      if (e.disabled) { b.disabled = true; b.setAttribute('aria-disabled', 'true'); lbl.append(el('small', undefined, e.disabled)); }
      if (e.key) { const k = el('span', 'ik'); for (const p of e.key.split(' ')) k.append(el('kbd', undefined, p)); b.append(k); }
      b.addEventListener('mousedown', ev => ev.preventDefault()); // fokus tetap di kotak pencarian
      b.addEventListener('click', () => { if (!e.disabled) void this.choose(e.op); });
      b.addEventListener('mouseenter', () => { if (!e.disabled) { this.sel = i; this.mark(); } });
      m.append(b);
    });
    this.host.card.append(m);
    // Rata kanan panel, sejajar baris terpilih; tidak melewati dasar kartu.
    const h = m.offsetHeight;
    const max = this.host.card.clientHeight - h - 8;
    m.style.top = `${Math.max(64, Math.min(this.host.rowTop(), max))}px`;
    m.style.left = `${Math.max(8, this.host.width() - m.offsetWidth - 12)}px`;
    this.menu = m;
    document.body.classList.add('inspecting');
  }

  private mark(): void {
    this.menu?.querySelectorAll('button.ii').forEach((b, i) => b.classList.toggle('on', i === this.sel));
  }

  private step(d: number): void {
    const n = this.entries.length;
    for (let k = 1; k <= n; k++) {
      const i = (this.sel + d * k + n * 4) % n;
      if (!this.entries[i]!.disabled) { this.sel = i; break; }
    }
    this.mark();
  }

  /** Tombol saat menu/dialog terbuka. True = sudah ditangani. */
  key(e: KeyboardEvent): boolean {
    if (this.dlg) {
      if (e.key === 'Escape') { e.preventDefault(); this.dropDialog(); return true; }
      // Tab/panah berpindah antar tombol dialog; Enter menekan tombol yang fokus (bawaan: Batal).
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Tab') {
        e.preventDefault();
        const bs = [...this.dlg.querySelectorAll('button')];
        const i = bs.indexOf(document.activeElement as HTMLButtonElement);
        bs[(i + 1) % bs.length]?.focus();
        return true;
      }
      if (e.key === 'Enter') { e.preventDefault(); (document.activeElement as HTMLElement)?.click(); return true; }
      return true;
    }
    if (!this.menu) return false;
    const ctrl = e.ctrlKey || e.metaKey;
    if (e.key === 'Escape' || e.key === 'ArrowLeft') { e.preventDefault(); this.close(); return true; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); this.step(e.key === 'ArrowDown' ? 1 : -1); return true; }
    if (e.key === 'Enter' && ctrl) { e.preventDefault(); void this.choose('reveal'); return true; }
    if (e.key === 'Enter' && e.altKey) { e.preventDefault(); void this.choose('properties'); return true; }
    if (e.key === 'Enter') { e.preventDefault(); const it = this.entries[this.sel]; if (it && !it.disabled) void this.choose(it.op); return true; }
    if (e.key === 'Delete') {
      e.preventDefault();
      const d = this.entries.find(x => x.op === 'trash' || x.op === 'uninstall');
      if (d && !d.disabled) void this.choose(d.op);
      return true;
    }
    // Tombol lain (mis. mengetik) menutup menu dan diteruskan ke kotak pencarian.
    if (e.key.length === 1 && !ctrl && !e.altKey) this.close();
    return false;
  }

  private async choose(op: InspectOp): Promise<void> {
    const item = this.item, info = this.info;
    if (!item || !info) return;
    const entry = this.entries.find(x => x.op === op);
    if (!entry || entry.disabled) return;
    if (op === 'trash' || op === 'uninstall') { this.confirm(op, info, item); return; }
    await this.run(op, item);
  }

  private async run(op: InspectOp, item: ItemView): Promise<void> {
    const out = await this.host.api.inspectOp(item.id, op);
    this.close();
    if (!out.ok) { this.host.notify(out.error ? `Gagal: ${out.error}` : 'Gagal'); return; }
    if (op === 'trash') {
      this.host.notify(`“${item.title}” dipindah ke Recycle Bin`, () => void this.undo());
      this.host.refresh();
    }
  }

  async undo(): Promise<void> {
    const out = await this.host.api.inspectOp('', 'undo');
    this.host.notify(out.ok ? 'Dikembalikan dari Recycle Bin' : `Gagal: ${out.error ?? 'tidak bisa diurungkan'}`);
    if (out.ok) this.host.refresh();
  }

  private dropDialog(): void {
    this.dlg?.remove();
    this.dlg = null;
    document.body.classList.remove('confirming');
    this.host.focus();
  }

  /** Dialog konfirmasi di dalam jendela Kilat; Batal terpilih lebih dulu supaya Enter tidak sengaja menghapus. */
  private confirm(op: 'trash' | 'uninstall', info: InspectInfo, item: ItemView): void {
    const scrim = el('div', 'kscrim surf');
    const box = el('div', 'kdlg');
    box.setAttribute('role', 'alertdialog');
    box.setAttribute('aria-modal', 'true');
    const folder = info.kind === 'folder';
    const title = op === 'trash'
      ? (folder ? 'Pindahkan folder ini ke Recycle Bin?' : 'Pindahkan file ini ke Recycle Bin?')
      : `Copot ${info.title}?`;
    const h = el('h2', undefined, title);
    h.id = 'kdlg-t';
    box.setAttribute('aria-labelledby', h.id);
    box.append(h);
    if (op === 'trash') {
      box.append(el('p', undefined, folder
        ? `Folder beserta ${info.items !== undefined ? (info.items >= 10_000 ? '10.000+' : info.items.toLocaleString('id-ID')) + ' item di dalamnya' : 'seluruh isinya'} dipindah. Semuanya masih bisa dipulihkan dari Recycle Bin.`
        : 'File masih bisa dipulihkan dari Recycle Bin.'));
      const f = el('div', 'kfile');
      f.append(el('div', 't', info.title));
      if (info.size !== undefined) f.append(el('div', 's', formatSize(info.size)));
      if (info.path) f.append(el('div', 's loc', info.path));
      box.append(f);
    } else {
      box.append(el('p', undefined, info.uninstall?.via === 'uninstaller'
        ? `Kilat akan menjalankan uninstaller resmi “${info.uninstall.name ?? info.title}”. Uninstaller itu akan menanyakan konfirmasinya sendiri.`
        : 'Kilat akan membuka Pengaturan Windows → Aplikasi. Pilih aplikasi ini di sana untuk mencopotnya.'));
    }
    const btns = el('div', 'kbtns');
    const cancel = el('button', undefined, 'Batal');
    const ok = el('button', 'danger', op === 'trash' ? 'Pindahkan ke Recycle Bin' : info.uninstall?.via === 'uninstaller' ? 'Copot' : 'Buka Pengaturan');
    cancel.type = ok.type = 'button';
    cancel.addEventListener('click', () => this.dropDialog());
    ok.addEventListener('click', () => { this.dropDialog(); void this.run(op, item); });
    btns.append(cancel, ok);
    box.append(btns);
    scrim.append(box);
    this.host.card.append(scrim);
    this.dlg = scrim;
    document.body.classList.add('confirming');
    cancel.focus();
  }
}
