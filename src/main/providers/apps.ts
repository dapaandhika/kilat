import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { scoreQuery, splitTerms, TopK } from '../match';
import type { AppEntry, Item } from '../types';

const SKIP = /uninstall|hapus instalasi|readme|release notes|\bhelp\b|documentation|website|situs web/i;
export const SAFE_UWP_ID = /^[\w.\-!{}\\: ]+$/;

export class AppIndex {
  private apps: AppEntry[] = [];
  setApps(apps: AppEntry[]): void { this.apps = apps; }
  get size(): number { return this.apps.length; }

  search(query: string, limit: number): Item[] {
    const terms = splitTerms(query);
    if (!terms.length) return [];
    const top = new TopK<AppEntry>(limit);
    for (const a of this.apps) {
      // Cocokkan nama lengkap dan juga tanpa awalan vendor ("Google Chrome" → "chrome").
      const s = scoreQuery(terms, a.name.toLowerCase(), a.name);
      if (s >= 0) top.push(s, a);
    }
    return top.items.map(({ score, value: a }) => ({
      id: `app:${a.kind}:${a.value}`,
      category: 'app' as const,
      title: a.name,
      subtitle: a.kind === 'uwp' ? 'Aplikasi Microsoft Store' : 'Aplikasi',
      action: { type: 'launchApp' as const, kind: a.kind, value: a.value },
      path: a.kind === 'path' ? a.value : undefined,
      score,
    }));
  }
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

/** Aplikasi UWP / Store lewat PowerShell Get-StartApps (hanya AppID berformat PackageFamily!App). */
export function scanUwp(): Promise<AppEntry[]> {
  return new Promise(resolve => {
    execFile('powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', 'Get-StartApps | ConvertTo-Json -Compress'],
      { windowsHide: true, timeout: 20_000, maxBuffer: 8 * 1024 * 1024 },
      (err, stdout) => {
        if (err) return resolve([]);
        try {
          const raw = JSON.parse(stdout) as unknown;
          const arr = Array.isArray(raw) ? raw : [raw];
          resolve(arr.flatMap((a): AppEntry[] => {
            const o = a as { Name?: unknown; AppID?: unknown };
            if (typeof o?.Name !== 'string' || typeof o.AppID !== 'string') return [];
            if (!o.AppID.includes('!') || !SAFE_UWP_ID.test(o.AppID) || SKIP.test(o.Name)) return [];
            return [{ name: o.Name, kind: 'uwp', value: o.AppID }];
          }));
        } catch { resolve([]); }
      });
  });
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
