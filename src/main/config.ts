import fs from 'node:fs';
import path from 'node:path';

export interface RootConfig { path: string; depth: number }

export interface Config {
  hotkey: string;
  fallbackHotkey: string;
  searchEngine: string; // {q} diganti dengan kueri ter-encode
  roots: RootConfig[];
  exclude: string[]; // nama folder/file (case-insensitive) yang dilewati
  skipHidden: boolean;
  maxIndexEntries: number;
  launchAtLogin: boolean;
}

export function defaultConfig(home: string): Config {
  const j = (...p: string[]) => path.join(home, ...p);
  return {
    hotkey: 'Alt+Space',
    fallbackHotkey: 'Control+Space',
    searchEngine: 'https://www.google.com/search?q={q}',
    roots: [
      { path: j('Desktop'), depth: 8 },
      { path: j('Documents'), depth: 8 },
      { path: j('Downloads'), depth: 8 },
      { path: j('Pictures'), depth: 6 },
      { path: j('Music'), depth: 6 },
      { path: j('Videos'), depth: 6 },
      { path: home, depth: 2 },
    ],
    exclude: [
      'node_modules', '.git', 'AppData', '$Recycle.Bin', 'System Volume Information',
      '__pycache__', '.venv', 'venv', '.cache', '.gradle', '.m2', '.npm', 'target', 'dist-newstyle',
      'Application Data', 'Local Settings', 'NTUSER.DAT',
    ],
    skipHidden: true,
    maxIndexEntries: 1_000_000,
    launchAtLogin: false,
  };
}

function isStr(x: unknown): x is string { return typeof x === 'string' && x.length > 0; }

/** Gabungkan config pengguna ke default; nilai yang salah tipe diabaikan. */
export function mergeConfig(base: Config, user: unknown): Config {
  if (!user || typeof user !== 'object') return base;
  const u = user as Record<string, unknown>;
  const out: Config = { ...base };
  if (isStr(u.hotkey)) out.hotkey = u.hotkey;
  if (isStr(u.fallbackHotkey)) out.fallbackHotkey = u.fallbackHotkey;
  if (isStr(u.searchEngine) && u.searchEngine.includes('{q}') && /^https?:\/\//i.test(u.searchEngine)) {
    out.searchEngine = u.searchEngine;
  }
  if (Array.isArray(u.roots)) {
    const roots = u.roots.flatMap((r): RootConfig[] => {
      if (typeof r === 'string') return [{ path: r, depth: 8 }];
      if (r && typeof r === 'object' && isStr((r as RootConfig).path)) {
        const d = Number((r as RootConfig).depth);
        return [{ path: (r as RootConfig).path, depth: Number.isFinite(d) && d > 0 ? Math.floor(d) : 8 }];
      }
      return [];
    });
    if (roots.length) out.roots = roots;
  }
  if (Array.isArray(u.exclude)) out.exclude = u.exclude.filter(isStr);
  if (typeof u.skipHidden === 'boolean') out.skipHidden = u.skipHidden;
  if (typeof u.maxIndexEntries === 'number' && u.maxIndexEntries > 0) out.maxIndexEntries = Math.floor(u.maxIndexEntries);
  if (typeof u.launchAtLogin === 'boolean') out.launchAtLogin = u.launchAtLogin;
  return out;
}

export function loadConfig(file: string, home: string): Config {
  const base = defaultConfig(home);
  try {
    return mergeConfig(base, JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') {
      try {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, JSON.stringify(base, null, 2));
      } catch { /* tidak fatal */ }
    }
    return base;
  }
}

export function saveConfig(file: string, cfg: Config): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(cfg, null, 2));
}
