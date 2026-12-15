import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { TextStore, ago, oneLine } from '../src/main/features/text-store';
import { TimerManager, formatDuration, parseTimer } from '../src/main/features/timers';
import { EMOJI, searchEmoji } from '../src/main/features/emoji';
import { RatesStore, formatMoney, formatPlain, parseAmount, parseCurrencyQuery } from '../src/main/features/currency';
import { isKillable, processItems, windowItems } from '../src/main/features/windows';
import { DEFAULT_SHORTCUTS, isValidShortcut, shortcutItem } from '../src/main/providers/web';
import { defaultConfig, mergeConfig } from '../src/main/config';
import { parseQuery, search, type SearchDeps } from '../src/main/search';
import { runAction, type ActionHost } from '../src/main/actions';
import { FileIndex } from '../src/main/indexer/file-index';
import { AppIndex } from '../src/main/providers/apps';
import { UsageStore } from '../src/main/usage';
import type { Item } from '../src/main/types';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'kilat-feat-'));

describe('TextStore', () => {
  it('terbaru di atas, tanpa duplikat, dibatasi jumlahnya', () => {
    let t = 1000;
    const s = new TextStore({ file: null, max: 3, now: () => t++ });
    s.add('satu'); s.add('dua'); s.add('tiga');
    s.add('satu'); // dipindah ke atas, tidak digandakan
    expect(s.list().map(e => e.text)).toEqual(['satu', 'tiga', 'dua']);
    s.add('empat');
    expect(s.size).toBe(3);
    expect(s.add('   ')).toBeNull();
  });

  it('mencari isi teks dan menghapus entri', () => {
    const s = new TextStore({ file: null, max: 10 });
    const a = s.add('alamat rumah: Jl. Merdeka 17')!;
    s.add('nomor rekening 1234');
    expect(s.search('merdeka', 5).map(r => r.entry.id)).toEqual([a.id]);
    expect(s.search('', 5)).toHaveLength(2);
    expect(s.remove(a.id)).toBe(true);
    expect(s.search('merdeka', 5)).toHaveLength(0);
  });

  it('menyimpan ke disk dan berhenti menyimpan bila dimatikan', () => {
    const dir = tmp();
    const file = path.join(dir, 'clip.json');
    const s = new TextStore({ file, max: 10 });
    s.add('rahasia kecil');
    s.flush();
    expect(new TextStore({ file, max: 10 }).list()[0]!.text).toBe('rahasia kecil');
    s.setFile(null);
    expect(fs.existsSync(file)).toBe(false);
  });

  it('meringkas teks panjang dan menulis waktu relatif', () => {
    expect(oneLine('a\n\n  b\tc')).toBe('a b c');
    expect(oneLine('x'.repeat(200), 10)).toHaveLength(10);
    expect(ago(0, 10_000)).toBe('baru saja');
    expect(ago(0, 5 * 60_000)).toBe('5 menit lalu');
    expect(ago(0, 3 * 3600_000)).toBe('3 jam lalu');
  });
});

describe('timer', () => {
  it('memahami berbagai format durasi', () => {
    expect(parseTimer('10m')).toEqual({ ms: 600_000, label: '' });
    expect(parseTimer('1h30m')).toEqual({ ms: 5_400_000, label: '' });
    expect(parseTimer('1 jam 30 menit masak')).toEqual({ ms: 5_400_000, label: 'masak' });
    expect(parseTimer('25 menit masak mie')).toEqual({ ms: 1_500_000, label: 'masak mie' });
    expect(parseTimer('90s')).toEqual({ ms: 90_000, label: '' });
    expect(parseTimer('1,5 jam')).toEqual({ ms: 5_400_000, label: '' });
    expect(parseTimer('10 rebus telur')).toEqual({ ms: 600_000, label: 'rebus telur' });
    expect(parseTimer('5')).toEqual({ ms: 300_000, label: '' });
  });
  it('menolak durasi tidak masuk akal', () => {
    expect(parseTimer('masak')).toBeNull();
    expect(parseTimer('0m')).toBeNull();
    expect(parseTimer('48 jam')).toBeNull();
  });
  it('menulis durasi', () => {
    expect(formatDuration(5_400_000)).toBe('1 jam 30 menit');
    expect(formatDuration(90_000)).toBe('1 menit 30 detik');
    expect(formatDuration(45_000)).toBe('45 detik');
  });

  it('berbunyi tepat waktu, bisa dibatalkan, dan bertahan setelah restart', () => {
    vi.useFakeTimers();
    try {
      const dir = tmp();
      const file = path.join(dir, 'timers.json');
      const fired: string[] = [];
      let now = 0;
      const tm = new TimerManager(file, t => fired.push(t.label), () => now);
      tm.add(60_000, 'teh');
      const b = tm.add(120_000, 'batal');
      tm.cancel(b.id);
      vi.advanceTimersByTime(60_000);
      expect(fired).toEqual(['teh']);
      expect(tm.list()).toHaveLength(0);

      // Timer yang masih berjalan saat Kilat ditutup akan berbunyi (terlambat) saat dibuka lagi.
      tm.add(30_000, 'roti');
      tm.stopAll();
      now = 100_000;
      const late: boolean[] = [];
      const tm2 = new TimerManager(file, (_t, isLate) => late.push(isLate), () => now);
      tm2.restore();
      vi.advanceTimersByTime(1);
      expect(late).toEqual([true]);
    } finally { vi.useRealTimers(); }
  });
});

