/* What can be checked about the Windows scripts without Windows. Running them for real is .github/workflows/windows.yml. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const text = f => readFile(new URL(f, import.meta.url), 'utf8'), code = async f => (await text(f)).split(/\r?\n/).filter(l => !/^\s*#/.test(l)).join('\n');
const all = ['install.ps1', 'uninstall.ps1', 'win/keep.ps1', 'win/open.ps1', 'win/desk.check.ps1', 'win/account.check.ps1'];

test('every script is plain ASCII, which Windows PowerShell 5.1 needs', async () => { for (const f of [...all, 'win/JarvisHelper.manifest']) assert.match(await text(f), /^[\x00-\x7F]*$/, f); });
test('nothing asks for an administrator or loosens this PC’s settings', async () => { for (const f of all) assert.doesNotMatch(await code(f), /RunAs|HKLM|Set-ExecutionPolicy|Add-MpPreference|Set-MpPreference|SmartAppControl|New-NetFirewallRule/i, f); });
test('every download is https and checked against a fixed checksum', async () => {
  const s = await code('install.ps1'); assert.doesNotMatch(s.replace(/http:\/\/(localhost|127\.0\.0\.1)/g, ''), /http:\/\//);
  assert.equal(s.match(/'[0-9a-f]{64}'/g).length, 4); assert.equal(s.match(/& curl\.exe/g).length, s.match(/--proto '=https'/g).length); assert.match(s, /Get-FileHash -LiteralPath \$part -Algorithm SHA256\)\.Hash -ne \$sum\) \{ Remove-Item/);
});
test('a dry run stops before anything changes', async () => { const s = await code('install.ps1'), i = s.indexOf("nothing was changed.'; return"); assert.ok(i > 0); assert.doesNotMatch(s.slice(s.indexOf('# ----') + 1, i).split("Write-Host 'Jarvis for Windows'")[1], /New-Item|Remove-Item|Move-Item|Set-Content|Set-ItemProperty|Stop-Jarvis|Start-Process/); });
test('a running Jarvis is only stopped once the new one is ready', async () => { const s = await code('install.ps1'), use = s.indexOf('Stop-Jarvis', s.indexOf('Step 1')); assert.ok(use > s.indexOf('Step 5')); });
test('the uninstaller keeps data unless told, and only works in Jarvis’s own folder', async () => {
  const s = await code('uninstall.ps1'); assert.match(s, /if \(\$All\) \{ \$go \+= 'data', 'models' \}/); assert.doesNotMatch(s.match(/\$go = @\(.*?\)/)[0], /data|models/);
  assert.ok(s.indexOf("'.jarvis'") < s.indexOf('Remove-Item')); assert.ok(s.indexOf('exit 0') < s.indexOf('Remove-Item'));
});
test('the parts list has the Windows builds, on both kinds of PC', async () => { const { packages: p } = JSON.parse(await text('package-lock.json')); for (const a of ['x64', 'arm64']) assert.ok(p[`node_modules/@img/sharp-win32-${a}`]); assert.ok(p['node_modules/onnxruntime-node']); for (const [k, v] of Object.entries(p)) if (k) assert.ok(v.integrity, k); });
test('nothing checks on Jarvis through localhost, which costs Windows two seconds each time', async () => { for (const f of [...all, '.github/workflows/windows.yml']) assert.doesNotMatch(await code(f), /(Invoke-RestMethod|Answers|curl)[^\n]*localhost/, f); });
test('when he updates himself nothing opens, no Ollama is added, and an old download changes nothing', async () => {
  const s = await code('install.ps1'); assert.match(s, /\$needBrain = .*-not \$auto/); assert.ok(s.indexOf('if ($auto -and $version -ne $release)') < s.indexOf("Step 5 '")); const done = s.indexOf('if ($auto) { Say "Updated'); assert.ok(done > 0 && done < s.indexOf('if (-not $env:JARVIS_QUIET) { Start-Process'));
});
test('the old copy and its Node.js are kept until the new one answers', async () => {
  const s = await code('install.ps1'), up = s.indexOf('$up = Test-Up 60'), back = s.indexOf('foreach ($pair in'); assert.ok(s.indexOf('Move-Folder $app $old') < up); assert.ok(up < back); const gone = s.indexOf('foreach ($p in $old, $oldNode, "$runtime'); assert.ok(gone > back); assert.match(s, /@\(\$old, \$app\), @\(\$oldNode, "\$runtime\\node"\)/);
});
test('the uninstaller tries again when a file is still in use, and gives up after a while', async () => {
  const s = await code('uninstall.ps1'); assert.match(s, /for \(\$i = 0; Test-Path -LiteralPath \$p; \$i\+\+\) \{\s*if \(\$i -ge 15\) \{ \$left \+= \$p; break \}/); assert.match(s, /Stop-His; Start-Sleep -Milliseconds 700/); assert.match(s, /'msedge\.exe', 'chrome\.exe' -and \(Test-Has \$_\.CommandLine "\$base\\data\\window"/, 'only a browser with his own profile is closed');
});
