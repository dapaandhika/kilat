import type { Action } from '../types';

export interface SystemCommand {
  id: string;
  title: string;
  subtitle: string;
  /** Kata kunci (Indonesia + Inggris) untuk pencocokan fuzzy. */
  keywords: string[];
  confirm: boolean;
  action: Action;
  /** Perintah proses yang dijalankan di Windows; argumen tetap, bukan dari input pengguna. */
  exec?: { file: string; args: string[] };
}

export const SYSTEM_COMMANDS: SystemCommand[] = [
  { id: 'lock', title: 'Kunci layar', subtitle: 'Lock', keywords: ['kunci', 'lock', 'layar', 'screen'], confirm: false,
    action: { type: 'system', command: 'lock' }, exec: { file: 'rundll32.exe', args: ['user32.dll,LockWorkStation'] } },
  { id: 'sleep', title: 'Tidur', subtitle: 'Sleep (bila hibernasi aktif, PC akan hibernasi)', keywords: ['tidur', 'sleep', 'suspend'], confirm: true,
    action: { type: 'system', command: 'sleep' }, exec: { file: 'rundll32.exe', args: ['powrprof.dll,SetSuspendState', '0,1,0'] } },
  { id: 'restart', title: 'Mulai ulang', subtitle: 'Restart komputer', keywords: ['restart', 'reboot', 'mulai ulang', 'ulang'], confirm: true,
    action: { type: 'system', command: 'restart' }, exec: { file: 'shutdown.exe', args: ['/r', '/t', '0'] } },
  { id: 'shutdown', title: 'Matikan komputer', subtitle: 'Shutdown', keywords: ['shutdown', 'matikan', 'power off', 'mati'], confirm: true,
    action: { type: 'system', command: 'shutdown' }, exec: { file: 'shutdown.exe', args: ['/s', '/t', '0'] } },
  { id: 'signout', title: 'Keluar dari akun', subtitle: 'Sign out / log off', keywords: ['sign out', 'signout', 'logout', 'log off', 'keluar akun', 'keluar'], confirm: true,
    action: { type: 'system', command: 'signout' }, exec: { file: 'shutdown.exe', args: ['/l'] } },
  { id: 'recyclebin', title: 'Kosongkan Recycle Bin', subtitle: 'Hapus permanen isi Recycle Bin', keywords: ['recycle', 'sampah', 'kosongkan', 'empty trash', 'bin'], confirm: true,
    action: { type: 'system', command: 'recyclebin' }, exec: { file: 'powershell.exe', args: ['-NoProfile', '-NonInteractive', '-Command', 'Clear-RecycleBin -Force -ErrorAction SilentlyContinue'] } },
  { id: 'settings', title: 'Pengaturan Windows', subtitle: 'Buka Settings', keywords: ['pengaturan', 'settings', 'setting', 'control'], confirm: false,
    action: { type: 'url', url: 'ms-settings:' } },
  { id: 'kilat-settings', title: 'Pengaturan Kilat', subtitle: 'Hotkey, tema, folder, fitur', keywords: ['pengaturan kilat', 'kilat', 'preferensi', 'preferences', 'setelan', 'settings kilat', 'opsi'], confirm: false,
    action: { type: 'kilat', op: 'settings' } },
  { id: 'kilat-reindex', title: 'Indeks ulang file', subtitle: 'Kilat memindai ulang folder yang diindeks', keywords: ['indeks ulang', 'reindex', 'index', 'pindai', 'scan', 'refresh'], confirm: false,
    action: { type: 'kilat', op: 'reindex' } },
  { id: 'kilat-shelf', title: 'Dynalit: nyalakan / matikan', subtitle: 'Tampilkan atau sembunyikan rak file di atas layar', keywords: ['dynalit', 'rak', 'shelf', 'pulau', 'island', 'tray file', 'nyalakan dynalit', 'matikan dynalit'], confirm: false,
    action: { type: 'kilat', op: 'shelf' } },
  { id: 'kilat-uninstall', title: 'Copot Kilat', subtitle: 'Hapus Kilat dari komputer ini', keywords: ['copot', 'copot kilat', 'uninstall', 'hapus kilat', 'remove kilat'], confirm: false,
    action: { type: 'kilat', op: 'uninstall' } },
  { id: 'taskmgr', title: 'Task Manager', subtitle: 'Pengelola tugas', keywords: ['task manager', 'taskmgr', 'proses', 'processes'], confirm: false,
    action: { type: 'system', command: 'taskmgr' }, exec: { file: 'taskmgr.exe', args: [] } },
];

const byId = new Map(SYSTEM_COMMANDS.map(c => [c.id, c]));
export function getSystemCommand(id: string): SystemCommand | undefined { return byId.get(id); }
