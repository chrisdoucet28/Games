// Rocket Fuel and Bounty Board promise one word or short phrase. This checks every "use vocabulary in a sentence" item:
// only the word in single quotes (no context after a dash, no grammar description), no repeats inside a topic, and an
// example answer that uses the word (so the phone's word check works).
// Run: npx tsx scripts/check-one-word-prompts.ts
import { TOPIC_LIBRARY } from "../src/data/topics";
import { checkVocab, vocabNeeds } from "../src/lib/vocabCheck";

const library = TOPIC_LIBRARY as unknown as Record<string, { questions?: { type: string; question: string; answer: string }[] }>;
let bad = 0, count = 0;
const fail = (topic: string, question: string, why: string) => { bad++; console.log(`✗ ${topic}: ${question}  (${why})`); };
for (const [id, topic] of Object.entries(library)) {
  const seen = new Set<string>();
  for (const { type, question, answer } of topic.questions ?? []) {
    if (type !== "use vocabulary in a sentence") continue;
    count++;
    const key = question.toLowerCase();
    if (!/^'[^—–+]+'$/.test(question)) fail(id, question, "must be only the word, in quotes");
    if (question.split(" ").length > 9) fail(id, question, "too long");
    if (seen.has(key)) fail(id, question, "twice in this topic");
    seen.add(key);
    const needs = vocabNeeds(question, answer);
    if (needs.phrases.length === 0 || checkVocab(answer, needs)) fail(id, question, `the example doesn't use it: ${answer}`);
  }
}
console.log(`${count} prompts`);
console.log(bad ? `${bad} problems` : "All good");
process.exit(bad ? 1 : 0);
