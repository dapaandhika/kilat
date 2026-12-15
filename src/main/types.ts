export type Category = 'calc' | 'app' | 'file' | 'command' | 'web';
export type Filter = 'all' | 'app' | 'file' | 'command';

/** Aksi yang boleh dijalankan proses utama. Renderer tidak pernah mengirim path/URL mentah. */
export type Action =
  | { type: 'openPath'; path: string }
  | { type: 'launchApp'; kind: 'path' | 'uwp'; value: string }
  | { type: 'url'; url: string }
  | { type: 'copy'; text: string }
  | { type: 'system'; command: string };

export interface Item {
  id: string;
  category: Category;
  title: string;
  subtitle?: string;
  action: Action;
  /** Butuh Enter kedua sebelum dijalankan (restart, shutdown, ...). */
  confirm?: boolean;
  score: number;
  /** Path untuk mengambil ikon dan untuk "tampilkan di folder". */
  path?: string;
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
  hasIcon: boolean;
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
}
