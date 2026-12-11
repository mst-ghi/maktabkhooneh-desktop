import fs from 'node:fs';
import path from 'node:path';

import type { Settings, SettingsPatch, Theme, WindowState } from '../shared/types';

const THEMES: ReadonlySet<string> = new Set<Theme>(['system', 'light', 'dark']);
export const HOME_URL = 'https://maktabkhooneh.org/';

export const DEFAULT_SETTINGS: Readonly<Settings> = Object.freeze({
  theme: 'system',
  zoom: 1,
  notifications: true,
  trayEnabled: false,
  closeToTray: false,
  restoreLastPage: true,
  autoUpdate: true,
  lastUrl: HOME_URL,
  window: Object.freeze({ width: 1280, height: 840, x: null, y: null, maximized: false }),
});

function cloneDefaults(): Settings {
  return JSON.parse(JSON.stringify(DEFAULT_SETTINGS)) as Settings;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function clampZoom(value: unknown): number | null {
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return Math.min(2, Math.max(0.5, Math.round(number * 100) / 100));
}

export function isTrustedUrl(value: unknown): boolean {
  if (typeof value !== 'string' || value.length > 2048) return false;
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      (url.hostname === 'maktabkhooneh.org' || url.hostname.endsWith('.maktabkhooneh.org'))
    );
  } catch {
    return false;
  }
}

/**
 * Allowed user-facing preference patch. Anything outside this list is ignored,
 * which keeps a compromised renderer from writing arbitrary files or options.
 */
export function sanitizeUserPatch(patch: unknown): SettingsPatch {
  if (!isRecord(patch)) return {};
  const clean: SettingsPatch = {};
  if (typeof patch.theme === 'string' && THEMES.has(patch.theme)) {
    clean.theme = patch.theme as Theme;
  }

  if ('zoom' in patch) {
    const zoom = clampZoom(patch.zoom);
    if (zoom !== null) clean.zoom = zoom;
  }

  if ('notifications' in patch) clean.notifications = Boolean(patch.notifications);
  if ('trayEnabled' in patch) clean.trayEnabled = Boolean(patch.trayEnabled);
  if ('closeToTray' in patch) clean.closeToTray = Boolean(patch.closeToTray);
  if ('restoreLastPage' in patch) clean.restoreLastPage = Boolean(patch.restoreLastPage);
  if ('autoUpdate' in patch) clean.autoUpdate = Boolean(patch.autoUpdate);
  const lastUrl = patch.lastUrl;
  if (typeof lastUrl === 'string' && isTrustedUrl(lastUrl)) clean.lastUrl = lastUrl;

  return clean;
}

export function sanitizeWindowState(state: unknown): WindowState | null {
  if (!isRecord(state)) return null;
  const width = Number(state.width);
  const height = Number(state.height);
  if (!Number.isFinite(width) || !Number.isFinite(height)) return null;
  const clean: WindowState = {
    width: Math.round(Math.min(10000, Math.max(900, width))),
    height: Math.round(Math.min(10000, Math.max(600, height))),
    x: null,
    y: null,
    maximized: Boolean(state.maximized),
  };
  const x = Number(state.x);
  if (Number.isFinite(x) && Math.abs(x) < 100000) clean.x = Math.round(x);
  const y = Number(state.y);
  if (Number.isFinite(y) && Math.abs(y) < 100000) clean.y = Math.round(y);
  return clean;
}

function sanitizeLoaded(raw: unknown): Settings {
  const settings = cloneDefaults();
  if (!isRecord(raw)) return settings;
  Object.assign(settings, sanitizeUserPatch(raw));
  const windowState = sanitizeWindowState(raw.window);
  if (windowState) settings.window = windowState;
  return settings;
}

export class SettingsStore {
  readonly filePath: string;
  private data: Settings;
  private saveTimer: NodeJS.Timeout | null = null;

  constructor(filePath: string) {
    this.filePath = filePath;
    this.data = cloneDefaults();
    this.load();
  }

  private load(): void {
    try {
      const raw: unknown = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
      this.data = sanitizeLoaded(raw);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== 'ENOENT') {
        console.warn(
          '[settings] Could not read settings, using defaults:',
          (error as Error).message,
        );
      }
    }
  }

  get(): Settings {
    return this.data;
  }

  /** Patch only user-controlled preferences. Returns the applied patch. */
  applyUserPatch(patch: unknown): SettingsPatch {
    const clean = sanitizeUserPatch(patch);
    Object.assign(this.data, clean);
    this.scheduleSave();
    return clean;
  }

  updateWindow(state: unknown): void {
    const clean = sanitizeWindowState(state);
    if (!clean) return;
    this.data.window = clean;
    this.scheduleSave();
  }

  private scheduleSave(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.save(), 400);
    this.saveTimer.unref?.();
  }

  save(): void {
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
      console.error('[settings] Failed to save settings:', (error as Error).message);
    }
  }
}
