import { useEffect, useRef, useState, type CSSProperties } from "react";
import { TOTAL_HOLES, useMoleGame } from "../../hooks/useMoleGame";
import { useSideways } from "../../hooks/useSideways";
import { useTurnClock } from "../../hooks/useTurnClock";
import type { McqItem, SoloAnswer, SoloGameProps } from "../../lib/soloGames";
import { Icon } from "../shared/Icon";
import { TurnPhonePrompt } from "../shared/TurnPhonePrompt";
import { WhackMole } from "../shared/WhackMole";
import { SoundButtons } from "./SoundButtons";
import { panel, pill } from "./soloStyles";

// Word Whack for one student: the classroom game's own moles, speeds and points, one 90-second turn.
// On a phone or tablet it plays sideways, like the classroom phone game (PhoneWordWhackView): nothing
// starts until the screen is sideways, and after that turning it back doesn't stop the clock. A
// computer has no screen to turn, so there it just starts.
const TURN_SECONDS = 90;
// The height one mole needs at full size, see WhackMole.
const MOLE_HEIGHT = 126;
const canTurn = () => window.matchMedia("(pointer: coarse)").matches;

export function SoloWhack({ questions, level, mascot, onFinish, onLeave }: SoloGameProps) {
  const sideways = useSideways();
  const [started, setStarted] = useState(() => sideways || !canTurn());
  if (sideways && !started) setStarted(true);
  const [count, setCount] = useState(3);
  const timeLeftRef = useRef(TURN_SECONDS);
  const answersRef = useRef<SoloAnswer[]>([]);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [over, setOver] = useState(false);

  const game = useMoleGame({
    pool: questions.mcq, difficulty: level, startRoundIdx: 0, active: startedAt !== null && !over, resetKey: 0, turnTimeLeftRef: timeLeftRef,
    // The pool holds McqItems, so what comes back is one too.
    onAnswer: (item, correct) => { answersRef.current.push({ item: item as McqItem, correct }); },
  });

  useEffect(() => {
    if (!started || count <= 0) return;
    const t = setTimeout(() => { setCount(count - 1); if (count === 1) setStartedAt(Date.now()); }, 700);
    return () => clearTimeout(t);
  }, [started, count]);

  // The classroom turn clock, with its music, its ticking last seconds and its end sound.
  const { timeLeft } = useTurnClock(TURN_SECONDS, startedAt, () => {
    setOver(true);
    const answers = answersRef.current;
    onFinish({
      won: answers.length > 0 && answers.filter(a => a.correct).length / answers.length >= 0.7,
      headline: "Time's up!",
      result: `${game.turnScore} points. Best combo: ${game.bestCombo} in a row.`,
      best: { value: game.turnScore, unit: "points" },
      answers,
    });
  });
  useEffect(() => { timeLeftRef.current = timeLeft; }, [timeLeft]);

  // The moles are drawn as big as the room left on this screen allows.
  const gridRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.72);
  useEffect(() => {
    const grid = gridRef.current;
    if (!started || !grid) return;
    const fit = () => setScale(Math.min(1.7, Math.max(0.6, (grid.clientHeight - 8) / 2 / MOLE_HEIGHT)));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(grid);
    return () => ro.disconnect();
  }, [started]);

  const screen: CSSProperties = {
    position: "fixed", inset: 0, zIndex: 30, overflowY: "auto", boxSizing: "border-box", padding: "8px 14px",
    display: "flex", flexDirection: "column", gap: 8, color: "#FFFFFF",
    background: "radial-gradient(ellipse at 50% -10%,#65A30D 0%,#365314 45%,#0F1A05 100%)",
  };
  const leave = (
    <button type="button" onClick={onLeave} style={{ ...pill, minHeight: 40, cursor: "pointer", fontFamily: "inherit" }}><Icon name="back" size={13} /> Leave</button>
  );

  if (!started) return (
    <div style={screen}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>{leave}<SoundButtons /></div>
      <div style={{ margin: "auto", textAlign: "center", paddingBottom: 60 }}>
        <TurnPhonePrompt>Your {TURN_SECONDS} seconds start when it's sideways.<br />Nothing happens? Turn off the rotation lock on your phone.</TurnPhonePrompt>
      </div>
    </div>
  );

  return (
    <div style={screen}>
      <style>{`@keyframes soloPop{from{transform:translateY(40px) scale(.7);opacity:0}to{transform:none;opacity:1}}@keyframes soloMiss{0%,100%{transform:none}30%{transform:translateX(-6px)}70%{transform:translateX(6px)}}`}</style>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        {leave}
        <span style={{ ...pill, color: "#BEF264" }}><Icon name="star" size={14} /> {game.turnScore}</span>
        <span style={{ ...pill, background: game.combo > 0 ? "#F59E0B" : pill.background, color: game.combo > 0 ? "#1F1300" : "#FDE68A" }}><Icon name="flame" size={14} /> Combo {game.combo}</span>
        <span style={{ ...pill, color: timeLeft <= 10 ? "#FCA5A5" : "#FFFFFF" }}><Icon name="clock" size={14} /> {timeLeft}s</span>
        <SoundButtons compact />
      </div>
      <div style={{ ...panel, textAlign: "center", padding: "6px 14px", minHeight: 58, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ fontWeight: 800, fontSize: "clamp(18px,5vh,26px)", lineHeight: 1.2, color: "#FFFFFF" }}>{game.prompt || "Get ready…"}</div>
      </div>
      <div style={{ position: "relative", flex: "1 1 auto", minHeight: 164, maxHeight: 520, width: "100%", maxWidth: 980, margin: "0 auto", display: "flex", overflow: "hidden" }}>
        <div ref={gridRef} style={{ flex: 1, minWidth: 0, display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gridTemplateRows: "repeat(2,minmax(0,1fr))", gap: 8 }}>
          {Array.from({ length: TOTAL_HOLES }, (_, hole) => {
            const mole = game.moles.find(m => m.holeIdx === hole);
            const fx = game.fx?.holeIdx === hole ? game.fx : null;
            return (
              <div key={hole} style={{ position: "relative", animation: fx?.kind === "miss" ? "soloMiss .3s" : undefined }}>
                <div style={{ position: "absolute", left: "8%", right: "8%", bottom: 2, height: 28, borderRadius: "50%", background: "radial-gradient(ellipse,#1A2E05,#0F1A05)", boxShadow: "inset 0 4px 8px rgba(0,0,0,.6)" }} />
                {mole && <WhackMole key={mole.key} text={mole.text} mascot={mascot} scale={scale} onHit={() => game.hitMole(mole)} animation="soloPop .25s ease-out" />}
                {fx && (
                  <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", pointerEvents: "none", fontSize: 26, fontWeight: 900, color: fx.kind === "hit" ? "#BEF264" : "#FCA5A5", textShadow: "0 2px 4px rgba(0,0,0,.7)" }}>
                    {fx.kind === "hit" ? "Yes!" : <Icon name="close" size={34} />}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        {count > 0 && (
          <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(15,26,5,.7)", borderRadius: 14, fontSize: 64, fontWeight: 900, color: "#BEF264" }}>{count}</div>
        )}
      </div>
    </div>
  );
}
