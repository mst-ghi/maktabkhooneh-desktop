import fs from 'node:fs';
import path from 'node:path';

import type { HistoryEntry, HistoryKind, HistorySnapshot } from '../shared/types';
import { isTrustedUrl } from './settings';

const MAX_ITEMS = 80;
const RECORDED_KINDS: ReadonlySet<HistoryKind> = new Set<HistoryKind>([
  'course',
  'lesson',
  'panel',
  'certificate',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function classifyUrl(value: unknown): HistoryKind {
  let url: URL;
  try {
    if (typeof value !== 'string') return 'other';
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

function normalizeTitle(title: unknown): string {
  if (typeof title !== 'string') return '';
  return title.replace(/\s+/g, ' ').trim().slice(0, 180);
}

function sanitizeEntry(raw: unknown): HistoryEntry | null {
  if (!isRecord(raw)) return null;
  if (!isTrustedUrl(raw.url)) return null;
  const visitedAt = Number(raw.visitedAt);
  if (!Number.isFinite(visitedAt) || visitedAt <= 0) return null;
  const url = raw.url as string;
  return {
    url,
    title: normalizeTitle(raw.title),
    visitedAt,
    kind: classifyUrl(url),
  };
}

export class HistoryStore {
  readonly filePath: string;
  private data: HistorySnapshot;
  private saveTimer: NodeJS.Timeout | null = null;

  constructor(filePath: string) {
    this.filePath = filePath;
    this.data = { items: [], lastLesson: null };
    this.load();
  }

  private load(): void {
    try {
      const raw: unknown = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
      const record = isRecord(raw) ? raw : {};
      if (Array.isArray(record.items)) {
        this.data.items = record.items
          .map(sanitizeEntry)
          .filter((item): item is HistoryEntry => Boolean(item))
          .slice(0, MAX_ITEMS);
      }
      const persistedLastLesson = sanitizeEntry(record.lastLesson);
      this.data.lastLesson =
        (persistedLastLesson &&
          this.data.items.find(
            (item) => item.url === persistedLastLesson.url && item.kind === 'lesson',
          )) ||
        this.data.items.find((item) => item.kind === 'lesson') ||
        null;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== 'ENOENT') {
        console.warn('[history] Could not read history:', (error as Error).message);
      }
    }
  }

  record(url: unknown, title: unknown): boolean {
    if (!isTrustedUrl(url) || typeof url !== 'string') return false;
    const kind = classifyUrl(url);
    if (!RECORDED_KINDS.has(kind)) return false;
    const existing = this.data.items.find((item) => item.url === url);
    const entry: HistoryEntry = {
      url,
      title: normalizeTitle(title) || existing?.title || '',
      visitedAt: Date.now(),
      kind,
    };
    this.data.items = [entry, ...this.data.items.filter((item) => item.url !== url)].slice(
      0,
      MAX_ITEMS,
    );
    if (kind === 'lesson') this.data.lastLesson = entry;
    this.scheduleSave();
    return true;
  }

  updateTitle(url: unknown, title: unknown): boolean {
    if (!isTrustedUrl(url) || typeof url !== 'string') return false;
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

  remove(url: unknown): void {
    if (!isTrustedUrl(url) || typeof url !== 'string') return;
    this.data.items = this.data.items.filter((item) => item.url !== url);
    if (this.data.lastLesson?.url === url) this.data.lastLesson = null;
    this.scheduleSave();
  }

  clear(): void {
    this.data.items = [];
    this.data.lastLesson = null;
    this.scheduleSave();
  }

  snapshot(): HistorySnapshot {
    return {
      items: this.data.items.map((item) => ({ ...item })),
      lastLesson: this.data.lastLesson ? { ...this.data.lastLesson } : null,
    };
  }

  private scheduleSave(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.save(), 500);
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
      console.error('[history] Failed to save history:', (error as Error).message);
    }
  }
}
