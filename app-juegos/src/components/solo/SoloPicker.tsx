import { useState } from "react";
import { LESSON_TOPICS } from "../../data/learnTopics";
import { MAX_SOLO_TOPICS, SOLO_GAMES, type SoloGameId } from "../../lib/soloGames";
import type { CoveredClass } from "../student/CoveredForYouCard";
import { Icon } from "../shared/Icon";
import { TopicPicker } from "../shared/TopicPicker";

// Choose a game, then what to practise in it. Used by the Play tab on the student page and by /play.
const INK = "#0C1E3D";
const SKY = "#0369A1";
const TOPIC_BY_ID = new Map(LESSON_TOPICS.map(t => [t.id, t]));

export function SoloPicker({ classes = [], startLevel = "", initialGame = null, initialTopics = [], onStart }: {
  classes?: CoveredClass[]; startLevel?: string; initialGame?: SoloGameId | null; initialTopics?: string[];
  onStart: (game: SoloGameId, topics: string[]) => void;
}) {
  const [game, setGame] = useState<SoloGameId | null>(initialGame);
  const [topics, setTopics] = useState<string[]>(initialTopics);

  const covered = classes.map(c => ({ ...c, topicIds: c.topicIds.filter(id => TOPIC_BY_ID.has(id)) })).filter(c => c.topicIds.length > 0);
  const toggle = (id: string) => setTopics(ts => ts.includes(id) ? ts.filter(t => t !== id) : ts.length >= MAX_SOLO_TOPICS ? ts : [...ts, id]);
  const ready = !!game && topics.length > 0;

  const h2: React.CSSProperties = { fontSize: "18px", fontWeight: 900, color: INK, margin: "0 0 12px" };
  const small: React.CSSProperties = { fontSize: "14px", fontWeight: 900, color: INK, margin: "0 0 8px" };
  const chip = (id: string) => {
    const on = topics.includes(id), t = TOPIC_BY_ID.get(id);
    return (
      <button key={id} type="button" aria-pressed={on} onClick={() => toggle(id)}
        style={{ display: "inline-flex", alignItems: "center", gap: "6px", minHeight: "42px", padding: "8px 14px", borderRadius: "999px", border: `2px solid ${on ? "#B45309" : "#CBD5E1"}`, background: on ? "#B45309" : "#FFFFFF", color: on ? "#FFFFFF" : INK, fontSize: "14px", fontWeight: 800, fontFamily: "inherit", cursor: "pointer", textAlign: "left" }}>
        {on && <Icon name="check" size={12} />} {t?.meta.label ?? id}
      </button>
    );
  };

  return (
    <div style={{ color: INK }}>
      <h2 style={h2}>1. Choose a game</h2>
      <div role="radiogroup" aria-label="Choose a game" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(145px,1fr))", gap: "10px", marginBottom: "10px" }}>
        {SOLO_GAMES.map(g => {
          const on = game === g.id;
          return (
            <button key={g.id} type="button" role="radio" aria-checked={on} onClick={() => setGame(g.id)}
              style={{ display: "flex", alignItems: "center", gap: "10px", textAlign: "left", background: g.bg, color: "#FFFFFF", border: `4px solid ${on ? "#F59E0B" : INK}`, borderRadius: "16px", padding: "10px", cursor: "pointer", fontFamily: "inherit", boxShadow: on ? "0 0 0 3px #FDE68A" : `3px 3px 0 ${INK}`, minHeight: "74px" }}>
              <span style={{ color: g.accent, flexShrink: 0 }}><Icon name={on ? "check" : g.icon} size={26} /></span>
              <span>
                <span style={{ display: "block", fontWeight: 900, fontSize: "16px", lineHeight: 1.2 }}>{g.name}</span>
                <span style={{ display: "block", fontSize: "13px", fontWeight: 800, color: g.accent, marginTop: "3px" }}>{g.minutes}</span>
              </span>
            </button>
          );
        })}
      </div>

      <p aria-live="polite" style={{ margin: "0 0 22px", minHeight: "22px", fontSize: "15px", fontWeight: 700, color: SKY }}>{SOLO_GAMES.find(g => g.id === game)?.blurb ?? "Tap a game to see what you do in it."}</p>

      <h2 style={h2}>2. Choose what to practice</h2>
      {covered.map(c => {
        const all = c.topicIds.slice(0, MAX_SOLO_TOPICS);
        const allOn = all.length === topics.length && all.every(id => topics.includes(id));
        return (
          <div key={c.classId} style={{ background: "#F0F9FF", border: "2px solid #BAE6FD", borderRadius: "14px", padding: "12px", marginBottom: "16px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap", marginBottom: "8px" }}>
              <span style={{ ...small, margin: 0, overflowWrap: "anywhere" }}>Covered in {c.className}</span>
              {all.length > 1 && (
                <button type="button" onClick={() => setTopics(allOn ? [] : all)} style={{ background: "none", border: "none", color: SKY, fontWeight: 900, fontSize: "14px", cursor: "pointer", fontFamily: "inherit", minHeight: "36px" }}>
                  {allOn ? "Clear" : c.topicIds.length > MAX_SOLO_TOPICS ? `Pick the last ${MAX_SOLO_TOPICS}` : "Pick all"}
                </button>
              )}
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>{all.map(chip)}</div>
          </div>
        );
      })}

      {covered.length > 0 && <div style={small}>Or any other topic</div>}
      <TopicPicker selected={topics} onChange={setTopics} max={MAX_SOLO_TOPICS} startLevel={startLevel} />

      <div style={{ position: "sticky", bottom: "10px", marginTop: "18px" }}>
        <button type="button" disabled={!ready} onClick={() => { if (game && topics.length > 0) onStart(game, topics); }}
          style={{ width: "100%", minHeight: "56px", borderRadius: "16px", border: `3px solid ${INK}`, background: ready ? "linear-gradient(135deg,#F59E0B,#D97706)" : "#D1D5DB", color: ready ? "#FFFFFF" : "#374151", fontSize: "17px", fontWeight: 900, fontFamily: "inherit", cursor: ready ? "pointer" : "not-allowed", boxShadow: "0 4px 14px rgba(12,30,61,.3)" }}>
          {!game ? "Choose a game first" : topics.length === 0 ? "Now choose a topic" : `Play ${SOLO_GAMES.find(g => g.id === game)?.name} · ${topics.length} topic${topics.length === 1 ? "" : "s"}`}
        </button>
        {topics.length >= MAX_SOLO_TOPICS && <div style={{ textAlign: "center", fontSize: "13px", fontWeight: 700, color: INK, background: "#FFFFFF", borderRadius: "8px", marginTop: "4px" }}>{MAX_SOLO_TOPICS} topics is the most you can pick.</div>}
      </div>
    </div>
  );
}
