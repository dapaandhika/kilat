import { describe, expect, it } from 'vitest';
import { canInspect, inspectItem, revealPath, type InspectDeps } from '../src/main/inspect';
import { detailsFor, menuFor } from '../src/renderer/inspect';
import type { Item } from '../src/main/types';

const file = (p: string, isDir = false): Item => ({ id: `file:${p}`, category: 'file', title: p.split('\\').pop()!, action: { type: 'openPath', path: p }, path: p, isDir, score: 1 });
const app = (value: string, kind: 'path' | 'uwp' = 'path'): Item => ({ id: `app:${kind}:${value}`, category: 'app', title: 'Google Chrome', action: { type: 'launchApp', kind, value }, path: kind === 'path' ? value : undefined, score: 1 });

function deps(over: Partial<InspectDeps> = {}): InspectDeps {
  return {
    stat: async () => ({ size: 1_887_437, mtimeMs: 1, birthtimeMs: 0, isDirectory: () => false }),
    countDir: async () => 12,
    shortcutTarget: () => 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    driveKind: async () => 'Fixed',
    version: async () => ({ version: '131.0.6778.86', company: 'Google LLC' }),
    findUninstaller: async () => ({ name: 'Google Chrome', key: 'HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Google Chrome' }),
    ...over,
  };
}

describe('inspeksi cepat', () => {
  it('hanya untuk Aplikasi dan File', () => {
    expect(canInspect(file('C:\\a.txt'))).toBe(true);
    expect(canInspect(app('C:\\x.lnk'))).toBe(true);
    expect(canInspect({ id: 'c', category: 'clip', title: 'x', action: { type: 'copy', text: 'x' }, score: 1 })).toBe(false);
  });

  it('file di drive tetap: Recycle Bin + Explorer tersedia', async () => {
    const r = (await inspectItem(file('C:\\Users\\nama\\Laporan.xlsx'), deps()))!;
    expect(r.info).toMatchObject({ kind: 'file', size: 1_887_437, trash: 'ok', canProps: true });
    expect(menuFor(r.info).map(e => e.op)).toEqual(['reveal', 'properties', 'trash', 'explorer-delete']);
    expect(detailsFor(r.info).find(d => d[0] === 'Ukuran')?.[1]).toBe('1,8 MB');
  });

  it('drive jaringan/USB: Recycle Bin dinonaktifkan dengan alasan, Explorer tetap ada', async () => {
    const r = (await inspectItem(file('\\\\nas\\data\\a.txt'), deps({ driveKind: async () => 'Network' })))!;
    expect(r.info.trash).toBe('no-recycle');
    const trash = menuFor(r.info).find(e => e.op === 'trash')!;
    expect(trash.disabled).toMatch(/tidak punya Recycle Bin/);
    expect(menuFor(r.info).some(e => e.op === 'explorer-delete')).toBe(true);
  });

  it('helper belum siap: jenis drive tidak diketahui → tidak ada pemindahan ke Recycle Bin', async () => {
    const r = (await inspectItem(file('C:\\a.txt'), deps({ driveKind: async () => null })))!;
    expect(menuFor(r.info).find(e => e.op === 'trash')!.disabled).toBeTruthy();
  });

  it('folder: jumlah isi; file yang sudah hilang tidak bisa dihapus', async () => {
    const dir = (await inspectItem(file('C:\\Kuliah', true), deps({ stat: async () => ({ size: 0, mtimeMs: 1, birthtimeMs: 1, isDirectory: () => true }) })))!;
    expect(dir.info).toMatchObject({ kind: 'folder', items: 12 });
    const gone = (await inspectItem(file('C:\\hilang.txt'), deps({ stat: async () => null })))!;
    expect(gone.info.trash).toBe('missing');
    expect(menuFor(gone.info).map(e => e.op)).toEqual(['reveal', 'trash']);
  });

  it('aplikasi: target shortcut, versi, uninstaller resmi; kunci registry tidak dikirim ke renderer', async () => {
    const r = (await inspectItem(app('C:\\ProgramData\\Microsoft\\Windows\\Start Menu\\Programs\\Google Chrome.lnk'), deps()))!;
    expect(r.info).toMatchObject({ kind: 'app', version: '131.0.6778.86', company: 'Google LLC', uninstall: { via: 'uninstaller', name: 'Google Chrome' } });
    expect(JSON.stringify(r.info)).not.toContain('HKEY');
    expect(r.uninstallKey).toContain('Uninstall\\Google Chrome');
    expect(revealPath(r.info)).toBe('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
    expect(menuFor(r.info).map(e => e.op)).toEqual(['reveal', 'properties', 'uninstall']);
  });

  it('aplikasi Store / tanpa uninstaller: lewat Pengaturan Windows', async () => {
    const uwp = (await inspectItem(app('Microsoft.WindowsCalculator_8wekyb3d8bbwe!App', 'uwp'), deps()))!;
    expect(uwp.info).toMatchObject({ kind: 'store-app', uninstall: { via: 'settings' } });
    expect(menuFor(uwp.info).map(e => e.op)).toEqual(['uninstall']);
    const none = (await inspectItem(app('C:\\x\\Tool.lnk'), deps({ findUninstaller: async () => null })))!;
    expect(none.info.uninstall).toEqual({ via: 'settings' });
    expect(none.uninstallKey).toBeNull();
  });
});
