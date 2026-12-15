/** Memilih sumber ikon untuk shortcut .lnk agar yang tampil adalah logo aplikasi, bukan panah shortcut. */

export interface ShortcutInfo { target?: string; icon?: string; iconIndex?: number }

/** Ganti %VAR% dengan nilai env (nama tidak peka huruf besar/kecil, seperti di Windows). */
export function expandEnv(p: string | undefined, env: NodeJS.ProcessEnv): string | undefined {
  if (!p) return undefined;
  const lower = new Map(Object.entries(env).map(([k, v]) => [k.toLowerCase(), v]));
  return p.replace(/%([^%]+)%/g, (m, name: string) => lower.get(name.toLowerCase()) ?? m).replace(/^"|"$/g, '');
}

export function pickIconSource(
  lnkPath: string,
  info: ShortcutInfo | null,
  exists: (p: string) => boolean,
  env: NodeJS.ProcessEnv = process.env,
): string {
  if (!info) return lnkPath;
  const icon = expandEnv(info.icon, env);
  const target = expandEnv(info.target, env);
  const iconOk = !!icon && exists(icon);
  const targetOk = !!target && exists(target);
  // .ico, atau .exe dengan indeks 0: itulah logo yang dipilih pembuat shortcut.
  if (iconOk && (/\.ico$/i.test(icon!) || ((info.iconIndex ?? 0) === 0 && /\.exe$/i.test(icon!)))) return icon!;
  // Ikon di .dll dengan indeks tertentu tidak bisa diambil tepat; target .exe lebih akurat.
  if (targetOk && /\.exe$/i.test(target!)) return target!;
  if (iconOk) return icon!;
  if (targetOk) return target!;
  return lnkPath;
}
