/* Says lines out loud on this PC through the player the platform layer hands over, so his voice in the drop-down tab never depends on a web page. Jarvis's own window plays its lines itself. */
import path from 'node:path';
import { spawn } from 'node:child_process';
import { writeFile, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { pace } from './pace.mjs';
import { missing } from './platform/missing.mjs';

/* How loud the line is, 30 times a second, so the globe and the tab can move with it. */
export function shape(wav, fps = 30) {
  let at = 12, rate = 24000; for (let id; at + 8 < wav.length && (id = wav.toString('latin1', at, at + 4)) !== 'data';) { if (id === 'fmt ') rate = wav.readUInt32LE(at + 12); const l = wav.readUInt32LE(at + 4); at += 8 + l + (l & 1); } at += 8;
  const n = Math.floor((wav.length - at) / 2), step = Math.round(rate / fps), env = [];
  for (let i = 0; i < n; i += step) { let e = 0, k = 0; for (let j = i; j < Math.min(n, i + step); j += 4, k++) { const v = wav.readInt16LE(at + j * 2) / 32768; e += v * v; } env.push(Math.round(Math.min(1, Math.sqrt(e / Math.max(1, k)) * 5.5) * 100) / 100); }
  return { env, seconds: n / rate };
}
export class Mouth {
  /* player: () => ({ bin, args: file => [...] }), or null where there is none. spare: text => a sound file in the PC's own voice. */
  constructor(root, { speaker, settings, player = () => null, spare = async () => { throw missing('voice'); }, patience = 25000, pauses = [250, 900], log = console.error }) { Object.assign(this, { dir: process.env.JARVIS_DATA || path.join(root, 'data'), speaker, settings, player, patience, pauses, log, spare }); this.made = new Map(); this.now = null; this.run = 0; }
  async make(text) {
    const { rate, fit = t => t } = this.settings(); text = fit(String(text)).slice(0, 600); const own = this.speaker.say(text); own.catch(() => {}); let t;
    // He keeps his own voice even when the PC is busy and a line takes a while: the words are already on screen. The PC's built-in one is only for when his really fails.
    const wav = pace(await Promise.race([own, new Promise((_, no) => { t = setTimeout(() => no(new Error('slow')), this.patience); })]).catch(e => { if (!e.waiting) this.log(`mouth: backup voice (${e.message})`); return this.spare(text); }).finally(() => clearTimeout(t)), rate), id = randomUUID(), s = shape(wav); this.made.set(id, { wav, s }); while (this.made.size > 40) this.made.delete(this.made.keys().next().value);
    return { id, ...s };
  }
  /* Resolves once the line has been heard to the end. Tries again after a moment if the output is changing, for example when the microphone has just closed or headphones are pulled out. */
  async play(id) {
    if (!this.player()) throw missing('voice'); const m = this.made.get(id); if (!m) throw Object.assign(new Error('Jarvis lost that line.'), { status: 410 }); this.made.delete(id); const run = ++this.run; this.now?.kill('SIGTERM');
    const file = path.join(this.dir, `line-${id}.wav`); 
    try { await writeFile(file, m.wav, { mode: 0o600 }); if (run !== this.run) return { ok: false }; // hushed, or a newer line, while this one was being saved
      for (let go = 0; go < 3; go++) { const r = await this.once(file); if (run !== this.run || !r.code) return { ok: run === this.run, ...r.info }; this.log(`mouth: ${r.info.error || r.code}`); if (go < 2) { await new Promise(ok => setTimeout(ok, this.pauses[go])); if (run !== this.run) return { ok: false }; } }
      throw new Error('Jarvis could not reach the speakers.'); }
    finally { rm(file, { force: true }).catch(() => {}); }
  }
  once(file) { return new Promise(ok => {
    const p = this.player(); if (!p) return ok({ code: 9, info: { error: 'no player' } }); const k = this.now = spawn(p.bin, p.args(file), { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }); let info = {}, buf = '';
    k.stdout.on('data', d => { buf += d; for (const l of buf.split('\n').slice(0, -1)) try { info = { ...info, ...JSON.parse(l) }; } catch {} buf = buf.slice(buf.lastIndexOf('\n') + 1); });
    const end = code => { if (this.now === k) this.now = null; ok({ code, info }); }; k.on('error', e => { info.error = e.message; end(9); }); k.on('close', c => end(c ?? 0));
  }); }
  hush() { this.run++; this.now?.kill('SIGTERM'); }
}
