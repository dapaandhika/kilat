// Uji per-frame animasi morph kategori di renderer sungguhan (dist/renderer).
// Selama dan sesudah morph, ikon (kaca pembesar/prompt, hantu, ikon chip), label chip, dan teks input
// tidak boleh saling menimpa. Hanya elemen dengan opacity > 0,05 yang dihitung.
// Jalankan: node tests/ui/morph-overlap.cjs   (setelah npm run build)
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..', '..');
const src = fs.readFileSync(path.join(__dirname, 'run-ui.cjs'), 'utf8');
const MOCK = src.slice(src.indexOf('function mockLauncher()'), src.indexOf('function mockSettings()'));
const URL = 'file://' + path.join(ROOT, 'dist', 'renderer', 'index.html');
const STYLES = ['klasik', 'glass', 'aurora', 'terminal', 'sketsa'];

const SAMPLER = () => {
  const $ = id => document.getElementById(id);
  const vis = el => {
    if (!el) return false;
    for (let e = el; e && e !== document.body; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0.05) return false;
    }
    return true;
  };
  const R = el => { const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
  const cv = document.createElement('canvas').getContext('2d');
  const textRect = () => {
    const q = $('q'); if (!vis(q)) return null;
    const cs = getComputedStyle(q); cv.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const r = q.getBoundingClientRect();
    const l = r.left + parseFloat(cs.paddingLeft);
    return { l, t: r.top + r.height * 0.3, r: l + cv.measureText(q.value || q.placeholder).width, b: r.bottom - r.height * 0.3 };
  };
  window.__frames = []; window.__on = true;
  const f = () => {
    const chipOn = vis($('chip'));
    window.__frames.push({
      mag: vis($('mag')) ? R($('mag')) : vis($('prompt')) ? R($('prompt')) : null,
      ghost: vis($('ghost')) ? R($('ghost')) : null,
      chip: chipOn ? R($('chip-ico')) : null,
      label: chipOn ? R($('chip-lbl')) : null,
      text: textRect(),
      bar: R($('bar')),
    });
    if (window.__on) requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
};
const hit = (a, b, tol = 1) => a && b && a.l + tol < b.r && b.l + tol < a.r && a.t + tol < b.b && b.t + tol < a.b;
const PAIRS = [['mag', 'ghost'], ['mag', 'chip'], ['ghost', 'chip'], ['mag', 'text'], ['ghost', 'text'], ['chip', 'text'], ['label', 'text'], ['mag', 'label']];

async function chord(page, d) { await page.keyboard.down('Tab'); await page.keyboard.press('Digit' + d); await page.keyboard.up('Tab'); }
const clear = p => p.evaluate(() => { window.__frames = []; });
const SCEN = {
  'masuk Tab+1': async p => chord(p, 1),
  'antar kategori Tab': async p => { await chord(p, 1); await p.waitForTimeout(1600); await clear(p); await p.keyboard.press('Tab'); },
  'keluar Tab+0': async p => { await chord(p, 1); await p.waitForTimeout(1600); await clear(p); await chord(p, 0); },
  'keluar Backspace': async p => { await chord(p, 2); await p.waitForTimeout(1600); await p.fill('#q', ''); await clear(p); await p.keyboard.press('Backspace'); },
  'sela: Tab+1 lalu Tab+0 cepat': async p => { await chord(p, 1); await p.waitForTimeout(110); await chord(p, 0); },
  'sela: Tab+1 lalu Tab+3 cepat': async p => { await chord(p, 1); await p.waitForTimeout(110); await chord(p, 3); },
};

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 760, height: 660 }, deviceScaleFactor: 1 });
  await ctx.addInitScript(MOCK + '\nmockLauncher();');
  const errs = [];
  let fails = 0, total = 0;
  for (const liquid of [70, 100]) for (const st of STYLES) {
    if (liquid === 100 && st !== 'glass') continue;
    for (const [name, run] of Object.entries(SCEN)) {
      const page = await ctx.newPage();
      page.on('pageerror', e => errs.push('pageerror: ' + e.message));
      page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
      await page.goto(URL);
      await page.evaluate(([s, L]) => window.__show({ style: s, glass: { transparency: 60 }, motion: { liquid: L } }), [st, liquid]);
      await page.waitForTimeout(500);
      await page.keyboard.type('do'); await page.waitForTimeout(300);
      await page.evaluate(SAMPLER);
      await run(page);
      await page.waitForTimeout(2200);
      const frames = await page.evaluate(() => { window.__on = false; return window.__frames; });
      const bad = [];
      frames.forEach((fr, i) => { for (const [a, b] of PAIRS) if (hit(fr[a], fr[b])) bad.push(`f${i}:${a}×${b}`); });
      let land = '';
      const lastG = frames.map(f => f.ghost).filter(Boolean).pop(), i0 = frames.findIndex(f => f.chip);
      if (lastG && i0 >= 0 && name.startsWith('masuk')) {
        const c = frames[i0].chip;
        land = ` · mendarat Δ=${Math.max(Math.abs(lastG.l - c.l), Math.abs(lastG.t - c.t), Math.abs((lastG.r - lastG.l) - (c.r - c.l))).toFixed(2)}px`;
      }
      total++; if (bad.length) fails++;
      console.log(`${bad.length ? 'GAGAL' : 'ok   '} ${st}${liquid === 100 ? '(liquid 100%)' : ''} · ${name} · ${frames.length} frame${land}` +
        (bad.length ? ' · ' + [...new Set(bad.map(x => x.split(':')[1]))].join(',') + ' @' + bad[0] : ''));
      await page.close();
    }
  }
  console.log(`\n${total - fails}/${total} skenario tanpa tumpukan`);
  console.log(errs.length ? errs.join('\n') : 'tidak ada error konsol');
  await browser.close();
  process.exit(fails || errs.length ? 1 : 0);
})();
