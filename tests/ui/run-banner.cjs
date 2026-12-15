// Uji animasi banner pemberitahuan di Chromium dengan API preload tiruan: node tests/ui/run-banner.cjs [folderScreenshot]
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const outDir = process.argv[2] || path.join(__dirname, '..', '..', 'screenshots');
fs.mkdirSync(outDir, { recursive: true });
const bannerUrl = 'file://' + path.join(__dirname, '..', '..', 'dist', 'banner', 'banner.html');

function mockBanner() {
  window.__dismiss = [];
  window.__raf = 0;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = cb => { window.__raf++; return raf(cb); };
  window.kilatBanner = {
    onMessages: cb => { window.__push = (items, animations = true) => cb({ items, animations }); },
    dismiss: id => window.__dismiss.push(id),
  };
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
const MSG = n => ({ id: n, kind: n === 2 ? 'error' : 'timer', title: `Timer ${n} selesai`, body: `Pengingat nomor ${n}` });

async function run(browser, scheme) {
  const ctx = await browser.newContext({ viewport: { width: 380, height: 76 * 3 + 16 }, deviceScaleFactor: 2, colorScheme: scheme });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript(mockBanner);
  await page.goto(bannerUrl);
  await page.waitForFunction(() => typeof window.__push === 'function');

  const msgs = () => page.$$eval('#stack .msg', els => els.map(e => ({
    id: e.__tag, title: e.querySelector('.title').textContent, pos: e.style.position,
    transform: e.style.transform, opacity: e.style.opacity,
  })));
  const tagAll = () => page.evaluate(() => {
    for (const e of document.querySelectorAll('#stack .msg')) if (!e.__tag) e.__tag = e.querySelector('.title').textContent;
  });
  const settle = () => sleep(700);
  const rafIdle = async label => {
    const a = await page.evaluate(() => window.__raf);
    await sleep(200);
    assert.equal(await page.evaluate(() => window.__raf), a, `rAF berhenti saat diam (${label})`);
  };

  // --- 1, 2, 3 banner berturut-turut (terbaru di atas, seperti unshift di main).
  const shown = [];
  for (const n of [1, 2, 3]) {
    shown.unshift(MSG(n));
    await page.evaluate(items => window.__push(items), shown);
    const first = await page.$eval('#stack .msg', e => ({ o: Number(e.style.opacity || 1), t: e.style.transform }));
    assert.ok(first.o < 1, `banner ${n} mulai transparan (${first.o})`);
    assert.match(first.t, /translate\((\d|\.)+px/, `banner ${n} mulai dari kanan (${first.t})`);
    const old = await msgs();
    for (const m of old.slice(1)) {
      assert.ok(m.id, `banner lama ${m.title} tetap node yang sama`);
      assert.equal(m.opacity, '', `banner lama ${m.title} tidak dianimasikan ulang`);
    }
    await settle();
    await tagAll();
    for (const m of await msgs()) {
      assert.equal(m.transform, '', `transform inline hilang setelah diam (${m.title})`);
      assert.equal(m.opacity, '', `opacity inline hilang setelah diam (${m.title})`);
    }
  }
  assert.deepEqual((await msgs()).map(m => m.title), ['Timer 3 selesai', 'Timer 2 selesai', 'Timer 1 selesai']);
  await rafIdle('setelah 3 banner');
  await page.screenshot({ path: path.join(outDir, `banner-${scheme}.png`) });

  // --- Tutup banner tengah dengan klik: keluar, banner di atasnya merapat (FLIP).
  await page.click('#stack .msg:nth-child(2)');
  assert.deepEqual(await page.evaluate(() => window.__dismiss), [2], 'dismiss dipanggil sekali');
  const during = await msgs();
  const exiting = during.find(m => m.title === 'Timer 2 selesai');
  assert.equal(exiting.pos, 'absolute', 'banner yang ditutup keluar dari alur');
  await sleep(40);
  const mid = await msgs();
  assert.match(mid.find(m => m.title === 'Timer 3 selesai').transform, /translate\(0px, -?[\d.]+px\)/, 'banner atas sedang merapat');
  assert.notEqual(mid.find(m => m.title === 'Timer 3 selesai').transform, '', 'banner atas sedang merapat');
  assert.ok(Number(mid.find(m => m.title === 'Timer 2 selesai').opacity) < 1, 'banner yang ditutup memudar');
  await page.click('#stack .msg:nth-child(1)', { trial: true }).catch(() => {}); // klik ganda tidak boleh dikirim lagi
  await settle();
  const after = await msgs();
  assert.deepEqual(after.map(m => m.title), ['Timer 3 selesai', 'Timer 1 selesai']);
  assert.ok(after.every(m => m.transform === '' && m.opacity === '' && m.pos === ''), 'tanpa gaya inline setelah diam');
  assert.equal(after[0].id, 'Timer 3 selesai', 'banner atas tetap node yang sama');
  assert.deepEqual(await page.evaluate(() => window.__dismiss), [2]);

  // --- Main terlambat dan masih mengirim id yang sudah ditutup: tidak muncul lagi.
  await page.evaluate(items => window.__push(items), [MSG(3), MSG(2), MSG(1)]);
  await settle();
  assert.deepEqual((await msgs()).map(m => m.title), ['Timer 3 selesai', 'Timer 1 selesai'], 'banner tertutup tidak muncul lagi');
  await rafIdle('setelah ditutup');

  // --- Dua banner keluar dalam satu pembaruan (dan satu banner baru masuk): yang keluar tidak melompat,
  //     juga saat jendela kemudian membesar ke atas (main menambah tinggi untuk banner baru).
  const gapBelow = () => page.$$eval('#stack .msg', els => Object.fromEntries(els.map(e =>
    [e.querySelector('.title').textContent, window.innerHeight - e.getBoundingClientRect().bottom])));
  const g0 = await gapBelow();
  await page.evaluate(items => window.__push(items), [MSG(7)]);
  const g1 = await gapBelow();
  for (const t of ['Timer 3 selesai', 'Timer 1 selesai']) {
    assert.ok(Math.abs(g1[t] - g0[t]) < 0.5, `${t} tidak melompat saat keluar (${g0[t]} → ${g1[t]})`);
  }
  assert.deepEqual((await msgs()).filter(x => x.pos === 'absolute').map(x => x.title).sort(), ['Timer 1 selesai', 'Timer 3 selesai']);
  await page.setViewportSize({ width: 380, height: 76 * 4 + 16 });
  const g2 = await gapBelow();
  for (const t of ['Timer 3 selesai', 'Timer 1 selesai']) {
    assert.ok(Math.abs(g2[t] - g0[t]) < 0.5, `${t} tetap di tempat saat jendela membesar (${g0[t]} → ${g2[t]})`);
  }
  await settle();
  assert.deepEqual((await msgs()).map(m => m.title), ['Timer 7 selesai']);
  await page.setViewportSize({ width: 380, height: 76 * 3 + 16 });
  await rafIdle('dua keluar sekaligus');

  // --- Main menghapus semua (kedaluwarsa): semuanya keluar.
  await page.evaluate(() => window.__push([]));
  await settle();
  assert.equal((await msgs()).length, 0);
  await rafIdle('kosong');

  // --- Tanpa animasi: semua instan.
  await page.evaluate(items => window.__push(items, false), [MSG(5)]);
  let m = await msgs();
  assert.deepEqual(m.map(x => [x.transform, x.opacity]), [['', '']], 'muncul instan tanpa animasi');
  await page.evaluate(items => window.__push(items, false), [MSG(6), MSG(5)]);
  m = await msgs();
  assert.ok(m.every(x => x.transform === '' && x.opacity === ''), 'banner baru instan');
  await page.evaluate(() => window.__push([], false));
  assert.equal((await msgs()).length, 0, 'hilang instan tanpa animasi');
  await rafIdle('tanpa animasi');

  assert.deepEqual(errors, []);
  await ctx.close();
}

async function reduced(browser) {
  const ctx = await browser.newContext({ viewport: { width: 380, height: 244 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.addInitScript(mockBanner);
  await page.goto(bannerUrl);
  await page.waitForFunction(() => typeof window.__push === 'function');
  const before = await page.evaluate(() => window.__raf);
  await page.evaluate(() => window.__push([{ id: 1, kind: 'info', title: 'a', body: 'b' }]));
  const s = await page.$eval('#stack .msg', e => [e.style.transform, e.style.opacity]);
  assert.deepEqual(s, ['', ''], 'prefers-reduced-motion: instan');
  await page.evaluate(() => window.__push([]));
  assert.equal(await page.$$eval('#stack .msg', e => e.length), 0);
  assert.equal(await page.evaluate(() => window.__raf), before, 'tanpa rAF saat gerak dikurangi');
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch();
  try {
    await run(browser, 'dark');
    await run(browser, 'light');
    await reduced(browser);
  } finally {
    await browser.close();
  }
  console.log(`BANNER OK (masuk, merapat/FLIP, keluar, tanpa animasi, gerak dikurangi); screenshot di ${outDir}`);
})().catch(e => { console.error(e); process.exit(1); });
