const api = window.maktabApp;

const ICONS = {
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m10 8.5 6 3.5-6 3.5z"/></svg>',
  book: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15.5H6.5A2.5 2.5 0 0 0 4 21z"/><path d="M4 18.5A2.5 2.5 0 0 1 6.5 16H20"/><path d="M8 7h8M8 10.5h5"/></svg>',
  certificate:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="9" r="5.5"/><path d="M8.5 13.5 7 21l5-2.5L17 21l-1.5-7.5"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5 5 19"/></svg>',
  success:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12 2.5 2.5L16 9"/></svg>',
  error:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/></svg>',
  info: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>',
};

const PANEL_IDS = {
  recent: 'recent-overlay',
  continue: 'continue-overlay',
  settings: 'settings-overlay',
  about: 'about-overlay',
};

const PAGE_LABELS = {
  '/': 'خانه',
  '/dashboard': 'داشبورد',
  '/dashboard/courses': 'دوره‌های من',
  '/signin': 'ورود',
};

const ui: Record<string, any> = {};
const state: any = {
  ready: false,
  settings: null,
  history: { items: [], lastLesson: null },
  site: null,
  currentError: null,
  activePanel: null,
  systemDark: window.matchMedia('(prefers-color-scheme: dark)').matches,
  maximized: false,
  versions: null,
  appVersion: '',
  update: null,
  clearHistoryArmed: false,
  clearHistoryTimer: null,
  aboutReturnPanel: null,
};

function $(selector: string, root: ParentNode = document): any {
  return root.querySelector(selector);
}

function $all(selector: string, root: ParentNode = document): any[] {
  return Array.from(root.querySelectorAll(selector));
}

function formatPercent(value) {
  try {
    return new Intl.NumberFormat('fa-IR', { style: 'percent', maximumFractionDigits: 0 }).format(
      value,
    );
  } catch {
    return `${Math.round(value * 100)}٪`;
  }
}

function formatRelative(timestamp) {
  const delta = Math.round((timestamp - Date.now()) / 60000);
  try {
    const relative = new Intl.RelativeTimeFormat('fa', { numeric: 'auto' });
    if (Math.abs(delta) < 60) return relative.format(delta, 'minute');
    const hours = Math.round(delta / 60);
    if (Math.abs(hours) < 24) return relative.format(hours, 'hour');
    const days = Math.round(hours / 24);
    if (Math.abs(days) <= 30) return relative.format(days, 'day');
  } catch {
    // Fall through to an absolute date.
  }
  try {
    return new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium' }).format(new Date(timestamp));
  } catch {
    return '';
  }
}

function describeUrl(rawUrl) {
  if (!rawUrl) return { path: 'maktabkhooneh.org', title: 'مرور مکتب‌خونه' };
  try {
    const url = new URL(rawUrl);
    if (url.hostname === 'accounts.google.com') {
      return { path: 'accounts.google.com', title: 'ورود با گوگل' };
    }
    if (url.protocol === 'http:' || url.protocol === 'https:') {
      const path = `${url.hostname}${decodeURIComponent(url.pathname)}`;
      return { path, title: PAGE_LABELS[url.pathname] || '' };
    }
  } catch {
    // Ignore malformed URLs.
  }
  return { path: 'maktabkhooneh.org', title: '' };
}

