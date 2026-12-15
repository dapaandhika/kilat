import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { defaultConfig, loadConfig, mergeConfig } from '../src/main/config';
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
    expect(base.glass).toEqual({ liquid: 70, transparency: 60 });
    const ok = mergeConfig(base, { style: 'glass', categoryOrder: ['file', 'app', 'command', 'clip', 'window'], glass: { liquid: 120, transparency: 33.4 } });
    expect(ok.style).toBe('glass');
    expect(ok.categoryOrder).toEqual(['file', 'app', 'command', 'clip', 'window']);
    expect(ok.glass).toEqual({ liquid: 100, transparency: 33 });
    for (const bad of [['app', 'app', 'file', 'clip', 'window'], ['app', 'file'], ['app', 'file', 'window', 'clip', 'all'], 'app']) {
      expect(mergeConfig(base, { categoryOrder: bad }).categoryOrder).toEqual(base.categoryOrder);
    }
    const junk = mergeConfig(base, { style: 'jelly', glass: { liquid: 'x', transparency: NaN } });
    expect(junk.style).toBe('klasik');
    expect(junk.glass).toEqual(base.glass);
    // salinan, bukan referensi bersama
    ok.categoryOrder.reverse(); expect(base.categoryOrder[0]).toBe('app');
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
