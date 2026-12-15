import type { Filter, ItemView, Category } from '../main/types';
import type { ActivateMode, KilatApi } from '../preload/preload';
import { Spring, easeIn, easeOut, settleAll, type Ease, type SpringOpts } from './spring';

declare global { interface Window { kilat: KilatApi } }

const api = window.kilat;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const card = $('card');
const input = $<HTMLInputElement>('q');
const list = $<HTMLUListElement>('list');
const res = $('res');
const scroller = $('scroller');
const hl = $('hl');
const foot = $('foot');
const keysEl = $('keys');
const statusEl = $('status');
const filterBtn = $('filter');
const filterLabel = $('filter-label');

const ROW = 48;
const MAX_ROWS = 9;

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: 'all', label: 'Semua' }, { id: 'app', label: 'Aplikasi' }, { id: 'file', label: 'File' },
  { id: 'window', label: 'Jendela' }, { id: 'clip', label: 'Clipboard' }, { id: 'command', label: 'Perintah' },
];
const TAGS: Record<Category, string> = {
  calc: 'Hitung', app: 'Aplikasi', file: 'File', command: 'Perintah', web: 'Web', window: 'Jendela',
  clip: 'Clipboard', emoji: 'Emoji', note: 'Catatan', timer: 'Timer', process: 'Proses',
};
const GLYPH: Record<Category, string> = {
  calc: '＝', app: '▣', file: '📄', command: '⚙', web: '🌐', window: '🗔', clip: '📋', emoji: '🙂', note: '📝', timer: '⏱', process: '⛔',
};

let filter: Filter = 'all';
let results: ItemView[] = [];
let selected = 0;
let armed: string | null = null; // id item yang menunggu Enter kedua
let seq = 0;
let timer: number | undefined;
let animations = true;
let mouseOver: boolean | null = null;

/** Jendela sedang tampil (antara "show" dan "hidden"); selagi tersembunyi tidak ada yang dianimasikan. */
let visible = false;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
/**
 * Satu-satunya sumber kebenaran: animasi hanya berjalan bila jendela tampil, pengaturan mengizinkan,
 * dan Windows tidak meminta gerak dikurangi ("Animation effects").
 */
const animating = () => visible && animations && !reducedMotion.matches;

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
/** Tinggi area hasil: hampir tanpa pantulan supaya isi daftar tidak bergoyang. */
const RES_HEIGHT: SpringOpts = { frequency: 4.5, damping: 0.9, precision: 0.25 };
/** Sorotan & gulir; versi cepat dipakai saat tertinggal lebih dari satu baris (panah ditahan, PageUp/Down). */
const HL: SpringOpts = { frequency: 7, damping: 0.85, precision: 0.1 };
const HL_FAST: SpringOpts = { frequency: 14, damping: 0.9, precision: 0.1 };
/** Efek melar sorotan: scaleY = 1 + min(|v|·k, maks), v dalam px/detik. */
const STRETCH_K = 0.0001;
const STRETCH_MAX = 0.08;
/** Baris baru masuk. */
const ROW_IN_MS = 140;
const ROW_IN_Y = 6;
const ROW_STAGGER_MS = 18;
const ROW_STAGGER_MAX = 6;
/** Lebar chip filter. */
const CHIP: SpringOpts = { frequency: 5, damping: 0.8, precision: 0.3 };
/** Getaran peringatan konfirmasi (impuls velocity, px/detik). */
const SHAKE: SpringOpts = { frequency: 6, damping: 0.35, precision: 0.05 };
const SHAKE_KICK = 220;
/** Opsi dummy untuk nilai yang hanya digerakkan tween. */
const TWEEN_ONLY: SpringOpts = { frequency: 1, damping: 1, precision: 0.001 };

/** Jalankan spring, atau langsung lompat bila animasi dimatikan. */
function go(s: Spring, target: number, opts?: SpringOpts): void {
  if (animating()) s.to(target, opts); else s.snap(target);
}
/** Jalankan tween, atau langsung lompat bila animasi dimatikan. */
function fade(s: Spring, target: number, ms: number, ease: Ease, opt?: { delay?: number; done?: () => void }): void {
  if (animating()) s.tween(target, ms, ease, opt);
  else { s.snap(target); opt?.done?.(); }
}

// ------------------------------------------------------------ kartu

const cardY = new Spring(0, CARD_OPEN, applyCard);
const cardS = new Spring(1, CARD_SCALE, applyCard);
const cardO = new Spring(1, TWEEN_ONLY, applyCard);

