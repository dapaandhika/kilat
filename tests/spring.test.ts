import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type SpringMod = typeof import('../src/renderer/spring');

/** Penggerak frame manual sebagai pengganti requestAnimationFrame. */
function frames() {
  let cb: ((t: number) => void) | null = null;
  let id = 0;
  let now = 1000;
  const raf = vi.fn((f: (t: number) => void) => { cb = f; return ++id; });
  const caf = vi.fn(() => { cb = null; });
  vi.stubGlobal('requestAnimationFrame', raf);
  vi.stubGlobal('cancelAnimationFrame', caf);
  return {
    raf,
    get pending() { return cb !== null; },
    /** Jalankan satu frame setelah `ms` milidetik. */
    step(ms: number) { const f = cb; cb = null; now += ms; f?.(now); },
    run(ms: number, frameMs: number) { for (let t = 0; t < ms && cb; t += frameMs) this.step(frameMs); },
  };
}

let mod: SpringMod;
let f: ReturnType<typeof frames>;

beforeEach(async () => {
  vi.resetModules();
  f = frames();
  mod = await import('../src/renderer/spring');
});
afterEach(() => { vi.unstubAllGlobals(); });

const OPTS = { frequency: 7, damping: 0.85, precision: 0.1 };

describe('spring', () => {
  it('konvergen, snap tepat ke target, lalu loop berhenti', () => {
    const applied: number[] = [];
    const s = new mod.Spring(0, OPTS, () => applied.push(s.value));
    s.to(48);
    expect(s.moving).toBe(true);
    f.run(2000, 1000 / 60);
    expect(s.value).toBe(48);
    expect(s.velocity).toBe(0);
    expect(s.moving).toBe(false);
    expect(mod.activeCount()).toBe(0);
    expect(f.pending).toBe(false);
    expect(applied.at(-1)).toBe(48);
    const calls = f.raf.mock.calls.length;
    f.step(16);
    expect(f.raf.mock.calls.length).toBe(calls);
  });

  it('memantul sedikit bila damping < 1 dan tidak bila damping 1', () => {
    const bouncy = new mod.Spring(0, { frequency: 3.2, damping: 0.72, precision: 0.0005 });
    const flat = new mod.Spring(0, { frequency: 3.2, damping: 1, precision: 0.0005 });
    bouncy.to(1); flat.to(1);
    let maxB = 0, maxF = 0;
    for (let i = 0; i < 200 && f.pending; i++) { f.step(1000 / 60); maxB = Math.max(maxB, bouncy.value); maxF = Math.max(maxF, flat.value); }
    expect(maxB).toBeGreaterThan(1.01);
    expect(maxF).toBeLessThanOrEqual(1);
  });

  it('lintasan sama di 60 Hz dan 144 Hz', async () => {
    const at = async (hz: number) => {
      vi.resetModules();
      f = frames();
      const m: SpringMod = await import('../src/renderer/spring');
      const s = new m.Spring(0, OPTS);
      s.to(100);
      f.step(1000 / hz); // frame pertama setelah diam memakai dt 1/120
      let t = 1 / 120;
      while (t < 0.1 - 1e-9) { f.step(1000 / hz); t += 1 / hz; }
      return { v: s.value, t };
    };
    const a = await at(60), b = await at(144);
    // Bandingkan pada waktu animasi yang hampir sama; selisih waktu kecil dikompensasi dengan toleransi.
    expect(Math.abs(a.v - b.v)).toBeLessThan(100 * 0.01 + Math.abs(a.t - b.t) * 1500);
  });

  it('tidak meledak saat lag besar', () => {
    const s = new mod.Spring(0, { frequency: 14, damping: 0.9, precision: 0.1 });
    s.to(200);
    f.step(16);
    f.step(500); // jeda 0,5 s
    expect(Number.isFinite(s.value)).toBe(true);
    expect(Math.abs(s.value)).toBeLessThan(400);
    f.run(3000, 16);
    expect(s.value).toBe(200);
  });

  it('ganti target di tengah gerakan mempertahankan velocity', () => {
    const s = new mod.Spring(0, OPTS);
    s.to(100);
    for (let i = 0; i < 5; i++) f.step(16);
    const v = s.velocity;
    expect(v).toBeGreaterThan(0);
    s.to(-50);
    expect(s.velocity).toBe(v);
  });

  it('snap sinkron tanpa rAF, dan settleAll membatalkan loop', () => {
    const applied: number[] = [];
    const s = new mod.Spring(0, OPTS, () => applied.push(s.value));
    s.snap(12);
    expect(applied).toEqual([12]);
    expect(f.raf).not.toHaveBeenCalled();
    s.to(80);
    expect(f.pending).toBe(true);
    mod.settleAll();
    expect(s.value).toBe(80);
    expect(f.pending).toBe(false);
    expect(mod.activeCount()).toBe(0);
  });

  it('tween selesai tepat waktu, memanggil done, dan meneruskan momentum ke spring', () => {
    const s = new mod.Spring(0, OPTS);
    const done = vi.fn();
    s.tween(1, 100, mod.linear, { done });
    f.step(16); // dt pertama 1/120 s
    for (let i = 0; i < 4; i++) f.step(16);
    expect(done).not.toHaveBeenCalled();
    const v = s.velocity;
    expect(v).toBeGreaterThan(5); // ≈ 10/s
    s.to(2);
    expect(s.velocity).toBe(v);
    const s2 = new mod.Spring(0, OPTS);
    const done2 = vi.fn();
    s2.tween(1, 100, mod.easeIn, { done: done2 });
    f.run(400, 16);
    expect(done2).toHaveBeenCalledOnce();
    expect(s2.value).toBe(1);
  });

  it('spring yang dimulai dari callback done tetap berjalan dan settleAll benar-benar diam', () => {
    const a = new mod.Spring(0, OPTS);
    const b = new mod.Spring(0, OPTS);
    a.tween(1, 50, mod.linear, { done: () => b.to(100) });
    f.run(200, 16);
    expect(a.value).toBe(1);
    expect(b.moving || b.value === 100).toBe(true);
    f.run(3000, 16);
    expect(b.value).toBe(100);
    expect(f.pending).toBe(false);
    // settleAll: callback yang memulai spring lain tidak meninggalkan spring "bergerak" tanpa rAF.
    const c = new mod.Spring(0, OPTS);
    const d = new mod.Spring(0, OPTS);
    c.tween(1, 100, mod.linear, { done: () => d.to(50) });
    mod.settleAll();
    expect(d.value).toBe(50);
    expect(mod.activeCount()).toBe(0);
    expect(f.pending).toBe(false);
  });

  it('kick menghasilkan getaran yang kembali ke 0', () => {
    const s = new mod.Spring(0, { frequency: 6, damping: 0.35, precision: 0.05 });
    s.kick(220);
    let peak = 0, frames = 0;
    while (f.pending && frames < 100) { f.step(1000 / 60); frames++; peak = Math.max(peak, Math.abs(s.value)); }
    expect(peak).toBeGreaterThan(2);
    expect(s.value).toBe(0);
    expect(frames * 1000 / 60).toBeLessThan(700);
  });
});
