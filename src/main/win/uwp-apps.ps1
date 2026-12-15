# Daftar aplikasi Start (UWP/Store) beserta path logonya. Kompatibel Windows PowerShell 5.1.
# Keluaran: JSON [{ Name, AppID, Logo }] di stdout (UTF-8).
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$pkgs = @{}
foreach ($p in Get-AppxPackage) {
  if ($p.InstallLocation) { $pkgs[$p.PackageFamilyName] = $p.InstallLocation }
}

# Urutan varian logo yang disukai: tanpa pelat warna dulu, lalu ukuran yang pas.
$prefs = @(
  'targetsize-48_altform-unplated', 'targetsize-48_altform-lightunplated',
  'targetsize-32_altform-unplated', 'targetsize-64_altform-unplated',
  'targetsize-48', 'targetsize-32', 'targetsize-64',
  'scale-200', 'scale-150', 'scale-125', 'scale-100'
)

function Find-Logo([string]$root, [string]$rel) {
  if (-not $rel) { return $null }
  $full = Join-Path $root $rel
  $folder = Split-Path $full -Parent
  if (-not (Test-Path -LiteralPath $folder)) { return $null }
  $base = [System.IO.Path]::GetFileNameWithoutExtension($full)
  $ext = [System.IO.Path]::GetExtension($full)
  $files = @(Get-ChildItem -LiteralPath $folder -File | Where-Object {
    $_.Name.StartsWith($base + '.', [System.StringComparison]::OrdinalIgnoreCase) -and $_.Name -notlike '*contrast*'
  })
  foreach ($q in $prefs) {
    foreach ($f in $files) {
      if ($f.Name -like ('*.' + $q + $ext)) { return $f.FullName }
    }
  }
  if (Test-Path -LiteralPath $full) { return $full }
  if ($files.Count -gt 0) { return $files[0].FullName }
  return $null
}

$manifests = @{}
$result = New-Object System.Collections.ArrayList
foreach ($a in Get-StartApps) {
  $id = [string]$a.AppID
  $logo = $null
  $bang = $id.IndexOf('!')
  if ($bang -gt 0) {
    $fam = $id.Substring(0, $bang)
    $appId = $id.Substring($bang + 1)
    $loc = $pkgs[$fam]
    if ($loc) {
      if (-not $manifests.ContainsKey($loc)) {
        $mf = Join-Path $loc 'AppxManifest.xml'
        $doc = $null
        if (Test-Path -LiteralPath $mf) { $doc = New-Object System.Xml.XmlDocument; $doc.Load($mf) }
        $manifests[$loc] = $doc
      }
      $doc = $manifests[$loc]
      if ($doc) {
        foreach ($app in $doc.GetElementsByTagName('Application')) {
          if ($app.GetAttribute('Id') -ne $appId) { continue }
          foreach ($child in $app.ChildNodes) {
            if ($child.LocalName -eq 'VisualElements') {
              foreach ($attr in @('Square44x44Logo', 'Square30x30Logo', 'SmallLogo', 'Square150x150Logo')) {
                $logo = Find-Logo $loc $child.GetAttribute($attr)
                if ($logo) { break }
              }
            }
          }
          break
        }
      }
    }
  }
  [void]$result.Add([pscustomobject]@{ Name = [string]$a.Name; AppID = $id; Logo = $logo })
}
ConvertTo-Json -InputObject @($result) -Compress -Depth 3
