import { useEffect, useRef, useState } from "react";
import { getStudentStats, recordPracticeRound } from "../lib/studentProgress";
import { BADGES, earnedBadgeIds, levelInfo, xpForRound, xpFromStats, type StudentStats } from "../data/studentRewards";

// What a signed-in student gets back after a finished quiz or solo game, worked out by comparing their
// totals from just before and just after it was recorded.
export type RoundReward =
  | { status: "saving" }
  | { status: "error" }
  | { status: "saved"; xp: number; level: number; leveledUp: boolean; newBadgeNames: string[] };

export type FinishedRound = { id: string; topics: string[]; correct: number; total: number };

export function useRoundReward(isStudent: boolean) {
  const [reward, setReward] = useState<RoundReward | null>(null);
  const beforeRef = useRef<StudentStats | null>(null);
  const lastRef = useRef<FinishedRound | null>(null);

  useEffect(() => {
    if (!isStudent) return;
    getStudentStats().then(s => { beforeRef.current ??= s; }).catch(() => {});
  }, [isStudent]);

  // Safe to call again with the same round (the id makes a second save do nothing).
  const report = async (round: FinishedRound) => {
    lastRef.current = round;
    setReward({ status: "saving" });
    try {
      const before = beforeRef.current ?? (await getStudentStats());
      beforeRef.current = before;
      await recordPracticeRound(round);
      const after = await getStudentStats();
      const beforeBadges = new Set(earnedBadgeIds(before));
      const afterBadges = new Set(earnedBadgeIds(after));
      const beforeLevel = levelInfo(xpFromStats(before)).level;
      const afterLevel = levelInfo(xpFromStats(after)).level;
      beforeRef.current = after;
      setReward({
        status: "saved",
        xp: xpForRound(round.correct, round.total),
        level: afterLevel,
        leveledUp: afterLevel > beforeLevel,
        newBadgeNames: BADGES.filter(b => afterBadges.has(b.id) && !beforeBadges.has(b.id)).map(b => b.name),
      });
    } catch {
      setReward({ status: "error" });
    }
  };

  return {
    reward, report,
    reset: () => setReward(null),
    retry: () => { if (lastRef.current) void report(lastRef.current); },
  };
}
