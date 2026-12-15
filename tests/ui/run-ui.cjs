// Uji UI peluncur dan Pengaturan di Chromium dengan API preload tiruan: node tests/ui/run-ui.cjs [folderScreenshot]
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const outDir = process.argv[2] || path.join(__dirname, '..', '..', 'screenshots');
fs.mkdirSync(outDir, { recursive: true });
const dist = path.join(__dirname, '..', '..', 'dist');
const launcherUrl = 'file://' + path.join(dist, 'renderer', 'index.html');
const settingsUrl = 'file://' + path.join(dist, 'settings', 'settings.html');

function mockLauncher() {
  const DATA = [
    { id: 'app:1', category: 'app', title: 'Google Chrome', subtitle: 'Aplikasi', verb: 'buka' },
    { id: 'win:1', category: 'window', title: 'YouTube - Google Chrome', subtitle: 'Chrome', verb: 'pindah' },
    { id: 'app:2', category: 'app', title: 'Visual Studio Code', subtitle: 'Aplikasi', verb: 'buka' },
    { id: 'file:1', category: 'file', title: 'Chrome Notes.md', subtitle: 'C:\\Users\\nama\\Documents\\Catatan\\Chrome Notes.md', canReveal: true, canCopy: true, verb: 'buka' },
    { id: 'file:2', category: 'file', title: 'Laporan Keuangan 2024.xlsx', subtitle: 'C:\\Users\\nama\\Documents\\Kantor\\Keuangan\\2024\\Laporan Keuangan 2024.xlsx', canReveal: true, canCopy: true, verb: 'buka' },
    { id: 'cmd:restart', category: 'command', title: 'Mulai ulang', subtitle: 'Restart komputer', confirm: true, verb: 'jalankan' },
    { id: 'web:1', category: 'web', title: 'Cari di web: chrome', subtitle: 'Mesin pencari', verb: 'buka' },
  ];
  const CLIPS = [
    { id: 'clip:1', category: 'clip', title: 'kode promo HEMAT50', subtitle: '18 karakter · 2 menit lalu', canCopy: true, canDelete: true, verb: 'tempel' },
    { id: 'clip:2', category: 'clip', title: 'Jl. Merdeka No. 17, Jakarta Pusat', subtitle: '33 karakter · 1 jam lalu', canCopy: true, canDelete: true, verb: 'tempel' },
    { id: 'clip:3', category: 'clip', title: 'https://github.com/nama/kilat', subtitle: '29 karakter · kemarin', canCopy: true, canDelete: true, verb: 'tempel' },
  ];
  const EMOJI = [
    ['🔥', 'Api', 'fire, panas, hot, keren'], ['🎉', 'Selamat', 'pesta, party, popper, tada'], ['👍', 'Jempol', 'setuju, bagus, like'],
    ['😂', 'Tertawa', 'nangis, joy, laugh, lol'], ['🙏', 'Terima', 'kasih, tolong, doa, please'],
  ].map(([g, t, s], i) => ({ id: `emoji:${i}`, category: 'emoji', title: t, subtitle: s, glyph: g, canCopy: true, verb: 'tempel' }));
  const norm = r => ({ confirm: false, canReveal: false, canCopy: false, canDelete: false, hasIcon: false, ...r });
  let clips = CLIPS.slice();
  window.__calls = [];
  // Hitung requestAnimationFrame untuk memastikan loop animasi berhenti saat diam.
  window.__raf = 0;
  const raf = window.requestAnimationFrame.bind(window);
  // Hanya rAF dari bundel Kilat yang dihitung (waitForFunction Playwright juga memakai rAF).
  window.requestAnimationFrame = f => { if (/renderer\.js/.test(new Error().stack)) window.__raf++; return raf(f); };
  const cb = {};
  window.kilat = {
    async search(query, filter, seq) {
      window.__calls.push(['search', query, filter]);
      const q = query.trim().toLowerCase();
      let res;
      if (q === 'c' || q.startsWith('c ') || filter === 'clip') res = clips;
      else if (q.startsWith(':')) res = EMOJI;
      else if (q.startsWith('kill')) res = [{ id: 'proc:chrome', category: 'process', title: 'Tutup paksa Chrome', subtitle: 'chrome.exe · 14 proses · 1,2 GB', confirm: true, confirmText: 'Tekan Enter lagi untuk menutup paksa (data yang belum disimpan bisa hilang)', verb: 'tutup paksa' }];
      else if (q.startsWith('timer')) res = [{ id: 'timer:new', category: 'timer', title: 'Mulai timer 10 menit — teh', subtitle: 'Enter untuk memulai · berbunyi pukul 14.32', verb: 'mulai' }];
      else if (q.startsWith('100 usd')) res = [{ id: 'calc:fx', category: 'calc', title: 'Rp 1.623.450', subtitle: 'US$ 100 → IDR · 1 USD = Rp 16.234,5 · kurs 2 jam lalu', canCopy: true, verb: 'salin' }];
      else if (!q) res = DATA.slice(0, 2);
      else if (q === 'banyak') res = Array.from({ length: 9 }, (_, i) => ({ id: `file:b${i}`, category: 'file', title: `Berkas ${i + 1}.txt`, subtitle: `C:\\Data\\Berkas ${i + 1}.txt`, verb: 'buka' }));
      else if (q === '12*8') res = [{ id: 'calc:1', category: 'calc', title: '96', subtitle: '12*8 · Enter untuk menyalin', canCopy: true, verb: 'salin' }];
      else if (q.startsWith('>')) res = DATA.filter(d => d.category === 'command');
      else res = DATA.filter(d => d.title.toLowerCase().includes(q) || d.category === 'web');
      if (filter !== 'all' && filter !== 'clip') res = res.filter(d => d.category === filter);
      return { seq, results: res.map(norm) };
    },
    async activate(id, mode, confirmed) {
      window.__calls.push(['activate', id, mode, confirmed]);
      if (mode === 'delete') { clips = clips.filter(c => c.id !== id); return { ok: true, keepOpen: true }; }
      return { ok: true };
    },
    async icon() { return null; },
    hide() { window.__calls.push(['hide']); },
    hidden() { window.__calls.push(['hidden']); },
    mouse(over) { window.__calls.push(['mouse', over]); },
    openSettings() { window.__calls.push(['openSettings']); },
    onShow(f) { cb.show = f; window.__show = (o = { animations: true }) => cb.show(o); },
    onAnimateOut(f) { window.__animateOut = f; },
    onHidden(f) { window.__hidden = f; },
    onRefresh(f) { window.__refresh = f; },
    onStatus(f) { f({ indexing: false, files: 128421, apps: 94 }); },
  };
}

