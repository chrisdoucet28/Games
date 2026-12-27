import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TeamIcon } from "../shared/TeamIcon";
import { Icon } from "../shared/Icon";
import type { RealtimeChannel } from "@supabase/supabase-js";
import type { GameProps, QuestionData, Team } from "../../types";
import { teamsGridCols, GAME_MODES, GAME_ICONS } from "../../data/constants";
import { denseRank } from "../../utils/ranking";
import { splitPromptExample } from "../../utils/promptExample";
import { RankBadge } from "../shared/RankBadge";
import { addRivalScore, isSoloCpu, makeSpyCpuTeams, makeSpyRivals, makeTeacherTeam, startRivals, type Rival } from "../../lib/soloOpponent";
import { useSelfFinish } from "../../hooks/useSelfFinish";
import { canReadAloud, readAloud, stopReading } from "../../lib/readAloud";
import { plainWords } from "../../lib/answerCheck";
import { SpeakAnswer } from "../solo/SelfAnswer";
import { GameTitle, GameSteps, GameChoice, ScreenOrPhones } from "../shared/GameStart";
import { darkStart } from "../shared/startColors";
import { HowToPlayBar } from "../shared/HowToPlayModal";
import { FlagPromptButton } from "../shared/FlagPromptButton";
import { PhoneJoinPanel } from "../shared/PhoneJoinPanel";
import { PhoneReconnectBadge } from "../shared/PhoneReconnectBadge";
import { playSound } from "../../lib/sounds";
import { setMusicContext, setMusicGame, stopMusic } from "../../lib/music";
import {
  generateSessionCode, openSpyChannel, closeChannel,
  type SpyStatePayload, type SpyPhase, type SpyRoleInfo, type SpyVoteActionPayload, type SpyRevealInfo,
} from "../../lib/liveSession";

const GM = GAME_MODES.find(g => g.id === "spy")!;

type Phase =
  | "intro"
  | "peek"
  | "discuss"
  | "order-roll"
  | "speak"
  | "vote"
  | "spy-guess"
  | "reveal"
  | "speak-2p"
  | "guess-2p"
  | "reveal-2p"
  | "final";

type SpyRound = QuestionData;

// A plain deterministic shuffle (no hooks needed) — same seed always produces the same order,
// so the guess options stay stable across re-renders within a round but vary between rounds.
function seededShuffle<T>(arr: T[], seed: number): T[] {
  const out = [...arr];
  let s = (seed + 1) * 2654435761 % 2147483647;
  const rand = () => { s = (s * 48271) % 2147483647; return s / 2147483647; };
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const STARS = Array.from({ length: 45 }, (_, i) => ({
  left: (i * 47) % 100,
  top: (i * 31) % 92,
  size: 1 + (i % 3),
  dur: 2 + (i % 4),
  delay: (i % 10) * 0.3,
}));

const STYLE_TAG = (
  <style>{`
    @keyframes sauTwinkle{0%,100%{opacity:0.2}50%{opacity:1}}
    @keyframes sauAlarmFlash{0%,100%{background-color:rgba(239,68,68,0.12)}50%{background-color:rgba(239,68,68,0.32)}}
    @keyframes sauAlarmGlow{0%,100%{box-shadow:0 0 0px rgba(239,68,68,0)}50%{box-shadow:0 0 26px rgba(239,68,68,0.85)}}
    @keyframes sauEject{0%{transform:translate(0,0) rotate(0deg);opacity:1}100%{transform:translate(180px,-140px) rotate(480deg);opacity:0}}
    @keyframes sauFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}
    @keyframes sauPopIn{0%{transform:scale(0.7);opacity:0}60%{transform:scale(1.08)}100%{transform:scale(1);opacity:1}}
    .sau-btn:hover:not(:disabled){filter:brightness(1.08)}
    .sau-btn:active:not(:disabled){transform:translate(3px,3px) !important;box-shadow:0 0 0 #1A1A2E !important}
    .sau-btn:disabled{opacity:.5;cursor:not-allowed}
  `}</style>
);

// The order-roll's animated dice need the actual rolled value's pip layout, not just a generic
// "here's a die" glyph — Icon.tsx's own "dice" icon is a fixed 5-pip decoration, unrelated to any
// specific value. Reuses the same mask-punch technique Icon.tsx's own dice glyph uses, just with a
// pip layout chosen per value instead of a fixed one.
const DICE_PIPS: Record<number, [number, number][]> = {
  1: [[12, 12]],
  2: [[8, 8], [16, 16]],
  3: [[8, 8], [12, 12], [16, 16]],
  4: [[8, 8], [16, 8], [8, 16], [16, 16]],
  5: [[8, 8], [16, 8], [12, 12], [8, 16], [16, 16]],
  6: [[8, 8], [16, 8], [8, 12], [16, 12], [8, 16], [16, 16]],
};
function DiceFace({ value, size = 40 }: { value: number | null; size?: number }) {
  if (value === null) return <Icon name="dice" size={size} />;
  const maskId = `spy-dice-${value}`;
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" style={{ display: "inline-block" }}>
      <mask id={maskId}>
        <rect width="24" height="24" fill="white" />
        {DICE_PIPS[value].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="1.6" fill="black" />)}
      </mask>
      <rect x="3" y="3" width="18" height="18" rx="5" fill="currentColor" mask={`url(#${maskId})`} />
    </svg>
  );
}

function Starfield() {
  return (
    <div style={{ position: "absolute", inset: 0, pointerEvents: "none", overflow: "hidden" }}>
      {STARS.map((s, i) => (
        <div key={i} style={{ position: "absolute", left: `${s.left}%`, top: `${s.top}%`, width: `${s.size}px`, height: `${s.size}px`, borderRadius: "50%", background: "white", animation: `sauTwinkle ${s.dur}s ease-in-out infinite ${s.delay}s` }} />
      ))}
    </div>
  );
}

const PANEL_BG = "#0F172A";
const PANEL_BORDER = "2px solid #1A1A2E";

// What "Save & Exit" snapshots and "Resume" restores — which round we're on, who's currently the
// spy, and the running cross-round tallies. Deliberately excludes in-round progress (who's peeked,
// spoken, voted, or guessed so far) — resuming re-peeks everyone for the same round/spy instead of
// trying to replay a discussion or vote in progress.
type SpySnapshot = {
  ri: number;
  spyTeamIdx: number;
  timesWasSpy: Record<string | number, number>;
  spyWinsByTeam: Record<string | number, number>;
  crewWinsByTeam: Record<string | number, number>;
  gameScoreByTeam: Record<string | number, number>;
  // Only meaningful in solo (teacher stand-in) or a real-2-team game the teacher opted into —
  // undefined/absent in normal multi-team games, where there's no teacher participant to track a
  // score for.
  teacherScore?: number;
  // Only meaningful for a real 2-team game — whether the teacher had opted
  // in as a 3rd player when this was saved. Read directly off initialGameState before this type's
  // own validation even runs, since effectiveTeamCount needs it first — see its own comment above.
  teacherJoining?: boolean;
  // Who plays when there are one or two teams (absent in saves from before the computer players).
  mode?: Mode;
  level?: Level;
  cpus?: Rival[];
};
// One or two teams: with computer players, just the two teams (1v1), or with the teacher.
type Mode = "cpu" | "teams" | "teacher";
type Level = keyof typeof SELF_RIVALS;

function validateSpySnapshot(raw: unknown, teamCount: number, roundCount: number): SpySnapshot | undefined {
  const s = raw as Partial<SpySnapshot> | null | undefined;
  if (!s || typeof s.ri !== "number" || s.ri < 0 || s.ri >= Math.max(roundCount, 1)) return undefined;
  if (typeof s.spyTeamIdx !== "number" || s.spyTeamIdx < 0 || s.spyTeamIdx >= teamCount) return undefined;
  return {
    ri: s.ri, spyTeamIdx: s.spyTeamIdx,
    timesWasSpy: s.timesWasSpy ?? {}, spyWinsByTeam: s.spyWinsByTeam ?? {}, crewWinsByTeam: s.crewWinsByTeam ?? {},
    gameScoreByTeam: s.gameScoreByTeam ?? {},
    teacherScore: typeof s.teacherScore === "number" ? s.teacherScore : undefined,
    teacherJoining: typeof s.teacherJoining === "boolean" ? s.teacherJoining : undefined,
    mode: s.mode, level: s.level, cpus: s.cpus,
  };
}

function spyTopicExplanation(round: SpyRound, spyRound: SpyRound, samePair: boolean): string {
  return samePair
    ? round.explanation ?? ""
    : `Crewmates talked about ${round.crewmateTopic}. The spy talked about ${spyRound.spyTopic}.`;
}

const START_COLORS = darkStart("#38BDF8", "#CBD5E1");

// A student alone (selfPlay) plays 4 rounds with three computer players, whose talks are written for every
// round (data/spyTalks.ts). A class with one or two teams can play with the same computer players. `vote`: how often each one votes for the real spy. `guess`: how often a caught
// computer spy guesses the topic.
const SELF_ROUNDS = 4;
const SELF_RIVALS = { easy: { vote: 0.35, guess: 0.3 }, medium: { vote: 0.5, guess: 0.45 }, hard: { vote: 0.7, guess: 0.65 } } as const;
const SMALL_WORDS = new Set("about after also always because been before could does doing have having here into just like more much never only other really some something than that their them then there these they thing things this very want went were what when where which will with would your".split(" "));
const bigWords = (text: string) => plainWords(text).filter(w => w.length > 3 && !SMALL_WORDS.has(w));

// The student is the spy exactly once, and not in the first round.
function selfSpyOrder(rounds: number): number[] {
  const mine = rounds > 1 ? 1 + Math.floor(Math.random() * (rounds - 1)) : -1;
  return Array.from({ length: rounds }, (_, i) => (i === mine ? 0 : 1 + Math.floor(Math.random() * 3)));
}

type Talk = { team: Team; text: string; voice: number };

function TalkCard({ talk }: { talk: Talk }) {
  return (
    <div style={{ background: "#FFFFFF", color: "#1A1A2E", border: "3px solid #1A1A2E", borderRadius: 14, padding: "10px 12px", textAlign: "left" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 4 }}>
        <span style={{ fontWeight: 900, fontSize: 15, color: talk.team.color.dark }}><TeamIcon team={talk.team} /> {talk.team.name}</span>
        {talk.voice >= 0 && canReadAloud() && (
          <button type="button" onClick={() => readAloud(talk.text, talk.voice)} aria-label={`Listen to ${talk.team.name}`} style={{ background: "#E0F2FE", color: "#0369A1", border: "none", borderRadius: 10, minHeight: 36, padding: "6px 12px", fontSize: 14, fontWeight: 800, fontFamily: "inherit", cursor: "pointer" }}><Icon name="soundOn" size={14} /> Listen</button>
        )}
      </div>
      <div style={{ fontSize: 17, fontWeight: 700, lineHeight: 1.4, overflowWrap: "break-word" }}>“{talk.text}”</div>
    </div>
  );
}

