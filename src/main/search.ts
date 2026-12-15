import type { Filter, Item } from './types';
import type { Features } from './config';
import { DEFAULT_FEATURES } from './config';
import { calculate } from './providers/calc';
import { convertUnits } from './providers/units';
import { SYSTEM_COMMANDS } from './providers/system';
import { shortcutItem, webItems, type WebShortcut } from './providers/web';
import { fileItems } from './providers/files';
import { FileIndex } from './indexer/file-index';
import { AppIndex } from './providers/apps';
import { UsageStore } from './usage';
import { scoreAliases, splitTerms } from './match';
import { ago, oneLine, type TextStore } from './features/text-store';
import { formatDuration, parseTimer, type TimerManager } from './features/timers';
import { searchEmoji } from './features/emoji';
import { formatMoney, formatPlain, parseCurrencyQuery, type RatesStore } from './features/currency';
import { processItems, windowItems } from './features/windows';
import type { ProcInfo, WinInfo } from './win/helper';

export interface SearchDeps {
  files: FileIndex;
  apps: AppIndex;
  usage: UsageStore;
  searchEngine: string;
  /** Untuk menyaring item "terakhir dipakai" yang file-nya sudah hilang. */
  exists?: (path: string) => boolean;
  features?: Features;
  windows?: WinInfo[];
  procs?: ProcInfo[] | null;
  clips?: TextStore;
  notes?: TextStore;
  timers?: TimerManager;
  rates?: RatesStore;
  baseCurrency?: string;
  shortcuts?: WebShortcut[];
  pasteOnEnter?: boolean;
  now?: number;
}

export const MAX_RESULTS = 9;
/** Batas daftar saat menjelajah sebuah kategori tanpa kueri (bisa digulir). */
export const BROWSE_RESULTS = 60;

export type Mode = Filter | 'calc' | 'web' | 'emoji' | 'kill' | 'note' | 'timer';
export interface Parsed { query: string; mode: Mode }

/**
 * Awalan: "f nama", "a nama", "g kata", "> perintah", "= 1+2", "c teks" (clipboard), "w judul" (jendela),
 * ":kata" (emoji), "kill nama", "note teks", "timer 10m".
 */
export function parseQuery(raw: string, filter: Filter, features: Features = DEFAULT_FEATURES): Parsed {
  const t = raw.replace(/^\s+/, '');
  let m = /^([fag])\s+(\S.*)$/is.exec(t);
  if (m) {
    const k = m[1]!.toLowerCase();
    return { query: m[2]!.trimEnd(), mode: k === 'f' ? 'file' : k === 'a' ? 'app' : 'web' };
  }
  if (features.clipboard && (m = /^c\s+(.*)$/is.exec(t))) return { query: m[1]!.trim(), mode: 'clip' };
  if (features.windows && (m = /^w\s+(.*)$/is.exec(t))) return { query: m[1]!.trim(), mode: 'window' };
  if (features.emoji && (m = /^:(.*)$/s.exec(t))) return { query: m[1]!.trim(), mode: 'emoji' };
  if (features.kill && (m = /^kill(?:\s+(.*))?$/is.exec(t))) return { query: (m[1] ?? '').trim(), mode: 'kill' };
  if (features.notes && (m = /^(?:note|notes|catatan)(?:\s+(.*))?$/is.exec(t))) return { query: (m[1] ?? '').trim(), mode: 'note' };
  if (features.timers && (m = /^timer(?:\s+(.*))?$/is.exec(t))) return { query: (m[1] ?? '').trim(), mode: 'timer' };
  if (t.startsWith('>')) return { query: t.slice(1).trim(), mode: 'command' };
  if (t.startsWith('=')) return { query: t.slice(1).trim(), mode: 'calc' };
  return { query: t.trimEnd(), mode: filter };
}

function commandItems(query: string): Item[] {
  const terms = splitTerms(query);
  if (!terms.length) return SYSTEM_COMMANDS.map(c => toCommandItem(c, 0.5));
  return SYSTEM_COMMANDS
    .map(c => ({ c, s: scoreAliases(terms, [c.title, c.subtitle, ...c.keywords]) }))
    .filter(x => x.s >= 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, 6)
    .map(x => toCommandItem(x.c, x.s));
}

function toCommandItem(c: (typeof SYSTEM_COMMANDS)[number], score: number): Item {
  return { id: `cmd:${c.id}`, category: 'command', title: c.title, subtitle: c.subtitle,
    action: c.action, confirm: c.confirm, score };
}

