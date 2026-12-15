import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { scoreQuery, splitTerms, TopK } from '../match';
import type { AppEntry, Item } from '../types';
import uwpScript from '../win/uwp-apps.ps1';

const SKIP = /uninstall|hapus instalasi|readme|release notes|\bhelp\b|documentation|website|situs web/i;
export const SAFE_UWP_ID = /^[\w.\-!{}\\: ]+$/;

export class AppIndex {
  private apps: AppEntry[] = [];
  setApps(apps: AppEntry[]): void { this.apps = apps; }
  get size(): number { return this.apps.length; }

  /** Semua aplikasi (untuk kategori Aplikasi saat kotak kosong): yang sering dipakai dulu, lalu A–Z. */
  list(limit: number, rank: (id: string) => number = () => 0): Item[] {
    return this.apps
      .map(a => ({ a, id: `app:${a.kind}:${a.value}` }))
      .map(x => ({ ...x, r: rank(x.id) }))
      .sort((x, y) => y.r - x.r || x.a.name.localeCompare(y.a.name, 'id', { sensitivity: 'base' }))
      .slice(0, limit)
      .map(({ a, id, r }) => toItem(a, id, 0.5 + r));
  }

  search(query: string, limit: number): Item[] {
    const terms = splitTerms(query);
    if (!terms.length) return [];
    const top = new TopK<AppEntry>(limit);
    for (const a of this.apps) {
      // Cocokkan nama lengkap dan juga tanpa awalan vendor ("Google Chrome" → "chrome").
      const s = scoreQuery(terms, a.name.toLowerCase(), a.name);
      if (s >= 0) top.push(s, a);
    }
    return top.items.map(({ score, value: a }) => toItem(a, `app:${a.kind}:${a.value}`, score));
  }
}

function toItem(a: AppEntry, id: string, score: number): Item {
  return {
    id,
    category: 'app',
    title: a.name,
    subtitle: a.kind === 'uwp' ? 'Aplikasi Microsoft Store' : 'Aplikasi',
    action: { type: 'launchApp', kind: a.kind, value: a.value },
    path: a.kind === 'path' ? a.value : undefined,
    iconPath: a.icon,
    score,
  };
}

function* walkLnk(dir: string, depth = 0): Generator<string> {
  if (depth > 5) return;
  let entries: fs.Dirent[];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) yield* walkLnk(full, depth + 1);
    else if (/\.(lnk|appref-ms|url)$/i.test(e.name)) yield full;
  }
}

/** Pintasan Start Menu (.lnk) dari folder semua-pengguna dan pengguna saat ini. */
export function scanStartMenu(dirs: string[]): AppEntry[] {
  const byName = new Map<string, AppEntry>();
  for (const dir of dirs) {
    for (const file of walkLnk(dir)) {
      const name = path.basename(file).replace(/\.(lnk|appref-ms|url)$/i, '');
      if (SKIP.test(name) || byName.has(name.toLowerCase())) continue;
      byName.set(name.toLowerCase(), { name, kind: 'path', value: file });
    }
  }
  return [...byName.values()];
}

/** Jalankan skrip PowerShell (Windows PowerShell 5.1) dan kembalikan stdout-nya. */
export function runPowerShell(script: string, timeout = 30_000): Promise<string | null> {
  return new Promise(resolve => {
    // -EncodedCommand: base64 UTF-16LE, bebas masalah tanda kutip.
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    execFile('powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { windowsHide: true, timeout, maxBuffer: 16 * 1024 * 1024, encoding: 'utf8' },
      (err, stdout) => resolve(err ? null : stdout.replace(/^\uFEFF/, '')));
  });
}

/** Ubah keluaran JSON skrip uwp-apps.ps1 menjadi AppEntry (hanya AppID PackageFamily!App yang aman). */
export function parseUwpJson(stdout: string): AppEntry[] {
  try {
    const raw = JSON.parse(stdout) as unknown;
    const arr = Array.isArray(raw) ? raw : [raw];
    return arr.flatMap((a): AppEntry[] => {
      const o = a as { Name?: unknown; AppID?: unknown; Logo?: unknown };
      if (typeof o?.Name !== 'string' || typeof o.AppID !== 'string') return [];
      if (!o.AppID.includes('!') || !SAFE_UWP_ID.test(o.AppID) || SKIP.test(o.Name)) return [];
      const icon = typeof o.Logo === 'string' && /\.png$/i.test(o.Logo) ? o.Logo : undefined;
      return [{ name: o.Name, kind: 'uwp', value: o.AppID, icon }];
    });
  } catch { return []; }
}

/** Aplikasi UWP / Store beserta logonya (lihat win/uwp-apps.ps1). */
export async function scanUwp(): Promise<AppEntry[]> {
  const out = await runPowerShell(uwpScript, 60_000);
  return out ? parseUwpJson(out) : [];
}

export function startMenuDirs(env: NodeJS.ProcessEnv): string[] {
  return [env.ProgramData, env.APPDATA]
    .filter((x): x is string => !!x)
    .map(base => path.join(base, 'Microsoft', 'Windows', 'Start Menu', 'Programs'));
}

export async function scanApps(env: NodeJS.ProcessEnv = process.env): Promise<AppEntry[]> {
  if (process.platform !== 'win32') return [];
  const [lnk, uwp] = await Promise.all([Promise.resolve(scanStartMenu(startMenuDirs(env))), scanUwp()]);
  const names = new Set(lnk.map(a => a.name.toLowerCase()));
  return [...lnk, ...uwp.filter(a => !names.has(a.name.toLowerCase()))];
}
