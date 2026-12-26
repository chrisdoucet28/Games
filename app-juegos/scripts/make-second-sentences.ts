// Writes src/data/secondSentences.ts: for each "use vocabulary in a sentence" card, one more right sentence with the
// same words, taken from ClassCade's own content. In Bounty Board two computer players can both write a right
// sentence, and they should not write the same one. Cards without a second sentence are left out: there the second
// computer player makes a mistake instead. Run again after adding or changing topics: npx tsx scripts/make-second-sentences.ts
import { writeFileSync } from "node:fs";
import { TOPIC_LIBRARY } from "../src/data/topics";
import * as readings from "../src/data/realWorldReadings";
import * as talks from "../src/data/spyTalks";
import { plainWords } from "../src/lib/answerCheck";
import { findMistakes } from "../src/lib/grammarCheck";
import { checkVocab, vocabNeeds } from "../src/lib/vocabCheck";

const LEVELS = ["A1", "A2", "B1", "B2", "C1"];
type Found = { text: string; topic: string; level: number; plain: string };
const found: Found[] = [], seen = new Set<string>();
const topics = Object.entries(TOPIC_LIBRARY);
const levelOf = new Map(topics.map(([id, t]) => [id, LEVELS.indexOf(String(t.level))]));

const add = (raw: string, topic: string) => {
  for (const part of raw.split(/(?<=[.!?])\s+|\n+/)) {
    const text = part.trim().replace(/^['‘“"](.*)['’”"]$/, "$1").replace(/^['‘“"]|(?<=[.!?])['’”"]$/g, "");
    const words = plainWords(text);
    if (!/^[A-Z]/.test(text) || !/[a-z][.!?]$/.test(text) || /[=_/()→"“”:;—]|\.\.|…/.test(text) || words.length < 4 || words.length > 15) continue;
    if (/^(And|But|So|Or|It|They|This|That|These|Those|He|She|Then|Also|Another|Both|Yes|No|Neither|Either|Instead)\b/.test(text) && topic === "") continue;
    if ((text.match(/ [A-Z][a-z]+/g) ?? []).length > 2 || findMistakes(text).mistakes.length > 0) continue;
    const key = `${topic}|${words.join(" ")}`;
    if (seen.has(key)) continue;
    seen.add(key);
    found.push({ text, topic, level: levelOf.get(topic) ?? 9, plain: ` ${words.join(" ")} ` });
  }
};
const walk = (x: unknown, topic: string) => {
  if (typeof x === "string") add(x, topic);
  else if (Array.isArray(x)) x.forEach(y => walk(y, topic));
  else if (x && typeof x === "object") for (const [k, y] of Object.entries(x)) walk(y, levelOf.has(k) ? k : topic);
};
for (const [id, t] of topics) {
  for (const q of t.questions ?? []) {
    const answer = String(q.answer ?? "");
    if (q.type === "correct grammar mistakes" || q.type === "rewrite sentences") add(answer, id);
    // 'The homework must ___ finished.' (must be/must been) with its answer in the gap
    if (q.type === "choose correct grammar" || q.type === "fill in the blank") {
      const gap = /^['‘“"]?([^_]*)_{2,}([^_]*?)['’”"]?\s*(\([^)]*\))?\s*$/.exec(String(q.question));
      if (gap && !answer.includes("/")) add(`${gap[1]}${answer}${gap[2]}`, id);
    }
  }
}
walk(readings, ""); walk(talks, "");

const out: Record<string, Record<string, string>> = {};
let cards = 0, hits = 0;
for (const [id, t] of topics) {
  const level = levelOf.get(id)!, used = new Set<string>();
  for (const q of t.questions ?? []) {
    if (q.type !== "use vocabulary in a sentence") continue;
    cards++;
    const example = plainWords(String(q.answer)), needs = vocabNeeds(String(q.question), String(q.answer));
    if (needs.phrases.length === 0) continue;
    const wanted = needs.phrases.map(p => ` ${plainWords(p.replace(/^be /i, "")).join(" ")} `);
    const ok = (f: Found) => {
      // The cheap check first: the full one is slow, and there are thousands of sentences.
      if (!wanted.some(w => f.plain.includes(w)) || used.has(f.plain) || checkVocab(f.text, needs)) return false;
      const words = plainWords(f.text), shared = words.filter(w => example.includes(w)).length;
      return shared / Math.min(words.length, example.length) < 0.7;
    };
    // A grammar word can mean something else in another topic ("used to"), so only its own topic will do.
    const best = found.find(f => f.topic === id && ok(f))
      ?? (t.category === "grammar" ? undefined : found.find(f => f.topic !== "" && f.level <= level && ok(f)));
    if (!best) continue;
    hits++; used.add(best.plain);
    (out[id] ??= {})[String(q.question)] = best.text;
  }
}
writeFileSync(new URL("../src/data/secondSentences.ts", import.meta.url),
  `// Made by scripts/make-second-sentences.ts. Don't edit by hand.\n// topic → card → a second right sentence with the same words.\nexport const SECOND_SENTENCES: Record<string, Record<string, string>> = ${JSON.stringify(out, null, 1)};\n`);
console.log(`${hits} of ${cards} cards have a second sentence.`);
