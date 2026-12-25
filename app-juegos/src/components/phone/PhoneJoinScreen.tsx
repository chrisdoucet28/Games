import { useEffect, useRef, useState } from "react";
import { TeamIcon } from "../shared/TeamIcon";
import type { RealtimeChannel } from "@supabase/supabase-js";
import {
  openAuctionChannel, openSpyChannel, openWhackChannel, openHotSeatChannel, openOrderUpChannel, openRaceTrackChannel, openHillChannel, openBountyBoardChannel, openRelayChannel, openRocketChannel, closeChannel, getDeviceId,
  type AuctionStatePayload, type AuctionBetPayload, type AuctionCorrectionPayload, type SpyStatePayload, type SpyVoteActionPayload,
  type WhackStatePayload, type WhackTurnReportPayload, type WhackTurnClockPayload,
  type HotSeatStatePayload, type HotSeatActionPayload,
  type OrderUpStatePayload, type OrderUpActionPayload,
  type RaceTrackStatePayload, type RaceTrackActionPayload,
  type HillStatePayload, type HillActionPayload,
  type BountyBoardStatePayload, type BountyBoardActionPayload,
  type RelayStatePayload, type RelayActionPayload,
  type RocketFuelStatePayload, type RocketFuelActionPayload,
} from "../../lib/liveSession";
import { PhoneAuctionView } from "./PhoneAuctionView";
import { PhoneSpyView } from "./PhoneSpyView";
import { PhoneWordWhackView } from "./PhoneWordWhackView";
import { PhoneHotSeatView } from "./PhoneHotSeatView";
import { PhoneOrderUpView } from "./PhoneOrderUpView";
import { PhoneRaceTrackView } from "./PhoneRaceTrackView";
import { PhoneKingOfHillView } from "./PhoneKingOfHillView";
import { PhoneBountyBoardView } from "./PhoneBountyBoardView";
import { PhoneRelayView } from "./PhoneRelayView";
import { PhoneRocketFuelView } from "./PhoneRocketFuelView";
import { isSoloCpu } from "../../lib/soloOpponent";

export type Game = "auction" | "spy" | "whack" | "hotseat" | "orderup" | "racetrack" | "hill" | "bounty" | "relay" | "rocket";
type Props = { code: string; game: Game };

// No state broadcast for this long means the teacher's tab is gone (refreshed, closed the game,
// or this code was never valid) — same threshold used for "still waiting on the very first one"
// and "was working, then went quiet mid-game". Was 12s — too easy to trip from a normal brief
// screen-lock in a real classroom; see the auto-reload-on-visibility effect above and the
// reconnect button below, both added for the same real-class failure.
const STATE_TIMEOUT_MS = 20000;

const STORAGE_PREFIX = "classcade-phone-session:";

type ClaimedSession = { code: string; teamId: string | number };

