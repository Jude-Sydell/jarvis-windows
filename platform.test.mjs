/* node --test platform.test.mjs   (pretend programs: nothing is really started, so this runs on any computer) */
import test from 'node:test'; import assert from 'node:assert/strict'; import { EventEmitter } from 'node:events'; import { readFileSync, readdirSync } from 'node:fs'; import path from 'node:path';
import { choose } from './platform/index.mjs'; import { NOT_YET, missing } from './platform/missing.mjs';
const env = { ProgramFiles: 'C:\\Program Files', 'ProgramFiles(x86)': 'C:\\Program Files (x86)', LOCALAPPDATA: 'C:\\Users\\Someone\\AppData\\Local', JARVIS_HELPER: 'C:\\J\\JarvisHelper.exe' }, EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
function rig(files, more = {}) {
  const ran = [], logs = []; const spawn = (bin, args, opts) => { const k = new EventEmitter(); Object.assign(k, { bin, args, opts, killed: 0, unref() {}, kill() { k.killed++; k.emit('exit', 1); }, stdin: Object.assign(new EventEmitter(), { end(t) { k.typed = t; } }), stdout: new EventEmitter() }); ran.push(k); return k; };
  return { ran, logs, pc: choose('win32', { root: '/app', data: 'C:\\D', port: 4477, env, spawn, exists: f => files.includes(f), log: m => logs.push(m), ...more }) };
}
test('the right layer is chosen, and both have the same shape', () => {
  const win = rig([]).pc, other = choose('darwin', {}); assert.equal(win.name, 'windows'); assert.equal(other.name, 'none'); assert.deepEqual(win.voiceOn, ['cpu']); assert.deepEqual(Object.keys(win).sort(), Object.keys(other).sort()); assert.deepEqual(Object.keys(win.can).sort(), Object.keys(other.can).sort()); assert.ok(Object.values(other.can).every(v => v === false));
});
test('without the helper he opens Edge as an app, and the rest is off with a reason', () => {
  const r = rig([EDGE]); assert.equal(r.pc.can.tab, false); assert.match(r.pc.trouble, /helper isn’t on this PC/); r.pc.startTab(4477, 'k'); r.pc.startEars(4477, 'k', 'e'); assert.equal(r.ran.length, 0); assert.equal(r.pc.player(), null); assert.throws(() => r.pc.mic(), e => e.code === 'unavailable');
  r.pc.openApp(); assert.equal(r.ran[0].bin, EDGE); assert.ok(r.ran[0].args.includes('--app=http://localhost:4477/')); assert.ok(r.ran[0].args.includes('--user-data-dir=C:\\D\\window')); r.pc.openApp({ shown: true }); assert.equal(r.ran.length, 1, 'never a second window');
});
test('with no known browser the address still opens', () => { const r = rig([]); r.pc.openApp(); assert.equal(r.ran[0].bin, 'explorer.exe'); assert.deepEqual(r.ran[0].args, ['http://localhost:4477/']); });
test('the helper runs one of each part, told who it belongs to, and is started again after it stops', () => {
  const r = rig([env.JARVIS_HELPER]); assert.equal(r.pc.trouble, ''); r.pc.startTab(4477, 'key'); r.pc.startTab(4477, 'key'); assert.equal(r.ran.length, 1); assert.deepEqual(r.ran[0].args, ['--tab', '4477', 'key', '--parent', String(process.pid)]); assert.equal(r.ran[0].opts.windowsHide, true);
  r.ran[0].emit('exit', 0); r.pc.startTab(4477, 'key'); assert.equal(r.ran.length, 2); r.pc.startEars(4477, 'key', 'ears'); r.pc.stopEars(); assert.equal(r.ran[2].killed, 1); assert.equal(r.ran[1].killed, 0); r.pc.stop(); assert.equal(r.ran[1].killed, 1);
});
test('when Windows refuses to run the helper it is said once and never tried again', () => {
  const r = rig([env.JARVIS_HELPER, EDGE]); r.pc.startTab(4477, 'k'); r.ran[0].emit('error', Object.assign(new Error('spawn UNKNOWN'), { code: 'UNKNOWN' })); assert.equal(r.pc.can.tab, false); assert.match(r.pc.trouble, /Windows stopped/); r.pc.startTab(4477, 'k'); r.pc.startEars(4477, 'k', 'e'); assert.equal(r.ran.length, 1); assert.equal(r.logs.length, 1); r.pc.openApp(); assert.equal(r.ran[1].bin, EDGE);
});
test('what is not ready is off even with the helper', () => { const { can } = rig([env.JARVIS_HELPER]).pc; assert.deepEqual([can.tab, can.wake, can.mic, can.player], [true, true, true, true]); assert.deepEqual([can.pilot, can.photos, can.calendar], [false, false, false]); });
test('the spare voice gets the words on its input, never on the command line', async () => { const r = rig([env.JARVIS_HELPER]), p = r.pc.spareVoice('Hello & goodbye'); await new Promise(ok => setTimeout(ok)); assert.equal(r.ran[0].typed, 'Hello & goodbye'); assert.ok(!r.ran[0].args.join(' ').includes('Hello')); r.ran[0].emit('close', 3); await assert.rejects(p, /spare voice/); });
test('every "not yet" can be passed on to a person as it is', () => { for (const k of Object.keys(NOT_YET)) { const e = missing(k); assert.equal(e.status, 400); assert.match(e.message, /[.]$/); } assert.equal(missing('nonsense').message, NOT_YET.other); });
test('nothing outside the platform layer calls a Mac or a Windows program', () => {
  const here = import.meta.dirname, files = [...readdirSync(here).filter(f => /\.mjs$/.test(f) && !/\.(test|check)\./.test(f)).map(f => path.join(here, f)), ...readdirSync(path.join(here, 'public')).filter(f => f.endsWith('.js')).map(f => path.join(here, 'public', f)), ...readdirSync(path.join(here, 'platform')).map(f => path.join(here, 'platform', f))];
  assert.ok(files.length > 40); for (const f of files) { const s = readFileSync(f, 'utf8'); assert.doesNotMatch(s, /\/usr\/(s?bin|local)|\/Applications\/|\/opt\/homebrew|osascript|caffeinate|\bafplay\b|\.app\/Contents|'darwin'/, f); if (!f.includes(`${path.sep}platform${path.sep}`)) assert.doesNotMatch(s, /\.exe\b|powershell(?!\.\*)['"]|'win32'/i, f); }
});
