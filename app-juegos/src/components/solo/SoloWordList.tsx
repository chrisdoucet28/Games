import { topicName } from "../../lib/topicName";
import type { QuestionData } from "../../types";

// Every word that can come up, to look at before starting (the classroom's "Show all words"). By topic, A to Z.
export function SoloWordList({ words, accent }: { words: QuestionData[]; accent: string }) {
  const topics = [...new Set(words.map(w => w.sourceTopic ?? ""))];
  return (
    <section aria-label="Word list" style={{ background: "rgba(0,0,0,0.35)", border: `2px solid ${accent}55`, borderRadius: 16, padding: 14, marginTop: 18, textAlign: "left" }}>
      <h3 style={{ margin: 0, fontSize: 18, fontWeight: 900, color: accent }}>Look at the words first</h3>
      {topics.map(id => (
        <div key={id} style={{ marginTop: 12 }}>
          <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 7 }}>{topicName(id)}</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {[...new Set(words.filter(w => (w.sourceTopic ?? "") === id).map(w => w.word ?? ""))].sort((a, b) => a.localeCompare(b)).map(word => (
              <span key={word} style={{ background: `${accent}2E`, border: `1px solid ${accent}55`, borderRadius: 8, padding: "4px 10px", fontSize: 15, fontWeight: 700 }}>{word}</span>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}
