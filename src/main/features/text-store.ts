import fs from 'node:fs';
import path from 'node:path';
import { scoreQuery, splitTerms } from '../match';

export interface TextEntry { id: string; text: string; t: number }

export interface TextStoreOptions {
  /** File penyimpanan; null = hanya di memori. */
  file: string | null;
  max: number;
  /** Teks lebih panjang dari ini dipotong saat disimpan. */
  maxChars?: number;
  now?: () => number;
}

/** Daftar teks berurutan terbaru-dulu: dipakai untuk riwayat clipboard dan catatan cepat. */
export class TextStore {
  private items: TextEntry[] = [];
  private timer: NodeJS.Timeout | null = null;
  private counter = 0;

  constructor(private opts: TextStoreOptions) { this.load(); }

  private now(): number { return (this.opts.now ?? Date.now)(); }

  get size(): number { return this.items.length; }
  list(): TextEntry[] { return this.items.slice(); }
  get(id: string): TextEntry | undefined { return this.items.find(e => e.id === id); }

  /** Tambah di paling atas; teks yang sama dipindah ke atas, bukan digandakan. False bila diabaikan. */
  add(raw: string): TextEntry | null {
    if (!raw || !raw.trim()) return null;
    const max = this.opts.maxChars ?? 20_000;
    const text = raw.length > max ? raw.slice(0, max) : raw;
    const i = this.items.findIndex(e => e.text === text);
    if (i === 0) return this.items[0]!;
    if (i > 0) this.items.splice(i, 1);
    const entry: TextEntry = { id: `${this.now().toString(36)}${(this.counter++).toString(36)}`, text, t: this.now() };
    this.items.unshift(entry);
    if (this.items.length > this.opts.max) this.items.length = this.opts.max;
    this.scheduleSave();
    return entry;
  }

  remove(id: string): boolean {
    const i = this.items.findIndex(e => e.id === id);
    if (i < 0) return false;
    this.items.splice(i, 1);
    this.scheduleSave();
    return true;
  }

  clear(): void { this.items = []; this.scheduleSave(); }

  /** Kueri kosong: urutan terbaru. Selain itu: kecocokan teks, lalu kebaruan. */
  search(query: string, limit: number): Array<{ entry: TextEntry; score: number }> {
    const terms = splitTerms(query);
    if (!terms.length) return this.items.slice(0, limit).map((entry, i) => ({ entry, score: 1 - i * 0.001 }));
    const out: Array<{ entry: TextEntry; score: number }> = [];
    this.items.forEach((entry, i) => {
      const orig = entry.text.slice(0, 2000);
      const s = scoreQuery(terms, orig.toLowerCase(), orig);
      if (s >= 0) out.push({ entry, score: s - i * 0.0005 });
    });
    return out.sort((a, b) => b.score - a.score).slice(0, limit);
  }

  /** Ganti lokasi penyimpanan; null menghapus file lama dan menyimpan di memori saja. */
  setFile(file: string | null): void {
    if (this.opts.file && this.opts.file !== file) { try { fs.unlinkSync(this.opts.file); } catch { /* tidak ada */ } }
    this.opts.file = file;
    this.scheduleSave();
  }

  private load(): void {
    if (!this.opts.file) return;
    try {
      const raw = JSON.parse(fs.readFileSync(this.opts.file, 'utf8')) as unknown;
      if (!Array.isArray(raw)) return;
      this.items = raw.filter((e): e is TextEntry =>
        !!e && typeof e.id === 'string' && typeof e.text === 'string' && typeof e.t === 'number').slice(0, this.opts.max);
    } catch { /* belum ada / rusak */ }
  }

  private scheduleSave(): void {
    if (!this.opts.file || this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; this.flush(); }, 800);
    this.timer.unref?.();
  }

  flush(): void {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    if (!this.opts.file) return;
    try {
      fs.mkdirSync(path.dirname(this.opts.file), { recursive: true });
      fs.writeFileSync(this.opts.file, JSON.stringify(this.items));
    } catch { /* tidak fatal */ }
  }
}

/** Ringkas teks panjang/multibaris menjadi satu baris judul. */
export function oneLine(text: string, max = 120): string {
  const s = text.replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

/** "baru saja", "5 menit lalu", "3 jam lalu", "2 hari lalu". */
export function ago(t: number, now: number): string {
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 45) return 'baru saja';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} menit lalu`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} jam lalu`;
  return `${Math.round(h / 24)} hari lalu`;
}