// The bits that differ between games sharing this one join/claim/lobby shell — everything else
// (claim grid, connection-lost timeout, localStorage rejoin) is identical in shape for both, since
// every game's roster/connectedTeamIds payload fields are the same.
export const GAME_COPY: Record<Game, {
  joinEmoji: string;
  arenaBg: string;
  startingBody: string;
  endedEmoji: string;
  endedTitle: string;
  endedBody: string;
}> = {
  auction: {
    joinEmoji: "🔨",
    arenaBg: "radial-gradient(ellipse at 50% -10%,#6D28D9 0%,#2E1065 45%,#0F0524 100%)",
    startingBody: "Get ready — waiting for your teacher to start the auction…",
    endedEmoji: "🏆",
    endedTitle: "The auction has ended!",
    endedBody: "Thanks for playing — check the big screen for final results.",
  },
  spy: {
    joinEmoji: "🛸",
    arenaBg: "radial-gradient(ellipse at 50% -15%,#1E293B 0%,#0F172A 55%,#020617 100%)",
    startingBody: "Get ready — waiting for your teacher to start the mission…",
    endedEmoji: "🏆",
    endedTitle: "The mission has ended!",
    endedBody: "Thanks for playing — check the big screen for final results.",
  },
  whack: {
    joinEmoji: "🔨",
    arenaBg: "radial-gradient(ellipse at 50% -10%,#65A30D 0%,#365314 45%,#0F1A05 100%)",
    startingBody: "Get ready — waiting for your teacher to start the warm-up…",
    endedEmoji: "🏆",
    endedTitle: "The warm-up has ended!",
    endedBody: "Thanks for playing — check the big screen for final results.",
  },
  hotseat: {
    joinEmoji: "🔥",
    arenaBg: "radial-gradient(ellipse at 50% 105%,#9A3412 0%,#431407 45%,#0A0300 100%)",
    startingBody: "Get ready — waiting for your teacher to start the game…",
    endedEmoji: "🏆",
    endedTitle: "The game has ended!",
    endedBody: "Thanks for playing — check the big screen for final results.",
  },
  orderup: {
    joinEmoji: "🍽️",
    // Dark, unlike PhoneOrderUpView's own light in-game background — this shell's arenaStyle
    // hardcodes white text (see below), so every game's join/lobby/ended screen here needs a dark
    // arenaBg regardless of that game's actual in-game palette.
    arenaBg: "radial-gradient(ellipse at 50% -10%,#9D174D 0%,#4A044E 55%,#1A0313 100%)",
    startingBody: "Get ready — waiting for your teacher to open the diner…",
    endedEmoji: "🔔",
    endedTitle: "Kitchen's closed!",
    endedBody: "Thanks for playing — check the big screen for final results.",
  },
  racetrack: {
    joinEmoji: "🔔",
    arenaBg: "radial-gradient(ellipse at 40% 40%,#0E2040 0%,#060E1C 100%)",
    startingBody: "Get ready — waiting for your teacher to start the race…",
    endedEmoji: "🏁",
    endedTitle: "The race is over!",
    endedBody: "Thanks for playing — check the big screen for final results.",
  },
  hill: {
    joinEmoji: "👑",
    arenaBg: "radial-gradient(ellipse at 50% -10%,#DB2777 0%,#831843 45%,#1F0A1F 100%)",
    startingBody: "Get ready — waiting for your teacher to start the game…",
    endedEmoji: "👑",
    endedTitle: "The game is over!",
    endedBody: "Thanks for playing — check the big screen for final results.",
  },
  bounty: {
    joinEmoji: "🤠",
    arenaBg: "radial-gradient(ellipse at 50% -10%,#B45309 0%,#78350F 55%,#1C0A00 100%)",
    startingBody: "Get ready — waiting for your teacher to open the board…",
    endedEmoji: "⭐",
    endedTitle: "The board is cleared!",
    endedBody: "Thanks for playing — check the big screen for final results.",
  },
  relay: {
    joinEmoji: "📱",
    arenaBg: "radial-gradient(ellipse at 50% -10%,#0D9488 0%,#134E4A 55%,#042F2E 100%)",
    startingBody: "Get ready — waiting for your teacher to start the relay…",
    endedEmoji: "🏁",
    endedTitle: "That's a wrap!",
    endedBody: "Thanks for playing — check the big screen for final results.",
  },
  rocket: {
    joinEmoji: "🚀",
    arenaBg: "radial-gradient(ellipse at 50% -10%,#4338CA 0%,#1E1B4B 55%,#030014 100%)",
    startingBody: "Get ready — waiting for your teacher to ignite engines…",
    endedEmoji: "🚀",
    endedTitle: "Thanks for playing!",
    endedBody: "Check the big screen for the launch!",
  },
};

function loadClaimedTeamId(code: string): string | number | null {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + code);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ClaimedSession;
    return parsed.code === code && parsed.teamId !== undefined ? parsed.teamId : null;
  } catch {
    return null;
  }
}

function saveClaimedTeamId(code: string, teamId: string | number) {
  try {
    localStorage.setItem(STORAGE_PREFIX + code, JSON.stringify({ code, teamId } satisfies ClaimedSession));
  } catch {
    // Best-effort — a phone in private/incognito mode just won't auto-rejoin on refresh, no worse
    // off than not having this at all.
  }
}

const GAME_TITLES: Record<Game, string> = {
  auction: "Sentence Auction",
  spy: "Spy Among Us",
  whack: "Word Whack",
  hotseat: "Hot Seat",
  orderup: "Order Up",
  racetrack: "Race Track",
  hill: "King of the Hill",
  bounty: "Bounty Board",
  relay: "Word Relay",
  rocket: "Rocket Fuel",
};

