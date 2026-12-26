import { useState } from "react";
import { LESSON_TOPICS } from "../../data/learnTopics";
import type { MySentence } from "../../lib/studentSentences";
import { Icon } from "../shared/Icon";

// What the teacher wrote about the student's sentences from solo games. New notes are on the home tab until
// the student has read them; every sentence they sent is on the class tab.
const INK = "#0C1E3D";
const SKY = "#0369A1";
const TITLES = new Map(LESSON_TOPICS.map(t => [t.id, t.lesson.title]));

function Note({ s }: { s: MySentence }) {
  const better = s.verdict === "better";
  return (
    <li style={{ border: `2px solid ${better ? "#FCD34D" : s.verdict ? "#86EFAC" : "#E0F2FE"}`, background: better ? "#FFFBEB" : s.verdict ? "#F0FDF4" : "#FFFFFF", borderRadius: 14, padding: "12px 14px", overflowWrap: "anywhere" }}>
      <div style={{ fontSize: 13, color: "#4B5563", lineHeight: 1.4 }}>{s.prompt}</div>
      <div style={{ fontSize: 16, fontWeight: 700, color: INK, marginTop: 4 }}>{better ? "You: " : ""}{s.sentence}</div>
      {better && <div style={{ fontSize: 17, fontWeight: 900, color: "#15803D", marginTop: 4 }}>Better: {s.correction}</div>}
      {s.verdict === "good" && <div style={{ fontSize: 14, fontWeight: 900, color: "#15803D", marginTop: 4 }}><Icon name="check" size={13} /> Your teacher says: good!</div>}
      {!s.verdict && <div style={{ fontSize: 13, fontWeight: 700, color: "#4B5563", marginTop: 4 }}>Your teacher hasn't checked it yet</div>}
      {better && TITLES.has(s.topic_id) && <a href={`/learn/${s.topic_id}`} style={{ display: "inline-block", marginTop: 6, color: SKY, fontWeight: 800, fontSize: 14 }}>Read the lesson: {TITLES.get(s.topic_id)}</a>}
    </li>
  );
}

const list: React.CSSProperties = { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 10 };

export function NewNotesCard({ sentences, cardStyle, onRead }: { sentences: MySentence[]; cardStyle: React.CSSProperties; onRead: (ids: string[]) => void }) {
  const fresh = sentences.filter(s => s.verdict && !s.seen);
  if (fresh.length === 0) return null;
  // Corrections in full; many good ones would push the rest of the page away, so they are only counted.
  const better = fresh.filter(s => s.verdict === "better"), good = fresh.filter(s => s.verdict === "good");
  const listed = good.length <= 2 ? [...better, ...good] : better;
  return (
    <div style={{ ...cardStyle, borderColor: "#F59E0B" }}>
      <h2 style={{ fontSize: 18, fontWeight: 900, margin: "0 0 10px" }}><Icon name="chat" size={18} /> Your teacher checked your sentences</h2>
      {listed.length > 0 && <ul style={list}>{listed.map(s => <Note key={s.id} s={s} />)}</ul>}
      {good.length > 2 && <p style={{ margin: "10px 0 0", fontSize: 16, fontWeight: 900, color: "#15803D" }}><Icon name="check" size={14} /> {better.length > 0 ? `Your other ${good.length} sentences were good!` : `All ${good.length} sentences were good!`}</p>}
      {good.length > 2 && <p style={{ margin: "2px 0 0", fontSize: 14, color: "#4B5563" }}>You can read them in your Class tab.</p>}
      <button type="button" onClick={() => onRead(fresh.map(s => s.id))} style={{ width: "100%", marginTop: 12, minHeight: 50, background: "#FCD34D", color: INK, border: `3px solid ${INK}`, borderRadius: 14, fontSize: 16, fontWeight: 900, fontFamily: "inherit", cursor: "pointer" }}>Got it</button>
    </div>
  );
}

export function MySentencesCard({ sentences, cardStyle }: { sentences: MySentence[]; cardStyle: React.CSSProperties }) {
  const [all, setAll] = useState(false);
  if (sentences.length === 0) return null;
  const shown = all ? sentences : sentences.slice(0, 5);
  return (
    <div style={cardStyle}>
      <h2 style={{ fontSize: 16, fontWeight: 900, margin: "0 0 10px" }}>Sentences you sent</h2>
      <ul style={list}>{shown.map(s => <Note key={s.id} s={s} />)}</ul>
      {shown.length < sentences.length && <button type="button" onClick={() => setAll(true)} style={{ marginTop: 10, background: "none", border: "none", color: SKY, fontWeight: 900, fontSize: 15, textDecoration: "underline", cursor: "pointer", fontFamily: "inherit", padding: "8px 0" }}>Show all {sentences.length}</button>}
    </div>
  );
}