function truncate(value, max = 70) {
  if (typeof value !== 'string') return '';
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

function safeError(error) {
  if (error && typeof error.message === 'string') return error.message;
  return 'خطای نامشخص';
}

async function init() {
  cacheElements();
  bindWindowControls();
  bindTopbar();
  bindSidebar();
  bindPanels();
  bindSettings();
  bindErrorView();
  bindHistory();
  bindKeyboard();
  bindNetwork();
  subscribeToMain();

  try {
    const initial = await api.getState();
    applyInitialState(initial);
  } catch (error) {
    pushToast('error', `دریافت وضعیت برنامه ممکن نشد: ${safeError(error)}`);
  }
  state.ready = true;
}

function cacheElements() {
  ui.titlebarPage = $('#titlebar-page');
  ui.statusText = $('#status-text');
  ui.footerStatus = $('#footer-status');
  ui.footerDot = $('#footer-dot');
  ui.btnBack = $('#btn-back');
  ui.btnForward = $('#btn-forward');
  ui.btnReload = $('#btn-reload');
  ui.btnHome = $('#btn-home');
  ui.btnLogin = $('#btn-login');
  ui.btnBrowser = $('#btn-browser');
  ui.btnFullscreen = $('#btn-fullscreen');
  ui.addressTitle = $('#address-title');
  ui.addressPath = $('#address-path');
  ui.loadingSpinner = $('#loading-spinner');
  ui.progressTrack = $('#progress-track');
  ui.errorOverlay = $('#error-overlay');
  ui.errorTitle = $('#error-title');
  ui.errorMessage = $('#error-message');
  ui.errorCode = $('#error-code');
  ui.errorRetry = $('#error-retry');
  ui.errorBrowser = $('#error-browser');
  ui.errorSettings = $('#error-settings');
  ui.recentOverlay = $('#recent-overlay');
  ui.continueOverlay = $('#continue-overlay');
  ui.settingsOverlay = $('#settings-overlay');
  ui.aboutOverlay = $('#about-overlay');
  ui.historyList = $('#history-list');
  ui.historyEmpty = $('#history-empty');
  ui.continueHero = $('#continue-hero');
  ui.continueList = $('#continue-list');
  ui.continueListLabel = $('#continue-list-label');
  ui.continueEmpty = $('#continue-empty');
  ui.toastStack = $('#toast-stack');
  ui.accountButton = $('#account-button');
  ui.recentClear = $('#recent-clear');
  ui.clearHistory = $('#clear-history');
  ui.appVersion = $('#app-version');
  ui.footerVersion = $('#footer-version');
  ui.zoomLabel = $('#zoom-label');
  ui.zoomValue = $('#zoom-value');
  ui.footerZoom = $('#footer-zoom');
  ui.optNotifications = $('#opt-notifications');
  ui.optTray = $('#opt-tray');
  ui.optCloseToTray = $('#opt-close-to-tray');
  ui.optAutoUpdate = $('#opt-auto-update');
  ui.updateStatus = $('#update-status');
  ui.checkUpdates = $('#check-updates');
  ui.installUpdate = $('#install-update');
  ui.closeToTrayRow = $('#close-to-tray-row');
  ui.themeSegmented = $('#theme-segmented');
  ui.settingsVersion = $('#settings-version');
  ui.aboutVersion = $('#about-version');
  ui.versionGrid = $('#version-grid');
}

function applyInitialState(initial) {
  if (!initial || typeof initial !== 'object') return;
  state.settings = initial.settings || state.settings;
  state.history = initial.history || state.history;
  state.site = initial.site || state.site;
  state.currentError = initial.site?.error || null;
  state.maximized = Boolean(initial.maximized);
  state.versions = initial.versions || null;
  state.appVersion = initial.version || '';
  state.update = initial.update || null;
  if (typeof initial.online === 'boolean')
    document.body.classList.toggle('is-offline', !initial.online);
  applyTheme();
  renderAll();
}

function subscribeToMain() {
  api.onState((site) => {
    if (!site || typeof site !== 'object') return;
    const previousUrl = state.site?.url;
    state.site = site;
    state.currentError = site.error || null;
    if (previousUrl !== site.url) state.clearHistoryArmed = false;
    renderSite();
    renderOverlays();
    renderNavActive();
  });

  api.onError((error) => {
    if (!error || typeof error !== 'object') return;
    state.currentError = error;
    renderError();
    renderOverlays();
    renderStatus();
  });

  api.onTheme((payload) => {
    if (payload && typeof payload.dark === 'boolean') {
      state.systemDark = payload.dark;
      applyTheme();
    }
  });

  api.onSettings((settings) => {
    if (!settings) return;
    state.settings = settings;
    applyTheme();
    renderSettings();
  });

  api.onUpdateStatus((status) => {
    if (!status || typeof status !== 'object') return;
    state.update = status;
    renderUpdateStatus();
  });

  api.onHistory((history) => {
    if (!history) return;
    state.history = history;
    renderHistory();
    renderContinue();
  });

  api.onMaximized((maximized) => {
    state.maximized = Boolean(maximized);
    document.body.classList.toggle('is-maximized', state.maximized);
  });

  api.onFullscreen((payload) => {
    const isFull = Boolean(payload?.window || payload?.html);
    document.body.classList.toggle('is-fullscreen', isFull);
  });

  api.onToast((payload) => {
    if (!payload || typeof payload.message !== 'string') return;
    pushToast(
      payload.kind === 'error' ? 'error' : payload.kind === 'success' ? 'success' : 'info',
      payload.message,
    );
  });

  api.onOpenOverlay((name) => {
    if (name === 'settings' || name === 'about') openPanel(name);
  });
}

function applyTheme() {
  const theme = state.settings?.theme || 'system';
  const resolved = theme === 'system' ? (state.systemDark ? 'dark' : 'light') : theme;
  document.documentElement.dataset.theme = resolved;
}

function renderAll() {
  renderSite();
  renderError();
  renderOverlays();
  renderSettings();
  renderHistory();
  renderContinue();
  renderVersions();
  renderStatus();
  renderNavActive();
  document.body.classList.toggle('is-maximized', state.maximized);

  if (state.appVersion) {
    const label = `نسخهٔ ${state.appVersion}`;
    ui.appVersion.textContent = label;
    ui.footerVersion.textContent = `دسکتاپ ${state.appVersion}`;
    ui.settingsVersion.textContent = `مکتب‌خونه دسکتاپ ${state.appVersion}`;
    ui.aboutVersion.textContent = label;
  }
  updateZoomLabels();
}

function renderSite() {
  const site = state.site || {};
  ui.btnBack.disabled = !site.canGoBack;
  ui.btnForward.disabled = !site.canGoForward;

  const loading = Boolean(site.loading);
  ui.loadingSpinner.hidden = !loading;
  ui.progressTrack.hidden = !loading;
  document.body.classList.toggle('is-loading', loading);

  const described = describeUrl(site.url);
  ui.addressTitle.textContent = site.title
    ? truncate(site.title, 82)
    : described.title || (loading ? 'در حال بارگذاری…' : 'مکتب‌خونه');
  ui.addressPath.textContent = described.path;
  ui.titlebarPage.textContent = site.title
    ? truncate(site.title, 48)
    : described.title || 'مرور مکتب‌خونه';
  renderStatus();
}

function renderStatus() {
  const loading = Boolean(state.site?.loading);
  const offline = !navigator.onLine || document.body.classList.contains('is-offline');
  let text = 'آنلاین';
  if (state.currentError) text = 'اتصال برقرار نشد';
  else if (offline) text = 'آفلاین';
  else if (loading) text = 'در حال بارگذاری';

  ui.statusText.textContent = text;
  ui.footerStatus.textContent = state.currentError
    ? 'برای تلاش دوباره، دکمهٔ بارگذاری را بزنید'
    : text;
  ui.footerDot.classList.toggle('is-error', Boolean(state.currentError));
}

function renderError() {
  const error = state.currentError;
  if (!error) {
    ui.errorOverlay.hidden = true;
    return;
  }
  const description = String(error.description || 'ERR_FAILED');
  const online = navigator.onLine && error.online !== false;
  if (!online || description === 'ERR_INTERNET_DISCONNECTED') {
    ui.errorTitle.textContent = 'اتصال اینترنت قطع است';
  } else if (description.startsWith('ERR_SSL') || description.startsWith('ERR_CERT')) {
    ui.errorTitle.textContent = 'اتصال امن برقرار نشد';
  } else if (description === 'ERR_NAME_NOT_RESOLVED') {
    ui.errorTitle.textContent = 'نشانی سایت پیدا نشد';
  } else {
    ui.errorTitle.textContent = 'بارگذاری مکتب‌خونه ممکن نشد';
  }
  ui.errorMessage.textContent = error.message || 'اتصال به مکتب‌خونه برقرار نشد. دوباره تلاش کنید.';
  const code = [`${description} (${error.code ?? '?'})`];
  if (error.url) code.push(error.url);
  ui.errorCode.textContent = code.join('\n');
}

function renderOverlays() {
  for (const [name, id] of Object.entries(PANEL_IDS)) {
    const element = document.getElementById(id);
    if (element) element.hidden = state.activePanel !== name;
  }
  ui.errorOverlay.hidden = Boolean(state.activePanel) || !state.currentError;
  document.body.classList.toggle('has-panel', Boolean(state.activePanel));
}

function renderNavActive() {
  const panelToNav = { recent: 'recent', continue: 'continue', settings: 'settings', about: '' };
  let active = panelToNav[state.activePanel] || '';
  if (!state.activePanel) {
    try {
      const url = new URL(state.site?.url || '');
      const path = url.pathname;
      if (path === '/' || path === '') active = 'home';
      else if (path.startsWith('/dashboard/courses')) active = 'courses';
      else if (path.startsWith('/dashboard')) active = 'continue';
      else if (
        path.startsWith('/lms/') ||
        path.startsWith('/course/') ||
        path.startsWith('/course-preview/')
      )
        active = 'courses';
    } catch {
      active = '';
    }
  }
  for (const button of $all('[data-nav]')) {
    button.classList.toggle('is-active', button.dataset.nav === active);
  }
}

function renderSettings() {
  const settings = state.settings;
  if (!settings) return;

  for (const button of $all('[data-theme-value]', ui.themeSegmented)) {
    button.classList.toggle('is-selected', button.dataset.themeValue === settings.theme);
    button.setAttribute(
      'aria-pressed',
      button.dataset.themeValue === settings.theme ? 'true' : 'false',
    );
  }

  ui.optNotifications.checked = Boolean(settings.notifications);
  ui.optTray.checked = Boolean(settings.trayEnabled);
  ui.optCloseToTray.checked = Boolean(settings.closeToTray);
  ui.optAutoUpdate.checked = Boolean(settings.autoUpdate);
  ui.optCloseToTray.disabled = !settings.trayEnabled;
  ui.closeToTrayRow.style.opacity = settings.trayEnabled ? '' : '0.62';
  renderUpdateStatus();
  updateZoomLabels();
}

function renderUpdateStatus() {
  if (!ui.updateStatus) return;
  const update = state.update;
  if (!update) {
    ui.updateStatus.textContent = 'در حال آماده‌سازی…';
    ui.installUpdate.hidden = true;
    return;
  }

  const percent = Number.isFinite(update.percent) ? Math.round(update.percent) : 0;
  const messages: Record<string, string> = {
    idle: 'برای بررسی بروزرسانی، دکمهٔ زیر را بزنید.',
    checking: 'در حال بررسی بروزرسانی…',
    available: `نسخهٔ ${update.version || 'جدید'} در دسترس است و دانلود می‌شود.`,
    downloading: `در حال دانلود بروزرسانی… ${percent}٪`,
    downloaded: `نسخهٔ ${update.version || 'جدید'} آمادهٔ نصب است.`,
    'not-available': 'برنامه به‌روز است.',
    error: `بررسی بروزرسانی ممکن نشد: ${update.message || 'خطای نامشخص'}`,
    unsupported: update.message || 'بروزرسانی خودکار برای این نسخه در دسترس نیست.',
  };
  ui.updateStatus.textContent = messages[update.phase] || update.message || '';
  ui.checkUpdates.disabled = update.phase === 'checking' || update.phase === 'downloading';
  ui.installUpdate.hidden = update.phase !== 'downloaded';
  ui.installUpdate.disabled = update.phase !== 'downloaded';
}

function updateZoomLabels() {
  const zoom = state.settings?.zoom || 1;
  const label = formatPercent(zoom);
  ui.zoomValue.textContent = label;
  ui.zoomLabel.textContent = label;
  ui.footerZoom.textContent = label;
}

function renderHistory() {
  const items = Array.isArray(state.history?.items) ? state.history.items : [];
  ui.historyList.textContent = '';
  ui.historyEmpty.hidden = items.length > 0;
  ui.recentClear.disabled = items.length === 0;

  for (const entry of items) {
    const row = document.createElement('div');
    row.className = 'history-item';
    row.tabIndex = 0;
    row.setAttribute('role', 'button');
    row.setAttribute('aria-label', entry.title || entry.url);

    const icon = document.createElement('span');
    icon.className = `history-icon kind-${entry.kind || 'lesson'}`;
    icon.innerHTML =
      ICONS[
        entry.kind === 'course' ? 'book' : entry.kind === 'certificate' ? 'certificate' : 'play'
      ];

    const copy = document.createElement('span');
    copy.className = 'history-copy';
    const title = document.createElement('span');
    title.className = 'history-title';
    title.textContent = entry.title || describeUrl(entry.url).path || 'صفحهٔ مکتب‌خونه';
    const meta = document.createElement('span');
    meta.className = 'history-meta';
    meta.textContent = describeUrl(entry.url).path;
    copy.append(title, meta);

    const time = document.createElement('span');
    time.className = 'history-time';
    time.textContent = formatRelative(entry.visitedAt);

    const remove = document.createElement('button');
    remove.className = 'history-remove';
    remove.type = 'button';
    remove.title = 'حذف از تاریخچه';
    remove.setAttribute('aria-label', 'حذف از تاریخچه');
    remove.innerHTML = ICONS.close;
    remove.addEventListener('click', async (event) => {
      event.stopPropagation();
      try {
        state.history = (await api.removeHistory(entry.url)) || state.history;
        renderHistory();
        renderContinue();
      } catch (error) {
        pushToast('error', `حذف مورد ممکن نشد: ${safeError(error)}`);
      }
    });

    row.append(icon, copy, time, remove);
    row.addEventListener('click', () => openHistoryEntry(entry));
    row.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        openHistoryEntry(entry);
      }
    });
    ui.historyList.append(row);
  }
}

