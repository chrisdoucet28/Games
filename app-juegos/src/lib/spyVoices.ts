// Recorded voices (ElevenLabs) for what the computer players say in Spy Among Us. Computer player 1, 2 and 3 always have voice 0, 1 and 2,
// and say crewmate sentence 0, 1 and 2, so each of those is recorded once. The spy's sentence is recorded in one or two voices only:
// in a recorded round, a computer spy is always a player whose voice has it (see `recordedSpyVoice`).
// Record more: scripts/generate-spy-voices.ts. A round whose sentences change is no longer in SPY_CLIPS, and uses the device's voice again.
import { SPY_CLIPS } from "../data/spyClips";

const CLIP_BASE = "https://es8h1nft4dvfmlmp.public.blob.vercel-storage.com/audio/spy";
export const SPY_VOICES = ["Will", "Jessica", "Chris"] as const;
const recorded = new Set(SPY_CLIPS.split(" "));

// A short name for a round, from its four sentences (cyrb53).
export function spyRoundKey(talks: string[]): string {
  const text = talks.join("|");
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

// The voices that say the spy's sentence. The third voice needs a second one, for games with only two computer players.
export function spyVoicesOf(key: string): number[] {
  const n = parseInt(key.slice(-6), 36);
  return n % 3 < 2 ? [n % 3] : [2, Math.floor(n / 3) % 2];
}

export const clipName = (key: string, sentence: number, voice: number) => `${key}-${sentence}-${voice}.mp3`;
export const clipUrl = (talks: string[], sentence: number, voice: number) => `${CLIP_BASE}/${clipName(spyRoundKey(talks), sentence, voice)}`;

// Which computer player is the spy in a recorded round when one of them is, or -1 when this round has no recordings that fit
// this many computer players. Then everybody uses the device's voice: a different voice for one player would give the spy away.
export function recordedSpyVoice(talks: string[] | undefined, players: number): number {
  if (talks?.length !== 4) return -1;
  const key = spyRoundKey(talks);
  return recorded.has(key) ? spyVoicesOf(key).find(v => v < players) ?? -1 : -1;
}
