// Checks src/data/hotSeatClues.ts, the hints of the solo Hot Seat.
// Run: npx tsx scripts/check-hot-seat-clues.ts
// Fails when a word in topics.ts has no hints (unless it is a grammar label on the list below), when hints are left
// over from a removed word, when a hint contains the word itself, or when the sentence doesn't have exactly one gap.
// Prints the topics with fewer than 10 words: the solo game asks the student to add another topic there.
import { HOT_SEAT_CLUES } from "../src/data/hotSeatClues";
import { TOPIC_LIBRARY } from "../src/data/topics";
import { checkTyped } from "../src/lib/answerCheck";
import { orderWords } from "../src/lib/orderCheck";

// Labels nobody could guess from a hint.
const LABEL = /\+|\.\.\.\S|\(.+\)$|^-|-$|^it (is|was) \w+ that$|^is (believed|thought|reported|said) to( have( been)?)?$| (purpose|reason|action|clause|verb|activity|evidence|event|order|function|tense)$|^(gerund|negative gerund|present perfect|because of the rain|duration|result|digital time|counter-suggest)/;

const library = TOPIC_LIBRARY as unknown as Record<string, { hotSeatWords?: { word: string }[] }>;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const used = new Set<string>(), labels = new Set<string>(), thin: string[] = [];
let bad = 0;
const fail = (text: string) => { bad++; console.log(`✗ ${text}`); };

for (const [id, topic] of Object.entries(library)) {
  const words = new Set((topic.hotSeatWords ?? []).map(w => w.word.toLowerCase()));
  let playable = 0;
  for (const word of words) {
    if (HOT_SEAT_CLUES[word]) { playable++; used.add(word); }
    else if (orderWords(word) === null || LABEL.test(word)) labels.add(word);
    else fail(`${id}: no hints for "${word}"`);
  }
  if (playable < 10) thin.push(`${id} (${playable})`);
}
for (const [word, [description, sentence]] of Object.entries(HOT_SEAT_CLUES)) {
  if (!used.has(word)) fail(`"${word}" has hints, but no topic uses it`);
  if (sentence.split("___").length !== 2) fail(`"${word}": the sentence needs exactly one ___`);
  if (checkTyped(word, [word]) !== "right") fail(`"${word}": typing the word is not accepted`);
  const whole = new RegExp(`(^|[^a-z'])${escape(word)}([^a-z']|$)`, "i");
  // Very short words ("a", "to") can't be avoided in the sentence.
  if (whole.test(description) || (word.length > 2 && whole.test(sentence))) fail(`"${word}": a hint contains the word`);
}
console.log(`${used.size} words with hints, ${labels.size} grammar labels without`);
console.log(`Fewer than 10 words: ${thin.join(", ") || "none"}`);
console.log(bad ? `${bad} problems` : "All good");
process.exit(bad ? 1 : 0);
