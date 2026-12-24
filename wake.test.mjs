/* node --test wake.test.mjs   (no sound, nothing is started) */
import test from 'node:test'; import assert from 'node:assert/strict';
import { pattern, dropName, keyCode, setup } from './wake.mjs'; import { DEFAULTS, clean } from './public/look.js'; import { VoiceId } from './voiceid.mjs'; import { TOPICS, yours } from './public/help.js';
const hears = (p, t) => new RegExp(pattern(p), 'i').test(t);
test('his own name is enough, as before', () => { for (const t of ['hey Jarvis', 'Jarvis', 'so jervis what time is it']) assert.ok(hears('Hey Jarvis', t), t); assert.ok(!hears('Hey Jarvis', 'the jar is full')); });
test('your own words have to be said in full, a slip of a letter aside', () => {
  for (const t of ['Hey Friday', 'hey, Friday.', 'okay so hay friday what is up', 'hey fryday']) assert.ok(hears('Hey Friday', t), t); for (const t of ['see you Friday', 'on a Friday', 'hey you', 'they Friday', 'hey Jarvis', 'hey Fridays child']) assert.ok(!hears('Hey Friday', t), t);
  assert.ok(hears('Computer', 'computer, lights')); assert.ok(hears('Yo Jarvis', 'yo jervis')); assert.ok(!hears('Yo Jarvis', 'jarvis'));
});
test('the phrase in front of a request is dropped', () => { assert.equal(dropName('Hey Friday, take over', 'Hey Friday'), 'take over'); assert.equal(dropName('Hey Friday', 'Hey Friday'), 'Hey Friday'); assert.equal(dropName('what is due Friday', 'Hey Friday'), 'what is due Friday'); assert.equal(dropName('Hey Jarvis, take over', 'Hey Jarvis'), 'Hey Jarvis, take over'); });
test('the listener is told what it needs, in Windows’ own numbers', () => {
  assert.deepEqual(keyCode(DEFAULTS.hotkey), { code: 0x20, mods: 3 }); assert.deepEqual(keyCode({ key: 'P', mods: ['ctrl', 'shift'] }), { code: 0x50, mods: 6 }); assert.equal(keyCode({ key: 'F11', mods: [] }).code, 0x7A); assert.equal(keyCode({ key: 'Return', mods: [] }).code, 13);
  assert.deepEqual(setup(clean({})), { phrases: ['hey jarvis', 'okay jarvis'], pattern: pattern('Hey Jarvis') }); assert.deepEqual(setup(clean({ phrase: 'Hey Friday' })).phrases, ['hey friday']);
  for (const key of [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-=[]\\;\',./`', 'Space', 'Return', 'Up', 'Down', 'Left', 'Right', ...Array.from({ length: 11 }, (_, i) => `F${i + 1}`)]) { const c = clean({ pilotkey: { key, mods: ['ctrl'] } }).pilotkey; assert.equal(c.key, key); assert.ok(Number.isInteger(keyCode(c).code), key); }
});
test('a voiceprint counts only for the words it was learned on', () => { const v = new VoiceId('/nowhere', '/nowhere', { net: async () => [1] }); v.print = [1]; v.phrase = 'hey jarvis'; assert.ok(v.knows('Hey Jarvis')); assert.ok(!v.knows('Hey Friday')); v.print = null; assert.ok(!v.knows('Hey Jarvis')); });
test('Help names your own words and keys', () => { const l = clean({ phrase: 'Hey Friday', hotkey: { key: 'J', mods: ['ctrl'] }, pilotkey: { key: 'P', mods: ['ctrl', 'option'] } }), all = TOPICS.map(([t, , h]) => yours(t + h, l)).join(''); assert.ok(!all.includes('Hey Jarvis')); assert.ok(all.includes('<kbd>Ctrl</kbd><kbd>J</kbd>') && all.includes('<kbd>Ctrl</kbd><kbd>Alt</kbd><kbd>P</kbd>')); assert.equal(TOPICS.map(([t, , h]) => yours(t + h, DEFAULTS)).join(''), TOPICS.map(([t, , h]) => t + h).join('')); });
