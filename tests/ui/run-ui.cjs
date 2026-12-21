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
    // Aplikasi berawalan sama ("ka…") untuk uji frame saat mengetik di kategori Aplikasi.
    { id: 'app:k1', category: 'app', title: 'Kalkulator', subtitle: 'Aplikasi', verb: 'buka' },
    { id: 'app:k2', category: 'app', title: 'Kalender', subtitle: 'Aplikasi', verb: 'buka' },
    { id: 'app:k3', category: 'app', title: 'Kamera', subtitle: 'Aplikasi', verb: 'buka' },
    { id: 'app:k4', category: 'app', title: 'Kanvas Sketsa', subtitle: 'Aplikasi', verb: 'buka' },
    { id: 'app:k5', category: 'app', title: 'Kalkulus Grafik', subtitle: 'Aplikasi', verb: 'buka' },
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
  const norm = r => ({ confirm: false, canReveal: false, canCopy: false, canDelete: false, hasIcon: false, canInspect: r.category === 'app' || r.category === 'file', ...r });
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
      // Seperti search.ts: Semua + kosong → tidak ada hasil; kategori + kosong → isi kategori.
      else if (!q) res = filter === 'all' ? [] : DATA;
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
    async inspect(id) {
      window.__calls.push(['inspect', id]);
      if (id === 'file:1') return { kind: 'file', title: 'Chrome Notes.md', path: 'C:\\Users\\nama\\Documents\\Catatan\\Chrome Notes.md', size: 2048, mtime: Date.now(), ctime: Date.now(), trash: 'ok', canProps: true };
      if (id === 'file:2') return { kind: 'file', title: 'Laporan Keuangan 2024.xlsx', path: '\\\\nas\\x.xlsx', size: 1887437, trash: 'no-recycle', canProps: true };
      if (id === 'app:1') return { kind: 'app', title: 'Google Chrome', path: 'C:\\x.lnk', target: 'C:\\Chrome\\chrome.exe', version: '131.0', company: 'Google LLC', uninstall: { via: 'uninstaller', name: 'Google Chrome' }, canProps: true };
      return null;
    },
    async inspectOp(id, op) { window.__calls.push(['inspectOp', id, op]); return { ok: true, keepOpen: op === 'trash' || op === 'undo' }; },
    hide() { window.__calls.push(['hide']); },
    hidden() { window.__calls.push(['hidden']); },
    mouse(over) { window.__calls.push(['mouse', over]); },
    openSettings() { window.__calls.push(['openSettings']); },
    gesture(kind, phase) { window.__calls.push(['gesture', kind, phase]); },
    resetWindow(what) { window.__calls.push(['resetWindow', what]); },
    onLayout(f) { window.__layout = f; },
    onMoved(f) { window.__moved = f; },
    onShow(f) { cb.show = f; window.__show = (o = {}) => cb.show({ animations: true, style: 'klasik', order: ['app', 'file', 'window', 'clip', 'command'], glass: { transparency: 60 }, motion: { liquid: 0 }, snapshot: null, ...o }); },
    onAnimateOut(f) { window.__animateOut = f; },
    onHidden(f) { window.__hidden = f; },
    onRefresh(f) { window.__refresh = f; },
    onStatus(f) { window.__status = f; f({ indexing: false, files: 128421, apps: 94 }); },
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
    theme: 'system', animations: true, style: 'klasik', categoryOrder: ['app', 'file', 'window', 'clip', 'command'], glass: { transparency: 60, effect: true, intensity: 60 },
    motion: { speed: 100, liquid: 0, appear: 'embun', catStagger: true, morph: 'luncur', rows: 'luncur', squish: false, stretch: true, tip: true, tipDelay: 650, close: 'kecil' },
    pasteOnEnter: true, baseCurrency: 'IDR',
    features: { clipboard: true, clipboardPersist: false, windows: true, shortcuts: true, currency: true, emoji: true, kill: true, notes: true, timers: true, shelf: true },
    window: { cardWidth: 680, rows: 9, x: null, y: null, anchor: 'default' },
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

// Geometri jendela 0.3: kartu 680 px dengan margin transparan 40 px kiri/kanan, 24 px atas (lihat PAD di main.ts).
const VW = 760, VH = 660, PAD_X = 40, PAD_TOP = 24, ROW = 50, LISTPAD = 6;
const rowY = i => LISTPAD + i * ROW;

