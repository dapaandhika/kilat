import { contextBridge, ipcRenderer } from 'electron';
import type { Filter, ItemView } from '../main/types';
import type { Category5, GlassTuning, Style } from '../main/config';
import type { MotionPrefs } from '../main/motion';

export type ActivateMode = 'open' | 'reveal' | 'copy' | 'delete';
export type { Category5, GlassTuning, Style };

/** Dikirim setiap kali peluncur dibuka. */
export interface ShowOpts {
  animations: boolean;
  style: Style;
  order: Category5[];
  glass: GlassTuning;
  /** Pengaturan → Animasi. */
  motion: MotionPrefs;
  /** Gaya Liquid Glass: potongan layar di belakang jendela (JPEG data URL), diambil sebelum jendela tampil. */
  snapshot: string | null;
}

export interface KilatApi {
  search(query: string, filter: Filter, seq: number): Promise<{ seq: number; results: ItemView[] }>;
  activate(id: string, mode: ActivateMode, confirmed: boolean): Promise<{ ok: boolean; error?: string; keepOpen?: boolean }>;
  icon(id: string): Promise<string | null>;
  hide(): void;
  /** Animasi menutup selesai; jendela boleh disembunyikan. */
  hidden(): void;
  /** Kursor di atas kartu (true) atau di area transparan (false, klik diteruskan ke belakang). */
  mouse(over: boolean): void;
  openSettings(): void;
  onShow(cb: (opts: ShowOpts) => void): void;
  onAnimateOut(cb: () => void): void;
  onHidden(cb: () => void): void;
  onRefresh(cb: () => void): void;
  onStatus(cb: (s: { indexing: boolean; files: number; apps: number }) => void): void;
}

const api: KilatApi = {
  search: (query, filter, seq) => ipcRenderer.invoke('search', query, filter, seq),
  activate: (id, mode, confirmed) => ipcRenderer.invoke('activate', id, mode, confirmed),
  icon: id => ipcRenderer.invoke('icon', id),
  hide: () => ipcRenderer.send('hide'),
  hidden: () => ipcRenderer.send('hidden'),
  mouse: over => ipcRenderer.send('mouse', over),
  openSettings: () => ipcRenderer.send('open-settings'),
  onShow: cb => { ipcRenderer.on('show', (_e, opts: ShowOpts) => cb(opts)); },
  onAnimateOut: cb => { ipcRenderer.on('animate-out', () => cb()); },
  onHidden: cb => { ipcRenderer.on('hidden', () => cb()); },
  onRefresh: cb => { ipcRenderer.on('refresh', () => cb()); },
  onStatus: cb => { ipcRenderer.on('status', (_e, s) => cb(s)); },
};

contextBridge.exposeInMainWorld('kilat', api);
