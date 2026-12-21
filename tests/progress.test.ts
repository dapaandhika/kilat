import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { estimate, progressText, shortDir } from '../src/main/indexer/progress';
import { walk } from '../src/main/indexer/walk';
import type { WalkProgress } from '../src/main/indexer/progress';

describe('progres indeks ulang', () => {
  it('persen dari ukuran indeks sebelumnya, dibatasi 99 sampai selesai', () => {
    expect(estimate({ count: 5000, root: 0, roots: 7, dir: 'C:\\x' }, 10_000).pct).toBe(50);
    expect(estimate({ count: 12_000, root: 6, roots: 7, dir: '' }, 10_000).pct).toBe(99);
  });
  it('tanpa indeks sebelumnya: dari jumlah folder utama yang selesai', () => {
    expect(estimate({ count: 50, root: 2, roots: 4, dir: '' }, 0).pct).toBe(50);
    expect(estimate({ count: 50, root: 0, roots: 0, dir: '' }, 0).pct).toBeNull();
  });
  it('teks: persen, jumlah, folder yang dipotong dari kiri', () => {
    expect(shortDir('C:\\Users\\nama\\Documents\\Kuliah\\Semester 5\\Statistika', 26)).toBe('…\\Semester 5\\Statistika');
    expect(progressText({ count: 12340, pct: 42, dir: 'C:\\Users\\nama\\Documents', root: 1, roots: 7 })).toBe('Mengindeks 42% · 12.340 item · C:\\Users\\nama\\Documents');
    expect(progressText(null)).toBe('Mengindeks…');
  });
  it('walk melaporkan progres dengan folder yang sedang dibaca dan laporan akhir', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kilat-prog-'));
    for (const d of ['a', 'b', 'b/c']) fs.mkdirSync(path.join(root, d), { recursive: true });
    for (let i = 0; i < 20; i++) fs.writeFileSync(path.join(root, 'b', `f${i}.txt`), '');
    const seen: WalkProgress[] = [];
    const out = await walk({ roots: [{ path: root, depth: 5 }], exclude: [], skipHidden: true, maxEntries: 1e6, onProgress: p => seen.push(p), progressMs: 0 });
    expect(out.length).toBe(23);
    expect(seen[0]).toMatchObject({ count: 0, root: 0, roots: 1, dir: root });
    expect(seen.some(p => p.dir === path.join(root, 'b'))).toBe(true);
    expect(seen.at(-1)).toMatchObject({ count: 23, root: 1, roots: 1 });
    fs.rmSync(root, { recursive: true, force: true });
  });
});
