import fs from 'node:fs';
import path from 'node:path';

import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  Notification,
  nativeTheme,
  net,
  protocol,
  screen,
  session,
  shell,
  Tray,
  WebContentsView,
} from 'electron';

import type { SiteError } from '../shared/types';
import { HistoryStore } from './history';
import { isTrustedUrl, SettingsStore } from './settings';
import { type AppUpdater, createUpdater } from './updater';

const RENDERER_ROOT = path.join(__dirname, '..', 'renderer');
const SHELL_URL = 'app://shell/index.html';

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

const HOME_URL = 'https://maktabkhooneh.org/';
const SIGNIN_URL = 'https://maktabkhooneh.org/signin/';
const DASHBOARD_URL = 'https://maktabkhooneh.org/dashboard';
const COURSES_URL = 'https://maktabkhooneh.org/dashboard/courses';
const PARTITION = 'persist:maktabkhooneh';
const APP_NAME = 'maktabkhooneh-desktop';
const APP_USER_AGENT_SUFFIX = `MaktabkhoonehDesktop/${app.getVersion()}`;

const ROUTES = Object.freeze({
  home: HOME_URL,
  signin: SIGNIN_URL,
  dashboard: DASHBOARD_URL,
  courses: COURSES_URL,
});

const CHROME = Object.freeze({
  titlebar: 38,
  topbar: 56,
  statusbar: 26,
  sidebar: 76,
});

const AUTH_HOSTS = new Set(['accounts.google.com']);
const TEST_LOCAL = process.env.MK_TEST_ALLOW_LOCAL === '1';
const DEVTOOLS = process.env.MK_DEVTOOLS === '1';
const ASSETS = path.join(__dirname, '..', '..', 'assets');

// Electron window/session references are created during app startup. They are
// intentionally kept loosely typed here; settings/history and the renderer API
// are strictly typed in their own modules.
let mainWindow: BrowserWindow | null = null;
let siteView: WebContentsView | null = null;
let appSession: Electron.Session | null = null;
let settings: SettingsStore;
let history: HistoryStore;
let updater: AppUpdater | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let overlayOpen = false;
let htmlFullscreen = false;
let currentError: SiteError | null = null;
let lastTitle = '';
let layoutScheduled = false;

app.setName(APP_NAME);
const userDataOverride = process.env.MK_USER_DATA_DIR;
app.setPath('userData', userDataOverride || path.join(app.getPath('appData'), APP_NAME));

// A second launch focuses the running instance instead of opening another window.
if (process.env.MK_ALLOW_MULTIPLE !== '1' && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });

  app
    .whenReady()
    .then(initialize)
    .catch((error) => {
      console.error('[startup] Failed to initialize:', error);
      dialog.showErrorBox('خطا در اجرای برنامه', String(error?.stack || error));
      app.quit();
    });
}

function isTestLocalUrl(value) {
  if (!TEST_LOCAL) return false;
  try {
    const url = new URL(value);
    return (
      url.protocol === 'http:' && (url.hostname === '127.0.0.1' || url.hostname === 'localhost')
    );
  } catch {
    return false;
  }
}

function isAuthUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && AUTH_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

function isAppUrl(value) {
  return isTrustedUrl(value) || isTestLocalUrl(value);
}

function isAllowedNavigation(value) {
  return isAppUrl(value) || isAuthUrl(value);
}

function isDark() {
  return nativeTheme.shouldUseDarkColors;
}

const MIME_TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.map': 'application/json; charset=utf-8',
};

/**
 * Serve the built renderer from a privileged app:// origin. This keeps ES
 * modules working (file:// blocks them) without enabling Node in the renderer.
 */
