'use strict';

/**
 * Dependency-free unit tests for pure main-process modules.
 * Run: pnpm test:unit
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  SettingsStore,
  isTrustedUrl,
  sanitizeUserPatch,
  DEFAULT_SETTINGS,
} = require('../dist/main/settings.js');
const { HistoryStore, classifyUrl } = require('../dist/main/history.js');

let passed = 0;
const failures = [];
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`PASS  ${name}`);
  } catch (error) {
    failures.push({ name, error });
    console.error(`FAIL  ${name}\n      ${error.message}`);
  }
}

function tempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('trusted URL allowlist accepts the site and subdomains', () => {
  assert.equal(isTrustedUrl('https://maktabkhooneh.org/'), true);
  assert.equal(isTrustedUrl('https://maktabkhooneh.org/course/example/'), true);
  assert.equal(isTrustedUrl('https://cdn.maktabkhooneh.org/videos/a.mp4'), true);
  assert.equal(isTrustedUrl('https://media1.maktabkhooneh.org/img.png'), true);
});

test('trusted URL allowlist rejects lookalikes and insecure URLs', () => {
  assert.equal(isTrustedUrl('http://maktabkhooneh.org/'), false);
  assert.equal(isTrustedUrl('https://maktabkhooneh.org.evil.example/'), false);
  assert.equal(isTrustedUrl('https://evil.example/maktabkhooneh.org'), false);
  assert.equal(isTrustedUrl('https://maktabkhooneh.org@evil.example/'), false);
  assert.equal(isTrustedUrl('javascript:alert(1)'), false);
  assert.equal(isTrustedUrl('file:///etc/passwd'), false);
  assert.equal(isTrustedUrl(''), false);
  assert.equal(isTrustedUrl(null), false);
  assert.equal(isTrustedUrl(`https://maktabkhooneh.org/${'a'.repeat(3000)}`), false);
});

test('user preference patch only accepts known keys and valid values', () => {
  const clean = sanitizeUserPatch({
    theme: 'light',
    zoom: 9,
    notifications: 0,
    trayEnabled: 'yes',
    closeToTray: true,
    autoUpdate: false,
    restoreLastPage: false,
    lastUrl: 'https://maktabkhooneh.org/dashboard/',
    window: { width: 5000, height: 5000 },
    authToken: 'stolen',
    __proto__: { polluted: true },
  });
  assert.deepEqual(clean, {
    theme: 'light',
    zoom: 2,
    notifications: false,
    trayEnabled: true,
    closeToTray: true,
    autoUpdate: false,
    restoreLastPage: false,
    lastUrl: 'https://maktabkhooneh.org/dashboard/',
  });
  assert.equal(sanitizeUserPatch({ theme: 'neon' }).theme, undefined);
  assert.equal(sanitizeUserPatch({ zoom: Number.NaN }).zoom, undefined);
  assert.equal(sanitizeUserPatch({ autoUpdate: true }).autoUpdate, true);
  assert.equal(sanitizeUserPatch({ lastUrl: 'https://evil.example/' }).lastUrl, undefined);
  assert.deepEqual(sanitizeUserPatch(null), {});
  assert.deepEqual(sanitizeUserPatch([]), {});
});

test('settings store persists preferences with owner-only permissions', () => {
  const directory = tempDir('mk-settings-');
  const file = path.join(directory, 'settings.json');
  const store = new SettingsStore(file);
  assert.deepEqual(store.get(), JSON.parse(JSON.stringify(DEFAULT_SETTINGS)));
  assert.equal(DEFAULT_SETTINGS.autoUpdate, true);
  store.applyUserPatch({ theme: 'dark', zoom: 1.2, notifications: false });
  store.updateWindow({ width: 1440, height: 900, x: 20, y: 30, maximized: true });
  store.save();

  const reloaded = new SettingsStore(file);
  assert.equal(reloaded.get().theme, 'dark');
  assert.equal(reloaded.get().zoom, 1.2);
  assert.equal(reloaded.get().notifications, false);
  assert.deepEqual(reloaded.get().window, {
    width: 1440,
    height: 900,
    x: 20,
    y: 30,
    maximized: true,
  });
  const mode = fs.statSync(file).mode & 0o777;
  assert.equal(mode, 0o600);
});

test('settings store recovers from corrupt JSON', () => {
  const directory = tempDir('mk-settings-bad-');
  const file = path.join(directory, 'settings.json');
  fs.writeFileSync(file, '{not json');
  const store = new SettingsStore(file);
  assert.equal(store.get().theme, 'system');
  assert.equal(store.get().lastUrl, 'https://maktabkhooneh.org/');
});

test('URL classifier identifies course content', () => {
  assert.equal(classifyUrl('https://maktabkhooneh.org/course/example-mk1/'), 'course');
  assert.equal(classifyUrl('https://maktabkhooneh.org/course-preview/example-mk1/'), 'course');
  assert.equal(classifyUrl('https://maktabkhooneh.org/lms/course/example-mk1/panel'), 'panel');
  assert.equal(classifyUrl('https://maktabkhooneh.org/lms/course/example-mk1/unit/123'), 'lesson');
  assert.equal(classifyUrl('https://maktabkhooneh.org/certificates/abc'), 'certificate');
  assert.equal(classifyUrl('https://maktabkhooneh.org/dashboard/courses'), 'dashboard');
  assert.equal(classifyUrl('https://maktabkhooneh.org/'), 'other');
  assert.equal(classifyUrl('https://evil.example/lms/course/x/unit/1'), 'other');
});

test('history records course pages, deduplicates, and tracks the last lesson', () => {
  const directory = tempDir('mk-history-');
  const file = path.join(directory, 'history.json');
  const store = new HistoryStore(file);

  assert.equal(store.record('https://maktabkhooneh.org/', 'Home'), false);
  assert.equal(store.record('https://maktabkhooneh.org/dashboard/courses', 'My courses'), false);
  assert.equal(store.record('https://evil.example/course/x/', 'Evil'), false);

  store.record('https://maktabkhooneh.org/course/intro-mk1/', 'دورهٔ مقدماتی');
  store.updateTitle('https://maktabkhooneh.org/course/intro-mk1/', 'دورهٔ مقدماتی کامل');
  store.record('https://maktabkhooneh.org/lms/course/intro-mk1/unit/7', 'درس هفتم');
  store.record('https://maktabkhooneh.org/course/intro-mk1/', 'دورهٔ مقدماتی کامل');

  const snapshot = store.snapshot();
  assert.equal(snapshot.items.length, 2);
  assert.equal(snapshot.items[0].kind, 'course');
  assert.equal(snapshot.items[0].title, 'دورهٔ مقدماتی کامل');
  assert.equal(snapshot.lastLesson.kind, 'lesson');
  assert.equal(snapshot.lastLesson.title, 'درس هفتم');

  store.remove('https://maktabkhooneh.org/lms/course/intro-mk1/unit/7');
  assert.equal(store.snapshot().lastLesson, null);
  store.save();

  const reloaded = new HistoryStore(file);
  assert.equal(reloaded.snapshot().items.length, 1);
  reloaded.clear();
  assert.deepEqual(reloaded.snapshot(), { items: [], lastLesson: null });
});

test('history caps entries and ignores malformed persisted records', () => {
  const directory = tempDir('mk-history-cap-');
  const file = path.join(directory, 'history.json');
  fs.writeFileSync(
    file,
    JSON.stringify({
      items: [
        {
          url: 'https://maktabkhooneh.org/course/evil/',
          title: 'x',
          visitedAt: 'not a number',
          kind: 'course',
        },
        { url: 'javascript:alert(1)', title: 'x', visitedAt: 1 },
        {
          url: 'https://maktabkhooneh.org/course/ok-mk1/',
          title: 'ok',
          visitedAt: 100,
          kind: 'lesson',
        },
      ],
      lastLesson: { url: 'https://evil.example/course/x/', title: 'bad' },
    }),
  );
  const store = new HistoryStore(file);
  const snapshot = store.snapshot();
  assert.equal(snapshot.items.length, 1);
  assert.equal(snapshot.items[0].kind, 'course');
  assert.equal(snapshot.lastLesson, null);

  for (let index = 0; index < 120; index += 1) {
    store.record(`https://maktabkhooneh.org/course/item-${index}-mk1/`, `Course ${index}`);
  }
  assert.equal(store.snapshot().items.length, 80);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) {
  for (const failure of failures) console.error(`\n${failure.name}\n${failure.error.stack}`);
  process.exitCode = 1;
}
