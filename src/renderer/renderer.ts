import type { Filter, ItemView, Category } from '../main/types';
import type { ActivateMode, Category5, GlassTuning, KilatApi, Layout, ShowOpts, Snapshot, Style } from '../preload/preload';
import { Spring, easeIn, easeOut, settleAll, setTimeScale, type Ease, type SpringOpts } from './spring';
import { DEFAULT_MOTION, normalizeMotion, type MotionPrefs } from '../main/motion';
import { TabChord, type ChordAction } from './chord';
import { progressText } from '../main/indexer/progress';
import { Inspector } from './inspect';

declare global { interface Window { kilat: KilatApi } }

const api = window.kilat;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const body = document.body;
const card = $('card');
const top = $('top');
const bar = $('bar');
const slotEl = $('slot');
const mag = document.getElementById('mag') as unknown as SVGElement;
const promptEl = $('prompt');
const chip = $('chip');
const chipIco = $('chip-ico');
const chipLbl = $('chip-lbl');
const ghost = $('ghost');
const input = $<HTMLInputElement>('q');
const list = $<HTMLUListElement>('list');
const res = $('res');
const scroller = $('scroller');
const hl = $('hl');
const foot = $('foot');
const keysEl = $('keys');
const statusEl = $('status');
const fx = $('fx');
const grip = $('grip');
const iprog = $('iprog');

// ------------------------------------------------------------ tata letak (px)

let W = 680;            // lebar kartu (bisa diubah dengan pegangan pojok; lihat setLayout)
const BTN = 50;         // tombol kategori bulat
const GAP = 10;         // jarak antar tombol
const BARGAP = 12;      // jarak kapsul ↔ tombol pertama
let BAR_ALL = W - (5 * BTN + 4 * GAP) - BARGAP;     // lebar kapsul di "Semua" (378 pada lebar bawaan)
const BAR_MIN = 220;
const ROW = 50;
const LISTPAD = 6;      // padding atas/bawah daftar
const RES_TOP = 68;     // panel hasil di bawah kapsul
let maxRows = 9;        // baris terlihat maksimal (Pengaturan ukuran)

type Cat = Category5;
const CATS: Record<Cat, { label: string; ph: string; color: string; sketch: string }> = {
  app: { label: 'Aplikasi', ph: 'Cari aplikasi', color: '#3d7bff', sketch: '#9cc7ff' },
  file: { label: 'File', ph: 'Cari file', color: '#f29d18', sketch: '#ffd27a' },
  window: { label: 'Jendela', ph: 'Cari jendela terbuka', color: '#8e5cff', sketch: '#d0b3ff' },
  clip: { label: 'Clipboard', ph: 'Cari riwayat clipboard', color: '#14b39f', sketch: '#9fe6cf' },
  command: { label: 'Perintah', ph: 'Cari perintah', color: '#ff4f7e', sketch: '#ffa9a9' },
};
const ICON: Record<Cat, string> = {
  app: '<svg class="ic" viewBox="0 0 24 24"><rect x="4" y="4" width="6.5" height="6.5" rx="1.8"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.8"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.8"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.8"/></svg>',
  file: '<svg class="ic" viewBox="0 0 24 24"><path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.2h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/></svg>',
  window: '<svg class="ic" viewBox="0 0 24 24"><rect x="3.5" y="7" width="13" height="11" rx="2"/><path d="M8 7V5.5a1.5 1.5 0 0 1 1.5-1.5h9A1.5 1.5 0 0 1 20 5.5v8a1.5 1.5 0 0 1-1.5 1.5H16.5"/></svg>',
  clip: '<svg class="ic" viewBox="0 0 24 24"><rect x="5" y="5" width="14" height="16" rx="2.2"/><path d="M9 5V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v1"/><path d="M8.5 11h7M8.5 15h5"/></svg>',
  command: '<svg class="ic" viewBox="0 0 24 24"><path d="M13 2.5 5 13.5h6l-1 8 8-11h-6z"/></svg>',
};
const TAGS: Record<Category, string> = {
  calc: 'Hitung', app: 'Aplikasi', file: 'File', command: 'Perintah', web: 'Web', window: 'Jendela',
  clip: 'Clipboard', emoji: 'Emoji', note: 'Catatan', timer: 'Timer', process: 'Proses',
};
const GLYPH: Record<Category, string> = {
  calc: '＝', app: '▣', file: '📄', command: '⚙', web: '🌐', window: '🗔', clip: '📋', emoji: '🙂', note: '📝', timer: '⏱', process: '⛔',
};

let filter: Filter = 'all';
const DEFAULT_CATS: Cat[] = ['app', 'file', 'window', 'clip', 'command'];
let order: Cat[] = DEFAULT_CATS.slice();
let style: Style = 'klasik';
let glass: GlassTuning = { transparency: 60, effect: true, intensity: 60 };
/** Pengaturan → Animasi (kecepatan, kekenyalan, gaya muncul/morph/tutup, dst.). */
let motion: MotionPrefs = { ...DEFAULT_MOTION };
/** Kekenyalan 0…1: 0 = halus tanpa pantulan seperti video referensi. */
const LQ = () => motion.liquid / 100;
/** Durasi WAAPI & timer ikut Kecepatan (spring & tween sudah lewat setTimeScale). */
const ms = (x: number) => (x * 100) / motion.speed;
let hasSnap = false;
let results: ItemView[] = [];
let selected = 0;
let armed: string | null = null; // id item yang menunggu Enter kedua
let seq = 0;
let timer: number | undefined;
let animations = true;
let mouseOver: boolean | null = null;

// ------------------------------------------------------------ Liquid Glass: urutan gerak (tempo "Cepat")

/** Tombol kategori muncul satu per satu setelah kapsul: jeda awal, jarak antar tombol, lama letupan (ms). */
const CAT_DELAY = 60;
const CAT_STAGGER = 38;
const CAT_POP = 170;
/** Setelah ikon mendarat di chip: kapsul mulai memanjang, lalu panel hasil turun (ms). */
const LAND_TO_GROW = 30;
const PANEL_AFTER = 140;
/** Baris hasil masuk satu per satu saat panel terbuka (ms). */
const ROW_STAGGER_OPEN = 26;

/** Sedang menjalankan bagian yang animasinya dimatikan di Pengaturan → Animasi (pilihan "Tanpa"). */
let quiet = false;
/** Jalankan `f` tanpa animasi bila `off` (hanya bagian itu; animasi lain tetap berjalan). */
function maybeQuiet(off: boolean, f: () => void): void {
  if (!off || quiet) { f(); return; }
  quiet = true;
  try { f(); } finally { quiet = false; }
}

/** Jendela sedang tampil (antara "show" dan "hidden"); selagi tersembunyi tidak ada yang dianimasikan. */
let visible = false;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const darkMode = window.matchMedia('(prefers-color-scheme: dark)');
/**
 * Satu-satunya sumber kebenaran: animasi hanya berjalan bila jendela tampil, pengaturan mengizinkan,
 * dan Windows tidak meminta gerak dikurangi ("Animation effects").
 */
const animating = () => !quiet && visible && animations && !reducedMotion.matches;

// ------------------------------------------------------------ parameter animasi (mudah disetel ulang)

/** Kartu membuka: sedikit overshoot lalu mantap. */
const CARD_OPEN: SpringOpts = { frequency: 3.2, damping: 0.72, precision: 0.05 };
const CARD_SCALE: SpringOpts = { ...CARD_OPEN, precision: 0.0005 };
const CARD_FROM_Y = -8;
const CARD_FROM_SCALE = 0.96;
const CARD_FADE_IN_MS = 120;
/** Kartu menutup: cepat, tanpa pantulan. Fallback di bawah (140 ms) dan di main (200 ms) harus lebih panjang. */
const CARD_CLOSE_MS = 100;
const CARD_CLOSE_SCALE = 0.985;
const CLOSE_FALLBACK_MS = 140;
/** Liquid Glass: muncul "mengembun" (blur → tajam), menutup mengecil ke pusat sambil buram. */
const GLASS_FADE_IN_MS = 130;
const GLASS_CLOSE_MS = 160;
const GLASS_CLOSE_SCALE = 0.94;
const GLASS_CLOSE_FALLBACK_MS = 190;
/** Label chip memudar masuk setelah teks mulai bergeser. */
const LABEL_DELAY_MS = 70;
const LABEL_IN_MS = 160;
/** Sorotan yang tertinggal lebih dari satu baris (panah ditahan, PageUp/Down) dikejar dengan spring cepat. */
const HL_FAST: SpringOpts = { frequency: 14, damping: 0.9, precision: 0.1 };
/** Efek melar sorotan: scaleY = 1 + min(|v|·k, maks), v dalam px/detik. */
const STRETCH_K = 0.0001;
const STRETCH_MAX = 0.08;
/** Baris baru masuk (dipakai Klasik & Aurora). */
const ROW_IN_MS = 140;
const ROW_IN_Y = 6;
const ROW_STAGGER_MS = 18;
const ROW_STAGGER_MAX = 6;
/** Getaran peringatan konfirmasi (impuls velocity, px/detik). */
const SHAKE: SpringOpts = { frequency: 6, damping: 0.35, precision: 0.05 };
const SHAKE_KICK = 220;
/** Opacity selalu tanpa pantulan, supaya elemen yang memudar tidak "muncul lagi". */
const FADE: SpringOpts = { frequency: 5.5, damping: 1, precision: 0.01 };
const FADE_FAST: SpringOpts = { frequency: 11, damping: 1, precision: 0.01 };
/** Teks input menghilang dulu sebelum hantu ikon melintasinya (kembali ke Semua). */
const FADE_QUICK: SpringOpts = { frequency: 18, damping: 1, precision: 0.04 };
const TWEEN_ONLY: SpringOpts = { frequency: 1, damping: 1, precision: 0.001 };

/** Preset gerak per gaya: morph (kapsul, tombol, hantu), h (tinggi panel), hl (sorotan), pop (ikon chip). */
interface Preset { morph: SpringOpts; h: SpringOpts; hl: SpringOpts; pop: SpringOpts; squish: number; rowPop: number; wobble: number }
const sp = (frequency: number, damping: number, precision: number): SpringOpts => ({ frequency, damping, precision });
const PRESETS: Record<Exclude<Style, 'glass'>, Preset> = {
  klasik: { morph: sp(3.6, 0.8, 0.2), h: sp(4.5, 0.9, 0.25), hl: sp(7, 0.85, 0.1), pop: sp(5, 0.75, 0.002), squish: 0, rowPop: 0, wobble: 9 },
  aurora: { morph: sp(3.4, 0.68, 0.2), h: sp(4.5, 0.85, 0.25), hl: sp(7.5, 0.8, 0.1), pop: sp(5, 0.6, 0.002), squish: 0, rowPop: 0, wobble: 9 },
  terminal: { morph: sp(9, 1, 0.2), h: sp(10, 1, 0.25), hl: sp(16, 1, 0.1), pop: sp(9, 1, 0.002), squish: 0, rowPop: 0, wobble: 0 },
  sketsa: { morph: sp(3.3, 0.66, 0.2), h: sp(4.2, 0.8, 0.25), hl: sp(6, 0.7, 0.1), pop: sp(4.5, 0.6, 0.002), squish: 0, rowPop: 0, wobble: 9 },
};
/**
 * Liquid Glass: L = 0 (halus tanpa pantulan, seperti video referensi; bawaan) … 1 (seperti air:
 * morph kenyal, baris meletup, tombol bergoyang).
 */
