'use strict';

const { contextBridge, ipcRenderer } = require('electron');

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
});

function subscribe(channel, callback) {
  if (typeof callback !== 'function') return () => {};
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('maktabApp', {
  getState: () => ipcRenderer.invoke('app:get-state'),
  getVersion: () => ipcRenderer.invoke('app:get-version'),

  back: () => ipcRenderer.invoke('site:command', 'back'),
  forward: () => ipcRenderer.invoke('site:command', 'forward'),
  reload: () => ipcRenderer.invoke('site:command', 'reload'),
  stop: () => ipcRenderer.invoke('site:command', 'stop'),
  goHome: () => ipcRenderer.invoke('site:command', 'home'),
  retry: () => ipcRenderer.invoke('site:command', 'retry'),
  go: (target) => ipcRenderer.invoke('site:go', target),
  openExternal: (url) => ipcRenderer.invoke('site:open-external', url),
  openCurrentInBrowser: () => ipcRenderer.invoke('app:open-external-site'),

  setOverlayOpen: (open) => ipcRenderer.invoke('overlay:set', Boolean(open)),
  updateSettings: (patch) => ipcRenderer.invoke('settings:update', patch),
  clearHistory: () => ipcRenderer.invoke('history:clear'),
  removeHistory: (url) => ipcRenderer.invoke('history:remove', url),
  openHistory: (url) => ipcRenderer.invoke('history:open', url),

  minimize: () => ipcRenderer.invoke('window:minimize'),
  toggleMaximize: () => ipcRenderer.invoke('window:toggle-maximize'),
  close: () => ipcRenderer.invoke('window:close'),
  toggleFullscreen: () => ipcRenderer.invoke('window:toggle-fullscreen'),

  openDataFolder: () => ipcRenderer.invoke('app:open-data-folder'),
  openDownloadsFolder: () => ipcRenderer.invoke('app:open-downloads-folder'),
  clearSession: () => ipcRenderer.invoke('app:clear-session'),
  quit: () => ipcRenderer.invoke('app:quit'),

  onState: (callback) => subscribe(EVENTS.state, callback),
  onTheme: (callback) => subscribe(EVENTS.theme, callback),
  onError: (callback) => subscribe(EVENTS.error, callback),
  onHistory: (callback) => subscribe(EVENTS.history, callback),
  onSettings: (callback) => subscribe(EVENTS.settings, callback),
  onFullscreen: (callback) => subscribe(EVENTS.fullscreen, callback),
  onMaximized: (callback) => subscribe(EVENTS.maximized, callback),
  onToast: (callback) => subscribe(EVENTS.toast, callback),
  onOpenOverlay: (callback) => subscribe(EVENTS.overlay, callback),
});
