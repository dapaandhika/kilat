# Copot Kilat. Dijalankan terpisah oleh Kilat sesaat sebelum Kilat keluar (lihat src/main/uninstall.ts).
# Menunggu Kilat tertutup, lalu menghapus aplikasinya dan (bila diminta) data pengguna.
# Folder ZIP: hanya file yang tercantum di manifest yang dihapus; file lain milik pengguna tidak disentuh.
param(
  [int]$ParentPid = 0,
  [ValidateSet('nsis', 'portable', 'folder')][string]$Kind,
  [string]$Uninstaller = '',
  [string]$PortableFile = '',
  [string]$AppDir = '',
  [string]$Manifest = '',
  [switch]$RemoveAppDir,
  [switch]$RemoveParentDir,
  [string]$DataDir = '',
  [switch]$DeleteData,
  [string]$StartMenuDir = '',
  [string]$LogFile = '',
  [switch]$Quiet
)

$ErrorActionPreference = 'Continue'
if (-not $LogFile) { $LogFile = Join-Path ([IO.Path]::GetTempPath()) 'kilat-uninstall.log' }
function Log([string]$m) { try { Add-Content -LiteralPath $LogFile -Value ("{0:u}  {1}" -f (Get-Date), $m) } catch {} }
function Remove-IfEmpty([string]$dir) {
  if ($dir -and (Test-Path -LiteralPath $dir -PathType Container) -and -not (Get-ChildItem -LiteralPath $dir -Force | Select-Object -First 1)) {
    Remove-Item -LiteralPath $dir -Force -ErrorAction SilentlyContinue
    Log "folder kosong dihapus: $dir"
  }
}

Log "mulai: kind=$Kind pid=$ParentPid deleteData=$DeleteData"

# 1. Tunggu Kilat keluar (maks. 20 detik), baru hentikan paksa.
if ($ParentPid -gt 0) {
  $p = Get-Process -Id $ParentPid -ErrorAction SilentlyContinue
  if ($p) {
    if (-not $p.WaitForExit(20000)) { Stop-Process -Id $ParentPid -Force -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 500; Log 'Kilat dihentikan paksa' }
  }
  Start-Sleep -Milliseconds 400  # beri waktu Windows melepas kunci file
}

# 2. Hapus aplikasi.
switch ($Kind) {
  'nsis' {
    if ($Uninstaller -and (Test-Path -LiteralPath $Uninstaller)) {
      Log "menjalankan $Uninstaller /S"
      $proc = Start-Process -FilePath $Uninstaller -ArgumentList '/S' -PassThru -Wait -ErrorAction SilentlyContinue
      if ($proc) { Log "uninstaller selesai: $($proc.ExitCode)" }
    } else { Log 'uninstaller tidak ditemukan' }
  }
  'portable' {
    if ($PortableFile -and (Test-Path -LiteralPath $PortableFile -PathType Leaf)) {
      for ($i = 0; $i -lt 10 -and (Test-Path -LiteralPath $PortableFile); $i++) {
        Remove-Item -LiteralPath $PortableFile -Force -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PortableFile) { Start-Sleep -Milliseconds 500 }
      }
      Log "exe portable dihapus: $PortableFile"
    }
  }
  'folder' {
    if (-not ($AppDir -and $Manifest -and (Test-Path -LiteralPath $Manifest -PathType Leaf))) {
      Log 'manifest tidak ada: tidak ada file aplikasi yang dihapus'
      break
    }
    $root = [IO.Path]::GetFullPath($AppDir).TrimEnd([IO.Path]::DirectorySeparatorChar, [IO.Path]::AltDirectorySeparatorChar)
    $lines = Get-Content -LiteralPath $Manifest | ForEach-Object { $_.Trim() } | Where-Object { $_ }
    # Manifest rusak (path absolut atau "..") = tidak ada yang dihapus sama sekali.
    $bad = $lines | Where-Object { $_ -match '^[\\/]' -or $_ -match '^[A-Za-z]:' -or ($_ -split '[\\/]+') -contains '..' }
    if ($bad) { Log "manifest ditolak: $($bad | Select-Object -First 1)"; break }
    $dirs = New-Object System.Collections.Generic.HashSet[string]
    foreach ($rel in $lines) {
      $parts = $rel -split '[\\/]+'
      $full = $root
      foreach ($part in $parts) { $full = Join-Path $full $part }
      if (-not $full.StartsWith($root + [IO.Path]::DirectorySeparatorChar)) { continue }
      for ($i = 0; $i -lt 6 -and (Test-Path -LiteralPath $full -PathType Leaf); $i++) {
        Remove-Item -LiteralPath $full -Force -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $full) { Start-Sleep -Milliseconds 400 }
      }
      $d = Split-Path -Parent $full
      while ($d -and $d.Length -gt $root.Length) { [void]$dirs.Add($d); $d = Split-Path -Parent $d }
    }
    Log "file aplikasi dihapus: $($lines.Count)"
    # Folder yang kini kosong, dari yang terdalam.
    foreach ($d in ($dirs | Sort-Object Length -Descending)) { Remove-IfEmpty $d }
    if ($RemoveAppDir) { Remove-IfEmpty $root }
    if ($RemoveParentDir) { Remove-IfEmpty (Split-Path -Parent $root) }
  }
}

# 3. Pintasan Start Menu (installer NSIS menghapus miliknya sendiri).
if ($Kind -ne 'nsis' -and $StartMenuDir) {
  $lnk = Join-Path $StartMenuDir 'Kilat.lnk'
  if (Test-Path -LiteralPath $lnk) { Remove-Item -LiteralPath $lnk -Force -ErrorAction SilentlyContinue; Log 'pintasan Start Menu dihapus' }
}

# 4. Data pengguna (pengaturan, catatan, riwayat clipboard, timer, indeks).
# Pengaman: hanya folder data milik Kilat (nama folder "Kilat") yang boleh dihapus.
if ($DeleteData -and $DataDir -and (Split-Path -Leaf $DataDir) -ne 'Kilat') { Log "folder data ditolak: $DataDir"; $DeleteData = $false }
if ($DeleteData -and $DataDir -and (Test-Path -LiteralPath $DataDir -PathType Container)) {
  for ($i = 0; $i -lt 6 -and (Test-Path -LiteralPath $DataDir); $i++) {
    Remove-Item -LiteralPath $DataDir -Recurse -Force -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $DataDir) { Start-Sleep -Milliseconds 500 }
  }
  Log "data dihapus: $DataDir"
}

Log 'selesai'

# 5. Beri tahu pengguna, lalu hapus skrip ini.
if (-not $Quiet) {
  try {
    Add-Type -AssemblyName System.Windows.Forms -ErrorAction Stop
    [void][System.Windows.Forms.MessageBox]::Show('Kilat sudah dicopot dari komputer ini.', 'Copot Kilat', 'OK', 'Information')
  } catch {}
}
try { Remove-Item -LiteralPath $PSCommandPath -Force -ErrorAction SilentlyContinue } catch {}
