import { useState, useRef, useCallback, useEffect } from "react";
import { TeamIcon, MASCOT_ICON_BY_EMOJI } from "../shared/TeamIcon";
import { MascotIcon } from "../shared/MascotArt";
import { Icon, type IconName } from "../shared/Icon";
import type { GameProps } from "../../types";
import { useTurnTimer } from "../../hooks/useTurnTimer";
import { TurnTimerBar } from "../shared/TurnTimerBar";
import { teamsGridCols, GAME_MODES, GAME_ICONS } from "../../data/constants";
import { denseRank } from "../../utils/ranking";
import { RankBadge } from "../shared/RankBadge";
import { GameTitle, GameSteps } from "../shared/GameStart";
import { darkStart } from "../shared/startColors";
import { SelfAnswer } from "../solo/SelfAnswer";
import { useSelfFinish } from "../../hooks/useSelfFinish";
import { HowToPlayBar } from "../shared/HowToPlayModal";
import { FlagPromptButton } from "../shared/FlagPromptButton";
import { playSound } from "../../lib/sounds";
import { setMusicGame, stopMusic } from "../../lib/music";

const GM = GAME_MODES.find(g => g.id === "cards")!;

const AMBIENT_BITS = Array.from({ length: 12 }, (_, i) => ({
  left: (i * 37) % 100,
  top: (i * 29) % 90,
  size: 14 + (i % 4) * 4,
  dur: 5 + (i % 5),
  delay: (i % 6) * 0.5,
  iconName: (["balloon", "tent", "sparkle", "popcorn", "sparkle", "party"] as const satisfies readonly IconName[])[i % 6],
}));

const STYLE_TAG = (
  <style>{`
    @keyframes csDrift{0%{transform:translateY(0) rotate(0deg);opacity:0.18}50%{opacity:0.4}100%{transform:translateY(-44px) rotate(14deg);opacity:0.18}}
    @keyframes csSpotlightSweep{0%{transform:rotate(-38deg)}50%{transform:rotate(38deg)}100%{transform:rotate(-38deg)}}
    @keyframes csMarquee{0%,100%{opacity:0.55}50%{opacity:1}}
    @keyframes csStarPulse{0%,100%{transform:scale(1);filter:brightness(1)}50%{transform:scale(1.12);filter:brightness(1.3)}}
    @keyframes csRevealPop{0%{transform:scale(0.85);opacity:0}60%{transform:scale(1.05)}100%{transform:scale(1);opacity:1}}
    .cs-btn:hover:not(:disabled){filter:brightness(1.1)}
    .cs-btn:active:not(:disabled){transform:translate(4px,4px) !important;box-shadow:0 0 0 #1A1A2E !important}
    .cs-card:hover{filter:brightness(1.1)}
  `}</style>
);

function AmbientBackdrop() {
  return (
    <div style={{ position: "absolute", inset: 0, pointerEvents: "none", overflow: "hidden" }}>
      {AMBIENT_BITS.map((b, i) => (
        <div key={i} style={{ position: "absolute", left: `${b.left}%`, top: `${b.top}%`, color: "#FCD34D", opacity: 0.6, animation: `csDrift ${b.dur}s ease-in-out infinite ${b.delay}s` }}><Icon name={b.iconName} size={b.size} /></div>
      ))}
    </div>
  );
}

function SpotlightBackdrop() {
  return (
    <div style={{ position: "absolute", inset: 0, pointerEvents: "none", overflow: "hidden", display: "flex", justifyContent: "center" }}>
      <div style={{
        position: "absolute", top: "-120px", left: "50%", width: "10px", height: "480px", transformOrigin: "top center",
        background: "linear-gradient(180deg,rgba(253,224,71,0.28),transparent 75%)",
        clipPath: "polygon(48% 0%, 52% 0%, 100% 100%, 0% 100%)",
        animation: "csSpotlightSweep 6s ease-in-out infinite",
      }} />
    </div>
  );
}

// Slot index maps directly to a 2x2 grid quadrant (see slotPos below) — used to give each card a
// callable position label ("TOP LEFT" etc.) so students can shout out which one they want without
// pointing, even mid-shuffle since the label follows whichever card currently occupies that slot.
// Playing alone: how long each swap takes, compared with the classroom speed.
const SELF_PACE = { easy: 1.5, medium: 1.15, hard: 0.85 };

const SLOT_LABELS = ["TOP LEFT", "TOP RIGHT", "BOTTOM LEFT", "BOTTOM RIGHT"];

// Diagonal big-top canvas stripes — a subtle, low-opacity texture layer.
const TENT_STRIPES: React.CSSProperties = {
  position: "absolute", inset: 0, pointerEvents: "none",
  background: "repeating-linear-gradient(115deg, rgba(255,251,235,0.05) 0px, rgba(255,251,235,0.05) 26px, transparent 26px, transparent 52px)",
};

