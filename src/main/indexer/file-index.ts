import fs from 'node:fs';
import path from 'node:path';
import { scoreQuery, splitTerms, TopK } from '../match';
import type { FileEntry } from '../types';

export interface FileMatch { entry: FileEntry; score: number }

/** Indeks di memori: pencarian atas nama file dengan pencocok cepat (lihat match.ts). */
export class FileIndex {
  private map = new Map<string, FileEntry>();
  private list: FileEntry[] | null = null;
  private lowers: string[] = [];

  get size(): number { return this.map.size; }

  replaceAll(entries: FileEntry[]): void {
    this.map = new Map(entries.map(e => [e.path, e]));
    this.list = null;
  }
  add(entry: FileEntry): void { this.map.set(entry.path, entry); this.list = null; }
  has(p: string): boolean { return this.map.has(p); }

  /** Hapus path dan, bila itu folder, semua turunannya. */
  remove(p: string): void {
    if (!this.map.delete(p)) return;
    const prefix = p + path.sep;
    for (const k of this.map.keys()) if (k.startsWith(prefix)) this.map.delete(k);
    this.list = null;
  }

  all(): FileEntry[] {
    if (!this.list) {
      this.list = [...this.map.values()];
      this.lowers = this.list.map(e => e.name.toLowerCase());
    }
    return this.list;
  }

  search(query: string, limit: number, now = Date.now()): FileMatch[] {
    const terms = splitTerms(query);
    if (!terms.length) return [];
    const list = this.all();
    const lowers = this.lowers;
    const top = new TopK<FileEntry>(limit);
    for (let i = 0; i < list.length; i++) {
      const s = scoreQuery(terms, lowers[i]!, list[i]!.name);
      if (s < 0) continue;
      const e = list[i]!;
      // Tiebreak: file yang baru diubah sedikit lebih tinggi; folder sedikit lebih tinggi.
      const ageDays = e.mtime ? Math.max(0, (now - e.mtime) / 86_400_000) : Infinity;
      const fresh = 0.04 * Math.exp(-ageDays / 30);
      top.push(s + fresh + (e.isDir ? 0.02 : 0), e);
    }
    return top.items.map(({ score, value }) => ({ entry: value, score }));
  }
}

export function saveCache(file: string, entries: FileEntry[]): void {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(entries));
    fs.renameSync(tmp, file);
  } catch { /* tidak fatal */ }
}

export function loadCache(file: string): FileEntry[] {
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.filter((e): e is FileEntry =>
      !!e && typeof e.name === 'string' && typeof e.path === 'string' && typeof e.isDir === 'boolean');
  } catch { return []; }
}
