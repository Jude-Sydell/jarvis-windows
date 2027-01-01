import http from 'node:http';
import { readFile, writeFile, rename, mkdir, rm, chmod } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { Past } from './past.mjs';
import { rundown, dayOf } from './rundown.mjs';
import { readFeeds, readMail, searchMail, readOneMail, quote } from './sources.mjs';
import { Claude } from './claude.mjs';
import { Drafter } from './drafts.mjs';
import { Mouth } from './mouth.mjs';
import { Tab } from './tab.mjs';
import { TabTalk } from './tabtalk.mjs';
import { Hands } from './hands.mjs';
import * as web from './web.mjs';
import { DEFAULTS, BARE, clean, cleanPhrase, accentOf, atHour, address, outfit } from './public/look.js';
import { setup as earSetup, dropName, pattern, keyCode } from './wake.mjs';
import { PACE, pace } from './pace.mjs';
import { Schoology, keep, isTest, isTestItem, workId, aim as aimSchoology } from './schoology.mjs';
import { SCHOOL } from './school.mjs';
import { FirstRun } from './firstrun.mjs';
import { Updater, QUIET } from './update.mjs';
import { OLLAMA, localLanded, chatLocal } from './local.mjs';
import { Campus, aim as aimCampus } from './campus.mjs';
import { answer as gradeAnswer } from './grades.mjs';
import { Hearing, Words, floats } from './hearing.mjs';
import { pc } from './platform/index.mjs';
import { NOT_YET, missing } from './platform/missing.mjs';
import { Jarvis } from './vesper.mjs';
import { Speaker, VOICES } from './voice.mjs';
import { Access } from './access.mjs';
import { Alerts, KINDS, newKeys, checkSub } from './alerts.mjs';
import { VoiceId, NEEDED } from './voiceid.mjs';
import { Timers, Rain, Prices, called, upLine, headline, detail } from './lookout.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const fullName = pc.fullName() || 'me'; // until you say what to call you
const PORT = +process.env.PORT || 4477, DATA = process.env.JARVIS_DATA || path.join(root, 'data');
await mkdir(DATA, { recursive: true, mode: 0o700 }); await chmod(DATA, 0o700).catch(() => {}); // yours alone, whoever made the folder
const load = (f, d) => {
  try { return { ...d, ...JSON.parse(readFileSync(path.join(DATA, f), 'utf8')) }; }
  catch (e) { if (e.code === 'ENOENT') return d; throw new Error(`${f} is damaged: ${e.message}`); }
};
const config = load('config.json', { watchlist: ['AAPL', 'NVDA', 'MSFT', 'TSLA', 'SPY', 'BTC-USD'], calendar: [], school: [], mail: null });
const memory = load('memory.json', { notes: [], done: {}, snoozed: {} });
/* Every open page, on the PC or a phone, hears at once that something changed and fetches it. */
const pages = new Map(); let soon = 0;
const changed = () => { clearTimeout(soon); soon = setTimeout(() => { for (const r of pages.keys()) r.write('data: changed\n\n'); }, 120); };
setInterval(() => { for (const r of pages.keys()) r.write(':\n\n'); }, 25000).unref();
let writing = Promise.resolve();
const save = (f, v, still) => (writing = writing.catch(() => {}).then(async () => {
  const p = path.join(DATA, f);
  await writeFile(p + '.tmp', JSON.stringify(v, null, 2), { mode: 0o600 }); await rename(p + '.tmp', p); if (!still) changed();
}));
const access = new Access({ port: PORT, config, save: () => save('config.json', config), dropped: id => { for (const [r, d] of pages) if (d === id) r.end(); vespers.delete(id); } });

/* What the PC itself has to offer: its microphone, a player, the drop-down tab. Only `pc` knows how, and `pc.can` says which of them are there. */
const speaker = new Speaker(root), words = new Words(root, DATA), helper = new Hearing({ mic: () => pc.mic(), words });
/* Calendars come from links, which can only be read. Windows has no calendar of its own that a program like this one can add to. */
const readEvents = () => readFeeds(config.calendar, 'event');
const portal = new Schoology(DATA, { moved: async at => { config.sites = { ...config.sites, schoology: at }; SCHOOL.schoology = at; await save('config.json', config); } }); await portal.load();
const campus = new Campus(DATA, changed); await campus.load(); setInterval(() => campus.refresh(), 6e4).unref();

