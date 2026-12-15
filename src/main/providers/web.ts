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
