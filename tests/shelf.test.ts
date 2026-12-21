import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { nodeShelfFs, ShelfStore, SHELF_MAX, uniqueTarget, type ShelfFs } from '../src/main/shelf';

let root = '';
const f = (...p: string[]) => path.join(root, ...p);
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'kilat-shelf-'));
  for (const d of ['src', 'dst', 'src/proyek']) fs.mkdirSync(f(d), { recursive: true });
  fs.writeFileSync(f('src', 'Laporan.xlsx'), 'laporan');
  fs.writeFileSync(f('src', 'foto.jpg'), 'jpg');
  fs.writeFileSync(f('src', 'proyek', 'a.txt'), 'a');
  fs.writeFileSync(f('dst', 'Laporan.xlsx'), 'lama');
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe('Dynalit: rak file sementara', () => {
  it('menyimpan referensi saja; ganda dan yang tidak ada dilewati; terbaru di depan', async () => {
    const s = new ShelfStore();
    await s.add([f('src', 'Laporan.xlsx'), f('src', 'Laporan.xlsx'), f('src', 'hilang.txt'), 'relatif.txt']);
    const added = await s.add([f('src', 'proyek'), f('src', 'laporan.XLSX'.replace('laporan.XLSX', 'Laporan.xlsx'))]);
    expect(added.map(i => i.name)).toEqual(['proyek']);
    expect(s.list().map(i => [i.name, i.isDir])).toEqual([['proyek', true], ['Laporan.xlsx', false]]);
    expect(fs.readFileSync(f('src', 'Laporan.xlsx'), 'utf8')).toBe('laporan'); // file tidak disentuh
  });

  it('pindah ke folder tujuan tanpa menimpa: nama bentrok jadi "(2)"; item keluar dari rak', async () => {
    const s = new ShelfStore();
    await s.add([f('src', 'Laporan.xlsx'), f('src', 'foto.jpg')]);
    const res = await s.transfer(s.list().map(i => i.id), f('dst'), 'move');
    expect(res.failed).toEqual([]);
    expect(fs.readFileSync(f('dst', 'Laporan.xlsx'), 'utf8')).toBe('lama');
    expect(fs.readFileSync(f('dst', 'Laporan (2).xlsx'), 'utf8')).toBe('laporan');
    expect(fs.existsSync(f('dst', 'foto.jpg'))).toBe(true);
    expect(fs.existsSync(f('src', 'foto.jpg'))).toBe(false);
    expect(s.size).toBe(0);
  });

  it('salin: sumber tetap, item tetap di rak; folder disalin beserta isinya', async () => {
    const s = new ShelfStore();
    await s.add([f('src', 'proyek')]);
    const res = await s.transfer(s.list().map(i => i.id), f('dst'), 'copy');
    expect(res.failed).toEqual([]);
    expect(fs.readFileSync(f('dst', 'proyek', 'a.txt'), 'utf8')).toBe('a');
    expect(fs.existsSync(f('src', 'proyek', 'a.txt'))).toBe(true);
    expect(s.size).toBe(1);
  });

  it('folder tidak bisa dipindah ke dalam dirinya sendiri', async () => {
    const s = new ShelfStore();
    await s.add([f('src')]);
    const res = await s.transfer(s.list().map(i => i.id), f('src', 'proyek'), 'move');
    expect(res.failed[0]?.error).toMatch(/folder itu sendiri/);
    expect(fs.existsSync(f('src', 'Laporan.xlsx'))).toBe(true);
  });

  it('pindah antar drive (EXDEV): salin dulu, sumber dihapus hanya bila salinan berhasil', async () => {
    const calls: string[] = [];
    const exdev: ShelfFs = { ...nodeShelfFs, rename: async () => { const e = new Error('x') as NodeJS.ErrnoException; e.code = 'EXDEV'; throw e; },
      copy: async (a, b) => { calls.push('copy'); return nodeShelfFs.copy(a, b); }, remove: async p => { calls.push('remove'); return nodeShelfFs.remove(p); } };
    const s = new ShelfStore(exdev);
    await s.add([f('src', 'foto.jpg')]);
    await s.transfer(s.list().map(i => i.id), f('dst'), 'move');
    expect(calls).toEqual(['copy', 'remove']);
    expect(fs.existsSync(f('dst', 'foto.jpg'))).toBe(true);
    const failing: ShelfFs = { ...exdev, copy: async () => { throw new Error('disk penuh'); }, remove: async () => { calls.push('JANGAN'); } };
    const s2 = new ShelfStore(failing);
    await s2.add([f('src', 'Laporan.xlsx')]);
    const r2 = await s2.transfer(s2.list().map(i => i.id), f('dst'), 'move');
    expect(r2.failed[0]?.error).toMatch(/disk penuh/);
    expect(calls).not.toContain('JANGAN');
    expect(s2.size).toBe(1);
  });

  it('file yang dipindah di luar Kilat (mis. seret keluar) hilang dari rak; isi rak tersimpan & terbatas', async () => {
    const file = f('shelf.json');
    const s = new ShelfStore(nodeShelfFs, file);
    await s.add([f('src', 'Laporan.xlsx'), f('src', 'foto.jpg')]);
    fs.renameSync(f('src', 'foto.jpg'), f('dst', 'foto.jpg'));
    expect(await s.prune()).toBe(true);
    const again = new ShelfStore(nodeShelfFs, file);
    again.load();
    expect(again.list().map(i => i.name)).toEqual(['Laporan.xlsx']);
    for (let i = 0; i < SHELF_MAX + 5; i++) fs.writeFileSync(f('src', `n${i}.txt`), '');
    await again.add(Array.from({ length: SHELF_MAX + 5 }, (_, i) => f('src', `n${i}.txt`)));
    expect(again.size).toBe(SHELF_MAX);
  });

  it('uniqueTarget untuk file tanpa ekstensi dan berawalan titik', async () => {
    const has = new Set([path.join('/d', 'README'), path.join('/d', '.env')]);
    expect(await uniqueTarget('/d', 'README', async p => has.has(p))).toBe(path.join('/d', 'README (2)'));
    expect(await uniqueTarget('/d', '.env', async p => has.has(p))).toBe(path.join('/d', '.env (2)'));
  });
});
