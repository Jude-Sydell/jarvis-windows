# Installs Jarvis for the person signed in. No administrator rights, and nothing outside one folder except
# a Start menu shortcut, one line that starts him when you sign in, and his entry in Settings, Apps.
#
#   irm https://raw.githubusercontent.com/Jude-Sydell/jarvis-windows/main/install.ps1 | iex
#
# Safe to run again: it updates Jarvis and keeps your data. If the new version doesn't start, the old one is put back.
# Set these first to change what it does:
#   $env:JARVIS_DRY  = 1            say what would happen and change nothing
#   $env:JARVIS_HOME = 'D:\Jarvis'  another folder
#   $env:JARVIS_FROM = 'C:\code'    install from a folder on this PC instead of the download
#   $env:JARVIS_NO_BRAIN = 1        leave Ollama out
# JARVIS_AUTO is how Jarvis updates himself (update.mjs): the same steps, with nothing opened, no Ollama added, and what happened kept in data\update.log.
# This file is plain ASCII on purpose: Windows PowerShell 5.1 misreads anything else.

function Install-Jarvis {
  $ErrorActionPreference = 'Stop'
  $repo = 'Jude-Sydell/jarvis-windows'
  # The version this file brings, the same as in package.json. Jarvis reads it here to know there is a new one, so publish the download before this file.
  $release = '0.3.0'; $auto = [bool]$env:JARVIS_AUTO
  $dry = [bool]$env:JARVIS_DRY
  $base = if ($env:JARVIS_HOME) { [IO.Path]::GetFullPath($env:JARVIS_HOME).TrimEnd('\') } else { Join-Path $env:LOCALAPPDATA 'Jarvis' }
  $port = 4477
  $app = Join-Path $base 'app'; $data = Join-Path $base 'data'; $runtime = Join-Path $base 'runtime'; $down = Join-Path $base 'downloads'; $marker = Join-Path $base '.jarvis'

  # Fixed versions with their checksums, so what arrives is what was chosen.
  $nodeVersion = 'v24.24.0'
  $nodeSum = @{ x64 = '97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc'; arm64 = 'e182bd1026a6811c5ef22d8380dcc0bbb78006f752ee911f830f9b418e0da22f' }
  $ollamaVersion = 'v0.40.23'; $ollamaLeast = [version]'0.22.0'
  $ollamaSum = @{ x64 = 'c43626a8ce01eb4c7b87cc2feca472871ce4acf040c8a3ddccde176e02af8358'; arm64 = '274c63f91e61f598dd20fd5f406e2e7ffccc02359315f4148b95fa736f57effd' }

  function Say($t) { Write-Host "  $t" }
  function Step($n, $t) { Write-Host ''; Write-Host "$n of 5  $t" -ForegroundColor Cyan }
  function Fail($t) { throw "Jarvis: $t" }
  function Answers($url) { try { return Invoke-RestMethod -Uri $url -TimeoutSec 3 -UseBasicParsing } catch { return $null } }

  # Picks up where it left off, and nothing is used until its checksum matches.
  function Get-Checked($url, $file, $sum) {
    if ((Test-Path -LiteralPath $file) -and (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -eq $sum) { return }
    $part = "$file.part"
    if ((Test-Path -LiteralPath $part) -and (Get-FileHash -LiteralPath $part -Algorithm SHA256).Hash -eq $sum) { Move-Item -LiteralPath $part -Destination $file -Force; return }
    $code = & curl.exe --fail --location --proto '=https' --retry 5 --retry-delay 2 --continue-at - --progress-bar --write-out '%{http_code}' --output $part $url
    # Only when the site can't carry on from the part that is here; after any other trouble the part is kept.
    if (($LASTEXITCODE -in 33, 36 -or ($LASTEXITCODE -ne 0 -and "$code" -match '416$')) -and (Test-Path -LiteralPath $part)) { Remove-Item -LiteralPath $part -Force; & curl.exe --fail --location --proto '=https' --retry 5 --progress-bar --output $part $url }
    if ($LASTEXITCODE -ne 0) { Fail "the download stopped ($url). Check your internet and run this again; it carries on from there." }
    if ((Get-FileHash -LiteralPath $part -Algorithm SHA256).Hash -ne $sum) { Remove-Item -LiteralPath $part -Force; Fail "a download arrived damaged ($url). Run this again." }
    Move-Item -LiteralPath $part -Destination $file -Force
  }
  function Expand-Zip($zip, $to) {
    if (Test-Path -LiteralPath $to) { Remove-Item -LiteralPath $to -Recurse -Force }
    New-Item -ItemType Directory -Path $to -Force | Out-Null
    & "$env:SystemRoot\System32\tar.exe" -xf $zip -C $to
    if ($LASTEXITCODE -ne 0) { Fail "couldn't unpack $zip" }
  }
  # Only programs that live inside Jarvis's own folder, and the keeper that starts them.
  function Stop-Jarvis {
    $keep = Join-Path $app 'win\keep.ps1'
    Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine.IndexOf($keep, [StringComparison]::OrdinalIgnoreCase) -ge 0 -and $_.ProcessId -ne $PID } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith("$base\", [StringComparison]::OrdinalIgnoreCase) } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    Start-Sleep -Milliseconds 800
  }
  function Start-Keeper {
    Start-Process -FilePath "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -WindowStyle Hidden -ArgumentList '-NoProfile', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', "`"$(Join-Path $app 'win\keep.ps1')`""
  }
  # Windows can hold on to a folder for a moment after what ran from it has stopped.
  function Move-Folder($from, $to) {
    for ($i = 0; ; $i++) { try { Move-Item -LiteralPath $from -Destination $to; return } catch { if ($i -ge 12) { throw }; Start-Sleep -Milliseconds 700 } }
  }
  function Test-Up($seconds) {
    for ($i = 0; $i -lt $seconds; $i++) { if (Answers "http://127.0.0.1:$port/api/setup") { return $true }; Start-Sleep -Seconds 1 }
    return $false
  }

  Write-Host ''; Write-Host 'Jarvis for Windows' -ForegroundColor White

  # ---- is this PC all right for it ----
  if ($env:OS -ne 'Windows_NT') { Fail 'this is for Windows. The Mac version is at github.com/Jude-Sydell/jarvis' }
  $build = [Environment]::OSVersion.Version.Build
  if ($build -lt 19045) { Fail 'this needs Windows 10 version 22H2 or Windows 11. Update Windows, then run this again.' }
  $cpu = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
  $arch = switch ($cpu) { 'AMD64' { 'x64' } 'ARM64' { 'arm64' } default { Fail 'this needs a 64-bit PC.' } }
  if ($ExecutionContext.SessionState.LanguageMode -ne 'FullLanguage') { Fail 'this PC only allows approved scripts, so Jarvis can''t be installed. If someone else manages it, ask them.' }
  if (([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { Say 'You don''t need an administrator window for this. Carrying on, for the account you are in now.' }
  if ($base.Length -lt 6 -or $base -eq $env:USERPROFILE -or $base -eq $env:LOCALAPPDATA) { Fail "$base isn't a folder of its own. Choose another with JARVIS_HOME." }
  if ((Test-Path -LiteralPath $base) -and -not (Test-Path -LiteralPath $marker) -and (Get-ChildItem -LiteralPath $base -Force | Select-Object -First 1)) { Fail "$base already has other things in it, so I left it alone. Choose another folder with JARVIS_HOME." }
  $update = Test-Path -LiteralPath (Join-Path $app 'server.mjs')
  if ($auto -and -not $update) { Fail "there is no Jarvis in $base to update." }
  if ($auto) { try { Start-Transcript -LiteralPath (Join-Path $data 'update.log') -Force | Out-Null } catch { } }

  $brain = $null; $ownBrain = Join-Path $runtime 'ollama\ollama.exe'
  if (-not $env:JARVIS_NO_BRAIN) {
    $brain = Answers 'http://127.0.0.1:11434/api/version'
    if ($brain -and [version](($brain.version -split '-')[0]) -lt $ollamaLeast) { Fail "Ollama on this PC is version $($brain.version), which is too old for Jarvis. Update it from ollama.com, then run this again." }
  }
  $needBrain = -not $env:JARVIS_NO_BRAIN -and -not $auto -and -not $brain -and -not (Test-Path -LiteralPath $ownBrain)

  $free = (Get-PSDrive -Name $base.Substring(0, 1)).Free / 1GB
  $need = if ($update) { 2 } elseif ($env:JARVIS_NO_BRAIN) { 4 } elseif ($needBrain) { 18 } else { 12 }
  if ($free -lt $need) { Fail ("there is {0:N0} GB free on that drive and Jarvis needs about {1}. Free some up, then run this again." -f $free, $need) }
  $memory = (Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB
  if ($memory -lt 15) { Say ("This PC has {0:N0} GB of memory. Jarvis is made for 16 or more, so his answers may be slow." -f $memory) }
  if (-not $update) { foreach ($p in $port, ($port + 1)) { if (Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue) { Fail "another program is using port $p, which Jarvis needs. Close it, then run this again." } } }

  Say "Folder: $base"
  Say $(if ($update) { 'Jarvis is already here, so this updates him. Your data stays as it is.' } else { 'This is a new install.' })
  Say $(if ($env:JARVIS_NO_BRAIN) { 'Ollama: left out, as you asked.' } elseif ($brain) { "Ollama: using the one already running (version $($brain.version))." } elseif ($needBrain) { 'Ollama: Jarvis gets a copy of his own (up to 1.8 GB to download).' } else { 'Ollama: Jarvis already has his own copy.' })
  if ($dry) { Say 'That is all for now: JARVIS_DRY is set, so nothing was changed.'; return }

  New-Item -ItemType Directory -Path $base, $down, $runtime, $data -Force | Out-Null
  Set-Content -LiteralPath $marker -Value 'This folder belongs to Jarvis.' -Encoding ASCII

  # ---- 1 ----
  Step 1 'Getting what Jarvis runs on'
  $node = Join-Path $runtime 'node'; $nodeName = "node-$nodeVersion-win-$arch"
  if (-not ((Test-Path -LiteralPath "$node\node.exe") -and (& "$node\node.exe" --version) -eq $nodeVersion)) {
    $zip = Join-Path $down "$nodeName.zip"
    Get-Checked "https://nodejs.org/dist/$nodeVersion/$nodeName.zip" $zip $nodeSum[$arch]
    # Put in place at the last step, so a Jarvis that is running now isn't disturbed until everything else is ready.
    Expand-Zip $zip "$runtime\node.new"; $node = "$runtime\node.new\$nodeName"
  }
  Say "Node.js $nodeVersion"

  # ---- 2 ----
  Step 2 'Getting Jarvis'
  $new = Join-Path $base 'app.new'; $old = Join-Path $base 'app.old'
  if (Test-Path -LiteralPath $new) { Remove-Item -LiteralPath $new -Recurse -Force }
  if ($env:JARVIS_FROM) {
    New-Item -ItemType Directory -Path $new -Force | Out-Null
    Get-ChildItem -LiteralPath $env:JARVIS_FROM -Force | Where-Object { $_.Name -notin 'node_modules', 'data', '.git' } | Copy-Item -Destination $new -Recurse -Force
  } else {
    $zip = Join-Path $down 'jarvis-windows.zip'; $from = "https://github.com/$repo/releases/latest/download/jarvis-windows.zip"
    $sum = ((& curl.exe --fail --silent --show-error --location --proto '=https' --retry 5 "$from.sha256") -join '').Trim().Split(' ')[0]
    if ($LASTEXITCODE -ne 0 -or $sum -notmatch '^[0-9a-fA-F]{64}$') { Fail 'the download page didn''t answer. Try again in a few minutes.' }
    Get-Checked $from $zip $sum; Expand-Zip $zip $new
  }
  if (-not (Test-Path -LiteralPath "$new\server.mjs")) { Fail 'that copy of Jarvis is not complete.' }
  $version = (Get-Content -LiteralPath "$new\package.json" -Raw | ConvertFrom-Json).version
  if ($auto -and $version -ne $release) { Fail "the download is version $version and not $release yet, so nothing was changed." }
  $path = $env:Path; $env:Path = "$node;$path"
  try {
    Push-Location -LiteralPath $new
    # The versions and checksums of every part are fixed in package-lock.json. None of their own install scripts are run.
    & "$node\npm.cmd" ci --omit=dev --ignore-scripts --no-audit --no-fund --loglevel=error
    if ($LASTEXITCODE -ne 0) { Fail 'some of his parts didn''t download. Check your internet and run this again.' }
  } finally { Pop-Location; $env:Path = $path }

  # ---- 3 ----
  Step 3 'Building the helper'
  # Compiled here, from the source in win\JarvisHelper.cs, by the compiler that is part of Windows.
  $exe = Join-Path $new 'win\JarvisHelper.exe'; $helper = $false
  $net = @("$env:SystemRoot\Microsoft.NET\Framework64\v4.0.30319", "$env:SystemRoot\Microsoft.NET\Framework\v4.0.30319") | Where-Object { Test-Path -LiteralPath "$_\csc.exe" } | Select-Object -First 1
  if ($net) {
    & "$net\csc.exe" /nologo /target:winexe /platform:anycpu /optimize+ "/out:$exe" "/win32manifest:$new\win\JarvisHelper.manifest" "/lib:$net\WPF" /r:System.dll /r:System.Core.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll /r:System.Web.Extensions.dll /r:System.Speech.dll "$new\win\JarvisHelper.cs"
    if ($LASTEXITCODE -eq 0 -and (Test-Path -LiteralPath $exe)) { try { $helper = (Start-Process -FilePath $exe -ArgumentList '--check' -Wait -PassThru).ExitCode -eq 0 } catch { $helper = $false } }
  }
  if ($helper) { Say 'Ready: the drop-down tab, the shortcut and "Hey Jarvis" will work.' }
  else {
    if (Test-Path -LiteralPath $exe) { Remove-Item -LiteralPath $exe -Force -ErrorAction SilentlyContinue }
    Say 'Windows wouldn''t run the helper, so the drop-down tab and "Hey Jarvis" are off. Smart App Control does this to programs it doesn''t know.'
    Say 'Everything else works, talking to him in his own window included.'
  }

  # ---- 4 ----
  Step 4 'Getting Ollama, which runs his brain'
  if ($needBrain) {
    $kind = if ($arch -eq 'arm64') { 'arm64' } else { 'amd64' }; $zip = Join-Path $down "ollama-$ollamaVersion-$kind.zip"
    Get-Checked "https://github.com/ollama/ollama/releases/download/$ollamaVersion/ollama-windows-$kind.zip" $zip $ollamaSum[$arch]
    Expand-Zip $zip "$runtime\ollama"; Remove-Item -LiteralPath $zip -Force; Say "Ollama $ollamaVersion"
  } else { Say 'Nothing to do.' }

  # ---- 5 ----
  Step 5 'Starting Jarvis'
  # The old copy and its Node.js are moved aside, not deleted, until the new ones answer.
  $oldNode = Join-Path $runtime 'node.old'; $up = $false
  foreach ($p in $old, $oldNode) { if (Test-Path -LiteralPath $p) { Remove-Item -LiteralPath $p -Recurse -Force } }
  Stop-Jarvis
  try {
    if ($node -ne "$runtime\node") {
      if (Test-Path -LiteralPath "$runtime\node") { Move-Folder "$runtime\node" $oldNode }
      Move-Folder $node "$runtime\node"
    }
    if (Test-Path -LiteralPath $app) { Move-Folder $app $old }
    Move-Folder $new $app
    Start-Keeper; $up = Test-Up 60
  } catch { Say $_.Exception.Message }
  if (-not $up) {
    Stop-Jarvis
    $log = Join-Path $data 'jarvis.log'; if (Test-Path -LiteralPath $log) { Write-Host ''; Get-Content -LiteralPath $log -Tail 12 -Encoding UTF8 | ForEach-Object { Say $_ } }
    if ($update) {
      foreach ($pair in @($old, $app), @($oldNode, "$runtime\node")) {
        if (Test-Path -LiteralPath $pair[0]) { if (Test-Path -LiteralPath $pair[1]) { Remove-Item -LiteralPath $pair[1] -Recurse -Force }; Move-Folder $pair[0] $pair[1] }
      }
      Start-Keeper
      Fail 'the new version didn''t start, so I put the old one back. Your data is as it was.'
    }
    Fail "he didn't start. The lines above say why; the whole log is $log"
  }
  foreach ($p in $old, $oldNode, "$runtime\node.new", $down) { if (Test-Path -LiteralPath $p) { Remove-Item -LiteralPath $p -Recurse -Force -ErrorAction SilentlyContinue } }

  # Starts when you sign in. Turn it off any time in Settings, Apps, Startup. What you took away yourself isn't put back when he updates himself.
  $ps = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
  $run = "`"$ps`" -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$app\win\keep.ps1`""
  $signIn = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
  if (-not (Test-Path -Path $signIn)) { New-Item -Path $signIn | Out-Null } # a new account has none until something needs it
  if ($auto -and -not (Get-ItemProperty -Path $signIn -Name 'Jarvis' -ErrorAction SilentlyContinue)) { Say 'He doesn''t start when you sign in, and that stays so.' }
  elseif ($run.Length -le 260) { Set-ItemProperty -Path $signIn -Name 'Jarvis' -Value $run } else { Say 'That folder''s name is too long for Windows to start him when you sign in. Open him from the Start menu instead.' }

  # The shortcut opens the window through a small script, which also starts Jarvis if he isn't running.
  $lnk = Join-Path ([Environment]::GetFolderPath('Programs')) 'Jarvis.lnk'; $link = (New-Object -ComObject WScript.Shell).CreateShortcut($lnk)
  $link.TargetPath = $ps; $link.Arguments = "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$app\win\open.ps1`""; $link.WorkingDirectory = $base; $link.WindowStyle = 7; $link.Description = 'Jarvis'
  if (Test-Path -LiteralPath "$app\win\jarvis.ico") { $link.IconLocation = "$app\win\jarvis.ico" }
  if (-not $auto -or (Test-Path -LiteralPath $lnk)) { $link.Save() }

  $entry = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Jarvis'; New-Item -Path $entry -Force | Out-Null
  foreach ($v in @{ DisplayName = 'Jarvis'; DisplayVersion = $version; Publisher = 'Jude Sydell'; InstallLocation = $base; UninstallString = "`"$ps`" -NoProfile -ExecutionPolicy Bypass -File `"$app\uninstall.ps1`"" }.GetEnumerator()) { Set-ItemProperty -Path $entry -Name $v.Key -Value $v.Value }
  Set-ItemProperty -Path $entry -Name 'NoModify' -Value 1 -Type DWord; Set-ItemProperty -Path $entry -Name 'NoRepair' -Value 1 -Type DWord

  if ($auto) { Say "Updated to version $version."; return }
  # In a PowerShell of its own, because a PC's usual settings don't let this one run script files.
  if (-not $env:JARVIS_QUIET) { Start-Process -FilePath $ps -WindowStyle Hidden -ArgumentList '-NoProfile', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', "`"$app\win\open.ps1`"" }
  Write-Host ''; Write-Host 'Jarvis is ready.' -ForegroundColor Green
  Say 'He is in the Start menu. His voice and his brain (about 8 GB) are downloading now; the line at the bottom of his window shows how far along they are.'
  Say 'From now on he updates himself, and keeps your data.'
}

try { Install-Jarvis } catch { Write-Host ''; Write-Host $_.Exception.Message -ForegroundColor Yellow; if ($env:JARVIS_QUIET) { exit 1 } }
