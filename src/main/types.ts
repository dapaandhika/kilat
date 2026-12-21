export type Category =
  | 'calc' | 'app' | 'file' | 'command' | 'web'
  | 'window' | 'clip' | 'emoji' | 'note' | 'timer' | 'process';
export type Filter = 'all' | 'app' | 'file' | 'window' | 'clip' | 'command';
export const FILTERS: Filter[] = ['all', 'app', 'file', 'window', 'clip', 'command'];

/** Aksi yang boleh dijalankan proses utama. Renderer tidak pernah mengirim path/URL mentah. */
export type Action =
  | { type: 'openPath'; path: string }
  | { type: 'launchApp'; kind: 'path' | 'uwp'; value: string }
  | { type: 'url'; url: string }
  | { type: 'copy'; text: string }
  /** Salin lalu tempel ke jendela yang aktif sebelum Kilat dibuka. */
  | { type: 'paste'; text: string }
  | { type: 'system'; command: string }
  | { type: 'focusWindow'; hwnd: number }
  | { type: 'kill'; image: string }
  | { type: 'addNote'; text: string }
  | { type: 'startTimer'; ms: number; label: string }
  | { type: 'cancelTimer'; id: string }
  | { type: 'kilat'; op: KilatOp }
  /** Baris petunjuk tanpa aksi. */
  | { type: 'none' };

export type KilatOp = 'settings' | 'reindex' | 'uninstall' | 'shelf';

/** Data milik Kilat yang bisa dihapus dengan Ctrl+Delete. */
export interface Removable { store: 'clip' | 'note' | 'timer'; id: string }

export interface Item {
  id: string;
  category: Category;
  title: string;
  subtitle?: string;
  action: Action;
  /** Butuh Enter kedua sebelum dijalankan (restart, shutdown, tutup paksa, ...). */
  confirm?: boolean;
  /** Teks pengganti subjudul saat menunggu Enter kedua. */
  confirmText?: string;
  score: number;
  /** Path untuk "tampilkan di folder" dan salin path. */
  path?: string;
  /** Gambar logo siap pakai (mis. logo aplikasi Store). */
  iconPath?: string;
  /** File yang ikon bawaannya dipakai (mis. .exe sebuah jendela) bila berbeda dari path. */
  iconFile?: string;
  /** Karakter yang ditampilkan sebagai ikon (emoji). */
  glyph?: string;
  removable?: Removable;
  isDir?: boolean;
}

/** Bentuk yang dikirim ke renderer. */
export interface ItemView {
  id: string;
  category: Category;
  title: string;
  subtitle?: string;
  confirm: boolean;
  canReveal: boolean;
  canCopy: boolean;
  canDelete: boolean;
  /** Shift+Enter membuka inspeksi cepat (Aplikasi & File). */
  canInspect: boolean;
  hasIcon: boolean;
  glyph?: string;
  /** Teks petunjuk saat menunggu Enter kedua. */
  confirmText?: string;
  /** Kata kerja untuk Enter di baris bantuan ("buka", "tempel", ...); kosong = Enter tidak berbuat apa-apa. */
  verb?: string;
}

export interface FileEntry {
  name: string;
  path: string;
  isDir: boolean;
  mtime: number;
}

export interface AppEntry {
  name: string;
  kind: 'path' | 'uwp';
  value: string;
  /** Path PNG logo (aplikasi Store). */
  icon?: string;
}