function mockSettings() {
  const shortcuts = [
    { key: 'yt', name: 'YouTube', url: 'https://www.youtube.com/results?search_query={q}' },
    { key: 'maps', name: 'Google Maps', url: 'https://www.google.com/maps/search/{q}' },
    { key: 'wiki', name: 'Wikipedia', url: 'https://id.wikipedia.org/w/index.php?search={q}' },
  ];
  const config = {
    hotkey: 'Alt+Space', fallbackHotkey: 'Control+Space', searchEngine: 'https://www.google.com/search?q={q}',
    roots: [{ path: 'C:\\Users\\nama\\Desktop', depth: 8 }, { path: 'C:\\Users\\nama\\Documents', depth: 8 }, { path: 'C:\\Users\\nama\\Downloads', depth: 8 }],
    exclude: ['node_modules', '.git', 'AppData', '$Recycle.Bin'], skipHidden: true, maxIndexEntries: 1000000, launchAtLogin: true,
    theme: 'system', animations: true, pasteOnEnter: true, baseCurrency: 'IDR',
    features: { clipboard: true, clipboardPersist: false, windows: true, shortcuts: true, currency: true, emoji: true, kill: true, notes: true, timers: true },
    webShortcuts: shortcuts,
  };
  window.__saves = [];
  window.__ops = [];
  window.kilatSettings = {
    async get() {
      return { config: structuredClone(config), defaults: structuredClone(config), activeHotkey: 'Alt+Space',
        status: { indexing: false, files: 128421, apps: 94 }, counts: { clips: 37, notes: 5, timers: 0 },
        ratesUpdated: Date.now() - 7200000, dataDir: 'C:\\Users\\nama\\AppData\\Roaming\\Kilat', version: '0.2.0', platform: 'win32' };
    },
    async save(c) { window.__saves.push(structuredClone(c)); return { config: c, activeHotkey: c.hotkey }; },
    async probeHotkey(a) { window.__ops.push(['probe', a]); return a === 'Control+Alt+Delete' ? 'taken' : 'ok'; },
    async suspendHotkey(on) { window.__ops.push(['suspend', on]); },
    async pickFolder() { return 'D:\\Kuliah'; },
    async action(op) { window.__ops.push(['action', op]); return op.startsWith('clear') ? { clips: 0, notes: 5, timers: 0 } : true; },
    onStatus() {},
  };
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function launcher(browser, scheme) {
  const ctx = await browser.newContext({ viewport: { width: 680, height: 640 }, deviceScaleFactor: 2, colorScheme: scheme });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript(mockLauncher);
  await page.goto(launcherUrl);
  const calls = () => page.evaluate(() => window.__calls);
  const last = async type => (await calls()).filter(c => c[0] === type).pop();
  const titles = () => page.$$eval('.row .title', els => els.map(e => e.textContent));
  const selected = () => page.$eval('.row.sel .title', e => e.textContent);
  const reset = () => page.evaluate(() => { window.__calls = []; });
  const settle = () => sleep(320);
  const shot = async name => {
    await settle();
    const h = await page.$eval('#card', e => e.getBoundingClientRect().bottom + 22);
    await page.screenshot({ path: path.join(outDir, name), clip: { x: 0, y: 0, width: 680, height: Math.min(640, h) } });
  };
  const hlY = () => page.$eval('#hl', e => new DOMMatrix(getComputedStyle(e).transform).m42);

  // --- Animasi membuka: kartu mulai transparan & sedikit mengecil, lalu muncul penuh.
  await page.waitForSelector('.row');
  const start = await page.evaluate(() => {
    window.__show();
    const s = getComputedStyle(document.getElementById('card'));
    return { opacity: s.opacity, transform: s.transform };
  });
  assert.equal(start.opacity, '0', 'kartu mulai transparan');
  assert.notEqual(start.transform, 'none', 'kartu mulai sedikit mengecil');
  await sleep(60);
  const mid = Number(await page.$eval('#card', e => getComputedStyle(e).opacity));
  assert.ok(mid > 0 && mid < 1, `opacity di tengah animasi (${mid})`);
  await settle();
  assert.equal(await page.$eval('#card', e => getComputedStyle(e).opacity), '1');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'q');
  assert.deepEqual(await titles(), ['Google Chrome', 'YouTube - Google Chrome']);

  // --- Tinggi daftar beranimasi saat jumlah hasil berubah.
  const h2 = await page.$eval('#res', e => e.getBoundingClientRect().height);
  await page.keyboard.type('chrome');
  await page.waitForFunction(() => document.querySelectorAll('.row').length === 4);
  await sleep(40);
  const hMid = await page.$eval('#res', e => e.getBoundingClientRect().height);
  await settle();
  const h4 = await page.$eval('#res', e => e.getBoundingClientRect().height);
  assert.ok(h4 - h2 >= 95, `tinggi bertambah 2 baris (${h2} → ${h4})`);
  assert.ok(hMid > h2 && hMid < h4, `tinggi berubah bertahap (${hMid})`);

  // --- Sorotan pilihan bergeser halus.
  assert.equal(await hlY(), 0);
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction(() => { const y = new DOMMatrix(getComputedStyle(document.getElementById('hl')).transform).m42; return y > 0 && y < 48; }, null, { timeout: 2000 });
  await settle();
  assert.equal(await hlY(), 48);
  assert.equal(await selected(), 'YouTube - Google Chrome');
  assert.match(await page.textContent('#keys'), /pindah/, 'baris bantuan mengikuti item terpilih');
  await page.keyboard.press('Control+J');
  await page.keyboard.press('Control+J');
  assert.equal(await selected(), 'Cari di web: chrome');
  await page.keyboard.press('ArrowDown');
  assert.equal(await selected(), 'Google Chrome', 'pilihan berputar ke atas');
  await settle();
  assert.equal(await hlY(), 0);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await shot(`kilat-hasil-${scheme}.png`);

  // --- Enter / Ctrl+Enter / Ctrl+C / Alt+angka.
  await reset();
  await page.keyboard.press('Enter');
  assert.deepEqual(await last('activate'), ['activate', 'file:1', 'open', false]);
  await page.keyboard.press('Control+Enter');
  assert.deepEqual(await last('activate'), ['activate', 'file:1', 'reveal', false]);
  await page.keyboard.press('Control+C');
  assert.deepEqual(await last('activate'), ['activate', 'file:1', 'copy', false]);
  await page.keyboard.press('Alt+4');
  assert.deepEqual(await last('activate'), ['activate', 'web:1', 'open', false]);

  // --- Tab mengganti filter (satu chip yang berubah label).
  await page.keyboard.press('Tab');
  await page.waitForFunction(() => document.getElementById('filter-label').textContent === 'Aplikasi');
  assert.ok(await page.$eval('#filter', e => e.classList.contains('on')));
  assert.deepEqual(await last('search'), ['search', 'chrome', 'app']);
  await page.keyboard.press('Shift+Tab');
  await page.waitForFunction(() => document.getElementById('filter-label').textContent === 'Semua');

  // --- Konfirmasi dua kali dengan teks khusus.
  await page.fill('#q', 'kill chrome');
  await page.waitForFunction(() => document.querySelector('.row.sel .title')?.textContent === 'Tutup paksa Chrome');
  await reset();
  await page.keyboard.press('Enter');
  assert.equal(await last('activate'), undefined, 'Enter pertama tidak menutup paksa');
  assert.match(await page.$eval('.row.sel .sub', e => e.textContent), /menutup paksa/);
  if (scheme === 'dark') await shot('kilat-konfirmasi.png');
  await page.keyboard.press('Enter');
  assert.deepEqual(await last('activate'), ['activate', 'proc:chrome', 'open', true]);

  // --- Riwayat clipboard: Ctrl+Delete menghapus entri, Kilat tetap terbuka.
  await page.fill('#q', 'c ');
  await page.waitForFunction(() => document.querySelectorAll('.row.clip').length === 3);
  assert.match(await page.textContent('#keys'), /tempel/);
  assert.match(await page.textContent('#keys'), /hapus/);
  if (scheme === 'dark') await shot('kilat-clipboard.png');
  await reset();
  await page.keyboard.press('Control+Delete');
  await page.waitForFunction(() => document.querySelectorAll('.row.clip').length === 2);
  assert.deepEqual(await last('activate'), ['activate', 'clip:1', 'delete', false]);
  assert.equal(await last('hide'), undefined);

  // --- Emoji, kurs, timer.
  await page.fill('#q', ':api');
  await page.waitForFunction(() => document.querySelector('.row.emoji .ico')?.textContent === '🔥');
  if (scheme === 'dark') await shot('kilat-emoji.png');
  await page.fill('#q', '100 usd ke idr');
  await page.waitForFunction(() => document.querySelector('.row.calc .title')?.textContent === 'Rp 1.623.450');
  if (scheme === 'dark') await shot('kilat-kurs.png');
  await page.fill('#q', 'timer 10m teh');
  await page.waitForFunction(() => document.querySelector('.row.timer'));
  if (scheme === 'light') await shot('kilat-timer.png');

  // --- Ctrl+, membuka pengaturan.
  await reset();
  await page.keyboard.press('Control+Comma');
  assert.deepEqual(await last('openSettings'), ['openSettings']);

  // --- Area transparan: kursor di luar kartu → klik diteruskan (mouse=false); di atas kartu → true.
  await reset();
  await page.mouse.move(340, 620);
  await page.mouse.move(340, 30);
  const mouseCalls = (await calls()).filter(c => c[0] === 'mouse').map(c => c[1]);
  assert.deepEqual(mouseCalls, [false, true]);

  // --- Animasi menutup lalu reset saat tersembunyi.
  await reset();
  await page.keyboard.press('Escape');
  assert.deepEqual(await last('hide'), ['hide']);
  await page.evaluate(() => window.__animateOut());
  await sleep(40);
  const closingOpacity = Number(await page.$eval('#card', e => getComputedStyle(e).opacity));
  assert.ok(closingOpacity < 1, `kartu memudar (${closingOpacity})`);
  await page.waitForFunction(() => window.__calls.some(c => c[0] === 'hidden'));
  await page.evaluate(() => window.__hidden());
  assert.equal(await page.inputValue('#q'), '');
  assert.equal(await page.$$eval('.row', r => r.length), 0);
  assert.equal(await page.$eval('#card', e => getComputedStyle(e).opacity), '0', 'tetap transparan selagi tersembunyi');

  // --- Tanpa animasi (pengaturan dimatikan): langsung tampil.
  await page.evaluate(() => window.__show({ animations: false }));
  assert.equal(await page.$eval('#card', e => getComputedStyle(e).opacity), '1');
  await page.evaluate(() => window.__animateOut());
  assert.ok((await calls()).filter(c => c[0] === 'hidden').length >= 2, 'tanpa animasi langsung selesai');
  await page.evaluate(() => { window.__hidden(); window.__show(); });
  await settle();

  // ===================== Animasi spring =====================
  const rafCount = () => page.evaluate(() => window.__raf);
  const cardOpacity = async () => Number(await page.$eval('#card', e => getComputedStyle(e).opacity));
  const rowEl = title => page.evaluateHandle(t => [...document.querySelectorAll('.row')].find(r => r.querySelector('.title').textContent === t), title);

  // --- Rekonsiliasi: baris dengan id sama DIPAKAI ULANG; hanya baris baru yang masuk dengan animasi.
  await page.fill('#q', 'chro');
  await page.waitForFunction(() => document.querySelectorAll('.row').length === 4);
  await settle();
  await page.evaluate(() => { window.__keep = [...document.querySelectorAll('.row')].find(r => r.querySelector('.title').textContent === 'Google Chrome'); window.__keep.__tag = 1; });
  for (const q of ['chrom', 'chrome', 'google']) {
    await page.fill('#q', q);
    await sleep(40);
    const same = await page.evaluate(() => {
      const r = [...document.querySelectorAll('.row')].find(x => x.querySelector('.title').textContent === 'Google Chrome');
      return r === window.__keep && r.__tag === 1 && r.style.opacity === '' && r.style.transform === '';
    });
    assert.ok(same, `baris "Google Chrome" dipakai ulang tanpa animasi ulang (${q})`);
  }
  await page.fill('#q', 'visual');
  await page.waitForFunction(() => [...document.querySelectorAll('.row .title')].some(e => e.textContent === 'Visual Studio Code'));
  const enter = await (await rowEl('Visual Studio Code')).evaluate(e => Number(e.style.opacity || 1));
  assert.ok(enter < 1, `baris baru beranimasi masuk (opacity ${enter})`);
  const webKept = await (await rowEl('Cari di web: chrome')).evaluate(e => e.style.opacity);
  assert.equal(webKept, '', 'baris lama (web) tidak beranimasi ulang');
  await settle();
  assert.deepEqual(await (await rowEl('Visual Studio Code')).evaluate(e => [e.style.opacity, e.style.transform, e.style.willChange]), ['', '', '']);

  // --- Loop rAF berhenti saat semua spring diam.
  let r0 = await rafCount();
  await sleep(250);
  assert.equal(await rafCount(), r0, 'tidak ada rAF saat diam');

  // --- Panah ditahan: sorotan tidak tertinggal lebih dari 1 baris.
  await page.fill('#q', 'banyak');
  await page.waitForFunction(() => document.querySelectorAll('.row').length === 9);
  await settle();
  for (let i = 1; i <= 8; i++) {
    await page.keyboard.press('ArrowDown');
    await sleep(33);
    const y = await hlY();
    assert.ok(Math.abs(y - i * 48) <= 48, `langkah ${i}: sorotan ${y} vs target ${i * 48}`);
  }
  await settle();
  assert.equal(await hlY(), 8 * 48);
  await page.keyboard.press('ArrowDown'); // berputar ke atas: lompat, tanpa animasi
  assert.equal(await hlY(), 0, 'wrap-around melompat seketika');
  await page.keyboard.press('PageDown');
  await settle();
  assert.equal(await hlY(), 4 * 48, 'PageDown');

  // --- Gulir ikut spring (jendela pendek: 5 baris terlihat).
  await page.setViewportSize({ width: 680, height: 400 });
  await page.fill('#q', '');
  await page.fill('#q', 'banyak');
  await page.waitForFunction(() => document.querySelectorAll('.row').length === 9);
  await settle();
  assert.equal(await page.$eval('#scroller', e => e.clientHeight), 240);
  for (let i = 0; i < 6; i++) { await page.keyboard.press('ArrowDown'); await sleep(33); }
  const midScroll = await page.$eval('#scroller', e => e.scrollTop);
  assert.ok(midScroll > 0, `daftar ikut tergulir (${midScroll})`);
  await settle();
  assert.equal(await page.$eval('#scroller', e => Math.round(e.scrollTop)), 7 * 48 - 240);
  assert.equal(await page.$eval('#scroller', e => getComputedStyle(e).scrollBehavior), 'auto');
  await page.setViewportSize({ width: 680, height: 640 });
  await page.fill('#q', 'chrome');
  await page.waitForFunction(() => document.querySelectorAll('.row').length === 4);
  await settle();

  // --- Chip filter: lebar mengikuti label baru dengan spring, lalu kembali ke lebar alami (width '').
  const wSemua = await page.$eval('#filter', e => e.getBoundingClientRect().width);
  await page.keyboard.press('Tab');
  await page.waitForFunction(w => { const e = document.getElementById('filter'); return e.style.width !== '' && Math.abs(e.getBoundingClientRect().width - w) > 1; }, wSemua, { timeout: 2000 });
  const wMid = await page.$eval('#filter', e => [e.style.width, e.getBoundingClientRect().width]);
  await settle();
  await sleep(250);
  const wApl = await page.$eval('#filter', e => e.getBoundingClientRect().width);
  assert.notEqual(wMid[0], '', 'lebar chip sedang dianimasikan');
  assert.ok(wMid[1] > Math.min(wSemua, wApl) && wMid[1] < Math.max(wSemua, wApl), `lebar di tengah (${wSemua} → ${wMid[1]} → ${wApl})`);
  assert.equal(await page.$eval('#filter', e => e.style.width), '');
  await page.keyboard.press('Shift+Tab');
  await page.waitForFunction(() => document.getElementById('filter-label').textContent === 'Semua');

  // --- Peringatan konfirmasi: baris (dan sorotan) bergetar sekali, lalu diam di 0.
  await page.fill('#q', 'kill chrome');
  await page.waitForFunction(() => document.querySelector('.row.sel .title')?.textContent === 'Tutup paksa Chrome');
  await settle();
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => Math.abs(new DOMMatrix(getComputedStyle(document.querySelector('.row.sel')).transform).m41) > 0.5, null, { timeout: 2000 });
  // Ukur keduanya dalam satu evaluate sinkron, supaya tidak ada frame yang lewat di antaranya.
  const [shakeX, hlX] = await page.evaluate(() => ['.row.sel', '#hl'].map(sel => new DOMMatrix(getComputedStyle(document.querySelector(sel)).transform).m41));
  assert.ok(Math.abs(shakeX) > 0.5 && shakeX === hlX, `baris & sorotan bergetar bersama (${shakeX}, ${hlX})`);
  await sleep(450);
  assert.equal(await page.$eval('.row.sel', e => e.style.transform), '', 'getaran selesai ≤ ~0,5 s');
  assert.match(await page.$eval('.row.sel .sub', e => e.textContent), /menutup paksa/);
  await page.keyboard.press('ArrowUp');

  // --- Dibuka lagi saat sedang menutup: lanjut dari posisi sekarang, tidak ada "hidden".
  await reset();
  await page.evaluate(() => window.__animateOut());
  await sleep(50);
  const [before, after] = await page.evaluate(() => {
    const op = () => Number(getComputedStyle(document.getElementById('card')).opacity);
    const b = op();
    window.__show();
    return [b, op()];
  });
  assert.ok(before > 0 && before < 1 && after === before, `tidak di-reset ke 0 (${before} → ${after})`);
  await sleep(250);
  assert.equal((await calls()).filter(c => c[0] === 'hidden').length, 0, 'penutupan dibatalkan');
  assert.equal(await cardOpacity(), 1);
  assert.equal(await page.$eval('#card', e => e.style.transform), '', 'kartu kembali ke keadaan statis');

  // --- Spam buka/tutup: keadaan akhir konsisten.
  for (let i = 0; i < 8; i++) {
    await page.evaluate(() => window.__animateOut());
    await sleep(Math.floor(Math.random() * 60));
    await page.evaluate(() => window.__show());
    await sleep(Math.floor(Math.random() * 60));
  }
  await sleep(700);
  assert.equal(await cardOpacity(), 1);
  assert.equal(await page.$eval('#card', e => e.style.transform), '');
  r0 = await rafCount();
  await sleep(200);
  assert.equal(await rafCount(), r0, 'tidak ada rAF setelah spam buka/tutup');

  // --- Tersembunyi: tidak ada rAF sama sekali.
  await reset();
  await page.evaluate(() => window.__animateOut());
  await page.waitForFunction(() => window.__calls.some(c => c[0] === 'hidden'));
  await page.evaluate(() => window.__hidden());
  r0 = await rafCount();
  await sleep(250);
  assert.equal(await rafCount(), r0, 'tidak ada rAF selagi tersembunyi');

  // --- Animasi dimatikan di pengaturan: semuanya instan, tanpa rAF.
  await page.evaluate(() => window.__show({ animations: false }));
  r0 = await rafCount();
  await page.keyboard.type('chrome');
  await page.waitForFunction(() => document.querySelectorAll('.row').length === 4);
  await page.keyboard.press('ArrowDown');
  assert.equal(await hlY(), 48, 'sorotan langsung di tempat');
  await page.keyboard.press('Tab');
  assert.equal(await page.$eval('#filter', e => e.style.width), '');
  await page.keyboard.press('Shift+Tab');
  await sleep(150);
  assert.equal(await rafCount(), r0, 'tanpa animasi: tidak ada rAF');
  assert.ok(await page.evaluate(() => document.body.classList.contains('no-anim')));
  await page.evaluate(() => { window.__animateOut(); window.__hidden(); window.__show(); });
  await settle();

  // --- Teks dari hasil tidak pernah ditafsirkan sebagai HTML.
  await page.evaluate(() => {
    window.kilat.search = async (q, f, seq) => ({ seq, results: [{ id: 'x', category: 'file', title: '<img src=x onerror="window.__xss=1">', subtitle: '<b>y</b>', glyph: '<i>', confirm: false, canReveal: false, canCopy: false, canDelete: false, hasIcon: false }] });
  });
  await page.fill('#q', 'xss');
  await page.waitForFunction(() => document.querySelector('.row .title')?.textContent.startsWith('<img'));
  assert.equal(await page.evaluate(() => window.__xss), undefined);
  assert.equal(await page.$$eval('.row img, .row b, .row i', els => els.length), 0);

  assert.deepEqual(errors, [], 'tidak ada error di konsol');
  await ctx.close();
}