function renderContinue() {
  const items = Array.isArray(state.history?.items) ? state.history.items : [];
  const lessons = items.filter((item) => item.kind === 'lesson');
  let last = state.history?.lastLesson || lessons[0] || null;
  if (last && !last.title && !last.url) last = null;

  ui.continueHero.textContent = '';
  ui.continueList.textContent = '';
  ui.continueEmpty.hidden = Boolean(last);
  ui.continueListLabel.hidden = !last || lessons.length <= 1;

  if (!last) {
    return;
  }

  const hero = document.createElement('div');
  hero.className = 'continue-hero';
  const heroIcon = document.createElement('span');
  heroIcon.className = 'hero-icon';
  heroIcon.innerHTML = ICONS.play;
  const copy = document.createElement('div');
  copy.className = 'hero-copy';
  const eyebrow = document.createElement('span');
  eyebrow.className = 'hero-eyebrow';
  eyebrow.textContent = 'آخرین درس';
  const title = document.createElement('h2');
  title.textContent = last.title || describeUrl(last.url).path;
  const meta = document.createElement('p');
  meta.textContent = `${describeUrl(last.url).path} · ${formatRelative(last.visitedAt)}`;
  copy.append(eyebrow, title, meta);

  const actions = document.createElement('div');
  actions.className = 'hero-actions';
  const resume = document.createElement('button');
  resume.className = 'hero-btn primary';
  resume.type = 'button';
  resume.textContent = 'ادامهٔ یادگیری';
  resume.addEventListener('click', () => openHistoryEntry(last));
  const dashboard = document.createElement('button');
  dashboard.className = 'hero-btn';
  dashboard.type = 'button';
  dashboard.textContent = 'داشبورد دوره‌ها';
  dashboard.addEventListener('click', () => navigateTo('dashboard'));
  actions.append(resume, dashboard);

  hero.append(heroIcon, copy, actions);
  ui.continueHero.append(hero);

  const remaining = lessons.filter((item) => item.url !== last.url).slice(0, 6);
  for (const entry of remaining) {
    ui.continueList.append(buildLessonRow(entry));
  }
}

