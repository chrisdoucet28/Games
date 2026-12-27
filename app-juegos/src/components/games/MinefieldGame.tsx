import { useState, useEffect, useRef, useMemo } from "react";
import { TeamIcon, MascotSprite } from "../shared/TeamIcon";
import { Icon } from "../shared/Icon";
import type { GameProps, QuestionData } from "../../types";
import { teamsGridCols, GAME_MODES, GAME_ICONS } from "../../data/constants";
import { denseRank } from "../../utils/ranking";
import { RankBadge } from "../shared/RankBadge";
import { makeSoloCpuTeam, scoreSoloCpu, makeTeacherTeam } from "../../lib/soloOpponent";
import { GameTitle, GameSteps, CpuOrTeacher } from "../shared/GameStart";
import { lightStart } from "../shared/startColors";
import { SelfAnswer } from "../solo/SelfAnswer";
import { TOPIC_LABEL } from "../../lib/soloTasks";
import { useSelfFinish } from "../../hooks/useSelfFinish";
import { HowToPlayBar } from "../shared/HowToPlayModal";
import { FlagPromptButton } from "../shared/FlagPromptButton";
import { playSound } from "../../lib/sounds";
import { setMusicContext, setMusicGame, stopMusic } from "../../lib/music";

const GM = GAME_MODES.find(g => g.id === "minefield")!;

type MinefieldGrid = {
  topic: string;
  instructions: string;
  colLabels: string[];
  rowLabels: string[];
};

const ROWS = 5;
const COLS = 5;
const TOTAL = ROWS * COLS;
const MINE_COUNT = 7;

// Solo has no rival team to split mine risk with — the lone team would otherwise inevitably hit
// every mine on the board by process of elimination. A CPU opponent shares that risk, taking real
// turns on the same shared board exactly like a second human team would. It can't actually
// produce or be judged on a sentence, so its turn is auto-resolved via a short "thinking" delay
// and a tunable random success roll instead.
// Teacher feedback playing live: at the old 900ms/900ms, a full CPU turn (pick + resolve) took
// under 2 seconds — too quick to actually watch happen, leaving the student unsure what the CPU
// even did. Slowed to a readable ~2-3 seconds total per turn, matching every other turn-based
// game's CPU pacing in this app.
const CPU_THINK_MS = 1300;
const CPU_JUDGE_MS = 1500;
const CPU_SUCCESS_CHANCE = 0.65;
// Playing alone, `questions` is one classroom board: 25 squares, row by row, each with its top and side words.
const selfGrid = (all: QuestionData[]): MinefieldGrid[] => Array.from({ length: Math.floor(all.length / TOTAL) }, (_, n) => {
  const q = all.slice(n * TOTAL, (n + 1) * TOTAL);
  return { topic: TOPIC_LABEL.get(q[0].sourceTopic ?? "") ?? "", instructions: "", colLabels: q.slice(0, COLS).map(x => x.question ?? ""), rowLabels: Array.from({ length: ROWS }, (_, r) => q[r * COLS]?.task ?? "") };
});
const SELF_CPU_SUCCESS = { easy: 0.6, medium: 0.83, hard: 0.95 };
// How long the mine explosion banner holds the screen before anything else can happen — see
// afterJudge below. Matches the boom animation's own setTimeout duration further down, so the
// visual and the actual turn-lock release together.
const BOOM_HOLD_MS = 2200;

const createMines = () =>
  new Set([...Array(TOTAL)].map((_, index) => index).sort(() => Math.random() - 0.5).slice(0, MINE_COUNT));

// What "Save & Exit" snapshots and "Resume" restores. Mine positions MUST be included — revealed
// tile indices are meaningless without the exact same mine layout they were recorded against, so
// a snapshot missing mines is treated as unusable rather than partially restored (same rule as
// Battleship's fleets).
type MinefieldSnapshot = {
  mines: number[];
  revealed: number[];
  gridIndex: number;
  activeTeam: number;
  correctByTeam: Record<string | number, number>;
  minesHitByTeam: Record<string | number, number>;
  gameScoreByTeam: Record<string | number, number>;
  // Which solo opponent was chosen, and its score — both default for saves made before this field
  // existed (cpuScore/teacherScore were never snapshotted at all before, silently resetting the
  // solo opponent's score to 0 on every resume even though gameScoreByTeam resumed fine).
  opponentType: "cpu" | "teacher";
  cpuScore: number;
  teacherScore: number;
};

function validateMinefieldSnapshot(raw: unknown, teamCount: number, gridCount: number): MinefieldSnapshot | undefined {
  const s = raw as Partial<MinefieldSnapshot> | null | undefined;
  if (!s || !Array.isArray(s.mines) || s.mines.length === 0) return undefined;
  if (typeof s.activeTeam !== "number" || s.activeTeam < 0 || s.activeTeam >= teamCount) return undefined;
  if (typeof s.gridIndex !== "number" || s.gridIndex < 0 || s.gridIndex >= Math.max(gridCount, 1)) return undefined;
  return {
    mines: s.mines,
    revealed: Array.isArray(s.revealed) ? s.revealed : [],
    gridIndex: s.gridIndex,
    activeTeam: s.activeTeam,
    correctByTeam: s.correctByTeam ?? {},
    minesHitByTeam: s.minesHitByTeam ?? {},
    gameScoreByTeam: s.gameScoreByTeam ?? {},
    opponentType: s.opponentType === "teacher" ? "teacher" : "cpu",
    cpuScore: s.cpuScore ?? 0,
    teacherScore: s.teacherScore ?? 0,
  };
}

