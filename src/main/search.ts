import type { Filter, Item } from './types';
import { calculate } from './providers/calc';
import { convertUnits } from './providers/units';
import { SYSTEM_COMMANDS } from './providers/system';
import { webItems } from './providers/web';
import { fileItems } from './providers/files';
import { FileIndex } from './indexer/file-index';
import { AppIndex } from './providers/apps';
import { UsageStore } from './usage';
import { scoreAliases, splitTerms } from './match';

export interface SearchDeps {
  files: FileIndex;
  apps: AppIndex;
  usage: UsageStore;
  searchEngine: string;
  /** Untuk menyaring item "terakhir dipakai" yang file-nya sudah hilang. */
  exists?: (path: string) => boolean;
}

export const MAX_RESULTS = 9;

interface Parsed { query: string; filter: Filter | 'calc' | 'web' }

/** Prefix cepat: "f nama", "a nama", "g kata", "> perintah", "= 1+2". */
export function parseQuery(raw: string, filter: Filter): Parsed {
  const t = raw.replace(/^\s+/, '');
  const m = /^([fag])\s+(\S.*)$/i.exec(t);
  if (m) {
    const k = m[1]!.toLowerCase();
    return { query: m[2]!, filter: k === 'f' ? 'file' : k === 'a' ? 'app' : 'web' };
  }
  if (t.startsWith('>')) return { query: t.slice(1).trim(), filter: 'command' };
  if (t.startsWith('=')) return { query: t.slice(1).trim(), filter: 'calc' };
  return { query: t.trimEnd(), filter };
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

function calcItems(query: string): Item[] {
  const unit = convertUnits(query);
  if (unit) {
    return [{ id: `calc:unit:${query}`, category: 'calc', title: unit.text, subtitle: `${unit.from} → ${unit.to} · Enter untuk menyalin`,
      action: { type: 'copy', text: unit.text }, score: 100 }];
  }
  const res = calculate(query);
  if (res) {
    return [{ id: `calc:${query}`, category: 'calc', title: res.text, subtitle: `${query.trim()} · Enter untuk menyalin`,
      action: { type: 'copy', text: res.text }, score: 100 }];
  }
  return [];
}

const CAP: Record<string, number> = { app: 5, file: 6, command: 4 };

export function search(raw: string, filter: Filter, deps: SearchDeps): Item[] {
  const { query, filter: f } = parseQuery(raw, filter);

  if (!query) {
    // Kotak kosong: yang terakhir/sering dipakai (kecuali filter command: tampilkan semua perintah).
    if (f === 'command') return commandItems('').slice(0, MAX_RESULTS);
    return deps.usage.top(MAX_RESULTS * 2)
      .filter(i => f === 'all' || i.category === f)
      .filter(i => !(i.path && deps.exists) || deps.exists(i.path))
      .slice(0, MAX_RESULTS);
  }

  const all: Item[] = [];
  if (f === 'all' || f === 'calc') all.push(...calcItems(query));
  if (f === 'all' || f === 'app') all.push(...deps.apps.search(query, 10).map(i => ({ ...i, score: i.score + 0.15 })));
  if (f === 'all' || f === 'file') all.push(...fileItems(deps.files, query, 12));
  if (f === 'all' || f === 'command') all.push(...commandItems(query));

  for (const it of all) if (it.category !== 'calc') it.score += deps.usage.boost(it.id);
  all.sort((a, b) => b.score - a.score);

  // Batasi per kategori agar satu jenis tidak memenuhi daftar.
  const counts: Record<string, number> = {};
  const picked: Item[] = [];
  const reserve = f === 'all' || f === 'web' ? 1 : 0; // slot untuk "Cari di web"
  for (const it of all) {
    if (picked.length >= MAX_RESULTS - reserve) break;
    const cap = f === 'all' ? (CAP[it.category] ?? 9) : 9;
    counts[it.category] = (counts[it.category] ?? 0) + 1;
    if (counts[it.category]! > cap) continue;
    picked.push(it);
  }

  if (f === 'all' || f === 'web') {
    const web = webItems(query, deps.searchEngine, f === 'web');
    for (const w of web) {
      if (picked.length < MAX_RESULTS) picked.push(w);
    }
    picked.sort((a, b) => b.score - a.score);
  }
  return picked;
}