function calcItems(query: string, deps: SearchDeps, features: Features): Item[] {
  const unit = convertUnits(query);
  if (unit) {
    return [{ id: `calc:unit:${query}`, category: 'calc', title: unit.text, subtitle: `${unit.from} → ${unit.to} · Enter untuk menyalin`,
      action: { type: 'copy', text: unit.text }, score: 100 }];
  }
  const rates = deps.rates;
  if (features.currency && rates?.data) {
    const cq = parseCurrencyQuery(query, deps.baseCurrency ?? 'IDR', c => rates.has(c));
    const value = cq && rates.convert(cq.amount, cq.from, cq.to);
    if (cq && value !== null && value !== undefined) {
      const rate = rates.convert(1, cq.from, cq.to)!;
      const updated = ago(rates.data.updated, deps.now ?? Date.now());
      return [{ id: `calc:fx:${cq.amount}:${cq.from}:${cq.to}`, category: 'calc', title: formatMoney(value, cq.to),
        subtitle: `${formatMoney(cq.amount, cq.from)} → ${cq.to} · 1 ${cq.from} = ${formatMoney(rate, cq.to)} · kurs ${updated}`,
        action: { type: 'copy', text: formatPlain(value) }, score: 100 }];
    }
  }
  const res = calculate(query);
  if (res) {
    return [{ id: `calc:${query}`, category: 'calc', title: res.text, subtitle: `${query.trim()} · Enter untuk menyalin`,
      action: { type: 'copy', text: res.text }, score: 100 }];
  }
  return [];
}

function hint(id: string, title: string, subtitle: string): Item {
  return { id: `hint:${id}`, category: 'command', title, subtitle, action: { type: 'none' }, glyph: '💡', score: 0 };
}

function clipItems(query: string, deps: SearchDeps, now: number): Item[] {
  const store = deps.clips;
  if (!store) return [];
  const res = store.search(query, query ? MAX_RESULTS : BROWSE_RESULTS);
  if (!res.length) {
    return [hint('clip', query ? 'Tidak ada yang cocok di riwayat clipboard' : 'Riwayat clipboard masih kosong',
      'Teks yang Anda salin (Ctrl+C) akan muncul di sini')];
  }
  const paste = deps.pasteOnEnter !== false;
  return res.map(({ entry, score }) => ({
    id: `clip:${entry.id}`, category: 'clip' as const, title: oneLine(entry.text),
    subtitle: `${entry.text.length.toLocaleString('id-ID')} karakter · ${ago(entry.t, now)}`,
    action: paste ? { type: 'paste' as const, text: entry.text } : { type: 'copy' as const, text: entry.text },
    removable: { store: 'clip' as const, id: entry.id }, score,
  }));
}

function emojiItems(query: string, deps: SearchDeps): Item[] {
  const paste = deps.pasteOnEnter !== false;
  const res = searchEmoji(query, MAX_RESULTS);
  if (!res.length) return [hint('emoji', 'Emoji tidak ditemukan', 'Coba kata lain, mis. :senyum, :api, :jempol')];
  return res.map(({ emoji, score }) => ({
    id: `emoji:${emoji.char}`, category: 'emoji' as const,
    title: emoji.words[0]!.charAt(0).toUpperCase() + emoji.words[0]!.slice(1),
    subtitle: emoji.words.slice(1, 7).join(', '), glyph: emoji.char,
    action: paste ? { type: 'paste' as const, text: emoji.char } : { type: 'copy' as const, text: emoji.char }, score,
  }));
}

function noteItems(query: string, deps: SearchDeps, now: number): Item[] {
  const store = deps.notes;
  if (!store) return [];
  const items: Item[] = [];
  if (query) {
    items.push({ id: 'note:new', category: 'note', title: `Simpan catatan: ${oneLine(query, 100)}`,
      subtitle: 'Enter untuk menyimpan', action: { type: 'addNote', text: query }, score: 100 });
  }
  const found = store.search(query, MAX_RESULTS - items.length);
  for (const { entry, score } of found) {
    items.push({ id: `note:${entry.id}`, category: 'note', title: oneLine(entry.text),
      subtitle: `Catatan · ${ago(entry.t, now)} · Enter menyalin`, action: { type: 'copy', text: entry.text },
      removable: { store: 'note', id: entry.id }, score });
  }
  if (!items.length) items.push(hint('note', 'Belum ada catatan', 'Ketik "note beli susu" lalu Enter untuk menyimpan'));
  return items;
}

function clock(t: number): string {
  const d = new Date(t);
  return `${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')}`;
}

function timerItems(query: string, deps: SearchDeps, now: number): Item[] {
  const items: Item[] = [];
  if (query) {
    const p = parseTimer(query);
    if (p) {
      items.push({ id: `timer:new:${p.ms}:${p.label}`, category: 'timer',
        title: `Mulai timer ${formatDuration(p.ms)}${p.label ? ` — ${p.label}` : ''}`,
        subtitle: `Enter untuk memulai · berbunyi pukul ${clock(now + p.ms)}`,
        action: { type: 'startTimer', ms: p.ms, label: p.label }, score: 100 });
    } else {
      items.push(hint('timer', 'Format waktu tidak dikenali', 'Contoh: timer 10m · timer 1h30m · timer 25 menit masak'));
    }
  }
  for (const t of deps.timers?.list() ?? []) {
    items.push({ id: `timer:${t.id}`, category: 'timer', title: `${t.label || 'Timer'} · sisa ${formatDuration(t.due - now)}`,
      subtitle: `Selesai pukul ${clock(t.due)} · Enter membatalkan`, action: { type: 'cancelTimer', id: t.id },
      confirm: true, confirmText: 'Tekan Enter lagi untuk membatalkan timer', removable: { store: 'timer', id: t.id }, score: 1 });
  }
  if (!items.length) items.push(hint('timer', 'Tidak ada timer berjalan', 'Ketik "timer 10m" atau "timer 25 menit masak"'));
  return items.slice(0, MAX_RESULTS);
}