function buildLessonRow(entry) {
  const row = document.createElement('div');
  row.className = 'history-item';
  row.tabIndex = 0;
  row.setAttribute('role', 'button');
  row.setAttribute('aria-label', entry.title || entry.url);

  const icon = document.createElement('span');
  icon.className = 'history-icon';
  icon.innerHTML = ICONS.play;

  const copy = document.createElement('span');
  copy.className = 'history-copy';
  const title = document.createElement('span');
  title.className = 'history-title';
  title.textContent = entry.title || describeUrl(entry.url).path;
  const meta = document.createElement('span');
  meta.className = 'history-meta';
  meta.textContent = describeUrl(entry.url).path;
  copy.append(title, meta);

  const time = document.createElement('span');
  time.className = 'history-time';
  time.textContent = formatRelative(entry.visitedAt);

  row.append(icon, copy, time);
  row.addEventListener('click', () => openHistoryEntry(entry));
  row.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openHistoryEntry(entry);
    }
  });
  return row;
}

function renderVersions() {
  if (!ui.versionGrid) return;
  ui.versionGrid.textContent = '';
  const versions = state.versions || {};
  const entries = [
    ['Electron', versions.electron],
    ['Chromium', versions.chromium],
    ['Node.js', versions.node],
  ];
  for (const [label, value] of entries) {
    if (!value) continue;
    const item = document.createElement('div');
    item.className = 'version-item';
    const name = document.createElement('span');
    name.textContent = label;
    const version = document.createElement('strong');
    version.textContent = String(value);
    item.append(name, version);
    ui.versionGrid.append(item);
  }
}