export function PhoneJoinScreen({ code, game }: Props) {
  const copy = GAME_COPY[game];

  useEffect(() => {
    document.title = `Join ${GAME_TITLES[game]} - ClassCade`;
  }, [game]);
  const arenaStyle: React.CSSProperties = {
    minHeight: "100vh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
    padding: "24px 20px", textAlign: "center", fontFamily: "'Segoe UI',system-ui,sans-serif",
    background: copy.arenaBg, color: "white",
  };

  const channelRef = useRef<RealtimeChannel | null>(null);
  // A ref, not just the claimedTeamId state — the channel's subscribe callback fires again on
  // every reconnect and needs the *current* claim at that moment, not whatever it closed over
  // when the effect first ran.
  const claimedTeamIdRef = useRef<string | number | null>(loadClaimedTeamId(code));
  const [claimedTeamId, setClaimedTeamId] = useState<string | number | null>(claimedTeamIdRef.current);
  const [state, setState] = useState<AuctionStatePayload | SpyStatePayload | WhackStatePayload | HotSeatStatePayload | OrderUpStatePayload | RaceTrackStatePayload | HillStatePayload | BountyBoardStatePayload | RelayStatePayload | RocketFuelStatePayload | null>(null);
  const [lastStateAt, setLastStateAt] = useState<number | null>(null);
  // Once true, stays true regardless of what happens to the connection afterward — a phone that
  // learns the game is over shouldn't ever fall back to "lost connection" messaging just because
  // the teacher's tab (and its channel) closes for good a moment later.
  const [gameEnded, setGameEnded] = useState(false);
  const mountTimeRef = useRef(Date.now());
  const [nowTick, setNowTick] = useState(Date.now());

  // Mirrors lastStateAt for the visibility handler below — see ClassJoinScreen.tsx's own copy of
  // this ref for why a ref, not the state value, is what that stable listener needs to read.
  const lastStateAtRef = useRef<number | null>(null);

  useEffect(() => {
    const channel = game === "spy" ? openSpyChannel(code)
      : game === "whack" ? openWhackChannel(code)
      : game === "hotseat" ? openHotSeatChannel(code)
      : game === "orderup" ? openOrderUpChannel(code)
      : game === "racetrack" ? openRaceTrackChannel(code)
      : game === "hill" ? openHillChannel(code)
      : game === "bounty" ? openBountyBoardChannel(code)
      : game === "relay" ? openRelayChannel(code)
      : game === "rocket" ? openRocketChannel(code)
      : openAuctionChannel(code);
    channelRef.current = channel;

    channel.on("broadcast", { event: "state" }, ({ payload }) => {
      const statePayload = payload as AuctionStatePayload | SpyStatePayload | WhackStatePayload | HotSeatStatePayload | OrderUpStatePayload | RaceTrackStatePayload | HillStatePayload | BountyBoardStatePayload | RelayStatePayload | RocketFuelStatePayload;
      setState(statePayload);
      lastStateAtRef.current = Date.now();
      setLastStateAt(lastStateAtRef.current);
      // Covers a phone that only joins/reconnects after the game already ended — it'll never see
      // the one-shot "ended" broadcast below, but every state broadcast from that point on
      // reports phase: "final" too.
      if (statePayload.phase === "final") setGameEnded(true);
    });

    channel.on("broadcast", { event: "ended" }, () => {
      setGameEnded(true);
    });

    channel.subscribe(status => {
      // Re-announces this phone's claim on every (re)connect, not just the first — covers a wifi
      // drop reconnecting cleanly without the student needing to re-tap their team.
      if (status === "SUBSCRIBED" && claimedTeamIdRef.current !== null) {
        channel.track({ teamId: claimedTeamIdRef.current, deviceId: getDeviceId() });
      }
    });

    return () => {
      closeChannel(channel);
      channelRef.current = null;
    };
  }, [code, game]);

  useEffect(() => {
    const interval = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  // See ClassJoinScreen.tsx's own copy of this effect for the full story — a backgrounded/locked
  // phone's connection doesn't reliably spring back on its own, and the old dead-end "go to the
  // homepage" link in the connectionLost screen below was what actually sent students away and
  // lost their place in a real class, not anything about sharing a device. A reload re-fetches
  // this exact join URL in this exact tab, so the claimed team and this phone's device id both
  // come right back automatically.
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState !== "visible") return;
      const staleSince = lastStateAtRef.current ?? mountTimeRef.current;
      if (Date.now() - staleSince > STATE_TIMEOUT_MS) window.location.reload();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, []);

  const connectionLost = lastStateAt === null
    ? nowTick - mountTimeRef.current > STATE_TIMEOUT_MS
    : nowTick - lastStateAt > STATE_TIMEOUT_MS;

  const handleClaim = (teamId: string | number) => {
    claimedTeamIdRef.current = teamId;
    setClaimedTeamId(teamId);
    saveClaimedTeamId(code, teamId);
    channelRef.current?.track({ teamId, deviceId: getDeviceId() });
  };

  const sendBet = (payload: AuctionBetPayload) => {
    channelRef.current?.send({ type: "broadcast", event: "bet", payload });
  };

  const sendCorrection = (payload: AuctionCorrectionPayload) => {
    channelRef.current?.send({ type: "broadcast", event: "correction", payload });
  };

  const sendTurnReport = (payload: WhackTurnReportPayload) => {
    channelRef.current?.send({ type: "broadcast", event: "turnReport", payload });
  };

  const sendTurnClock = (payload: WhackTurnClockPayload) => {
    channelRef.current?.send({ type: "broadcast", event: "turnClock", payload });
  };

  const sendSpyVote = (payload: SpyVoteActionPayload) => {
    channelRef.current?.send({ type: "broadcast", event: "action", payload });
  };

  const sendHotSeatAction = (payload: HotSeatActionPayload) => {
    channelRef.current?.send({ type: "broadcast", event: "action", payload });
  };

  const sendOrderUpAction = (payload: OrderUpActionPayload) => {
    channelRef.current?.send({ type: "broadcast", event: "action", payload });
  };

  const sendRaceTrackAction = (payload: RaceTrackActionPayload) => {
    channelRef.current?.send({ type: "broadcast", event: "action", payload });
  };

  const sendHillAction = (payload: HillActionPayload) => {
    channelRef.current?.send({ type: "broadcast", event: "action", payload });
  };

  const sendBountyBoardAction = (payload: BountyBoardActionPayload) => {
    channelRef.current?.send({ type: "broadcast", event: "action", payload });
  };

  const sendRelayAction = (payload: RelayActionPayload) => {
    channelRef.current?.send({ type: "broadcast", event: "action", payload });
  };

  const sendRocketAction = (payload: RocketFuelActionPayload) => {
    channelRef.current?.send({ type: "broadcast", event: "action", payload });
  };

  if (gameEnded) {
    return (
      <div style={arenaStyle}>
        <div style={{ fontSize: "44px", marginBottom: "12px" }}>{copy.endedEmoji}</div>
        <div style={{ fontWeight: "900", fontSize: "18px", color: "#FCD34D", marginBottom: "8px" }}>{copy.endedTitle}</div>
        <div style={{ color: "#C4B5FD", fontSize: "14px", lineHeight: 1.6 }}>{copy.endedBody}</div>
      </div>
    );
  }

  if (connectionLost) {
    return (
      <div style={arenaStyle}>
        <div style={{ fontSize: "40px", marginBottom: "12px" }}>📡</div>
        <div style={{ fontWeight: "900", fontSize: "18px", marginBottom: "8px", color: "#FCD34D" }}>
          {lastStateAt === null ? "Couldn't find this game" : "Lost connection to your teacher's screen"}
        </div>
        <div style={{ color: "#C4B5FD", fontSize: "14px", lineHeight: 1.6 }}>
          Game code: <strong style={{ color: "white" }}>{code}</strong>
        </div>
        {/* See ClassJoinScreen.tsx's own copy of this button for the full reasoning — reloads this
            exact join URL in this exact tab, so the claimed team and device id both come right
            back. Used to be a dead-end link to the plain classcade.com homepage instead. */}
        <button
          onClick={() => window.location.reload()}
          style={{ display: "inline-flex", alignItems: "center", gap: "8px", marginTop: "20px", background: "#C4B5FD", color: "#2E1065", border: "none", borderRadius: "12px", padding: "12px 28px", fontSize: "15px", fontWeight: "900", cursor: "pointer" }}
        >
          🔄 Reconnect
        </button>
        <div style={{ color: "#C4B5FD99", fontSize: "12px", marginTop: "14px", lineHeight: 1.6 }}>
          Still nothing? Check the game code on your teacher's screen, then scan it again.
        </div>
      </div>
    );
  }

  if (!state) {
    return (
      <div style={arenaStyle}>
        <div style={{ fontSize: "40px", marginBottom: "12px" }}>{copy.joinEmoji}</div>
        <div style={{ fontWeight: "900", fontSize: "18px", color: "#FCD34D" }}>Joining game {code}…</div>
        <div style={{ color: "#C4B5FD", fontSize: "14px", marginTop: "8px" }}>Waiting for your teacher's screen</div>
      </div>
    );
  }

  if (claimedTeamId === null) {
    return (
      <div style={arenaStyle}>
        <div style={{ fontSize: "36px", marginBottom: "6px" }}>{copy.joinEmoji}</div>
        <div style={{ fontWeight: "900", fontSize: "18px", color: "#FCD34D", marginBottom: "18px" }}>Tap your team</div>
        <div style={{ display: "flex", flexDirection: "column", gap: "10px", width: "100%", maxWidth: "360px" }}>
          {/* A solo (1-team) game's roster carries a synthetic CPU team (King of Hill, Race Track,
              Bounty Board, Word Relay all do this) so it shows up in scoreboards/rankings — but it
              has no real student behind it, so it's never an option a phone can actually claim. */}
          {state.roster.filter(t => !isSoloCpu(t.id)).map(t => {
            // Word Relay, Hot Seat, and Rocket Fuel are the games where several phones share a
            // team on purpose (each is one person — Relay's asker rotation, Hot Seat's
            // guesser/describer split, Rocket Fuel's every-phone-gets-its-own-prompt), so a team
            // someone already joined stays open to claim there.
            const takenByOther = game !== "relay" && game !== "hotseat" && game !== "rocket" && state.connectedTeamIds.includes(t.id) && t.id !== claimedTeamIdRef.current;
            return (
              <button
                key={t.id}
                onClick={() => !takenByOther && handleClaim(t.id)}
                disabled={takenByOther}
                style={{
                  display: "flex", alignItems: "center", gap: "12px", padding: "16px 18px",
                  borderRadius: "16px", border: `2px solid ${t.color.bg}`,
                  background: takenByOther ? "rgba(255,255,255,0.04)" : `linear-gradient(160deg,${t.color.dark}55,#1E1033)`,
                  color: "white", fontWeight: "800", fontSize: "16px", cursor: takenByOther ? "not-allowed" : "pointer",
                  opacity: takenByOther ? 0.5 : 1,
                }}
              >
                <span style={{ fontSize: "24px" }}><TeamIcon team={t} size={24} /></span>
                <span style={{ flex: 1, textAlign: "left" }}>{t.name}</span>
                {takenByOther && <span style={{ fontSize: "12px", color: "#9CA3AF", fontWeight: "700" }}>Already joined</span>}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // Claimed, but the teacher hasn't started the game yet ("intro" for Auction, "lobby" for Spy
  // Among Us / Word Whack / Hot Seat — all mean "nothing to show yet") — nobody should see
  // anything private before the whole room starts at once.
  if (state.phase === "intro" || state.phase === "lobby") {
    const team = state.roster.find(t => t.id === claimedTeamId);
    return (
      <div style={arenaStyle}>
        <div style={{ fontSize: "36px", marginBottom: "6px" }}>{team ? <TeamIcon team={team} size={36} /> : copy.joinEmoji}</div>
        <div style={{ fontWeight: "900", fontSize: "18px", color: "#FCD34D", marginBottom: "8px" }}>You're in as {team?.name}!</div>
        <div style={{ color: "#C4B5FD", fontSize: "14px", lineHeight: 1.6 }}>{copy.startingBody}</div>
      </div>
    );
  }

  if (game === "spy") {
    return <PhoneSpyView state={state as SpyStatePayload} teamId={claimedTeamId} onAction={sendSpyVote} />;
  }
  if (game === "whack") {
    return <PhoneWordWhackView state={state as WhackStatePayload} teamId={claimedTeamId} deviceId={getDeviceId()} onTurnReport={sendTurnReport} onTurnClock={sendTurnClock} />;
  }
  if (game === "hotseat") {
    return <PhoneHotSeatView state={state as HotSeatStatePayload} teamId={claimedTeamId} deviceId={getDeviceId()} onAction={sendHotSeatAction} />;
  }
  if (game === "orderup") {
    return <PhoneOrderUpView state={state as OrderUpStatePayload} teamId={claimedTeamId} onAction={sendOrderUpAction} />;
  }
  if (game === "racetrack") {
    return <PhoneRaceTrackView state={state as RaceTrackStatePayload} teamId={claimedTeamId} onAction={sendRaceTrackAction} />;
  }
  if (game === "hill") {
    return <PhoneKingOfHillView state={state as HillStatePayload} teamId={claimedTeamId} onAction={sendHillAction} />;
  }
  if (game === "bounty") {
    return <PhoneBountyBoardView state={state as BountyBoardStatePayload} teamId={claimedTeamId} onAction={sendBountyBoardAction} />;
  }
  if (game === "relay") {
    return <PhoneRelayView state={state as RelayStatePayload} teamId={claimedTeamId} deviceId={getDeviceId()} onAction={sendRelayAction} />;
  }
  if (game === "rocket") {
    return <PhoneRocketFuelView state={state as RocketFuelStatePayload} teamId={claimedTeamId} deviceId={getDeviceId()} onAction={sendRocketAction} />;
  }
  return <PhoneAuctionView state={state as AuctionStatePayload} teamId={claimedTeamId} onBet={sendBet} onSubmitCorrection={sendCorrection} />;
}
