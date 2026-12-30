/* Windows. Two layers, on purpose:
   - Jarvis's window is Microsoft Edge in app mode, which every Windows 10 and 11 PC has. It has its own microphone and speakers, so nothing here has to be installed or allowed.
   - JarvisHelper.exe (win/JarvisHelper.cs, compiled on this PC by the installer) adds what a web page can't do: the drop-down tab, the shortcuts,
     the wake phrase, and sound while the window is shut. If it is missing, or Windows won't run it, the first layer still works and `can` says so. */
import path from 'node:path';
import { spawn as realSpawn, execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { missing } from './missing.mjs';

const W = path.win32;
const lines = (cmd, args) => new Promise(ok => execFile(cmd, args, { timeout: 5000, windowsHide: true }, (e, out) => ok(String(out || '').split(/\r?\n/))));
/* The installer stops the Jarvis that started it, so it runs in a PowerShell that doesn't belong to him: this one only opens that one and ends. Every path
   comes from the environment, never from these words. */
const HAND_OVER = "$ErrorActionPreference = 'Stop'; Start-Process -FilePath (Join-Path $env:SystemRoot 'System32\\WindowsPowerShell\\v1.0\\powershell.exe') -WindowStyle Hidden -WorkingDirectory $env:JARVIS_HOME -ArgumentList '-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', ([char]34 + $env:JARVIS_SCRIPT + [char]34)";
export function windows({ root, data, port, env = process.env, spawn = realSpawn, exists = existsSync, ask = lines, log = m => console.error('windows:', m) }) {
  const helper = env.JARVIS_HELPER || path.join(root, 'win', 'JarvisHelper.exe'), url = `http://localhost:${port}/`, parent = String(process.pid);
  const programs = [env['ProgramFiles(x86)'], env.ProgramFiles, env.LOCALAPPDATA].filter(Boolean), under = (...p) => programs.map(d => W.join(d, ...p));
  const edge = under('Microsoft', 'Edge', 'Application', 'msedge.exe'), chrome = under('Google', 'Chrome', 'Application', 'chrome.exe'), brave = under('BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe');
  const system = (...p) => W.join(env.SystemRoot || 'C:\\Windows', 'System32', ...p);
  const kids = new Map(); let refused = false;
  const has = () => !refused && exists(helper);

  /* Smart App Control and some antivirus refuse an unsigned program, and Node then reports an error instead of a start. That is remembered, so the page can say it once. */
  function run(args, opts = {}) {
    const k = spawn(helper, args, { windowsHide: true, stdio: 'ignore', ...opts });
    k.on('error', e => { if (!refused) log(`the helper could not start (${e.code || e.message})`); refused = true; });
    return k;
  }
  /* One of each at a time. They watch this process and leave when it does. */
  function keep(name, args) {
    if (kids.has(name) || !has()) return; const k = run([...args, '--parent', parent]); kids.set(name, k);
    const gone = () => { if (kids.get(name) === k) kids.delete(name); }; k.on('exit', gone); k.on('error', gone);
  }
  const end = name => { const k = kids.get(name); kids.delete(name); k?.kill(); };

  const pc = {
    name: 'windows',
    get trouble() { return refused ? 'Windows stopped Jarvis’s helper from running, so the drop-down tab and the wake phrase are off. Everything in this window still works.' : exists(helper) ? '' : 'Jarvis’s helper isn’t on this PC, so the drop-down tab and the wake phrase are off. Run the installer again to add it.'; },
    get can() { const h = has(); return { tab: h, wake: h, mic: h, player: h, spare: h, awake: h, pilot: false, photos: false, calendar: false, outputs: false }; },
    /* Where the last step of his voice may run. Not on the graphics card: a PC without a real one gets a stand-in from Windows that takes minutes for a sentence, and nothing can stop it half way. */
    voiceOn: ['cpu'],
    /* For the school sign-in windows. Looked for each time, so one added while he is running counts. One that was put somewhere else is in the list Windows keeps of its programs. */
    async findBrowser() {
      const here = [...chrome, ...edge, ...brave].find(exists); if (here) return here;
      for (const name of ['chrome.exe', 'msedge.exe', 'brave.exe', 'vivaldi.exe', 'chromium.exe']) for (const hive of ['HKCU', 'HKLM']) {
        const out = await ask(system('reg.exe'), ['query', `${hive}\\Software\\Microsoft\\Windows\\CurrentVersion\\App Paths\\${name}`, '/ve']);
        const p = out.map(l => l.match(/\bREG_(?:EXPAND_)?SZ\s+"?([^"]+?)"?\s*$/)?.[1]?.replace(/%([^%]+)%/g, (m, k) => env[k] ?? m)).find(Boolean); if (p && exists(p)) return p;
      }
      return '';
    },
    /* Runs an installer that was read from his repository, quietly. It goes on after he is stopped. */
    update: (script, base) => new Promise((ok, no) => {
      const { JARVIS_DRY, JARVIS_FROM, ...rest } = env, k = spawn(system('WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command', HAND_OVER], { windowsHide: true, stdio: 'ignore', cwd: base, env: { ...rest, JARVIS_AUTO: '1', JARVIS_QUIET: '1', JARVIS_HOME: base, JARVIS_SCRIPT: script } });
      k.on('error', no); k.on('exit', c => (c ? no(new Error(`Windows would not start it (${c})`)) : ok()));
    }),
    tailscale: [W.join(env.ProgramFiles || 'C:\\Program Files', 'Tailscale', 'tailscale.exe')],
    fullName: () => '', // Windows only gives the sign-in name quickly, and that is often not a name
    isJarvis: front => front?.bundle === 'local.jarvis.app',

    /* The helper brings a window that is already open to the front. Without it a new one is opened, unless one is known to be there. */
    openApp({ shown = false } = {}) {
      if (has()) return void run(['--open', String(port), W.join(data, 'window')]);
      if (shown) return; const bin = [...edge, ...chrome].find(exists), quiet = e => log(`the window could not open (${e.code || e.message})`);
      const k = bin ? spawn(bin, windowArgs(url, data), { detached: true, stdio: 'ignore' }) : spawn('explorer.exe', [url], { detached: true, stdio: 'ignore' }); k.on('error', quiet); k.unref?.();
    },
    startTab: (p, key) => keep('tab', ['--tab', String(p), key]),
    startEars: (p, key, file) => keep('ears', ['--ears', String(p), key, file]),
    stopEars: () => end('ears'),
    stop() { for (const n of [...kids.keys()]) end(n); },
    /* Only while plugged in. The helper checks that itself. */
    stayAwake() { if (!has()) return null; return run(['--awake', '--parent', parent]); },
    /* 16 kHz, 16-bit, one channel, on stdout until it is stopped. */
    mic() { if (!has()) throw missing('mic'); return run(['--mic', '--parent', parent], { stdio: ['ignore', 'pipe', 'ignore'] }); },
    player: () => (has() ? { bin: helper, args: file => ['--play', file] } : null),
    /* The voice Windows comes with, for when Jarvis's own is not ready. */
    async spareVoice(text) {
      if (!has()) throw missing('voice'); const file = path.join(data, `line-${randomUUID()}.wav`);
      try {
        await new Promise((ok, no) => { const k = run(['--say', file], { stdio: ['pipe', 'ignore', 'ignore'], timeout: 15000 }); k.on('error', no); k.on('close', c => (c ? no(new Error(`Jarvis’s spare voice stopped (${c})`)) : ok())); k.stdin.on('error', () => {}); k.stdin.end(text, 'utf8'); });
        return await readFile(file);
      } finally { rm(file, { force: true }).catch(() => {}); }
    }
  };
  return pc;
}
/* A profile of its own keeps Jarvis's window apart from your everyday browser, and lets it speak without being clicked first. */
export const windowArgs = (url, data) => [`--app=${url}`, `--user-data-dir=${W.join(data, 'window')}`, '--no-first-run', '--no-default-browser-check', '--autoplay-policy=no-user-gesture-required'];