async function openPanel(name) {
  if (!PANEL_IDS[name]) return;
  if (state.activePanel === name) {
    await closePanel();
    return;
  }
  if (name === 'about' && state.activePanel === 'settings') {
    state.aboutReturnPanel = 'settings';
  } else if (name !== 'about') {
    state.aboutReturnPanel = null;
  }
  try {
    await api.setOverlayOpen(true);
  } catch (error) {
    pushToast('error', `باز کردن پنل ممکن نشد: ${safeError(error)}`);
    return;
  }
  state.activePanel = name;
  renderOverlays();
  renderNavActive();
  if (name === 'recent') renderHistory();
  if (name === 'continue') renderContinue();
  if (name === 'settings') renderSettings();
  if (name === 'about') renderVersions();
  const closeButton = $('.panel-close', document.getElementById(PANEL_IDS[name]));
  closeButton?.focus({ preventScroll: true });
}

async function closePanel() {
  if (!state.activePanel) return;
  if (state.activePanel === 'about' && state.aboutReturnPanel) {
    state.activePanel = state.aboutReturnPanel;
    state.aboutReturnPanel = null;
    renderOverlays();
    renderNavActive();
    const closeButton = $('.panel-close', document.getElementById(PANEL_IDS[state.activePanel]));
    closeButton?.focus({ preventScroll: true });
    return;
  }
  state.activePanel = null;
  state.aboutReturnPanel = null;
  renderOverlays();
  renderNavActive();
  try {
    await api.setOverlayOpen(false);
  } catch (error) {
    pushToast('error', `بستن پنل ممکن نشد: ${safeError(error)}`);
  }
}