function registerRendererProtocol(): void {
  protocol.handle('app', async (request) => {
    try {
      const url = new URL(request.url);
      if (url.host !== 'shell') {
        return new Response('Not found', { status: 404 });
      }
      const pathname = decodeURIComponent(url.pathname);
      const relative = pathname === '/' || pathname === '' ? '/index.html' : pathname;
      const filePath = path.resolve(RENDERER_ROOT, `.${relative}`);
      if (filePath !== RENDERER_ROOT && !filePath.startsWith(`${RENDERER_ROOT}${path.sep}`)) {
        return new Response('Forbidden', { status: 403 });
      }
      const data = await fs.promises.readFile(filePath);
      const extension = path.extname(filePath).toLowerCase();
      return new Response(new Uint8Array(data), {
        status: 200,
        headers: {
          'content-type': MIME_TYPES[extension] || 'application/octet-stream',
          'cache-control':
            extension === '.html' ? 'no-store' : 'public, max-age=31536000, immutable',
        },
      });
    } catch {
      return new Response('Not found', { status: 404 });
    }
  });
}

async function initialize() {
  settings = new SettingsStore(path.join(app.getPath('userData'), 'settings.json'));
  history = new HistoryStore(path.join(app.getPath('userData'), 'history.json'));
  nativeTheme.themeSource = settings.get().theme;

  registerRendererProtocol();
  setupSession();
  registerIpc();
  createWindow();
  updateTray();

  updater = createUpdater({
    currentVersion: app.getVersion(),
    isEnabled: () => settings.get().autoUpdate,
    onStatus: (status) => {
      sendToShell('app:update-status', status);
    },
    onDownloaded: (version) => {
      notify(
        'بروزرسانی آماده است',
        `نسخهٔ ${version} دانلود شد؛ برای نصب برنامه دوباره اجرا می‌شود.`,
      );
      sendToShell('app:toast', {
        kind: 'success',
        message: `نسخهٔ ${version} آمادهٔ نصب است.`,
      });
    },
  });
  updater.scheduleAutomaticCheck();

  nativeTheme.on('updated', () => {
    broadcastTheme();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setBackgroundColor(isDark() ? '#0a0e13' : '#f6f3ec');
    }
    if (siteView) {
      try {
        siteView.setBackgroundColor(isDark() ? '#0a0e13' : '#ffffff');
      } catch {
        // Older runtimes do not expose a background colour on WebContentsView.
      }
    }
  });

  app.on('before-quit', () => {
    isQuitting = true;
    persistWindowState();
    settings?.save();
    history?.save();
    tray?.destroy();
    tray = null;
  });

  app.on('window-all-closed', () => {
    if (!isQuitting) app.quit();
  });
}

function setupSession() {
  appSession = session.fromPartition(PARTITION, { cache: true });
  appSession.setUserAgent(`${appSession.getUserAgent()} ${APP_USER_AGENT_SUFFIX}`);

  const allowedPermissions = new Set(['fullscreen', 'clipboard-sanitized-write']);
  const permissionAllowed = (permission) => {
    if (permission === 'notifications') return Boolean(settings.get().notifications);
    return allowedPermissions.has(permission);
  };

  appSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    callback(permissionAllowed(permission));
  });
  appSession.setPermissionCheckHandler((_webContents, permission) => permissionAllowed(permission));

  appSession.on('will-download', (_event, item) => {
    const filename = item.getFilename();
    item.setSaveDialogOptions({
      title: 'ذخیره فایل دوره',
      defaultPath: path.join(app.getPath('downloads'), filename),
    });
    item.once('done', (_doneEvent, state) => {
      if (state === 'completed') {
        notify('دانلود کامل شد', filename);
        sendToShell('app:toast', { kind: 'success', message: `فایل «${filename}» ذخیره شد.` });
      } else if (state === 'interrupted') {
        sendToShell('app:toast', { kind: 'error', message: `دانلود «${filename}» ناتمام ماند.` });
      }
    });
  });
}

