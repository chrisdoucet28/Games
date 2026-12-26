import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { TEAM_COLORS } from "../../data/constants";
import { playSound } from "../../lib/sounds";
import type { SoloAnswer, SoloGameId, SoloGameProps } from "../../lib/soloGames";
import type { GameProps, QuestionData, SelfPlay, Team } from "../../types";

// Runs the real classroom game for one student at /play. The game does everything it does in class;
// `selfPlay` swaps the teacher's Correct / Wrong buttons for an answer the computer checks.
// Each one loads when it is chosen, so a phone doesn't download all of them.
const GAMES: Partial<Record<SoloGameId, React.ComponentType<GameProps>>> = {
  battleship: lazy(() => import("../games/BattleshipGame").then(m => ({ default: m.BattleshipGame }))),
  vault: lazy(() => import("../games/VaultHeistGame").then(m => ({ default: m.VaultHeistGame }))),
  hill: lazy(() => import("../games/KingOfHillGame").then(m => ({ default: m.KingOfHillGame }))),
  castle: lazy(() => import("../games/CastleGame").then(m => ({ default: m.CastleGame }))),
  hotpotato: lazy(() => import("../games/HotPotatoGame").then(m => ({ default: m.HotPotatoGame }))),
  minefield: lazy(() => import("../games/MinefieldGame").then(m => ({ default: m.MinefieldGame }))),
  zombie: lazy(() => import("../games/ZombieSiegeGame").then(m => ({ default: m.ZombieSiegeGame }))),
  cards: lazy(() => import("../games/CardShuffleGame").then(m => ({ default: m.CardShuffleGame }))),
  rocket: lazy(() => import("../games/RocketFuelGame").then(m => ({ default: m.RocketFuelGame }))),
  spy: lazy(() => import("../games/SpyAmongUsGame").then(m => ({ default: m.SpyAmongUsGame }))),
  orderup: lazy(() => import("../games/OrderUpGame").then(m => ({ default: m.OrderUpGame }))),
};
// "Player 1" and not "You", because the games write sentences such as "Player 1 ran out of time!".
const NAME = "Player 1";

export function SoloClassroom({ gameId, questions, level, mascot, onFinish, onLeave }: SoloGameProps & { gameId: SoloGameId }) {
  const [score, setScore] = useState(0);
  const scoreRef = useRef(0);
  const answers = useRef<SoloAnswer[]>([]);
  // One item per question, so meeting the same question twice counts as the same one.
  const items = useRef(new Map<string, SoloAnswer["item"]>());
  const finished = useRef(false);
  const onFinishRef = useRef(onFinish);
  useEffect(() => { onFinishRef.current = onFinish; }, [onFinish]);

  const teams = useMemo<Team[]>(() => [{ id: "me", name: NAME, color: TEAM_COLORS[1], mascot, score }], [mascot, score]);
  const selfPlay = useMemo<SelfPlay>(() => ({
    level,
    onAnswer: (q: QuestionData, correct: boolean) => {
      const key = `${q.sourceTopic}|${q.type}|${q.question}|${q.answer}`;
      const item = items.current.get(key) ?? { kind: "reveal" as const, sourceTopic: q.sourceTopic ?? "", question: q };
      items.current.set(key, item);
      answers.current.push({ item, correct });
    },
    onFinish: o => {
      if (finished.current) return;
      finished.current = true;
      onFinishRef.current({ ...o, best: o.best === undefined ? { value: scoreRef.current, unit: "points" } : o.best, answers: answers.current });
    },
  }), [level]);

  const Game = GAMES[gameId];
  if (!Game) return null;
  return (
    // The games paint their own background 20px past their edges. Minefield has none: in class it sits on a white page.
    <div style={gameId === "minefield" ? { margin: 10, padding: "14px 10px", borderRadius: 20, background: "#FFFFFF", color: "#1A1A2E" } : { padding: 20 }}>
      <Suspense fallback={null}>
        <Game questions={questions.pool} teams={teams} selfPlay={selfPlay} onEnd={onLeave}
          onUpdateScore={(_, delta, opts) => {
            // The same rule as in class (updateScore in LessonGamesGenerator).
            if (!opts?.silent && delta !== 0) playSound(delta > 0 ? "correct" : "wrong");
            scoreRef.current += delta; setScore(scoreRef.current);
          }} />
      </Suspense>
    </div>
  );
}
