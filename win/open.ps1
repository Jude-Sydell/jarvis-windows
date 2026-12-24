# Opens Jarvis's window, and starts him first if he isn't running. This is what the Start menu shortcut runs.
$app = Split-Path -Parent $PSScriptRoot; $data = Join-Path (Split-Path -Parent $app) 'data'; $url = 'http://localhost:4477/'
# By number: asked for localhost, Windows tries another address first and loses two seconds every time.
function Test-Up { try { Invoke-RestMethod -Uri 'http://127.0.0.1:4477/api/setup' -TimeoutSec 2 -UseBasicParsing | Out-Null; return $true } catch { return $false } }
if (-not (Test-Up)) {
  Start-Process -FilePath "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -WindowStyle Hidden -ArgumentList '-NoProfile', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', "`"$PSScriptRoot\keep.ps1`""
  for ($i = 0; $i -lt 40 -and -not (Test-Up); $i++) { Start-Sleep -Milliseconds 500 }
}
$window = Join-Path $data 'window'; $helper = Join-Path $PSScriptRoot 'JarvisHelper.exe'
if (Test-Path -LiteralPath $helper) { try { Start-Process -FilePath $helper -ArgumentList '--open', '4477', "`"$window`""; return } catch { } }
$edge = foreach ($root in ${env:ProgramFiles(x86)}, $env:ProgramFiles, $env:LOCALAPPDATA) { if ($root) { foreach ($tail in 'Microsoft\Edge\Application\msedge.exe', 'Google\Chrome\Application\chrome.exe') { $f = Join-Path $root $tail; if (Test-Path -LiteralPath $f) { $f } } } }
if ($edge) { Start-Process -FilePath @($edge)[0] -ArgumentList "--app=$url", "--user-data-dir=`"$window`"", '--no-first-run', '--no-default-browser-check', '--autoplay-policy=no-user-gesture-required' } else { Start-Process $url }
