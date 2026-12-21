import { progressText } from '../main/indexer/progress';
import type { Config } from '../main/config';
import type { SettingsApi, SettingsState } from '../preload/settings-preload';

declare global { interface Window { kilatSettings: SettingsApi } }

const api = window.kilatSettings;
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, string> = {}, ...kids: Array<Node | string>): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) (e as unknown as Record<string, string>)[k] = v;
  e.append(...kids);
  return e;
}

let state: SettingsState;
let cfg: Config;
let saveTimer: number | undefined;

// ------------------------------------------------------------ simpan

function scheduleSave(): void {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => void save(), 250);
}

/** Ukuran/letak dikirim hanya bila diubah di sini, supaya tidak menimpa hasil seretan di peluncur. */
let windowDirty = false;

async function save(): Promise<void> {
  try {
    const payload = windowDirty ? cfg : { ...cfg, window: undefined };
    windowDirty = false;
    const res = await api.save(payload as Config);
    state.activeHotkey = res.activeHotkey;
    flash('Tersimpan ✓');
    renderHotkey();
  } catch {
    flash('Gagal menyimpan', true);
  }
}

let flashTimer: number | undefined;
function flash(text: string, err = false): void {
  const s = $('saved');
  s.textContent = text;
  s.className = `show${err ? ' err' : ''}`;
  window.clearTimeout(flashTimer);
  flashTimer = window.setTimeout(() => { s.className = err ? 'err' : ''; }, 1600);
}

// ------------------------------------------------------------ kontrol umum (data-key)

function getPath(obj: unknown, key: string): unknown {
  return key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], obj);
}
function setPath(obj: Record<string, unknown>, key: string, v: unknown): void {
  const parts = key.split('.');
  const last = parts.pop()!;
  const target = parts.reduce<Record<string, unknown>>((o, k) => o[k] as Record<string, unknown>, obj);
  target[last] = v;
}

/** Tampilkan nilai cfg di semua kontrol data-key (dipakai lagi setelah "Kembalikan bawaan"). */
function paintInputs(): void {
  for (const node of document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-key]')) {
    const v = getPath(cfg, node.dataset.key!);
    if (node instanceof HTMLInputElement && node.type === 'checkbox') node.checked = v === true;
    else if (node instanceof HTMLInputElement && node.type === 'radio') node.checked = node.value === v;
    else node.value = String(v ?? '');
  }
  updateDependents();
}

function bindInputs(): void {
  paintInputs();
  for (const node of document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-key]')) {
    const key = node.dataset.key!;
    node.addEventListener('change', () => {
      const val = node instanceof HTMLInputElement && node.type === 'checkbox' ? node.checked : node.value;
      setPath(cfg as unknown as Record<string, unknown>, key, val);
      updateDependents();
      scheduleSave();
    });
  }
  updateDependents();
}

/** Baris turunan (mis. "simpan riwayat") nonaktif bila fitur induknya mati; bagian khusus gaya hanya tampil untuk gayanya. */
function updateDependents(): void {
  for (const row of document.querySelectorAll<HTMLElement>('[data-needs]')) {
    row.classList.toggle('off', getPath(cfg, row.dataset.needs!) !== true);
  }
  for (const box of document.querySelectorAll<HTMLElement>('[data-needs-style]')) {
    box.hidden = cfg.style !== box.dataset.needsStyle;
  }
}

// ------------------------------------------------------------ hotkey

const CODE_KEYS: Record<string, string> = {
  Space: 'Space', Enter: 'Enter', Tab: 'Tab', Backspace: 'Backspace', Delete: 'Delete', Insert: 'Insert',
  Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown', ArrowUp: 'Up', ArrowDown: 'Down',
  ArrowLeft: 'Left', ArrowRight: 'Right', Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: '\'',
  BracketLeft: '[', BracketRight: ']', Backslash: '\\', Minus: '-', Equal: '=', Backquote: '`',
};

