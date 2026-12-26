import type { QuestionData } from "../types";
import { plainWords } from "./answerCheck";
import { verbForms } from "./grammarCheck";
import { sameWord } from "./wordForms";

const NOT_A_VERB = /^(last night|(work|cancel|separate|source|cost|exchange|shop|book) (experience|ethic|culture|bills|credibility|of|rate|assistant|club))\b/;

// A card shows a verb as in a dictionary ("be used to", "break the ice"). In a sentence it has to change: "I am used
// to", "she broke the ice". This is the short note for such a card, or null when the word can stay as it is.
export function formNote(card: QuestionData | null | undefined): string | null {
  const phrase = /^['‘“](.+)['’”]$/.exec(String(card?.question ?? "").trim())?.[1];
  if (!phrase || card?.type !== "use vocabulary in a sentence") return null;
  if (/^be \S/i.test(phrase)) return "Change “be” in your sentence: am, is, are, was…";
  const [head, ...rest] = phrase.split(" "), forms = verbForms(head);
  // "have never", "do you": the grammar is given. "work ethic", "separate bills": the first word is no verb here.
  if (!forms || NOT_A_VERB.test(phrase) || /^(have|do) (been|never|just|already|recently|you|known|taken|finished|believed|lost|\w+ed\b)/.test(phrase)) return null;
  // "a cook" and "work-life balance" are not verbs: the example shows how the word is used.
  const words = plainWords(String(card?.answer ?? "")), at = words.findIndex(w => w === head || sameWord(w, head));
  if (at < 0) return null;
  const before = words[at - 1] ?? "", asVerb = /^(to|i|you|we|they|he|she|can|can't|could|should|must|will|won't|would|might|don't|doesn't|didn't|not|never|often|always|usually|really)$/.test(before);
  const plain = words[at] === head || words[at] === `${head}s`;
  if (plain && !asVerb && (rest.length === 0 || /^(a|an|the|this|that|my|your|his|her|our|their|good|new|of|in|on|for|with)$/.test(before))) return null;
  return `You can change the verb: ${[...new Set([head, forms.s, forms.past])].join(", ")}…`;
}
