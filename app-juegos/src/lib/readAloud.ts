// Reads a text with the phone's or computer's own voice: free, and nothing is sent to ClassCade.
export const canReadAloud = () => typeof window !== "undefined" && "speechSynthesis" in window;

// A recorded clip. If it can't play (no internet), the device's own voice reads the text.
let clip: HTMLAudioElement | null = null;
export function playClip(url: string, text: string, voice = 0) {
  stopReading();
  const mine = new Audio(url);
  clip = mine;
  mine.playbackRate = 0.9; // a little slower for learners, with the same pitch
  const fallBack = () => { if (clip === mine) readAloud(text, voice); };
  mine.onerror = fallBack;
  mine.play().catch(fallBack);
}

export function stopReading() {
  const old = clip;
  clip = null;
  old?.pause();
  if (canReadAloud()) window.speechSynthesis.cancel();
}

// The most natural English voices of this device first. The "novelty" voices on Apple devices are left out.
const JOKES = /albert|bad news|bahh|bells|boing|bubbles|cellos|fred|good news|jester|junior|kathy|organ|ralph|superstar|trinoids|whisper|wobble|zarvox|eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley|espeak/i;
const quality = (v: SpeechSynthesisVoice) =>
  (/natural|neural|premium|enhanced|siri/i.test(v.name) ? 4 : /google/i.test(v.name) ? 3 : /samantha|daniel|karen|moira|tessa/i.test(v.name) ? 2 : 0) + (/^en[-_](US|GB)/i.test(v.lang) ? 1 : 0);
function bestVoices(): SpeechSynthesisVoice[] {
  // Without internet, a voice that lives online would stay silent.
  const all = window.speechSynthesis.getVoices().filter(v => /^en([-_]|$)/i.test(v.lang) && !JOKES.test(v.name) && (v.localService || navigator.onLine));
  return all.sort((a, b) => quality(b) - quality(a));
}
// Browsers load their voices late: ask once now, so they are there at the first tap.
if (canReadAloud()) window.speechSynthesis.getVoices();

// `voice` 0, 1, 2… gives each computer player its own voice, or its own pitch when the device has too few voices.
export function readAloud(text: string, voice = 0) {
  if (!canReadAloud()) return;
  stopReading();
  const u = new SpeechSynthesisUtterance(text);
  const voices = bestVoices();
  // A much worse voice is no good either: then it's better to share the good one.
  const good = voices.filter(v => quality(v) >= quality(voices[0]) - 1);
  const mine = good[voice % Math.max(1, good.length)];
  if (mine) u.voice = mine;
  u.lang = mine?.lang ?? "en-US";
  u.rate = 0.92;
  u.pitch = [1, 1.12, 0.9][good.length > voice ? 0 : voice % 3];
  window.speechSynthesis.speak(u);
}
