# Installs, checks and removes Jarvis as an ordinary person: an account without administrator rights, in the usual folder.
# Only for a test machine that is thrown away afterwards: it adds an account, with a password nobody sees. Run by .github/workflows/windows.yml.
param([Parameter(Mandatory = $true)][string]$From)
$ErrorActionPreference = 'Stop'
$name = 'jarvistest'; $share = Join-Path $env:PUBLIC 'jarvis-check'; New-Item -ItemType Directory -Path "$share\from" -Force | Out-Null
Get-ChildItem -LiteralPath $From -Force | Where-Object { $_.Name -notin 'node_modules', '.git', 'shots' } | Copy-Item -Destination "$share\from" -Recurse -Force
& icacls.exe $share /grant '*S-1-5-32-545:(OI)(CI)M' /T /Q | Out-Null
@'
$share = $PSScriptRoot; Start-Transcript -Path "$share\out.txt" | Out-Null; $why = ''
try {
  $me = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
  if ($me.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'this account is an administrator' }
  $env:LOCALAPPDATA = [Environment]::GetFolderPath('LocalApplicationData'); $env:APPDATA = [Environment]::GetFolderPath('ApplicationData'); $env:USERPROFILE = [Environment]::GetFolderPath('UserProfile')
  $env:TEMP = Join-Path $env:LOCALAPPDATA 'Temp'; $env:TMP = $env:TEMP; New-Item -ItemType Directory $env:TEMP -Force | Out-Null
  $env:JARVIS_HOME = ''; $env:JARVIS_FROM = "$share\from"; $env:JARVIS_NO_BRAIN = '1'; $env:JARVIS_QUIET = '1'; $env:JARVIS_HUB = 'http://127.0.0.1:1'; $env:JARVIS_OLLAMA = 'http://127.0.0.1:1'
  $base = Join-Path $env:LOCALAPPDATA 'Jarvis'; "account: $env:USERNAME, folder: $base"
  $ps = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
  & $ps -NoProfile -ExecutionPolicy Bypass -File "$share\from\install.ps1"; if ($LASTEXITCODE) { throw 'the installer stopped' }
  $s = Invoke-RestMethod http://127.0.0.1:4477/api/state -UseBasicParsing -TimeoutSec 5; if (-not $s.settings.can.tab) { throw "no helper: $($s.settings.trouble)" }
  $up = $false; for ($i = 0; $i -lt 20 -and -not $up; $i++) { Start-Sleep 1; $up = [bool](Get-CimInstance Win32_Process -Filter "Name='JarvisHelper.exe'" | Where-Object { $_.CommandLine -like '*--tab*' }) }; if (-not $up) { throw 'the tab is not running' }
  if (-not (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' -Name Jarvis -ErrorAction SilentlyContinue)) { throw 'he would not start at sign-in' }
  if (-not (Test-Path (Join-Path ([Environment]::GetFolderPath('Programs')) 'Jarvis.lnk'))) { throw 'he is not in the Start menu' }
  & $ps -NoProfile -ExecutionPolicy Bypass -File "$base\app\uninstall.ps1" -All -Yes; if ($LASTEXITCODE) { throw 'the uninstaller stopped' }
  if (Test-Path $base) { throw 'something was left behind' }
} catch { $why = "$_" }
Stop-Transcript | Out-Null; Set-Content "$share\result.txt" $(if ($why) { "no: $why" } else { 'ok' })
'@ | Set-Content -LiteralPath "$share\run.ps1" -Encoding ASCII

$bytes = New-Object byte[] 24; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes); $secret = ConvertTo-SecureString ('Aa1!' + [Convert]::ToBase64String($bytes)) -AsPlainText -Force
New-LocalUser -Name $name -Password $secret -AccountNeverExpires | Out-Null; Add-LocalGroupMember -SID 'S-1-5-32-545' -Member $name -ErrorAction SilentlyContinue
$who = New-Object Management.Automation.PSCredential("$env:COMPUTERNAME\$name", $secret)
Start-Process -FilePath "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -Credential $who -LoadUserProfile -WorkingDirectory $share -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "$share\run.ps1"
for ($i = 0; $i -lt 300 -and -not (Test-Path "$share\result.txt"); $i++) { Start-Sleep -Seconds 1 }
if (Test-Path "$share\out.txt") { Get-Content "$share\out.txt" | Where-Object { $_ -and $_ -notmatch '^(\*+|Windows PowerShell transcript|Host Application|Process ID|PS\w+|Machine|Configuration|Run ?As|BuildVersion|CLRVersion|WSMan|Serialization)' } | ForEach-Object { "  $_" } }
$r = if (Test-Path "$share\result.txt") { (Get-Content "$share\result.txt" -Raw).Trim() } else { 'no: nothing came back within five minutes' }
"result: $r"; if ($r -ne 'ok') { throw $r }
