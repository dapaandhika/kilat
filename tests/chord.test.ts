import { describe, expect, it } from 'vitest';
import { TabChord } from '../src/renderer/chord';

describe('TabChord (Tab / Tab+angka)', () => {
  it('ketukan Tab memutar maju, Shift+Tab mundur', () => {
    const c = new TabChord();
    expect(c.keydown({ key: 'Tab' })).toEqual({ consume: true });
    expect(c.holding).toBe(true);
    expect(c.keyup({ key: 'Tab' })).toEqual({ kind: 'cycle', dir: 1 });
    expect(c.holding).toBe(false);
    c.keydown({ key: 'Tab', shiftKey: true });
    expect(c.keyup({ key: 'Tab', shiftKey: true })).toEqual({ kind: 'cycle', dir: -1 });
  });

  it('Tab ditahan + angka melompat, angkanya ditelan, dan lepas Tab tidak memutar', () => {
    const c = new TabChord();
    c.keydown({ key: 'Tab' });
    expect(c.keydown({ key: '1', code: 'Digit1' })).toEqual({ consume: true, action: { kind: 'jump', n: 1 } });
    expect(c.keydown({ key: '3', code: 'Numpad3' })).toEqual({ consume: true, action: { kind: 'jump', n: 3 } });
    expect(c.keyup({ key: 'Tab' })).toBeUndefined();
  });

  it('Tab+0 = kembali ke Semua; layout tanpa code memakai key', () => {
    const c = new TabChord();
    c.keydown({ key: 'Tab' });
    expect(c.keydown({ key: '0' }).action).toEqual({ kind: 'jump', n: 0 });
  });

  it('angka tanpa Tab ditahan tidak disentuh (tetap diketik)', () => {
    const c = new TabChord();
    expect(c.keydown({ key: '1', code: 'Digit1' })).toEqual({ consume: false });
    // Shift+1 (= "!") pada keyboard US juga tidak dianggap chord tanpa Tab.
    expect(c.keydown({ key: '!', code: 'Digit1', shiftKey: true })).toEqual({ consume: false });
  });

  it('key repeat Tab diabaikan, huruf lain saat Tab ditahan tidak ditelan', () => {
    const c = new TabChord();
    c.keydown({ key: 'Tab' });
    c.keydown({ key: 'Tab', repeat: true });
    c.keydown({ key: 'Tab', repeat: true });
    expect(c.keydown({ key: 'a', code: 'KeyA' })).toEqual({ consume: false });
    expect(c.keyup({ key: 'Tab' })).toEqual({ kind: 'cycle', dir: 1 });
  });

  it('reset (jendela kehilangan fokus) membatalkan tanpa aksi', () => {
    const c = new TabChord();
    c.keydown({ key: 'Tab' });
    c.reset();
    expect(c.keyup({ key: 'Tab' })).toBeUndefined();
    expect(c.keydown({ key: '2', code: 'Digit2' })).toEqual({ consume: false });
  });
});
