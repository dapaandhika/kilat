import fs from 'node:fs';
import path from 'node:path';

const S = 1000, M = 60 * S, H = 60 * M;
export const MAX_TIMER = 24 * H;

const UNITS: Array<[RegExp, number]> = [
  [/^(?:jam|j|h|hr|hrs|hour|hours)$/, H],
  [/^(?:menit|mnt|m|min|mins|minute|minutes)$/, M],
  [/^(?:detik|dtk|s|sec|secs|second|seconds)$/, S],
];

/**
 * "10m", "1h30m", "1 jam 30 menit masak", "25 menit", "90s", "1,5 jam", "10" (menit).
 * Sisa teks setelah durasi menjadi label. null bila tidak ada durasi yang valid.
 */
export function parseTimer(input: string): { ms: number; label: string } | null {
  let rest = input.trim();
  let ms = 0;
  let matched = false;
  const tok = /^(\d+(?:[.,]\d+)?)\s*([a-z]+)?(?=\s|$|\d)/i;
  for (;;) {
    const m = tok.exec(rest);
    if (!m) break;
    const n = Number(m[1]!.replace(',', '.'));
    const unitWord = m[2]?.toLowerCase();
    let unit: number | undefined;
    if (unitWord) unit = UNITS.find(([re]) => re.test(unitWord))?.[1];
    if (unitWord && unit === undefined) break; // "10 masak": angka + label; ditangani di bawah
    if (!unitWord && matched) break;
    ms += n * (unit ?? M);
    matched = true;
    rest = rest.slice(m[0].length).trimStart();
    if (!unitWord) break;
  }
  if (!matched) {
    // Angka saja diikuti label: "10 masak mie" → 10 menit.
    const m = /^(\d+(?:[.,]\d+)?)(?:\s+(.*))?$/.exec(input.trim());
    if (!m) return null;
    ms = Number(m[1]!.replace(',', '.')) * M;
    rest = m[2] ?? '';
  }
  ms = Math.round(ms);
  if (!Number.isFinite(ms) || ms < S || ms > MAX_TIMER) return null;
  return { ms, label: rest.trim().slice(0, 100) };
}

export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
  const parts: string[] = [];
  if (h) parts.push(`${h} jam`);
  if (m) parts.push(`${m} menit`);
  if (s && !h) parts.push(`${s} detik`);
  return parts.join(' ') || '0 detik';
}

export interface TimerEntry { id: string; label: string; ms: number; due: number }

/** Timer yang bertahan setelah Kilat ditutup: yang terlewat langsung berbunyi saat dibuka lagi. */
export class TimerManager {
  private timers = new Map<string, { entry: TimerEntry; handle: NodeJS.Timeout }>();
  private counter = 0;

  constructor(
    private file: string | null,
    private onFire: (t: TimerEntry, late: boolean) => void,
    private now: () => number = Date.now,
  ) {}

  restore(): void {
    if (!this.file) return;
    let raw: unknown;
    try { raw = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { return; }
    if (!Array.isArray(raw)) return;
    for (const e of raw) {
      if (e && typeof e.id === 'string' && typeof e.label === 'string' && typeof e.ms === 'number' && typeof e.due === 'number') {
        this.schedule(e as TimerEntry);
      }
    }
  }

  add(ms: number, label: string): TimerEntry {
    const entry: TimerEntry = { id: `t${this.now().toString(36)}${(this.counter++).toString(36)}`, label, ms, due: this.now() + ms };
    this.schedule(entry);
    this.save();
    return entry;
  }

  cancel(id: string): boolean {
    const t = this.timers.get(id);
    if (!t) return false;
    clearTimeout(t.handle);
    this.timers.delete(id);
    this.save();
    return true;
  }

  list(): TimerEntry[] { return [...this.timers.values()].map(t => t.entry).sort((a, b) => a.due - b.due); }

  stopAll(): void { for (const t of this.timers.values()) clearTimeout(t.handle); }

  private schedule(entry: TimerEntry): void {
    const delay = entry.due - this.now();
    const late = delay < -2000;
    const handle = setTimeout(() => {
      this.timers.delete(entry.id);
      this.save();
      this.onFire(entry, late);
    }, Math.max(0, delay));
    this.timers.set(entry.id, { entry, handle });
  }

  private save(): void {
    if (!this.file) return;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(this.file, JSON.stringify(this.list()));
    } catch { /* tidak fatal */ }
  }
}