async function navigateTo(target) {
  state.activePanel = null;
  renderOverlays();
  renderNavActive();
  try {
    await api.setOverlayOpen(false);
    await api.go(target);
  } catch (error) {
    pushToast('error', `باز کردن صفحه ممکن نشد: ${safeError(error)}`);
  }
}

async function openHistoryEntry(entry) {
  state.activePanel = null;
  renderOverlays();
  renderNavActive();
  try {
    await api.setOverlayOpen(false);
    const opened = await api.openHistory(entry.url);
    if (!opened) pushToast('error', 'این نشانی قابل باز کردن نیست.');
  } catch (error) {
    pushToast('error', `باز کردن صفحه ممکن نشد: ${safeError(error)}`);
  }
}

function bindWindowControls() {
  $('#win-close').addEventListener('click', () => api.close());
  $('#win-min').addEventListener('click', () => api.minimize());
  $('#win-max').addEventListener('click', async () => {
    const maximized = await api.toggleMaximize();
    state.maximized = Boolean(maximized);
    document.body.classList.toggle('is-maximized', state.maximized);
  });
  $('.titlebar-drag').addEventListener('dblclick', async () => {
    const maximized = await api.toggleMaximize();
    state.maximized = Boolean(maximized);
    document.body.classList.toggle('is-maximized', state.maximized);
  });
}