function createWindow() {
  const saved = settings.get().window;
  const bounds = restoreBounds(saved);

  const win = new BrowserWindow({
    width: bounds.width,
    height: bounds.height,
    ...(bounds.x !== null && bounds.y !== null ? { x: bounds.x, y: bounds.y } : {}),
    minWidth: 940,
    minHeight: 620,
    frame: false,
    show: false,
    backgroundColor: isDark() ? '#0a0e13' : '#f6f3ec',
    icon: path.join(ASSETS, 'icons', '512x512.png'),
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
      backgroundThrottling: false,
    },
  });
  mainWindow = win;

  win.setMenuBarVisibility(false);
  win.loadURL(SHELL_URL);

  win.once('ready-to-show', () => {
    if (saved.maximized) win.maximize();
    win.show();
    win.focus();
  });

  const scheduleLayout = () => {
    if (layoutScheduled) return;
    layoutScheduled = true;
    setImmediate(() => {
      layoutScheduled = false;
      layoutSite();
    });
  };

  win.on('resize', scheduleLayout);
  win.on('maximize', () => {
    scheduleLayout();
    sendToShell('app:maximized', true);
  });
  win.on('unmaximize', () => {
    scheduleLayout();
    sendToShell('app:maximized', false);
  });
  win.on('enter-full-screen', () => {
    scheduleLayout();
    broadcastFullscreen();
  });
  win.on('leave-full-screen', () => {
    scheduleLayout();
    broadcastFullscreen();
  });
  win.on('close', (event) => {
    if (settings.get().closeToTray && settings.get().trayEnabled && tray && !isQuitting) {
      event.preventDefault();
      win.hide();
      return;
    }
    persistWindowState();
  });
  win.on('closed', () => {
    mainWindow = null;
    siteView = null;
  });

  win.webContents.on('did-finish-load', () => {
    sendToShell('app:state', getAppState());
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    openExternalSafe(url);
    return { action: 'deny' };
  });

  createSiteView(scheduleLayout);
  applyThemeToView();
  attachShortcuts(win.webContents);
}

function restoreBounds(saved) {
  const fallback = { width: saved.width || 1280, height: saved.height || 840, x: null, y: null };
  if (saved.x === null || saved.y === null) return fallback;
  const candidate = { x: saved.x, y: saved.y, width: fallback.width, height: fallback.height };
  const visible = screen.getAllDisplays().some((display) => {
    const area = display.workArea;
    return (
      candidate.x < area.x + area.width &&
      candidate.x + candidate.width > area.x &&
      candidate.y < area.y + area.height &&
      candidate.y + candidate.height > area.y
    );
  });
  return visible ? candidate : fallback;
}

