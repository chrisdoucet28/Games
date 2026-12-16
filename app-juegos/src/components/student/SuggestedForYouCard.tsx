import { LESSON_TOPICS, LEVEL_COLOR } from "../../data/learnTopics";
import { Icon } from "../shared/Icon";
import type { CoveredClass } from "./CoveredForYouCard";

// "Your teacher suggests": topics a teacher flagged as worth reviewing. Gentle on purpose: no due dates,
// no overdue state, finished ones just show a tick, and it disappears once everything is done. Never
// required; a student can ignore it entirely. Hidden when no class has any suggestions.
const INK = "#0C1E3D";
const SKY = "#0369A1";
const TOPIC_BY_ID = new Map(LESSON_TOPICS.map(t => [t.id, t]));

export function SuggestedForYouCard({ classes, doneIds, cardStyle }: { classes: CoveredClass[]; doneIds: Set<string>; cardStyle: React.CSSProperties }) {
  const withTopics = classes.filter(c => c.topicIds.some(id => TOPIC_BY_ID.has(id)));
  if (withTopics.length === 0) return null;
  const everythingDone = withTopics.every(c => c.topicIds.every(id => !TOPIC_BY_ID.has(id) || doneIds.has(id)));
  if (everythingDone) return null;
  return (
    <div style={cardStyle}>
      <div style={{ fontWeight: 900, fontSize: "13px", color: "#6B7280", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "4px" }}>Your teacher suggests</div>
      <div style={{ fontSize: "12.5px", color: "#4B5563", marginBottom: "12px" }}>Optional extras when you have time.</div>
      <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
        {withTopics.map(c => (
          <div key={c.classId}>
            {withTopics.length > 1 && <div style={{ fontWeight: 900, fontSize: "14px", color: INK, marginBottom: "6px", overflowWrap: "anywhere" }}>{c.className}</div>}
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              {c.topicIds.map(id => TOPIC_BY_ID.get(id)).filter((t): t is NonNullable<typeof t> => !!t).map(t => {
                const done = doneIds.has(t.id);
                return (
                  <div key={t.id} style={{ display: "flex", alignItems: "center", gap: "10px", border: "2px solid #E0F2FE", borderRadius: "12px", padding: "10px 12px", flexWrap: "wrap", background: done ? "#F0FDF4" : "#FFFFFF" }}>
                    <span style={{ background: LEVEL_COLOR[t.meta.level ?? ""] ?? SKY, color: "#FFFFFF", borderRadius: "999px", padding: "1px 9px", fontSize: "11px", fontWeight: 800 }}>{t.meta.level}</span>
                    <span style={{ flex: "1 1 140px", fontWeight: 800, fontSize: "14px", color: INK }}>{t.lesson.title}</span>
                    {done ? (
                      <span style={{ color: "#15803D", fontWeight: 900, fontSize: "13px", display: "inline-flex", alignItems: "center", gap: "4px" }}><Icon name="check" size={14} /> Done</span>
                    ) : (
                      <>
                        <a href={`/learn/${t.id}`} style={{ color: SKY, fontWeight: 900, fontSize: "13px", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: "4px" }}><Icon name="learn" size={14} /> Review</a>
                        <a href={`/practice?topic=${t.id}`} style={{ color: SKY, fontWeight: 900, fontSize: "13px", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: "4px" }}><Icon name="target" size={14} /> Quiz</a>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
