import type { OrderUpTicketItem } from "../../lib/liveSession";

// One thing an Order Up customer wants, shown on the teacher's screen and on students' phones.
// The three bare sentence types get a short hint: an A2 class couldn't tell what "Negative" was
// asking for (owner, 2026-12-23). Hints stay free of any tense, because the same order can also
// ask for a word like "yesterday" ("I don't..." would point students at the wrong sentence).
const HINTS: Record<string, string> = {
  positive: "a normal sentence",
  negative: "use “not” or “n’t”",
  question: "ask something",
};

export function OrderUpItem({ item }: { item: OrderUpTicketItem }) {
  const grammar = item.kind === "grammar";
  const hint = grammar ? HINTS[item.transform] : undefined;
  return (
    <div style={{
      display: "flex", alignItems: "center", justifyContent: "center", gap: "8px", textAlign: "left",
      background: grammar ? "#FCE7F3" : "#FEF9C3", color: grammar ? "#9D174D" : "#713F12",
      borderRadius: "10px", padding: "6px 10px", margin: "3px 0",
    }}>
      <span style={{ fontSize: "22px", lineHeight: 1 }}>{item.foodEmoji}</span>
      <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>
        <span style={{ display: "block", fontSize: "18px", fontWeight: 900, lineHeight: 1.2 }}>{grammar ? item.label : `"${item.word}"`}</span>
        {hint && <span style={{ display: "block", fontSize: "14px", fontWeight: 700, lineHeight: 1.25 }}>{hint}</span>}
      </span>
    </div>
  );
}
