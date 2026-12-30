/* node win/browser.check.mjs   (real Windows only) Finds a browser the way the school sign-in does, opens it hidden, and reads a page through the private pipe. No account and no real site. */
import http from 'node:http';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pc } from '../platform/index.mjs';
import { launch } from '../schoology.mjs';

const site = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end('<title>Pretend school</title>'); }); await new Promise(ok => site.listen(0, '127.0.0.1', ok));
const bin = await pc.findBrowser(); console.log('Found:', bin || 'nothing'); const b = await launch(await mkdtemp(path.join(tmpdir(), 'jarvis-browser-')), false, `http://127.0.0.1:${site.address().port}/`);
let title = '';
try {
  for (let i = 0; i < 20 && title !== 'Pretend school'; i++) { await new Promise(r => setTimeout(r, 500)); title = (await b.send('Target.getTargets')).targetInfos.find(t => t.type === 'page')?.title || ''; }
} finally { await b.close(); site.close(); site.closeAllConnections(); }
console.log('Read:', title || 'nothing'); if (title !== 'Pretend school') process.exitCode = 1;
