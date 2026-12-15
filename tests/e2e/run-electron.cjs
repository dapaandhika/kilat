// Smoke test aplikasi Electron sungguhan (Linux + xvfb): xvfb-run -a node tests/e2e/run-electron.cjs
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { _electron: electron } = require('playwright');

const root = path.join(__dirname, '..', '..');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'kilat-home-'));
const mk = (rel, body = 'x') => { const p = path.join(home, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, body); return p; };
mk('Documents/Kantor/Laporan Keuangan 2024.xlsx');
mk('Documents/Kuliah/Tugas Akhir Final.docx');
mk('Downloads/foto-liburan.jpg');
mk('Documents/node_modules/abaikan-saya.js');
mk('.rahasia/abaikan-juga.txt');

const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const app = await electron.launch({
    // KILAT_EXE: uji hasil paket (mis. release/linux-unpacked/kilat) alih-alih kode sumber.
    executablePath: process.env.KILAT_EXE || require(path.join(root, 'node_modules', 'electron')),
    args: process.env.KILAT_EXE ? ['--no-sandbox'] : [root, '--no-sandbox'],
    env: { ...process.env, HOME: home, XDG_CONFIG_HOME: path.join(home, '.config') },
  });
  const logs = [];
  app.on('console', m => logs.push(m.text()));
  try {
    const win = await app.firstWindow();
    await win.waitForLoadState('domcontentloaded');
    const errors = [];
    win.on('pageerror', e => errors.push(String(e)));

    // Jendela tersembunyi saat start (hidup di tray).
    assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible()), false);

    // Tunggu pengindeksan awal selesai.
    const userData = await app.evaluate(({ app }) => app.getPath('userData'));
    const cacheFile = path.join(userData, 'index-cache.json');
    for (let i = 0; i < 100 && !fs.existsSync(cacheFile); i++) await sleep(100);
    const cached = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
    assert.ok(cached.some(e => e.name === 'Laporan Keuangan 2024.xlsx'), 'indeks berisi file contoh');
    assert.ok(cached.every(e => !e.path.includes('node_modules') && !e.path.includes('.rahasia')), 'pengecualian dihormati');
    await sleep(300); // beri waktu watcher terpasang

    // Buka seperti instance kedua / hotkey.
    await app.evaluate(({ app }) => app.emit('second-instance'));
    await sleep(300);
    assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible()), true);
    assert.equal(await win.evaluate(() => document.activeElement.id), 'q');

    // Keamanan renderer: tanpa Node.
    assert.equal(await win.evaluate(() => typeof require), 'undefined');
    assert.equal(await win.evaluate(() => typeof process), 'undefined');

    // Cari file dari indeks nyata (fuzzy akronim).
    await win.keyboard.type('lapkeu');
    await win.waitForSelector('.row .title');
    assert.equal(await win.$eval('.row.sel .title', e => e.textContent), 'Laporan Keuangan 2024.xlsx');
    const sub = await win.$eval('.row.sel .sub', e => e.textContent);
    assert.equal(sub, path.join(home, 'Documents/Kantor/Laporan Keuangan 2024.xlsx'));

    // Folder yang dikecualikan dan tersembunyi tidak muncul.
    await win.fill('#q', 'abaikan');
    await sleep(200);
    const t = await win.$$eval('.row.file .title', els => els.map(e => e.textContent));
    assert.ok(t.every(x => !x.includes('abaikan')), 'node_modules/.rahasia tidak diindeks: ' + t);

    // Jendela berukuran tetap; kartu di dalamnya yang beranimasi tingginya.
    await win.fill('#q', 'tugas');
    await win.waitForFunction(() => document.querySelector('.row .title')?.textContent === 'Tugas Akhir Final.docx');
    await sleep(250);
    const bounds = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBounds());
    const cardH = await win.$eval('#card', e => e.getBoundingClientRect().height);
    assert.equal(bounds.width, 760, 'kartu 680 px + margin transparan 40 px kiri/kanan untuk bayangan');
    assert.equal(await win.$eval('#card', e => Math.round(e.getBoundingClientRect().left)), 40);
    assert.ok(cardH > 100 && cardH <= bounds.height, `kartu (${cardH}) muat di jendela (${bounds.height})`);
    assert.equal(await win.$eval('#card', e => getComputedStyle(e).opacity), '1', 'kartu terlihat penuh');

    // Watcher: file baru langsung bisa dicari.
    const baru = mk('Documents/Proposal Skripsi Baru.pdf');
    let found = false;
    for (let i = 0; i < 30 && !found; i++) {
      await sleep(150);
      await win.fill('#q', '');
      await win.fill('#q', 'proposal skripsi');
      await sleep(80);
      found = (await win.$$eval('.row .title', els => els.map(e => e.textContent))).includes('Proposal Skripsi Baru.pdf');
    }
    assert.ok(found, 'file baru terdeteksi watcher');
    void baru;

    // Kalkulator → Enter menyalin ke clipboard dan menyembunyikan jendela.
    await win.fill('#q', '(12+8)*3');
    await win.waitForFunction(() => document.querySelector('.row.calc .title')?.textContent === '60');
    await win.keyboard.press('Enter');
    await sleep(300);
    assert.equal(await app.evaluate(({ clipboard }) => clipboard.readText()), '60');
    assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible()), false);

    // Konversi unit, lalu Ctrl+W tidak boleh menutup/merusak jendela, Esc menyembunyikan.
    await app.evaluate(({ app }) => app.emit('second-instance'));
    await sleep(200);
    assert.equal(await win.inputValue('#q'), '', 'kotak dikosongkan saat dibuka');
    await win.fill('#q', '100 c to f');
    await win.waitForFunction(() => document.querySelector('.row.calc .title')?.textContent === '212 °F');
    await win.keyboard.press('Control+W');
    await sleep(200);
    assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), 1);
    await win.keyboard.press('Escape');
    await sleep(200);
    assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible()), false);

    // Riwayat clipboard: teks yang disalin muncul lewat awalan "c ".
    await app.evaluate(({ clipboard }) => clipboard.writeText('nomor resi JNE 0123456789'));
    await sleep(1000);
    await app.evaluate(({ app }) => app.emit('second-instance'));
    await sleep(250);
    await win.fill('#q', 'c resi');
    await win.waitForFunction(() => [...document.querySelectorAll('.row .title')].some(e => e.textContent.includes('0123456789')), null, { timeout: 3000 });

    // Timer: "timer 1s" memunculkan banner di pojok layar.
    await win.fill('#q', 'timer 1s teh');
    await win.waitForFunction(() => document.querySelector('.row.sel')?.classList.contains('timer'), null, { timeout: 3000 });
    await win.keyboard.press('Enter');
    let banner = null;
    for (let i = 0; i < 40 && !banner; i++) {
      await sleep(100);
      banner = await app.evaluate(({ BrowserWindow }) => {
        const w = BrowserWindow.getAllWindows().find(x => x.webContents.getURL().includes('banner'));
        return w && w.isVisible() ? w.getBounds() : null;
      });
    }
    assert.ok(banner, 'banner timer muncul');

    // Jendela Pengaturan: Ctrl+, membukanya; mengubah tema tersimpan ke config.json.
    await app.evaluate(({ app }) => app.emit('second-instance'));
    await sleep(250);
    await win.keyboard.press('Control+Comma');
    let sw = null;
    for (let i = 0; i < 40 && !sw; i++) {
      await sleep(100);
      sw = app.windows().find(w => w.url().includes('settings'));
    }
    assert.ok(sw, 'jendela pengaturan terbuka');
    await sw.waitForSelector('input[name=theme][value=dark]');
    await sw.click('input[name=theme][value=dark]');
    let saved = null;
    for (let i = 0; i < 30; i++) {
      await sleep(100);
      saved = JSON.parse(fs.readFileSync(path.join(userData, 'config.json'), 'utf8'));
      if (saved.theme === 'dark') break;
    }
    assert.equal(saved.theme, 'dark', 'tema tersimpan');
    assert.equal(await app.evaluate(({ nativeTheme }) => nativeTheme.themeSource), 'dark');
    assert.equal(await sw.evaluate(() => typeof require), 'undefined');

    // Gaya Liquid Glass + urutan kategori dari Pengaturan → dipakai saat Kilat dibuka berikutnya.
    await sw.click('a[href="#tampilan"]');
    await sw.click('.sty:has(input[value=glass])');
    await sw.click('#cat-order li:nth-child(3) button.up'); // Jendela naik ke Tab+2
    for (let i = 0; i < 30; i++) {
      await sleep(100);
      saved = JSON.parse(fs.readFileSync(path.join(userData, 'config.json'), 'utf8'));
      if (saved.style === 'glass' && saved.categoryOrder[1] === 'window') break;
    }
    assert.equal(saved.style, 'glass', 'gaya tersimpan');
    assert.deepEqual(saved.categoryOrder, ['app', 'window', 'file', 'clip', 'command'], 'urutan tersimpan');
    await sw.close();
    await win.keyboard.press('Escape');
    for (let i = 0; i < 20; i++) { await sleep(50); if (!(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(w => w.webContents.getURL().includes('/renderer/index.html')).isVisible()))) break; }
    const t0 = Date.now();
    await app.evaluate(({ app }) => app.emit('second-instance'));
    await win.waitForFunction(() => document.body.dataset.style === 'glass', null, { timeout: 3000 });
    const glassMs = Date.now() - t0;
    assert.deepEqual(await win.$$eval('.cat', b => b.map(x => x.dataset.cat)), ['app', 'window', 'file', 'clip', 'command']);
    // Snapshot kaca: di xvfb desktopCapturer bisa berhasil atau gagal; keduanya harus tetap membuka jendela.
    const snapped = await win.evaluate(() => document.body.classList.contains('snap'));
    console.log(`[e2e] gaya glass dibuka dalam ${glassMs} ms, snapshot layar: ${snapped ? 'ada' : 'tidak ada (fallback tint pekat)'}`);
    assert.ok(glassMs < 2500, `jendela glass tetap terbuka cepat (${glassMs} ms)`);
    await win.keyboard.down('Tab'); await win.keyboard.press('Digit2'); await win.keyboard.up('Tab');
    await win.waitForFunction(() => document.getElementById('chip-lbl').textContent === 'Jendela');
    await win.keyboard.press('Escape');

    // --- Animasi spring: penghitung rAF di halaman peluncur.
    // Setelah ada jendela banner & pengaturan, urutan getAllWindows() tidak lagi pasti: cari peluncur lewat URL-nya.
    const visible = () => app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().find(w => w.webContents.getURL().includes('/renderer/index.html')).isVisible());
    await win.evaluate(() => {
      window.__raf = 0;
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = cb => { window.__raf++; return raf(cb); };
    });
    const rafCount = () => win.evaluate(() => window.__raf);

    // Spam buka/tutup 10× dengan jeda acak 0–150 ms (termasuk membuka lagi saat sedang menutup).
    for (let i = 0; i < 10; i++) {
      if (i % 2 === 0) await app.evaluate(({ app }) => app.emit('second-instance'));
      else await win.keyboard.press('Escape');
      await sleep(Math.floor(Math.random() * 150));
    }
    await sleep(400);
    assert.equal(await visible(), false, 'aksi terakhir (Esc) → tersembunyi');
    const hiddenRaf = await rafCount();
    await sleep(300);
    assert.equal(await rafCount(), hiddenRaf, 'tidak ada rAF selagi tersembunyi');
    await app.evaluate(({ app }) => app.emit('second-instance'));
    await sleep(600);
    assert.equal(await visible(), true);
    assert.ok(['', '1'].includes(await win.$eval('#card', e => e.style.opacity)), 'kartu terbuka penuh');
    assert.equal(await win.$eval('#card', e => e.style.transform), '', 'kartu diam tanpa transform');
    assert.equal(await win.evaluate(() => document.activeElement.id), 'q');
    const idleRaf = await rafCount();
    await sleep(300);
    assert.equal(await rafCount(), idleRaf, 'tidak ada rAF saat semua spring diam');

    // Mengetik cepat lalu menghapus semua: daftar tetap konsisten.
    await win.keyboard.type('laporan keuangan', { delay: 15 });
    await win.waitForFunction(() => document.querySelector('.row .title')?.textContent === 'Laporan Keuangan 2024.xlsx');
    for (let i = 0; i < 'laporan keuangan'.length; i++) await win.keyboard.press('Backspace', { delay: 10 });
    await sleep(500);
    assert.equal(await win.inputValue('#q'), '');
    const rowIds = await win.$$eval('#list .row', els => els.map(e => e.id));
    assert.deepEqual(rowIds, rowIds.map((_, i) => `r${i}`), 'urutan id baris rapi setelah rekonsiliasi');
    assert.ok(await win.$$eval('#list .row', els => els.every(e => e.style.opacity === '' && e.style.transform === '')), 'baris diam tanpa gaya inline');

    // Tiga banner timer berturut-turut (banner "teh" sebelumnya bisa masih tampil; maksimal 3).
    for (const label of ['a', 'b', 'c']) {
      // Enter sebelumnya menutup peluncur (beranimasi); tunggu benar-benar tersembunyi lalu buka lagi.
      for (let i = 0; i < 20 && await visible(); i++) await sleep(50);
      await app.evaluate(({ app }) => app.emit('second-instance'));
      await sleep(150);
      await win.fill('#q', `timer 1s ${label}`);
      await win.waitForFunction(() => document.querySelector('.row.sel')?.classList.contains('timer'), null, { timeout: 3000 });
      await win.keyboard.press('Enter');
      await sleep(100);
    }
    let bp = null;
    for (let i = 0; i < 40 && !bp; i++) { await sleep(100); bp = app.windows().find(w => w.url().includes('banner')); }
    assert.ok(bp, 'halaman banner ada');
    await bp.waitForFunction(() => [...document.querySelectorAll('#stack .msg .title')].filter(e => /^Waktunya: [abc]$/.test(e.textContent)).length === 3, null, { timeout: 5000 })
      .catch(async () => { throw new Error('3 banner tidak muncul: ' + JSON.stringify(await bp.$$eval('#stack .msg', els => els.map(e => e.textContent)))); });
    await sleep(400); // banner lama yang terdorong keluar (maks. 3) selesai beranimasi
    assert.equal(await bp.$$eval('#stack .msg', els => els.length), 3, 'maksimal 3 banner');
    // Tutup semua dengan klik; jendela banner lalu disembunyikan.
    for (let i = 0; i < 3; i++) {
      await bp.click('#stack .msg:not([style*="absolute"])');
      await sleep(80);
    }
    let bannerHidden = false;
    for (let i = 0; i < 30 && !bannerHidden; i++) {
      await sleep(100);
      bannerHidden = await app.evaluate(({ BrowserWindow }) => !BrowserWindow.getAllWindows().find(x => x.webContents.getURL().includes('banner'))?.isVisible());
    }
    assert.ok(bannerHidden, 'jendela banner tersembunyi setelah semua ditutup');
    assert.equal(await bp.$$eval('#stack .msg', els => els.length), 0);

    // Konfigurasi default dan cache indeks tertulis di folder userData.
    assert.ok(fs.existsSync(path.join(userData, 'config.json')), 'config.json dibuat');
    assert.ok(fs.existsSync(path.join(userData, 'index-cache.json')), 'cache indeks dibuat');

    assert.deepEqual(errors, []);
    console.log(`ELECTRON OK (indeks: ${cached.length} entri)`);
    console.log(logs.filter(l => l.includes('[kilat]')).join('\n'));
  } finally {
    await app.close();
    fs.rmSync(home, { recursive: true, force: true });
  }
})().catch(e => { console.error(e); process.exit(1); });