/** KeyboardEvent → akselerator Electron, mis. "Control+Shift+K". null bila belum lengkap. */
export function toAccelerator(e: KeyboardEvent): string | null {
  let key: string | undefined;
  if (/^Key[A-Z]$/.test(e.code)) key = e.code.slice(3);
  else if (/^Digit[0-9]$/.test(e.code)) key = e.code.slice(5);
  else if (/^F([1-9]|1[0-9]|2[0-4])$/.test(e.code)) key = e.code;
  else key = CODE_KEYS[e.code];
  if (!key) return null;
  const mods = [e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Super'].filter(Boolean) as string[];
  // Tanpa pengubah hanya boleh tombol F (selain itu mengganggu ketikan biasa).
  if (!mods.length && !/^F\d+$/.test(key)) return null;
  if (mods.length === 1 && mods[0] === 'Shift' && !/^F\d+$/.test(key)) return null;
  return [...mods, key].join('+');
}

function keyChips(accel: string): Array<Node | string> {
  const names: Record<string, string> = { Control: 'Ctrl', Super: 'Win', Space: 'Spasi' };
  const parts = accel.split('+');
  return parts.flatMap((p, i): Array<Node | string> => {
    const k = el('kbd', { textContent: names[p] ?? p });
    return i ? ['+', k] : [k];
  });
}

let recording = false;

function renderHotkey(): void {
  const btn = $<HTMLButtonElement>('hk');
  if (recording) {
    btn.replaceChildren('Tekan kombinasi tombol…');
    btn.classList.add('rec');
    return;
  }
  btn.classList.remove('rec');
  btn.replaceChildren(...keyChips(cfg.hotkey));
  const msg = $('hk-msg');
  const active = state.activeHotkey;
  if (!active) { msg.textContent = 'Tidak ada hotkey yang aktif. Pilih kombinasi lain.'; msg.className = 'msg err'; }
  else if (active !== cfg.hotkey) { msg.textContent = `${cfg.hotkey} sedang dipakai aplikasi lain; yang aktif: ${active}`; msg.className = 'msg err'; }
  else { msg.textContent = 'Aktif'; msg.className = 'msg ok'; }
}

async function startRecording(): Promise<void> {
  if (recording) return;
  recording = true;
  await api.suspendHotkey(true); // agar hotkey lama tidak membuka Kilat saat ditekan di sini
  renderHotkey();
}

async function stopRecording(): Promise<void> {
  if (!recording) return;
  recording = false;
  await api.suspendHotkey(false);
  renderHotkey();
}

async function setHotkey(accel: string): Promise<void> {
  const msg = $('hk-msg');
  const res = await api.probeHotkey(accel);
  if (res !== 'ok') {
    msg.textContent = res === 'taken' ? `${accel} sedang dipakai aplikasi lain.` : `${accel} tidak bisa dipakai.`;
    msg.className = 'msg err';
    return;
  }
  cfg.hotkey = accel;
  await save();
}

function bindHotkey(): void {
  const btn = $<HTMLButtonElement>('hk');
  btn.addEventListener('click', () => void startRecording());
  btn.addEventListener('blur', () => void stopRecording());
  btn.addEventListener('keydown', e => {
    if (!recording) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Escape') { void stopRecording(); return; }
    const accel = toAccelerator(e);
    if (!accel) return; // tunggu tombol utama
    void stopRecording().then(() => setHotkey(accel));
  });
  const preset = $<HTMLSelectElement>('hk-preset');
  preset.addEventListener('change', () => {
    if (preset.value) void setHotkey(preset.value);
    preset.value = '';
  });
}

// ------------------------------------------------------------ tampilan: kaca & urutan kategori

type Cat = Config['categoryOrder'][number];
const CAT_LABELS: Record<Cat, { name: string; hint: string }> = {
  app: { name: 'Aplikasi', hint: 'aplikasi Start Menu & Store' },
  file: { name: 'File', hint: 'file & folder terindeks' },
  window: { name: 'Jendela', hint: 'jendela yang sedang terbuka' },
  clip: { name: 'Clipboard', hint: 'riwayat teks yang disalin' },
  command: { name: 'Perintah', hint: 'kunci, tidur, restart, matikan, …' },
};

const ANCHOR_HINT: Record<Config['window']['anchor'], string> = {
  top: 'Menempel di atas layar tempat kursor berada.',
  default: 'Sedikit di atas tengah layar tempat kursor berada.',
  middle: 'Tepat di tengah layar tempat kursor berada.',
  custom: 'Di tempat terakhir kamu menyeretnya.',
};

function bindWindow(): void {
  const width = $<HTMLInputElement>('win-width'), rows = $<HTMLInputElement>('win-rows');
  const radios = [...document.querySelectorAll<HTMLInputElement>('input[name=win-anchor]')];
  const paint = () => {
    const w = cfg.window;
    width.value = String(w.cardWidth); $('win-width-v').textContent = `${w.cardWidth} px`;
    rows.value = String(w.rows); $('win-rows-v').textContent = `${w.rows} baris`;
    for (const r of radios) {
      r.checked = r.value === w.anchor;
      // "Seretan saya" baru ada setelah pernah menyeret Kilat.
      if (r.value === 'custom') { r.disabled = w.x === null; r.parentElement!.title = w.x === null ? 'Seret Kilat dulu untuk menyimpan posisi' : ''; }
    }
    $('win-anchor-hint').textContent = ANCHOR_HINT[w.anchor];
  };
  const changed = () => { windowDirty = true; paint(); scheduleSave(); };
  width.addEventListener('input', () => { cfg.window.cardWidth = Number(width.value) || cfg.window.cardWidth; changed(); });
  rows.addEventListener('input', () => { cfg.window.rows = Number(rows.value) || cfg.window.rows; changed(); });
  for (const r of radios) r.addEventListener('change', () => { if (r.checked) { cfg.window.anchor = r.value as Config['window']['anchor']; changed(); } });
  $('win-reset').addEventListener('click', () => {
    cfg.window = { ...cfg.window, cardWidth: state.defaults.window.cardWidth, rows: state.defaults.window.rows, anchor: 'default' };
    changed();
  });
  $('win-try').addEventListener('click', async () => {
    window.clearTimeout(saveTimer);
    await save();
    await api.action('try-launcher');
  });
  paint();
}

function bindGlass(): void {
  const pairs = [['transparency', 'glass-transparency'], ['intensity', 'glass-intensity']] as const;
  const effect = $<HTMLInputElement>('glass-effect');
  const syncEffect = () => {
    const row = $('glass-intensity-row');
    row.classList.toggle('off', !cfg.glass.effect);
    $<HTMLInputElement>('glass-intensity').disabled = !cfg.glass.effect;
  };
  const paint = () => {
    for (const [k, id] of pairs) {
      $<HTMLInputElement>(id).value = String(cfg.glass[k]);
      $(`${id}-v`).textContent = `${cfg.glass[k]}%`;
    }
    effect.checked = cfg.glass.effect;
    syncEffect();
  };
  effect.addEventListener('change', () => { cfg.glass.effect = effect.checked; syncEffect(); scheduleSave(); });
  for (const [k, id] of pairs) {
    const r = $<HTMLInputElement>(id);
    r.addEventListener('input', () => {
      cfg.glass[k] = Math.max(0, Math.min(100, Math.round(Number(r.value)) || 0));
      $(`${id}-v`).textContent = `${cfg.glass[k]}%`;
      scheduleSave();
    });
  }
  $('glass-reset').addEventListener('click', () => { cfg.glass = { ...state.defaults.glass }; paint(); scheduleSave(); });
  paint();
}

// ------------------------------------------------------------ animasi

/** Slider angka (data-range="motion.speed") dengan keluaran <output data-out>; nilai dibatasi min/max. */
function paintRanges(): void {
  for (const r of document.querySelectorAll<HTMLInputElement>('[data-range]')) {
    const key = r.dataset.range!;
    const v = Number(getPath(cfg, key));
    r.value = String(v);
    const out = document.querySelector<HTMLOutputElement>(`[data-out="${key}"]`);
    if (out) out.textContent = `${v}${r.dataset.unit ?? '%'}`;
  }
}

function bindMotion(): void {
  for (const r of document.querySelectorAll<HTMLInputElement>('[data-range]')) {
    const key = r.dataset.range!;
    r.addEventListener('input', () => {
      const v = Math.max(Number(r.min), Math.min(Number(r.max), Math.round(Number(r.value)) || Number(r.min)));
      setPath(cfg as unknown as Record<string, unknown>, key, v);
      paintRanges();
      scheduleSave();
    });
  }
  $('motion-reset').addEventListener('click', () => {
    cfg.motion = { ...state.defaults.motion };
    cfg.animations = state.defaults.animations;
    paintInputs();
    paintRanges();
    scheduleSave();
  });
  // Simpan dulu (tanpa menunggu jeda), lalu buka Kilat supaya perubahan langsung terlihat.
  $('motion-try').addEventListener('click', async () => {
    window.clearTimeout(saveTimer);
    await save();
    await api.action('try-launcher');
  });
  paintRanges();
}

function renderOrder(focusIdx = -1, focusDir: 'up' | 'down' = 'up'): void {
  const list = $('cat-order');
  const n = cfg.categoryOrder.length;
  list.replaceChildren(...cfg.categoryOrder.map((c, i) => {
    const move = (d: -1 | 1) => {
      const j = i + d;
      if (j < 0 || j >= n) return;
      [cfg.categoryOrder[i], cfg.categoryOrder[j]] = [cfg.categoryOrder[j]!, cfg.categoryOrder[i]!];
      renderOrder(j, d < 0 ? 'up' : 'down');
      $('order-msg').textContent = `${CAT_LABELS[c].name} sekarang Tab+${j + 1}`;
      $('order-msg').className = 'msg ok';
      scheduleSave();
    };
    const up = el('button', { type: 'button', className: 'icon up', textContent: '▲', title: 'Naikkan' });
    const down = el('button', { type: 'button', className: 'icon down', textContent: '▼', title: 'Turunkan' });
    up.setAttribute('aria-label', `Naikkan ${CAT_LABELS[c].name}`);
    down.setAttribute('aria-label', `Turunkan ${CAT_LABELS[c].name}`);
    up.disabled = i === 0;
    down.disabled = i === n - 1;
    up.addEventListener('click', () => move(-1));
    down.addEventListener('click', () => move(1));
    const li = el('li', { className: 'cat' },
      el('span', { className: 'chord' }, ...keyChips(`Tab+${i + 1}`)),
      el('span', { className: `cdot c-${c}` }),
      el('span', { className: 'cname' }, el('b', { textContent: CAT_LABELS[c].name }), el('small', { textContent: CAT_LABELS[c].hint })),
      el('span', { className: 'btns' }, up, down));
    li.dataset.cat = c;
    return li;
  }));
  if (focusIdx >= 0) {
    const li = list.children[focusIdx] as HTMLElement | undefined;
    // Fokus tetap di tombol yang sama arahnya; bila sudah di ujung, pakai tombol satunya.
    const btn = li?.querySelector<HTMLButtonElement>(`button.${focusDir}:not(:disabled)`) ?? li?.querySelector<HTMLButtonElement>('button:not(:disabled)');
    btn?.focus();
  }
}

function bindOrder(): void {
  $('order-reset').addEventListener('click', () => {
    cfg.categoryOrder = state.defaults.categoryOrder.slice();
    renderOrder();
    $('order-msg').textContent = '';
    scheduleSave();
  });
  renderOrder();
}

// ------------------------------------------------------------ mesin pencari

function bindEngine(): void {
  const sel = $<HTMLSelectElement>('engine');
  const custom = $<HTMLInputElement>('engine-custom');
  const msg = $('engine-msg');
  const known = [...sel.options].some(o => o.value === cfg.searchEngine);
  sel.value = known ? cfg.searchEngine : 'custom';
  custom.hidden = known;
  custom.value = known ? '' : cfg.searchEngine;
  sel.addEventListener('change', () => {
    custom.hidden = sel.value !== 'custom';
    if (sel.value !== 'custom') { cfg.searchEngine = sel.value; msg.textContent = ''; scheduleSave(); } else custom.focus();
  });
  custom.addEventListener('input', () => {
    const v = custom.value.trim();
    const valid = /^https?:\/\/\S+$/i.test(v) && v.includes('{q}');
    custom.classList.toggle('bad', !valid && v.length > 0);
    msg.textContent = valid || !v ? '' : 'Harus diawali http(s):// dan memuat {q}';
    msg.className = 'msg err';
    if (valid) { cfg.searchEngine = v; scheduleSave(); }
  });
}

// ------------------------------------------------------------ folder & pengecualian

function renderRoots(): void {
  const box = $('roots');
  if (!cfg.roots.length) {
    box.replaceChildren(el('div', { className: 'empty', textContent: 'Belum ada folder. Tambahkan folder agar file bisa dicari.' }));
    return;
  }
  box.replaceChildren(...cfg.roots.map((r, i) => {
    const depth = el('input', { type: 'number', min: '1', max: '30', value: String(r.depth), title: 'Kedalaman subfolder' });
    depth.addEventListener('change', () => {
      const d = Math.max(1, Math.min(30, Math.round(Number(depth.value)) || 1));
      depth.value = String(d);
      cfg.roots[i]!.depth = d;
      scheduleSave();
    });
    const rm = el('button', { type: 'button', className: 'icon', textContent: '✕', title: 'Hapus folder ini' });
    rm.setAttribute('aria-label', `Hapus ${r.path}`);
    rm.addEventListener('click', () => { cfg.roots.splice(i, 1); renderRoots(); scheduleSave(); });
    return el('div', { className: 'root' },
      el('div', { className: 'p', title: r.path }, el('bdi', { textContent: r.path })),
      el('label', {}, 'Kedalaman', depth), rm);
  }));
}

function renderExcludes(): void {
  $('excludes').replaceChildren(...cfg.exclude.map((name, i) => {
    const rm = el('button', { type: 'button', textContent: '✕' });
    rm.setAttribute('aria-label', `Hapus ${name}`);
    rm.addEventListener('click', () => { cfg.exclude.splice(i, 1); renderExcludes(); scheduleSave(); });
    return el('span', { className: 'tag' }, name, rm);
  }));
}

function bindFolders(): void {
  $('add-root').addEventListener('click', async () => {
    const p = await api.pickFolder();
    if (!p || cfg.roots.some(r => r.path.toLowerCase() === p.toLowerCase())) return;
    cfg.roots.push({ path: p, depth: 8 });
    renderRoots();
    scheduleSave();
  });
  $('reindex').addEventListener('click', () => void api.action('reindex'));
  const input = $<HTMLInputElement>('exclude-input');
  input.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    const v = input.value.trim();
    if (v && !cfg.exclude.some(x => x.toLowerCase() === v.toLowerCase())) {
      cfg.exclude.push(v);
      renderExcludes();
      scheduleSave();
    }
    input.value = '';
  });
}