export function glassPreset(L: number): Preset {
  const lerp = (a: number, b: number) => a + (b - a) * L;
  return {
    morph: sp(lerp(3.6, 2.6), lerp(0.95, 0.36), 0.2), h: sp(lerp(4.5, 3.3), lerp(0.95, 0.42), 0.25),
    hl: sp(lerp(7, 4.8), lerp(0.9, 0.42), 0.1), pop: sp(lerp(5, 3.4), lerp(0.9, 0.32), 0.002),
    squish: L * 16, rowPop: L * 0.45, wobble: L * 10,
  };
}
const P = (): Preset => (style === 'glass' ? glassPreset(LQ()) : PRESETS[style]);
const precise = (o: SpringOpts, precision: number): SpringOpts => ({ ...o, precision });
/** Tombol yang lebih jauh bergerak sedikit lebih lambat (efek beruntun). */
const staggered = (o: SpringOpts, i: number): SpringOpts => ({ ...o, frequency: o.frequency * (1.15 - i * 0.07) });

/** Jalankan spring, atau langsung lompat bila animasi dimatikan. */
function go(s: Spring, target: number, opts?: SpringOpts): void {
  if (animating()) s.to(target, opts); else { if (opts) s.opts = { ...s.opts, ...opts }; s.snap(target); }
}
/** onRest sekali pakai. */
function once(s: Spring, fn: () => void): void {
  s.onRest = () => { s.onRest = null; fn(); };
}
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

// ------------------------------------------------------------ kartu (buka/tutup)

const cardY = new Spring(0, CARD_OPEN, applyCard);
const cardS = new Spring(1, CARD_SCALE, applyCard);
const cardO = new Spring(1, TWEEN_ONLY, applyCard);
/** Liquid Glass "mengembun": kartu buram selagi muncul/menghilang (sesuai pilihan muncul/tutup). */
let cardBlur = false;

function applyCard(): void {
  const moving = cardY.moving || cardS.moving || cardO.moving;
  // Saat diam & terbuka, gaya inline dikosongkan: tampilan statis persis seperti tanpa animasi.
  card.style.transform = cardY.value === 0 && cardS.value === 1 ? '' : `translateY(${cardY.value}px) scale(${cardS.value})`;
  card.style.opacity = cardO.value === 1 ? '' : String(cardO.value);
  // Liquid Glass "mengembun": tajam saat terlihat penuh, buram selagi muncul/menghilang.
  card.style.filter = cardBlur && cardO.value < 1 ? `blur(${((1 - cardO.value) * 8).toFixed(2)}px)` : '';
  card.style.willChange = moving ? 'transform, opacity' + (style === 'glass' ? ', filter' : '') : '';
}

// ------------------------------------------------------------ kapsul

const barW = new Spring(BAR_ALL, PRESETS.klasik.morph, applyBar);
const squish = new Spring(0, { frequency: 4, damping: 0.32, precision: 0.01 }, applyBar);

/** Lebar dibatasi (tak melewati tepi kartu); kelebihan pantulan diubah jadi sedikit "menggembung" vertikal. */
function applyBar(): void {
  const v = barW.value;
  const w = Math.max(BAR_MIN, Math.min(W, v));
  const k = Math.min(Math.max(0, v - W), 40) / 40;
  bar.style.width = `${w}px`;
  const s = squish.value;
  const sx = 1 + 0.012 * s, sy = 1 - 0.03 * s + 0.06 * k;
  bar.style.transform = sx !== 1 || sy !== 1 ? `scale(${sx}, ${sy})` : '';
  bar.style.willChange = barW.moving || squish.moving ? 'transform, width' : '';
  if (style === 'glass') {
    // Sorotan kaca bergeser mengikuti gerak, seperti permukaan air.
    const hx = Math.max(-25, Math.min(25, s * 2.5 + barW.velocity * 0.012));
    bar.style.setProperty('--hx', `${hx.toFixed(2)}%`);
    bar.style.setProperty('--hy', `${(-s * 1.5).toFixed(2)}%`);
    if (hasSnap) placeGlass(bar, bar.querySelector('.gbg') as HTMLElement, 0, w, 56);
    sweepCats(w);
  }
}

/**
 * Liquid Glass: tombol kategori disapu oleh tepi kanan kapsul yang memanjang (memudar satu per satu),
 * dan muncul lagi saat kapsul memendek kembali ke "Semua".
 */
function sweepCats(w: number): void {
  if (!cats.size) return;
  const p = P();
  for (const r of cats.values()) {
    const left = catLeft(r.i);
    if (filter !== 'all') {
      if (w > left + 6 && r.o.target > 0) { go(r.o, 0, FADE_FAST); go(r.s, 0.7, precise(p.morph, 0.002)); }
    } else if (r.c !== returning && w < left - 4 && r.o.target < 1) {
      go(r.o, 1, FADE);
      r.s.snap(Math.min(r.s.value, 0.7));
      go(r.s, 1, precise(p.pop, 0.002));
    }
  }
}

/** Ruang chip di kiri kapsul: input bergeser mulus dan tidak pernah tertimpa label. */
const slotW = new Spring(52, PRESETS.klasik.morph, () => { slotEl.style.width = `${Math.max(0, slotW.value)}px`; });
const qO = new Spring(1, FADE, () => { input.style.opacity = qO.value >= 1 ? '' : String(clamp01(qO.value)); });
/** Label chip ("Aplikasi") memudar masuk setelah ikon mendarat (Liquid Glass). */
const lblO = new Spring(1, FADE, () => { chipLbl.style.opacity = lblO.value >= 1 ? '' : String(clamp01(lblO.value)); });
const magO = new Spring(1, FADE, () => {
  const m = clamp01(magO.value);
  for (const el of [mag, promptEl] as Array<HTMLElement | SVGElement>) {
    el.style.opacity = m >= 1 ? '' : String(m);
    el.style.visibility = m < 0.02 ? 'hidden' : '';
  }
});

const measureCtx = document.createElement('canvas').getContext('2d')!;
function measure(text: string, el: HTMLElement): number {
  const cs = getComputedStyle(el);
  measureCtx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  return measureCtx.measureText(text).width;
}
function labelFor(c: Cat): string { return style === 'terminal' ? `[${CATS[c].label.toUpperCase()}]>` : CATS[c].label; }
function slotAll(): number { return style === 'terminal' ? 18 + measure(promptEl.textContent ?? '', promptEl) + 12 : 18 + 22 + 12; }
function slotFor(c: Cat): number { return 7 + 40 + 8 + measure(labelFor(c), chipLbl) + 6 + 14; }

// ------------------------------------------------------------ tombol kategori

interface CatRec { c: Cat; i: number; el: HTMLButtonElement; gbg: HTMLDivElement; s: Spring; o: Spring; x: Spring; h: Spring }
const cats = new Map<Cat, CatRec>();

function catLeft(i: number): number { return BAR_ALL + BARGAP + i * (BTN + GAP); }
function catColor(c: Cat): string { return style === 'sketsa' ? CATS[c].sketch : CATS[c].color; }

function applyCat(r: CatRec): void {
  r.el.style.left = `${catLeft(r.i)}px`;
  const x = r.x.value, s = r.s.value * r.h.value;
  r.el.style.transform = x === 0 && s === 1 ? '' : `translateX(${x}px) scale(${s})`;
  const o = clamp01(r.o.value);
  r.el.style.opacity = o >= 1 ? '' : String(o);
  r.el.style.visibility = o < 0.01 ? 'hidden' : '';
  r.el.style.pointerEvents = o > 0.5 ? '' : 'none';
  r.el.style.willChange = r.x.moving || r.s.moving || r.o.moving || r.h.moving ? 'transform, opacity' : '';
  if (hasSnap) placeGlass(r.el, r.gbg, x, BTN, BTN);
}

function buildCats(): void {
  hideTip(true);
  for (const r of cats.values()) { r.s.stop(); r.o.stop(); r.x.stop(); r.h.stop(); r.el.remove(); }
  cats.clear();
  order.forEach((c, i) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.tabIndex = -1;
    el.className = `cat surf ${i % 2 ? 'even' : 'odd'}`;
    el.dataset.cat = c;
    el.setAttribute('aria-label', `${CATS[c].label} (Tab+${i + 1})`);
    el.innerHTML = `<div class="gbg"></div>${ICON[c]}<span class="dg">${i + 1}</span>`;
    top.insertBefore(el, ghost);
    const rec: CatRec = { c, i, el, gbg: el.querySelector('.gbg') as HTMLDivElement, s: null!, o: null!, x: null!, h: null! };
    el.addEventListener('mousedown', e => { e.preventDefault(); hideTip(true); setFilter(filter === c ? 'all' : c); });
    el.addEventListener('mouseenter', () => hoverCat(rec, true));
    el.addEventListener('mouseleave', () => hoverCat(rec, false));
    const apply = () => applyCat(rec);
    rec.s = new Spring(1, precise(P().morph, 0.002), apply);
    rec.o = new Spring(1, FADE, apply);
    rec.x = new Spring(0, P().morph, apply);
    rec.h = new Spring(1, HOVER, apply);
    cats.set(c, rec);
    apply();
  });
  paintCats();
}

function paintCats(): void {
  for (const r of cats.values()) {
    // Liquid Glass memakai keterangan sendiri (#tip); gaya lain memakai tooltip bawaan.
    r.el.title = style === 'glass' ? '' : `${CATS[r.c].label} (Tab+${r.i + 1})`;
    if (style !== 'glass') { r.el.classList.remove('hov'); r.h.snap(1); }
    r.el.style.setProperty('--cc', catColor(r.c));
    r.el.style.background = style === 'sketsa' ? catColor(r.c) : '';
  }
}

// ------------------------------------------------------------ Liquid Glass: hover, keterangan, muncul bertahap

/** Hover: tombol membesar sedikit (kenyal sesuai "Kekenyalan") dan kacanya memutih. */
const HOVER: SpringOpts = { frequency: 6, damping: 0.62, precision: 0.001 };
const HOVER_SCALE = 1.08;
const TIP_IN_MS = 160;
const TIP_OUT_MS = 100;
const tip = document.createElement('div');
tip.id = 'tip';
tip.setAttribute('role', 'tooltip');
top.appendChild(tip);
let tipTimer: number | undefined;
let tipFor: CatRec | null = null;

function hoverCat(r: CatRec, on: boolean): void {
  if (style !== 'glass') return;
  r.el.classList.toggle('hov', on && filter === 'all');
  go(r.h, on && filter === 'all' ? HOVER_SCALE : 1, { ...HOVER, damping: 0.95 - 0.5 * LQ() });
  window.clearTimeout(tipTimer);
  // Jeda keterangan adalah pilihan pengguna dalam ms, tidak ikut Kecepatan.
  if (on && filter === 'all' && motion.tip) tipTimer = window.setTimeout(() => showTip(r), motion.tipDelay);
  else hideTip();
}

/** Keterangan di bawah tombol: nama kategori + pintasannya, muncul setelah kursor diam. */
function showTip(r: CatRec): void {
  if (!visible || filter !== 'all' || r.o.value < 0.5) return;
  tipFor = r;
  const name = document.createElement('span');
  name.className = 'lb';
  name.textContent = CATS[r.c].label;
  const plus = document.createElement('span');
  plus.className = 'pl';
  plus.textContent = '+';
  tip.replaceChildren(name, ...kbd('Tab'), plus, ...kbd(String(r.i + 1)));
  tip.style.display = 'flex';
  const w = tip.offsetWidth;
  const cx = catLeft(r.i) + BTN / 2;
  // Tetap di dalam margin transparan jendela (PAD_X 40 px) supaya tidak terpotong.
  tip.style.left = `${Math.round(Math.max(-30, Math.min(W + 30 - w, cx - w / 2)))}px`;
  for (const a of tip.getAnimations()) a.cancel();
  if (animating()) {
    tip.animate([{ opacity: 0, transform: 'translateY(4px) scale(.96)' }, { opacity: 1, transform: 'none' }],
      { duration: ms(TIP_IN_MS), easing: 'cubic-bezier(.2,.8,.2,1)' });
  }
}

