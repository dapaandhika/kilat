/**
 * Spring 1 dimensi tanpa library, dengan satu loop requestAnimationFrame bersama.
 *
 * - Integrasi semi-implicit Euler dengan substep ≤ 1/120 s (maks. 8 per frame, dt dibatasi 0,1 s),
 *   sehingga gerakan sama di monitor 60 Hz maupun 144 Hz dan tidak "meledak" saat lag
 *   (waktu fisika per frame paling banyak 8/120 s; sisanya dibuang).
 * - Mengganti target di tengah gerakan tidak me-reset velocity: gerakan bisa diinterupsi dengan mulus.
 * - Selain mode spring ada mode tween (easing berdurasi tetap) yang berbagi value/velocity yang sama,
 *   jadi berpindah tween → spring meneruskan momentum.
 * - Loop berhenti sendiri saat semua spring diam; nilai di-snap tepat ke target.
 * - Nilai hanya diterapkan lewat callback `apply` (CSSOM `el.style.*`), aman untuk CSP `style-src 'self'`.
 */

export interface SpringOpts {
  /** Hz: seberapa cepat. */
  frequency: number;
  /** ζ: 1 = tanpa pantulan, < 1 = memantul. */
  damping: number;
  /** Ambang diam dalam satuan nilai (px, skala, dst.). */
  precision?: number;
}

export type Ease = (t: number) => number;
export const easeOut: Ease = t => 1 - (1 - t) ** 3;
export const easeIn: Ease = t => t ** 3;
export const linear: Ease = t => t;

interface TweenState { from: number; to: number; start: number; delay: number; dur: number; ease: Ease; done?: () => void }

const SUBSTEP = 1 / 120;
const MAX_SUBSTEPS = 8;
const MAX_DT = 0.1;

const active = new Set<Spring>();
let frame = 0;
let last = 0;
/** Sedang di dalam tick(): spring yang dimulai dari callback done/onRest ikut frame berikutnya tanpa reset waktu. */
let ticking = false;
/** Jam animasi (detik), hanya maju selagi loop berjalan; dipakai tween. */
let clock = 0;
/** Pengali kecepatan semua spring & tween (Pengaturan → Animasi → Kecepatan). 1 = normal. */
let timeScale = 1;
export function setTimeScale(s: number): void { timeScale = Number.isFinite(s) && s > 0 ? s : 1; }

export class Spring {
  value: number;
  velocity = 0;
  target: number;
  opts: Required<SpringOpts>;
  private tw: TweenState | null = null;
  /** Dipanggil saat spring mencapai target dan berhenti. */
  onRest: (() => void) | null = null;

  constructor(value: number, opts: SpringOpts, public apply: () => void = () => {}) {
    this.value = value;
    this.target = value;
    this.opts = { precision: 0.1, ...opts };
  }

  get moving(): boolean { return active.has(this); }

  /** Mode spring menuju `target`; velocity dipertahankan. */
  to(target: number, opts?: SpringOpts): this {
    if (opts) this.opts = { precision: this.opts.precision, ...opts };
    this.target = target;
    this.tw = null;
    if (Math.abs(this.value - target) < this.opts.precision && Math.abs(this.velocity) < this.opts.precision * 20) {
      this.settle();
    } else {
      wake(this);
      this.apply();
    }
    return this;
  }

  /** Mode tween berdurasi tetap (ms) dari nilai sekarang. */
  tween(target: number, ms: number, ease: Ease = easeOut, opt: { delay?: number; done?: () => void } = {}): this {
    this.target = target;
    this.tw = { from: this.value, to: target, start: clock, delay: (opt.delay ?? 0) / 1000, dur: Math.max(ms, 1) / 1000, ease, done: opt.done };
    wake(this);
    this.apply();
    return this;
  }

  /** Lompat instan tanpa animasi. */
  snap(value: number): this {
    const done = this.tw?.done;
    this.value = value;
    this.target = value;
    this.velocity = 0;
    this.tw = null;
    sleep(this);
    this.apply();
    done?.();
    return this;
  }

