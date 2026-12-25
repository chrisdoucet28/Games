import { getPracticeQuestions, type PracticeItem } from "./practiceContent";
import type { IconName } from "../components/shared/Icon";

// Solo games: small versions of the classroom games that one student plays alone at /play. Nobody is
// there to judge an answer, so they only use questions the computer can check for certain:
// multiple choice, right-or-wrong sentences, and rebuilding a corrected sentence from its own words.
export type SoloGameId = "whack" | "auction" | "racetrack";
export type SoloLevel = "easy" | "medium" | "hard";

export type McqItem = Extract<PracticeItem, { kind: "mcq" }>;
export type SentenceItem = Extract<PracticeItem, { kind: "auction" }>;
export type FixItem = Extract<PracticeItem, { kind: "reveal" }>;
export type SoloQuestions = { mcq: McqItem[]; sentences: SentenceItem[]; fixes: FixItem[] };

export type SoloAnswer = { item: PracticeItem; correct: boolean };
export type SoloOutcome = {
  won: boolean;
  headline: string;
  result: string;
  // Compared with the best on this device. Race Track counts turns, so there a lower number is better.
  best: { value: number; lowerIsBetter?: boolean; unit: string } | null;
  answers: SoloAnswer[];
};
export type SoloGameProps = { questions: SoloQuestions; level: SoloLevel; mascot: string; onFinish: (o: SoloOutcome) => void; onLeave: () => void };

export const SOLO_GAMES: {
  id: SoloGameId; name: string; icon: IconName; blurb: string; minutes: string;
  accent: string; muted: string; bg: string;
  steps: { title: string; body: string }[];
  levelQuestion: string; levels: { id: SoloLevel; title: string; body: string }[];
}[] = [
  {
    id: "whack", name: "Word Whack", icon: "hammer", blurb: "Hit the mole with the right word before it hides.", minutes: "2 min",
    accent: "#BEF264", muted: "#D9F99D", bg: "radial-gradient(ellipse at 50% -10%,#65A30D 0%,#365314 45%,#0F1A05 100%)",
    steps: [
      { title: "Read", body: "On a phone, turn it sideways. A sentence appears with a gap." },
      { title: "Whack", body: "Hit the mole with the right word before it hides." },
      { title: "Combo", body: "Right answers in a row are worth more points." },
    ],
    levelQuestion: "How fast are the moles?",
    levels: [{ id: "easy", title: "Easy", body: "They stay longer." }, { id: "medium", title: "Medium", body: "In between." }, { id: "hard", title: "Hard", body: "They hide fast." }],
  },
  {
    id: "auction", name: "Sentence Auction", icon: "gavel", blurb: "Is the sentence right or wrong? Bet your coins on it.", minutes: "4 min",
    accent: "#FCD34D", muted: "#DDD6FE", bg: "radial-gradient(ellipse at 50% -10%,#6D28D9 0%,#2E1065 45%,#0F0524 100%)",
    steps: [
      { title: "Read", body: "Is the sentence correct, or does it have a mistake?" },
      { title: "Bet", body: "Bet more when you are sure. Right wins the bet, wrong loses it." },
      { title: "Beat them", body: "After 10 sentences, finish richer than two computer players." },
    ],
    levelQuestion: "How good are the computer players?",
    levels: [{ id: "easy", title: "Easy", body: "They guess a lot." }, { id: "medium", title: "Medium", body: "Usually right." }, { id: "hard", title: "Hard", body: "Very often right." }],
  },
  {
    id: "racetrack", name: "Race Track", icon: "checkeredFlag", blurb: "Answer to roll the dice. Get to the finish first.", minutes: "7 min",
    accent: "#FCA5A5", muted: "#CBD5E1", bg: "radial-gradient(ellipse at 40% 40%,#0E2040 0%,#060E1C 100%)",
    steps: [
      { title: "Answer", body: "Get it right to roll the dice and move." },
      { title: "Watch out", body: "Boosts push you forward. Mud and traps slow you down. Coins buy power-ups in the shop." },
      { title: "Win", body: "Reach the finish before two computer players." },
    ],
    levelQuestion: "How hard is the race?",
    levels: [{ id: "easy", title: "Easy", body: "No clock, slow rivals." }, { id: "medium", title: "Medium", body: "A clock on each question." }, { id: "hard", title: "Hard", body: "Less time, fast rivals." }],
  },
];

export const soloGame = (id: string | null) => SOLO_GAMES.find(g => g.id === id) ?? null;

// The practice_rounds table takes at most 10 topics per round.
export const MAX_SOLO_TOPICS = 10;
export const soloUrl = (game: SoloGameId | null, topics: string[]) =>
  `/play?${game ? `game=${game}&` : ""}topics=${topics.slice(0, MAX_SOLO_TOPICS).join(",")}`;

export const words = (sentence: string) => sentence.trim().split(/\s+/);
export const stripQuotes = (s: string) => s.trim().replace(/^['"‘“]([\s\S]*)['"’”]$/, "$1");

// A correction can be rebuilt from word tiles only if there is exactly one answer, not "A / B" or a note.
function isBuildable(item: PracticeItem): item is FixItem {
  if (item.kind !== "reveal" || item.question.type !== "correct grammar mistakes") return false;
  const answer = String(item.question.answer ?? "");
  const n = words(answer).length;
  return !/[()/|→\n]|\bor\b|—/.test(answer) && n >= 3 && n <= 12;
}

export async function getSoloQuestions(topicIds: string[]): Promise<SoloQuestions> {
  const all = await getPracticeQuestions(topicIds);
  return {
    mcq: all.filter((i): i is McqItem => i.kind === "mcq"),
    sentences: all.filter((i): i is SentenceItem => i.kind === "auction"),
    fixes: all.filter(isBuildable),
  };
}

export function shuffled<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export type Rival = { name: string; mascot: string };
const RIVALS: Rival[] = [{ name: "Robo", mascot: "🤖" }, { name: "Hoot", mascot: "🦉" }, { name: "Dino", mascot: "🦖" }, { name: "Penny", mascot: "🐧" }];
// Two computer players that never look like the student.
export const pickRivals = (mascot: string): Rival[] => shuffled(RIVALS.filter(r => r.mascot !== mascot)).slice(0, 2);

const BEST_KEY = "classcade.soloBest";
function readBests(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(BEST_KEY) ?? "{}") as Record<string, number>; } catch { return {}; }
}
// Saves the score if it is a new best, and says what the best was before.
export function saveBest(game: SoloGameId, level: SoloLevel, best: NonNullable<SoloOutcome["best"]>): { before: number | null; isNew: boolean } {
  const bests = readBests();
  // Race Track counts turns, so its best belongs to one track length.
  const key = game === "racetrack" ? `racetrack60.${level}` : `${game}.${level}`;
  const before = typeof bests[key] === "number" ? bests[key] : null;
  const isNew = best.value > 0 && (before === null || (best.lowerIsBetter ? best.value < before : best.value > before));
  if (isNew) {
    try { localStorage.setItem(BEST_KEY, JSON.stringify({ ...bests, [key]: best.value })); } catch { /* storage blocked */ }
  }
  return { before, isNew };
}