function hideTip(now = false): void {
  window.clearTimeout(tipTimer);
  if (!tipFor) return;
  tipFor = null;
  for (const a of tip.getAnimations()) a.cancel();
  if (now || !animating()) { tip.style.display = 'none'; return; }
  tip.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms(TIP_OUT_MS), easing: 'ease-in' }).onfinish = () => {
    if (!tipFor) tip.style.display = 'none';
  };
}

const easeOutBack = (c: number): Ease => t => 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;

/**
 * Saat dibuka: kapsul dulu, lalu tombol kategori muncul satu per satu di tempatnya.
 * Kekenyalan 0 = membesar halus tanpa melewati ukurannya (easeOutBack(0) = ease-out).
 */
function popCatsIn(): void {
  if (!motion.catStagger) return;
  const L = LQ();
  for (const r of cats.values()) {
    const delay = CAT_DELAY + r.i * CAT_STAGGER;
    r.o.snap(0);
    r.s.snap(0.4 + 0.2 * (1 - L));
    r.o.tween(1, CAT_POP * 0.6, easeOut, { delay });
    r.s.tween(1, CAT_POP, easeOutBack(2.2 * L), { delay });
  }
}

// ------------------------------------------------------------ hantu (ikon yang terbang) & chip

const gx = new Spring(0, PRESETS.klasik.morph, applyGhost);
const gy = new Spring(0, PRESETS.klasik.morph, applyGhost);
const gs = new Spring(1, precise(PRESETS.klasik.morph, 0.002), applyGhost);
/** Dipanggil sekali saat ketiga spring hantu sudah diam. */
let landing: (() => void) | null = null;

function applyGhost(): void {
  ghost.style.transform = `translate(${gx.value}px, ${gy.value}px) scale(${gs.value})`;
}
const ghostShown = () => ghost.style.display === 'grid';

function onGhostRest(): void {
  if (gx.moving || gy.moving || gs.moving || !landing) return;
  const f = landing;
  landing = null;
  f();
}

/** Terbangkan hantu sehingga kotak visualnya (pusat-skala) tepat di (x, y) berukuran w. */
function flyGhost(x: number, y: number, w: number, o: SpringOpts, done: () => void, scalePrecision = 0.002): void {
  const off = (BTN - w) / 2;
  landing = done;
  for (const s of [gx, gy, gs]) s.onRest = null;
  gx.to(x - off, o);
  gy.to(y - off, o);
  gs.to(w / BTN, precise(o, scalePrecision));
  // onRest dipasang setelah ketiganya dimulai: spring yang sudah di target tidak mendaratkan terlalu dini.
  for (const s of [gx, gy, gs]) s.onRest = onGhostRest;
  onGhostRest();
}

function placeGhost(c: Cat, x: number, y: number, w: number): void {
  ghost.innerHTML = ICON[c];
  ghost.style.setProperty('--cc', catColor(c));
  ghost.style.color = style === 'sketsa' ? '#2a2a2a' : '';
  if (ghostShown()) return; // sedang terbang: lanjut dari posisinya sekarang
  ghost.style.display = 'grid';
  for (const s of [gx, gy, gs]) s.onRest = null;
  const off = (BTN - w) / 2;
  gx.snap(x - off); gy.snap(y - off); gs.snap(w / BTN);
}

function hideGhost(): void {
  ghost.style.display = 'none';
  ghost.classList.remove('glassy', 'back');
  landing = null;
  qO.onRest = null;
  for (const s of [gx, gy, gs]) { s.onRest = null; s.snap(s.target); }
}

/** Posisi elemen relatif ke `root` lewat rantai offset (tidak terpengaruh transform), supaya hantu mendarat tepat. */
function offsetIn(el: HTMLElement, root: HTMLElement | null): { x: number; y: number } {
  let x = 0, y = 0;
  let e: HTMLElement | null = el;
  while (e && e !== root) {
    x += e.offsetLeft; y += e.offsetTop;
    const p = e.offsetParent as HTMLElement | null;
    if (p && p !== root) { x += p.clientLeft; y += p.clientTop; }
    e = p;
  }
  return { x, y };
}
function chipTarget(): { x: number; y: number; w: number } {
  const o = offsetIn(chipIco, top);
  return { x: o.x, y: o.y, w: chipIco.offsetWidth };
}

const chipO = new Spring(0, FADE, applyChip);
const chipS = new Spring(1, PRESETS.klasik.pop, applyChip);
function applyChip(): void {
  const o = clamp01(chipO.value);
  chip.style.opacity = String(o);
  chipIco.style.transform = chipS.value === 1 ? '' : `scale(${chipS.value})`;
}

function paintChip(c: Cat): void {
  chip.style.setProperty('--cc', catColor(c));
  chipIco.innerHTML = ICON[c];
  chipIco.style.color = style === 'sketsa' ? '#2a2a2a' : '';
  chipLbl.textContent = labelFor(c);
}

function landChip(): void {
  const p = P();
  ghost.style.display = 'none';
  // Ukuran sama persis dengan hantu, lalu "meletup" lewat impuls kecepatan (tanpa lompatan ukuran).
  chipO.snap(1);
  chipS.snap(1);
  if (animating()) chipS.to(1, p.pop).kick(-1.4);
  go(qO, 1, FADE);
}

// ------------------------------------------------------------ morph kategori

function collapseCats(p: Preset): void {
  for (const r of cats.values()) {
    go(r.x, -24 - r.i * 6, staggered(p.morph, r.i));
    go(r.s, 0.5, staggered(precise(p.morph, 0.002), r.i));
    go(r.o, 0, staggered(FADE_FAST, r.i));
  }
}

/** Ganti kategori. Tanpa animasi, semuanya langsung ke keadaan akhir. */
function setFilter(next: Filter): void {
  if (next === filter) { input.focus(); return; }
  hideTip(true);
  maybeQuiet(motion.morph === 'tanpa', () => (style === 'glass' ? setFilterGlass(next) : setFilterStyled(next)));
}

function setFilterStyled(next: Filter): void {
  const prev = filter;
  filter = next;
  const p = P();
  const anim = animating();
  if (next === 'all') {
    // Kembali: chip ditukar dengan hantu dalam frame yang sama, hantu terbang ke tombolnya, tombol muncul lagi.
    const r = prev === 'all' ? undefined : cats.get(prev);
    input.placeholder = 'Cari dengan Kilat';
    go(barW, BAR_ALL, p.morph);
    go(slotW, slotAll(), p.morph);
    for (const rr of cats.values()) {
      go(rr.x, 0, staggered(p.morph, rr.i));
      go(rr.s, 1, staggered(precise(p.morph, 0.002), rr.i));
      if (rr !== r) go(rr.o, 1, staggered(FADE, rr.i));
    }
    if (r && anim) {
      const t = chipTarget();
      placeGhost(r.c, t.x, t.y, t.w);
      chipO.snap(0); magO.snap(0);
      r.o.snap(0); r.x.snap(0); r.s.snap(1);
      landing = null;
      const fly = () => flyGhost(catLeft(r.i), 3, BTN, p.morph, () => {
        ghost.style.display = 'none';
        r.o.snap(1);
        go(magO, 1, FADE);
        go(qO, 1, FADE);
      });
      // Hantu baru berangkat setelah teks input pudar, karena jalurnya melintasi teks.
      if (qO.value < 0.05) { qO.snap(0); fly(); } else { once(qO, fly); qO.to(0, FADE_QUICK); }
    } else {
      hideGhost(); chipO.snap(0); magO.snap(1); qO.snap(1);
      if (r) r.o.snap(1);
    }
    if (style === 'aurora') burstAt(bar, 0.5);
  } else {
    const r = cats.get(next)!;
    paintChip(next);
    input.placeholder = CATS[next].ph;
    go(slotW, slotFor(next), p.morph);
    if (prev === 'all') {
      // Masuk: hanya hantu yang terlihat sampai mendarat tepat di kotak ikon chip; lalu ditukar dalam frame yang sama.
      go(barW, W, p.morph);
      collapseCats(p);
      magO.snap(0);
      if (anim) {
        chipO.snap(0);
        qO.onRest = null;
        qO.to(0, FADE_FAST);
        placeGhost(next, catLeft(r.i) + r.x.value, 3, BTN * r.s.value);
        r.o.snap(0);
        const t = chipTarget();
        flyGhost(t.x, t.y, t.w, p.morph, landChip);
      } else {
        hideGhost(); r.o.snap(0); chipO.snap(1); chipS.snap(1); qO.snap(1);
      }
    } else if (ghostShown() && landing) {
      // Hantu masih terbang ke chip: cukup ganti ikonnya; pendaratan tetap ke chip.
      placeGhost(next, 0, 0, 0);
      landing = landChip;
    } else {
      // Antar kategori: ikon chip "meletup" berganti.
      hideGhost();
      chipO.snap(1);
      if (anim) { chipS.snap(0.4); chipS.to(1, p.pop); } else chipS.snap(1);
      qO.snap(1);
    }
    if (style === 'aurora') burstAt(chipIco);
  }
  selected = 0;
  armed = null;
  input.focus();
  queueSearch(true);
}

// ------------------------------------------------------------ morph Liquid Glass (urutan seperti video referensi)

/** Timer urutan morph; dibatalkan bila kategori berganti lagi atau jendela ditutup. */
let morphTimers: number[] = [];
function later(t: number, f: () => void): void {
  if (t <= 0 || !animating()) { f(); return; }
  morphTimers.push(window.setTimeout(f, ms(t)));
}
function clearMorph(): void {
  for (const t of morphTimers) window.clearTimeout(t);
  morphTimers = [];
}
/** Kategori yang ikonnya sedang terbang kembali ke tombolnya (jangan dimunculkan oleh sapuan). */
let returning: Cat | null = null;
/** Panel hasil ditahan sampai kapsul selesai memanjang, lalu turun dan barisnya masuk satu per satu. */
let panelHeld = false;
/** Teks ketikan disembunyikan sementara selama ikon meluncur masuk (dikembalikan di landGlass). */
let textHidden = false;

function releasePanel(): void {
  if (!panelHeld) return;
  panelHeld = false;
  if (!results.length) return;
  layout();
  enterRowsGlass([...rows.values()].sort((a, b) => a.index - b.index), true);
}

/** Placeholder berganti dengan pudar singkat (tidak terlihat bila ada teks). */
function swapPlaceholder(text: string): void {
  if (input.placeholder === text) return;
  if (!animating() || input.value) { input.placeholder = text; return; }
  once(qO, () => { input.placeholder = text; go(qO, 1, FADE); });
  qO.to(0, FADE_QUICK);
}

/**
 * Masuk kategori: tombol berubah menjadi bulatan berwarna dan meluncur di dalam kapsul ke kiri →
 * label memudar masuk & teks bergeser → kapsul memanjang sambil menyapu tombol lain → placeholder berganti →
 * panel turun dan baris masuk satu per satu. Kembali ke "Semua" memutar urutan itu.
 */
/**
 * Ikon yang meluncur di dalam kapsul hampir tidak memantul (tidak boleh keluar dari tepi kapsul) dan
 * mendarat cepat; kekenyalan "Liquid" tampil di letupan chip & kapsul setelah mendarat.
 */
const FLIGHT_SCALE_PRECISION = 0.012;
const flight = (p: Preset): SpringOpts => sp(p.morph.frequency * 1.2, Math.max(0.86, p.morph.damping), 0.3);

/**
 * Morph "Pudar cepat": tanpa ikon terbang. Chip & label memudar masuk, tombol lain memudar keluar,
 * kapsul memanjang; kembali ke "Semua" memutar kebalikannya.
 */
