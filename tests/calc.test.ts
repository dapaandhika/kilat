import { describe, expect, it } from 'vitest';
import { calculate } from '../src/main/providers/calc';
import { convertUnits } from '../src/main/providers/units';

const v = (s: string) => calculate(s)?.value;

describe('calculate', () => {
  it('menghitung dasar dan prioritas operator', () => {
    expect(v('1+2*3')).toBe(7);
    expect(v('(1+2)*3')).toBe(9);
    expect(v('12*8')).toBe(96);
    expect(v('10/4')).toBe(2.5);
    expect(v('2^3^2')).toBe(512);
    expect(v('-2^2')).toBe(-4);
  });
  it('mendukung simbol × ÷ dan x', () => {
    expect(v('6×7')).toBe(42);
    expect(v('8÷2')).toBe(4);
    expect(v('3x4')).toBe(12);
    expect(v('3 x 4')).toBe(12);
  });
  it('persen dan modulo', () => {
    expect(v('50%')).toBe(0.5);
    expect(v('200*10%')).toBe(20);
    expect(v('10 % 3')).toBe(1);
  });
  it('fungsi dan konstanta', () => {
    expect(v('sqrt(16)')).toBe(4);
    expect(v('max(1,5,3)')).toBe(5);
    expect(v('2pi')).toBeCloseTo(6.283185, 5);
    expect(v('2(3+4)')).toBe(14);
    expect(v('1e3+1')).toBe(1001);
  });
  it('mengabaikan angka tunggal dan teks biasa', () => {
    expect(calculate('42')).toBeNull();
    expect(calculate('chrome')).toBeNull();
    expect(calculate('')).toBeNull();
    expect(calculate('report 2024')).toBeNull();
  });
  it('menolak input berbahaya atau salah', () => {
    expect(calculate('process.exit(1)')).toBeNull();
    expect(calculate('require("fs")')).toBeNull();
    expect(calculate('1+')).toBeNull();
    expect(calculate('(1+2')).toBeNull();
    expect(calculate('1/0')).toBeNull();
    expect(calculate('constructor')).toBeNull();
    expect(calculate('2*__proto__')).toBeNull();
    expect(calculate('1'.repeat(300) + '+1')).toBeNull();
  });
  it('memformat hasil', () => {
    expect(calculate('1000*1000')?.text).toBe('1 000 000');
    expect(calculate('0.1+0.2')?.text).toBe('0.3');
    expect(calculate('1/3')?.text).toBe('0.333333333333');
  });
});

describe('convertUnits', () => {
  it('panjang, massa, data', () => {
    expect(convertUnits('5km to mi')?.value).toBeCloseTo(3.10686, 4);
    expect(convertUnits('1 kg ke lb')?.value).toBeCloseTo(2.20462, 4);
    expect(convertUnits('2 gb in mb')?.value).toBe(2048);
    expect(convertUnits('2 jam ke menit')?.value).toBe(120);
  });
  it('suhu', () => {
    expect(convertUnits('100 c to f')?.value).toBeCloseTo(212, 6);
    expect(convertUnits('32°f ke c')?.value).toBeCloseTo(0, 6);
    expect(convertUnits('0 c to k')?.value).toBeCloseTo(273.15, 6);
  });
  it('menolak dimensi berbeda atau unit tak dikenal', () => {
    expect(convertUnits('5 km to kg')).toBeNull();
    expect(convertUnits('5 foo to bar')).toBeNull();
    expect(convertUnits('chrome')).toBeNull();
  });
});