const START_COLORS = lightStart("#6D28D9", "#2E1065", { muted: "#4B5563", panel: "#F5F3FF", selected: "#EDE9FE", border: "#DDD6FE" });

export function MinefieldGame({ gridData, questions, selfPlay, teams: propTeams, onUpdateScore, onEnd, forceFinalRef, serializeStateRef, initialGameState }: GameProps) {
  const grids = selfPlay ? selfGrid(questions) : (Array.isArray(gridData) ? gridData : gridData ? [gridData] : []) as MinefieldGrid[];

  // Solo has no rival team to split mine risk with — either a CPU or a live teacher takes real
  // turns on the same shared board exactly like a second human team would. Neither one actually
  // produces or is judged on a sentence — only the student ever is — so both opponent types share
  // the same resolution: an auto-"thinking" delay, then a guaranteed-correct auto-judge (a CPU's
  // used to be a tunable random chance; a teacher's is always successful, since there's no real
  // opponent to lose to). The shared mine risk stays exactly as real either way, since hitting a
  // mine is independent of that correctness roll — see afterJudge below.
  const isSolo = propTeams.length === 1;
  const effectiveTeamCount = isSolo ? 2 : propTeams.length;
  const resumed = useRef(validateMinefieldSnapshot(initialGameState, effectiveTeamCount, grids.length)).current;
  const [opponentType, setOpponentType] = useState<"cpu" | "teacher">(() => resumed?.opponentType ?? "cpu");
  const [cpuTeam] = useState(() => (isSolo ? makeSoloCpuTeam(propTeams[0], !!selfPlay) : null));
  const cpuRef = useRef(cpuTeam);
  const teacherRef = useRef(isSolo ? makeTeacherTeam() : null);
  const [cpuScore, setCpuScore] = useState(() => resumed?.cpuScore ?? 0);
  const [teacherScore, setTeacherScore] = useState(() => resumed?.teacherScore ?? 0);
  // Memoized so `teams` is referentially stable across renders when nothing has actually
  // changed — effects in this file depend on `teams`/`t` by reference, and a fresh array
  // literal every render would make them re-fire (and re-setState) forever.
  const teams = useMemo(
    () => (isSolo
      ? [propTeams[0], opponentType === "teacher" ? { ...teacherRef.current!, score: teacherScore } : { ...cpuRef.current!, score: cpuScore }]
      : propTeams),
    [isSolo, propTeams, opponentType, cpuScore, teacherScore]
  );
  // Points earned in THIS game only — team.score is the cross-game running total, so the final
  // screen ranking by it declared whoever was ahead overall the winner even when another team
  // scored more here. Also fixes solo mode specifically comparing apples to oranges: cpuScore is
  // already reset every game, but the human team's t.score never was.
  const [gameScoreByTeam, setGameScoreByTeam] = useState<Record<string | number, number>>(() => resumed?.gameScoreByTeam ?? {});
  const updateScore = (id: string | number, delta: number) => {
    setGameScoreByTeam(prev => ({ ...prev, [id]: (prev[id] ?? 0) + delta }));
    if (isSolo && cpuRef.current && id === cpuRef.current.id) { setCpuScore(s => s + delta); if (!selfPlay) scoreSoloCpu(cpuRef.current, delta); }
    else if (isSolo && id === teacherRef.current?.id) { setTeacherScore(s => s + delta); }
    else { onUpdateScore(id, delta); }
  };

  const [gridIndex, setGridIndex] = useState(() => resumed?.gridIndex ?? 0);
  const [mines] = useState<Set<number>>(() => resumed ? new Set(resumed.mines) : createMines());
  const [revealed, setRevealed] = useState<Set<number>>(() => resumed ? new Set(resumed.revealed) : new Set());
  const [activeTeam, setActiveTeam] = useState(() => resumed?.activeTeam ?? 0);
  // A resumed board skips the intro and drops straight into tile selection.
  const [phase, setPhase] = useState<"intro" | "pick" | "speaking" | "judging" | "topicComplete" | "final">(() => resumed || selfPlay ? "pick" : "intro");
  // No shared countdown hook (untimed, teacher-paced speaking) — this is still the "a team is
  // actively answering" moment, so it gets the same tension cue useTurnTimer sets elsewhere.
  useEffect(() => {
    if (phase === "speaking") setMusicContext("tension");
    return () => setMusicContext("gameplay");
  }, [phase === "speaking"]);

  useEffect(() => {
    if (phase === "final") { playSound("roundComplete"); stopMusic(); }
  }, [phase]);
  // Custom Suno tension track — see GAME_OVERRIDES in lib/music.ts.
  useEffect(() => {
    setMusicGame("minefield");
    return () => setMusicGame(null);
  }, []);

  useEffect(() => {
    if (!forceFinalRef) return;
    forceFinalRef.current = phase === "final" ? null : () => { setPhase("final"); return true; };
    return () => { if (forceFinalRef) forceFinalRef.current = null; };
  }, [forceFinalRef, phase]);
  const [selectedTile, setSelectedTile] = useState<number | null>(null);
  const selfQuestion = selfPlay && selectedTile !== null ? questions[gridIndex * TOTAL + selectedTile] : null;
  useSelfFinish(selfPlay, phase === "final", () => {
    const mine = gameScoreByTeam[propTeams[0].id] ?? 0, theirs = gameScoreByTeam[cpuRef.current!.id] ?? 0;
    return { won: mine > theirs, headline: mine > theirs ? "You cleared the field!" : mine === theirs ? "A tie!" : "The computer cleared the field!", result: `You got ${mine} points. The computer got ${theirs}.` };
  });
  const [boom, setBoom] = useState<boolean | null>(null);
  const [lastResult, setLastResult] = useState<{ correct: boolean; isMine: boolean; col: string; row: string; teamName: string } | null>(null);
  // Correct sentences / mines hit per team — the only things worth surfacing on a results screen
  // beyond raw score, since everything else about a tile (revealed/mine) is board-wide, not per-team.
  const [correctByTeam, setCorrectByTeam] = useState<Record<string | number, number>>(() => resumed?.correctByTeam ?? {});
  const [minesHitByTeam, setMinesHitByTeam] = useState<Record<string | number, number>>(() => resumed?.minesHitByTeam ?? {});

  // The 5-col grid is wider than a phone screen and scrolls horizontally (see the overflowX:auto
  // wrapper below) — desktop rarely needs it since it's plenty wide, but on mobile there was no
  // visual cue that more columns existed off-screen, just a grid that looked cut off. This tracks
  // whether the scroll container actually overflows so the edge-fade hint below only ever renders
  // when there's really more to scroll to — a no-op on desktop, where it naturally never fires.
  const gridScrollRef = useRef<HTMLDivElement>(null);
  const [canScrollRight, setCanScrollRight] = useState(false);

  useEffect(() => {
    if (!serializeStateRef) return;
    serializeStateRef.current = (): MinefieldSnapshot => ({
      mines: [...mines], revealed: [...revealed], gridIndex, activeTeam, correctByTeam, minesHitByTeam, gameScoreByTeam,
      opponentType, cpuScore, teacherScore,
    });
    return () => { if (serializeStateRef) serializeStateRef.current = null; };
  }, [serializeStateRef, mines, revealed, gridIndex, activeTeam, correctByTeam, minesHitByTeam, gameScoreByTeam, opponentType, cpuScore, teacherScore]);

  const currentGrid = grids[Math.min(gridIndex, Math.max(0, grids.length - 1))];
  const topicRotation = grids.length > 1;
  const t = teams[activeTeam];
  const safeRevealed = [...revealed].filter(index => !mines.has(index)).length;
  const totalSafe = TOTAL - MINE_COUNT;
  const minesFound = [...revealed].filter(index => mines.has(index)).length;

  // "Latest ref" indirection so these can be called from the CPU effects below, which (like
  // every other hook) must sit above the data-loading early return further down — before
  // pickTile/afterJudge are even defined. Each ref is repointed at the freshest closure right
  // after its function is (re)defined every render, so the CPU never calls a stale one.
  const pickTileRef = useRef<(idx: number) => void>(() => {});
  const afterJudgeRef = useRef<(correct: boolean) => void>(() => {});

  // CPU auto-picks a random unrevealed tile on its own turn, after a short "thinking" delay —
  // reuses the exact same pickTile() path a human's click would take.
  // Depend on `t?.id` (a stable primitive), never on `t` itself -- `t = teams[activeTeam]` comes
  // from a `teams` array that's rebuilt (new object, same id) every time cpuScore/teacherScore
  // changes, which includes the very score update a CPU's own mine hit or correct answer makes to
  // itself. With `t` in the deps, that score update alone made this effect think the turn had
  // changed and re-arm a brand new timer mid-turn -- on a mine hit specifically, combined with the
  // boom hold above, a second (and sometimes third) stale timer could end up firing afterJudge/
  // advance again later, after the player's own next turn had already started, silently resetting
  // their phase and wiping their selected tile -- the "glitches and resets, forcing a second click"
  // a teacher reported live. Same fix King of the Hill's analogous CPU effects already use.
  useEffect(() => {
    if (!isSolo || phase !== "pick" || t?.id !== cpuRef.current?.id) return;
    const unrevealed = Array.from({ length: TOTAL }, (_, i) => i).filter(i => !revealed.has(i));
    if (unrevealed.length === 0) return;
    const timer = setTimeout(() => {
      pickTileRef.current(unrevealed[Math.floor(Math.random() * unrevealed.length)]);
    }, CPU_THINK_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSolo, phase, t?.id, revealed]);

  // Once the CPU has "picked" a tile, resolve it via a tunable random success chance instead of a
  // real sentence and teacher judgment — drives the exact same afterJudge() path a teacher's
  // Correct/Wrong click would. See the stable-dependency note on the effect above.
  useEffect(() => {
    if (!isSolo || phase !== "speaking" || t?.id !== cpuRef.current?.id) return;
    const timer = setTimeout(() => {
      afterJudgeRef.current(Math.random() < (selfPlay ? SELF_CPU_SUCCESS[selfPlay.level] : CPU_SUCCESS_CHANCE));
    }, CPU_JUDGE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSolo, phase, t?.id]);

  // A teacher picks their own tile for real (the click handler below is already ungated by team
  // identity), but never produces or is judged on a sentence — only the student ever is. There's
  // no real opponent to lose to, so it always resolves as correct; the shared mine risk is still
  // fully real either way, since a mine hit is independent of this correctness roll. See the
  // stable-dependency note two effects above.
  useEffect(() => {
    if (!isSolo || phase !== "speaking" || t?.id !== teacherRef.current?.id) return;
    const timer = setTimeout(() => {
      afterJudgeRef.current(true);
    }, CPU_JUDGE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSolo, phase, t?.id]);

  useEffect(() => {
    const el = gridScrollRef.current;
    if (!el) return;
    const update = () => setCanScrollRight(el.scrollWidth - el.clientWidth - el.scrollLeft > 4);
    update();
    el.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    return () => { el.removeEventListener("scroll", update); window.removeEventListener("resize", update); };
  }, [gridIndex, phase]);
  const minesLeft = MINE_COUNT - minesFound;

  if (!currentGrid || !t) {
    return (
      <div style={{ textAlign: "center", padding: "40px", color: "#6B7280" }}>
        <div style={{ fontWeight: "700" }}>Loading grid...</div>
      </div>
    );
  }

  const { colLabels, rowLabels, topic, instructions } = currentGrid;

  const getSentence = (idx: number) => {
    const ri = Math.floor(idx / COLS);
    const ci = idx % COLS;
    return { col: colLabels[ci], row: rowLabels[ri] };
  };

  const pickTile = (idx: number) => {
    if (revealed.has(idx) || phase !== "pick") return;
    setSelectedTile(idx);
    setLastResult(null);
    setPhase("speaking");
  };
  pickTileRef.current = pickTile;

  const advanceToNextTopic = () => {
    setGridIndex(index => (index + 1) % grids.length);
    setActiveTeam(0);
    setSelectedTile(null);
    setLastResult(null);
    setBoom(false);
    setPhase(selfPlay ? "pick" : "intro");
  };

  const afterJudge = (correct: boolean) => {
    if (selectedTile === null) return;

    const judgingTeam = teams[activeTeam];
    const isMine = mines.has(selectedTile);
    const { col, row } = getSentence(selectedTile);
    // A wrong answer on a safe tile doesn't burn the square — it just goes back into the pool for
    // someone else to try, so getting the grammar wrong costs 0 points, nothing more. Only a mine
    // (regardless of correctness) or a correct answer actually reveals/consumes the tile.
    const shouldReveal = isMine || correct;
    const nextRevealed = shouldReveal ? new Set([...revealed, selectedTile]) : revealed;
    const nextSafeRevealed = [...nextRevealed].filter(index => !mines.has(index)).length;
    const nextTeamIndex = (activeTeam + 1) % teams.length;
    const completedTopicRound = topicRotation && nextTeamIndex === 0;

    if (shouldReveal) setRevealed(nextRevealed);
    setLastResult({ correct, isMine, col, row, teamName: judgingTeam.name });

    // Moves on to whatever's next (another pick, the topic-complete pause, or the final screen) --
    // pulled out so a mine hit can delay calling this until its own explosion has actually finished
    // playing (see below), instead of firing in the same tick the boom banner appears.
    const advance = () => {
      setSelectedTile(null);
      if (nextSafeRevealed >= totalSafe) {
        setPhase("final");
        return;
      }
      if (completedTopicRound) {
        setPhase("topicComplete");
        setTimeout(() => advanceToNextTopic(), 2200);
        return;
      }
      setPhase("pick");
      setActiveTeam(nextTeamIndex);
    };

    if (isMine) {
      setBoom(true);
      playSound("minefield");
      // Was -75/+50 — bumped 1.5x each (same ratio) in a cross-game balance pass: Minefield's
      // typical full-game total was near the bottom of the roster alongside Race Track/Vault Heist.
      updateScore(judgingTeam.id, -110);
      setMinesHitByTeam(prev => ({ ...prev, [judgingTeam.id]: (prev[judgingTeam.id] ?? 0) + 1 }));
      // Phase stays "speaking" (not interactive -- no new tile can be picked, and the CPU's own
      // auto-pick effect is gated on phase === "pick") for the whole BOOM_HOLD_MS, same duration
      // the boom banner itself is shown for. Previously the very next turn could start the instant
      // a mine was hit, while the explosion banner was still up for a further 2.2s -- a second
      // mine landing in that window (the CPU's own short think/judge delay made this common) read
      // as the first one exploding twice. Now a mine always finishes its own moment, undisturbed,
      // before anything else on the board can move.
      setTimeout(() => { setBoom(false); advance(); }, BOOM_HOLD_MS);
      return;
    }

    if (correct) {
      updateScore(judgingTeam.id, 75);
      setCorrectByTeam(prev => ({ ...prev, [judgingTeam.id]: (prev[judgingTeam.id] ?? 0) + 1 }));
    }
    advance();

  };
  afterJudgeRef.current = afterJudge;

  const longCols = !!selfPlay && currentGrid.colLabels.some(l => l.length > 8);
  const TILE_H = 58;
  const GAP = 5;
  const selData = selectedTile !== null ? getSentence(selectedTile) : null;
  // Neither solo opponent ever actually speaks a sentence -- both auto-resolve themselves straight
  // from "speaking" via their own effects above (CPU_JUDGE_MS later) without ever going through a
  // real "Teacher judges" click or the judging phase at all. The render below didn't know this and
  // showed that button (and would have shown the real Correct!/Wrong judging card too, had anyone
  // actually clicked it) on every one of their turns regardless -- confusing on its own, and once
  // clicked would have opened a judging screen for a turn nobody actually spoke.
  const isSoloOpponentTurn = isSolo && (t?.id === cpuRef.current?.id || t?.id === teacherRef.current?.id);

  // How to Play video: shared/HowToPlayModal.tsx — if this intro's rules change, the video (Desktop\classcade-videos) needs a re-make.
  if (phase === "intro") {
    return (
      <div style={{ textAlign: "center" }}>
        <style>{`.mf-btn:hover:not(:disabled){filter:brightness(1.08)} .mf-btn:active:not(:disabled){transform:translate(4px,4px) !important;box-shadow:0 0 0 #1A1A2E !important}`}</style>
        <GameTitle icon="mine" name="Minefield" colors={START_COLORS} />
        <GameSteps
          colors={START_COLORS}
          note={<>Topic{topicRotation && ` ${gridIndex + 1} of ${grids.length}`}: <strong>{topic}</strong>. {topicRotation ? "The topic changes each round, on the same board. " : ""}Most points when every safe tile is found wins.</>}
          steps={[
            { title: "Pick", body: "Pick a tile. It has a word at the top and one at the side." },
            { title: "Speak", body: "Say one full sentence that uses both." },
            { title: "Check", body: `Right on a safe tile: 75 points. ${MINE_COUNT} tiles hide a mine: lose 110.` },
          ]}
        />
        <HowToPlayBar gameId={GM.id} gameName={GM.name} gameIcon={GAME_ICONS[GM.id]} accentColor={GM.color} />
        <div style={{ display: "flex", gap: "10px", justifyContent: "center", flexWrap: "wrap", marginBottom: "24px" }}>
          {teams.map(team => (
            <div key={team.id} style={{ background: team.color.light, border: `3px solid ${team.color.bg}`, borderRadius: "14px", padding: "10px 18px", fontWeight: "800", fontSize: "14px", color: team.color.dark, display: "flex", alignItems: "center", gap: "6px" }}><TeamIcon team={team} /> {team.name}</div>
          ))}
        </div>
        {isSolo && (
          <CpuOrTeacher value={opponentType} onChange={setOpponentType} colors={START_COLORS} teacher="The teacher picks tiles but doesn't speak, and can still hit a mine." />
        )}
        <button onClick={() => setPhase("pick")} className="mf-btn" style={{ background: "#6D28D9", color: "white", border: "3px solid #1A1A2E", borderRadius: "16px", padding: "16px 48px", fontSize: "19px", fontWeight: "900", cursor: "pointer", boxShadow: "5px 5px 0 #1A1A2E" }}>
          {topicRotation ? "Start This Topic" : "Enter the Minefield"}
        </button>
      </div>
    );
  }

  if (phase === "final") {
    // Dense rank on points earned in THIS game (gameScoreByTeam), not team.score (the cross-game
    // running total) — two teams tied for the lead both get gold instead of an arbitrary
    // array-order winner.
    const ranking = denseRank(teams, tm => gameScoreByTeam[tm.id] ?? 0).sort((a, b) => b.value - a.value);
    const winners = ranking.filter(r => r.rank === 0);
    const isTie = winners.length > 1;
    const headline = isTie
      ? `${winners.map(w => w.item.name).join(" & ")} tied for clearing the field!`
      : `${winners[0]?.item.name} cleared the field!`;
    return (
      <div style={{ textAlign: "center" }}>
        <style>{`.mf-btn:hover:not(:disabled){filter:brightness(1.08)} .mf-btn:active:not(:disabled){transform:translate(4px,4px) !important;box-shadow:0 0 0 #1A1A2E !important}`}</style>
        <div style={{ marginBottom: "6px" }}><Icon name="mine" size={44} color="#4C1D95" /></div>
        <div style={{ fontWeight: "900", fontSize: "22px", color: "#4C1D95", marginBottom: "16px" }}>{headline}</div>
        <div style={{ display: "grid", gridTemplateColumns: teamsGridCols(teams.length), gap: "10px", margin: "0 auto 20px", maxWidth: "760px" }}>
          {ranking.map(({ item: tm, rank, value }) => (
            <div key={tm.id} style={{ background: tm.color.light, border: "2px solid #1A1A2E", boxShadow: "3px 3px 0 #1A1A2E", borderRadius: "14px", padding: "12px" }}>
              <div><RankBadge rank={rank} size={20} /></div>
              <div style={{ fontWeight: "800", color: tm.color.dark, fontSize: "14px", marginTop: "4px" }}><TeamIcon team={tm} /> {tm.name}</div>
              <div style={{ color: tm.color.dark, fontWeight: "900", fontSize: "16px", marginTop: "4px" }}>{value} pts</div>
              <div style={{ fontSize: "11px", color: "#4B5563", fontWeight: "700", marginTop: "4px" }}>{correctByTeam[tm.id] ?? 0} correct · {minesHitByTeam[tm.id] ?? 0} mine{(minesHitByTeam[tm.id] ?? 0) === 1 ? "" : "s"} hit</div>
            </div>
          ))}
        </div>
        <button onClick={onEnd} className="mf-btn" style={{ display: "inline-flex", alignItems: "center", gap: "8px", background: "#6D28D9", color: "white", border: "3px solid #1A1A2E", borderRadius: "14px", padding: "14px 36px", fontSize: "17px", fontWeight: "900", cursor: "pointer", boxShadow: "5px 5px 0 #1A1A2E" }}><Icon name="checkeredFlag" size={18} /> End Game</button>
      </div>
    );
  }

  return (
    <div>
      <style>{`.mf-letter{display:none} @media (max-width:640px){.mf-long .mf-letter{display:inline} .mf-long .mf-label{display:none}} .mf-key{display:none} @media (max-width:640px){.mf-key{display:grid}} .mf-btn:hover:not(:disabled){filter:brightness(1.08)} .mf-btn:active:not(:disabled){transform:translate(4px,4px) !important;box-shadow:0 0 0 #1A1A2E !important}`}</style>
      {!selfPlay && <div style={{ background: "#6D28D9", border: "3px solid #1A1A2E", boxShadow: "4px 4px 0 #1A1A2E", borderRadius: "14px", padding: "12px 18px", marginBottom: "14px", textAlign: "center" }}>
        <div style={{ color: "#DDD6FE", fontWeight: "900", fontSize: "15px", marginBottom: "4px" }}>
          {topicRotation ? `Topic ${gridIndex + 1}/${grids.length}: ` : ""}{topic}
        </div>
        <div style={{ color: "#C4B5FD", fontSize: "13px", lineHeight: 1.5 }}>{instructions}</div>
      </div>}

      {selfPlay && topicRotation && <div style={{ textAlign: "center", fontWeight: 900, fontSize: 15, color: "#4C1D95", marginBottom: 8 }}>{phase === "topicComplete" ? "New words are coming…" : topic}</div>}
      <div style={{ background: t.color.bg, border: "3px solid #1A1A2E", boxShadow: "4px 4px 0 #1A1A2E", borderRadius: "14px", padding: "10px 18px", marginBottom: "14px", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
        <span style={{ color: "white", fontWeight: "900", fontSize: "17px" }}>
          {(phase === "pick" || phase === "topicComplete") && <><TeamIcon team={t} color="white" /> {t.name} - Pick a square!</>}
          {phase === "speaking" && <><TeamIcon team={t} color="white" /> {t.name} - {selfPlay && isSoloOpponentTurn ? "Thinking…" : "Say the sentence!"}</>}
          {phase === "judging" && "Teacher - Judge the sentence"}
        </span>
        <div style={{ background: "rgba(255,255,255,0.2)", borderRadius: "20px", padding: "4px 12px", color: "white", fontWeight: "700", fontSize: "13px" }}>
          {topicRotation && !selfPlay ? `Team ${activeTeam + 1}/${teams.length} | ${safeRevealed}/${totalSafe} safe` : `${safeRevealed}/${totalSafe} safe | ${MINE_COUNT} mines`}
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "6px", marginBottom: "10px", flexWrap: "wrap" }}>
        <span style={{ fontSize: "11px", fontWeight: "800", color: "#9CA3AF", marginRight: "4px", textTransform: "uppercase", letterSpacing: "0.04em" }}>Mines left:</span>
        {Array.from({ length: MINE_COUNT }).map((_, i) => (
          <span
            key={i}
            style={{
              filter: i < minesFound ? "grayscale(1) opacity(0.35)" : "none",
              transform: i < minesFound ? "scale(0.85)" : "scale(1)",
              transition: "all 0.3s ease",
              display: "inline-block",
            }}
          >
            <Icon name={i < minesFound ? "explosion" : "mine"} size={18} />
          </span>
        ))}
      </div>

      <div style={{ height: "8px", background: "#E5E7EB", borderRadius: "4px", overflow: "hidden", marginBottom: "14px" }}>
        <div style={{ height: "100%", width: `${(safeRevealed / totalSafe) * 100}%`, background: "#22C55E", borderRadius: "4px", transition: "width 0.4s ease" }} />
      </div>

      {boom && lastResult && (
        <div style={{ textAlign: "center", background: "#7F1D1D", border: "3px solid #EF4444", borderRadius: "14px", padding: "14px", marginBottom: "14px", animation: "boomPulse 0.3s ease-out" }}>
          <div style={{ fontWeight: "900", fontSize: "20px", color: "#FCA5A5" }}>BOOM! Mine hit!</div>
          <div style={{ color: "#FCA5A5", fontWeight: "700", fontSize: "14px", marginTop: "2px" }}>
            {!selfPlay && <>"{lastResult.col} + {lastResult.row}..." - </>}{lastResult.teamName} loses 110 pts
          </div>
        </div>
      )}

      {!boom && lastResult && (phase === "pick" || phase === "topicComplete") && (
        <div style={{
          background: lastResult.correct && !lastResult.isMine ? "#ECFDF5" : lastResult.isMine ? "#FEF2F2" : "#FFF7ED",
          border: `2px solid ${lastResult.correct && !lastResult.isMine ? "#22C55E" : lastResult.isMine ? "#EF4444" : "#F97316"}`,
          borderRadius: "12px", padding: "10px 16px", marginBottom: "12px", textAlign: "center", fontSize: "13px", fontWeight: "700",
          color: lastResult.correct && !lastResult.isMine ? "#14532D" : lastResult.isMine ? "#991B1B" : "#7C2D12"
        }}>
          {lastResult.isMine ? `Mine! ${lastResult.teamName} loses 110 pts` : lastResult.correct ? `${selfPlay ? "Right!" : "Great sentence!"} ${lastResult.teamName} gets +75 pts` : `Incorrect - ${lastResult.teamName} gets no points, square stays open`}
        </div>
      )}

      {/* Boom's own banner above already says everything there is to say about this pick --
          suppressed here (and in the judging card below) so a mine hit shows ONLY that message,
          not a lingering judging card/button left over from before the hold started. */}
      {selfPlay && phase === "speaking" && selectedTile !== null && selfQuestion && !boom && !isSoloOpponentTurn && (
        <SelfAnswer key={selectedTile} question={selfQuestion} onAnswered={ok => selfPlay.onAnswer(selfQuestion, ok)} onDone={afterJudge} />
      )}
      {!selfPlay && phase === "speaking" && selData && !boom && !isSoloOpponentTurn && (
        <div style={{ background: "#FDE68A", border: "3px solid #1A1A2E", boxShadow: "4px 4px 0 #1A1A2E", borderRadius: "16px", padding: "20px", marginBottom: "14px", textAlign: "center" }}>
          <div style={{ fontSize: "13px", fontWeight: "700", color: "#92400E", marginBottom: "10px", textTransform: "uppercase", letterSpacing: "0.05em" }}>
            {t.name} - Combine these and complete the sentence:
          </div>
          <div style={{ display: "flex", gap: "10px", justifyContent: "center", flexWrap: "wrap", marginBottom: "14px" }}>
            <div style={{ background: "#7C3AED", color: "white", borderRadius: "12px", padding: "10px 16px", fontWeight: "800", fontSize: "16px", maxWidth: "260px", lineHeight: 1.4 }}>{selData.col}</div>
            <div style={{ display: "flex", alignItems: "center", fontSize: "24px", fontWeight: "900", color: "#92400E" }}>+</div>
            <div style={{ background: "#0891B2", color: "white", borderRadius: "12px", padding: "10px 16px", fontWeight: "800", fontSize: "16px", maxWidth: "260px", lineHeight: 1.4 }}>{selData.row}</div>
            <div style={{ display: "flex", alignItems: "center", fontSize: "20px", color: "#92400E", fontWeight: "800" }}>+ your idea</div>
          </div>
          <div style={{ color: "#78350F", fontSize: "13px", fontWeight: "600", marginBottom: "14px" }}>Say the full sentence out loud - then your teacher will judge it.</div>
          <button onClick={() => setPhase("judging")} className="mf-btn" style={{ background: "#6D28D9", color: "white", border: "3px solid #1A1A2E", borderRadius: "12px", padding: "12px 32px", fontSize: "16px", fontWeight: "800", cursor: "pointer", boxShadow: "4px 4px 0 #1A1A2E" }}>Teacher judges</button>
        </div>
      )}

      {/* The solo opponent (CPU or the "teacher" stand-in) never actually speaks a sentence -- it
          resolves itself automatically a little after this shows up (see the CPU/teacher
          "speaking"-phase effects above), so there's nothing here for anyone to click. */}
      {phase === "speaking" && selData && !boom && isSoloOpponentTurn && (
        <div style={{ background: "#FDE68A", border: "3px solid #1A1A2E", boxShadow: "4px 4px 0 #1A1A2E", borderRadius: "16px", padding: "20px", marginBottom: "14px", textAlign: "center" }}>
          <div style={{ fontWeight: "800", fontSize: "16px", color: "#92400E" }}><TeamIcon team={t} /> {t.name} is thinking…</div>
        </div>
      )}

      {phase === "judging" && selData && !boom && (
        <div style={{ position: "relative", background: "#F8F7FF", border: "3px solid #1A1A2E", boxShadow: "4px 4px 0 #1A1A2E", borderRadius: "16px", padding: "20px", marginBottom: "14px", textAlign: "center" }}>
          <div style={{ position: "absolute", top: "10px", right: "10px" }}>
            <FlagPromptButton gameId="minefield" questionData={selData} />
          </div>
          <div style={{ fontSize: "13px", fontWeight: "700", color: "#4338CA", marginBottom: "8px", textTransform: "uppercase", letterSpacing: "0.05em" }}>Teacher - Did the student use the target language correctly?</div>
          <div style={{ background: "#EEF2FF", borderRadius: "10px", padding: "10px 16px", marginBottom: "16px", fontStyle: "italic", color: "#3730A3", fontWeight: "700", fontSize: "15px" }}>"{selData.col} {selData.row} ..."</div>
          <div style={{ display: "flex", gap: "14px", justifyContent: "center", flexWrap: "wrap" }}>
            <button onClick={() => afterJudge(true)} className="mf-btn" style={{ background: "#22C55E", color: "white", border: "3px solid #1A1A2E", borderRadius: "14px", padding: "14px 36px", fontSize: "18px", fontWeight: "900", cursor: "pointer", boxShadow: "4px 4px 0 #1A1A2E" }}>Correct! +75</button>
            <button onClick={() => afterJudge(false)} className="mf-btn" style={{ background: "#EF4444", color: "white", border: "3px solid #1A1A2E", borderRadius: "14px", padding: "14px 36px", fontSize: "18px", fontWeight: "900", cursor: "pointer", boxShadow: "4px 4px 0 #1A1A2E" }}>Wrong - 0 pts</button>
          </div>
          <div style={{ fontSize: "12px", color: "#6B7280", marginTop: "10px", fontWeight: "600" }}>(Mine risk still applies regardless of answer. A wrong answer on a safe tile leaves the square open for next time.)</div>
        </div>
      )}

      <div style={{ position: "relative", marginBottom: "8px", display: selfPlay && phase === "speaking" && !boom && !isSoloOpponentTurn ? "none" : undefined }}>
        {/* Long words don't fit above a phone-sized column, so there the column gets a letter and this list explains it. */}
        {selfPlay && longCols && (
          <div className="mf-key" style={{ gap: 3, marginBottom: 6, fontSize: 14, fontWeight: 800, color: "#4C1D95" }}>
            {colLabels.map((label: string, i: number) => <div key={i}><span style={{ display: "inline-block", width: 22, height: 22, lineHeight: "22px", textAlign: "center", borderRadius: 6, background: "#6D28D9", color: "white", marginRight: 6 }}>{"ABCDE"[i]}</span>{label}</div>)}
          </div>
        )}
        <div ref={gridScrollRef} style={{ overflowX: "auto" }}>
        <table className={longCols ? "mf-long" : undefined} style={{ borderCollapse: "separate", borderSpacing: `${GAP}px`, margin: "0 auto", ...(selfPlay ? { tableLayout: "fixed", width: "100%", maxWidth: 620 } : {}) }}>
          <thead>
            <tr>
              <th style={{ width: selfPlay ? "31%" : "110px" }}></th>
              {colLabels.map((label: string, ci: number) => (
                <th key={ci} style={{ background: "linear-gradient(135deg,#4C1D95,#7C3AED)", color: "white", fontWeight: "800", fontSize: selfPlay ? "13px" : "11px", padding: selfPlay ? "8px 2px" : "8px 6px", borderRadius: "10px", textAlign: "center", lineHeight: 1.35, width: selfPlay ? undefined : "90px", maxWidth: "90px", wordBreak: "break-word", whiteSpace: "normal" }}>{selfPlay ? <><span className="mf-letter">{"ABCDE"[ci]}</span><span className="mf-label">{label}</span></> : label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rowLabels.map((rowLabel: string, ri: number) => (
              <tr key={ri}>
                <td style={{ background: "linear-gradient(135deg,#0E7490,#0891B2)", color: "white", fontWeight: "800", fontSize: selfPlay ? "12px" : "11px", padding: selfPlay ? "5px 6px" : "8px 10px", borderRadius: "10px", textAlign: "center", lineHeight: 1.35, wordBreak: "break-word", whiteSpace: "normal" }}>{rowLabel}</td>
                {colLabels.map((_: string, ci: number) => {
                  const idx = ri * COLS + ci;
                  const isRev = revealed.has(idx);
                  const isMine = isRev && mines.has(idx);
                  const isSel = selectedTile === idx;
                  const disabled = isRev || phase !== "pick" || t.id === cpuTeam?.id;
                  let bg;
                  let label: React.ReactNode;
                  let cursor;

                  if (isRev) {
                    bg = isMine ? "linear-gradient(135deg,#EF4444,#B91C1C)" : "linear-gradient(135deg,#22C55E,#15803D)";
                    label = isMine ? "X" : "OK";
                    cursor = "default";
                  } else if (isSel) {
                    bg = "linear-gradient(135deg,#FCD34D,#F59E0B)";
                    label = <MascotSprite mascot={t.mascot} fallback="?" size={18} />;
                    cursor = "default";
                  } else {
                    bg = phase !== "pick" ? "linear-gradient(135deg,#818CF8,#6366F1)" : "linear-gradient(135deg,#6366F1,#4338CA)";
                    label = "?";
                    cursor = disabled ? "default" : "pointer";
                  }

                  return (
                    <td key={ci} style={{ padding: 0 }}>
                      <button onClick={() => pickTile(idx)} disabled={disabled} style={{ width: selfPlay ? "100%" : "90px", height: `${TILE_H}px`, border: "none", borderRadius: "12px", fontSize: isRev ? 18 : 13, fontWeight: "900", cursor, transition: "all 0.15s", transform: isSel ? "scale(1.1)" : (phase !== "pick" && !isRev) ? "scale(0.95)" : "scale(1)", background: bg, color: "white", boxShadow: isSel ? "0 0 18px #FCD34D90" : isRev ? (isMine ? "0 2px 8px #EF444460" : "0 2px 8px #22C55E60") : "0 2px 6px rgba(99,102,241,0.35)", opacity: (phase !== "pick" && !isRev && !isSel) ? 0.6 : 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
                        {label}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        </div>
        {canScrollRight && (
          <div style={{ position: "absolute", top: 0, right: 0, bottom: 0, width: "36px", background: "linear-gradient(90deg,transparent,white 70%)", display: "flex", alignItems: "center", justifyContent: "flex-end", pointerEvents: "none" }}>
            <Icon name="next" size={16} color="#7C3AED" />
          </div>
        )}
      </div>
      <div style={{ textAlign: "center", fontSize: "12px", color: "#9CA3AF", fontWeight: "600", marginTop: "6px" }}>
        {minesLeft} mine{minesLeft === 1 ? "" : "s"} still hidden{!selfPlay && " - click a square, say the sentence, then the teacher judges"}
      </div>
      <style>{`@keyframes boomPulse { 0% { transform: scale(0.92); opacity: 0.6; } 60% { transform: scale(1.04); } 100% { transform: scale(1); opacity: 1; } }`}</style>
    </div>
  );
}
