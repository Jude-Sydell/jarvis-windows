/* node --test setup.test.mjs   (finding a browser, signing in to Schoology, and updating himself; no network, no windows, no sound) */
import test from 'node:test'; import assert from 'node:assert/strict'; import http from 'node:http'; import { mkdtemp, mkdir, writeFile, readFile } from 'node:fs/promises'; import { tmpdir } from 'node:os'; import path from 'node:path'; import { EventEmitter } from 'node:events';
process.env.JARVIS_DATA = await mkdtemp(path.join(tmpdir(), 'jarvis-setup-')); // nobody's own settings
const { windows } = await import('./platform/win32.mjs'), { SCHOOL } = await import('./school.mjs'), { Schoology, NEW_PASSWORD, aim, inside } = await import('./schoology.mjs'), { Updater, read, newer } = await import('./update.mjs');

test('a browser is found wherever it is kept', async () => {
  const env = { ProgramFiles: 'C:\\Program Files', 'ProgramFiles(x86)': 'C:\\Program Files (x86)', LOCALAPPDATA: 'C:\\Users\\sam\\AppData\\Local', SystemRoot: 'C:\\Windows' }, none = async () => [];
  const pc = (there, ask = none) => windows({ root: '/app', data: 'C:\\D', port: 1, env, exists: p => there.includes(p), ask }), chrome = '\\Google\\Chrome\\Application\\chrome.exe';
  for (const p of [env.ProgramFiles + chrome, env['ProgramFiles(x86)'] + chrome, env.LOCALAPPDATA + chrome, env.LOCALAPPDATA + '\\BraveSoftware\\Brave-Browser\\Application\\brave.exe']) assert.equal(await pc([p]).findBrowser(), p);
  const odd = 'D:\\My Apps\\Chrome\\chrome.exe', reg = v => async (cmd, a) => { assert.equal(cmd, 'C:\\Windows\\System32\\reg.exe'); return a[1].startsWith('HKCU') && a[1].endsWith('\\App Paths\\chrome.exe') ? ['', 'HKEY_CURRENT_USER\\...', `    (Standard)    ${v}`, ''] : ['ERROR: not found']; };
  assert.equal(await pc([odd], reg(`REG_SZ    ${odd}`)).findBrowser(), odd); assert.equal(await pc([odd], reg(`REG_SZ    "${odd}"`)).findBrowser(), odd);
  const mine = env.LOCALAPPDATA + '\\C\\chrome.exe'; assert.equal(await pc([mine], reg('REG_EXPAND_SZ    %LOCALAPPDATA%\\C\\chrome.exe')).findBrowser(), mine);
  assert.equal(await pc([], reg(`REG_SZ    ${odd}`)).findBrowser(), '', 'listed but gone'); const there = [], late = pc(there); assert.equal(await late.findBrowser(), ''); there.push(env.ProgramFiles + chrome); assert.ok(await late.findBrowser(), 'added while he runs');
});

/* A pretend sign-in window: each look shows the next page. */
const windowOf = (pages, cookies = []) => { let n = 0; const b = { closed: false, close: async () => { b.closed = true; }, send: async (m, p, s) => {
  if (m === 'Target.getTargets') { const at = pages[Math.min(n++, pages.length - 1)]; if (at === 'closed') { b.closed = true; return { targetInfos: [] }; } b.now = at; return { targetInfos: [{ type: 'page', targetId: 't', url: at.url || at }] }; }
  if (m === 'Target.attachToTarget') return { sessionId: 's' }; if (m === 'Runtime.evaluate') return { result: { value: b.now.boxes || 0 } }; if (m === 'Storage.getCookies') return { cookies }; return {}; } }; return b; };
const portal = async (pages, cookies, more) => { const dir = await mkdtemp(path.join(tmpdir(), 'jarvis-sch-')), moved = [], s = new Schoology(dir, { pace: 1, open: async () => windowOf(pages, cookies), moved: async at => moved.push(at), ...more }); s.refresh = () => {}; await s.signIn(); return { s, moved }; };

test('a page that wants a new password is never taken for a finished sign-in', async () => {
  SCHOOL.schoology = 'https://oak.schoology.com'; aim(); const home = 'https://oak.schoology.com/home';
  for (const p of [{ url: 'https://oak.schoology.com/user/1/edit', boxes: 2 }, 'https://oak.schoology.com/login/change_password']) { const { s } = await portal([p, p, p, 'closed']); assert.equal(s.on, false); assert.equal(s.error, NEW_PASSWORD); assert.equal(s.hint, ''); }
  const { s } = await portal([{ url: home, boxes: 2 }, home, home], [{ name: 'a', domain: '.schoology.com' }, { name: 'b', domain: '.google.com' }]); assert.equal(s.error, ''); assert.deepEqual(s.cookies.map(c => c.name), ['a']); // got past it
  assert.match((await portal(['https://oak.schoology.com/login', 'closed'])).s.error, /closed before/);
});
test('starting from another page still ends at the right Schoology', async () => {
  SCHOOL.schoology = 'https://oak.schoology.com'; aim(); const { s, moved } = await portal(['https://launchpad.classlink.com/oak', 'https://app.schoology.com/home'], [{ name: 'a', domain: 'app.schoology.com' }]); assert.deepEqual(moved, ['https://app.schoology.com']); assert.equal(s.on, true);
  aim(); assert.equal(inside('https://app.schoology.com/home'), false); for (const u of ['https://support.schoology.com/hc', 'https://www.schoology.com/home', 'https://app.schoology.com.evil.com/home', 'https://evil.com/home', 'http://app.schoology.com/home', 'https://app.schoology.com/login']) assert.equal(inside(u, true), false, u);
});
test('without the school’s address there is no sign-in to offer', () => { SCHOOL.schoology = ''; aim(); assert.equal(new Schoology('/nowhere').status().address, false); SCHOOL.schoology = 'https://oak.schoology.com'; assert.equal(new Schoology('/nowhere').status().address, true); });