describe('emoji', () => {
  it('data valid dan pencarian dua bahasa', () => {
    expect(EMOJI.length).toBeGreaterThan(200);
    for (const e of EMOJI) expect(e.words.length).toBeGreaterThan(0);
    expect(searchEmoji('api', 3)[0]!.emoji.char).toBe('🔥');
    expect(searchEmoji('fire', 3)[0]!.emoji.char).toBe('🔥');
    expect(searchEmoji('jempol', 3)[0]!.emoji.char).toBe('👍');
    expect(searchEmoji('', 5)).toHaveLength(5);
    expect(searchEmoji('qqqzzz', 5)).toHaveLength(0);
  });
});

describe('kurs', () => {
  const known = (c: string) => ['USD', 'IDR', 'EUR', 'SGD', 'JPY'].includes(c);
  it('membaca angka gaya Indonesia dan Inggris', () => {
    expect(parseAmount('1.000.000')).toBe(1_000_000);
    expect(parseAmount('1.000')).toBe(1000);
    expect(parseAmount('2.5')).toBe(2.5);
    expect(parseAmount('1,5')).toBe(1.5);
    expect(parseAmount('1.234,56')).toBe(1234.56);
    expect(parseAmount('1,234.56')).toBe(1234.56);
    expect(parseAmount('50rb')).toBe(50_000);
    expect(parseAmount('1,5jt')).toBe(1_500_000);
    expect(parseAmount('abc')).toBeNull();
  });
  it('memahami kueri konversi', () => {
    expect(parseCurrencyQuery('100 usd ke idr', 'IDR', known)).toEqual({ amount: 100, from: 'USD', to: 'IDR' });
    expect(parseCurrencyQuery('$100 to eur', 'IDR', known)).toEqual({ amount: 100, from: 'USD', to: 'EUR' });
    expect(parseCurrencyQuery('rp50rb ke usd', 'IDR', known)).toEqual({ amount: 50_000, from: 'IDR', to: 'USD' });
    expect(parseCurrencyQuery('usd ke idr', 'IDR', known)).toEqual({ amount: 1, from: 'USD', to: 'IDR' });
    expect(parseCurrencyQuery('usd idr', 'IDR', known)).toEqual({ amount: 1, from: 'USD', to: 'IDR' });
    expect(parseCurrencyQuery('20 sgd', 'IDR', known)).toEqual({ amount: 20, from: 'SGD', to: 'IDR' });
    expect(parseCurrencyQuery('100 usd → jpy', 'IDR', known)).toEqual({ amount: 100, from: 'USD', to: 'JPY' });
  });
  it('mengabaikan yang bukan mata uang', () => {
    expect(parseCurrencyQuery('100 km ke mil', 'IDR', known)).toBeNull();
    expect(parseCurrencyQuery('2 m', 'IDR', known)).toBeNull();
    expect(parseCurrencyQuery('laporan 2024', 'IDR', known)).toBeNull();
    expect(parseCurrencyQuery('100 usd ke xyz', 'IDR', known)).toBeNull();
  });
  it('mengunduh, menyimpan, dan mengonversi kurs', async () => {
    const file = path.join(tmp(), 'rates.json');
    const r = new RatesStore(file, () => 1000);
    expect(r.stale).toBe(true);
    await r.refresh(async () => ({ result: 'success', rates: { USD: 1, IDR: 16000, EUR: 0.9, BAD: -1, lower: 2 } }));
    expect(r.convert(100, 'USD', 'IDR')).toBe(1_600_000);
    expect(r.convert(16000, 'IDR', 'EUR')).toBeCloseTo(0.9);
    expect(r.has('BAD')).toBe(false);
    const again = new RatesStore(file, () => 1000);
    again.load();
    expect(again.convert(1, 'USD', 'IDR')).toBe(16000);
    // Gagal jaringan: kurs lama tetap dipakai.
    const off = new RatesStore(file, () => 1e12);
    off.load();
    await off.refresh(async () => { throw new Error('offline'); });
    expect(off.convert(1, 'USD', 'IDR')).toBe(16000);
  });
  it('tidak mencoba ulang terus-menerus saat offline', async () => {
    let t = 0, calls = 0;
    const r = new RatesStore(null, () => t);
    const fail = async () => { calls++; throw new Error('offline'); };
    await r.refresh(fail);
    await r.refresh(fail);
    t = 60_000;
    await r.refresh(fail);
    expect(calls).toBe(1);
    await r.refresh(fail, true); // tombol "Perbarui kurs" tetap memaksa
    expect(calls).toBe(2);
    t += 5 * 60_000 + 1;
    await r.refresh(async () => ({ result: 'success', rates: { USD: 1, IDR: 16000 } }));
    expect(r.convert(1, 'USD', 'IDR')).toBe(16000);
  });
  it('memformat uang', () => {
    expect(formatMoney(1_600_000, 'IDR').replace(/\s/g, ' ')).toMatch(/^Rp 1\.600\.000$/);
    expect(formatMoney(12.5, 'USD')).toContain('12,5');
    expect(formatPlain(1_600_000)).toBe('1.600.000');
  });
});

