import { contextBridge, ipcRenderer } from 'electron';
import type { Filter, ItemView } from '../main/types';

export interface KilatApi {
  search(query: string, filter: Filter, seq: number): Promise<{ seq: number; results: ItemView[] }>;
  activate(id: string, mode: 'open' | 'reveal' | 'copy', confirmed: boolean): Promise<{ ok: boolean; error?: string }>;
  icon(id: string): Promise<string | null>;
  resize(height: number): void;
  hide(): void;
  onShow(cb: () => void): void;
  onStatus(cb: (s: { indexing: boolean; files: number; apps: number }) => void): void;
}

const api: KilatApi = {
  search: (query, filter, seq) => ipcRenderer.invoke('search', query, filter, seq),
  activate: (id, mode, confirmed) => ipcRenderer.invoke('activate', id, mode, confirmed),
  icon: id => ipcRenderer.invoke('icon', id),
  resize: height => ipcRenderer.send('resize', height),
  hide: () => ipcRenderer.send('hide'),
  onShow: cb => { ipcRenderer.on('show', () => cb()); },
  onStatus: cb => { ipcRenderer.on('status', (_e, s) => cb(s)); },
};

contextBridge.exposeInMainWorld('kilat', api);