function renderStatus(): void {
  const s = state.status;
  const bar = $('index-progress') as HTMLProgressElement;
  bar.hidden = !s.indexing;
  // Tanpa perkiraan persen, <progress> tanpa value tampil sebagai bilah berjalan.
  if (s.indexing && s.progress?.pct != null) bar.value = s.progress.pct; else bar.removeAttribute('value');
  $('index-status').textContent = s.indexing
    ? progressText(s.progress, 60)
    : `${s.files.toLocaleString('id-ID')} file dan folder · ${s.apps.toLocaleString('id-ID')} aplikasi terindeks`;
  const r = state.ratesUpdated;
  $('rates-info').textContent = r
    ? `Tujuan konversi bila tidak disebut. Kurs terakhir: ${new Date(r).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}.`
    : 'Tujuan konversi bila tidak disebut. Kurs belum pernah diunduh.';
  $('clip-count').textContent = `${state.counts.clips} entri tersimpan${cfg.features.clipboardPersist ? ' (juga di disk)' : ' (hanya di memori)'}`;
  $('note-count').textContent = `${state.counts.notes} catatan`;
}

// ------------------------------------------------------------ pintasan web

const RESERVED = new Set(['f', 'a', 'g', 'c', 'w', 'kill', 'note', 'catatan', 'timer']);

