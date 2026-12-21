/**
 * Inspeksi cepat (Shift+Enter) untuk hasil kategori Aplikasi dan File: info, lokasi, Properti Windows,
 * pindahkan ke Recycle Bin, hapus lewat File Explorer, dan copot aplikasi.
 *
 * Aturan keamanan:
 * - Kilat tidak pernah menghapus permanen. File hanya dipindah ke Recycle Bin, dan hanya di drive tetap
 *   (Fixed) yang pasti punya Recycle Bin; drive jaringan/USB diarahkan ke File Explorer.
 * - Mencopot aplikasi = menjalankan uninstaller resmi aplikasi itu (dari registry "Aplikasi & fitur"),
 *   atau membuka Pengaturan Windows → Aplikasi. Kilat tidak menghapus folder aplikasi sendiri.
 * - Renderer hanya mengirim id hasil pencarian dan nama operasi; path & kunci registry tetap di proses utama.
 */
import path from 'node:path';
import type { Item } from './types';

export type TrashState = 'ok' | 'no-recycle' | 'missing' | 'unknown';

export interface InspectInfo {
  kind: 'file' | 'folder' | 'app' | 'store-app';
  title: string;
  /** Path item (file/folder, atau shortcut aplikasi). */
  path?: string;
  /** Untuk aplikasi: exe tujuan shortcut. */
  target?: string;
  size?: number;
  mtime?: number;
  ctime?: number;
  /** Jumlah isi folder (dibatasi). */
  items?: number;
  version?: string;
  company?: string;
  /** Hanya untuk file/folder. */
  trash?: TrashState;
  /** Hanya untuk aplikasi. */
  uninstall?: { via: 'uninstaller' | 'settings'; name?: string };
  canProps: boolean;
}

export type InspectOp = 'reveal' | 'properties' | 'trash' | 'explorer-delete' | 'uninstall' | 'undo';
export const INSPECT_OPS: InspectOp[] = ['reveal', 'properties', 'trash', 'explorer-delete', 'uninstall', 'undo'];

export interface InspectDeps {
  stat(p: string): Promise<{ size: number; mtimeMs: number; birthtimeMs: number; isDirectory(): boolean } | null>;
  /** Jumlah isi folder, paling banyak `max` (lebih dari itu dilaporkan `max`). */
  countDir(p: string, max: number): Promise<number>;
  /** Target shortcut .lnk, atau null. */
  shortcutTarget(p: string): string | null;
  /** Jenis drive: 'Fixed', 'Removable', 'Network', ... atau null bila tidak diketahui. */
  driveKind(p: string): Promise<string | null>;
  version(p: string): Promise<{ product?: string; company?: string; version?: string } | null>;
  /** Entri uninstall registry untuk exe/nama, atau null. */
  findUninstaller(exe: string, name: string): Promise<{ name: string; key: string } | null>;
}

export const MAX_DIR_COUNT = 10_000;

/** Bisa diinspeksi: aplikasi dan file/folder yang punya path atau AppID. */
export function canInspect(it: Item): boolean {
  return (it.category === 'file' && !!it.path) || (it.category === 'app' && it.action.type === 'launchApp');
}

export async function inspectItem(it: Item, d: InspectDeps): Promise<{ info: InspectInfo; uninstallKey: string | null } | null> {
  if (!canInspect(it)) return null;
  if (it.category === 'file') {
    const p = it.path!;
    const st = await d.stat(p);
    if (!st) return { info: { kind: it.isDir ? 'folder' : 'file', title: it.title, path: p, trash: 'missing', canProps: false }, uninstallKey: null };
    const dir = st.isDirectory();
    const drive = await d.driveKind(p);
    const info: InspectInfo = {
      kind: dir ? 'folder' : 'file', title: it.title, path: p,
      size: dir ? undefined : st.size, mtime: st.mtimeMs, ctime: st.birthtimeMs,
      trash: drive === null ? 'unknown' : drive === 'Fixed' ? 'ok' : 'no-recycle',
      canProps: true,
    };
    if (dir) info.items = await d.countDir(p, MAX_DIR_COUNT);
    if (!dir && /\.exe$/i.test(p)) Object.assign(info, pickVersion(await d.version(p)));
    return { info, uninstallKey: null };
  }
  const a = it.action;
  if (a.type !== 'launchApp') return null;
  if (a.kind === 'uwp') {
    return { info: { kind: 'store-app', title: it.title, uninstall: { via: 'settings' }, canProps: false }, uninstallKey: null };
  }
  const lnk = a.value;
  const target = /\.lnk$/i.test(lnk) ? d.shortcutTarget(lnk) : lnk;
  const exe = target && /\.exe$/i.test(target) ? target : null;
  const st = await d.stat(lnk);
  const found = await d.findUninstaller(exe ?? '', it.title);
  const info: InspectInfo = {
    kind: 'app', title: it.title, path: lnk, target: target ?? undefined,
    mtime: st?.mtimeMs, canProps: !!st,
    uninstall: found ? { via: 'uninstaller', name: found.name } : { via: 'settings' },
    ...pickVersion(exe ? await d.version(exe) : null),
  };
  return { info, uninstallKey: found?.key ?? null };
}

function pickVersion(v: { product?: string; company?: string; version?: string } | null): Partial<InspectInfo> {
  if (!v) return {};
  const out: Partial<InspectInfo> = {};
  if (v.version?.trim()) out.version = v.version.trim();
  if (v.company?.trim()) out.company = v.company.trim();
  return out;
}

/** Lokasi yang dibuka "Buka lokasi": exe tujuan aplikasi bila ada, selain itu item itu sendiri. */
export function revealPath(info: InspectInfo): string | null {
  if (info.kind === 'app') return info.target && (path.win32.isAbsolute(info.target) || path.isAbsolute(info.target)) ? info.target : info.path ?? null;
  return info.path ?? null;
}
