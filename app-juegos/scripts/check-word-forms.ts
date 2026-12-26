// Every card of Rocket Fuel and Bounty Board that starts with a verb or needs "be": the right forms must be accepted
// ("she breaks the ice"), and the word as it stands on the card must be found ("she break the ice", "she famous for").
// Run after adding topics or changing the rules: npx tsx scripts/check-word-forms.ts   (--list shows what is missed)
import { TOPIC_LIBRARY } from "../src/data/topics";
import { plainWords } from "../src/lib/answerCheck";
import { findMistakes, verbForms } from "../src/lib/grammarCheck";
import { sameWord } from "../src/lib/wordForms";
import { reviewSentence } from "../src/lib/ownSentence";

let problems = 0, verbs = 0, wrong = 0, found = 0;
const missed: string[] = [], unknown = new Map<string, string>();
const seen = new Set<string>();
// The end makes every test sentence long enough.
const noBe: string[] = [];
const end = " with my friends every week.";
for (const t of Object.values(TOPIC_LIBRARY)) for (const card of t.questions ?? []) {
  if (card.type !== "use vocabulary in a sentence") continue;
  const m = /^['‘“]([^'’”]+(?:'(?:s|t|re) [^'’”]*)?)['’”]$/.exec(String(card.question).trim());
  if (!m || seen.has(m[1])) continue;
  seen.add(m[1]);
  const phrase = m[1].replace(/\bsomeone('s)?\b/g, (_, s) => (s ? "my" : "him")).replace(/[().…]/g, "").trim();
  const [head, ...rest] = phrase.split(" "), forms = verbForms(head);
  const lead = new RegExp(`\\b(?:am|is|are|was|were|'m|'s|'re) (?:very |so |really |not )?${head}(?![\\w'-])`, "i").test(String(card.answer).toLowerCase());
  if (lead && !forms && !/ing$/.test(head) && !/^(a|an|the|my|her|his|our|your|their|not|in|on|at|as|to|so|too|very|more|most|less|just|always|never|still|enough|really)$/i.test(head)) {
    wrong++;
    const s = `She ${phrase} ${rest.length ? "it" : "today"}.`;
    if (findMistakes(s).mistakes.length) found++; else noBe.push(s);
    if (findMistakes(s.replace("She", "She is")).mistakes.length) { problems++; console.log(`RIGHT SENTENCE REFUSED  ${s.replace("She", "She is")}`); }
  }
  const example = plainWords(String(card.answer)), used = example.find(w => w !== head && sameWord(w, head));
  // "a cook" and "the drop" are nouns: only when the example uses the word as a verb.
  if (!forms) {
    if (used && head.length > 2 && !verbForms(head) && !/(ed|ing)$/.test(head) && !(used === `${head}s`)) unknown.set(head, String(card.answer));
    continue;
  }
  if (!rest.length && !(used && !used.endsWith("s"))) continue;
  if (/…|\.\.\./.test(m[1])) continue; // "have watched...three times" needs something in the gap
  verbs++;
  const tail = `${rest.length ? " " : ""}${rest.join(" ")}${end}`;
  const right = [`She ${forms.s}${tail}`, `I ${head}${tail}`, `She ${forms.past}${tail}`, `They are ${forms.ing}${tail}`, `He didn't ${head}${tail}`, `We have ${forms.part}${tail}`, `He can ${head}${tail}`];
  for (const s of right) { const r = reviewSentence(s, card); if (r) { problems++; console.log(`RIGHT FORM REFUSED  ${m[1]}  ${s}  → ${r.right} (${r.why})`); } }
  const bad = [...(forms.past === head ? [] : [`She ${head}${tail}`]), `They ${forms.s}${tail}`, `She ${forms.ing}${tail}`, ...(forms.past === head ? [] : [`He didn't ${forms.past}${tail}`]), `He can ${forms.s}${tail}`];
  for (const s of bad) { wrong++; if (findMistakes(s).mistakes.length) found++; else missed.push(s); }
}
if (process.argv.includes("--list")) console.log([...missed, "--- without be:", ...noBe].join("\n"));
console.log("Verbs the rules don't know:", [...unknown].map(([w, a]) => `${w} (${a.slice(0, 50)})`).join("; ") || "none");
console.log(`${verbs} verb cards, ${problems} right forms refused. Wrong forms found: ${found} of ${wrong}.`);
process.exit(problems ? 1 : 0);
