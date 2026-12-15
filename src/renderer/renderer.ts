import type { Filter, ItemView, Category } from '../main/types';
import type { ActivateMode, KilatApi } from '../preload/preload';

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

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const animating = () => animations && !reducedMotion.matches;

// ------------------------------------------------------------ tampilan

function renderFilter(swap = false): void {
  const f = FILTERS.find(x => x.id === filter)!;
  filterLabel.textContent = f.label;
  filterBtn.classList.toggle('on', filter !== 'all');
  if (swap) {
    filterLabel.classList.remove('swap');
    void filterLabel.offsetWidth; // ulang animasi
    filterLabel.classList.add('swap');
  }
}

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

/** Tinggi maksimum daftar agar kartu tidak melewati jendela. */
function maxListHeight(): number {
  const room = window.innerHeight - 10 - 2 - 54 - 1 - (foot.offsetHeight || 30) - 26;
  return Math.max(ROW * 3, Math.min(ROW * MAX_ROWS, Math.floor(room / ROW) * ROW));
}

function layout(): void {
  const listH = Math.min(results.length * ROW, maxListHeight());
  scroller.style.height = `${listH}px`;
  res.style.height = results.length ? `${listH + 1 + foot.offsetHeight}px` : '0px';
}

/** Gerakkan sorotan ke baris terpilih; `slide` = beranimasi, selain itu langsung lompat. */
function placeHighlight(slide: boolean): void {
  if (!results.length) { hl.classList.add('none'); return; }
  hl.classList.remove('none');
  if (!slide || !animating()) {
    hl.classList.add('jump');
    hl.style.transform = `translateY(${selected * ROW}px)`;
    void hl.offsetWidth;
    hl.classList.remove('jump');
  } else {
    hl.style.transform = `translateY(${selected * ROW}px)`;
  }
  const top = selected * ROW;
  const view = scroller.clientHeight;
  let target = scroller.scrollTop;
  if (top < target) target = top;
  else if (top + ROW > target + view) target = top + ROW - view;
  if (target !== scroller.scrollTop) scroller.scrollTo({ top: target, behavior: slide && animating() ? 'smooth' : 'auto' });
}

function updateSelectionClasses(): void {
  list.querySelectorAll('.row').forEach((li, i) => {
    li.classList.toggle('sel', i === selected);
    li.setAttribute('aria-selected', String(i === selected));
  });
  input.setAttribute('aria-activedescendant', results.length ? `r${selected}` : '');
}

function subtitleOf(r: ItemView, i: number): HTMLElement | null {
  const warn = r.confirm && armed === r.id && i === selected;
  if (!r.subtitle && !warn) return null;
  const sub = document.createElement('div');
  sub.className = 'sub' + (warn ? ' warn' : '');
  if (warn) sub.textContent = r.confirmText ?? 'Tekan Enter sekali lagi untuk konfirmasi';
  else { const b = document.createElement('bdi'); b.textContent = r.subtitle!; sub.append(b); }
  return sub;
}

function render(): void {
  list.replaceChildren(...results.map((r, i) => {
    const li = document.createElement('li');
    li.className = `row ${r.category}` + (i === selected ? ' sel' : '');
    li.id = `r${i}`;
    li.setAttribute('role', 'option');
    li.setAttribute('aria-selected', String(i === selected));

    const ico = document.createElement('div');
    ico.className = 'ico';
    ico.textContent = r.glyph ?? GLYPH[r.category];
    if (r.hasIcon) {
      void api.icon(r.id).then(url => {
        if (!url || !li.isConnected) return;
        const img = document.createElement('img');
        img.alt = '';
        img.onload = () => img.classList.add('in');
        img.src = url;
        ico.replaceChildren(img);
      });
    }

    const txt = document.createElement('div');
    txt.className = 'txt';
    const title = document.createElement('div');
    title.className = 'title';
    title.textContent = r.title;
    txt.append(title);
    const sub = subtitleOf(r, i);
    if (sub) txt.append(sub);

    const tag = document.createElement('div');
    tag.className = 'tag';
    tag.textContent = TAGS[r.category];
    const num = document.createElement('div');
    num.className = 'num';
    num.textContent = i < 9 ? `Alt+${i + 1}` : '';

    li.append(ico, txt, tag, num);
    li.addEventListener('mousedown', ev => ev.preventDefault()); // jaga fokus di input
    li.addEventListener('mousemove', () => { if (selected !== i) { selected = i; armed = null; refreshSelection(true); } });
    li.addEventListener('click', () => { selected = i; void activate('open'); });
    return li;
  }));
  updateSelectionClasses();
  renderKeys();
  layout();
  placeHighlight(false);
}

