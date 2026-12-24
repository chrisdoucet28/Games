import { memo, useState } from "react";
import type { GameAward } from "../../lib/gameAwards";
import { playSound } from "../../lib/sounds";
import { Confetti } from "./Confetti";
import { Icon } from "./Icon";
import { TeamIcon } from "./TeamIcon";

// Memoized: Confetti picks random positions on every render, and paying out the points re-renders the game.
const Burst = memo(Confetti);

const BTN: React.CSSProperties = {
  background: "#FCD34D", color: "#1A1A2E", border: "3px solid #1A1A2E", borderRadius: "16px", padding: "16px 44px",
  fontSize: "19px", fontWeight: "900", cursor: "pointer", boxShadow: "6px 6px 0 #1A1A2E",
};

type Props = {
  awards: GameAward[];
  startAt?: number;
  // Pays the points for award `index`. The game itself guards against paying one twice.
  onReveal: (index: number) => void;
  onDone: () => void;
};

// One secret award at a time: the teacher reads the award out, the class guesses, then one button
// shows who won it and pays the points.
export function GameAwards({ awards, startAt = 0, onReveal, onDone }: Props) {
  const [index, setIndex] = useState(startAt);
  const [shown, setShown] = useState(false);
  const award = awards[index];
  if (!award) return null;
  const last = index >= awards.length - 1;

  return (
    <div style={{ textAlign: "center" }}>
      <style>{`
        @keyframes awardIn{0%{transform:scale(0.7) rotate(-3deg);opacity:0}70%{transform:scale(1.04) rotate(1deg);opacity:1}100%{transform:scale(1) rotate(0)}}
        @keyframes awardWobble{0%,100%{transform:rotate(-7deg)}50%{transform:rotate(7deg)}}
      `}</style>
      <Burst key={index} active={shown} />
      <div style={{ fontWeight: "900", fontSize: "30px", color: "white", textShadow: "0 2px 8px rgba(0,0,0,0.55)" }}>Secret awards!</div>
      <div style={{ fontWeight: "800", fontSize: "15px", color: "white", opacity: 0.9, textShadow: "0 1px 4px rgba(0,0,0,0.6)", marginBottom: "16px" }}>Award {index + 1} of {awards.length}</div>

      <div key={award.id} style={{ background: "white", border: "4px solid #1A1A2E", borderRadius: "22px", boxShadow: "8px 8px 0 #1A1A2E", padding: "24px 20px", maxWidth: "520px", margin: "0 auto 26px", animation: "awardIn 0.45s ease-out" }}>
        <div style={{ width: "92px", height: "92px", margin: "0 auto 12px", borderRadius: "50%", background: award.color, border: "4px solid #1A1A2E", display: "flex", alignItems: "center", justifyContent: "center", color: "white" }}>
          <Icon name={award.icon} size={48} />
        </div>
        <div style={{ fontWeight: "900", fontSize: "30px", color: "#1A1A2E", lineHeight: 1.15 }}>{award.title}</div>
        <div style={{ fontWeight: "700", fontSize: "18px", color: "#4B5563", margin: "4px 0 12px" }}>{award.reason}</div>
        <div style={{ display: "inline-block", background: "#1A1A2E", color: "#FCD34D", borderRadius: "999px", padding: "6px 20px", fontWeight: "900", fontSize: "22px" }}>+{award.points} points</div>

        <div style={{ marginTop: "18px", minHeight: "86px", display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center", justifyContent: "center" }}>
          {shown ? award.winners.map(({ team, detail }) => (
            <div key={team.id} style={{ background: team.color.light, border: `4px solid ${team.color.bg}`, borderRadius: "16px", padding: "10px 20px", animation: "awardIn 0.5s ease-out" }}>
              <div style={{ fontWeight: "900", fontSize: "22px", color: team.color.dark, display: "flex", alignItems: "center", justifyContent: "center", gap: "8px" }}><TeamIcon team={team} size={34} /> {team.name}</div>
              <div style={{ fontWeight: "700", fontSize: "15px", color: team.color.dark }}>{detail}</div>
            </div>
          )) : (
            <div aria-hidden="true" style={{ fontWeight: "900", fontSize: "60px", lineHeight: 1, color: "#9CA3AF", animation: "awardWobble 1.2s ease-in-out infinite" }}>?</div>
          )}
        </div>
      </div>

      {!shown ? (
        <button onClick={() => { setShown(true); playSound("win"); onReveal(index); }} style={BTN}>Who won it?</button>
      ) : last ? (
        <button onClick={onDone} style={BTN}><Icon name="trophy" size={18} /> See the final scores</button>
      ) : (
        <button onClick={() => { setIndex(index + 1); setShown(false); }} style={BTN}><Icon name="next" size={18} /> Next award</button>
      )}
    </div>
  );
}