  /** Impuls velocity (mis. getaran); target tidak berubah. */
  kick(velocity: number): this {
    this.tw = null;
    this.velocity += velocity;
    wake(this);
    return this;
  }

  /** Bekukan di nilai sekarang (velocity 0) tanpa memanggil apply. */
  stop(): this {
    this.target = this.value;
    this.velocity = 0;
    this.tw = null;
    sleep(this);
    return this;
  }

  /** Satu langkah fisika berukuran h detik. */
  step(h: number): void {
    const { frequency, damping } = this.opts;
    const w = 2 * Math.PI * frequency;
    const a = -w * w * (this.value - this.target) - 2 * damping * w * this.velocity;
    this.velocity += a * h;
    this.value += this.velocity * h;
  }

  /** Maju satu frame (tween: dt waktu nyata; spring: physDt dalam `steps` substep). True bila sudah diam. */
  advance(dt: number, physDt: number, steps: number): boolean {
    if (this.tw) {
      const t = this.tw;
      const p = Math.min(1, Math.max(0, (clock - t.start - t.delay) / t.dur));
      const prev = this.value;
      this.value = t.from + (t.to - t.from) * t.ease(p);
      this.velocity = dt > 0 ? (this.value - prev) / dt : 0;
      return p >= 1;
    }
    const h = physDt / steps;
    for (let i = 0; i < steps; i++) this.step(h);
    if (!Number.isFinite(this.value) || !Number.isFinite(this.velocity)) return true;
    const p = this.opts.precision;
    return Math.abs(this.value - this.target) < p && Math.abs(this.velocity) < p * 20;
  }

  /** Tepat di target, berhenti, lalu kabari. */
  settle(): void {
    const done = this.tw?.done;
    this.value = this.target;
    this.velocity = 0;
    this.tw = null;
    sleep(this);
    this.apply();
    done?.();
    this.onRest?.();
  }
}

function wake(s: Spring): void {
  active.add(s);
  if (!frame && !ticking) {
    last = 0; // loop baru mulai dari diam
    frame = requestAnimationFrame(tick);
  }
}

function sleep(s: Spring): void {
  active.delete(s);
  if (!active.size && frame) { cancelAnimationFrame(frame); frame = 0; }
}

function tick(now: number): void {
  frame = 0;
  ticking = true;
  // Waktu animasi = waktu nyata × kecepatan (dibatasi dulu, supaya lag besar tetap tidak "meledak").
  const dt = (last ? Math.min(Math.max((now - last) / 1000, 0), MAX_DT) : SUBSTEP) * timeScale;
  last = now;
  clock += dt;
  // Fisika maju paling banyak 8 substep; setiap substep ≤ 1/120 s supaya tetap stabil.
  // Saat lag besar, sisa waktu dibuang (gerakan melambat sesaat, bukan meledak).
  const physDt = Math.min(dt, SUBSTEP * MAX_SUBSTEPS);
  const steps = Math.max(1, Math.ceil(physDt / SUBSTEP - 1e-9));
  const applies = new Set<() => void>();
  const rested: Spring[] = [];
  for (const s of [...active]) {
    if (s.advance(dt, physDt, steps)) rested.push(s);
    else applies.add(s.apply);
  }
  try {
    for (const fn of applies) fn();
    for (const s of rested) s.settle();
  } finally {
    ticking = false;
  }
  if (active.size && !frame) frame = requestAnimationFrame(tick);
}

/** Snap semua spring yang bergerak ke targetnya dan hentikan loop (mis. saat jendela disembunyikan). */
export function settleAll(): void {
  // Callback done/onRest bisa memulai spring baru; ulangi sampai benar-benar diam (dibatasi).
  for (let i = 0; i < 10 && active.size; i++) for (const s of [...active]) s.settle();
  if (frame) { cancelAnimationFrame(frame); frame = 0; }
}

/** Jumlah spring yang sedang bergerak (untuk tes). */
export function activeCount(): number { return active.size; }
