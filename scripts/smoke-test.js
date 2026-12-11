'use strict';

/**
 * Desktop shell smoke test.
 *
 * Launches an isolated instance (temporary profile), exercises the custom shell,
 * overlays, theme, zoom, resize, minimize, maximize and error handling, then
 * verifies persistence across a restart. Network-dependent steps are reported as
 * skipped when the Maktabkhooneh origin is unreachable.
 *
 * Run: pnpm test:smoke
 */

const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron, chromium } = require('playwright-core');

const ROOT = path.join(__dirname, '..');
const ARTIFACTS = path.join(ROOT, 'test-artifacts');
const DEBUG_PORT = 9335;
const checks = [];
const consoleErrors = [];
const report = { startedAt: new Date().toISOString(), checks };

function check(name, passed, detail, skipped = false) {
  checks.push({ name, passed: Boolean(passed), skipped, detail });
  const tag = skipped ? 'SKIP' : passed ? 'PASS' : 'FAIL';
  console.log(`${tag}  ${name}${detail !== undefined ? `  ${JSON.stringify(detail)}` : ''}`);
}

function launch(profile) {
  return electron.launch({
    args: ['.', `--remote-debugging-port=${DEBUG_PORT}`],
    cwd: ROOT,
    env: {
      ...process.env,
      MK_USER_DATA_DIR: profile,
      MK_DISABLE_TRAY: '1',
      MK_ALLOW_MULTIPLE: '1',
      MK_TEST_ALLOW_LOCAL: '1',
    },
  });
}

async function state(page) {
  return page.evaluate(() => window.maktabApp.getState());
}

