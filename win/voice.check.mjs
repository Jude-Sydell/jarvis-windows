/* Tries his real hearing and his real voice on this PC, without a sound: downloads both (about 800 MB, into JARVIS_DATA), says a line, and reads it back.
   Not part of `npm test`. Needs the helper: set JARVIS_HELPER if it isn't in win. */
import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { mkdtemp, writeFile } from 'node:fs/promises'; import os from 'node:os';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), data = process.env.JARVIS_DATA ||= await mkdtemp(path.join(os.tmpdir(), 'jarvis-voice-'));
const [{ FirstRun }, { Words }, { Speaker }, { pc }] = await Promise.all(['firstrun.mjs', 'hearing.mjs', 'voice.mjs', 'platform/index.mjs'].map(f => import(new URL(`../${f}`, import.meta.url))));
const plain = t => t.toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim(), secs = t => ((performance.now() - t) / 1000).toFixed(1);
/* A sound file as 16 kHz samples, which is what the microphone gives. */
function at16(wav) {
  let at = 12, rate = 0, from = 0, len = 0; while (at + 8 <= wav.length) { const id = wav.toString('latin1', at, at + 4), n = wav.readUInt32LE(at + 4); if (id === 'fmt ') rate = wav.readUInt32LE(at + 12); if (id === 'data') { from = at + 8; len = Math.min(n, wav.length - from); break; } at += 8 + n + (n & 1); }
  const x = i => wav.readInt16LE(from + Math.min((len >> 1) - 1, i) * 2) / 32768, n = Math.floor((len >> 1) * 16000 / rate), f = new Float32Array(n); for (let i = 0; i < n; i++) { const p = i * rate / 16000, k = Math.floor(p); f[i] = x(k) + (x(k + 1) - x(k)) * (p - k); } return { f, seconds: n / 16000 };
}
/* Most of the words, since a speech model may well write "three" as "3". */
const close = (want, got) => { const g = new Set(plain(got).split(' ')), w = plain(want).split(' '); return w.filter(x => g.has(x)).length / w.length; };
let bad = 0; const check = (what, ok, more) => { console.log(`${ok ? '  yes ' : '  NO  '} ${what}: ${more}`); if (!ok) bad++; };

let t = performance.now(); const first = new FirstRun({ dir: path.join(data, 'voice'), config: { setup: { fresh: 1 } }, save: async () => {}, model: () => '' });
await first.look(); await first.getVoice(() => {}); console.log(`downloaded and checked in ${secs(t)} s`);
const words = new Words(root, data), speaker = new Speaker(root);
for (const line of ['What is on my calendar tomorrow?', 'Remind me to call the bank at noon.', 'Hey Jarvis.']) {
  const { f, seconds } = at16(await pc.spareVoice(line)); t = performance.now(); const got = await words.of(f); check(`Windows says “${line}”, he hears`, close(line, got) >= .6, `“${got}” (${secs(t)} s for ${seconds.toFixed(1)} s of sound)`);
}
/* Where the time goes. The last step may run on the graphics card, and a PC without a real one is far slower that way (minutes), so that is only tried with TRY_GRAPHICS=1. */
const { Turbo } = await import('../turbo.mjs'), S = n => (n / 1000).toFixed(1);
for (const on of process.env.TRY_GRAPHICS ? ['cpu', 'webgpu'] : ['cpu']) {
  try {
    t = performance.now(); const e = await Turbo.load(path.join(data, 'voice', 'turbo'), { sound: [on] }), clip = path.join(data, 'voice', 'clips', 'p254.wav'); await e.meet(clip); const up = secs(t); let k;
    const r = await Promise.race([e.say('Good evening. The bank opens at nine tomorrow.', clip), new Promise((_, no) => { k = setTimeout(() => no(new Error('gave up after 3 minutes')), 180000); })]); clearTimeout(k);
    console.log(`  ${on}: ready in ${up} s; ${r.tokens} pieces in ${S(r.ms.words)} s, sound in ${S(r.ms.sound)} s, for ${(r.wav.length / 24000).toFixed(1)} s of speech, ${r.ended ? 'finished' : 'cut off'}`);
  } catch (x) { console.log(`  ${on}: ${x.message}`); }
}
if (process.env.ONLY_TIMES) process.exit(bad ? 1 : 0);
t = performance.now(); await speaker.send(''); console.log(`his voice loaded in ${secs(t)} s`);
for (const line of ['Good evening. The bank opens at nine tomorrow.', 'Your calendar is clear for the rest of the week.']) {
  t = performance.now(); const wav = await speaker.say(line), took = secs(t), { f, seconds } = at16(wav), got = await words.of(f); check(`his own voice says “${line}”, heard back as`, close(line, got) >= .6, `“${got}” (${took} s to make ${seconds.toFixed(1)} s)`);
  if (process.env.SAVE_TO) await writeFile(path.join(process.env.SAVE_TO, `${plain(line).slice(0, 20).replaceAll(' ', '-')}.wav`), wav);
}
process.exit(bad ? 1 : 0);
