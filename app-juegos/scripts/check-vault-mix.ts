// Plays many made-up Vault Heist games and prints the mix of past simple prompts.
// Run from app-juegos: npx tsx scripts/check-vault-mix.ts   (fails if the mix isn't 50/25/25 or a sentence repeats too soon)
import * as topics from "../src/data/topics";
import type { QuestionData } from "../src/types";
import { createVaultDraw } from "../src/lib/vaultDraw";

const library = Object.values(topics).find(v => v && typeof v === "object" && "past_simple" in v) as Record<string, { questions?: QuestionData[] }>;
const FORMS: QuestionData["form"][][] = [["negative", "question"]];
let failed = false;
for (const ids of [["past_simple"], ["irregular_verbs"], ["past_simple", "irregular_verbs"]]) {
  const pool = ids.flatMap(id => library[id].questions ?? []).filter(q => q.type === "rewrite sentences" && q.transform === "tense-past-simple");
  const count = { regular: 0, irregular: 0, negative: 0, question: 0 };
  let repeats = 0;
  for (let game = 0; game < 1000; game++) {
    const pick = createVaultDraw({ "tense-past-simple": pool });
    const shown = new Set<QuestionData>();
    for (let turn = 0; turn < 32; turn++) {
      const q = pick("tense-past-simple", ["easy", "easy", "medium", "medium", "hard"][turn % 5], FORMS[0])!;
      if (shown.has(q)) repeats++;
      shown.add(q);
      if (q.form === "negative" || q.form === "question") count[q.form]++;
      else count[/^Regular/.test(q.hint ?? "") ? "regular" : "irregular"]++;
    }
  }
  const pct = Object.fromEntries(Object.entries(count).map(([k, n]) => [k, n / 320]));
  console.log(ids.join(" + "), Object.entries(pct).map(([k, n]) => `${k} ${n.toFixed(1)}%`).join(", "), `repeats in 32 prompts: ${repeats}`);
  if (pct.negative !== 25 || pct.question !== 25 || repeats) failed = true;
}
if (failed) { console.log("FAILED"); process.exit(1); }
