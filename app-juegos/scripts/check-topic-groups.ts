// Every topic belongs to exactly one group in src/data/topicGroups.ts, under its own focus.
// Run: npx tsx scripts/check-topic-groups.ts
import { LESSON_TOPICS } from "../src/data/learnTopics";
import { focusOf, TOPIC_GROUPS } from "../src/data/topicGroups";

const problems: string[] = [];
const ids = new Set(LESSON_TOPICS.map(t => t.id));
for (const t of LESSON_TOPICS) {
  const at = Object.entries(TOPIC_GROUPS).flatMap(([focus, gs]) => gs.filter(g => g.topics.includes(t.id)).map(g => `${focus}/${g.label}`));
  if (at.length !== 1 || !at[0].startsWith(`${focusOf(t)}/`)) problems.push(`${t.id} (${focusOf(t)}): ${at.join(", ") || "in no group"}`);
}
for (const id of Object.values(TOPIC_GROUPS).flat().flatMap(g => g.topics)) if (!ids.has(id)) problems.push(`${id}: no such topic`);
console.log(problems.length ? problems.join("\n") : `All ${LESSON_TOPICS.length} topics have one group.`);
process.exit(problems.length ? 1 : 0);
