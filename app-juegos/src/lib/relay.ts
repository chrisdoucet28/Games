// The rules of Word Relay that the classroom game and the solo game share, and what only the solo game needs.
import type { QuestionData } from "../types";

// Every person gets this many questions of their own before their team has to swap them out. The
// owner's call after a real class: a flat 5 per student (15 per person was far too many — a team of
// 3 was spending 45). A team's total is therefore 5 x however many people the teacher says are on
// it. Using up the 5 without guessing forces a swap to the next teammate, so one stuck word can't
// stall the team.
export const QUESTIONS_PER_PERSON = 5;
// A guessed word is worth MAX_POINTS on the very first question, falling in a straight line to
// MIN_POINTS on the last, rounded to the nearest 10 (5 questions: 300 / 230 / 160 / 80 / 10). Rewards
// the team that guesses first, and sits on the same scale as the other games' point totals.
export const MAX_POINTS = 300;
export const MIN_POINTS = 10;

// `questionNumber` is the 1-based question the guess happened on, `budget` that person's own total.
export function guessPoints(questionNumber: number, budget: number): number {
  if (budget <= 1) return MAX_POINTS;
  const q = Math.min(Math.max(questionNumber, 1), budget);
  const raw = MIN_POINTS + (MAX_POINTS - MIN_POINTS) * (budget - q) / (budget - 1);
  return Math.round(raw / 10) * 10;
}

// ---- One student ----

// A question and the words (in small letters) for which the answer is yes.
export type RelayQuestion = { text: string; yes: Set<string> };
export type RelayWord = QuestionData & { word: string; relay: RelayQuestion[] };
export const BANK_SIZE = 10;

const mix = <T,>(items: T[]) => items.map(x => ({ x, r: Math.random() })).sort((a, b) => a.r - b.r).map(o => o.x);
export const isYes = (q: RelayQuestion, word: string) => q.yes.has(word.toLowerCase());

// The possible words for one turn: the secret word and nine more of its topic. Words that get the same answer to every
// question can't be told apart, so they are only used together when the topic has nothing else.
export function makeBank(target: RelayWord, pool: RelayWord[]): RelayWord[] {
  const answers = (w: RelayWord) => target.relay.map(q => (isYes(q, w.word) ? 1 : 0)).join("");
  const seen = new Set([answers(target)]);
  const others = mix(pool.filter(w => w.sourceTopic === target.sourceTopic && w !== target));
  const different = others.filter(w => { const a = answers(w); if (seen.has(a)) return false; seen.add(a); return true; });
  const rest = others.filter(w => !different.includes(w));
  // The word most like the secret one goes in last, if at all.
  const same = answers(target);
  return mix([target, ...[...different, ...rest.filter(w => answers(w) !== same), ...rest.filter(w => answers(w) === same)].slice(0, BANK_SIZE - 1)]);
}

// Only questions that say something about these words: some yes, some no.
export const usefulQuestions = (target: RelayWord, bank: RelayWord[]) =>
  mix(target.relay.filter(q => { const n = bank.filter(w => isYes(q, w.word)).length; return n > 0 && n < bank.length; }));

const PEOPLE = /^(this person|somebody|another person|your boss|the mayor|a superhero)\b/;
const ONE_THING = /^(it|a computer|a bird|the \w+|your face)\b/;
// "Is it an animal?" + yes = "Yes, it is."
export function shortAnswer(question: string, yes: boolean): string {
  const [, verb, rest] = /^(\w+) (.*)$/.exec(question) ?? [];
  const v = verb.toLowerCase();
  const who = /^(you|they|there)\b/.exec(rest)?.[1] ?? (PEOPLE.test(rest) ? "they" : ONE_THING.test(rest) ? "it" : "they");
  const does = who === "they" && v === "does" ? "do" : who === "they" && v === "is" ? "are" : v;
  return yes ? `Yes, ${who} ${does}.` : `No, ${who} ${does === "can" ? "can't" : `${does}n't`}.`;
}