function killItems(query: string, deps: SearchDeps): Item[] {
  if (!deps.procs) return [hint('kill', 'Daftar proses belum tersedia', 'Fitur ini hanya bekerja di Windows')];
  const items = processItems(deps.procs, query, MAX_RESULTS).map(i => ({ ...i, confirmText: 'Tekan Enter lagi untuk menutup paksa (data yang belum disimpan bisa hilang)' }));
  return items.length ? items : [hint('kill', 'Tidak ada proses yang cocok', 'Proses sistem penting sengaja tidak ditampilkan')];
}

const CAP: Record<string, number> = { app: 5, file: 6, command: 4, window: 3 };

export function search(raw: string, filter: Filter, deps: SearchDeps): Item[] {
  const features = deps.features ?? DEFAULT_FEATURES;
  const now = deps.now ?? Date.now();
  const { query, mode } = parseQuery(raw, filter, features);

  switch (mode) {
    case 'clip': return clipItems(query, deps, now);
    case 'emoji': return emojiItems(query, deps);
    case 'note': return noteItems(query, deps, now);
    case 'timer': return timerItems(query, deps, now);
    case 'kill': return killItems(query, deps);
    case 'window':
      if (!deps.windows?.length) return [hint('win', 'Tidak ada jendela yang terdeteksi', 'Fitur ini hanya bekerja di Windows')];
      return windowItems(deps.windows, query, query ? MAX_RESULTS : BROWSE_RESULTS);
    default: break;
  }

  if (!query) {
    // Kotak kosong ala Spotlight: "Semua" tidak menampilkan apa pun sampai pengguna mengetik;
    // sebuah kategori menampilkan isinya untuk dijelajahi.
    if (mode === 'command') return commandItems('');
    if (mode === 'app') return deps.apps.list(BROWSE_RESULTS, id => deps.usage.boost(id));
    if (mode === 'file') {
      const recent = deps.usage.top(BROWSE_RESULTS * 2)
        .filter(i => i.category === 'file')
        .filter(i => !(i.path && deps.exists) || deps.exists(i.path))
        .slice(0, BROWSE_RESULTS);
      return recent.length ? recent : [hint('file', 'Ketik nama file atau folder', 'File yang pernah Anda buka lewat Kilat akan muncul di sini')];
    }
    return [];
  }

  const all: Item[] = [];
  if (mode === 'all' && features.shortcuts) {
    const sc = shortcutItem(query, deps.shortcuts ?? []);
    if (sc) all.push(sc);
  }
  if (mode === 'all' || mode === 'calc') all.push(...calcItems(query, deps, features));
  if (mode === 'all' || mode === 'app') all.push(...deps.apps.search(query, 10).map(i => ({ ...i, score: i.score + 0.15 })));
  if (mode === 'all' && features.windows && deps.windows?.length) {
    // Sedikit di bawah aplikasi: mengetik nama aplikasi membuka aplikasinya dulu, jendelanya tepat di bawah.
    all.push(...windowItems(deps.windows, query, CAP.window!).map(i => ({ ...i, score: i.score * 0.95 + 0.05 })));
  }
  if (mode === 'all' || mode === 'file') all.push(...fileItems(deps.files, query, 12));
  if (mode === 'all' || mode === 'command') all.push(...commandItems(query));

  for (const it of all) if (it.category !== 'calc') it.score += deps.usage.boost(it.id);
  all.sort((a, b) => b.score - a.score);

  // Batasi per kategori agar satu jenis tidak memenuhi daftar.
  const counts: Record<string, number> = {};
  const picked: Item[] = [];
  const reserve = mode === 'all' || mode === 'web' ? 1 : 0; // slot untuk "Cari di web"
  for (const it of all) {
    if (picked.length >= MAX_RESULTS - reserve) break;
    const cap = mode === 'all' ? (CAP[it.category] ?? 9) : 9;
    counts[it.category] = (counts[it.category] ?? 0) + 1;
    if (counts[it.category]! > cap) continue;
    picked.push(it);
  }

  if (mode === 'all' || mode === 'web') {
    const web = webItems(query, deps.searchEngine, mode === 'web');
    for (const w of web) {
      if (picked.length < MAX_RESULTS) picked.push(w);
    }
    picked.sort((a, b) => b.score - a.score);
  }
  return picked;
}