/* Each source keeps its last good answer, so a dropped connection never blanks the page. */
const sources = {
  school: { ttl: 5 * 6e4, on: () => config.school.length, read: () => readFeeds(config.school, 'school') },
  event: { ttl: 5 * 6e4, on: () => config.calendar.length, read: readEvents },
  mail: { ttl: 2 * 6e4, on: () => !!config.mail, read: () => readMail(config.mail) }
};
for (const s of Object.values(sources)) Object.assign(s, { items: [], at: 0, tried: 0, error: '', busy: null, gen: 0 });
function refresh(s, force) {
  if (!s.on() || (!force && (s.busy || Date.now() - s.tried < s.ttl))) return s.busy;
  if (!force && /^Gmail refused/.test(s.error)) return s.busy; // a wrong password stays wrong; asking again and again only worries Google
  const gen = ++s.gen; s.tried = Date.now();
  const why = e => (e.name === 'TimeoutError' ? 'The source took too long to answer.' : e.message === 'fetch failed' ? 'Could not reach that address.' : e.message);
  return s.busy = s.read().then(i => { if (gen === s.gen) { if (JSON.stringify(i) !== JSON.stringify(s.items)) changed(); s.items = i; s.at = Date.now(); s.error = i.warn ? why(i.warn) : ''; } },
    e => { if (gen === s.gen) s.error = why(e); })
    .finally(() => { if (gen === s.gen) s.busy = null; });
}
/* School: the calendar link and the signed-in pages, merged. Only assignments and tests, minus anything turned in or past. */
function schoolItems() {
  const seen = new Map();
  for (const i of [...(sources.school.on() ? sources.school.items : []), ...(portal.on ? portal.items : [])]) {
    if (!keep(i)) continue; const test = isTestItem(i), wid = workId(i.link), day = new Date(i.at).toDateString(), key = wid || `${i.title.toLowerCase()}|${day}`;
    if (portal.isDone(i) || (test && i.at < Date.now() - 36e5)) continue;
    const old = seen.get(key) || seen.get(`${i.title.toLowerCase()}|${day}`), item = { detail: '', where: '', link: '', allDay: false, ...old, ...Object.fromEntries(Object.entries(i).filter(([, v]) => v)), kind: 'school', test: test || !!old?.test, id: wid ? `work-${wid}` : old?.id || i.id || `school-${key}` };
    if (old) for (const [k, v] of seen) if (v === old) seen.delete(k); seen.set(key, item);
  }
  return [...seen.values()];
}
async function state(force, now1) { // now1: whatever is known this moment, waiting for nothing
  const going = Object.values(sources).map(s => { const p = refresh(s, force && !s.busy); return s.at && !force ? null : p; }); if (!now1) await Promise.all(going);
  portal.refresh(sources.school.items.filter(keep), force); // runs on its own; opening every page takes a while
  campus.refresh(force);
  const now = Date.now(), schoolOn = sources.school.on() || portal.on;
  const all = [...Object.entries(sources).flatMap(([k, s]) => (k === 'school' && schoolOn ? schoolItems() : s.on() ? s.items : [])), ...memory.notes].map(i => (i.kind === 'school' && i.test == null ? { ...i, test: isTest(i.title) } : i));
  return {
    items: [...all.filter(i => !(i.kind === 'mail' && drafts.waiting(i.id))), ...drafts.items()].filter(i => !memory.done[i.id] && !(memory.snoozed[i.id] > now)),
    sources: Object.fromEntries(Object.entries(sources).map(([k, s]) => [k, { on: !!s.on(), at: s.at, error: s.on() ? s.error : '' }])), portal: portal.status(), campus: campus.status(), version: updater.version,
    now, timers: timers.list, prices: prices.list, rain: config.rain?.on ? { town: config.rain.place.name, error: rain.error, next: rain.next && { ...rain.next, title: rain.next.now ? '' : headline(rain.next, now), detail: detail(rain.next, config.rain.place.name) } } : null,
    settings: { watchlist: config.watchlist, calendar: config.calendar.length, can: pc.can, trouble: pc.trouble, school: config.school.length, mail: config.mail?.user || '' }
  };
}

const quotes = new Map();
async function cachedQuote(sym, range) {
  const k = sym + range, c = quotes.get(k);
  if (c && Date.now() - c.at < 25e3) return c.q;
  try { const q = await quote(sym, range); quotes.set(k, { at: Date.now(), q }); return q; }
  catch (e) { if (c) return { ...c.q, stale: true }; throw e; }
}