async function settings(browser, scheme) {
  const ctx = await browser.newContext({ viewport: { width: 880, height: 660 }, deviceScaleFactor: 2, colorScheme: scheme });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript(mockSettings);
  await page.goto(settingsUrl);
  await page.waitForSelector('.root');
  const saves = () => page.evaluate(() => window.__saves);
  const lastSave = async () => (await saves()).pop();
  const ops = () => page.evaluate(() => window.__ops);
  const waitSave = async n => page.waitForFunction(k => window.__saves.length >= k, n);

  assert.equal(await page.$$eval('.root', r => r.length), 3);
  assert.equal(await page.$eval('[data-key="launchAtLogin"]', e => e.checked), true);
  assert.equal(await page.$eval('input[name=theme][value=system]', e => e.checked), true);
  assert.match(await page.textContent('#hk'), /Alt\s*\+\s*Spasi/);
  await page.screenshot({ path: path.join(outDir, `pengaturan-umum-${scheme}.png`) });

  // Sakelar & tema tersimpan otomatis.
  await page.click('[data-key="animations"]');
  await waitSave(1);
  assert.equal((await lastSave()).animations, false);
  await page.click('input[name=theme][value=dark]');
  await waitSave(2);
  assert.equal((await lastSave()).theme, 'dark');

  // Rekam hotkey: hotkey lama ditangguhkan selama merekam.
  await page.click('#hk');
  await page.waitForFunction(() => document.getElementById('hk').classList.contains('rec'));
  await page.keyboard.press('Control+Shift+K');
  await waitSave(3);
  assert.equal((await lastSave()).hotkey, 'Control+Shift+K');
  const o = await ops();
  assert.deepEqual(o.filter(x => x[0] === 'suspend').map(x => x[1]), [true, false]);
  assert.deepEqual(o.find(x => x[0] === 'probe'), ['probe', 'Control+Shift+K']);
  // Hotkey yang dipakai aplikasi lain ditolak dengan pesan.
  await page.selectOption('#hk-preset', { label: 'Alt+K' });
  await waitSave(4);
  assert.equal((await lastSave()).hotkey, 'Alt+K');

  // Folder: tambah lewat dialog, hapus dengan ✕, ubah kedalaman.
  await page.click('#add-root');
  await page.waitForFunction(() => document.querySelectorAll('.root').length === 4);
  await waitSave(5);
  assert.deepEqual((await lastSave()).roots.at(-1), { path: 'D:\\Kuliah', depth: 8 });
  await page.click('.root:first-child button');
  await page.waitForFunction(() => document.querySelectorAll('.root').length === 3);
  await waitSave(6);
  assert.equal((await lastSave()).roots[0].path, 'C:\\Users\\nama\\Documents');

  // Pengecualian.
  await page.fill('#exclude-input', 'Steam');
  await page.press('#exclude-input', 'Enter');
  await waitSave(7);
  assert.ok((await lastSave()).exclude.includes('Steam'));

  // Fitur turunan nonaktif saat fitur induk mati.
  await page.click('[data-key="features.clipboard"]');
  await waitSave(8);
  assert.equal((await lastSave()).features.clipboard, false);
  assert.ok(await page.$eval('[data-needs="features.clipboard"]', e => e.classList.contains('off')));
  await page.click('[data-key="features.clipboard"]');
  await waitSave(9);

  // Pintasan web: kata yang bentrok ditandai.
  await page.click('#sc-add');
  const lastRow = '.sc:last-child input';
  await page.locator(lastRow).nth(0).fill('kill');
  assert.match(await page.textContent('#sc-msg'), /sudah dipakai Kilat/);
  await page.locator(lastRow).nth(0).fill('npm');
  await page.locator(lastRow).nth(1).fill('npm');
  await page.locator(lastRow).nth(2).fill('https://www.npmjs.com/search?q={q}');
  assert.equal(await page.textContent('#sc-msg'), '');
  await page.waitForFunction(() => window.__saves.at(-1).webShortcuts.some(s => s.key === 'npm' && s.url.includes('{q}')));

  // Tombol berbahaya butuh dua klik.
  await page.click('[data-confirm="clear-clipboard"]');
  assert.equal((await ops()).some(x => x[1] === 'clear-clipboard'), false);
  await page.click('[data-confirm="clear-clipboard"]');
  await page.waitForFunction(() => window.__ops.some(x => x[1] === 'clear-clipboard'));

  // Navigasi samping mengikuti posisi gulir.
  await page.click('#nav a[href="#fitur"]');
  await page.waitForFunction(() => document.querySelector('#nav a.on')?.getAttribute('href') === '#fitur');
  await sleep(500);
  await page.screenshot({ path: path.join(outDir, `pengaturan-fitur-${scheme}.png`) });
  await page.click('#nav a[href="#pintasan"]');
  await sleep(500);
  if (scheme === 'dark') await page.screenshot({ path: path.join(outDir, 'pengaturan-pintasan.png') });

  assert.deepEqual(errors, [], 'tidak ada error di konsol pengaturan');
  await ctx.close();
}

