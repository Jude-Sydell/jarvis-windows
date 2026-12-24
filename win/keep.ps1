# Keeps Jarvis running: starts him, and Ollama if he has a copy of his own, and starts them again if they stop.
# Runs hidden from when you sign in. There is only ever one.
$ErrorActionPreference = 'Continue'
$app = Split-Path -Parent $PSScriptRoot; $base = Split-Path -Parent $app
$data = Join-Path $base 'data'; $node = Join-Path $base 'runtime\node\node.exe'; $ollama = Join-Path $base 'runtime\ollama\ollama.exe'; $log = Join-Path $data 'jarvis.log'

$made = $false; $one = New-Object System.Threading.Mutex($true, "Local\Jarvis-$([Math]::Abs($base.ToLowerInvariant().GetHashCode()))", [ref]$made)
if (-not $made) { exit 0 }

New-Item -ItemType Directory -Path $data -Force | Out-Null
$env:JARVIS_DATA = $data; $env:PORT = '4477'
$env:OLLAMA_HOST = '127.0.0.1:11434'; $env:OLLAMA_MODELS = Join-Path $base 'models'

function Test-Brain { try { Invoke-RestMethod -Uri 'http://127.0.0.1:11434/api/version' -TimeoutSec 3 -UseBasicParsing | Out-Null; return $true } catch { return $false } }
function Start-Hidden($file, $list, $out) {
  return Start-Process -FilePath $file -ArgumentList $list -WorkingDirectory $app -WindowStyle Hidden -PassThru -RedirectStandardOutput "$out.1" -RedirectStandardError $out
}

$brain = $null; $jarvis = $null; $wait = 2; $began = Get-Date
while ($true) {
  # An Ollama you installed yourself is used as it is. His own only starts when nothing answers.
  if ((Test-Path -LiteralPath $ollama) -and (-not $brain -or $brain.HasExited) -and -not (Test-Brain)) { $brain = Start-Hidden $ollama 'serve' (Join-Path $data 'ollama.log') }
  if (-not $jarvis -or $jarvis.HasExited) {
    if ($jarvis) {
      # One that keeps falling over is started less and less often, up to every five minutes.
      if (((Get-Date) - $began).TotalSeconds -gt 120) { $wait = 2 } else { $wait = [Math]::Min(300, $wait * 2) }
      Start-Sleep -Seconds $wait
      if (Test-Path -LiteralPath $log) { Copy-Item -LiteralPath $log -Destination "$log.old" -Force -ErrorAction SilentlyContinue }
    }
    $began = Get-Date; $jarvis = Start-Hidden $node "`"$(Join-Path $app 'server.mjs')`"" $log
  }
  Start-Sleep -Seconds 5
}
