import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_SHORTCUTS, isValidShortcut, type WebShortcut } from './providers/web';
import type { Filter } from './types';
import { DEFAULT_MOTION, normalizeMotion, type MotionPrefs } from './motion';

export interface RootConfig { path: string; depth: number }

export type Theme = 'system' | 'light' | 'dark';

/** Gaya tampilan peluncur. */
export type Style = 'klasik' | 'glass' | 'aurora' | 'terminal' | 'sketsa';
export const STYLES: Style[] = ['klasik', 'glass', 'aurora', 'terminal', 'sketsa'];
export const STYLE_LABELS: Record<Style, string> = {
  klasik: 'Klasik', glass: 'Liquid Glass', aurora: 'Aurora Kilat', terminal: 'Terminal Retro', sketsa: 'Kertas Sketsa',
};

/** Kategori yang bisa dipilih dengan Tab+1..5 (urutan = angka). */
export type Category5 = Exclude<Filter, 'all'>;
export const DEFAULT_ORDER: Category5[] = ['app', 'file', 'window', 'clip', 'command'];

/**
 * Liquid Glass. transparency: bening kaca 0–100. effect: memburamkan layar di belakang Kilat (mati = kaca
 * pekat tanpa mengambil gambar layar, paling ringan). intensity: kekuatan blur & pembiasan tepi 0–100.
 * (Kekenyalan pindah ke `motion.liquid` sejak 0.3.1.)
 */
export interface GlassTuning { transparency: number; effect: boolean; intensity: number }
export const DEFAULT_GLASS: GlassTuning = { transparency: 60, effect: true, intensity: 60 };
/** Kekenyalan bawaan 0.3.0; config lama dengan nilai ini dipindah ke bawaan baru (0 = seperti video). */
const OLD_DEFAULT_LIQUID = 70;

/** Urutan kategori valid bila berisi kelima kategori tepat sekali; selain itu kembali ke bawaan. */
export function validOrder(x: unknown): Category5[] | null {
  if (!Array.isArray(x) || x.length !== DEFAULT_ORDER.length) return null;
  const set = new Set(x);
  return set.size === DEFAULT_ORDER.length && DEFAULT_ORDER.every(c => set.has(c)) ? (x as Category5[]).slice() : null;
}

/** Ukuran & posisi peluncur (bisa diseret dan diubah ukurannya). */
export interface WindowPrefs {
  /** Lebar kartu (px DIP). */
  cardWidth: number;
  /** Jumlah baris hasil maksimal yang terlihat. */
  rows: number;
  /** Pojok kiri atas kartu di layar (DIP), dari seretan terakhir; dipakai hanya bila anchor = 'custom'. */
  x: number | null;
  y: number | null;
  /** Letak kartu: bawaan (sedikit di atas tengah), atas, tengah layar, atau posisi seretan pengguna. */
  anchor: WindowAnchor;
}
export type WindowAnchor = 'default' | 'top' | 'middle' | 'custom';
export const WINDOW_ANCHORS: readonly WindowAnchor[] = ['default', 'top', 'middle', 'custom'];
export const WINDOW_LIMITS = { cardWidth: [560, 1200], rows: [4, 14] } as const;
export const DEFAULT_WINDOW: Readonly<WindowPrefs> = Object.freeze({ cardWidth: 680, rows: 9, x: null, y: null, anchor: 'default' as WindowAnchor });

/** Nilai rusak/di luar rentang jatuh ke bawaan atau dibatasi; posisi harus berpasangan. */
export function normalizeWindow(raw: unknown): WindowPrefs {
  const u = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: WindowPrefs = { ...DEFAULT_WINDOW };
  for (const k of ['cardWidth', 'rows'] as const) {
    const v = u[k];
    if (typeof v === 'number' && Number.isFinite(v)) {
      const [lo, hi] = WINDOW_LIMITS[k];
      out[k] = Math.round(Math.max(lo, Math.min(hi, v)));
    }
  }
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 100_000;
  if (ok(u.x) && ok(u.y)) { out.x = Math.round(u.x); out.y = Math.round(u.y); }
  // Konfigurasi lama tanpa anchor: posisi tersimpan berarti pengguna pernah menyeret.
  if (typeof u.anchor === 'string' && (WINDOW_ANCHORS as readonly string[]).includes(u.anchor)) out.anchor = u.anchor as WindowAnchor;
  else if (out.x !== null) out.anchor = 'custom';
  if (out.anchor === 'custom' && out.x === null) out.anchor = 'default';
  return out;
}

export interface Features {
  clipboard: boolean;
  /** Simpan riwayat clipboard ke disk (default: hanya di memori). */
  clipboardPersist: boolean;
  windows: boolean;
  shortcuts: boolean;
  currency: boolean;
  emoji: boolean;
  kill: boolean;
  notes: boolean;
  timers: boolean;
  /** Dynalit: rak file sementara di tengah atas layar. */
  shelf: boolean;
}

