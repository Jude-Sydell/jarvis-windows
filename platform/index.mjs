/* The one place that knows which computer this is. Everything else asks `pc` and never calls Windows itself.
   On Windows it is win32.mjs. Anywhere else (a Mac running the tests, say) it is none.mjs, where every part is missing and says so. */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { windows } from './win32.mjs';
import { none } from './none.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const choose = (os, opts) => (os === 'win32' ? windows(opts) : none(opts));
export const pc = choose(process.platform, { root, data: process.env.JARVIS_DATA || path.join(root, 'data'), port: +process.env.PORT || 4477 });
