/* node win/update.check.mjs <his folder> <a folder with this code>   (real Windows only, from .github/workflows/windows.yml)
   Pretends there is a new version on GitHub and lets the installed Jarvis put it in himself. He has to have been started with JARVIS_UPDATES set to the address below. */
import http from 'node:http';
import { cp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const [base, code] = process.argv.slice(2).map(p => path.resolve(p)), HERE = 'http://127.0.0.1:4477', AT = new URL(process.env.JARVIS_UPDATES), NEXT = '9.0.0', wait = ms => new Promise(r => setTimeout(r, ms));
const ask = async (at, body) => { const r = await fetch(HERE + at, { signal: AbortSignal.timeout(30000), ...(body ? { method: 'POST', headers: { 'content-type': 'application/json', origin: HERE }, body: JSON.stringify(body) } : {}) }); if (!r.ok) throw new Error(`${at} said ${r.status}: ${await r.text()}`); return r.json(); };
const next = path.join(tmpdir(), 'jarvis-next'); await rm(next, { recursive: true, force: true });
await cp(code, next, { recursive: true, filter: f => !['node_modules', '.git', 'data', 'shots'].includes(path.relative(code, f).split(path.sep)[0]) });
const pkg = path.join(next, 'package.json'), old = JSON.parse(await readFile(pkg, 'utf8')).version; await writeFile(pkg, (await readFile(pkg, 'utf8')).replace(`"version": "${old}"`, `"version": "${NEXT}"`));
const script = (await readFile(path.join(code, 'install.ps1'), 'utf8')).replace(`$release = '${old}'`, `$release = '${NEXT}'`).replace('function Install-Jarvis {', `$env:JARVIS_FROM = '${next.replace(/'/g, "''")}'\r\nfunction Install-Jarvis {`);
const site = http.createServer((q, r) => r.end(script)); await new Promise(ok => site.listen(+AT.port, AT.hostname, ok));
let bad = '';
try {
  const first = await ask('/api/update', { check: true }); console.log('Before:', JSON.stringify(first)); if (!first.can) throw new Error('this copy says it can’t update itself'); if (first.version !== old || first.latest !== NEXT) throw new Error('he didn’t see the new version');
  const mark = path.join(base, 'data', 'mine.txt'); await writeFile(mark, 'keep me'); console.log('Going:', JSON.stringify(await ask('/api/update', { now: true })));
  let v = ''; for (const until = Date.now() + 5 * 6e4; v !== NEXT && Date.now() < until;) { await wait(3000); v = await ask('/api/update').then(s => s.version, () => ''); }
  if (v !== NEXT) throw new Error(`still at version ${v || '(no answer)'} after five minutes`); if (await readFile(mark, 'utf8') !== 'keep me') throw new Error('the data was not kept');
  await wait(3000); const s = await ask('/api/state'); if (!s.settings.can.tab) throw new Error(`no helper afterwards: ${s.settings.trouble}`); console.log(`He went from ${old} to ${NEXT} by himself, and kept the data.`);
} catch (e) { bad = e.message; }
console.log('--- update.log'); console.log(await readFile(path.join(base, 'data', 'update.log'), 'utf8').catch(() => 'there is none')); site.close(); site.closeAllConnections();
if (bad) { console.error(bad); process.exitCode = 1; }
