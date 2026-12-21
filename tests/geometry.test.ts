import { describe, expect, it } from 'vitest';
import { launcherBounds, resizeFrom, windowSize, PAD_X, PAD_TOP } from '../src/main/geometry';
import { DEFAULT_WINDOW, mergeConfig, defaultConfig, normalizeWindow } from '../src/main/config';

const main = { x: 0, y: 0, width: 1920, height: 1040 };
const second = { x: 1920, y: 0, width: 1280, height: 984 };

describe('ukuran & posisi peluncur', () => {
  it('bawaan: kartu di tengah layar tempat kursor, 18% dari atas', () => {
    const { bounds, cardWidth } = launcherBounds({ ...DEFAULT_WINDOW }, [main], main);
    expect(cardWidth).toBe(680);
    expect(bounds.x + PAD_X).toBe(620);
    expect(bounds.y + PAD_TOP).toBe(Math.round(1040 * 0.18));
    expect(bounds.width).toBe(760);
    expect(bounds.height).toBe(windowSize(DEFAULT_WINDOW).height);
  });

  it('posisi tersimpan dipakai bila layarnya masih ada, meski kursor di layar lain', () => {
    const p = { ...DEFAULT_WINDOW, x: 2100, y: 300 };
    const { bounds, area } = launcherBounds(p, [main, second], main);
    expect(area).toEqual(second);
    expect(bounds.x + PAD_X).toBe(2100);
    expect(bounds.y + PAD_TOP).toBe(300);
  });

  it('monitor kedua dicabut: kembali ke tengah layar kursor', () => {
    const { bounds } = launcherBounds({ ...DEFAULT_WINDOW, x: 2100, y: 300 }, [main], main);
    expect(bounds.x + PAD_X).toBe(620);
  });

  it('kartu dijepit ke dalam layar dan tidak lebih lebar dari layar', () => {
    const small = { x: 0, y: 0, width: 600, height: 700 };
    const { bounds, cardWidth } = launcherBounds({ ...DEFAULT_WINDOW, cardWidth: 900, x: 10, y: 690 }, [small], small);
    expect(cardWidth).toBe(600);
    expect(bounds.x + PAD_X).toBe(0);
    expect(bounds.y + PAD_TOP).toBeLessThanOrEqual(700 - 56);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(700);
  });

  it('pegangan: lebar per piksel, tinggi per baris, dalam batas', () => {
    expect(resizeFrom({ cardWidth: 680, rows: 9 }, 120, 76, 5000)).toEqual({ cardWidth: 800, rows: 11 });
    expect(resizeFrom({ cardWidth: 680, rows: 9 }, -900, -900, 5000)).toEqual({ cardWidth: 560, rows: 4 });
    expect(resizeFrom({ cardWidth: 680, rows: 9 }, 5000, 5000, 900)).toEqual({ cardWidth: 900, rows: 14 });
  });

  it('config: nilai rusak jatuh ke bawaan, posisi harus berpasangan', () => {
    expect(normalizeWindow({ cardWidth: 'x', rows: 99, x: 5 })).toEqual({ ...DEFAULT_WINDOW, rows: 14 });
    expect(normalizeWindow({ x: 12.4, y: -30 })).toEqual({ ...DEFAULT_WINDOW, x: 12, y: -30 });
    const cfg = mergeConfig(defaultConfig('/home/u'), { window: { cardWidth: 1000 } });
    expect(cfg.window).toEqual({ ...DEFAULT_WINDOW, cardWidth: 1000 });
    expect(mergeConfig(defaultConfig('/home/u'), {}).window).toEqual(DEFAULT_WINDOW);
  });
});
