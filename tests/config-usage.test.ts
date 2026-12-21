import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { defaultConfig, loadConfig, mergeConfig } from '../src/main/config';
import { DEFAULT_MOTION, normalizeMotion } from '../src/main/motion';
import { UsageStore, isValidAction } from '../src/main/usage';
import { getSystemCommand, SYSTEM_COMMANDS } from '../src/main/providers/system';
import { SAFE_UWP_ID } from '../src/main/providers/apps';

describe('config', () => {
  const base = defaultConfig('/home/u');
  it('mengabaikan nilai salah tipe', () => {
    const c = mergeConfig(base, { hotkey: 5, roots: 'x', searchEngine: 'javascript:alert(1)//{q}', skipHidden: 'ya' });
    expect(c).toEqual(base);
  });
  it('menerima override yang valid', () => {
    const c = mergeConfig(base, { hotkey: 'Control+Alt+K', roots: ['D:\\Data', { path: 'E:\\x', depth: 3 }], searchEngine: 'https://duckduckgo.com/?q={q}' });
    expect(c.hotkey).toBe('Control+Alt+K');
    expect(c.roots).toEqual([{ path: 'D:\\Data', depth: 8 }, { path: 'E:\\x', depth: 3 }]);
    expect(c.searchEngine).toBe('https://duckduckgo.com/?q={q}');
  });
  it('gaya, urutan kategori, dan kaca divalidasi', () => {
    expect(base.style).toBe('klasik');
    expect(base.categoryOrder).toEqual(['app', 'file', 'window', 'clip', 'command']);
    expect(base.glass).toEqual({ transparency: 60, effect: true, intensity: 60 });
    const ok = mergeConfig(base, { style: 'glass', categoryOrder: ['file', 'app', 'command', 'clip', 'window'], glass: { transparency: 33.4 } });
    expect(ok.style).toBe('glass');
    expect(ok.categoryOrder).toEqual(['file', 'app', 'command', 'clip', 'window']);
    expect(ok.glass).toEqual({ transparency: 33, effect: true, intensity: 60 });
    for (const bad of [['app', 'app', 'file', 'clip', 'window'], ['app', 'file'], ['app', 'file', 'window', 'clip', 'all'], 'app']) {
      expect(mergeConfig(base, { categoryOrder: bad }).categoryOrder).toEqual(base.categoryOrder);
    }
    const junk = mergeConfig(base, { style: 'jelly', glass: { liquid: 'x', transparency: NaN } });
    expect(junk.style).toBe('klasik');
    expect(junk.glass).toEqual(base.glass);
    expect(junk.motion).toEqual(base.motion);
    // salinan, bukan referensi bersama
    ok.categoryOrder.reverse(); expect(base.categoryOrder[0]).toBe('app');
  });
  it('animasi: bawaan, salinan, dan normalizeMotion', () => {
    expect(base.motion).toEqual({
      speed: 100, liquid: 0, appear: 'embun', catStagger: true, morph: 'luncur', rows: 'luncur',
      squish: false, stretch: true, tip: true, tipDelay: 650, close: 'kecil',
    });
    expect(base.motion).toEqual(DEFAULT_MOTION);
    expect(base.motion).not.toBe(DEFAULT_MOTION);
    expect(Object.isFrozen(DEFAULT_MOTION)).toBe(true);
    // rentang dibatasi & dibulatkan
    expect(normalizeMotion({ speed: 10, liquid: 150, tipDelay: 5000 })).toMatchObject({ speed: 50, liquid: 100, tipDelay: 1500 });
    expect(normalizeMotion({ speed: 999, liquid: -5, tipDelay: 0 })).toMatchObject({ speed: 200, liquid: 0, tipDelay: 200 });
    expect(normalizeMotion({ speed: 133.6, liquid: 42.4, tipDelay: 812.5 })).toMatchObject({ speed: 134, liquid: 42, tipDelay: 813 });
    // nilai rusak jatuh ke bawaan
    const bad = normalizeMotion({
      speed: NaN, liquid: Infinity, tipDelay: '900', appear: 'meledak', close: 'besar', morph: 1, rows: null,
      catStagger: 'ya', squish: 1, stretch: undefined, tip: 'false',
    });
    expect(bad).toEqual(DEFAULT_MOTION);
    for (const raw of [null, undefined, 'x', 42, []]) expect(normalizeMotion(raw)).toEqual(DEFAULT_MOTION);
    // pilihan & boolean yang valid diterima
    const good = normalizeMotion({ appear: 'tanpa', close: 'pudar', morph: 'pudar', rows: 'tanpa', catStagger: false, squish: true, stretch: false, tip: false });
    expect(good).toEqual({ ...DEFAULT_MOTION, appear: 'tanpa', close: 'pudar', morph: 'pudar', rows: 'tanpa', catStagger: false, squish: true, stretch: false, tip: false });
    for (const a of ['embun', 'geser', 'pudar', 'tanpa'] as const) expect(normalizeMotion({ appear: a }).appear).toBe(a);
    // fallback dipakai untuk yang tidak diisi; hasilnya objek baru
    const fb = { ...DEFAULT_MOTION, speed: 150, tip: false };
    const n = normalizeMotion({ liquid: 30 }, fb);
    expect(n).toEqual({ ...fb, liquid: 30 });
    expect(n).not.toBe(fb);
  });
  it('animasi lewat mergeConfig', () => {
    const c = mergeConfig(base, { motion: { speed: 300, appear: 'geser', tip: false, tipDelay: 'x' } });
    expect(c.motion).toEqual({ ...DEFAULT_MOTION, speed: 200, appear: 'geser', tip: false });
    expect(mergeConfig(base, { motion: 'cepat' }).motion).toEqual(DEFAULT_MOTION);
    // salinan, bukan referensi bersama
    const d = mergeConfig(base, {});
    d.motion.speed = 77; expect(base.motion.speed).toBe(100);
  });
  it('migrasi glass.liquid 0.3.0 → motion.liquid', () => {
    // 70 = bawaan lama → kekenyalan baru tetap 0
    const old = mergeConfig(base, { glass: { liquid: 70, transparency: 45 } });
    expect(old.motion.liquid).toBe(0);
    expect(old.motion).toEqual(DEFAULT_MOTION);
    expect(old.glass).toEqual({ transparency: 45, effect: true, intensity: 60 });
    // nilai yang sengaja diubah pengguna ikut pindah
    expect(mergeConfig(base, { glass: { liquid: 40 } }).motion).toEqual({ ...DEFAULT_MOTION, liquid: 40 });
    expect(mergeConfig(base, { glass: { liquid: 0 } }).motion.liquid).toBe(0);
    expect(mergeConfig(base, { glass: { liquid: 100 } }).motion.liquid).toBe(100);
    expect(mergeConfig(base, { glass: { liquid: 120 } }).motion.liquid).toBe(100);
    expect(mergeConfig(base, { glass: { liquid: -3 } }).motion.liquid).toBe(0);
    expect(mergeConfig(base, { glass: { liquid: NaN } }).motion.liquid).toBe(0);
    expect(mergeConfig(base, { glass: { liquid: '40' } }).motion.liquid).toBe(0);
    // glass hasil merge tidak lagi membawa liquid
    expect(mergeConfig(base, { glass: { liquid: 40 } }).glass).toEqual({ transparency: 60, effect: true, intensity: 60 });
    // 0.4: efek kaca & intensitas, nilai salah diabaikan atau dibatasi
    expect(mergeConfig(base, { glass: { effect: false, intensity: 140 } }).glass).toEqual({ transparency: 60, effect: false, intensity: 100 });
    expect(mergeConfig(base, { glass: { effect: 'no', intensity: 'x' } }).glass).toEqual({ transparency: 60, effect: true, intensity: 60 });
    // objek motion eksplisit menang atas glass.liquid
    expect(mergeConfig(base, { glass: { liquid: 40 }, motion: { liquid: 15 } }).motion.liquid).toBe(15);
    expect(mergeConfig(base, { glass: { liquid: 40 }, motion: {} }).motion.liquid).toBe(0);
    expect(mergeConfig(base, { glass: { liquid: 90 }, motion: { speed: 150 } }).motion).toEqual({ ...DEFAULT_MOTION, speed: 150 });
  });
  it('membuat file config default bila belum ada', () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'kilat-cfg-'));
    const f = path.join(d, 'config.json');
    const c = loadConfig(f, '/home/u');
    expect(fs.existsSync(f)).toBe(true);
    expect(c.hotkey).toBe('Alt+Space');
    fs.writeFileSync(f, '{ rusak');
    expect(loadConfig(f, '/home/u').hotkey).toBe('Alt+Space');
    fs.rmSync(d, { recursive: true });
  });
});

