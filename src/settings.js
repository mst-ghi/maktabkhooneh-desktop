'use strict';

const fs = require('node:fs');
const path = require('node:path');

const THEMES = new Set(['system', 'light', 'dark']);
const HOME_URL = 'https://maktabkhooneh.org/';

const DEFAULT_SETTINGS = Object.freeze({
  theme: 'system',
  zoom: 1,
  notifications: true,
  trayEnabled: false,
  closeToTray: false,
  restoreLastPage: true,
  lastUrl: HOME_URL,
  window: Object.freeze({ width: 1280, height: 840, x: null, y: null, maximized: false }),
});

function clampZoom(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return Math.min(2, Math.max(0.5, Math.round(number * 100) / 100));
}

function isTrustedUrl(value) {
  if (typeof value !== 'string' || value.length > 2048) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && (url.hostname === 'maktabkhooneh.org' || url.hostname.endsWith('.maktabkhooneh.org'));
  } catch {
    return false;
  }
}

function cloneDefaults() {
  return JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
}

/**
 * Allowed user-facing preference patch. Anything outside this list is ignored,
 * which keeps a compromised renderer from writing arbitrary files or options.
 */
function sanitizeUserPatch(patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return {};
  const clean = {};
  if (THEMES.has(patch.theme)) clean.theme = patch.theme;

  if ('zoom' in patch) {
    const zoom = clampZoom(patch.zoom);
    if (zoom !== null) clean.zoom = zoom;
  }

  for (const key of ['notifications', 'trayEnabled', 'closeToTray', 'restoreLastPage']) {
    if (key in patch) clean[key] = Boolean(patch[key]);
  }

  if ('lastUrl' in patch && isTrustedUrl(patch.lastUrl)) clean.lastUrl = patch.lastUrl;
  return clean;
}

function sanitizeWindowState(state) {
  if (!state || typeof state !== 'object') return null;
  const width = Number(state.width);
  const height = Number(state.height);
  if (!Number.isFinite(width) || !Number.isFinite(height)) return null;
  const clean = {
    width: Math.round(Math.min(10000, Math.max(900, width))),
    height: Math.round(Math.min(10000, Math.max(600, height))),
    x: null,
    y: null,
    maximized: Boolean(state.maximized),
  };
  for (const key of ['x', 'y']) {
    const value = Number(state[key]);
    if (Number.isFinite(value) && Math.abs(value) < 100000) clean[key] = Math.round(value);
  }
  return clean;
}

function sanitizeLoaded(raw) {
  const settings = cloneDefaults();
  if (!raw || typeof raw !== 'object') return settings;
  Object.assign(settings, sanitizeUserPatch(raw));
  const windowState = sanitizeWindowState(raw.window);
  if (windowState) settings.window = windowState;
  return settings;
}

class SettingsStore {
  constructor(filePath) {
    this.filePath = filePath;
    this.data = cloneDefaults();
    this.saveTimer = null;
    this.load();
  }

  load() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
      this.data = sanitizeLoaded(raw);
    } catch (error) {
      if (error.code !== 'ENOENT') {
        console.warn('[settings] Could not read settings, using defaults:', error.message);
      }
    }
  }

  get() {
    return this.data;
  }

  /** Patch only user-controlled preferences. Returns the applied patch. */
  applyUserPatch(patch) {
    const clean = sanitizeUserPatch(patch);
    Object.assign(this.data, clean);
    this.scheduleSave();
    return clean;
  }

  updateWindow(state) {
    const clean = sanitizeWindowState(state);
    if (!clean) return;
    this.data.window = clean;
    this.scheduleSave();
  }

  scheduleSave() {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.save(), 400);
    if (this.saveTimer.unref) this.saveTimer.unref();
  }

  save() {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const temporary = `${this.filePath}.tmp`;
      fs.writeFileSync(temporary, `${JSON.stringify(this.data, null, 2)}\n`, { mode: 0o600 });
      fs.renameSync(temporary, this.filePath);
    } catch (error) {
      console.error('[settings] Failed to save settings:', error.message);
    }
  }
}

module.exports = {
  SettingsStore,
  DEFAULT_SETTINGS,
  isTrustedUrl,
  sanitizeUserPatch,
};