async function launcher(browser, scheme) {
  const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: 2, colorScheme: scheme });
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
    const h = await page.$eval('#res', e => e.getBoundingClientRect().bottom + 30);
    await page.screenshot({ path: path.join(outDir, name), clip: { x: 0, y: 0, width: VW, height: Math.min(VH, Math.max(110, h)) } });
  };
  const hlY = () => page.$eval('#hl', e => new DOMMatrix(getComputedStyle(e).transform).m42);

  // --- Animasi membuka: kartu mulai transparan & sedikit mengecil, lalu muncul penuh.
  await page.waitForSelector('#q');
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
  // --- Tampilan awal kosong: hanya kapsul + tombol kategori, tanpa hasil, panel setinggi 0.
  assert.deepEqual(await titles(), []);
  assert.deepEqual(await page.$eval('#res', e => [e.style.height, getComputedStyle(e).opacity]), ['0px', '0'], 'panel hasil tersembunyi');
  assert.equal(await page.$$eval('.cat', b => b.length), 5, 'lima tombol kategori');
  assert.deepEqual(await page.$$eval('.cat', b => b.map(x => x.dataset.cat)), ['app', 'file', 'window', 'clip', 'command']);
  await shot(`kilat-kosong-${scheme}.png`);

  // --- Tinggi daftar beranimasi saat jumlah hasil berubah.
  const h2 = await page.$eval('#res', e => e.getBoundingClientRect().height);
  await page.keyboard.type('chrome');
  await page.waitForFunction(() => document.querySelectorAll('.row').length === 4);
  await sleep(40);
  const hMid = await page.$eval('#res', e => e.getBoundingClientRect().height);
  await settle();
  const h4 = await page.$eval('#res', e => e.getBoundingClientRect().height);
  assert.ok(h4 - h2 >= 4 * ROW, `panel turun untuk 4 baris (${h2} → ${h4})`);
  assert.ok(hMid > h2 && hMid < h4, `tinggi berubah bertahap (${hMid})`);

  // --- Sorotan pilihan bergeser halus.
  assert.equal(await hlY(), rowY(0));
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction(([a, b]) => { const y = new DOMMatrix(getComputedStyle(document.getElementById('hl')).transform).m42; return y > a && y < b; }, [rowY(0), rowY(1)], { timeout: 2000 });
  await settle();
  assert.equal(await hlY(), rowY(1));
  assert.equal(await selected(), 'YouTube - Google Chrome');
  assert.match(await page.textContent('#keys'), /pindah/, 'baris bantuan mengikuti item terpilih');
  await page.keyboard.press('Control+J');
  await page.keyboard.press('Control+J');
  assert.equal(await selected(), 'Cari di web: chrome');
  await page.keyboard.press('ArrowDown');
  assert.equal(await selected(), 'Google Chrome', 'pilihan berputar ke atas');
  await settle();
  assert.equal(await hlY(), rowY(0));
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

  // --- Ketukan Tab memutar kategori (Semua → Aplikasi → File …), Shift+Tab mundur.
  const chipLbl = () => page.$eval('#chip-lbl', e => e.textContent);
  const chipOn = () => page.$eval('#chip', e => Number(getComputedStyle(e).opacity) > 0.5);
  await page.keyboard.press('Tab');
  await page.waitForFunction(() => document.getElementById('chip-lbl').textContent === 'Aplikasi');
  assert.deepEqual(await last('search'), ['search', 'chrome', 'app']);
  await page.keyboard.press('Tab');
  await page.waitForFunction(() => document.getElementById('chip-lbl').textContent === 'File');
  assert.deepEqual(await last('search'), ['search', 'chrome', 'file']);
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Shift+Tab');
  await page.waitForFunction(() => window.__calls.filter(c => c[0] === 'search').pop()[2] === 'all');
  await settle(); await sleep(400);
  assert.equal(await chipOn(), false, 'kembali ke Semua: chip hilang');
  assert.equal(await page.inputValue('#q'), 'chrome', 'teks tetap');

  // --- Tab ditahan + angka: langsung ke kategori; angka tidak masuk ke kotak pencarian.
  await page.keyboard.down('Tab'); await page.keyboard.press('Digit3'); await page.keyboard.up('Tab');
  assert.deepEqual(await last('search'), ['search', 'chrome', 'window']);
  assert.equal(await page.inputValue('#q'), 'chrome', 'angka tidak diketik');
  await page.waitForFunction(() => document.getElementById('chip-lbl').textContent === 'Jendela');
  await settle(); await sleep(500);
  assert.equal(await page.$eval('#bar', e => Math.round(e.getBoundingClientRect().width)), 680, 'kapsul memanjang penuh');
  assert.equal(await page.$$eval('.cat', b => b.filter(x => Number(getComputedStyle(x).opacity) > 0.05).length), 0, 'tombol kategori tersembunyi');
  if (scheme === 'dark') await shot('kilat-kategori-jendela.png');
  // Tab+0 kembali ke Semua.
  await page.keyboard.down('Tab'); await page.keyboard.press('Digit0'); await page.keyboard.up('Tab');
  assert.deepEqual(await last('search'), ['search', 'chrome', 'all']);
  await settle(); await sleep(500);
  assert.equal(await page.$eval('#bar', e => Math.round(e.getBoundingClientRect().width)), 378, 'kapsul kembali pendek');
  // Kategori + kotak kosong langsung menampilkan isinya (tanpa mengetik).
  await page.fill('#q', '');
  await page.keyboard.down('Tab'); await page.keyboard.press('Digit1'); await page.keyboard.up('Tab');
  assert.deepEqual(await last('search'), ['search', '', 'app']);
  await page.waitForFunction(() => document.querySelectorAll('.row').length > 0);
  assert.equal(await page.inputValue('#q'), '');
  if (scheme === 'light') await shot('kilat-kategori-aplikasi.png');
  // Backspace pada kotak kosong: kembali ke Semua (seperti Spotlight); hasil hilang lagi.
  await page.keyboard.press('Backspace');
  assert.deepEqual(await last('search'), ['search', '', 'all']);
  await page.waitForFunction(() => document.querySelectorAll('.row').length === 0);
  // Mengetik angka biasa tetap masuk.
  await page.keyboard.type('12*8');
  assert.equal(await page.inputValue('#q'), '12*8');
  await page.fill('#q', 'chrome');
  await page.waitForFunction(() => document.querySelectorAll('.row').length === 4);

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
  await page.mouse.move(PAD_X + 300, VH - 10);
  await page.mouse.move(PAD_X + 100, PAD_TOP + 28);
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
    assert.ok(Math.abs(y - rowY(i)) <= ROW, `langkah ${i}: sorotan ${y} vs target ${rowY(i)}`);
  }
  await settle();
  assert.equal(await hlY(), rowY(8));
  await page.keyboard.press('ArrowDown'); // berputar ke atas: lompat, tanpa animasi
  assert.equal(await hlY(), rowY(0), 'wrap-around melompat seketika');
  await page.keyboard.press('PageDown');
  await settle();
  assert.equal(await hlY(), rowY(4), 'PageDown');

  // --- Gulir ikut spring (jendela pendek: 5 baris terlihat).
  await page.setViewportSize({ width: VW, height: 400 });
  await page.fill('#q', '');
  await page.fill('#q', 'banyak');
  await page.waitForFunction(() => document.querySelectorAll('.row').length === 9);
  await settle();
  const visH = await page.$eval('#scroller', e => e.clientHeight);
  assert.ok(visH < 9 * ROW, `jendela pendek: daftar bisa digulir (${visH})`);
  for (let i = 0; i < 6; i++) { await page.keyboard.press('ArrowDown'); await sleep(33); }
  const midScroll = await page.$eval('#scroller', e => e.scrollTop);
  assert.ok(midScroll > 0, `daftar ikut tergulir (${midScroll})`);
  await settle(); await sleep(200);
  const vis = await page.$eval('#scroller', e => { const r = e.querySelector('.row.sel').getBoundingClientRect(), b = e.getBoundingClientRect(); return r.top >= b.top - 0.5 && r.bottom <= b.bottom + 0.5; });
  assert.ok(vis, 'baris terpilih terlihat penuh setelah gulir');
  assert.equal(await page.$eval('#scroller', e => getComputedStyle(e).scrollBehavior), 'auto');
  await page.setViewportSize({ width: VW, height: VH });
  await page.fill('#q', 'chrome');
  await page.waitForFunction(() => document.querySelectorAll('.row').length === 4);
  await settle();

  // --- Morph kategori: lebar kapsul berubah bertahap dengan spring, lalu kembali saat ke Semua.
  const barW = () => page.$eval('#bar', e => e.getBoundingClientRect().width);
  const w0 = await barW();
  await page.keyboard.press('Tab');
  await sleep(70);
  const wMid = await barW();
  await settle(); await sleep(600);
  const w1 = await barW();
  assert.ok(wMid > w0 && wMid < w1, `lebar kapsul di tengah morph (${w0} → ${wMid} → ${w1})`);
  assert.equal(Math.round(w1), 680);
  await page.keyboard.press('Shift+Tab');
  await settle(); await sleep(600);
  assert.equal(Math.round(await barW()), 378);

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
  assert.equal(await hlY(), rowY(1), 'sorotan langsung di tempat');
  await page.keyboard.press('Tab');
  assert.equal(Math.round(await barW()), 680, 'morph langsung selesai');
  await page.keyboard.press('Shift+Tab');
  assert.equal(Math.round(await barW()), 378);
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
  // Satu-satunya elemen yang boleh ada: sorotan teks cocok milik Kilat sendiri (<b class="m">, isinya teks biasa).
  assert.equal(await page.$$eval('.row img, .row b:not(.m), .row i, .row .m *', els => els.length), 0);
  assert.deepEqual(await page.$$eval('.row b.m', els => els.map(e => e.textContent)), ['xss']);
  assert.equal(await page.$eval('.row .title', e => e.textContent), '<img src=x onerror="window.__xss=1">');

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
  // Ukuran & posisi: tidak dikirim sebelum diubah; slider & letak tersimpan; "Seretan saya" mati sebelum pernah menyeret.
  {
    const n0 = (await saves()).length;
    assert.equal(await page.$eval('input[name=win-anchor][value=custom]', e => e.disabled), true);
    await page.$eval('#win-width', e => { e.value = '880'; e.dispatchEvent(new Event('input')); });
    await page.check('input[name=win-anchor][value=top]', { force: true });
    await waitSave(n0 + 1);
    await page.waitForFunction(() => window.__saves.at(-1)?.window?.anchor === 'top');
    const w = (await lastSave()).window;
    assert.equal(w.cardWidth, 880);
    assert.equal(await page.$eval('#win-width-v', e => e.textContent), '880 px');
    await page.click('#win-reset');
    await page.waitForFunction(() => window.__saves.at(-1)?.window?.cardWidth === 680 && window.__saves.at(-1)?.window?.anchor === 'default');
    await page.locator('#win-tune').screenshot({ path: path.join(outDir, `pengaturan-ukuran-${scheme}.png`) });
    // Simpanan berikutnya (tanpa mengubah ukuran) tidak membawa window lagi.
    await page.evaluate(() => { window.__saves.length = 0; });
  }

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

  // Tampilan: hanya transparansi kaca; "Kekenyalan" pindah ke Animasi.
  assert.equal(await page.$$eval('#glass-liquid', e => e.length), 0, 'slider kekenyalan lama sudah tidak ada');
  assert.equal(await page.$eval('#glass-transparency', e => e.value), '60');
  // 0.4: efek kaca (nyala/mati) + intensitas.
  assert.equal(await page.$eval('#glass-intensity', e => e.value), '60');
  assert.equal(await page.$eval('#glass-effect', e => e.checked), true);
  await page.$eval('#glass-intensity', e => { e.value = '25'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForFunction(() => window.__saves.at(-1)?.glass.intensity === 25);
  await page.$eval('#glass-effect', e => e.click());
  await page.waitForFunction(() => window.__saves.at(-1)?.glass.effect === false);
  assert.ok(await page.$eval('#glass-intensity', e => e.disabled), 'intensitas nonaktif saat efek mati');
  await page.$eval('#glass-effect', e => e.click());
  await page.waitForFunction(() => window.__saves.at(-1)?.glass.effect === true);

  // Animasi: slider & pilihan tersimpan ke config.motion; "Kembalikan bawaan" memulihkan semuanya.
  const DEF_MOTION = { speed: 100, liquid: 0, appear: 'embun', catStagger: true, morph: 'luncur', rows: 'luncur', squish: false, stretch: true, tip: true, tipDelay: 650, close: 'kecil' };
  const rangeOut = key => page.$eval(`[data-out="${key}"]`, e => e.textContent);
  const setRange = (key, v) => page.$eval(`[data-range="${key}"]`, (e, x) => { e.value = String(x); e.dispatchEvent(new Event('input', { bubbles: true })); }, v);
  await page.click('#nav a[href="#animasi"]');
  assert.equal(await page.$eval('[data-range="motion.speed"]', e => e.value), '100');
  assert.equal(await rangeOut('motion.speed'), '100%');
  assert.equal(await rangeOut('motion.liquid'), '0%');
  assert.equal(await rangeOut('motion.tipDelay'), '650 ms');
  assert.equal(await page.$eval('[data-key="motion.appear"]', e => e.value), 'embun');
  assert.equal(await page.$eval('[data-key="motion.catStagger"]', e => e.checked), true);
  assert.equal(await page.$eval('[data-key="motion.squish"]', e => e.checked), false);
  await setRange('motion.speed', 150);
  assert.equal(await rangeOut('motion.speed'), '150%');
  await page.selectOption('[data-key="motion.appear"]', 'geser');
  await page.waitForFunction(() => { const c = window.__saves.at(-1); return c && c.motion.speed === 150 && c.motion.appear === 'geser'; }, null, { timeout: 3000 });
  assert.deepEqual((await lastSave()).motion, { ...DEF_MOTION, speed: 150, appear: 'geser' });
  // Nilai di luar rentang dibatasi oleh min/max slider.
  await setRange('motion.tipDelay', 5000);
  await page.waitForFunction(() => window.__saves.at(-1)?.motion.tipDelay === 1500, null, { timeout: 3000 });
  assert.equal(await rangeOut('motion.tipDelay'), '1500 ms');
  await setRange('motion.liquid', 40);
  await page.selectOption('[data-key="motion.close"]', 'pudar');
  await page.click('[data-key="motion.tip"]');
  await page.waitForFunction(() => { const c = window.__saves.at(-1); return c && c.motion.liquid === 40 && c.motion.close === 'pudar' && c.motion.tip === false; }, null, { timeout: 3000 });
  assert.ok(await page.$eval('[data-needs="motion.tip"]', e => e.classList.contains('off')), 'jeda keterangan nonaktif saat keterangan mati');
  assert.equal((await lastSave()).glass.transparency, 60, 'kaca tidak tersentuh');
  if (scheme === 'dark') await page.screenshot({ path: path.join(outDir, 'pengaturan-animasi.png') });
  await page.click('#motion-reset');
  await page.waitForFunction(d => JSON.stringify(window.__saves.at(-1).motion) === JSON.stringify(d), DEF_MOTION, { timeout: 3000 });
  assert.deepEqual((await lastSave()).motion, DEF_MOTION);
  assert.equal((await lastSave()).animations, true, 'reset juga menyalakan animasi lagi');
  assert.equal(await page.$eval('[data-key="animations"]', e => e.checked), true);
  assert.equal(await page.$eval('[data-range="motion.speed"]', e => e.value), '100');
  assert.equal(await rangeOut('motion.speed'), '100%');
  assert.equal(await page.$eval('[data-key="motion.appear"]', e => e.value), 'embun');
  assert.equal(await page.$eval('[data-key="motion.tip"]', e => e.checked), true);
  assert.ok(!(await page.$eval('[data-needs="motion.tip"]', e => e.classList.contains('off'))));
  // "Coba": simpan seketika lalu buka Kilat.
  await setRange('motion.speed', 70);
  const nSaves = (await saves()).length;
  await page.click('#motion-try');
  await page.waitForFunction(() => window.__ops.some(x => x[0] === 'action' && x[1] === 'try-launcher'));
  assert.ok((await saves()).length > nSaves, 'Coba menyimpan dulu');
  assert.equal((await lastSave()).motion.speed, 70);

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

/** Urutan kategori dari pengaturan, dan tepi bayangan untuk setiap gaya. */
async function layoutAndEdges(browser) {
  const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript(mockLauncher);
  await page.goto(launcherUrl);
  await page.waitForSelector('#q');

  // --- Urutan dari config: tombol mengikuti urutan, Tab+1 = kategori pertama di urutan itu.
  await page.evaluate(() => window.__show({ order: ['clip', 'app', 'file', 'window', 'command'] }));
  await sleep(300);
  assert.deepEqual(await page.$$eval('.cat', b => b.map(x => x.dataset.cat)), ['clip', 'app', 'file', 'window', 'command']);
  await page.keyboard.down('Tab'); await page.keyboard.press('Digit1'); await page.keyboard.up('Tab');
  assert.equal((await page.evaluate(() => window.__calls.filter(c => c[0] === 'search').pop()))[2], 'clip');
  await page.keyboard.press('Tab');
  assert.equal((await page.evaluate(() => window.__calls.filter(c => c[0] === 'search').pop()))[2], 'app', 'Tab memutar sesuai urutan');
  // Opsi rusak tidak membuat renderer gagal: kembali ke urutan bawaan.
  await page.evaluate(() => { window.__animateOut(); window.__hidden(); window.__show({ order: ['app', 'app'], style: 'tidak-ada' }); });
  await sleep(300);
  assert.deepEqual(await page.$$eval('.cat', b => b.map(x => x.dataset.cat)), ['app', 'file', 'window', 'clip', 'command']);
  assert.equal(await page.evaluate(() => document.body.dataset.style), 'klasik');

  // --- Tepi jendela harus benar-benar transparan di semua gaya: bayangan memudar di dalam margin,
  //     jadi tidak ada "kotak hitam" yang terpotong tepi jendela.
  for (const scheme of ['dark', 'light']) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const style of ['klasik', 'glass', 'aurora', 'terminal', 'sketsa']) {
      await page.evaluate(st => { window.__animateOut(); window.__hidden(); window.__show({ style: st }); }, style);
      await page.keyboard.type('chrome');
      await page.waitForFunction(() => document.querySelectorAll('.row').length === 4);
      await sleep(900);
      const png = await page.screenshot({ omitBackground: true });
      const edge = await page.evaluate(async b64 => {
        const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
        const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
        const g = c.getContext('2d'); g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, c.width, c.height).data;
        let max = 0;
        const at = (x, y) => d[(y * c.width + x) * 4 + 3];
        for (let y = 0; y < c.height; y++) max = Math.max(max, at(0, y), at(1, y), at(c.width - 1, y), at(c.width - 2, y));
        for (let x = 0; x < c.width; x++) max = Math.max(max, at(x, 0), at(x, c.height - 1));
        return max;
      }, png.toString('base64'));
      assert.ok(edge <= 2, `${style}/${scheme}: tepi jendela transparan (alfa maks ${edge})`);
      await page.fill('#q', '');
    }
  }
  assert.deepEqual(errors, [], 'tidak ada error di konsol (semua gaya)');
  await ctx.close();
}

