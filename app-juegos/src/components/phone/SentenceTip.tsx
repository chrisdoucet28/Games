import type { PhoneProblem } from "../../lib/phoneCheck";

// The note under the box when a sentence isn't ready to send (hooks/useSentenceCheck.ts decides when).
export function SentenceTip({ tip, onSendAnyway }: { tip: PhoneProblem | null; onSendAnyway: () => void }) {
  if (!tip) return null;
  return (
    <div role="status" style={{ background: "#FEF3C7", border: "2px solid #F59E0B", borderRadius: "12px", padding: "10px 12px", margin: "8px 0", color: "#78350F", textAlign: "left" }}>
      <div style={{ fontSize: "16px", fontWeight: 800, lineHeight: 1.35 }}>{tip.text}</div>
      {!tip.block && (
        <button type="button" onClick={onSendAnyway} style={{ background: "none", border: "none", color: "#78350F", fontFamily: "inherit", fontSize: "15px", fontWeight: 700, textDecoration: "underline", cursor: "pointer", padding: "10px 0 4px", minHeight: "40px" }}>
          Send it anyway
        </button>
      )}
    </div>
  );
}
