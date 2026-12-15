import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { walk } from '../src/main/indexer/walk';
import { FileIndex, loadCache, saveCache } from '../src/main/indexer/file-index';
import { IndexWatcher } from '../src/main/indexer/watcher';

let dir: string;
const touch = (rel: string) => {
  const p = path.join(dir, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, 'x');
  return p;
};
const base = { exclude: ['node_modules', '.git'], skipHidden: true, maxEntries: 10_000 };
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
async function until(cond: () => boolean, ms = 3000) {
  const t = Date.now();
  while (!cond() && Date.now() - t < ms) await sleep(30);
  return cond();
}

beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kilat-')); });
afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

describe('walk', () => {
  it('mengindeks file dan folder, melewati exclude dan hidden', async () => {
    touch('a/b/report.txt');
    touch('node_modules/pkg/index.js');
    touch('.git/config');
    touch('.hidden.txt');
    touch('top.md');
    const out = await walk({ ...base, roots: [{ path: dir, depth: 8 }] });
    const names = out.map(e => e.name).sort();
    expect(names).toEqual(['a', 'b', 'report.txt', 'top.md']);
    expect(out.find(e => e.name === 'a')!.isDir).toBe(true);
  });
  it('menghormati batas kedalaman', async () => {
    touch('l1/l2/l3/deep.txt');
    const out = await walk({ ...base, roots: [{ path: dir, depth: 2 }] });
    expect(out.map(e => e.name).sort()).toEqual(['l1', 'l2']);
  });
  it('root bertumpuk tidak menghasilkan entri ganda', async () => {
    touch('Docs/x.txt');
    const out = await walk({ ...base, roots: [{ path: dir, depth: 3 }, { path: path.join(dir, 'Docs'), depth: 3 }] });
    expect(out.filter(e => e.name === 'x.txt')).toHaveLength(1);
  });
  it('root yang tidak ada diabaikan; batas jumlah entri dihormati', async () => {
    for (let i = 0; i < 20; i++) touch(`f${i}.txt`);
    const out = await walk({ ...base, maxEntries: 5, roots: [{ path: path.join(dir, 'nope'), depth: 3 }, { path: dir, depth: 3 }] });
    expect(out).toHaveLength(5);
  });
});

describe('FileIndex', () => {
  it('remove folder menghapus turunannya; cache bolak-balik', () => {
    const idx = new FileIndex();
    const f = (p: string, isDir = false) => ({ name: path.basename(p), path: p, isDir, mtime: 1 });
    idx.replaceAll([f('/a', true), f('/a/b.txt'), f('/ab.txt')]);
    idx.remove('/a');
    expect(idx.all().map(e => e.path)).toEqual(['/ab.txt']);
    const cache = path.join(dir, 'c', 'cache.json');
    saveCache(cache, idx.all());
    expect(loadCache(cache)).toEqual(idx.all());
    expect(loadCache(path.join(dir, 'nope.json'))).toEqual([]);
  });
  it('cukup cepat untuk 200 ribu entri', () => {
    const idx = new FileIndex();
    idx.replaceAll(Array.from({ length: 200_000 }, (_, i) => ({ name: `file-${i}-${i % 97}.txt`, path: `/x/${i}`, isDir: false, mtime: 0 })));
    idx.search('warmup', 5);
    const t = performance.now();
    idx.search('file 4242', 10);
    const ms = performance.now() - t;
    console.log(`200k entri: ${ms.toFixed(0)} ms`);
    expect(ms).toBeLessThan(1500);
  });
});

describe('IndexWatcher', () => {
  it('menambah dan menghapus entri secara inkremental', async () => {
    const idx = new FileIndex();
    const w = new IndexWatcher(idx, { roots: [{ path: dir, depth: 6 }], ...base }, undefined, 30);
    w.start();
    await sleep(100);
    const p = touch('sub/baru.txt');
    expect(await until(() => idx.has(p))).toBe(true);
    fs.rmSync(p);
    expect(await until(() => !idx.has(p))).toBe(true);
    touch('node_modules/x.js');
    await sleep(300);
    expect(idx.all().some(e => e.path.includes('node_modules'))).toBe(false);
    w.stop();
  });
});