const frameFails = [];

/** Liquid Glass + Pengaturan → Animasi: keterangan tombol (#tip) dan uji per-frame saat mengetik. */
/** Kaca adaptif: latar putih → kaca terang & teks gelap walau tema gelap; latar hitam → sebaliknya. */
async function adaptiveGlass(browser) {
  for (const [scheme, fill, want] of [['dark', '#ffffff', 'light'], ['light', '#101014', 'dark'], ['dark', '#101014', 'dark']]) {
    const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: 1, colorScheme: scheme });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.addInitScript(mockLauncher);
    await page.goto(launcherUrl);
    await page.waitForSelector('#q');
    await page.evaluate(([f]) => {
      const c = document.createElement('canvas'); c.width = 480; c.height = 270;
      const x = c.getContext('2d'); x.fillStyle = f; x.fillRect(0, 0, 480, 270);
      window.__show({ style: 'glass', animations: false, snapshot: { url: c.toDataURL('image/png'), width: 1920, height: 1080, origin: { x: 600, y: 200 } } });
    }, [fill]);
    await page.waitForFunction(() => document.body.classList.contains('snap'));
    const tone = await page.evaluate(() => document.body.dataset.tone || null);
    assert.equal(tone, want, `kaca adaptif: tema ${scheme}, latar ${fill}`);
    const fg = await page.$eval('#q', e => getComputedStyle(e).color);
    const lum = fg.match(/\d+/g).slice(0, 3).map(Number).reduce((a, b) => a + b, 0) / 3;
    assert.ok(want === 'light' ? lum < 100 : lum > 160, `warna teks ${fg} tidak cocok untuk kaca ${want}`);
    if (scheme === 'dark' && want === 'light') {
      await page.keyboard.type('chrome');
      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(outDir, 'kaca-adaptif-latar-putih.png') });
    }
    assert.deepEqual(errors, []);
    await ctx.close();
  }
  console.log('  kaca adaptif: ok');
}

