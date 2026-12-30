# Removes Jarvis. Your data (chats, notes, memory, connections) and his brain stay unless you ask for them to go too:
#   powershell -ExecutionPolicy Bypass -File uninstall.ps1 -All
# An Ollama you installed yourself is never touched. $env:JARVIS_DRY = 1 says what would happen and changes nothing.
param([switch]$All, [switch]$Yes)
$ErrorActionPreference = 'Stop'
$app = $PSScriptRoot; $base = Split-Path -Parent $app; $dry = [bool]$env:JARVIS_DRY

function Say($t) { Write-Host "  $t" }
# A folder is only Jarvis's if his mark is in it, so a copy of this script somewhere else can't remove anything.
if (-not (Test-Path -LiteralPath (Join-Path $base '.jarvis')) -or (Split-Path -Leaf $app) -ne 'app') { Write-Host "This isn't an installed copy of Jarvis, so nothing was removed." -ForegroundColor Yellow; exit 1 }

$go = @('app', 'app.new', 'app.old', 'runtime', 'downloads'); if ($All) { $go += 'data', 'models' }
$list = $go | ForEach-Object { Join-Path $base $_ } | Where-Object { Test-Path -LiteralPath $_ }
Write-Host 'This removes:'; $list | ForEach-Object { Say $_ }; Say 'the Start menu shortcut, and the line that starts him when you sign in'
if ($All) { Write-Host 'That includes everything he has saved: chats, notes, memory and connections. It can''t be undone.' -ForegroundColor Yellow } else { Say "Kept: $(Join-Path $base 'data') and his brain, so he is as you left him if you install him again." }
if ($dry) { Say 'JARVIS_DRY is set, so nothing was changed.'; exit 0 }
if (-not $Yes) { $a = Read-Host 'Type yes to go ahead'; if ($a -ne 'yes') { Say 'Nothing was removed.'; exit 0 } }

$keep = Join-Path $app 'win\keep.ps1'
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine.IndexOf($keep, [StringComparison]::OrdinalIgnoreCase) -ge 0 -and $_.ProcessId -ne $PID } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith("$base\", [StringComparison]::OrdinalIgnoreCase) } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Start-Sleep -Seconds 1
Set-Location -LiteralPath $env:TEMP

Remove-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' -Name 'Jarvis' -ErrorAction SilentlyContinue
$link = Join-Path ([Environment]::GetFolderPath('Programs')) 'Jarvis.lnk'; if (Test-Path -LiteralPath $link) { Remove-Item -LiteralPath $link -Force }
# Windows, or a window that is just closing, can hold a file for a few seconds more, so each folder gets about ten.
$left = @(); $why = ''
foreach ($p in $list) {
  for ($i = 0; Test-Path -LiteralPath $p; $i++) {
    if ($i -ge 15) { $left += $p; break }
    if ($i) { Start-Sleep -Milliseconds 700 }
    try { Remove-Item -LiteralPath $p -Recurse -Force } catch { $why = $_.Exception.Message }
  }
}
if ($All -and -not $left) { Remove-Item -LiteralPath (Join-Path $base '.jarvis') -Force; if (-not (Get-ChildItem -LiteralPath $base -Force)) { Remove-Item -LiteralPath $base -Force } }
if ($left) { Write-Host 'Some files were still in use. Close Jarvis''s window, then delete these yourself:' -ForegroundColor Yellow; $left | ForEach-Object { Say $_ }; if ($why) { Say "($why)" }; exit 1 }
Remove-Item -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Jarvis' -Recurse -Force -ErrorAction SilentlyContinue
Write-Host 'Jarvis is gone. Later, sir.' -ForegroundColor Green
if (-not $Yes) { Start-Sleep -Seconds 3 }
