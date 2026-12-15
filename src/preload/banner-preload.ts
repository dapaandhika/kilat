import { contextBridge, ipcRenderer } from 'electron';

export interface BannerItem { id: number; title: string; body: string; kind: 'timer' | 'error' | 'info' }
export interface BannerPayload { items: BannerItem[]; animations: boolean }
export interface BannerApi { onMessages(cb: (payload: BannerPayload) => void): void; dismiss(id?: number): void }

const api: BannerApi = {
  onMessages: cb => { ipcRenderer.on('banner', (_e, payload) => cb(payload)); },
  dismiss: id => ipcRenderer.send('banner-dismiss', id),
};
contextBridge.exposeInMainWorld('kilatBanner', api);
