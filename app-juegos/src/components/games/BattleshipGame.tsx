import { useState, useRef, useCallback, useEffect, useMemo } from "react";
import { TeamIcon, MascotSprite } from "../shared/TeamIcon";
import { Icon } from "../shared/Icon";
import type { GameProps, QuestionData } from "../../types";
import { teamsGridCols, GAME_MODES, GAME_ICONS } from "../../data/constants";
import { useTurnTimer } from "../../hooks/useTurnTimer";
import { TurnTimerBar } from "../shared/TurnTimerBar";
import { QuestionCard } from "../shared/QuestionCard";
import { denseRank } from "../../utils/ranking";
import { RankBadge } from "../shared/RankBadge";
import { playSound } from "../../lib/sounds";
import { setMusicGame, stopMusic } from "../../lib/music";
import { makeSoloCpuTeam, scoreSoloCpu, makeTeacherTeam } from "../../lib/soloOpponent";
import { GameTitle, GameSteps, CpuOrTeacher } from "../shared/GameStart";
import { darkStart } from "../shared/startColors";
import { SelfAnswer } from "../solo/SelfAnswer";
import { useSelfFinish } from "../../hooks/useSelfFinish";
import { HowToPlayBar } from "../shared/HowToPlayModal";

const GM = GAME_MODES.find(g => g.id === "battleship")!;

// How long the CPU "thinks" before picking a target square, and before firing once a square is
// picked — standing in for the fact it can't actually answer a real question.
const CPU_THINK_MS = 900;
const CPU_FIRE_MS = 900;
// The CPU's chance of answering its own grammar question correctly, not the chance of hitting a
// ship — a wrong answer always goes wide regardless of what's actually at that coordinate, so a
// low value here reads as the CPU "missing ships it should've hit." Kept high so that rarely happens.
const CPU_HIT_CHANCE = 0.9;
// Playing alone: how often the computer already knows where a ship is, by level.
const SELF_CPU_AIM = { easy: 0, medium: 0.12, hard: 0.3 };

type ColDef = { letter: string; label: string };

// Battleship's whole identity is error-hunting — every square on every board is a
// "correct grammar mistakes" question. No other task type appears here; that variety
// belongs to other games now (Word Whack = choose the correct answer, King of the Hill =
// fill in the blank). Column letters just name board coordinates, they're not categories.
// Every column shares the same "pencil" icon at render time (see below) since the task is
// always the same, so ColDef doesn't carry its own icon field.
const BATTLESHIP_COLS: ColDef[] = ["A", "B", "C", "D", "E"].map(letter => (
  { letter, label: "Fix the mistake" }
));
// Boards get smaller as teams are added, because every extra team adds a whole board to clear.
// With 5 teams on 4x4 boards a game could take about an hour in class, so big games play on 3x3.
type BoardSize = 3 | 4 | 5;
const SHIPS_BY_SIZE: Record<BoardSize, number> = { 5: 7, 4: 5, 3: 4 };
const SMALL_BOARD_FROM_TEAMS = 5;
const boardSizeFor = (teamCount: number): BoardSize => (teamCount === 2 ? 5 : teamCount >= SMALL_BOARD_FROM_TEAMS ? 3 : 4);

function generateShipsNxN(cols: ColDef[]) {
  const all: string[] = [];
  [1, 2, 3, 4, 5].slice(0, cols.length).forEach(r => cols.forEach(c => all.push(c.letter + r)));
  const count = SHIPS_BY_SIZE[cols.length as BoardSize];
  return new Set(all.sort(() => Math.random() - 0.5).slice(0, count));
}

// Builds one independent question grid PER TEAM (rather than one grid shared by every
// board), pulling round-robin through a single shuffled "correct grammar mistakes" pool so
// the same coordinate on different teams' boards doesn't show the identical question, and
// each team's own board never repeats a question it's already used as long as the pool has
// enough supply. Every column shares this one pool now (Battleship is 100% mistake-
// correction) — when a board's demand exceeds the pool size, it wraps and repeats a mistake
// question rather than ever pulling in a different task type, so a column never silently
// shows the wrong kind of question just because the pool ran low.
function buildCoordMap(questions: QuestionData[], cols: ColDef[], teamIds: (string | number)[]) {
  const cgm = questions.filter(q => q.type === "correct grammar mistakes");
  const pool = (cgm.length ? cgm : questions).slice().sort(() => Math.random() - 0.5);

  const rows = cols.length;
  const qText = (q: any) => q.question || q.task || String(q);
  let cursor = 0;

  const perTeamMaps: Record<string | number, Record<string, QuestionData>> = {};
  teamIds.forEach(teamId => {
    const map: Record<string, QuestionData> = {};
    const usedOnThisBoard = new Set<string>();
    cols.forEach(col => {
      for (let r = 1; r <= rows; r++) {
        const coord = col.letter + r;
        let chosen: QuestionData | null = null;
        for (let attempt = 0; attempt < pool.length; attempt++) {
          const idx = cursor % pool.length;
          cursor++;
          const candidate = pool[idx];
          if (!usedOnThisBoard.has(qText(candidate))) { chosen = candidate; break; }
        }
        if (!chosen) { chosen = pool[cursor % pool.length]; cursor++; }
        map[coord] = chosen;
        usedOnThisBoard.add(qText(chosen));
      }
    });
    perTeamMaps[teamId] = map;
  });

  return perTeamMaps;
}

const AMBIENT_BITS = Array.from({ length: 12 }, (_, i) => ({
  left: (i * 37) % 100,
  top: 35 + ((i * 23) % 60),
  size: 8 + (i % 4) * 3,
  dur: 4 + (i % 5),
  delay: (i % 6) * 0.5,
  iconName: i % 3 === 0 ? ("sparkle" as const) : ("bubble" as const),
}));

const STYLE_TAG = (
  <style>{`
    @keyframes bubbleDrift{0%{transform:translateY(0) scale(0.8);opacity:0}20%{opacity:0.5}100%{transform:translateY(-46px) scale(1.15);opacity:0}}
    @keyframes radarSweep{0%{transform:rotate(0deg)}100%{transform:rotate(360deg)}}
    @keyframes sonarPing{0%{opacity:0.9;stroke-width:3}100%{opacity:0;stroke-width:0.5}}
    @keyframes explodeBurst{0%{transform:scale(0.3);opacity:1}55%{transform:scale(1.5);opacity:0.9}100%{transform:scale(1.9);opacity:0}}
    @keyframes explodeShake{0%,100%{transform:translate(0,0) scale(1)}20%{transform:translate(-2px,1px) scale(1.05)}40%{transform:translate(2px,-1px) scale(1.05)}60%{transform:translate(-1px,2px) scale(1.02)}80%{transform:translate(1px,-1px) scale(1.02)}}
    @keyframes splashRipple{0%{transform:scale(0.4);opacity:0.8}100%{transform:scale(2);opacity:0}}
    @keyframes targetGlow{0%,100%{box-shadow:0 0 0 3px rgba(96,165,250,0.45)}50%{box-shadow:0 0 0 7px rgba(96,165,250,0.75)}}
    @keyframes missileDrop{0%{transform:translateY(-64px) rotate(-25deg) scale(0.7);opacity:0}55%{transform:translateY(6px) rotate(10deg) scale(1.05);opacity:1}75%{transform:translateY(-4px) rotate(-4deg) scale(1)}100%{transform:translateY(0) rotate(0deg) scale(1);opacity:1}}
    @keyframes missileTrail{0%{opacity:0.6;transform:translateY(0) scaleY(1)}100%{opacity:0;transform:translateY(-18px) scaleY(0.4)}}
    @keyframes bshipToastIn{0%{opacity:0;transform:translate(-50%,10px)}12%{opacity:1;transform:translate(-50%,0)}88%{opacity:1;transform:translate(-50%,0)}100%{opacity:0;transform:translate(-50%,-6px)}}
    @keyframes bshipBannerIn{0%{opacity:0;transform:translate(-50%,-16px) scale(0.9)}15%{opacity:1;transform:translate(-50%,0) scale(1.03)}25%{transform:translate(-50%,0) scale(1)}85%{opacity:1;transform:translate(-50%,0) scale(1)}100%{opacity:0;transform:translate(-50%,-10px) scale(0.96)}}
    .bship-btn:hover:not(:disabled){filter:brightness(1.1)}
    .bship-btn:active:not(:disabled){transform:translate(4px,4px) !important;box-shadow:0 0 0 #1A1A2E !important}
    .bship-cell:hover{filter:brightness(1.25)}
  `}</style>
);