async function glassMotion(browser) {
  const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript(mockLauncher);
  await page.goto(launcherUrl);
  await page.waitForSelector('#q');
  const open = async (motion = {}) => {
    await page.mouse.move(PAD_X + 300, VH - 10); // kursor jauh dari tombol kategori
    await page.evaluate(m => { window.__animateOut(); window.__hidden(); window.__show({ style: 'glass', motion: m }); }, motion);
    await sleep(1000); // kapsul + tombol kategori selesai muncul bertahap
  };
  const tipDisplay = () => page.$eval('#tip', e => getComputedStyle(e).display);

  // --- (a) Keterangan muncul setelah kursor diam selama motion.tipDelay, hilang saat kursor pergi.
  for (const delay of [650, 300]) {
    await open(delay === 650 ? {} : { tipDelay: delay });
    assert.equal(await tipDisplay(), 'none', 'keterangan tersembunyi sebelum hover');
    const t0 = Date.now();
    await page.hover('.cat[data-cat=file]');
    await sleep(Math.max(0, delay - 150 - (Date.now() - t0)));
    assert.equal(await tipDisplay(), 'none', `belum muncul sebelum jeda ${delay} ms`);
    await page.waitForFunction(() => getComputedStyle(document.getElementById('tip')).display === 'flex', null, { timeout: 3000, polling: 10 });
    const dt = Date.now() - t0;
    assert.ok(dt >= delay - 60 && dt <= delay + 450, `keterangan muncul setelah ~${delay} ms (${dt} ms)`);
    const txt = await page.textContent('#tip');
    assert.match(txt, /File/); assert.match(txt, /Tab/); assert.match(txt, /2/);
    await page.mouse.move(PAD_X + 300, VH - 10);
    await page.waitForFunction(() => getComputedStyle(document.getElementById('tip')).display === 'none', null, { timeout: 1000 });
  }
  // Pindah kategori lewat hover lain: keterangan mengikuti tombol baru.
  await page.hover('.cat[data-cat=app]');
  await page.waitForFunction(() => getComputedStyle(document.getElementById('tip')).display === 'flex', null, { timeout: 3000 });
  assert.match(await page.textContent('#tip'), /Aplikasi/);
  await page.mouse.move(PAD_X + 300, VH - 10);
  await page.waitForFunction(() => getComputedStyle(document.getElementById('tip')).display === 'none', null, { timeout: 1000 });
  // motion.tip = false: tidak pernah muncul.
  await open({ tip: false });
  await page.hover('.cat[data-cat=file]');
  const seen = await page.evaluate(() => new Promise(res => {
    let shown = false; const t0 = performance.now();
    const f = () => { if (getComputedStyle(document.getElementById('tip')).display !== 'none') shown = true; if (performance.now() - t0 < 1600) requestAnimationFrame(f); else res(shown); };
    requestAnimationFrame(f);
  }));
  assert.equal(seen, false, 'tip:false → keterangan tidak pernah muncul');
  await page.mouse.move(PAD_X + 300, VH - 10);

  // --- (b) Per frame saat mengetik di kategori Aplikasi: footer menempel di dasar panel,
  //         baris terlihat tidak bertumpuk (termasuk baris yang keluar di #gone), dan dengan
  //         gerak bawaan (Kekenyalan 0) tinggi panel monoton di antara ketikan lambat.
  for (const variant of [{}, { liquid: 100 }, { rows: 'pudar' }, { speed: 200 }]) {
    await open(variant);
    await page.fill('#q', '');
    await page.keyboard.down('Tab'); await page.keyboard.press('Digit1'); await page.keyboard.up('Tab');
    await page.waitForFunction(() => document.querySelectorAll('#list > li').length === 7);
    await sleep(1200);
    await page.evaluate(() => {
      const d = document, S = window.__samples = [];
      window.__mark = n => S.push({ mark: n });
      const loop = () => {
        const res = d.getElementById('res').getBoundingClientRect();
        const foot = d.getElementById('foot').getBoundingClientRect();
        const sc = d.getElementById('scroller').getBoundingClientRect();
        const lis = [...d.querySelectorAll('#list > li, #gone > li')].map(li => {
          const r = li.getBoundingClientRect();
          return { id: li.querySelector('.title')?.textContent, top: r.top, bot: r.bottom, o: +getComputedStyle(li).opacity, gone: li.parentElement.id === 'gone' };
        });
        S.push({ resH: res.height, resBot: res.bottom, footBot: foot.bottom, footTop: foot.top, scTop: sc.top, scBot: sc.bottom, lis });
        if (window.__sampling) requestAnimationFrame(loop);
      };
      window.__sampling = true; requestAnimationFrame(loop);
    });
    const type = async (keys, gap) => {
      for (const k of keys) {
        await page.evaluate(n => window.__mark(n), k);
        await page.keyboard.press(k);
        await sleep(gap);
      }
    };
    const BS = ['Backspace', 'Backspace', 'Backspace'];
    await type(['k', 'a', 'l'], 650);
    await type(BS, 650);
    await type(['k', 'a', 'l'], 45);
    await sleep(600);
    await type(BS, 45);
    await sleep(900);
    const S = await page.evaluate(() => { window.__sampling = false; return window.__samples; });
    assert.equal(await page.$$eval('#list > li', l => l.length), 7, 'kembali ke 7 aplikasi');
    assert.equal(await page.$eval('#chip-lbl', e => e.textContent), 'Aplikasi', 'tetap di kategori Aplikasi');
    const frames = S.filter(x => !x.mark);
    assert.ok(frames.length > 100, `cukup frame tersampel (${frames.length})`);
    const name = JSON.stringify(variant);
    let footBad = 0;
    const overlap = [];
    let seg = '';
    S.forEach((x, n) => { if (x.mark) seg = `${x.mark}@${S.slice(0, n).filter(y => y.mark).length}`; else x.seg = seg; });
    for (const f of frames) {
      if (f.resH > 40 && Math.abs(f.footBot - f.resBot) > 1.5) footBad++;
      const vis = f.lis.filter(l => l.o > 0.15 && l.bot > f.scTop + 2 && l.top < f.scBot - 2);
      for (let i = 0; i < vis.length; i++) for (let j = i + 1; j < vis.length; j++) {
        const a = vis[i], b = vis[j];
        const ov = Math.min(a.bot, b.bot) - Math.max(a.top, b.top);
        if (ov > 10) overlap.push(`${a.id}${a.gone ? '(keluar)' : ''} ${a.o.toFixed(2)} × ${b.id}${b.gone ? '(keluar)' : ''} ${b.o.toFixed(2)} ${ov.toFixed(0)} px setelah ${f.seg}`);
      }
    }
    // Pemeriksaan per frame dikumpulkan (tidak langsung melempar) supaya uji lain tetap berjalan;
    // proses tetap keluar dengan kode 1 di akhir bila ada yang gagal.
    const fail = (msg, list) => { frameFails.push(`${msg}\n      ${[...new Set(list)].slice(0, 8).join('\n      ')}`); };
    if (footBad) fail(`${name}: footer tidak menempel di dasar panel pada ${footBad} frame`, []);
    if (overlap.length) fail(`${name}: baris bertumpuk (> 10 px) pada ${overlap.length} pasangan-frame`, overlap);
    if (!variant.liquid) {
      const marks = S.map((x, i) => (x.mark ? i : -1)).filter(i => i >= 0);
      const bounces = [];
      for (let k = 0; k < 6; k++) {
        const seg = S.slice(marks[k] + 1, marks[k + 1]).filter(x => !x.mark).map(x => x.resH);
        let dir = 0;
        for (let i = 1; i < seg.length; i++) {
          const d = seg[i] - seg[i - 1];
          if (Math.abs(d) < 0.3) continue;
          if (dir && Math.sign(d) !== dir) { bounces.push(`${S[marks[k]].mark}#${k}: ${seg.slice(Math.max(0, i - 3), i + 2).map(h => h.toFixed(1)).join(',')}`); break; }
          dir = Math.sign(d);
        }
      }
      if (bounces.length) fail(`${name}: tinggi panel memantul`, bounces);
    }
    console.log(`  frame mengetik ${name}: ${frames.length} frame, footer ${footBad ? 'GAGAL' : 'ok'}, tumpukan ${overlap.length ? 'GAGAL' : 'ok'}`);
  }
  assert.deepEqual(errors, [], 'tidak ada error di konsol (glass + animasi)');
  await ctx.close();
}

