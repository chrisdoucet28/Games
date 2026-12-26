import type { MissedMCQ } from "../../hooks/useMoleGame";
import { Icon } from "./Icon";

// After a Word Whack turn: the questions that team got wrong, with what they hit and the right answer.
export function WhackMisses({ missed, compact = false }: { missed: MissedMCQ[]; compact?: boolean }) {
  // The same question can come up twice in a turn.
  const seen = new Set<string>();
  const list = missed.filter(m => { const k = `${m.prompt}|${m.picked}`; return !seen.has(k) && seen.add(k); });
  if (list.length === 0) return null;
  const size = compact ? 15 : 18;
  return (
    <div style={{ width: "100%", maxWidth: 820, margin: "18px auto 0", textAlign: "left" }}>
      <div style={{ textAlign: "center", fontWeight: 900, fontSize: compact ? 17 : 20, color: "#BEF264", marginBottom: 10 }}>Look at these again</div>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(auto-fit,minmax(min(100%,${compact ? 240 : 320}px),1fr))`, gap: 10 }}>
        {list.map(m => (
          <div key={`${m.prompt}|${m.picked}`} style={{ background: "rgba(8,20,0,.55)", border: "2px solid #1A1A2E", borderRadius: 12, padding: "10px 14px", overflowWrap: "break-word" }}>
            <div style={{ fontSize: size, fontWeight: 700, color: "#FFFFFF", lineHeight: 1.35, marginBottom: 6 }}>{m.prompt}</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 16px", fontSize: size, fontWeight: 900 }}>
              <span style={{ color: "#FCA5A5" }}><Icon name="close" size={13} /> <s>{m.picked}</s></span>
              <span style={{ color: "#BEF264" }}><Icon name="check" size={13} /> {m.choices[m.correctIdx]}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
