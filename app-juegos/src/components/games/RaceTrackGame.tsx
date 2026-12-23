import { useState, useRef, useEffect } from "react";
import { TeamIcon } from "../shared/TeamIcon";
import { Icon, type IconName } from "../shared/Icon";
import { RankBadge } from "../shared/RankBadge";
import type { RealtimeChannel } from "@supabase/supabase-js";
import type { GameProps, QuestionData } from "../../types";
import { QuestionCard } from "../shared/QuestionCard";
import { teamsGridCols, GAME_MODES, GAME_ICONS } from "../../data/constants";
import { useTurnTimer } from "../../hooks/useTurnTimer";
import { TurnTimerBar } from "../shared/TurnTimerBar";
import { HowToPlayBar } from "../shared/HowToPlayModal";
import { PhoneJoinPanel } from "../shared/PhoneJoinPanel";
import { PhoneReconnectBadge } from "../shared/PhoneReconnectBadge";
import { playSound, type SoundName } from "../../lib/sounds";
import { setMusicContext, setMusicGame, stopMusic } from "../../lib/music";
import {
  generateSessionCode, openRaceTrackChannel, closeChannel,
  type RaceTrackPhase, type RaceTrackStatePayload, type RaceTrackActionPayload,
  type RaceTrackSpaceKind, type RaceTrackSpaceInfo,
} from "../../lib/liveSession";

// How long the screen waits after the first buzz of a round before resolving a winner — long
// enough to absorb ordinary same-room wifi jitter between phones (so "first" reflects who actually
// tapped first, not whoever's connection happened to reach the server first), short enough that the
// room never feels a lag. See the buzzer plan for the full reasoning.
const BUZZ_WINDOW_MS = 200;

const GM = GAME_MODES.find(g => g.id === "racetrack")!;

const TOTAL = 60;
// Solo play has no rival team to "beat to the answer," so a per-question countdown replaces
// that tension — answer before it expires or the turn is skipped, same idea as every other
// timed game in this codebase. No CPU/teacher rival fits a shared-track board game where the
// board itself (dice, spaces, effects, coins) already carries the whole solo experience — per
// teacher feedback, difficulty levels for this countdown (mirroring Vault Heist's own timer-speed
// dial) are what solo actually needs, not an opponent.
type Difficulty = "easy" | "medium" | "hard";
const SOLO_TASK_SECONDS_BY_DIFFICULTY: Record<Difficulty, number> = { easy: 45, medium: 30, hard: 18 };

type ZoneDef = { id: string; label: string; short: string; icon: IconName; color: string; end: number };
const ZONES: ZoneDef[] = [
  { id: "correct grammar mistakes", label: "Error Correction", short: "Error Fix", icon: "search", color: "#60A5FA", end: 15 },
  { id: "choose correct grammar", label: "Multiple Choice", short: "Multi Choice", icon: "options", color: "#4ADE80", end: 30 },
  { id: "fill in the blank", label: "Fill the Blank", short: "Fill Blank", icon: "pencil", color: "#F97316", end: 45 },
  { id: "speaking task", label: "Speaking", short: "Speaking", icon: "mic", color: "#F7C948", end: 60 },
];
function getZone(pos: number): ZoneDef {
  return ZONES.find(z => pos <= z.end) || ZONES[ZONES.length - 1];
}

// Content-variety pool, not a fixed mapping — deliberately left as raw emoji, same call as Order
// Up's CUSTOMER_EMOJIS/DINER_FOOD_EMOJIS. A team's own mascot always takes priority over this.
const CARS = ["🚗", "🚕", "🚙", "🚌", "🚎", "🏎️", "🚓", "🛻"];
// Race Track's only score payout — unlike every other game, there's no per-answer scoring during
// play (the race itself runs on a separate "coins" currency spent in the shop, not team score), so
// this one-time rank bonus has to carry the whole game's score. A cross-game balance pass found it
// was by far the lowest-scoring game in the roster (even 1st place barely cleared other games'
// typical totals) — tripled so a win lands in the same range as a typical full game elsewhere.
const RANK_POINTS = [300, 195, 120, 60, 30];

// Local pip-mask DiceFace — same pattern as every other game's dice roll this session.
const DICE_PIPS: Record<number, [number, number][]> = {
  1: [[12, 12]],
  2: [[8, 8], [16, 16]],
  3: [[8, 8], [12, 12], [16, 16]],
  4: [[8, 8], [16, 8], [8, 16], [16, 16]],
  5: [[8, 8], [16, 8], [12, 12], [8, 16], [16, 16]],
  6: [[8, 8], [16, 8], [8, 12], [16, 12], [8, 16], [16, 16]],
};
function DiceFace({ value, size = 36, spinning = false }: { value: number | null; size?: number; spinning?: boolean }) {
  if (value === null) return <Icon name="dice" size={size} />;
  const maskId = `rt-dice-${value}`;
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" style={{ display: "inline-block", animation: spinning ? "dSpin 0.5s ease infinite" : "none" }}>
      <mask id={maskId}>
        <rect width="24" height="24" fill="white" />
        {DICE_PIPS[value].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="1.6" fill="black" />)}
      </mask>
      <rect x="3" y="3" width="18" height="18" rx="5" fill="currentColor" mask={`url(#${maskId})`} />
    </svg>
  );
}

type SpaceId = "normal" | "boost" | "mud" | "shortcut" | "trap" | "teleport" | "coin" | "shield" | "lucky" | "question";
const SPACE_DEFS: { id: SpaceId; icon: IconName | null; color: string; weight: number }[] = [
  { id: "normal", icon: null, color: "#4ADE80", weight: 38 },
  { id: "boost", icon: "bolt", color: "#F7C948", weight: 10 },
  { id: "mud", icon: "mud", color: "#92400E", weight: 8 },
  { id: "shortcut", icon: "rocket", color: "#7C3AED", weight: 6 },
  { id: "trap", icon: "explosion", color: "#EF4444", weight: 8 },
  { id: "teleport", icon: "vortex", color: "#06B6D4", weight: 5 },
  { id: "coin", icon: "coin", color: "#FBBF24", weight: 9 },
  { id: "shield", icon: "shield", color: "#3B82F6", weight: 6 },
  { id: "lucky", icon: "clover", color: "#EC4899", weight: 6 },
  { id: "question", icon: "help", color: "#F97316", weight: 4 },
];

const POWERUPS: { id: string; label: string; icon: IconName; desc: string; cost: number }[] = [
  { id: "rocket", label: "Rocket", icon: "rocket", desc: "+6 spaces on your next roll", cost: 15 },
  { id: "swap", label: "Swap", icon: "refresh", desc: "Switch places with a random team", cost: 20 },
  { id: "shield", label: "Shield", icon: "shield", desc: "Blocks the next trap / mud / teleport", cost: 10 },
  { id: "double", label: "Double Roll", icon: "dice", desc: "Roll twice next turn (powers through mud)", cost: 20 },
  { id: "banana", label: "Banana Trap", icon: "banana", desc: "Place a trap on a random space", cost: 10 },
];

type TrackSpace = { type: SpaceId | "start" | "finish"; color: string; icon?: IconName | null; banana?: boolean };
type RaceTeamState = { pos: number; coins: number; shields: number; skip: boolean; powerups: string[]; car: string };
// plainMsg mirrors msg in plain text (no JSX) — the broadcast to phones (see sendState below)
// can't carry React nodes, and every msg is already plain text except the two spots that embed a
// powerup's own icon inline, which pass an explicit override instead.
type EffectInfo = { msg: React.ReactNode; plainMsg: string; color: string; icon: IconName };
type FxRing = { idx: number; color: string; icon: IconName | null; key: number };
type Phase = "intro" | "task" | "rolling" | "effect" | "gameover";
type RankRow = { id: string | number; name: string; pos: number; points: number };

function buildTrack(): TrackSpace[] {
  const pool: SpaceId[] = [];
  SPACE_DEFS.forEach(s => { for (let w = 0; w < s.weight; w++) pool.push(s.id); });
  const track: TrackSpace[] = [];
  for (let i = 0; i <= TOTAL; i++) {
    if (i === 0) track.push({ type: "start", color: "#4ADE80" });
    else if (i === TOTAL) track.push({ type: "finish", color: "#F7C948" });
    else {
      const id = pool[Math.floor(Math.random() * pool.length)];
      const def = SPACE_DEFS.find(s => s.id === id)!;
      track.push({ type: id, color: def.color, icon: def.icon, banana: false });
    }
  }
  return track;
}

function computeTrackPositions(): { x: number; y: number }[] {
  const T = 55, B = 420, L = 50, R = 750;
  const perim = 2 * (R - L) + 2 * (B - T);
  const step = perim / (TOTAL + 1);
  const pos: { x: number; y: number }[] = [];
  for (let i = 0; i <= TOTAL; i++) {
    const d = i * step;
    const tl = R - L, rl = B - T, bl = R - L;
    let x: number, y: number;
    if (d <= tl) { x = L + d; y = T; }
    else if (d <= tl + rl) { x = R; y = T + (d - tl); }
    else if (d <= tl + rl + bl) { x = R - (d - tl - rl); y = B; }
    else { x = L; y = B - (d - tl - rl - bl); }
    pos.push({ x: Math.round(x), y: Math.round(y) });
  }
  return pos;
}
const TPOS = computeTrackPositions();
const TRACK_PATH_D = TPOS.map((p, i) => `${i ? "L" : "M"}${p.x},${p.y}`).join(" ") + " Z";

