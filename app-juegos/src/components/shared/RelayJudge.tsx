import { useEffect, useState } from "react";

// The two buttons that end a turn in Word Relay. One turn = one yes/no question, then one guess if they want it.
// On the phones of whoever answers and on the teacher's screen, so whoever is quicker can press.
// Give it a `key` that changes with every turn: the buttons then sleep for a moment, so a late or double tap for the
// last turn can't end the new one.
const SLEEP_MS = 900;

// `small`: several of these next to each other on the big screen.
export function RelayJudge({ points, small, onRight, onWrong }: { points: number; small?: boolean; onRight: () => void; onWrong: () => void }) {
  const [awake, setAwake] = useState(false);
  useEffect(() => { const t = setTimeout(() => setAwake(true), SLEEP_MS); return () => clearTimeout(t); }, []);
  const button = (background: string): React.CSSProperties => ({
    background, color: "white", border: "3px solid #1A1A2E", borderRadius: small ? 12 : 16, boxShadow: "3px 3px 0 #1A1A2E",
    padding: small ? "7px 4px" : "14px 8px", minHeight: small ? 56 : 88, fontFamily: "inherit", fontWeight: 900, fontSize: small ? 15 : 21, lineHeight: 1.2,
    cursor: awake ? "pointer" : "default", opacity: awake ? 1 : 0.55, width: "100%",
  });
  const under: React.CSSProperties = { display: "block", fontSize: small ? 13 : 15, fontWeight: 700, marginTop: 3 };
  return (
    <div>
      {!small && (
        <div style={{ textAlign: "center", color: "#F0FDFA", fontWeight: 800, fontSize: 16, lineHeight: 1.4, marginBottom: 10 }}>
          Answer one question. Then they can guess once.
        </div>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: small ? 8 : 12 }}>
        <button type="button" disabled={!awake} onClick={onRight} className="rl-btn" style={button("#15803D")}>Right guess<span style={under}>+{points}</span></button>
        <button type="button" disabled={!awake} onClick={onWrong} className="rl-btn" style={button("#B91C1C")}>Wrong guess<span style={under}>or no guess</span></button>
      </div>
    </div>
  );
}