function shortcutProblem(sc: { key: string; name: string; url: string }, idx: number): string | null {
  if (!/^[a-z0-9]{1,12}$/i.test(sc.key)) return 'Kata: 1–12 huruf/angka tanpa spasi';
  if (RESERVED.has(sc.key.toLowerCase())) return `"${sc.key}" sudah dipakai Kilat`;
  if (cfg.webShortcuts.some((o, j) => j !== idx && o.key.toLowerCase() === sc.key.toLowerCase())) return `Kata "${sc.key}" dipakai dua kali`;
  if (!sc.name.trim()) return 'Nama wajib diisi';
  if (!/^https:\/\/\S+$/i.test(sc.url)) return 'URL harus diawali https://';
  if (!sc.url.includes('{q}')) return 'URL harus memuat {q}';
  return null;
}

function validateShortcuts(): void {
  let first: string | null = null;
  document.querySelectorAll<HTMLElement>('.sc').forEach((row, i) => {
    const sc = cfg.webShortcuts[i]!;
    const p = shortcutProblem(sc, i);
    row.querySelectorAll('input').forEach(inp => inp.classList.toggle('bad', !!p));
    if (p && !first) first = `Baris ${i + 1}: ${p}. Baris ini tidak disimpan sampai diperbaiki.`;
  });
  const msg = $('sc-msg');
  msg.textContent = first ?? '';
  msg.className = 'msg err';
}

