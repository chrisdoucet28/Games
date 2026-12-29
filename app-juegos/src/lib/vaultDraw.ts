import type { QuestionData } from "../types";
import { shuffled } from "../utils/shuffle";

type Form = QuestionData["form"] | undefined;
const LAP: Form[] = [undefined, undefined, "negative", "question"];
// Past simple is a mix at every lock (owner, 2026-12-29): in every four prompts, two are normal past simple
// (regular or irregular verbs), one is negative and one is a question. It takes the place of
// FORM_PREFERENCE_BY_LOCK_INDEX (VaultHeistGame.tsx), which makes locks 3-5 all negatives and questions.
const MIXED_CATEGORIES = new Set(["tense-past-simple"]);
// A theme topic with only a few negatives would show the same ones again and again, so it keeps the lock rule.
const MIN_PER_FORM = 10;

// Picks the prompts of one Vault Heist game. It remembers what was shown, for all teams together: no team
// gets a sentence another team has already had until all of its kind have come up.
export function createVaultDraw(pools: Record<string, QuestionData[]>) {
  const seenByCategory: Record<string, Set<string>> = {};
  const laps: Record<string, Form[]> = {};
  // The same words can be used for a negative and for a question, so the form is part of the key.
  const keyOf = (q: QuestionData) => `${q.form ?? ""}|${q.question ?? ""}`;
  const isMixed = (category: string) => MIXED_CATEGORIES.has(category)
    && (["negative", "question"] as const).every(form => pools[category].filter(q => q.form === form).length >= MIN_PER_FORM);

  return function pickQuestion(category: string, desiredDifficulty: string, lockForms: Form[]): QuestionData | null {
    const pool = pools[category] ?? [];
    if (!pool.length) return null;
    const seen = seenByCategory[category] ?? (seenByCategory[category] = new Set());
    let forms = lockForms;
    if (isMixed(category)) {
      if (!laps[category]?.length) laps[category] = shuffled(LAP);
      forms = [laps[category].pop()];
      // All of this form have been shown: start them again, so the mix stays the same in a long game.
      const ofForm = pool.filter(q => forms.includes(q.form));
      if (ofForm.every(q => seen.has(keyOf(q)))) ofForm.forEach(q => seen.delete(keyOf(q)));
    }
    // A full lap: every question in this category has been shown once, so all can come back.
    if (pool.every(q => seen.has(keyOf(q)))) seen.clear();
    const fresh = pool.filter(q => !seen.has(keyOf(q)));
    const freshForm = fresh.filter(q => forms.includes(q.form));
    // Best match first: right form and difficulty, right form, right difficulty, anything not shown yet.
    const source = [
      freshForm.filter(q => q.difficulty === desiredDifficulty),
      freshForm,
      fresh.filter(q => q.difficulty === desiredDifficulty),
      fresh,
    ].find(list => list.length > 0) ?? pool;
    const chosen = source[Math.floor(Math.random() * source.length)];
    seen.add(keyOf(chosen));
    return chosen;
  };
}
