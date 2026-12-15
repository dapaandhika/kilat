import { describe, expect, it } from 'vitest';
import { search, parseQuery } from '../src/main/search';
import { FileIndex } from '../src/main/indexer/file-index';
import { AppIndex } from '../src/main/providers/apps';
import { UsageStore } from '../src/main/usage';

function setup(now = () => 1_700_000_000_000) {
  const files = new FileIndex();
  files.replaceAll([
    { name: 'Laporan Keuangan 2024.xlsx', path: '/h/Documents/Laporan Keuangan 2024.xlsx', isDir: false, mtime: now() },
    { name: 'laporan-lama.txt', path: '/h/Documents/laporan-lama.txt', isDir: false, mtime: 0 },
    { name: 'Chrome Notes.md', path: '/h/Documents/Chrome Notes.md', isDir: false, mtime: 0 },
    { name: 'Projects', path: '/h/Projects', isDir: true, mtime: 0 },
  ]);
  const apps = new AppIndex();
  apps.setApps([
    { name: 'Google Chrome', kind: 'path', value: 'C:/sm/Google Chrome.lnk' },
    { name: 'Calculator', kind: 'uwp', value: 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App' },
    { name: 'Visual Studio Code', kind: 'path', value: 'C:/sm/VS Code.lnk' },
  ]);
  const usage = new UsageStore(null, now);
  return { files, apps, usage, searchEngine: 'https://example.com/?q={q}' };
}

describe('parseQuery', () => {
  it('mengenali prefix', () => {
    expect(parseQuery('f laporan', 'all')).toEqual({ query: 'laporan', mode: 'file' });
    expect(parseQuery('a chrome', 'all')).toEqual({ query: 'chrome', mode: 'app' });
    expect(parseQuery('g kucing lucu', 'all')).toEqual({ query: 'kucing lucu', mode: 'web' });
    expect(parseQuery('> restart', 'all')).toEqual({ query: 'restart', mode: 'command' });
    expect(parseQuery('= 1+1', 'all')).toEqual({ query: '1+1', mode: 'calc' });
    expect(parseQuery('f', 'all').mode).toBe('all');
    expect(parseQuery('abc', 'app').mode).toBe('app');
  });
});

describe('search', () => {
  it('menemukan aplikasi dan menaruhnya di atas file', () => {
    const r = search('chrome', 'all', setup());
    expect(r[0]!.title).toBe('Google Chrome');
    expect(r.some(i => i.title === 'Chrome Notes.md')).toBe(true);
  });
  it('fuzzy untuk file', () => {
    const r = search('lapkeu', 'all', setup());
    expect(r[0]!.title).toBe('Laporan Keuangan 2024.xlsx');
  });
  it('kalkulator dan unit di posisi pertama', () => {
    const d = setup();
    expect(search('12*8', 'all', d)[0]).toMatchObject({ category: 'calc', title: '96' });
    expect(search('5km to mi', 'all', d)[0]!.title).toMatch(/^3\.1068/);
  });
  it('perintah sistem ditandai konfirmasi bila destruktif', () => {
    const r = search('> restart', 'all', setup());
    expect(r[0]).toMatchObject({ category: 'command', confirm: true });
    const lock = search('> kunci', 'all', setup())[0]!;
    expect(lock.confirm).toBeFalsy();
  });
  it('selalu ada baris "Cari di web" di akhir, dan URL dikenali', () => {
    const r = search('zzzqqq', 'all', setup());
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ category: 'web', action: { type: 'url', url: 'https://example.com/?q=zzzqqq' } });
    const u = search('github.com/foo', 'all', setup());
    expect(u.some(i => i.action.type === 'url' && i.action.url === 'https://github.com/foo')).toBe(true);
  });
  it('prefix g hanya web, f hanya file', () => {
    const d = setup();
    expect(search('g chrome', 'all', d).every(i => i.category === 'web')).toBe(true);
    expect(search('f chrome', 'all', d).every(i => i.category === 'file')).toBe(true);
  });
  it('tidak melebihi 9 hasil', () => {
    const d = setup();
    d.files.replaceAll(Array.from({ length: 200 }, (_, i) => ({ name: `chrome ${i}.txt`, path: `/x/chrome ${i}.txt`, isDir: false, mtime: 0 })));
    expect(search('chrome', 'all', d).length).toBeLessThanOrEqual(9);
  });
  it('pemakaian menaikkan peringkat', () => {
    const d = setup();
    const before = search('lap', 'all', d).filter(i => i.category === 'file');
    const last = before[before.length - 1]!;
    for (let i = 0; i < 6; i++) d.usage.record(last);
    const after = search('lap', 'all', d).filter(i => i.category === 'file');
    expect(after[0]!.id).toBe(last.id);
  });
  it('kotak kosong di Semua tidak menampilkan apa pun (ala Spotlight)', () => {
    const d = setup();
    d.usage.record(search('chrome', 'all', d)[0]!);
    expect(search('', 'all', d)).toEqual([]);
    expect(search('   ', 'all', d)).toEqual([]);
  });
  it('kategori tanpa kueri menampilkan isinya', () => {
    const d = setup();
    // Aplikasi: semua, A–Z; yang pernah dipakai naik ke atas.
    expect(search('', 'app', d).map(i => i.title)).toEqual(['Calculator', 'Google Chrome', 'Visual Studio Code']);
    d.usage.record(search('code', 'app', d)[0]!);
    expect(search('', 'app', d)[0]!.title).toBe('Visual Studio Code');
    expect(search('', 'command', d).length).toBeGreaterThan(3);
  });
  it('kategori File tanpa kueri: file terakhir dibuka, yang hilang disembunyikan', () => {
    const d = setup();
    expect(search('', 'file', d)[0]!.id).toBe('hint:file');
    const file = search('lapkeu', 'all', d)[0]!;
    d.usage.record(file);
    expect(search('', 'file', { ...d, exists: () => true })[0]!.id).toBe(file.id);
    expect(search('', 'file', { ...d, exists: () => false })[0]!.id).toBe('hint:file');
  });
});
