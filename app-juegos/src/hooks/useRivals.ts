import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import type { GameProps, Team } from "../types";
import { addRivalScore, isSoloCpu, onRivalsChange, rivalsOf, startRivals, storedRivals } from "../lib/soloOpponent";

// A classroom game with one team gets two computer players. `teams` is the team plus those two (or just the
// real teams when there are several), and `updateScore` sends each score change to the right place.
export function useRivals(realTeams: Team[], onUpdateScore: GameProps["onUpdateScore"], on = true) {
  const isSolo = on && realTeams.length === 1;
  const [start] = useState(() => (isSolo ? startRivals(realTeams[0]) : []));
  const s = useSyncExternalStore(onRivalsChange, storedRivals);
  const teams = useMemo(() => {
    if (!isSolo) return realTeams;
    const now = rivalsOf(realTeams[0], s);
    return [...realTeams, ...(now.length ? now : start)];
  }, [isSolo, realTeams, s, start]);
  const updateScore = useCallback<GameProps["onUpdateScore"]>((id, delta, opts) => {
    if (isSoloCpu(id)) addRivalScore(id, delta); else onUpdateScore(id, delta, opts);
  }, [onUpdateScore]);
  return { teams, updateScore, isSolo, isRival: isSoloCpu };
}