function renderShortcuts(): void {
  $('shortcuts').replaceChildren(...cfg.webShortcuts.map((sc, i) => {
    const mk = (field: 'key' | 'name' | 'url', ph: string) => {
      const inp = el('input', { type: 'text', value: sc[field], placeholder: ph });
      inp.setAttribute('aria-label', `${ph} baris ${i + 1}`);
      inp.addEventListener('input', () => { sc[field] = inp.value.trim(); validateShortcuts(); scheduleSave(); });
      return inp;
    };
    const rm = el('button', { type: 'button', className: 'icon', textContent: '✕', title: 'Hapus pintasan' });
    rm.addEventListener('click', () => { cfg.webShortcuts.splice(i, 1); renderShortcuts(); scheduleSave(); });
    return el('div', { className: 'sc' }, mk('key', 'kata'), mk('name', 'Nama'), mk('url', 'https://…{q}'), rm);
  }));
  validateShortcuts();
}

function bindShortcuts(): void {
  $('sc-add').addEventListener('click', () => {
    cfg.webShortcuts.push({ key: '', name: '', url: 'https://' });
    renderShortcuts();
    document.querySelector<HTMLInputElement>('.sc:last-child input')?.focus();
  });
  $('sc-reset').addEventListener('click', () => {
    cfg.webShortcuts = state.defaults.webShortcuts.map(s => ({ ...s }));
    renderShortcuts();
    scheduleSave();
  });
}

