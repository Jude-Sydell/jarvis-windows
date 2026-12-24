/* What Jarvis says when a part is not there. One list, so the server, the voice and the page all say the same thing. */
export const NOT_YET = {
  pilot: 'I can’t see your screen or use your apps on a Windows PC yet, sir. That part of Jarvis isn’t ready.',
  tab: 'The drop-down tab isn’t running on this PC, sir.',
  wake: 'I can’t listen for my name on this PC, sir. Double-click the globe to talk to me.',
  photos: 'I can’t look through photos on a Windows PC yet, sir.',
  calendar: 'I can only read calendars through a link on a Windows PC. Add one under Sources, Calendar.',
  sound: 'I use whatever speakers and volume your PC is set to, sir. You can change them in Windows.',
  mic: 'Jarvis can’t use the microphone outside his own window on this PC.',
  voice: 'Jarvis has no spare voice on this PC.',
  hear: 'Jarvis is still downloading what he needs to understand speech. You can type to him meanwhile.',
  brain: 'Jarvis’s brain isn’t answering right now. Check that Ollama is running, or restart this PC.',
  other: 'Jarvis can’t do that on this PC yet.'
};
/* `status` lets the server pass the words on as they are; `code` is how the code tells this from a real fault. */
export const missing = part => Object.assign(new Error(NOT_YET[part] || NOT_YET.other), { status: 400, code: 'unavailable', part });
