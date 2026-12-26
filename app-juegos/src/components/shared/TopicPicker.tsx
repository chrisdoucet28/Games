import { useState } from "react";
import { FOCUS_LABEL, LESSON_TOPICS, LEVEL_COLOR, LEVEL_ORDER, matchesTopicSearch, type LearnTopic } from "../../data/learnTopics";
import { focusesOf, focusOf, groupTopics } from "../../data/topicGroups";
import { Icon } from "./Icon";

// Choosing topics as a student: level, then Grammar / Vocabulary / Themes, then small groups that open.
// Used by the solo games and by the practice quiz.
const INK = "#0C1E3D";
const SKY = "#0369A1";
const MUTED = "#4B5563";
const PICKED = "#B45309";
const TOPIC_BY_ID = new Map(LESSON_TOPICS.map(t => [t.id, t]));
// With this few topics, opening groups would only be extra taps.
const SHOW_ALL = 8;

export function TopicPicker({ selected, onChange, max = Infinity, startLevel = "" }: {
  selected: string[]; onChange: (topics: string[]) => void; max?: number; startLevel?: string;
}) {
  // Coming from a lesson or a class page, open where the topic that's already picked is.
  const [first] = useState(() => TOPIC_BY_ID.get(selected[0]));
  // The student's level can arrive a moment after the page does; until they tap a level, follow it.
  const [pickedLevel, setPickedLevel] = useState<string | null>(first?.meta.level ?? null);
  const level = pickedLevel ?? (LEVEL_ORDER.includes(startLevel) ? startLevel : "A1");
  const [pickedFocus, setFocus] = useState(first ? focusOf(first) : "grammar");
  const [openGroup, setOpenGroup] = useState<string | null>(() => (first ? groupTopics(first.meta.level ?? "", focusOf(first)).find(g => g.topics.includes(first))?.label ?? null : null));
  const [search, setSearch] = useState("");
  const searching = search.trim() !== "";
  const focuses = focusesOf(level);
  const focus = focuses.includes(pickedFocus) ? pickedFocus : focuses[0];
  const groups = groupTopics(level, focus);
  const flat = groups.reduce((n, g) => n + g.topics.length, 0) <= SHOW_ALL;
  const found = searching ? LESSON_TOPICS.filter(t => matchesTopicSearch(t.meta.label, search)) : [];

  const toggle = (id: string) => {
    if (selected.includes(id)) onChange(selected.filter(t => t !== id));
    else if (selected.length < max) onChange([...selected, id]);
  };
  const chip = (t: LearnTopic, showLevel = false) => {
    const on = selected.includes(t.id);
    return (
      <button key={t.id} type="button" aria-pressed={on} onClick={() => toggle(t.id)}
        style={{ display: "inline-flex", alignItems: "center", gap: 6, minHeight: 42, padding: "8px 14px", borderRadius: 999, border: `2px solid ${on ? PICKED : "#CBD5E1"}`, background: on ? PICKED : "#FFFFFF", color: on ? "#FFFFFF" : INK, fontSize: 14, fontWeight: 800, fontFamily: "inherit", cursor: "pointer", textAlign: "left" }}>
        {on && <Icon name="check" size={12} />} {t.meta.label}{showLevel && <span style={{ fontSize: 12, color: on ? "#FFFFFF" : MUTED }}>{t.meta.level}</span>}
      </button>
    );
  };
  const chips: React.CSSProperties = { display: "flex", flexWrap: "wrap", gap: 8 };

  return (
    <div style={{ color: INK }}>
      <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search all topics" aria-label="Search all topics"
        style={{ width: "100%", minHeight: 44, boxSizing: "border-box", padding: "8px 14px", borderRadius: 12, border: "2px solid #CBD5E1", fontSize: 16, fontWeight: 600, fontFamily: "inherit", color: INK, background: "#FFFFFF", marginBottom: 12 }} />

      {searching ? (
        found.length > 0 ? <div style={chips}>{found.map(t => chip(t, true))}</div> : <p style={{ color: MUTED, fontSize: 14 }}>No topics match "{search}".</p>
      ) : (
        <>
          <div role="group" aria-label="Level" style={{ display: "grid", gridTemplateColumns: "repeat(5,1fr)", gap: 8, marginBottom: 10 }}>
            {LEVEL_ORDER.map(lv => {
              const on = lv === level;
              // Dark text: white on the green and yellow levels is too hard to read.
              return <button key={lv} type="button" aria-pressed={on} onClick={() => { setPickedLevel(lv); setOpenGroup(null); }} style={{ minHeight: 44, borderRadius: 12, border: `2px solid ${on ? INK : "#CBD5E1"}`, background: on ? LEVEL_COLOR[lv] : "#FFFFFF", color: on ? INK : MUTED, fontSize: 16, fontWeight: 900, fontFamily: "inherit", cursor: "pointer" }}>{lv}</button>;
            })}
          </div>
          <div role="group" aria-label="Kind of topic" style={{ display: "flex", gap: 4, background: "#E0F2FE", borderRadius: 14, padding: 4, marginBottom: 12 }}>
            {focuses.map(f => {
              const on = f === focus;
              return <button key={f} type="button" aria-pressed={on} onClick={() => { setFocus(f); setOpenGroup(null); }} style={{ flex: "1 1 auto", minHeight: 42, padding: "6px 4px", borderRadius: 11, border: "none", background: on ? SKY : "transparent", color: on ? "#FFFFFF" : SKY, fontSize: 14, fontWeight: 900, fontFamily: "inherit", cursor: "pointer" }}>{FOCUS_LABEL[f]}</button>;
            })}
          </div>
          {flat ? groups.map(g => (
            <div key={g.label} style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 14, fontWeight: 900, color: MUTED, marginBottom: 7 }}>{g.label}</div>
              <div style={chips}>{g.topics.map(t => chip(t))}</div>
            </div>
          )) : (
            <div style={{ border: "2px solid #CBD5E1", borderRadius: 14, overflow: "hidden", background: "#FFFFFF" }}>
              {groups.map((g, i) => {
                const open = openGroup === g.label;
                const picked = g.topics.filter(t => selected.includes(t.id)).length;
                return (
                  <div key={g.label} style={{ borderTop: i > 0 ? "1px solid #CBD5E1" : "none" }}>
                    <button type="button" aria-expanded={open} onClick={() => setOpenGroup(open ? null : g.label)}
                      style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", minHeight: 50, padding: "8px 14px", background: open ? "#F0F9FF" : "#FFFFFF", border: "none", color: INK, fontSize: 15, fontWeight: 800, fontFamily: "inherit", cursor: "pointer", textAlign: "left" }}>
                      <span style={{ flex: 1 }}>{g.label}</span>
                      {picked > 0 && <span style={{ background: PICKED, color: "#FFFFFF", borderRadius: 999, padding: "2px 9px", fontSize: 13 }}>{picked} picked</span>}
                      <span style={{ color: MUTED, fontSize: 14 }}>{g.topics.length}</span>
                      <span style={{ display: "inline-flex", color: SKY, transform: open ? "rotate(-90deg)" : "rotate(90deg)" }}><Icon name="next" size={14} /></span>
                    </button>
                    {open && <div style={{ ...chips, padding: "4px 12px 14px", background: "#F0F9FF" }}>{g.topics.map(t => chip(t))}</div>}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Below the list, so picking a topic never moves the list under the student's finger. */}
      {selected.length > 0 && (
        <div style={{ background: "#FFFBEB", border: "2px solid #FCD34D", borderRadius: 14, padding: "10px 12px", marginTop: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 6 }}>
            <span style={{ fontSize: 14, fontWeight: 900 }}>You picked {selected.length}</span>
            {selected.length > 1 && <button type="button" onClick={() => onChange([])} style={{ background: "none", border: "none", color: SKY, fontWeight: 900, fontSize: 14, fontFamily: "inherit", cursor: "pointer", minHeight: 36 }}>Clear all</button>}
          </div>
          <div style={chips}>
            {selected.map(id => (
              <button key={id} type="button" aria-label={`Remove ${TOPIC_BY_ID.get(id)?.meta.label ?? id}`} onClick={() => toggle(id)}
                style={{ display: "inline-flex", alignItems: "center", gap: 7, minHeight: 38, padding: "6px 12px", borderRadius: 999, border: "none", background: PICKED, color: "#FFFFFF", fontSize: 14, fontWeight: 800, fontFamily: "inherit", cursor: "pointer", textAlign: "left" }}>
                {TOPIC_BY_ID.get(id)?.meta.label ?? id} <Icon name="close" size={10} />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