describe('jendela & proses', () => {
  const wins = [
    { hwnd: 11, title: 'Laporan.docx - Word', pid: 1, exe: 'C:\\Program Files\\Microsoft Office\\WINWORD.EXE', minimized: false },
    { hwnd: 22, title: 'YouTube - Google Chrome', pid: 2, exe: 'C:\\Program Files\\Google\\Chrome\\chrome.exe', minimized: true },
  ];
  it('mencari jendela dari judul atau nama aplikasi', () => {
    expect(windowItems(wins, 'laporan', 5).map(i => i.id)).toEqual(['win:11']);
    expect(windowItems(wins, 'chrome', 5)[0]!.subtitle).toBe('Chrome · diminimalkan');
    expect(windowItems(wins, '', 5).map(i => i.id)).toEqual(['win:11', 'win:22']);
    expect(windowItems(wins, 'chrome', 5)[0]!.action).toEqual({ type: 'focusWindow', hwnd: 22 });
  });
  it('mengelompokkan proses dan melindungi proses sistem', () => {
    const procs = [
      { name: 'chrome', pid: 1, mem: 300e6, exe: 'C:\\c\\chrome.exe' },
      { name: 'chrome', pid: 2, mem: 200e6, exe: '' },
      { name: 'notepad', pid: 3, mem: 10e6, exe: '' },
      { name: 'csrss', pid: 4, mem: 5e6, exe: '' },
      { name: 'explorer', pid: 5, mem: 90e6, exe: '' },
    ];
    const items = processItems(procs, '', 9);
    expect(items.map(i => i.id)).toEqual(['proc:chrome', 'proc:notepad']);
    expect(items[0]!.subtitle).toBe('chrome.exe · 2 proses · 477 MB');
    expect(items[0]!.confirm).toBe(true);
    expect(processItems(procs, 'note', 9).map(i => i.id)).toEqual(['proc:notepad']);
    expect(isKillable('csrss')).toBe(false);
    expect(isKillable('Kilat')).toBe(false);
    expect(isKillable('chrome & calc')).toBe(false);
    expect(isKillable('chrome')).toBe(true);
  });
});

