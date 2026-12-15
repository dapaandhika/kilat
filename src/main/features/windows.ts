import path from 'node:path';
import type { Item } from '../types';
import type { ProcInfo, WinInfo } from '../win/helper';
import { scoreQuery, splitTerms } from '../match';

function appName(exe: string): string {
  const base = path.win32.basename(exe).replace(/\.exe$/i, '');
  return base ? base.charAt(0).toUpperCase() + base.slice(1) : '';
}

/** Jendela terbuka yang cocok dengan kueri (judul atau nama aplikasinya). */
export function windowItems(list: WinInfo[], query: string, limit: number): Item[] {
  const terms = splitTerms(query);
  const out: Item[] = [];
  list.forEach((w, i) => {
    const name = appName(w.exe);
    let score = 0.5 - i * 0.001; // urutan Z: jendela yang terakhir aktif lebih dulu
    if (terms.length) {
      const hay = `${w.title} ${name}`;
      const s = scoreQuery(terms, hay.toLowerCase(), hay);
      if (s < 0) return;
      score = s - i * 0.001;
    }
    out.push({
      id: `win:${w.hwnd}`, category: 'window', title: w.title,
      subtitle: `${name || 'Jendela'}${w.minimized ? ' · diminimalkan' : ''}`,
      action: { type: 'focusWindow', hwnd: w.hwnd }, iconFile: w.exe || undefined, score,
    });
  });
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}

/** Proses yang tidak boleh ditutup paksa lewat Kilat: menutupnya bisa membuat Windows crash atau log out. */
const PROTECTED = new Set([
  'system', 'idle', 'registry', 'smss', 'csrss', 'wininit', 'winlogon', 'services', 'lsass', 'lsaiso', 'svchost',
  'dwm', 'fontdrvhost', 'sihost', 'ctfmon', 'memory compression', 'secure system', 'spoolsv', 'audiodg',
  'wudfhost', 'conhost', 'explorer', 'taskhostw', 'runtimebroker', 'searchhost', 'startmenuexperiencehost',
  'shellexperiencehost', 'textinputhost', 'msmpeng', 'nissrv', 'securityhealthservice', 'smartscreen',
  'kilat', 'system idle process', 'lsm', 'dllhost', 'wmiprvse', 'logonui', 'userinit',
]);

export const SAFE_IMAGE = /^[\w][\w .()+-]{0,99}$/;

export function isKillable(name: string): boolean {
  return SAFE_IMAGE.test(name) && !PROTECTED.has(name.toLowerCase());
}

export function formatBytes(n: number): string {
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toLocaleString('id-ID', { maximumFractionDigits: 1 })} GB`;
  return `${Math.round(n / 1024 ** 2).toLocaleString('id-ID')} MB`;
}

/** "kill nama": proses dikelompokkan per nama exe, terbesar dulu bila kueri kosong. */
export function processItems(procs: ProcInfo[], query: string, limit: number): Item[] {
  const groups = new Map<string, { name: string; count: number; mem: number; exe: string }>();
  for (const p of procs) {
    if (!isKillable(p.name)) continue;
    const key = p.name.toLowerCase();
    const g = groups.get(key) ?? { name: p.name, count: 0, mem: 0, exe: '' };
    g.count++;
    g.mem += p.mem;
    if (!g.exe && p.exe) g.exe = p.exe;
    groups.set(key, g);
  }
  const terms = splitTerms(query);
  const out: Item[] = [];
  for (const g of groups.values()) {
    const label = appName(g.exe) || g.name;
    let score = g.mem / 1e12; // tanpa kueri: urut memori
    if (terms.length) {
      const hay = `${g.name} ${label}`;
      const s = scoreQuery(terms, hay.toLowerCase(), hay);
      if (s < 0) continue;
      score = s + g.mem / 1e13;
    }
    out.push({
      id: `proc:${g.name.toLowerCase()}`, category: 'process', title: `Tutup paksa ${label}`,
      subtitle: `${g.name}.exe · ${g.count} proses · ${formatBytes(g.mem)}`,
      action: { type: 'kill', image: g.name }, confirm: true, iconFile: g.exe || undefined, score,
    });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}
