'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { isTrustedUrl } = require('./settings');

const MAX_ITEMS = 80;
const RECORDED_KINDS = new Set(['course', 'lesson', 'panel', 'certificate']);

function classifyUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return 'other';
  }
  if (!isTrustedUrl(value)) return 'other';
  const pathname = url.pathname;
  if (pathname.startsWith('/lms/course/') && pathname.includes('/unit/')) return 'lesson';
  if (pathname.startsWith('/lms/course/')) return 'panel';
  if (pathname.startsWith('/course/') || pathname.startsWith('/course-preview/')) return 'course';
  if (pathname.startsWith('/certificates/')) return 'certificate';
  if (pathname.startsWith('/dashboard')) return 'dashboard';
  return 'other';
}

function normalizeTitle(title) {
  if (typeof title !== 'string') return '';
  return title.replace(/\s+/g, ' ').trim().slice(0, 180);
}

function sanitizeEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (!isTrustedUrl(raw.url)) return null;
  const visitedAt = Number(raw.visitedAt);
  if (!Number.isFinite(visitedAt) || visitedAt <= 0) return null;
  return {
    url: raw.url,
    title: normalizeTitle(raw.title),
    visitedAt,
    kind: classifyUrl(raw.url),
  };
}

class HistoryStore {
  constructor(filePath) {
    this.filePath = filePath;
    this.data = { items: [], lastLesson: null };
    this.saveTimer = null;
    this.load();
  }

  load() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
      if (raw && Array.isArray(raw.items)) {
        this.data.items = raw.items.map(sanitizeEntry).filter(Boolean).slice(0, MAX_ITEMS);
      }
      const persistedLastLesson = sanitizeEntry(raw?.lastLesson);
      this.data.lastLesson =
        (persistedLastLesson && this.data.items.find((item) => item.url === persistedLastLesson.url && item.kind === 'lesson')) ||
        this.data.items.find((item) => item.kind === 'lesson') ||
        null;
    } catch (error) {
      if (error.code !== 'ENOENT') {
        console.warn('[history] Could not read history:', error.message);
      }
    }
  }

  record(url, title) {
    if (!isTrustedUrl(url)) return false;
    const kind = classifyUrl(url);
    if (!RECORDED_KINDS.has(kind)) return false;
    const existing = this.data.items.find((item) => item.url === url);
    const entry = {
      url,
      title: normalizeTitle(title) || existing?.title || '',
      visitedAt: Date.now(),
      kind,
    };
    this.data.items = [entry, ...this.data.items.filter((item) => item.url !== url)].slice(0, MAX_ITEMS);
    if (kind === 'lesson') this.data.lastLesson = entry;
    this.scheduleSave();
    return true;
  }

  updateTitle(url, title) {
    if (!isTrustedUrl(url)) return false;
    const clean = normalizeTitle(title);
    if (!clean) return false;
    let changed = false;
    for (const item of this.data.items) {
      if (item.url === url && item.title !== clean) {
        item.title = clean;
        changed = true;
      }
    }
    if (this.data.lastLesson?.url === url && this.data.lastLesson.title !== clean) {
      this.data.lastLesson.title = clean;
      changed = true;
    }
    if (changed) this.scheduleSave();
    return changed;
  }

  remove(url) {
    if (!isTrustedUrl(url)) return;
    this.data.items = this.data.items.filter((item) => item.url !== url);
    if (this.data.lastLesson?.url === url) this.data.lastLesson = null;
    this.scheduleSave();
  }

  clear() {
    this.data.items = [];
    this.data.lastLesson = null;
    this.scheduleSave();
  }

  snapshot() {
    return {
      items: this.data.items.map((item) => ({ ...item })),
      lastLesson: this.data.lastLesson ? { ...this.data.lastLesson } : null,
    };
  }

  scheduleSave() {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.save(), 500);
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
      console.error('[history] Failed to save history:', error.message);
    }
  }
}

module.exports = { HistoryStore, classifyUrl };
