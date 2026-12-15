import { describe, expect, it } from 'vitest';
import { scoreTerm, scoreQuery, splitTerms, TopK } from '../src/main/match';

const st = (q: string, name: string) => scoreTerm(q, name.toLowerCase(), name);

describe('scoreTerm', () => {
  it('urutan: awalan > awal kata > substring > subsequence', () => {
    const prefix = st('lap', 'Laporan.docx');
    const word = st('lap', 'Final Laporan.docx');
    const sub = st('por', 'Final Laporan.docx');
    const seq = st('lpk', 'Laporan Pajak.docx');
    expect(prefix).toBe(1);
    expect(word).toBe(0.9);
    expect(sub).toBeGreaterThan(0.55);
    expect(sub).toBeLessThan(word);
    expect(seq).toBeGreaterThan(0);
    expect(seq).toBeLessThan(sub);
  });
  it('akronim dan camelCase', () => {
    expect(st('vsc', 'Visual Studio Code')).toBeGreaterThan(0.5);
    expect(st('lk', 'LaporanKeuangan.xlsx')).toBe(-1); // 2 huruf: hanya substring di awal kata
    expect(st('keu', 'LaporanKeuangan.xlsx')).toBe(0.9);
    expect(st('lapkeu', 'Laporan Keuangan 2024.xlsx')).toBeGreaterThan(0.6);
    expect(st('lapkeu', 'Laporan Keuangan 2024.xlsx')).toBeLessThan(st('keuangan', 'Laporan Keuangan 2024.xlsx'));
    expect(st('2024', 'Laporan2024.pdf')).toBe(0.9);
  });
  it('kueri pendek tidak cocok di tengah kata; subsequence harus mulai di awal kata', () => {
    expect(st('a', 'Laporan')).toBe(-1);
    expect(st('l', 'Laporan')).toBe(1);
    expect(st('apr', 'Laporan')).toBe(-1);
    expect(st('xyz', 'Laporan')).toBe(-1);
  });
  it('multi-kata: semua harus cocok, urutan bebas', () => {
    const name = 'Laporan Keuangan 2024.xlsx';
    expect(scoreQuery(splitTerms('keu 2024'), name.toLowerCase(), name)).toBeGreaterThan(0.8);
    expect(scoreQuery(splitTerms('keu 2023'), name.toLowerCase(), name)).toBe(-1);
  });
});

describe('TopK', () => {
  it('menyimpan K skor tertinggi terurut', () => {
    const t = new TopK<number>(3);
    for (const n of [5, 1, 9, 3, 7, 2]) t.push(n, n);
    expect(t.items.map(i => i.value)).toEqual([9, 7, 5]);
  });
});
