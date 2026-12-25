import type { QuestionData } from "../types";
import { parseChoices } from "../hooks/useMoleGame";
import { loadTopicLibrary } from "../data/loadTopicLibrary";

// The questions for the solo versions of the classroom games. In class a teacher listens and decides if
// an answer is right. Here the computer has to be certain, so every question becomes one of three jobs:
// choose an answer, put words in order, or spell a word. Anything else (open answers) is left out.
export type SoloTask =
  | { kind: "choose"; prompt: string; choices: string[]; correctIdx: number }
  // `extra` are wrong words mixed in with the right ones, so not every tile gets used.
  | { kind: "build"; prompt: string; answer: string; extra: string[] }
  | { kind: "spell"; prompt: string; answer: string; accepted: string[]; tiles: string[] };

const shuffle = <T,>(items: T[]): T[] => {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};
const words = (s: string) => s.trim().split(/\s+/);
export const lettersOf = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
const bare = (w: string) => w.toLowerCase().replace(/^[^a-z]+|[^a-z]+$/g, "");

// One answer only: not "A / B", not a note in brackets, not a teacher's explanation.
const singleAnswer = (a: string) => !!a && !/[()/|→\n—;…]|\.\.\.|\bor\b/.test(a);
const canBuild = (a: string, min = 3, max = 12) => { const n = words(a).length; return singleAnswer(a) && n >= min && n <= max; };

function build(prompt: string, answer: string, wrongFrom = ""): SoloTask {
  // Words from the mistake or the word list that the right answer doesn't use, like "go" when it needs "went".
  const used = new Set(words(answer).map(bare));
  const extra = [...new Set(words(wrongFrom.replace(/\([^)]*\)/g, " ")).map(bare))].filter(w => w.length > 1 && !used.has(w)).slice(0, 2);
  return { kind: "build", prompt, answer, extra };
}

// "spicy food." alone would be too easy to put in order, so a short ending gets two words that never fit there.
const SHORT_EXTRA = ["is", "of", "did", "am"];
function finish(prompt: string, answer: string): SoloTask {
  if (words(answer).length > 3) return build(prompt, answer);
  const used = words(answer).map(bare);
  return { kind: "build", prompt, answer, extra: shuffle(SHORT_EXTRA.filter(w => !used.includes(w))).slice(0, 2) };
}

const DECOYS = "aeinorst";
function spell(prompt: string, rawAnswer: string): SoloTask | null {
  const accepted = rawAnswer.split("/").map(a => a.trim()).filter(Boolean);
  if (accepted.length === 0 || accepted.some(a => !/^[A-Za-z][A-Za-z' -]*$/.test(a))) return null;
  const answer = accepted[0], letters = lettersOf(answer);
  if (letters.length > 11) return accepted.length === 1 && canBuild(answer, 2) ? build(prompt, answer) : null;
  const decoys = shuffle([...DECOYS].filter(l => !letters.includes(l))).slice(0, letters.length < 4 ? 5 - letters.length : 2);
  return { kind: "spell", prompt, answer, accepted: accepted.map(lettersOf), tiles: shuffle([...letters, ...decoys]) };
}

export function soloTask(q: QuestionData): SoloTask | null {
  const question = String(q.question ?? ""), answer = String(q.answer ?? "").trim();
  if (!question || !answer) return null;
  switch (q.type) {
    case "choose correct grammar": {
      const p = parseChoices(q);
      return p && { kind: "choose", ...p };
    }
    case "correct grammar mistakes": return canBuild(answer) ? build(question, answer, question) : null;
    case "rewrite sentences": return canBuild(answer) ? build(question, answer, question) : null;
    case "use vocabulary in a sentence": return canBuild(answer) ? build(question, answer) : null;
    case "finish the sentence": return canBuild(answer, 2, 10) ? finish(`${question} …`, answer) : null;
    case "fill in the blank": return spell(question, answer);
    case "quick question": {
      const p = parseChoices(q);
      if (p) return { kind: "choose", ...p };
      // "(a/b)" with more than one right answer, or an instruction, can't be marked for certain.
      if (/\([^)]*\/[^)]*\)\s*$/.test(question) || !question.includes("___")) return null;
      return spell(question, answer);
    }
    default: return null;
  }
}

export type SoloPoolGame = "battleship" | "vault" | "castle" | "hill" | "hotpotato" | "minefield" | "zombie" | "cards" | "orderup";

type Entry = {
  questions?: QuestionData[];
  halfSentences?: { starter: string; hint?: string; exampleCompletion: string }[];
  hotPotatoPrompts?: QuestionData[];
};

// Every topic gets an equal share, so one big topic can't crowd out the others.
const mix = <T,>(buckets: T[][]): T[] => {
  const left = buckets.map(shuffle), out: T[] = [];
  while (left.some(b => b.length > 0)) shuffle(left).forEach(b => { const next = b.pop(); if (next) out.push(next); });
  return out;
};

const TYPES: Record<SoloPoolGame, string[]> = {
  battleship: ["correct grammar mistakes"],
  vault: ["rewrite sentences"],
  castle: ["choose correct grammar", "correct grammar mistakes", "fill in the blank", "finish the sentence"],
  hill: ["fill in the blank"],
  hotpotato: ["quick question"],
  minefield: ["choose correct grammar", "correct grammar mistakes", "fill in the blank", "rewrite sentences", "finish the sentence"],
  zombie: ["finish the sentence", "rewrite sentences", "correct grammar mistakes"],
  cards: ["finish the sentence", "correct grammar mistakes", "choose correct grammar"],
  orderup: ["rewrite sentences", "use vocabulary in a sentence"],
};

export async function getSoloPool(game: SoloPoolGame, topicIds: string[]): Promise<QuestionData[]> {
  const library = await loadTopicLibrary() as unknown as Record<string, Entry>;
  return mix(topicIds.map(id => {
    const e = library[id];
    if (!e) return [];
    const all: QuestionData[] = [
      ...(e.questions ?? []),
      ...(e.halfSentences ?? []).map(h => ({ type: "finish the sentence", question: h.starter, answer: h.exampleCompletion, hint: h.hint })),
      // Some topics have few quick questions a computer can mark, so gap-fills and choices join them.
      ...(e.hotPotatoPrompts ?? []).map(p => ({ type: "quick question", question: p.prompt, answer: p.answer, prompt: p.prompt, spanish: p.spanish })),
      ...(game === "hotpotato" ? (e.questions ?? []).filter(q => q.type === "fill in the blank" || q.type === "choose correct grammar").map(q => ({ ...q, type: "quick question", prompt: q.question })) : []),
    ];
    return all.filter(q => TYPES[game].includes(q.type ?? "") && soloTask(q) !== null).map(q => ({ ...q, sourceTopic: id }));
  }));
}