export interface Config {
  hotkey: string;
  fallbackHotkey: string;
  searchEngine: string; // {q} diganti dengan kueri ter-encode
  roots: RootConfig[];
  exclude: string[]; // nama folder/file (case-insensitive) yang dilewati
  skipHidden: boolean;
  maxIndexEntries: number;
  launchAtLogin: boolean;
  theme: Theme;
  animations: boolean;
  /** Enter pada riwayat clipboard/emoji langsung menempel ke aplikasi sebelumnya (bukan hanya menyalin). */
  pasteOnEnter: boolean;
  baseCurrency: string;
  style: Style;
  categoryOrder: Category5[];
  glass: GlassTuning;
  /** Pengaturan → Animasi. */
  motion: MotionPrefs;
  /** Ukuran & posisi peluncur. */
  window: WindowPrefs;
  features: Features;
  webShortcuts: WebShortcut[];
}

export const DEFAULT_FEATURES: Features = {
  clipboard: true, clipboardPersist: false, windows: true, shortcuts: true, currency: true,
  emoji: true, kill: true, notes: true, timers: true, shelf: true,
};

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
    theme: 'system',
    animations: true,
    pasteOnEnter: true,
    baseCurrency: 'IDR',
    style: 'klasik',
    categoryOrder: DEFAULT_ORDER.slice(),
    glass: { ...DEFAULT_GLASS },
    motion: { ...DEFAULT_MOTION },
    window: { ...DEFAULT_WINDOW },
    features: { ...DEFAULT_FEATURES },
    webShortcuts: DEFAULT_SHORTCUTS.map(s => ({ ...s })),
  };
}

function isStr(x: unknown): x is string { return typeof x === 'string' && x.length > 0; }

/** Gabungkan config pengguna ke default; nilai yang salah tipe diabaikan. */
export function mergeConfig(base: Config, user: unknown): Config {
  if (!user || typeof user !== 'object') return base;
  const u = user as Record<string, unknown>;
  const out: Config = {
    ...base, features: { ...base.features }, webShortcuts: base.webShortcuts.map(s => ({ ...s })),
    categoryOrder: base.categoryOrder.slice(), glass: { ...base.glass }, motion: { ...base.motion }, window: { ...base.window },
  };
  if (isStr(u.hotkey) && u.hotkey.length <= 60) out.hotkey = u.hotkey;
  if (typeof u.fallbackHotkey === 'string' && u.fallbackHotkey.length <= 60) out.fallbackHotkey = u.fallbackHotkey; // '' = tanpa cadangan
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
    out.roots = roots.slice(0, 50); // daftar kosong boleh: pengguna sengaja menghapus semua folder
  }
  if (Array.isArray(u.exclude)) out.exclude = u.exclude.filter(isStr);
  if (typeof u.skipHidden === 'boolean') out.skipHidden = u.skipHidden;
  if (typeof u.maxIndexEntries === 'number' && u.maxIndexEntries > 0) out.maxIndexEntries = Math.floor(u.maxIndexEntries);
  if (typeof u.launchAtLogin === 'boolean') out.launchAtLogin = u.launchAtLogin;
  if (u.theme === 'system' || u.theme === 'light' || u.theme === 'dark') out.theme = u.theme;
  if (typeof u.animations === 'boolean') out.animations = u.animations;
  if (typeof u.pasteOnEnter === 'boolean') out.pasteOnEnter = u.pasteOnEnter;
  if (typeof u.baseCurrency === 'string' && /^[A-Z]{3}$/.test(u.baseCurrency)) out.baseCurrency = u.baseCurrency;
  if (STYLES.includes(u.style as Style)) out.style = u.style as Style;
  const order = validOrder(u.categoryOrder);
  if (order) out.categoryOrder = order;
  const g = u.glass && typeof u.glass === 'object' ? (u.glass as Record<string, unknown>) : {};
  if (typeof g.transparency === 'number' && Number.isFinite(g.transparency)) {
    out.glass.transparency = Math.round(Math.max(0, Math.min(100, g.transparency)));
  }
  if (typeof g.intensity === 'number' && Number.isFinite(g.intensity)) {
    out.glass.intensity = Math.round(Math.max(0, Math.min(100, g.intensity)));
  }
  if (typeof g.effect === 'boolean') out.glass.effect = g.effect;
  if (u.motion && typeof u.motion === 'object') out.motion = normalizeMotion(u.motion, base.motion);
  else if (typeof g.liquid === 'number' && Number.isFinite(g.liquid) && Math.round(g.liquid) !== OLD_DEFAULT_LIQUID) {
    // Config 0.3.0: kekenyalan yang sengaja diubah pengguna ikut pindah; nilai bawaan lama (70) jadi 0.
    out.motion = normalizeMotion({ liquid: g.liquid }, base.motion);
  }
  if (u.window && typeof u.window === 'object') out.window = normalizeWindow(u.window);
  if (u.features && typeof u.features === 'object') {
    const f = u.features as Record<string, unknown>;
    for (const k of Object.keys(out.features) as Array<keyof Features>) {
      if (typeof f[k] === 'boolean') out.features[k] = f[k] as boolean;
    }
  }
  if (Array.isArray(u.webShortcuts)) {
    const seen = new Set<string>();
    out.webShortcuts = u.webShortcuts.filter(isValidShortcut).filter(sc => {
      const k = sc.key.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    }).slice(0, 50).map(sc => ({ key: sc.key.toLowerCase(), name: sc.name.trim(), url: sc.url }));
  }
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