function luckyOutcome(team: RaceTeamState, landedIdx: number, teamName: string): { finalIdx: number; msg: React.ReactNode; plainMsg?: string; patch: Partial<RaceTeamState> } {
  const roll = Math.floor(Math.random() * 5);
  if (roll === 0) return { finalIdx: landedIdx, msg: `Lucky! ${teamName} finds 20 bonus coins!`, patch: { coins: team.coins + 20 } };
  if (roll === 1) return { finalIdx: Math.min(landedIdx + 4, TOTAL), msg: `Lucky! ${teamName} leaps forward 4 spaces!`, patch: {} };
  if (roll === 2) return { finalIdx: landedIdx, msg: `Lucky! ${teamName} earns a free Shield!`, patch: { shields: team.shields + 1 } };
  if (roll === 3) return { finalIdx: landedIdx, msg: `Lucky! ${teamName} gets 15 bonus coins!`, patch: { coins: team.coins + 15 } };
  const pu = POWERUPS[Math.floor(Math.random() * POWERUPS.length)];
  if (pu.id === "shield") return { finalIdx: landedIdx, msg: `Lucky! ${teamName} earns a free Shield!`, patch: { shields: team.shields + 1 } };
  return {
    finalIdx: landedIdx,
    msg: <>Lucky! {teamName} earns a random powerup: <Icon name={pu.icon} size={13} /> {pu.label}!</>,
    plainMsg: `Lucky! ${teamName} earns a random powerup: ${pu.label}!`,
    patch: { powerups: [...team.powerups, pu.id] },
  };
}

const STYLE_TAG = (
  <style>{`
    @keyframes fxRingExpand{0%{r:4;opacity:1;stroke-width:4}70%{opacity:.55}100%{r:34;opacity:0;stroke-width:1}}
    @keyframes fxBurstIcon{0%{opacity:0;transform:scale(.3) translateY(6px)}18%{opacity:1;transform:scale(1.3) translateY(-4px)}80%{opacity:1;transform:scale(1.05) translateY(-10px)}100%{opacity:0;transform:scale(.9) translateY(-22px)}}
    @keyframes dSpin{0%{transform:rotate(0) scale(1)}25%{transform:rotate(50deg) scale(1.15)}60%{transform:rotate(-25deg) scale(.9)}100%{transform:rotate(0) scale(1)}}
    @keyframes rtToast{0%{opacity:0;transform:translate(-50%,10px)}15%{opacity:1;transform:translate(-50%,0)}85%{opacity:1;transform:translate(-50%,0)}100%{opacity:0;transform:translate(-50%,-6px)}}
    @keyframes rtConfetti{0%{transform:translateY(-20px) rotate(0deg);opacity:1}100%{transform:translateY(160px) rotate(360deg);opacity:0}}
    @keyframes rtSpeedLine{0%{transform:translateX(-130%);opacity:0}12%{opacity:.5}88%{opacity:.5}100%{transform:translateX(230%);opacity:0}}
    @keyframes rtLightPulse{0%,100%{opacity:.4}50%{opacity:1}}
    .rt-btn:hover:not(:disabled){filter:brightness(1.08)}
    .rt-btn:active:not(:disabled){transform:translate(4px,4px) !important;box-shadow:0 0 0 #1A1A2E !important}
    .rt-btn:disabled{opacity:.4;cursor:not-allowed}
    .rt-chip:hover{filter:brightness(1.2)}
  `}</style>
);

const SPEED_LINES = Array.from({ length: 7 }, (_, i) => ({ top: 8 + i * 12, dur: 1.6 + (i % 3) * 0.4, delay: i * 0.3, width: 70 + (i % 4) * 40 }));
function SpeedLines() {
  return (
    <div style={{ position: "absolute", inset: 0, pointerEvents: "none", overflow: "hidden" }}>
      {SPEED_LINES.map((l, i) => (
        <div key={i} style={{ position: "absolute", top: `${l.top}%`, left: 0, width: `${l.width}px`, height: "3px", borderRadius: "2px", background: "linear-gradient(90deg,transparent,#EF444470,transparent)", animation: `rtSpeedLine ${l.dur}s linear infinite ${l.delay}s` }} />
      ))}
    </div>
  );
}

function CheckeredStrip() {
  const squares = Array.from({ length: 20 });
  return (
    <div style={{ display: "flex", width: "100%", maxWidth: "560px", margin: "0 auto", borderRadius: "4px", overflow: "hidden", height: "10px" }}>
      {squares.map((_, i) => (
        <div key={i} style={{ flex: 1, background: i % 2 === 0 ? "#F1F5F9" : "#0B0F17" }} />
      ))}
    </div>
  );
}

// What "Save & Exit" snapshots and "Resume" restores — every team's position/coins/shields/
// powerups, plus the track layout itself (space types and any placed banana traps line up with
// positions, so they travel together). Doesn't include which phase/roll was mid-flight; resuming
// always drops back into "task" for a fresh question, same pattern as the other resumable games.
type RaceSnapshot = {
  raceTeams: Record<string | number, RaceTeamState>;
  track?: TrackSpace[];
  difficulty?: Difficulty;
};

function validateRaceSnapshot(raw: unknown, teamIds: (string | number)[]): RaceSnapshot | undefined {
  const s = raw as Partial<RaceSnapshot> | null | undefined;
  if (!s || typeof s.raceTeams !== "object" || s.raceTeams === null) return undefined;
  if (!teamIds.every(id => s.raceTeams![id] && typeof s.raceTeams![id].pos === "number")) return undefined;
  return {
    raceTeams: s.raceTeams,
    track: Array.isArray(s.track) && s.track.length === TOTAL + 1 ? s.track : undefined,
    difficulty: s.difficulty === "easy" || s.difficulty === "hard" ? s.difficulty : "medium",
  };
}

