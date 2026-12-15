import type { BannerApi, BannerItem } from '../preload/banner-preload';

declare global { interface Window { kilatBanner: BannerApi } }

const ICON: Record<BannerItem['kind'], string> = { timer: '⏰', error: '⚠️', info: '⚡' };
const stack = document.getElementById('stack')!;

window.kilatBanner.onMessages(items => {
  stack.replaceChildren(...items.map(m => {
    const el = document.createElement('div');
    el.className = `msg ${m.kind}`;
    const ico = document.createElement('div'); ico.className = 'ico'; ico.textContent = ICON[m.kind];
    const txt = document.createElement('div'); txt.className = 'txt';
    const t = document.createElement('div'); t.className = 'title'; t.textContent = m.title;
    const b = document.createElement('div'); b.className = 'body'; b.textContent = m.body;
    txt.append(t, b);
    const c = document.createElement('div'); c.className = 'close'; c.textContent = 'klik untuk tutup';
    el.append(ico, txt, c);
    el.addEventListener('click', () => window.kilatBanner.dismiss(m.id));
    return el;
  }));
});