function applyCard(): void {
  const moving = cardY.moving || cardS.moving || cardO.moving;
  // Saat diam & terbuka, gaya inline dikosongkan: tampilan statis persis seperti tanpa animasi.
  card.style.transform = cardY.value === 0 && cardS.value === 1 ? '' : `translateY(${cardY.value}px) scale(${cardS.value})`;
  card.style.opacity = cardO.value === 1 ? '' : String(cardO.value);
  card.style.willChange = moving ? 'transform, opacity' : '';
}

// ------------------------------------------------------------ tinggi hasil

const resH = new Spring(0, RES_HEIGHT, () => { res.style.height = `${resH.value}px`; });

// ------------------------------------------------------------ sorotan, gulir, getaran

const hlY = new Spring(0, HL, applyHl);
const scrollS = new Spring(0, HL, () => { scroller.scrollTop = scrollS.value; });
const shake = new Spring(0, SHAKE, () => { applyHl(); if (shakeRec) applyRow(shakeRec); });
/** Baris yang sedang bergetar (konfirmasi). */
let shakeRec: RowRec | null = null;

function applyHl(): void {
  // Melar sedikit selagi bergerak, kembali ke 1 saat berhenti.
  const stretch = 1 + Math.min(Math.abs(hlY.velocity) * STRETCH_K, STRETCH_MAX);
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

// ------------------------------------------------------------ chip filter

const filterW = new Spring(0, CHIP, () => {
  filterBtn.style.width = filterW.moving ? `${filterW.value}px` : '';
});

function renderFilter(swap = false): void {
  const f = FILTERS.find(x => x.id === filter)!;
  const before = filterW.moving ? filterW.value : filterBtn.getBoundingClientRect().width;
  filterLabel.textContent = f.label;
  filterBtn.classList.toggle('on', filter !== 'all');
  if (swap) {
    filterLabel.classList.remove('swap');
    void filterLabel.offsetWidth; // ulang animasi
    filterLabel.classList.add('swap');
  }
  if (!swap || !animating() || !before) { filterW.snap(0); return; }
  // Ukur lebar alami label baru, lalu animasikan dari lebar sekarang (tanpa satu frame pun di ukuran baru).
  filterBtn.style.width = '';
  const after = filterBtn.getBoundingClientRect().width;
  if (!filterW.moving) filterW.value = before;
  filterW.to(after);
}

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
  const r = results[selected];
  const hints: HTMLElement[] = [hintEl('pilih', '↑', '↓')];
  if (r) {
    if (r.verb) hints.push(hintEl(r.verb, 'Enter'));
    if (r.canReveal) hints.push(hintEl('lokasi', 'Ctrl', 'Enter'));
    if (r.canCopy && r.verb !== 'salin') hints.push(hintEl('salin', 'Ctrl', 'C'));
    if (r.canDelete) hints.push(hintEl('hapus', 'Ctrl', 'Del'));
  }
  hints.push(hintEl('tutup', 'Esc'));
  keysEl.replaceChildren(...hints);
}

// ------------------------------------------------------------ tata letak

/** Tinggi maksimum daftar agar kartu tidak melewati jendela. */
function maxListHeight(): number {
  const room = window.innerHeight - 10 - 2 - 54 - 1 - (foot.offsetHeight || 30) - 26;
  return Math.max(ROW * 3, Math.min(ROW * MAX_ROWS, Math.floor(room / ROW) * ROW));
}

function layout(): void {
  const listH = Math.min(results.length * ROW, maxListHeight());
  // +1 untuk garis atas #scroller (box-sizing: border-box), supaya baris terakhir tidak terpotong 1 px.
  scroller.style.height = `${listH + 1}px`;
  go(resH, results.length ? listH + 1 + foot.offsetHeight : 0);
}

/**
 * Gerakkan sorotan (dan gulir) ke baris terpilih; `slide` = beranimasi, selain itu langsung lompat.
 * `step` = pindah satu baris (panah/Ctrl+J/K): sorotan dijamin tertinggal paling banyak satu baris,
 * berapa pun lambatnya frame (mis. tombol ditahan saat komputer sibuk).
 */
