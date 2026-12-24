/* Turns speech into words on this PC, in a process of its own so the dashboard never stutters. The model is Moonshine base (Useful Sensors, MIT), fetched on the first run into data/voice/moonshine. */
import path from 'node:path';
import { env, pipeline } from '@huggingface/transformers';

const dir = process.argv[2]; env.allowRemoteModels = false; env.localModelPath = path.dirname(dir) + path.sep;
const ready = pipeline('automatic-speech-recognition', path.basename(dir), { dtype: 'q8', device: 'cpu' }); ready.catch(() => {});
let line = Promise.resolve();
process.on('message', ({ id, sound }) => { line = line.then(async () => { try {
  // Left alone the library allows no words at all for less than a second of sound, so "yes" would come back empty.
  const r = await (await ready)(sound, { max_new_tokens: Math.max(8, Math.ceil(sound.length / 16000 * 6)) }); process.send({ id, text: r.text.trim() });
} catch (e) { process.send({ id, error: e.message }); } }); });
process.on('disconnect', () => process.exit());
