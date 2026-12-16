/**
 * Copot Kilat: menghapus aplikasi (dan bila dipilih, data pengguna) tanpa langkah manual.
 *
 * Exe yang sedang berjalan tidak bisa menghapus dirinya sendiri, jadi Kilat menulis skrip
 * PowerShell ke folder temp, menjalankannya terpisah, lalu keluar. Skrip menunggu Kilat
 * benar-benar tertutup sebelum menghapus apa pun (lihat win/uninstall.ps1).
 *
 * Untuk ZIP yang diekstrak, yang dihapus HANYA file yang tercantum di manifest
 * resources/kilat-files.txt (dibuat saat paket, scripts/after-pack.cjs). File lain milik
 * pengguna di folder yang sama tidak pernah tersentuh.
 */
import path from 'node:path';

export const UNINSTALLER_NAME = 'Uninstall Kilat.exe';
export const MANIFEST_NAME = 'kilat-files.txt';

export type InstallKind =
  | { kind: 'nsis'; uninstaller: string }
  | { kind: 'portable'; file: string }
  | { kind: 'folder'; dir: string; manifest: string }
  | { kind: 'dev' };

export interface DetectInput {
  execPath: string;
  env: Record<string, string | undefined>;
  isPackaged: boolean;
  exists(p: string): boolean;
  /** path modul; default win32 (Kilat hanya dipaketkan untuk Windows). */
  p?: typeof path.win32;
}

/** Kenali cara Kilat dipasang: installer NSIS, exe portable, folder ZIP, atau mode pengembangan. */
export function detectInstall({ execPath, env, isPackaged, exists, p = path.win32 }: DetectInput): InstallKind {
  if (!isPackaged) return { kind: 'dev' };
  const dir = p.dirname(execPath);
  const uninstaller = p.join(dir, UNINSTALLER_NAME);
  if (exists(uninstaller)) return { kind: 'nsis', uninstaller };
  const portable = env.PORTABLE_EXECUTABLE_FILE;
  if (portable) return { kind: 'portable', file: portable };
  return { kind: 'folder', dir, manifest: p.join(dir, 'resources', MANIFEST_NAME) };
}

/**
 * Baris manifest → path relatif yang aman. Baris kosong diabaikan; path absolut, berhuruf drive,
 * atau berisi ".." ditolak (null) supaya manifest rusak tidak bisa menghapus di luar folder app.
 */
export function parseManifest(text: string): string[] | null {
  const out: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (/^[\\/]/.test(line) || /^[a-zA-Z]:/.test(line)) return null;
    const parts = line.split(/[\\/]+/);
    if (parts.some(s => s === '..' || s === '.')) return null;
    out.push(parts.join('/'));
  }
  return out.length ? out : null;
}

export interface SafeDirOpts {
  home: string;
  programFiles?: string[];
  p?: typeof path.win32;
}

/**
 * Folder app boleh dikosongkan hanya bila bukan root drive, bukan profil pengguna (atau induknya),
 * bukan Desktop/Downloads/Documents/… itu sendiri, dan bukan Program Files.
 */
export function isSafeToRemoveDir(dir: string, { home, programFiles = [], p = path.win32 }: SafeDirOpts): boolean {
  const norm = (x: string) => p.resolve(x).replace(/[\\/]+$/, '').toLowerCase();
  const d = norm(dir);
  if (!d || d === norm(p.parse(p.resolve(dir)).root)) return false;
  const h = norm(home);
  if (d === h || h.startsWith(d + p.sep)) return false;
  const special = ['Desktop', 'Downloads', 'Documents', 'Pictures', 'Music', 'Videos', 'AppData', 'OneDrive'];
  if (special.some(s => d === norm(p.join(home, s)))) return false;
  if (programFiles.some(pf => pf && d === norm(pf))) return false;
  return true;
}

export interface UninstallArgs {
  script: string;
  parentPid: number;
  install: Exclude<InstallKind, { kind: 'dev' }>;
  dataDir: string;
  deleteData: boolean;
  startMenuDir: string;
  /** Folder app / induknya boleh dihapus bila kosong (hasil isSafeToRemoveDir). */
  removeAppDir?: boolean;
  removeParentDir?: boolean;
}

/** Argumen powershell.exe sebagai daftar terpisah (tidak pernah digabung jadi satu string perintah). */
export function powershellArgs(a: UninstallArgs): string[] {
  const args = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden',
    '-File', a.script, '-ParentPid', String(a.parentPid), '-Kind', a.install.kind,
    '-DataDir', a.dataDir, '-StartMenuDir', a.startMenuDir];
  if (a.install.kind === 'nsis') args.push('-Uninstaller', a.install.uninstaller);
  if (a.install.kind === 'portable') args.push('-PortableFile', a.install.file);
  if (a.install.kind === 'folder') {
    args.push('-AppDir', a.install.dir, '-Manifest', a.install.manifest);
    if (a.removeAppDir) args.push('-RemoveAppDir');
    if (a.removeParentDir) args.push('-RemoveParentDir');
  }
  if (a.deleteData) args.push('-DeleteData');
  return args;
}
