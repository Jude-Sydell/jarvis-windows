# Checks an installed Jarvis on a real Windows desktop: his window, the shortcut and the tab, and coming back after a crash.
# Only for a test machine: it presses the shortcut and takes pictures of the whole screen. Run by .github/workflows/windows.yml.
param([Parameter(Mandatory = $true)][string]$Base, [Parameter(Mandatory = $true)][string]$Shots)
$ErrorActionPreference = 'Stop'
$Base = [IO.Path]::GetFullPath($Base); New-Item -ItemType Directory -Path $Shots -Force | Out-Null
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -Namespace Desk -Name Win -MemberDefinition @'
[DllImport("user32.dll")] public static extern void keybd_event(byte key, byte scan, uint flags, UIntPtr extra);
[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string kind, string title);
[DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr w);
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
'@
$bad = @()
function Check($what, $ok) { if ($ok) { Write-Host "  yes  $what" } else { Write-Host "  NO   $what"; $script:bad += $what } }
function Wait-For($seconds, $what) { for ($i = 0; $i -lt $seconds * 2; $i++) { if (& $what) { return $true }; Start-Sleep -Milliseconds 500 }; return $false }
function Save-Screen($name) {
  $b = [Windows.Forms.SystemInformation]::VirtualScreen; $p = New-Object Drawing.Bitmap $b.Width, $b.Height; $g = [Drawing.Graphics]::FromImage($p)
  try { $g.CopyFromScreen($b.Left, $b.Top, 0, 0, $p.Size); $p.Save((Join-Path $Shots "$name.png")) } catch { Write-Host "  no picture of ${name}: $($_.Exception.Message)" } finally { $g.Dispose(); $p.Dispose() }
}
function Get-Helper($job) { @(Get-CimInstance Win32_Process -Filter "Name='JarvisHelper.exe'" | Where-Object { $_.CommandLine -like "*--$job*" }) }
function Get-Server { @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*server.mjs*' -and $_.ExecutablePath -like "$Base\*" }) }
function Test-Up { try { Invoke-RestMethod http://127.0.0.1:4477/api/setup -UseBasicParsing -TimeoutSec 2 | Out-Null; $true } catch { $false } }
function Test-Tab { $w = [Desk.Win]::FindWindow([NullString]::Value, 'Jarvis tab'); $w -ne [IntPtr]::Zero -and [Desk.Win]::IsWindowVisible($w) }
function Push-Shortcut { foreach ($k in 0x11, 0x12, 0x20) { [Desk.Win]::keybd_event($k, 0, 0, [UIntPtr]::Zero) }; Start-Sleep -Milliseconds 80; foreach ($k in 0x20, 0x12, 0x11) { [Desk.Win]::keybd_event($k, 0, 2, [UIntPtr]::Zero) } }

Write-Host 'His window'
Check 'it opens by itself after installing' (Wait-For 40 { Get-Process msedge, chrome -ErrorAction SilentlyContinue | Where-Object MainWindowTitle -eq 'Jarvis' })
Start-Sleep -Seconds 6; Save-Screen 'window'
Get-Process msedge, chrome -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0 | ForEach-Object { Write-Host "  open: $($_.ProcessName) '$($_.MainWindowTitle)'" }

Write-Host 'The tab'
Check 'the helper for it is running' (Wait-For 20 { @(Get-Helper 'tab').Count -eq 1 })
Start-Sleep -Seconds 3; Check 'it stays out of the way until asked' (-not (Test-Tab))
$front = [Desk.Win]::GetForegroundWindow(); Push-Shortcut
Check 'Ctrl+Alt+Space brings it down' (Wait-For 8 { Test-Tab })
Start-Sleep -Milliseconds 900; Save-Screen 'tab'
Check 'the app you are in keeps the keyboard' ([Desk.Win]::GetForegroundWindow() -eq $front)

Write-Host 'After a crash'
$was = @(Get-Server)[0].ProcessId; Stop-Process -Id $was -Force
Check 'the helper leaves with him' (Wait-For 10 { -not (Get-CimInstance Win32_Process -Filter "Name='JarvisHelper.exe'" | Where-Object { $_.CommandLine -like "*--parent $was*" }) })
Check 'he is started again' (Wait-For 45 { (Test-Up) -and @(Get-Server).Count -eq 1 -and @(Get-Server)[0].ProcessId -ne $was })
Check 'and the tab with him' (Wait-For 20 { @(Get-Helper 'tab').Count -eq 1 })

Write-Host 'Speech recognition in Windows (for the wake phrase; a test machine may have none)'
Add-Type -AssemblyName System.Speech
$ears = @([Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers() | ForEach-Object { $_.Culture.Name }); Write-Host "  recognisers: $(if ($ears) { $ears -join ', ' } else { 'none' })"

Write-Host 'His log'; Get-Content (Join-Path $Base 'data\jarvis.log') -Tail 25 -Encoding UTF8 -ErrorAction SilentlyContinue | ForEach-Object { "  $_" }
if ($bad) { throw "not right: $($bad -join '; ')" }
