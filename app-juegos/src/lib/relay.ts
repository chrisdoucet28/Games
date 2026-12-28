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

// ---- The classroom game: one topic for each word ----

// With more than one topic, every secret word belongs to one of them, and only that topic's words are possible words.
// All of them together (60 for three topics) can't be guessed in five questions: a real class, Dec 2026.
export type RelayTopics = { ids: string[]; topicOf: Map<string, string>; wordsOf: Map<string, string[]> };
export function relayTopics(questions: QuestionData[]): RelayTopics {
  const topicOf = new Map<string, string>(), seen = new Map<string, Map<string, string>>();
  for (const { word, sourceTopic } of questions) {
    const shown = word?.trim(), key = shown?.toLowerCase();
    if (!shown || !key || !sourceTopic) continue;
    if (!topicOf.has(key)) topicOf.set(key, sourceTopic); // a word of two topics is always a word of the first one
    seen.set(sourceTopic, (seen.get(sourceTopic) ?? new Map<string, string>()).set(key, shown));
  }
  return { ids: [...seen.keys()], topicOf, wordsOf: new Map([...seen].map(([id, w]) => [id, [...w.values()]])) };
}

// One word of every topic (in a new order each time), then one more of every topic...
export function mixTopics(words: string[], { ids, topicOf }: RelayTopics): string[] {
  const piles = ids.map(id => mix(words.filter(w => topicOf.get(w.toLowerCase()) === id)));
  const out = mix(words.filter(w => !topicOf.has(w.toLowerCase())));
  while (piles.some(p => p.length > 0)) for (const pile of mix(piles)) { const w = pile.pop(); if (w !== undefined) out.push(w); }
  return out;
}

// ---- The classroom game: question ideas and the crossed-out words ----

// For each word (in small letters) with checked answers: the questions of its topic, and that topic's other such words.
export type RelayHelpBook = Map<string, { questions: RelayQuestion[]; words: Set<string> }>;

// Loaded when the game opens. A teacher's own words and grammar labels ("gerund as subject") are not in it: nobody has
// checked their answers, so the game gives no ideas for them.
export async function loadRelayHelp(questions: QuestionData[]): Promise<RelayHelpBook> {
  const [{ HOT_SEAT_CLUES }, { RELAY_QUESTIONS }] = await Promise.all([import("../data/hotSeatClues"), import("../data/relayQuestions")]);
  const topics = new Map<string, Set<string>>();
  for (const { word, sourceTopic } of questions) {
    const key = word?.trim().toLowerCase();
    if (!key || !sourceTopic || !RELAY_QUESTIONS[sourceTopic] || !HOT_SEAT_CLUES[key]) continue;
    topics.set(sourceTopic, (topics.get(sourceTopic) ?? new Set()).add(key));
  }
  const book: RelayHelpBook = new Map(), { topicOf } = relayTopics(questions);
  for (const [id, words] of topics) {
    const list = RELAY_QUESTIONS[id].map(([text, yes]) => ({ text, yes: new Set(yes.toLowerCase().split(";")) }));
    for (const w of words) if (topicOf.get(w) === id) book.set(w, { questions: list, words });
  }
  return book;
}

// What one team knows about its word. `of` says which word this is about, so a new word starts with nothing.
export type RelayNotes = { of: string; asked: string[]; picked: string | null; crossed: Record<string, boolean> };
export const noNotes = (of: string): RelayNotes => ({ of, asked: [], picked: null, crossed: {} });

// The words that can't be it any more. Someone's own tap counts before what the answers say.
export function crossedOut(word: string, notes: RelayNotes, pool: string[], book: RelayHelpBook): string[] {
  const help = book.get(word.toLowerCase());
  const asked = help ? help.questions.filter(q => notes.asked.includes(q.text)) : [];
  return pool.filter(w => notes.crossed[w] ?? (!!help && help.words.has(w.toLowerCase()) && asked.some(q => isYes(q, w) !== isYes(q, word))));
}

const IDEAS = 3;
// Three questions that still tell the team something, from the six that split the words best. Always the same three until one is asked, on every screen.
export function questionIdeas(word: string, notes: RelayNotes, book: RelayHelpBook): string[] {
  const help = book.get(word.toLowerCase());
  if (!help) return [];
  const out = new Set(crossedOut(word, { ...notes, crossed: {} }, [...help.words], book));
  const left = [...help.words].filter(w => !out.has(w));
  const order = (text: string) => [...`${notes.of}${text}`].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7);
  const split = (q: RelayQuestion) => Math.abs(left.filter(w => isYes(q, w)).length - left.length / 2);
  return help.questions
    .filter(q => !notes.asked.includes(q.text) && left.some(w => isYes(q, w)) && left.some(w => !isYes(q, w)))
    .sort((a, b) => split(a) - split(b) || order(a.text) - order(b.text)).slice(0, IDEAS * 2)
    .sort((a, b) => order(a.text) - order(b.text)).slice(0, IDEAS).map(q => q.text);
}

// "Yes, it is." for the question the team chose, or null.
export function pickedAnswer(word: string, notes: RelayNotes, book: RelayHelpBook): { question: string; answer: string } | null {
  const q = book.get(word.toLowerCase())?.questions.find(x => x.text === notes.picked);
  return q ? { question: q.text, answer: shortAnswer(q.text, isYes(q, word)) } : null;
}
