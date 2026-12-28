// On the big screen when no phone can answer any more. The word stays hidden until the teacher taps (hooks/useWordOnScreen.ts).
export function NoAnswerPhone({ who, onShow }: { who: string; onShow: () => void }) {
  return (
    <div role="status" style={{ background: "#FEF3C7", border: "3px solid #1A1A2E", borderRadius: 14, padding: "12px 14px", margin: "0 auto 14px", maxWidth: 520, textAlign: "center", color: "#1A1A2E" }}>
      <div style={{ fontWeight: 900, fontSize: 16 }}>No phone can answer right now</div>
      <div style={{ fontWeight: 700, fontSize: 14, margin: "4px 0 10px" }}>Wake up a phone or join again. Or {who} looks away and the teacher shows the word here.</div>
      <button type="button" onClick={onShow} style={{ minHeight: 44, background: "#1A1A2E", color: "white", border: "none", borderRadius: 12, padding: "10px 20px", fontFamily: "inherit", fontWeight: 900, fontSize: 16, cursor: "pointer" }}>Show the word here</button>
    </div>
  );
}
