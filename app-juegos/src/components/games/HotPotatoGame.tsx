import { useState, useEffect, useRef, useMemo } from "react";
import { MASCOT_ICON_BY_EMOJI, MascotSprite, TeamIcon } from "../shared/TeamIcon";
import { Icon, type IconName } from "../shared/Icon";
import type { GameProps } from "../../types";
import { teamsGridCols, GAME_MODES, GAME_ICONS } from "../../data/constants";
import { makeSoloCpuTeam, scoreSoloCpu } from "../../lib/soloOpponent";
import { GameTitle, GameSteps, GameChoice } from "../shared/GameStart";
import { lightStart } from "../shared/startColors";
import { SelfAnswer } from "../solo/SelfAnswer";
import { useSelfFinish } from "../../hooks/useSelfFinish";
import { HowToPlayBar } from "../shared/HowToPlayModal";
import { FlagPromptButton } from "../shared/FlagPromptButton";
import { playSound } from "../../lib/sounds";
import { setMusicContext, setMusicGame, stopMusic } from "../../lib/music";
import { GameAwards } from "../shared/GameAwards";
import { pickAwardWinners, readSavedStats, secondsLabel, type GameAward } from "../../lib/gameAwards";

const GM = GAME_MODES.find(g => g.id === "hotpotato")!;

const TURN_SECONDS_OPTIONS = [15, 20, 25, 30];
const ROUND_SECONDS_MULT = 4;
// Playing alone: longer to answer (tapping is slower than speaking), but a computer that doesn't keep you waiting.
const SELF_TURN_SECONDS = { easy: 36, medium: 28, hard: 20 };
const SELF_ROUND_SECONDS = 60;
const SELF_CPU_SECONDS = 9;
const TOTAL_ROUNDS = 5;
// When a round ends, every team EXCEPT the one holding the potato gets that round's points, and
// they grow each round. Nobody loses points: the old version (start with 150, lose 45) meant a team
// could never finish with more than it started with.
const ROUND_POINTS = [20, 40, 60, 80, 100];
const roundPoints = (round: number) => ROUND_POINTS[Math.min(round, ROUND_POINTS.length) - 1];
// Counted quietly for the secret awards at the end. Never show these during the game.
type PotatoStats = { held: number; right: number; fastestMs: number | null; earned: number };
const blankStats = (): PotatoStats => ({ held: 0, right: 0, fastestMs: null, earned: 0 });
// How long the CPU realistically "holds" the potato before passing it back — standing in for
// the fact it can't actually answer a real question out loud. It never actually fails to pass
// (there's no answer for it to get wrong, and no strategic choice for it to make — with only two
// players, "pass" always just means "back to the student"), so the only thing worth making
// tunable is hold TIMING: how much pressure a fast, rarely-stumbling CPU keeps the student under
// vs. how much breathing room a slow, often-stumbling one gives. Solo-only (`cpuDifficulty`);
// unused whenever a real second team is playing instead of a CPU.
// Scaled ~2.5x across the board (was 3500-7500/2000-6000/1000-3000 min/max) per teacher feedback
// after a real classroom run — even on "medium" the CPU passed back way too fast for a student to
// realistically get their answer out before it was already their turn again.
// Expressed as a MULTIPLE of the teacher's chosen answer time (Q_SECONDS/turnSeconds) rather than
// a fixed number of seconds — a flat absolute range meant the stumble case (up to 30s) could run
// twice as long as a 15s turn, which read as the CPU being stuck rather than "occasionally slow."
// These fractions reproduce the original hand-tuned absolute values above exactly at the 15s
// default (e.g. easy min 8750ms / 15000ms = 7/12), so behavior at 15s is unchanged; other turn
// lengths now scale proportionally instead of staying fixed.
type Difficulty = "easy" | "medium" | "hard";
const CPU_HOLD_FRACTION_BY_DIFFICULTY: Record<Difficulty, { min: number; max: number; stumbleChance: number; stumbleMin: number; stumbleMax: number }> = {
  easy: { min: 7 / 12, max: 5 / 4, stumbleChance: 0.35, stumbleMin: 4 / 3, stumbleMax: 2 },
  medium: { min: 1 / 3, max: 1, stumbleChance: 0.2, stumbleMin: 7 / 6, stumbleMax: 5 / 3 },
  hard: { min: 1 / 6, max: 1 / 2, stumbleChance: 0.08, stumbleMin: 5 / 6, stumbleMax: 13 / 12 },
};

const AMBIENT_BITS = Array.from({ length: 12 }, (_, i) => ({
  left: (i * 41) % 100,
  top: (i * 29) % 100,
  size: 16 + (i % 3) * 6,
  delay: (i % 6) * 0.5,
  dur: 3 + (i % 4) * 0.8,
  icon: (i % 5 === 0 ? "sparkle" : i % 4 === 0 ? "wind" : "potato") as IconName,
}));

const STYLE_TAG = (
  <style>{`
    @keyframes drift{0%{transform:translateY(0) rotate(0deg);opacity:0.18}50%{opacity:0.32}100%{transform:translateY(-22px) rotate(25deg);opacity:0.18}}
    @keyframes potatoWobbleCalm{0%,100%{transform:rotate(-4deg)}50%{transform:rotate(4deg)}}
    @keyframes potatoWobbleWarn{0%,100%{transform:rotate(-8deg) scale(1.02)}50%{transform:rotate(8deg) scale(1.06)}}
    @keyframes potatoWobbleCritical{0%,100%{transform:rotate(-14deg) scale(1.08)}25%{transform:rotate(10deg) scale(1.12)}50%{transform:rotate(-10deg) scale(1.08)}75%{transform:rotate(14deg) scale(1.12)}}
    @keyframes potatoTumble{0%{transform:rotate(0deg) scale(1)}50%{transform:rotate(360deg) scale(1.3)}100%{transform:rotate(720deg) scale(1)}}
    @keyframes trailFade{0%{opacity:0.7;transform:scale(1)}100%{opacity:0;transform:scale(0.4) translateX(-10px)}}
    @keyframes figureBob{0%,100%{transform:translateY(0)}50%{transform:translateY(-3px)}}
    @keyframes figureThrow{0%{transform:rotate(0deg) scale(1)}30%{transform:rotate(-18deg) scale(1.05)}60%{transform:rotate(22deg) scale(1.15)}100%{transform:rotate(0deg) scale(1)}}
    @keyframes figureCatch{0%{transform:scale(1)}40%{transform:scale(1.35) rotate(-8deg)}70%{transform:scale(0.9) rotate(6deg)}100%{transform:scale(1) rotate(0deg)}}
    @keyframes sweatDrop{0%{opacity:0;transform:translateY(-4px)}30%{opacity:1}100%{opacity:0;transform:translateY(10px)}}
    @keyframes cpuThinkPulse{0%,100%{opacity:0.5;transform:scale(0.9)}50%{opacity:1;transform:scale(1.15)}}
    @keyframes cardShake{0%,100%{transform:translateX(0)}20%{transform:translateX(-3px) rotate(-0.4deg)}40%{transform:translateX(3px) rotate(0.4deg)}60%{transform:translateX(-2px)}80%{transform:translateX(2px)}}
    @keyframes roundPulse{0%,100%{transform:scale(1)}50%{transform:scale(1.09)}}
    @keyframes burstPop{0%{transform:scale(0.3);opacity:1}60%{transform:scale(1.7);opacity:1}100%{transform:scale(2.2);opacity:0}}
    @keyframes burstBit{0%{opacity:1;transform:rotate(var(--a)) translateY(0) scale(1)}100%{opacity:0;transform:rotate(var(--a)) translateY(-80px) scale(1.4)}}
    .hp-btn:hover{filter:brightness(1.08)}
    .hp-btn:active{transform:translate(4px,4px) !important;box-shadow:0 0 0 #1A1A2E !important}
  `}</style>
);