function placeHighlight(slide: boolean, step = false): void {
  if (!results.length) { hl.classList.add('none'); hlY.snap(0); scrollS.snap(0); return; }
  hl.classList.remove('none');
  const y = selected * ROW;
  const anim = slide && animating();
  // Tertinggal lebih dari satu baris (panah ditahan / PageUp-Down): kejar dengan spring yang lebih cepat.
  if (anim && step && Math.abs(y - hlY.value) > ROW) hlY.value = y - Math.sign(y - hlY.value) * ROW;
  if (anim) hlY.to(y, Math.abs(y - hlY.value) > ROW ? HL_FAST : HL);
  else hlY.snap(y);

  // Gulir memakai spring yang sama supaya sorotan dan daftar bergerak sebagai satu kesatuan.
  const view = scroller.clientHeight;
  if (!scrollS.moving) scrollS.value = scroller.scrollTop;
  const current = scrollS.moving ? scrollS.target : scroller.scrollTop;
  let target = current;
  if (y < target) target = y;
  else if (y + ROW > target + view) target = y + ROW - view;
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
  const rec: RowRec = { id, li, ico, txt, title, tag, num, subKey: '', glyph: '', index: 0, iconRequested: false, enterO: null, enterY: null };
  li.addEventListener('mousedown', ev => ev.preventDefault()); // jaga fokus di input
  li.addEventListener('mousemove', () => {
    if (selected !== rec.index) { selected = rec.index; armed = null; refreshSelection(true); }
  });
  li.addEventListener('click', () => { selected = rec.index; void activate('open'); });
  return rec;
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
  setText(rec.title, r.title);
  syncSubtitle(rec, r, i);
  setText(rec.tag, TAGS[r.category]);
  setText(rec.num, i < 9 ? `Alt+${i + 1}` : '');
}

/** Baris yang hilang langsung dihapus (tanpa animasi keluar) supaya tetap terasa cepat. */
function dropRow(rec: RowRec): void {
  rec.enterO?.stop();
  rec.enterY?.stop();
  if (rec === shakeRec) stopShake();
  rec.li.remove();
}

function render(): void {
  const next = new Map<string, RowRec>();
  const fresh: RowRec[] = [];
  results.forEach((r, i) => {
    const dup = next.has(r.id); // id ganda (seharusnya tidak terjadi) tetap mendapat elemennya sendiri
    let rec = dup ? undefined : rows.get(r.id);
    if (!rec) { rec = makeRow(r.id); fresh.push(rec); }
    next.set(dup ? `${r.id}#${i}` : r.id, rec);
    updateRow(rec, r, i);
  });
  const kept = new Set(next.values());
  for (const rec of rows.values()) if (!kept.has(rec)) dropRow(rec);
  rows.clear();
  for (const [k, rec] of next) rows.set(k, rec);

  // Susun urutan DOM; baris yang sudah di tempatnya tidak disentuh.
  [...kept].sort((a, b) => a.index - b.index).forEach((rec, i) => {
    if (list.children[i] !== rec.li) list.insertBefore(rec.li, list.children[i] ?? null);
  });

  // Hanya baris yang benar-benar baru yang masuk dengan animasi (bertahap, maks. 6 baris pertama).
  if (animating()) {
    fresh.slice(0, ROW_STAGGER_MAX).forEach((rec, k) => {
      const apply = () => applyRow(rec);
      rec.enterO = new Spring(0, TWEEN_ONLY, apply);
      rec.enterY = new Spring(ROW_IN_Y, TWEEN_ONLY, apply);
      const delay = k * ROW_STAGGER_MS;
      rec.enterO.tween(1, ROW_IN_MS, easeOut, { delay });
      rec.enterY.tween(0, ROW_IN_MS, easeOut, { delay });
    });
  }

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
  selected = (selected + delta + results.length) % results.length;
  armed = null;
  // Melompat dari ujung ke ujung tidak digeser (terlalu jauh), sisanya bergeser halus.
  refreshSelection(Math.abs(delta) === 1 && !(selected === 0 && delta > 0) && !(selected === results.length - 1 && delta < 0), true);
}

function cycleFilter(dir: 1 | -1): void {
  const i = FILTERS.findIndex(f => f.id === filter);
  filter = FILTERS[(i + dir + FILTERS.length) % FILTERS.length]!.id;
  selected = 0;
  renderFilter(true);
  queueSearch(true);
}

