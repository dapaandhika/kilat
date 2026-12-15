import fs from 'node:fs';
import path from 'node:path';
import type { Action, Category, Item } from './types';

interface Record_ {
  count: number;
  last: number;
  category: Category;
  title: string;
  subtitle?: string;
  action: Action;
  confirm?: boolean;
  path?: string;
  isDir?: boolean;
}

const DAY = 86_400_000;
const MAX_RECORDS = 500;

const CATEGORIES = new Set(['app', 'file', 'command', 'web']);
const SAFE_SYSTEM_ID = /^[a-z-]+$/;
const SAFE_UWP = /^[\w.\-!{}\\: ]+$/;

/** Validasi bentuk Action dari file di disk sebelum dipercaya. */
export function isValidAction(a: unknown): a is Action {
  if (!a || typeof a !== 'object') return false;
  const x = a as Record<string, unknown>;
  switch (x.type) {
    case 'openPath': return typeof x.path === 'string' && x.path.length > 0;
    case 'launchApp':
      return (x.kind === 'path' || x.kind === 'uwp') && typeof x.value === 'string' &&
        (x.kind === 'path' || SAFE_UWP.test(x.value));
    case 'url': return typeof x.url === 'string' && /^(https?:\/\/|ms-settings:)/i.test(x.url);
    case 'copy': return typeof x.text === 'string';
    case 'system': return typeof x.command === 'string' && SAFE_SYSTEM_ID.test(x.command);
    case 'kilat': return x.op === 'settings' || x.op === 'reindex';
    default: return false;
  }
}

export class UsageStore {
  private records = new Map<string, Record_>();
  private timer: NodeJS.Timeout | null = null;

  constructor(private file: string | null, private now: () => number = Date.now) {
    this.load();
  }

  private load(): void {
    if (!this.file) return;
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8')) as Record<string, Record_>;
      for (const [id, r] of Object.entries(raw)) {
        if (r && typeof r.count === 'number' && typeof r.last === 'number' &&
            CATEGORIES.has(r.category) && typeof r.title === 'string' && isValidAction(r.action)) {
          this.records.set(id, r);
        }
      }
    } catch { /* belum ada / rusak: mulai kosong */ }
  }

  record(item: Item): void {
    // Hanya hal yang bisa dibuka lagi dari kotak kosong; clipboard, catatan, jendela, dst. tidak dicatat.
    if (!CATEGORIES.has(item.category) || item.action.type === 'none') return;
    const prev = this.records.get(item.id);
    this.records.set(item.id, {
      count: (prev?.count ?? 0) + 1,
      last: this.now(),
      category: item.category,
      title: item.title,
      subtitle: item.subtitle,
      action: item.action,
      confirm: item.confirm,
      path: item.path,
      isDir: item.isDir,
    });
    if (this.records.size > MAX_RECORDS) this.prune();
    this.scheduleSave();
  }

  /** Bonus skor 0..0.3: frekuensi (log) dikali kesegaran (meluruh, paruh ~21 hari). */
  boost(id: string): number {
    const r = this.records.get(id);
    if (!r) return 0;
    const days = Math.max(0, (this.now() - r.last) / DAY);
    const recency = Math.exp(-days / 30);
    return Math.min(0.3, 0.08 * Math.log2(1 + r.count)) * (0.4 + 0.6 * recency);
  }

  /** Item yang paling sering/baru dipakai, untuk kotak kosong. */
  top(limit: number): Item[] {
    return [...this.records.entries()]
      .map(([id, r]) => ({ id, r, s: this.boost(id) }))
      .sort((a, b) => b.s - a.s)
      .slice(0, limit)
      .map(({ id, r, s }) => ({
        id, category: r.category, title: r.title, subtitle: r.subtitle, action: r.action,
        confirm: r.confirm, path: r.path, isDir: r.isDir, score: s,
      }));
  }

  clear(): void {
    this.records.clear();
    this.scheduleSave();
  }

  private prune(): void {
    const sorted = [...this.records.entries()].sort((a, b) => this.boost(a[0]) - this.boost(b[0]));
    for (const [id] of sorted.slice(0, this.records.size - MAX_RECORDS)) this.records.delete(id);
  }

  private scheduleSave(): void {
    if (!this.file || this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; this.flush(); }, 1500);
    this.timer.unref?.();
  }

  flush(): void {
    if (!this.file) return;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(this.file, JSON.stringify(Object.fromEntries(this.records)));
    } catch { /* tidak fatal */ }
  }
}