function RadarBackdrop() {
  return (
    <div style={{ position: "absolute", top: "-70px", right: "-70px", width: "260px", height: "260px", opacity: 0.12, pointerEvents: "none" }}>
      <svg viewBox="0 0 200 200" style={{ width: "100%", height: "100%" }}>
        <circle cx="100" cy="100" r="90" fill="none" stroke="#60A5FA" strokeWidth="1" />
        <circle cx="100" cy="100" r="60" fill="none" stroke="#60A5FA" strokeWidth="1" />
        <circle cx="100" cy="100" r="30" fill="none" stroke="#60A5FA" strokeWidth="1" />
        <line x1="100" y1="10" x2="100" y2="190" stroke="#60A5FA" strokeWidth="1" />
        <line x1="10" y1="100" x2="190" y2="100" stroke="#60A5FA" strokeWidth="1" />
        <g style={{ transformOrigin: "100px 100px", animation: "radarSweep 4s linear infinite" }}>
          <path d="M100,100 L100,10 A90,90 0 0,1 154,29 Z" fill="#60A5FA" opacity="0.55" />
        </g>
      </svg>
    </div>
  );
}

function AmbientBackdrop() {
  return (
    <div style={{ position: "absolute", inset: 0, pointerEvents: "none", overflow: "hidden" }}>
      {AMBIENT_BITS.map((b, i) => (
        <div key={i} style={{ position: "absolute", left: `${b.left}%`, top: `${b.top}%`, color: "#60A5FA", opacity: 0.7, animation: `bubbleDrift ${b.dur}s ease-in-out infinite ${b.delay}s` }}><Icon name={b.iconName} size={b.size} /></div>
      ))}
    </div>
  );
}

type CellFx = { teamId: string | number; coord: string; kind: "hit" | "miss"; key: number };
type Toast = { text: React.ReactNode; kind: "hit" | "water" | "wrong"; key: number };
type EliminationBanner = { teamName: string; color: string; key: number };

// What "Save & Exit" snapshots and "Resume" restores. Fleet layout MUST be included — hits/misses
// are just coordinate lists, meaningless without the exact same ship placement they were recorded
// against, so a snapshot missing fleets is treated as unusable rather than partially restored.
type BattleshipSnapshot = {
  hits: Record<string | number, string[]>;
  misses: Record<string | number, string[]>;
  activeTeamIdx: number;
  eliminationOrder: (string | number)[];
  fleets: Record<string | number, string[]>;
  // Solo-only; defaults for saves made before this field existed.
  opponentType: "cpu" | "teacher";
  // Saves made before 3x3 boards existed have no size; they were always 5 (two teams) or 4.
  boardSize: BoardSize;
};

// `teamIds` is checked for fleet completeness (the full solo id set — student + BOTH synthetic
// opponents — not just whichever one was actually chosen, since fleets is always seeded for both;
// see allPossibleTeamIds at the call site). `activeTeamCount` bounds activeTeamIdx separately,
// since it must reflect how many participants are actually IN a turn (always 2 in solo — student
// + whichever one opponentType selects — never 3, unlike teamIds.length).
function validateBattleshipSnapshot(raw: unknown, teamIds: (string | number)[], activeTeamCount: number): BattleshipSnapshot | undefined {
  const s = raw as Partial<BattleshipSnapshot> | null | undefined;
  if (!s || typeof s.fleets !== "object" || s.fleets === null) return undefined;
  if (typeof s.activeTeamIdx !== "number" || s.activeTeamIdx < 0 || s.activeTeamIdx >= activeTeamCount) return undefined;
  if (!teamIds.every(id => Array.isArray(s.fleets![id]))) return undefined;
  return {
    fleets: s.fleets,
    hits: s.hits ?? {},
    misses: s.misses ?? {},
    activeTeamIdx: s.activeTeamIdx,
    eliminationOrder: s.eliminationOrder ?? [],
    opponentType: s.opponentType === "teacher" ? "teacher" : "cpu",
    boardSize: s.boardSize === 3 || s.boardSize === 4 || s.boardSize === 5 ? s.boardSize : activeTeamCount === 2 ? 5 : 4,
  };
}

const START_COLORS = darkStart("#93C5FD", "#DBEAFE");

