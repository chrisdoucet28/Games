import { useState, useRef, useEffect } from "react";
import { MASCOT_ICON_BY_EMOJI, MascotSprite, TeamIcon } from "../shared/TeamIcon";
import { Icon, type IconName } from "../shared/Icon";
import { RankBadge } from "../shared/RankBadge";
import type { RealtimeChannel } from "@supabase/supabase-js";
import type { GameProps, QuestionData, Team } from "../../types";
import { QuestionCard } from "../shared/QuestionCard";
import { teamsGridCols, GAME_MODES, GAME_ICONS } from "../../data/constants";
import { useTurnTimer } from "../../hooks/useTurnTimer";
import { TurnTimerBar } from "../shared/TurnTimerBar";
import { GameTitle, GameSteps, GameChoice, ScreenOrPhones } from "../shared/GameStart";
import { DiceFace, RaceBoard, RaceTrackStyles } from "../shared/RaceBoard";
import { buildTrack, getZone, POWERUPS, TOTAL, TRACK_BOTTOM_MARGIN, TRACK_TOP, ZONES, type FxRing, type TrackSpace } from "../../lib/raceTrack";
import { darkStart } from "../shared/startColors";
import { HowToPlayBar } from "../shared/HowToPlayModal";
import { PhoneJoinPanel } from "../shared/PhoneJoinPanel";
import { PhoneReconnectBadge } from "../shared/PhoneReconnectBadge";
import { RIVAL_ROLLS, rivalRoll } from "../../lib/soloRace";
import { useRivals } from "../../hooks/useRivals";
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

// With one team nobody else answers, so a countdown takes the place of being first: answer before it ends.
// Two computer players race along, and the difficulty sets both the countdown and how often they roll.
type Difficulty = "easy" | "medium" | "hard";
const SOLO_TASK_SECONDS_BY_DIFFICULTY: Record<Difficulty, number> = { easy: 45, medium: 30, hard: 18 };

// Content-variety pool, not a fixed mapping — deliberately left as raw emoji, same call as Order
// Up's CUSTOMER_EMOJIS/DINER_FOOD_EMOJIS. A team's own mascot always takes priority over this.
const CARS = ["🚗", "🚕", "🚙", "🚌", "🚎", "🏎️", "🚓", "🛻"];
// Race Track's only score payout — unlike every other game, there's no per-answer scoring during
// play (the race itself runs on a separate "coins" currency spent in the shop, not team score), so
// this one-time rank bonus has to carry the whole game's score. A cross-game balance pass found it
// was by far the lowest-scoring game in the roster (even 1st place barely cleared other games'
// typical totals) — tripled so a win lands in the same range as a typical full game elsewhere.
const RANK_POINTS = [300, 195, 120, 60, 30];

type RaceTeamState = { pos: number; coins: number; shields: number; skip: boolean; powerups: string[]; car: string };
// plainMsg mirrors msg in plain text (no JSX) — the broadcast to phones (see sendState below)
// can't carry React nodes, and every msg is already plain text except the two spots that embed a
// powerup's own icon inline, which pass an explicit override instead.
type EffectInfo = { msg: React.ReactNode; plainMsg: string; color: string; icon: IconName };
type Phase = "intro" | "task" | "rolling" | "effect" | "gameover";
type RankRow = { id: string | number; name: string; pos: number; points: number };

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

const START_COLORS = darkStart("#F87171", "#CBD5E1");

