// iPhones and iPads ignore `audio.volume`: every sound plays at full volume there, whatever lib/sounds.ts and
// lib/music.ts ask for, and fades do nothing. Only there, the sound goes through the Web Audio API, which does
// have a working volume. Every other device keeps playing plain <audio>.
let locked: boolean | null = null;
export function volumeLocked(): boolean {
  if (locked === null) {
    const probe = new Audio();
    probe.volume = 0.5;
    locked = probe.volume !== 0.5 && audioContext() !== null;
  }
  return locked;
}

let context: AudioContext | null = null;
export function audioContext(): AudioContext | null {
  if (context) return context;
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  const ctx = new Ctx();
  context = ctx;
  soundOverSilentSwitch(true);
  // It starts asleep until a tap, and falls asleep again after a phone call or a locked screen.
  const wake = () => { if (ctx.state !== "running") ctx.resume().catch(() => {}); };
  wake();
  for (const e of ["touchend", "click", "keydown"]) document.addEventListener(e, wake, { capture: true, passive: true });
  return ctx;
}

// An iPhone's silent switch mutes Web Audio but not plain <audio>. This keeps the games as audible as they were.
// It has to be off while the microphone listens, because "playback" doesn't allow recording.
export function soundOverSilentSwitch(on: boolean): void {
  const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
  if (!session || !context) return;
  try { session.type = on ? "playback" : "auto"; } catch { /* Not supported here: the switch decides. */ }
}

const gains = new WeakMap<HTMLAudioElement, GainNode>();

// A looping track whose volume can be set on every device, starting silent.
export function createTrack(src: string): HTMLAudioElement {
  const el = new Audio();
  const ctx = volumeLocked() ? audioContext() : null;
  if (ctx) {
    // Without this the browser won't let a sound from another address through Web Audio.
    el.crossOrigin = "anonymous";
    const gain = ctx.createGain();
    ctx.createMediaElementSource(el).connect(gain).connect(ctx.destination);
    gains.set(el, gain);
  }
  el.src = src;
  el.loop = true;
  setVolume(el, 0);
  return el;
}
export const getVolume = (el: HTMLAudioElement) => gains.get(el)?.gain.value ?? el.volume;
export function setVolume(el: HTMLAudioElement, volume: number) {
  const gain = gains.get(el);
  if (gain) gain.gain.value = volume; else el.volume = volume;
}

const clips = new Map<string, Promise<AudioBuffer>>();
const FADE_S = 0.2;
// A sound this late (the first download on a slow connection) would only confuse.
const TOO_LATE_MS = 1000;

// One short sound at the right volume, for devices where volumeLocked() is true.
export function playClip(src: string, volume: number, maxMs?: number): Promise<void> {
  const ctx = audioContext();
  if (!ctx) return Promise.resolve();
  let clip = clips.get(src);
  if (!clip) {
    clip = fetch(src).then(r => r.arrayBuffer()).then(data => ctx.decodeAudioData(data));
    clip.catch(() => clips.delete(src));
    clips.set(src, clip);
  }
  const asked = performance.now();
  return clip.then(buffer => {
    if (performance.now() - asked > TOO_LATE_MS) return;
    const source = ctx.createBufferSource(), gain = ctx.createGain();
    source.buffer = buffer;
    gain.gain.value = volume;
    source.connect(gain).connect(ctx.destination);
    source.start();
    if (maxMs !== undefined) {
      const end = ctx.currentTime + maxMs / 1000;
      gain.gain.setValueAtTime(volume, end);
      gain.gain.linearRampToValueAtTime(0, end + FADE_S);
      source.stop(end + FADE_S);
    }
  });
}