function createSiteView(scheduleLayout) {
  if (!mainWindow) return;
  const parentWindow = mainWindow;

  siteView = new WebContentsView({
    webPreferences: {
      partition: PARTITION,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: true,
      backgroundThrottling: false,
    },
  });
  parentWindow.contentView.addChildView(siteView);
  applyThemeToView();

  const contents = siteView.webContents;

  contents.setWindowOpenHandler(({ url }) => {
    if (isAuthUrl(url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 520,
          height: 720,
          parent: parentWindow,
          autoHideMenuBar: true,
          backgroundColor: isDark() ? '#111418' : '#ffffff',
          webPreferences: {
            partition: PARTITION,
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
          },
        },
      };
    }
    if (isAppUrl(url)) {
      loadAppUrl(url);
      return { action: 'deny' };
    }
    openExternalSafe(url);
    return { action: 'deny' };
  });

  contents.on('will-navigate', (event, url) => {
    if (!isAllowedNavigation(url)) {
      event.preventDefault();
      openExternalSafe(url);
    }
  });
  contents.on('will-redirect', (event, url) => {
    if (!isAllowedNavigation(url)) {
      event.preventDefault();
      openExternalSafe(url);
    }
  });

  contents.on('did-start-loading', () => {
    currentError = null;
    updateSiteVisibility();
    sendSiteState();
  });
  contents.on('did-stop-loading', () => {
    sendSiteState();
    applyZoom();
  });
  contents.on('did-navigate', (_event, url) => {
    lastTitle = '';
    onSiteNavigated(url);
  });
  contents.on('did-navigate-in-page', (_event, url, isMainFrame) => {
    if (isMainFrame) onSiteNavigated(url);
  });
  contents.on('page-title-updated', (_event, title) => {
    if (typeof title !== 'string' || !title.trim()) return;
    lastTitle = title.trim();
    const url = contents.getURL();
    if (isTrustedUrl(url) && history.updateTitle(url, lastTitle)) sendHistory();
    sendSiteState();
  });
  contents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return;
    if (isAuthUrl(validatedURL)) {
      // Let the identity provider show its own error page.
      return;
    }
    const error: SiteError = {
      code: errorCode,
      description: errorDescription || 'ERR_FAILED',
      url: validatedURL,
      online: typeof net.isOnline === 'function' ? net.isOnline() : true,
      message: '',
    };
    error.message = describeError(error);
    currentError = error;
    updateSiteVisibility();
    sendToShell('site:error', error);
    sendSiteState();
  });
  contents.on('render-process-gone', (_event, details) => {
    currentError = {
      code: 0,
      description: 'RENDER_PROCESS_GONE',
      url: contents.getURL(),
      message: 'فرآیند نمایش صفحه متوقف شد. لطفاً صفحه را دوباره بارگذاری کنید.',
      online: true,
      details: details?.reason || 'unknown',
    };
    updateSiteVisibility();
    sendToShell('site:error', currentError);
    sendSiteState();
  });

  contents.on('enter-html-full-screen', () => {
    htmlFullscreen = true;
    if (mainWindow && !mainWindow.isFullScreen()) mainWindow.setFullScreen(true);
    scheduleLayout();
    broadcastFullscreen();
  });
  contents.on('leave-html-full-screen', () => {
    htmlFullscreen = false;
    if (mainWindow && mainWindow.isFullScreen()) mainWindow.setFullScreen(false);
    scheduleLayout();
    broadcastFullscreen();
  });

  contents.on('context-menu', (_event, params) => showContextMenu(params));
  contents.on('did-create-window', (childWindow) => {
    childWindow.setMenuBarVisibility(false);
    credentialSafeChildWindow(childWindow.webContents);
    childWindow.webContents.on('will-attach-webview', (event) => event.preventDefault());
  });

  attachShortcuts(contents);

  const initialUrl =
    settings.get().restoreLastPage && isTrustedUrl(settings.get().lastUrl)
      ? settings.get().lastUrl
      : HOME_URL;
  loadAppUrl(initialUrl);
  scheduleLayout();
  setTimeout(() => {
    applyZoom();
    scheduleLayout();
  }, 0);
}

function applyThemeToView() {
  if (!siteView) return;
  try {
    siteView.setBackgroundColor(isDark() ? '#0a0e13' : '#ffffff');
  } catch {
    // Optional API.
  }
}

function layoutSite() {
  if (!mainWindow || mainWindow.isDestroyed() || !siteView) return;
  const [width, height] = mainWindow.getContentSize();
  if (mainWindow.isFullScreen() || htmlFullscreen) {
    siteView.setBounds({ x: 0, y: 0, width, height });
    return;
  }
  const contentWidth = Math.max(0, width - CHROME.sidebar);
  const contentHeight = Math.max(0, height - CHROME.titlebar - CHROME.topbar - CHROME.statusbar);
  siteView.setBounds({
    x: 0,
    y: CHROME.titlebar + CHROME.topbar,
    width: contentWidth,
    height: contentHeight,
  });
}

function updateSiteVisibility() {
  if (!siteView) return;
  siteView.setVisible(!overlayOpen && !currentError);
}

function broadcastTheme() {
  sendToShell('app:theme', { dark: isDark(), theme: settings.get().theme });
}

function broadcastFullscreen() {
  if (!mainWindow) return;
  sendToShell('app:fullscreen', {
    window: mainWindow.isFullScreen(),
    html: htmlFullscreen,
  });
}

function sendToShell(channel, payload) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send(channel, payload);
}

function sendSiteState() {
  sendToShell('site:state', getSiteState());
}

function getSiteState() {
  if (!siteView || siteView.webContents.isDestroyed()) {
    return {
      url: '',
      title: '',
      canGoBack: false,
      canGoForward: false,
      loading: false,
      error: currentError,
      overlayOpen,
    };
  }
  const contents = siteView.webContents;
  return {
    url: contents.getURL(),
    title: lastTitle || contents.getTitle() || '',
    canGoBack: contents.navigationHistory.canGoBack(),
    canGoForward: contents.navigationHistory.canGoForward(),
    loading: contents.isLoading(),
    error: currentError,
    overlayOpen,
  };
}

