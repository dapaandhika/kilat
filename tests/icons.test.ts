import { describe, expect, it } from 'vitest';
import { expandEnv, pickIconSource } from '../src/main/icons';
import { parseUwpJson } from '../src/main/providers/apps';

const env = { SystemRoot: 'C:\\Windows', ProgramFiles: 'C:\\Program Files' };
const has = (...ps: string[]) => (p: string) => ps.includes(p);

describe('pickIconSource', () => {
  const lnk = 'C:\\SM\\App.lnk';
  it('memakai target .exe sehingga logo aplikasi tampil, bukan panah shortcut', () => {
    expect(pickIconSource(lnk, { target: 'C:\\Program Files\\App\\app.exe' }, has('C:\\Program Files\\App\\app.exe'), env))
      .toBe('C:\\Program Files\\App\\app.exe');
  });
  it('mengutamakan ikon .ico pilihan shortcut (mis. shortcut Office ter-"advertise")', () => {
    const ico = 'C:\\Windows\\Installer\\{90160000}\\onenoteicon.exe';
    expect(pickIconSource(lnk, { target: 'C:\\Windows\\Installer\\x.msi', icon: '%SystemRoot%\\Installer\\{90160000}\\onenoteicon.exe', iconIndex: 0 }, has(ico), env)).toBe(ico);
    const ico2 = 'C:\\Icons\\a.ico';
    expect(pickIconSource(lnk, { target: 'C:\\x.exe', icon: ico2, iconIndex: 3 }, has(ico2, 'C:\\x.exe'), env)).toBe(ico2);
  });
  it('ikon .dll berindeks kalah dari target .exe', () => {
    expect(pickIconSource(lnk, { target: 'C:\\x.exe', icon: 'C:\\Windows\\shell32.dll', iconIndex: 12 }, has('C:\\x.exe', 'C:\\Windows\\shell32.dll'), env)).toBe('C:\\x.exe');
  });
  it('kembali ke .lnk bila target/ikon tidak ada atau shortcut tak terbaca', () => {
    expect(pickIconSource(lnk, { target: 'C:\\hilang.exe' }, has(), env)).toBe(lnk);
    expect(pickIconSource(lnk, null, has(), env)).toBe(lnk);
  });
  it('expandEnv tidak peka huruf besar/kecil', () => {
    expect(expandEnv('%systemroot%\\a', env)).toBe('C:\\Windows\\a');
    expect(expandEnv('%TIDAKADA%\\a', env)).toBe('%TIDAKADA%\\a');
  });
});

describe('parseUwpJson', () => {
  it('mengambil nama, AppID aman, dan logo PNG', () => {
    const out = parseUwpJson(JSON.stringify([
      { Name: 'Kalkulator', AppID: 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App', Logo: 'C:\\P\\Calc\\Assets\\x.targetsize-48.png' },
      { Name: 'Notepad++', AppID: 'C:\\npp\\notepad++.exe', Logo: null },
      { Name: 'Jahat', AppID: 'a!b"; calc', Logo: null },
      { Name: 'Tanpa logo', AppID: 'X.Y_1!App', Logo: null },
    ]));
    expect(out).toEqual([
      { name: 'Kalkulator', kind: 'uwp', value: 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App', icon: 'C:\\P\\Calc\\Assets\\x.targetsize-48.png' },
      { name: 'Tanpa logo', kind: 'uwp', value: 'X.Y_1!App', icon: undefined },
    ]);
    expect(parseUwpJson(JSON.stringify({ Name: 'Satu', AppID: 'A.B_1!App', Logo: 'C:\\l.png' }))).toHaveLength(1);
    expect(parseUwpJson('bukan json')).toEqual([]);
  });
});
