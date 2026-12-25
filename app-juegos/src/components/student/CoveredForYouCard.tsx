import { LESSON_TOPICS, LEVEL_COLOR } from "../../data/learnTopics";
import { Icon } from "../shared/Icon";

// "Your class covered these": what a student's teacher actually worked on, newest first, with the
// ones the student hasn't finished yet at the top. This is the home page's main card for a student in
// a class, because a class often starts mid-level and the A1 library order means nothing to them.
// Entirely optional: a student with no class never sees it.
const INK = "#0C1E3D";
const SKY = "#0369A1";
const TOPIC_BY_ID = new Map(LESSON_TOPICS.map(t => [t.id, t]));

export type CoveredClass = { classId: string; className: string; topicIds: string[] };

export function CoveredForYouCard({ classes, doneIds, cardStyle, onSeeAll }: { classes: CoveredClass[]; doneIds: Set<string>; cardStyle: React.CSSProperties; onSeeAll?: () => void }) {
  const withTopics = classes.filter(c => c.topicIds.some(id => TOPIC_BY_ID.has(id)));
  if (withTopics.length === 0) return null;
  return (
    <div style={cardStyle}>
      <div style={{ fontWeight: 900, fontSize: "13px", color: "#6B7280", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "12px" }}>Your class covered</div>
      <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
        {withTopics.map(c => {
          const topics = c.topicIds.map(id => TOPIC_BY_ID.get(id)).filter((t): t is NonNullable<typeof t> => !!t);
          const todo = topics.filter(t => !doneIds.has(t.id));
          const done = topics.length - todo.length;
          const shown = todo.slice(0, 4);
          return (
            <div key={c.classId}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: "8px", alignItems: "baseline", marginBottom: "8px", flexWrap: "wrap" }}>
                <span style={{ fontWeight: 900, fontSize: "16px", color: INK, overflowWrap: "anywhere" }}>{c.className}</span>
                <span style={{ fontSize: "12.5px", fontWeight: 700, color: "#4B5563" }}>{done}/{topics.length} reviewed</span>
              </div>
              {shown.length === 0 ? (
                <div style={{ fontSize: "14px", fontWeight: 700, color: "#15803D" }}>You've reviewed everything your class covered. Nice!</div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                  {shown.map(t => (
                    <div key={t.id} style={{ display: "flex", alignItems: "center", gap: "10px", border: "2px solid #E0F2FE", borderRadius: "12px", padding: "10px 12px", flexWrap: "wrap" }}>
                      <span style={{ background: LEVEL_COLOR[t.meta.level ?? ""] ?? SKY, color: "#FFFFFF", borderRadius: "999px", padding: "1px 9px", fontSize: "11px", fontWeight: 800 }}>{t.meta.level}</span>
                      <span style={{ flex: "1 1 140px", fontWeight: 800, fontSize: "14px", color: INK }}>{t.lesson.title}</span>
                      <span style={{ display: "inline-flex", gap: "16px", flexWrap: "wrap" }}>
                      <a href={`/learn/${t.id}`} style={{ color: SKY, fontWeight: 900, fontSize: "13px", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: "4px" }}>
                        <Icon name="learn" size={14} /> Review
                      </a>
                      <a href={`/practice?topic=${t.id}`} style={{ color: SKY, fontWeight: 900, fontSize: "13px", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: "4px" }}>
                        <Icon name="target" size={14} /> Quiz
                      </a>
                      <a href={`/play?topics=${t.id}`} style={{ color: SKY, fontWeight: 900, fontSize: "13px", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: "4px" }}>
                        <Icon name="controller" size={14} /> Play
                      </a>
                      </span>
                    </div>
                  ))}
                  {todo.length > shown.length && (onSeeAll
                    ? <button type="button" onClick={onSeeAll} style={{ alignSelf: "flex-start", background: "none", border: "none", padding: "4px 0", color: SKY, fontSize: "14px", fontWeight: 800, cursor: "pointer", fontFamily: "inherit" }}>See {todo.length - shown.length} more in Class</button>
                    : <div style={{ fontSize: "13px", color: "#4B5563", fontWeight: 700 }}>and {todo.length - shown.length} more</div>)}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
