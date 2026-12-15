import fs from 'node:fs';
import path from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';
import helperCs from './helper.cs';

/** Skrip PowerShell yang mengompilasi helper C# lalu menjalankan loop permintaannya. */
export function helperScript(cs: string = helperCs): string {
  if (/^'@/m.test(cs)) throw new Error('kode C# tidak boleh punya baris yang diawali \'@');
  return [
    "$ErrorActionPreference = 'Stop'",
    "$code = @'",
    cs,
    "'@",
    'Add-Type -TypeDefinition $code -Language CSharp',
    '[KilatHelper]::Run()',
    '',
  ].join('\r\n');
}

export interface WinInfo { hwnd: number; title: string; pid: number; exe: string; minimized: boolean }
export interface ProcInfo { name: string; pid: number; mem: number; exe: string }

interface Pending { resolve(v: unknown): void; timer: NodeJS.Timeout }

export interface HelperOptions {
  command: string;
  args: (scriptFile: string) => string[];
  scriptFile: string;
  log?: (msg: string) => void;
}

export function windowsPowerShell(): string {
  const root = process.env.SystemRoot || 'C:\\Windows';
  return path.join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
}

/** Satu proses helper yang tetap hidup; permintaan dijawab dalam hitungan milidetik. */
export class WinHelper {
  private proc: ChildProcess | null = null;
  private buf = '';
  private nextId = 1;
  private pending = new Map<number, Pending>();
  private readyWaiters: Array<(ok: boolean) => void> = [];
  private ready = false;
  private stopped = false;
  private restarts: number[] = [];

  constructor(private opts: HelperOptions) {}

  get isReady(): boolean { return this.ready; }

  start(): void {
    this.stopped = false;
    try {
      fs.mkdirSync(path.dirname(this.opts.scriptFile), { recursive: true });
      fs.writeFileSync(this.opts.scriptFile, helperScript());
    } catch (e) { this.log(`gagal menulis skrip helper: ${String(e)}`); return; }
    const proc = spawn(this.opts.command, this.opts.args(this.opts.scriptFile), {
      windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.proc = proc;
    this.buf = '';
    proc.stdout!.setEncoding('utf8');
    proc.stdout!.on('data', (d: string) => this.onData(d));
    proc.stderr!.setEncoding('utf8');
    proc.stderr!.on('data', (d: string) => this.log(`stderr: ${d.trim().slice(0, 500)}`));
    proc.on('error', e => this.log(`tidak bisa dijalankan: ${String(e)}`));
    proc.on('exit', code => this.onExit(proc, code));
  }

  stop(): void {
    this.stopped = true;
    this.proc?.kill();
    this.proc = null;
  }

  /** Tunggu helper siap (kompilasi pertama bisa beberapa detik). */
  waitReady(timeout = 20_000): Promise<boolean> {
    if (this.ready) return Promise.resolve(true);
    return new Promise(resolve => {
      const t = setTimeout(() => resolve(false), timeout);
      this.readyWaiters.push(ok => { clearTimeout(t); resolve(ok); });
    });
  }

  /** Kirim permintaan; null bila gagal, helper belum siap, atau melewati batas waktu. */
  request<T>(op: string, arg = '', timeout = 2000): Promise<T | null> {
    if (!this.ready || !this.proc?.stdin?.writable) return Promise.resolve(null);
    if (!/^[a-z]+$/.test(op) || /[\r\n]/.test(arg)) return Promise.resolve(null);
    const id = this.nextId++;
    return new Promise(resolve => {
      const timer = setTimeout(() => { this.pending.delete(id); resolve(null); }, timeout);
      this.pending.set(id, { resolve: v => resolve(v as T | null), timer });
      this.proc!.stdin!.write(`${id} ${op} ${arg}\n`);
    });
  }

  private onData(chunk: string): void {
    this.buf += chunk;
    let nl: number;
    while ((nl = this.buf.indexOf('\n')) >= 0) {
      const line = this.buf.slice(0, nl).trim();
      this.buf = this.buf.slice(nl + 1);
      if (!line.startsWith('{')) continue;
      let msg: { id: number; ok: boolean; data?: unknown; error?: string };
      try { msg = JSON.parse(line); } catch { continue; }
      if (msg.id === 0) {
        this.ready = true;
        for (const w of this.readyWaiters.splice(0)) w(true);
        continue;
      }
      const p = this.pending.get(msg.id);
      if (!p) continue;
      this.pending.delete(msg.id);
      clearTimeout(p.timer);
      if (!msg.ok) this.log(`permintaan gagal: ${msg.error ?? ''}`);
      p.resolve(msg.ok ? msg.data ?? null : null);
    }
  }

  private onExit(proc: ChildProcess, code: number | null): void {
    if (proc !== this.proc) return;
    this.proc = null;
    this.ready = false;
    for (const [id, p] of this.pending) { clearTimeout(p.timer); p.resolve(null); this.pending.delete(id); }
    for (const w of this.readyWaiters.splice(0)) w(false);
    if (this.stopped) return;
    const now = Date.now();
    this.restarts = this.restarts.filter(t => now - t < 10 * 60_000);
    if (this.restarts.length >= 5) { this.log(`berhenti (kode ${code}); terlalu sering gagal`); return; }
    this.restarts.push(now);
    this.log(`berhenti (kode ${code}); menyalakan ulang`);
    setTimeout(() => { if (!this.stopped) this.start(); }, 1000 * this.restarts.length).unref();
  }

  private log(msg: string): void { (this.opts.log ?? console.warn)(`[kilat] helper: ${msg}`); }
}
