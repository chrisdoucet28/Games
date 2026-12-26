import type { IconName } from "../components/shared/Icon";
import { POWERUPS, TOTAL, type TrackSpace } from "./raceTrack";
import type { SoundName } from "./sounds";

// The solo race's rules. Every space does what it does in the classroom game (RaceTrackGame.resolveLanding).

export type Racer = { name: string; mascot: string; bg: string; dark: string; pos: number; coins: number; shields: number; skip: boolean; powerups: string[] };
export type Landing = { racer: Racer; msg: string; color: string; icon: IconName; sfx?: SoundName; usedBanana: boolean };

// How often a computer player gets the task right, and so rolls. Checked by simulation for the solo race: a student who gets 8 in 10 right wins
// 7 in 10 races on Easy, half on Medium and a third on Hard.
export const RIVAL_ROLLS = { easy: 0.55, medium: 0.75, hard: 0.88 } as const;

export const d6 = () => 1 + Math.floor(Math.random() * 6);

// A banana trap stops a car as soon as it is crossed.
export function travel(from: number, spaces: number, track: TrackSpace[]): number {
  const target = Math.min(TOTAL, from + spaces);
  for (let i = from + 1; i <= target; i += 1) if (track[i].banana) return i;
  return target;
}

// One right answer for a computer player. It plays the shop like a student would: it buys a Rocket as
// soon as it can, and uses a Rocket or a Double Roll on its next roll. (Swap and Banana it leaves alone.)
export function rivalRoll(r: Racer, track: TrackSpace[]): { racer: Racer; note: string; bananaAt: number | null } {
  let coins = r.coins;
  const powerups: string[] = r.powerups.filter(id => id === "rocket" || id === "double");
  const rocketCost = POWERUPS.find(p => p.id === "rocket")!.cost;
  if (!powerups.includes("rocket") && coins >= rocketCost) { coins -= rocketCost; powerups.push("rocket"); }
  const spend = (id: string) => { const i = powerups.indexOf(id); if (i < 0) return false; powerups.splice(i, 1); return true; };
  const double = spend("double");
  if (r.skip && !double) return { racer: { ...r, coins, powerups, skip: false }, note: `${r.name} is stuck in the mud.`, bananaAt: null };
  const rocket = spend("rocket");
  const rolled = d6() + (double && !r.skip ? d6() : 0);
  const at = travel(r.pos, rolled + (rocket ? 6 : 0), track);
  const l = land({ ...r, coins, powerups, skip: false }, at, track);
  const how = `${double ? (r.skip ? " out of the mud with a Double Roll" : " twice") : ""}`;
  return { racer: l.racer, note: `${r.name} rolls${how}: ${rolled}${rocket ? " + 6 with a Rocket" : ""}.${l.icon === "check" ? "" : ` ${l.msg}`}`, bananaAt: l.usedBanana ? at : null };
}

export function land(r: Racer, at: number, track: TrackSpace[]): Landing {
  const you = r.name === "You";
  const v = (mine: string, theirs: string) => (you ? `You ${mine}` : `${r.name} ${theirs}`);
  const go = (to: number, msg: string, color: string, icon: IconName, sfx?: SoundName, patch: Partial<Racer> = {}, usedBanana = false): Landing =>
    ({ racer: { ...r, ...patch, pos: Math.max(0, Math.min(TOTAL, to)) }, msg, color, icon, sfx, usedBanana });
  const blocked = (what: string, usedBanana = false) =>
    go(at, `${you ? "Your" : `${r.name}'s`} shield blocks the ${what}!`, "#3B82F6", "shield", "rtShield", { shields: r.shields - 1 }, usedBanana);
  const gift = (start: string, color: string, icon: IconName, sfx: SoundName) => {
    const pu = POWERUPS[Math.floor(Math.random() * POWERUPS.length)];
    return go(at, `${start} ${v("get", "gets")} a power-up: ${pu.label}!`, color, icon, sfx, pu.id === "shield" ? { shields: r.shields + 1 } : { powerups: [...r.powerups, pu.id] });
  };

  if (at >= TOTAL) return go(TOTAL, `${v("cross", "crosses")} the finish line!`, "#F7C948", "checkeredFlag");
  if (track[at].banana) return r.shields > 0 ? blocked("banana trap", true) : go(at - 3, `Banana trap! ${v("slide", "slides")} back 3 spaces!`, "#FFE066", "banana", "rtBanana", {}, true);
  switch (track[at].type) {
    case "boost": return go(at + 3, `Boost! ${v("zoom", "zooms")} forward 3 extra spaces!`, "#F7C948", "bolt", "rtBoost");
    case "shortcut": return go(at + 5, `Shortcut! ${v("race", "races")} ahead 5 spaces!`, "#A78BFA", "rocket", "rtShortcut");
    case "mud": return r.shields > 0 ? blocked("mud") : go(at, `Mud! ${v("are", "is")} stuck and ${you ? "lose your" : "loses the"} next roll!`, "#D6A574", "mud", "rtMud", { skip: true });
    case "trap": return r.shields > 0 ? blocked("trap") : go(at - 3, `Trap! ${v("go", "goes")} back 3 spaces!`, "#EF4444", "explosion", "rtTrap");
    case "teleport": {
      if (r.shields > 0) return blocked("teleport");
      const to = 1 + Math.floor(Math.random() * (TOTAL - 1));
      return go(to, `Teleport! ${v("warp", "warps")} to space ${to}!`, "#06B6D4", "vortex", "rtTeleport");
    }
    case "coin": return go(at, `Coin! ${v("collect", "collects")} 10 coins!`, "#FBBF24", "coin", "rtCoin", { coins: r.coins + 10 });
    case "shield": return go(at, `${v("pick", "picks")} up a Shield! It blocks the next bad space.`, "#3B82F6", "shield", "rtShield", { shields: r.shields + 1 });
    case "question": return gift("Bonus!", "#F97316", "help", "rtPowerup");
    case "lucky": {
      const n = Math.floor(Math.random() * 5);
      if (n === 0) return go(at, `Lucky! ${v("find", "finds")} 20 coins!`, "#EC4899", "clover", "rtLucky", { coins: r.coins + 20 });
      if (n === 1) return go(at + 4, `Lucky! ${v("leap", "leaps")} forward 4 spaces!`, "#EC4899", "clover", "rtLucky");
      if (n === 2) return go(at, `Lucky! ${v("get", "gets")} a free Shield!`, "#EC4899", "clover", "rtLucky", { shields: r.shields + 1 });
      if (n === 3) return go(at, `Lucky! ${v("get", "gets")} 15 coins!`, "#EC4899", "clover", "rtLucky", { coins: r.coins + 15 });
      return gift("Lucky!", "#EC4899", "clover", "rtLucky");
    }
    default: return go(at, "Normal space. Keep racing!", "#4ADE80", "check");
  }
}
