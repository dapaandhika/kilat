import { contextBridge, ipcRenderer } from 'electron';

export interface BannerItem { id: number; title: string; body: string; kind: 'timer' | 'error' | 'info' }
export interface BannerApi { onMessages(cb: (items: BannerItem[]) => void): void; dismiss(id?: number): void }

const api: BannerApi = {
  onMessages: cb => { ipcRenderer.on('banner', (_e, items) => cb(items)); },
  dismiss: id => ipcRenderer.send('banner-dismiss', id),
};
contextBridge.exposeInMainWorld('kilatBanner', api);