// What "Save & Exit" snapshots and "Resume" restores — which round we're on and the running
// per-team tallies (star hits, correct answers) that carry the final results screen. Deliberately
// excludes in-round card positions/picks: resuming redraws a fresh set of cards for the same
// round and starts it from "preview", rather than trying to replay a shuffle/pick in progress.
type CardShuffleSnapshot = {
  roundCount: number;
  starHitsByTeam: Record<string | number, number>;
  correctByTeam: Record<string | number, number>;
  gameScoreByTeam: Record<string | number, number>;
};

function validateCardShuffleSnapshot(raw: unknown): CardShuffleSnapshot | undefined {
  const s = raw as Partial<CardShuffleSnapshot> | null | undefined;
  if (!s || typeof s.roundCount !== "number" || s.roundCount < 0) return undefined;
  return { roundCount: s.roundCount, starHitsByTeam: s.starHitsByTeam ?? {}, correctByTeam: s.correctByTeam ?? {}, gameScoreByTeam: s.gameScoreByTeam ?? {} };
}

const START_COLORS = darkStart("#FCD34D", "#FEE2E2", { panel: "rgba(0,0,0,0.28)" });

export function CardShuffleGame({ questions, teams, onUpdateScore, onEnd, forceFinalRef, serializeStateRef, initialGameState, selfPlay }: GameProps) {
  const resumed = useRef(validateCardShuffleSnapshot(initialGameState)).current;
  const TURN_SECONDS = 25;
  const NUM_CARDS = 4;
  const CARD_W = 130;
  const CARD_H = 170;
  const COL_GAP = 18;
  const ROW_GAP = 18;
  const slotPos = (slot: number) => ({ x: (slot % 2) * (CARD_W + COL_GAP), y: Math.floor(slot / 2) * (CARD_H + ROW_GAP) });
  const GRID_W = 2 * CARD_W + COL_GAP;
  const GRID_H = 2 * CARD_H + ROW_GAP;

  const shuffledQs = useRef([...questions].sort(() => Math.random() - 0.5)).current;

  const buildRound = useCallback((roundIdx: number) => {
    const start = roundIdx * NUM_CARDS;
    const pool = Array.from({ length: NUM_CARDS }, (_, i) => shuffledQs[(start + i) % shuffledQs.length]);
    const starIdx = Math.floor(Math.random() * NUM_CARDS);
    return pool.map((q, i) => ({ cid: i, isStar: i === starIdx, question: q, task: q.task || q.question || q.word || String(q) }));
  }, [shuffledQs]);

  const [roundCount, setRoundCount] = useState(() => resumed?.roundCount ?? 0);
  const [cards, setCards] = useState(() => buildRound(resumed?.roundCount ?? 0));
  const [cardSlots, setCardSlots] = useState([0, 1, 2, 3]);
  const [cardPos, setCardPos] = useState(() => [0, 1, 2, 3].map(slotPos));
  // A resumed game skips the intro and drops straight into "preview" for a freshly-drawn round.
  const [phase, setPhase] = useState<"intro" | "preview" | "shuffling" | "picking" | "answering" | "reveal" | "final">(() => resumed || selfPlay ? "preview" : "intro");

  useEffect(() => {
    if (phase === "final") { playSound("roundComplete"); stopMusic(); }
  }, [phase]);
  // Reuses only a tension track (see GAME_OVERRIDES in lib/music.ts) — Card Shuffle's core loop
  // (picking a face-down slot under time pressure) *is* the tension moment, so that's the only
  // context worth a custom Suno track; brief reveal/scoring windows keep the shared gameplay track.
  useEffect(() => {
    setMusicGame("cards");
    return () => setMusicGame(null);
  }, []);

  useEffect(() => {
    if (!forceFinalRef) return;
    forceFinalRef.current = phase === "final" ? null : () => { setPhase("final"); return true; };
    return () => { if (forceFinalRef) forceFinalRef.current = null; };
  }, [forceFinalRef, phase]);

  const [teamPicks, setTeamPicks] = useState<Record<string | number, { cardIdx: number, slot: number, correct: boolean }>>({});
  // Running per-team tallies across every round — teamPicks itself resets each round, so this is
  // what needs to survive to the final results screen.
  const [starHitsByTeam, setStarHitsByTeam] = useState<Record<string | number, number>>(() => resumed?.starHitsByTeam ?? {});
  const [correctByTeam, setCorrectByTeam] = useState<Record<string | number, number>>(() => resumed?.correctByTeam ?? {});
  // Points earned in THIS game only — team.score is the cross-game running total, so the final
  // screen ranking by it declared whoever was ahead overall the "star of the show" even when
  // another team scored more here.
  const [gameScoreByTeam, setGameScoreByTeam] = useState<Record<string | number, number>>(() => resumed?.gameScoreByTeam ?? {});

  useEffect(() => {
    if (!serializeStateRef) return;
    serializeStateRef.current = (): CardShuffleSnapshot => ({ roundCount, starHitsByTeam, correctByTeam, gameScoreByTeam });
    return () => { if (serializeStateRef) serializeStateRef.current = null; };
  }, [serializeStateRef, roundCount, starHitsByTeam, correctByTeam, gameScoreByTeam]);

  const [answeringTeamIdx, setAnsweringTeamIdx] = useState(0);
  const [showAns, setShowAns] = useState(false);
  const [transitioning, setTransitioning] = useState(false);
  const slotsRef = useRef([0, 1, 2, 3]);

  const slotToCard = (slot: number) => slotsRef.current.findIndex(s => s === slot);

  const animateSwap = (cA: number, cB: number, duration: number) => new Promise<void>(resolve => {
    const posA = slotPos(slotsRef.current[cB]);
    const posB = slotPos(slotsRef.current[cA]);
    setTransitioning(true);
    setCardPos(prev => {
      const next = [...prev];
      next[cA] = posA;
      next[cB] = posB;
      return next;
    });
    setTimeout(() => {
      const newSlots = [...slotsRef.current];
      [newSlots[cA], newSlots[cB]] = [newSlots[cB], newSlots[cA]];
      slotsRef.current = newSlots;
      setCardSlots([...newSlots]);
      setTransitioning(false);
      resolve();
    }, duration);
  });

  // Round-by-round escalation, not a random pick every time — teacher feedback live in class: the
  // old version picked one of 4 fixed "styles" at random each round with zero tie to round number,
  // so round 1 could land on the most chaotic preset purely by chance and the final round on the
  // mildest one. Nothing was actually "starting approachable and getting crazier" the way the game
  // wants to feel. `round` is 0-indexed (round 1 = 0); `t` is 0 on round 1 and 1 on the final round,
  // and every tier's swap COUNT and DURATION is interpolated between an easy and a chaotic endpoint
  // across that range — round 1 is almost entirely slow/medium swaps (genuinely trackable by eye),
  // the final round is dominated by fast/blur swaps at a quicker pace than before. Small ±1 jitter
  // keeps repeat plays of the same round from feeling identical without ever letting an early round
  // out-chaos a later one.
  const buildShuffleSequence = (round: number) => {
    const allPairs = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]];
    const rng = () => Math.random();
    const t = maxRounds > 1 ? round / (maxRounds - 1) : 0;
    const lerp = (a: number, b: number) => Math.round(a + (b - a) * t);
    const jitter = () => Math.floor(rng() * 3) - 1; // -1, 0, or 1

    const pace = selfPlay ? SELF_PACE[selfPlay.level] : 1;
    const slowDur = lerp(620, 500) * pace;
    const medDur = lerp(380, 300) * pace;
    const fastDur = lerp(280, 150) * pace;
    const blurDur = lerp(160, 85) * pace;

    const slowCount = Math.max(1, lerp(6, 2) + jitter());
    const medCount = Math.max(1, lerp(4, 2) + jitter());
    const fastCount = Math.max(0, lerp(1, 6) + jitter());
    const blurCount = Math.max(0, lerp(0, 9) + jitter());

    const pickPair = (exclude: number[] | null) => {
      const choices = allPairs.filter(p => !exclude || !(p[0] === exclude[0] && p[1] === exclude[1]));
      return choices[Math.floor(rng() * choices.length)];
    };

    const maybeCycle = (count: number, dur: number) => {
      const seq: number[][] = [], durs: number[] = [];
      let last: number[] | null = null;
      for (let i = 0; i < count; i++) {
        if (rng() < 0.3 && i < count - 1) {
          const p1 = pickPair(last);
          const p2 = pickPair(p1);
          seq.push(p1, p2); durs.push(dur, dur); i++; last = p2;
        } else {
          const p = pickPair(last); seq.push(p); durs.push(dur); last = p;
        }
      }
      return { seq, durs };
    };

    const slow = maybeCycle(slowCount, slowDur);
    const medium = maybeCycle(medCount, medDur);
    const fast = maybeCycle(fastCount, fastDur);
    const blur = maybeCycle(blurCount, blurDur);

    const addBurst = rng() < 0.5;
    const burstPos = Math.floor(rng() * medium.seq.length);

    const seq = [...slow.seq, ...medium.seq, ...fast.seq, ...blur.seq];
    const dur = [...slow.durs, ...medium.durs, ...fast.durs, ...blur.durs];
    const pauseAfter = [...slow.durs.map(d => d >= 500), ...medium.durs.map((_, i) => addBurst && i === burstPos), ...fast.durs.map(() => false), ...blur.durs.map(() => false)];

    return { seq, dur, pauseAfter };
  };

  const runShuffle = async () => {
    playSound("cards");
    setPhase("shuffling");
    slotsRef.current = [0, 1, 2, 3];
    setCardSlots([0, 1, 2, 3]);
    setCardPos([0, 1, 2, 3].map(slotPos));
    await new Promise(r => setTimeout(r, 500));
    const { seq, dur, pauseAfter } = buildShuffleSequence(roundCount);
    for (let i = 0; i < seq.length; i++) {
      const [cA, cB] = seq[i];
      await animateSwap(cA, cB, dur[i]);
      if (pauseAfter[i]) await new Promise(r => setTimeout(r, 90 + Math.random() * 80));
    }
    setPhase("picking");
    setAnsweringTeamIdx(0);
  };

  const advanceAnsweringTeam = useCallback(() => {
    const nextIdx = answeringTeamIdx + 1;
    if (nextIdx >= teams.length) setPhase("reveal");
    else { setAnsweringTeamIdx(nextIdx); setShowAns(false); }
  }, [answeringTeamIdx, teams.length]);

  // A team that lets the pick-timer run out gets exactly one free retry per game — same team,
  // fresh full-length timer, no turn lost — before a second miss actually costs them the turn.
  // Always shown explicitly (see the timeoutNotice screen below) so a turn never just vanishes
  // with no warning.
  const retryUsedRef = useRef<Set<string | number>>(new Set());
  const [retryTick, setRetryTick] = useState(0);
  const [timeoutNotice, setTimeoutNotice] = useState<{ teamId: string | number; retried: boolean } | null>(null);

  const handlePickTimeout = useCallback(() => {
    const team = teams[answeringTeamIdx];
    const alreadyUsed = retryUsedRef.current.has(team.id);
    if (!alreadyUsed) retryUsedRef.current.add(team.id);
    setTimeoutNotice({ teamId: team.id, retried: !alreadyUsed });
  }, [teams, answeringTeamIdx]);

  const dismissTimeoutNotice = () => {
    const retried = timeoutNotice?.retried;
    setTimeoutNotice(null);
    if (retried) setRetryTick(t => t + 1);
    else advanceAnsweringTeam();
  };

  const { timeLeft, stop, reset: resetTimer } = useTurnTimer(
    TURN_SECONDS,
    phase === "picking" && !timeoutNotice,
    handlePickTimeout,
    `${answeringTeamIdx}-${retryTick}`
  );

  const pickSlot = (slot: number) => {
    const currentTeam = teams[answeringTeamIdx];
    if (phase !== "picking" || teamPicks[currentTeam.id]) return;
    const cardIdx = slotToCard(slot);
    stop();
    setTeamPicks(p => ({ ...p, [currentTeam.id]: { cardIdx, slot, correct: false } }));
    setPhase("answering");
  };

  const resolveAnswer = (correct: boolean) => {
    const currentTeam = teams[answeringTeamIdx];
    setTeamPicks(p => ({ ...p, [currentTeam.id]: { ...p[currentTeam.id], correct } }));
    setShowAns(false);
    const nextIdx = answeringTeamIdx + 1;
    if (nextIdx >= teams.length) setPhase("reveal");
    else { setAnsweringTeamIdx(nextIdx); setPhase("picking"); resetTimer(); }
  };

  const hasScored = useRef(false);
  useEffect(() => {
    if (phase !== "reveal" || hasScored.current) return;
    hasScored.current = true;
    teams.forEach(t => {
      const pick = teamPicks[t.id];
      if (!pick) return;
      if (cards[pick.cardIdx]?.isStar && pick.correct) {
        onUpdateScore(t.id, 120);
        setStarHitsByTeam(prev => ({ ...prev, [t.id]: (prev[t.id] ?? 0) + 1 }));
        setCorrectByTeam(prev => ({ ...prev, [t.id]: (prev[t.id] ?? 0) + 1 }));
        setGameScoreByTeam(prev => ({ ...prev, [t.id]: (prev[t.id] ?? 0) + 120 }));
      } else if (!cards[pick.cardIdx]?.isStar && pick.correct) {
        onUpdateScore(t.id, 30);
        setCorrectByTeam(prev => ({ ...prev, [t.id]: (prev[t.id] ?? 0) + 1 }));
        setGameScoreByTeam(prev => ({ ...prev, [t.id]: (prev[t.id] ?? 0) + 30 }));
      }
    });
  }, [phase, teams, teamPicks, cards, onUpdateScore]);

  useEffect(() => { if (phase === "preview") hasScored.current = false; }, [phase]);

  // Caps at 5 rounds, or fewer if there isn't enough content for 5 — matches the "Round X/Y"
  // display below exactly, so the game actually ends when that counter says it should.
  const maxRounds = Math.min(5, Math.floor(questions.length / NUM_CARDS)) || 5;

  const nextRound = () => {
    const next = roundCount + 1;
    if (next >= maxRounds) { setPhase("final"); return; }
    const newCards = buildRound(next);
    setCards(newCards);
    slotsRef.current = [0, 1, 2, 3];
    setCardSlots([0, 1, 2, 3]);
    setCardPos([0, 1, 2, 3].map(slotPos));
    setTeamPicks({});
    setAnsweringTeamIdx(0);
    setShowAns(false);
    setRoundCount(next);
    setPhase("preview");
  };

  useSelfFinish(selfPlay, phase === "final", () => {
    const stars = starHitsByTeam[teams[0].id] ?? 0;
    return { won: stars * 2 >= maxRounds, headline: stars === 0 ? "The show is over!" : `You won ${stars} ${stars === 1 ? "star" : "stars"}!`, result: `You got ${gameScoreByTeam[teams[0].id] ?? 0} points in ${maxRounds} rounds.` };
  });

  const currentTeam = teams[answeringTeamIdx];
  const myPickSlot = phase === "answering" ? teamPicks[currentTeam?.id]?.slot : undefined;
  const pickedCard = myPickSlot !== undefined ? cards[slotToCard(myPickSlot)] : null;

  const arenaStyle: React.CSSProperties = {
    margin: "-20px", padding: "20px", borderRadius: "20px", position: "relative", overflow: "hidden",
    background: "radial-gradient(ellipse at 50% -10%,#DC2626 0%,#7F1D1D 48%,#2A0505 100%)",
  };

  // How to Play video: shared/HowToPlayModal.tsx — if this intro's rules change, the video (Desktop\classcade-videos) needs a re-make.
  if (phase === "intro") return (
    <div style={{ ...arenaStyle, textAlign: "center" }}>
      <AmbientBackdrop />
      <div style={TENT_STRIPES} />
      {STYLE_TAG}
      <div style={{ position: "relative", zIndex: 1 }}>
        <GameTitle icon="tent" name="Card Shuffle" colors={START_COLORS} />
        <GameSteps
          colors={START_COLORS}
          note={<>The shuffle gets faster every round.</>}
          steps={[
            { title: "Watch", body: "Four cards. One hides a star. Watch it while they shuffle." },
            { title: "Pick", body: "Each team picks a card." },
            { title: "Speak", body: "Do the speaking task. The star card is worth 120 points, any other card 30." },
          ]}
        />
        <HowToPlayBar gameId={GM.id} gameName={GM.name} gameIcon={GAME_ICONS[GM.id]} accentColor={GM.color} />
        <div style={{ display: "flex", gap: "10px", justifyContent: "center", flexWrap: "wrap", marginBottom: "24px" }}>
          {teams.map(t => (<div key={t.id} style={{ background: t.color.dark, border: "2px solid #1A1A2E", boxShadow: "3px 3px 0 #1A1A2E", borderRadius: "14px", padding: "10px 18px", fontWeight: "800", fontSize: "14px", color: "white", display: "flex", alignItems: "center", gap: "6px" }}><TeamIcon team={t} color="white" /> {t.name}</div>))}
        </div>
        <button onClick={() => setPhase("preview")} className="cs-btn" style={{ display: "inline-flex", alignItems: "center", gap: "8px", background: "#FCD34D", color: "#450A0A", border: "3px solid #1A1A2E", borderRadius: "16px", padding: "16px 48px", fontSize: "19px", fontWeight: "900", cursor: "pointer", boxShadow: "6px 6px 0 #1A1A2E" }}>
          <Icon name="tent" size={20} /> Step Right Up!
        </button>
      </div>
    </div>
  );

  if (phase === "final") {
    // Dense rank on points earned in THIS game (gameScoreByTeam), not team.score (the cross-game
    // running total) — two teams tied for top billing both get gold instead of an arbitrary
    // array-order winner.
    const ranking = denseRank(teams, t => gameScoreByTeam[t.id] ?? 0).sort((a, b) => b.value - a.value);
    const winners = ranking.filter(r => r.rank === 0);
    const isTie = winners.length > 1;
    const headline = isTie
      ? `${winners.map(w => w.item.name).join(" & ")} tied for the star of the show!`
      : `${winners[0]?.item.name} stole the show!`;
    return (
      <div style={{ ...arenaStyle, textAlign: "center" }}>
        <AmbientBackdrop />
        <div style={TENT_STRIPES} />
        {STYLE_TAG}
        <div style={{ position: "relative", zIndex: 1 }}>
          <div style={{ marginBottom: "6px" }}><Icon name="tent" size={44} color="#FCD34D" /></div>
          <div style={{ fontWeight: "900", fontSize: "22px", color: "#FCD34D", marginBottom: "16px" }}>{headline}</div>
          <div style={{ display: "grid", gridTemplateColumns: teamsGridCols(teams.length), gap: "10px", margin: "0 auto 20px", maxWidth: "760px" }}>
            {ranking.map(({ item: t, rank, value }) => (
              <div key={t.id} style={{ background: t.color.dark, border: "2px solid #1A1A2E", boxShadow: "4px 4px 0 #1A1A2E", borderRadius: "14px", padding: "12px" }}>
                <div><RankBadge rank={rank} size={22} /></div>
                <div style={{ fontWeight: "800", color: "white", fontSize: "14px", marginTop: "4px" }}><TeamIcon team={t} /> {t.name}</div>
                <div style={{ color: "#FCD34D", fontWeight: "900", fontSize: "16px", marginTop: "4px" }}>{value} pts</div>
                <div style={{ fontSize: "11px", color: "#FEF3C7", fontWeight: "700", marginTop: "4px", display: "flex", alignItems: "center", justifyContent: "center", gap: "3px" }}>{correctByTeam[t.id] ?? 0} correct · <Icon name="star" size={10} /> {starHitsByTeam[t.id] ?? 0} star{(starHitsByTeam[t.id] ?? 0) === 1 ? "" : "s"}</div>
              </div>
            ))}
          </div>
          <button onClick={onEnd} className="cs-btn" style={{ display: "inline-flex", alignItems: "center", gap: "8px", background: "#FCD34D", color: "#450A0A", border: "3px solid #1A1A2E", borderRadius: "14px", padding: "14px 32px", fontSize: "16px", fontWeight: "900", cursor: "pointer", boxShadow: "5px 5px 0 #1A1A2E" }}><Icon name="checkeredFlag" size={18} /> End Game</button>
        </div>
      </div>
    );
  }

  if (timeoutNotice) {
    const noticeTeam = teams.find(t => t.id === timeoutNotice.teamId)!;
    return (
      <div style={{ ...arenaStyle, textAlign: "center" }}>
        <AmbientBackdrop />
        <div style={TENT_STRIPES} />
        {STYLE_TAG}
        <div style={{ position: "relative", zIndex: 1 }}>
          <div style={{ background: "#450A0A", border: "4px solid #1A1A2E", boxShadow: "6px 6px 0 #1A1A2E", borderRadius: "20px", padding: "28px 24px", marginBottom: "20px", color: "white", maxWidth: "480px", margin: "0 auto 20px" }}>
            <div style={{ marginBottom: "10px" }}><Icon name="clock" size={36} /></div>
            <div style={{ fontWeight: "900", fontSize: "19px", marginBottom: "10px", color: "#FCD34D" }}><TeamIcon team={noticeTeam} /> {noticeTeam.name} ran out of time!</div>
            <div style={{ fontSize: "15px", lineHeight: 1.6, opacity: 0.95 }}>
              {timeoutNotice.retried ? "That's your one free retry for this game — watch the clock this time!" : "You've already used your free retry this game — the turn moves on."}
            </div>
          </div>
          <button onClick={dismissTimeoutNotice} className="cs-btn" style={{ display: "inline-flex", alignItems: "center", gap: "8px", background: "#FCD34D", color: "#450A0A", border: "3px solid #1A1A2E", borderRadius: "16px", padding: "16px 48px", fontSize: "19px", fontWeight: "900", cursor: "pointer", boxShadow: "6px 6px 0 #1A1A2E" }}>
            {timeoutNotice.retried ? <><Icon name="refresh" size={18} /> Try Again!</> : <><Icon name="next" size={18} /> {selfPlay ? "Go on" : "Next Team"}</>}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={arenaStyle}>
      <AmbientBackdrop />
      <div style={TENT_STRIPES} />
      {(phase === "shuffling" || phase === "preview") && <SpotlightBackdrop />}
      {STYLE_TAG}
      <div style={{ position: "relative", zIndex: 1 }}>
        <div style={{ background: "#B91C1C", border: "3px solid #1A1A2E", borderRadius: "14px", padding: "10px 16px", marginBottom: "14px", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px", boxShadow: "4px 4px 0 #1A1A2E" }}>
          <span style={{ color: "white", fontWeight: "900", fontSize: "16px", textShadow: "0 1px 3px rgba(0,0,0,0.4)", display: "inline-flex", alignItems: "center", gap: "6px" }}>
            <Icon name="tent" size={15} /> Round {roundCount + 1}/{maxRounds} —{" "}
            {phase === "preview" && <><Icon name="star" size={14} /> Remember which card is the star — then we shuffle!</>}
            {phase === "shuffling" && <><Icon name="eye" size={14} /> Watch carefully — track the star!</>}
            {phase === "picking" && <><TeamIcon team={currentTeam} color="white" /> {currentTeam.name} — step right up and pick a card!</>}
            {phase === "answering" && <><TeamIcon team={currentTeam} color="white" /> {currentTeam.name} — {selfPlay ? "answer to win the card!" : "the crowd awaits your performance!"}</>}
            {phase === "reveal" && <><Icon name="party" size={14} /> Ta-da! Time for the big reveal!</>}
          </span>
          {phase === "picking" && <TurnTimerBar timeLeft={timeLeft} totalSeconds={TURN_SECONDS} />}
        </div>

        <div style={{ display: selfPlay && phase === "answering" ? "none" : undefined, position: "relative", height: `${GRID_H}px`, width: `${GRID_W}px`, margin: "0 auto", marginBottom: "16px" }}>
          {cards.map((card, cardIdx) => {
            const pos = cardPos[cardIdx];
            const slot = cardSlots[cardIdx];
            const isPickedSlot = myPickSlot === slot || (phase === "reveal" && teams.some(t => teamPicks[t.id]?.slot === slot));
            const pickerTeams = phase === "reveal" ? teams.filter(t => teamPicks[t.id]?.slot === slot) : [];
            const transitionMs = transitioning ? (phase === "shuffling" ? 75 : 130) : 340;
            const revealed = phase === "reveal";

            return (
              <div key={card.cid} style={{ position: "absolute", top: `${pos.y}px`, left: `${pos.x}px`, width: `${CARD_W}px`, height: `${CARD_H}px`, transition: `left ${transitionMs}ms ease-in-out, top ${transitionMs}ms ease-in-out`, zIndex: isPickedSlot ? 2 : 1 }}>
                <div
                  onClick={() => phase === "picking" && !transitioning && pickSlot(slot)}
                  className="cs-card"
                  style={{
                    width: "100%", height: "100%", borderRadius: "14px",
                    background: revealed ? (card.isStar ? "linear-gradient(160deg,#FDE68A,#F59E0B)" : "linear-gradient(160deg,#FFFBEB,#FEF3C7)") : "radial-gradient(circle at 50% 35%,#DC2626,#7F1D1D 75%)",
                    border: `3px solid ${isPickedSlot && !revealed ? "#22C55E" : revealed ? (card.isStar ? "#F59E0B" : "#D97706") : "#450A0A"}`,
                    display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
                    cursor: phase === "picking" && !transitioning ? "pointer" : "default", boxSizing: "border-box", padding: "10px 8px", position: "relative", userSelect: "none",
                    boxShadow: revealed && card.isStar ? "0 0 24px rgba(245,158,11,0.7)" : "0 4px 10px rgba(0,0,0,0.35)",
                    animation: revealed ? "csRevealPop 0.35s ease-out" : "none",
                  }}
                >
                  {phase === "preview" && (
                    <>{card.isStar ? <div style={{ animation: "csStarPulse 1.1s ease-in-out infinite" }}><Icon name="star" size={56} color="#FCD34D" /></div> : <div style={{ opacity: 0.35 }}><Icon name="tent" size={30} /></div>}</>
                  )}
                  {(phase === "shuffling" || phase === "picking" || phase === "answering") && (
                    <>
                      <div style={{ opacity: 0.4 }}><Icon name="tent" size={30} /></div>
                      {phase !== "shuffling" && (
                        <div style={{ position: "absolute", bottom: "8px", fontSize: "12px", fontWeight: "900", color: "#FCD34D", letterSpacing: "0.02em", textAlign: "center" }}>{SLOT_LABELS[slot]}</div>
                      )}
                    </>
                  )}
                  {revealed && (
                    <>
                      {card.isStar && <div style={{ marginBottom: "4px" }}><Icon name="star" size={32} color="#B91C1C" /></div>}
                      <div style={{ fontSize: "10px", fontWeight: "800", color: card.isStar ? "#450A0A" : "#78350F", textAlign: "center", lineHeight: 1.4, padding: "0 4px" }}>{selfPlay ? !card.isStar && <Icon name="tent" size={30} /> : card.task}</div>
                      {pickerTeams.length > 0 && (
                        <div style={{ position: "absolute", top: "-10px", right: "-10px", display: "flex", flexDirection: "column", gap: "2px" }}>
                          {pickerTeams.map(t => {
                            const iconName = t.mascot ? MASCOT_ICON_BY_EMOJI[t.mascot] : undefined;
                            return (
                              <div key={t.id} style={{ width: "20px", height: "20px", borderRadius: "50%", background: t.color.bg, border: "2px solid white", display: "flex", alignItems: "center", justifyContent: "center", fontSize: iconName ? undefined : "10px", fontWeight: "900", color: "white" }}>
                                {iconName ? <MascotIcon name={iconName} size={16} /> : t.name[0]}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </>
                  )}
                </div>
                {revealed && pickerTeams.length > 0 && (
                  <div style={{ position: "absolute", left: "5px", right: "5px", bottom: "5px" }}>
                    {pickerTeams.map(t => {
                      const pick = teamPicks[t.id];
                      const won = card.isStar && pick.correct;
                      const partial = !card.isStar && pick.correct;
                      return (
                        <div key={t.id} style={{ background: won ? "#15803D" : partial ? "#1D4ED8" : "#B91C1C", borderRadius: "8px", padding: "3px 4px", marginTop: "3px", textAlign: "center", fontSize: "11px", fontWeight: "800", color: "white", display: "flex", alignItems: "center", justifyContent: "center", gap: "3px" }}>
                          {t.name}: {won ? <><Icon name="star" size={10} /> +120</> : partial ? "+30" : "0"}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {phase === "preview" && (
          <div style={{ textAlign: "center", marginTop: "20px" }}>
            <p style={{ color: "#FEF3C7", fontWeight: "700", fontSize: "14px", marginBottom: "10px", animation: "csMarquee 1.6s ease-in-out infinite" }}>One card has a <strong style={{ color: "#FCD34D", display: "inline-flex", alignItems: "center", gap: "3px" }}><Icon name="star" size={12} /> star</strong> — remember which one!</p>
            <button onClick={runShuffle} className="cs-btn" style={{ display: "inline-flex", alignItems: "center", gap: "8px", background: "#FCD34D", color: "#450A0A", border: "3px solid #1A1A2E", borderRadius: "14px", padding: "14px 36px", fontSize: "17px", fontWeight: "900", cursor: "pointer", boxShadow: "5px 5px 0 #1A1A2E" }}><Icon name="shuffle" size={18} /> Shuffle!</button>
          </div>
        )}

        {phase === "picking" && (
          <div style={{ background: "rgba(255,255,255,0.08)", border: `3px solid ${currentTeam.color.bg}`, borderRadius: "14px", padding: "14px", textAlign: "center", marginTop: "8px" }}>
            <div style={{ fontWeight: "900", fontSize: "16px", color: "white", marginBottom: "4px" }}>{currentTeam.name} — pick a card to get your {selfPlay ? "question" : "task"}!</div>
          </div>
        )}

        {selfPlay && phase === "answering" && pickedCard && (
          <SelfAnswer key={roundCount} question={pickedCard.question} onAnswered={ok => selfPlay.onAnswer(pickedCard.question, ok)} onDone={resolveAnswer} />
        )}
        {!selfPlay && phase === "answering" && pickedCard && (
          <div style={{ marginTop: "8px" }}>
            <div style={{ position: "relative", background: "#FEF3C7", border: "3px solid #1A1A2E", boxShadow: "4px 4px 0 #1A1A2E", borderRadius: "16px", padding: "20px", textAlign: "center", marginBottom: "14px" }}>
              <div style={{ position: "absolute", top: "10px", right: "10px" }}>
                <FlagPromptButton gameId="cards" questionData={pickedCard} />
              </div>
              <div style={{ fontSize: "12px", fontWeight: "700", color: "#B45309", marginBottom: "8px", textTransform: "uppercase", letterSpacing: "0.05em", display: "inline-flex", alignItems: "center", gap: "5px" }}><Icon name="mic" size={12} /> {currentTeam.name}'s task</div>
              <div style={{ fontSize: "clamp(14px,2.5vw,18px)", fontWeight: "800", color: "#450A0A", lineHeight: 1.5 }}>{pickedCard.task}</div>
            </div>
            {!showAns ? (
              <div style={{ textAlign: "center" }}>
                <button onClick={() => { stop(); setShowAns(true); }} className="cs-btn" style={{ display: "inline-flex", alignItems: "center", gap: "6px", background: "#DC2626", color: "white", border: "3px solid #1A1A2E", borderRadius: "12px", padding: "12px 28px", fontSize: "15px", fontWeight: "700", cursor: "pointer", boxShadow: "4px 4px 0 #1A1A2E" }}><Icon name="hand" size={14} /> Performance complete!</button>
              </div>
            ) : (
              <div style={{ display: "flex", gap: "10px", justifyContent: "center" }}>
                <button onClick={() => resolveAnswer(true)} className="cs-btn" style={{ display: "inline-flex", alignItems: "center", gap: "6px", background: "#22C55E", color: "white", border: "3px solid #1A1A2E", borderRadius: "12px", padding: "12px 28px", fontSize: "16px", fontWeight: "700", cursor: "pointer", boxShadow: "4px 4px 0 #1A1A2E" }}><Icon name="check" size={14} /> Correct</button>
                <button onClick={() => resolveAnswer(false)} className="cs-btn" style={{ display: "inline-flex", alignItems: "center", gap: "6px", background: "#EF4444", color: "white", border: "3px solid #1A1A2E", borderRadius: "12px", padding: "12px 28px", fontSize: "16px", fontWeight: "700", cursor: "pointer", boxShadow: "4px 4px 0 #1A1A2E" }}><Icon name="close" size={14} /> Wrong</button>
              </div>
            )}
          </div>
        )}

        {phase === "reveal" && (
          <div style={{ textAlign: "center", marginTop: "70px" }}>
            <div style={{ background: "#F59E0B", border: "3px solid #1A1A2E", borderRadius: "14px", padding: "14px", marginBottom: "14px", boxShadow: "4px 4px 0 #1A1A2E" }}>
              <div style={{ fontSize: "22px", marginBottom: "6px", color: "#450A0A", fontWeight: "900", display: "flex", alignItems: "center", justifyContent: "center", gap: "6px" }}><Icon name="star" size={20} /> Star card revealed!</div>
            </div>
            <button onClick={nextRound} className="cs-btn" style={{ display: "inline-flex", alignItems: "center", gap: "8px", background: "#FCD34D", color: "#450A0A", border: "3px solid #1A1A2E", borderRadius: "14px", padding: "14px 32px", fontSize: "16px", fontWeight: "900", cursor: "pointer", boxShadow: "5px 5px 0 #1A1A2E" }}>
              {roundCount + 1 >= maxRounds ? <><Icon name="trophy" size={18} /> See Final Results</> : <><Icon name="next" size={18} /> Next Round</>}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