export function RaceTrackGame({ questions, teams: propTeams, onUpdateScore: onRealScore, onEnd, forceFinalRef, serializeStateRef, initialGameState, presetPhoneSession, onRequestPhoneSession }: GameProps) {
  // One team: two computer players race too, by the rules of the solo race (lib/soloRace.ts).
  const { teams, updateScore: onUpdateScore, isSolo, isRival } = useRivals(propTeams, onRealScore);
  const resumed = useRef(validateRaceSnapshot(initialGameState, propTeams.map(t => t.id))).current;
  // A resumed race skips the intro and drops straight into a fresh task for the group.
  const [phase, setPhase] = useState<Phase>(() => resumed ? "task" : "intro");
  // One team only — see SOLO_TASK_SECONDS_BY_DIFFICULTY. Picked on the intro screen; harmless to seed
  // even for multi-team games, since it's never read outside the isSolo branch of the timer below.
  const [difficulty, setDifficulty] = useState<Difficulty>(() => resumed?.difficulty ?? "medium");
  const [track, setTrack] = useState<TrackSpace[]>(() => resumed?.track ?? buildTrack());
  const [raceTeams, setRaceTeams] = useState<Record<string | number, RaceTeamState>>(() =>
    ({ ...Object.fromEntries(teams.map((t, i) => [t.id, { pos: 0, coins: 0, shields: 0, skip: false, powerups: [], car: t.mascot ?? CARS[i % CARS.length] }])), ...resumed?.raceTeams })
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

  const skipTask = () => {
    bumpType(currentZone.id);
    setShowAns(false);
    if (!isSolo) return;
    // One team: a missed task is a lost turn, and the computer players still get theirs.
    const msg = `${propTeams[0].name} stays on space ${raceTeamsRef.current[propTeams[0].id].pos}.`;
    setWinnerId(propTeams[0].id);
    setLastEffect({ msg, plainMsg: msg, color: "#94A3B8", icon: "sleep" });
    setPhase("effect");
  };
  const newTask = () => { bumpType(currentZone.id); setShowAns(false); };

  // Solo per-question countdown — starts as soon as a task is shown, resets on every new
  // question, and reveals the answer (same as clicking "Reveal Answer") if it runs out, rather
  // than silently skipping straight to a new question — a solo player has no rival to see the
  // answer from, so running out of time shouldn't cost them the chance to learn what it was.
  // Revealing also pauses the timer (see the `showAns` paused-arg below), so the player reviews
  // at their own pace and then explicitly clicks "No one got it" to move on.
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

  // One team: while the effect card is on screen, the computer players take their turns one after the other.
  const rivals = teams.filter(t => isRival(t.id));
  const [rivalNotes, setRivalNotes] = useState<string[]>([]);
  const raceWon = teams.some(t => raceTeams[t.id].pos >= TOTAL);
  const moveRival = (rival: Team) => {
    if (Math.random() >= RIVAL_ROLLS[difficulty]) { setRivalNotes(n => [...n, `${rival.name} gets it wrong and stays.`]); return; }
    const { car, ...now } = raceTeamsRef.current[rival.id];
    const { racer, note, bananaAt } = rivalRoll({ ...now, name: rival.name, mascot: rival.mascot ?? car, bg: rival.color.bg, dark: rival.color.dark }, trackRef.current);
    if (bananaAt !== null) setTrack(prev => prev.map((s, i) => (i === bananaAt ? { ...s, banana: false } : s)));
    const { pos, coins, shields, skip, powerups } = racer;
    setRaceTeams(prev => ({ ...prev, [rival.id]: { pos, coins, shields, skip, powerups, car } }));
    playSound("tick");
    setRivalNotes(n => [...n, note]);
    if (pos >= TOTAL) triggerWin(rival.id);
  };
  const moveRivalRef = useRef(moveRival);
  useEffect(() => { moveRivalRef.current = moveRival; });
  useEffect(() => {
    if (phase !== "effect" || rivals.length === 0) return;
    const timers = rivals.map((r, i) => setTimeout(() => moveRivalRef.current(r), 1000 * (i + 1)));
    return () => { timers.forEach(clearTimeout); setRivalNotes([]); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);
  const rivalsMoving = rivals.length > 0 && (raceWon || rivalNotes.length < rivals.length);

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

  // Question-inside-the-track layout: measured, not guessed, so a long question makes the track taller
  // instead of spilling over it. It only ever grows, so revealing an answer doesn't make the board jump
  // back and forth. Below 640px there is no usable middle, so the question goes under the track.
  const stageRef = useRef<HTMLDivElement>(null);
  const centerRef = useRef<HTMLDivElement>(null);
  const [stageWidth, setStageWidth] = useState(860);
  const [grownHeight, setGrownHeight] = useState(560);
  const questionInside = stageWidth >= 640;
  const trackHeight = questionInside ? grownHeight : 480;
  const boardVisible = phase !== "intro" && phase !== "gameover";
  useEffect(() => {
    const stage = stageRef.current, center = centerRef.current;
    if (!boardVisible || !stage || !center) return;
    const measure = () => {
      const w = stage.clientWidth;
      if (!w) return;
      setStageWidth(w);
      if (w < 640) return;
      const needed = Math.ceil(center.offsetHeight / (w / 800)) + TRACK_TOP + TRACK_BOTTOM_MARGIN + 56;
      setGrownHeight(h => Math.max(h, needed));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(stage);
    ro.observe(center);
    return () => ro.disconnect();
  }, [boardVisible]);

  const arenaStyle: React.CSSProperties = {
    margin: "-20px", padding: "20px", borderRadius: "20px", position: "relative", overflow: "hidden", color: "white",
    background: "radial-gradient(ellipse at 40% 40%,#0E2040 0%,#060E1C 100%)",
  };

  // How to Play video: shared/HowToPlayModal.tsx — if this intro's rules change, the video (Desktop\classcade-videos) needs a re-make.
  if (phase === "intro") return (
    <div style={{ ...arenaStyle, textAlign: "center", position: "relative" }}>
      <RaceTrackStyles />
      <SpeedLines />
      <div style={{ position: "relative", zIndex: 1 }}>
        <CheckeredStrip />
        <GameTitle icon="checkeredFlag" name="Race Track" colors={START_COLORS} />
        <GameSteps
          colors={START_COLORS}
          note={<>Tasks get harder as the leader moves ahead. Spend coins in the Shop.</>}
          steps={[
            { title: "Answer", body: isSolo ? "Do the task before time runs out. A right answer lets you roll." : "Every team sees the same task. Be the first to raise a hand or buzz in, then answer. A correct answer wins the turn." },
            { title: "Roll", body: "Roll the dice and move. Special spaces help you or slow you down." },
            { title: "Finish", body: "First to the finish line wins." },
          ]}
        />
        <HowToPlayBar gameId={GM.id} gameName={GM.name} gameIcon={GAME_ICONS[GM.id]} accentColor={GM.color} />
        <div style={{ display: "flex", gap: "10px", justifyContent: "center", flexWrap: "wrap", marginBottom: "22px" }}>
          {teams.map(t => (<div key={t.id} style={{ background: t.color.dark, border: "2px solid #1A1A2E", boxShadow: "3px 3px 0 #1A1A2E", borderRadius: "14px", padding: "10px 18px", fontWeight: "800", fontSize: "14px", color: "white", display: "flex", alignItems: "center", gap: "6px" }}><TeamIcon team={t} color="white" /> {t.name}</div>))}
        </div>
        {/* Always shown (team-count gate aside), even when a class-level session already exists
            (Class Check-In, or an earlier game's "Play on Phones") — a teacher choosing THIS game
            still needs the choice of Screen vs Phones for it specifically; picking Phones reuses
            the existing class-level code (see handlePickPhoneMode/ensurePhoneSession) rather than
            starting a new one. */}
        {propTeams.length > 1 && (
          <>
            <ScreenOrPhones
              question="How will teams show they want to answer?" colors={START_COLORS}
              screen="Teams raise a hand, no shouting. The first hand answers, and you tap the team that gets it right."
              phone="Teams buzz in on their phones."
              value={inputMode} onScreen={handlePickScreenMode} onPhone={() => { if (introStep !== "qr") handlePickPhoneMode(); }}
            />

            {introStep === "qr" && sessionCode && (() => {
              const joinUrl = buildJoinUrl(sessionCode);
              return (
                <PhoneJoinPanel
                  sessionCode={sessionCode} joinUrl={joinUrl} teams={propTeams} connectedTeamIds={connectedTeamIds}
                  accent="#F87171" panelBg="linear-gradient(160deg,#1E293B,#0B0F17)" borderColor="#EF444466"
                />
              );
            })()}
          </>
        )}
        {isSolo && (
          <GameChoice
            question="How hard should it be?" colors={START_COLORS} helpId="start-difficulty"
            value={difficulty} onChange={setDifficulty}
            choices={[
              { id: "easy", title: "Easy", body: `${SOLO_TASK_SECONDS_BY_DIFFICULTY.easy} seconds a task. The computer players make a lot of mistakes.` },
              { id: "medium", title: "Medium", body: `${SOLO_TASK_SECONDS_BY_DIFFICULTY.medium} seconds a task. They make some mistakes.` },
              { id: "hard", title: "Hard", body: `${SOLO_TASK_SECONDS_BY_DIFFICULTY.hard} seconds a task. They make few mistakes.` },
            ]}
          />
        )}
        <button onClick={() => { playSound("racetrack"); setPhase("task"); }} className="rt-btn" style={{ background: "#EF4444", color: "white", border: "3px solid #1A1A2E", borderRadius: "16px", padding: "16px 48px", fontSize: "19px", fontWeight: "900", cursor: "pointer", boxShadow: "6px 6px 0 #1A1A2E" }}><Icon name="play" size={18} /> Start Race!</button>
      </div>
    </div>
  );

  if (phase === "gameover") return (
    <div style={{ ...arenaStyle, textAlign: "center" }}>
      <RaceTrackStyles />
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
      <RaceTrackStyles />
      {/* Suppressed for a Class Check-In sitting — the class-level badge (LessonGamesGenerator.tsx's
          renderClassCheckInBadge) is the only floating reconnect button shown then, and it's the
          only one pointing at the right (class, not per-game) join URL. */}
      {inputMode === "phone" && sessionCode && !presetPhoneSession && (
        <PhoneReconnectBadge
          sessionCode={sessionCode} joinUrl={buildJoinUrl(sessionCode)}
          teams={propTeams} connectedTeamIds={connectedTeamIds}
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

        <div style={{ display: "grid", gridTemplateColumns: stageWidth < 640 ? "repeat(2,minmax(0,1fr))" : teamsGridCols(teams.length), gap: "8px", marginBottom: "12px" }}>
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
                  <span style={{ fontWeight: "800", fontSize: "16px", color: "#F3F4F6" }}><MascotSprite mascot={t.mascot} fallback={rt.car} size={22} /> {t.name}</span>
                  <span style={{ fontSize: "14px", color: "#D1D5DB", fontWeight: "700" }}>{pct}%</span>
                </div>
                <div style={{ fontSize: "14px", color: "#D1D5DB", fontWeight: "700", marginTop: "2px", display: "flex", alignItems: "center", gap: "3px" }}>Space {rt.pos}/{TOTAL} · <Icon name="coin" size={14} color="#F7C948" />{rt.coins}</div>
                <div style={{ display: "flex", gap: "3px", marginTop: "4px", flexWrap: "wrap" }}>
                  {rt.shields > 0 && <span style={{ fontSize: "10px", fontWeight: "800", padding: "1px 6px", borderRadius: "10px", background: "#1E3A5F", color: "#60A5FA", display: "inline-flex", alignItems: "center", gap: "2px" }}><Icon name="shield" size={9} />×{rt.shields}</span>}
                  {rt.skip && <span style={{ fontSize: "10px", fontWeight: "800", padding: "1px 6px", borderRadius: "10px", background: "#4B2E0E", color: "#F87171", display: "inline-flex", alignItems: "center", gap: "2px" }}><Icon name="sleep" size={9} /> skip</span>}
                  {rt.powerups.map((pid, i) => {
                    const pu = POWERUPS.find(p => p.id === pid);
                    if (!pu) return null;
                    return (
                      <span key={i} onClick={() => { if (!isRival(t.id)) activatePowerup(t.id, i); }} className="rt-chip" style={{ fontSize: "10px", fontWeight: "800", padding: "1px 6px", borderRadius: "10px", background: "#3B2A5C", color: "#C084FC", cursor: "pointer", display: "inline-flex" }} title={pu.desc}>
                        <Icon name={pu.icon} size={11} />
                      </span>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        <div ref={stageRef} style={{ position: "relative", background: "#060F1C", borderRadius: "14px", overflow: "hidden", marginBottom: "12px" }}>
          <RaceBoard track={track} zones={ZONES} height={trackHeight} fxRing={fxRing}
            racers={teams.map(t => ({ id: t.id, pos: raceTeams[t.id].pos, bg: t.color.bg, marker: MASCOT_ICON_BY_EMOJI[t.mascot ?? ""]
              ? <g transform="translate(-12,-12)"><MascotSprite mascot={t.mascot} fallback={null} size={24} /></g>
              : <text y={1.5} textAnchor="middle" fontSize={18} dominantBaseline="middle">{raceTeams[t.id].car}</text> }))} />

          <div style={questionInside
            ? { position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center" }
            : { padding: "4px 12px 14px" }}>
            <div ref={centerRef} style={{ width: questionInside ? "79%" : "100%" }}>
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
                      <p style={{ textAlign: "center", fontWeight: "700", color: "#DDE8FF", marginBottom: "8px", fontSize: "17px" }}>{isSolo ? "Was the answer right?" : "Which team got it right?"}</p>
                      <div style={{ display: "grid", gridTemplateColumns: stageWidth < 640 ? "repeat(2,minmax(0,1fr))" : teamsGridCols(propTeams.length), gap: "8px", marginBottom: "10px" }}>
                        {propTeams.map(t => (
                          <button key={t.id} onClick={() => chooseWinner(t.id)} className="rt-btn" style={{
                            background: t.color.bg, color: "white", border: t.id === buzzedTeamId ? "3px solid #F7C948" : "none",
                            borderRadius: "10px", padding: "12px 8px", fontWeight: "800", fontSize: "17px", cursor: "pointer", transition: "transform 0.15s ease",
                            opacity: rejectedTeamIds.has(t.id) ? 0.6 : 1,
                          }}><Icon name={rejectedTeamIds.has(t.id) ? "close" : "check"} size={13} /> {isSolo ? "Right, roll the dice" : t.name}</button>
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
                  <div style={{ fontFamily: "inherit", fontWeight: "900", fontSize: "28px", color: "white", marginBottom: "8px" }}>Rolling for {winnerTeam.name}…</div>
                  <div style={{ width: "70px", height: "70px", background: "white", color: winnerTeam.color.bg, borderRadius: "16px", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto", boxShadow: "0 4px 18px rgba(0,0,0,0.5)" }}>
                    <DiceFace value={diceFace} size={44} spinning={rolling} />
                  </div>
                </div>
              )}

              {phase === "effect" && lastEffect && (
                <div style={{ textAlign: "center" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "14px", background: "#172438", border: `1.5px solid ${lastEffect.color}`, borderRadius: "14px", padding: "16px", marginBottom: "14px" }}>
                    <div style={{ color: lastEffect.color, flexShrink: 0 }}><Icon name={lastEffect.icon} size={40} /></div>
                    <div style={{ fontSize: "22px", fontWeight: "800", color: "#DDE8FF", textAlign: "left" }}>{lastEffect.msg}</div>
                  </div>
                  {rivals.map((r, i) => (
                    <div key={r.id} style={{ display: "flex", alignItems: "center", gap: "10px", background: r.color.dark, border: "2px solid #1A1A2E", borderRadius: "12px", padding: "8px 12px", marginBottom: "8px", textAlign: "left", color: "#F3F4F6", fontWeight: "700", fontSize: "16px" }}>
                      <TeamIcon team={r} size={26} /> {rivalNotes[i] ?? (raceWon ? "" : `${r.name} is answering…`)}
                    </div>
                  ))}
                  <button onClick={() => setPhase("task")} disabled={rivalsMoving} className="rt-btn" style={{ opacity: rivalsMoving ? 0.4 : 1, background: "#F7C948", color: "#150F00", border: "none", borderRadius: "12px", padding: "12px 28px", fontSize: "16px", fontWeight: "800", cursor: "pointer", transition: "transform 0.15s ease" }}>Next Task →</button>
                </div>
              )}
            </div>
          </div>

          {shopOpen && (
            <div style={{ position: "absolute", zIndex: 3, top: 0, right: 0, bottom: 0, width: "260px", maxWidth: "88%", background: "rgba(8,16,30,0.97)", borderLeft: "1px solid #1E3352", display: "flex", flexDirection: "column" }}>
              <div style={{ padding: "12px 14px", borderBottom: "1px solid #1E3352" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div style={{ fontWeight: "900", color: "#F7C948", fontSize: "15px", display: "flex", alignItems: "center", gap: "6px" }}><Icon name="cart" size={14} /> Powerup Shop</div>
                  <button onClick={() => setShopOpen(false)} style={{ background: "none", border: "none", color: "#5A7399", fontSize: "16px", cursor: "pointer" }}><Icon name="close" size={15} /></button>
                </div>
                <select value={shopTeamId} onChange={e => setShopTeamId(teams.find(t => String(t.id) === e.target.value)?.id ?? shopTeamId)} style={{ width: "100%", marginTop: "8px", background: "#172438", border: "1px solid #1E3352", borderRadius: "8px", color: "#DDE8FF", padding: "6px 8px", fontWeight: "700", fontSize: "13px" }}>
                  {propTeams.map(t => <option key={t.id} value={String(t.id)}>{raceTeams[t.id].car} {t.name}</option>)}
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

      </div>
    </div>
  );
}