// ------------------------------------------------------------ data

function bindData(): void {
  // Tombol berbahaya: klik pertama "mempersenjatai", klik kedua dalam 3 detik menjalankan.
  for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-confirm]')) {
    const label = btn.textContent!;
    let timer: number | undefined;
    btn.addEventListener('click', async () => {
      if (!btn.classList.contains('armed')) {
        btn.classList.add('armed');
        btn.textContent = 'Klik lagi untuk yakin';
        timer = window.setTimeout(() => { btn.classList.remove('armed'); btn.textContent = label; }, 3000);
        return;
      }
      window.clearTimeout(timer);
      btn.classList.remove('armed');
      btn.textContent = label;
      const res = await api.action(btn.dataset.confirm as 'clear-clipboard');
      if (res && typeof res === 'object') state.counts = res as SettingsState['counts'];
      renderStatus();
      flash('Dihapus ✓');
    });
  }
  $('open-data').addEventListener('click', () => void api.action('open-data'));
  // Copot: konfirmasi ada di dialog Windows (dengan centang "hapus data"), bukan klik ganda.
  $('uninstall').addEventListener('click', () => void api.action('uninstall'));
  $('open-config').addEventListener('click', () => void api.action('open-config'));
  $('refresh-rates').addEventListener('click', async () => {
    const btn = $<HTMLButtonElement>('refresh-rates');
    btn.disabled = true;
    btn.textContent = 'Mengunduh…';
    const updated = await api.action('refresh-rates') as number | null;
    btn.disabled = false;
    btn.textContent = 'Perbarui kurs';
    if (updated && updated !== state.ratesUpdated) { state.ratesUpdated = updated; flash('Kurs diperbarui ✓'); }
    else flash('Gagal mengunduh kurs (offline?)', true);
    renderStatus();
  });
}

// ------------------------------------------------------------ navigasi

function bindNav(): void {
  const links = [...document.querySelectorAll<HTMLAnchorElement>('#nav a')];
  const main = $('main');
  const sections = links.map(a => document.querySelector<HTMLElement>(a.getAttribute('href')!)!);
  const update = () => {
    const top = main.scrollTop + 80;
    let idx = 0;
    sections.forEach((s, i) => { if (s.offsetTop <= top) idx = i; });
    if (main.scrollTop + main.clientHeight >= main.scrollHeight - 4) idx = sections.length - 1;
    links.forEach((a, i) => a.classList.toggle('on', i === idx));
  };
  main.addEventListener('scroll', update, { passive: true });
  links.forEach((a, i) => a.addEventListener('click', e => {
    e.preventDefault();
    main.scrollTo({ top: sections[i]!.offsetTop - 8 });
  }));
  update();
}

// ------------------------------------------------------------ mulai

async function start(): Promise<void> {
  state = await api.get();
  cfg = structuredClone(state.config);
  $('version').textContent = `versi ${state.version}`;
  $('data-dir').textContent = state.dataDir;
  bindInputs();
  bindHotkey();
  bindWindow();
  bindGlass();
  bindMotion();
  bindOrder();
  bindEngine();
  bindFolders();
  bindShortcuts();
  bindData();
  bindNav();
  renderHotkey();
  renderRoots();
  renderExcludes();
  renderShortcuts();
  renderStatus();
  api.onStatus(s => { state.status = s; renderStatus(); });
}

void start();