// The hot potato itself, drawn around (0,0): used on the ring, where the plain one-colour icon read as a blob.
function PotatoArt() {
  return (
    <g>
      {[-10, 0, 10].map((x, i) => <path key={x} d={`M${x},-20 q-5,-6 0,-11 q5,-5 0,-10`} fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" opacity={i === 1 ? 0.95 : 0.7} />)}
      <path d="M-4,-17 C10,-20 24,-10 23,3 C22,15 9,19 -5,17 C-19,16 -25,7 -23,-3 C-21,-12 -14,-16 -4,-17 Z" fill="#C2803A" stroke="#1A1A2E" strokeWidth="3" />
      <path d="M-15,-6 C-12,-11 -5,-13 1,-13" fill="none" stroke="#F0C48A" strokeWidth="4" strokeLinecap="round" />
      {[[-8, 6], [7, -3], [12, 8], [-14, 1]].map(([x, y]) => <ellipse key={x} cx={x} cy={y} rx="2.6" ry="1.8" fill="#7C4A17" />)}
    </g>
  );
}

function ChaosBackdrop() {
  return (
    <div style={{ position: "absolute", inset: 0, pointerEvents: "none", overflow: "hidden" }}>
      {AMBIENT_BITS.map((b, i) => (
        <div key={i} style={{
          position: "absolute", left: `${b.left}%`, top: `${b.top}%`,
          color: "#9A3412", animation: `drift ${b.dur}s ease-in-out infinite ${b.delay}s both`,
        }}><Icon name={b.icon} size={b.size} /></div>
      ))}
    </div>
  );
}

// What "Save & Exit" snapshots and "Resume" restores — the round number, who's holding the
// potato, the round-loser history, and the chosen turn-length setting. Resuming skips straight
// to "play" for that round with a fresh round timer, rather than replaying the intro screen or
// the exact potato-holding moment that was on screen when it was saved.
type HotPotatoSnapshot = {
  round: number;
  holderIdx: number;
  history: { round: number; holderName: string; holderId: string | number }[];
  turnSeconds: number;
  // Solo-only; defaults for saves made before this field existed.
  cpuDifficulty: Difficulty;
  // Everything below defaults for saves made before the secret awards existed.
  stats?: Record<string | number, PotatoStats>;
  finished?: boolean;      // all rounds played, so resuming goes to the awards or the final screen
  awardsGiven?: number;    // how many awards were already paid
};

function validateHotPotatoSnapshot(raw: unknown, teamCount: number): HotPotatoSnapshot | undefined {
  const s = raw as Partial<HotPotatoSnapshot> | null | undefined;
  if (!s || typeof s.round !== "number" || s.round < 1 || s.round > TOTAL_ROUNDS) return undefined;
  if (typeof s.holderIdx !== "number" || s.holderIdx < 0 || s.holderIdx >= teamCount) return undefined;
  if (typeof s.turnSeconds !== "number" || !TURN_SECONDS_OPTIONS.includes(s.turnSeconds)) return undefined;
  return {
    round: s.round, holderIdx: s.holderIdx, history: Array.isArray(s.history) ? s.history : [], turnSeconds: s.turnSeconds,
    cpuDifficulty: s.cpuDifficulty === "easy" || s.cpuDifficulty === "hard" ? s.cpuDifficulty : "medium",
    stats: s.stats, finished: s.finished === true, awardsGiven: typeof s.awardsGiven === "number" ? s.awardsGiven : 0,
  };
}

const START_COLORS = lightStart("#9A3412", "#431407", { panel: "rgba(255,255,255,0.88)", title: "#431407" });

export function HotPotatoGame({ questions, teams: propTeams, onUpdateScore, onEnd, level, forceFinalRef, serializeStateRef, initialGameState, selfPlay }: GameProps) {
  // Solo play makes the CPU a real second holder — a genuine participant in the pass cycle, not
  // a passive prop. It can't actually answer a real question, so it just holds the potato for a
  // randomized, realistic stretch before passing it back (see the effect below).
  const isSolo = propTeams.length === 1;
  const [cpuTeam] = useState(() => (isSolo ? makeSoloCpuTeam(propTeams[0], !!selfPlay) : null));
  const cpuRef = useRef(cpuTeam);
  const [cpuScore, setCpuScore] = useState(0);
  // Memoized so `teams` is referentially stable across renders when nothing has actually
  // changed — effects in this file depend on `teams` by reference, and a fresh array literal
  // every render would make them re-fire (and re-setState) forever.
  const teams = useMemo(
    () => (isSolo ? [propTeams[0], { ...cpuRef.current!, score: cpuScore }] : propTeams),
    [isSolo, propTeams, cpuScore]
  );
  const updateScore = (id: string | number, delta: number, opts?: { silent?: boolean }) => {
    if (statsRef.current[id]) statsRef.current[id].earned += delta;
    if (isSolo && cpuRef.current && id === cpuRef.current.id) { setCpuScore(s => s + delta); if (!selfPlay) scoreSoloCpu(cpuRef.current, delta); }
    else { onUpdateScore(id, delta, opts); }
  };

  const showSpanish = level === "A1" || level === "A2";
  const resumed = useRef(validateHotPotatoSnapshot(initialGameState, teams.length)).current;
  const statsRef = useRef(readSavedStats(resumed?.stats, teams, blankStats));
  const awardsGivenRef = useRef(resumed?.awardsGiven ?? 0);
  // When the current question appeared, and how long the holder took (set when the answer shows).
  const questionStartRef = useRef(0);
  const answerMsRef = useRef<number | null>(null);

  // Kept below the rounds' total (300) so the rounds still decide most of the game.
  // Smallest to biggest, so the best one comes last. Needs one finished round, so ending the game
  // straight away doesn't hand out hundreds of points.
  const getAwards = (): GameAward[] => {
    if (!history.length) return [];
    const st = (t: { id: string | number }) => statsRef.current[t.id];
    const all: GameAward[] = [
      { id: "lightning", icon: "bolt", color: "#F59E0B", title: "Lightning", reason: "The fastest right answer", points: 50, winners: pickAwardWinners(teams, t => st(t).fastestMs, "low", secondsLabel) },
      { id: "brain", icon: "idea", color: "#8B5CF6", title: "Big Brain", reason: "The most right answers", points: 75, winners: pickAwardWinners(teams, t => st(t).right || null, "high", v => `${v} right ${v === 1 ? "answer" : "answers"}`) },
      { id: "cool", icon: "hand", color: "#0EA5E9", title: "Cool Hands", reason: "Held the potato the least time", points: 100, winners: pickAwardWinners(teams, t => st(t).held, "low", v => `Only ${v} ${v === 1 ? "second" : "seconds"}`) },
    ];
    return all.filter(a => a.winners.length > 0);
  };
  const giveAward = (index: number) => {
    if (index < awardsGivenRef.current) return;
    awardsGivenRef.current = index + 1;
    const award = getAwards()[index];
    award?.winners.forEach(w => updateScore(w.team.id, award.points, { silent: true }));
  };

  const [turnSeconds, setTurnSeconds] = useState(resumed?.turnSeconds ?? (selfPlay ? SELF_TURN_SECONDS[selfPlay.level] : TURN_SECONDS_OPTIONS[0]));
  const [cpuDifficulty, setCpuDifficulty] = useState<Difficulty>(() => resumed?.cpuDifficulty ?? selfPlay?.level ?? "medium");
  const Q_SECONDS = turnSeconds;
  const ROUND_SECONDS = selfPlay ? SELF_ROUND_SECONDS : turnSeconds * ROUND_SECONDS_MULT;

  const [phase, setPhase] = useState<"intro" | "play" | "exploding" | "roundend" | "awards" | "gameover">(resumed ? (resumed.finished ? "awards" : "play") : selfPlay ? "play" : "intro");
  const goToEnd = () => setPhase(awardsGivenRef.current < getAwards().length ? "awards" : "gameover");
  // Reuses Word Whack's own tracks (see GAME_OVERRIDES in lib/music.ts) — same frantic, silly
  // carnival energy, not a distinct Suno pair of its own.
  useEffect(() => {
    setMusicGame("hotpotato");
    return () => setMusicGame(null);
  }, []);

  useEffect(() => {
    if (phase === "gameover") { playSound("roundComplete"); stopMusic(); }
  }, [phase]);

  useEffect(() => {
    if (!forceFinalRef) return;
    forceFinalRef.current = phase === "gameover" ? null : () => {
      // Pressed during the awards: pay the ones not opened yet, so no team loses them.
      if (phase === "awards") { getAwards().forEach((_, i) => giveAward(i)); setPhase("gameover"); }
      else goToEnd();
      return true;
    };
    return () => { if (forceFinalRef) forceFinalRef.current = null; };
  });
  const [round, setRound] = useState(() => resumed?.round ?? 1);
  const [qi, setQi] = useState(0);
  const [holderIdx, setHolderIdx] = useState(() => resumed?.holderIdx ?? 0);
  const [roundTimeLeft, setRoundTimeLeft] = useState(ROUND_SECONDS);
  const [qTimeLeft, setQTimeLeft] = useState(Q_SECONDS);
  const [showAnswer, setShowAnswer] = useState(false);
  // The whole point of this game is racing an unpredictable fuse while answering — "play" is
  // the tension moment, but only while that fuse is actually running: the moment an answer is
  // revealed (either the per-question timer ran out or the teacher hit reveal), the round clock
  // itself pauses too (see timerPaused.current in the qTimerRef/revealAnswer effects below), so
  // the frantic tension track kept blaring under a moment that's actually meant to be a breather.
  // Drop to the calmer shared "gameplay" bed for exactly as long as showAnswer is true.
  useEffect(() => {
    setMusicContext(phase === "play" && !showAnswer ? "tension" : "gameplay");
    return () => setMusicContext("gameplay");
  }, [phase === "play", showAnswer]);
  const [passing, setPassing] = useState(false);
  const [justCaught, setJustCaught] = useState(false);
  const [passId, setPassId] = useState(0);
  const [history, setHistory] = useState<{ round: number, holderName: string, holderId: string | number }[]>(() => resumed?.history ?? []);

  useEffect(() => {
    if (!serializeStateRef) return;
    // A round that already paid its points must not be played (and paid) again after Resume.
    const paid = phase === "roundend";
    const finished = phase === "awards" || phase === "gameover" || (paid && round >= TOTAL_ROUNDS);
    serializeStateRef.current = (): HotPotatoSnapshot => ({
      round: paid && !finished ? round + 1 : round, holderIdx, turnSeconds, cpuDifficulty, finished,
      history: phase === "exploding" ? history.slice(0, -1) : history,
      stats: statsRef.current, awardsGiven: awardsGivenRef.current,
    });
    return () => { if (serializeStateRef) serializeStateRef.current = null; };
  }, [serializeStateRef, phase, round, holderIdx, history, turnSeconds, cpuDifficulty]);

  // A finished game resumed with every award already paid (or none to give) goes straight to the end.
  useEffect(() => {
    if (phase === "awards" && awardsGivenRef.current >= getAwards().length) setPhase("gameover");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const roundTimeRef = useRef(ROUND_SECONDS);
  const timerPaused = useRef(false);
  const roundTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const qTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const roundEndedRef = useRef(false);
  const holderIdxRef = useRef(0);
  const paidRoundRef = useRef<number | null>(null);

  useEffect(() => { holderIdxRef.current = holderIdx; }, [holderIdx]);

  useEffect(() => {
    if (phase === "roundend" && paidRoundRef.current !== round) {
      paidRoundRef.current = round;
      // Silent: the explosion itself is this game's own feedback for running out of time —
      // unsilenced, the shared "wrong" sound (one of the loudest/harshest in the whole roster)
      // stacked directly on top of it every single explosion, which read as a much louder,
      // harsher bang than the "hotpotato" sound alone was ever mixed for.
      playSound("hotpotato");
      const holderId = teams[holderIdxRef.current].id;
      teams.forEach(t => { if (t.id !== holderId) updateScore(t.id, roundPoints(round), { silent: true }); });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, round, teams]);

  // CPU can't actually answer a real question — it just holds the potato for a randomized,
  // realistic stretch before passing it back, reusing the exact same confirmPass() a human's
  // "Answered in time" click would trigger. Must stay above every early return below (Rules of
  // Hooks).
  useEffect(() => {
    if (!isSolo || phase !== "play" || teams[holderIdx]?.id !== cpuRef.current?.id) return;
    const t = CPU_HOLD_FRACTION_BY_DIFFICULTY[cpuDifficulty];
    const qSecMs = (selfPlay ? SELF_CPU_SECONDS : Q_SECONDS) * 1000;
    const rawHoldMs = Math.random() < t.stumbleChance
      ? qSecMs * (t.stumbleMin + Math.random() * (t.stumbleMax - t.stumbleMin))
      : qSecMs * (t.min + Math.random() * (t.max - t.min));
    // Whenever a fraction above (easy's own min/max, or any difficulty's stumble case) pushes the
    // hold past qSecMs, the per-question timer has already hit 0 and revealed the answer (see the
    // qTimeLeft effect below) before this timer fires — capping the hold at qSecMs + 3000 means the
    // student is never left staring at a revealed answer for longer than ~3s before it passes back,
    // instead of waiting out the CPU's full (and sometimes much longer) hold time unbounded.
    const holdMs = Math.min(rawHoldMs, qSecMs + 3000);
    const timer = setTimeout(() => {
      if (!roundEndedRef.current) confirmPass();
    }, holdMs);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSolo, phase, holderIdx, cpuDifficulty, Q_SECONDS]);

  useEffect(() => {
    roundTimeRef.current = ROUND_SECONDS;
    roundEndedRef.current = false;
    timerPaused.current = false;
    setRoundTimeLeft(ROUND_SECONDS);
    // ROUND_SECONDS depends on turnSeconds, which can only change on the intro screen
    // (before "round" ever changes) — including it here keeps roundTimeLeft in sync if
    // the teacher picks a duration after this effect's first mount-time run.
  }, [round, ROUND_SECONDS]);

  useEffect(() => {
    if (phase !== "play") {
      if (roundTimerRef.current) clearInterval(roundTimerRef.current);
      return;
    }
    if (roundTimerRef.current) clearInterval(roundTimerRef.current);
    roundTimerRef.current = setInterval(() => {
      if (timerPaused.current) return;
      roundTimeRef.current -= 1;
      statsRef.current[teams[holderIdxRef.current].id].held += 1;
      setRoundTimeLeft(roundTimeRef.current);
      if (roundTimeRef.current <= 0) {
        if (roundTimerRef.current) clearInterval(roundTimerRef.current);
        if (!roundEndedRef.current) {
          roundEndedRef.current = true;
          const loser = teams[holderIdxRef.current];
          setHistory(h => [...h, { round, holderName: loser.name, holderId: loser.id }]);
          setPhase("exploding");
          setTimeout(() => setPhase(p => (p === "exploding" ? "roundend" : p)), 750);
        }
      }
    }, 1000);
    return () => { if (roundTimerRef.current) clearInterval(roundTimerRef.current); };
  }, [phase, round, teams]);

  useEffect(() => {
    if (phase !== "play") return;
    setQTimeLeft(Q_SECONDS);
    setShowAnswer(false);
    questionStartRef.current = Date.now();
    answerMsRef.current = null;
    if (qTimerRef.current) clearInterval(qTimerRef.current);
    qTimerRef.current = setInterval(() => {
      setQTimeLeft(t => {
        if (t <= 1) {
          if (qTimerRef.current) clearInterval(qTimerRef.current);
          timerPaused.current = true;
          setShowAnswer(true);
          return 0;
        }
        return t - 1;
      });
    }, 1000);
    return () => { if (qTimerRef.current) clearInterval(qTimerRef.current); };
  }, [qi, phase]);

  const revealAnswer = () => {
    if (qTimerRef.current) clearInterval(qTimerRef.current);
    timerPaused.current = true;
    answerMsRef.current = Date.now() - questionStartRef.current;
    setShowAnswer(true);
  };

  const confirmPass = () => {
    const mine = statsRef.current[teams[holderIdx].id];
    // No reveal time means the clock ran out first (or it's the computer passing on its own).
    const ms = Math.min(answerMsRef.current ?? Date.now() - questionStartRef.current, Q_SECONDS * 1000);
    mine.right += 1;
    mine.fastestMs = mine.fastestMs === null ? ms : Math.min(mine.fastestMs, ms);
    // The only audible feedback for the pass itself — until now the whole hand-to-hand toss was
    // completely silent apart from the background music, with nothing marking "answered in time"
    // short of watching the potato icon move. Reuses the dice-roll clatter rather than a new
    // asset — the closest existing sound to a quick physical toss.
    playSound("dice");
    setPassing(true);
    setPassId(id => id + 1);
    setTimeout(() => {
      setPassing(false);
      setHolderIdx(i => (i + 1) % teams.length);
      setJustCaught(true);
      // Resume the round clock only once the new holder is actually in effect — resuming it
      // synchronously here (as it used to) left a 650ms window, while the potato is still mid-
      // throw, where the round could time out and the explosion penalty would read the OLD
      // holderIdxRef, charging the team that had just correctly answered and passed instead of
      // whoever the potato was actually landing on.
      timerPaused.current = false;
      setTimeout(() => setJustCaught(false), 420);
    }, 650);
    setShowAnswer(false);
    setQi(i => i + 1);
  };

  const confirmKeep = () => {
    setShowAnswer(false);
    timerPaused.current = false;
    setQi(i => i + 1);
  };

  const startNextRound = () => {
    if (round >= TOTAL_ROUNDS) { goToEnd(); return; }
    setShowAnswer(false);
    setRound(r => r + 1);
    setPhase("play");
  };

  const CIRCLE_R = 88, CX = 128, CY = 128, SVG_SIZE = 256;
  const n = teams.length;
  const teamPos = teams.map((_, i) => {
    // Side by side when playing alone, so the question fits under them on a phone.
    const a = (selfPlay ? -Math.PI : -Math.PI / 2) + (2 * Math.PI * i) / n;
    return { x: CX + CIRCLE_R * Math.cos(a), y: CY + CIRCLE_R * Math.sin(a) };
  });
  const potatoX = passing ? teamPos[(holderIdx + 1) % n].x : teamPos[holderIdx].x;
  const potatoY = passing ? teamPos[(holderIdx + 1) % n].y : teamPos[holderIdx].y;

  const roundTimePct = (roundTimeLeft / ROUND_SECONDS) * 100;
  const roundCritical = roundTimePct <= 20;
  const roundWarn = roundTimePct <= 45;
  const roundMins = Math.floor(roundTimeLeft / 60);
  const roundSecs = roundTimeLeft % 60;
  const roundTimeLabel = `${roundMins}:${String(roundSecs).padStart(2, "0")}`;
  const qTimePct = (qTimeLeft / Q_SECONDS) * 100;
  const qColor = qTimeLeft > 6 ? "#22C55E" : qTimeLeft > 3 ? "#F59E0B" : "#EF4444";
  const potatoWobble = qTimeLeft > 6 ? "potatoWobbleCalm 1.8s ease-in-out infinite" : qTimeLeft > 3 ? "potatoWobbleWarn 0.6s ease-in-out infinite" : "potatoWobbleCritical 0.15s linear infinite";
  const holder = teams[holderIdx];
  const cpuIsHolding = isSolo && holder?.id === cpuRef.current?.id;
  const q = questions[qi % Math.max(questions.length, 1)];

  const [showQPreview, setShowQPreview] = useState(false);
  const selfTimeUp = !!selfPlay && phase === "play" && !cpuIsHolding && !passing && showAnswer && qTimeLeft <= 0;
  useEffect(() => {
    if (selfTimeUp && q) selfPlay?.onAnswer(q, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selfTimeUp]);
  useSelfFinish(selfPlay, phase === "gameover", () => {
    const mine = statsRef.current[propTeams[0].id].earned, theirs = statsRef.current[cpuRef.current!.id].earned;
    return { won: mine > theirs, headline: mine > theirs ? "You won the game!" : mine === theirs ? "A tie!" : "Too hot! The computer won.", result: `You got ${mine} points. The computer got ${theirs}.` };
  });

  const arenaStyle: React.CSSProperties = {
    margin: "-20px", padding: "20px", borderRadius: "20px", position: "relative", overflow: "hidden",
    background: "linear-gradient(160deg,#FED7AA 0%,#FB923C 45%,#EA580C 100%)",
  };

  // How to Play video: shared/HowToPlayModal.tsx — if this intro's rules change, the video (Desktop\classcade-videos) needs a re-make.
  if (phase === "intro") return (
    <div style={{ ...arenaStyle, textAlign: "center" }}>
      <ChaosBackdrop />
      {STYLE_TAG}
      <div style={{ position: "relative", zIndex: 1 }}>
        <GameTitle icon="potato" name="Hot Potato" colors={START_COLORS} />
        <GameSteps
          colors={START_COLORS}
          note={<>{TOTAL_ROUNDS} rounds. Each round is worth more points. Secret awards at the end!</>}
          steps={[
            { title: "Answer", body: "The team holding the potato gets a question." },
            { title: "Pass", body: "Right answer: pass it on. Wrong or too slow: keep it." },
            { title: "Boom", body: "Holding it when the round ends? You get 0. All the other teams get points." },
          ]}
        />
        <HowToPlayBar gameId={GM.id} gameName={GM.name} gameIcon={GAME_ICONS[GM.id]} accentColor={GM.color} />
        <div style={{ marginBottom: "20px" }}>
          <button
            data-help="start-preview" onClick={() => setShowQPreview(v => !v)}
            className="hp-btn"
            style={{
              background: showQPreview ? "#7C2D12" : "white",
              color: showQPreview ? "white" : "#7C2D12",
              border: "2px solid #7C2D12",
              borderRadius: "10px", padding: "8px 20px",
              fontWeight: "800", fontSize: "13px", cursor: "pointer",
              transition: "all 0.15s"
            }}
          >
            {showQPreview ? <><Icon name="eyeOff" size={14} /> Hide question list</> : <><Icon name="eye" size={14} /> Preview all questions & answers</>}
          </button>

          {showQPreview && (
            <div style={{
              background: "white", border: "2px solid #FED7AA",
              borderRadius: "14px", padding: "16px", marginTop: "12px",
              textAlign: "left", maxHeight: "340px", overflowY: "auto"
            }}>
              <div style={{ fontWeight: "800", color: "#7C2D12", fontSize: "13px", marginBottom: "12px", display: "flex", alignItems: "center", gap: "5px" }}>
                <Icon name="clipboard" size={13} /> All questions in this game ({questions.length} total) — pre-teach anything unfamiliar!
              </div>
              {questions.map((q, i) => (
                <div key={i} style={{
                  borderBottom: i < questions.length - 1 ? "1px solid #FED7AA" : "none",
                  paddingBottom: "10px", marginBottom: "10px"
                }}>
                  <div style={{ fontWeight: "700", color: "#1C1917", fontSize: "13px", marginBottom: "3px" }}>
                    {i + 1}. {q.prompt}
                  </div>
                  <div style={{ fontWeight: "600", color: "#EA580C", fontSize: "12px", display: "flex", alignItems: "center", gap: "4px" }}>
                    <Icon name="check" size={11} /> {q.answer}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={{ display: "flex", gap: "10px", justifyContent: "center", flexWrap: "wrap", marginBottom: "24px" }}>
          {teams.map(t => (<div key={t.id} style={{ background: t.color.light, border: `3px solid ${t.color.bg}`, borderRadius: "14px", padding: "10px 18px", fontWeight: "800", fontSize: "14px", color: t.color.dark, display: "inline-flex", alignItems: "center", gap: "6px" }}><TeamIcon team={t} /> {t.name}</div>))}
        </div>

        <GameChoice
          question="How long do teams get to answer?" colors={START_COLORS} helpId="start-difficulty"
          value={String(turnSeconds)} onChange={id => setTurnSeconds(Number(id))}
          choices={TURN_SECONDS_OPTIONS.map(secs => ({ id: String(secs), title: `${secs} sec`, body: `${secs * ROUND_SECONDS_MULT}-second round` }))}
        />

        {isSolo && (
          <GameChoice
            question={`How fast is ${cpuTeam?.name ?? "the other player"}?`} colors={START_COLORS} helpId="start-opponent"
            value={cpuDifficulty} onChange={setCpuDifficulty}
            choices={[
              { id: "easy", title: "Easy", body: "More time between your turns." },
              { id: "medium", title: "Medium", body: "In between." },
              { id: "hard", title: "Hard", body: "It passes back fast." },
            ]}
          />
        )}

        <button onClick={() => setPhase("play")} className="hp-btn" style={{ background: "#F97316", color: "white", border: "3px solid #1A1A2E", borderRadius: "16px", padding: "16px 48px", fontSize: "19px", fontWeight: "900", cursor: "pointer", boxShadow: "6px 6px 0 #1A1A2E" }}>
          <Icon name="potato" size={18} /> Start Round 1!
        </button>
      </div>
    </div>
  );

  if (phase === "roundend") {
    const lastEntry = history[history.length - 1];
    return (
      <div style={{ ...arenaStyle, textAlign: "center", padding: "20px 20px 30px" }}>
        <ChaosBackdrop />
        {STYLE_TAG}
        <div style={{ position: "relative", zIndex: 1 }}>
          <div style={{ marginBottom: "8px" }}><Icon name="explosion" size={64} color="#FEF08A" /></div>
          <div style={{ fontWeight: "900", fontSize: "22px", color: "white", textShadow: "0 2px 6px rgba(124,45,18,0.5)", marginBottom: "6px" }}>Round {round} Over!</div>
          <div style={{ background: "white", border: "3px solid #EF4444", borderRadius: "16px", padding: "16px", marginBottom: "16px", boxShadow: "0 6px 20px rgba(0,0,0,0.15)" }}>
            <div style={{ fontWeight: "800", fontSize: "16px", color: "#991B1B", marginBottom: "4px", display: "flex", alignItems: "center", justifyContent: "center", gap: "5px" }}>
              <Icon name="potato" size={15} /> {lastEntry?.holderName} was holding the potato!
            </div>
            <div style={{ fontWeight: "900", fontSize: "24px", color: "#DC2626" }}>0 points</div>
          </div>
          <div style={{ background: "white", border: "3px solid #22C55E", borderRadius: "16px", padding: "16px", marginBottom: "16px", boxShadow: "0 6px 20px rgba(0,0,0,0.15)" }}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", justifyContent: "center", marginBottom: "6px" }}>
              {teams.filter(t => t.id !== lastEntry?.holderId).map(t => (
                <span key={t.id} style={{ background: t.color.light, border: `3px solid ${t.color.bg}`, borderRadius: "12px", padding: "6px 14px", fontWeight: "800", fontSize: "15px", color: t.color.dark, display: "inline-flex", alignItems: "center", gap: "6px" }}><TeamIcon team={t} /> {t.name}</span>
              ))}
            </div>
            <div style={{ fontWeight: "900", fontSize: "24px", color: "#15803D" }}>+{roundPoints(round)} points{teams.length > 2 ? " each" : ""}</div>
          </div>
          {round < TOTAL_ROUNDS && <div style={{ fontWeight: "900", fontSize: "17px", color: "white", textShadow: "0 2px 6px rgba(124,45,18,0.6)", marginBottom: "14px" }}>Next round: {roundPoints(round + 1)} points!</div>}
          {history.length > 0 && (
            <div style={{ background: "rgba(255,255,255,0.92)", border: "2px solid #FED7AA", borderRadius: "14px", padding: "12px", marginBottom: "16px", textAlign: "left" }}>
              <div style={{ fontWeight: "800", fontSize: "13px", color: "#7C2D12", marginBottom: "8px" }}>Round history:</div>
              {history.map((h, i) => {
                const t = teams.find(tm => tm.id === h.holderId);
                return (
                  <div key={i} style={{ display: "flex", justifyContent: "space-between", marginBottom: "4px", fontSize: "13px" }}>
                    <span style={{ color: "#78350F", fontWeight: "600" }}>Round {h.round}</span>
                    <span style={{ fontWeight: "800", color: t?.color.dark ?? "#374151", display: "inline-flex", alignItems: "center", gap: "4px" }}><Icon name="potato" size={12} /> {h.holderName}: 0 points</span>
                  </div>
                );
              })}
            </div>
          )}
          {round < TOTAL_ROUNDS ? (
            <button onClick={startNextRound} className="hp-btn" style={{ background: "white", color: "#EA580C", border: "none", borderRadius: "16px", padding: "14px 40px", fontSize: "17px", fontWeight: "900", cursor: "pointer", boxShadow: "0 6px 20px rgba(0,0,0,0.2)", transition: "transform 0.15s ease" }}>
              <Icon name="play" size={16} /> Start Round {round + 1}
            </button>
          ) : (
            <button onClick={goToEnd} className="hp-btn" style={{ background: "#1E1B4B", color: "white", border: "none", borderRadius: "16px", padding: "14px 40px", fontSize: "17px", fontWeight: "900", cursor: "pointer", transition: "transform 0.15s ease" }}>
              <Icon name="trophy" size={16} /> Secret awards!
            </button>
          )}
        </div>
      </div>
    );
  }

  if (phase === "awards") {
    const awards = getAwards();
    return (
      <div style={{ ...arenaStyle, padding: "20px 20px 34px" }}>
        <ChaosBackdrop />
        {STYLE_TAG}
        <div style={{ position: "relative", zIndex: 1 }}>
          <GameAwards awards={awards} startAt={Math.min(awardsGivenRef.current, awards.length - 1)} onReveal={giveAward} onDone={() => setPhase("gameover")} />
        </div>
      </div>
    );
  }

  if (phase === "gameover") {
    const penaltyCounts: Record<string | number, number> = {};
    teams.forEach(t => { penaltyCounts[t.id] = 0; });
    history.forEach(h => { penaltyCounts[h.holderId] = (penaltyCounts[h.holderId] || 0) + 1; });
    const earned = (t: { id: string | number }) => statsRef.current[t.id].earned;
    const best = Math.max(...teams.map(earned));
    const sorted = [...teams].sort((a, b) => earned(b) - earned(a));
    return (
      <div style={{ ...arenaStyle, textAlign: "center", padding: "20px 20px 30px" }}>
        <ChaosBackdrop />
        {STYLE_TAG}
        <div style={{ position: "relative", zIndex: 1 }}>
          <div style={{ marginBottom: "8px" }}><svg width="84" height="70" viewBox="-30 -44 60 66"><PotatoArt /></svg></div>
          <div style={{ fontWeight: "900", fontSize: "24px", color: "white", textShadow: "0 2px 6px rgba(124,45,18,0.5)", marginBottom: "16px" }}>Game Over!</div>
          <div style={{ display: "grid", gridTemplateColumns: teamsGridCols(teams.length), gap: "10px", marginBottom: "20px" }}>
            {sorted.map(t => {
              const count = penaltyCounts[t.id] || 0;
              const isBest = best > 0 && earned(t) === best;
              return (
                <div key={t.id} style={{ background: isBest ? "#FEF9C3" : "white", border: "3px solid #1A1A2E", borderRadius: "16px", padding: "14px", textAlign: "center", boxShadow: "3px 3px 0 #1A1A2E" }}>
                  <div style={{ marginBottom: "4px", color: isBest ? "#F59E0B" : "#92400E" }}><Icon name={isBest ? "trophy" : "potato"} size={26} /></div>
                  <div style={{ fontWeight: "800", color: t.color.dark, fontSize: "15px", marginBottom: "4px" }}><TeamIcon team={t} /> {t.name}</div>
                  <div style={{ fontSize: "12px", fontWeight: "700", color: "#6B7280" }}>Caught with the potato {count}×</div>
                  <div style={{ fontWeight: "900", color: "#1A1A2E", fontSize: "22px", marginTop: "4px" }}>+{earned(t)} points</div>
                </div>
              );
            })}
          </div>
          <div style={{ background: "rgba(255,255,255,0.92)", border: "2px solid #FED7AA", borderRadius: "14px", padding: "12px", marginBottom: "20px", textAlign: "left" }}>
            <div style={{ fontWeight: "800", fontSize: "13px", color: "#7C2D12", marginBottom: "8px" }}>Full history:</div>
            {history.map((h, i) => {
              const t = teams.find(tm => tm.id === h.holderId);
              return (
                <div key={i} style={{ display: "flex", justifyContent: "space-between", marginBottom: "4px", fontSize: "13px" }}>
                  <span style={{ color: "#78350F", fontWeight: "600" }}>Round {h.round}</span>
                  <span style={{ fontWeight: "800", color: t?.color.dark ?? "#374151", display: "inline-flex", alignItems: "center", gap: "4px" }}><Icon name="potato" size={12} /> {h.holderName}: 0 points</span>
                </div>
              );
            })}
          </div>
          <button onClick={onEnd} className="hp-btn" style={{ background: "white", color: "#EA580C", border: "3px solid #1A1A2E", borderRadius: "16px", padding: "16px 48px", fontSize: "18px", fontWeight: "900", cursor: "pointer", boxShadow: "6px 6px 0 #1A1A2E" }}><Icon name="checkeredFlag" size={17} /> End Game</button>
        </div>
      </div>
    );
  }

  const isExploding = phase === "exploding";

  return (
    <div style={arenaStyle}>
      <ChaosBackdrop />
      {STYLE_TAG}
      <div style={{ position: "relative", zIndex: 1 }}>
        <div style={{
          background: "#F97316", border: "3px solid #1A1A2E", borderRadius: "14px", padding: "12px 16px", marginBottom: "14px",
          boxShadow: "4px 4px 0 #1A1A2E",
          animation: !isExploding && ((qTimeLeft <= 3 && !showAnswer) || roundCritical) ? "cardShake 0.4s ease-in-out infinite" : "none",
        }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
            <div style={{ color: "white" }}>
              <div style={{ fontWeight: "900", fontSize: "16px", display: "flex", alignItems: "center", gap: "5px" }}><Icon name="potato" size={15} /> Round {round} / {TOTAL_ROUNDS}</div>
              <div style={{ fontSize: "14px", fontWeight: "800" }}>{roundPoints(round)} points if you don't have the potato</div>
            </div>
            <div style={{
              display: "flex", alignItems: "center", gap: "7px",
              background: roundCritical ? "#B91C1C" : roundWarn ? "rgba(0,0,0,0.28)" : "rgba(0,0,0,0.2)",
              borderRadius: "999px", padding: "7px 16px",
              boxShadow: roundCritical ? "0 0 0 2px rgba(255,255,255,0.5)" : "none",
              animation: !isExploding && roundCritical ? "roundPulse 0.6s ease-in-out infinite" : "none",
            }}>
              <span style={{ display: "inline-flex", color: "white" }}><Icon name="hourglass" size={17} /></span>
              <span style={{ color: "white", fontWeight: "900", fontSize: "22px", fontVariantNumeric: "tabular-nums", letterSpacing: "0.02em" }}>{roundTimeLabel}</span>
            </div>
          </div>
          <div style={{ marginTop: "10px", height: "11px", background: "rgba(255,255,255,0.25)", borderRadius: "6px", overflow: "hidden" }}>
            <div style={{ height: "100%", width: `${roundTimePct}%`, background: roundCritical ? "#FCA5A5" : "white", borderRadius: "6px", transition: "width 1s linear, background 0.3s" }} />
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "center", marginBottom: selfPlay ? "10px" : "26px", marginTop: selfPlay ? "0" : "56px", position: "relative" }}>
          <svg width={SVG_SIZE} height={selfPlay ? 146 : SVG_SIZE} viewBox={selfPlay ? `0 ${CY - 88} ${SVG_SIZE} 146` : undefined} style={{ overflow: "visible" }}>
            <circle cx={CX} cy={CY} r={selfPlay ? 0 : CIRCLE_R} fill="none" stroke="rgba(255,255,255,0.6)" strokeWidth="2" strokeDasharray="6 4" />
            {teams.map((_, i) => {
              const from = teamPos[i], to = teamPos[(i + 1) % n];
              const mx = (from.x + to.x) / 2, my = (from.y + to.y) / 2;
              const dx = mx - CX, dy = my - CY, mag = Math.sqrt(dx * dx + dy * dy) || 1;
              const ax = CX + (dx / mag) * CIRCLE_R, ay = CY + (dy / mag) * CIRCLE_R;
              const ang = Math.atan2(to.y - from.y, to.x - from.x) * 180 / Math.PI;
              return <text key={i} x={ax} y={ay} textAnchor="middle" dominantBaseline="middle" fontSize="11" fill="rgba(124,45,18,0.5)" transform={`rotate(${ang},${ax},${ay})`}>›</text>;
            })}
            {teams.map((t, i) => {
              const pos = teamPos[i], isHolder = i === holderIdx;
              const isThrowing = passing && i === holderIdx;
              const isCatching = justCaught && i === holderIdx;
              return (
                <g key={t.id}>
                  <circle cx={pos.x} cy={pos.y} r={isHolder ? 36 : 30}
                    fill={isHolder ? t.color.bg : "white"} stroke={t.color.bg} strokeWidth={isHolder ? 3 : 2}
                    style={{ filter: isHolder ? `drop-shadow(0 0 9px ${t.color.bg}95)` : "none", transition: "all 0.4s" }} />
                  {/* the team's mascot (or a little figure) stands in its circle; the full name sits underneath */}
                  <g
                    style={{
                      userSelect: "none", transformBox: "fill-box", transformOrigin: "center",
                      animation: isThrowing ? "figureThrow 0.5s ease-out" : isCatching ? "figureCatch 0.42s ease-out" : `figureBob 2s ease-in-out infinite ${i * 0.2}s`,
                    }}
                  >
                    {MASCOT_ICON_BY_EMOJI[t.mascot ?? ""]
                      ? <g transform={`translate(${pos.x - (isHolder ? 23 : 19)},${pos.y - (isHolder ? 23 : 19)})`}><MascotSprite mascot={t.mascot} fallback={null} size={isHolder ? 46 : 38} /></g>
                      : <text x={pos.x} y={pos.y + 10} textAnchor="middle" fontSize={isHolder ? 32 : 26}>🧍</text>}
                  </g>
                  {(() => {
                    const label = t.name.length > 16 ? t.name.slice(0, 15).trimEnd() + "…" : t.name;
                    const w = label.length * 9 + 22, top = pos.y + (isHolder ? 28 : 23);
                    return (
                      <g>
                        <rect x={pos.x - w / 2} y={top} width={w} height={26} rx={13} fill={t.color.bg} stroke="#1A1A2E" strokeWidth={2} />
                        <text x={pos.x} y={top + 14} textAnchor="middle" dominantBaseline="middle" fontSize="15" fontWeight="900" fill="white" style={{ userSelect: "none", pointerEvents: "none" }}>{label}</text>
                      </g>
                    );
                  })()}
                </g>
              );
            })}

            {!isExploding && (
              <g style={{ transition: passing ? "transform 0.65s cubic-bezier(0.34,1.56,0.64,1)" : "transform 0s" }} transform={`translate(${potatoX},${potatoY - 42})`}>
                                {passing && <text key={"trail" + passId} x="-16" y="-4" fontSize="16" style={{ animation: "trailFade 0.5s ease-out forwards" }}>💨</text>}
                <g key={passing ? "throwing" + passId : "idle"} style={{
                  transformBox: "fill-box", transformOrigin: "center",
                  animation: passing ? "potatoTumble 0.65s linear" : potatoWobble,
                }}>
                  <PotatoArt />
                  {!passing && qTimeLeft <= 3 && <text x="24" y="-12" fontSize="16" style={{ animation: "sweatDrop 0.9s ease-in-out infinite" }}>💦</text>}
                </g>
              </g>
            )}

            {isExploding && (
              <g transform={`translate(${teamPos[holderIdx].x},${teamPos[holderIdx].y})`}>
                <circle r="30" fill="#FCD34D" style={{ transformBox: "fill-box", transformOrigin: "center", animation: "burstPop 0.7s ease-out forwards" }} />
                {[0, 45, 90, 135, 180, 225, 270, 315].map(a => (
                  <text key={a} x="0" y="0" fontSize="18" textAnchor="middle" style={{ ["--a" as any]: `${a}deg`, transformBox: "fill-box", transformOrigin: "center", animation: "burstBit 0.7s ease-out forwards" }}>
                    {a % 90 === 0 ? "💥" : "🥔"}
                  </text>
                ))}
              </g>
            )}
          </svg>
        </div>

        {selfPlay && (isExploding || passing || cpuIsHolding ? (
          <div style={{ textAlign: "center", color: "white", fontWeight: 900, fontSize: 18, minHeight: 60, textShadow: "0 2px 6px rgba(124,45,18,0.6)" }}>
            {isExploding ? "BOOM!" : passing ? "Pass it!" : <><Icon name="robot" size={20} style={{ animation: "cpuThinkPulse 1.1s ease-in-out infinite" }} /> {holder.name} has the potato. Get ready!</>}
          </div>
        ) : (
          <>
            {!showAnswer && (
              <div style={{ background: "#1A1A2E", borderRadius: 999, padding: 3, marginBottom: 10 }} role="timer" aria-label={`${qTimeLeft} seconds`}>
                <div style={{ width: `${Math.max(qTimePct, 12)}%`, background: qColor, borderRadius: 999, color: "white", fontWeight: 900, fontSize: 14, textAlign: "right", padding: "1px 10px", boxSizing: "border-box", transition: "width 1s linear" }}>{qTimeLeft}</div>
              </div>
            )}
            {selfTimeUp ? (
              <div style={{ background: "white", border: "4px solid #1A1A2E", borderRadius: 20, padding: 16, textAlign: "center", color: "#1A1A2E" }}>
                <div style={{ fontWeight: 900, fontSize: 20, color: "#B91C1C" }}><Icon name="hourglass" size={18} /> Time's up! You keep the potato.</div>
                <div style={{ fontWeight: 800, margin: "10px 0 4px" }}>{q?.prompt}</div>
                <div style={{ fontWeight: 900, fontSize: 18, color: "#15803D", marginBottom: 14 }}>{q?.answer}</div>
                <button onClick={confirmKeep} className="hp-btn" style={{ width: "100%", background: "#FCD34D", color: "#150F00", border: "3px solid #1A1A2E", borderRadius: 12, padding: 13, fontSize: 17, fontWeight: 900, fontFamily: "inherit", cursor: "pointer", boxShadow: "4px 4px 0 #1A1A2E" }}>Go on <Icon name="next" size={14} /></button>
              </div>
            ) : (
              <SelfAnswer key={`${round}-${qi}`} question={q} quick onStop={revealAnswer} onAnswered={ok => { selfPlay.onAnswer(q, ok); revealAnswer(); }} onDone={ok => { if (ok) confirmPass(); else confirmKeep(); }} />
            )}
          </>
        ))}

        {!selfPlay && <div style={{ background: "white", border: "2px solid #FED7AA", borderRadius: "16px", padding: "18px", marginBottom: "14px", boxShadow: "0 6px 20px rgba(124,45,18,0.15)" }}>
          {!showAnswer && (
            <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "14px" }}>
              <div style={{ position: "relative", width: "48px", height: "48px", flexShrink: 0 }}>
                <svg width="48" height="48" style={{ transform: "rotate(-90deg)" }}>
                  <circle cx="24" cy="24" r="20" fill="none" stroke="#E5E7EB" strokeWidth="5" />
                  <circle cx="24" cy="24" r="20" fill="none" stroke={qColor} strokeWidth="5"
                    strokeDasharray={`${2 * Math.PI * 20}`}
                    strokeDashoffset={`${2 * Math.PI * 20 * (1 - qTimePct / 100)}`}
                    strokeLinecap="round" style={{ transition: "stroke-dashoffset 1s linear,stroke 0.3s" }} />
                </svg>
                <div style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: "900", fontSize: "15px", color: qColor }}>{qTimeLeft}</div>
              </div>
              <div style={{ flex: 1, fontWeight: "700", color: "#374151", fontSize: "13px" }}>
                <TeamIcon team={holder} /> <strong>{holder.name}</strong> {cpuIsHolding ? "is thinking…" : "— answer now!"}<br />
                <span style={{ color: cpuIsHolding ? "#7C2D12" : qColor, fontSize: "12px", display: "inline-flex", alignItems: "center", gap: "4px" }}>
                  {cpuIsHolding
                    ? <><Icon name="robot" size={11} style={{ animation: "cpuThinkPulse 1.1s ease-in-out infinite" }} /> Still deciding — it will pass when ready</>
                    : qTimeLeft > 6 ? <><Icon name="clock" size={11} /> Take your time…</> : qTimeLeft > 3 ? <><Icon name="bolt" size={11} /> Hurry!</> : <><span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "#EF4444", display: "inline-block" }} /> Last seconds!</>}
                </span>
              </div>
            </div>
          )}
          <div style={{ fontWeight: "900", fontSize: "clamp(17px,3vw,22px)", color: "#1E1B4B", lineHeight: 1.5, textAlign: "center", marginBottom: (showSpanish && q?.spanish) || showAnswer ? "10px" : "0" }}>
            {q?.prompt}
          </div>
          {showSpanish && q?.spanish && (
            <div style={{ textAlign: "center", marginBottom: showAnswer ? "10px" : "0" }}>
              <span style={{ display: "inline-block", background: "#FEF9C3", border: "1px solid #FCD34D", borderRadius: "8px", padding: "4px 12px", fontSize: "13px", fontWeight: "700", color: "#92400E" }}>
                🇪🇸 {q.spanish}
              </span>
            </div>
          )}
          {showAnswer && (
            <div style={{ position: "relative", background: "#F0F9FF", border: "2px solid #0EA5E9", borderRadius: "10px", padding: "10px 14px", marginTop: "4px", textAlign: "center" }}>
              <div style={{ position: "absolute", top: "8px", right: "8px" }}>
                <FlagPromptButton gameId="hotpotato" questionData={q} />
              </div>
              <div style={{ fontSize: "11px", fontWeight: "800", color: "#0369A1", marginBottom: "4px", textTransform: "uppercase", letterSpacing: "0.06em", display: "flex", alignItems: "center", justifyContent: "center", gap: "4px" }}><Icon name="idea" size={11} /> Expected answer</div>
              <div style={{ fontWeight: "800", color: "#0C4A6E", fontSize: "16px" }}>{q?.answer}</div>
            </div>
          )}
        </div>}

        {selfPlay ? null : !showAnswer ? (
          <button onClick={revealAnswer} className="hp-btn" style={{ width: "100%", background: "white", color: "#4338CA", border: "3px solid #1A1A2E", borderRadius: "12px", padding: "13px", fontSize: "15px", fontWeight: "800", cursor: "pointer", boxShadow: "3px 3px 0 #1A1A2E" }}>
            <Icon name="eye" size={14} /> Reveal answer early
          </button>
        ) : (
          <div style={{ display: "flex", gap: "10px" }}>
            <button onClick={confirmPass} className="hp-btn" style={{ flex: 1, background: "#22C55E", color: "white", border: "3px solid #1A1A2E", borderRadius: "12px", padding: "14px 8px", fontSize: "14px", fontWeight: "900", cursor: "pointer", boxShadow: "4px 4px 0 #1A1A2E" }}>
              <Icon name="check" size={13} /> Answered in time<br /><span style={{ fontSize: "12px", opacity: 0.85, display: "inline-flex", alignItems: "center", gap: "3px" }}>Pass potato <Icon name="next" size={11} /></span>
            </button>
            <button onClick={confirmKeep} className="hp-btn" style={{ flex: 1, background: "#EF4444", color: "white", border: "3px solid #1A1A2E", borderRadius: "12px", padding: "14px 8px", fontSize: "14px", fontWeight: "900", cursor: "pointer", boxShadow: "4px 4px 0 #1A1A2E" }}>
              <Icon name="close" size={12} /> Too slow / wrong<br /><span style={{ fontSize: "12px", opacity: 0.85, display: "inline-flex", alignItems: "center", gap: "3px" }}>Keep potato <Icon name="potato" size={12} /></span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
