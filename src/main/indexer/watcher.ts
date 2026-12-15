import fs from 'node:fs';
import path from 'node:path';
import type { RootConfig } from '../config';
import { FileIndex } from './file-index';
import { makeExcluder } from './walk';

/**
 * Menjaga indeks tetap segar lewat fs.watch recursive (didukung di Windows, macOS, dan Node >= 20 di Linux).
 * Event 'rename' mencakup buat/hapus/pindah: cukup stat jalurnya.
 */
export class IndexWatcher {
  private watchers: fs.FSWatcher[] = [];
  private pending = new Map<string, NodeJS.Timeout>();

  constructor(
    private index: FileIndex,
    private opts: { roots: RootConfig[]; exclude: string[]; skipHidden: boolean },
    private onChange?: () => void,
    private debounceMs = 150,
  ) {}

  start(): void {
    const excluded = makeExcluder(this.opts.exclude, this.opts.skipHidden);
    for (const root of this.opts.roots) {
      try {
        const w = fs.watch(root.path, { recursive: true, persistent: false }, (_ev, rel) => {
          if (!rel) return;
          const relStr = rel.toString();
          const parts = relStr.split(/[\\/]/);
          // Lewati yang dikecualikan atau lebih dalam dari batas root.
          if (parts.some(excluded) || parts.length > root.depth) return;
          this.schedule(path.join(root.path, relStr));
        });
        w.on('error', () => { /* root hilang: abaikan */ });
        this.watchers.push(w);
      } catch { /* root tidak ada / tidak didukung */ }
    }
  }

  private schedule(full: string): void {
    const prev = this.pending.get(full);
    if (prev) clearTimeout(prev);
    this.pending.set(full, setTimeout(() => {
      this.pending.delete(full);
      void this.apply(full);
    }, this.debounceMs));
  }

  private async apply(full: string): Promise<void> {
    try {
      const st = await fs.promises.lstat(full);
      this.index.add({ name: path.basename(full), path: full, isDir: st.isDirectory(), mtime: st.mtimeMs });
    } catch {
      this.index.remove(full);
    }
    this.onChange?.();
  }

  stop(): void {
    for (const w of this.watchers) w.close();
    this.watchers = [];
    for (const t of this.pending.values()) clearTimeout(t);
    this.pending.clear();
  }
}
