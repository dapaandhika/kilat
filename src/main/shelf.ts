/**
 * Dynalit (nama kode "shelf"): rak sementara untuk file. Pengguna menyeret file ke kapsul di atas layar,
 * lalu mengambilnya lagi (seret keluar, atau "Pindahkan ke…"/"Salin ke…") tanpa membuka banyak Explorer.
 *
 * Rak hanya menyimpan REFERENSI path, bukan salinan file: tidak memakan ruang disk, dan file yang dipindah
 * atau dihapus di luar Kilat otomatis hilang dari rak. Memindahkan tidak pernah menimpa file yang sudah ada.
 */
import fs from 'node:fs';
import path from 'node:path';

export interface ShelfItem { id: string; path: string; name: string; isDir: boolean; size: number; addedAt: number }
export const SHELF_MAX = 40;

export interface ShelfFs {
  stat(p: string): Promise<{ isDirectory(): boolean; size: number } | null>;
  exists(p: string): Promise<boolean>;
  rename(from: string, to: string): Promise<void>;
  copy(from: string, to: string): Promise<void>;
  remove(p: string): Promise<void>;
}

export const nodeShelfFs: ShelfFs = {
  stat: async p => { try { return await fs.promises.stat(p); } catch { return null; } },
  exists: async p => { try { await fs.promises.access(p); return true; } catch { return false; } },
  rename: (a, b) => fs.promises.rename(a, b),
  // errorOnExist + force:false: tidak pernah menimpa.
  copy: (a, b) => fs.promises.cp(a, b, { recursive: true, errorOnExist: true, force: false, preserveTimestamps: true }),
  remove: p => fs.promises.rm(p, { recursive: true, force: false }),
};

/** "Laporan.xlsx" → "Laporan (2).xlsx" bila sudah ada di tujuan. */
export async function uniqueTarget(dir: string, name: string, exists: (p: string) => Promise<boolean>): Promise<string> {
  let target = path.join(dir, name);
  if (!(await exists(target))) return target;
  const ext = path.extname(name), base = ext && ext !== name ? name.slice(0, -ext.length) : name;
  for (let i = 2; i < 1000; i++) {
    target = path.join(dir, `${base} (${i})${ext && ext !== name ? ext : ''}`);
    if (!(await exists(target))) return target;
  }
  throw new Error('terlalu banyak nama yang sama');
}

export interface TransferResult { done: Array<{ id: string; to: string }>; failed: Array<{ id: string; error: string }> }

export class ShelfStore {
  private items: ShelfItem[] = [];
  private seq = 0;

  constructor(private fsx: ShelfFs = nodeShelfFs, private file: string | null = null) {}

  list(): ShelfItem[] { return this.items.slice(); }
  get size(): number { return this.items.length; }

  load(): void {
    if (!this.file) return;
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8')) as unknown;
      if (!Array.isArray(raw)) return;
      this.items = raw.filter((x): x is ShelfItem => !!x && typeof x.path === 'string' && typeof x.name === 'string')
        .slice(0, SHELF_MAX).map(x => ({ ...x, id: `s${++this.seq}` }));
    } catch { /* belum ada */ }
  }

  private save(): void {
    if (!this.file) return;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(this.file, JSON.stringify(this.items.map(({ id: _id, ...rest }) => rest)));
    } catch { /* tidak fatal */ }
  }

  /** Tambah path (dari seretan). Path ganda dan yang tidak ada dilewati; item baru di depan. */
  async add(paths: string[], now = Date.now()): Promise<ShelfItem[]> {
    const added: ShelfItem[] = [];
    for (const p of paths) {
      if (typeof p !== 'string' || !path.isAbsolute(p) && !path.win32.isAbsolute(p)) continue;
      if (this.items.some(i => samePath(i.path, p)) || added.some(i => samePath(i.path, p))) continue;
      const st = await this.fsx.stat(p);
      if (!st) continue;
      added.push({ id: `s${++this.seq}`, path: p, name: path.win32.basename(p) || path.basename(p), isDir: st.isDirectory(), size: st.isDirectory() ? 0 : st.size, addedAt: now });
    }
    if (!added.length) return [];
    this.items = [...added, ...this.items].slice(0, SHELF_MAX);
    this.save();
    return added;
  }

  remove(ids: string[]): void {
    const set = new Set(ids);
    const before = this.items.length;
    this.items = this.items.filter(i => !set.has(i.id));
    if (this.items.length !== before) this.save();
  }

  clear(): void { this.items = []; this.save(); }

  get(id: string): ShelfItem | undefined { return this.items.find(i => i.id === id); }

  /** Buang item yang file-nya sudah tidak ada (dipindah lewat seretan, dihapus, ...). True bila ada yang dibuang. */
  async prune(): Promise<boolean> {
    const keep: ShelfItem[] = [];
    for (const i of this.items) if (await this.fsx.exists(i.path)) keep.push(i);
    if (keep.length === this.items.length) return false;
    this.items = keep;
    this.save();
    return true;
  }

  /**
   * Pindahkan/salin item ke folder tujuan. Tidak pernah menimpa: nama bentrok diberi " (2)". Pindah antar drive
   * = salin lalu hapus sumber, hanya bila salinan berhasil. Item yang dipindah keluar dari rak; yang disalin tetap.
   */
  async transfer(ids: string[], destDir: string, mode: 'move' | 'copy'): Promise<TransferResult> {
    const res: TransferResult = { done: [], failed: [] };
    for (const id of ids) {
      const it = this.get(id);
      if (!it) continue;
      try {
        if (samePath(path.dirname(it.path), destDir) && mode === 'move') { res.done.push({ id, to: it.path }); continue; }
        if (it.isDir && isInside(destDir, it.path)) throw new Error('tidak bisa ke dalam folder itu sendiri');
        const to = await uniqueTarget(destDir, it.name, p => this.fsx.exists(p));
        if (mode === 'copy') await this.fsx.copy(it.path, to);
        else {
          try { await this.fsx.rename(it.path, to); } catch (e) {
            if ((e as NodeJS.ErrnoException).code !== 'EXDEV') throw e;
            await this.fsx.copy(it.path, to);
            await this.fsx.remove(it.path);
          }
        }
        res.done.push({ id, to });
      } catch (e) {
        res.failed.push({ id, error: String((e as Error).message ?? e).slice(0, 160) });
      }
    }
    if (mode === 'move') this.remove(res.done.map(d => d.id));
    return res;
  }
}

function norm(p: string): string { return p.replace(/[\\/]+$/, '').replace(/\//g, '\\').toLowerCase(); }
export function samePath(a: string, b: string): boolean { return norm(a) === norm(b); }
function isInside(child: string, parent: string): boolean { const c = norm(child), p = norm(parent); return c === p || c.startsWith(p + '\\'); }
