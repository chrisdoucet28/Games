import { topicName } from "../../lib/topicName";
import type { QuestionData } from "../../types";

// The topic above a word to use in a sentence. The prompt is only the word ("already"), so this tells the student
// which grammar to use, above all when a lesson mixes topics. Other question types already show what to do.
export function TopicTag({ question, color }: { question: QuestionData | null | undefined; color: string }) {
  const name = question?.type === "use vocabulary in a sentence" ? topicName(question.sourceTopic) : "";
  return name ? <div style={{ color, fontWeight: 900, fontSize: "clamp(13px,1.6vw,16px)", lineHeight: 1.3, marginBottom: 6 }}>{name}</div> : null;
}