function sendHistory() {
  sendToShell('app:history', history.snapshot());
}

function onSiteNavigated(url) {
  currentError = null;
  updateSiteVisibility();
  if (isTrustedUrl(url)) {
    settings.applyUserPatch({ lastUrl: url });
    if (history.record(url, lastTitle)) sendHistory();
  }
  sendSiteState();
  applyZoom();
}

function loadAppUrl(url) {
  if (!isAllowedNavigation(url) || !siteView) return false;
  if (currentError) {
    currentError = null;
    updateSiteVisibility();
  }
  if (isTrustedUrl(url)) settings.applyUserPatch({ lastUrl: url });
  siteView.webContents.loadURL(url).catch(() => {
    // did-fail-load provides the user-facing error.
  });
  siteView.webContents.focus();
  sendSiteState();
  return true;
}

function retrySite() {
  if (!siteView) return;
  const target = currentError?.url || siteView.webContents.getURL() || HOME_URL;
  currentError = null;
  updateSiteVisibility();
  loadAppUrl(isAllowedNavigation(target) ? target : HOME_URL);
}

function applyZoom() {
  if (!siteView) return;
  const zoom = settings.get().zoom;
  try {
    siteView.webContents.setZoomFactor(zoom);
  } catch (error) {
    console.warn(
      '[zoom] Could not apply zoom:',
      error instanceof Error ? error.message : String(error),
    );
  }
}

function setZoom(value) {
  const applied = settings.applyUserPatch({ zoom: value });
  if (applied.zoom === undefined) return settings.get().zoom;
  applyZoom();
  sendToShell('app:toast', {
    kind: 'info',
    message: `بزرگ‌نمایی: ${new Intl.NumberFormat('fa-IR', { style: 'percent', maximumFractionDigits: 0 }).format(applied.zoom)}`,
  });
  sendToShell('app:state', getAppState());
  return applied.zoom;
}

function changeZoom(delta) {
  return setZoom(Math.round((settings.get().zoom + delta) * 100) / 100);
}

function attachShortcuts(contents) {
  contents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    const key = input.key;
    const ctrl = input.control || input.meta;
    const lower = typeof key === 'string' ? key.toLowerCase() : '';

    if (input.alt && key === 'ArrowLeft') {
      event.preventDefault();
      goBack();
    } else if (input.alt && key === 'ArrowRight') {
      event.preventDefault();
      goForward();
    } else if (input.alt && key === 'Home') {
      event.preventDefault();
      loadAppUrl(HOME_URL);
    } else if (key === 'F11') {
      event.preventDefault();
      toggleWindowFullscreen();
    } else if (ctrl && !input.shift && lower === 'r') {
      event.preventDefault();
      retrySite();
    } else if (ctrl && (key === '+' || key === '=')) {
      event.preventDefault();
      changeZoom(0.1);
    } else if (ctrl && key === '-') {
      event.preventDefault();
      changeZoom(-0.1);
    } else if (ctrl && key === '0') {
      event.preventDefault();
      setZoom(1);
    } else if (ctrl && key === ',') {
      event.preventDefault();
      requestOverlay('settings');
    } else if (ctrl && lower === 'w') {
      event.preventDefault();
      mainWindow?.close();
    } else if (ctrl && input.shift && lower === 'i' && DEVTOOLS) {
      event.preventDefault();
      contents.toggleDevTools();
    }
  });
}

function goBack() {
  if (!siteView) return;
  const nav = siteView.webContents.navigationHistory;
  if (nav.canGoBack()) nav.goBack();
}

function goForward() {
  if (!siteView) return;
  const nav = siteView.webContents.navigationHistory;
  if (nav.canGoForward()) nav.goForward();
}

function toggleWindowFullscreen() {
  if (!mainWindow) return;
  mainWindow.setFullScreen(!mainWindow.isFullScreen());
}

function requestOverlay(name) {
  sendToShell('shell:open-overlay', name);
}