function setFilterGlassFade(prev: Filter, next: Filter): void {
  const p = P();
  hideGhost();
  returning = null;
  if (next === 'all') {
    go(barW, BAR_ALL, p.morph);
    go(slotW, slotAll(), p.morph);
    go(chipO, 0, FADE_FAST);
    go(lblO, 0, FADE_FAST);
    go(magO, 1, FADE);
    swapPlaceholder('Cari dengan Kilat');
    for (const r of cats.values()) { r.x.snap(0); r.s.snap(1); r.h.snap(1); go(r.o, 1, FADE); }
    return;
  }
  const c = next as Cat;
  if (prev === 'all') { chipO.snap(0); lblO.snap(0); }
  chipS.snap(1);
  go(chipO, 1, FADE);
  go(lblO, 1, FADE);
  go(magO, 0, FADE_FAST);
  go(slotW, slotFor(c), p.morph);
  go(barW, W, p.morph);
  for (const r of cats.values()) go(r.o, 0, FADE_FAST);
  swapPlaceholder(CATS[c].ph);
  if (prev === 'all') { panelHeld = true; later(PANEL_AFTER, releasePanel); }
}

function setFilterGlass(next: Filter): void {
  const prev = filter;
  filter = next;
  const p = P(), anim = animating();
  clearMorph();
  panelHeld = false;
  slotW.onRest = null;
  // Teks yang disembunyikan untuk penerbangan masuk: tetap tersembunyi selama ikon masih meluncur
  // (cabang "Masih meluncur" di bawah); jalur lain mengembalikannya sendiri.
  const wasHidden = textHidden;
  textHidden = false;
  if (anim && motion.morph === 'pudar') {
    if (wasHidden) go(qO, 1, FADE);
    setFilterGlassFade(prev, next);
    selected = 0;
    armed = null;
    input.focus();
    queueSearch(true);
    return;
  }
  if (next === 'all') {
    const r = prev === 'all' ? undefined : cats.get(prev);
    returning = r && anim ? r.c : null;
    go(barW, BAR_ALL, p.morph);
    go(slotW, slotAll(), p.morph);
    go(lblO, 0, FADE_FAST);
    if (r && anim) {
      const c = chipTarget();
      placeGhost(r.c, c.x, c.y, c.w);
      landing = null;
      chipO.snap(0); magO.snap(0);
      r.o.snap(0); r.x.snap(0); r.s.snap(1); r.h.snap(1);
      ghost.classList.add('glassy', 'back'); // kembali menjadi kaca selama terbang
      const fly = () => flyGhost(catLeft(r.i), 3, BTN, flight(p), () => {
        ghost.style.display = 'none';
        ghost.classList.remove('glassy', 'back');
        returning = null;
        r.o.snap(1);
        go(magO, 1, FADE);
        input.placeholder = 'Cari dengan Kilat';
        go(qO, 1, FADE);
      }, FLIGHT_SCALE_PRECISION);
      // Jalur kembali melintasi teks: teks pudar dulu.
      if (qO.value < 0.05) { qO.snap(0); fly(); } else { once(qO, fly); qO.to(0, FADE_QUICK); }
    } else {
      hideGhost();
      returning = null;
      chipO.snap(0); lblO.snap(0); magO.snap(1); qO.snap(1);
      input.placeholder = 'Cari dengan Kilat';
      for (const rr of cats.values()) { rr.o.snap(1); rr.s.snap(1); rr.x.snap(0); }
    }
  } else {
    const r = cats.get(next)!;
    paintChip(next);
    if (prev === 'all') {
      go(magO, 0, FADE_FAST);
      if (anim) {
        chipO.snap(0); lblO.snap(0);
        placeGhost(next, catLeft(r.i) + r.x.value, 3, BTN * r.s.value * r.h.value);
        r.o.snap(0); r.h.snap(1); r.el.classList.remove('hov');
        // Mulai sebagai tombol kaca, lalu "terisi" warna kategori sambil meluncur.
        ghost.classList.remove('back');
        ghost.classList.add('glassy');
        void ghost.offsetWidth;
        ghost.classList.remove('glassy');
        panelHeld = true;
        // Ada teks: teks memudar cepat supaya ikon yang meluncur tidak menimpanya; muncul lagi
        // setelah teks selesai bergeser ke kanan (landGlass).
        if (input.value && qO.value > 0.05) { qO.onRest = null; qO.to(0, FADE_QUICK); textHidden = true; }
        const c = chipTarget();
        flyGhost(c.x, c.y, c.w, flight(p), landGlass, FLIGHT_SCALE_PRECISION);
      } else {
        hideGhost();
        chipO.snap(1); chipS.snap(1); lblO.snap(1); qO.snap(1);
        slotW.snap(slotFor(next)); barW.snap(W);
        input.placeholder = CATS[next].ph;
        for (const rr of cats.values()) rr.o.snap(0);
      }
    } else if (ghostShown() && landing) {
      // Masih meluncur: cukup ganti ikonnya; pendaratan tetap ke chip.
      placeGhost(next, 0, 0, 0);
      go(r.o, 0, FADE_FAST);
      panelHeld = true;
      textHidden = wasHidden;
    } else {
      // Antar kategori: ikon meletup berganti, label baru memudar masuk, kapsul bergetar kecil.
      hideGhost();
      chipO.snap(1);
      if (wasHidden) go(qO, 1, FADE);
      go(r.o, 0, FADE_FAST);
      // Kekenyalan 0: ikon berganti dengan membesar halus; makin kenyal makin "meletup".
      if (anim) { chipS.snap(0.85 - 0.45 * LQ()); chipS.to(1, p.pop); lblO.snap(0); lblO.to(1, FADE); } else { chipS.snap(1); lblO.snap(1); }
      go(slotW, slotFor(next), p.morph);
      if (barW.target !== W) go(barW, W, p.morph);
      swapPlaceholder(CATS[next].ph);
      if (p.squish && anim) squish.kick(p.squish * 0.7);
    }
  }
  selected = 0;
  armed = null;
  input.focus();
  queueSearch(true);
}

function landGlass(): void {
  if (filter === 'all') return;
  const p = P(), c = filter as Cat;
  ghost.style.display = 'none';
  chipO.snap(1);
  chipS.snap(1);
  // Letupan saat mendarat hanya bila kenyal; Kekenyalan 0 = mendarat diam seperti di video.
  if (animating() && LQ() > 0) chipS.to(1, p.pop).kick(-2 * LQ());
  // Teks bergeser ke kanan dulu, label menyusul memudar masuk (tidak menimpa teks).
  go(slotW, slotFor(c), p.morph);
  lblO.snap(0);
  if (animating()) lblO.tween(1, LABEL_IN_MS, easeOut, { delay: LABEL_DELAY_MS }); else lblO.snap(1);
  if (p.squish && animating()) squish.kick(p.squish * 0.5);
  if (textHidden) {
    textHidden = false;
    const show = () => go(qO, 1, FADE);
    if (!animating() || Math.abs(slotW.value - slotFor(c)) < 0.5) show(); else once(slotW, show);
  }
  later(LAND_TO_GROW, () => go(barW, W, p.morph));
  swapPlaceholder(CATS[c].ph);
  later(PANEL_AFTER, releasePanel);
}

/** Kembalikan kapsul ke "Semua" tanpa animasi (saat disembunyikan, atau setelah gaya/urutan berubah). */
function resetCats(): void {
  filter = 'all';
  input.placeholder = 'Cari dengan Kilat';
  hideGhost();
  hideTip(true);
  clearMorph();
  panelHeld = false;
  textHidden = false;
  slotW.onRest = null;
  returning = null;
  barW.snap(BAR_ALL);
  squish.snap(0);
  slotW.snap(slotAll());
  chipO.snap(0); chipS.snap(1); magO.snap(1); qO.snap(1); lblO.snap(1);
  for (const r of cats.values()) { r.x.snap(0); r.s.snap(1); r.o.snap(1); r.h.snap(1); r.el.classList.remove('hov'); }
}

function cycleFilter(dir: 1 | -1): void {
  const ring: Filter[] = ['all', ...order];
  const i = ring.indexOf(filter);
  setFilter(ring[(i + dir + ring.length) % ring.length]!);
}

function applyChord(a: ChordAction): void {
  if (a.kind === 'cycle') cycleFilter(a.dir);
  else if (a.n === 0) setFilter('all');
  else if (a.n <= order.length) setFilter(order[a.n - 1]!);
}

// ------------------------------------------------------------ efek: percikan (Aurora), cahaya kursor, kaca

function burstAt(el: HTMLElement, k = 1): void {
  if (!animating()) return;
  const cr = card.getBoundingClientRect(), r = el.getBoundingClientRect();
  const s = cardS.value || 1;
  const cx = (r.left + Math.min(r.width, 60) / 2 - cr.left) / s, cy = (r.top + r.height / 2 - cr.top) / s;
  const colors = ['#00e5ff', '#7c4dff', '#ff4ecd', '#ffd24a', '#ffffff'];
  for (let i = 0; i < Math.round(16 * k); i++) {
    const d = document.createElement('div');
    d.className = 'spark';
    const c = colors[i % colors.length]!;
    d.style.background = c;
    d.style.boxShadow = `0 0 8px ${c}`;
    fx.appendChild(d);
    const a = Math.random() * Math.PI * 2, dist = 30 + Math.random() * 60;
    const from = `translate(${cx - 3}px, ${cy - 3}px)`;
    d.animate([
      { transform: `${from} scale(1)`, opacity: 1 },
      { transform: `translate(${cx - 3 + Math.cos(a) * dist}px, ${cy - 3 + Math.sin(a) * dist}px) scale(0)`, opacity: 0 },
    ], { duration: 420 + Math.random() * 200, easing: 'cubic-bezier(.1,.7,.3,1)' }).onfinish = () => d.remove();
  }
}

/** Kaca: sejajarkan potongan layar di lapisan .gbg dengan posisi permukaannya di jendela. */
/** Perbesaran pembiasan di tepi kaca (lapisan ::before); ikut Intensitas (60 → 1,08). */
let REFRACT = 1.08;
function placeGlass(el: HTMLElement, gbg: HTMLElement, dx = 0, w = el.offsetWidth, h = el.offsetHeight): void {
  const o = offsetIn(el, null);
  // Koordinat di gambar layar = posisi jendela di layar + posisi permukaan di jendela.
  const x = winOff.x + o.x + dx, y = winOff.y + o.y;
  gbg.style.setProperty('--gx', `${x}px`);
  gbg.style.setProperty('--gy', `${y}px`);
  // Potongan layar diperbesar di sekitar pusat permukaan; hanya pinggirnya yang terlihat.
  el.style.setProperty('--rx', `${(w / 2 - REFRACT * (x + w / 2)).toFixed(1)}px`);
  el.style.setProperty('--ry', `${(h / 2 - REFRACT * (y + h / 2)).toFixed(1)}px`);
}
function placeAllGlass(): void {
  if (!hasSnap) return;
  updateTone();
  placeGlass(bar, bar.querySelector('.gbg') as HTMLElement, 0, Math.max(BAR_MIN, Math.min(W, barW.value)), 56);
  placeGlass(res, res.querySelector('.gbg') as HTMLElement, 0, W, Math.max(0, resH.value));
  for (const r of cats.values()) placeGlass(r.el, r.gbg, r.x.value, BTN, BTN);
}

/** Transparansi kaca: tint & blur; bayangan teks menguat saat kaca makin bening agar tetap terbaca. */
function applyGlassVars(): void {
  const T = glass.transparency / 100;
  const dark = tone ? tone === 'dark' : darkMode.matches;
  let tint = dark ? 0.82 - 0.42 * T : 0.66 - 0.5 * T;
  // Tanpa potongan layar tidak ada yang bisa diburamkan: kaca dibuat lebih pekat supaya tetap terbaca.
  if (!hasSnap) tint = Math.max(tint, dark ? 0.86 : 0.82);
  body.style.setProperty('--gt', tint.toFixed(3));
  body.style.setProperty('--gb', `${(34 - 16 * T).toFixed(1)}px`);
  REFRACT = 1 + 0.0013 * glass.intensity;
  body.style.setProperty('--rs', REFRACT.toFixed(4));
  body.style.setProperty('--gts', (dark ? 0.3 + 0.5 * T : 0.35 + 0.55 * T).toFixed(2));
  body.style.setProperty('--wob', `${P().wobble.toFixed(1)}deg`);
}