/** Windows "Animation effects" mati (prefers-reduced-motion): semua instan, tanpa rAF. */
async function reducedMotion(browser) {
  const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.addInitScript(mockLauncher);
  await page.goto(launcherUrl);
  await page.waitForSelector('#q');
  await page.evaluate(() => window.__show());
  assert.equal(await page.$eval('#card', e => getComputedStyle(e).opacity), '1');
  await page.keyboard.type('chrome');
  await page.waitForFunction(() => document.querySelectorAll('.row').length === 4);
  await page.keyboard.press('ArrowDown');
  assert.equal(await page.$eval('#hl', e => new DOMMatrix(getComputedStyle(e).transform).m42), rowY(1));
  await page.keyboard.down('Tab'); await page.keyboard.press('Digit2'); await page.keyboard.up('Tab');
  assert.equal(await page.$eval('#bar', e => Math.round(e.getBoundingClientRect().width)), 680);
  await page.keyboard.down('Tab'); await page.keyboard.press('Digit0'); await page.keyboard.up('Tab');
  assert.equal(await page.$eval('#bar', e => Math.round(e.getBoundingClientRect().width)), 378);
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

/** 0.4: seret kapsul/pegangan, ukuran kartu dari proses utama, kaca mengikuti posisi jendela. */
async function windowGestures(browser) {
  const ctx = await browser.newContext({ viewport: { width: 980, height: 430 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.addInitScript(mockLauncher);
  await page.goto(launcherUrl);
  await page.waitForSelector('#q');
  await page.evaluate(() => window.__show({ animations: false, layout: { cardWidth: 900, rows: 5 } }));
  await page.fill('#q', 'banyak');
  await page.waitForFunction(() => document.querySelectorAll('.row').length === 9);
  const w = await page.evaluate(() => ({
    res: Math.round(document.getElementById('res').getBoundingClientRect().width),
    bar: Math.round(document.getElementById('bar').getBoundingClientRect().width),
    list: Math.round(document.getElementById('scroller').getBoundingClientRect().height),
    lastCat: Math.round(document.querySelector('.cat:last-of-type').getBoundingClientRect().right),
  }));
  assert.equal(w.res, 900, 'panel selebar kartu baru');
  assert.equal(w.bar, 900 - (5 * 50 + 4 * 10) - 12, 'kapsul "Semua" ikut melebar');
  assert.equal(w.lastCat, PAD_X + 900, 'tombol kategori terakhir rata kanan kartu');
  assert.equal(w.list, 5 * ROW + 2 * LISTPAD, 'daftar dibatasi 5 baris');
  // Ukuran berubah selagi terbuka (pegangan diseret).
  await page.evaluate(() => window.__layout({ cardWidth: 640, rows: 4 }));
  assert.equal(await page.$eval('#res', e => Math.round(e.getBoundingClientRect().width)), 640);
  assert.equal(await page.$eval('#scroller', e => Math.round(e.getBoundingClientRect().height)), 4 * ROW + 2 * LISTPAD);

  const calls = () => page.evaluate(() => window.__calls.filter(c => c[0] === 'gesture' || c[0] === 'resetWindow'));
  const slot = await page.$('#slot');
  const b = await slot.boundingBox();
  await page.mouse.move(b.x + 10, b.y + 20);
  await page.mouse.down();
  await page.mouse.move(b.x + 60, b.y + 40);
  await page.mouse.up();
  assert.deepEqual(await calls(), [['gesture', 'move', 'start'], ['gesture', 'move', 'end']]);
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'q', 'fokus tetap di kotak pencarian');
  await page.click('#q');
  assert.equal((await calls()).length, 2, 'klik di teks tidak menyeret');
  const g = await (await page.$('#grip')).boundingBox();
  await page.mouse.move(g.x + 9, g.y + 9);
  await page.mouse.down();
  await page.mouse.up();
  assert.deepEqual((await calls()).slice(2), [['gesture', 'resize', 'start'], ['gesture', 'move', 'end']]);
  await page.dblclick('#grip');
  await page.mouse.dblclick(b.x + 10, b.y + 20);
  const resets = (await calls()).filter(c => c[0] === 'resetWindow');
  assert.deepEqual(resets, [['resetWindow', 'size'], ['resetWindow', 'position']]);

  // Kaca: posisi gambar = posisi jendela di layar + posisi permukaan di jendela.
  const px = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
  await page.evaluate(src => { window.__hidden(); window.__show({ style: 'glass', animations: false, snapshot: { url: src, width: 2000, height: 1200, origin: { x: 300, y: 100 } } }); }, px);
  const gx = () => page.$eval('#bar .gbg', e => e.style.getPropertyValue('--gx'));
  // Gambar diburamkan sekali di kanvas (asinkron), lalu dipakai tanpa filter CSS per frame.
  await page.waitForFunction(() => document.body.classList.contains('snap'));
  const fx = await page.evaluate(() => ({
    gbg: getComputedStyle(document.querySelector('#bar .gbg')).filter,
    before: getComputedStyle(document.getElementById('bar'), '::before').filter,
    snap: document.body.style.getPropertyValue('--snap').slice(0, 30),
  }));
  assert.deepEqual([fx.gbg, fx.before], ['none', 'none'], 'kaca ringan: tanpa filter blur per frame');
  assert.match(fx.snap, /^url\("data:image\/jpeg/);
  assert.equal(await gx(), `${300 + PAD_X}px`);
  await page.evaluate(() => window.__moved({ x: 500, y: 100 }));
  assert.equal(await gx(), `${500 + PAD_X}px`, 'kaca mengikuti jendela yang digeser');
  await page.evaluate(() => window.__moved(null));
  assert.ok(!(await page.evaluate(() => document.body.classList.contains('snap'))), 'pindah layar: kaca pekat');
  // Progres indeks ulang: garis di kapsul + teks di footer.
  await page.evaluate(() => window.__status({ indexing: true, files: 1000, apps: 9, progress: { count: 12340, pct: 42, dir: 'C:\\Users\\nama\\Documents', root: 1, roots: 7 } }));
  assert.ok(await page.evaluate(() => document.body.classList.contains('indexing')));
  assert.equal(await page.$eval('#iprog', e => e.getAttribute('aria-valuenow')), '42');
  assert.match(await page.$eval('#status', e => e.textContent), /^Mengindeks 42% · 12\.340 item/);
  await page.evaluate(() => window.__status({ indexing: true, files: 0, apps: 9, progress: { count: 10, pct: null, dir: '', root: 0, roots: 7 } }));
  assert.ok(await page.$eval('#iprog', e => e.classList.contains('unknown')), 'tanpa perkiraan: garis berjalan');
  await page.evaluate(() => window.__status({ indexing: false, files: 1500, apps: 9 }));
  assert.ok(!(await page.evaluate(() => document.body.classList.contains('indexing'))));
  assert.deepEqual(errors, []);
  console.log('  seret & ubah ukuran, progres indeks: ok');
  await ctx.close();
}

/** 0.4: inspeksi cepat (Shift+Enter) untuk Aplikasi & File, dialog konfirmasi, Urungkan. */
async function quickInspect(browser) {
  const ctx = await browser.newContext({ viewport: { width: VW, height: VH } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.addInitScript(mockLauncher);
  await page.goto(launcherUrl);
  await page.waitForSelector('#q');
  await page.evaluate(() => window.__show({ animations: false }));
  await page.keyboard.type('chrome');
  await page.waitForFunction(() => document.querySelectorAll('.row').length === 4);
  const ops = () => page.evaluate(() => window.__calls.filter(c => c[0] === 'inspectOp').map(c => c.slice(1)));
  const sel = () => page.$eval('.row.sel .title', e => e.textContent);
  // Jendela (baris 2) tidak bisa diinspeksi: Shift+Enter tidak berbuat apa-apa.
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Shift+Enter');
  await sleep(50);
  assert.equal(await page.$('#insp'), null, 'kategori lain tidak punya inspeksi');
  // File: menu berisi info + Recycle Bin + Explorer.
  await page.keyboard.press('ArrowDown');
  assert.equal(await sel(), 'Chrome Notes.md');
  assert.match(await page.$eval('#keys', e => e.textContent), /inspeksi/);
  await page.keyboard.press('Shift+Enter');
  await page.waitForSelector('#insp');
  assert.deepEqual(await page.$$eval('#insp .ii', b => b.map(x => x.dataset.op)), ['reveal', 'properties', 'trash', 'explorer-delete']);
  assert.match(await page.$eval('#insp dl', e => e.textContent), /Ukuran2 KB/);
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'q');
  await page.screenshot({ path: path.join(outDir, 'inspeksi-menu.png') });
  // Semua gaya: latar menu harus pekat (kaca bening membuat teks hasil tembus & bertumpuk).
  for (const st of ['glass', 'klasik', 'terminal', 'sketsa']) {
    await page.evaluate(s => { document.body.dataset.style = s; }, st);
    const alpha = await page.$eval('#insp', e => { const c = getComputedStyle(e).backgroundColor; const m = c.match(/rgba?\(([^)]+)\)/); const p = m ? m[1].split(',').map(Number) : []; return p.length === 4 ? p[3] : (p.length === 3 ? 1 : 0); });
    assert.ok(alpha >= 0.9, `menu inspeksi tembus pandang pada gaya ${st} (alpha ${alpha})`);
    if (st === 'glass') await page.screenshot({ path: path.join(outDir, 'inspeksi-menu-kaca.png') });
  }
  await page.evaluate(() => { document.body.dataset.style = 'klasik'; });
  // Delete → dialog; Batal terpilih lebih dulu, Enter = batal.
  await page.keyboard.press('Delete');
  await page.waitForSelector('.kdlg');
  assert.match(await page.$eval('.kdlg h2', e => e.textContent), /Recycle Bin/);
  assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Batal');
  await page.screenshot({ path: path.join(outDir, 'inspeksi-konfirmasi.png') });
  await page.keyboard.press('Enter');
  assert.equal(await page.$('.kdlg'), null);
  assert.deepEqual(await ops(), [], 'Batal tidak menghapus');
  // Pilih tombol merah dengan → lalu Enter.
  await page.keyboard.press('Delete');
  await page.waitForSelector('.kdlg');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('#foot .undo'));
  assert.deepEqual(await ops(), [['file:1', 'trash']]);
  assert.equal(await page.$('#insp'), null);
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'q', 'fokus kembali ke kotak pencarian');
  await page.keyboard.press('Control+z');
  await page.waitForFunction(() => /Dikembalikan/.test(document.getElementById('keys').textContent));
  assert.deepEqual((await ops()).at(-1), ['', 'undo']);
  // Drive tanpa Recycle Bin: item dinonaktifkan, Explorer tetap bisa.
  await page.waitForFunction(() => document.querySelectorAll('.row').length === 4);
  await page.fill('#q', 'laporan');
  await page.waitForFunction(() => document.querySelector('.row.sel .title')?.textContent?.startsWith('Laporan'));
  await page.keyboard.press('ArrowRight'); // kursor di ujung teks → inspeksi
  await page.waitForSelector('#insp');
  assert.ok(await page.$eval('#insp .ii[data-op=trash]', b => b.disabled));
  await page.keyboard.press('Delete');
  await sleep(30);
  assert.equal(await page.$('.kdlg'), null, 'Delete tidak membuka dialog untuk item yang dinonaktifkan');
  await page.click('#insp .ii[data-op=explorer-delete]');
  assert.deepEqual((await ops()).at(-1), ['file:2', 'explorer-delete']);
  // Aplikasi: Copot → dialog uninstaller resmi.
  await page.fill('#q', 'chrome');
  await page.waitForFunction(() => document.querySelector('.row.sel .title')?.textContent === 'Google Chrome');
  await page.keyboard.press('Shift+Enter');
  await page.waitForSelector('#insp');
  assert.deepEqual(await page.$$eval('#insp .ii', b => b.map(x => x.dataset.op)), ['reveal', 'properties', 'uninstall']);
  await page.keyboard.press('Delete');
  await page.waitForSelector('.kdlg');
  assert.match(await page.$eval('.kdlg p', e => e.textContent), /uninstaller resmi “Google Chrome”/);
  await page.keyboard.press('Escape');
  assert.equal(await page.$('.kdlg'), null);
  await page.keyboard.press('Escape');
  assert.equal(await page.$('#insp'), null, 'Esc menutup menu, bukan Kilat');
  assert.ok(!(await page.evaluate(() => window.__calls.some(c => c[0] === 'hide'))));
  assert.deepEqual(errors, []);
  console.log('  inspeksi cepat: ok');
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch();
  await quickInspect(browser);
  await windowGestures(browser);
  await reducedMotion(browser);
  await layoutAndEdges(browser);
  await glassMotion(browser);
  await adaptiveGlass(browser);
  for (const scheme of ['dark', 'light']) {
    await launcher(browser, scheme);
    await settings(browser, scheme);
  }
  await browser.close();
  if (frameFails.length) {
    console.error(`\nUji per-frame Liquid Glass GAGAL (${frameFails.length}):\n  - ${frameFails.join('\n  - ')}`);
    process.exit(1);
  }
  console.log(`UI OK (peluncur + pengaturan, gelap & terang); screenshot di ${outDir}`);
})().catch(e => { console.error(e); process.exit(1); });
