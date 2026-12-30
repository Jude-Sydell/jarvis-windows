/* A computer Jarvis has no parts for. He still runs: the globe, chat, links, Gmail, weather, web and stocks need none of this. */
import { missing } from './missing.mjs';

export function none() {
  return {
    name: 'none', trouble: '',
    can: { tab: false, wake: false, mic: false, player: false, spare: false, awake: false, pilot: false, photos: false, calendar: false, outputs: false },
    findBrowser: async () => '', update: null, tailscale: [], voiceOn: ['webgpu', 'cpu'],
    fullName: () => '', isJarvis: () => false,
    openApp() {}, startTab() {}, startEars() {}, stopEars() {}, stop() {},
    stayAwake: () => null, mic: () => { throw missing('mic'); }, player: () => null,
    spareVoice: async () => { throw missing('voice'); }
  };
}
