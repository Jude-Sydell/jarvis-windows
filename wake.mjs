/* The words that wake him, as the listener needs them, and the numbers Windows has for keys. Both are chosen in Look. */
import { DEFAULTS } from './public/look.js';

const JARVIS = 'jarvis|jarvas|jervis|jarvi[sz]e?|javis|jarves', SOUNDS = { jarvis: JARVIS, hey: 'hey|hay|hi', ok: 'ok|okay', okay: 'ok|okay' };
const tidy = p => String(p || '').toLowerCase().replace(/’/g, "'").trim();
export const isDefault = p => tidy(p) === tidy(DEFAULTS.phrase);
/* Speech recognition gets a letter wrong now and then, so a longer word may be off by one, though never in its first letter. */
const word = w => SOUNDS[w] || (w.length < 5 ? w : [w, ...[...w].slice(1).map((_, i) => `${w.slice(0, i + 1)}\\w?${w.slice(i + 2)}`)].join('|'));
/* What to look for in what was heard. His own name is enough by itself; words of your own have to be said in full. */
export const pattern = p => (isDefault(p) ? `\\b(?:${JARVIS})\\b` : `\\b${tidy(p).split(' ').map(w => `(?:${word(w)})`).join("[^a-z0-9]*")}\\b`);
/* "Hey Friday, take over" is "take over" once he is awake. */
export const dropName = (text, p) => (isDefault(p) ? text : String(text ?? '').replace(new RegExp(`^${pattern(p)}[\\s,.!?]+(?=\\S)`, 'i'), ''));

/* Windows virtual-key codes, and the bits RegisterHotKey takes for the keys held with them. */
const ROWS = { Return: 0x0D, Space: 0x20, Left: 0x25, Up: 0x26, Right: 0x27, Down: 0x28, ';': 0xBA, '=': 0xBB, ',': 0xBC, '-': 0xBD, '.': 0xBE, '/': 0xBF, '`': 0xC0, '[': 0xDB, '\\': 0xDC, ']': 0xDD, "'": 0xDE }, BITS = { option: 1, ctrl: 2, shift: 4 };
const code = k => ROWS[k] ?? (/^[A-Z0-9]$/.test(k) ? k.charCodeAt(0) : /^F\d+$/.test(k) ? 0x6F + +k.slice(1) : undefined);
export const keyCode = h => ({ code: code(h.key), mods: h.mods.reduce((n, m) => n | BITS[m], 0) });
/* Windows listens for whole phrases, so it is given them ready made. His name alone is left out: a listener like this one hears short words everywhere. `pattern` then checks what was really said. */
export const setup = look => ({ phrases: isDefault(look.phrase) ? ['hey jarvis', 'okay jarvis'] : [tidy(look.phrase)], pattern: pattern(look.phrase) });
