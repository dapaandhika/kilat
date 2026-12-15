import { execFile } from 'node:child_process';
import type { Action, Item, Removable } from './types';
import { getSystemCommand } from './providers/system';
import { SAFE_UWP_ID } from './providers/apps';
import { isKillable } from './features/windows';
import { MAX_TIMER } from './features/timers';

/** Aksi khusus Kilat yang dijalankan proses utama (clipboard, jendela, timer, ...). */
export type InternalAction = Extract<Action, { type: 'paste' | 'focusWindow' | 'kill' | 'addNote' | 'startTimer' | 'cancelTimer' | 'kilat' }>;

export interface ActionHost {
  openPath(p: string): Promise<string>; // '' bila sukses (semantik electron shell.openPath)
  openExternal(url: string): Promise<void>;
  showItemInFolder(p: string): void;
  copy(text: string): void;
  exec(file: string, args: string[]): void;
  internal?(a: InternalAction): Promise<Outcome>;
  remove?(r: Removable): boolean;
}

export type Mode = 'open' | 'reveal' | 'copy' | 'delete';
export interface Outcome { ok: boolean; error?: string; /** Jendela Kilat tetap terbuka (mis. setelah menghapus entri). */ keepOpen?: boolean }

/** Jalankan aksi sebuah Item. Semua argumen proses berasal dari tabel tetap atau hasil pindai, bukan ketikan pengguna. */
export async function runAction(item: Item, mode: Mode, confirmed: boolean, host: ActionHost): Promise<Outcome> {
  if (item.confirm && !confirmed && mode === 'open') return { ok: false, error: 'butuh konfirmasi' };
  const a = item.action;

  if (mode === 'delete') {
    if (!item.removable || !host.remove) return { ok: false, error: 'tidak bisa dihapus' };
    return host.remove(item.removable) ? { ok: true, keepOpen: true } : { ok: false, error: 'sudah tidak ada' };
  }
  if (mode === 'reveal') {
    if (item.path) { host.showItemInFolder(item.path); return { ok: true }; }
    return { ok: false, error: 'tidak ada lokasi' };
  }
  if (mode === 'copy') {
    const text = item.path ?? (a.type === 'copy' || a.type === 'paste' ? a.text : a.type === 'url' ? a.url : item.title);
    host.copy(text);
    return { ok: true };
  }

  switch (a.type) {
    case 'none': return { ok: false, error: 'tidak ada aksi', keepOpen: true };
    case 'copy': host.copy(a.text); return { ok: true };
    case 'openPath': {
      const err = await host.openPath(a.path);
      return err ? { ok: false, error: err } : { ok: true };
    }
    case 'launchApp':
      if (a.kind === 'path') {
        const err = await host.openPath(a.value);
        return err ? { ok: false, error: err } : { ok: true };
      }
      if (!SAFE_UWP_ID.test(a.value)) return { ok: false, error: 'AppID tidak valid' };
      host.exec('explorer.exe', [`shell:AppsFolder\\${a.value}`]);
      return { ok: true };
    case 'url':
      if (!/^(https?:\/\/|ms-settings:)/i.test(a.url)) return { ok: false, error: 'URL tidak diizinkan' };
      await host.openExternal(a.url);
      return { ok: true };
    case 'system': {
      const cmd = getSystemCommand(a.command);
      if (!cmd?.exec) return { ok: false, error: 'perintah tidak dikenal' };
      host.exec(cmd.exec.file, cmd.exec.args);
      return { ok: true };
    }
    case 'kill':
      if (!isKillable(a.image)) return { ok: false, error: 'proses ini dilindungi' };
      return internal(host, a);
    case 'focusWindow':
      if (!Number.isSafeInteger(a.hwnd) || a.hwnd <= 0) return { ok: false, error: 'jendela tidak valid' };
      return internal(host, a);
    case 'startTimer':
      if (!(a.ms >= 1000 && a.ms <= MAX_TIMER)) return { ok: false, error: 'durasi tidak valid' };
      return internal(host, a);
    case 'paste': case 'addNote': case 'cancelTimer': case 'kilat':
      return internal(host, a);
  }
}

function internal(host: ActionHost, a: InternalAction): Promise<Outcome> {
  return host.internal ? host.internal(a) : Promise.resolve({ ok: false, error: 'tidak didukung' });
}

export function nodeExec(file: string, args: string[]): void {
  execFile(file, args, { windowsHide: true }, () => { /* hasil tidak diperlukan */ });
}
