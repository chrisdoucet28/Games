import type { IconName } from "../components/shared/Icon";

// Everything about how a student's progress turns into XP, a level, a streak and badges lives here
// as pure functions over a small stats object — nothing about badges or levels is stored in the
// database (only the raw lessons done and practice rounds are), so tuning any number below, or
// adding a badge, takes effect for every student's existing history immediately, no migration.

export type StudentStats = {
  lessonsDone: number;
  rounds: number;
  correctAnswers: number;
  perfectRounds: number;
  streakDays: number;
  // Days the student checked in to a class (once per class per day) — see lib/classMembership.ts.
  classCheckins: number;
  // Class games a student's linked team played in, times that team won, and different games played.
  classGames?: number;
  classWins?: number;
  classGameVariety?: number;
  // Local-calendar days (YYYY-MM-DD, the student's own timezone) with any learning or practice, newest
  // first and limited to what was loaded. Drives the week strip and today's goal on the home screen.
  activeDays?: string[];
};

export const XP_PER_LESSON = 20;
export const XP_PER_CLASS_CHECKIN = 10;
export const XP_PER_CLASS_GAME = 5;
export const XP_PER_CORRECT_ANSWER = 2;
export const XP_PER_PERFECT_ROUND = 10;
// A "perfect round" needs at least this many questions, so a 1-question lucky guess doesn't count.
export const PERFECT_ROUND_MIN_QUESTIONS = 10;

export function isPerfectRound(correct: number, total: number): boolean {
  return total >= PERFECT_ROUND_MIN_QUESTIONS && correct === total;
}

// XP a single practice round is worth on its own — shown right after a round on the summary.
export function xpForRound(correct: number, total: number): number {
  return correct * XP_PER_CORRECT_ANSWER + (isPerfectRound(correct, total) ? XP_PER_PERFECT_ROUND : 0);
}

export function xpFromStats(s: StudentStats): number {
  return s.lessonsDone * XP_PER_LESSON + s.correctAnswers * XP_PER_CORRECT_ANSWER + s.perfectRounds * XP_PER_PERFECT_ROUND
    + s.classCheckins * XP_PER_CLASS_CHECKIN + (s.classGames ?? 0) * XP_PER_CLASS_GAME;
}

// Level n starts at 50·n·(n−1) XP: level 2 at 100, 3 at 300, 4 at 600, 5 at 1000 — each level asks
// for a little more than the last.
export function levelStartXp(level: number): number {
  return 50 * level * (level - 1);
}

export type LevelInfo = { level: number; xp: number; levelStart: number; nextLevelAt: number; progress: number };

export function levelInfo(xp: number): LevelInfo {
  let level = 1;
  while (levelStartXp(level + 1) <= xp) level += 1;
  const levelStart = levelStartXp(level);
  const nextLevelAt = levelStartXp(level + 1);
  return { level, xp, levelStart, nextLevelAt, progress: (xp - levelStart) / (nextLevelAt - levelStart) };
}

// ---- Weekly goal ----------------------------------------------------------------------------------
// The goal is "study on N days this week" (Monday to Sunday), not a daily streak: a student in a class
// that meets three times a week has no reason to open the app every day. A "study day" is a day with a
// lesson, a practice round or a class check-in. A missed week just starts a fresh one; nothing is lost.
export const WEEKLY_GOAL_OPTIONS = [2, 3, 5];
export const DEFAULT_WEEKLY_GOAL = 3;

function parseDayKey(k: string): Date {
  const [y, m, d] = k.split("-").map(Number);
  return new Date(y, m - 1, d);
}
function weekStart(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}
function weekCounts(activeDays: string[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const day of new Set(activeDays)) {
    const key = localDayKey(weekStart(parseDayKey(day)));
    out.set(key, (out.get(key) ?? 0) + 1);
  }
  return out;
}

// The seven days of the current week, Monday first, for the week strip.
export function currentWeekDays(now: Date = new Date()): { key: string; label: string; isToday: boolean }[] {
  const start = weekStart(now);
  const todayKey = localDayKey(now);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return { key: localDayKey(d), label: d.toLocaleDateString(undefined, { weekday: "narrow" }), isToday: localDayKey(d) === todayKey };
  });
}

export function studyDaysThisWeek(activeDays: string[], now: Date = new Date()): number {
  return weekCounts(activeDays).get(localDayKey(weekStart(now))) ?? 0;
}

// Weeks in a row that reached the goal. If this week is not there yet, counting starts from last
// week, so a streak is never lost just because the week is still in progress.
export function weekStreak(activeDays: string[], goal: number, now: Date = new Date()): number {
  const counts = weekCounts(activeDays);
  const w = weekStart(now);
  if ((counts.get(localDayKey(w)) ?? 0) < goal) w.setDate(w.getDate() - 7);
  let n = 0;
  while ((counts.get(localDayKey(w)) ?? 0) >= goal) { n += 1; w.setDate(w.getDate() - 7); }
  return n;
}