const bad = m => Object.assign(new Error(m), { status: 400 });
const SYMBOL = /^[A-Z0-9.^=-]{1,15}$/;
const links = v => {
  const l = String(v).split(/\s+/).filter(Boolean);
  for (const u of l) if (!/^(https|webcal):\/\//i.test(u)) throw bad('Feed links start with https:// or webcal://');
  return l;
};
const api = {
  'POST /api/signin': () => {}, // answered in the request handler, which can set the cookie
  'GET /api/state': async (q, _, d) => ({ ...await state(q.get('force') === '1'), away: d !== 'pc' }),
  'GET /api/quotes': async () => {
    const r = await Promise.allSettled(config.watchlist.map(s => cachedQuote(s, '1d')));
    return { quotes: r.flatMap(x => (x.status === 'fulfilled' ? [x.value] : [])), missing: config.watchlist.filter((_, i) => r[i].status === 'rejected') };
  },
  'GET /api/quote': q => {
    const s = q.get('symbol') || '', r = q.get('range') || '1d';
    if (!SYMBOL.test(s) || !['1d', '1mo', '1y'].includes(r)) throw bad('Unknown symbol or range');
    return cachedQuote(s, r);
  },
  'POST /api/watch': async (_, b) => {
    const s = String(b.symbol || '').trim().toUpperCase();
    if (!SYMBOL.test(s)) throw bad('That does not look like a ticker symbol');
    if (b.remove) config.watchlist = config.watchlist.filter(x => x !== s);
    else if (!config.watchlist.includes(s)) {
      if (config.watchlist.length >= 20) throw bad('The watchlist holds 20 symbols. Remove one first.');
      await cachedQuote(s, '1d').catch(() => { throw bad(`No quote found for ${s}`); }); config.watchlist.push(s);
    }
    await save('config.json', config); return { ok: true };
  },
  'POST /api/capture': async (_, b) => {
    const title = String(b.title || '').trim().slice(0, 300); if (!title) throw bad('Write something first');
    const kind = ['note', 'school', 'event'].includes(b.kind) ? b.kind : 'note';
    const id = /^own-[0-9a-f-]{36}$/.test(b.id) ? b.id : 'own-' + randomUUID(), have = memory.notes.find(n => n.id === id); if (have) return have; // sent twice by a phone that lost its connection
    const item = { id, kind, title, at: Number.isFinite(b.at) ? b.at : null, allDay: !!b.allDay, made: Date.now(), own: true, detail: '', where: '', link: '' };
    memory.notes.push(item); await save('memory.json', memory); return item;
  },
  'POST /api/mark': async (_, b) => {
    const id = String(b.id || ''); if (!id) throw bad('Missing item');
    delete memory.done[id]; delete memory.snoozed[id];
    if (b.done) memory.done[id] = Date.now(); else if (Number.isFinite(b.until)) memory.snoozed[id] = b.until;
    await save('memory.json', memory); return { ok: true };
  },
  'POST /api/connect': async (_, b) => {
    if ('calendar' in b) { config.calendar = links(b.calendar); reset('event'); }
    if ('school' in b) { config.school = links(b.school); reset('school'); }
    if ('mail' in b) {
      config.mail = b.mail ? { user: String(b.mail.user || '').trim(), pass: String(b.mail.pass || '').replace(/\s/g, '') } : null;
      if (config.mail && !(config.mail.user && config.mail.pass)) { config.mail = null; throw bad('Enter both the address and the app password'); }
      reset('mail');
    }
    await save('config.json', config); return state();
  }
};
Object.assign(api, {
  'POST /api/schoology': async (_, b) => {
    if (b.action === 'signin') { if (!portal.status().address) throw bad('Add your school’s Schoology address first'); portal.signIn(); } else if (b.action === 'check') portal.refresh(sources.school.items.filter(keep), true); else if (b.action === 'signout') await portal.signOut(); else throw bad('Unknown action');
    return state();
  }
});
api['POST /api/campus'] = async (_, b) => {
  if (b.action === 'signin') { if (!campus.status().address) throw bad('Add your Infinite Campus address and district code first'); campus.signIn(); } else if (b.action === 'check') await campus.refresh(true); else if (b.action === 'signout') await campus.signOut(); else throw bad('Unknown action');
  return state();
};
const reset = k => { const s = sources[k]; Object.assign(s, { items: [], at: 0, tried: 0, error: '', busy: null }); s.gen++; };

/* Small talk goes to the same local model as everything else, with no tools and so no access to anything. */
const chat = o => chatLocal({ model: brain.claude.local() || 'qwen3.5:9b', ...o, queue: fn => brain.claude.side(fn) });
/* The spoken rundown. What is on hand is used if a source is slow to wake up with the PC. */
async function briefing(since = 0) {
  const fresh = state(true).catch(() => state(false, true)), s = await Promise.race([fresh, new Promise(r => setTimeout(r, 7000)).then(() => state(false, true))]), q = await Promise.race([api['GET /api/quotes']().then(r => r.quotes).catch(() => []), new Promise(r => setTimeout(r, 4000, []))]);
  return rundown({ items: s.items, quotes: q, sees: brain.sees(), down: [['event', 'calendar'], ['mail', 'email']].filter(([k]) => sources[k].on() && sources[k].error).map(([, n]) => n), since, grades: campus.status(), rain: rain.next, hits: prices.list.filter(w => w.hit > Math.max(since, Date.now() - 864e5)) });
}
api['POST /api/hello'] = async (_, b, d) => {
  const now = Date.now(), last = memory.hello || {};
  if (b.said) { memory.hello = { day: dayOf(now), at: now }; await save('memory.json', memory); return { ok: true }; }
  const full = !!b.full || last.day !== dayOf(now); speaker.ready(); const say = await briefing(full ? 0 : last.at); vesper(d).shown = (await state()).items.filter(i => i.kind === 'mail' ? i.unread : i.at && i.at < now + 2 * 864e5).sort((a, b) => (a.kind === 'mail' ? b.at - a.at : a.at - b.at)); if (full) say.splice(-1, 1, 'That’s everything.', 'Anything I can help you with, sir?'); else say.push('Need anything?'); return { full, say };
};
const chats = load('chats.json', { chats: [] }), past = new Past(chats, () => save('chats.json', chats, true));
memory.facts ||= [];
const brain = { facts: () => memory.facts, remember: async text => { const f = { id: 'fact-' + randomUUID(), text, at: Date.now() }; memory.facts.push(f); await save('memory.json', memory); return f; }, unremember: async id => { memory.facts = memory.facts.filter(f => f.id !== id); await save('memory.json', memory); },
  chat, past, web, claude: new Claude(() => config.brain || 'local:qwen3.5:9b', { can: pc.can }), mail: { search: q => searchMail(config.mail, q), read: uid => readOneMail(config.mail, uid) }, rundown: () => briefing(), quotes: async () => (await api['GET /api/quotes']()).quotes,
  voices: VOICES, voice: () => speaker.voice, setVoice: async v => { speaker.voice = config.voice = v; await save('config.json', config); },
  helper, can: pc.can, grades: () => campus.status(), gradeAnswer: t => gradeAnswer(t, campus.status()), photosOn: () => false, items: async () => (await state()).items, macOn: () => false, sees: () => ({ event: !!sources.event.on(), mail: !!sources.mail.on(), school: !!(sources.school.on() || portal.on) }),
  mark: (id, until) => api['POST /api/mark'](null, until ? { id, until } : { id, done: true }), unmark: id => api['POST /api/mark'](null, { id }),
  capture: b => api['POST /api/capture'](null, b), quote: s => cachedQuote(s, '1d'), watch: (symbol, remove) => api['POST /api/watch'](null, { symbol, remove }),
  edit: async (id, v) => { const n = memory.notes.find(n => n.id === id); if (n) { Object.assign(n, v); await save('memory.json', memory); } },
  forget: async id => { memory.notes = memory.notes.filter(n => n.id !== id); await save('memory.json', memory); },
  restore: async i => { const { test, ...n } = i; if (!memory.notes.some(x => x.id === n.id)) memory.notes.push(n); await save('memory.json', memory); },
  refresh: () => { state(true).catch(() => {}); }, reloadCalendar: () => refresh(sources.event, true)
};
/* Timers, rain and prices. Each is saved as it changes, so a restart loses nothing. What is ready is told to the phones, and on the PC by the drop-down tab. */
const timerFile = load('timers.json', { list: [] }), priceFile = load('prices.json', { list: [] }), says = t => address(t, look().callme);
async function announce(kind, title, body, { id = '', url = '', aloud = false, ttl = 3600, phones = true } = {}) {
  if (phones && { ...KINDS, ...config.push?.kinds }[kind]) alerts.send({ title, body, id, ttl, keys: [`${kind}:${id}:${Date.now()}`] }).catch(e => console.error('alerts:', e.message));
  const say = aloud && !tab.up && !process.env.JARVIS_SILENT; // without the helper there is no tab, so his window on this PC says it
  for (const [r, d] of pages) r.write(`data: ${JSON.stringify({ told: kind, title, body, id, ...(say && d === 'pc' ? { say } : {}) })}\n\n`);
  const text = aloud ? title : `${title}\n\n${body}${/^https:/.test(url) ? `\n\n[Open the store](${url.replace(/[()]/g, c => (c === '(' ? '%28' : '%29'))})` : ''}`;
  for (let i = 0; tab.up && i < 30; i++) { if (await tabTalk.tell(text, { aloud: aloud && !process.env.JARVIS_SILENT })) return; await new Promise(r => setTimeout(r, 4000)); } // after whatever he is in the middle of
}
const timers = new Timers({ list: timerFile.list, save: () => save('timers.json', timerFile), ring: t => { console.log('timer: done'); setTimeout(() => announce('timer', says(upLine(t)), `The ${called(t)} is done.`, { id: t.id, aloud: t.mac, ttl: 600 }).catch(e => console.error('timer:', e.message)), 0); } });
const rain = new Rain({ cfg: () => config.rain, forecast: p => web.rainAhead(p), tell: (title, body) => announce('rain', title, body, { id: 'rain' }), changed }); rain.start();
const prices = new Prices({ web, quote: s => cachedQuote(s, '1d'), save: () => save('prices.json', priceFile), changed, tell: (title, body, o) => announce('price', title, body, { ...o, ttl: 12 * 3600 }) }, priceFile.list); prices.start();
Object.assign(brain, { timers, prices, rain: {
  get: () => config.rain, off: async () => { config.rain = { ...config.rain, on: false }; rain.next = null; await save('config.json', config); },
  on: async place => { if (place) { const t = await web.findTown(place); config.rain = { on: true, place: { name: t.name, lat: t.latitude, lon: t.longitude } }; } else config.rain = { ...config.rain, on: true }; rain.until = 0; await save('config.json', config); rain.look().catch(() => {}); return config.rain.place; }
} });
api['POST /api/timer'] = async (_, b) => { const id = String(b.id || ''); if (b.stop) timers.stop(id); else if (b.more > 0 && b.more <= 24 * 36e5) timers.more(id, +b.more); else throw bad('Unknown action'); await timers.saved; return state(); };
api['POST /api/price'] = async (_, b) => { if (b.stop) await prices.stop(String(b.stop)); return state(); };
api['POST /api/rain'] = async (_, b) => { if (b.on === false) await brain.rain.off(); else if (config.rain?.place) await brain.rain.on(); return state(); };
/* The first run: a welcome, and his brain and voice downloading while everything else already works. Does nothing on a PC that is already set up. */
const setup = new FirstRun({ dir: path.join(DATA, 'voice'), config, save: () => save('config.json', config), model: () => brain.claude.local(), ollama: OLLAMA, voiced: () => speaker.landed(), landed: () => { localLanded(brain.claude.local()); brain.claude.prime(brain).catch(() => {}); },
  sites: s => { for (const k of ['schoology', 'campus', 'district']) SCHOOL[k] = s[k] || ''; aimSchoology(); aimCampus(); } });
await setup.look(); speaker.waiting = setup.voice.state !== 'ready'; brain.missing = () => setup.line(); setup.run().catch(e => console.error('setup:', e.message));
/* New versions, put in by himself while nobody is using him. */
let used = Date.now(); const TOLD = new Set(['POST /api/tab/reply', 'POST /api/tab/event', 'POST /api/signin']); // these come from his own helpers
const updater = new Updater({ root, dir: DATA, config, save: () => save('config.json', config), idle: () => Date.now() - used > QUIET && !timers.running.length && !hearing && !tabTalk.on && !mouth.now && !voiceId.learning && !portal.signing && !portal.busy && !campus.signing && ![setup.brain, setup.voice].some(p => p.state === 'downloading') });
api['GET /api/update'] = () => updater.status(); api['POST /api/update'] = async (_, b) => { if (typeof b.auto === 'boolean') await updater.set({ auto: b.auto }); if (b.check) await updater.check(); if (b.now) await updater.start(); return updater.status(); };
updater.run();
api['GET /api/setup'] = () => setup.status(); api['POST /api/setup'] = (_, b) => setup.answer(b); api['POST /api/setup/retry'] = () => setup.retry();
/* Each device has its own conversation, so a yes on the phone never answers a question asked on the PC. */
setTimeout(() => brain.claude.prime(brain).catch(() => {}), 3000).unref(); setInterval(() => brain.claude.prime(brain).catch(() => {}), 10 * 6e4).unref(); // the local brain reads your items before you ask anything
const draftStore = load('drafts.json', {}), drafts = new Drafter({ store: draftStore, save: () => save('drafts.json', draftStore), cfg: () => config.mail, model: () => brain.claude.local(), name: () => config.name || fullName, queue: fn => brain.claude.side(fn) });
const draftLook = () => (sources.mail.on() ? drafts.look(sources.mail.items).then(c => c && changed()).catch(e => console.error('drafts:', e.message)) : null); setTimeout(draftLook, 90000).unref(); setInterval(draftLook, 5 * 6e4).unref();
/* "Hey Jarvis": the helper listens for his name on this PC and calls /api/wake. Its key stays the same across restarts. */
const wakeFile = path.join(DATA, 'wake.key'); let wakeKey = ''; try { wakeKey = readFileSync(wakeFile, 'utf8').trim(); } catch {} if (!wakeKey) { wakeKey = randomUUID(); writeFile(wakeFile, wakeKey, { mode: 0o600 }).catch(() => {}); }
let hearing = false, woke = 0, keysTaken = false;
/* The listener is told the words in a small file, which is read again each time it starts. */
const earFile = path.join(path.dirname(wakeFile), 'ears.json');
const startEars = async () => { if (config.wake === false || !pc.can.wake) return; await writeFile(earFile, JSON.stringify({ phrases: earSetup(look()).phrases }), { mode: 0o600 }).catch(() => {}); pc.startEars(PORT, wakeFile, earFile); };
const stopEars = () => pc.stopEars();
let earTimer = 0; const againEars = () => { clearTimeout(earTimer); earTimer = setTimeout(() => { stopEars(); earTimer = setTimeout(startEars, 900); }, 500); };
setTimeout(againEars, 4000).unref(); setInterval(startEars, 6e4).unref(); // started again if it ever quits
brain.setWake = async on => { if (on && !pc.can.wake) throw missing('wake'); config.wake = !!on; await save('config.json', config); againEars(); };
const vespers = new Map(), vesper = d => { if (!vespers.has(d)) vespers.set(d, new Jarvis({ ...brain, onPC: d === 'pc' })); return vespers.get(d); };
if (VOICES[config.voice]) speaker.voice = config.voice;
setTimeout(() => speaker.ready(), 1500).unref(); setInterval(() => speaker.ready(), 6e4).unref(); // loaded from the start, and again if it ever stops
const fit = t => address(t, look().callme); // whatever you asked to be called
const mouth = new Mouth(root, { speaker, player: pc.player, spare: pc.spareVoice, settings: () => ({ rate: PACE[look().pace], fit }) });
/* Knows your voice: once a voiceprint is learned, "Hey Jarvis" only wakes him for that voice. All of it stays on this PC. */
const voiceId = new VoiceId(path.join(DATA, 'voiceprint.json'), path.join(DATA, 'voiceid'));
voiceId.load().then(v => v.has && v.warm()); // the model is only loaded once there is a voiceprint to check against
const hum = t => mouth.make(t).then(l => mouth.play(l.id)).catch(e => console.error('voiceid:', e.message));
const learnVoice = clip => voiceId.learn(clip).then(n => { if (!n) return; console.log(`wake: learning your voice, ${n} of ${NEEDED}`); hum(n >= NEEDED ? 'Got it, sir. I’ll only answer to your voice now.' : ['One.', 'Two.', 'Three.', 'Four, once more.'][n - 1] || 'Again.'); },
  e => { console.error('wake: could not learn from that one:', e.message); hum('I didn’t catch that, sir. Once more.'); });
async function voiceAsk(text) {
  const t = String(text || '');
  if (/\bforget my voice\b|\banswer (to )?any ?(one|body)\b/i.test(t)) { await voiceId.forget(); return { say: 'Done, sir. I’ll answer to anyone again.' }; }
  if (/\b(learn|teach|remember)\b.{0,15}\bmy voice\b/i.test(t)) {
    voiceId.start(look().phrase); config.voiceOnly = true; await save('config.json', config);
    return { say: `Say “${look().phrase}” five times, sir, a second or two apart.`, speech: [look().phrase === DEFAULTS.phrase ? 'Say my name five times, sir, a second or two apart.' : 'Say the words that wake me five times, sir, a second or two apart.'] }; // spoken without the wake words, so he can't wake himself
  }
  return null;
}
/* The drop-down tab, shown by the helper. Seeing the screen and pressing things (pilot mode) is not ready on Windows, so `hands` stays unused and says so. */
const tab = new Tab({ key: wakeKey, log: m => console.error('tab:', m) });
const hands = new Hands({ tab, web, model: () => brain.claude.local() || 'qwen3.5:9b', queue: fn => brain.claude.side(fn), missing: () => (pc.can.pilot ? setup.line() : NOT_YET.pilot), confirm: (q, o) => tabTalk.confirm(q, o), log: m => console.error('hands:', m) });
const tabTalk = new TabTalk({ noPilot: () => (pc.can.pilot ? '' : NOT_YET.pilot), idle: flew => { if (flew) brain.claude.side(async () => {}); }, fit, unname: t => dropName(t, look().phrase), tab, helper, mouth, hands, busy: () => hearing, ask: async (text, over) => { const v = await voiceAsk(text); if (v) return { ...v, take: id => vesper('pc').take(id) }; const j = vesper('pc'); j.over = over; try { const r = await j.ask(text); if (r.open) showApp(); if (r.changed) changed(); return { ...r, take: id => j.take(id) }; } finally { j.over = null; } } });
const startTab = () => pc.startTab(PORT, wakeFile);
const showApp = () => pc.openApp({ shown: [...pages.values()].includes('pc') });
brain.claude.hold = () => tabTalk.pilot; // in pilot mode the model stays on the job
setTimeout(() => pc.can.pilot && hands.prime(), 90000).unref();
setTimeout(startTab, 3000).unref(); setInterval(() => tab.up || startTab(), 6e4).unref();
function look() { return clean(config.look || {}); }
const sendLook = () => { const l = look(); tab.send('look', { accent: accentOf(atHour(l)), anim: l.tabAnim, hotkey: keyCode(l.hotkey), ...(pc.can.pilot ? { pilotkey: keyCode(l.pilotkey) } : {}) }); };
/* Escape pressed twice anywhere on the PC: stop everything, here and on every open page. */
tab.on('keys', k => { if (!k.ok) console.log('tab: another program already uses that shortcut'); keysTaken = !k.ok; });
tab.on('panic', () => { console.log('panic: Escape pressed twice'); tabTalk.close(true); mouth.hush(); if (hearing) { hearing = false; helper.ask('hush', {}, 5000).catch(() => {}); } for (const r of pages.keys()) r.write('data: stop\n\n'); });
tab.on('up', sendLook); let lookHour = new Date().getHours(); setInterval(() => { const h = new Date().getHours(); if (h !== lookHour) { lookHour = h; sendLook(); } }, 30000).unref(); // the evening palette
brain.phrase = () => look().phrase;
brain.setLook = async l => { if (l?.phrase != null && !cleanPhrase(l.phrase)) throw bad('The wake phrase needs one to four words, letters only'); const was = look(); config.look = l ? clean({ ...look(), ...l }) : clean(DEFAULTS); await save('config.json', config); sendLook(); if (was.phrase !== look().phrase) againEars(); for (const r of pages.keys()) r.write('data: look\n\n'); return config.look; };
brain.replies = () => look().replies;
brain.looks = async ({ save: keep, use, drop, look: l } = {}) => {
  const all = config.looks ||= [], name = String(keep ?? use ?? drop ?? '').replace(/\s+/g, ' ').trim().slice(0, 24), at = all.findIndex(x => x.name.toLowerCase() === name.toLowerCase());
  if (use != null) { if (at < 0) throw bad(`There is no saved look called ${name}`); await brain.setLook({ ...BARE, ...all[at].look }); return all; }
  if (drop != null) { if (at >= 0) all.splice(at, 1); } else if (keep != null) { if (!name) throw bad('Give the look a name'); const one = { name, look: outfit(l || look()) }; if (at >= 0) all[at] = one; else { if (all.length >= 20) throw bad('That is twenty looks already. Delete one first'); all.push(one); } } else return all;
  await save('config.json', config); return all;
};
brain.setSound = async () => NOT_YET.sound; // Windows picks the speakers and the volume
/* What the microphone hears, streamed to the page that is holding the globe. */
helper.on('final', () => { hearing = false; });
const ears = new Set(), tell = m => { for (const r of ears) r.write(`data: ${JSON.stringify(m)}\n\n`); };
for (const e of ['level', 'heard', 'final', 'word', 'spoken']) helper.on(e, tell);
Object.assign(api, {
  'POST /api/fresh': (_, b, d) => { vesper(d).fresh(); return { ok: true }; },
  'POST /api/ask': async (_, b, d) => { if (b.do) return vesper(d).take(String(b.do)); const text = dropName(b.text, look().phrase), v = await voiceAsk(text); if (v) return v; vesper(d).outLoud = !!b.aloud; const r = await vesper(d).ask(text); if (r.hands && d === 'pc') tabTalk.start(r.hands); return r; },
  'GET /api/look': () => look(),
  'POST /api/look': async (_, b) => brain.setLook(b),
  'GET /api/looks': () => brain.looks(),
  'POST /api/looks': (_, b) => brain.looks(b),
  'POST /api/tab/reply': (_, b) => { if (!tab.valid(b.key)) throw bad('Forbidden'); tab.reply(b); return { ok: true }; },
  'POST /api/tab/event': (_, b) => { if (!tab.valid(b.key)) throw bad('Forbidden'); tab.event(b); return { ok: true }; },
  'POST /api/wake': async (_, b) => {
    if (b.key !== wakeKey) throw bad('Forbidden'); console.log(`wake: heard his name${hearing ? ', page is listening' : ''}${tabTalk.on ? `, tab is ${tabTalk.state}` : ''}`);
    const clip = typeof b.clip === 'string' && b.clip ? Buffer.from(b.clip, 'base64') : null;
    // Learning comes before the other checks, since the tab is usually still open from "learn my voice". A clip heard while he is talking may be his own voice, so it is left out.
    if (voiceId.learning && clip) { if (!mouth.now) learnVoice(clip); return { ok: false }; }
    if (hearing || tabTalk.on || Date.now() - woke < 8000) return { ok: false };
    // Windows' own listener is quick but easily fooled, so what it caught is read a second time by the better model, if that is here. A clip it can't make out still wakes him.
    if (clip && words.here) { const t = await words.of(floats(clip)).catch(() => ''); if (t && !new RegExp(pattern(look().phrase), 'i').test(t)) { console.log('wake: that was something else'); return { ok: false }; } if (hearing || tabTalk.on || Date.now() - woke < 8000) return { ok: false }; }
    if (clip && voiceId.knows(look().phrase) && config.voiceOnly !== false) {
      try { const s = await voiceId.score(clip); if (!voiceId.passes(s)) { console.log(`wake: not your voice (${s.toFixed(2)})`); return { ok: false }; } console.log(`wake: your voice (${s.toFixed(2)})`); }
      catch (e) { console.error('wake: voice check failed, waking anyway:', e.message); } // a broken check never locks him out
      if (Date.now() - woke < 8000) return { ok: false };
    }
    woke = Date.now(); const page = () => { showApp(); for (const [r, d] of pages) if (d === 'pc') r.write('data: wake\n\n'); }; if (!tab.up) page(); else tab.ask('front', {}, 1500).catch(() => ({})).then(f => (pc.isJarvis(f) ? page() : tabTalk.open(f))); return { ok: true };
  },
  'POST /api/listen': async (_, b) => { hearing = !!b.on; await helper.ask(b.on ? 'listen' : 'hush', {}, 120000); return { ok: true }; },
  'POST /api/speak': (_, b) => (b.text ? helper.ask('speak', { text: String(b.text).slice(0, 900) }) : helper.ask('quiet')),
  // The natural voice, as sound the page plays itself. With no text it just gets ready. /api/speak is the PC's own voice, kept as a fallback.
  'POST /api/say': async (_, b) => { if (!b.text) { speaker.ready(); return { ok: true }; } const t = fit(String(b.text)).slice(0, 600); return pace(await speaker.say(t).catch(e => { if (e.waiting) return pc.spareVoice(t); throw e; }), PACE[look().pace]); },
  // The PC's own player, for when Jarvis's window is not the one speaking. The answer to /api/play comes once it has been heard.
  'POST /api/make': (_, b) => mouth.make(b.text || ''),
  'POST /api/play': (_, b) => mouth.play(String(b.id)),
  'POST /api/hush': () => { mouth.hush(); return { ok: true }; }
});

Object.assign(api, {
  'GET /api/phone': () => phone(),
  'POST /api/phone': async (_, b) => { if (b.remove) await access.remove(String(b.remove)); else if ('password' in b) await access.setPassword(b.password); if ('on' in b) return phone(await access.turn(!!b.on)); return phone(); }
});
/* Notifications. The PC looks every minute, with or without a page open, and sends what is due to the phones that asked for it. */
const sentLog = load('sent.json', { map: {} }), wait = ms => new Promise(r => setTimeout(r, ms).unref());
const alerts = new Alerts({
  devices: () => config.devices, keys: () => config.push.keys, site: () => config.push.site, since: () => config.push?.since || 0, kinds: () => ({ ...KINDS, ...config.push?.kinds }), save: () => save('config.json', config),
  items: async () => (await state()).items, notTurnedIn: id => portal.on && !portal.error && portal.work[id.replace('work-', '')] === false, checkWork: async () => { if (Date.now() - portal.at > 4 * 6e4) await Promise.race([portal.refresh(sources.school.items.filter(keep), true), wait(150000)]); }
}, { map: sentLog.map, save: () => save('sent.json', sentLog) });
Object.assign(api, {
  'GET /api/alerts': (_, b, d) => { const me = config.devices.find(x => x.id === d); return { on: !!me?.push, key: config.push?.keys.public || '', kinds: { ...KINDS, ...config.push?.kinds }, phones: config.devices.filter(x => x.push).map(x => x.name) }; },
  'POST /api/alerts': async (_, b, d, site) => {
    const me = config.devices.find(x => x.id === d); config.push ||= { keys: newKeys(), since: Date.now(), kinds: {} };
    if (b.sub) { const s = checkSub(b.sub); if (!me || !s) throw bad('This phone could not be set up for notifications.'); if (me.dead === s.endpoint) return { ...api['GET /api/alerts'](null, null, d), stale: true }; delete me.dead; me.push = s; config.push.site = site; }
    if (b.off && me) delete me.push;
    if (b.kinds) for (const k of Object.keys(KINDS)) if (typeof b.kinds[k] === 'boolean') config.push.kinds[k] = b.kinds[k];
    await save('config.json', config);
    if (b.test && !(await alerts.send({ title: 'Jarvis', body: 'Notifications are working.', ttl: 300 }, d))) throw bad('It could not be sent. Turn notifications off and on again, then retry.');
    return api['GET /api/alerts'](null, null, d);
  }
});
const phone = async s => s || access.status();
/* These reach the PC's own screen, microphone or speakers, so only the PC may ask for them. */
const here = new Set(['GET /api/update', 'POST /api/update', 'GET /api/setup', 'POST /api/setup', 'POST /api/setup/retry', 'GET /api/tab', 'POST /api/tab/reply', 'POST /api/tab/event', 'POST /api/make', 'POST /api/play', 'POST /api/hush', 'POST /api/wake', 'GET /api/phone', 'POST /api/phone', 'POST /api/listen', 'POST /api/speak', 'POST /api/schoology', 'POST /api/campus', 'POST /api/connect', 'POST /api/hello']);
/* Words spoken into a phone or into Jarvis's own window, turned to text on this PC. The recording is deleted straight after. */
async function hearPhone(req) {
  const parts = []; let n = 0; for await (const c of req) { n += c.length; if (n > 25e5) throw bad('That was too long. Try a shorter one.'); parts.push(c); }
  const f = path.join(DATA, `heard-${randomUUID()}.wav`); try { await writeFile(f, Buffer.concat(parts), { mode: 0o600 }); return await helper.ask('hear', { file: f }, 60000); } finally { await rm(f, { force: true }); }
}

const types = { '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml' };
const serve = outside => http.createServer(async (req, res) => {
  const send = (code, body, type = 'application/json') => { res.writeHead(code, { 'content-type': type + '; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex, nofollow', ...(outside ? { 'strict-transport-security': 'max-age=31536000' } : {}), ...(type === 'text/html' ? { 'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; connect-src 'self' https://fonts.googleapis.com https://fonts.gstatic.com; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'" } : {}) }); res.end(body); };
  try {
    // This PC's own page, or a signed-in device on the public link. Everything else is turned away.
    const who = access.from(req, outside); if (!who.ok) return send(403, '{"error":"Forbidden"}');
    const url = new URL(req.url, who.origin), key = `${req.method} ${url.pathname}`, fn = api[key], other = req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin';
    if (url.pathname.startsWith('/api/')) {
      const mine = who.local && [`http://localhost:${PORT}`, `http://127.0.0.1:${PORT}`].includes(req.headers.origin); // Jarvis's own PC apps use either name for this PC
      if (req.method === 'POST' && req.headers.origin !== who.origin && !mine) return send(403, '{"error":"Forbidden"}');
      if (!who.device && key !== 'POST /api/signin') return send(401, '{"error":"Sign in first."}');
      if (!who.local && (here.has(key) || url.pathname === '/api/voice')) return send(400, '{"error":"Do that one on your PC."}');
    }
    if (key === 'GET /api/voice' || key === 'GET /api/changes') {
      if (other) return send(403, '{"error":"Forbidden"}');
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no' }); res.write(':\n\n');
      if (key === 'GET /api/changes') { pages.set(res, who.device.id); return req.on('close', () => pages.delete(res)); }
      ears.add(res); return req.on('close', () => { ears.delete(res); if (!ears.size && hearing) helper.ask('hush').catch(() => {}); }); // a closed page never leaves the microphone on
    }
    if (key === 'GET /api/tab') { if (other || !tab.valid(req.headers['x-jarvis-key'])) return send(403, '{"error":"Forbidden"}'); return tab.attach(res); }
    if (key === 'POST /api/hear') { if (req.headers['content-type'] !== 'audio/wav') return send(403, '{"error":"Forbidden"}'); return send(200, JSON.stringify(await hearPhone(req))); }
    if (fn) {
      if (req.method === 'POST' && !TOLD.has(key)) used = Date.now(); let body = {};
      if (req.method === 'POST') {
        if (!/^application\/json/.test(req.headers['content-type'] || '')) return send(403, '{"error":"Forbidden"}');
        let raw = ''; for await (const c of req) { raw += c; if (raw.length > (key === 'POST /api/tab/reply' && who.local ? 4e6 : key === 'POST /api/wake' && who.local ? 4e5 : 2e4)) throw bad('Too long'); }
        try { body = JSON.parse(raw) || {}; } catch { throw bad('Unreadable request'); }
      }
      if (key === 'POST /api/signin') { res.setHeader('set-cookie', await access.signIn(body.password, req.headers['user-agent'] || '')); return send(200, '{"ok":true}'); }
      const out = await fn(url.searchParams, body, who.device.id, who.origin); if (Buffer.isBuffer(out)) { res.writeHead(200, { 'content-type': out.kind || 'audio/wav', 'cache-control': out.kind ? 'private, max-age=600' : 'no-store', 'x-content-type-options': 'nosniff', 'cross-origin-resource-policy': 'same-origin' }); return res.end(out); }
      return send(200, JSON.stringify(out));
    }
    const pub = path.join(root, 'public'), file = path.join(pub, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
    if (req.method !== 'GET' || !file.startsWith(pub + path.sep)) return send(404, 'Not found', 'text/plain');
    send(200, await readFile(file), types[path.extname(file)] || 'application/octet-stream');
  } catch (e) {
    if (e.code === 'ENOENT') return send(404, 'Not found', 'text/plain');
    if (!e.status) console.error(e.message);
    send(e.status || 502, JSON.stringify({ error: e.status || /Jarvis/.test(e.message) ? e.message : 'That source did not answer. Try again in a moment.' }));
  }
});
serve(false).listen(PORT, '127.0.0.1', () => { console.log(`Jarvis is running at http://localhost:${PORT}`); if (config.password) access.status().catch(() => {}); });
alerts.start();
serve(true).listen(PORT + 1, '127.0.0.1'); // where the public link comes in
