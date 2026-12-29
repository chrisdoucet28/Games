import type { Team, TeamColor } from "../types";
import { TEAM_COLORS } from "../data/constants";
import { shuffled } from "../utils/shuffle";

// The computer players of a classroom game with one team (and of the solo games at /play).
export type Rival = { name: string; mascot: string };
const RIVALS: Rival[] = [{ name: "Robo", mascot: "🤖" }, { name: "Hoot", mascot: "🦉" }, { name: "Dino", mascot: "🦖" }, { name: "Penny", mascot: "🐧" }];
// Two computer players that never look like the student.
export const pickRivals = (mascot?: string | null): Rival[] => shuffled(RIVALS.filter(r => r.mascot !== mascot)).slice(0, 2);

export const SOLO_CPU_ID = "cpu" as const;
// "cpu" (games with one computer player), "cpu0" and "cpu1" (games with two), "cpu0-2" in Spy Among Us.
export const isSoloCpu = (teamId: string | number): boolean => /^cpu\d?$/.test(String(teamId));

// ---- The same two computer players stay for the whole lesson, and their points add up from game to game,
// like the team's own. Kept outside React because the scoreboard and the results page (LessonGamesGenerator)
// show them too, and in localStorage so a page reload in the middle of a lesson doesn't change them.
type Stored = { team: string; at: number; players: (Rival & { score: number })[]; played: boolean };
const KEY = "classcade.rivals";
const LESSON_MS = 12 * 60 * 60 * 1000;
const teamKey = (t: Team) => `${t.id}|${t.name}`;
let stored: Stored | null = (() => {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as Stored | null;
    return s && Array.isArray(s.players) && s.players.length === 2 && Date.now() - s.at < LESSON_MS ? s : null;
  } catch { return null; }
})();
const listeners = new Set<() => void>();
const store = (next: Stored) => {
  stored = next;
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage blocked */ }
  // After the current render: a game starts its computer players while it is being drawn.
  queueMicrotask(() => listeners.forEach(l => l()));
};
export const onRivalsChange = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const storedRivals = () => stored;

const rivalColors = (team: Team): TeamColor[] => TEAM_COLORS.filter(c => c.bg !== team.color.bg && [0, 1, 3, 4].includes(TEAM_COLORS.indexOf(c)));
const toTeams = (team: Team, s: Stored): Team[] => s.players.map((p, i) => ({ id: `cpu${i}`, name: p.name, mascot: p.mascot, score: p.score, color: rivalColors(team)[i] }));
// The computer players this team has met in this lesson, or none.
export const rivalsOf = (team: Team | undefined, s: Stored | null): Team[] => (team && s && s.played && s.team === teamKey(team) ? toTeams(team, s) : []);

// Called when a game starts. A team back at 0 points starts level with them. In a new lesson they come back with the points
// saved in the class (withRivals); a team without saved ones starts level.
// `played` false: only choose them (a start page shows them before the teacher decides who plays).
export function startRivals(team: Team, played = true): Team[] {
  const known = stored && stored.team === teamKey(team) && stored.players.every(p => p.mascot !== team.mascot) ? stored : null;
  const saved = team.rivals?.length === 2 && team.rivals.every(p => p.mascot !== team.mascot) ? team.rivals : null;
  const players = known ? known.players : saved ?? pickRivals(team.mascot).map(r => ({ ...r, score: team.score }));
  const next: Stored = { team: teamKey(team), at: Date.now(), played: played || !!known?.played, players: team.score === 0 ? players.map(p => ({ ...p, score: 0 })) : players };
  store(next);
  return toTeams(team, next);
}
// The teams as they should be saved in a class: a team on its own takes its computer players along.
export function withRivals(teams: Team[]): Team[] {
  const s = stored;
  if (teams.length !== 1 || !s?.played || s.team !== teamKey(teams[0])) return teams;
  return [{ ...teams[0], rivals: s.players.map(({ name, mascot, score }) => ({ name, mascot, score })) }];
}
export function addRivalScore(id: string | number, delta: number) {
  const s = stored;
  if (!s) return;
  store({ ...s, at: Date.now(), players: s.players.map((p, i) => (`cpu${i}` === id ? { ...p, score: Math.max(0, p.score + delta) } : p)) });
}
// Reset points on the setup page: the computer players start again too.
export function forgetRivals() {
  stored = null;
  try { localStorage.removeItem(KEY); } catch { /* storage blocked */ }
  listeners.forEach(l => l());
}

// "Back to games" undoes the points of the game that was left: the computer players go back to how they were before it.
export function restoreRivals(before: ReturnType<typeof storedRivals>) {
  if (before) store(before); else forgetRivals();
}

// The opponent in games with one computer player: one of the lesson's two, or in a solo game (`student`) a fresh one.
// Its own points in the game are kept by the game itself. Callers must never pass this team's id to the
// onUpdateScore prop from the parent; scoreSoloCpu adds them to the lesson's total.
export function makeSoloCpuTeam(team: Team, student = false): Team {
  if (student) return { id: SOLO_CPU_ID, ...pickRivals(team.mascot)[0], color: rivalColors(team)[0], score: 0 };
  return { ...shuffled(startRivals(team))[0], id: SOLO_CPU_ID, score: 0 };
}
export const scoreSoloCpu = (cpu: Team, delta: number) => addRivalScore(`cpu${stored?.players.findIndex(p => p.mascot === cpu.mascot)}`, delta);

// Live-human counterpart used only by Spy Among Us, where the second participant needs to
// actually peek/speak/guess through the UI — a bot can't do that in a live spoken game.
export const TEACHER_COLOR: TeamColor = {
  name: "Teacher", bg: "#0EA5E9", light: "#E0F2FE", dark: "#0C4A6E", emoji: "🧑‍🏫",
};

export const TEACHER_ID = "teacher" as const;

export function makeTeacherTeam(): Team {
  return { id: TEACHER_ID, name: "Teacher", color: TEACHER_COLOR, mascot: "🧑‍🏫", score: 0 };
}

// The three computer players of the solo Spy Among Us.
export function makeSpyCpuTeams(mascot?: string | null): Team[] {
  return RIVALS.filter(r => r.mascot !== mascot).slice(0, 3)
    .map((r, i) => ({ id: `cpu${i}`, ...r, color: TEAM_COLORS[[0, 2, 3][i]], score: 0 }));
}
// The computer players of the classroom Spy Among Us, so that there are always four players: the lesson's two and one more
// for one team, two for two teams (`saved`: the ones a resumed game had).
export function makeSpyRivals(teams: Team[], saved?: Rival[]): Team[] {
  const lesson = teams.length === 1 ? startRivals(teams[0], false) : [];
  const free = shuffled(RIVALS.filter(r => ![...teams, ...lesson].some(t => t.mascot === r.mascot)));
  const colors = TEAM_COLORS.filter(c => ![...teams, ...lesson].some(t => t.color.bg === c.bg));
  const more = teams.length === 2 && saved?.length === 2 ? saved : free.slice(0, 4 - teams.length - lesson.length);
  return [...lesson, ...more.map((r, i) => ({ ...r, color: colors[i] }))].map(({ name, mascot, color }, i) => ({ id: `cpu${i}`, name, mascot, color, score: 0 }));
}
