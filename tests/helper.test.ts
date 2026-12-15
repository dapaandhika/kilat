import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { WinHelper, helperScript } from '../src/main/win/helper';

function hasPwsh(): boolean {
  try { execFileSync('pwsh', ['-NoProfile', '-Command', '1'], { stdio: 'ignore' }); return true; } catch { return false; }
}

describe('helperScript', () => {
  it('membungkus kode C# dalam here-string dan menjalankan loop', () => {
    const s = helperScript('public static class X {}');
    expect(s).toContain("$code = @'\r\npublic static class X {}\r\n'@");
    expect(s).toContain('[KilatHelper]::Run()');
  });
  it('menolak kode yang bisa menutup here-string', () => {
    expect(() => helperScript("x\n'@\nRemove-Item")).toThrow();
  });
});

// Protokol diuji dengan PowerShell 7 di Linux: Add-Type mengompilasi kode yang sama;
// panggilan Win32 gagal di Linux dan harus dilaporkan sebagai error, bukan membuat helper mati.
describe.runIf(hasPwsh())('WinHelper (pwsh)', () => {
  it('siap, menjawab ping, melaporkan error, dan tetap hidup', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kilat-helper-'));
    const logs: string[] = [];
    const h = new WinHelper({
      command: 'pwsh', args: f => ['-NoProfile', '-NonInteractive', '-File', f],
      scriptFile: path.join(dir, 'helper.ps1'), log: m => logs.push(m),
    });
    h.start();
    try {
      expect(await h.waitReady(60_000)).toBe(true);
      expect(await h.request('ping')).toBe('pong');
      expect(await h.request('windows', '0', 5000)).toBeNull(); // user32 tidak ada di Linux
      expect(logs.join('\n')).toMatch(/permintaan gagal/);
      expect(await h.request('nope')).toBeNull();
      expect(await h.request('ping')).toBe('pong');
      // Daftar proses memakai API .NET yang juga ada di Linux: JSON harus valid dan berisi proses pwsh.
      const procs = await h.request<Array<{ name: string; pid: number; mem: number; exe: string }>>('procs', '', 10_000);
      expect(Array.isArray(procs)).toBe(true);
      expect(procs!.some(p => p.name === 'pwsh' && p.pid > 0 && p.mem > 0)).toBe(true);
      // Argumen jahat tidak pernah dikirim.
      expect(await h.request('focus', '1\n2 procs')).toBeNull();
      expect(await h.request('Bad-Op')).toBeNull();
    } finally {
      h.stop();
    }
  }, 90_000);
});
