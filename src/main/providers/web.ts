import type { Item } from '../types';

export function searchUrl(template: string, query: string): string {
  return template.replace('{q}', encodeURIComponent(query));
}

const URLISH = /^(?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d+)?(?:[/?#]\S*)?$/i;

/** "github.com/foo" → URL yang bisa dibuka; selain itu null. */
export function asUrl(query: string): string | null {
  const q = query.trim();
  if (!q || /\s/.test(q) || !URLISH.test(q)) return null;
  return /^https?:\/\//i.test(q) ? q : `https://${q}`;
}

export function webItems(query: string, engine: string, explicit: boolean): Item[] {
  const q = query.trim();
  if (!q) return [];
  const items: Item[] = [];
  const url = asUrl(q);
  if (url) {
    items.push({ id: `web:open:${url}`, category: 'web', title: `Buka ${url}`, subtitle: 'Situs web',
      action: { type: 'url', url }, score: explicit ? 5 : -0.5 });
  }
  items.push({ id: `web:search:${q}`, category: 'web', title: `Cari di web: ${q}`, subtitle: 'Mesin pencari',
    action: { type: 'url', url: searchUrl(engine, q) }, score: explicit ? 4 : -1 });
  return items;
}

export interface WebShortcut { key: string; name: string; url: string }

export const DEFAULT_SHORTCUTS: WebShortcut[] = [
  { key: 'yt', name: 'YouTube', url: 'https://www.youtube.com/results?search_query={q}' },
  { key: 'maps', name: 'Google Maps', url: 'https://www.google.com/maps/search/{q}' },
  { key: 'wiki', name: 'Wikipedia', url: 'https://id.wikipedia.org/w/index.php?search={q}' },
  { key: 'tr', name: 'Google Terjemahan', url: 'https://translate.google.com/?sl=auto&tl=id&text={q}' },
  { key: 'img', name: 'Gambar Google', url: 'https://www.google.com/search?tbm=isch&q={q}' },
  { key: 'kbbi', name: 'KBBI', url: 'https://kbbi.kemdikbud.go.id/entri/{q}' },
  { key: 'gh', name: 'GitHub', url: 'https://github.com/search?q={q}' },
];

/** Kata yang sudah dipakai Kilat sebagai awalan dan tidak boleh jadi kata pintasan. */
export const RESERVED_KEYS = new Set(['f', 'a', 'g', 'c', 'w', 'kill', 'note', 'catatan', 'timer']);

export function isValidShortcut(s: unknown): s is WebShortcut {
  const x = s as WebShortcut;
  return !!x && typeof x.key === 'string' && /^[a-z0-9]{1,12}$/i.test(x.key) && !RESERVED_KEYS.has(x.key.toLowerCase())
    && typeof x.name === 'string' && x.name.trim().length > 0 && x.name.length <= 40
    && typeof x.url === 'string' && /^https:\/\/[^\s]+$/i.test(x.url) && x.url.includes('{q}');
}

/** "yt kucing lucu" → cari di YouTube. null bila kata pertama bukan pintasan. */
export function shortcutItem(query: string, shortcuts: WebShortcut[]): Item | null {
  const m = /^(\S+)\s+(\S.*)$/.exec(query.trim());
  if (!m) return null;
  const key = m[1]!.toLowerCase();
  const sc = shortcuts.find(s => s.key.toLowerCase() === key);
  if (!sc) return null;
  const q = m[2]!.trim();
  return { id: `web:sc:${sc.key}:${q}`, category: 'web', title: `Cari "${q}" di ${sc.name}`, subtitle: `Pintasan web · ${sc.key}`,
    action: { type: 'url', url: searchUrl(sc.url, q) }, score: 10 };
}