/** Windows "Animation effects" mati (prefers-reduced-motion): semua instan, tanpa rAF. */
async function reducedMotion(browser) {
  const ctx = await browser.newContext({ viewport: { width: 680, height: 640 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.addInitScript(mockLauncher);
  await page.goto(launcherUrl);
  await page.waitForSelector('.row');
  await page.evaluate(() => window.__show());
  assert.equal(await page.$eval('#card', e => getComputedStyle(e).opacity), '1');
  await page.keyboard.type('chrome');
  await page.waitForFunction(() => document.querySelectorAll('.row').length === 4);
  await page.keyboard.press('ArrowDown');
  assert.equal(await page.$eval('#hl', e => new DOMMatrix(getComputedStyle(e).transform).m42), 48);
  await page.keyboard.press('Tab');
  assert.equal(await page.$eval('#filter', e => e.style.width), '');
  await page.keyboard.press('Shift+Tab');
  await page.fill('#q', 'kill chrome');
  await page.waitForFunction(() => document.querySelector('.row.sel .title')?.textContent === 'Tutup paksa Chrome');
  await page.keyboard.press('Enter');
  assert.equal(await page.$eval('.row.sel', e => e.style.transform), '');
  await page.evaluate(() => window.__animateOut());
  assert.ok(await page.evaluate(() => window.__calls.some(c => c[0] === 'hidden')), 'menutup seketika');
  assert.equal(await page.evaluate(() => window.__raf), 0, 'tidak ada rAF sama sekali');
  assert.ok(await page.evaluate(() => document.body.classList.contains('no-anim')));
  assert.deepEqual(errors, []);
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch();
  await reducedMotion(browser);
  for (const scheme of ['dark', 'light']) {
    await launcher(browser, scheme);
    await settings(browser, scheme);
  }
  await browser.close();
  console.log(`UI OK (peluncur + pengaturan, gelap & terang); screenshot di ${outDir}`);
})().catch(e => { console.error(e); process.exit(1); });