const script = v => `# Installs Jarvis for a test.\r\nfunction Install-Jarvis {\r\n  $release = '${v}'; $auto = 1\r\n}\r\n\r\ntry { Install-Jarvis } catch { exit 1 }\r\n`;
const rig = async (t, { version = '1.1.0', body = script('1.2.0'), config = {}, code = 200, folder = 'app', ...more } = {}) => {
  const base = await mkdtemp(path.join(tmpdir(), 'jarvis up&date-')), root = path.join(base, folder), dir = path.join(base, 'data'), jobs = [], box = { body, code, asked: 0, clock: 1e12, idle: true }; await mkdir(root); await mkdir(dir); await writeFile(path.join(root, 'package.json'), JSON.stringify({ version })); await writeFile(path.join(root, 'server.mjs'), '');
  const s = http.createServer((q, r) => { box.asked++; r.writeHead(box.code); r.end(box.body); }); await new Promise(ok => s.listen(0, '127.0.0.1', ok)); t.after(() => s.close());
  const u = new Updater({ root, dir, config, save: async () => {}, idle: () => box.idle, log: () => {}, from: `http://127.0.0.1:${s.address().port}/`, begin: async (f, b) => { jobs.push([f, b]); }, now: () => box.clock, node: path.join(base, 'runtime', 'node', 'node.exe'), ...more }); return { u, box, jobs, config, dir, base };
};
test('a newer version is put in once he is idle', async t => {
  const r = await rig(t); r.box.idle = false; await r.u.tick(); assert.equal(r.jobs.length, 0); assert.equal(r.u.status().latest, '1.2.0'); r.box.idle = true; r.box.clock += 3e5; await r.u.tick(); assert.equal(r.jobs.length, 1); assert.equal(r.box.asked, 1);
  assert.deepEqual(r.jobs[0], [path.join(r.dir, 'update.ps1'), r.base]); assert.equal(await readFile(r.jobs[0][0], 'utf8'), script('1.2.0')); await r.u.tick(); assert.equal(r.jobs.length, 1);
});
test('one that failed waits a day, and is given up on after three tries', async t => {
  const r = await rig(t); await r.u.tick(); for (const h of [1, 25, 50, 75, 100]) { r.box.clock = 1e12 + h * 36e5; await r.u.tick(); } assert.equal(r.jobs.length, 3); r.box.body = script('1.3.0'); r.box.clock += 7 * 36e5; await r.u.tick(); assert.equal(r.jobs.length, 4); assert.equal(r.config.update.tried.n, 1);
});
test('nothing happens when it should not', async t => {
  for (const o of [{ body: script('1.1.0') }, { body: script('1.0.9') }, { body: script('1.2.0').slice(0, -20) }, { body: 'not found', code: 404 }, { config: { update: { auto: false } } }, { folder: 'jarvis' }, { node: '/usr/local/bin/node' }, { begin: null }, { body: script('1.2.0').replace('test', 't\u00e9st') }]) { const r = await rig(t, o); await r.u.tick(); assert.equal(r.jobs.length, 0, JSON.stringify(o)); }
  const r = await rig(t, { config: { update: { auto: false } } }); await r.u.check(); await r.u.start(); assert.equal(r.jobs.length, 1); // asked for by hand
});
test('versions compare by number, and this installer can be read', async () => {
  assert.ok(newer('1.10.0', '1.9.9')); assert.ok(!newer('1.0.4', '1.0.4')); assert.ok(!newer('1.0.4', '1.1.0')); const s = await readFile(new URL('./install.ps1', import.meta.url), 'utf8'), v = JSON.parse(await readFile(new URL('./package.json', import.meta.url), 'utf8')).version;
  assert.equal(read(s), v, 'install.ps1 and package.json name the same version'); assert.equal(read(s.slice(0, -40)), '');
});
test('the installer is handed to a PowerShell of its own, with every path in the environment', async () => {
  const ran = [], base = "C:\\Users\\O'Neil & Co\\Jarvis", file = base + '\\data\\update.ps1'; let code = 0; const spawn = (bin, args, o) => { const k = new EventEmitter(); ran.push({ bin, args, o }); setTimeout(() => k.emit('exit', code)); return k; };
  const pc = windows({ root: '/app', data: 'C:\\D', port: 1, env: { SystemRoot: 'C:\\Windows', JARVIS_FROM: 'C:\\x', JARVIS_DRY: '1' }, spawn, exists: () => false }); await pc.update(file, base); const { bin, args, o } = ran[0];
  assert.equal(bin, 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe'); assert.ok(!args.join(' ').includes('Neil')); assert.match(args.at(-1), /Start-Process .*-WindowStyle Hidden/); assert.doesNotMatch(args.at(-1), /"/); assert.equal(o.env.JARVIS_SCRIPT, file); assert.equal(o.env.JARVIS_HOME, base); assert.equal(o.env.JARVIS_AUTO, '1'); assert.equal(o.cwd, base); assert.ok(!('JARVIS_FROM' in o.env || 'JARVIS_DRY' in o.env));
  code = 1; await assert.rejects(pc.update(file, base), /would not start/);
});