function bindTopbar() {
  ui.btnBack.addEventListener('click', () => api.back());
  ui.btnForward.addEventListener('click', () => api.forward());
  ui.btnReload.addEventListener('click', () => api.reload());
  ui.btnHome.addEventListener('click', () => navigateTo('home'));
  ui.btnLogin.addEventListener('click', () => navigateTo('signin'));
  ui.btnBrowser.addEventListener('click', () => api.openCurrentInBrowser());
  ui.btnFullscreen.addEventListener('click', () => api.toggleFullscreen());
}

function bindSidebar() {
  $('#brand-home').addEventListener('click', () => navigateTo('home'));
  ui.accountButton.addEventListener('click', () => navigateTo('signin'));
  for (const button of $all('[data-nav]')) {
    button.addEventListener('click', () => {
      const target = button.dataset.nav;
      if (target === 'home' || target === 'courses') {
        navigateTo(target);
        return;
      }
      if (PANEL_IDS[target]) openPanel(target);
    });
  }
  $('#content').addEventListener('click', (event) => {
    const button = event.target.closest('[data-go]');
    if (button) navigateTo(button.dataset.go);
  });
}

function bindPanels() {
  for (const closeButton of $all('[data-close-panel]')) {
    closeButton.addEventListener('click', () => closePanel());
  }
}

function bindSettings() {
  for (const button of $all('[data-theme-value]', ui.themeSegmented)) {
    button.addEventListener('click', () => patchSettings({ theme: button.dataset.themeValue }));
  }

  $('#zoom-out').addEventListener('click', () => {
    const zoom = Math.max(0.5, Math.round(((state.settings?.zoom || 1) - 0.1) * 100) / 100);
    patchSettings({ zoom });
  });
  $('#zoom-in').addEventListener('click', () => {
    const zoom = Math.min(2, Math.round(((state.settings?.zoom || 1) + 0.1) * 100) / 100);
    patchSettings({ zoom });
  });
  $('#zoom-reset').addEventListener('click', () => patchSettings({ zoom: 1 }));

  ui.optNotifications.addEventListener('change', () =>
    patchSettings({ notifications: ui.optNotifications.checked }),
  );
  ui.optTray.addEventListener('change', () => patchSettings({ trayEnabled: ui.optTray.checked }));
  ui.optCloseToTray.addEventListener('change', () =>
    patchSettings({ closeToTray: ui.optCloseToTray.checked }),
  );
  ui.optAutoUpdate.addEventListener('change', () =>
    patchSettings({ autoUpdate: ui.optAutoUpdate.checked }),
  );
  ui.checkUpdates.addEventListener('click', async () => {
    ui.checkUpdates.disabled = true;
    try {
      const status = await api.checkForUpdates();
      if (status) {
        state.update = status;
        renderUpdateStatus();
      }
    } catch (error) {
      pushToast('error', `بررسی بروزرسانی ممکن نشد: ${safeError(error)}`);
    } finally {
      ui.checkUpdates.disabled = false;
    }
  });
  ui.installUpdate.addEventListener('click', async () => {
    try {
      await api.installUpdate();
    } catch (error) {
      pushToast('error', `نصب بروزرسانی ممکن نشد: ${safeError(error)}`);
    }
  });

  $('#clear-session').addEventListener('click', async () => {
    try {
      const result = await api.clearSession();
      if (result?.cleared) {
        await closePanel();
        pushToast('success', 'نشست ورود پاک شد. برای ادامه دوباره وارد شوید.');
      } else if (result?.error) {
        pushToast('error', `پاک کردن نشست ممکن نشد: ${result.error}`);
      }
    } catch (error) {
      pushToast('error', `پاک کردن نشست ممکن نشد: ${safeError(error)}`);
    }
  });

  const clearHistory = () => armClearHistory(ui.clearHistory, 'پاک کردن تاریخچه');
  $('#clear-history').addEventListener('click', clearHistory);

  $('#open-data').addEventListener('click', async () => {
    const error = await api.openDataFolder();
    if (error) pushToast('error', `باز کردن پوشه ممکن نشد: ${error}`);
  });
  $('#open-downloads').addEventListener('click', async () => {
    const error = await api.openDownloadsFolder();
    if (error) pushToast('error', `باز کردن پوشه ممکن نشد: ${error}`);
  });
  $('#open-about').addEventListener('click', () => openPanel('about'));

  $('#about-website').addEventListener('click', () =>
    api.openExternal('https://maktabkhooneh.org/'),
  );
  $('#about-data').addEventListener('click', async () => {
    const error = await api.openDataFolder();
    if (error) pushToast('error', `باز کردن پوشه ممکن نشد: ${error}`);
  });
}