describe('usage', () => {
  it('menyimpan dan memuat ulang, serta meluruh seiring waktu', () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'kilat-use-'));
    const f = path.join(d, 'usage.json');
    let now = 1_700_000_000_000;
    const u = new UsageStore(f, () => now);
    const item = { id: 'app:x', category: 'app' as const, title: 'X', action: { type: 'launchApp' as const, kind: 'path' as const, value: 'x.lnk' }, score: 0 };
    u.record(item); u.record(item);
    const fresh = u.boost('app:x');
    expect(fresh).toBeGreaterThan(0);
    now += 90 * 86_400_000;
    expect(u.boost('app:x')).toBeLessThan(fresh);
    u.flush();
    const u2 = new UsageStore(f, () => now);
    expect(u2.top(5)[0]!.title).toBe('X');
    fs.rmSync(d, { recursive: true });
  });
  it('menolak aksi berbahaya dari file di disk', () => {
    expect(isValidAction({ type: 'url', url: 'file:///C:/Windows/System32/calc.exe' })).toBe(false);
    expect(isValidAction({ type: 'url', url: 'javascript:alert(1)' })).toBe(false);
    expect(isValidAction({ type: 'system', command: 'rm -rf /' })).toBe(false);
    expect(isValidAction({ type: 'launchApp', kind: 'uwp', value: 'a & calc' })).toBe(false);
    expect(isValidAction({ type: 'launchApp', kind: 'uwp', value: 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App' })).toBe(true);
    expect(isValidAction({ type: 'url', url: 'https://example.com' })).toBe(true);
  });
});

describe('system commands', () => {
  it('perintah destruktif butuh konfirmasi dan memakai argumen tetap', () => {
    for (const id of ['restart', 'shutdown', 'signout', 'recyclebin']) expect(getSystemCommand(id)!.confirm).toBe(true);
    expect(getSystemCommand('lock')!.confirm).toBe(false);
    for (const c of SYSTEM_COMMANDS) if (c.action.type === 'system') expect(c.exec).toBeDefined();
  });
  it('validasi AppID UWP', () => {
    expect(SAFE_UWP_ID.test('Microsoft.WindowsCalculator_8wekyb3d8bbwe!App')).toBe(true);
    expect(SAFE_UWP_ID.test('x"; calc; "')).toBe(false);
    expect(SAFE_UWP_ID.test('a|b')).toBe(false);
  });
});
