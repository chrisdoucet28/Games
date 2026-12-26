// Checks src/data/spyTalks.ts, what the computer players say in the solo Spy Among Us.
// Run: npx tsx scripts/check-spy-talks.ts
// Fails when a round in topics.ts has no four talks (three crewmates, then the spy), when talks are left over
// from a renamed or deleted round, or when a talk is very short or long.
// Prints, for a person to judge, every talk that uses a word from its own secret topic: naming it gives the game away.
import { TOPIC_LIBRARY } from "../src/data/topics";
import { SPY_TALKS } from "../src/data/spyTalks";

type Round = { crewmateTopic: string; spyTopic: string };
const library = TOPIC_LIBRARY as unknown as Record<string, { spyRounds?: Round[] }>;
const SKIP = new Set(("simple past present perfect continuous future going zero first second third conditional with about from your what that when family friends time free daily life good " +
  "talking people making polite personal vocabulary words place places things used doing being having another more less idioms trends clauses reason purpose contrast modals describing " +
  "suggestions excuses plans tonight weekend this week").split(" "));
const words = (s: string) => (s.toLowerCase().match(/[a-z]+/g) ?? []).filter(w => w.length > 3 && !SKIP.has(w));
const stem = (w: string) => w.replace(/(ing|ers|er|ies|es|ed|s|y)$/, "");

let bad = 0, named = 0, rounds = 0;
const fail = (text: string) => { bad++; console.log(`✗ ${text}`); };
for (const [id, topic] of Object.entries(library)) {
  const labels = new Set((topic.spyRounds ?? []).map(r => r.crewmateTopic));
  Object.keys(SPY_TALKS[id] ?? {}).filter(l => !labels.has(l)).forEach(l => fail(`${id}: talks for a round that doesn't exist: ${l}`));
  for (const r of topic.spyRounds ?? []) {
    rounds++;
    const talks = SPY_TALKS[id]?.[r.crewmateTopic];
    if (talks?.length !== 4 || talks.some(t => !t)) { fail(`${id}: no four talks for ${r.crewmateTopic}`); continue; }
    if (new Set(talks).size !== 4) fail(`${id}: the same talk twice in ${r.crewmateTopic}`);
    talks.forEach((talk, i) => {
      const label = i === 3 ? r.spyTopic : r.crewmateTopic, count = talk.split(/\s+/).length;
      if (count < 7 || count > 45) fail(`${id}: ${count} words: ${talk}`);
      // With "Grammar point (Subject)", only the subject is secret.
      const inside = words(label.match(/\(([^)]*)\)/)?.[1] ?? "");
      const secret = (inside.length ? inside : words(label)).map(stem), said = words(talk).map(stem);
      const hit = secret.filter(w => said.includes(w));
      if (hit.length) { named++; console.log(`? ${id} | ${label} | ${hit.join(", ")} | ${talk}`); }
    });
  }
}
Object.keys(SPY_TALKS).filter(id => !library[id]).forEach(id => fail(`${id}: no such topic`));
console.log(`${rounds} rounds, ${bad} problems, ${named} talks to look at.`);
process.exit(bad ? 1 : 0);
