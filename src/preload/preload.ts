import { contextBridge, ipcRenderer } from 'electron';
import type { Filter, ItemView } from '../main/types';
import type { Category5, GlassTuning, Style } from '../main/config';
import type { MotionPrefs } from '../main/motion';
import type { IndexProgress } from '../main/indexer/progress';
import type { InspectInfo, InspectOp } from '../main/inspect';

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
  /** Ukuran kartu saat ini. */
  layout: Layout;
  /** Gaya Liquid Glass: gambar layar tempat Kilat muncul, diambil sebelum jendela tampil. */
  snapshot: Snapshot | null;
}

export type { InspectInfo, InspectOp };

export interface Layout { cardWidth: number; rows: number }
/** Posisi jendela (pojok kiri atas, termasuk margin) relatif terhadap gambar layar; null = di luar gambar. */
export type SnapOrigin = { x: number; y: number } | null;
export interface Snapshot { url: string; width: number; height: number; origin: SnapOrigin }

export interface KilatApi {
  search(query: string, filter: Filter, seq: number): Promise<{ seq: number; results: ItemView[] }>;
  activate(id: string, mode: ActivateMode, confirmed: boolean): Promise<{ ok: boolean; error?: string; keepOpen?: boolean }>;
  icon(id: string): Promise<string | null>;
  /** Inspeksi cepat (Shift+Enter) untuk item Aplikasi/File; null bila tidak bisa. */
  inspect(id: string): Promise<InspectInfo | null>;
  inspectOp(id: string, op: InspectOp): Promise<{ ok: boolean; error?: string; keepOpen?: boolean }>;
  hide(): void;
  /** Animasi menutup selesai; jendela boleh disembunyikan. */
  hidden(): void;
  /** Kursor di atas kartu (true) atau di area transparan (false, klik diteruskan ke belakang). */
  mouse(over: boolean): void;
  openSettings(): void;
  /** Seret kapsul (move) atau pegangan pojok (resize); proses utama mengikuti kursor sampai 'end'. */
  gesture(kind: 'move' | 'resize', phase: 'start' | 'end'): void;
  /** Klik ganda: kembalikan posisi atau ukuran ke bawaan. */
  resetWindow(what: 'position' | 'size'): void;
  onLayout(cb: (l: Layout) => void): void;
  onMoved(cb: (o: SnapOrigin) => void): void;
  onShow(cb: (opts: ShowOpts) => void): void;
  onAnimateOut(cb: () => void): void;
  onHidden(cb: () => void): void;
  onRefresh(cb: () => void): void;
  onStatus(cb: (s: { indexing: boolean; files: number; apps: number; progress?: IndexProgress | null }) => void): void;
}

const api: KilatApi = {
  search: (query, filter, seq) => ipcRenderer.invoke('search', query, filter, seq),
  activate: (id, mode, confirmed) => ipcRenderer.invoke('activate', id, mode, confirmed),
  icon: id => ipcRenderer.invoke('icon', id),
  inspect: id => ipcRenderer.invoke('inspect', id),
  inspectOp: (id, op) => ipcRenderer.invoke('inspect-op', id, op),
  hide: () => ipcRenderer.send('hide'),
  hidden: () => ipcRenderer.send('hidden'),
  mouse: over => ipcRenderer.send('mouse', over),
  openSettings: () => ipcRenderer.send('open-settings'),
  gesture: (kind, phase) => ipcRenderer.send('gesture', kind, phase),
  resetWindow: what => ipcRenderer.send('reset-window', what),
  onLayout: cb => { ipcRenderer.on('layout', (_e, l: Layout) => cb(l)); },
  onMoved: cb => { ipcRenderer.on('moved', (_e, o: SnapOrigin) => cb(o)); },
  onShow: cb => { ipcRenderer.on('show', (_e, opts: ShowOpts) => cb(opts)); },
  onAnimateOut: cb => { ipcRenderer.on('animate-out', () => cb()); },
  onHidden: cb => { ipcRenderer.on('hidden', () => cb()); },
  onRefresh: cb => { ipcRenderer.on('refresh', () => cb()); },
  onStatus: cb => { ipcRenderer.on('status', (_e, s) => cb(s)); },
};

contextBridge.exposeInMainWorld('kilat', api);
