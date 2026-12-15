import type { Filter, ItemView, Category } from '../main/types';
import type { KilatApi } from '../preload/preload';

declare global { interface Window { kilat: KilatApi } }

const api = window.kilat;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const input = $<HTMLInputElement>('q');
const list = $<HTMLUListElement>('list');
const chipsEl = $('chips');
const foot = $('foot');
const statusEl = $('status');

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: 'all', label: 'Semua' }, { id: 'app', label: 'Aplikasi' },
  { id: 'file', label: 'File' }, { id: 'command', label: 'Perintah' },
];
const TAGS: Record<Category, string> = { calc: 'Hitung', app: 'Aplikasi', file: 'File', command: 'Perintah', web: 'Web' };
const GLYPH: Record<Category, string> = { calc: '＝', app: '▣', file: '📄', command: '⚙', web: '🌐' };

let filter: Filter = 'all';
let results: ItemView[] = [];
let selected = 0;
let armed: string | null = null; // id perintah destruktif yang menunggu Enter kedua
let seq = 0;
let timer: number | undefined;

function renderChips(): void {
  chipsEl.replaceChildren(...FILTERS.map(f => {
    const s = document.createElement('span');
    s.className = 'chip' + (f.id === filter ? ' on' : '');
    s.textContent = f.label;
    s.setAttribute('role', 'tab');
    s.setAttribute('aria-selected', String(f.id === filter));
    return s;
  }));
}

function reportHeight(): void {
  const card = $('card');
  api.resize(card.getBoundingClientRect().height + 20);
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
    ico.textContent = GLYPH[r.category];
    if (r.hasIcon) {
      void api.icon(r.id).then(url => {
        if (!url || !li.isConnected) return;
        const img = document.createElement('img');
        img.src = url; img.alt = '';
        ico.replaceChildren(img);
      });
    }

    const txt = document.createElement('div');
    txt.className = 'txt';
    const title = document.createElement('div');
    title.className = 'title';
    title.textContent = r.title;
    txt.append(title);
    const warn = r.confirm && armed === r.id;
    if (r.subtitle || warn) {
      const sub = document.createElement('div');
      sub.className = 'sub' + (warn ? ' warn' : '');
      if (warn) sub.textContent = 'Tekan Enter sekali lagi untuk konfirmasi';
      else { const b = document.createElement('bdi'); b.textContent = r.subtitle!; sub.append(b); }
      txt.append(sub);
    }

    const tag = document.createElement('div');
    tag.className = 'tag';
    tag.textContent = TAGS[r.category];
    const num = document.createElement('div');
    num.className = 'num';
    num.textContent = i < 9 ? `Alt+${i + 1}` : '';

    li.append(ico, txt, tag, num);
    li.addEventListener('mousedown', ev => ev.preventDefault()); // jaga fokus di input
    li.addEventListener('click', () => { selected = i; void activate('open'); });
    return li;
  }));
  foot.hidden = results.length === 0;
  list.querySelector('.sel')?.scrollIntoView({ block: 'nearest' });
  input.setAttribute('aria-activedescendant', results.length ? `r${selected}` : '');
  reportHeight();
}

async function runSearch(): Promise<void> {
  const mySeq = ++seq;
  const res = await api.search(input.value, filter, mySeq);
  if (res.seq !== seq) return; // sudah ada ketikan yang lebih baru
  results = res.results;
  selected = Math.min(selected, Math.max(0, results.length - 1));
  armed = null;
  render();
}

function queueSearch(immediate = false): void {
  window.clearTimeout(timer);
  if (immediate) void runSearch(); else timer = window.setTimeout(() => void runSearch(), 20);
}

async function activate(mode: 'open' | 'reveal' | 'copy'): Promise<void> {
  const r = results[selected];
  if (!r) return;
  if (mode === 'open' && r.confirm && armed !== r.id) { armed = r.id; render(); return; }
  if (mode === 'reveal' && !r.canReveal) return;
  if (mode === 'copy' && !r.canCopy) return;
  const out = await api.activate(r.id, mode, armed === r.id);
  if (!out.ok) {
    // Hasil kedaluwarsa atau gagal: segarkan daftar.
    armed = null;
    queueSearch(true);
  }
}

function move(delta: number): void {
  if (!results.length) return;
  selected = (selected + delta + results.length) % results.length;
  armed = null;
  render();
}

function cycleFilter(dir: 1 | -1): void {
  const i = FILTERS.findIndex(f => f.id === filter);
  filter = FILTERS[(i + dir + FILTERS.length) % FILTERS.length]!.id;
  selected = 0;
  renderChips();
  queueSearch(true);
}

window.addEventListener('keydown', e => {
  const ctrl = e.ctrlKey || e.metaKey;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (e.key === 'Escape') { e.preventDefault(); api.hide(); return; }
  if (e.key === 'ArrowDown' || (ctrl && (key === 'j' || key === 'n'))) { e.preventDefault(); move(1); return; }
  if (e.key === 'ArrowUp' || (ctrl && (key === 'k' || key === 'p'))) { e.preventDefault(); move(-1); return; }
  if (e.key === 'Tab') { e.preventDefault(); cycleFilter(e.shiftKey ? -1 : 1); return; }
  if (e.key === 'Enter') { e.preventDefault(); void activate(ctrl ? 'reveal' : 'open'); return; }
  if (e.altKey && /^Digit[1-9]$/.test(e.code)) {
    e.preventDefault();
    const n = Number(e.code.slice(5)) - 1;
    if (n < results.length) { selected = n; render(); void activate('open'); }
    return;
  }
  if (ctrl && key === 'c' && input.selectionStart === input.selectionEnd) {
    e.preventDefault();
    void activate('copy');
  }
});

input.addEventListener('input', () => { selected = 0; queueSearch(); });

api.onShow(() => {
  input.value = '';
  filter = 'all';
  selected = 0;
  armed = null;
  renderChips();
  input.focus();
  queueSearch(true);
});
api.onStatus(s => {
  statusEl.textContent = s.indexing ? 'Mengindeks…' : `${s.files.toLocaleString('id-ID')} file · ${s.apps} aplikasi`;
});

renderChips();
reportHeight();
queueSearch(true);
