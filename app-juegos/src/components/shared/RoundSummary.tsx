import { TOPIC_OPTIONS } from "../../data/topicOptions";
import type { PracticeItem } from "../../lib/practiceContent";
import type { RoundReward } from "../../hooks/useRoundReward";

// The two parts every finished round shares, quiz or solo game: the XP box and the list of missed questions.
const INK = "#0C1E3D";
const SKY = "#0369A1";
const TOPIC_LABEL_BY_ID: Record<string, string> = Object.fromEntries(TOPIC_OPTIONS.map(t => [t.value, t.label]));

export function RewardBox({ reward, onRetry }: { reward: RoundReward; onRetry: () => void }) {
  return (
    <div role="status" style={{ background: "#FEF3C7", border: "2px solid #F59E0B", borderRadius: "14px", padding: "12px 14px", margin: "0 0 20px", fontSize: "14px", color: INK, textAlign: "center" }}>
      {reward.status === "saving" && <span style={{ fontWeight: 700 }}>Saving your progress…</span>}
      {reward.status === "error" && (
        <>
          <div style={{ fontWeight: 700, color: "#991B1B" }}>Your XP isn't saved yet. Check your internet connection.</div>
          <button type="button" onClick={onRetry} style={{ marginTop: "8px", background: SKY, color: "white", border: "none", borderRadius: "10px", padding: "10px 18px", fontSize: "14px", fontWeight: 800, cursor: "pointer" }}>Save again</button>
        </>
      )}
      {reward.status === "saved" && (
        <>
          <div style={{ fontSize: "20px", fontWeight: 900, color: "#B45309" }}>+{reward.xp} XP</div>
          <div style={{ fontWeight: 800, marginTop: "2px" }}>{reward.leveledUp ? `Level up! You're now level ${reward.level}` : `Level ${reward.level}`}</div>
          {reward.newBadgeNames.map(name => (
            <div key={name} style={{ fontWeight: 800, color: "#15803D", marginTop: "6px" }}>New badge: {name}</div>
          ))}
          <a href="/" style={{ display: "inline-block", marginTop: "8px", color: SKY, fontWeight: 800, fontSize: "13px", textDecoration: "none" }}>See my progress →</a>
        </>
      )}
    </div>
  );
}

function missedText(item: PracticeItem): { question: string; answer: string } {
  if (item.kind === "mcq") return { question: item.prompt, answer: item.choices[item.correctIdx] };
  if (item.kind === "auction") {
    const verdict = item.isCorrect ? "This sentence is correct." : "This sentence has a mistake.";
    return { question: item.sentence, answer: item.explanation ? `${verdict} ${item.explanation}` : verdict };
  }
  return { question: String(item.question.question ?? ""), answer: String(item.question.answer ?? "") };
}

export function MissedList({ items }: { items: PracticeItem[] }) {
  if (items.length === 0) return null;
  return (
    <div style={{ textAlign: "left", marginBottom: "20px" }}>
      <div style={{ fontWeight: 900, fontSize: "16px", color: INK, marginBottom: "8px" }}>Look at these again</div>
      <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
        {items.map((item, i) => {
          const m = missedText(item);
          return (
            <div key={i} style={{ border: "2px solid #E0F2FE", borderRadius: "12px", padding: "10px 12px", fontSize: "14px", lineHeight: 1.45 }}>
              <div style={{ color: "#374151" }}>{m.question}</div>
              <div style={{ color: "#15803D", fontWeight: 800, marginTop: "4px" }}>{m.answer}</div>
              <a href={`/learn/${item.sourceTopic}`} style={{ color: SKY, fontWeight: 800, fontSize: "13px" }}>Read the lesson: {TOPIC_LABEL_BY_ID[item.sourceTopic] ?? item.sourceTopic}</a>
            </div>
          );
        })}
      </div>
    </div>
  );
}
