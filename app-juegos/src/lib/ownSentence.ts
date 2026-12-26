import type { QuestionData } from "../types";
import { lettersApart, plainWords } from "./answerCheck";
import { findMistakes } from "./grammarCheck";
import { orderWords } from "./orderCheck";
import { checkVocab, core, vocabMin, vocabNeeds } from "./vocabCheck";
import { sameWord } from "./wordForms";

// Bounty Board: is a student's own sentence wrong, and what would the right one be? Fixed rules, no AI. Three things
// make it wrong: the word on the card is missing or not complete ("was about leave"), it is too short to be a
// sentence, or lib/grammarCheck finds a typical mistake.
export type Review = {
  right: string;
  wrongFixes: string[]; // what a computer player could change it to and still be wrong
  why: string;
  // False when only the class's example sentence can be offered, because the student's own can't be repaired.
  repaired: boolean;
};

const SMALL = new Set("a an the to of in on at for with about from by up out off down into over as that than and be been have had not it".split(" "));
// "I am used the cold" needs "to" before "the", not in its place.
const KEEP = new Set("a an the be been have had not it that".split(" "));
const OTHER_SMALL = ["to", "for", "of", "at", "with"];
const norm = (w: string) => plainWords(w).join(" ");
const match = (typed: string, wanted: string) => norm(typed) === norm(wanted) || sameWord(norm(typed), norm(wanted));
const misspelled = (typed: string, wanted: string) => {
  const [a, b] = [norm(typed), norm(wanted)];
  if (b.length < 4 || a.length < 3) return false;
  const apart = lettersApart(a, b);
  return apart === 1 || (apart === 2 && (b.length >= 7 || [...a].sort().join("") === [...b].sort().join("")));
};
const SUBJECT_BE: Record<string, string> = { i: "am", he: "is", she: "is", it: "is", we: "are", you: "are", they: "are" };

type Repair = { right: string; wrongFixes: string[]; why: string };

// Puts in the one small word that is missing, changes the one that is wrong, or corrects one spelling mistake.
function repairPhrase(text: string, phrase: string): Repair | null {
  const wanted = orderWords(core(phrase))?.map(c => c[0]).flatMap(c => c.split(" "));
  if (!wanted) return null;
  const typed = text.split(" "), n = wanted.length;
  const put = (from: number, count: number, word: string) => {
    const before = typed.slice(0, from), old = typed.slice(from, from + count).join(" "), after = typed.slice(from + count);
    // The full stop stays at the end: "interested?" becomes "interested in?".
    const end = count > 0 ? /[.,!?]+$/.exec(old)?.[0] ?? "" : after.length === 0 ? /[.,!?]+$/.exec(before.at(-1) ?? "")?.[0] ?? "" : "";
    if (count === 0 && end) before[before.length - 1] = before.at(-1)!.slice(0, -end.length);
    const capital = from === 0 && word[0] !== word[0].toUpperCase() ? word[0].toUpperCase() + word.slice(1) : word;
    if (from === 0 && count === 0 && after[0] && !/^I\b/.test(after[0])) after[0] = after[0][0].toLowerCase() + after[0].slice(1);
    return [...before, capital + end, ...after].join(" ");
  };
  const small = (at: number, count: number, k: number): Repair => ({
    right: put(at, count, wanted[k]),
    wrongFixes: OTHER_SMALL.filter(w => w !== wanted[k] && w !== norm(typed[at] ?? "")).map(w => put(at, count, w)),
    why: `You need “${wanted[k]}” here: “${phrase}”.`,
  });

  if (/^be \S/i.test(phrase)) {
    // "I used to noise" for "be used to"
    const at = typed.findIndex((_, i) => wanted.every((w, k) => match(typed[i + k] ?? "", w)));
    const be = at > 0 ? SUBJECT_BE[norm(typed[at - 1])] : undefined;
    if (be) return { right: put(at, 0, be), wrongFixes: [put(at, 0, "be"), put(at, 0, "have")], why: `The card says “${phrase}”, so you need “${be}”.` };
  }
  for (let i = 0; i + n <= typed.length; i++) {
    const off = wanted.flatMap((w, k) => (match(typed[i + k], w) ? [] : [k]));
    if (off.length !== 1) continue;
    const k = off[0];
    if (misspelled(typed[i + k], wanted[k])) return { right: put(i + k, 1, wanted[k]), wrongFixes: [], why: `Check the spelling: “${wanted[k]}”.` };
    if (n > 1 && SMALL.has(wanted[k]) && SMALL.has(norm(typed[i + k])) && !KEEP.has(norm(typed[i + k])) && wanted.some((w, x) => x !== k && !SMALL.has(w))) return small(i + k, 1, k);
  }
  for (let k = 0; k < n; k++) {
    if (n < 2 || !SMALL.has(wanted[k])) continue;
    const rest = wanted.filter((_, x) => x !== k);
    if (rest.every(w => SMALL.has(w))) continue;
    for (let i = 0; i + rest.length <= typed.length; i++) if (rest.every((w, x) => match(typed[i + x], w))) return small(i + k, 0, k);
  }
  return null;
}

// Null when nothing wrong was found. That doesn't prove the sentence is right.
export function reviewSentence(sentence: string, card: QuestionData): Review | null {
  const text = sentence.replace(/[‘’`´]/g, "'").replace(/\s+/g, " ").trim(), example = String(card.answer ?? "").replace(/^['‘“"](.*)['’”"]$/, "$1");
  const needs = vocabNeeds(String(card.question ?? ""), String(card.answer ?? ""));
  const missing = checkVocab(text, needs) ?? (new Set(plainWords(text)).size < vocabMin(example) ? "That's too short. Write a full sentence." : null);
  const grammar = findMistakes(text);
  if (!missing) {
    return grammar.mistakes.length === 0 ? null
      : { right: grammar.text, wrongFixes: grammar.mistakes.map(m => m.wrongFix), why: [...new Set(grammar.mistakes.map(m => m.why))].slice(0, 3).join(" "), repaired: true };
  }
  for (const phrase of needs.phrases) {
    const repair = repairPhrase(text, phrase);
    if (!repair || checkVocab(repair.right, needs) || new Set(plainWords(repair.right)).size < vocabMin(example)) continue;
    const after = findMistakes(repair.right);
    return {
      right: after.text, repaired: true,
      // One of the two mistakes fixed, or the missing word replaced by the wrong one.
      wrongFixes: [...(after.mistakes.length ? [repair.right] : []), ...repair.wrongFixes, ...grammar.mistakes.map(m => m.wrongFix)],
      why: [...new Set([repair.why, ...after.mistakes.map(m => m.why)])].slice(0, 3).join(" "),
    };
  }
  return { right: example, wrongFixes: [], why: missing, repaired: false };
}