function credentialSafeChildWindow(contents) {
  contents.setWindowOpenHandler(({ url }) => {
    if (isAllowedNavigation(url)) {
      return { action: 'deny' };
    }
    openExternalSafe(url);
    return { action: 'deny' };
  });
  contents.on('will-navigate', (event, url) => {
    if (!isAllowedNavigation(url)) {
      event.preventDefault();
      openExternalSafe(url);
    }
  });
}

function showContextMenu(params) {
  if (!mainWindow) return;
  const template: Electron.MenuItemConstructorOptions[] = [];
  const separator = () => {
    if (template.length && template[template.length - 1].type !== 'separator') {
      template.push({ type: 'separator' });
    }
  };

  if (params.linkURL) {
    const url = params.linkURL;
    if (isAppUrl(url)) {
      template.push({ label: 'باز کردن لینک', click: () => loadAppUrl(url) });
    }
    template.push({ label: 'باز کردن در مرورگر', click: () => openExternalSafe(url) });
    template.push({ label: 'کپی نشانی لینک', click: () => clipboard.writeText(url) });
    separator();
  }

  if (params.mediaType === 'image' && /^https?:/i.test(params.srcURL || '')) {
    template.push({
      label: 'ذخیره تصویر',
      click: () => siteView?.webContents.downloadURL(params.srcURL),
    });
    separator();
  }

  if (params.isEditable) {
    template.push({ role: 'cut', label: 'برش' });
    template.push({ role: 'copy', label: 'کپی' });
    template.push({ role: 'paste', label: 'چسباندن' });
    template.push({ role: 'selectAll', label: 'انتخاب همه' });
    separator();
  } else if (params.selectionText) {
    template.push({ role: 'copy', label: 'کپی متن' });
    separator();
  }

  template.push({ label: 'بازخوانی صفحه', click: () => retrySite() });
  template.push({ label: 'بازگشت', enabled: getSiteState().canGoBack, click: () => goBack() });
  template.push({ label: 'جلو', enabled: getSiteState().canGoForward, click: () => goForward() });
  separator();
  template.push({ label: 'درباره مکتب‌خونه', click: () => requestOverlay('about') });

  while (template[template.length - 1]?.type === 'separator') template.pop();
  if (!template.length) return;
  Menu.buildFromTemplate(template).popup({ window: mainWindow });
}

function openExternalSafe(rawUrl) {
  if (typeof rawUrl !== 'string' || rawUrl.length > 4096) return false;
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
    shell.openExternal(url.toString());
    return true;
  } catch {
    return false;
  }
}

function describeError(error) {
  switch (error.description) {
    case 'ERR_INTERNET_DISCONNECTED':
      return 'اتصال اینترنت برقرار نیست. پس از اتصال دوباره تلاش کنید.';
    case 'ERR_NAME_NOT_RESOLVED':
      return 'نشانی سایت پیدا نشد. اتصال شبکه یا DNS را بررسی کنید.';
    case 'ERR_TIMED_OUT':
      return 'اتصال به مکتب‌خونه زمان‌بر شد. دوباره تلاش کنید.';
    case 'ERR_CONNECTION_REFUSED':
    case 'ERR_CONNECTION_RESET':
    case 'ERR_CONNECTION_CLOSED':
      return 'سرور مکتب‌خونه پاسخ نداد. ممکن است سایت موقتاً در دسترس نباشد.';
    case 'ERR_SSL_PROTOCOL_ERROR':
    case 'ERR_CERT_AUTHORITY_INVALID':
    case 'ERR_CERT_DATE_INVALID':
      return 'اتصال امن به مکتب‌خونه برقرار نشد. ممکن است مشکل از شبکه یا سرور سایت باشد.';
    case 'RENDER_PROCESS_GONE':
      return 'نمایش صفحه متوقف شد. صفحه را دوباره بارگذاری کنید.';
    default:
      return 'بارگذاری صفحه ممکن نشد. دوباره تلاش کنید.';
  }
}

function persistWindowState() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const bounds = mainWindow.getNormalBounds();
  settings.updateWindow({
    width: bounds.width,
    height: bounds.height,
    x: bounds.x,
    y: bounds.y,
    maximized: mainWindow.isMaximized(),
  });
  settings.save();
}