/** Terapkan gaya/urutan/kaca dari pengaturan; hanya bagian yang berubah yang dibangun ulang. */
function applyAppearance(raw: Partial<{ style: Style; order: Cat[]; glass: GlassTuning; motion: Partial<MotionPrefs> }>): void {
  // Opsi yang hilang/rusak jatuh ke nilai bawaan, supaya jendela tetap tampil.
  const okOrder = Array.isArray(raw.order) && raw.order.length === DEFAULT_CATS.length && DEFAULT_CATS.every(c => raw.order!.includes(c));
  const next = {
    style: (raw.style && (raw.style === 'glass' || raw.style in PRESETS) ? raw.style : 'klasik') as Style,
    order: okOrder ? raw.order! : DEFAULT_CATS,
    glass: { transparency: raw.glass?.transparency ?? 60, effect: raw.glass?.effect !== false, intensity: raw.glass?.intensity ?? 60 },
  };
  motion = normalizeMotion(raw.motion ?? {});
  setTimeScale(motion.speed / 100);
  const orderChanged = next.order.join() !== order.join();
  const styleChanged = next.style !== style;
  style = next.style;
  order = next.order.slice();
  glass = { ...next.glass };
  body.dataset.style = style;
  if (orderChanged || !cats.size) buildCats(); else if (styleChanged) paintCats();
  const p = P();
  const req = (o: SpringOpts): Required<SpringOpts> => ({ precision: 0.1, ...o });
  for (const s of [barW, gx, gy, slotW]) s.opts = req(p.morph);
  gs.opts = req(precise(p.morph, 0.002));
  chipS.opts = req(p.pop);
  resH.opts = req(p.h);
  hlY.opts = req(p.hl);
  scrollS.opts = req(p.hl);
  squish.opts = req({ frequency: 4, damping: style === 'glass' ? 0.75 - 0.45 * LQ() : 0.32, precision: 0.01 });
  if (styleChanged) for (const rec of rows.values()) rec.glyph = '';
  applyGlassVars();
}

// ------------------------------------------------------------ tinggi panel hasil

/** Tinggi footer + garis atasnya; daftar selalu berakhir tepat di atas footer. */
let footH = 36;
/** Tinggi tampilan daftar setelah panel selesai berubah (untuk gulir & sorotan). */
let listViewH = 0;
const resH = new Spring(0, PRESETS.klasik.h, () => {
  const h = Math.max(0, resH.value);
  res.style.height = `${h}px`;
  // Footer menempel di tepi bawah panel; daftar terpotong tepat di atasnya, jadi tidak pernah bertumpuk.
  scroller.style.height = `${Math.max(0, h - footH)}px`;
  res.style.opacity = String(Math.min(1, h / 24));
  res.style.pointerEvents = h > 4 ? 'auto' : 'none';
  res.style.willChange = resH.moving ? 'height' : '';
  if (hasSnap) placeGlass(res, res.querySelector('.gbg') as HTMLElement, 0, W, h);
});

// ------------------------------------------------------------ sorotan, gulir, getaran

const hlY = new Spring(LISTPAD, PRESETS.klasik.hl, applyHl);
const scrollS = new Spring(0, PRESETS.klasik.hl, () => { scroller.scrollTop = scrollS.value; });
const shake = new Spring(0, SHAKE, () => { applyHl(); if (shakeRec) applyRow(shakeRec); });
/** Baris yang sedang bergetar (konfirmasi). */
let shakeRec: RowRec | null = null;

function applyHl(): void {
  // Melar sedikit selagi bergerak, kembali ke 1 saat berhenti.
  const stretch = motion.stretch ? 1 + Math.min(Math.abs(hlY.velocity) * STRETCH_K, STRETCH_MAX) : 1;
  hl.style.transform = `translate(${shake.value}px, ${hlY.value}px)` + (stretch !== 1 ? ` scaleY(${stretch})` : '');
  hl.style.willChange = hlY.moving || shake.moving ? 'transform' : '';
}

function stopShake(): void {
  if (!shakeRec && !shake.moving) return;
  const rec = shakeRec;
  shakeRec = null;
  shake.snap(0);
  if (rec) applyRow(rec);
}

// Roda mouse mengambil alih gulir dari spring.
scroller.addEventListener('wheel', () => { if (scrollS.moving) scrollS.stop(); }, { passive: true });

// ------------------------------------------------------------ baris bantuan

function kbd(...keys: string[]): HTMLElement[] {
  return keys.map(k => { const e = document.createElement('kbd'); e.textContent = k; return e; });
}
function hintEl(label: string, ...keys: string[]): HTMLElement {
  const s = document.createElement('span');
  s.append(...kbd(...keys), ` ${label}`);
  return s;
}

/** Baris bantuan menyesuaikan apa yang bisa dilakukan pada item terpilih. */
function renderKeys(): void {
  if (noticeUntil > Date.now()) return; // pesan singkat (mis. Urungkan) sedang tampil
  const r = results[selected];
  const hints: HTMLElement[] = [hintEl('pilih', '↑', '↓')];
  if (r) {
    if (r.verb) hints.push(hintEl(r.verb, 'Enter'));
    if (r.canReveal) hints.push(hintEl('lokasi', 'Ctrl', 'Enter'));
    if (r.canCopy && r.verb !== 'salin') hints.push(hintEl('salin', 'Ctrl', 'C'));
    if (r.canDelete) hints.push(hintEl('hapus', 'Ctrl', 'Del'));
    if (r.canInspect) hints.push(hintEl('inspeksi', 'Shift', 'Enter'));
  }
  hints.push(hintEl('kategori', 'Tab'));
  keysEl.replaceChildren(...hints);
}

// ------------------------------------------------------------ tata letak

/** Tinggi maksimum daftar agar panel tidak melewati jendela. */
function maxListHeight(): number {
  const room = window.innerHeight - 24 - RES_TOP - 2 * LISTPAD - 34 - 2 - 40;
  return Math.max(ROW * 3, Math.min(ROW * maxRows, Math.floor(room / ROW) * ROW));
}

/** Panel mengecil sedikit setelah baris keluar mulai memudar, supaya tepinya tidak memotong teks. */
const RES_SHRINK_DELAY_MS = 60;
const RES_TWEEN_MS = 180;

function layout(): void {
  const listH = Math.min(results.length * ROW, maxListHeight());
  listViewH = results.length ? listH + 2 * LISTPAD : 0;
  footH = foot.offsetHeight + 2;
  let target = results.length ? listViewH + footH : 0;
  if (panelHeld && resH.target === 0) target = 0; // Liquid Glass: panel turun setelah kapsul memanjang
  // Kapsul Liquid Glass sedikit "menggembung" saat panel muncul (hanya bila kenyal).
  if (target && resH.target === 0 && style === 'glass' && P().squish && animating()) squish.kick(-P().squish * 0.6);
  const typing = resH.target !== 0 && target !== 0 && target !== resH.target;
  if (typing && style === 'glass' && LQ() === 0 && animating()) {
    // Seperti video: panel berubah tinggi tanpa pantulan, mengecil setelah baris keluar memudar.
    resH.tween(target, RES_TWEEN_MS, easeOut, { delay: target < resH.value ? RES_SHRINK_DELAY_MS : 0 });
  } else go(resH, target, P().h);
}

/**
 * Gerakkan sorotan (dan gulir) ke baris terpilih; `slide` = beranimasi, selain itu langsung lompat.
 * `step` = pindah satu baris (panah/Ctrl+J/K): sorotan dijamin tertinggal paling banyak satu baris,
 * berapa pun lambatnya frame (mis. tombol ditahan saat komputer sibuk).
 */
function placeHighlight(slide: boolean, step = false): void {
  if (!results.length) { hl.classList.add('none'); hlY.snap(LISTPAD); scrollS.snap(0); return; }
  hl.classList.remove('none');
  const HL = P().hl;
  const y = LISTPAD + selected * ROW;
  const anim = slide && animating();
  // Tertinggal lebih dari satu baris (panah ditahan / PageUp-Down): kejar dengan spring yang lebih cepat.
  if (anim && step && Math.abs(y - hlY.value) > ROW) hlY.value = y - Math.sign(y - hlY.value) * ROW;
  if (anim) hlY.to(y, Math.abs(y - hlY.value) > ROW ? HL_FAST : HL);
  else hlY.snap(y);

  // Gulir memakai spring yang sama supaya sorotan dan daftar bergerak sebagai satu kesatuan.
  const view = listViewH; // tinggi tujuan, bukan tinggi yang sedang beranimasi
  if (!scrollS.moving) scrollS.value = scroller.scrollTop;
  const current = scrollS.moving ? scrollS.target : scroller.scrollTop;
  let target = current;
  if (y - LISTPAD < target) target = y - LISTPAD;
  else if (y + ROW + LISTPAD > target + view) target = y + ROW + LISTPAD - view;
  target = Math.max(0, Math.min(target, scroller.scrollHeight - view));
  if (target === current) return;
  if (anim && step && Math.abs(target - scrollS.value) > ROW) scrollS.value = target - Math.sign(target - scrollS.value) * ROW;
  if (anim) scrollS.to(target, Math.abs(target - scrollS.value) > ROW ? HL_FAST : HL);
  else scrollS.snap(target);
}

function updateSelectionClasses(): void {
  for (const [i, li] of [...list.children].entries()) {
    li.classList.toggle('sel', i === selected);
    li.setAttribute('aria-selected', String(i === selected));
  }
  input.setAttribute('aria-activedescendant', results.length ? `r${selected}` : '');
}

// ------------------------------------------------------------ baris (rekonsiliasi berdasarkan id)

interface RowRec {
  id: string;
  li: HTMLLIElement;
  ico: HTMLDivElement;
  txt: HTMLDivElement;
  title: HTMLDivElement;
  tag: HTMLDivElement;
  num: HTMLDivElement;
  /** Kunci judul + sorotan huruf yang cocok. */
  titleKey: string;
  /** Kunci isi subjudul yang sedang tampil, agar tidak diganti tanpa perlu. */
  subKey: string;
  glyph: string;
  index: number;
  iconRequested: boolean;
  enterO: Spring | null;
  enterY: Spring | null;
}

/** Baris yang sedang tampil, berdasarkan id hasil. Baris dengan id yang sama dipakai ulang. */
const rows = new Map<string, RowRec>();

function applyRow(rec: RowRec): void {
  const x = rec === shakeRec ? shake.value : 0;
  const y = rec.enterY?.value ?? 0;
  rec.li.style.transform = x || y ? `translate(${x}px, ${y}px)` : '';
  const o = rec.enterO?.value ?? 1;
  rec.li.style.opacity = o === 1 ? '' : String(o);
  const moving = rec.enterO?.moving || rec.enterY?.moving || (rec === shakeRec && shake.moving);
  rec.li.style.willChange = moving ? 'transform, opacity' : '';
}

function makeRow(id: string): RowRec {
  const li = document.createElement('li');
  li.setAttribute('role', 'option');
  const ico = document.createElement('div');
  ico.className = 'ico';
  const txt = document.createElement('div');
  txt.className = 'txt';
  const title = document.createElement('div');
  title.className = 'title';
  txt.append(title);
  const tag = document.createElement('div');
  tag.className = 'tag';
  const num = document.createElement('div');
  num.className = 'num';
  li.append(ico, txt, tag, num);
  const rec: RowRec = { id, li, ico, txt, title, tag, num, titleKey: '', subKey: '', glyph: '', index: 0, iconRequested: false, enterO: null, enterY: null };
  li.addEventListener('mousedown', ev => ev.preventDefault()); // jaga fokus di input
  li.addEventListener('mousemove', () => {
    if (selected !== rec.index) { selected = rec.index; armed = null; refreshSelection(true); }
  });
  li.addEventListener('click', () => { selected = rec.index; void activate('open'); });
  // Klik kanan: inspeksi cepat (Aplikasi & File).
  li.addEventListener('contextmenu', ev => {
    ev.preventDefault();
    const r = results[rec.index];
    if (!r?.canInspect) return;
    selected = rec.index; refreshSelection(false);
    void inspector.open(r);
  });
  return rec;
}

