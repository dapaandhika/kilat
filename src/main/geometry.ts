/**
 * Ukuran & posisi jendela peluncur. Modul murni (tanpa Electron) supaya bisa diuji.
 * Jendela lebih besar dari kartu: ada margin transparan tempat bayangan memudar.
 */
import { WINDOW_LIMITS, type WindowPrefs } from './config';

export const PAD_X = 40;
export const PAD_TOP = 24;
/** Tinggi jendela di luar daftar: margin atas/bawah, kapsul, padding daftar, footer (lihat maxListHeight di renderer). */
export const CHROME_H = 180;
export const ROW = 50;

export interface Rect { x: number; y: number; width: number; height: number }

export function windowSize(p: Pick<WindowPrefs, 'cardWidth' | 'rows'>): { width: number; height: number } {
  return { width: p.cardWidth + 2 * PAD_X, height: p.rows * ROW + CHROME_H };
}

/** Area kerja yang memuat titik, atau null bila titik ada di luar semua layar. */
export function areaAt(areas: Rect[], x: number, y: number): Rect | null {
  return areas.find(a => x >= a.x && x < a.x + a.width && y >= a.y && y < a.y + a.height) ?? null;
}

/** Batasi kartu agar lebarnya muat dan pojoknya tetap di dalam area kerja. */
export function clampCard(area: Rect, cardWidth: number, x: number, y: number): { x: number; y: number; cardWidth: number } {
  const w = Math.min(cardWidth, area.width);
  return {
    cardWidth: w,
    x: Math.round(Math.max(area.x, Math.min(area.x + area.width - w, x))),
    // Minimal kapsul (56 px) terlihat utuh.
    y: Math.round(Math.max(area.y, Math.min(area.y + area.height - 56, y))),
  };
}

/**
 * Batas jendela saat dibuka. Posisi tersimpan dipakai bila pusat atas kartu masih ada di salah satu layar
 * (mis. monitor kedua belum dicabut); selain itu kartu di tengah layar tempat kursor berada.
 */
export function launcherBounds(p: WindowPrefs, areas: Rect[], cursorArea: Rect): { bounds: Rect; cardWidth: number; area: Rect } {
  let area = cursorArea;
  let x: number, y: number;
  const custom = p.anchor === 'custom' && p.x !== null && p.y !== null;
  const saved = custom ? areaAt(areas, p.x! + p.cardWidth / 2, p.y! + 28) : null;
  if (saved) { area = saved; x = p.x!; y = p.y!; }
  else {
    x = area.x + (area.width - p.cardWidth) / 2;
    const full = windowSize(p).height - PAD_TOP;
    y = p.anchor === 'top' ? area.y + 24
      : p.anchor === 'middle' ? area.y + Math.max(24, (area.height - full) / 2)
      : area.y + area.height * 0.18;
  }
  const c = clampCard(area, p.cardWidth, x, y);
  const size = windowSize({ cardWidth: c.cardWidth, rows: p.rows });
  const top = c.y - PAD_TOP;
  return {
    area,
    cardWidth: c.cardWidth,
    bounds: { x: c.x - PAD_X, y: top, width: size.width, height: Math.max(200, Math.min(size.height, area.y + area.height - top)) },
  };
}

/** Ukuran baru dari seretan pegangan: lebar per piksel, tinggi per baris. */
export function resizeFrom(start: Pick<WindowPrefs, 'cardWidth' | 'rows'>, dx: number, dy: number, maxWidth: number): { cardWidth: number; rows: number } {
  const [wLo, wHi] = WINDOW_LIMITS.cardWidth;
  const [rLo, rHi] = WINDOW_LIMITS.rows;
  return {
    cardWidth: Math.round(Math.max(wLo, Math.min(Math.min(wHi, maxWidth), start.cardWidth + dx))),
    rows: Math.max(rLo, Math.min(rHi, start.rows + Math.round(dy / ROW))),
  };
}
