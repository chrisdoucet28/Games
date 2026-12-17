import { useEffect, useRef, useState } from "react";
import { TeamIcon, MascotSprite } from "../shared/TeamIcon";
import type { WhackStatePayload, WhackTurnReportPayload, WhackTurnClockPayload } from "../../lib/liveSession";
import { useMoleGame, TOTAL_HOLES } from "../../hooks/useMoleGame";
import { useTurnClock } from "../../hooks/useTurnClock";

type Props = {
  state: WhackStatePayload;
  teamId: string | number;
  deviceId: string;
  onTurnReport: (payload: WhackTurnReportPayload) => void;
  // Required, so every screen that shows this view has to wire it up — the shared screen's
  // countdown only moves when it hears this.
  onTurnClock: (payload: WhackTurnClockPayload) => void;
};

// How often the playing phone re-tells the screen how far into the turn it is — the screen lines
// its big countdown up with each one, so even a lost message only leaves it off for a few seconds.
const CLOCK_SYNC_MS = 3000;

// Sideways = the viewport is wider than it is tall. Checked straight from the window size (plus
// the orientation media query) on every resize/orientation event, rather than trusting
// orientation-change events alone, which some in-app browsers never fire.
function readLandscape(): boolean {
  if (typeof window === "undefined") return false;
  return window.innerWidth > window.innerHeight || window.matchMedia("(orientation: landscape)").matches;
}

// The turn's start moment is kept in sessionStorage too, so reloading the page mid-turn picks the
// SAME clock back up instead of handing the student a fresh 90s.
type SavedTurn = { startedAt: number; result?: { score: number; combo: number } };
const turnStorageKey = (deviceId: string, turnId: string) => `ww-turn:${deviceId}:${turnId}`;
function loadSavedTurn(deviceId: string, turnId: string): SavedTurn | null {
  try {
    const raw = sessionStorage.getItem(turnStorageKey(deviceId, turnId));
    return raw ? (JSON.parse(raw) as SavedTurn) : null;
  } catch { return null; }
}
function saveTurn(deviceId: string, turnId: string, value: SavedTurn) {
  try { sessionStorage.setItem(turnStorageKey(deviceId, turnId), JSON.stringify(value)); } catch { /* private mode etc. */ }
}