/** Judul dengan bagian yang cocok dengan ketikan ditebalkan (Liquid Glass; gaya lain menampilkannya biasa). */
function setTitle(rec: RowRec, text: string): void {
  const q = input.value.trim().toLowerCase();
  const i = q ? text.toLowerCase().indexOf(q) : -1;
  const key = i < 0 ? text : `${text}\u0000${i}\u0000${q.length}`;
  if (rec.titleKey === key) return;
  rec.titleKey = key;
  if (i < 0) { rec.title.textContent = text; return; }
  const b = document.createElement('b');
  b.className = 'm';
  b.textContent = text.slice(i, i + q.length);
  rec.title.replaceChildren(text.slice(0, i), b, text.slice(i + q.length));
}

function setText(el: HTMLElement, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}

function subtitleOf(r: ItemView, i: number): { key: string; el: HTMLElement | null } {
  const warning = r.confirm && armed === r.id && i === selected;
  if (!r.subtitle && !warning) return { key: '', el: null };
  const text = warning ? (r.confirmText ?? 'Tekan Enter sekali lagi untuk konfirmasi') : r.subtitle!;
  const sub = document.createElement('div');
  sub.className = 'sub' + (warning ? ' warn' : '');
  if (warning) sub.textContent = text;
  else { const b = document.createElement('bdi'); b.textContent = text; sub.append(b); }
  return { key: `${warning ? 'w' : 's'}:${text}`, el: sub };
}

/** Pasang/ganti subjudul baris hanya bila isinya berubah. */
function syncSubtitle(rec: RowRec, r: ItemView, i: number): void {
  const { key, el } = subtitleOf(r, i);
  if (key === rec.subKey) return;
  rec.subKey = key;
  const old = rec.txt.querySelector('.sub');
  if (old && el) old.replaceWith(el);
  else if (old) old.remove();
  else if (el) rec.txt.append(el);
}

function updateRow(rec: RowRec, r: ItemView, i: number): void {
  rec.index = i;
  rec.li.id = `r${i}`;
  const cls = `row ${r.category}` + (i === selected ? ' sel' : '');
  if (rec.li.className !== cls) rec.li.className = cls;
  rec.li.setAttribute('aria-selected', String(i === selected));
  const glyph = r.glyph ?? GLYPH[r.category];
  if (glyph !== rec.glyph && !rec.ico.querySelector('img')) { rec.glyph = glyph; rec.ico.textContent = glyph; }
  if (r.hasIcon && !rec.iconRequested) {
    rec.iconRequested = true;
    void api.icon(r.id).then(url => {
      if (!url || !rec.li.isConnected) return;
      const img = document.createElement('img');
      img.alt = '';
      img.onload = () => img.classList.add('in');
      img.src = url;
      rec.ico.replaceChildren(img);
    });
  }
  setTitle(rec, r.title);
  syncSubtitle(rec, r, i);
  setText(rec.tag, TAGS[r.category]);
  setText(rec.num, i < 9 ? `Alt+${i + 1}` : '');
}

/**
 * Baris yang hilang langsung dihapus supaya tetap terasa cepat. Liquid Glass (`fade`): baris memudar
 * di tempatnya di lapisan terpisah (#gone) sementara baris lain meluncur ke posisi barunya.
 */
function dropRow(rec: RowRec, fade = false, y = rec.li.offsetTop): void {
  rec.enterO?.stop();
  rec.enterY?.stop();
  for (const a of rec.li.getAnimations()) a.cancel();
  if (rec === shakeRec) stopShake();
  if (fade && rec.li.isConnected) {
    const li = rec.li;
    li.classList.remove('sel');
    li.removeAttribute('id');
    li.setAttribute('aria-hidden', 'true');
    li.style.position = 'absolute';
    li.style.top = `${y}px`;
    li.style.left = '0';
    li.style.right = '0';
    gone.appendChild(li);
    li.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms(ROW_OUT_MS), easing: 'cubic-bezier(.2,.6,.4,1)', fill: 'forwards' }).onfinish = () => li.remove();
    return;
  }
  rec.li.remove();
}

/**
 * Liquid Glass saat mengetik (seperti video): baris keluar memudar cepat di tempatnya → baris tetap
 * meluncur ke posisi barunya (FLIP, tanpa pantulan pada Kekenyalan 0) → baris baru memudar masuk
 * setelah ruangnya kosong. Tidak ada dua teks yang terlihat di tempat yang sama.
 */
const ROW_OUT_MS = 90;
const ROW_MOVE_DELAY_MS = 60;
const ROW_MOVE_MS = 200;
const ROW_MOVE_EASE = 'cubic-bezier(.2,.8,.2,1)';
const ROW_NEW_MS = 160;
const ROW_NEW_Y = 4;
/** Panel baru terbuka: baris turun & memudar masuk satu per satu. */
const ROW_GLASS_MS = 260;
const ROW_GLASS_Y = 8;
const gone = document.createElement('div');
gone.id = 'gone';
gone.setAttribute('aria-hidden', 'true');
scroller.appendChild(gone);

function enterRowsGlass(fresh: RowRec[], opening: boolean, afterMove = false): void {
  if (!animating()) return;
  const L = LQ();
  const n = Math.min(fresh.length, maxRows);
  if (opening) {
    const base = 110;
    const easing = springEasing(4.2, 0.95 - 0.35 * L);
    fresh.slice(0, n).forEach((rec, k) => {
      rec.li.animate([{ opacity: 0, transform: `translateY(${ROW_GLASS_Y}px)` }, { opacity: 1, transform: 'none' }],
        { duration: ms(ROW_GLASS_MS), delay: ms(base + k * ROW_STAGGER_OPEN), easing, fill: 'backwards' });
    });
    foot.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms(200), delay: ms(base + n * ROW_STAGGER_OPEN), easing: 'ease-out', fill: 'backwards' });
    return;
  }
  // Mengetik: baris baru muncul setelah baris lain hampir sampai di tempatnya (tidak saling menimpa).
  const delay = afterMove ? ROW_MOVE_DELAY_MS + ROW_MOVE_MS * 0.7 : ROW_MOVE_DELAY_MS;
  const keyframes = motion.rows === 'luncur'
    ? [{ opacity: 0, transform: `translateY(${ROW_NEW_Y}px)` }, { opacity: 1, transform: 'none' }]
    : [{ opacity: 0 }, { opacity: 1 }];
  fresh.slice(0, n).forEach(rec => {
    rec.li.animate(keyframes, { duration: ms(ROW_NEW_MS), delay: ms(delay), easing: 'ease-out', fill: 'backwards' });
  });
}

/** Easing CSS linear() dari respons spring, untuk letupan baris Liquid Glass (WAAPI, di compositor). */
function springEasing(f: number, d: number): string {
  const w = 2 * Math.PI * f, pts: string[] = [];
  let x = 0, v = 0;
  const h = 1 / 240, total = 0.52;
  for (let t = 0, k = 0; t <= total; t += h, k++) {
    const a = -w * w * (x - 1) - 2 * d * w * v;
    v += a * h; x += v * h;
    if (k % 6 === 0) pts.push(x.toFixed(3));
  }
  pts[pts.length - 1] = '1';
  return `linear(0, ${pts.join(', ')})`;
}

/** Hanya baris yang benar-benar baru yang masuk dengan animasi (bertahap, maks. 6 baris pertama). */
function enterRows(fresh: RowRec[], opening: boolean, afterMove = false): void {
  if (!animating()) return;
  if (style === 'glass') { if (!panelHeld) enterRowsGlass(fresh, opening, afterMove); return; }
  const p = P();
  fresh.slice(0, ROW_STAGGER_MAX).forEach((rec, k) => {
    const delay = k * ROW_STAGGER_MS;
    if (style === 'glass' && p.rowPop > 0.02) {
      rec.li.animate([{ opacity: 0, transform: `scale(${1 - p.rowPop})` }, { opacity: 1, transform: 'scale(1)' }],
        { duration: ms(360 + 260 * LQ()), delay: ms(delay), easing: springEasing(p.pop.frequency, p.pop.damping), fill: 'backwards' });
    } else if (style === 'terminal') {
      rec.li.animate([{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: ms(240), delay: ms(k * 40), easing: 'steps(14)', fill: 'backwards' });
    } else if (style === 'sketsa') {
      rec.li.animate([{ opacity: 0, transform: 'translateX(-8px) rotate(-2deg)' }, { opacity: 1, transform: 'none' }],
        { duration: ms(220), delay: ms(delay), easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
    } else {
      const apply = () => applyRow(rec);
      rec.enterO = new Spring(0, TWEEN_ONLY, apply);
      rec.enterY = new Spring(ROW_IN_Y, TWEEN_ONLY, apply);
      rec.enterO.tween(1, ROW_IN_MS, easeOut, { delay });
      rec.enterY.tween(0, ROW_IN_MS, easeOut, { delay });
    }
  });
}

function render(): void {
  const opening = resH.target === 0;
  // Pilihan "Tanpa" untuk gerak hasil: daftar langsung berganti (panel yang baru dibuka tetap beranimasi).
  maybeQuiet(motion.rows === 'tanpa' && !opening, () => renderRows(opening));
}

function renderRows(opening: boolean): void {
  const next = new Map<string, RowRec>();
  const fresh: RowRec[] = [];
  // Liquid Glass dengan panel terbuka: baris keluar memudar di tempatnya; "Meluncur" juga FLIP baris tetap.
  const fade = style === 'glass' && animating() && !opening;
  const flip = fade && motion.rows === 'luncur';
  // Posisi visual (termasuk geseran yang sedang berjalan), supaya ketikan cepat tetap menyambung mulus.
  const before = new Map<RowRec, number>();
  if (fade) {
    const top0 = list.getBoundingClientRect().top;
    for (const rec of rows.values()) before.set(rec, rec.li.getBoundingClientRect().top - top0);
  }
  results.forEach((r, i) => {
    const dup = next.has(r.id); // id ganda (seharusnya tidak terjadi) tetap mendapat elemennya sendiri
    let rec = dup ? undefined : rows.get(r.id);
    if (!rec) { rec = makeRow(r.id); fresh.push(rec); }
    next.set(dup ? `${r.id}#${i}` : r.id, rec);
    updateRow(rec, r, i);
  });
  const kept = new Set(next.values());
  for (const rec of rows.values()) if (!kept.has(rec)) dropRow(rec, fade, before.get(rec));
  rows.clear();
  for (const [k, rec] of next) rows.set(k, rec);

  // Susun urutan DOM; baris yang sudah di tempatnya tidak disentuh.
  [...kept].sort((a, b) => a.index - b.index).forEach((rec, i) => {
    if (list.children[i] !== rec.li) list.insertBefore(rec.li, list.children[i] ?? null);
  });

  let moved = false;
  if (fade && !flip) {
    // "Pudar saja": baris yang pindah tempat muncul di posisi barunya setelah baris keluar hilang.
    for (const rec of kept) {
      const b = before.get(rec);
      if (b === undefined || Math.abs(b - rec.li.offsetTop) < 0.5) continue;
      for (const an of rec.li.getAnimations()) an.cancel();
      moved = true;
      rec.li.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms(ROW_NEW_MS), delay: ms(ROW_OUT_MS), easing: 'ease-out', fill: 'backwards' });
    }
  }
  if (flip) {
    const L = LQ();
    const easing = L > 0 ? springEasing(4.6, 0.95 - 0.3 * L) : ROW_MOVE_EASE;
    const dur = L > 0 ? 300 : ROW_MOVE_MS;
    const faded: [RowRec, number][] = [];
    for (const rec of kept) {
      const b = before.get(rec);
      if (b === undefined) continue;
      // Baris yang masih dalam fade-in (ketikan cepat) tidak boleh langsung tampil penuh,
      // karena baris lain bisa sedang meluncur melewati tempatnya.
      const o = Number(getComputedStyle(rec.li).opacity);
      for (const an of rec.li.getAnimations()) an.cancel();
      if (o < 0.99) faded.push([rec, o]);
      const dy = b - rec.li.offsetTop;
      if (Math.abs(dy) > 0.5) {
        moved = true;
        rec.li.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }],
          { duration: ms(dur), delay: ms(ROW_MOVE_DELAY_MS), easing, fill: 'backwards' });
      }
    }
    // Lanjutkan fade-in dari kejernihannya sekarang, setelah geseran selesai (sama seperti baris baru).
    for (const [rec, o] of faded) {
      rec.li.animate([{ opacity: o }, { opacity: 1 }],
        { duration: ms(ROW_NEW_MS), delay: ms(moved ? ROW_MOVE_DELAY_MS + dur : ROW_OUT_MS), easing: 'ease-out', fill: 'backwards' });
    }
  }
  enterRows(fresh, opening, moved);
  updateSelectionClasses();
  renderKeys();
  layout();
  placeHighlight(false);
}