/** Pindah pilihan tanpa membangun ulang daftar (sorotan bergeser halus). */
function refreshSelection(slide: boolean): void {
  // Subjudul peringatan hanya untuk baris yang sedang dikonfirmasi.
  list.querySelectorAll('.sub.warn').forEach(s => {
    const li = s.closest('.row') as HTMLElement;
    const i = Number(li.id.slice(1));
    const fresh = subtitleOf(results[i]!, i);
    if (fresh) s.replaceWith(fresh); else s.remove();
  });
  updateSelectionClasses();
  renderKeys();
  placeHighlight(slide);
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
  if (mode === 'open' && r.confirm && armed !== r.id) { armed = r.id; refreshSelection(false); rearmWarning(r); return; }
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

/** Tampilkan teks peringatan pada baris yang baru "dipersenjatai". */
function rearmWarning(r: ItemView): void {
  const li = $(`r${selected}`);
  const old = li?.querySelector('.sub');
  const fresh = subtitleOf(r, selected);
  if (!li || !fresh) return;
  if (old) old.replaceWith(fresh); else li.querySelector('.txt')!.append(fresh);
}

function move(delta: number): void {
  if (!results.length) return;
  selected = (selected + delta + results.length) % results.length;
  armed = null;
  // Melompat dari ujung ke ujung tidak digeser (terlalu jauh), sisanya bergeser halus.
  refreshSelection(Math.abs(delta) === 1 && !(selected === 0 && delta > 0) && !(selected === results.length - 1 && delta < 0));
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

function resetState(): void {
  window.clearTimeout(timer);
  input.value = '';
  filter = 'all';
  selected = 0;
  armed = null;
  results = [];
  list.replaceChildren();
  renderFilter();
  layout();
  placeHighlight(false);
}

/** Pasang keadaan tanpa transisi (mis. mengembalikan kartu ke posisi awal saat tersembunyi). */
function instant(fn: () => void): void {
  document.body.classList.add('no-anim');
  fn();
  void card.offsetWidth;
  if (animating()) document.body.classList.remove('no-anim');
}

api.onShow(opts => {
  animations = opts.animations;
  mouseOver = null;
  instant(() => {
    card.classList.remove('closing');
    // Dengan animasi: mulai dari keadaan tertutup lalu bertransisi masuk. Tanpa animasi: langsung tampil.
    card.classList.toggle('closed', animating());
  });
  input.focus();
  queueSearch(true);
  // Dua frame: pastikan keadaan "closed" sudah tergambar sebelum transisi masuk dimulai.
  requestAnimationFrame(() => requestAnimationFrame(() => card.classList.remove('closed')));
});

api.onAnimateOut(() => {
  if (!animating()) { api.hidden(); return; }
  card.classList.add('closing');
  let done = false;
  const finish = () => { if (!done) { done = true; api.hidden(); } };
  card.addEventListener('transitionend', e => { if (e.propertyName === 'opacity') finish(); }, { once: true });
  window.setTimeout(finish, 140);
});

api.onHidden(() => {
  instant(() => {
    card.classList.remove('closing');
    card.classList.add('closed');
    resetState();
  });
});

api.onRefresh(() => {
  if (input.value.trim() || filter !== 'all') void runSearch(results[selected]?.id);
});

api.onStatus(s => {
  statusEl.textContent = s.indexing ? 'Mengindeks…' : `${s.files.toLocaleString('id-ID')} file · ${s.apps} aplikasi`;
});

if (!animating()) document.body.classList.add('no-anim');
renderFilter();
renderKeys();
queueSearch(true);
