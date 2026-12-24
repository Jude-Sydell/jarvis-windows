/* Chats with a real model on this PC: starts Jarvis on a spare port with an empty data folder, and asks him a few things. Needs Ollama running.
   Uses a small model (MODEL) so it fits a small test machine, so this shows that the way there works, not how clever he is. Not part of `npm test`. */
import path from 'node:path'; import os from 'node:os'; import { fileURLToPath } from 'node:url'; import { spawn } from 'node:child_process'; import { mkdtemp, writeFile } from 'node:fs/promises';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), model = process.env.MODEL || 'qwen3.5:2b', ollama = 'http://127.0.0.1:11434', at = 'http://127.0.0.1:4590', secs = t => ((performance.now() - t) / 1000).toFixed(1), nap = ms => new Promise(ok => setTimeout(ok, ms));
let t = performance.now(); const pull = await fetch(`${ollama}/api/pull`, { method: 'POST', body: JSON.stringify({ model, stream: false }) }); if (!pull.ok) { console.log(`  NO   ${model} did not arrive: ${await pull.text()}`); process.exit(1); } console.log(`${model} arrived in ${secs(t)} s`);
const data = await mkdtemp(path.join(os.tmpdir(), 'jarvis-chat-')); await writeFile(path.join(data, 'config.json'), JSON.stringify({ brain: `local:${model}`, name: 'Sam', wake: false }));
const kid = spawn(process.execPath, ['server.mjs'], { cwd: root, env: { ...process.env, PORT: '4590', JARVIS_DATA: data, JARVIS_OLLAMA: ollama, JARVIS_HUB: 'http://127.0.0.1:1', JARVIS_TIMING: '1' }, stdio: 'inherit' });
const get = p => fetch(at + p).then(r => r.json()), ask = async text => { const t = performance.now(), r = await fetch(`${at}/api/ask`, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'http://localhost:4590' }, body: JSON.stringify({ text }) }).then(r => r.json()).catch(e => ({ error: e.message })); console.log(`  > ${text}\n    ${r.say || JSON.stringify(r)} (${secs(t)} s)`); return r.say || ''; };
let bad = 0; const check = (what, ok) => { console.log(`${ok ? '  yes ' : '  NO  '} ${what}`); if (!ok) bad++; };
for (let i = 0; i < 60; i++) if (await get('/api/setup').then(() => true, () => false)) break; else await nap(500);
t = performance.now(); await fetch(`${ollama}/api/generate`, { method: 'POST', body: JSON.stringify({ model, keep_alive: '1h' }) }).then(r => r.text()); console.log(`model loaded in ${secs(t)} s`); await nap(5000);
check('he answers a plain question', /paris/i.test(await ask('What is the capital of France?')));
await ask('Add a dentist appointment tomorrow at 4pm'); check('he adds what he is asked to', (await get('/api/state')).items?.some(i => /dentist/i.test(i.title)));
check('and finds it again', /dentist/i.test(await ask('What is on my calendar this week?')));
check('he says what a PC can’t do yet', /yet/i.test(await ask('Show me my photos from last summer')));
kid.kill(); process.exit(bad ? 1 : 0);
