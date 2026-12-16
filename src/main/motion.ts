/**
 * Pengaturan animasi yang bisa diatur pengguna (Pengaturan → Animasi).
 * Modul murni tanpa API Node, dipakai bersama oleh main (config) dan renderer.
 */

export type AppearMode = 'embun' | 'geser' | 'pudar' | 'tanpa';
export type MorphMode = 'luncur' | 'pudar' | 'tanpa';
export type RowsMode = 'luncur' | 'pudar' | 'tanpa';
export type CloseMode = 'kecil' | 'pudar' | 'tanpa';

export interface MotionPrefs {
  /** Pengali kecepatan semua gerak, 50–200 (%). */
  speed: number;
  /** Kekenyalan 0–100: 0 = halus tanpa pantulan (seperti video), 100 = seperti air. */
  liquid: number;
  /** Cara kapsul muncul. */
  appear: AppearMode;
  /** Tombol kategori muncul satu per satu. */
  catStagger: boolean;
  /** Pindah kategori: ikon meluncur + kapsul memanjang, pudar cepat, atau instan. */
  morph: MorphMode;
  /** Hasil saat mengetik: baris meluncur ke posisi baru, hanya memudar, atau instan. */
  rows: RowsMode;
  /** Kapsul bergoyang setiap ketikan. */
  squish: boolean;
  /** Sorotan pilihan sedikit melar saat bergerak. */
  stretch: boolean;
  /** Keterangan tombol kategori saat kursor diam. */
  tip: boolean;
  /** Jeda sebelum keterangan muncul, 200–1500 ms. */
  tipDelay: number;
  /** Cara Kilat menutup. */
  close: CloseMode;
}

export const DEFAULT_MOTION: Readonly<MotionPrefs> = Object.freeze({
  speed: 100, liquid: 0, appear: 'embun', catStagger: true, morph: 'luncur', rows: 'luncur',
  squish: false, stretch: true, tip: true, tipDelay: 650, close: 'kecil',
});

export const MOTION_CHOICES = {
  appear: ['embun', 'geser', 'pudar', 'tanpa'],
  morph: ['luncur', 'pudar', 'tanpa'],
  rows: ['luncur', 'pudar', 'tanpa'],
  close: ['kecil', 'pudar', 'tanpa'],
} as const satisfies Record<string, readonly string[]>;

export const MOTION_RANGES = {
  speed: [50, 200], liquid: [0, 100], tipDelay: [200, 1500],
} as const satisfies Record<string, readonly [number, number]>;

/** Nilai yang hilang, rusak, atau di luar rentang jatuh ke bawaan; angka dibulatkan dan dibatasi. */
export function normalizeMotion(raw: unknown, fallback: Readonly<MotionPrefs> = DEFAULT_MOTION): MotionPrefs {
  const u = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: MotionPrefs = { ...fallback };
  for (const k of Object.keys(MOTION_RANGES) as Array<keyof typeof MOTION_RANGES>) {
    const v = u[k];
    if (typeof v === 'number' && Number.isFinite(v)) {
      const [lo, hi] = MOTION_RANGES[k];
      out[k] = Math.round(Math.max(lo, Math.min(hi, v)));
    }
  }
  for (const k of Object.keys(MOTION_CHOICES) as Array<keyof typeof MOTION_CHOICES>) {
    const v = u[k];
    if (typeof v === 'string' && (MOTION_CHOICES[k] as readonly string[]).includes(v)) (out as unknown as Record<string, string>)[k] = v;
  }
  for (const k of ['catStagger', 'squish', 'stretch', 'tip'] as const) {
    if (typeof u[k] === 'boolean') out[k] = u[k] as boolean;
  }
  return out;
}
