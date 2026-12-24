/* What Jarvis hears. The sound comes from the PC's microphone (through the platform layer) or from a page, and becomes words in stt.mjs, on this PC.
   Has the same shape as the Mac's helper: ask('listen'), ask('hush'), ask('hear', { file }), and the events level, heard and final. */
import { EventEmitter } from 'node:events';
import { readFile } from 'node:fs/promises';
import { fork } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { missing } from './platform/missing.mjs';

const RATE = 16000, MOST = 60 * RATE, QUIET = .006;
export const SPEECH = ['config.json', 'preprocessor_config.json', 'tokenizer.json', 'onnx/encoder_model_quantized.onnx', 'onnx/decoder_model_merged_quantized.onnx'];

export const floats = pcm => { const n = pcm.length >> 1, f = new Float32Array(n); for (let i = 0; i < n; i++) f[i] = pcm.readInt16LE(i * 2) / 32768; return f; };
const loud = f => { let s = 0; for (const v of f) s += v * v; return Math.sqrt(s / Math.max(1, f.length)); };
/* The loudest fifth of a second. A quiet room gives a speech model nothing to go on, and it makes words up. */
export const peak = f => { let m = 0; for (let i = 0; i < f.length; i += RATE / 5) m = Math.max(m, loud(f.subarray(i, i + RATE / 5))); return m; };

/* A 16 kHz mono 16-bit sound file, whatever other chunks it carries. */
export function samples(wav) {
  const no = () => Object.assign(new Error('Jarvis couldn’t read that recording.'), { status: 400 });
  if (wav.length < 44 || wav.toString('latin1', 0, 4) !== 'RIFF' || wav.toString('latin1', 8, 12) !== 'WAVE') throw no();
  let at = 12, ok = false;
  while (at + 8 <= wav.length) {
    const id = wav.toString('latin1', at, at + 4), len = wav.readUInt32LE(at + 4), from = at + 8;
    if (id === 'fmt ' && from + 16 <= wav.length) ok = wav.readUInt16LE(from) === 1 && wav.readUInt16LE(from + 2) === 1 && wav.readUInt32LE(from + 4) === RATE && wav.readUInt16LE(from + 14) === 16;
    if (id === 'data') { if (!ok) throw no(); return floats(wav.subarray(from, Math.min(wav.length, from + len))); }
    at = from + len + (len & 1);
  }
  throw no();
}

/* The speech model, in a process of its own like the voice. Started when it is first needed. */
export class Words {
  constructor(root, data) { this.file = path.join(root, 'stt.mjs'); this.dir = path.join(data, 'voice', 'moonshine'); this.calls = new Map(); this.n = 0; this.kid = null; }
  get here() { return SPEECH.every(f => existsSync(path.join(this.dir, f))); }
  start() {
    if (this.kid) return; const kid = this.kid = fork(this.file, [this.dir], { serialization: 'advanced', stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
    kid.on('message', m => { const c = this.calls.get(m.id); if (!c) return; this.calls.delete(m.id); clearTimeout(c.t); 'error' in m ? c.no(new Error(m.error)) : c.ok(m.text); });
    const gone = () => { if (this.kid !== kid) return; this.kid = null; for (const c of this.calls.values()) { clearTimeout(c.t); c.no(new Error('Jarvis lost track of what you said. Try again.')); } this.calls.clear(); }; kid.on('exit', gone); kid.on('error', gone);
  }
  async of(f) {
    if (!this.here) throw missing('hear'); if (f.length < RATE * .2 || peak(f) < QUIET) return '';
    this.start(); return new Promise((ok, no) => { const id = ++this.n, t = setTimeout(() => { this.calls.delete(id); this.kid?.kill(); no(new Error('Jarvis took too long to work out what you said.')); }, 60000); this.calls.set(id, { ok, no, t }); this.kid.send({ id, sound: f }, e => { if (e && this.calls.delete(id)) { clearTimeout(t); no(e); } }); });
  }
}

export class Hearing extends EventEmitter {
  /* mic: () => a running program whose stdout is the microphone. words: turns samples into text. every: how often the words so far are worked out. */
  constructor({ mic, words, every = 700, log = m => console.error('hearing:', m) }) { super(); Object.assign(this, { mic, words, every, log, on1: null }); }
  get listening() { return !!this.on1; }
  async ask(cmd, more = {}) {
    if (cmd === 'listen') return this.listen(); if (cmd === 'hush') return this.hush();
    if (cmd === 'hear') return { text: await this.words.of(samples(await readFile(more.file))) };
    if (cmd === 'quiet') return {}; throw missing({ speak: 'voice', events: 'calendar', allowCalendar: 'calendar', add: 'calendar', move: 'calendar', remove: 'calendar', think: 'brain' }[cmd]);
  }
  listen() {
    if (this.on1) return {}; if (this.words.here === false) throw missing('hear');
    const kid = this.mic(), me = this.on1 = { kid, parts: [], n: 0, odd: null, text: '', busy: false, timer: 0, done: false };
    return new Promise((ok, no) => {
      const started = setTimeout(() => fail(new Error('Jarvis couldn’t hear anything from the microphone. Check that Windows lets desktop apps use it, under Settings, Privacy & security, Microphone.')), 8000);
      const fail = e => { clearTimeout(started); if (me.done) return; me.done = true; clearInterval(me.timer); if (this.on1 === me) this.on1 = null; kid.kill(); no(e); this.emit('final', { event: 'final', text: '' }); };
      kid.on('error', () => fail(missing('mic')));
      kid.on('exit', () => { if (!me.done) me.n ? this.finish(me) : fail(new Error('Jarvis couldn’t open the microphone. Check that one is plugged in and that Windows lets desktop apps use it.')); });
      kid.stdout.on('data', d => {
        if (me.done) return; if (!me.n) { clearTimeout(started); ok({}); me.timer = setInterval(() => this.soFar(me), this.every); }
        if (me.odd) { d = Buffer.concat([me.odd, d]); me.odd = null; } if (d.length & 1) { me.odd = d.subarray(-1); d = d.subarray(0, -1); } // a sample can arrive in two halves
        const f = floats(d); if (!f.length) return; me.parts.push(f); me.n += f.length; this.emit('level', { event: 'level', level: Math.min(1, loud(f) * 9) }); if (me.n > MOST) this.finish(me);
      });
    });
  }
  sound(me) { const f = new Float32Array(me.n); let at = 0; for (const p of me.parts) { f.set(p, at); at += p.length; } me.parts = [f]; return f; }
  /* The words so far, shown while you talk. Never two at once, so a slow PC just shows them less often. */
  async soFar(me) {
    if (me.busy || me.done) return; me.busy = true;
    try { const t = await this.words.of(this.sound(me)); if (!me.done && t && t !== me.text) { me.text = t; this.emit('heard', { event: 'heard', text: t }); } } catch (e) { this.log(e.message); } finally { me.busy = false; }
  }
  async finish(me) {
    if (me.done) return; me.done = true; clearInterval(me.timer); if (this.on1 === me) this.on1 = null; me.kid.kill();
    let text = me.text; try { text = await this.words.of(this.sound(me)); } catch (e) { this.log(e.message); } me.parts = []; this.emit('final', { event: 'final', text });
  }
  async hush() { if (this.on1) await this.finish(this.on1); return {}; }
}