function notify(title, body) {
  if (!settings.get().notifications) return;
  if (!Notification.isSupported()) return;
  try {
    new Notification({ title, body, icon: path.join(ASSETS, 'icons', '128x128.png') }).show();
  } catch (error) {
    console.warn(
      '[notification] Could not show notification:',
      error instanceof Error ? error.message : String(error),
    );
  }
}

function updateTray() {
  if (process.env.MK_DISABLE_TRAY === '1') return;
  const enabled = settings.get().trayEnabled;
  if (!enabled) {
    tray?.destroy();
    tray = null;
    return;
  }
  if (tray) return;
  try {
    tray = new Tray(path.join(ASSETS, 'icons', '32x32.png'));
    tray.setToolTip('مکتب‌خونه');
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: 'نمایش مکتب‌خونه', click: showMainWindow },
        {
          label: 'خانه',
          click: () => {
            showMainWindow();
            loadAppUrl(HOME_URL);
          },
        },
        { type: 'separator' },
        {
          label: 'خروج',
          click: () => {
            isQuitting = true;
            app.quit();
          },
        },
      ]),
    );
    tray.on('click', showMainWindow);
  } catch (error) {
    tray = null;
    console.warn(
      '[tray] Could not create tray icon:',
      error instanceof Error ? error.message : String(error),
    );
    settings.applyUserPatch({ trayEnabled: false, closeToTray: false });
    sendToShell('app:toast', {
      kind: 'error',
      message: 'سینی سیستم در این میزکار پشتیبانی نمی‌شود. گزینه غیرفعال شد.',
    });
  }
}

function showMainWindow() {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function getAppState() {
  return {
    appName: 'Maktabkhooneh Desktop',
    version: app.getVersion(),
    versions: {
      electron: process.versions.electron,
      chromium: process.versions.chrome,
      node: process.versions.node,
    },
    platform: process.platform,
    settings: { ...settings.get() },
    history: history.snapshot(),
    site: getSiteState(),
    chrome: { ...CHROME },
    routes: { ...ROUTES },
    maximized: Boolean(mainWindow?.isMaximized()),
    fullscreen: { window: Boolean(mainWindow?.isFullScreen()), html: htmlFullscreen },
    online: typeof net.isOnline === 'function' ? net.isOnline() : true,
    update: updater?.getStatus() ?? {
      phase: 'idle',
      currentVersion: app.getVersion(),
      version: '',
      percent: 0,
      message: '',
      manual: false,
    },
  };
}

function assertShellSender(event) {
  if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) {
    throw new Error('Unauthorized IPC sender');
  }
}

