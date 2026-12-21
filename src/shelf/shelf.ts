/**
 * Dynalit: kapsul di tengah atas layar. Diam: kapsul kecil (jumlah file). Kursor mendekat: sedikit melebar.
 * File diseret ke atasnya atau kapsul diklik: mengembang menjadi rak (morph lebar, tinggi, dan sudut dengan
 * spring yang sedikit memantul), isi muncul setelah bentuknya hampir jadi. Menutup: isi memudar dulu,
 * lalu kapsul mengecil.
 */
import { Spring, easeIn, easeOut, settleAll } from '../renderer/spring';
import type { ShelfApi, ShelfPayload, ShelfView } from '../preload/shelf-preload';

declare global { interface Window { kilatShelf: ShelfApi } }

const api = window.kilatShelf;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const island = $('island');
const mini = $('mini');
const miniTxt = $('mini-txt');
const full = $('full');
const tray = $<HTMLUListElement>('tray');
const empty = $('empty');
const acts = $('acts');
const msg = $('msg');
const countEl = $('count');
const titleEl = $('title');

/** Ukuran tiap keadaan (px). */
const IDLE = { w: 156, h: 34, r: 17 };
const PEEK = { w: 196, h: 40, r: 20 };
const OPEN_W = 440;
const OPEN_R = 26;
/** Morph mengembang: sedikit memantul; mengecil: tanpa pantulan supaya tidak "menabrak" tepi layar. */
const GROW = { frequency: 3.4, damping: 0.74, precision: 0.2 };
const SHRINK = { frequency: 4.2, damping: 1, precision: 0.2 };

let items: ShelfView[] = [];
let animations = true;
let state: 'idle' | 'peek' | 'open' = 'idle';
let selected = new Set<string>();
let closeTimer = 0;
let dragDepth = 0;
let busy = false;

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const anim = () => animations && !reduced.matches;

const W = new Spring(IDLE.w, GROW, apply);
const H = new Spring(IDLE.h, GROW, apply);
const R = new Spring(IDLE.r, GROW, apply);
const contentO = new Spring(0, GROW, () => {
  const o = Math.max(0, Math.min(1, contentO.value));
  full.style.opacity = String(o);
  mini.style.opacity = String(Math.max(0, 1 - o * 2.5));
});

function apply(): void {
  island.style.width = `${W.value}px`;
  island.style.height = `${Math.max(1, H.value)}px`;
  island.style.borderRadius = `${Math.max(0, R.value)}px`;
}

function openHeight(): number {
  // Ukuran isi diukur tanpa animasi, lalu kapsul mengembang ke sana.
  return Math.min(320, Math.max(150, full.scrollHeight));
}

/** Panggil fn sekali setelah semua spring berhenti (onRest masing-masing, atau langsung bila sudah diam). */
function whenAllRest(springs: Spring[], fn: () => void): void {
  let left = 0;
  const one = () => { if (--left === 0) fn(); };
  for (const s of springs) {
    if (!s.moving) continue;
    left++;
    s.onRest = () => { s.onRest = null; one(); };
  }
  if (left === 0) fn();
}

function go(s: Spring, v: number, opts: typeof GROW): void { if (anim()) s.to(v, opts); else s.snap(v); }

function setState(next: typeof state): void {
  if (next === state) return;
  const prev = state;
  state = next;
  island.classList.toggle('open', next === 'open');
  window.clearTimeout(closeTimer);
  if (next === 'open') {
    // Jendela diperbesar dulu (proses utama), baru kapsul mengembang di dalamnya.
    api.size(true);
    requestAnimationFrame(() => {
      if (state !== 'open') return;
      go(W, OPEN_W, GROW); go(H, openHeight(), GROW); go(R, OPEN_R, GROW);
      if (anim()) contentO.tween(1, 180, easeOut, { delay: 90 }); else contentO.snap(1);
    });
    return;
  }
  const target = next === 'peek' ? PEEK : IDLE;
  const shrink = () => {
    go(W, target.w, prev === 'open' ? SHRINK : GROW);
    go(H, target.h, prev === 'open' ? SHRINK : GROW);
    go(R, target.r, prev === 'open' ? SHRINK : GROW);
    if (prev === 'open') {
      const done = () => { if (state !== 'open') api.size(false); };
      // Area jendela baru diperkecil setelah lebar, tinggi, DAN sudut berhenti, supaya kapsul tidak terpotong.
      if (anim()) whenAllRest([W, H, R], done); else done();
    }
  };
  if (prev === 'open' && anim()) contentO.tween(0, 110, easeIn, { done: shrink });
  else { contentO.snap(0); shrink(); }
  if (next === 'idle') selected.clear();
}

function scheduleClose(ms = 450): void {
  window.clearTimeout(closeTimer);
  closeTimer = window.setTimeout(() => { if (!busy && dragDepth === 0) setState('idle'); }, ms);
}

// ------------------------------------------------------------ isi

const FOLDER = '<svg viewBox="0 0 24 24"><path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.2h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/></svg>';
const FILE = '<svg viewBox="0 0 24 24"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/></svg>';
const iconCache = new Map<string, string | null>();

