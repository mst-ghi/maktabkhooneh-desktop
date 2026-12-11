import { contextBridge, type IpcRendererEvent, ipcRenderer } from 'electron';

import type {
  AppState,
  ClearSessionResult,
  FullscreenState,
  HistorySnapshot,
  MaktabAppApi,
  OpenOverlay,
  Settings,
  SiteError,
  SiteState,
  ThemePayload,
  ToastPayload,
  Unsubscribe,
  UpdateStatus,
} from '../shared/types';

const EVENTS = Object.freeze({
  state: 'site:state',
  theme: 'app:theme',
  error: 'site:error',
  history: 'app:history',
  settings: 'app:settings',
  fullscreen: 'app:fullscreen',
  maximized: 'app:maximized',
  toast: 'app:toast',
  overlay: 'shell:open-overlay',
  update: 'app:update-status',
});

function subscribe<T>(channel: string, callback: (payload: T) => void): Unsubscribe {
  if (typeof callback !== 'function') return () => {};
  const listener = (_event: IpcRendererEvent, payload: T): void => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}

const api: MaktabAppApi = {
  getState: () => ipcRenderer.invoke('app:get-state') as Promise<AppState>,
  getVersion: () => ipcRenderer.invoke('app:get-version') as Promise<string>,

  back: () => ipcRenderer.invoke('site:command', 'back'),
  forward: () => ipcRenderer.invoke('site:command', 'forward'),
  reload: () => ipcRenderer.invoke('site:command', 'reload'),
  stop: () => ipcRenderer.invoke('site:command', 'stop'),
  goHome: () => ipcRenderer.invoke('site:command', 'home'),
  retry: () => ipcRenderer.invoke('site:command', 'retry'),
  go: (target: string) => ipcRenderer.invoke('site:go', target),
  openExternal: (url: string) => ipcRenderer.invoke('site:open-external', url),
  openCurrentInBrowser: () => ipcRenderer.invoke('app:open-external-site'),

  setOverlayOpen: (open: boolean) => ipcRenderer.invoke('overlay:set', Boolean(open)),
  updateSettings: (patch) => ipcRenderer.invoke('settings:update', patch),
  clearHistory: () => ipcRenderer.invoke('history:clear'),
  removeHistory: (url: string) => ipcRenderer.invoke('history:remove', url),
  openHistory: (url: string) => ipcRenderer.invoke('history:open', url),

  minimize: () => ipcRenderer.invoke('window:minimize'),
  toggleMaximize: () => ipcRenderer.invoke('window:toggle-maximize'),
  close: () => ipcRenderer.invoke('window:close'),
  toggleFullscreen: () => ipcRenderer.invoke('window:toggle-fullscreen'),

  openDataFolder: () => ipcRenderer.invoke('app:open-data-folder'),
  openDownloadsFolder: () => ipcRenderer.invoke('app:open-downloads-folder'),
  clearSession: () => ipcRenderer.invoke('app:clear-session') as Promise<ClearSessionResult>,
  quit: () => ipcRenderer.invoke('app:quit'),
  checkForUpdates: () => ipcRenderer.invoke('app:check-updates') as Promise<UpdateStatus | null>,
  installUpdate: () => ipcRenderer.invoke('app:install-update'),

  onState: (callback: (state: SiteState) => void) => subscribe<SiteState>(EVENTS.state, callback),
  onTheme: (callback: (payload: ThemePayload) => void) =>
    subscribe<ThemePayload>(EVENTS.theme, callback),
  onError: (callback: (error: SiteError) => void) => subscribe<SiteError>(EVENTS.error, callback),
  onHistory: (callback: (history: HistorySnapshot) => void) =>
    subscribe<HistorySnapshot>(EVENTS.history, callback),
  onSettings: (callback: (settings: Settings) => void) =>
    subscribe<Settings>(EVENTS.settings, callback),
  onFullscreen: (callback: (payload: FullscreenState) => void) =>
    subscribe<FullscreenState>(EVENTS.fullscreen, callback),
  onMaximized: (callback: (maximized: boolean) => void) =>
    subscribe<boolean>(EVENTS.maximized, callback),
  onToast: (callback: (payload: ToastPayload) => void) =>
    subscribe<ToastPayload>(EVENTS.toast, callback),
  onOpenOverlay: (callback: (overlay: OpenOverlay) => void) =>
    subscribe<OpenOverlay>(EVENTS.overlay, callback),
  onUpdateStatus: (callback: (status: UpdateStatus) => void) =>
    subscribe<UpdateStatus>(EVENTS.update, callback),
};

contextBridge.exposeInMainWorld('maktabApp', api);
