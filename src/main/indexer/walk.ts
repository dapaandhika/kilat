import fs from 'node:fs';
import path from 'node:path';
import type { FileEntry } from '../types';
import type { RootConfig } from '../config';
import type { WalkProgress } from './progress';

export interface WalkOptions {
  roots: RootConfig[];
  exclude: string[];
  skipHidden: boolean;
  maxEntries: number;
  /** Dipanggil berkala (paling sering tiap `progressMs`) agar worker bisa melaporkan progres. */
  onProgress?: (p: WalkProgress) => void;
  progressMs?: number;
  signal?: { aborted: boolean };
}

export function makeExcluder(exclude: string[], skipHidden: boolean): (name: string) => boolean {
  const set = new Set(exclude.map(e => e.toLowerCase()));
  return (name: string) => set.has(name.toLowerCase()) || (skipHidden && name.startsWith('.'));
}

/**
 * Menelusuri semua root (BFS per root, dengan batas kedalaman). Root yang bertumpuk
 * (mis. home dan Documents) tidak menghasilkan entri ganda berkat set path.
 */
export async function walk(opts: WalkOptions): Promise<FileEntry[]> {
  const excluded = makeExcluder(opts.exclude, opts.skipHidden);
  const seen = new Set<string>();
  const out: FileEntry[] = [];
  // Root terdalam dulu agar kedalaman per-root yang lebih spesifik yang menang.
  const roots = [...opts.roots].sort((a, b) => b.path.length - a.path.length);
  const every = opts.progressMs ?? 120;
  let last = 0;
  const report = (root: number, dir: string, force = false) => {
    const now = Date.now();
    if (!opts.onProgress || (!force && now - last < every)) return;
    last = now;
    opts.onProgress({ count: out.length, root, roots: roots.length, dir });
  };

  for (const [ri, root] of roots.entries()) {
    report(ri, root.path, true);
    const queue: Array<{ dir: string; depth: number }> = [{ dir: root.path, depth: 0 }];
    while (queue.length) {
      if (opts.signal?.aborted) return out;
      const { dir, depth } = queue.shift()!;
      report(ri, dir);
      let handle: fs.Dir;
      try { handle = await fs.promises.opendir(dir); } catch { continue; }
      try {
        for await (const dirent of handle) {
          if (excluded(dirent.name)) continue;
          const full = path.join(dir, dirent.name);
          const isDir = dirent.isDirectory();
          const isFile = dirent.isFile();
          // Symlink/junction tidak diikuti (hindari loop); tetap diindeks bila menunjuk file.
          if (!isDir && !isFile && !dirent.isSymbolicLink()) continue;
          if (!seen.has(full)) {
            seen.add(full);
            let mtime = 0;
            try { mtime = (await fs.promises.stat(full)).mtimeMs; } catch { /* abaikan */ }
            out.push({ name: dirent.name, path: full, isDir: isDir, mtime });
            if (out.length >= opts.maxEntries) return out;
            if (out.length % 500 === 0) report(ri, dir);
          }
          if (isDir && depth + 1 < root.depth) queue.push({ dir: full, depth: depth + 1 });
        }
      } catch { /* folder hilang/akses ditolak di tengah jalan */ }
    }
  }
  report(roots.length, '', true);
  return out;
}