window.addEventListener('keydown', e => {
  const ctrl = e.ctrlKey || e.metaKey;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (e.key === 'Escape') { e.preventDefault(); api.hide(); return; }
  if (e.key === 'ArrowDown' || (ctrl && (key === 'j' || key === 'n'))) { e.preventDefault(); move(1); return; }
  if (e.key === 'ArrowUp' || (ctrl && (key === 'k' || key === 'p'))) { e.preventDefault(); move(-1); return; }
  if (e.key === 'PageDown') { e.preventDefault(); if (results.length) { selected = Math.min(results.length - 1, selected + 4); armed = null; refreshSelection(true); } return; }
  if (e.key === 'PageUp') { e.preventDefault(); if (results.length) { selected = Math.max(0, selected - 4); armed = null; refreshSelection(true); } return; }
  if (e.key === 'Tab') { e.preventDefault(); cycleFilter(e.shiftKey ? -1 : 1); return; }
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

input.addEventListener('input', () => { selected = 0; queueSearch(); });
filterBtn.addEventListener('mousedown', e => e.preventDefault());
filterBtn.addEventListener('click', () => cycleFilter(1));

// Klik di area transparan di luar kartu diteruskan ke jendela di belakang Kilat.
document.addEventListener('mousemove', e => {
  const over = card.contains(e.target as Node);
  if (over !== mouseOver) { mouseOver = over; api.mouse(over); }
});
document.addEventListener('mouseleave', () => { if (mouseOver !== false) { mouseOver = false; api.mouse(false); } });

// ------------------------------------------------------------ siklus buka/tutup

/** Sedang memainkan animasi menutup (dan belum disembunyikan). */
let closing = false;
/** Naik setiap kali dibuka/disembunyikan; menggugurkan penyelesaian penutupan yang tertunda. */
let closeToken = 0;

function resetState(): void {
  window.clearTimeout(timer);
  seq++; // gugurkan pencarian yang masih berjalan agar tidak me-render selagi tersembunyi
  input.value = '';
  filter = 'all';
  selected = 0;
  armed = null;
  results = [];
  for (const rec of rows.values()) dropRow(rec);
  rows.clear();
  list.replaceChildren();
  renderFilter();
  scroller.style.height = '0px';
  resH.snap(0);
  placeHighlight(false);
}

function syncMotionClass(): void {
  document.body.classList.toggle('no-anim', !animating());
}

api.onShow(opts => {
  animations = opts.animations;
  visible = true;
  syncMotionClass();
  mouseOver = null;
  closeToken++;
  const reopening = closing;
  closing = false;
  if (!animating()) {
    settleAll();
    cardY.snap(0); cardS.snap(1); cardO.snap(1);
  } else {
    // Dibuka lagi saat sedang menutup: lanjut dari posisi sekarang. Selain itu mulai dari keadaan tertutup.
    if (!reopening) { cardY.snap(CARD_FROM_Y); cardS.snap(CARD_FROM_SCALE); cardO.snap(0); }
    cardY.to(0, CARD_OPEN);
    cardS.to(1, CARD_SCALE);
    cardO.tween(1, CARD_FADE_IN_MS, easeOut);
  }
  // Animasi tidak menunda apa pun: input fokus dan pencarian jalan seketika.
  input.focus();
  queueSearch(true);
});

api.onAnimateOut(() => {
  if (!animating()) { api.hidden(); return; }
  closing = true;
  const token = ++closeToken;
  let done = false;
  const finish = () => {
    if (done || token !== closeToken) return;
    done = true;
    api.hidden();
  };
  cardO.tween(0, CARD_CLOSE_MS, easeIn, { done: finish });
  cardS.tween(CARD_CLOSE_SCALE, CARD_CLOSE_MS, easeIn);
  window.setTimeout(finish, CLOSE_FALLBACK_MS);
});

api.onHidden(() => {
  visible = false;
  closing = false;
  closeToken++;
  // Tidak boleh ada rAF selagi tersembunyi: semua gerakan dihentikan dan kartu disiapkan transparan.
  settleAll();
  cardY.snap(0); cardS.snap(1); cardO.snap(0);
  resetState();
});

api.onRefresh(() => {
  if (input.value.trim() || filter !== 'all') void runSearch(results[selected]?.id);
});

api.onStatus(s => {
  statusEl.textContent = s.indexing ? 'Mengindeks…' : `${s.files.toLocaleString('id-ID')} file · ${s.apps} aplikasi`;
});

// Windows "Animation effects" dimatikan saat Kilat berjalan: hentikan semua gerakan seketika.
reducedMotion.addEventListener('change', () => { syncMotionClass(); if (!animating()) settleAll(); });

syncMotionClass();
renderFilter();
renderKeys();
queueSearch(true);
