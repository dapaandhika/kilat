/**
 * Pintasan Tab ala Spotlight, sebagai mesin keadaan kecil tanpa DOM (agar bisa diuji unit).
 *
 * - Ketukan Tab (tekan lalu lepas tanpa angka) = kategori berikutnya; Shift+Tab = sebelumnya.
 * - Tab ditahan + angka 1..9 = langsung ke kategori ke-N; Tab+0 = kembali ke Semua.
 *   Angka itu tidak boleh masuk ke kotak pencarian.
 * - Tab yang berulang karena ditahan (key repeat) diabaikan.
 * - Jendela kehilangan fokus saat Tab ditahan: keadaan direset tanpa aksi.
 */

export type ChordAction = { kind: 'cycle'; dir: 1 | -1 } | { kind: 'jump'; n: number };

export interface KeyLike { key: string; code?: string; shiftKey?: boolean; repeat?: boolean }

export class TabChord {
  private down = false;
  private shift = false;
  private used = false;

  /** Tab sedang ditahan. */
  get holding(): boolean { return this.down; }

  /** keydown: `consume` = panggil preventDefault; `action` = yang harus dijalankan sekarang. */
  keydown(e: KeyLike): { consume: boolean; action?: ChordAction } {
    if (e.key === 'Tab') {
      if (!this.down && !e.repeat) { this.down = true; this.shift = !!e.shiftKey; this.used = false; }
      return { consume: true };
    }
    if (this.down) {
      const m = /^(?:Digit|Numpad)(\d)$/.exec(e.code ?? '') ?? (/^\d$/.test(e.key) ? [e.key, e.key] : null);
      if (m) {
        this.used = true;
        return { consume: true, action: { kind: 'jump', n: Number(m[1]) } };
      }
    }
    return { consume: false };
  }

  /** keyup: melepas Tab tanpa angka = putar kategori. */
  keyup(e: KeyLike): ChordAction | undefined {
    if (e.key !== 'Tab' || !this.down) return undefined;
    const act: ChordAction | undefined = this.used ? undefined : { kind: 'cycle', dir: this.shift ? -1 : 1 };
    this.reset();
    return act;
  }

  reset(): void { this.down = false; this.shift = false; this.used = false; }
}
