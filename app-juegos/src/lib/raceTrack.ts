import type { IconName } from "../components/shared/Icon";

// Race Track's board and shop, shared by the classroom game (RaceTrackGame) and the solo one (SoloRace),
// so both always race on the same track.
export const TOTAL = 60;

export type ZoneDef = { id: string; label: string; short: string; icon: IconName; color: string; end: number };
export const ZONES: ZoneDef[] = [
  { id: "correct grammar mistakes", label: "Error Correction", short: "Error Fix", icon: "search", color: "#60A5FA", end: 15 },
  { id: "choose correct grammar", label: "Multiple Choice", short: "Multi Choice", icon: "options", color: "#4ADE80", end: 30 },
  { id: "fill in the blank", label: "Fill the Blank", short: "Fill Blank", icon: "pencil", color: "#F97316", end: 45 },
  { id: "speaking task", label: "Speaking", short: "Speaking", icon: "mic", color: "#F7C948", end: 60 },
];
export function getZone(pos: number): ZoneDef {
  return ZONES.find(z => pos <= z.end) || ZONES[ZONES.length - 1];
}

export type SpaceId = "normal" | "boost" | "mud" | "shortcut" | "trap" | "teleport" | "coin" | "shield" | "lucky" | "question";
export const SPACE_DEFS: { id: SpaceId; icon: IconName | null; color: string; weight: number }[] = [
  { id: "normal", icon: null, color: "#4ADE80", weight: 38 },
  { id: "boost", icon: "bolt", color: "#F7C948", weight: 10 },
  { id: "mud", icon: "mud", color: "#92400E", weight: 8 },
  { id: "shortcut", icon: "rocket", color: "#7C3AED", weight: 6 },
  { id: "trap", icon: "explosion", color: "#EF4444", weight: 8 },
  { id: "teleport", icon: "vortex", color: "#06B6D4", weight: 5 },
  { id: "coin", icon: "coin", color: "#FBBF24", weight: 9 },
  { id: "shield", icon: "shield", color: "#3B82F6", weight: 6 },
  { id: "lucky", icon: "clover", color: "#EC4899", weight: 6 },
  { id: "question", icon: "help", color: "#F97316", weight: 4 },
];

export const POWERUPS: { id: string; label: string; icon: IconName; desc: string; cost: number }[] = [
  { id: "rocket", label: "Rocket", icon: "rocket", desc: "+6 spaces on your next roll", cost: 15 },
  { id: "swap", label: "Swap", icon: "refresh", desc: "Switch places with a random team", cost: 20 },
  { id: "shield", label: "Shield", icon: "shield", desc: "Blocks the next trap / mud / teleport", cost: 10 },
  { id: "double", label: "Double Roll", icon: "dice", desc: "Roll twice next turn (powers through mud)", cost: 20 },
  { id: "banana", label: "Banana Trap", icon: "banana", desc: "Place a trap on a random space", cost: 10 },
];

export type TrackSpace = { type: SpaceId | "start" | "finish"; color: string; icon?: IconName | null; banana?: boolean };
export type FxRing = { idx: number; color: string; icon: IconName | null; key: number };

// A teleport jumps up to 10 spaces forward or back. It never lands in the last 10 spaces, and a car that is
// already there can only go back: a teleport must not decide the race.
export function teleportFrom(pos: number): number {
  const from = Math.max(1, pos - 10), to = Math.min(TOTAL - 11, pos + 10);
  const spots = Array.from({ length: to - from + 1 }, (_, i) => from + i).filter(i => i !== pos);
  return spots[Math.floor(Math.random() * spots.length)];
}

export function buildTrack(): TrackSpace[] {
  const pool: SpaceId[] = [];
  SPACE_DEFS.forEach(s => { for (let w = 0; w < s.weight; w++) pool.push(s.id); });
  const track: TrackSpace[] = [];
  for (let i = 0; i <= TOTAL; i++) {
    if (i === 0) track.push({ type: "start", color: "#4ADE80" });
    else if (i === TOTAL) track.push({ type: "finish", color: "#F7C948" });
    else {
      const id = pool[Math.floor(Math.random() * pool.length)];
      const def = SPACE_DEFS.find(s => s.id === id)!;
      track.push({ type: id, color: def.color, icon: def.icon, banana: false });
    }
  }
  return track;
}

// The track is drawn `width` units wide (800 in class) and `height` tall. On a wide screen the question sits inside it,
// so the height grows when a long question needs more room (see trackHeight in the component).
export const TRACK_TOP = 55, TRACK_BOTTOM_MARGIN = 60;
export function computeTrackPositions(height: number, width = 800): { x: number; y: number }[] {
  const T = TRACK_TOP, B = height - TRACK_BOTTOM_MARGIN, narrow = width < 640, L = narrow ? 40 : 50, R = width - (narrow ? 26 : 50);
  const perim = 2 * (R - L) + 2 * (B - T);
  const step = perim / (TOTAL + 1);
  const pos: { x: number; y: number }[] = [];
  for (let i = 0; i <= TOTAL; i++) {
    const d = i * step;
    const tl = R - L, rl = B - T, bl = R - L;
    let x: number, y: number;
    if (d <= tl) { x = L + d; y = T; }
    else if (d <= tl + rl) { x = R; y = T + (d - tl); }
    else if (d <= tl + rl + bl) { x = R - (d - tl - rl); y = B; }
    else { x = L; y = B - (d - tl - rl - bl); }
    pos.push({ x: Math.round(x), y: Math.round(y) });
  }
  return pos;
}