export function BattleshipGame({ questions, teams: propTeams, onUpdateScore, onEnd, forceFinalRef, serializeStateRef, initialGameState, selfPlay }: GameProps) {
  const TURN_SECONDS = 25;
  const gameTitle = "Battleship";

  // Solo play makes the second fleet a real alternating-turn participant — either a CPU or a live
  // teacher — that fires back on its own turn, not a passive target. This reuses the existing
  // 2-team fast path (board size, skip target-picking) unchanged, since `teams` is now genuinely
  // length 2. Neither opponent type ever actually answers a question — only the student does —
  // so a teacher's own "answer" phase always auto-succeeds with no prompt, same as the CPU's
  // random-chance roll but guaranteed; the teacher still picks their own real target square,
  // exactly like the CPU's random pick, just via an actual click.
  const isSolo = propTeams.length === 1;
  const teamCount = isSolo ? 2 : propTeams.length;
  const [cpuTeam] = useState(() => (isSolo ? makeSoloCpuTeam(propTeams[0], !!selfPlay) : null));
  const cpuRef = useRef(cpuTeam);
  const teacherRef = useRef(isSolo ? makeTeacherTeam() : null);
  // Every per-team dictionary below (coordMap/fleets/hits/misses, and the snapshot validator) is
  // seeded against BOTH synthetic solo opponents up front, not just whichever one `opponentType`
  // currently selects — the initializers below only ever run once, at mount, before the
  // intro-screen picker can switch away from the default. Same bug (and fix) as Castle Defense's
  // rpg state: an id with no dictionary entry crashes the instant anything reads it.
  const allPossibleTeamIds = isSolo ? [propTeams[0].id, cpuRef.current!.id, teacherRef.current!.id] : propTeams.map(t => t.id);
  const resumed = useRef(validateBattleshipSnapshot(initialGameState, allPossibleTeamIds, teamCount)).current;
  const [opponentType, setOpponentType] = useState<"cpu" | "teacher">(() => resumed?.opponentType ?? "cpu");
  const [cpuScore, setCpuScore] = useState(0);
  const [teacherScore, setTeacherScore] = useState(0);
  // Memoized so `teams` is referentially stable across renders when nothing has actually
  // changed — effects/callbacks in this file depend on `teams` by reference, and a fresh array
  // literal every render would make them re-fire (and re-setState) forever.
  const teams = useMemo(
    () => (isSolo
      ? [propTeams[0], opponentType === "teacher" ? { ...teacherRef.current!, score: teacherScore } : { ...cpuRef.current!, score: cpuScore }]
      : propTeams),
    [isSolo, propTeams, opponentType, cpuScore, teacherScore]
  );
  const updateScore = (id: string | number, delta: number, opts?: { silent?: boolean }) => {
    if (isSolo && cpuRef.current && id === cpuRef.current.id) { setCpuScore(s => s + delta); if (!selfPlay) scoreSoloCpu(cpuRef.current, delta); }
    else if (isSolo && id === teacherRef.current?.id) { setTeacherScore(s => s + delta); }
    else { onUpdateScore(id, delta, opts); }
  };

  const boardSize = resumed?.boardSize ?? (selfPlay ? 4 : boardSizeFor(teamCount));
  const COLS = useMemo(() => BATTLESHIP_COLS.slice(0, boardSize), [boardSize]);
  const ROWS = COLS.map((_, i) => i + 1);

  const coordMap = useRef(buildCoordMap(questions, COLS, allPossibleTeamIds)).current;
  const fleets = useRef(resumed?.fleets ?? Object.fromEntries(allPossibleTeamIds.map(id => [id, [...generateShipsNxN(COLS)]]))).current;

  const [hits, setHits] = useState<Record<string | number, string[]>>(() => resumed?.hits ?? Object.fromEntries(allPossibleTeamIds.map(id => [id, []])));
  const [misses, setMisses] = useState<Record<string | number, string[]>>(() => resumed?.misses ?? Object.fromEntries(allPossibleTeamIds.map(id => [id, []])));

  const [activeTeamIdx, setActiveTeamIdx] = useState(() => resumed?.activeTeamIdx ?? 0);
  // A resumed battle skips the intro screen and drops straight into target/coordinate selection
  // for whichever team was up, same as a fresh turn handoff would.
  const [phase, setPhase] = useState<"intro" | "pick-target" | "pick-coord" | "answer" | "gameover">(() => {
    if (selfPlay) return "pick-coord";
    if (!resumed) return "intro";
    return teams.length === 2 ? "pick-coord" : "pick-target";
  });
  const [targetTeamId, setTargetTeamId] = useState<string | number | null>(() => {
    if (selfPlay) return cpuRef.current!.id;
    if (!resumed || teams.length !== 2) return null;
    const activeId = teams[resumed.activeTeamIdx].id;
    return teams.find(t => t.id !== activeId)?.id ?? null;
  });
  const [pendingCoord, setPendingCoord] = useState<string | null>(null);
  const [showAns, setShowAns] = useState(false);
  const [cellFx, setCellFx] = useState<CellFx | null>(null);
  const [missile, setMissile] = useState<{ teamId: string | number; coord: string } | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [elimBanner, setElimBanner] = useState<EliminationBanner | null>(null);
  const fxIdRef = useRef(0);
  const eliminationOrderRef = useRef<(string | number)[]>(resumed?.eliminationOrder ?? []);
  // Whether the gameover screen was reached by a genuine full elimination (one fleet left) or
  // by the top-bar End Game button cutting the battle short with several fleets still afloat —
  // the two cases need different framing, since "last fleet standing" only makes sense for the
  // first one.
  const [interrupted, setInterrupted] = useState(false);

  const activeTeam = teams[activeTeamIdx];
  const currentQ = (pendingCoord && targetTeamId !== null) ? coordMap[targetTeamId]?.[pendingCoord] : null;

  // Playing alone, the question takes the place of the boards while the student answers.
  const myTurn = activeTeam.id === propTeams[0].id;
  const selfAnswering = !!selfPlay && phase === "answer" && myTurn && !missile;
  useSelfFinish(selfPlay, phase === "gameover", () => {
    const left = (id: string | number) => fleets[id].length - (hits[id] || []).length;
    const won = left(propTeams[0].id) > 0;
    return won
      ? { won, headline: "You won the battle!", result: `You sank every ship. ${left(propTeams[0].id)} of yours ${left(propTeams[0].id) === 1 ? "is" : "are"} still afloat.` }
      : { won, headline: "Your ships are sunk!", result: `The computer had ${left(cpuRef.current!.id)} ${left(cpuRef.current!.id) === 1 ? "ship" : "ships"} left.` };
  });

  const spawnCellFx = (teamId: string | number, coord: string, kind: "hit" | "miss") => {
    const key = fxIdRef.current++;
    setCellFx({ teamId, coord, kind, key });
    setTimeout(() => setCellFx(prev => (prev?.key === key ? null : prev)), 700);
  };

  const showToast = (text: React.ReactNode, kind: Toast["kind"]) => {
    const key = fxIdRef.current++;
    setToast({ text, kind, key });
    setTimeout(() => setToast(prev => (prev?.key === key ? null : prev)), 2400);
  };

  const showElimination = (teamName: string, color: string) => {
    const key = fxIdRef.current++;
    setElimBanner({ teamName, color, key });
    setTimeout(() => setElimBanner(prev => (prev?.key === key ? null : prev)), 3200);
  };

  const isEliminated = useCallback((teamId: string | number, hitsOverride?: Record<string | number, string[]>) => {
    const h = hitsOverride || hits;
    return fleets[teamId].every((s: string) => (h[teamId] || []).includes(s));
  }, [hits, fleets]);

  useEffect(() => {
    if (phase === "gameover") { playSound("roundComplete"); stopMusic(); }
  }, [phase]);
  // Reuses Castle Defense's tension track (see GAME_OVERRIDES in lib/music.ts) — teacher feedback
  // that its medieval/adventure energy reads as a "Pirates of the Caribbean" vibe that fits the
  // target-picking moment here too.
  useEffect(() => {
    setMusicGame("battleship");
    return () => setMusicGame(null);
  }, []);

  useEffect(() => {
    if (!forceFinalRef) return;
    if (phase === "gameover") { forceFinalRef.current = null; return; }
    forceFinalRef.current = () => {
      // Always show Battleship's own end screen, same as every other game — "last fleet
      // standing" narrative if the battle actually finished, otherwise a ranked-by-ships-
      // remaining summary if the top-bar button cut it short with several fleets still afloat.
      const survivors = teams.filter(t => !isEliminated(t.id));
      setInterrupted(survivors.length !== 1);
      setPhase("gameover");
      return true;
    };
    return () => { if (forceFinalRef) forceFinalRef.current = null; };
  }, [forceFinalRef, phase, teams, isEliminated]);

  useEffect(() => {
    if (!serializeStateRef) return;
    serializeStateRef.current = (): BattleshipSnapshot => ({
      hits, misses, activeTeamIdx, eliminationOrder: eliminationOrderRef.current, fleets, opponentType, boardSize,
    });
    return () => { if (serializeStateRef) serializeStateRef.current = null; };
  }, [serializeStateRef, hits, misses, activeTeamIdx, fleets, opponentType, boardSize]);

  const advanceTurn = useCallback((hitsOverride?: Record<string | number, string[]>) => {
    setShowAns(false);
    setPendingCoord(null);
    let next = (activeTeamIdx + 1) % teams.length;
    let tries = 0;
    while (isEliminated(teams[next].id, hitsOverride) && tries < teams.length) {
      next = (next + 1) % teams.length;
      tries++;
    }
    setActiveTeamIdx(next);
    if (teams.length === 2) {
      // Only one possible opponent in a 1v1 — skip the pointless "choose a team" step.
      const opponent = teams.find(t => t.id !== teams[next].id)!;
      setTargetTeamId(opponent.id);
      setPhase("pick-coord");
    } else {
      setTargetTeamId(null);
      setPhase("pick-target");
    }
  }, [activeTeamIdx, teams, isEliminated]);

  // A team that lets the pick-target/pick-coord timer run out gets exactly one free retry per
  // game — same team, fresh full-length timer, no turn lost — before a second miss actually costs
  // them the turn. Always shown explicitly (see the timeoutNotice screen below) so a turn never
  // just vanishes with no warning.
  const retryUsedRef = useRef<Set<string | number>>(new Set());
  const [retryTick, setRetryTick] = useState(0);
  const [timeoutNotice, setTimeoutNotice] = useState<{ teamId: string | number; retried: boolean } | null>(null);

  const handleDecisionTimeout = useCallback(() => {
    const team = teams[activeTeamIdx];
    const alreadyUsed = retryUsedRef.current.has(team.id);
    if (!alreadyUsed) retryUsedRef.current.add(team.id);
    setTimeoutNotice({ teamId: team.id, retried: !alreadyUsed });
  }, [teams, activeTeamIdx]);

  const dismissTimeoutNotice = () => {
    const retried = timeoutNotice?.retried;
    setTimeoutNotice(null);
    if (retried) {
      setPendingCoord(null);
      if (teams.length !== 2) { setTargetTeamId(null); setPhase("pick-target"); }
      setRetryTick(t => t + 1);
    } else {
      advanceTurn();
    }
  };

  const { timeLeft, stop } = useTurnTimer(
    TURN_SECONDS,
    (phase === "pick-target" || phase === "pick-coord") && !timeoutNotice,
    handleDecisionTimeout,
    `${activeTeamIdx}-${retryTick}`
  );

  const pickTarget = (teamId: string | number) => {
    if (phase !== "pick-target" || isEliminated(teamId)) return;
    setTargetTeamId(teamId);
    setPhase("pick-coord");
  };

  const pickCoord = (coord: string) => {
    if (phase !== "pick-coord" || targetTeamId === null) return;
    if ((hits[targetTeamId] || []).includes(coord)) return;
    if ((misses[targetTeamId] || []).includes(coord)) return;
    stop();
    setPendingCoord(coord);
    setPhase("answer");
  };

  const resolve = (correct: boolean) => {
    if (targetTeamId === null || pendingCoord === null) return;
    const targetTeam = teams.find(t => t.id === targetTeamId)!;
    const isShip = fleets[targetTeamId].includes(pendingCoord);
    let newHits = hits;

    if (isShip) {
      // A real ship sits at this coordinate — the shot lands no matter what, because the board
      // is a fixed layout, not a coin flip the grammar answer controls. Correctness still
      // matters for points: full credit for a correct answer, half credit for a lucky hit on a
      // wrong one, so getting the grammar right is still worth something without pretending a
      // real ship wasn't there.
      newHits = { ...hits, [targetTeamId]: [...(hits[targetTeamId] || []), pendingCoord] };
      setHits(newHits);
      spawnCellFx(targetTeamId, pendingCoord, "hit");
      // The signature "found a ship" boom — a real hit lands either way (right or wrong answer),
      // so this fires regardless of correctness. Silences the Tier 1 correct/wrong chime here
      // specifically (teacher feedback: the two overlapped and read as cluttered) — the explosion
      // itself is the feedback for a hit; correct/wrong still plays normally on a miss below.
      playSound("battleship");
      updateScore(activeTeam.id, correct ? 60 : 30, { silent: true });
      showToast(
        <><Icon name="explosion" size={16} /> {correct
          ? `${activeTeam.name} HIT ${targetTeam.name}'s ship at ${pendingCoord}!`
          : `${activeTeam.name} HIT ${targetTeam.name}'s ship at ${pendingCoord} — wrong answer, half credit!`}</>,
        "hit"
      );

      const wasEliminated = isEliminated(targetTeamId);
      const justEliminated = !wasEliminated && isEliminated(targetTeamId, newHits);
      if (justEliminated) {
        eliminationOrderRef.current.push(targetTeamId);
        showElimination(targetTeam.name, targetTeam.color.bg);
        const remaining = teams.filter(t => !isEliminated(t.id, newHits));
        if (remaining.length <= 1) {
          // Let the elimination banner actually be seen on the board before cutting to the
          // game-over summary screen — otherwise the banner and the summary would both try to
          // render in the same instant and only the summary (a separate early-return) would show.
          setTimeout(() => setPhase("gameover"), 1700);
          return;
        }
      }
    } else if (correct) {
      setMisses(m => ({ ...m, [targetTeamId]: [...(m[targetTeamId] || []), pendingCoord] }));
      spawnCellFx(targetTeamId, pendingCoord, "miss");
      updateScore(activeTeam.id, 15);
      showToast(<><Icon name="wave" size={16} /> {activeTeam.name} fired at {pendingCoord} — splash, no ship there!</>, "water");
    } else {
      setMisses(m => ({ ...m, [targetTeamId]: [...(m[targetTeamId] || []), pendingCoord] }));
      spawnCellFx(targetTeamId, pendingCoord, "miss");
      showToast(<><Icon name="close" size={14} /> {activeTeam.name} got the question wrong — shot goes wide!</>, "wrong");
    }
    advanceTurn(newHits);
  };

  const launchMissile = (correct: boolean) => {
    if (targetTeamId === null || pendingCoord === null) return;
    setMissile({ teamId: targetTeamId, coord: pendingCoord });
    setTimeout(() => { resolve(correct); setMissile(null); }, 550);
  };

  // CPU's own turn: it can't actually answer a question, so it picks a random un-fired square
  // on the student's board after a short "thinking" delay, reusing the exact same pickCoord path
  // a human's click would take.
  useEffect(() => {
    if (!isSolo || phase !== "pick-coord" || activeTeam.id !== cpuRef.current?.id || targetTeamId === null) return;
    const already = new Set([...(hits[targetTeamId] || []), ...(misses[targetTeamId] || [])]);
    const available = COLS.flatMap(c => ROWS.map(r => c.letter + r)).filter(coord => !already.has(coord));
    if (available.length === 0) return;
    const timer = setTimeout(() => {
      const ships = selfPlay && Math.random() < SELF_CPU_AIM[selfPlay.level] ? available.filter(c => fleets[targetTeamId].includes(c)) : [];
      const from = ships.length > 0 ? ships : available;
      pickCoord(from[Math.floor(Math.random() * from.length)]);
    }, CPU_THINK_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSolo, phase, activeTeam.id, targetTeamId, hits, misses]);

  // Once the CPU has "picked" a square, fire at a tunable random hit chance instead of showing
  // it a real question — drives the exact same resolve()/launchMissile() path a human's
  // Correct/Wrong click would.
  useEffect(() => {
    if (!isSolo || phase !== "answer" || activeTeam.id !== cpuRef.current?.id) return;
    const timer = setTimeout(() => {
      launchMissile(Math.random() < CPU_HIT_CHANCE);
    }, CPU_FIRE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSolo, phase, activeTeam.id]);

  // A teacher picks their own target square for real (the click handler is already ungated by
  // team identity), but never answers a real question — only the student ever does. There's no
  // real opponent to lose to, so it always hits.
  useEffect(() => {
    if (!isSolo || phase !== "answer" || activeTeam.id !== teacherRef.current?.id) return;
    const timer = setTimeout(() => {
      launchMissile(true);
    }, CPU_FIRE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSolo, phase, activeTeam.id]);

  const isSpeakingTask = currentQ?.type === "speaking task";
  const colColor = (letter: string) => {
    const idx = COLS.findIndex(c => c.letter === letter);
    const palette = ["#7C3AED", "#0891B2", "#059669", "#D97706", "#DC2626"];
    return palette[idx] ?? "#6366F1";
  };

  const arenaStyle: React.CSSProperties = {
    margin: "-20px", padding: "20px", borderRadius: "20px", position: "relative", overflow: "hidden",
    background: "radial-gradient(ellipse at 50% -10%,#1E40AF 0%,#0C1B3A 45%,#020617 100%)",
  };

  // How to Play video: shared/HowToPlayModal.tsx — if this intro's rules change, the video (Desktop\classcade-videos) needs a re-make.
  if (phase === "intro") return (
    <div style={{ ...arenaStyle, textAlign: "center" }}>
      <AmbientBackdrop />
      <RadarBackdrop />
      {STYLE_TAG}
      <div style={{ position: "relative", zIndex: 1 }}>
        <GameTitle icon="anchor" name={gameTitle} colors={START_COLORS} />
        <GameSteps
          colors={START_COLORS}
          note={<>Last fleet floating wins.</>}
          steps={[
            { title: "Aim", body: "Pick a square on another team's sea." },
            { title: "Answer", body: "Answer the question. A correct answer scores double when you hit a ship." },
            { title: "Sink", body: "Hit every ship a team has and they're out." },
          ]}
        />
        <HowToPlayBar gameId={GM.id} gameName={GM.name} gameIcon={GAME_ICONS[GM.id]} accentColor={GM.color} />
        <div style={{ display: "flex", gap: "10px", justifyContent: "center", flexWrap: "wrap", marginBottom: "24px" }}>
          {teams.map(t => (<div key={t.id} style={{ background: t.color.dark, border: "2px solid #1A1A2E", boxShadow: "3px 3px 0 #1A1A2E", borderRadius: "14px", padding: "10px 18px", fontWeight: "800", fontSize: "14px", color: "white", display: "flex", alignItems: "center", gap: "6px" }}><TeamIcon team={t} color="white" /> {t.name}</div>))}
        </div>
        {isSolo && (
          <CpuOrTeacher value={opponentType} onChange={setOpponentType} colors={START_COLORS} />
        )}
        <button onClick={() => {
          if (teams.length === 2) {
            // Only one possible opponent in a 1v1 — skip the pointless "choose a team" step.
            const opponent = teams.find(t => t.id !== activeTeam.id)!;
            setTargetTeamId(opponent.id);
            setPhase("pick-coord");
          } else {
            setPhase("pick-target");
          }
        }} className="bship-btn" style={{ display: "inline-flex", alignItems: "center", gap: "8px", background: "#2563EB", color: "white", border: "3px solid #1A1A2E", borderRadius: "16px", padding: "16px 48px", fontSize: "19px", fontWeight: "900", cursor: "pointer", boxShadow: "6px 6px 0 #1A1A2E" }}>
          <Icon name="anchor" size={20} /> Battle Stations!
        </button>
      </div>
    </div>
  );

  if (phase === "gameover") {
    if (interrupted) {
      // The battle was cut short with several fleets still afloat (the top-bar End Game button,
      // usually because the class ran out of time) — there's no fair "last fleet standing" to
      // declare, so rank everyone by how much of their fleet survived instead.
      const shipsRemaining = (t: typeof teams[number]) => fleets[t.id].length - (hits[t.id] || []).length;
      const ranking = denseRank(teams, shipsRemaining).sort((a, b) => b.value - a.value);
      return (
        <div style={{ ...arenaStyle, textAlign: "center" }}>
          <AmbientBackdrop />
          {STYLE_TAG}
          <div style={{ position: "relative", zIndex: 1 }}>
            <div style={{ marginBottom: "6px" }}><Icon name="anchor" size={48} color="#93C5FD" /></div>
            <div style={{ fontWeight: "900", fontSize: "24px", color: "#93C5FD", marginBottom: "4px", textShadow: "0 0 24px rgba(96,165,250,0.6)" }}>
              Battle cut short — final standings
            </div>
            <div style={{ color: "#94A3B8", fontSize: "14px", marginBottom: "20px" }}>Ranked by how much of each fleet is still afloat.</div>
            <div style={{ display: "flex", flexDirection: "column", gap: "8px", maxWidth: "420px", margin: "0 auto 24px" }}>
              {ranking.map(({ item: t, rank, value }) => (
                <div key={t.id} style={{
                  display: "flex", alignItems: "center", gap: "12px",
                  background: rank === 0 ? t.color.dark : "#1F2937",
                  border: "2px solid #1A1A2E", boxShadow: rank === 0 ? "4px 4px 0 #1A1A2E" : "3px 3px 0 #1A1A2E",
                  borderRadius: "14px", padding: rank === 0 ? "12px 16px" : "10px 16px",
                  opacity: rank === 0 ? 1 : 0.85,
                }}>
                  <span><RankBadge rank={rank} size={rank === 0 ? 24 : 20} /></span>
                  <span style={{ flex: 1, textAlign: "left", fontWeight: rank === 0 ? "900" : "800", color: rank === 0 ? "white" : "#D1D5DB", fontSize: rank === 0 ? "16px" : "15px" }}><TeamIcon team={t} /> {t.name}</span>
                  <span style={{ fontWeight: "800", color: rank === 0 ? "#93C5FD" : "#6B7280", fontSize: "13px" }}>{value}/{fleets[t.id].length} ships left</span>
                </div>
              ))}
            </div>
            <button onClick={onEnd} className="bship-btn" style={{ display: "inline-flex", alignItems: "center", gap: "8px", background: "#2563EB", color: "white", border: "3px solid #1A1A2E", borderRadius: "14px", padding: "14px 32px", fontSize: "17px", fontWeight: "900", cursor: "pointer", boxShadow: "5px 5px 0 #1A1A2E" }}><Icon name="checkeredFlag" size={18} /> End Game</button>
          </div>
        </div>
      );
    }
    // The winner is whichever team was never eliminated — not whoever currently has the most
    // accumulated score, which may belong to a team that dominated an earlier game entirely.
    const winnerTeam = teams.find(t => !eliminationOrderRef.current.includes(t.id))!;
    const rankedLosers = [...eliminationOrderRef.current].reverse().map(id => teams.find(t => t.id === id)!);
    return (
      <div style={{ ...arenaStyle, textAlign: "center" }}>
        <AmbientBackdrop />
        {STYLE_TAG}
        <div style={{ position: "relative", zIndex: 1 }}>
          <div style={{ marginBottom: "6px" }}><Icon name="trophy" size={48} color="#FCD34D" /></div>
          <div style={{ fontWeight: "900", fontSize: "24px", color: "#93C5FD", marginBottom: "4px", textShadow: "0 0 24px rgba(96,165,250,0.6)" }}>
            <TeamIcon team={winnerTeam} /> {winnerTeam.name}'s fleet wins the battle!
          </div>
          <div style={{ color: "#94A3B8", fontSize: "14px", marginBottom: "20px" }}>Last fleet still afloat — every other team was sunk.</div>
          <div style={{ display: "flex", flexDirection: "column", gap: "8px", maxWidth: "420px", margin: "0 auto 24px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "12px", background: winnerTeam.color.dark, border: "2px solid #1A1A2E", boxShadow: "4px 4px 0 #1A1A2E", borderRadius: "14px", padding: "12px 16px" }}>
              <span><Icon name="medal" size={24} color="#FCD34D" /></span>
              <span style={{ flex: 1, textAlign: "left", fontWeight: "900", color: "white", fontSize: "16px" }}><TeamIcon team={winnerTeam} /> {winnerTeam.name}</span>
              <span style={{ fontWeight: "800", color: "#93C5FD", fontSize: "13px" }}>SURVIVED</span>
            </div>
            {rankedLosers.map((t) => (
              <div key={t.id} style={{ display: "flex", alignItems: "center", gap: "12px", background: "#1F2937", border: "2px solid #1A1A2E", boxShadow: "3px 3px 0 #1A1A2E", borderRadius: "14px", padding: "10px 16px", opacity: 0.85 }}>
                <span><Icon name="skull" size={20} color="#9CA3AF" /></span>
                <span style={{ flex: 1, textAlign: "left", fontWeight: "800", color: "#D1D5DB", fontSize: "15px" }}><TeamIcon team={t} /> {t.name}</span>
                <span style={{ fontWeight: "700", color: "#6B7280", fontSize: "12px" }}>SUNK</span>
              </div>
            ))}
          </div>
          <button onClick={onEnd} className="bship-btn" style={{ display: "inline-flex", alignItems: "center", gap: "8px", background: "#2563EB", color: "white", border: "3px solid #1A1A2E", borderRadius: "14px", padding: "14px 32px", fontSize: "17px", fontWeight: "900", cursor: "pointer", boxShadow: "5px 5px 0 #1A1A2E" }}><Icon name="checkeredFlag" size={18} /> End Game</button>
        </div>
      </div>
    );
  }

  if (timeoutNotice) {
    const noticeTeam = teams.find(t => t.id === timeoutNotice.teamId)!;
    return (
      <div style={{ ...arenaStyle, textAlign: "center" }}>
        <AmbientBackdrop />
        <RadarBackdrop />
        {STYLE_TAG}
        <div style={{ position: "relative", zIndex: 1 }}>
          <div style={{ background: "#0C1B3A", border: "4px solid #1A1A2E", boxShadow: "6px 6px 0 #1A1A2E", borderRadius: "20px", padding: "28px 24px", marginBottom: "20px", color: "white", maxWidth: "480px", margin: "0 auto 20px" }}>
            <div style={{ marginBottom: "10px" }}><Icon name="clock" size={36} /></div>
            <div style={{ fontWeight: "900", fontSize: "19px", marginBottom: "10px", color: "#93C5FD" }}><TeamIcon team={noticeTeam} /> {noticeTeam.name} ran out of time!</div>
            <div style={{ fontSize: "15px", lineHeight: 1.6, opacity: 0.95 }}>
              {timeoutNotice.retried ? "That's your one free retry for this game — watch the clock this time!" : "You've already used your free retry this game — the turn moves on."}
            </div>
          </div>
          <button onClick={dismissTimeoutNotice} className="bship-btn" style={{ display: "inline-flex", alignItems: "center", gap: "8px", background: "#2563EB", color: "white", border: "3px solid #1A1A2E", borderRadius: "16px", padding: "16px 48px", fontSize: "19px", fontWeight: "900", cursor: "pointer", boxShadow: "6px 6px 0 #1A1A2E" }}>
            {timeoutNotice.retried ? <><Icon name="refresh" size={18} /> Try Again!</> : <><Icon name="next" size={18} /> {selfPlay ? "Go on" : "Next Team"}</>}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={arenaStyle}>
      <AmbientBackdrop />
      <RadarBackdrop />
      {STYLE_TAG}
      {elimBanner && (
        <div key={elimBanner.key} style={{
          position: "absolute", top: "14px", left: "50%", zIndex: 20, whiteSpace: "nowrap",
          background: elimBanner.color, border: "3px solid #1A1A2E",
          borderRadius: "14px", padding: "12px 24px", boxShadow: "4px 4px 0 #1A1A2E",
          animation: "bshipBannerIn 3.2s ease-in-out forwards",
        }}>
          <span style={{ color: "white", fontWeight: "900", fontSize: "16px", textShadow: "0 1px 3px rgba(0,0,0,0.5)", display: "inline-flex", alignItems: "center", gap: "6px" }}>
            <Icon name="skull" size={18} /> {elimBanner.teamName}'s fleet is SUNK{selfPlay ? "!" : " — eliminated!"}
          </span>
        </div>
      )}
      {toast && (
        <div key={toast.key} style={{
          position: "absolute", bottom: "10px", left: "50%", zIndex: 20, whiteSpace: "nowrap",
          background: "#0C1B3A", border: `2px solid ${toast.kind === "hit" ? "#EF4444" : toast.kind === "water" ? "#60A5FA" : "#94A3B8"}`,
          borderRadius: "10px", padding: "8px 18px", boxShadow: "0 6px 20px rgba(0,0,0,0.5)",
          animation: "bshipToastIn 2.4s ease-in-out forwards",
        }}>
          <span style={{ color: "white", fontWeight: "800", fontSize: "13px", display: "inline-flex", alignItems: "center", gap: "6px" }}>{toast.text}</span>
        </div>
      )}
      <div style={{ position: "relative", zIndex: 1 }}>
        <div style={{ display: "flex", justifyContent: "center", marginBottom: "12px" }}>
          <div style={{ background: "rgba(255,255,255,0.06)", border: "1.5px solid #EF444488", boxShadow: "0 0 10px #EF444433", color: "white", borderRadius: "10px", padding: "6px 16px", fontSize: "12px", fontWeight: "800", display: "flex", alignItems: "center", gap: "6px" }}>
            <Icon name="pencil" size={14} />
            <span style={{ opacity: 0.9 }}>Every square hides a mistake to correct</span>
          </div>
        </div>

        <div style={{ background: activeTeam.color.bg, border: "3px solid #1A1A2E", borderRadius: "14px", padding: "10px 16px", marginBottom: "14px", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px", boxShadow: "4px 4px 0 #1A1A2E" }}>
          <span style={{ color: "white", fontWeight: "900", fontSize: "17px", textShadow: "0 1px 3px rgba(0,0,0,0.4)", display: "inline-flex", alignItems: "center", gap: "6px" }}>
            <Icon name="anchor" size={16} /> <TeamIcon team={activeTeam} color="white" /> {activeTeam.name} —{" "}
            {phase === "pick-target" && "Choose a team to attack!"}
            {phase === "pick-coord" && `Targeting ${teams.find(t => t.id === targetTeamId)?.name} — pick a square!`}
            {phase === "answer" && `Firing at ${teams.find(t => t.id === targetTeamId)?.name} — ${pendingCoord}!`}
          </span>
          {(phase === "pick-target" || phase === "pick-coord") && <TurnTimerBar timeLeft={timeLeft} totalSeconds={TURN_SECONDS} />}
        </div>

        {phase === "pick-target" && (
          <div style={{ display: "flex", gap: "8px", justifyContent: "center", flexWrap: "wrap", marginBottom: "14px" }}>
            {teams.filter(t => t.id !== activeTeam.id).map(t => (
              <button key={t.id} onClick={() => pickTarget(t.id)} disabled={isEliminated(t.id)} className="bship-btn" style={{
                background: isEliminated(t.id) ? "#1F2937" : `linear-gradient(160deg,${t.color.bg},${t.color.dark})`,
                color: isEliminated(t.id) ? "#6B7280" : "white",
                border: "none", borderRadius: "12px", padding: "10px 20px", transition: "transform 0.15s ease",
                fontWeight: "800", fontSize: "15px", cursor: isEliminated(t.id) ? "not-allowed" : "pointer",
                boxShadow: isEliminated(t.id) ? "none" : `0 0 14px ${t.color.bg}66`,
                display: "inline-flex", alignItems: "center", gap: "6px",
              }}>
                <Icon name={isEliminated(t.id) ? "skull" : "target"} size={15} /> {t.name}
              </button>
            ))}
          </div>
        )}

        {/* Each board's grid has fixed-px cells (see below) that can't shrink to fit a squeezed
            column — at 2+ boards per row that silently clips the last column on a phone instead
            of wrapping, so boards stack to full-width one-per-row below ~480px instead. */}
        <style>{`
          @media (max-width: 480px) {
            .cc-bship-boards { grid-template-columns: 1fr !important; }
            .cc-bship-boards > * { grid-column: auto !important; }
          }
        `}</style>
        <div className="cc-bship-boards" style={{ display: selfAnswering ? "none" : "grid", gridTemplateColumns: teams.length === 5 ? "repeat(6, 1fr)" : teamsGridCols(teams.length), gap: "12px", marginBottom: "14px" }}>
          {teams.map((team, boardIdx) => {
            const teamHits = hits[team.id] || [];
            const teamMisses = misses[team.id] || [];
            const eliminated = isEliminated(team.id);
            const isTarget = targetTeamId === team.id;
            const isActive = team.id === activeTeam.id;
            const shipsLeft = fleets[team.id].filter(s => !teamHits.includes(s)).length;
            const totalShips = fleets[team.id].length;

            return (
              <div key={team.id} style={{
                gridColumn: teams.length !== 5 ? undefined : boardIdx === 3 ? "2 / span 2" : "span 2", position: "relative", overflow: "hidden",
                background: eliminated ? "linear-gradient(160deg,#1F2937,#0B0F17)" : `linear-gradient(160deg,${team.color.dark}44,#050B1A)`,
                border: `2px solid ${isTarget ? "#60A5FA" : eliminated ? "#4B5563" : team.color.bg}`,
                borderRadius: "18px", padding: "14px", opacity: eliminated ? 0.65 : 1,
                boxShadow: isTarget ? "0 0 0 3px rgba(96,165,250,0.45)" : `0 0 10px ${team.color.bg}33`,
                animation: isTarget ? "targetGlow 1.4s ease-in-out infinite" : "none",
                transition: "all 0.25s"
              }}>
                <div style={{ background: eliminated ? "#4B5563" : isActive ? team.color.bg : isTarget ? "#2563EB" : `${team.color.bg}CC`, borderRadius: "10px", padding: "8px 12px", marginBottom: "10px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontWeight: "900", fontSize: "13px", color: "white", textShadow: "0 1px 2px rgba(0,0,0,0.4)", display: "inline-flex", alignItems: "center", gap: "5px" }}>
                    {eliminated ? <><Icon name="skull" size={13} /> SUNK</> : isActive ? <><Icon name="ship" size={13} /> {team.name}</> : isTarget ? <><Icon name="target" size={13} /> {team.name}</> : <><Icon name="shield" size={13} /> {team.name}</>}
                  </span>
                  <span style={{ fontSize: "12px", color: "rgba(255,255,255,0.9)", display: "flex", gap: "2px", alignItems: "center" }}>
                    {Array.from({ length: totalShips }).map((_, i) => (
                      <span key={i} style={{
                        display: "inline-block",
                        transition: "transform 0.4s ease, opacity 0.4s ease",
                        transform: i < shipsLeft ? "rotate(0deg)" : "rotate(35deg)",
                        opacity: i < shipsLeft ? 1 : 0.3,
                      }}><Icon name="ship" size={12} /></span>
                    ))}
                  </span>
                </div>
                <div style={{ display: "flex", justifyContent: "center" }}>
                  <div>
                    <div style={{ display: "flex", marginLeft: "22px", marginBottom: "3px", gap: "2px" }}>
                      {COLS.map(col => (
                        <div key={col.letter} style={{ width: "34px", textAlign: "center", fontWeight: "900", fontSize: "11px", color: "white", background: colColor(col.letter), borderRadius: "4px", padding: "2px 0" }}>{col.letter}</div>
                      ))}
                    </div>
                    {ROWS.map(r => (
                      <div key={r} style={{ display: "flex", alignItems: "center", gap: "2px", marginBottom: "2px" }}>
                        <div style={{ width: "18px", textAlign: "center", fontWeight: "800", fontSize: "11px", color: "#93C5FD", flexShrink: 0 }}>{r}</div>
                        {COLS.map(col => {
                          const coord = col.letter + r;
                          const isHit = teamHits.includes(coord);
                          const isMiss = teamMisses.includes(coord);
                          const isPending = pendingCoord === coord && isTarget;
                          const isMissileHere = missile !== null && missile.teamId === team.id && missile.coord === coord;
                          const canFire = phase === "pick-coord" && activeTeam.id !== cpuTeam?.id && isTarget && !isHit && !isMiss && !eliminated && !isActive;
                          const fx = cellFx && cellFx.teamId === team.id && cellFx.coord === coord ? cellFx : null;
                          return (
                            <button key={coord} onClick={() => canFire && pickCoord(coord)} className="bship-cell" style={{
                              position: "relative", width: "34px", height: "34px", border: "none", borderRadius: "6px", fontSize: "14px", cursor: canFire ? "pointer" : "default", transition: "all 0.15s",
                              transform: isPending ? "scale(1.18)" : canFire ? "scale(1.02)" : "scale(1)",
                              background: isHit ? "linear-gradient(135deg,#EF4444,#7F1D1D)" : isMiss ? "linear-gradient(135deg,#334155,#1E293B)" : isPending ? "linear-gradient(135deg,#FCD34D,#F59E0B)" : canFire ? `linear-gradient(135deg,${colColor(col.letter)}55,${colColor(col.letter)}22)` : "linear-gradient(135deg,#1E3A5F,#0F2440)",
                              boxShadow: isPending ? "0 0 12px #FCD34D" : isHit ? "0 2px 8px #EF444470" : "none", outline: canFire ? `2px solid ${colColor(col.letter)}99` : "none",
                              animation: fx?.kind === "hit" ? "explodeShake 0.45s ease-in-out" : "none",
                              overflow: "visible",
                            }}>
                              {isHit ? <Icon name="explosion" size={20} color="#FDE68A" /> : isMiss ? "·" : (isPending && !isMissileHere) ? <Icon name="target" size={16} /> : <Icon name="wave" size={16} color="#93C5FD" />}
                              {isMissileHere && (
                                <span style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", pointerEvents: "none" }}>
                                  <span style={{ position: "absolute", top: "-6px", animation: "missileTrail 0.4s ease-out infinite" }}><Icon name="sparkle" size={9} /></span>
                                  <span style={{ fontSize: "18px", display: "inline-block", animation: "missileDrop 0.55s cubic-bezier(.3,.6,.4,1)" }}>
                                    <MascotSprite mascot={activeTeam.mascot} fallback="🚀" size={20} />
                                  </span>
                                </span>
                              )}
                              {fx?.kind === "hit" && (
                                <span style={{ position: "absolute", inset: "-8px", pointerEvents: "none" }}>
                                  <span style={{ position: "absolute", inset: 0, borderRadius: "50%", background: "radial-gradient(circle,#FCA5A5AA,transparent 70%)", animation: "explodeBurst 0.6s ease-out forwards" }} />
                                </span>
                              )}
                              {fx?.kind === "miss" && (
                                <span style={{ position: "absolute", inset: "-6px", borderRadius: "50%", border: "2px solid #94A3B8", pointerEvents: "none", animation: "splashRipple 0.6s ease-out forwards" }} />
                              )}
                              {isPending && !isMissileHere && (
                                <svg style={{ position: "absolute", inset: "-10px", pointerEvents: "none" }} viewBox="0 0 54 54">
                                  <circle cx="27" cy="27" r="22" fill="none" stroke="#FCD34D" strokeWidth="2" style={{ animation: "sonarPing 1.1s ease-out infinite" }} />
                                </svg>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {phase === "answer" && currentQ && pendingCoord && (!selfPlay || myTurn) && (
          <div style={{ marginTop: "4px" }}>
            <div style={{ textAlign: "center", marginBottom: "10px", display: "flex", alignItems: "center", justifyContent: "center", gap: "8px", flexWrap: "wrap" }}>
              <div style={{ background: colColor(pendingCoord[0]), color: "white", borderRadius: "10px", padding: "5px 14px", fontWeight: "900", fontSize: "14px", display: "inline-flex", alignItems: "center", gap: "6px" }}>
                {pendingCoord} — <Icon name="pencil" size={13} /> {COLS.find(c => c.letter === pendingCoord[0])?.label}
              </div>
              <span style={{ fontWeight: "700", color: "#DBEAFE", fontSize: "14px" }}>
                Answer correctly to fire at <strong>{teams.find(t => t.id === targetTeamId)?.name}</strong>!
              </span>
            </div>

            {missile ? (
              <div style={{ textAlign: "center", padding: "20px 0" }}>
                <div style={{ fontSize: "40px", animation: "explodeShake 0.3s ease-in-out infinite" }}>
                  <MascotSprite mascot={activeTeam.mascot} fallback="🚀" size={44} />
                </div>
                <div style={{ fontWeight: "900", color: "#FCD34D", fontSize: "16px", marginTop: "6px" }}>Incoming!</div>
              </div>
            ) : selfPlay ? (myTurn
              ? <SelfAnswer key={pendingCoord} question={currentQ} onAnswered={ok => selfPlay.onAnswer(currentQ, ok)} onDone={launchMissile} />
              : null
            ) : isSpeakingTask ? (
              <div style={{ background: "#0F2440", border: "3px solid #60A5FA", borderRadius: "16px", padding: "20px", textAlign: "center" }}>
                <div style={{ fontSize: "12px", fontWeight: "700", color: "#93C5FD", marginBottom: "8px", textTransform: "uppercase", letterSpacing: "0.05em", display: "inline-flex", alignItems: "center", gap: "6px" }}><Icon name="mic" size={13} /> Speaking Challenge</div>
                <div style={{ fontSize: "clamp(15px,2.5vw,19px)", fontWeight: "800", color: "white", lineHeight: 1.5, marginBottom: "16px" }}>{currentQ.question}</div>
                {!(isSolo && activeTeam.id !== propTeams[0].id) && <><p style={{ color: "#93C5FD", fontSize: "13px", marginBottom: "14px" }}>Team speaks their answer — teacher judges.</p>
                <div style={{ display: "flex", gap: "10px", justifyContent: "center" }}>
                  <button onClick={() => launchMissile(true)} className="bship-btn" style={{ display: "inline-flex", alignItems: "center", gap: "6px", background: "#22C55E", color: "white", border: "none", borderRadius: "12px", padding: "12px 24px", fontSize: "16px", fontWeight: "700", cursor: "pointer", transition: "transform 0.15s ease" }}><Icon name="check" size={15} /> Good! FIRE!</button>
                  <button onClick={() => launchMissile(false)} className="bship-btn" style={{ display: "inline-flex", alignItems: "center", gap: "6px", background: "#EF4444", color: "white", border: "none", borderRadius: "12px", padding: "12px 24px", fontSize: "16px", fontWeight: "700", cursor: "pointer", transition: "transform 0.15s ease" }}><Icon name="close" size={14} /> Not quite — Miss</button>
                </div></>}
              </div>
            ) : (
              <>
                <QuestionCard question={currentQ} showAnswer={showAns} onReveal={isSolo && activeTeam.id !== propTeams[0].id ? undefined : () => setShowAns(true)} gameId="battleship" />
                {showAns && (
                  <div style={{ display: "flex", gap: "10px", justifyContent: "center", marginTop: "12px" }}>
                    <button onClick={() => launchMissile(true)} className="bship-btn" style={{ display: "inline-flex", alignItems: "center", gap: "6px", background: "#22C55E", color: "white", border: "none", borderRadius: "12px", padding: "12px 24px", fontSize: "16px", fontWeight: "700", cursor: "pointer", transition: "transform 0.15s ease" }}><Icon name="check" size={15} /> Correct! FIRE!</button>
                    <button onClick={() => launchMissile(false)} className="bship-btn" style={{ display: "inline-flex", alignItems: "center", gap: "6px", background: "#EF4444", color: "white", border: "none", borderRadius: "12px", padding: "12px 24px", fontSize: "16px", fontWeight: "700", cursor: "pointer", transition: "transform 0.15s ease" }}><Icon name="close" size={14} /> Wrong</button>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
