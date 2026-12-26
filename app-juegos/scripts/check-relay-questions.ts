// Checks src/data/relayQuestions.ts, the yes/no questions of the solo Word Relay.
// Run: npx tsx scripts/check-relay-questions.ts
// Fails when a topic with 10 or more guessable words has no questions, when a question names a word its topic doesn't
// have, when a question about letters or spelling has a wrong answer, or when a question can't be answered with yes or no.
// "--answers" prints the short answers of every kind of question. "--play" lets a good player play every topic.
import { HOT_SEAT_CLUES } from "../src/data/hotSeatClues";
import { RELAY_QUESTIONS } from "../src/data/relayQuestions";
import { TOPIC_LIBRARY } from "../src/data/topics";
import { BANK_SIZE, guessPoints, isYes, makeBank, shortAnswer, usefulQuestions, type RelayWord } from "../src/lib/relay";

const library = TOPIC_LIBRARY as unknown as Record<string, { hotSeatWords?: { word: string }[] }>;
let bad = 0, count = 0;
const fail = (text: string) => { bad++; console.log(`✗ ${text}`); };

function spelling(q: string): ((w: string) => boolean) | null {
  let m;
  if ((m = /^Does it end with (?:the letter )?"?([A-Za-z]+)"?\?$/.exec(q))) { const t = m[1].toLowerCase(); return w => w.endsWith(t); }
  if ((m = /^Does it start with the word "([A-Za-z]+)"\?$/.exec(q))) { const t = m[1].toLowerCase(); return w => new RegExp(`^${t}\\b`).test(w); }
  if (/start with a vowel/.test(q)) return w => /^[aeiou]/.test(w);
  if ((m = /^Does it start with (?:the letter )?"?([A-Za-z]+)"?\?$/.exec(q))) { const t = m[1].toLowerCase(); return w => w.startsWith(t); }
  if ((m = /^Does it have the word "([a-z]+)"(?: or "([a-z]+)")? in it\?$/.exec(q))) { const [, a, b] = m; return w => w.includes(a) || (!!b && w.includes(b)); }
  if (q === "Is it one word?") return w => !w.includes(" ");
  if (q === "Does it have two words?") return w => w.split(" ").length === 2;
  if (/^Does it have (more than one word|two or more words)\?$/.test(q)) return w => w.includes(" ");
  return null;
}

const pools: Record<string, RelayWord[]> = {}, shapes = new Map<string, string>();
for (const [id, topic] of Object.entries(library)) {
  const words = [...new Set((topic.hotSeatWords ?? []).map(w => w.word.toLowerCase()))].filter(w => HOT_SEAT_CLUES[w]);
  const questions = RELAY_QUESTIONS[id];
  if (!questions) { if (words.length >= BANK_SIZE) fail(`${id}: no questions`); continue; }
  for (const [text, list] of questions) {
    count++;
    const yes = list.toLowerCase().split(";");
    for (const w of yes) if (!words.includes(w)) fail(`${id}: "${w}" is not a word of this topic (${text})`);
    if (!/^(Is|Are|Do|Does|Did|Can) .+\?$/.test(text)) fail(`${id}: not a yes or no question: ${text}`);
    const test = spelling(text);
    if (test) for (const w of words) if (test(w) !== yes.includes(w)) fail(`${id}: "${text}" is wrong for "${w}"`);
    shapes.set(`${shortAnswer(text, true)} ${shortAnswer(text, false)} ${/^(Is|Do|Does|Can) (it|you)/.test(text) ? "" : text}`, text);
  }
  const relay = questions.map(([text, list]) => ({ text, yes: new Set(list.toLowerCase().split(";")) }));
  pools[id] = words.map(word => ({ type: "hot seat", word, sourceTopic: id, relay }) as unknown as RelayWord);
}
for (const id of Object.keys(RELAY_QUESTIONS)) if (!library[id]) fail(`${id}: no such topic`);

if (process.argv.includes("--answers")) for (const [s, q] of shapes) console.log(`${s}   <- ${q}`);
if (process.argv.includes("--play")) {
  const TRIES = 200, rows: [string, number, number][] = [];
  for (const [id, pool] of Object.entries(pools)) {
    let points = 0, found = 0;
    for (let i = 0; i < TRIES; i++) {
      const target = pool[Math.floor(Math.random() * pool.length)], bank = makeBank(target, pool), qs = usefulQuestions(target, bank);
      let left = bank;
      for (let n = 1; n <= 5; n++) {
        const split = (q: typeof qs[number]) => { const y = left.filter(w => isYes(q, w.word)).length; return Math.max(y, left.length - y); };
        const q = [...qs].sort((a, b) => split(a) - split(b))[0];
        if (q) left = left.filter(w => isYes(q, w.word) === isYes(q, target.word));
        if (left.length > 2 && n < 5) continue;
        const g = left[Math.floor(Math.random() * left.length)];
        if (g === target) { points += guessPoints(n, 5); found++; break; }
        left = left.filter(w => w !== g);
      }
    }
    rows.push([id, points / TRIES, found / TRIES]);
  }
  rows.sort((a, b) => a[1] - b[1]);
  const mean = (k: 1 | 2) => rows.reduce((n, r) => n + r[k], 0) / rows.length;
  console.log(`A good player: ${mean(1).toFixed(0)} points a word, finds ${(mean(2) * 100).toFixed(0)}%`);
  for (const r of rows.slice(0, 12)) console.log(`  ${r[0]}: ${r[1].toFixed(0)} points, ${(r[2] * 100).toFixed(0)}%`);
}
console.log(`${Object.keys(RELAY_QUESTIONS).length} topics, ${count} questions`);
console.log(bad ? `${bad} problems` : "All good");
process.exit(bad ? 1 : 0);