export function SpyAmongUsGame({ questions, teams: propTeams, onUpdateScore, onEnd, selfPlay, forceFinalRef, serializeStateRef, initialGameState, presetPhoneSession, onRequestPhoneSession }: GameProps) {
  const DISCUSS_SECONDS = 120;
  // One or two teams choose who else plays. "cpu": computer players make it four, with the group rules. "teacher": the
  // teacher is one more player, which makes one team a 1v1 (isTwoPlayer below) and two teams a group of three.
  // "teams": two teams on their own, a 1v1. The number of `teams` alone decides which rules apply.
  const realCount = propTeams.length;
  const canChoose = realCount <= 2 && !selfPlay;
  const totalRounds = selfPlay ? Math.min(SELF_ROUNDS, questions.length) : questions.length;
  const [selfOrder] = useState(() => selfSpyOrder(totalRounds));
  // Read straight from a resumed game's own save: `teams` has to be built before validateSpySnapshot can check the rest.
  const saved = initialGameState as Partial<SpySnapshot> | null | undefined;
  const [mode, setMode] = useState<Mode>(() => {
    if (!canChoose) return "teams";
    const before = saved ? saved.mode ?? (realCount === 1 || saved.teacherJoining ? "teacher" : "teams") : "cpu";
    return realCount === 1 && before === "teams" ? "cpu" : before;
  });
  const teacherJoining = canChoose && mode === "teacher";
  const classCpus = canChoose && mode === "cpu";
  const withCpus = !!selfPlay || classCpus;
  const [classLevel, setClassLevel] = useState<Level>(saved?.level ?? "medium");
  const level = selfPlay?.level ?? classLevel;
  const [cpus] = useState(() => (selfPlay ? makeSpyCpuTeams(propTeams[0]?.mascot) : canChoose ? makeSpyRivals(propTeams, saved?.cpus) : []));
  const [selfTalk, setSelfTalk] = useState("");
  // One team against the computer players: did the student give the spy's topic away? The teacher says so, the computer can't hear it.
  const [gaveAway, setGaveAway] = useState(false);
  // What the computer players say. A solo game brings it along with its questions.
  const [talkLibrary, setTalkLibrary] = useState<Record<string, Record<string, string[]>> | "failed" | null>(null);
  useEffect(() => {
    if (!classCpus) return;
    let on = true;
    import("../../data/spyTalks").then(m => { if (on) setTalkLibrary(m.SPY_TALKS); }, () => { if (on) setTalkLibrary("failed"); });
    return () => { on = false; };
  }, [classCpus]);
  const teacherTeamRef = useRef(makeTeacherTeam());
  const effectiveTeamCount = realCount + (withCpus ? cpus.length : teacherJoining ? 1 : 0);
  const resumed = useRef(validateSpySnapshot(initialGameState, effectiveTeamCount, questions.length)).current;
  const [teacherScore, setTeacherScore] = useState(() => resumed?.teacherScore ?? 0);
  // Memoized so `teams` is referentially stable across renders when nothing has actually
  // changed — a fresh array literal every render would break any effect/callback that depends
  // on `teams` by reference.
  const teams = useMemo(
    () => (withCpus ? [...propTeams, ...cpus] : teacherJoining ? [...propTeams, { ...teacherTeamRef.current, score: teacherScore }] : propTeams),
    [withCpus, cpus, teacherJoining, propTeams, teacherScore]
  );
  // Points earned in THIS game only — team.score is the cross-game running total, so the final
  // screen ranking by it declared whoever was ahead overall the winner even when another team
  // scored more here.
  const [gameScoreByTeam, setGameScoreByTeam] = useState<Record<string | number, number>>(() => resumed?.gameScoreByTeam ?? {});
  // The teacher's score is never real class data — it stays local here instead of reaching the
  // parent's onUpdateScore/ScoreBoard/saved-class state.
  const updateScore = (id: string | number, delta: number) => {
    setGameScoreByTeam(prev => ({ ...prev, [id]: (prev[id] ?? 0) + delta }));
    if (teacherJoining && id === teacherTeamRef.current.id) { setTeacherScore(s => s + delta); }
    else if (isSoloCpu(id)) { if (classCpus && realCount === 1) addRivalScore(id, delta); /* the rest is only in gameScoreByTeam */ }
    else { onUpdateScore(id, delta); }
  };
  const isTwoPlayer = teams.length === 2;
  const randomTeamIndex = () => Math.floor(Math.random() * Math.max(teams.length, 1));
  // With computer players, the spy of a round. One team: exactly once in the game, never in round 1. Two teams: a team half
  // of the time, and then the one that was the spy less often.
  const pickSpyIdx = (nextRi: number, times: Record<string | number, number>) => {
    if (!classCpus) return randomTeamIndex();
    const cpu = realCount + Math.floor(Math.random() * cpus.length);
    if (realCount === 1) return nextRi > 0 && !times[propTeams[0].id] && Math.random() < 1 / (totalRounds - nextRi) ? 0 : cpu;
    const diff = (times[propTeams[0].id] ?? 0) - (times[propTeams[1].id] ?? 0);
    return Math.random() < 0.5 ? cpu : diff ? (diff < 0 ? 0 : 1) : Math.floor(Math.random() * 2);
  };

  const [ri, setRi] = useState(() => resumed?.ri ?? 0);
  // Exactly-2-team games (real 1v1 and solo-vs-teacher) always have one crew and one spy, so
  // pairing both prompts from the same spyRounds entry meant the identical crew-vs-spy mismatch
  // every time that round came up. There the spy's own prompt/topic comes from an independently
  // drawn round of the same source topic (same grammar, different scenario, so it's never a
  // different-topic leak). Groups of 3+ keep the pairing: the spy role rotates across teams there.
  // Spy rounds already used this game, so a spy round doesn't come back until every other round in
  // that topic has had its turn (marked by the effect below, once a draw is actually committed).
  const usedSpyRisRef = useRef<Set<number>>(new Set());
  const pickSpyRi = (crewRi: number, lastSpyRi?: number) => {
    if (!isTwoPlayer) return crewRi;
    const crewRound = questions[crewRi] as SpyRound | undefined;
    // Untagged rounds have no same-topic pool to draw from (and the guess list would then only
    // contain this round's own two topics), so they keep the authored pairing.
    if (!crewRound?.spySourceTopic) return crewRi;
    // Never the crew's own round either — that would just be the authored pairing again.
    const others = questions
      .map((q, i) => ({ q: q as SpyRound, i }))
      .filter(({ q, i }) => i !== crewRi && q.spySourceTopic === crewRound.spySourceTopic)
      .map(({ i }) => i);
    if (!others.length) return crewRi;
    let fresh = others.filter(i => !usedSpyRisRef.current.has(i));
    if (!fresh.length) {
      // Every other round has been used once — start a new cycle, but not on the one just played.
      usedSpyRisRef.current.clear();
      fresh = others.filter(i => i !== lastSpyRi);
      if (!fresh.length) fresh = others;
    }
    return fresh[Math.floor(Math.random() * fresh.length)];
  };
  const [spyRi, setSpyRi] = useState(() => pickSpyRi(resumed?.ri ?? 0));
  useEffect(() => { usedSpyRisRef.current.add(spyRi); }, [spyRi]);
  const [spyTeamIdx, setSpyTeamIdx] = useState(() => (selfPlay ? selfOrder[0] : resumed?.spyTeamIdx ?? pickSpyIdx(0, {})));
  // Cross-round tallies for the final results screen — everything else here (votes, guesses) resets
  // every round. "Spy wins" = escaped the vote outright or guessed the real topic after being
  // caught; "crew wins" = correctly voted for the spy, or correctly guessed the spy's topic.
  const [timesWasSpy, setTimesWasSpy] = useState<Record<string | number, number>>(() => resumed?.timesWasSpy ?? ({ [teams[spyTeamIdx]?.id ?? ""]: 1 }));
  const [spyWinsByTeam, setSpyWinsByTeam] = useState<Record<string | number, number>>(() => resumed?.spyWinsByTeam ?? {});
  const [crewWinsByTeam, setCrewWinsByTeam] = useState<Record<string | number, number>>(() => resumed?.crewWinsByTeam ?? {});
  // A resumed mission skips the intro screen (and its Screen/Phone picker) entirely, so
  // `presetPhoneSession` — the same prop that decides inputMode's own initial value just below —
  // is the only signal left for which mode this resumed sitting is actually in. Screen mode
  // re-peeks everyone for the same round/spy, same as always. Phone mode must NOT start on
  // "peek": that phase is screen-only (see enterRoundStartPhase's own comment) — a phone landing
  // on it would show its role card before the teacher meant to reveal anything, and the shared
  // screen itself would show the pass-the-device reveal UI in front of the whole class, the exact
  // leak phone mode exists to prevent. Phone mode instead resumes straight into whichever phase a
  // fresh phone-mode round would have opened on (mirrors enterRoundStartPhase's own branching) —
  // every team already has its role privately via its own phone either way.
  const [phase, setPhase] = useState<Phase>(() => {
    if (selfPlay) return "peek";
    if (!resumed) return "intro";
    if (!presetPhoneSession) return "peek";
    return isTwoPlayer ? "speak-2p" : "discuss";
  });
  // Tension for the actual decision moments (voting who the spy is, the spy guessing the topic) —
  // not "discuss"/"speak", which is free conversation, not an answer under pressure. Also covers
  // "reveal"/"reveal-2p" (who the spy actually was) — teacher feedback: the reveal sting needs a
  // quiet bed under it to actually land, not the more energetic gameplay track fighting it.
  const wantsQuietMusic = phase === "vote" || phase === "spy-guess" || phase === "guess-2p"
    || phase === "reveal" || phase === "reveal-2p";
  useEffect(() => {
    if (wantsQuietMusic) setMusicContext("tension");
    return () => setMusicContext("gameplay");
  }, [wantsQuietMusic]);

  useEffect(() => {
    if (phase === "final") { playSound("roundComplete"); stopMusic(); }
  }, [phase]);
  // Custom Suno gameplay/tension tracks — see GAME_OVERRIDES in lib/music.ts.
  useEffect(() => {
    setMusicGame("spy");
    return () => setMusicGame(null);
  }, []);

  useEffect(() => {
    if (!forceFinalRef) return;
    forceFinalRef.current = phase === "final" ? null : () => { setPhase("final"); return true; };
    return () => { if (forceFinalRef) forceFinalRef.current = null; };
  }, [forceFinalRef, phase]);

  useEffect(() => {
    if (!serializeStateRef) return;
    serializeStateRef.current = (): SpySnapshot => ({ ri, spyTeamIdx, timesWasSpy, spyWinsByTeam, crewWinsByTeam, gameScoreByTeam, teacherScore, teacherJoining, mode, level: classLevel, cpus: cpus.map(({ name, mascot }) => ({ name, mascot: mascot ?? "" })) });
    return () => { if (serializeStateRef) serializeStateRef.current = null; };
  }, [serializeStateRef, ri, spyTeamIdx, timesWasSpy, spyWinsByTeam, crewWinsByTeam, gameScoreByTeam, teacherScore, teacherJoining, mode, classLevel, cpus]);
  const [peekIdx, setPeekIdx] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [votes, setVotes] = useState<Record<string | number, string | number>>({});
  const [spyGuess, setSpyGuess] = useState<string | null>(null);
  const [speakIdx, setSpeakIdx] = useState(0);
  const [speakOrder, setSpeakOrder] = useState<Team[]>(() => [...teams]);
  const [timeLeft, setTimeLeft] = useState(DISCUSS_SECONDS);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [rollDice, setRollDice] = useState<(number | null)[]>(() => teams.map(() => null));
  const [rollDone, setRollDone] = useState(false);

  const [tp2SpeakIdx, setTp2SpeakIdx] = useState(0);
  const [tp2Guesses, setTp2Guesses] = useState<Record<string | number, string>>({});
  const [tp2GuessIdx, setTp2GuessIdx] = useState(0);
  const [tp2SpeakOrder, setTp2SpeakOrder] = useState<Team[]>(() => [...teams]);

  // "Play on Phones" mode — available in group mode, solo, and real 1v1 alike (see
  // enterRoundStartPhase below for how each ruleset handles it). Always defaults to screen, even
  // on Resume: a resumed mission skips the intro screen entirely (see `phase` init above), same
  // intentional limitation as Auction's phone mode.
  const [inputMode, setInputMode] = useState<"screen" | "phone">(presetPhoneSession ? "phone" : "screen");
  const [introStep, setIntroStep] = useState<"setup" | "qr">("setup");
  const [sessionCode, setSessionCode] = useState<string | null>(presetPhoneSession?.code ?? null);
  // See BountyBoardGame.tsx's own copy of this for the full explanation — true whenever sessionCode
  // is class-level (so the QR points at ?classJoin=, which follows the teacher game to game).
  const [sessionIsClassLevel, setSessionIsClassLevel] = useState(!!presetPhoneSession);
  const [connectedTeamIds, setConnectedTeamIds] = useState<Set<string | number>>(new Set());
  const channelRef = useRef<RealtimeChannel | null>(null);

  // Refs the phone-mode broadcaster (below) reads from, so opening/closing the realtime channel
  // only happens when phone mode itself toggles on/off, not on every round/phase/speaker change —
  // same pattern as AuctionGame.tsx's qiRef/sentenceRef/phaseRef.
  const riRef = useRef(ri);
  const spyRiRef = useRef(spyRi);
  const spyTeamIdxRef = useRef(spyTeamIdx);
  const phaseRef = useRef(phase);
  const speakOrderRef = useRef(speakOrder);
  const speakIdxRef = useRef(speakIdx);
  // 1v1's own speaking-order/index — sendState() picks these instead of speakOrderRef/speakIdxRef
  // whenever phase is "speak-2p".
  const tp2SpeakOrderRef = useRef(tp2SpeakOrder);
  const tp2SpeakIdxRef = useRef(tp2SpeakIdx);
  // sendState's "votes"/"reveal" fields (below) need the latest of each — mirrored the same way.
  const votesRef = useRef(votes);
  const spyGuessRef = useRef(spyGuess);
  const connectedTeamIdsRef = useRef<Set<string | number>>(new Set());
  const sendStateRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    riRef.current = ri;
    spyRiRef.current = spyRi;
    spyTeamIdxRef.current = spyTeamIdx;
    phaseRef.current = phase;
    speakOrderRef.current = speakOrder;
    speakIdxRef.current = speakIdx;
    tp2SpeakOrderRef.current = tp2SpeakOrder;
    tp2SpeakIdxRef.current = tp2SpeakIdx;
    votesRef.current = votes;
    spyGuessRef.current = spyGuess;
  }, [ri, spyRi, spyTeamIdx, phase, speakOrder, speakIdx, tp2SpeakOrder, tp2SpeakIdx, votes, spyGuess]);

  // Opens/closes the realtime channel only when phone mode itself is toggled on/off. Mostly
  // screen -> phone like it always was (`state` broadcasts: each round's private role+prompt for
  // every team, who's currently speaking, and now the live vote tally/reveal card too) plus a
  // one-shot `ended` event — but there's now also a phone -> screen `action` listener below, for
  // a connected team casting its own vote from its phone during "vote".
  useEffect(() => {
    if (inputMode !== "phone" || !sessionCode) return;
    const channel = openSpyChannel(sessionCode);
    channelRef.current = channel;

    const sendState = () => {
      const currentRound = questions[riRef.current] as SpyRound | undefined;
      const currentSpyRound = questions[spyRiRef.current] as SpyRound | undefined;
      const spyId = teams[spyTeamIdxRef.current]?.id;
      const roles: Record<string, SpyRoleInfo> = {};
      teams.forEach(t => {
        roles[String(t.id)] = t.id === spyId
          ? { role: "spy", topic: currentSpyRound?.spyTopic ?? "", prompt: currentSpyRound?.spyPrompt ?? "" }
          : { role: "crew", topic: currentRound?.crewmateTopic ?? "", prompt: currentRound?.crewmatePrompt ?? "" };
      });
      // Only "intro" (not started) collapses to "lobby" — every other phase is reported as-is.
      // "peek" itself is never reachable in phone mode (see enterRoundStartPhase), so phones only
      // ever see "lobby", "speak-2p"/"discuss"/"vote"/"reveal", or "final".
      const rawPhase = phaseRef.current;
      const mappedPhase: SpyPhase = rawPhase === "intro" ? "lobby" : (rawPhase as SpyPhase);
      // 1v1's speak-2p tracks its own order/index (tp2SpeakOrder/tp2SpeakIdx) instead of the
      // group-mode speakOrder/speakIdx state.
      const usingTp2Order = rawPhase === "speak-2p";
      // The teacher stand-in (solo play) is a fully joinable phone team like any other — it needs
      // its own phone to see its role privately, same as a real team would, since this broadcast
      // and the shared/projected screen are visible to the whole class.
      const roster = teams;
      // Only populated once the round has actually resolved to "reveal" — see SpyRevealInfo.
      const reveal: SpyRevealInfo | null = mappedPhase === "reveal" && currentRound && spyId !== undefined
        ? {
            spyTeamId: spyId,
            crewmateTopic: currentRound.crewmateTopic ?? "",
            crewmatePrompt: currentRound.crewmatePrompt ?? "",
            spyTopic: currentSpyRound?.spyTopic ?? currentRound.spyTopic ?? "",
            spyPrompt: currentSpyRound?.spyPrompt ?? currentRound.spyPrompt ?? "",
            explanation: spyTopicExplanation(currentRound, currentSpyRound ?? currentRound, spyRiRef.current === riRef.current),
            spyGuess: spyGuessRef.current,
          }
        : null;
      const payload: SpyStatePayload = {
        phase: mappedPhase,
        ri: riRef.current,
        roster: roster.map(t => ({ id: t.id, name: t.name, color: t.color, mascot: t.mascot })),
        roles,
        speakOrder: (usingTp2Order ? tp2SpeakOrderRef.current : speakOrderRef.current).map(t => t.id),
        speakIdx: usingTp2Order ? tp2SpeakIdxRef.current : speakIdxRef.current,
        connectedTeamIds: Array.from(connectedTeamIdsRef.current),
        votes: votesRef.current as Record<string, string | number>,
        reveal,
        ts: Date.now(),
      };
      channel.send({ type: "broadcast", event: "state", payload });
    };
    sendStateRef.current = sendState;

    channel.on("presence", { event: "sync" }, () => {
      const presenceState = channel.presenceState<{ teamId: string | number }>();
      const ids = new Set<string | number>();
      Object.values(presenceState).forEach(entries => entries.forEach(entry => ids.add(entry.teamId)));
      connectedTeamIdsRef.current = ids;
      setConnectedTeamIds(ids);
      sendState(); // roster/connected list changed — push a fresh state right away, don't wait for the interval
    });

    // The only place phone input actually touches game logic here — a connected team casting its
    // own vote from its phone instead of the teacher tapping it in on the shared screen. Only
    // reachable during "vote"; self-votes are rejected defensively even though the phone UI itself
    // never offers one (the screen's own suspect list already excludes the voter for the same
    // reason).
    channel.on("broadcast", { event: "action" }, ({ payload }) => {
      const action = payload as SpyVoteActionPayload;
      if (phaseRef.current !== "vote") return;
      if (!connectedTeamIdsRef.current.has(action.teamId)) return;
      if (action.teamId === action.suspectId) return;
      castVoteRef.current(action.teamId, action.suspectId);
    });

    channel.subscribe(status => {
      if (status === "SUBSCRIBED") sendState();
    });

    const interval = setInterval(sendState, 4000);

    return () => {
      clearInterval(interval);
      closeChannel(channel);
      channelRef.current = null;
      sendStateRef.current = null;
    };
  }, [inputMode, sessionCode, teams]);

  // Pushes an immediate state update on round/phase/speaker transitions rather than waiting for
  // the interval — speakIdx (unlike Auction, which only needed qi/phase) matters here too, since a
  // phone's "is it my turn to speak" indicator must update the moment the teacher advances it.
  // votes/spyGuess are included too, so a phone's live vote tally and the reveal card both update
  // the instant either changes, not just once every 4s.
  useEffect(() => {
    sendStateRef.current?.();
  }, [phase, ri, spyRi, speakIdx, votes, spyGuess]);

  // Tells every connected phone the mission is over the moment it actually ends, same reasoning
  // as Auction's identical effect — without this, a closed channel looks identical to a dropped
  // connection from the phone's side.
  useEffect(() => {
    if (phase === "final" && channelRef.current) {
      channelRef.current.send({ type: "broadcast", event: "ended", payload: {} });
    }
  }, [phase]);

  const handlePickPhoneMode = () => {
    setInputMode("phone");
    if (onRequestPhoneSession) {
      setSessionCode(onRequestPhoneSession());
      setSessionIsClassLevel(true);
    } else {
      setSessionCode(generateSessionCode());
      setSessionIsClassLevel(false);
    }
    setIntroStep("qr");
  };

  const buildJoinUrl = (code: string) =>
    sessionIsClassLevel
      ? `${window.location.origin}${window.location.pathname}?classJoin=${code}`
      : `${window.location.origin}${window.location.pathname}?join=${code}&game=spy`;

  const handlePickScreenMode = () => {
    setInputMode("screen");
    setIntroStep("setup");
    setSessionCode(null);
    setConnectedTeamIds(new Set());
  };

  // Shared by the Start Mission button and nextRound() — decides which phase a fresh round
  // actually opens on:
  //   - screen mode: always "peek" from the top, unchanged.
  //   - group mode + phone: peek is skipped entirely (every real team already got its role via
  //     phone) straight to "discuss", unchanged from the group-mode-only version of this feature.
  //   - any 2-player + phone (real 2-team OR solo vs. the teacher's stand-in): both sides already
  //     have their role via their own phone, so peek is skipped, but everyone still gets "discuss"
  //     before speaking. This used to skip straight to speak-2p for solo specifically, on the
  //     theory that solo has "nobody real to discuss with" — but that confused "no teammate to
  //     confer WITH" (true, there's only one person per side in a 1v1) with "nobody needs a
  //     moment to think" (false: the teacher's stand-in is a real participant on their own phone
  //     with their own real topic — see makeTeacherTeam/teacherJoining — and needs the same
  //     prep time the student gets). Caught live: a teacher playing solo 1v1 got zero planning
  //     time at all, same bug the real-2-team fix above was supposed to have already covered.
  //     speak-2p's order is picked here already so it's ready the moment discuss ends.
  const enterRoundStartPhase = () => {
    if (inputMode !== "phone") {
      setPhase("peek");
      setPeekIdx(0);
      return;
    }
    if (isTwoPlayer) {
      setTp2SpeakOrder([...teams].sort(() => Math.random() - 0.5));
      setTp2SpeakIdx(0);
    }
    setPhase("discuss");
  };

  // The very first round's "Start Mission" click. With one or two teams the spy, the order and the dice were set up before
  // the teacher chose who plays, so round 1 is drawn again for the players there really are.
  const startMission = () => {
    if (canChoose) {
      if (classCpus && realCount === 1) startRivals(propTeams[0]);
      const freshSpyIdx = pickSpyIdx(0, {});
      setSpyTeamIdx(freshSpyIdx);
      const freshSpyId = teams[freshSpyIdx]?.id;
      if (freshSpyId !== undefined) setTimesWasSpy({ [freshSpyId]: 1 });
      setSpeakOrder([...teams]);
      setRollDice(teams.map(() => null));
      // spyRi was drawn at mount too, while `teams` was still the 2 real teams — so a separate
      // same-topic round was picked for the spy (the 1v1 rule). Once the teacher has joined as a
      // 3rd player that draw must go, or round 1's spy gets one prompt while the reveal and "The
      // difference" describe the authored pair (caught live: phone said "Cleaning", screen said
      // "Next Week"). Re-drawn here with the final team count; for 3 players this is just `ri`.
      usedSpyRisRef.current.clear();
      setSpyRi(pickSpyRi(ri));
    }
    enterRoundStartPhase();
  };

  useSelfFinish(selfPlay, phase === "final", () => {
    const points = teams.map(t => gameScoreByTeam[t.id] ?? 0), best = Math.max(...points.slice(1));
    const winner = teams[points.indexOf(best, 1)];
    return {
      won: points[0] > best,
      headline: points[0] > best ? "You outsmarted everyone!" : points[0] === best ? "A tie!" : `${winner?.name} outsmarted everyone!`,
      result: `You: ${points[0]} pts. ${teams.slice(1).map((t, i) => `${t.name}: ${points[i + 1]}`).join(". ")}.`,
    };
  });
  useEffect(() => stopReading, []);
  // A computer spy that was caught guesses the topic by itself, after a moment.
  const cpuGuessRef = useRef<() => void>(() => {});
  const cpuGuessing = withCpus && phase === "spy-guess" && isSoloCpu(teams[spyTeamIdx]?.id ?? "");
  useEffect(() => {
    if (!cpuGuessing) return;
    const t = setTimeout(() => cpuGuessRef.current(), 2500);
    return () => clearTimeout(t);
  }, [cpuGuessing]);

  const round = questions[ri] as SpyRound | undefined;
  if (!round) {
    return (
      <div style={{ textAlign: "center", padding: "32px", fontWeight: "700", color: "#374151" }}>
        No rounds available.
      </div>
    );
  }

  // The round the spy's own prompt/topic come from — identical to `round` except in 2-team games.
  const spyRound = (questions[spyRi] as SpyRound | undefined) ?? round;
  // round.explanation describes the authored crew/spy pair — only true when the spy's round is
  // that same round. Shared by the screen's reveal and the phones' reveal so they never differ.
  const revealExplanation = spyTopicExplanation(round, spyRound, spyRi === ri);
  // On the start page there can be fewer players than when the spy was drawn (the teacher changed who plays); startMission draws again.
  const spyTeam = teams[spyTeamIdx] ?? teams[0];
  const peekTeam = teams[peekIdx];
  const speakTeam = speakOrder[speakIdx] ?? speakOrder[0] ?? teams[0];
  const isSpy = (teamId: string | number) => teamId === spyTeam.id;
  // No fabricated decoys — every option shown is a real crewmateTopic/spyTopic that some round in
  // this same source topic actually uses (tagged as `spySourceTopic` in LessonGamesGenerator.tsx
  // before topics get mixed together), not a hand-authored fake. Content is authored so every
  // topic has at least 4 rounds with 8 fully distinct crewmateTopic/spyTopic strings between them,
  // so this is never a near-binary guess even scoped to one topic. Falls back to just this round's
  // own two answers if the source-topic tag is ever missing.
  const sameTopicRounds = round.spySourceTopic
    ? questions.filter(q => q.spySourceTopic === round.spySourceTopic)
    : [round];
  const topicPool = Array.from(
    new Set(
      sameTopicRounds.flatMap(q => [q.crewmateTopic, q.spyTopic]).filter(Boolean),
    ),
  ) as string[];
  const spyGuessOptions = seededShuffle(topicPool, ri);

  useEffect(() => {
    cpuGuessRef.current = () => {
      const wrong = spyGuessOptions.filter(o => o !== round.crewmateTopic && o !== round.spyTopic);
      const guess = Math.random() < SELF_RIVALS[level].guess || !wrong.length ? round.crewmateTopic! : wrong[Math.floor(Math.random() * wrong.length)];
      setSpyGuess(guess);
      resolveSpyGuess(guess);
    };
  });

  const runOrderRoll = useCallback(
    (indicesToRoll: number[], existingRolls: Record<number, number>) => {
      playSound("dice");
      const rolls = { ...existingRolls };
      setRollDone(false);

      const TICKS = 8;
      const intervals = indicesToRoll.map((idx) =>
        setInterval(() => {
          setRollDice((prev) => {
            const next = [...prev];
            next[idx] = Math.floor(Math.random() * 6) + 1;
            return next;
          });
        }, 80),
      );

      setTimeout(() => {
        intervals.forEach((intervalId) => clearInterval(intervalId));

        const finalVals: Record<number, number> = {};
        indicesToRoll.forEach((idx) => {
          finalVals[idx] = Math.floor(Math.random() * 6) + 1;
          rolls[idx] = finalVals[idx];
        });

        setRollDice((prev) => {
          const next = [...prev];
          Object.entries(finalVals).forEach(([i, value]) => {
            next[Number(i)] = value;
          });
          return next;
        });

        const groups: Record<number, number[]> = {};
        indicesToRoll.forEach((idx) => {
          const value = rolls[idx];
          if (!groups[value]) groups[value] = [];
          groups[value].push(idx);
        });

        const tied = Object.values(groups).filter((group) => group.length > 1);
        if (tied.length > 0) {
          setTimeout(() => tied.forEach((group) => runOrderRoll(group, rolls)), 900);
          return;
        }

        const allRolls = { ...existingRolls, ...rolls };
        const ordered = teams
          .map((_, i) => i)
          .sort((a, b) => (allRolls[b] ?? 0) - (allRolls[a] ?? 0));
        setSpeakOrder(ordered.map((i) => teams[i]));
        setSpeakIdx(0);
        setRollDone(true);
      }, TICKS * 80 + 100);
    },
    [teams],
  );

  const startOrderRoll = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    setRollDice(teams.map(() => null));
    setRollDone(false);
    setPhase("order-roll");
    setTimeout(() => runOrderRoll(teams.map((_, i) => i), {}), 300);
  };

  // The discuss screen's "Ready" button — a real 2-team game has nothing to roll dice for (there's
  // only one other team it could possibly be), so it goes straight into speak-2p instead of
  // order-roll. tp2SpeakOrder is already set from enterRoundStartPhase, still valid here.
  const finishDiscuss = () => {
    if (isTwoPlayer) {
      if (timerRef.current) clearInterval(timerRef.current);
      setPhase("speak-2p");
      return;
    }
    startOrderRoll();
  };

  useEffect(() => {
    if (phase !== "discuss") {
      if (timerRef.current) clearInterval(timerRef.current);
      return;
    }

    setTimeLeft(DISCUSS_SECONDS);
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setTimeLeft((t) => {
        if (t <= 1) {
          if (timerRef.current) clearInterval(timerRef.current);
          return 0;
        }
        return t - 1;
      });
    }, 1000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [phase]);

  const nextRound = () => {
    setSelfTalk("");
    setGaveAway(false);
    if (ri + 1 >= totalRounds) {
      setPhase("final");
      return;
    }

    setRi((value) => value + 1);
    setSpyRi(pickSpyRi(ri + 1, spyRi));
    const newSpyIdx = selfPlay ? selfOrder[ri + 1] : pickSpyIdx(ri + 1, timesWasSpy);
    setSpyTeamIdx(newSpyIdx);
    const newSpyId = teams[newSpyIdx]?.id;
    if (newSpyId !== undefined) {
      setTimesWasSpy((prev) => ({ ...prev, [newSpyId]: (prev[newSpyId] ?? 0) + 1 }));
    }
    // Phone mode already pushed everyone's new role privately via the state broadcast where
    // applicable — enterRoundStartPhase() picks the right phase (and peekIdx) for screen mode,
    // group phone mode, solo phone mode, and real-2-team 1v1 phone mode alike.
    enterRoundStartPhase();
    setRevealed(false);
    setVotes({});
    setSpyGuess(null);
    setSpeakIdx(0);
    setSpeakOrder([...teams]);
    setRollDice(teams.map(() => null));
    setRollDone(false);
    setTp2SpeakIdx(0);
    setTp2Guesses({});
    setTp2GuessIdx(0);
    setTp2SpeakOrder([...teams].sort(() => Math.random() - 0.5));
  };

  const resolveVotes = (votes: Record<string | number, string | number>) => {
    const voteCountMap: Record<string | number, number> = {};
    teams.forEach((team) => {
      voteCountMap[team.id] = 0;
    });
    Object.values(votes).forEach((vote) => {
      if (vote !== null && vote !== undefined) {
        voteCountMap[vote] = (voteCountMap[vote] ?? 0) + 1;
      }
    });

    const maxVotes = Math.max(0, ...Object.values(voteCountMap));
    const mostVoted = teams.filter((team) => voteCountMap[team.id] === maxVotes).map((team) => team.id);
    const spyCaught = mostVoted.includes(spyTeam.id) && mostVoted.length === 1;

    teams
      .filter((team) => !isSpy(team.id) && votes[team.id] === spyTeam.id)
      .forEach((team) => {
        updateScore(team.id, 60);
        setCrewWinsByTeam((prev) => ({ ...prev, [team.id]: (prev[team.id] ?? 0) + 1 }));
      });

    if (spyCaught) {
      setPhase("spy-guess");
    } else {
      updateScore(spyTeam.id, 100);
      setSpyWinsByTeam((prev) => ({ ...prev, [spyTeam.id]: (prev[spyTeam.id] ?? 0) + 1 }));
      playSound("spy");
      setPhase("reveal");
    }
  };

  const resolveSpyGuess = (spyGuess: string | null) => {
    if (spyGuess === round.crewmateTopic) {
      updateScore(spyTeam.id, 60);
      setSpyWinsByTeam((prev) => ({ ...prev, [spyTeam.id]: (prev[spyTeam.id] ?? 0) + 1 }));
    } else {
      teams.filter((team) => !isSpy(team.id)).forEach((team) => {
        updateScore(team.id, 80);
        setCrewWinsByTeam((prev) => ({ ...prev, [team.id]: (prev[team.id] ?? 0) + 1 }));
      });
    }
    // Who-was-the-spy reveal sting — fires for this path (crew guessed the spy correctly and is
    // now guessing their topic) same as the other resolution path above (spy evaded the vote
    // entirely), since both end on the same "reveal" phase showing who the spy really was.
    playSound("spy");
    setPhase("reveal");
  };

  // What the computer players say this round (and a student alone). The three crewmate talks go to the computer crewmates in order.
  const selfMe = propTeams[0]?.id;
  const talks = round.talks ?? (talkLibrary && talkLibrary !== "failed" ? talkLibrary[round.spySourceTopic ?? ""]?.[round.crewmateTopic ?? ""] : undefined);
  // One team on the big screen: nobody has to look away, so its card stays there.
  const cardStays = !!selfPlay || (classCpus && realCount === 1 && inputMode === "screen");
  // The players who read a card and vote themselves.
  const people = withCpus ? propTeams : teams;
  const talkOf = (team: Team): Talk | null => {
    const voice = cpus.findIndex(t => t.id === team.id);
    if (!withCpus || voice < 0) return selfTalk ? { team, text: selfTalk, voice } : null;
    const crew = cpus.filter(t => !isSpy(t.id));
    const text = talks?.[isSpy(team.id) ? 3 : crew.findIndex(t => t.id === team.id)];
    return text ? { team, text, voice } : null;
  };
  // The computer players vote too. A student alone who is the spy and used words the others also used is harder to find.
  const votesWithCpus = () => {
    if (!withCpus) return votes;
    const { vote } = SELF_RIVALS[level];
    const heard = new Set((talks ?? []).slice(0, 3).flatMap(bigWords));
    const blendsIn = isSpy(selfMe) && bigWords(selfTalk).some(w => heard.has(w));
    const chance = !isSpy(selfMe) || realCount > 1 ? vote
      : selfPlay ? (blendsIn ? vote * 0.6 : selfTalk ? vote : 0.9)
      : gaveAway ? 0.9 : vote * 0.6;
    const all: Record<string | number, string | number> = { ...votes };
    cpus.forEach(t => {
      const others = teams.filter(o => o.id !== t.id && !isSpy(o.id));
      all[t.id] = !isSpy(t.id) && Math.random() < chance ? spyTeam.id : others[Math.floor(Math.random() * others.length)].id;
    });
    setVotes(all);
    if (selfPlay && !isSpy(selfMe)) selfPlay.onAnswer({ type: "spy vote", question: `One player had a different topic: “${talks?.[3] ?? ""}”`, answer: revealExplanation, sourceTopic: round.sourceTopic }, votes[selfMe] === spyTeam.id);
    return all;
  };
  const selfTask = { kind: "open" as const, prompt: "", needs: [], min: 8 };
  const selfQuestion: QuestionData = { ...round, type: "speaking task", question: (isSpy(selfMe) ? spyRound.spyPrompt : round.crewmatePrompt) ?? "", answer: isSpy(selfMe) ? round.talks?.[3] : round.talks?.[0] };
  const selfSpeaks = (ok: boolean, text: string) => {
    selfPlay?.onAnswer(selfQuestion, ok);
    setSelfTalk(text);
    nextSpeaker();
  };
  const nextSpeaker = () => {
    stopReading();
    if (speakIdx + 1 < speakOrder.length) setSpeakIdx(value => value + 1);
    else setPhase("vote");
  };

  const castVote = (voterId: string | number, suspectId: string | number) => {
    setVotes((current) => ({ ...current, [voterId]: suspectId }));
  };
  // Mirrored into a ref so the phone-vote broadcast listener (set up above, before castVote is
  // even declared in source order) always calls today's version — same reasoning as
  // HotSeatGame.tsx's markCorrectRef/skipWordRef/endTurnRef.
  const castVoteRef = useRef(castVote);
  useEffect(() => { castVoteRef.current = castVote; });

  const resolve2pGuesses = () => {
    const spyPlayer = teams[spyTeamIdx];
    const crewPlayer = teams.find((team) => team.id !== spyPlayer.id) ?? teams[0];
    const spyGuessedRight = tp2Guesses[spyPlayer.id] === round.crewmateTopic;
    const crewGuessedRight = tp2Guesses[crewPlayer.id] === spyRound.spyTopic;

    if (spyGuessedRight) {
      updateScore(spyPlayer.id, 100);
      setSpyWinsByTeam((prev) => ({ ...prev, [spyPlayer.id]: (prev[spyPlayer.id] ?? 0) + 1 }));
    }
    if (crewGuessedRight) {
      updateScore(crewPlayer.id, 100);
      setCrewWinsByTeam((prev) => ({ ...prev, [crewPlayer.id]: (prev[crewPlayer.id] ?? 0) + 1 }));
    }
    setPhase("reveal-2p");
  };

  const allVoted = people.every((team) => votes[team.id] !== undefined);
  const timerPct = (timeLeft / DISCUSS_SECONDS) * 100;
  const timerColor = timeLeft > 15 ? "#22C55E" : timeLeft > 8 ? "#F59E0B" : "#EF4444";

  const voteCounts: Record<string | number, number> = {};
  teams.forEach((team) => {
    voteCounts[team.id] = 0;
  });
  Object.values(votes).forEach((vote) => {
    if (vote !== null && vote !== undefined) {
      voteCounts[vote] = (voteCounts[vote] ?? 0) + 1;
    }
  });

  const PHASES: Record<Phase, string> = {
    intro: "Mission Briefing",
    peek: "Phase 1: Secret Peek",
    discuss: "Phase 2: Discuss",
    "order-roll": "Phase 3: Roll for Order",
    speak: "Phase 4: Speak",
    vote: "Phase 5: Vote",
    "spy-guess": "Spy's Last Chance",
    reveal: "Reveal",
    // Solo skips "discuss" (nothing to huddle about alone), so its speak-2p/guess-2p stay one
    // phase number earlier than a real 2-team game's, which goes through discuss first — see
    // phaseLabel below, which overrides these two for the non-solo case.
    "speak-2p": "Phase 2: Speak",
    "guess-2p": "Phase 3: Guess",
    "reveal-2p": "Reveal",
    final: "Final Results",
  };

  // Every 2-player game (solo included) now goes through discuss before speak-2p/guess-2p (see
  // enterRoundStartPhase), so those two are always one phase number later than PHASES' own
  // solo-only numbering assumed.
  const phaseLabel = (p: Phase): string => {
    if (isTwoPlayer) {
      if (p === "speak-2p") return "Phase 3: Speak";
      if (p === "guess-2p") return "Phase 4: Guess";
    }
    return PHASES[p];
  };

  const arenaStyle: React.CSSProperties = {
    margin: "-20px", padding: "20px", borderRadius: "20px", position: "relative", overflow: "hidden",
    background: "radial-gradient(ellipse at 50% -15%,#1E293B 0%,#0F172A 55%,#020617 100%)",
  };

  // How to Play video: shared/HowToPlayModal.tsx — if this intro's rules change, the video (Desktop\classcade-videos) needs a re-make.
  if (phase === "intro") {
    return (
      <div style={{ ...arenaStyle, textAlign: "center" }}>
        <Starfield />
        {STYLE_TAG}
        <div style={{ position: "relative", zIndex: 1 }}>
          <GameTitle icon="ufo" name="Spy Among Us" colors={START_COLORS} />
          <GameSteps
            colors={START_COLORS}
            note={<>{isTwoPlayer ? "You can both score, or neither." : withCpus ? "Four players. Each round, one of them is the Spy." : `${teams.length} teams. Each round, one of them is the Spy.`}</>}
            steps={isTwoPlayer ? [
              { title: "Read", body: "Each side gets a different secret topic." },
              { title: "Speak", body: "Take turns talking about your topic without giving it away." },
              { title: "Guess", body: "Guess the other side's topic to score." },
            ] : [
              { title: "Read", body: withCpus ? "Every player gets the same secret topic, except one: the Spy." : "Every team gets the same secret topic, except one: the Spy." },
              { title: "Speak", body: "Take turns talking about your topic. The Spy tries to blend in." },
              { title: "Vote", body: "Vote for the Spy. Catch them to score. If they escape, they score." },
            ]}
          />
          <HowToPlayBar gameId={GM.id} gameName={GM.name} gameIcon={GAME_ICONS[GM.id]} accentColor={GM.color} />
          {canChoose && (
            <GameChoice<Mode>
              question="Who is playing?" colors={START_COLORS} helpId="start-opponent" value={mode} onChange={setMode}
              choices={realCount === 1 ? [
                { id: "cpu", icon: "robot", title: "Three computer players", body: "They say their sentences and vote. One of the four is the Spy." },
                { id: "teacher", icon: "school", title: "The teacher", body: "You each get a topic and guess the other one's." },
              ] : [
                { id: "cpu", icon: "robot", title: "Two computer players", body: "They say their sentences and vote. One of the four is the Spy." },
                { id: "teams", icon: "people", title: "Just the two teams", body: "They guess each other's topic." },
                { id: "teacher", icon: "school", title: "The teacher too", body: "You're the third team. One team is the Spy and everyone votes." },
              ]}
            />
          )}
          {classCpus && (
            <GameChoice<Level>
              question="How good are the computer players?" colors={START_COLORS} helpId="start-difficulty" value={classLevel} onChange={setClassLevel}
              choices={[
                { id: "easy", title: "Easy", body: "They often vote for the wrong player." },
                { id: "medium", title: "Medium", body: "In between." },
                { id: "hard", title: "Hard", body: "They vote well, and you can't read their sentences again." },
              ]}
            />
          )}
          <div style={{ display: "flex", gap: "10px", justifyContent: "center", flexWrap: "wrap", marginBottom: "24px" }}>
            {teams.map((team) => (
              <div
                key={team.id}
                style={{
                  background: team.color.dark,
                  border: "3px solid #1A1A2E",
                  boxShadow: "3px 3px 0 #1A1A2E",
                  borderRadius: "14px",
                  padding: "10px 18px",
                  fontWeight: "800",
                  fontSize: "14px",
                  color: "white",
                }}
              >
<TeamIcon team={team} /> {team.name}
              </div>
            ))}
          </div>
          {/* Always shown, even when a class-level session already exists (Class Check-In, or an
              earlier game's "Play on Phones") — a teacher choosing THIS game still needs the choice
              of Screen vs Phones for it specifically; picking Phones reuses the existing class-level
              code (see handlePickPhoneMode/ensurePhoneSession) rather than starting a new one. */}
          <>
          <ScreenOrPhones
            question="Where will teams see their secret topic?" colors={START_COLORS}
            screen="Teams come up one at a time to read it."
            phone="Each team reads it privately on its phone."
            value={inputMode} onScreen={handlePickScreenMode} onPhone={() => { if (introStep !== "qr") handlePickPhoneMode(); }}
          />

          {introStep === "qr" && sessionCode && (() => {
            const joinUrl = buildJoinUrl(sessionCode);
            return (
              <PhoneJoinPanel
                sessionCode={sessionCode} joinUrl={joinUrl} teams={people} connectedTeamIds={connectedTeamIds}
                accent="#38BDF8" panelBg="linear-gradient(160deg,#1E3A5F,#0F172A)" borderColor="#38BDF866"
                footer={
                    teacherJoining && (
                      <div style={{ fontSize: "12px", color: "#FCD34D", fontWeight: "700", marginBottom: "10px", lineHeight: 1.5 }}>
                        <Icon name="phone" size={12} /> Teacher playing too? Scan this with your own phone too and join as "Teacher" — that way your role stays hidden from the class, same as theirs.
                      </div>
                    )
                }
              />
            );
          })()}
          </>
          <button
            onClick={startMission}
            disabled={classCpus && (!talkLibrary || talkLibrary === "failed")}
            className="sau-btn"
            style={{
              display: "inline-flex", alignItems: "center", gap: "8px",
              background: "#38BDF8",
              color: "#0C1B2E",
              border: "3px solid #1A1A2E",
              borderRadius: "16px",
              padding: "16px 48px",
              fontSize: "19px",
              fontWeight: "900",
              cursor: "pointer",
              boxShadow: "6px 6px 0 #1A1A2E",
            }}
          >
            <Icon name="ufo" size={20} /> Start Mission!
          </button>
          {classCpus && talkLibrary === "failed" && <p role="alert" style={{ color: "#FCA5A5", fontSize: 15, fontWeight: 700 }}>The computer players couldn't load. Check the internet and refresh the page, or choose another way to play.</p>}
        </div>
      </div>
    );
  }

  if (phase === "final") {
    // Dense rank on points earned in THIS game (gameScoreByTeam), not team.score (the cross-game
    // running total) — two teams tied for the top both get gold instead of an arbitrary
    // array-order winner.
    const ranking = denseRank(teams, (team) => gameScoreByTeam[team.id] ?? 0).sort((a, b) => b.value - a.value);
    const winners = ranking.filter((r) => r.rank === 0);
    const isTie = winners.length > 1;
    const headline = isTie
      ? `${winners.map((w) => w.item.name).join(" & ")} tied for the sharpest crew!`
      : `${winners[0]?.item.name} outsmarted everyone!`;
    return (
      <div style={{ ...arenaStyle, textAlign: "center" }}>
        <Starfield />
        {STYLE_TAG}
        <div style={{ position: "relative", zIndex: 1 }}>
          <div style={{ marginBottom: "6px" }}><Icon name="ufo" size={44} color="#38BDF8" /></div>
          <div style={{ fontWeight: "900", fontSize: "22px", color: "#38BDF8", marginBottom: "16px" }}>{headline}</div>
          <div style={{ display: "grid", gridTemplateColumns: teamsGridCols(teams.length), gap: "10px", margin: "0 auto 20px", maxWidth: "760px" }}>
            {ranking.map(({ item: team, rank, value }) => {
              const spyCount = timesWasSpy[team.id] ?? 0;
              const spyWins = spyWinsByTeam[team.id] ?? 0;
              const crewWins = crewWinsByTeam[team.id] ?? 0;
              return (
                <div key={team.id} style={{ background: team.color.dark, border: "2px solid #1A1A2E", boxShadow: "3px 3px 0 #1A1A2E", borderRadius: "14px", padding: "12px" }}>
                  <div><RankBadge rank={rank} size={22} /></div>
                  <div style={{ fontWeight: "800", color: "white", fontSize: "14px", marginTop: "4px" }}><TeamIcon team={team} /> {team.name}</div>
                  <div style={{ color: "#38BDF8", fontWeight: "900", fontSize: "16px", marginTop: "4px" }}>{value} pts</div>
                  <div style={{ fontSize: "11px", color: "#94A3B8", fontWeight: "700", marginTop: "4px", display: "flex", alignItems: "center", justifyContent: "center", gap: "4px", flexWrap: "wrap" }}>
                    <Icon name="search" size={10} /> spy {spyCount}× (escaped {spyWins}×) · <Icon name="astronaut" size={10} /> caught/guessed right {crewWins}×
                  </div>
                </div>
              );
            })}
          </div>
          <button
            onClick={onEnd}
            className="sau-btn"
            style={{ display: "inline-flex", alignItems: "center", gap: "8px", background: "#38BDF8", color: "#0C1B2E", border: "3px solid #1A1A2E", borderRadius: "14px", padding: "14px 36px", fontSize: "17px", fontWeight: "900", cursor: "pointer", boxShadow: "5px 5px 0 #1A1A2E" }}
          >
            <Icon name="checkeredFlag" size={18} /> End Game
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={arenaStyle}>
      <Starfield />
      {STYLE_TAG}
      {/* Suppressed for a Class Check-In sitting — the class-level badge (LessonGamesGenerator.tsx's
          renderClassCheckInBadge) is the only floating reconnect button shown then, and it's the
          only one pointing at the right (class, not per-game) join URL. */}
      {inputMode === "phone" && sessionCode && !presetPhoneSession && (
        <PhoneReconnectBadge
          sessionCode={sessionCode} joinUrl={buildJoinUrl(sessionCode)}
          teams={people} connectedTeamIds={connectedTeamIds}
          accent="#38BDF8" panelBg="linear-gradient(160deg,#1E3A5F,#0F172A)" borderColor="#38BDF866"
        />
      )}
      <div style={{ position: "relative", zIndex: 1 }}>
        <div
          style={{
            background: PANEL_BG,
            border: PANEL_BORDER,
            boxShadow: "3px 3px 0 #1A1A2E",
            borderRadius: "14px",
            padding: "12px 20px",
            marginBottom: "14px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "8px",
          }}
        >
          <span style={{ color: "white", fontWeight: "900", fontSize: "16px", display: "inline-flex", alignItems: "center", gap: "6px" }}>
            <Icon name="ufo" size={15} /> Spy Among Us{isTwoPlayer ? " - 1v1" : ""} - Round {ri + 1}/{totalRounds}
          </span>
          <span
            style={{
              background: "#38BDF8",
              border: "2px solid #1A1A2E",
              color: "#0C1B2E",
              padding: "4px 14px",
              borderRadius: "20px",
              fontWeight: "700",
              fontSize: "13px",
            }}
          >
            {phaseLabel(phase)}
          </span>
        </div>

        {isTwoPlayer && phase === "peek" && peekIdx === 0 && (
          <div
            style={{
              background: "#1D4ED8",
              border: "2px solid #1A1A2E",
              boxShadow: "3px 3px 0 #1A1A2E",
              borderRadius: "12px",
              padding: "12px 16px",
              marginBottom: "14px",
              color: "white",
              fontSize: "13px",
              lineHeight: 1.6,
            }}
          >
            <div style={{ fontWeight: "900", fontSize: "14px", marginBottom: "4px", display: "flex", alignItems: "center", gap: "5px" }}><Icon name="ufo" size={13} /> 1v1 Mode</div>
            Both sides peek their secret card, get a minute to plan what they'll say, then each speaks about their topic. Afterwards, each side tries to guess what the other topic was.
          </div>
        )}

        {phase === "peek" && (
          <div style={{ textAlign: "center" }}>
            <div
              style={{
                background: peekTeam.color.dark,
                border: "4px solid #1A1A2E",
                boxShadow: "6px 6px 0 #1A1A2E",
                borderRadius: "20px",
                padding: "24px",
                maxWidth: "480px",
                margin: "0 auto 20px",
              }}
            >
              <div style={{ fontWeight: "900", fontSize: "22px", color: "white", marginBottom: "12px" }}>
                <TeamIcon team={peekTeam} /> {peekTeam.name} - your turn to look!
              </div>
              {!cardStays && <div style={{ fontSize: "14px", color: "#94A3B8", marginBottom: "16px" }}>Everyone else: eyes down!</div>}

              {!revealed ? (
                <button
                  onClick={() => setRevealed(true)}
                  className="sau-btn"
                  style={{
                    background: peekTeam.color.bg,
                    color: "white",
                    border: "3px solid #1A1A2E",
                    borderRadius: "14px",
                    padding: "16px 40px",
                    fontSize: "18px",
                    fontWeight: "900",
                    cursor: "pointer",
                    boxShadow: "5px 5px 0 #1A1A2E",
                    display: "inline-flex", alignItems: "center", gap: "8px",
                  }}
                >
                  <Icon name="satellite" size={16} /> Reveal my role
                </button>
              ) : (() => {
                const myPrompt = (isSpy(peekTeam.id) ? spyRound.spyPrompt : round.crewmatePrompt) ?? "";
                const { instruction, example } = splitPromptExample(myPrompt);
                return (
                <div>
                  <div
                    key={peekIdx}
                    style={{
                      background: isSpy(peekTeam.id) ? "#7F1D1D" : "#1D4ED8",
                      border: "3px solid #1A1A2E",
                      boxShadow: "4px 4px 0 #1A1A2E",
                      borderRadius: "16px",
                      padding: "20px",
                      marginBottom: "16px",
                      color: "white",
                      animation: "sauPopIn 0.35s ease-out",
                    }}
                  >
                    <div style={{ marginBottom: "8px" }}><Icon name={isSpy(peekTeam.id) ? "search" : "astronaut"} size={36} /></div>
                    <div style={{ fontWeight: "900", fontSize: "20px", marginBottom: "6px" }}>
                      {isSpy(peekTeam.id) ? "You are the SPY!" : "You are a CREWMATE"}
                    </div>
                    <div style={{ fontWeight: "900", marginBottom: "10px", lineHeight: 1.25 }}>
              <div style={{ fontSize: "14px", opacity: 0.85 }}>Your topic</div>
              <div style={{ fontSize: "24px", overflowWrap: "anywhere" }}>{isSpy(peekTeam.id) ? spyRound.spyTopic : round.crewmateTopic}</div>
            </div>
                    <div
                      style={{
                        background: "rgba(0,0,0,0.25)",
                        borderRadius: "12px",
                        padding: "14px",
                        fontSize: "15px",
                        lineHeight: 1.6,
                        fontWeight: "700",
                        marginBottom: "6px",
                        textAlign: "left",
                      }}
                    >
                      <div>{instruction}</div>
                      {example && (
                        <>
                          <div style={{ borderTop: "1px solid rgba(255,255,255,0.25)", margin: "10px 0 8px" }} />
                          <div style={{ fontSize: "10.5px", fontWeight: "900", textTransform: "uppercase", letterSpacing: "0.06em", opacity: 0.7, marginBottom: "4px" }}>Example</div>
                          <div style={{ fontWeight: "600", opacity: 0.9 }}>{example}</div>
                        </>
                      )}
                    </div>
                    {isSpy(peekTeam.id) && (
                      <div style={{ fontSize: "12px", opacity: 0.8, marginTop: "6px" }}>
                        Blend in and try to guess the real topic if you get caught.
                      </div>
                    )}
                  </div>

                  <button
                    onClick={() => {
                      setRevealed(false);
                      if (peekIdx + 1 < people.length) {
                        setPeekIdx((value) => value + 1);
                      } else {
                        // Same discuss-before-speaking rule as enterRoundStartPhase — everyone
                        // gets a moment to think before speaking, solo included.
                        if (isTwoPlayer) {
                          setTp2SpeakOrder([...teams].sort(() => Math.random() - 0.5));
                          setTp2SpeakIdx(0);
                        }
                        setPhase("discuss");
                      }
                    }}
                    className="sau-btn"
                    style={{
                      background: "rgba(255,255,255,0.1)",
                      color: "white",
                      border: "2px solid #1A1A2E",
                      boxShadow: "3px 3px 0 #1A1A2E",
                      borderRadius: "12px",
                      padding: "12px 28px",
                      fontSize: "15px",
                      fontWeight: "800",
                      cursor: "pointer",
                    }}
                  >
                    {cardStays ? "Okay, I've read it" : "Okay, I've read it - head down!"}
                    {cardStays ? "" : peekIdx + 1 < people.length ? ` (Next: ${teams[peekIdx + 1].name})` : " (Start discussion!)"}
                  </button>
                </div>
                );
              })()}
            </div>

            <div style={{ display: cardStays ? "none" : "flex", gap: "8px", justifyContent: "center" }}>
              {people.map((team, index) => (
                <div
                  key={team.id}
                  style={{
                    width: "12px",
                    height: "12px",
                    borderRadius: "50%",
                    background: index < peekIdx ? "#22C55E" : index === peekIdx ? team.color.bg : "#334155",
                  }}
                />
              ))}
            </div>
          </div>
        )}

        {cardStays && (phase === "discuss" || phase === "vote" || (phase === "speak" && (!selfPlay || speakTeam.id !== selfMe))) && (
          <div style={{ background: isSpy(selfMe) ? "#7F1D1D" : "#1D4ED8", border: "3px solid #1A1A2E", borderRadius: 14, padding: "10px 12px", marginBottom: 12, color: "#FFFFFF", textAlign: "center" }}>
            <div style={{ fontSize: 14, fontWeight: 700 }}>{isSpy(selfMe) ? "You are the SPY! Your topic:" : "Your topic:"}</div>
            <div style={{ fontSize: 19, fontWeight: 900, overflowWrap: "anywhere" }}>{isSpy(selfMe) ? spyRound.spyTopic : round.crewmateTopic}</div>
            {(phase === "discuss" || (phase === "speak" && speakTeam.id === selfMe)) && <div style={{ fontSize: 15, fontWeight: 600, lineHeight: 1.45, marginTop: 6 }}>{isSpy(selfMe) ? spyRound.spyPrompt : round.crewmatePrompt}</div>}
          </div>
        )}

        {phase === "discuss" && (
          <div>
            <div
              style={{
                background: PANEL_BG,
                border: "2px solid #1A1A2E",
                boxShadow: "3px 3px 0 #1A1A2E",
                borderRadius: "14px",
                padding: "18px",
                marginBottom: "16px",
                textAlign: "center",
              }}
            >
              <div style={{ fontWeight: "900", fontSize: "17px", color: "#7DD3FC", marginBottom: "6px", display: "flex", alignItems: "center", justifyContent: "center", gap: "6px" }}>
                <Icon name="satellite" size={15} /> Prepare your answer!
              </div>
              <p style={{ color: "#CBD5E1", fontSize: "14px", margin: "0 0 14px" }}>
                {cardStays ? "Think about what you will say. Talk about your topic, but never say what it is." : "Each team thinks about what they will say. Discuss quietly with your team and do not say your topic out loud."}
              </p>
              <div style={{ maxWidth: "300px", margin: "0 auto" }}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: "13px",
                    fontWeight: "700",
                    color: "#94A3B8",
                    marginBottom: "4px",
                  }}
                >
                  <span>Preparation time</span>
                  <span style={{ color: timerColor, fontWeight: "900", fontSize: "18px" }}>{timeLeft}s</span>
                </div>
                <div style={{ height: "10px", background: "#1E293B", borderRadius: "5px", overflow: "hidden" }}>
                  <div
                    style={{
                      height: "100%",
                      width: `${timerPct}%`,
                      background: timerColor,
                      borderRadius: "5px",
                      transition: "width 1s linear",
                    }}
                  />
                </div>
              </div>
            </div>
            <div style={{ textAlign: "center" }}>
              <button
                onClick={finishDiscuss}
                className="sau-btn"
                style={{
                  background: "#38BDF8",
                  color: "#0C1B2E",
                  border: "3px solid #1A1A2E",
                  boxShadow: "4px 4px 0 #1A1A2E",
                  borderRadius: "12px",
                  padding: "12px 28px",
                  fontSize: "15px",
                  fontWeight: "800",
                  cursor: "pointer",
                }}
              >
                {isTwoPlayer ? "Ready - Start Speaking!" : "Ready - Roll for Speaking Order!"}
              </button>
            </div>
          </div>
        )}

        {phase === "order-roll" && (
          <div style={{ textAlign: "center", padding: "8px 0" }}>
            <div style={{ fontWeight: "900", fontSize: "17px", color: "white", marginBottom: "16px" }}>
              Rolling for speaking order!
            </div>
            <div style={{ display: "flex", gap: "12px", justifyContent: "center", flexWrap: "wrap", marginBottom: "16px" }}>
              {teams.map((team, index) => (
                <div
                  key={team.id}
                  style={{
                    background: team.color.dark,
                    border: "3px solid #1A1A2E",
                    boxShadow: "3px 3px 0 #1A1A2E",
                    borderRadius: "16px",
                    padding: "12px 16px",
                    minWidth: "90px",
                    textAlign: "center",
                  }}
                >
                  <div style={{ fontWeight: "800", fontSize: "13px", color: "white", marginBottom: "4px" }}>
                    {team.name}
                  </div>
                  <div style={{ lineHeight: 1, minHeight: "44px" }}>
                    <DiceFace value={rollDice[index]} size={40} />
                  </div>
                  {rollDone && rollDice[index] != null && (
                    <div style={{ fontWeight: "900", fontSize: "13px", color: "white", marginTop: "4px" }}>
                      {rollDice[index]}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {rollDone && (
              <div>
                <div
                  style={{
                    background: PANEL_BG,
                    border: "2px solid #1A1A2E",
                    boxShadow: "3px 3px 0 #1A1A2E",
                    borderRadius: "12px",
                    padding: "12px 20px",
                    marginBottom: "16px",
                    display: "inline-block",
                  }}
                >
                  <div style={{ fontWeight: "700", fontSize: "13px", color: "#7DD3FC", marginBottom: "8px" }}>
                    Speaking order - highest roll goes first:
                  </div>
                  <div style={{ display: "flex", gap: "8px", justifyContent: "center", alignItems: "center", flexWrap: "wrap" }}>
                    {speakOrder.map((team, position) => (
                      <span key={team.id} style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                        <span style={{ fontWeight: "900", fontSize: "13px", color: "#94A3B8" }}>{position + 1}.</span>
                        <span
                          style={{
                            background: team.color.bg,
                            color: "white",
                            borderRadius: "8px",
                            padding: "3px 10px",
                            fontWeight: "800",
                            fontSize: "13px",
                          }}
                        >
                          {team.name}
                        </span>
                        {position < speakOrder.length - 1 && <span style={{ color: "#64748B" }}>→</span>}
                      </span>
                    ))}
                  </div>
                </div>
                <div>
                  <button
                    onClick={() => setPhase("speak")}
                    className="sau-btn"
                    style={{
                      background: "#38BDF8",
                      color: "#0C1B2E",
                      border: "3px solid #1A1A2E",
                      boxShadow: "4px 4px 0 #1A1A2E",
                      borderRadius: "12px",
                      padding: "12px 28px",
                      fontSize: "15px",
                      fontWeight: "800",
                      cursor: "pointer",
                    }}
                  >
                    Start Speaking!
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {phase === "speak" && (
          <div>
            <div
              style={{
                background: speakTeam.color.dark,
                border: "3px solid #1A1A2E",
                boxShadow: "4px 4px 0 #1A1A2E",
                borderRadius: "16px",
                padding: "20px",
                textAlign: "center",
                marginBottom: "14px",
              }}
            >
              <div style={{ fontWeight: "900", fontSize: "20px", color: "white", marginBottom: "8px", display: "flex", alignItems: "center", justifyContent: "center", gap: "6px" }}>
                <Icon name="mic" size={17} /> <TeamIcon team={speakTeam} /> {speakTeam.name} - speak now!
              </div>
              {withCpus && isSoloCpu(speakTeam.id) ? (
                talkOf(speakTeam) && <div style={{ marginBottom: 14 }}><TalkCard talk={talkOf(speakTeam)!} /></div>
              ) : !selfPlay && (
                <div style={{ fontSize: "14px", color: "#94A3B8", marginBottom: "14px" }}>
                  {classCpus && realCount === 1 ? "Say 3 or 4 sentences about your topic, but never say what it is." : "Answer your prompt. Other teams: listen carefully for anything that seems off."}
                </div>
              )}
              {selfPlay && speakTeam.id === selfMe ? (
                <div style={{ background: "#FFFFFF", color: "#1A1A2E", border: "3px solid #1A1A2E", borderRadius: 14, padding: 12 }}>
                  {/* The whole card, right above the button: on a phone nothing higher up is on the screen while speaking. */}
                  <div style={{ background: isSpy(selfMe) ? "#7F1D1D" : "#1D4ED8", borderRadius: 10, padding: "9px 11px", marginBottom: 10, color: "#FFFFFF" }}>
                    <div style={{ fontSize: 14, fontWeight: 700 }}>{isSpy(selfMe) ? "You are the SPY! Your card:" : "Your card:"}</div>
                    <div style={{ fontSize: 18, fontWeight: 900, overflowWrap: "anywhere" }}>{isSpy(selfMe) ? spyRound.spyTopic : round.crewmateTopic}</div>
                    <div style={{ fontSize: 15, fontWeight: 600, lineHeight: 1.4, marginTop: 4 }}>{isSpy(selfMe) ? spyRound.spyPrompt : round.crewmatePrompt}</div>
                  </div>
                  <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 10 }}>Say 2 or 3 sentences about it.</div>
                  <SpeakAnswer key={ri} task={selfTask} question={selfQuestion} onMark={selfSpeaks} />
                </div>
              ) : classCpus && realCount === 1 && speakTeam.id === selfMe && isSpy(selfMe) ? (
                <div>
                  <div style={{ fontWeight: 800, fontSize: 15, color: "white", marginBottom: 10 }}>Teacher: could you tell it was a different topic?</div>
                  <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
                    {([[false, "No, well hidden", "#22C55E"], [true, "Yes, too easy to spot", "#F59E0B"]] as const).map(([gave, label, bg]) => (
                      <button key={label} onClick={() => { setGaveAway(gave); nextSpeaker(); }} className="sau-btn" style={{ background: bg, color: "#1A1A2E", border: "3px solid #1A1A2E", boxShadow: "4px 4px 0 #1A1A2E", borderRadius: 12, padding: "12px 24px", fontSize: 15, fontWeight: 800, cursor: "pointer" }}>{label}</button>
                    ))}
                  </div>
                </div>
              ) : <button
                onClick={nextSpeaker}
                className="sau-btn"
                style={{
                  background: speakTeam.color.bg,
                  color: "white",
                  border: "3px solid #1A1A2E",
                  boxShadow: "4px 4px 0 #1A1A2E",
                  borderRadius: "12px",
                  padding: "12px 28px",
                  fontSize: "15px",
                  fontWeight: "800",
                  cursor: "pointer",
                }}
              >
                Done - {speakIdx + 1 < speakOrder.length ? `Next: ${speakOrder[speakIdx + 1].name}` : "Go to vote!"}
              </button>}
            </div>

            <div style={{ display: "flex", gap: "8px", justifyContent: "center", flexWrap: "wrap" }}>
              {speakOrder.map((team, index) => (
                <div
                  key={team.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "4px",
                    background: index < speakIdx ? "rgba(34,197,94,0.15)" : index === speakIdx ? `${team.color.bg}33` : "rgba(255,255,255,0.05)",
                    border: `2px solid ${index < speakIdx ? "#22C55E" : index === speakIdx ? team.color.bg : "#334155"}`,
                    borderRadius: "8px",
                    padding: "4px 10px",
                    fontSize: "12px",
                    fontWeight: "800",
                    color: index < speakIdx ? "#86EFAC" : "white",
                  }}
                >
                  <Icon name={index < speakIdx ? "check" : index === speakIdx ? "mic" : "hourglass"} size={11} /> {team.name}
                </div>
              ))}
            </div>
          </div>
        )}

        {phase === "vote" && (
          <div>
            <div
              style={{
                borderRadius: "16px",
                border: "2px solid #EF4444",
                padding: "14px 18px",
                marginBottom: "16px",
                textAlign: "center",
                animation: "sauAlarmFlash 1.1s ease-in-out infinite, sauAlarmGlow 1.1s ease-in-out infinite",
              }}
            >
              <div style={{ marginBottom: "4px" }}><Icon name="warning" size={26} color="#FCA5A5" /></div>
              <div style={{ fontWeight: "900", fontSize: "17px", color: "#FCA5A5" }}>SOUND THE ALARM</div>
              <p style={{ color: "#E2E8F0", fontWeight: "700", fontSize: "14px", margin: "6px 0 0" }}>
                {cardStays ? (isSpy(selfMe) ? "You're the spy! Vote for someone else and hope they don't vote for you." : "Who was talking about a different topic?") : withCpus ? "Who do you think is the spy? Vote, and then the computer players vote too." : "Who do you think is the spy? Each team votes."}
              </p>
            </div>
            {withCpus && level !== "hard" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 14 }}>
                {speakOrder.map(talkOf).filter(t => t !== null).map(t => <TalkCard key={t.team.id} talk={t} />)}
              </div>
            )}
            <div style={{ display: "flex", flexDirection: "column", gap: "12px", marginBottom: "16px" }}>
              {people.map((voter) => (
                <div
                  key={voter.id}
                  style={{
                    background: voter.color.dark,
                    border: "2px solid #1A1A2E",
                    boxShadow: "3px 3px 0 #1A1A2E",
                    borderRadius: "12px",
                    padding: "12px 14px",
                  }}
                >
                  <div style={{ fontWeight: "800", color: "white", fontSize: "14px", marginBottom: "8px" }}>
                    <TeamIcon team={voter} /> {voter.name} suspects:
                  </div>
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                    {teams
                      .filter((team) => team.id !== voter.id)
                      .map((suspect) => (
                        <button
                          key={suspect.id}
                          onClick={() => castVote(voter.id, suspect.id)}
                          className="sau-btn"
                          style={{
                            background: votes[voter.id] === suspect.id ? suspect.color.bg : "rgba(255,255,255,0.06)",
                            color: votes[voter.id] === suspect.id ? "white" : "#E2E8F0",
                            border: "2px solid #1A1A2E",
                            boxShadow: "2px 2px 0 #1A1A2E",
                            borderRadius: "8px",
                            padding: "6px 14px",
                            fontWeight: "700",
                            fontSize: "13px",
                            cursor: "pointer",
                          }}
                        >
                          <span style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}><Icon name="warning" size={12} /> {suspect.name}</span>
                          {voteCounts[suspect.id] > 0 && ` (${voteCounts[suspect.id]})`}
                        </button>
                      ))}
                  </div>
                </div>
              ))}
            </div>
            <div style={{ textAlign: "center" }}>
              <button
                onClick={() => resolveVotes(votesWithCpus())}
                disabled={!allVoted}
                className="sau-btn"
                style={{
                  background: allVoted ? "#EF4444" : "#334155",
                  color: "white",
                  border: "3px solid #1A1A2E",
                  boxShadow: allVoted ? "4px 4px 0 #1A1A2E" : "none",
                  borderRadius: "12px",
                  padding: "12px 28px",
                  fontSize: "15px",
                  fontWeight: "800",
                  cursor: allVoted ? "pointer" : "not-allowed",
                  display: "inline-flex", alignItems: "center", gap: "8px",
                }}
              >
                <Icon name="warning" size={16} /> Count the votes!
              </button>
              {!allVoted && !selfPlay && <p style={{ color: "#64748B", fontSize: "13px", marginTop: "6px" }}>Waiting for all teams to vote</p>}
            </div>
          </div>
        )}

        {cpuGuessing && (
          <div role="status" style={{ background: "#7F1D1D", border: "3px solid #1A1A2E", borderRadius: "16px", padding: "24px", color: "white", boxShadow: "5px 5px 0 #1A1A2E", textAlign: "center" }}>
            <div style={{ marginBottom: "10px" }}><Icon name="search" size={36} /></div>
            <div style={{ fontWeight: "900", fontSize: "20px", marginBottom: "8px" }}>{spyTeam.name} was the spy, and you caught them!</div>
            <div style={{ fontSize: "15px" }}>{spyTeam.name} can still win points. They are guessing your topic…</div>
          </div>
        )}

        {phase === "spy-guess" && !cpuGuessing && (
          <div style={{ textAlign: "center" }}>
            <div
              style={{
                background: "#7F1D1D",
                border: "3px solid #1A1A2E",
                borderRadius: "16px",
                padding: "24px",
                marginBottom: "16px",
                color: "white",
                boxShadow: "5px 5px 0 #1A1A2E",
              }}
            >
              <div style={{ marginBottom: "10px" }}><Icon name="search" size={36} /></div>
              <div style={{ fontWeight: "900", fontSize: "20px", marginBottom: "8px" }}>{spyTeam.name} - you've been caught!</div>
              <div style={{ fontSize: "14px", opacity: 0.85, marginBottom: "16px" }}>
                But you can still win. Guess the real topic the other teams were using.
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "10px", maxWidth: "320px", margin: "0 auto 16px" }}>
                {spyGuessOptions.map((option) => (
                  <button
                    key={option}
                    onClick={() => setSpyGuess(option)}
                    className="sau-btn"
                    style={{
                      background: spyGuess === option ? "#38BDF8" : "rgba(255,255,255,0.1)",
                      color: spyGuess === option ? "#0C1B2E" : "white",
                      border: "2px solid #1A1A2E",
                      boxShadow: "3px 3px 0 #1A1A2E",
                      borderRadius: "10px",
                      padding: "10px 16px",
                      fontWeight: "800",
                      fontSize: "15px",
                      cursor: "pointer",
                    }}
                  >
                    {option}
                  </button>
                ))}
              </div>
              <button
                onClick={() => resolveSpyGuess(spyGuess)}
                disabled={!spyGuess}
                className="sau-btn"
                style={{
                  background: spyGuess ? "#38BDF8" : "#4B5563",
                  color: spyGuess ? "#0C1B2E" : "white",
                  border: "3px solid #1A1A2E",
                  boxShadow: spyGuess ? "4px 4px 0 #1A1A2E" : "none",
                  borderRadius: "12px",
                  padding: "12px 28px",
                  fontSize: "15px",
                  fontWeight: "900",
                  cursor: spyGuess ? "pointer" : "not-allowed",
                }}
              >
                Lock in my answer!
              </button>
            </div>
          </div>
        )}

        {phase === "reveal" && (
          <div>
            <div style={{ textAlign: "center", marginBottom: "14px", position: "relative", minHeight: "60px" }}>
              <div key={ri} style={{ marginBottom: "8px", display: "inline-block", animation: "sauEject 1.4s ease-in forwards" }}><Icon name="search" size={40} /></div>
              <div style={{ fontWeight: "900", fontSize: "20px", color: "#FCA5A5", display: "flex", alignItems: "center", justifyContent: "center", gap: "6px" }}>
                <Icon name="close" size={17} /> {spyTeam.name} was the Spy!
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", marginBottom: "14px" }}>
              <div style={{ background: "#1E3A8A", border: "2px solid #1A1A2E", boxShadow: "3px 3px 0 #1A1A2E", borderRadius: "12px", padding: "14px" }}>
                <div style={{ fontWeight: "800", fontSize: "12px", color: "#93C5FD", marginBottom: "8px" }}>CREWMATE TOPIC</div>
                <div style={{ fontWeight: "900", fontSize: "16px", color: "white", marginBottom: "8px" }}>{round.crewmateTopic}</div>
                <div style={{ fontSize: "13px", color: "#CBD5E1", lineHeight: 1.5, fontStyle: "italic" }}>"{round.crewmatePrompt}"</div>
              </div>
              <div style={{ background: "#7F1D1D", border: "2px solid #1A1A2E", boxShadow: "3px 3px 0 #1A1A2E", borderRadius: "12px", padding: "14px" }}>
                <div style={{ fontWeight: "800", fontSize: "12px", color: "#FCA5A5", marginBottom: "8px" }}>SPY TOPIC</div>
                <div style={{ fontWeight: "900", fontSize: "16px", color: "white", marginBottom: "8px" }}>{spyRound.spyTopic}</div>
                <div style={{ fontSize: "13px", color: "#FECACA", lineHeight: 1.5, fontStyle: "italic" }}>"{spyRound.spyPrompt}"</div>
              </div>
            </div>

            <div style={{ position: "relative", background: "rgba(56,189,248,0.1)", border: "2px solid #1A1A2E", boxShadow: "3px 3px 0 #1A1A2E", borderRadius: "12px", padding: "12px", marginBottom: "14px" }}>
              <div style={{ position: "absolute", top: "8px", right: "8px" }}>
                <FlagPromptButton gameId="spy" questionData={round} />
              </div>
              <div style={{ fontWeight: "800", fontSize: "13px", color: "#7DD3FC", marginBottom: "4px" }}>The difference</div>
              <div style={{ color: "#E2E8F0", fontSize: "14px" }}>{revealExplanation}</div>
            </div>

            {spyGuess && (
              <div
                style={{
                  background: spyGuess === round.crewmateTopic ? "rgba(239,68,68,0.12)" : "rgba(34,197,94,0.12)",
                  border: `2px solid ${spyGuess === round.crewmateTopic ? "#EF4444" : "#22C55E"}`,
                  boxShadow: `3px 3px 0 ${spyGuess === round.crewmateTopic ? "#EF4444" : "#22C55E"}`,
                  borderRadius: "12px",
                  padding: "12px",
                  marginBottom: "14px",
                  textAlign: "center",
                }}
              >
                {spyGuess === round.crewmateTopic ? (
                  <div style={{ fontWeight: "900", color: "#FCA5A5", display: "flex", alignItems: "center", justifyContent: "center", gap: "6px" }}>
                    <Icon name="search" size={15} /> {spyTeam.name} guessed "{spyGuess}" - correct! Spy earns +60 pts.
                  </div>
                ) : (
                  <div style={{ fontWeight: "900", color: "#86EFAC", display: "flex", alignItems: "center", justifyContent: "center", gap: "6px" }}>
                    <Icon name="astronaut" size={15} /> {spyTeam.name} guessed "{spyGuess}" - wrong! Crewmates win +80 pts each.
                  </div>
                )}
              </div>
            )}

            <div style={{ background: "rgba(255,255,255,0.05)", border: "2px solid #1A1A2E", boxShadow: "3px 3px 0 #1A1A2E", borderRadius: "12px", padding: "12px", marginBottom: "14px" }}>
              <div style={{ fontWeight: "800", fontSize: "13px", color: "#94A3B8", marginBottom: "8px" }}>Vote results:</div>
              {teams.map((team) => {
                const accused = teams.find((candidate) => candidate.id === votes[team.id]);
                const correct = votes[team.id] === spyTeam.id;
                return (
                  <div key={team.id} style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px", fontSize: "13px" }}>
                    <span style={{ fontWeight: "700", color: "white" }}>{team.name}:</span>
                    <span style={{ color: correct ? "#4ADE80" : "#F87171", fontWeight: "700", display: "inline-flex", alignItems: "center", gap: "4px" }}>
                      <Icon name={correct ? "check" : "close"} size={11} /> voted {accused?.name}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* The scoreboard at the top doesn't have every computer player. */}
            {classCpus && (
              <div style={{ background: "rgba(255,255,255,0.05)", border: "2px solid #1A1A2E", boxShadow: "3px 3px 0 #1A1A2E", borderRadius: 12, padding: 12, marginBottom: 14 }}>
                <div style={{ fontWeight: 800, fontSize: 13, color: "#94A3B8", marginBottom: 8 }}>Points in this game:</div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {[...teams].sort((a, b) => (gameScoreByTeam[b.id] ?? 0) - (gameScoreByTeam[a.id] ?? 0)).map(t => (
                    <span key={t.id} style={{ background: t.color.dark, color: "white", borderRadius: 8, padding: "6px 12px", fontWeight: 800, fontSize: 15 }}><TeamIcon team={t} /> {t.name}: {gameScoreByTeam[t.id] ?? 0}</span>
                  ))}
                </div>
              </div>
            )}

            <div style={{ textAlign: "center" }}>
              <button
                onClick={nextRound}
                className="sau-btn"
                style={{
                  background: "#38BDF8",
                  color: "#0C1B2E",
                  border: "3px solid #1A1A2E",
                  boxShadow: "4px 4px 0 #1A1A2E",
                  borderRadius: "12px",
                  padding: "12px 28px",
                  fontSize: "15px",
                  fontWeight: "800",
                  cursor: "pointer",
                  display: "inline-flex", alignItems: "center", gap: "8px",
                }}
              >
                {ri + 1 >= totalRounds ? <><Icon name="trophy" size={17} /> See Final Results</> : "Next Round"}
              </button>
            </div>
          </div>
        )}

        {phase === "speak-2p" &&
          (() => {
            const speaker = tp2SpeakOrder[tp2SpeakIdx] ?? teams[0];
            const isLast = tp2SpeakIdx >= tp2SpeakOrder.length - 1;
            return (
              <div>
                <div
                  style={{
                    background: speaker.color.dark,
                    border: "3px solid #1A1A2E",
                    boxShadow: "4px 4px 0 #1A1A2E",
                    borderRadius: "16px",
                    padding: "22px",
                    textAlign: "center",
                    marginBottom: "14px",
                  }}
                >
                  <div style={{ fontWeight: "900", fontSize: "20px", color: "white", marginBottom: "8px", display: "flex", alignItems: "center", justifyContent: "center", gap: "6px" }}>
                    <Icon name="mic" size={17} /> <TeamIcon team={speaker} /> {speaker.name} - speak now!
                  </div>
                  <div style={{ fontSize: "14px", color: "#94A3B8", marginBottom: "16px" }}>
                    Talk about your topic. Do not say what your role is - your opponent is listening carefully.
                  </div>
                  <button
                    onClick={() => {
                      if (isLast) {
                        setTp2GuessIdx(0);
                        setTp2Guesses({});
                        setPhase("guess-2p");
                      } else {
                        setTp2SpeakIdx((value) => value + 1);
                      }
                    }}
                    className="sau-btn"
                    style={{
                      background: speaker.color.bg,
                      color: "white",
                      border: "3px solid #1A1A2E",
                      boxShadow: "4px 4px 0 #1A1A2E",
                      borderRadius: "12px",
                      padding: "12px 28px",
                      fontSize: "15px",
                      fontWeight: "800",
                      cursor: "pointer",
                    }}
                  >
                    Done - {isLast ? "Start guessing!" : `Next: ${tp2SpeakOrder[tp2SpeakIdx + 1].name}`}
                  </button>
                </div>
                <div style={{ display: "flex", gap: "8px", justifyContent: "center" }}>
                  {tp2SpeakOrder.map((team, index) => (
                    <div
                      key={team.id}
                      style={{
                        width: "12px",
                        height: "12px",
                        borderRadius: "50%",
                        background: index < tp2SpeakIdx ? "#22C55E" : index === tp2SpeakIdx ? team.color.bg : "#334155",
                      }}
                    />
                  ))}
                </div>
              </div>
            );
          })()}

        {phase === "guess-2p" &&
          (() => {
            const spyPlayer = teams[spyTeamIdx];
            const crewPlayer = teams.find((team) => team.id !== spyPlayer.id) ?? teams[0];
            const guesserOrder = [spyPlayer, crewPlayer];
            const guesser = guesserOrder[tp2GuessIdx] ?? guesserOrder[0];
            const isSpyGuessing = guesser.id === spyPlayer.id;
            const isLastGuesser = tp2GuessIdx >= guesserOrder.length - 1;

            return (
              <div>
                <div
                  style={{
                    background: "rgba(245,158,11,0.12)",
                    border: "2px solid #F59E0B",
                    borderRadius: "12px",
                    padding: "12px",
                    textAlign: "center",
                    marginBottom: "14px",
                  }}
                >
                  <div style={{ fontWeight: "800", color: "#FCD34D", fontSize: "14px" }}>
                    {guesserOrder[tp2GuessIdx === 0 ? 1 : 0].name} - look away! It is {guesser.name}'s turn to guess.
                  </div>
                </div>

                <div
                  style={{
                    background: isSpyGuessing ? "#7F1D1D" : "#1D4ED8",
                    border: "3px solid #1A1A2E",
                    boxShadow: "4px 4px 0 #1A1A2E",
                    borderRadius: "16px",
                    padding: "24px",
                    marginBottom: "16px",
                    color: "white",
                    textAlign: "center",
                  }}
                >
                  <div style={{ marginBottom: "10px" }}><Icon name={isSpyGuessing ? "search" : "astronaut"} size={32} /></div>
                  <div style={{ fontWeight: "900", fontSize: "18px", marginBottom: "6px" }}>{guesser.name}</div>
                  <div style={{ fontSize: "14px", opacity: 0.85, marginBottom: "18px" }}>
                    {isSpyGuessing
                      ? "You were the spy. Based on what you heard, what topic was your opponent talking about?"
                      : "You were the crewmate. Based on what you heard, what was the spy's topic?"}
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: "10px", maxWidth: "340px", margin: "0 auto 18px" }}>
                    {spyGuessOptions.map((option) => (
                      <button
                        key={option}
                        onClick={() => setTp2Guesses((current) => ({ ...current, [guesser.id]: option }))}
                        className="sau-btn"
                        style={{
                          background: tp2Guesses[guesser.id] === option ? "#38BDF8" : "rgba(255,255,255,0.10)",
                          color: tp2Guesses[guesser.id] === option ? "#0C1B2E" : "white",
                          border: "2px solid #1A1A2E",
                          boxShadow: "3px 3px 0 #1A1A2E",
                          borderRadius: "10px",
                          padding: "10px 16px",
                          fontWeight: "800",
                          fontSize: "15px",
                          cursor: "pointer",
                          textAlign: "left",
                        }}
                      >
                        {tp2Guesses[guesser.id] === option ? "✓ " : "○ "}
                        {option}
                      </button>
                    ))}
                  </div>

                  <button
                    onClick={() => {
                      if (!tp2Guesses[guesser.id]) return;
                      if (isLastGuesser) {
                        resolve2pGuesses();
                      } else {
                        setTp2GuessIdx((value) => value + 1);
                      }
                    }}
                    disabled={!tp2Guesses[guesser.id]}
                    className="sau-btn"
                    style={{
                      background: tp2Guesses[guesser.id] ? "#38BDF8" : "#4B5563",
                      color: tp2Guesses[guesser.id] ? "#0C1B2E" : "white",
                      border: "3px solid #1A1A2E",
                      boxShadow: tp2Guesses[guesser.id] ? "4px 4px 0 #1A1A2E" : "none",
                      borderRadius: "12px",
                      padding: "12px 28px",
                      fontSize: "15px",
                      fontWeight: "900",
                      cursor: tp2Guesses[guesser.id] ? "pointer" : "not-allowed",
                    }}
                  >
                    {isLastGuesser ? "Reveal answers!" : `Lock in - pass to ${guesserOrder[1].name}`}
                  </button>
                </div>
              </div>
            );
          })()}

        {phase === "reveal-2p" &&
          (() => {
            const spyPlayer = teams[spyTeamIdx];
            const crewPlayer = teams.find((team) => team.id !== spyPlayer.id) ?? teams[0];
            const spyGuessedRight = tp2Guesses[spyPlayer.id] === round.crewmateTopic;
            const crewGuessedRight = tp2Guesses[crewPlayer.id] === spyRound.spyTopic;
            // round.explanation describes the authored crew/spy pair — wrong once the spy's round was drawn independently.
            const explanation = revealExplanation;

            return (
              <div style={{ position: "relative" }}>
                {/* zIndex needed: the spy card below also sets position:relative, and without an
                    explicit stacking order it paints after (on top of) this button in tree order,
                    silently swallowing clicks even though the button is visually present. */}
                <div style={{ position: "absolute", top: 0, right: 0, zIndex: 2 }}>
                  <FlagPromptButton gameId="spy" questionData={round} />
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginBottom: "14px" }}>
                  <div
                    style={{
                      background: crewPlayer.color.dark,
                      border: "3px solid #1A1A2E",
                      boxShadow: "4px 4px 0 #1A1A2E",
                      borderRadius: "14px",
                      padding: "14px",
                      textAlign: "center",
                    }}
                  >
                    <div style={{ marginBottom: "4px" }}><Icon name="astronaut" size={28} /></div>
                    <div style={{ fontWeight: "900", fontSize: "14px", color: "white" }}>{crewPlayer.name}</div>
                    <div style={{ fontSize: "12px", color: "#94A3B8", marginBottom: "8px" }}>
                      was the Crewmate
                    </div>
                    <div
                      style={{
                        background: "rgba(255,255,255,0.1)",
                        borderRadius: "8px",
                        padding: "6px 10px",
                        fontSize: "12px",
                        fontWeight: "700",
                        color: "#93C5FD",
                      }}
                    >
                      Topic: {round.crewmateTopic}
                    </div>
                  </div>
                  <div
                    key={ri}
                    style={{
                      background: "#7F1D1D",
                      border: "3px solid #1A1A2E",
                      boxShadow: "4px 4px 0 #1A1A2E",
                      borderRadius: "14px",
                      padding: "14px",
                      textAlign: "center",
                      position: "relative",
                    }}
                  >
                    <div style={{ marginBottom: "4px", display: "inline-block", animation: "sauEject 1.4s ease-in forwards" }}><Icon name="search" size={28} /></div>
                    <div style={{ fontWeight: "900", fontSize: "14px", color: "white" }}>{spyPlayer.name}</div>
                    <div style={{ fontSize: "12px", color: "#FCA5A5", marginBottom: "8px" }}>was the Spy</div>
                    <div
                      style={{
                        background: "rgba(255,255,255,0.08)",
                        borderRadius: "8px",
                        padding: "6px 10px",
                        fontSize: "12px",
                        fontWeight: "700",
                        color: "#FECACA",
                      }}
                    >
                      Topic: {spyRound.spyTopic}
                    </div>
                  </div>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginBottom: "14px" }}>
                  <div
                    style={{
                      background: spyGuessedRight ? "rgba(34,197,94,0.15)" : "rgba(239,68,68,0.15)",
                      border: `2px solid ${spyGuessedRight ? "#22C55E" : "#EF4444"}`,
                      boxShadow: `3px 3px 0 ${spyGuessedRight ? "#22C55E" : "#EF4444"}`,
                      borderRadius: "12px",
                      padding: "14px",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px" }}>
                      <Icon name={spyGuessedRight ? "check" : "close"} size={18} />
                      <span style={{ fontWeight: "900", fontSize: "14px", color: spyGuessedRight ? "#86EFAC" : "#FCA5A5" }}>
                        {spyPlayer.name} (Spy) guessed the crewmate topic:
                      </span>
                    </div>
                    <div style={{ fontSize: "13px", color: "#E2E8F0", marginBottom: "4px" }}>
                      Guessed: <strong>"{tp2Guesses[spyPlayer.id] || "-"}"</strong>
                    </div>
                    <div style={{ fontSize: "13px", color: "#E2E8F0" }}>
                      Correct answer: <strong>"{round.crewmateTopic}"</strong>
                    </div>
                    {spyGuessedRight && (
                      <div style={{ marginTop: "6px", fontWeight: "700", fontSize: "13px", color: "#86EFAC" }}>
                        Spy earns 100 pts!
                      </div>
                    )}
                  </div>

                  <div
                    style={{
                      background: crewGuessedRight ? "rgba(34,197,94,0.15)" : "rgba(239,68,68,0.15)",
                      border: `2px solid ${crewGuessedRight ? "#22C55E" : "#EF4444"}`,
                      boxShadow: `3px 3px 0 ${crewGuessedRight ? "#22C55E" : "#EF4444"}`,
                      borderRadius: "12px",
                      padding: "14px",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px" }}>
                      <Icon name={crewGuessedRight ? "check" : "close"} size={18} />
                      <span style={{ fontWeight: "900", fontSize: "14px", color: crewGuessedRight ? "#86EFAC" : "#FCA5A5" }}>
                        {crewPlayer.name} (Crewmate) guessed the spy topic:
                      </span>
                    </div>
                    <div style={{ fontSize: "13px", color: "#E2E8F0", marginBottom: "4px" }}>
                      Guessed: <strong>"{tp2Guesses[crewPlayer.id] || "-"}"</strong>
                    </div>
                    <div style={{ fontSize: "13px", color: "#E2E8F0" }}>
                      Correct answer: <strong>"{spyRound.spyTopic}"</strong>
                    </div>
                    {crewGuessedRight && (
                      <div style={{ marginTop: "6px", fontWeight: "700", fontSize: "13px", color: "#86EFAC" }}>
                        Crewmate earns 100 pts!
                      </div>
                    )}
                  </div>
                </div>

                <div style={{ background: "rgba(56,189,248,0.1)", border: "2px solid #1A1A2E", boxShadow: "3px 3px 0 #1A1A2E", borderRadius: "12px", padding: "12px", marginBottom: "14px" }}>
                  <div style={{ fontWeight: "800", fontSize: "13px", color: "#7DD3FC", marginBottom: "4px" }}>The difference</div>
                  <div style={{ color: "#E2E8F0", fontSize: "14px" }}>{explanation}</div>
                </div>

                <div style={{ textAlign: "center" }}>
                  <button
                    onClick={nextRound}
                    className="sau-btn"
                    style={{
                      background: "#38BDF8",
                      color: "#0C1B2E",
                      border: "3px solid #1A1A2E",
                      boxShadow: "4px 4px 0 #1A1A2E",
                      borderRadius: "12px",
                      padding: "12px 28px",
                      fontSize: "15px",
                      fontWeight: "800",
                      cursor: "pointer",
                      display: "inline-flex", alignItems: "center", gap: "8px",
                    }}
                  >
                    {ri + 1 >= totalRounds ? <><Icon name="trophy" size={17} /> See Final Results</> : "Next Round"}
                  </button>
                </div>
              </div>
            );
          })()}
      </div>
    </div>
  );
}