describe('pintasan web & config', () => {
  it('mengenali pintasan dan membuat URL aman', () => {
    const it1 = shortcutItem('yt kucing lucu', DEFAULT_SHORTCUTS)!;
    expect(it1.action).toEqual({ type: 'url', url: 'https://www.youtube.com/results?search_query=kucing%20lucu' });
    expect(shortcutItem('YT kucing', DEFAULT_SHORTCUTS)).not.toBeNull();
    expect(shortcutItem('yt', DEFAULT_SHORTCUTS)).toBeNull();
    expect(shortcutItem('youtube kucing', DEFAULT_SHORTCUTS)).toBeNull();
    for (const s of DEFAULT_SHORTCUTS) expect(isValidShortcut(s)).toBe(true);
  });
  it('menolak pintasan yang tidak aman atau bentrok', () => {
    expect(isValidShortcut({ key: 'x', name: 'X', url: 'http://x.com/?q={q}' })).toBe(false);
    expect(isValidShortcut({ key: 'x', name: 'X', url: 'javascript:alert({q})' })).toBe(false);
    expect(isValidShortcut({ key: 'kill', name: 'X', url: 'https://x.com/?q={q}' })).toBe(false);
    expect(isValidShortcut({ key: 'a b', name: 'X', url: 'https://x.com/?q={q}' })).toBe(false);
    expect(isValidShortcut({ key: 'x', name: 'X', url: 'https://x.com/' })).toBe(false);
  });
  it('config baru tervalidasi', () => {
    const base = defaultConfig('/home/u');
    const c = mergeConfig(base, {
      theme: 'dark', animations: false, pasteOnEnter: 'ya', baseCurrency: 'usd',
      features: { clipboard: false, bogus: true, emoji: 'no' }, fallbackHotkey: '', roots: [],
      webShortcuts: [{ key: 'X', name: ' Ex ', url: 'https://x.com/?q={q}' }, { key: 'x', name: 'dup', url: 'https://y.com/?q={q}' }, { key: 'bad' }],
    });
    expect(c.theme).toBe('dark');
    expect(c.animations).toBe(false);
    expect(c.pasteOnEnter).toBe(true);
    expect(c.baseCurrency).toBe('IDR');
    expect(c.features.clipboard).toBe(false);
    expect(c.features.emoji).toBe(true);
    expect('bogus' in c.features).toBe(false);
    expect(c.fallbackHotkey).toBe('');
    expect(c.roots).toEqual([]);
    expect(c.webShortcuts).toEqual([{ key: 'x', name: 'Ex', url: 'https://x.com/?q={q}' }]);
    // Default tidak ikut berubah.
    expect(base.features.clipboard).toBe(true);
  });
});

