import type { BannerApi, BannerItem, BannerPayload } from '../preload/banner-preload';
import { Spring, easeIn, easeOut, type SpringOpts } from '../renderer/spring';

declare global { interface Window { kilatBanner: BannerApi } }

const ICON: Record<BannerItem['kind'], string> = { timer: '⏰', error: '⚠️', info: '⚡' };
const stack = document.getElementById('stack')!;

// ------------------------------------------------------------ parameter animasi

/** Masuk dari kanan. */
const ENTER: SpringOpts = { frequency: 3, damping: 0.75, precision: 0.1 };
const ENTER_FROM_X = 56;
const ENTER_FADE_MS = 140;
/** Keluar: geser ke kanan + memudar. Jendela baru mengecil 220 ms kemudian (lihat src/main/banner.ts). */
const EXIT_MS = 160;
const EXIT_TO_X = 48;
/** Banner lain merapat (FLIP). */
const SETTLE: SpringOpts = { frequency: 4, damping: 0.85, precision: 0.1 };
const TWEEN_ONLY: SpringOpts = { frequency: 1, damping: 1, precision: 0.001 };

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let animations = true;
const animating = () => animations && !reducedMotion.matches;

interface Rec {
  id: number;
  el: HTMLDivElement;
  title: HTMLDivElement;
  body: HTMLDivElement;
  kind: string;
  tx: Spring;
  ty: Spring;
  op: Spring;
  exiting: boolean;
}

/** Banner yang sedang tampil (termasuk yang sedang keluar), berdasarkan id. */
const recs = new Map<number, Rec>();
/** Id yang sudah ditutup pengguna; diabaikan bila main masih sempat mengirimnya. */
const dismissed = new Set<number>();

function apply(r: Rec): void {
  const x = r.tx.value, y = r.ty.value;
  r.el.style.transform = x || y ? `translate(${x}px, ${y}px)` : '';
  r.el.style.opacity = r.op.value === 1 ? '' : String(r.op.value);
  r.el.style.willChange = r.tx.moving || r.ty.moving || r.op.moving ? 'transform, opacity' : '';
}

function make(m: BannerItem): Rec {
  const el = document.createElement('div');
  const ico = document.createElement('div'); ico.className = 'ico'; ico.textContent = ICON[m.kind];
  const txt = document.createElement('div'); txt.className = 'txt';
  const title = document.createElement('div'); title.className = 'title';
  const body = document.createElement('div'); body.className = 'body';
  txt.append(title, body);
  const c = document.createElement('div'); c.className = 'close'; c.textContent = 'klik untuk tutup';
  el.append(ico, txt, c);
  const rec: Rec = {
    id: m.id, el, title, body, kind: '', exiting: false,
    tx: new Spring(0, ENTER, () => apply(rec)),
    ty: new Spring(0, SETTLE, () => apply(rec)),
    op: new Spring(1, TWEEN_ONLY, () => apply(rec)),
  };
  // Langsung keluar saat diklik (responsif), lalu minta main menghapusnya.
  el.addEventListener('click', () => {
    if (rec.exiting) return;
    dismissed.add(rec.id);
    reconcile(currentItems);
    window.kilatBanner.dismiss(rec.id);
  });
  return rec;
}

function update(r: Rec, m: BannerItem): void {
  if (r.kind !== m.kind) { r.kind = m.kind; r.el.className = `msg ${m.kind}`; (r.el.firstChild as HTMLElement).textContent = ICON[m.kind]; }
  if (r.title.textContent !== m.title) r.title.textContent = m.title;
  if (r.body.textContent !== m.body) r.body.textContent = m.body;
}

function finishExit(r: Rec): void {
  r.tx.stop(); r.ty.stop(); r.op.stop();
  r.el.remove();
  if (recs.get(r.id) === r) recs.delete(r.id);
}

let currentItems: BannerItem[] = [];

/** Samakan DOM dengan daftar dari main; banner lama tidak dianimasikan ulang, sisanya merapat (FLIP). */
function reconcile(all: BannerItem[]): void {
  currentItems = all;
  const items = all.filter(m => !dismissed.has(m.id));
  const anim = animating();
  const wanted = new Set(items.map(m => m.id));
  const staying = [...recs.values()].filter(r => !r.exiting && wanted.has(r.id));

  // F: posisi lama banner yang tetap tampil.
  const before = new Map(staying.map(r => [r, r.el.getBoundingClientRect().top]));

  // Banner yang hilang: keluar dari alur (absolut di tempatnya), lalu geser ke kanan + memudar.
  // Semua diukur dulu sebelum ada yang dikeluarkan dari alur; kalau tidak, banner kedua sudah bergeser saat diukur.
  const leaving = [...recs.values()].filter(r => !r.exiting && !wanted.has(r.id));
  const spots = leaving.map(r => {
    const rect = r.el.getBoundingClientRect();
    // Posisi tata letak tanpa transform yang sedang berjalan (mis. masih merapat).
    return { bottom: rect.bottom - r.ty.value, left: rect.left - r.tx.value, width: rect.width };
  });
  leaving.forEach((r, i) => {
    r.exiting = true;
    if (!anim) { finishExit(r); return; }
    const s = spots[i]!;
    r.el.style.position = 'absolute';
    // Ditambatkan ke bawah seperti tumpukannya: jendela boleh membesar ke atas tanpa membuat banner ini melompat.
    r.el.style.bottom = `${window.innerHeight - s.bottom}px`;
    r.el.style.left = `${s.left}px`;
    r.el.style.width = `${s.width}px`;
    r.el.style.pointerEvents = 'none';
    r.op.tween(0, EXIT_MS, easeIn, { done: () => finishExit(r) });
    r.tx.tween(EXIT_TO_X, EXIT_MS, easeIn);
  });

  // Susun urutan (yang terbaru di atas) dan sisipkan banner baru.
  const fresh: Rec[] = [];
  items.forEach((m, i) => {
    let r = recs.get(m.id);
    if (!r || r.exiting) { r = make(m); recs.set(m.id, r); fresh.push(r); }
    update(r, m);
    const flow = [...stack.children].filter(el => (el as HTMLElement).style.position !== 'absolute');
    if (flow[i] !== r.el) stack.insertBefore(r.el, flow[i] ?? null);
  });

  // L-I-P: banner yang tetap tampil mulai dari posisi lamanya lalu merapat dengan spring.
  for (const r of staying) {
    const dy = before.get(r)! - r.el.getBoundingClientRect().top;
    if (!dy) continue;
    if (!anim) { r.ty.snap(0); continue; }
    r.ty.snap(r.ty.value + dy);
    r.ty.to(0, SETTLE);
  }

  for (const r of fresh) {
    if (!anim) continue;
    r.op.snap(0);
    r.tx.snap(ENTER_FROM_X);
    r.op.tween(1, ENTER_FADE_MS, easeOut);
    r.tx.to(0, ENTER);
  }
}

window.kilatBanner.onMessages((payload: BannerPayload) => {
  animations = payload.animations;
  reconcile(payload.items);
});
