import { LESSON_TOPICS, LEVEL_ORDER, type LearnTopic } from "./learnTopics";

// Every printable worksheet PDF hosted in public/handouts/. This one list feeds the /worksheets page,
// the "Free worksheet" strip on the matching /learn/<id> lesson, the static HTML Google reads
// (scripts/prerender.ts) and the page's JSON-LD.
//
// To add a worksheet: put <file>.pdf in public/handouts/ (page 1 rules, page 2 practice,
// page 3 answer key: the /worksheets page promises this order), its first two page pictures (480px wide) in
// public/handouts/previews/ as <file>-1.webp and <file>-2.webp, and add a line here.
export type Worksheet = { file: string; topicId: string; title: string; covers: string };

export const WORKSHEETS: Worksheet[] = [
  { file: "present-simple-a1", topicId: "present_simple", title: "Present Simple", covers: "He, she and it endings, don't and doesn't, and questions with do and does." },
  { file: "past-simple-a2", topicId: "past_simple", title: "Past Simple", covers: "Finished actions, common irregular verbs, didn't, and questions with did." },
  { file: "irregular-verbs-a2", topicId: "irregular_verbs", title: "Irregular Verbs", covers: "Common irregular verbs, learned in small groups that follow a pattern." },
  { file: "present-simple-vs-continuous-a2", topicId: "present_simple_vs_continuous", title: "Present Simple vs Continuous", covers: "Routines and facts compared with what is happening now." },
  { file: "will-going-to-a2", topicId: "future_will_going_to", title: "Will and Going To", covers: "Quick decisions and promises compared with plans you already have." },
  { file: "used-to-a2", topicId: "used_to_past", title: "Used To", covers: "Past habits and situations that aren't true any more." },
  { file: "first-conditional-a2", topicId: "first_conditional", title: "First Conditional", covers: "Real situations in the future and their results, with if and will." },
  { file: "present-perfect-b1", topicId: "present_perfect", title: "Present Perfect", covers: "Just, already, yet, ever, never, for and since." },
];

export const worksheetPdf = (w: Worksheet) => `/handouts/${w.file}.pdf`;
export const worksheetPreview = (w: Worksheet, page: 1 | 2) => `/handouts/previews/${w.file}-${page}.webp`;
export const worksheetForTopic = (topicId: string) => WORKSHEETS.find(w => w.topicId === topicId);

const topicOf = (w: Worksheet): LearnTopic => {
  const topic = LESSON_TOPICS.find(t => t.id === w.topicId);
  if (!topic) throw new Error(`worksheets.ts: no lesson with id "${w.topicId}"`);
  return topic;
};

// The level always comes from the lesson, so a worksheet can never disagree with it.
export const worksheetLevel = (w: Worksheet): string => topicOf(w).meta.level ?? "A2";

export const worksheetsByLevel = () =>
  LEVEL_ORDER
    .map(level => ({ level: level as string, items: WORKSHEETS.filter(w => worksheetLevel(w) === level) }))
    .filter(g => g.items.length > 0);