function render(): void {
  const n = items.length;
  miniTxt.textContent = n ? `${n} file` : '';
  countEl.textContent = n ? `${n} item` : '';
  empty.hidden = n > 0;
  tray.hidden = n === 0;
  for (const id of [...selected]) if (!items.some(i => i.id === id)) selected.delete(id);
  tray.replaceChildren(...items.map(tile));
  syncActs();
  if (state === 'open') go(H, openHeight(), GROW);
}

function tile(it: ShelfView): HTMLLIElement {
  const li = document.createElement('li');
  li.className = 'tile' + (selected.has(it.id) ? ' sel' : '');
  li.draggable = true;
  li.title = `${it.name}\n${it.dir}`;
  const ic = document.createElement('div');
  ic.className = 'ic';
  ic.innerHTML = it.isDir ? FOLDER : FILE; // ikon tetap dari kode, bukan dari data
  const cached = iconCache.get(it.id);
  if (cached) setImg(ic, cached);
  else if (cached === undefined) void api.icon(it.id).then(url => { iconCache.set(it.id, url); if (url) setImg(ic, url); });
  const nm = document.createElement('div');
  nm.className = 'nm';
  nm.textContent = it.name;
  const x = document.createElement('button');
  x.className = 'x';
  x.type = 'button';
  x.title = 'Lepas dari rak';
  x.textContent = '×';
  x.addEventListener('click', ev => { ev.stopPropagation(); api.remove([it.id]); });
  li.append(ic, nm, x);
  li.addEventListener('click', ev => {
    if (!(ev.ctrlKey || ev.shiftKey)) { const only = selected.size === 1 && selected.has(it.id); selected.clear(); if (!only) selected.add(it.id); }
    else if (selected.has(it.id)) selected.delete(it.id); else selected.add(it.id);
    render();
  });
  li.addEventListener('dblclick', () => api.open(it.id, 'open'));
  // Seret keluar ke Explorer/desktop/aplikasi: proses utama memulai seretan OS dengan path aslinya.
  li.addEventListener('dragstart', ev => {
    ev.preventDefault();
    const ids = selected.has(it.id) ? [...selected] : [it.id];
    busy = true;
    api.drag(ids);
    // Seretan OS tidak mengabarkan kapan selesai; periksa lagi setelahnya (file yang dipindah hilang dari rak).
    window.setTimeout(() => { busy = false; api.prune(); }, 1200);
  });
  return li;
}

function setImg(ic: HTMLElement, url: string): void {
  const img = document.createElement('img');
  img.alt = '';
  img.src = url;
  ic.replaceChildren(img);
}

function targets(): string[] { return selected.size ? [...selected] : []; }

function syncActs(): void {
  const none = selected.size === 0;
  for (const b of acts.querySelectorAll<HTMLButtonElement>('button')) b.disabled = none;
  acts.hidden = items.length === 0;
  $('all').hidden = items.length < 2;
  $('clear').hidden = items.length === 0;
}

acts.addEventListener('click', async ev => {
  const b = (ev.target as HTMLElement).closest<HTMLButtonElement>('button[data-act]');
  if (!b || b.disabled) return;
  const ids = targets();
  const act = b.dataset.act;
  if (act === 'remove') { api.remove(ids); selected.clear(); return; }
  if (act === 'reveal') { for (const id of ids.slice(0, 5)) api.open(id, 'reveal'); return; }
  if (act === 'move' || act === 'copy') {
    busy = true;
    try {
      const res = await api.transfer(ids, act);
      if (!res) return;
      const verb = act === 'move' ? 'dipindah' : 'disalin';
      msg.textContent = res.failed.length
        ? `${res.done} ${verb}, ${res.failed.length} gagal: ${res.failed[0]}`
        : `${res.done} item ${verb} ke ${res.dest}`;
      selected.clear();
    } finally { busy = false; }
  }
});
$('all').addEventListener('click', () => { selected = new Set(items.map(i => i.id)); render(); });
$('clear').addEventListener('click', () => { api.clear(); selected.clear(); });

// ------------------------------------------------------------ kursor & seretan masuk

island.addEventListener('mouseenter', () => { api.mouse(true); window.clearTimeout(closeTimer); if (state === 'idle') setState('peek'); });
island.addEventListener('mouseleave', () => { api.mouse(false); if (state === 'peek') setState('idle'); else if (state === 'open') scheduleClose(); });
island.addEventListener('click', () => { if (state !== 'open') setState('open'); });

const hasFiles = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');
document.addEventListener('dragenter', e => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  dragDepth++;
  island.classList.add('over');
  window.clearTimeout(closeTimer);
  setState('open');
});
document.addEventListener('dragover', e => { if (hasFiles(e)) { e.preventDefault(); e.dataTransfer!.dropEffect = 'link'; } });
document.addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) { island.classList.remove('over'); scheduleClose(350); }
});
document.addEventListener('drop', async e => {
  e.preventDefault();
  dragDepth = 0;
  island.classList.remove('over');
  const files = [...(e.dataTransfer?.files ?? [])];
  if (!files.length) return;
  const n = await api.addFiles(files);
  msg.textContent = n ? `${n} item disimpan di rak` : 'Sudah ada di rak';
  scheduleClose(1600);
});

api.onItems((p: ShelfPayload) => {
  animations = p.animations;
  document.body.classList.toggle('no-anim', !anim());
  if (!anim()) settleAll();
  titleEl.textContent = p.name;
  items = p.items;
  render();
});
api.onToggle(() => setState(state === 'open' ? 'idle' : 'open'));

render();
