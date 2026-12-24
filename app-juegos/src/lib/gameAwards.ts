import type { Team } from "../types";
import type { IconName } from "../components/shared/Icon";

// Secret end-of-game awards (Hot Potato, Vault Heist). The game counts things quietly while it's
// played and never shows them, so nobody knows who is winning an award until the awards screen.
export type GameAward = {
  id: string;
  icon: IconName;
  color: string;
  title: string;
  reason: string;
  points: number;
  winners: { team: Team; detail: string }[];
};

// Every team that ties for best wins, and each gets the full points. A null value means "this team
// has nothing to compare" (never answered, for example) and leaves it out.
export function pickAwardWinners(
  teams: Team[], valueOf: (t: Team) => number | null, best: "low" | "high", detail: (value: number) => string,
): GameAward["winners"] {
  const scored = teams.flatMap(team => { const value = valueOf(team); return value === null ? [] : [{ team, value }]; });
  if (!scored.length) return [];
  const top = (best === "low" ? Math.min : Math.max)(...scored.map(s => s.value));
  return scored.filter(s => s.value === top).map(s => ({ team: s.team, detail: detail(s.value) }));
}

export const secondsLabel = (ms: number) => `${(ms / 1000).toFixed(1)} seconds`;

// Reads saved per-team stats back safely: old saves have none, so every field falls back.
export function readSavedStats<T extends object>(raw: unknown, teams: { id: string | number }[], blank: () => T): Record<string | number, T> {
  const saved = (raw && typeof raw === "object" ? raw : {}) as Record<string | number, Partial<T>>;
  return Object.fromEntries(teams.map(t => [t.id, { ...blank(), ...saved[t.id] }]));
}
