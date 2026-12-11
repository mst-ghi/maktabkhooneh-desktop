export type Theme = 'system' | 'light' | 'dark';

export interface WindowState {
  width: number;
  height: number;
  x: number | null;
  y: number | null;
  maximized: boolean;
}

export interface Settings {
  theme: Theme;
  zoom: number;
  notifications: boolean;
  trayEnabled: boolean;
  closeToTray: boolean;
  restoreLastPage: boolean;
  autoUpdate: boolean;
  lastUrl: string;
  window: WindowState;
}

export type SettingsPatch = Partial<
  Pick<
    Settings,
    | 'theme'
    | 'zoom'
    | 'notifications'
    | 'trayEnabled'
    | 'closeToTray'
    | 'restoreLastPage'
    | 'autoUpdate'
    | 'lastUrl'
  >
>;

export type HistoryKind = 'course' | 'lesson' | 'panel' | 'certificate' | 'dashboard' | 'other';

export interface HistoryEntry {
  url: string;
  title: string;
  kind: HistoryKind;
  visitedAt: number;
}

export interface HistorySnapshot {
  items: HistoryEntry[];
  lastLesson: HistoryEntry | null;
}

export interface AppVersions {
  electron: string;
  chromium: string;
  node: string;
}

export interface SiteError {
  code: number;
  description: string;
  url: string;
  online: boolean;
  message: string;
  details?: string;
}

export interface SiteState {
  url: string;
  title: string;
  canGoBack: boolean;
  canGoForward: boolean;
  loading: boolean;
  error: SiteError | null;
  overlayOpen: boolean;
}

export interface ChromeMetrics {
  titlebar: number;
  topbar: number;
  statusbar: number;
  sidebar: number;
}

export interface FullscreenState {
  window: boolean;
  html: boolean;
}

export type UpdatePhase =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'downloaded'
  | 'not-available'
  | 'error'
  | 'unsupported';

export interface UpdateStatus {
  phase: UpdatePhase;
  currentVersion: string;
  version: string;
  percent: number;
  message: string;
  manual: boolean;
}

export interface AppState {
  appName: string;
  version: string;
  versions: AppVersions;
  platform: string;
  settings: Settings;
  history: HistorySnapshot;
  site: SiteState;
  chrome: ChromeMetrics;
  routes: Record<string, string>;
  maximized: boolean;
  fullscreen: FullscreenState;
  online: boolean;
  update: UpdateStatus;
}

export type RouteKey = 'home' | 'signin' | 'dashboard' | 'courses';

export type SiteCommand = 'back' | 'forward' | 'reload' | 'stop' | 'home' | 'retry' | 'fullscreen';

export interface ThemePayload {
  dark: boolean;
  theme: Theme;
}

export type ToastTone = 'info' | 'success' | 'error';

export interface ToastPayload {
  message: string;
  kind: ToastTone;
}

export type OpenOverlay = 'settings' | 'about';

export interface ClearSessionResult {
  cleared: boolean;
  error?: string;
}

export type Unsubscribe = () => void;

export interface MaktabAppApi {
  getState(): Promise<AppState>;
  getVersion(): Promise<string>;

  back(): Promise<unknown>;
  forward(): Promise<unknown>;
  reload(): Promise<unknown>;
  stop(): Promise<unknown>;
  goHome(): Promise<unknown>;
  retry(): Promise<unknown>;
  go(target: string): Promise<unknown>;
  openExternal(url: string): Promise<unknown>;
  openCurrentInBrowser(): Promise<unknown>;

  setOverlayOpen(open: boolean): Promise<unknown>;
  updateSettings(patch: SettingsPatch): Promise<unknown>;
  clearHistory(): Promise<unknown>;
  removeHistory(url: string): Promise<unknown>;
  openHistory(url: string): Promise<unknown>;

  minimize(): Promise<unknown>;
  toggleMaximize(): Promise<unknown>;
  close(): Promise<unknown>;
  toggleFullscreen(): Promise<unknown>;

  openDataFolder(): Promise<unknown>;
  openDownloadsFolder(): Promise<unknown>;
  clearSession(): Promise<ClearSessionResult>;
  checkForUpdates(): Promise<UpdateStatus | null>;
  installUpdate(): Promise<unknown>;
  quit(): Promise<unknown>;

  onState(callback: (state: SiteState) => void): Unsubscribe;
  onTheme(callback: (payload: ThemePayload) => void): Unsubscribe;
  onError(callback: (error: SiteError) => void): Unsubscribe;
  onHistory(callback: (history: HistorySnapshot) => void): Unsubscribe;
  onSettings(callback: (settings: Settings) => void): Unsubscribe;
  onUpdateStatus(callback: (status: UpdateStatus) => void): Unsubscribe;
  onFullscreen(callback: (payload: FullscreenState) => void): Unsubscribe;
  onMaximized(callback: (maximized: boolean) => void): Unsubscribe;
  onToast(callback: (payload: ToastPayload) => void): Unsubscribe;
  onOpenOverlay(callback: (overlay: OpenOverlay) => void): Unsubscribe;
}
