import { execFile } from 'node:child_process';
import type { Item } from './types';
import { getSystemCommand } from './providers/system';
import { SAFE_UWP_ID } from './providers/apps';

export interface ActionHost {
  openPath(p: string): Promise<string>; // '' bila sukses (semantik electron shell.openPath)
  openExternal(url: string): Promise<void>;
  showItemInFolder(p: string): void;
  copy(text: string): void;
  exec(file: string, args: string[]): void;
}

export type Mode = 'open' | 'reveal' | 'copy';
export interface Outcome { ok: boolean; error?: string }

/** Jalankan aksi sebuah Item. Semua argumen proses berasal dari tabel tetap atau hasil pindai, bukan ketikan pengguna. */
export async function runAction(item: Item, mode: Mode, confirmed: boolean, host: ActionHost): Promise<Outcome> {
  if (item.confirm && !confirmed && mode === 'open') return { ok: false, error: 'butuh konfirmasi' };
  const a = item.action;

  if (mode === 'reveal') {
    if (item.path) { host.showItemInFolder(item.path); return { ok: true }; }
    return { ok: false, error: 'tidak ada lokasi' };
  }
  if (mode === 'copy') {
    const text = item.path ?? (a.type === 'copy' ? a.text : a.type === 'url' ? a.url : item.title);
    host.copy(text);
    return { ok: true };
  }

  switch (a.type) {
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
  }
}

export function nodeExec(file: string, args: string[]): void {
  execFile(file, args, { windowsHide: true }, () => { /* hasil tidak diperlukan */ });
}
