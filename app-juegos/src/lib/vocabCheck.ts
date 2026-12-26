import { plainWords, writtenOut } from "./answerCheck";
import { has, orderWords } from "./orderCheck";
import { sameWord } from "./wordForms";

// "Use this word in a sentence" (Rocket Fuel, Bounty Board): did the student use what the card asks for?
// In class the teacher decides. Here only the word or the key words of the grammar are checked, never the
// grammar of the whole sentence. The class's example sentence must pass every check, so a check that would
// refuse the example is not used for that card.
export type VocabNeeds = { phrases: string[]; grammar: number[] };

const GRAMMAR: { card: RegExp; words: RegExp; say: string }[] = [
  { card: /\b(zero|first|second|third|mixed) conditional\b/i, words: /\b(if|unless|when|had|were|should|as long as|provided)\b/, say: "This one needs a sentence with “if”." },
  { card: /\bcontinuous\b/i, words: /\w{2,}ing\b/, say: "This one needs a verb with “-ing”." },
  { card: /\bnegative\b/i, words: /\b(not|never|no|nobody|nothing|none|cannot)\b|n't\b/, say: "This one needs a negative: “not” or “n't”." },
  { card: /\b(present|past|future) perfect\b/i, words: /\b(have|has|had|having)\b|'(ve|s|d)\b/, say: "This one needs “have”, “has” or “had”." },
  { card: /\bcomparative\b/i, words: /\b(more|less|better|worse|farther|further|\w+er)\b/, say: "This one needs a comparative, like “bigger” or “more useful”." },
  { card: /\bsuperlative\b/i, words: /\b(most|least|best|worst|farthest|furthest|\w+est)\b/, say: "This one needs a superlative, like “the biggest” or “the most useful”." },
  { card: /\bpassive\b/i, words: /\b(am|is|are|was|were|be|been|being|get|gets|got)\b|'(s|re|m)\b/, say: "This one needs the passive, with “is”, “was” or “been”." },
];

const low = (s: string) => s.toLowerCase().replace(/[‘’`´]/g, "'");

// "be known for", "give someone a hand": the small words around the phrase change in a real sentence.
export const core = (phrase: string) => /^(someone|somebody|something)$/i.test(phrase) ? phrase : phrase.replace(/^(subject \+ )?(be|is) (?=\S)/i, "").replace(/\b(someone|somebody|something)('s)?\b/gi, " ").trim();

// "be used to" is not "used to": the sentence needs am, is, are, was...
const BE = /^(am|is|are|was|were|be|been|being|get|gets|got|getting|become|became|feel|feels|felt|seem|seems|seemed)$|.+'(m|s|re)$|^(isn|aren|wasn|weren)'t$/;

function usesPhrase(text: string, phrase: string): boolean {
  const wanted = orderWords(core(phrase));
  if (!wanted) return false;
  if (/^(be|is) \S/i.test(phrase)) {
    // It has to be close: "I used to it when I was small" has "was", but in another part.
    const words = low(text).replace(/[^a-z' -]/g, " ").split(/\s+/).filter(Boolean);
    const at = words.findIndex((_, i) => wanted.every((choices, k) => choices.some(c => c === words[i + k] || sameWord(words[i + k] ?? "", c))));
    if (at >= 0 ? !words.slice(Math.max(0, at - 4), at).some(w => BE.test(w)) : !words.some(w => BE.test(w))) return false;
  }
  const said = plainWords(text), written = writtenOut(text).split(" ");
  return wanted.every(choices => choices.some(c => has(said, written, c, false)));
}

export function vocabNeeds(question: string, example: string): VocabNeeds {
  const quoted = [...question.matchAll(/['‘“"]([^'’”"]+(?:['’](?:s|t|re|ll|ve|d|m|clock)\b[^'’”"]*)*)['’”"]/g)].map(m => m[1].replace(/\?/g, "").trim());
  return {
    phrases: quoted.filter(p => usesPhrase(example, p)),
    grammar: GRAMMAR.flatMap((g, i) => (g.card.test(question) && g.words.test(low(example)) ? [i] : [])),
  };
}

// Never ask for more words than the class's example has.
export const vocabMin = (example: string) => Math.max(2, Math.min(4, new Set(plainWords(example)).size));

// What is missing, in words for the student, or null.
export function checkVocab(text: string, needs: VocabNeeds): string | null {
  // Several words in quotes are choices or a pair: one of them is enough.
  if (needs.phrases.length > 0 && !needs.phrases.some(p => usesPhrase(text, p))) return `Use ${needs.phrases.slice(0, 3).map(p => `“${p}”`).join(" or ")} in your sentence.`;
  const missing = needs.grammar.find(i => !GRAMMAR[i].words.test(low(text)));
  return missing === undefined ? null : GRAMMAR[missing].say;
}