// The active team's phone runs the entire mole-spawn/duck/hit loop locally (useMoleGame — the
// same hook the teacher's screen uses in screen mode) so tapping feels instant, with zero network
// round-trip in the loop itself. It reports its score once, when its turn clock runs out, and
// meanwhile tells the screen how far into the turn it is (turnClock) so the screen's countdown
// shows the same number. Every other phone (and the shared screen) just shows a live scoreboard
// while waiting — no mole content is mirrored anywhere else.
//
// The turn clock starts the first moment the phone is sideways, and only then. From that moment
// it's one fixed start time (useTurnClock): turning the phone back upright, rotating again,
// re-rendering or even reloading the page can't pause, restart or extend it.
//
// Checking activeDeviceId (not just activeTeamId) matters whenever a team has more than one phone
// connected: only the ONE device the screen actually picked sees isMyTurn; the rest of the team
// spectates like any other team would.
export function PhoneWordWhackView({ state, teamId, deviceId, onTurnReport, onTurnClock }: Props) {
  const isMyTurn = state.phase === "turn" && state.activeTeamId === teamId && state.activeDeviceId === deviceId;
  const team = state.roster.find(t => t.id === teamId);
  const turnId = state.turnId ?? `${state.startRoundIdx}-${String(state.activeTeamId)}`;

  const [isLandscape, setIsLandscape] = useState(readLandscape);
  useEffect(() => {
    const update = () => setIsLandscape(readLandscape());
    const mq = window.matchMedia("(orientation: landscape)");
    mq.addEventListener("change", update);
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    return () => {
      mq.removeEventListener("change", update);
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
    };
  }, []);

  // Per-turn state, tagged with the turn it belongs to so a value left over from an earlier turn
  // can never leak into a new one (it's simply ignored until the new turn's own state is loaded).
  // `startedAt` stays null until the student first turns the phone sideways during their turn.
  // `result` is set once this phone has reported its score, so it shows a "nice work" card
  // instead of a dead mole grid until the screen broadcasts the next turn — kept up even after
  // the screen's turn-end broadcast clears activeTeamId, since the turnId only changes once a
  // genuinely new turn starts.
  type TurnState = { turnId: string; startedAt: number | null; result: { score: number; combo: number } | null };
  const [turnState, setTurnState] = useState<TurnState>(() => {
    const saved = loadSavedTurn(deviceId, turnId);
    return { turnId, startedAt: saved?.startedAt ?? null, result: saved?.result ?? null };
  });
  useEffect(() => {
    if (turnState.turnId === turnId) return;
    const saved = loadSavedTurn(deviceId, turnId);
    setTurnState({ turnId, startedAt: saved?.startedAt ?? null, result: saved?.result ?? null });
  }, [turnId, deviceId, turnState.turnId]);
  const current = turnState.turnId === turnId ? turnState : { turnId, startedAt: null, result: null };
  const startedAt = current.startedAt;
  const reported = current.result !== null;
  const lastResult = current.result;

  // The one and only place a turn clock starts: this phone's turn, not yet started, and sideways.
  useEffect(() => {
    if (!isMyTurn || reported || startedAt !== null || !isLandscape || turnState.turnId !== turnId) return;
    const now = Date.now();
    setTurnState({ turnId, startedAt: now, result: null });
    saveTurn(deviceId, turnId, { startedAt: now });
  }, [isMyTurn, reported, startedAt, isLandscape, deviceId, turnId, turnState.turnId]);

  const showRotatePrompt = isMyTurn && !reported && startedAt === null;
  const gameplayActive = isMyTurn && !reported && startedAt !== null;

  const turnTimeLeftRef = useRef(state.turnSeconds);

  const handleTurnEnd = () => {
    if (reported || !isMyTurn) return;
    const result = { score: game.turnScore, combo: game.bestCombo };
    setTurnState({ turnId, startedAt, result });
    if (startedAt !== null) saveTurn(deviceId, turnId, { startedAt, result });
    onTurnReport({
      teamId,
      deviceId,
      finalScore: game.turnScore,
      bestCombo: game.bestCombo,
      endRoundIdx: game.roundIdxRef.current,
      playedRounds: game.playedRounds,
    });
  };

  const { timeLeft } = useTurnClock(state.turnSeconds, gameplayActive ? startedAt : null, handleTurnEnd);
  useEffect(() => { turnTimeLeftRef.current = timeLeft; }, [timeLeft]);

  // Keeps the shared screen's countdown on the same number as this phone's.
  const onTurnClockRef = useRef(onTurnClock);
  useEffect(() => { onTurnClockRef.current = onTurnClock; }, [onTurnClock]);
  useEffect(() => {
    if (!gameplayActive || startedAt === null) return;
    const send = () => onTurnClockRef.current?.({ teamId, deviceId, turnId, elapsedMs: Date.now() - startedAt });
    send();
    const id = setInterval(send, CLOCK_SYNC_MS);
    return () => clearInterval(id);
  }, [gameplayActive, startedAt, teamId, deviceId, turnId]);

  const game = useMoleGame({
    pool: state.pool,
    difficulty: state.difficulty,
    startRoundIdx: state.startRoundIdx,
    active: gameplayActive,
    resetKey: turnId,
    turnTimeLeftRef,
  });

  const wrapStyle: React.CSSProperties = {
    minHeight: "100vh", padding: "20px 18px", fontFamily: "'Segoe UI',system-ui,sans-serif", color: "white",
    background: "radial-gradient(ellipse at 50% -10%,#65A30D 0%,#365314 45%,#0F1A05 100%)",
  };

  if (state.phase === "review" || state.phase === "final") {
    return (
      <div style={wrapStyle}>
        <div style={{ textAlign: "center", marginBottom: "16px" }}>
          <div style={{ fontSize: "32px" }}>📋</div>
          <div style={{ fontWeight: "900", fontSize: "18px", color: "#BEF264" }}>Review the Questions</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          {state.playedRounds.map((r, i) => (
            <div key={i} style={{ background: "rgba(255,255,255,0.08)", border: "1.5px solid #BEF26455", borderRadius: "10px", padding: "10px 12px" }}>
              <div style={{ fontSize: "13px", fontWeight: "700", marginBottom: "6px" }}>{r.prompt}</div>
              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                {r.choices.map((c, ci) => (
                  <span key={ci} style={{
                    padding: "3px 10px", borderRadius: "999px", fontSize: "12px", fontWeight: "800",
                    background: ci === r.correctIdx ? "rgba(190,242,100,0.18)" : "rgba(255,255,255,0.05)",
                    border: `1.5px solid ${ci === r.correctIdx ? "#BEF264" : "rgba(255,255,255,0.18)"}`,
                    color: ci === r.correctIdx ? "#BEF264" : "#9CA3AF",
                  }}>
                    {ci === r.correctIdx ? "✅ " : ""}{c}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Checked before the generic "not my turn" view below — the instant this phone's local timer
  // expires it reports and locally flips `reported`, but the screen's own next broadcast (turn-end,
  // activeTeamId already cleared back to null) arrives almost immediately after and would otherwise
  // make `isMyTurn` false before this team ever saw their own "nice work" card. `reported` only
  // clears once a genuinely new turn (fresh startRoundIdx/activeTeamId) is broadcast, so this stays
  // up exactly until that happens, not just for one tick.
  if (reported) {
    return (
      <div style={{ ...wrapStyle, textAlign: "center", display: "flex", flexDirection: "column", justifyContent: "center" }}>
        <div style={{ fontSize: "40px", marginBottom: "8px" }}>🔨</div>
        <div style={{ fontWeight: "900", fontSize: "20px", color: "#BEF264", marginBottom: "6px" }}>Nice work!</div>
        <div style={{ fontWeight: "800", fontSize: "28px", marginBottom: "4px" }}>+{lastResult?.score ?? 0} pts</div>
        <div style={{ fontSize: "13px", color: "#D9F99D" }}>Best combo: 🔥 x{lastResult?.combo ?? 0}</div>
      </div>
    );
  }

  if (showRotatePrompt) {
    return (
      <div style={{ ...wrapStyle, textAlign: "center", display: "flex", flexDirection: "column", justifyContent: "center" }}>
        <style>{`@keyframes wwRotatePhone{0%,15%{transform:rotate(0deg)}45%,65%{transform:rotate(-90deg)}85%,100%{transform:rotate(-90deg)}}`}</style>
        <div style={{ fontSize: "56px", marginBottom: "18px", display: "inline-block", animation: "wwRotatePhone 2.2s ease-in-out infinite" }}>📱</div>
        <div style={{ fontWeight: "900", fontSize: "20px", color: "#BEF264", marginBottom: "8px" }}>Turn your phone sideways!</div>
        <div style={{ fontSize: "14px", color: "#D9F99D", lineHeight: 1.6 }}>
          Your {state.turnSeconds} seconds start the moment your phone is sideways.
        </div>
      </div>
    );
  }

  if (!isMyTurn) {
    const activeTeam = state.roster.find(t => t.id === state.activeTeamId);
    // Your own team is up, just not your phone — a teammate's device was picked for this turn.
    const teammateIsPlaying = activeTeam?.id === teamId;
    return (
      <div style={{ ...wrapStyle, textAlign: "center" }}>
        <div style={{ fontSize: "22px", marginBottom: "4px" }}><TeamIcon team={team} size={22} /></div>
        <div style={{ fontWeight: "900", fontSize: "16px", marginBottom: "16px" }}>{team?.name}</div>
        <div style={{ fontSize: "36px", marginBottom: "8px" }}>🔨</div>
        <div style={{ fontWeight: "800", fontSize: "16px", color: "#BEF264", marginBottom: "18px" }}>
          {activeTeam
            ? (teammateIsPlaying ? "Your teammate is playing now!" : `${activeTeam.name} is playing now!`)
            : "Get ready — waiting for the warm-up to start…"}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: "6px", maxWidth: "300px", margin: "0 auto" }}>
          {state.roster.map(t => (
            <div key={t.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: t.id === state.activeTeamId ? "rgba(190,242,100,0.15)" : "rgba(255,255,255,0.06)", border: `1.5px solid ${t.id === state.activeTeamId ? "#BEF264" : "rgba(255,255,255,0.15)"}`, borderRadius: "10px", padding: "8px 12px" }}>
              <span style={{ fontSize: "13px", fontWeight: "700" }}><TeamIcon team={t} /> {t.name}</span>
              <span style={{ fontSize: "13px", fontWeight: "800", color: "#BEF264" }}>{state.scores[String(t.id)] ?? 0} pts</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div style={wrapStyle}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "10px" }}>
        <span style={{ fontWeight: "900", fontSize: "15px" }}><TeamIcon team={team} /> {team?.name}</span>
        <span style={{ fontSize: "13px", fontWeight: "800", color: "#BEF264" }}>⏱️ {timeLeft}s</span>
      </div>

      <div style={{ display: "flex", gap: "8px", justifyContent: "center", marginBottom: "10px" }}>
        <div style={{ background: "rgba(255,255,255,0.1)", border: "1.5px solid #BEF26466", borderRadius: "10px", padding: "5px 12px", fontSize: "12px", fontWeight: "800", color: "#BEF264" }}>🪙 {game.turnScore} pts</div>
        <div style={{ background: game.combo > 0 ? "linear-gradient(135deg,#CA8A04,#F59E0B)" : "rgba(255,255,255,0.1)", border: "1.5px solid #FCD34D66", borderRadius: "10px", padding: "5px 12px", fontSize: "12px", fontWeight: "800", color: game.combo > 0 ? "#1F1300" : "#FCD34D88" }}>🔥 x{game.combo}</div>
      </div>

      <div style={{ background: "rgba(255,255,255,0.08)", border: "2px solid #BEF26455", borderRadius: "12px", padding: "10px 14px", marginBottom: "12px", textAlign: "center" }}>
        <div style={{ fontSize: "10px", fontWeight: "800", color: "#BEF264", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "3px" }}>Whack the correct answer</div>
        <div style={{ fontWeight: "800", fontSize: "14px" }}>{game.prompt || "…"}</div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: "8px", maxWidth: "340px", margin: "0 auto" }}>
        {Array.from({ length: TOTAL_HOLES }).map((_, holeIdx) => {
          const mole = game.moles.find(m => m.holeIdx === holeIdx);
          const holeFx = game.fx && game.fx.holeIdx === holeIdx ? game.fx : null;
          return (
            <div key={holeIdx} style={{ position: "relative", height: "68px" }}>
              <div style={{ position: "absolute", left: "50%", bottom: "4px", transform: "translateX(-50%)", width: "54px", height: "20px", borderRadius: "50%", background: "radial-gradient(ellipse,#1A2E05,#0F1A05)", boxShadow: "inset 0 3px 6px rgba(0,0,0,0.6)" }} />
              {mole && (
                <button
                  key={mole.key}
                  onClick={() => game.hitMole(mole)}
                  style={{
                    position: "absolute", left: 0, right: 0, margin: "0 auto", bottom: "8px",
                    width: "76px", minHeight: "46px", border: "none", borderRadius: "12px", cursor: "pointer",
                    background: "linear-gradient(160deg,#A16207,#78350F)", color: "#FEF3C7",
                    fontWeight: "800", fontSize: mole.text.length > 14 ? "8.5px" : mole.text.length > 9 ? "9.5px" : "11px",
                    lineHeight: 1.1, padding: "6px 4px", boxShadow: "0 3px 8px rgba(0,0,0,0.5)",
                    overflowWrap: "break-word", wordBreak: "break-word", hyphens: "auto",
                    display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center",
                  }}
                >
                  <MascotSprite mascot={team?.mascot} fallback="🦫" size={13} /> {mole.text}
                </button>
              )}
              {holeFx?.kind === "hit" && (
                <div style={{ position: "absolute", left: "50%", bottom: "22px", transform: "translateX(-50%)", pointerEvents: "none", fontWeight: "900", fontSize: "13px", color: "#BEF264", textShadow: "0 2px 4px rgba(0,0,0,0.6)" }}>
                  +hit!
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
