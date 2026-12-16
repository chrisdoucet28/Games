import { LESSON_TOPICS, LEVEL_ORDER, FOCUS_ORDER, type LearnTopic } from "./learnTopics";

// Navigation helpers for the public Learn pages (menu bar, breadcrumb, related lessons, prev/next).
// Deliberately plain data like learnTopics.ts: scripts/prerender.ts imports this through a Node/tsx
// run, not Vite, so no JSX or component imports in here. That way the React page and the static HTML
// Google reads are built from the SAME lists and can't disagree about which lessons are linked.

export const focusOf = (t: LearnTopic): string => t.meta.focus ?? "grammar";
export const levelOf = (t: LearnTopic): string => t.meta.level ?? "A2";

// Same-level, same-focus lessons keep their teaching sequence (`order`, falling back to where they
// sit in topicOptions.ts, which is what the Learn library already does).
const orderIndex = new Map(LESSON_TOPICS.map((t, i) => [t.id, i]));
const seq = (t: LearnTopic) => t.meta.order ?? 9999;
const bySequence = (a: LearnTopic, b: LearnTopic) => seq(a) - seq(b) || orderIndex.get(a.id)! - orderIndex.get(b.id)!;

export function lessonsFor(focus: string, level: string): LearnTopic[] {
  return LESSON_TOPICS.filter(t => focusOf(t) === focus && levelOf(t) === level).sort(bySequence);
}

// One focus's whole library, A1 first, each level in teaching order: the contents of one dropdown,
// and the order Previous/Next walks through.
export function lessonsInFocus(focus: string): LearnTopic[] {
  return LEVEL_ORDER.flatMap(level => lessonsFor(focus, level));
}

export function menuGroups(focus: string): { level: string; topics: LearnTopic[] }[] {
  return LEVEL_ORDER.map(level => ({ level, topics: lessonsFor(focus, level) })).filter(g => g.topics.length > 0);
}

// Previous/next stay inside the lesson's own focus (grammar lessons lead to grammar lessons) and
// cross level boundaries, so the last A2 grammar lesson leads on to the first B1 one.
export function prevNext(t: LearnTopic): { prev: LearnTopic | null; next: LearnTopic | null } {
  const list = lessonsInFocus(focusOf(t));
  const i = list.findIndex(x => x.id === t.id);
  return { prev: i > 0 ? list[i - 1] : null, next: i >= 0 && i < list.length - 1 ? list[i + 1] : null };
}

// Same focus and level first (nearest in the teaching sequence), topped up from the neighbouring
// levels only when a level is thin. No hand-picked lists to keep up to date for 140 lessons.
export function relatedLessons(t: LearnTopic, max = 6): LearnTopic[] {
  const focus = focusOf(t);
  const level = levelOf(t);
  const same = lessonsFor(focus, level);
  const at = same.findIndex(x => x.id === t.id);
  const nearest = same
    .filter(x => x.id !== t.id)
    .sort((a, b) => Math.abs(same.indexOf(a) - at) - Math.abs(same.indexOf(b) - at));
  const picked = nearest.slice(0, max);
  if (picked.length < max) {
    const li = LEVEL_ORDER.indexOf(level);
    for (const lv of [LEVEL_ORDER[li + 1], LEVEL_ORDER[li - 1]]) {
      if (!lv) continue;
      for (const x of lessonsFor(focus, lv)) {
        if (picked.length >= max) break;
        picked.push(x);
      }
    }
  }
  return picked;
}

export const focusAnchor = (focus: string, level: string) => `${focus}-${level.toLowerCase()}`;
export const focusIndexHref = (focus: string, level: string) => `/learn#${focusAnchor(focus, level)}`;
export { FOCUS_ORDER, LEVEL_ORDER };
