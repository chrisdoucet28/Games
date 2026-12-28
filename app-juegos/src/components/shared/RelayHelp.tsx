import { useState } from "react";
import type { RelayHelpState } from "../../lib/liveSession";
import { Icon } from "./Icon";

const SOFT = "#CCFBF1", ACCENT = "#5EEAD4";

// The topic of the secret word, when the game has more than one.
export function RelayTopic({ name }: { name?: string }) {
  if (!name) return null;
  return <div style={{ textAlign: "center", color: "#FDE68A", fontWeight: 900, fontSize: 20, lineHeight: 1.25, marginBottom: 12 }}>Topic: {name}</div>;
}

// The possible words. Tap one to cross it out, or to bring it back. Without `onToggle` it is only a list.
export function RelayWordBank({ words, crossed = [], onToggle }: { words: string[]; crossed?: string[]; onToggle?: (word: string) => void }) {
  return (
    <div>
      {onToggle && <div style={{ color: SOFT, fontSize: 14, fontWeight: 700, textAlign: "center", marginBottom: 8 }}>Tap a word to cross it out.</div>}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 7, justifyContent: "center" }}>
        {[...words].sort().map((word, i) => {
          const out = crossed.includes(word);
          const style: React.CSSProperties = {
            background: out ? "transparent" : "rgba(20,184,166,0.22)", color: out ? "#8FB8B2" : "#F0FDFA", border: `2px solid ${out ? "#3F6F69" : "#14B8A6"}`, borderRadius: 10,
            padding: "6px 12px", fontSize: 15, fontWeight: 800, fontFamily: "inherit", textDecoration: out ? "line-through" : "none", overflowWrap: "anywhere",
          };
          return onToggle
            ? <button key={`${word}-${i}`} type="button" aria-pressed={out} onClick={() => onToggle(word)} style={{ ...style, minHeight: 42, cursor: "pointer" }}>{word}</button>
            : <span key={`${word}-${i}`} style={style}>{word}</span>;
        })}
      </div>
    </div>
  );
}

// "Need a question?": three ideas for a team that is stuck. The student still has to say it out loud.
// `short`: the question is already on this screen, with its answer.
export function RelayIdeas({ help, short, onPick }: { help?: RelayHelpState | null; short?: boolean; onPick: (question: string | null) => void }) {
  const [open, setOpen] = useState(false);
  if (!help || (help.ideas.length === 0 && !help.picked)) return null;
  const small: React.CSSProperties = { minHeight: 44, borderRadius: 12, fontFamily: "inherit", fontWeight: 800, cursor: "pointer" };
  const other = <button type="button" onClick={() => { setOpen(true); onPick(null); }} style={{ ...small, background: "none", border: "none", color: SOFT, fontSize: 14, textDecoration: "underline" }}>Choose a different one</button>;
  if (help.picked && short) return <div style={{ textAlign: "center" }}>{other}</div>;
  if (help.picked) return (
    <div style={{ background: "rgba(20,184,166,0.18)", border: "2px solid #14B8A6", borderRadius: 14, padding: "12px 14px", textAlign: "center" }}>
      <div style={{ color: ACCENT, fontWeight: 800, fontSize: 14 }}>Say it out loud:</div>
      <div style={{ color: "#F0FDFA", fontWeight: 900, fontSize: 20, lineHeight: 1.3, margin: "4px 0 6px" }}>{help.picked}</div>
      {other}
    </div>
  );
  if (!open) return (
    <button type="button" onClick={() => setOpen(true)} style={{ ...small, width: "100%", background: "rgba(0,0,0,0.3)", color: ACCENT, border: "2px solid #14B8A6", fontSize: 16, padding: "10px 14px" }}>
      <Icon name="idea" size={16} color={ACCENT} /> Need a question?
    </button>
  );
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ color: ACCENT, fontWeight: 800, fontSize: 14, textAlign: "center" }}>Choose one and say it out loud.</div>
      {help.ideas.map(q => (
        <button key={q} type="button" onClick={() => { setOpen(false); onPick(q); }} style={{ ...small, background: "#F0FDFA", color: "#1A1A2E", border: "3px solid #1A1A2E", boxShadow: "3px 3px 0 #1A1A2E", fontSize: 16, padding: "9px 14px" }}>{q}</button>
      ))}
    </div>
  );
}

// For whoever answers: the right answer to the question the team chose.
export function RelayAnswer({ help }: { help?: RelayHelpState | null }) {
  if (!help?.picked || !help.answer) return null;
  const yes = help.answer.startsWith("Yes");
  return (
    <div role="status" style={{ background: yes ? "#166534" : "#991B1B", border: "3px solid #1A1A2E", borderRadius: 14, padding: "10px 12px", textAlign: "center", color: "white", marginBottom: 12 }}>
      <div style={{ fontSize: 15, fontWeight: 700 }}>{help.picked}</div>
      <div style={{ fontSize: 14, fontWeight: 700, opacity: 0.9, marginTop: 4 }}>The right answer:</div>
      <div style={{ fontSize: 24, fontWeight: 900 }}>{help.answer}</div>
    </div>
  );
}