export function RaceTrackGame({ questions, teams, onUpdateScore, onEnd, forceFinalRef, serializeStateRef, initialGameState, presetPhoneSession, onRequestPhoneSession }: GameProps) {
  const resumed = useRef(validateRaceSnapshot(initialGameState, teams.map(t => t.id))).current;
  // A resumed race skips the intro and drops straight into a fresh task for the group.
  const [phase, setPhase] = useState<Phase>(() => resumed ? "task" : "intro");
  // Solo only — see SOLO_TASK_SECONDS_BY_DIFFICULTY. Picked on the intro screen; harmless to seed
  // even for multi-team games, since it's never read outside the isSolo branch of the timer below.
  const [difficulty, setDifficulty] = useState<Difficulty>(() => resumed?.difficulty ?? "medium");
  const [track, setTrack] = useState<TrackSpace[]>(() => resumed?.track ?? buildTrack());
  const [raceTeams, setRaceTeams] = useState<Record<string | number, RaceTeamState>>(() =>
    resumed?.raceTeams ?? Object.fromEntries(teams.map((t, i) => [t.id, { pos: 0, coins: 0, shields: 0, skip: false, powerups: [], car: t.mascot ?? CARS[i % CARS.length] }]))
  );
  const [winnerId, setWinnerId] = useState<string | number | null>(null);
  const [showAns, setShowAns] = useState(false);
  const [diceFace, setDiceFace] = useState<number | null>(null);
  const [rolling, setRolling] = useState(false);
  const [lastEffect, setLastEffect] = useState<EffectInfo | null>(null);
  const [fxRing, setFxRing] = useState<FxRing | null>(null);
  const [toastMsg, setToastMsg] = useState<React.ReactNode | null>(null);
  const [shopOpen, setShopOpen] = useState(false);
  const [shopTeamId, setShopTeamId] = useState<string | number>(teams[0]?.id);
  const [finalRanking, setFinalRanking] = useState<RankRow[]>([]);

  // "Play on Phones" — lets a team buzz in from their seat instead of the teacher guessing who
  // answered first by ear. Gated to teams.length > 1 below: with only one team there's no "who's
  // first" question to resolve, so unlike Order Up's typing mode this one has no standalone value
  // for solo play. Always defaults to screen, even on Resume, same as every other phone-mode game.
  const [inputMode, setInputMode] = useState<"screen" | "phone">(presetPhoneSession ? "phone" : "screen");
  const [introStep, setIntroStep] = useState<"setup" | "qr">("setup");
  const [sessionCode, setSessionCode] = useState<string | null>(presetPhoneSession?.code ?? null);
  const [connectedTeamIds, setConnectedTeamIds] = useState<Set<string | number>>(new Set());
  // This round's resolved buzz winner, or null while the buzzer is open.
  const [buzzedTeamId, setBuzzedTeamId] = useState<string | number | null>(null);
  // Teams marked "wrong" on the CURRENT question — excluded from re-buzzing until the question
  // itself changes, even though the buzzer reopens for everyone else once a team's marked wrong.
  const [rejectedTeamIds, setRejectedTeamIds] = useState<Set<string | number>>(new Set());
  const channelRef = useRef<RealtimeChannel | null>(null);

  const fxIdRef = useRef(0);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The roll → glide → effect sequence spans several chained setTimeouts (~2-3s). The shop and
  // powerup chips stay clickable throughout, so reads inside those callbacks must go through refs
  // (always current) rather than the closed-over state from when the chain started — otherwise a
  // powerup bought/used mid-animation can get silently overwritten once the chain's own write lands.
  const raceTeamsRef = useRef(raceTeams);
  const trackRef = useRef(track);
  // Mirrored the same way, for the same reason — sendState's broadcast (below) needs the latest
  // effect/winner even though it's only triggered by the phase-change effect's own dependencies.
  const lastEffectRef = useRef(lastEffect);
  const winnerIdRef = useRef(winnerId);
  useEffect(() => {
    raceTeamsRef.current = raceTeams; trackRef.current = track;
    lastEffectRef.current = lastEffect; winnerIdRef.current = winnerId;
  });

  const qByType = useRef<Record<string, QuestionData[]> | null>(null);
  if (!qByType.current) {
    const map: Record<string, QuestionData[]> = {};
    ZONES.forEach(z => { if (!map[z.id]) map[z.id] = []; });
    questions.forEach(q => {
      const t = q.type || "unknown";
      if (map[t] !== undefined) map[t].push(q);
      // Same duplication fix as CastleGame.tsx's identical qByType block: an item that's
      // already type "speaking task" was just pushed above, so only a RAW cardTask-shaped
      // object (some other type, but still has a `.task` string) needs reformatting here —
      // otherwise every real speaking task got pushed twice, making it show up roughly twice
      // as often as everything else (reported live as the same task "repeating").
      if (t !== "speaking task" && (q as any).task) {
        map["speaking task"].push({ ...q, type: "speaking task", question: (q as any).task || q.question, answer: "Open — teacher judges" });
      }
    });
    Object.keys(map).forEach(t => {
      if (map[t].length === 0) map[t] = questions.map(q => ({ ...q, type: t }));
      map[t] = [...map[t]].sort(() => Math.random() - 0.5);
    });
    qByType.current = map;
  }
  const [typeIdx, setTypeIdx] = useState<Record<string, number>>(() => Object.fromEntries(ZONES.map(z => [z.id, 0])));
  const bumpType = (type: string) => setTypeIdx(prev => ({ ...prev, [type]: (prev[type] ?? 0) + 1 }));

  const leadPos = Math.max(1, ...teams.map(t => raceTeams[t.id]?.pos ?? 0));
  const currentZone = getZone(leadPos);
  const pool = qByType.current?.[currentZone.id] ?? [];
  const currentQ = pool.length ? pool[(typeIdx[currentZone.id] ?? 0) % pool.length] : null;
  // Identifies "this exact question" — a new value means a new question. Reused as-is below for
  // the solo countdown's resetKey (unchanged) and now also for the buzzer's round-reset effect.
  const taskKey = `${currentZone.id}:${typeIdx[currentZone.id] ?? 0}`;

  // Refs the phone-mode broadcaster reads synchronously — same reasoning as raceTeamsRef/trackRef
  // just above (chained setTimeouts and the channel's own closures need current values, not
  // whatever a stale closure captured).
  const phaseRef = useRef(phase);
  const taskKeyRef = useRef(taskKey);
  const buzzedTeamIdRef = useRef(buzzedTeamId);
  const rejectedTeamIdsRef = useRef(rejectedTeamIds);
  const connectedTeamIdsRef = useRef<Set<string | number>>(new Set());
  const sendStateRef = useRef<(() => void) | null>(null);
  useEffect(() => { phaseRef.current = phase; }, [phase]);
  useEffect(() => { taskKeyRef.current = taskKey; }, [taskKey]);
  useEffect(() => { buzzedTeamIdRef.current = buzzedTeamId; }, [buzzedTeamId]);
  useEffect(() => { rejectedTeamIdsRef.current = rejectedTeamIds; }, [rejectedTeamIds]);

  // Buffers buzzes for the current round (a "round" resets on a new question OR on markBuzzWrong,
  // see resetBuzzRound below) so the screen can pick whichever buzz has the earliest client
  // timestamp once the collection window closes, rather than whichever broadcast physically
  // arrives first — see the buzzer plan for why that distinction matters.
  const pendingBuzzesRef = useRef<{ teamId: string | number; ts: number }[]>([]);
  const buzzWindowTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const resetBuzzRound = () => {
    if (buzzWindowTimerRef.current) clearTimeout(buzzWindowTimerRef.current);
    buzzWindowTimerRef.current = null;
    pendingBuzzesRef.current = [];
    setBuzzedTeamId(null);
  };

  // A genuinely new question clears everything, including which teams already had a wrong guess —
  // that only applies within one question.
  useEffect(() => {
    resetBuzzRound();
    setRejectedTeamIds(new Set());
    return resetBuzzRound;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [taskKey]);

  // Teacher-only, screen-side: the buzzed-in team didn't actually have it — excludes them from
  // re-buzzing this same question and reopens the buzzer to everyone else still eligible. Only
  // meaningful before the answer's revealed; once showAns is true the race is over and the existing
  // pick-any-team / No one got it row is what resolves things from there.
  const markBuzzWrong = () => {
    if (buzzedTeamId === null) return;
    setRejectedTeamIds(prev => new Set(prev).add(buzzedTeamId));
    resetBuzzRound();
  };

  const showToast = (msg: React.ReactNode) => {
    setToastMsg(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(null), 2600);
  };

  const bumpFx = (idx: number, color: string, icon: IconName | null) => {
    const key = fxIdRef.current++;
    setFxRing({ idx, color, icon, key });
    setTimeout(() => setFxRing(prev => (prev?.key === key ? null : prev)), 900);
  };

  const teamName = (id: string | number) => teams.find(t => t.id === id)?.name ?? "Team";

  const rollOnce = (onDone: (val: number) => void) => {
    playSound("dice");
    setPhase("rolling");
    setRolling(true);
    let ticks = 0;
    const totalTicks = 12;
    const tick = () => {
      setDiceFace(Math.floor(Math.random() * 6) + 1);
      ticks++;
      if (ticks < totalTicks) { setTimeout(tick, 55 + ticks * 15); }
      else {
        const val = Math.floor(Math.random() * 6) + 1;
        setDiceFace(val);
        setRolling(false);
        onDone(val);
      }
    };
    setTimeout(tick, 80);
  };

  const landTeam = (teamId: string | number, total: number) => {
    const cur = raceTeamsRef.current[teamId];
    const target = Math.min(cur.pos + total, TOTAL);
    // A banana trap stops forward movement as soon as it's crossed — not just when a roll lands
    // exactly on it — otherwise the odds of landing on that one exact tile make it nearly useless.
    let landed = target;
    for (let i = cur.pos + 1; i <= target; i++) {
      if (trackRef.current[i]?.banana) { landed = i; break; }
    }
    setRaceTeams(prev => ({ ...prev, [teamId]: { ...prev[teamId], pos: landed } }));
    setTimeout(() => {
      bumpFx(landed, "#F7C948", null);
      if (landed >= TOTAL) { setTimeout(() => triggerWin(teamId), 500); return; }
      setTimeout(() => resolveLanding(teamId, landed), 500);
    }, 650);
  };

  const resolveLanding = (teamId: string | number, landedIdx: number) => {
    const team = raceTeamsRef.current[teamId];
    const space = trackRef.current[landedIdx];
    const name = teamName(teamId);

    // `sfx` is the space's own cue — played as the marker moves, or right away when it stays put.
    // `plainMsgOverride` only needs setting at the two call sites whose msg is JSX (an inline
    // powerup icon) — every other call site's msg is already plain text, reused as-is.
    const finish = (finalIdx: number, msg: React.ReactNode, color: string, icon: IconName, patch: Partial<RaceTeamState>, sfx?: SoundName, plainMsgOverride?: string) => {
      setRaceTeams(prev => ({ ...prev, [teamId]: { ...prev[teamId], ...patch, pos: finalIdx } }));
      const moved = finalIdx !== landedIdx;
      if (sfx) { if (moved) setTimeout(() => playSound(sfx), 350); else playSound(sfx); }
      if (moved) setTimeout(() => bumpFx(finalIdx, color, icon), 350);
      setTimeout(() => {
        if (finalIdx >= TOTAL) { triggerWin(teamId); return; }
        setLastEffect({ msg, plainMsg: plainMsgOverride ?? (typeof msg === "string" ? msg : ""), color, icon });
        setPhase("effect");
      }, moved ? 700 : 250);
    };

    if (space.banana) {
      setTrack(prev => prev.map((s, i) => (i === landedIdx ? { ...s, banana: false } : s)));
      if (team.shields > 0) {
        finish(landedIdx, `${name}'s shield blocked the banana trap!`, "#3B82F6", "shield", { shields: team.shields - 1 }, "rtShield");
      } else {
        finish(Math.max(0, landedIdx - 3), `Banana trap! ${name} slides back 3 spaces!`, "#FFE066", "banana", {}, "rtBanana");
      }
      return;
    }

    switch (space.type) {
      case "normal":
        finish(landedIdx, `Normal space — no effect. Keep racing!`, "#4ADE80", "check", {});
        return;
      case "boost":
        finish(Math.min(landedIdx + 3, TOTAL), `Boost! ${name} zooms forward 3 extra spaces!`, "#F7C948", "bolt", {}, "rtBoost");
        return;
      case "mud":
        if (team.shields > 0) finish(landedIdx, `Shield blocks the mud! ${name} stays clean.`, "#3B82F6", "shield", { shields: team.shields - 1 }, "rtShield");
        else finish(landedIdx, `Mud! ${name} is stuck — skip their next turn!`, "#92400E", "mud", { skip: true }, "rtMud");
        return;
      case "shortcut":
        finish(Math.min(landedIdx + 5, TOTAL), `Shortcut! ${name} races ahead 5 spaces!`, "#7C3AED", "rocket", {}, "rtShortcut");
        return;
      case "trap":
        if (team.shields > 0) finish(landedIdx, `Shield blocks the trap! ${name} is safe.`, "#3B82F6", "shield", { shields: team.shields - 1 }, "rtShield");
        else finish(Math.max(0, landedIdx - 3), `Trap! ${name} is sent back 3 spaces!`, "#EF4444", "explosion", {}, "rtTrap");
        return;
      case "teleport": {
        if (team.shields > 0) { finish(landedIdx, `Shield blocks the teleport! ${name} stays put.`, "#3B82F6", "shield", { shields: team.shields - 1 }, "rtShield"); return; }
        const tp = Math.floor(Math.random() * (TOTAL - 1)) + 1;
        finish(tp, `Teleport! ${name} warps to space ${tp}!`, "#06B6D4", "vortex", {}, "rtTeleport");
        return;
      }
      case "coin":
        finish(landedIdx, `Coin! ${name} collects 10 bonus coins!`, "#FBBF24", "coin", { coins: team.coins + 10 }, "rtCoin");
        return;
      case "shield":
        finish(landedIdx, `${name} picks up a Shield! Negatives bounce off next time.`, "#3B82F6", "shield", { shields: team.shields + 1 }, "rtShield");
        return;
      case "lucky": {
        const luck = luckyOutcome(team, landedIdx, name);
        finish(luck.finalIdx, luck.msg, "#EC4899", "clover", luck.patch, "rtLucky", luck.plainMsg);
        return;
      }
      case "question": {
        const pu = POWERUPS[Math.floor(Math.random() * POWERUPS.length)];
        if (pu.id === "shield") { finish(landedIdx, `Bonus question! ${name} answered and earned: Shield!`, "#F97316", "help", { shields: team.shields + 1 }, "rtPowerup"); return; }
        finish(
          landedIdx,
          <>Bonus question! {name} answered and earned: <Icon name={pu.icon} size={13} /> {pu.label}!</>,
          "#F97316", "help", { powerups: [...team.powerups, pu.id] }, "rtPowerup",
          `Bonus question! ${name} answered and earned: ${pu.label}!`,
        );
        return;
      }
      default:
        finish(landedIdx, `Space ${landedIdx} — no effect.`, "#4ADE80", "check", {});
    }
  };

  const rollForMovement = (teamId: string | number, useDouble: boolean) => {
    const name = teamName(teamId);
    if (useDouble) {
      setRaceTeams(prev => { const powerups = [...prev[teamId].powerups]; powerups.splice(powerups.indexOf("double"), 1); return { ...prev, [teamId]: { ...prev[teamId], powerups } }; });
      showToast(<><Icon name="dice" size={13} /> {name} uses Double Roll!</>);
    }
    rollOnce(v1 => {
      if (!useDouble) { finishRoll(teamId, v1); return; }
      setTimeout(() => rollOnce(v2 => finishRoll(teamId, v1 + v2)), 450);
    });
  };

  const finishRoll = (teamId: string | number, total: number) => {
    const team = raceTeamsRef.current[teamId];
    const name = teamName(teamId);
    let bonus = 0;
    const powerups = [...team.powerups];
    if (powerups.includes("rocket")) { powerups.splice(powerups.indexOf("rocket"), 1); bonus += 6; playSound("rtShortcut"); showToast(<><Icon name="rocket" size={13} /> Rocket! {name} blasts forward 6 extra spaces!</>); }
    setRaceTeams(prev => ({ ...prev, [teamId]: { ...prev[teamId], powerups } }));
    landTeam(teamId, total + bonus);
  };

  const rollDice = (teamId: string | number) => {
    const team = raceTeamsRef.current[teamId];
    const name = teamName(teamId);
    setWinnerId(teamId);

    if (team.skip) {
      const dblIdx = team.powerups.indexOf("double");
      if (dblIdx !== -1) {
        const powerups = [...team.powerups]; powerups.splice(dblIdx, 1);
        setRaceTeams(prev => ({ ...prev, [teamId]: { ...prev[teamId], skip: false, powerups } }));
        showToast(<><Icon name="dice" size={13} /> {name}'s Double Roll powers them out of the mud!</>);
        setTimeout(() => rollForMovement(teamId, false), 500);
        return;
      }
      setRaceTeams(prev => ({ ...prev, [teamId]: { ...prev[teamId], skip: false } }));
      rollOnce(() => {
        setLastEffect({ msg: `${name} is stuck in the mud and loses their turn!`, plainMsg: `${name} is stuck in the mud and loses their turn!`, color: "#92400E", icon: "sleep" });
        setPhase("effect");
      });
      return;
    }
    rollForMovement(teamId, team.powerups.includes("double"));
  };

  const chooseWinner = (teamId: string | number) => {
    setWinnerId(teamId);
    setPhase("rolling");
    setShowAns(false);
    bumpType(currentZone.id);
    setTimeout(() => rollDice(teamId), 350);
  };

  const skipTask = () => { bumpType(currentZone.id); setShowAns(false); };
  const newTask = () => { bumpType(currentZone.id); setShowAns(false); };

  // Solo per-question countdown — starts as soon as a task is shown, resets on every new
  // question, and reveals the answer (same as clicking "Reveal Answer") if it runs out, rather
  // than silently skipping straight to a new question — a solo player has no rival to see the
  // answer from, so running out of time shouldn't cost them the chance to learn what it was.
  // Revealing also pauses the timer (see the `showAns` paused-arg below), so the player reviews
  // at their own pace and then explicitly clicks "No one got it" to move on.
  const isSolo = teams.length === 1;
  const { timeLeft: soloTimeLeft } = useTurnTimer(
    SOLO_TASK_SECONDS_BY_DIFFICULTY[difficulty],
    isSolo && phase === "task",
    () => setShowAns(true),
    taskKey,
    showAns
  );

  const activatePowerup = (teamId: string | number, idx: number) => {
    const team = raceTeams[teamId];
    const pid = team.powerups[idx];
    if (!pid) return;
    const name = teamName(teamId);
    const pu = POWERUPS.find(p => p.id === pid)!;
    if (pid === "swap") {
      const others = teams.filter(t => t.id !== teamId);
      if (!others.length) return;
      const tgt = others[Math.floor(Math.random() * others.length)];
      setRaceTeams(prev => {
        const a = prev[teamId], b = prev[tgt.id];
        const powerups = [...a.powerups]; powerups.splice(idx, 1);
        return { ...prev, [teamId]: { ...a, pos: b.pos, powerups }, [tgt.id]: { ...b, pos: a.pos } };
      });
      showToast(<><Icon name="refresh" size={13} /> {name} swaps places with {tgt.name}!</>);
    } else if (pid === "banana") {
      const spaceIdx = Math.max(1, Math.min(TOTAL - 1, team.pos));
      setTrack(prev => prev.map((s, i) => (i === spaceIdx ? { ...s, banana: true } : s)));
      setRaceTeams(prev => { const powerups = [...prev[teamId].powerups]; powerups.splice(idx, 1); return { ...prev, [teamId]: { ...prev[teamId], powerups } }; });
      showToast(<><Icon name="banana" size={13} /> {name} drops a banana trap right where they're standing!</>);
    } else {
      showToast(<><Icon name={pu.icon} size={13} /> {name}'s {pu.label} is armed and ready.</>);
    }
  };

  const buyPowerup = (teamId: string | number, pid: string) => {
    const team = raceTeams[teamId];
    const pu = POWERUPS.find(p => p.id === pid)!;
    if (team.coins < pu.cost) return;
    if (pid === "shield") {
      setRaceTeams(prev => ({ ...prev, [teamId]: { ...prev[teamId], coins: prev[teamId].coins - pu.cost, shields: prev[teamId].shields + 1 } }));
      showToast(<><Icon name="shield" size={13} /> {teamName(teamId)} bought a Shield — active now!</>);
      return;
    }
    setRaceTeams(prev => ({ ...prev, [teamId]: { ...prev[teamId], coins: prev[teamId].coins - pu.cost, powerups: [...prev[teamId].powerups, pid] } }));
    showToast(<><Icon name={pu.icon} size={13} /> {teamName(teamId)} bought {pu.label}!</>);
  };

  const triggerWin = (teamId: string | number) => {
    const finalPos: Record<string | number, number> = {};
    teams.forEach(t => { finalPos[t.id] = t.id === teamId ? TOTAL : (raceTeamsRef.current[t.id]?.pos ?? 0); });
    const distinctPosDesc = [...new Set(teams.map(t => finalPos[t.id]))].sort((a, b) => b - a);
    const ranking = [...teams].sort((a, b) => finalPos[b.id] - finalPos[a.id]);
    const rows: RankRow[] = ranking.map(t => {
      const rank = distinctPosDesc.indexOf(finalPos[t.id]);
      const pts = RANK_POINTS[rank] ?? 5;
      // Silent: a final-ranking points tally, not a single correct answer, immediately followed
      // by the phase change to "gameover" — unsilenced, every team's payout stacked a "correct"
      // chime right on top of the roundComplete sting that follows.
      onUpdateScore(t.id, pts, { silent: true });
      return { id: t.id, name: t.name, pos: finalPos[t.id], points: pts };
    });
    setRaceTeams(prev => ({ ...prev, [teamId]: { ...prev[teamId], pos: TOTAL } }));
    setFinalRanking(rows);
    // The original engine-rev cue that used to play here (and on "Start Race!"/"Next Task →") was
    // pulled entirely — teacher feedback: a genuinely sustained, non-decaying 5-second drone, not a
    // proper one-shot sting, and it read as "absurdly weird and bad" for a single button-press
    // moment. A fresh, much shorter replacement now plays at the finish line and on "Start Race!"
    // (see the intro screen's button below) — kept off "Next Task →" since that fires on every
    // single task, far too often for even a short engine cue not to get grating. Short delay before
    // "gameover" preserved so it isn't stepped on by the "roundComplete" sting the phase change
    // triggers (same fix pattern as OrderUpGame's session-end/KingOfHillGame's contest-timer).
    playSound("racetrack");
    setTimeout(() => setPhase("gameover"), 700);
  };

  // Ranks every team by wherever they currently stand on the track — no one gets bumped to the
  // finish line, unlike triggerWin (which is only reached once someone genuinely crosses it).
  const forceFinish = () => {
    const finalPos: Record<string | number, number> = {};
    teams.forEach(t => { finalPos[t.id] = raceTeamsRef.current[t.id]?.pos ?? 0; });
    const distinctPosDesc = [...new Set(teams.map(t => finalPos[t.id]))].sort((a, b) => b - a);
    const ranking = [...teams].sort((a, b) => finalPos[b.id] - finalPos[a.id]);
    const rows: RankRow[] = ranking.map(t => {
      const rank = distinctPosDesc.indexOf(finalPos[t.id]);
      const pts = RANK_POINTS[rank] ?? 5;
      // Silent: a final-ranking points tally, not a single correct answer, immediately followed
      // by the phase change to "gameover" — unsilenced, every team's payout stacked a "correct"
      // chime right on top of the roundComplete sting that follows.
      onUpdateScore(t.id, pts, { silent: true });
      return { id: t.id, name: t.name, pos: finalPos[t.id], points: pts };
    });
    setFinalRanking(rows);
    setPhase("gameover");
  };

  useEffect(() => {
    if (phase === "gameover") { playSound("roundComplete"); stopMusic(); }
  }, [phase]);
  // Custom Suno tracks — see GAME_OVERRIDES in lib/music.ts. The racing song is the main track for
  // the whole race; once the leader reaches the last zone (the Speaking quarter, past the third
  // zone's end) the tense build-up track takes over for the finish. Latched, never reset: a trap or
  // mud sending the leader back across the line must not flip the song back and forth. Deliberately
  // NOT tied to the answering/rolling phases — the answering phase is most of the game, and the
  // car moving lasts ~2 seconds, so neither can carry a song of its own. Race Track's team mode
  // never runs a turn timer (solo's does, via useTurnTimer above), so the context is asserted here
  // directly rather than relying on the parent's generic "screen === 'game'" effect, which also
  // removes the old race against this component's own setMusicGame call. Skipped on "gameover" —
  // stopMusic() above owns silence there and this must not restart it.
  const [finalStretch, setFinalStretch] = useState(false);
  useEffect(() => {
    if (leadPos > ZONES[ZONES.length - 2].end) setFinalStretch(true);
  }, [leadPos]);
  useEffect(() => {
    setMusicGame("racetrack");
    return () => setMusicGame(null);
  }, []);
  useEffect(() => {
    if (phase === "gameover") return;
    setMusicContext(finalStretch ? "tension" : "gameplay");
  }, [phase, finalStretch]);

  useEffect(() => {
    if (!forceFinalRef) return;
    forceFinalRef.current = phase === "gameover" ? null : () => { forceFinish(); return true; };
    return () => { if (forceFinalRef) forceFinalRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [forceFinalRef, phase]);

  useEffect(() => {
    if (!serializeStateRef) return;
    serializeStateRef.current = (): RaceSnapshot => ({ raceTeams, track, difficulty });
    return () => { if (serializeStateRef) serializeStateRef.current = null; };
  }, [serializeStateRef, raceTeams, track, difficulty]);

  const [sessionIsClassLevel, setSessionIsClassLevel] = useState(!!presetPhoneSession);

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
      : `${window.location.origin}${window.location.pathname}?join=${code}&game=racetrack`;

  const handlePickScreenMode = () => {
    setInputMode("screen");
    setIntroStep("setup");
    setSessionCode(null);
    setConnectedTeamIds(new Set());
  };

  // Opens/closes the realtime channel only when phone mode itself is toggled on/off. Screen-
  // authoritative like every other phone-mode game — a phone's buzz is purely an input-timing
  // signal the screen resolves (see resetBuzzRound/BUZZ_WINDOW_MS above); nothing about scoring,
  // the dice roll, or chooseWinner/skipTask ever runs on a phone.
  useEffect(() => {
    if (inputMode !== "phone" || !sessionCode) return;
    const channel = openRaceTrackChannel(sessionCode);
    channelRef.current = channel;

    const sendState = () => {
      const rawPhase = phaseRef.current;
      const mappedPhase: RaceTrackPhase = rawPhase === "intro" ? "lobby"
        : rawPhase === "gameover" ? "final"
        : rawPhase === "task" ? "task"
        : "interlude";
      const positions: Record<string, number> = {};
      const coinsByTeam: Record<string, number> = {};
      const shieldsByTeam: Record<string, number> = {};
      const powerupsByTeam: Record<string, string[]> = {};
      const spaceByTeam: Record<string, RaceTrackSpaceInfo> = {};
      teams.forEach(t => {
        const rt = raceTeamsRef.current[t.id];
        const pos = rt?.pos ?? 0;
        positions[String(t.id)] = pos;
        coinsByTeam[String(t.id)] = rt?.coins ?? 0;
        shieldsByTeam[String(t.id)] = rt?.shields ?? 0;
        powerupsByTeam[String(t.id)] = rt?.powerups ?? [];
        const space = trackRef.current[pos];
        spaceByTeam[String(t.id)] = space
          ? { kind: space.type as RaceTrackSpaceKind, color: space.color, icon: space.icon ?? null }
          : { kind: "start", color: "#4ADE80", icon: null };
      });
      const effect = lastEffectRef.current;
      const lastEffectPayload = effect && winnerIdRef.current !== null
        ? { teamId: winnerIdRef.current, text: effect.plainMsg, color: effect.color, icon: effect.icon }
        : null;
      const payload: RaceTrackStatePayload = {
        phase: mappedPhase,
        roster: teams.map(t => ({ id: t.id, name: t.name, color: t.color, mascot: t.mascot })),
        connectedTeamIds: Array.from(connectedTeamIdsRef.current),
        taskKey: taskKeyRef.current,
        buzzedTeamId: buzzedTeamIdRef.current,
        rejectedTeamIds: Array.from(rejectedTeamIdsRef.current),
        positions,
        coinsByTeam,
        shieldsByTeam,
        powerupsByTeam,
        spaceByTeam,
        lastEffect: lastEffectPayload,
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
      sendState();
    });

    // The only place phone input touches game logic — collects buzzes for the current round into a
    // buffer and resolves the earliest client timestamp once BUZZ_WINDOW_MS has passed, rather than
    // trusting arrival order (see the buzzer plan for why).
    channel.on("broadcast", { event: "action" }, ({ payload }) => {
      const action = payload as RaceTrackActionPayload;
      if (action.action !== "buzz") return;
      if (phaseRef.current !== "task") return;
      if (rejectedTeamIdsRef.current.has(action.teamId)) return;
      // This round already has a winner (window already closed) — a straggling buzz doesn't get to
      // reopen anything; only markBuzzWrong (or a new question) does that.
      if (buzzedTeamIdRef.current !== null) return;
      const roundKey = taskKeyRef.current;
      if (buzzWindowTimerRef.current === null && pendingBuzzesRef.current.length === 0) {
        // First buzz of this round — open the collection window.
        pendingBuzzesRef.current = [{ teamId: action.teamId, ts: action.ts }];
        buzzWindowTimerRef.current = setTimeout(() => {
          buzzWindowTimerRef.current = null;
          // A new question (or a markBuzzWrong reopen) since this timer was armed already cleared
          // the buffer via resetBuzzRound — only resolve if this round is still the live one.
          if (taskKeyRef.current !== roundKey || pendingBuzzesRef.current.length === 0) return;
          const winner = [...pendingBuzzesRef.current].sort((a, b) => a.ts - b.ts)[0];
          pendingBuzzesRef.current = [];
          setBuzzedTeamId(winner.teamId);
        }, BUZZ_WINDOW_MS);
      } else {
        pendingBuzzesRef.current.push({ teamId: action.teamId, ts: action.ts });
      }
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inputMode, sessionCode, teams]);

  // Pushes an immediate state update on transitions rather than waiting for the standing interval.
  useEffect(() => {
    sendStateRef.current?.();
  }, [phase, taskKey, buzzedTeamId, rejectedTeamIds]);

  // Tells every connected phone the race is over the moment it actually ends.
  useEffect(() => {
    if (phase === "gameover" && channelRef.current) {
      channelRef.current.send({ type: "broadcast", event: "ended", payload: {} });
    }
  }, [phase]);

  const arenaStyle: React.CSSProperties = {
    margin: "-20px", padding: "20px", borderRadius: "20px", position: "relative", overflow: "hidden",
    background: "radial-gradient(ellipse at 40% 40%,#0E2040 0%,#060E1C 100%)",
  };

  // How to Play video: shared/HowToPlayModal.tsx — if this intro's rules change, the video (Desktop\classcade-videos) needs a re-make.
  if (phase === "intro") return (
    <div style={{ ...arenaStyle, textAlign: "center", position: "relative" }}>
      {STYLE_TAG}
      <SpeedLines />
      <div style={{ position: "relative", zIndex: 1 }}>
        <CheckeredStrip />
        <div style={{ background: "#1E293B", border: "3px solid #1A1A2E", borderRadius: "18px", padding: "28px 24px", margin: "10px auto", color: "#E2E8F0", maxWidth: "560px", boxShadow: "5px 5px 0 #1A1A2E" }}>
          <div style={{ marginBottom: "10px" }}><Icon name="checkeredFlag" size={36} /></div>
          <div style={{ fontWeight: "900", fontSize: "20px", marginBottom: "10px", color: "#F87171", letterSpacing: "0.5px" }}>RACE TRACK</div>
          <div style={{ fontSize: "15px", lineHeight: 1.7 }}>
            Every team sees the same task at once — <strong style={{ color: "#93C5FD" }}>tap whichever team answers it first and correctly</strong>, and they roll the dice and race around the track!<br />
            The challenge ramps up as the leading team advances. Land on special spaces for boosts, traps, coins and shields, and spend coins in the <strong style={{ color: "#93C5FD", display: "inline-flex", alignItems: "center", gap: "3px" }}><Icon name="cart" size={13} /> Shop</strong>. First to the finish line wins!
          </div>
        </div>
        <HowToPlayBar gameId={GM.id} gameName={GM.name} gameIcon={GAME_ICONS[GM.id]} accentColor={GM.color} />
        <div style={{ display: "flex", gap: "10px", justifyContent: "center", flexWrap: "wrap", marginBottom: "22px" }}>
          {teams.map(t => (<div key={t.id} style={{ background: t.color.dark, border: "2px solid #1A1A2E", boxShadow: "3px 3px 0 #1A1A2E", borderRadius: "14px", padding: "10px 18px", fontWeight: "800", fontSize: "14px", color: "white", display: "flex", alignItems: "center", gap: "6px" }}><TeamIcon team={t} color="white" /> {t.name}</div>))}
        </div>
        <CheckeredStrip />
        <div style={{ display: "flex", gap: "6px", justifyContent: "center", flexWrap: "wrap", margin: "18px 0 16px", maxWidth: "560px", marginLeft: "auto", marginRight: "auto" }}>
          {SPACE_DEFS.filter(s => s.id !== "normal").map(s => (
            <div key={s.id} style={{ background: s.color, color: "#150F00", borderRadius: "8px", padding: "5px 12px", fontSize: "12px", fontWeight: "800", display: "inline-flex", alignItems: "center", gap: "4px" }}>
              {s.icon && <Icon name={s.icon} size={13} />} {s.id}
            </div>
          ))}
        </div>
        <div style={{ display: "flex", gap: "8px", justifyContent: "center", marginBottom: "14px" }}>
          <div style={{ width: "14px", height: "14px", borderRadius: "50%", background: "#EF4444", animation: "rtLightPulse 1.4s ease-in-out infinite" }} />
          <div style={{ width: "14px", height: "14px", borderRadius: "50%", background: "#FBBF24", animation: "rtLightPulse 1.4s ease-in-out infinite 0.25s" }} />
          <div style={{ width: "14px", height: "14px", borderRadius: "50%", background: "#4ADE80", animation: "rtLightPulse 1.4s ease-in-out infinite 0.5s" }} />
        </div>
        {/* Always shown (team-count gate aside), even when a class-level session already exists
            (Class Check-In, or an earlier game's "Play on Phones") — a teacher choosing THIS game
            still needs the choice of Screen vs Phones for it specifically; picking Phones reuses
            the existing class-level code (see handlePickPhoneMode/ensurePhoneSession) rather than
            starting a new one. */}
        {teams.length > 1 && (
          <>
            {introStep === "setup" && (
              <div style={{ marginBottom: "20px" }}>
                <div style={{ fontSize: "13px", color: "#93C5FD", fontWeight: "700", marginBottom: "10px" }}>How will teams buzz in?</div>
                <div style={{ display: "flex", gap: "10px", justifyContent: "center" }}>
                  <button onClick={handlePickScreenMode} className="rt-btn" style={{
                    padding: "10px 20px", borderRadius: "12px", fontWeight: "800", fontSize: "14px", cursor: "pointer",
                    border: `2px solid ${inputMode === "screen" ? "#EF4444" : "rgba(255,255,255,0.2)"}`,
                    background: inputMode === "screen" ? "rgba(239,68,68,0.15)" : "rgba(255,255,255,0.05)",
                    color: inputMode === "screen" ? "#F87171" : "#93C5FD",
                  }}><Icon name="screen" size={14} /> Play on Screen</button>
                  <button onClick={handlePickPhoneMode} className="rt-btn" style={{
                    padding: "10px 20px", borderRadius: "12px", fontWeight: "800", fontSize: "14px", cursor: "pointer",
                    border: `2px solid ${inputMode === "phone" ? "#EF4444" : "rgba(255,255,255,0.2)"}`,
                    background: inputMode === "phone" ? "rgba(239,68,68,0.15)" : "rgba(255,255,255,0.05)",
                    color: inputMode === "phone" ? "#F87171" : "#93C5FD",
                  }}><Icon name="phone" size={14} /> Play on Phones</button>
                </div>
              </div>
            )}

            {introStep === "qr" && sessionCode && (() => {
              const joinUrl = buildJoinUrl(sessionCode);
              return (
                <PhoneJoinPanel
                  sessionCode={sessionCode} joinUrl={joinUrl} teams={teams} connectedTeamIds={connectedTeamIds}
                  accent="#F87171" panelBg="linear-gradient(160deg,#1E293B,#0B0F17)" borderColor="#EF444466"
                  footer={
                    <button onClick={handlePickScreenMode} style={{ background: "none", border: "none", color: "#5A7399", fontSize: "12px", fontWeight: "700", cursor: "pointer", textDecoration: "underline" }}>
                      Switch back to Play on Screen
                    </button>
                  }
                />
              );
            })()}
          </>
        )}
        {isSolo && (
          <div style={{ marginBottom: "20px" }}>
            <div style={{ fontSize: "13px", color: "#93C5FD", fontWeight: "700", marginBottom: "10px" }}>Choose a timer speed</div>
            <div style={{ display: "flex", gap: "10px", justifyContent: "center", flexWrap: "wrap" }}>
              {(["easy", "medium", "hard"] as const).map(d => {
                const selected = difficulty === d;
                const dotColor = d === "easy" ? "#22C55E" : d === "medium" ? "#EAB308" : "#EF4444";
                const label = d[0].toUpperCase() + d.slice(1);
                return (
                  <button key={d} onClick={() => setDifficulty(d)} className="rt-btn" style={{
                    padding: "10px 20px", borderRadius: "12px", fontWeight: "800", fontSize: "14px", cursor: "pointer",
                    border: `2px solid ${selected ? "#EF4444" : "rgba(255,255,255,0.2)"}`,
                    background: selected ? "rgba(239,68,68,0.15)" : "rgba(255,255,255,0.05)",
                    color: selected ? "#F87171" : "#93C5FD",
                    display: "inline-flex", alignItems: "center", gap: "6px",
                  }}>
                    <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: dotColor, display: "inline-block" }} /> {label} · {SOLO_TASK_SECONDS_BY_DIFFICULTY[d]}s
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <button onClick={() => { playSound("racetrack"); setPhase("task"); }} className="rt-btn" style={{ background: "#EF4444", color: "white", border: "3px solid #1A1A2E", borderRadius: "16px", padding: "16px 48px", fontSize: "19px", fontWeight: "900", cursor: "pointer", boxShadow: "6px 6px 0 #1A1A2E" }}><Icon name="play" size={18} /> Start Race!</button>
      </div>
    </div>
  );

  if (phase === "gameover") return (
    <div style={{ ...arenaStyle, textAlign: "center" }}>
      {STYLE_TAG}
      <div style={{ marginBottom: "6px" }}><Icon name="trophy" size={48} /></div>
      <div style={{ fontWeight: "900", fontSize: "26px", color: "#F7C948", marginBottom: "4px", textShadow: "0 0 24px rgba(247,201,72,0.6)" }}>{finalRanking[0]?.name} wins the race!</div>
      <div style={{ display: "grid", gridTemplateColumns: teamsGridCols(teams.length), gap: "10px", margin: "20px auto", maxWidth: "700px" }}>
        {finalRanking.map((r, i) => {
          const t = teams.find(tm => tm.id === r.id)!;
          return (
            <div key={r.id} style={{ background: t.color.dark, border: "2px solid #1A1A2E", boxShadow: "3px 3px 0 #1A1A2E", borderRadius: "14px", padding: "12px" }}>
              <div><RankBadge rank={i} size={22} /></div>
              <div style={{ fontWeight: "800", color: "#F3F4F6", fontSize: "14px", marginTop: "4px" }}><TeamIcon team={t} /> {r.name}</div>
              <div style={{ color: "#9CA3AF", fontSize: "12px", marginTop: "2px" }}>Space {r.pos}/{TOTAL}</div>
              <div style={{ color: "#F7C948", fontWeight: "800", fontSize: "13px", marginTop: "4px" }}>+{r.points} pts</div>
            </div>
          );
        })}
      </div>
      <button onClick={onEnd} className="rt-btn" style={{ background: "#F7C948", color: "#150F00", border: "3px solid #1A1A2E", borderRadius: "12px", padding: "12px 28px", fontSize: "16px", fontWeight: "800", cursor: "pointer", boxShadow: "4px 4px 0 #1A1A2E" }}><Icon name="checkeredFlag" size={15} /> End Game</button>
    </div>
  );

  const winnerTeam = winnerId !== null ? teams.find(t => t.id === winnerId) : null;

  return (
    <div style={arenaStyle}>
      {STYLE_TAG}
      {/* Suppressed for a Class Check-In sitting — the class-level badge (LessonGamesGenerator.tsx's
          renderClassCheckInBadge) is the only floating reconnect button shown then, and it's the
          only one pointing at the right (class, not per-game) join URL. */}
      {inputMode === "phone" && sessionCode && !presetPhoneSession && (
        <PhoneReconnectBadge
          sessionCode={sessionCode} joinUrl={buildJoinUrl(sessionCode)}
          teams={teams} connectedTeamIds={connectedTeamIds}
          accent="#F87171" panelBg="linear-gradient(160deg,#1E293B,#0B0F17)" borderColor="#EF444466"
        />
      )}
      <div style={{ position: "relative", zIndex: 1 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", marginBottom: "12px", flexWrap: "wrap" }}>
          <div style={{ background: currentZone.color, color: "#0B0F17", borderRadius: "10px", padding: "6px 14px", fontWeight: "800", fontSize: "13px", display: "inline-flex", alignItems: "center", gap: "5px" }}>
            <Icon name={currentZone.icon} size={13} /> {currentZone.label}
          </div>
          <button onClick={() => setShopOpen(v => !v)} className="rt-btn" style={{ background: "#172438", color: "#F7C948", border: "1px solid #F7C948", borderRadius: "8px", padding: "6px 14px", fontWeight: "800", fontSize: "12px", cursor: "pointer" }}><Icon name="cart" size={13} /> Shop</button>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: teamsGridCols(teams.length), gap: "8px", marginBottom: "12px" }}>
          {teams.map(t => {
            const rt = raceTeams[t.id];
            const pct = Math.round((rt.pos / TOTAL) * 100);
            const isActive = phase !== "task" && winnerId === t.id;
            return (
              <div key={t.id} style={{
                background: t.color.dark, border: "2px solid #1A1A2E", borderRadius: "12px", padding: "8px 10px",
                boxShadow: isActive ? "3px 3px 0 #F7C948" : "2px 2px 0 #1A1A2E",
              }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "4px" }}>
                  <span style={{ fontWeight: "800", fontSize: "12px", color: "#F3F4F6" }}>{rt.car} {t.name}</span>
                  <span style={{ fontSize: "11px", color: "#9CA3AF", fontWeight: "700" }}>{pct}%</span>
                </div>
                <div style={{ fontSize: "11px", color: "#9CA3AF", fontWeight: "700", marginTop: "2px", display: "flex", alignItems: "center", gap: "3px" }}>Space {rt.pos}/{TOTAL} · <Icon name="coin" size={11} />{rt.coins}</div>
                <div style={{ display: "flex", gap: "3px", marginTop: "4px", flexWrap: "wrap" }}>
                  {rt.shields > 0 && <span style={{ fontSize: "10px", fontWeight: "800", padding: "1px 6px", borderRadius: "10px", background: "#1E3A5F", color: "#60A5FA", display: "inline-flex", alignItems: "center", gap: "2px" }}><Icon name="shield" size={9} />×{rt.shields}</span>}
                  {rt.skip && <span style={{ fontSize: "10px", fontWeight: "800", padding: "1px 6px", borderRadius: "10px", background: "#4B2E0E", color: "#F87171", display: "inline-flex", alignItems: "center", gap: "2px" }}><Icon name="sleep" size={9} /> skip</span>}
                  {rt.powerups.map((pid, i) => {
                    const pu = POWERUPS.find(p => p.id === pid);
                    if (!pu) return null;
                    return (
                      <span key={i} onClick={() => activatePowerup(t.id, i)} className="rt-chip" style={{ fontSize: "10px", fontWeight: "800", padding: "1px 6px", borderRadius: "10px", background: "#3B2A5C", color: "#C084FC", cursor: "pointer", display: "inline-flex" }} title={pu.desc}>
                        <Icon name={pu.icon} size={11} />
                      </span>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        <div style={{ position: "relative", background: "#060F1C", borderRadius: "14px", overflow: "hidden", marginBottom: "12px" }}>
          <svg viewBox="0 0 800 480" style={{ width: "100%", height: "auto", display: "block" }}>
            <defs>
              <radialGradient id="rtbg" cx="50%" cy="50%" r="65%">
                <stop offset="0%" stopColor="#0E1F38" />
                <stop offset="100%" stopColor="#050C17" />
              </radialGradient>
            </defs>
            <rect x={0} y={0} width={800} height={480} fill="url(#rtbg)" />
            <path d={TRACK_PATH_D} fill="none" stroke="#0F1F35" strokeWidth={32} strokeLinejoin="round" />
            {ZONES.map((zone, zi) => {
              const zoneStart = zi === 0 ? 0 : ZONES[zi - 1].end;
              const pts = TPOS.slice(zoneStart, zone.end + 1);
              if (pts.length < 2) return null;
              const segD = pts.map((p, i) => `${i ? "L" : "M"}${p.x},${p.y}`).join(" ");
              return <path key={zone.id} d={segD} fill="none" stroke={zone.color} strokeWidth={20} strokeLinejoin="round" strokeLinecap="round" opacity={0.22} />;
            })}
            <path d={TRACK_PATH_D} fill="none" stroke="#F7C94840" strokeWidth={1.5} strokeDasharray="8 12" strokeLinejoin="round" />
            {[15, 30, 45].map((boundary, bi) => {
              const nextZone = ZONES[bi + 1];
              const pos = TPOS[boundary];
              const rawLx = pos.x + (pos.x < 400 ? -46 : 46);
              const rawLy = pos.y + (pos.y < 240 ? -20 : 20);
              // Clamp so the 64x20 label rect always stays inside the 800x480 viewBox —
              // the raw offset alone can push labels near the right/bottom edges (like the
              // Fill Blank boundary) past the canvas, clipping them off.
              const lx = Math.min(Math.max(rawLx, 34), 766);
              const ly = Math.min(Math.max(rawLy, 12), 468);
              return (
                <g key={boundary}>
                  <circle cx={pos.x} cy={pos.y} r={14} fill="#0D1E36" stroke={nextZone.color} strokeWidth={2.5} />
                  <text x={pos.x} y={pos.y + 1} textAnchor="middle" dominantBaseline="middle" fontSize={10} fill={nextZone.color} fontWeight="bold">▶</text>
                  <rect x={lx - 32} y={ly - 10} width={64} height={20} rx={6} fill="#0D1E36" stroke={nextZone.color} strokeWidth={1.5} opacity={0.9} />
                  <g transform={`translate(${lx - 28},${ly - 4})`} style={{ color: nextZone.color }}><Icon name={nextZone.icon} size={8} /></g>
                  <text x={lx + 7} y={ly + 1} textAnchor="middle" dominantBaseline="middle" fontSize={7.5} fontWeight="bold" fill={nextZone.color}>{nextZone.short}</text>
                </g>
              );
            })}
            {TPOS.map((pos, i) => {
              const sp = track[i];
              const isSE = i === 0 || i === TOTAL;
              const r = isSE ? 13 : 9;
              const col = sp.banana ? "#FFE066" : sp.color;
              const dotIcon: IconName | null = sp.banana ? "banana" : (sp.icon ?? null);
              return (
                <g key={i}>
                  <circle cx={pos.x} cy={pos.y} r={r} fill={col} stroke="#fff" strokeWidth={isSE ? 2 : 1.2} opacity={0.92} />
                  {dotIcon && !isSE && <g transform={`translate(${pos.x - 5},${pos.y - 5})`} style={{ color: "#150F00" }}><Icon name={dotIcon} size={10} /></g>}
                  {i === 0 && (
                    <>
                      <g transform={`translate(${pos.x - 22},${pos.y - 23})`} style={{ color: "#4ADE80" }}><Icon name="play" size={9} /></g>
                      <text x={pos.x + 4} y={pos.y - 18} textAnchor="middle" fill="#4ADE80" fontSize={8} fontWeight="bold">START</text>
                    </>
                  )}
                  {i === TOTAL && (
                    <>
                      <g transform={`translate(${pos.x - 26},${pos.y - 23})`} style={{ color: "#F7C948" }}><Icon name="checkeredFlag" size={9} /></g>
                      <text x={pos.x + 6} y={pos.y - 18} textAnchor="middle" fill="#F7C948" fontSize={8} fontWeight="bold">FINISH</text>
                    </>
                  )}
                </g>
              );
            })}
            {teams.map((t, ti) => {
              const rt = raceTeams[t.id];
              const pos = TPOS[rt.pos];
              const same = teams.filter((_, j) => j < ti && raceTeams[teams[j].id].pos === rt.pos).length;
              const ox = (same % 2) * 16 - 8;
              const oy = Math.floor(same / 2) * -14;
              return (
                <g key={t.id} style={{ transition: "transform 0.65s cubic-bezier(0.34,1.2,0.4,1)" }} transform={`translate(${pos.x + ox},${pos.y + oy - 16})`}>
                  <circle r={12} fill={t.color.bg} opacity={0.25} />
                  <circle r={10} fill={t.color.bg} stroke="#fff" strokeWidth={1.5} />
                  <text y={3.5} textAnchor="middle" fontSize={10} dominantBaseline="middle">{rt.car}</text>
                </g>
              );
            })}
            {fxRing && (
              <g key={fxRing.key}>
                <circle cx={TPOS[fxRing.idx].x} cy={TPOS[fxRing.idx].y} r={4} fill="none" stroke={fxRing.color} style={{ animation: "fxRingExpand 0.9s ease-out forwards" }} />
                {fxRing.icon && (
                  <g transform={`translate(${TPOS[fxRing.idx].x - 9},${TPOS[fxRing.idx].y - 23})`} style={{ color: fxRing.color, animation: "fxBurstIcon 1.2s ease-out forwards" }}>
                    <Icon name={fxRing.icon} size={18} />
                  </g>
                )}
              </g>
            )}
          </svg>

          {shopOpen && (
            <div style={{ position: "absolute", top: 0, right: 0, bottom: 0, width: "260px", maxWidth: "88%", background: "rgba(8,16,30,0.97)", borderLeft: "1px solid #1E3352", display: "flex", flexDirection: "column" }}>
              <div style={{ padding: "12px 14px", borderBottom: "1px solid #1E3352" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div style={{ fontWeight: "900", color: "#F7C948", fontSize: "15px", display: "flex", alignItems: "center", gap: "6px" }}><Icon name="cart" size={14} /> Powerup Shop</div>
                  <button onClick={() => setShopOpen(false)} style={{ background: "none", border: "none", color: "#5A7399", fontSize: "16px", cursor: "pointer" }}><Icon name="close" size={15} /></button>
                </div>
                <select value={shopTeamId} onChange={e => setShopTeamId(teams.find(t => String(t.id) === e.target.value)?.id ?? shopTeamId)} style={{ width: "100%", marginTop: "8px", background: "#172438", border: "1px solid #1E3352", borderRadius: "8px", color: "#DDE8FF", padding: "6px 8px", fontWeight: "700", fontSize: "13px" }}>
                  {teams.map(t => <option key={t.id} value={String(t.id)}>{raceTeams[t.id].car} {t.name}</option>)}
                </select>
                <div style={{ fontSize: "12px", fontWeight: "800", color: "#FBBF24", marginTop: "6px", display: "flex", alignItems: "center", gap: "4px" }}><Icon name="coin" size={12} /> {raceTeams[shopTeamId]?.coins ?? 0} coins</div>
              </div>
              <div style={{ flex: 1, overflowY: "auto", padding: "10px 12px", display: "flex", flexDirection: "column", gap: "8px" }}>
                {POWERUPS.map(pu => {
                  const canAfford = (raceTeams[shopTeamId]?.coins ?? 0) >= pu.cost;
                  return (
                    <div key={pu.id} style={{ display: "flex", alignItems: "center", gap: "8px", background: "#172438", border: "1px solid #1E3352", borderRadius: "10px", padding: "8px" }}>
                      <div style={{ color: "#C084FC" }}><Icon name={pu.icon} size={20} /></div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: "800", fontSize: "12px", color: "#DDE8FF" }}>{pu.label}</div>
                        <div style={{ fontSize: "10px", color: "#5A7399", fontWeight: "600" }}>{pu.desc}</div>
                        <div style={{ fontSize: "10px", fontWeight: "800", color: "#FBBF24", display: "flex", alignItems: "center", gap: "3px" }}><Icon name="coin" size={9} /> {pu.cost}</div>
                      </div>
                      <button disabled={!canAfford} onClick={() => buyPowerup(shopTeamId, pu.id)} className="rt-btn" style={{ background: canAfford ? "#F7C948" : "#1E3352", color: canAfford ? "#150F00" : "#5A7399", border: "none", borderRadius: "8px", padding: "6px 10px", fontWeight: "800", fontSize: "11px", cursor: canAfford ? "pointer" : "not-allowed" }}>Buy</button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {toastMsg && (
          <div style={{ position: "absolute", bottom: "14px", left: "50%", transform: "translateX(-50%)", background: "#172438", border: "2px solid #F7C948", borderRadius: "10px", padding: "8px 18px", color: "#F7C948", fontWeight: "800", fontSize: "13px", zIndex: 10, animation: "rtToast 2.6s ease-in-out forwards", whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: "5px" }}>
            {toastMsg}
          </div>
        )}

        {phase === "task" && (
          <>
            {isSolo && (
              <div style={{ display: "flex", justifyContent: "center", marginBottom: "10px" }}>
                <TurnTimerBar timeLeft={soloTimeLeft} totalSeconds={SOLO_TASK_SECONDS_BY_DIFFICULTY[difficulty]} />
              </div>
            )}
            <QuestionCard question={currentQ} showAnswer={showAns} onReveal={() => setShowAns(true)} gameId="racetrack" />
            {buzzedTeamId !== null && (() => {
              const buzzedTeam = teams.find(t => t.id === buzzedTeamId);
              return (
                <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "12px", flexWrap: "wrap", background: "#172438", border: `1.5px solid ${buzzedTeam?.color.bg ?? "#F7C948"}`, borderRadius: "12px", padding: "10px 16px", marginTop: "12px" }}>
                  <span style={{ fontWeight: "800", fontSize: "14px", color: "#F7C948", display: "inline-flex", alignItems: "center", gap: "5px" }}><Icon name="bolt" size={13} /> <TeamIcon team={buzzedTeam} /> {buzzedTeam?.name} buzzed in first!</span>
                  {!showAns && (
                    <button onClick={markBuzzWrong} className="rt-btn" style={{ background: "#374151", color: "#FCA5A5", border: "1px solid #7F1D1D", borderRadius: "8px", padding: "5px 12px", fontWeight: "700", fontSize: "12px", cursor: "pointer" }}><Icon name="close" size={11} /> Wrong — reopen buzzer</button>
                  )}
                </div>
              );
            })()}
            {(showAns || currentQ?.type === "speaking task") && (
              <div style={{ marginTop: "14px" }}>
                <p style={{ textAlign: "center", fontWeight: "700", color: "#DDE8FF", marginBottom: "10px", fontSize: "14px" }}>Which team got it right?</p>
                <div style={{ display: "grid", gridTemplateColumns: teamsGridCols(teams.length), gap: "8px", marginBottom: "10px" }}>
                  {teams.map(t => (
                    <button key={t.id} onClick={() => chooseWinner(t.id)} className="rt-btn" style={{
                      background: t.color.bg, color: "white", border: t.id === buzzedTeamId ? "3px solid #F7C948" : "none",
                      borderRadius: "10px", padding: "10px 8px", fontWeight: "800", fontSize: "14px", cursor: "pointer", transition: "transform 0.15s ease",
                      opacity: rejectedTeamIds.has(t.id) ? 0.6 : 1,
                    }}><Icon name={rejectedTeamIds.has(t.id) ? "close" : "check"} size={13} /> {t.name}</button>
                  ))}
                </div>
                <div style={{ textAlign: "center" }}>
                  <button onClick={skipTask} className="rt-btn" style={{ background: "#374151", color: "#DDE8FF", border: "none", borderRadius: "10px", padding: "8px 20px", fontWeight: "700", fontSize: "13px", cursor: "pointer", transition: "transform 0.15s ease" }}><Icon name="next" size={12} /> No one got it</button>
                </div>
              </div>
            )}
            {!showAns && currentQ?.type !== "speaking task" && (
              <div style={{ textAlign: "center", marginTop: "10px" }}>
                <button onClick={newTask} className="rt-btn" style={{ background: "#172438", color: "#DDE8FF", border: "1px solid #1E3352", borderRadius: "10px", padding: "8px 18px", fontWeight: "700", fontSize: "13px", cursor: "pointer", transition: "transform 0.15s ease" }}><Icon name="shuffle" size={12} /> New Task</button>
              </div>
            )}
          </>
        )}

        {phase === "rolling" && winnerTeam && (
          <div style={{ textAlign: "center", padding: "20px 0" }}>
            <div style={{ fontFamily: "inherit", fontWeight: "900", fontSize: "18px", color: winnerTeam.color.bg, marginBottom: "8px" }}>Rolling for {winnerTeam.name}…</div>
            <div style={{ width: "70px", height: "70px", background: "white", color: winnerTeam.color.bg, borderRadius: "16px", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto", boxShadow: "0 4px 18px rgba(0,0,0,0.5)" }}>
              <DiceFace value={diceFace} size={44} spinning={rolling} />
            </div>
          </div>
        )}

        {phase === "effect" && lastEffect && (
          <div style={{ textAlign: "center" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "14px", background: "#172438", border: `1.5px solid ${lastEffect.color}`, borderRadius: "14px", padding: "16px", marginBottom: "14px" }}>
              <div style={{ color: lastEffect.color, flexShrink: 0 }}><Icon name={lastEffect.icon} size={40} /></div>
              <div style={{ fontSize: "16px", fontWeight: "700", color: "#DDE8FF", textAlign: "left" }}>{lastEffect.msg}</div>
            </div>
            <button onClick={() => setPhase("task")} className="rt-btn" style={{ background: "#F7C948", color: "#150F00", border: "none", borderRadius: "12px", padding: "12px 28px", fontSize: "16px", fontWeight: "800", cursor: "pointer", transition: "transform 0.15s ease" }}>Next Task →</button>
          </div>
        )}
      </div>
    </div>
  );
}