/** Pindah pilihan tanpa membangun ulang daftar (sorotan bergeser halus). */
function refreshSelection(slide: boolean, step = false): void {
  if (shakeRec && (armed === null || shakeRec.index !== selected)) stopShake();
  // Subjudul peringatan hanya untuk baris yang sedang dikonfirmasi.
  for (const rec of rows.values()) {
    const r = results[rec.index];
    if (r && (rec.subKey.startsWith('w:') || (r.confirm && armed === r.id))) syncSubtitle(rec, r, rec.index);
  }
  updateSelectionClasses();
  renderKeys();
  placeHighlight(slide, step);
}

// ------------------------------------------------------------ pencarian & aksi

async function runSearch(keepId?: string): Promise<void> {
  const mySeq = ++seq;
  const out = await api.search(input.value, filter, mySeq);
  if (out.seq !== seq) return; // sudah ada ketikan yang lebih baru
  results = out.results;
  inspector.close(); // posisi baris bisa berubah
  const kept = keepId ? results.findIndex(r => r.id === keepId) : -1;
  selected = kept >= 0 ? kept : Math.min(selected, Math.max(0, results.length - 1));
  armed = null;
  render();
}

function queueSearch(immediate = false): void {
  window.clearTimeout(timer);
  if (immediate) void runSearch(); else timer = window.setTimeout(() => void runSearch(), 20);
}

async function activate(mode: ActivateMode): Promise<void> {
  const r = results[selected];
  if (!r) return;
  if (mode === 'open' && r.confirm && armed !== r.id) { armed = r.id; refreshSelection(false); warn(r); return; }
  if (mode === 'reveal' && !r.canReveal) return;
  if (mode === 'copy' && !r.canCopy) return;
  if (mode === 'delete' && !r.canDelete) return;
  if (mode === 'open' && style === 'aurora') { const rec = rows.get(r.id); if (rec) burstAt(rec.ico, 0.7); }
  const out = await api.activate(r.id, mode, armed === r.id);
  if (!out.ok || out.keepOpen) {
    // Dihapus, kedaluwarsa, atau gagal: segarkan daftar dan pertahankan posisi.
    armed = null;
    void runSearch(mode === 'delete' ? undefined : r.id);
  }
}

/** Baris yang baru "dipersenjatai" bergetar sekali (impuls ke spring translateX), lalu diam di 0. */
function warn(r: ItemView): void {
  const rec = rows.get(r.id);
  if (!rec || !animating()) return;
  stopShake();
  shakeRec = rec;
  shake.kick(SHAKE_KICK);
}

function move(delta: number): void {
  if (!results.length) return;
  inspector.close();
  selected = (selected + delta + results.length) % results.length;
  armed = null;
  // Melompat dari ujung ke ujung tidak digeser (terlalu jauh), sisanya bergeser halus.
  refreshSelection(Math.abs(delta) === 1 && !(selected === 0 && delta > 0) && !(selected === results.length - 1 && delta < 0), true);
}

const chord = new TabChord();

// ------------------------------------------------------------ inspeksi cepat (Shift+Enter) & pesan singkat

/** Pesan singkat di footer menggantikan baris bantuan sampai waktu ini. */
let noticeUntil = 0;
let noticeUndo: (() => void) | null = null;
let noticeTimer = 0;
function notify(text: string, undo?: () => void): void {
  window.clearTimeout(noticeTimer);
  const span = document.createElement('span');
  span.className = 'notice';
  span.textContent = text;
  const parts: HTMLElement[] = [span];
  noticeUndo = undo ?? null;
  if (undo) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'undo';
    b.append('Urungkan ', ...kbd('Ctrl', 'Z'));
    b.addEventListener('mousedown', ev => ev.preventDefault());
    b.addEventListener('click', () => { const u = noticeUndo; clearNotice(); u?.(); });
    parts.push(b);
  }
  keysEl.replaceChildren(...parts);
  const dur = undo ? 10_000 : 4000;
  noticeUntil = Date.now() + dur;
  noticeTimer = window.setTimeout(clearNotice, dur);
}
function clearNotice(): void {
  window.clearTimeout(noticeTimer);
  noticeUntil = 0;
  noticeUndo = null;
  renderKeys();
}

const inspector = new Inspector({
  api,
  card,
  rowTop: () => RES_TOP + LISTPAD + selected * ROW - scroller.scrollTop,
  width: () => W,
  refresh: () => void runSearch(),
  notify,
  focus: () => input.focus(),
});

window.addEventListener('keydown', e => {
  if (inspector.key(e)) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && noticeUndo) {
    e.preventDefault();
    const u = noticeUndo;
    clearNotice();
    u();
    return;
  }
  // Inspeksi cepat: Shift+Enter, atau → saat kursor di ujung teks.
  const cur = results[selected];
  if (cur?.canInspect && ((e.key === 'Enter' && e.shiftKey && !e.ctrlKey && !e.altKey)
    || (e.key === 'ArrowRight' && !e.shiftKey && input.selectionStart === input.value.length && input.selectionEnd === input.value.length))) {
    e.preventDefault();
    void inspector.open(cur);
    return;
  }
  // Tab, Shift+Tab, Tab+angka: lihat chord.ts.
  const ch = chord.keydown(e);
  if (ch.consume) { e.preventDefault(); if (ch.action) applyChord(ch.action); return; }
  const ctrl = e.ctrlKey || e.metaKey;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (e.key === 'Escape') { e.preventDefault(); api.hide(); return; }
  if (e.key === 'Backspace' && !input.value && filter !== 'all') { e.preventDefault(); setFilter('all'); return; }
  if (e.key === 'ArrowDown' || (ctrl && (key === 'j' || key === 'n'))) { e.preventDefault(); move(1); return; }
  if (e.key === 'ArrowUp' || (ctrl && (key === 'k' || key === 'p'))) { e.preventDefault(); move(-1); return; }
  if (e.key === 'PageDown') { e.preventDefault(); if (results.length) { selected = Math.min(results.length - 1, selected + 4); armed = null; refreshSelection(true); } return; }
  if (e.key === 'PageUp') { e.preventDefault(); if (results.length) { selected = Math.max(0, selected - 4); armed = null; refreshSelection(true); } return; }
  if (e.key === 'Enter') { e.preventDefault(); void activate(ctrl ? 'reveal' : 'open'); return; }
  if (ctrl && e.key === 'Delete') { e.preventDefault(); void activate('delete'); return; }
  if (ctrl && key === ',') { e.preventDefault(); api.openSettings(); return; }
  if (e.altKey && /^Digit[1-9]$/.test(e.code)) {
    e.preventDefault();
    const n = Number(e.code.slice(5)) - 1;
    if (n < results.length) { selected = n; refreshSelection(false); void activate('open'); }
    return;
  }
  if (ctrl && key === 'c' && input.selectionStart === input.selectionEnd) {
    e.preventDefault();
    void activate('copy');
  }
});
window.addEventListener('keyup', e => {
  const a = chord.keyup(e);
  if (a) { e.preventDefault(); applyChord(a); }
});
window.addEventListener('blur', () => chord.reset());

input.addEventListener('input', () => {
  selected = 0;
  // Liquid Glass: kapsul bergoyang setiap ketikan (Pengaturan → Animasi; bawaan mati, seperti video).
  if (style === 'glass' && motion.squish && animating()) squish.kick(Math.max(P().squish, 16));
  queueSearch();
});

// Klik di area transparan (di luar kapsul, tombol, dan panel) diteruskan ke jendela di belakang Kilat.
document.addEventListener('mousemove', e => {
  if (gestureOn) return; // selama seretan jendela tetap menerima mouse (diatur proses utama)
  const over = !!(e.target as Element | null)?.closest?.('.surf');
  if (over !== mouseOver) { mouseOver = over; api.mouse(over); }
  if (style === 'aurora') {
    // Cahaya mengikuti kursor di permukaan Aurora.
    for (const s of document.querySelectorAll<HTMLElement>('.surf')) {
      const r = s.getBoundingClientRect();
      s.style.setProperty('--mx', `${e.clientX - r.left}px`);
      s.style.setProperty('--my', `${e.clientY - r.top}px`);
    }
  }
});
document.addEventListener('mouseleave', () => { if (gestureOn) return; if (mouseOver !== false) { mouseOver = false; api.mouse(false); } });

// ------------------------------------------------------------ siklus buka/tutup

/** Sedang memainkan animasi menutup (dan belum disembunyikan). */
let closing = false;
/** Naik setiap kali dibuka/disembunyikan; menggugurkan penyelesaian penutupan yang tertunda. */
let closeToken = 0;

function resetState(): void {
  window.clearTimeout(timer);
  seq++; // gugurkan pencarian yang masih berjalan agar tidak me-render selagi tersembunyi
  input.value = '';
  selected = 0;
  armed = null;
  results = [];
  chord.reset();
  for (const rec of rows.values()) dropRow(rec);
  rows.clear();
  list.replaceChildren();
  for (const a of gone.getAnimations({ subtree: true })) a.cancel();
  gone.replaceChildren();
  for (const a of fx.getAnimations({ subtree: true })) a.finish();
  fx.replaceChildren();
  resetCats();
  scroller.style.height = '0px';
  resH.snap(0);
  placeHighlight(false);
  renderKeys();
}

function syncMotionClass(): void {
  body.classList.toggle('no-anim', !animating());
}

/**
 * Kaca adaptif: kecerahan rata-rata layar di belakang kartu menentukan kaca terang (teks gelap) atau gelap
 * (teks terang), lepas dari tema Windows, seperti Liquid Glass Apple. Tanpa potongan layar: ikut tema sistem.
 * Grid kecerahan (≈96 kolom) dihitung sekali per potongan layar; tiap geser/ubah ukuran cukup merata-ratakan sel.
 */
