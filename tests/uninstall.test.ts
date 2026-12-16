import { describe, expect, it } from 'vitest';
import { detectInstall, isSafeToRemoveDir, parseManifest, powershellArgs } from '../src/main/uninstall';

const env = {};
const exe = 'C:\\Users\\nama\\Apps\\Kilat\\Kilat.exe';

describe('detectInstall', () => {
  it('mengenali mode pengembangan', () => {
    expect(detectInstall({ execPath: exe, env, isPackaged: false, exists: () => true })).toEqual({ kind: 'dev' });
  });
  it('mengenali installer NSIS dari uninstaller di sebelah exe', () => {
    const r = detectInstall({ execPath: exe, env, isPackaged: true, exists: p => p.endsWith('Uninstall Kilat.exe') });
    expect(r).toEqual({ kind: 'nsis', uninstaller: 'C:\\Users\\nama\\Apps\\Kilat\\Uninstall Kilat.exe' });
  });
  it('mengenali exe portable', () => {
    const r = detectInstall({ execPath: exe, env: { PORTABLE_EXECUTABLE_FILE: 'D:\\Kilat-portable.exe' }, isPackaged: true, exists: () => false });
    expect(r).toEqual({ kind: 'portable', file: 'D:\\Kilat-portable.exe' });
  });
  it('selain itu: folder ZIP dengan manifest', () => {
    const r = detectInstall({ execPath: exe, env, isPackaged: true, exists: () => false });
    expect(r).toEqual({ kind: 'folder', dir: 'C:\\Users\\nama\\Apps\\Kilat', manifest: 'C:\\Users\\nama\\Apps\\Kilat\\resources\\kilat-files.txt' });
  });
});

describe('parseManifest', () => {
  it('membaca path relatif dan mengabaikan baris kosong', () => {
    expect(parseManifest('Kilat.exe\r\nresources\\app.asar\r\n\r\nlocales/id.pak\n')).toEqual(['Kilat.exe', 'resources/app.asar', 'locales/id.pak']);
  });
  it('menolak path absolut, huruf drive, dan ..', () => {
    expect(parseManifest('Kilat.exe\nC:\\Windows\\x.dll')).toBeNull();
    expect(parseManifest('\\Windows\\x.dll')).toBeNull();
    expect(parseManifest('/etc/passwd')).toBeNull();
    expect(parseManifest('resources\\..\\..\\Documents\\a.txt')).toBeNull();
    expect(parseManifest('./Kilat.exe')).toBeNull();
  });
  it('manifest kosong dianggap tidak ada', () => {
    expect(parseManifest('\r\n  \n')).toBeNull();
  });
});

describe('isSafeToRemoveDir', () => {
  const o = { home: 'C:\\Users\\nama', programFiles: ['C:\\Program Files', 'C:\\Program Files (x86)'] };
  it('folder aplikasi biasa aman', () => {
    expect(isSafeToRemoveDir('C:\\Users\\nama\\Apps\\Kilat', o)).toBe(true);
    expect(isSafeToRemoveDir('C:\\Users\\nama\\Downloads\\Kilat-0.3.1-win-x64', o)).toBe(true);
    expect(isSafeToRemoveDir('D:\\Tools\\Kilat', o)).toBe(true);
  });
  it('menolak root drive, profil pengguna dan induknya, folder khusus, Program Files', () => {
    for (const d of ['C:\\', 'D:\\', 'C:\\Users', 'C:\\Users\\nama', 'c:\\users\\NAMA\\', 'C:\\Users\\nama\\Downloads',
      'C:\\Users\\nama\\Desktop', 'C:\\Users\\nama\\Documents', 'C:\\Users\\nama\\AppData', 'C:\\Program Files', 'C:\\Program Files (x86)']) {
      expect(isSafeToRemoveDir(d, o), d).toBe(false);
    }
  });
});

describe('powershellArgs', () => {
  const base = { script: 'C:\\T\\u.ps1', parentPid: 42, dataDir: 'C:\\D', startMenuDir: 'C:\\S', deleteData: false };
  it('folder: AppDir + Manifest + flag hapus folder', () => {
    const a = powershellArgs({ ...base, install: { kind: 'folder', dir: 'C:\\A', manifest: 'C:\\A\\resources\\kilat-files.txt' }, removeAppDir: true, deleteData: true });
    expect(a.slice(0, 7)).toEqual(['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File']);
    expect(a).toContain('-RemoveAppDir');
    expect(a).not.toContain('-RemoveParentDir');
    expect(a).toContain('-DeleteData');
    expect(a[a.indexOf('-AppDir') + 1]).toBe('C:\\A');
    expect(a[a.indexOf('-ParentPid') + 1]).toBe('42');
  });
  it('nsis dan portable meneruskan path masing-masing, tanpa hapus data bila tidak diminta', () => {
    const n = powershellArgs({ ...base, install: { kind: 'nsis', uninstaller: 'C:\\A\\Uninstall Kilat.exe' } });
    expect(n[n.indexOf('-Uninstaller') + 1]).toBe('C:\\A\\Uninstall Kilat.exe');
    expect(n).not.toContain('-DeleteData');
    const p = powershellArgs({ ...base, install: { kind: 'portable', file: 'C:\\K.exe' } });
    expect(p[p.indexOf('-PortableFile') + 1]).toBe('C:\\K.exe');
    expect(p).not.toContain('-AppDir');
  });
});