describe('perutean pencarian', () => {
  function deps(extra: Partial<SearchDeps> = {}): SearchDeps {
    const apps = new AppIndex();
    apps.setApps([{ name: 'Google Chrome', kind: 'path', value: 'C:\\c.lnk' }]);
    const clips = new TextStore({ file: null, max: 10 });
    clips.add('kode promo HEMAT50');
    const notes = new TextStore({ file: null, max: 10 });
    notes.add('beli susu');
    return {
      files: new FileIndex(), apps, usage: new UsageStore(null), searchEngine: 'https://s.com/?q={q}',
      clips, notes, shortcuts: DEFAULT_SHORTCUTS, now: 0,
      windows: [{ hwnd: 5, title: 'Chrome - Berita', pid: 1, exe: 'C:\\chrome.exe', minimized: false }],
      ...extra,
    };
  }
  it('mengenali awalan baru', () => {
    expect(parseQuery('c ', 'all')).toEqual({ query: '', mode: 'clip' });
    expect(parseQuery('c promo', 'all')).toEqual({ query: 'promo', mode: 'clip' });
    expect(parseQuery('chrome', 'all').mode).toBe('all');
    expect(parseQuery('w ', 'all').mode).toBe('window');
    expect(parseQuery(':api', 'all')).toEqual({ query: 'api', mode: 'emoji' });
    expect(parseQuery('kill', 'all')).toEqual({ query: '', mode: 'kill' });
    expect(parseQuery('killer', 'all').mode).toBe('all');
    expect(parseQuery('note beli', 'all')).toEqual({ query: 'beli', mode: 'note' });
    expect(parseQuery('timer 10m', 'all')).toEqual({ query: '10m', mode: 'timer' });
    // Fitur dimatikan: awalan menjadi pencarian biasa.
    const off = { ...defaultConfig('/').features, clipboard: false };
    expect(parseQuery('c promo', 'all', off).mode).toBe('all');
  });
  it('clipboard, emoji, catatan, timer', () => {
    const d = deps();
    const clip = search('c promo', 'all', d);
    expect(clip[0]!.action).toEqual({ type: 'paste', text: 'kode promo HEMAT50' });
    expect(clip[0]!.removable?.store).toBe('clip');
    expect(search('c promo', 'all', { ...d, pasteOnEnter: false })[0]!.action.type).toBe('copy');
    expect(search(':api', 'all', d)[0]!.glyph).toBe('🔥');
    const note = search('note telur', 'all', d);
    expect(note[0]!.action).toEqual({ type: 'addNote', text: 'telur' });
    expect(search('note', 'all', d)[0]!.title).toBe('beli susu');
    expect(search('timer 10m teh', 'all', d)[0]!.action).toEqual({ type: 'startTimer', ms: 600_000, label: 'teh' });
    expect(search('timer abc', 'all', d)[0]!.action.type).toBe('none');
  });
  it('jendela ikut di pencarian biasa, pintasan web di atas', () => {
    const d = deps();
    const r = search('chrome', 'all', d);
    expect(r.map(i => i.category)).toContain('window');
    expect(r[0]!.title).toBe('Google Chrome');
    expect(search('yt lagu', 'all', d)[0]!.title).toBe('Cari "lagu" di YouTube');
    expect(search('chrome', 'window', d).every(i => i.category === 'window')).toBe(true);
  });
  it('kurs muncul di pencarian biasa bila kurs tersedia', async () => {
    const rates = new RatesStore(null, () => 0);
    await rates.refresh(async () => ({ result: 'success', rates: { USD: 1, IDR: 16000 } }));
    const r = search('100 usd ke idr', 'all', deps({ rates, baseCurrency: 'IDR' }));
    expect(r[0]!.category).toBe('calc');
    expect(r[0]!.action).toEqual({ type: 'copy', text: '1.600.000' });
  });
});

describe('aksi baru', () => {
  function host(): ActionHost & { calls: unknown[] } {
    const calls: unknown[] = [];
    return {
      calls,
      openPath: async () => '', openExternal: async () => {}, showItemInFolder: () => {},
      copy: t => calls.push(['copy', t]), exec: (f, a) => calls.push(['exec', f, a]),
      internal: async a => { calls.push(['internal', a]); return { ok: true }; },
      remove: r => { calls.push(['remove', r]); return true; },
    };
  }
  const item = (over: Partial<Item>): Item => ({ id: 'x', category: 'clip', title: 't', score: 0, action: { type: 'none' }, ...over });

  it('menolak menutup proses yang dilindungi, bahkan bila dipaksa', async () => {
    const h = host();
    const out = await runAction(item({ action: { type: 'kill', image: 'lsass' }, confirm: true }), 'open', true, h);
    expect(out.ok).toBe(false);
    expect(h.calls).toEqual([]);
  });
  it('kill butuh konfirmasi', async () => {
    const h = host();
    expect((await runAction(item({ action: { type: 'kill', image: 'chrome' }, confirm: true }), 'open', false, h)).ok).toBe(false);
    expect((await runAction(item({ action: { type: 'kill', image: 'chrome' }, confirm: true }), 'open', true, h)).ok).toBe(true);
  });
  it('hapus entri tetap membiarkan Kilat terbuka', async () => {
    const h = host();
    const out = await runAction(item({ removable: { store: 'clip', id: 'a' } }), 'delete', false, h);
    expect(out).toEqual({ ok: true, keepOpen: true });
    expect((await runAction(item({}), 'delete', false, h)).ok).toBe(false);
  });
  it('salin dari item tempel menyalin teksnya; validasi jendela & timer', async () => {
    const h = host();
    await runAction(item({ action: { type: 'paste', text: '🔥' } }), 'copy', false, h);
    expect(h.calls).toContainEqual(['copy', '🔥']);
    expect((await runAction(item({ action: { type: 'focusWindow', hwnd: -1 } }), 'open', false, h)).ok).toBe(false);
    expect((await runAction(item({ action: { type: 'startTimer', ms: 10, label: '' } }), 'open', false, h)).ok).toBe(false);
    expect((await runAction(item({ action: { type: 'none' } }), 'open', false, h)).keepOpen).toBe(true);
  });
});
