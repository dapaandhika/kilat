import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { ShelfView } from '../main/shelf-window';

export type { ShelfView };
export interface ShelfPayload { items: ShelfView[]; animations: boolean; name: string }

export interface ShelfApi {
  onItems(cb: (p: ShelfPayload) => void): void;
  onToggle(cb: () => void): void;
  /** Jendela diperbesar (true) sebelum mengembang, diperkecil (false) setelah mengecil. */
  size(big: boolean): void;
  mouse(over: boolean): void;
  /** File yang dijatuhkan ke rak: path diambil di preload (webUtils), renderer tidak melihat API Node. */
  addFiles(files: File[]): Promise<number>;
  remove(ids: string[]): void;
  clear(): void;
  prune(): void;
  open(id: string, how: 'open' | 'reveal'): void;
  drag(ids: string[]): void;
  transfer(ids: string[], mode: 'move' | 'copy'): Promise<{ done: number; failed: string[]; dest: string } | null>;
  icon(id: string): Promise<string | null>;
}

const api: ShelfApi = {
  onItems: cb => { ipcRenderer.on('shelf-items', (_e, p: ShelfPayload) => cb(p)); },
  onToggle: cb => { ipcRenderer.on('shelf-toggle', () => cb()); },
  size: big => ipcRenderer.send('shelf-size', big),
  mouse: over => ipcRenderer.send('shelf-mouse', over),
  addFiles: files => ipcRenderer.invoke('shelf-add', files.map(f => webUtils.getPathForFile(f)).filter(Boolean)),
  remove: ids => ipcRenderer.send('shelf-remove', ids),
  clear: () => ipcRenderer.send('shelf-clear'),
  prune: () => ipcRenderer.send('shelf-prune'),
  open: (id, how) => ipcRenderer.send('shelf-open', id, how),
  drag: ids => ipcRenderer.send('shelf-drag', ids),
  transfer: (ids, mode) => ipcRenderer.invoke('shelf-transfer', ids, mode),
  icon: id => ipcRenderer.invoke('shelf-icon', id),
};
contextBridge.exposeInMainWorld('kilatShelf', api);
