import { useEffect, useRef, useState } from "react";
import { TOTAL_HOLES, useMoleGame } from "../../hooks/useMoleGame";
import type { McqItem, SoloAnswer, SoloGameProps } from "../../lib/soloGames";
import { playSound } from "../../lib/sounds";
import { Icon } from "../shared/Icon";
import { WhackMole } from "../shared/WhackMole";
import { panel, pill } from "./soloStyles";

// Word Whack for one student: the classroom game's own moles, speeds and points, one 90-second turn.
const TURN_SECONDS = 90;

export function SoloWhack({ questions, level, mascot, onFinish }: SoloGameProps) {
  const [count, setCount] = useState(3);
  const [timeLeft, setTimeLeft] = useState(TURN_SECONDS);
  const timeLeftRef = useRef(TURN_SECONDS);
  const answersRef = useRef<SoloAnswer[]>([]);
  const finishedRef = useRef(false);
  const playing = count <= 0 && timeLeft > 0;

  const game = useMoleGame({
    pool: questions.mcq, difficulty: level, startRoundIdx: 0, active: playing, resetKey: 0, turnTimeLeftRef: timeLeftRef,
    // The pool holds McqItems, so what comes back is one too.
    onAnswer: (item, correct) => { answersRef.current.push({ item: item as McqItem, correct }); if (!correct) playSound("wrong"); },
  });

  useEffect(() => {
    if (count <= 0) return;
    const t = setTimeout(() => setCount(c => c - 1), 700);
    return () => clearTimeout(t);
  }, [count]);

  useEffect(() => {
    if (count > 0) return;
    const endAt = Date.now() + TURN_SECONDS * 1000;
    const t = setInterval(() => {
      const left = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
      timeLeftRef.current = left;
      setTimeLeft(left);
      if (left === 0) clearInterval(t);
    }, 200);
    return () => clearInterval(t);
  }, [count]);

  useEffect(() => {
    if (timeLeft > 0 || finishedRef.current) return;
    finishedRef.current = true;
    const answers = answersRef.current;
    onFinish({
      won: answers.length > 0 && answers.filter(a => a.correct).length / answers.length >= 0.7,
      headline: "Time's up!",
      result: `${game.turnScore} points. Best combo: ${game.bestCombo} in a row.`,
      best: { value: game.turnScore, unit: "points" },
      answers,
    });
  }, [timeLeft, game.turnScore, game.bestCombo, onFinish]);

  return (
    <div>
      <style>{`@keyframes soloPop{from{transform:translateY(40px) scale(.7);opacity:0}to{transform:none;opacity:1}}@keyframes soloMiss{0%,100%{transform:none}30%{transform:translateX(-6px)}70%{transform:translateX(6px)}}`}</style>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
        <span style={{ ...pill, color: "#BEF264" }}><Icon name="star" size={14} /> {game.turnScore}</span>
        <span style={{ ...pill, background: game.combo > 0 ? "#F59E0B" : pill.background, color: game.combo > 0 ? "#1F1300" : "#FDE68A" }}><Icon name="flame" size={14} /> Combo {game.combo}</span>
        <span style={{ ...pill, color: timeLeft <= 10 ? "#FCA5A5" : "#FFFFFF" }}><Icon name="clock" size={14} /> {timeLeft}s</span>
      </div>
      <div style={{ ...panel, textAlign: "center", minHeight: 84, display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 14 }}>
        <div style={{ fontWeight: 800, fontSize: "clamp(18px,5vw,26px)", lineHeight: 1.3, color: "#FFFFFF" }}>{game.prompt || "Get ready…"}</div>
      </div>
      <div style={{ position: "relative" }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 8 }}>
          {Array.from({ length: TOTAL_HOLES }, (_, hole) => {
            const mole = game.moles.find(m => m.holeIdx === hole);
            const fx = game.fx?.holeIdx === hole ? game.fx : null;
            return (
              <div key={hole} style={{ position: "relative", height: 116, animation: fx?.kind === "miss" ? "soloMiss .3s" : undefined }}>
                <div style={{ position: "absolute", left: "8%", right: "8%", bottom: 2, height: 32, borderRadius: "50%", background: "radial-gradient(ellipse,#1A2E05,#0F1A05)", boxShadow: "inset 0 4px 8px rgba(0,0,0,.6)" }} />
                {mole && <WhackMole key={mole.key} text={mole.text} mascot={mascot} scale={0.88} onHit={() => game.hitMole(mole)} animation="soloPop .25s ease-out" />}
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