let tone: 'light' | 'dark' | null = null;
let lumGrid: { w: number; h: number; sx: number; sy: number; v: Float32Array } | null = null;
function lumAt(x: number, y: number, w: number, h: number): number | null {
  const g = lumGrid;
  if (!g) return null;
  const x0 = Math.max(0, Math.floor(x * g.sx)), x1 = Math.min(g.w, Math.ceil((x + w) * g.sx));
  const y0 = Math.max(0, Math.floor(y * g.sy)), y1 = Math.min(g.h, Math.ceil((y + h) * g.sy));
  let sum = 0, n = 0;
  for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) { sum += g.v[j * g.w + i] ?? 0; n++; }
  return n ? sum / n : null;
}
function updateTone(): void {
  const h = 56 + Math.max(0, resH.value);
  const L = lumAt(winOff.x, winOff.y, W, h);
  // Ambang dengan histeresis supaya tidak berkedip di latar abu-abu menengah.
  let next = tone;
  if (L === null) next = null;
  else if (L > 0.62) next = 'light';
  else if (L < 0.45) next = 'dark';
  else if (tone === null) next = darkMode.matches ? 'dark' : 'light';
  if (next === tone) return;
  tone = next;
  if (tone) body.dataset.tone = tone; else delete body.dataset.tone;
  applyGlassVars();
}
function buildLumGrid(c: HTMLCanvasElement, screenWidth: number): void {
  const gw = 96, gh = Math.max(1, Math.round(96 * c.height / c.width));
  const t = document.createElement('canvas');
  t.width = gw; t.height = gh;
  const ctx = t.getContext('2d', { willReadFrequently: true });
  if (!ctx) { lumGrid = null; return; }
  ctx.drawImage(c, 0, 0, gw, gh);
  const d = ctx.getImageData(0, 0, gw, gh).data;
  const v = new Float32Array(gw * gh);
  const lin = (u: number) => { u /= 255; return u <= 0.04045 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4; };
  for (let i = 0; i < v.length; i++) {
    // Kecerahan relatif (WCAG), dinaikkan ke skala persepsi agar ambang mudah dibaca.
    const Y = 0.2126 * lin(d[i * 4] ?? 0) + 0.7152 * lin(d[i * 4 + 1] ?? 0) + 0.0722 * lin(d[i * 4 + 2] ?? 0);
    v[i] = Y ** (1 / 2.2);
  }
  const screenHeight = screenWidth * c.height / c.width;
  lumGrid = { w: gw, h: gh, sx: gw / screenWidth, sy: gh / screenHeight, v };
}

/** Posisi jendela di gambar layar kaca. */
let winOff = { x: 0, y: 0 };

let snapToken = 0;

/**
 * Kaca ringan: gambar layar (sudah 1/4 ukuran dari proses utama) diburamkan SEKALI di kanvas, lalu dipakai
 * sebagai gambar latar biasa. Tidak ada `filter: blur()` CSS per frame, jadi animasi tidak memburamkan
 * ulang beberapa lapisan selebar layar setiap frame. Sampai gambar siap (beberapa ms), kaca tampil pekat.
 */
function setSnapshot(snap: Snapshot | null): void {
  const token = ++snapToken;
  hasSnap = false;
  lumGrid = null;
  if (tone) { tone = null; delete body.dataset.tone; }
  body.classList.remove('snap');
  body.style.removeProperty('--snap');
  if (!snap?.url || !snap.origin || style !== 'glass') return;
  winOff = { ...snap.origin };
  body.style.setProperty('--vw', `${snap.width}px`);
  body.style.setProperty('--vh', `${snap.height}px`);
  void blurSnapshot(snap.url, snap.width, glassBlurPx()).then(url => {
    if (token !== snapToken || !url || !visible || style !== 'glass') return;
    hasSnap = true;
    body.classList.add('snap');
    body.style.setProperty('--snap', `url("${url}")`);
    applyGlassVars();
    placeAllGlass();
  });
}

/** Kekuatan blur (px pada ukuran layar penuh): naik dengan Intensitas, menipis saat kaca makin bening. */
function glassBlurPx(): number {
  const I = glass.intensity / 100, T = glass.transparency / 100;
  return (10 + 36 * I) * (1.2 - 0.4 * T);
}

async function blurSnapshot(src: string, screenWidth: number, blurPx: number): Promise<string | null> {
  const img = new Image();
  img.src = src;
  try { await img.decode(); } catch { return null; }
  const w = img.naturalWidth, h = img.naturalHeight;
  if (!w || !h) return null;
  const r = Math.max(0.5, blurPx * (w / Math.max(1, screenWidth)));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.filter = `blur(${r.toFixed(2)}px) saturate(1.5) brightness(1.04)`;
  // Lapisan bawah direntangkan melewati tepi supaya pinggir layar tidak menggelap karena blur.
  const pad = Math.ceil(r * 2);
  ctx.drawImage(img, -pad, -pad, w + 2 * pad, h + 2 * pad);
  ctx.drawImage(img, 0, 0);
  buildLumGrid(c, screenWidth);
  return c.toDataURL('image/jpeg', 0.9);
}

// ------------------------------------------------------------ ukuran & posisi jendela

/** Lebar kartu & jumlah baris; dipanggil saat dibuka dan selama pegangan pojok diseret. */
function setLayout(l: Layout | undefined): void {
  if (!l) return;
  const w = Math.round(l.cardWidth), r = Math.round(l.rows);
  if (!(w > 0) || !(r > 0) || (w === W && r === maxRows)) return;
  W = w; maxRows = r;
  BAR_ALL = W - (5 * BTN + 4 * GAP) - BARGAP;
  body.style.setProperty('--cw', `${W}px`);
  // Kapsul & tombol kategori mengikuti lebar baru seketika (tanpa animasi selagi diseret).
  if (!barW.moving) barW.snap(filter === 'all' ? BAR_ALL : W);
  else barW.to(filter === 'all' ? BAR_ALL : W);
  for (const rec of cats.values()) applyCat(rec);
  applyBar();
  if (visible) layout();
  placeAllGlass();
}

let gestureOn: 'move' | 'resize' | null = null;
function beginGesture(kind: 'move' | 'resize', e: PointerEvent): void {
  if (e.button !== 0) return;
  e.preventDefault(); // fokus tetap di kotak pencarian
  gestureOn = kind;
  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  body.classList.add(kind === 'move' ? 'moving' : 'sizing');
  hideTip(true);
  api.gesture(kind, 'start');
}
function endGesture(): void {
  if (!gestureOn) return;
  body.classList.remove('moving', 'sizing');
  gestureOn = null;
  mouseOver = null; // kirim ulang status kursor pada gerakan berikutnya
  api.gesture('move', 'end');
}
/** Kapsul diseret dari bagian mana pun selain teks; footer panel juga bisa jadi pegangan. */
for (const el of [bar, foot]) {
  el.addEventListener('pointerdown', e => {
    if ((e.target as Element).closest('input, button, kbd')) return;
    beginGesture('move', e);
  });
  el.addEventListener('dblclick', e => {
    if ((e.target as Element).closest('input, button')) return;
    api.resetWindow('position');
  });
}
grip.addEventListener('pointerdown', e => { e.stopPropagation(); beginGesture('resize', e); });
grip.addEventListener('dblclick', e => { e.stopPropagation(); api.resetWindow('size'); });
for (const el of [bar, foot, grip]) {
  el.addEventListener('pointerup', endGesture);
  el.addEventListener('pointercancel', endGesture);
  el.addEventListener('lostpointercapture', endGesture);
}

api.onLayout(l => setLayout(l));
api.onMoved(o => {
  if (!hasSnap) return;
  if (!o) { setSnapshot(null); applyGlassVars(); return; } // pindah ke layar lain: kaca pekat
  winOff = { ...o };
  placeAllGlass();
});

api.onShow((opts: ShowOpts) => {
  animations = opts.animations !== false;
  visible = true;
  syncMotionClass();
  mouseOver = null;
  closeToken++;
  const reopening = closing;
  closing = false;
  if (!reopening) {
    applyAppearance(opts);
    setLayout(opts.layout);
    setSnapshot(opts.snapshot ?? null);
    applyGlassVars();
    resetCats();
    placeAllGlass();
  }
  if (!animating() || motion.appear === 'tanpa') {
    settleAll();
    cardBlur = false;
    cardY.snap(0); cardS.snap(1); cardO.snap(1);
  } else {
    const g = style === 'glass';
    const mode = motion.appear;
    cardBlur = g && mode === 'embun';
    // Dibuka lagi saat sedang menutup: lanjut dari posisi sekarang. Selain itu mulai dari keadaan tertutup.
    if (!reopening) {
      cardY.snap(mode === 'pudar' ? 0 : mode === 'geser' ? -14 : CARD_FROM_Y);
      cardS.snap(mode === 'embun' ? CARD_FROM_SCALE : 1);
      cardO.snap(0);
    }
    card.style.transformOrigin = '';
    // Liquid Glass memantul sesuai Kekenyalan (0 = tanpa pantulan); gaya lain memakai pegas bawaan.
    const open = g ? { ...CARD_OPEN, damping: 1 - 0.3 * LQ() } : CARD_OPEN;
    cardY.to(0, open);
    cardS.to(1, { ...open, precision: CARD_SCALE.precision });
    cardO.tween(1, g ? GLASS_FADE_IN_MS : CARD_FADE_IN_MS, easeOut);
    if (!reopening && g) popCatsIn();
  }
  // Animasi tidak menunda apa pun: input fokus dan pencarian jalan seketika.
  input.focus();
  queueSearch(true);
});

api.onAnimateOut(() => {
  if (!animating() || motion.close === 'tanpa') { api.hidden(); return; }
  closing = true;
  const token = ++closeToken;
  let done = false;
  const finish = () => {
    if (done || token !== closeToken) return;
    done = true;
    api.hidden();
  };
  hideTip(true);
  const g = style === 'glass';
  const shrink = motion.close === 'kecil';
  const dur = g ? GLASS_CLOSE_MS : CARD_CLOSE_MS;
  cardBlur = g && shrink;
  if (g) {
    // Liquid Glass mengecil ke pusat isinya (kapsul + panel) sambil buram, seperti di video.
    const bottom = resH.value > 4 ? RES_TOP + resH.value : 56;
    card.style.transformOrigin = `50% ${Math.round(bottom / 2)}px`;
  }
  cardO.tween(0, dur, easeIn, { done: finish });
  if (shrink) cardS.tween(g ? GLASS_CLOSE_SCALE : CARD_CLOSE_SCALE, dur, easeIn);
  // Fallback ikut Kecepatan (paling lambat 50 % → 2×; fallback main harus lebih panjang lagi).
  window.setTimeout(finish, ms(g ? GLASS_CLOSE_FALLBACK_MS : CLOSE_FALLBACK_MS));
});

api.onHidden(() => {
  endGesture();
  inspector.close();
  clearNotice();
  visible = false;
  closing = false;
  closeToken++;
  hideTip(true);
  clearMorph();
  // Tidak boleh ada rAF selagi tersembunyi: semua gerakan dihentikan dan kartu disiapkan transparan.
  settleAll();
  cardBlur = false;
  cardY.snap(0); cardS.snap(1); cardO.snap(0);
  resetState();
  setSnapshot(null);
});

api.onRefresh(() => {
  if (input.value.trim() || filter !== 'all') void runSearch(results[selected]?.id);
});

api.onStatus(s => {
  statusEl.textContent = s.indexing ? progressText(s.progress, 34) : `${s.files.toLocaleString('id-ID')} file · ${s.apps} aplikasi`;
  // Garis tipis di bawah kapsul: terlihat walau panel hasil tertutup. Tanpa perkiraan persen: garis berjalan.
  body.classList.toggle('indexing', s.indexing);
  const pct = s.indexing ? s.progress?.pct ?? null : null;
  iprog.classList.toggle('unknown', s.indexing && pct === null);
  iprog.style.setProperty('--ip', `${pct ?? 0}%`);
  iprog.title = s.indexing ? progressText(s.progress, 80) : '';
  if (pct === null) iprog.removeAttribute('aria-valuenow'); else iprog.setAttribute('aria-valuenow', String(pct));
});

// Windows "Animation effects" dimatikan saat Kilat berjalan: hentikan semua gerakan seketika.
reducedMotion.addEventListener('change', () => { syncMotionClass(); if (!animating()) settleAll(); });
darkMode.addEventListener('change', () => applyGlassVars());

buildCats();
applyAppearance({ style, order, glass });
resetCats();
syncMotionClass();
renderKeys();
queueSearch(true);
