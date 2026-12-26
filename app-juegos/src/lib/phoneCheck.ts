import type { QuestionData } from "../types";
import type { OrderUpTicketItem } from "./liveSession";
import { plainWords } from "./answerCheck";
import { checkOrder } from "./orderCheck";
import { checkVocab, vocabMin, vocabNeeds, type VocabNeeds } from "./vocabCheck";

// Classroom phones: before a sentence goes to the teacher, the phone says when it is too short or a word is
// missing. The teacher still judges it. A computer check can be wrong about a good sentence, so a `block`
// is only for what can never be right; everything else can be sent anyway (components/phone/SentenceTip.tsx).
export type PhoneProblem = { text: string; block: boolean };

// Worked out on the teacher's screen, which has the example sentence. The phone never gets the example.
export type PhoneNeeds = VocabNeeds & { min: number };
const known = new WeakMap<QuestionData, PhoneNeeds>();
export function phoneNeeds(q: QuestionData): PhoneNeeds {
  let needs = known.get(q);
  if (!needs) {
    const example = String(q.answer ?? "");
    needs = { ...vocabNeeds(String(q.question ?? ""), example), min: vocabMin(example) };
    known.set(q, needs);
  }
  return needs;
}

const oneWord = (text: string): PhoneProblem | null => (plainWords(text).length < 2 ? { text: "Write a full sentence.", block: true } : null);

export function checkOwnSentence(text: string, needs: PhoneNeeds | undefined): PhoneProblem | null {
  const short = oneWord(text);
  if (short || !needs) return short;
  const missing = checkVocab(text, needs) ?? (new Set(plainWords(text)).size < needs.min ? "That's very short. Write a full sentence." : null);
  return missing ? { text: missing, block: false } : null;
}

export function checkOrderSentence(text: string, items: OrderUpTicketItem[]): PhoneProblem | null {
  const missing = checkOrder(text, items);
  return oneWord(text) ?? (missing ? { text: missing, block: false } : null);
}

// The box starts with the wrong sentence in it.
export function checkFix(text: string, wrong: string): PhoneProblem | null {
  return text.trim() === wrong.trim() ? { text: "This still has the mistake. Change the sentence first.", block: true } : oneWord(text);
}