function bindErrorView() {
  ui.errorRetry.addEventListener('click', () => api.retry());
  ui.errorBrowser.addEventListener('click', () => {
    if (state.currentError?.url && /^https?:/i.test(state.currentError.url)) {
      api.openExternal(state.currentError.url);
    } else {
      api.openCurrentInBrowser();
    }
  });
  ui.errorSettings.addEventListener('click', () => openPanel('settings'));
}

function bindHistory() {
  ui.recentClear.addEventListener('click', () =>
    armClearHistory(ui.recentClear, 'پاک کردن تاریخچه'),
  );
}

function bindKeyboard() {
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && state.activePanel) {
      event.preventDefault();
      closePanel();
    }
  });
}

function bindNetwork() {
  const update = () => {
    document.body.classList.toggle('is-offline', !navigator.onLine);
    renderStatus();
  };
  window.addEventListener('online', update);
  window.addEventListener('offline', update);
  update();
}

async function patchSettings(patch) {
  try {
    const updated = await api.updateSettings(patch);
    if (updated) {
      state.settings = updated;
      applyTheme();
      renderSettings();
    }
  } catch (error) {
    pushToast('error', `ذخیرهٔ تنظیمات ممکن نشد: ${safeError(error)}`);
  }
}

function armClearHistory(button, label) {
  if (!state.clearHistoryArmed) {
    state.clearHistoryArmed = true;
    button.textContent = 'برای تأیید دوباره بزنید';
    clearTimeout(state.clearHistoryTimer);
    state.clearHistoryTimer = setTimeout(() => {
      state.clearHistoryArmed = false;
      button.textContent = label;
    }, 3200);
    return;
  }
  clearTimeout(state.clearHistoryTimer);
  state.clearHistoryArmed = false;
  button.textContent = label;
  api
    .clearHistory()
    .then(() => {
      state.history = { items: [], lastLesson: null };
      renderHistory();
      renderContinue();
      pushToast('success', 'تاریخچهٔ اخیر پاک شد.');
    })
    .catch((error) => pushToast('error', `پاک کردن تاریخچه ممکن نشد: ${safeError(error)}`));
}

function pushToast(kind, message) {
  const toast = document.createElement('div');
  toast.className = `toast ${kind}`;
  const icon = document.createElement('span');
  icon.className = 'toast-icon';
  icon.innerHTML = ICONS[kind === 'success' ? 'success' : kind === 'error' ? 'error' : 'info'];
  const text = document.createElement('span');
  text.textContent = message;
  toast.append(icon, text);
  ui.toastStack.append(toast);
  setTimeout(() => {
    toast.classList.add('is-leaving');
    setTimeout(() => toast.remove(), 200);
  }, 4200);
}

init();

export {};