// The longest run ever. Badges use this so one that was earned can never un-earn itself later.
export function longestWeekStreak(activeDays: string[], goal: number): number {
  const weeks = [...weekCounts(activeDays)].filter(([, c]) => c >= goal).map(([k]) => parseDayKey(k).getTime()).sort((a, b) => a - b);
  let best = 0, run = 0, prev = 0;
  for (const t of weeks) {
    run = prev && Math.round((t - prev) / 86400000) === 7 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = t;
  }
  return best;
}

export function bestWeekDays(activeDays: string[]): number {
  return Math.max(0, ...weekCounts(activeDays).values());
}

export function localDayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// Consecutive days (in the student's own timezone) with any activity, counting back from today — or
// from yesterday if they haven't done anything yet today, so a streak isn't lost just because it's
// morning.
export function streakFromDates(isoDates: string[], now: Date = new Date()): number {
  const days = new Set(isoDates.map(iso => localDayKey(new Date(iso))));
  const cursor = new Date(now);
  if (!days.has(localDayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (days.has(localDayKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

// A badge is "earned" once its progress reaches its target; the same numbers draw the progress bar on
// a locked badge ("7/10 lessons"), so a student always sees how close the next one is.
export type BadgeDef = {
  id: string; name: string; description: string; icon: IconName;
  progress: (s: StudentStats, level: number) => { current: number; target: number };
};

const count = (current: number, target: number) => ({ current: Math.min(current, target), target });

export const BADGES: BadgeDef[] = [
  { id: "first_steps", name: "First Steps", description: "Finish your first lesson", icon: "bookOpen", progress: s => count(s.lessonsDone, 1) },
  { id: "first_round", name: "Warm-Up", description: "Finish a quiz or a solo game", icon: "target", progress: s => count(s.rounds, 1) },
  { id: "on_a_roll", name: "On a Roll", description: "Study on 3 different days in one week", icon: "flame", progress: s => count(bestWeekDays(s.activeDays ?? []), 3) },
  { id: "bookworm", name: "Bookworm", description: "Finish 10 lessons", icon: "books", progress: s => count(s.lessonsDone, 10) },
  { id: "sharpshooter", name: "Sharpshooter", description: "Get 10 or more answers with no mistakes", icon: "bolt", progress: s => count(s.perfectRounds, 1) },
  { id: "class_regular", name: "Class Regular", description: "Play in class on your phone on 5 days", icon: "controller", progress: s => count(s.classCheckins, 5) },
  { id: "week_warrior", name: "Week Warrior", description: "Reach a 3-day study week 4 weeks in a row", icon: "flame", progress: s => count(longestWeekStreak(s.activeDays ?? [], 3), 4) },
  { id: "century", name: "Century", description: "Answer 100 practice questions correctly", icon: "medal", progress: s => count(s.correctAnswers, 100) },
  { id: "scholar", name: "Scholar", description: "Finish 25 lessons", icon: "school", progress: s => count(s.lessonsDone, 25) },
  { id: "quiz_fan", name: "Quiz Fan", description: "Finish 25 quizzes or solo games", icon: "chart", progress: s => count(s.rounds, 25) },
  { id: "perfectionist", name: "Perfectionist", description: "Do 5 rounds of 10 or more with no mistakes", icon: "sparkle", progress: s => count(s.perfectRounds, 5) },
  { id: "level_5", name: "Level 5", description: "Reach level 5", icon: "crown", progress: (_s, level) => count(level, 5) },
  { id: "class_star", name: "Class Star", description: "Play in class on your phone on 10 days", icon: "star", progress: s => count(s.classCheckins, 10) },
  { id: "team_player", name: "Team Player", description: "Play 5 games with your class team", icon: "controller", progress: s => count(s.classGames ?? 0, 5) },
  { id: "champions", name: "Champions", description: "Win a game with your class team", icon: "trophy", progress: s => count(s.classWins ?? 0, 1) },
  { id: "game_explorer", name: "Game Explorer", description: "Play 5 different games in class", icon: "dice", progress: s => count(s.classGameVariety ?? 0, 5) },
  { id: "master", name: "Grammar Master", description: "Finish 50 lessons", icon: "trophy", progress: s => count(s.lessonsDone, 50) },
  { id: "level_10", name: "Level 10", description: "Reach level 10", icon: "gem", progress: (_s, level) => count(level, 10) },
];

export function isBadgeEarned(b: BadgeDef, s: StudentStats, level: number): boolean {
  const p = b.progress(s, level);
  return p.current >= p.target;
}

export function earnedBadgeIds(s: StudentStats): string[] {
  const level = levelInfo(xpFromStats(s)).level;
  return BADGES.filter(b => isBadgeEarned(b, s, level)).map(b => b.id);
}