function registerIpc() {
  ipcMain.handle('app:get-state', (event) => {
    assertShellSender(event);
    return getAppState();
  });

  ipcMain.handle('app:get-version', (event) => {
    assertShellSender(event);
    return app.getVersion();
  });

  ipcMain.handle('app:check-updates', (event) => {
    assertShellSender(event);
    if (!updater) return null;
    return updater.check(true);
  });

  ipcMain.handle('app:install-update', (event) => {
    assertShellSender(event);
    updater?.install();
    return true;
  });

  ipcMain.handle('site:command', (event, name) => {
    assertShellSender(event);
    if (typeof name !== 'string') throw new Error('Invalid command');
    switch (name) {
      case 'back':
        return goBack();
      case 'forward':
        return goForward();
      case 'reload':
        return retrySite();
      case 'stop':
        return siteView?.webContents.stop();
      case 'home':
        return loadAppUrl(HOME_URL);
      case 'retry':
        return retrySite();
      case 'fullscreen':
        return toggleWindowFullscreen();
      default:
        throw new Error('Unknown command');
    }
  });

  ipcMain.handle('site:go', (event, target) => {
    assertShellSender(event);
    if (typeof target !== 'string') return false;
    if (Object.hasOwn(ROUTES, target)) {
      return loadAppUrl(ROUTES[target as keyof typeof ROUTES]);
    }
    return loadAppUrl(target);
  });

  ipcMain.handle('site:open-external', (event, url) => {
    assertShellSender(event);
    const target = typeof url === 'string' ? url : getSiteState().url;
    return openExternalSafe(target);
  });

  ipcMain.handle('overlay:set', (event, open) => {
    assertShellSender(event);
    overlayOpen = Boolean(open);
    updateSiteVisibility();
    sendSiteState();
    return overlayOpen;
  });

  ipcMain.handle('settings:update', (event, patch) => {
    assertShellSender(event);
    const applied = settings.applyUserPatch(patch);
    const theme = applied.theme;
    if (theme) {
      nativeTheme.themeSource = theme;
      broadcastTheme();
      mainWindow?.setBackgroundColor(isDark() ? '#0a0e13' : '#f6f3ec');
      applyThemeToView();
    }
    if ('trayEnabled' in applied || 'closeToTray' in applied) updateTray();
    const zoom = applied.zoom;
    if (typeof zoom === 'number') {
      applyZoom();
      sendToShell('app:toast', {
        kind: 'info',
        message: `بزرگ‌نمایی: ${new Intl.NumberFormat('fa-IR', { style: 'percent', maximumFractionDigits: 0 }).format(zoom)}`,
      });
    }
    if (applied.autoUpdate === true) void updater?.check(false);
    sendToShell('app:settings', { ...settings.get() });
    sendToShell('app:state', getAppState());
    return { ...settings.get() };
  });

  ipcMain.handle('history:clear', (event) => {
    assertShellSender(event);
    history.clear();
    sendHistory();
    return true;
  });

  ipcMain.handle('history:remove', (event, url) => {
    assertShellSender(event);
    if (typeof url === 'string') history.remove(url);
    sendHistory();
    return history.snapshot();
  });

  ipcMain.handle('history:open', (event, url) => {
    assertShellSender(event);
    if (typeof url !== 'string' || !isAppUrl(url)) return false;
    return loadAppUrl(url);
  });

  ipcMain.handle('window:minimize', (event) => {
    assertShellSender(event);
    mainWindow?.minimize();
  });

  ipcMain.handle('window:toggle-maximize', (event) => {
    assertShellSender(event);
    if (!mainWindow) return false;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
    return mainWindow.isMaximized();
  });

  ipcMain.handle('window:close', (event) => {
    assertShellSender(event);
    mainWindow?.close();
  });

  ipcMain.handle('window:toggle-fullscreen', (event) => {
    assertShellSender(event);
    toggleWindowFullscreen();
    return Boolean(mainWindow?.isFullScreen());
  });

  ipcMain.handle('app:open-external-site', (event) => {
    assertShellSender(event);
    return openExternalSafe(getSiteState().url || HOME_URL);
  });

  ipcMain.handle('app:open-data-folder', async (event) => {
    assertShellSender(event);
    const error = await shell.openPath(app.getPath('userData'));
    return error || null;
  });

  ipcMain.handle('app:open-downloads-folder', async (event) => {
    assertShellSender(event);
    const error = await shell.openPath(app.getPath('downloads'));
    return error || null;
  });

  ipcMain.handle('app:clear-session', async (event) => {
    assertShellSender(event);
    if (!appSession || !mainWindow) return { cleared: false };
    const { response } = await dialog.showMessageBox(mainWindow, {
      type: 'warning',
      title: 'پاک کردن نشست ورود',
      message: 'همه داده‌های ورود و حافظهٔ محلی سایت پاک شود؟',
      detail:
        'بعد از این کار برای استفاده از دوره‌ها باید دوباره با حساب مکتب‌خونه وارد شوید. تاریخچهٔ اخیر حذف نمی‌شود.',
      buttons: ['پاک کردن و خروج', 'انصراف'],
      defaultId: 1,
      cancelId: 1,
      noLink: true,
    });
    if (response !== 0) return { cleared: false };
    try {
      await appSession.clearStorageData();
      await appSession.clearCache();
      await appSession.clearAuthCache();
    } catch (error) {
      console.error('[session] Failed to clear session:', error);
      return {
        cleared: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
    currentError = null;
    updateSiteVisibility();
    loadAppUrl(HOME_URL);
    return { cleared: true };
  });

  ipcMain.handle('app:quit', (event) => {
    assertShellSender(event);
    isQuitting = true;
    app.quit();
  });
}