async function main() {
  fs.mkdirSync(ARTIFACTS, { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'mk-smoke-profile-'));
  report.profile = profile;

  const localServer = http.createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(
      '<!doctype html><html><head><title>Smoke Test Page</title></head><body><h1>smoke</h1></body></html>',
    );
  });
  await new Promise((resolve) => localServer.listen(0, '127.0.0.1', resolve));
  const localUrl = `http://127.0.0.1:${localServer.address().port}/`;
  report.localUrl = localUrl;

  let app = await launch(profile);
  let shell = await app.firstWindow();
  const attachLogs = (page, label) => {
    page.on('pageerror', (error) => consoleErrors.push(`${label}: ${error.message}`));
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(`${label} console: ${message.text()}`);
    });
  };
  attachLogs(shell, 'shell');
  app.process().stderr?.on('data', (chunk) => {
    const text = chunk.toString();
    if (/Unhandled|uncaught|TypeError|ReferenceError/i.test(text))
      consoleErrors.push(`main: ${text.trim()}`);
  });

  try {
    await shell.waitForSelector('.nav-item', { timeout: 20000 });
    await shell.waitForTimeout(1500);

    check('Shell window opens', (await shell.title()).includes('مکتب'), await shell.title());

    const navLabels = await shell.$$eval('.nav-item', (nodes) =>
      nodes.map((node) => node.textContent.trim()),
    );
    check(
      'Sidebar exposes all required destinations',
      ['خانه', 'دوره‌های من', 'ادامهٔ یادگیری', 'اخیراً دیده‌شده', 'تنظیمات'].every((label) =>
        navLabels.some((value) => value.includes(label)),
      ),
      navLabels,
    );

    const initial = await state(shell);
    report.initialState = {
      version: initial.version,
      chrome: initial.chrome,
      settings: initial.settings,
      siteUrl: initial.site?.url,
      siteError: initial.site?.error?.description || null,
    };
    check(
      'Preload bridge returns application state',
      Boolean(initial.version && initial.chrome && initial.settings),
      initial.version,
    );
    check(
      'Native layout reserves the documented chrome sizes',
      initial.chrome.sidebar === 76 &&
        initial.chrome.titlebar === 38 &&
        initial.chrome.topbar === 56 &&
        initial.chrome.statusbar === 26,
      initial.chrome,
    );

    const windowInfo = await app.evaluate(({ BrowserWindow }) => {
      const window = BrowserWindow.getAllWindows()[0];
      return {
        bounds: window.getContentBounds(),
        viewBounds: window.contentView.children[0]?.getBounds?.(),
        viewChildren: window.contentView.children.length,
        viewMethods: window.contentView.children[0]
          ? Object.getOwnPropertyNames(Object.getPrototypeOf(window.contentView.children[0]))
          : [],
      };
    });
    report.windowInfo = {
      ...windowInfo,
      viewMethods: windowInfo.viewMethods.filter((name) => /visible|bounds/i.test(name)),
    };
    check(
      'WebContentsView fills the main content region',
      windowInfo.viewChildren === 1 && windowInfo.viewBounds.y === 94,
      windowInfo.viewBounds,
    );

    // Load a deterministic local page so zoom can be verified without relying
    // on the live site being reachable.
    await shell.evaluate((url) => window.maktabApp.go(url), localUrl);
    await shell.waitForTimeout(1200);

    // Settings overlay -----------------------------------------------------
    await shell.click('[data-nav="settings"]');
    await shell.waitForSelector('#settings-overlay:not([hidden])', { timeout: 5000 });
    check('Settings overlay opens', await shell.isVisible('#settings-overlay'));
    await shell.screenshot({ path: path.join(ARTIFACTS, 'shell-settings-dark.png') });

    await shell.click('[data-theme-value="light"]');
    await shell.waitForTimeout(700);
    const lightTheme = await shell.evaluate(() => document.documentElement.dataset.theme);
    const nativeTheme = await app.evaluate(({ nativeTheme }) => nativeTheme.themeSource);
    check(
      'Light theme applies to shell and native theme',
      lightTheme === 'light' && nativeTheme === 'light',
      { lightTheme, nativeTheme },
    );
    await shell.screenshot({ path: path.join(ARTIFACTS, 'shell-settings-light.png') });

    const zoomToast = await shell.evaluate(async () => {
      const updated = await window.maktabApp.updateSettings({ zoom: 1.2 });
      await new Promise((resolve) => setTimeout(resolve, 300));
      return { zoom: updated.zoom, toast: document.querySelector('.toast')?.textContent || '' };
    });
    const zoomFactors = await app.evaluate(({ webContents }) => {
      return webContents
        .getAllWebContents()
        .filter((contents) => !/^(file:|app:)/.test(contents.getURL()))
        .map((contents) => ({ url: contents.getURL(), zoom: contents.getZoomFactor() }));
    });
    check(
      'Zoom setting applies to the web view and shows a toast',
      zoomToast.zoom === 1.2 &&
        zoomToast.toast.includes('۱۲۰') &&
        zoomFactors.every((entry) => Math.abs(entry.zoom - 1.2) < 0.01),
      { zoomToast, zoomFactors },
    );

    await shell.evaluate(() => window.maktabApp.updateSettings({ zoom: 1, theme: 'dark' }));
    await shell.waitForTimeout(400);
    await shell.click('#settings-overlay [data-close-panel]');
    await shell.waitForTimeout(500);
    check('Settings overlay closes', !(await shell.isVisible('#settings-overlay')));

    // Maximize / restore ---------------------------------------------------
    await shell.click('#win-max');
    await shell.waitForTimeout(1200);
    const maximized = await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].isMaximized(),
    );
    check('Window maximizes via the custom title bar', maximized === true, maximized);
    await shell.click('#win-max');
    await shell.waitForTimeout(1000);
    const restored = await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].isMaximized(),
    );
    check('Window restores from maximize', restored === false, restored);

    // Resize / minimize ----------------------------------------------------
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0].setSize(1120, 760);
    });
    await shell.waitForTimeout(900);
    const resized = await app.evaluate(({ BrowserWindow }) => {
      const window = BrowserWindow.getAllWindows()[0];
      return {
        content: window.getContentBounds(),
        view: window.contentView.children[0]?.getBounds?.(),
      };
    });
    check(
      'Window resizing updates the embedded site layout',
      Math.abs(resized.content.width - 1120) <= 2 &&
        Math.abs(resized.content.height - 760) <= 2 &&
        Math.abs(resized.view.width - 1044) <= 2 &&
        Math.abs(resized.view.height - 640) <= 2,
      resized,
    );

    await shell.click('#win-min');
    await shell.waitForTimeout(900);
    const minimized = await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].isMinimized(),
    );
    check('Window minimizes via the custom title bar', minimized === true, minimized);
    await app.evaluate(({ BrowserWindow }) => {
      const window = BrowserWindow.getAllWindows()[0];
      window.restore();
      window.focus();
    });
    await shell.waitForTimeout(700);
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0].setSize(1280, 840);
    });
    await shell.waitForTimeout(500);

    // Deterministic navigation error --------------------------------------
    await shell.evaluate(() => window.maktabApp.go('https://no-such-host.maktabkhooneh.org/'));
    let errorVisible = false;
    for (let attempt = 0; attempt < 90; attempt += 1) {
      if (await shell.isVisible('#error-overlay')) {
        errorVisible = true;
        break;
      }
      await shell.waitForTimeout(250);
    }
    const errorText = errorVisible ? await shell.textContent('#error-code') : '';
    check(
      'Unreachable trusted host shows the custom error state',
      errorVisible && /ERR_/.test(errorText),
      errorText,
    );
    await shell.screenshot({ path: path.join(ARTIFACTS, 'shell-error.png') });

    await shell.click('#error-settings');
    await shell.waitForSelector('#settings-overlay:not([hidden])', { timeout: 5000 });
    check(
      'Settings remain reachable while a load error is shown',
      await shell.isVisible('#settings-overlay'),
    );
    await shell.click('#settings-overlay [data-close-panel]');
    await shell.waitForTimeout(300);
    check('Error state returns after closing settings', await shell.isVisible('#error-overlay'));

    // Live site + history --------------------------------------------------
    await shell.evaluate(() => window.maktabApp.go('https://maktabkhooneh.org/'));
    let live = false;
    for (let attempt = 0; attempt < 60; attempt += 1) {
      const current = await state(shell);
      if (current.site?.url?.startsWith('https://maktabkhooneh.org') && !current.site.error) {
        live = true;
        break;
      }
      await shell.waitForTimeout(500);
    }
    const liveState = await state(shell);
    report.live = {
      live,
      url: liveState.site?.url,
      error: liveState.site?.error?.description || null,
      title: liveState.site?.title,
    };
    if (!live) {
      check(
        'Live Maktabkhooneh homepage loads',
        false,
        liveState.site?.error || 'origin unreachable',
        true,
      );
    } else {
      check('Live Maktabkhooneh homepage loads', true, liveState.site.url);
      check('Shell shows the live page title', Boolean(liveState.site.title), liveState.site.title);

      const browser = await chromium.connectOverCDP(`http://127.0.0.1:${DEBUG_PORT}`);
      const pages = browser.contexts().flatMap((context) => context.pages());
      const sitePage = pages.find((page) => page.url().startsWith('https://maktabkhooneh.org'));
      if (sitePage) {
        const courseHref = await sitePage.evaluate(() => {
          const link = document.querySelector('a[href*="/course/"]');
          return link ? link.href : null;
        });
        report.courseHref = courseHref;
        if (courseHref) {
          await shell.evaluate((href) => window.maktabApp.go(href), courseHref);
          await shell.waitForTimeout(3500);
          const afterCourse = await state(shell);
          const recorded = afterCourse.history.items.some((item) => item.kind === 'course');
          check(
            'Course navigation is recorded in recently viewed',
            recorded,
            afterCourse.history.items.slice(0, 3),
          );

          await shell.click('[data-nav="recent"]');
          await shell.waitForSelector('#recent-overlay:not([hidden])', { timeout: 5000 });
          const historyCount = await shell.$$eval(
            '#history-list .history-item',
            (nodes) => nodes.length,
          );
          check('Recently viewed overlay lists the visited course', historyCount > 0, historyCount);
          await shell.screenshot({ path: path.join(ARTIFACTS, 'shell-recent.png') });
          await shell.click('#recent-overlay [data-close-panel]');
          await shell.waitForTimeout(300);
        } else {
          check('Course link found on homepage', false, 'no course anchor', true);
        }
      } else {
        check('Site page target available over CDP', false, 'not found', true);
      }
    }

    // Continue + about -----------------------------------------------------
    await shell.click('[data-nav="continue"]');
    await shell.waitForSelector('#continue-overlay:not([hidden])', { timeout: 5000 });
    check(
      'Continue learning shows real history or a clear empty state',
      (await shell.isVisible('#continue-hero .continue-hero')) ||
        (await shell.isVisible('#continue-empty')),
    );
    await shell.screenshot({ path: path.join(ARTIFACTS, 'shell-continue.png') });
    await shell.click('#continue-overlay [data-close-panel]');
    await shell.waitForTimeout(300);

    await shell.click('[data-nav="settings"]');
    await shell.waitForSelector('#settings-overlay:not([hidden])', { timeout: 5000 });
    await shell.click('#open-about');
    await shell.waitForSelector('#about-overlay:not([hidden])', { timeout: 5000 });
    const versionItems = await shell.$$eval('#version-grid .version-item', (nodes) => nodes.length);
    check(
      'About panel lists Electron, Chromium and Node versions',
      versionItems === 3,
      versionItems,
    );
    await shell.screenshot({ path: path.join(ARTIFACTS, 'shell-about.png') });
    await shell.click('#about-overlay [data-close-panel]');
    await shell.click('#settings-overlay [data-close-panel]');
    await shell.waitForTimeout(500);

    const beforeClose = await state(shell);
    report.beforeClose = {
      lastUrl: beforeClose.settings.lastUrl,
      theme: beforeClose.settings.theme,
      zoom: beforeClose.settings.zoom,
    };
    check(
      'Preferences persist in main-process state',
      beforeClose.settings.zoom === 1 && beforeClose.settings.theme === 'dark',
      beforeClose.settings,
    );

    await shell
      .evaluate(() => {
        void window.maktabApp.close();
      })
      .catch(() => {});
    await app.waitForEvent('close', { timeout: 10000 }).catch(() => {});
  } catch (error) {
    report.error = String(error?.stack || error);
    check('Smoke run completed without exceptions', false, String(error?.message || error));
  } finally {
    await app.close().catch(() => {});
  }
  await new Promise((resolve) => localServer.close(resolve));

  // Restart persistence ----------------------------------------------------
  const settingsFile = path.join(profile, 'settings.json');
  const persisted = fs.existsSync(settingsFile)
    ? JSON.parse(fs.readFileSync(settingsFile, 'utf8'))
    : null;
  report.persistedSettings = persisted
    ? {
        theme: persisted.theme,
        zoom: persisted.zoom,
        window: persisted.window,
        lastUrl: persisted.lastUrl,
      }
    : null;
  check(
    'Settings file written with saved preferences',
    persisted?.theme === 'dark' && persisted?.zoom === 1 && persisted?.window?.width >= 900,
    report.persistedSettings,
  );

  app = await launch(profile);
  shell = await app.firstWindow();
  try {
    await shell.waitForSelector('.nav-item', { timeout: 20000 });
    const restoredState = await shell.evaluate(() => window.maktabApp.getState());
    const restoredTheme = await shell.evaluate(() => document.documentElement.dataset.theme);
    report.restored = {
      theme: restoredTheme,
      zoom: restoredState.settings.zoom,
      lastUrl: restoredState.settings.lastUrl,
      window: restoredState.settings.window,
    };
    check(
      'Preferences restore after an application restart',
      restoredState.settings.zoom === 1 && restoredTheme === 'dark',
      report.restored,
    );
    await shell.screenshot({ path: path.join(ARTIFACTS, 'shell-restored.png') });
  } catch (error) {
    report.restartError = String(error?.stack || error);
    check('Application restarts cleanly', false, String(error?.message || error));
  } finally {
    await app.close().catch(() => {});
  }

  report.consoleErrors = consoleErrors;
  check(
    'No renderer or main-process exceptions were logged',
    consoleErrors.length === 0,
    consoleErrors.slice(0, 6),
  );
  report.finishedAt = new Date().toISOString();
  report.passed = checks.every((entry) => entry.passed || entry.skipped);
  fs.writeFileSync(
    path.join(ARTIFACTS, 'smoke-report.json'),
    `${JSON.stringify(report, null, 2)}\n`,
  );
  console.log(`\nReport: ${path.join(ARTIFACTS, 'smoke-report.json')}`);
  if (!report.passed) process.exitCode = 1;
}

main();
