import { contextBridge, ipcRenderer } from 'electron';
import type { Config } from '../main/config';
import type { SettingsStatus } from '../main/settings';

export interface SettingsState {
  config: Config;
  defaults: Config;
  activeHotkey: string | null;
  status: SettingsStatus;
  counts: { clips: number; notes: number; timers: number };
  ratesUpdated: number | null;
  dataDir: string;
  version: string;
  platform: string;
}

export type SettingsOp = 'reindex' | 'clear-clipboard' | 'clear-notes' | 'clear-usage' | 'open-data' | 'open-config' | 'refresh-rates' | 'try-launcher' | 'uninstall';

export interface SettingsApi {
  get(): Promise<SettingsState>;
  save(config: Config): Promise<{ config: Config; activeHotkey: string | null }>;
  probeHotkey(accel: string): Promise<'ok' | 'invalid' | 'taken'>;
  suspendHotkey(on: boolean): Promise<void>;
  pickFolder(): Promise<string | null>;
  action(op: SettingsOp): Promise<unknown>;
  onStatus(cb: (s: SettingsStatus) => void): void;
}

const api: SettingsApi = {
  get: () => ipcRenderer.invoke('settings-get'),
  save: config => ipcRenderer.invoke('settings-save', config),
  probeHotkey: accel => ipcRenderer.invoke('settings-probe-hotkey', accel),
  suspendHotkey: on => ipcRenderer.invoke('settings-suspend-hotkey', on),
  pickFolder: () => ipcRenderer.invoke('settings-pick-folder'),
  action: op => ipcRenderer.invoke('settings-action', op),
  onStatus: cb => { ipcRenderer.on('settings-status', (_e, s) => cb(s)); },
};

contextBridge.exposeInMainWorld('kilatSettings', api);
