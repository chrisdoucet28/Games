// Bounty Board (src/lib/ownSentence.ts): the example of every card, and its second sentence, must never be called wrong.
// Also takes one small word out of each example and looks if the repair gives the example back, and checks a list of
// typical student sentences. Run after adding topics or changing the rules: npx tsx scripts/check-own-sentences.ts
import { SECOND_SENTENCES } from "../src/data/secondSentences";
import { TOPIC_LIBRARY } from "../src/data/topics";
import { plainWords } from "../src/lib/answerCheck";
import { reviewSentence } from "../src/lib/ownSentence";
import { vocabNeeds } from "../src/lib/vocabCheck";

let right = 0, problems = 0, cut = 0, back = 0;
const bad = (s: string) => { problems++; console.log(s); };
const odd: string[] = [];
let noCheck = 0;
for (const [id, t] of Object.entries(TOPIC_LIBRARY)) for (const card of t.questions ?? []) {
  if (card.type !== "use vocabulary in a sentence") continue;
  const example = String(card.answer), second = SECOND_SENTENCES[id]?.[String(card.question)];
  if (vocabNeeds(String(card.question), example).phrases.length === 0) noCheck++;
  for (const s of [example, second]) {
    if (!s) continue;
    right++;
    const r = reviewSentence(s, card);
    if (r) bad(`RIGHT CALLED WRONG  ${id} ${card.question}  ${s}  → ${r.right} (${r.why})`);
  }
  const phrase = vocabNeeds(String(card.question), example).phrases[0]?.split(" ") ?? [];
  if (phrase.length < 2) continue;
  for (const w of ["to", "of", "in", "on", "for", "with", "at", "about"]) {
    if (!phrase.includes(w)) continue;
    const words = example.split(" "), i = words.findIndex((x, k) => x === w && words[k - 1] === phrase[phrase.indexOf(w) - 1]);
    if (i < 1) continue;
    const without = [...words.slice(0, i), ...words.slice(i + 1)].join(" ");
    cut++;
    const r = reviewSentence(without, card);
    if (r && plainWords(r.right).join(" ") === plainWords(example).join(" ") && r.repaired) back++; else odd.push(`${without}  → ${r?.right ?? "(nothing found)"}`);
  }
}
// card, its example, the student's sentence, what the game should offer (null = right, "example" = the example)
const LIST: [string, string, string, string | null][] = [
  ["'was about to'", "I was about to leave when you called.", "I was about leave the house", "I was about to leave the house"],
  ["'was about to'", "I was about to leave when you called.", "They were about to eat dinner.", null],
  ["'was about to'", "I was about to leave when you called.", "I was abuot to eat dinner", "I was about to eat dinner"],
  ["'was about to'", "I was about to leave when you called.", "She was about for sleep", "She was about to sleep"],
  ["'was about to'", "I was about to leave when you called.", "I like pizza very much", "example"],
  ["'was about to'", "I was about to leave when you called.", "was about to", "example"],
  ["'be used to'", "She is used to the noise now.", "I am used to the cold", null],
  ["'be used to'", "She is used to the noise now.", "I'm not used to it yet.", null],
  ["'be used to'", "She is used to the noise now.", "They're used to working late.", null],
  ["'be used to'", "She is used to the noise now.", "I be used to the cold", "I am used to the cold"],
  ["'be used to'", "She is used to the noise now.", "I used to the cold", "I am used to the cold"],
  ["'be used to'", "She is used to the noise now.", "He used to the noise", "He is used to the noise"],
  ["'interested in'", "He is interested in history.", "She interested in art", "She is interested in art"],
  ["'interested in'", "He is interested in history.", "What are you interested?", "What are you interested in?"],
  ["'interested in'", "He is interested in history.", "I am interested on music", "I am interested in music"],
  ["'look after'", "I look after my little brother.", "She looks after her cat.", null],
  ["'look after'", "I look after my little brother.", "She was looking after two dogs.", null],
  ["'give up'", "He gave up smoking last year.", "I never give up.", null],
];
for (const [question, answer, typed, want] of LIST) {
  const r = reviewSentence(typed, { type: "use vocabulary in a sentence", question, answer });
  const got = r === null ? null : r.repaired ? r.right : "example";
  if (got !== want) bad(`LIST  ${question}  ${typed}  → ${got}, wanted ${want}`);
  if (r && r.wrongFixes.some(w => plainWords(w).join(" ") === plainWords(r.right).join(" "))) bad(`A WRONG FIX IS RIGHT  ${typed}`);
}
if (process.argv.includes("--odd")) console.log(odd.join("\n"));
console.log(`${right} right sentences, ${LIST.length} typical ones, ${problems} problems. A small word taken out: ${back} of ${cut} repaired. ${noCheck} cards without a word check.`);
process.exit(problems ? 1 : 0);
