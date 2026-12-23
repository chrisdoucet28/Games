import { useState, useRef, useCallback, useEffect, useMemo } from "react";
import { TeamIcon } from "../shared/TeamIcon";
import { Icon } from "../shared/Icon";
import type { RealtimeChannel } from "@supabase/supabase-js";
import type { GameProps } from "../../types";
import { teamsGridCols, GAME_MODES, GAME_ICONS } from "../../data/constants";
import { denseRank } from "../../utils/ranking";
import { RankBadge } from "../shared/RankBadge";
import { HowToPlayBar } from "../shared/HowToPlayModal";
import { FlagPromptButton } from "../shared/FlagPromptButton";
import { PhoneJoinPanel } from "../shared/PhoneJoinPanel";
import { PhoneReconnectBadge } from "../shared/PhoneReconnectBadge";
import { playSound } from "../../lib/sounds";
import { setMusicGame, setMusicContext, stopMusic } from "../../lib/music";
import { makeSoloCpuTeam } from "../../lib/soloOpponent";
import { useTurnTimer } from "../../hooks/useTurnTimer";
import { TurnTimerBar } from "../shared/TurnTimerBar";
import {
  generateSessionCode, openBountyBoardChannel, closeChannel,
  type BountyBoardPhase, type BountyBoardStatePayload, type BountyBoardActionPayload,
  type Bounty, type BountyRoundEntry,
} from "../../lib/liveSession";

const GM = GAME_MODES.find(g => g.id === "bounty")!;

// Base payout for a correct answer on the first try — every escalation is a whole multiple of
// this (V, 2V, 3V, 4V…), never compounding off the previous value. Originally matched Order Up's
// single-item baseline (ORDER_SCORE_BY_ITEM_COUNT[1] = 10), but that undersold it: Order Up's "1
// item" is the floor of a scale built to reward COMBINING several grammar targets into one
// sentence, while Bounty Board (like Rocket Fuel/Zombie Siege) is always one flat, single-prompt
// round — the much closer sibling shape. Teacher feedback live in class: "feels thin" (same
// complaint Zombie Siege's own CORRECT_ANSWER_SCORE comment already describes) — bumped to match
// Rocket Fuel's POINTS_PER_CORRECT / Zombie Siege's CORRECT_ANSWER_SCORE instead.
const BOUNTY_VALUE = 20;
// Bounded by however many distinct "use vocabulary in a sentence" prompts the selected topics
// actually yield — a narrow topic selection shouldn't force 8 rounds out of a 3-item pool.
const MAX_ROUNDS = 8;

// Solo only — how long an open bounty sits unclaimed before the CPU jumps in and attempts a fix
// (see the steal-timer effect below). Flat, not difficulty-scaled — with only one other "team" in
// solo play, there's nothing else competing for this bounty, so varying the SPEED by difficulty
// modeled nothing real. It's generous compared to every other game's CPU delay constants on
// purpose: this window has to cover a player noticing the bounty and deciding to claim it, not a
// quick zone-pick or dice roll — Vault Heist's own CPU_ANSWER_MS_BY_DIFFICULTY is milliseconds for
// the same reason those games' CPU turns are near-instant, which this one deliberately isn't.
type Difficulty = "easy" | "medium" | "hard";
const CPU_STEAL_SECONDS = 15;

// Solo only — how often the CPU's own attempt to fix a stolen bounty is itself wrong, escalating
// the bounty's value and sending it back to the original team, same as a human's own failed fix
// (see resolveCpuFixFailure). Replaces varying the steal SPEED by difficulty (above) with the
// thing difficulty should actually mean here, same direction as CPU_WRONG_CHANCE_BY_DIFFICULTY
// below: how often the CPU messes up, not how fast it moves.
const CPU_FIX_FAIL_CHANCE_BY_DIFFICULTY: Record<Difficulty, number> = { easy: 0.5, medium: 0.25, hard: 0.08 };
// Short "processing" pause before a fix attempt's outcome lands, so it reads as the CPU doing
// something rather than an instant teleport — much shorter than CPU_ENTRY_DELAY_MS below since the
// steal-timer itself already provided the suspense; this is just enough to not feel instantaneous.
const CPU_FIX_WORKING_MS = { min: 1200, max: 2600 };
// How long the CPU's real-but-uninteractable "correct" sentence stays on screen before it clears
// itself — see cpuCorrectReveal's own comment and CpuCorrectRevealCard below, which both share
// this single constant so the ring's drain animation and the timeout that actually clears the
// state can never drift apart.
const CPU_CORRECT_REVEAL_MS = 5000;

// Solo only — the CPU now also submits its own round entry every round, same as a real second
// team would (previously it only ever reacted to the human's mistakes, which read as a watered-
// down version of the real game per direct teacher feedback). Higher = CPU gets it wrong more
// often, same "easy is more generous" direction as every other difficulty tunable in this file.
// Its wrong entries reuse real "correct grammar mistakes" content (question = the broken
// sentence, answer = the fix) rather than fabricating language — the exact content type
// Battleship already draws from, not a new authoring project.
const CPU_WRONG_CHANCE_BY_DIFFICULTY: Record<Difficulty, number> = { easy: 0.45, medium: 0.3, hard: 0.15 };
// Random spread before the CPU's own entry resolves each round — writes "at the same time" as the
// student per the game's own flavor text, not instantly, so it doesn't read as a scripted reveal.
// Teacher feedback from a real class: real students take 2-3 minutes to actually write a sentence,
// so the original 3-8s made the CPU look done before anyone had even picked up a pen. Not scaled
// all the way to match real writing time (that would drag every round out for the whole class just
// waiting on the CPU) — 30-50s is enough to feel like real thinking time without becoming the
// bottleneck.
const CPU_ENTRY_DELAY_MS = { min: 30000, max: 50000 };

type Phase = "intro" | "playing" | "final";
type Banner = { text: React.ReactNode; kind: "success" | "wrong"; key: number };

// Shown once, between a round completing and the teacher actually advancing to the next one (see
// roundRecap state + handleRoundDone below) — direct teacher feedback that this is "more than just
// a game, a learning moment too": a quick before/after of every sentence the class just wrote,
// so a mistake someone made still gets looked at as a class even after the live back-and-forth that
// fixed it has scrolled past. `finalText` is always something that actually got a live "Correct"
// click — never fabricated — same principle as everywhere else the CPU's own text shows up in this
// file.
type RoundRecapEntry = {
  teamId: string | number;
  finalText: string;
  // Present only if this team's sentence was ever marked Wrong this round — absent means they got
  // it right on the very first try, so there's nothing to contrast finalText against.
  originalWrongText?: string;
  // True only when nobody ever landed an approved fix and the teacher used "reveal & clear" — then
  // finalText is the topic's own model answer, not something any team actually wrote. Keeps the
  // "finalText always got a real Correct click" invariant honest by saying so in the UI instead of
  // quietly breaking it.
  revealed?: boolean;
  // True when the CPU (solo) won this bounty. The CPU never types a real fix for a student's own
  // sentence (no answer key exists for freely-typed text), so there is no corrected version of
  // the student's sentence to show — finalText is then the round's own model answer instead,
  // labeled as such, never the student's unchanged wrong sentence passed off as a "final version".
  cpuFixed?: boolean;
};

const STYLE_TAG = (
  <style>{`
    @keyframes bbPosterIn{0%{opacity:0;transform:translateY(14px) scale(0.94)}100%{opacity:1;transform:translateY(0) scale(1)}}
    @keyframes bbBannerIn{0%{opacity:0;transform:translate(-50%,-16px) scale(0.9)}15%{opacity:1;transform:translate(-50%,0) scale(1.03)}25%{transform:translate(-50%,0) scale(1)}85%{opacity:1;transform:translate(-50%,0) scale(1)}100%{opacity:0;transform:translate(-50%,-10px) scale(0.96)}}
    @keyframes bbUrgentPulse{0%,100%{opacity:1}50%{opacity:0.6}}
    @keyframes bbCpuThinkPulse{0%,100%{opacity:0.5;transform:scale(0.9)}50%{opacity:1;transform:scale(1.15)}}
    @keyframes bbRevealDrain{from{stroke-dashoffset:0}to{stroke-dashoffset:56.5}}
    .bb-btn:hover:not(:disabled){filter:brightness(1.08)}
    .bb-btn:active:not(:disabled){transform:translate(3px,3px) !important;box-shadow:0 0 0 #1A1A2E !important}
  `}</style>
);

// A hand-painted wooden "Bounty Board" header — parchment posters pinned to a saloon board, not a
// kitchen or courtroom, so this game reads as its own place the moment it opens.
function BoardHeader() {
  return (
    <div style={{ maxWidth: "700px", margin: "0 auto 16px", borderRadius: "10px", overflow: "hidden", boxShadow: "0 6px 18px rgba(120,53,15,0.25)" }}>
      <div style={{ height: "10px", background: "repeating-linear-gradient(90deg,#78350F 0 10px,#92400E 10px 20px)" }} />
      <div style={{ background: "linear-gradient(180deg,#F5E6C8,#EBD9AE)", padding: "8px 16px", textAlign: "center", border: "2px solid #78350F", borderTop: "none" }}>
        <span style={{ fontWeight: "900", fontSize: "14px", color: "#78350F", letterSpacing: "0.03em", display: "inline-flex", alignItems: "center", gap: "6px" }}><Icon name="sheriffStar" size={14} /> BOUNTY BOARD</span>
      </div>
    </div>
  );
}

function formatValue(v: number): string {
  return `💰 ${v} pts`;
}

// Hand-in-to-the-teacher mode only: teams write their sentence down (still a writing game), tell it
// to the teacher, and the teacher types what the team wrote so the WHOLE class can read it on the
// board, and only then rules right or wrong — the same order typing mode already gets for free
// (the phone's submission is on screen before Correct/Wrong appear). Posting an empty field is
// blocked so a wrong answer never becomes a bounty with nothing for the next team to correct.
function PostToBoardPrompt({ value, onChange, onPost, placeholder }: { value: string; onChange: (text: string) => void; onPost: () => void; placeholder: string }) {
  return (
    <div style={{ background: "white", border: "1px dashed #B45309", borderRadius: "8px", padding: "8px" }}>
      <textarea
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        rows={2}
        style={{ width: "100%", boxSizing: "border-box", border: "1px solid #FDE68A", borderRadius: "6px", padding: "6px 8px", fontSize: "12px", fontFamily: "inherit", resize: "vertical" }}
      />
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "6px" }}>
        <button onClick={onPost} disabled={!value.trim()} className="bb-btn" style={{ background: value.trim() ? "#B45309" : "#D1D5DB", color: "white", border: "2px solid #1A1A2E", borderRadius: "8px", padding: "5px 12px", fontSize: "11px", fontWeight: "800", cursor: value.trim() ? "pointer" : "not-allowed" }}>Post to board</button>
      </div>
    </div>
  );
}

// The card for a team's ORIGINAL round submission — every team gets exactly one of these each
// round (unlike a Bounty card, there's no claiming step here, it's always that team's own attempt).
// Disappears once resolved OR once it's spawned an open bounty (from that point on, the Bounty
// section is the live thing to look at for this team's entry).
// Phone mode is always typing now — there used to be a "spoken" alternative where the team wrote/
// said their sentence and the TEACHER transcribed it here via PostToBoardPrompt, even with phones
// connected. Removed as a pointless extra choice: it only ever existed because screen mode (no
// phones at all) has no other way to get a sentence onto the board, so PostToBoardPrompt is now
// just what plain screen mode always does, rather than a toggle a teacher could pick by mistake
// while on phones.
function RoundEntryCard({ entry, team, isPhoneMode, onPost, onCorrect, onWrong }: {
  entry: BountyRoundEntry;
  team: GameProps["teams"][number] | undefined;
  isPhoneMode: boolean;
  onPost: (text: string) => void;
  onCorrect: () => void;
  onWrong: (text: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const ready = entry.text.trim() !== "";

  return (
    <div style={{
      position: "relative", width: "230px", background: "linear-gradient(160deg,#FFFBEB,#FEF3C7)", border: "2px solid #D97706",
      borderRadius: "12px", padding: "12px", textAlign: "center", animation: "bbPosterIn 0.4s ease-out",
      boxShadow: "0 4px 14px rgba(180,83,9,0.18)",
    }}>
      <div style={{ position: "absolute", top: "6px", right: "6px" }}>
        <FlagPromptButton gameId="bounty" questionData={{ teamId: entry.teamId, text: entry.text }} />
      </div>
      <div style={{ fontSize: "12px", fontWeight: "800", color: team?.color.dark ?? "#78350F", marginBottom: "8px" }}>
        <TeamIcon team={team} /> {team?.name ?? "Team"}
      </div>

      {!ready ? (
        isPhoneMode
          ? <div style={{ fontSize: "11px", fontWeight: "700", color: "#92400E", padding: "8px 0", display: "inline-flex", alignItems: "center", gap: "4px" }}><Icon name="pencil" size={11} /> Typing on their phone…</div>
          : <PostToBoardPrompt value={draft} onChange={setDraft} onPost={() => onPost(draft.trim())} placeholder="Type what the team wrote, so the class can read it…" />
      ) : (
        <>
          <div style={{ background: "white", border: "1px solid #FDE68A", borderRadius: "8px", padding: "8px 10px", margin: "0 0 8px", fontSize: "16px", fontWeight: "800", color: "#78350F", lineHeight: 1.35 }}>
            “{entry.text}”
          </div>
          {!isPhoneMode && (
            <button onClick={() => { setDraft(entry.text); onPost(""); }} className="bb-btn" style={{ background: "none", border: "none", color: "#9CA3AF", fontSize: "11px", fontWeight: "700", cursor: "pointer", marginBottom: "6px", textDecoration: "underline" }}>Edit</button>
          )}
          <div style={{ display: "flex", gap: "6px", justifyContent: "center" }}>
            <button onClick={onCorrect} className="bb-btn" style={{ display: "inline-flex", alignItems: "center", gap: "5px", background: "#22C55E", color: "white", border: "2px solid #1A1A2E", borderRadius: "10px", padding: "8px 12px", fontSize: "13px", fontWeight: "700", cursor: "pointer", boxShadow: "3px 3px 0 #1A1A2E" }}><Icon name="check" size={13} /> Correct</button>
            <button
              onClick={() => onWrong(entry.text)}
              className="bb-btn"
              style={{ display: "inline-flex", alignItems: "center", gap: "5px", background: "#EF4444", color: "white", border: "2px solid #1A1A2E", borderRadius: "10px", padding: "8px 12px", fontSize: "13px", fontWeight: "700", cursor: "pointer", boxShadow: "3px 3px 0 #1A1A2E" }}
            ><Icon name="close" size={12} /> Wrong</button>
          </div>
        </>
      )}
    </div>
  );
}

// Solo only — the CPU's own round entry, alongside the human's RoundEntryCard. Purely a "writing"
// poster with no interaction: resolution happens automatically (see the effect in the main
// component, right after resolveRoundWrong) via a hidden dice roll, never a teacher click, since
// there's no real CPU sentence for anyone to judge — just a wait, then this card disappears the
// same way a resolved human entry does (correct) or turns into a real bounty (wrong).
function CpuRoundEntryCard({ team }: { team: GameProps["teams"][number] | undefined }) {
  return (
    <div style={{
      position: "relative", width: "230px", background: "linear-gradient(160deg,#FFFBEB,#FEF3C7)", border: "2px solid #D97706",
      borderRadius: "12px", padding: "12px", textAlign: "center", animation: "bbPosterIn 0.4s ease-out",
      boxShadow: "0 4px 14px rgba(180,83,9,0.18)",
    }}>
      <div style={{ fontSize: "12px", fontWeight: "800", color: team?.color.dark ?? "#78350F", marginBottom: "8px" }}>
        <TeamIcon team={team} /> {team?.name ?? "CPU"}
      </div>
      <div style={{ fontSize: "11px", fontWeight: "700", color: "#92400E", padding: "8px 0", display: "inline-flex", alignItems: "center", gap: "4px" }}>
        <Icon name="robot" size={11} /> Writing…
      </div>
    </div>
  );
}

// Solo only — takes CpuRoundEntryCard's place once the CPU's entry resolves correct, for exactly
// CPU_CORRECT_REVEAL_MS: a real sentence (never fabricated — see cpuCorrectReveal's own comment),
// with a small ring that drains over that same window so it's obvious the card will disappear on
// its own. No buttons, no claim/fix controls — purely informational, matching the "the viewer can
// see everything the CPU does, but never touches any of it" principle this whole thing is for.
function CpuCorrectRevealCard({ team, text }: { team: GameProps["teams"][number] | undefined; text: string }) {
  return (
    <div style={{
      position: "relative", width: "230px", background: "linear-gradient(160deg,#F0FDF4,#DCFCE7)", border: "2px solid #22C55E",
      borderRadius: "12px", padding: "12px", textAlign: "center", animation: "bbPosterIn 0.4s ease-out",
      boxShadow: "0 4px 14px rgba(34,197,94,0.18)",
    }}>
      <div style={{ position: "absolute", top: "8px", right: "8px" }}>
        <svg width="22" height="22" style={{ transform: "rotate(-90deg)" }}>
          <circle cx="11" cy="11" r="9" fill="none" stroke="#BBF7D0" strokeWidth="3" />
          <circle cx="11" cy="11" r="9" fill="none" stroke="#16A34A" strokeWidth="3" strokeLinecap="round"
            strokeDasharray="56.5" style={{ animation: `bbRevealDrain ${CPU_CORRECT_REVEAL_MS / 1000}s linear forwards` }} />
        </svg>
      </div>
      <div style={{ fontSize: "12px", fontWeight: "800", color: team?.color.dark ?? "#166534", marginBottom: "8px" }}>
        <TeamIcon team={team} /> {team?.name ?? "CPU"}
      </div>
      <div style={{ background: "white", border: "1px solid #BBF7D0", borderRadius: "8px", padding: "8px 10px", fontSize: "14px", fontWeight: "800", color: "#166534", lineHeight: 1.35 }}>
        “{text}”
      </div>
      <div style={{ fontSize: "10px", fontWeight: "800", color: "#16A34A", marginTop: "6px", display: "inline-flex", alignItems: "center", gap: "4px" }}>
        <Icon name="check" size={10} /> Correct!
      </div>
    </div>
  );
}

// A wanted poster for an open (or being-fixed) bounty. `claimableTeams` already has the exclusion
// rule (and the solo-play fallback) baked in by the caller — this component just renders whatever
// list it's handed.
// Word-level diff for the recap's teacher edit: marks each word of `fixed` that isn't part of the
// longest run of words it shares, in order, with `original` — i.e. what the teacher changed.
function markChangedWords(original: string, fixed: string): { word: string; changed: boolean }[] {
  const a = original.split(/\s+/).filter(Boolean);
  const b = fixed.split(/\s+/).filter(Boolean);
  const dp: number[][] = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: { word: string; changed: boolean }[] = [];
  let i = 0, j = 0;
  while (j < b.length) {
    if (i < a.length && a[i] === b[j]) { out.push({ word: b[j], changed: false }); i++; j++; }
    else if (i < a.length && dp[i + 1][j] >= dp[i][j + 1]) i++;
    else { out.push({ word: b[j], changed: true }); j++; }
  }
  return out;
}

// Round recap only, screen only — the teacher's own corrected version of a sentence that went
// wrong, typed live in front of the class so they can talk through the differences (teacher
// request, 2026-12-17). Starts from the student's own first try so only the wrong words need
// changing, and highlights every word that changed. Never scored and never saved: it lives only
// as long as this recap card (the next round starts with a fresh recap).
function RecapTeacherEdit({ firstTry }: { firstTry: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [shown, setShown] = useState<string | null>(null);
  if (draft === null && shown === null) {
    return (
      <button onClick={() => setDraft(firstTry)} className="bb-btn" style={{ marginTop: "8px", display: "inline-flex", alignItems: "center", gap: "5px", background: "#FFFFFF", color: "#92400E", border: "2px solid #D97706", borderRadius: "10px", padding: "6px 10px", fontSize: "12px", fontWeight: "800", cursor: "pointer" }}>
        <Icon name="pencil" size={12} /> Write the correct version
      </button>
    );
  }
  if (draft !== null) {
    return (
      <div style={{ marginTop: "8px" }}>
        <div style={{ fontSize: "10px", fontWeight: "800", color: "#1E3A8A", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "2px" }}>Teacher's version</div>
        <textarea
          value={draft}
          autoFocus
          onChange={e => setDraft(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && draft.trim()) { e.preventDefault(); setShown(draft.trim()); setDraft(null); } }}
          rows={3}
          style={{ width: "100%", boxSizing: "border-box", border: "2px solid #3B82F6", borderRadius: "8px", padding: "6px 8px", fontSize: "13px", fontWeight: "700", fontFamily: "inherit", color: "#1E3A8A", resize: "vertical" }}
        />
        <div style={{ display: "flex", gap: "6px", marginTop: "4px" }}>
          <button onClick={() => { if (draft.trim()) { setShown(draft.trim()); setDraft(null); } }} disabled={!draft.trim()} className="bb-btn" style={{ background: "#3B82F6", color: "white", border: "2px solid #1A1A2E", borderRadius: "8px", padding: "5px 10px", fontSize: "12px", fontWeight: "800", cursor: draft.trim() ? "pointer" : "default", opacity: draft.trim() ? 1 : 0.5 }}>Show it</button>
          <button onClick={() => setDraft(null)} className="bb-btn" style={{ background: "none", border: "none", color: "#6B7280", fontSize: "12px", fontWeight: "700", cursor: "pointer", textDecoration: "underline" }}>Cancel</button>
        </div>
      </div>
    );
  }
  return (
    <div style={{ marginTop: "8px" }}>
      <div style={{ fontSize: "10px", fontWeight: "800", color: "#1E3A8A", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "2px", display: "flex", alignItems: "center", gap: "4px" }}>
        <Icon name="pencil" size={10} /> Teacher's version
      </div>
      <div style={{ background: "#EFF6FF", border: "1px solid #BFDBFE", borderRadius: "8px", padding: "6px 8px", fontSize: "13px", fontWeight: "800", color: "#1E3A8A", lineHeight: 1.5 }}>
        "{markChangedWords(firstTry, shown!).map((w, k) => (
          <span key={k}>{k > 0 ? " " : ""}{w.changed ? <mark style={{ background: "#FDE68A", color: "#1E3A8A", borderRadius: "3px", padding: "0 2px" }}>{w.word}</mark> : w.word}</span>
        ))}"
      </div>
      <button onClick={() => { setDraft(shown); setShown(null); }} className="bb-btn" style={{ background: "none", border: "none", color: "#6B7280", fontSize: "11px", fontWeight: "700", cursor: "pointer", textDecoration: "underline", marginTop: "2px" }}>Edit</button>
    </div>
  );
}

function BountyCard({ bounty, team, claimableTeams, isPhoneMode, onClaim, onPostFix, onCorrect, onWrong, onReveal, cpuSteal, isCpuFixing, humanExcluded }: {
  bounty: Bounty;
  team: GameProps["teams"][number] | undefined; // the claiming team, once claimed
  claimableTeams: GameProps["teams"];
  isPhoneMode: boolean;
  onClaim: (teamId: string | number) => void;
  onPostFix: (text: string) => void;
  onCorrect: () => void;
  onWrong: (text: string) => void;
  // Teacher-only escape hatch — see revealAndClearBounty's own comment. Only passed once at least
  // one fix attempt has already failed (missCount >= 2), so it never short-circuits the very first
  // try at a fresh bounty.
  onReveal?: () => void;
  // Solo only — the CPU's own countdown to steal THIS bounty, shown so the threat is visible
  // rather than a silent trap. Absent once claimed (the race is over either way by then).
  cpuSteal?: { timeLeft: number; totalSeconds: number };
  // Solo only — true once the CPU has claimed this bounty and is mid-attempt (see
  // cpuBeginFixAttempt). There's no real fix text to show here (unlike the CPU's own round entry,
  // the human's original mistake has no answer key for the CPU to draw a real fix from), so this
  // is a working indicator only, not a text-reveal — same "never fabricate" boundary as everywhere
  // else the CPU appears, just with nothing honest to show instead of a fabricated fix.
  isCpuFixing?: boolean;
  // Solo only — true when claimableTeams is empty specifically because the human just failed their
  // own fix attempt (as opposed to no team existing yet at all) — the one case worth a sentence of
  // explanation, since a claim button silently disappearing otherwise reads as a bug, not a rule.
  humanExcluded?: boolean;
}) {
  const [draft, setDraft] = useState("");
  const claimed = bounty.claimedBy !== undefined;
  const ready = claimed && (bounty.fixText ?? "").trim() !== "";

  return (
    <div style={{
      position: "relative", width: "240px", background: "linear-gradient(160deg,#FEF2F2,#FEE2E2)", border: "3px double #7F1D1D",
      borderRadius: "10px", padding: "12px", textAlign: "center", animation: "bbPosterIn 0.4s ease-out",
      boxShadow: "0 4px 16px rgba(127,29,29,0.22)",
    }}>
      <div style={{ fontSize: "10px", fontWeight: "900", color: "#7F1D1D", letterSpacing: "0.08em", marginBottom: "4px" }}>WANTED — CORRECTED</div>
      <div style={{ background: "white", border: "1px dashed #FCA5A5", borderRadius: "8px", padding: "6px 8px", margin: "0 0 6px", fontSize: "12px", fontWeight: "700", color: "#7F1D1D" }}>
        “{bounty.wrongText}”
      </div>
      <div style={{ fontWeight: "900", fontSize: "15px", color: "#B91C1C", marginBottom: "8px", animation: bounty.missCount >= 2 ? "bbUrgentPulse 1s ease-in-out infinite" : "none" }}>{formatValue(bounty.value)}</div>

      {!claimed ? (
        isPhoneMode ? (
          <div style={{ fontSize: "11px", fontWeight: "700", color: "#991B1B", padding: "6px 0" }}>Waiting for a team to claim on their phone…</div>
        ) : (
          <>
            {claimableTeams.length > 0 ? (
              <div style={{ display: "flex", gap: "4px", justifyContent: "center", flexWrap: "wrap" }}>
                {claimableTeams.map(t => (
                  <button key={t.id} onClick={() => onClaim(t.id)} className="bb-btn" style={{ background: t.color.bg, color: "white", border: "none", borderRadius: "8px", padding: "5px 9px", fontSize: "11px", fontWeight: "800", cursor: "pointer" }}><TeamIcon team={t} color="white" /> {t.name}</button>
                ))}
              </div>
            ) : !cpuSteal ? (
              <div style={{ fontSize: "11px", fontWeight: "700", color: "#991B1B", padding: "6px 0" }}>No eligible team yet</div>
            ) : null}
            {humanExcluded && (
              <div style={{ fontSize: "10.5px", fontWeight: "700", color: "#991B1B", padding: "4px 0 0" }}>You can't fix your own mistake twice in a row — the CPU goes first.</div>
            )}
            {cpuSteal && (
              <div style={{ marginTop: claimableTeams.length > 0 ? "8px" : 0 }}>
                <div style={{ fontSize: "10px", fontWeight: "800", color: "#991B1B", marginBottom: "4px" }}><Icon name="robot" size={10} /> CPU is closing in…</div>
                <TurnTimerBar timeLeft={cpuSteal.timeLeft} totalSeconds={cpuSteal.totalSeconds} />
              </div>
            )}
          </>
        )
      ) : (
        <>
          <div style={{ fontSize: "11px", fontWeight: "800", color: team?.color.dark ?? "#7F1D1D", marginBottom: "6px" }}><TeamIcon team={team} /> {team?.name} is fixing it</div>
          {isCpuFixing ? (
            <div style={{ fontSize: "11px", fontWeight: "700", color: "#991B1B", padding: "6px 0", display: "inline-flex", alignItems: "center", gap: "4px" }}>
              <Icon name="robot" size={11} style={{ animation: "bbCpuThinkPulse 1.1s ease-in-out infinite" }} /> Trying to fix it…
            </div>
          ) : !ready ? (
            isPhoneMode
              ? <div style={{ fontSize: "11px", fontWeight: "700", color: "#991B1B", padding: "4px 0", display: "inline-flex", alignItems: "center", gap: "4px" }}><Icon name="pencil" size={11} /> Typing a fix…</div>
              : <PostToBoardPrompt value={draft} onChange={setDraft} onPost={() => onPostFix(draft.trim())} placeholder="Type the fixed sentence they wrote, so the class can read it…" />
          ) : (
            <>
              <div style={{ background: "white", border: "1px solid #FCA5A5", borderRadius: "8px", padding: "8px 10px", margin: "0 0 8px", fontSize: "15px", fontWeight: "800", color: "#7F1D1D", lineHeight: 1.35 }}>
                “{bounty.fixText}”
              </div>
              {!isPhoneMode && (
                <button onClick={() => { setDraft(bounty.fixText ?? ""); onPostFix(""); }} className="bb-btn" style={{ background: "none", border: "none", color: "#9CA3AF", fontSize: "11px", fontWeight: "700", cursor: "pointer", marginBottom: "6px", textDecoration: "underline" }}>Edit</button>
              )}
              <div style={{ display: "flex", gap: "6px", justifyContent: "center" }}>
                <button onClick={onCorrect} className="bb-btn" style={{ display: "inline-flex", alignItems: "center", gap: "5px", background: "#22C55E", color: "white", border: "2px solid #1A1A2E", borderRadius: "10px", padding: "8px 12px", fontSize: "13px", fontWeight: "700", cursor: "pointer", boxShadow: "3px 3px 0 #1A1A2E" }}><Icon name="check" size={13} /> Correct</button>
                <button
                  onClick={() => onWrong(bounty.fixText ?? "")}
                  className="bb-btn"
                  style={{ display: "inline-flex", alignItems: "center", gap: "5px", background: "#EF4444", color: "white", border: "2px solid #1A1A2E", borderRadius: "10px", padding: "8px 12px", fontSize: "13px", fontWeight: "700", cursor: "pointer", boxShadow: "3px 3px 0 #1A1A2E" }}
                ><Icon name="close" size={12} /> Wrong</button>
              </div>
            </>
          )}
        </>
      )}
      {onReveal && (
        <button onClick={onReveal} className="bb-btn" style={{ background: "none", border: "none", color: "#991B1B99", fontSize: "10px", fontWeight: "700", cursor: "pointer", marginTop: "8px", textDecoration: "underline" }}>
          Nobody can fix it? Reveal the answer &amp; clear it
        </button>
      )}
    </div>
  );
}

// Resume restarts the CURRENT round fresh (new prompt drawn, no attempt to reconstruct in-flight
// bounties) — same philosophy as Order Up's own snapshot, which never tries to restore exact
// mid-flight tickets/timers either. Only round-level/score-level state survives.
type BountyBoardSnapshot = {
  roundNumber: number;
  gameScoreByTeam: Record<string | number, number>;
  // Solo only.
  cpuScore?: number;
  difficulty?: Difficulty;
};

function validateBountyBoardSnapshot(raw: unknown): BountyBoardSnapshot | undefined {
  const s = raw as Partial<BountyBoardSnapshot> | null | undefined;
  if (!s) return undefined;
  if (typeof s.roundNumber !== "number" || s.roundNumber < 0) return undefined;
  const difficulty = s.difficulty === "easy" || s.difficulty === "hard" ? s.difficulty : "medium";
  return { roundNumber: s.roundNumber, gameScoreByTeam: s.gameScoreByTeam ?? {}, cpuScore: s.cpuScore ?? 0, difficulty };
}

export function BountyBoardGame({ questions, teams: propTeams, onUpdateScore, onEnd, forceFinalRef, serializeStateRef, initialGameState, presetPhoneSession, onRequestPhoneSession }: GameProps) {
  const resumed = useRef(validateBountyBoardSnapshot(initialGameState)).current;
  const isSolo = propTeams.length === 1;
  // Constructed unconditionally so its identity never changes across renders regardless of
  // `isSolo` (a useRef initializer only runs once at mount) — same idiom as King of Hill's cpuRef.
  const cpuRef = useRef(isSolo ? makeSoloCpuTeam() : null);
  const [cpuScore, setCpuScore] = useState(() => resumed?.cpuScore ?? 0);
  const [difficulty, setDifficulty] = useState<Difficulty>(() => resumed?.difficulty ?? "medium");
  // Every render/ranking/scoring codepath below reads `teams`, not `propTeams` — this is the one
  // change that makes the CPU show up everywhere (team grid, scoreboard, final ranking, and the
  // claimableTeams exclusion logic, which already treats the CPU as a genuine second team with no
  // further changes needed).
  const teams = useMemo(
    () => (isSolo ? [propTeams[0], { ...cpuRef.current!, score: cpuScore }] : propTeams),
    [isSolo, propTeams, cpuScore]
  );
  // Routes a score change to the CPU's own local state instead of the real onUpdateScore prop —
  // callers must never pass the CPU's id to onUpdateScore directly (see soloOpponent.ts).
  const updateScore = (teamId: string | number, delta: number) => {
    if (isSolo && teamId === cpuRef.current?.id) setCpuScore(s => s + delta);
    else onUpdateScore(teamId, delta);
  };

  // Rocket Fuel's content-pool pattern, not Order Up's — one content type, filtered with a
  // graceful fallback to the full pool if a topic selection has none.
  const pool = useRef((() => {
    const uvs = questions.filter(q => q.type === "use vocabulary in a sentence");
    const finalPool = uvs.length ? uvs : questions;
    return [...finalPool].sort(() => Math.random() - 0.5);
  })()).current;
  const totalRounds = Math.min(MAX_ROUNDS, Math.max(1, pool.length));
  // Solo only — same idiom as `pool` above, but for the CPU's own round entries (see
  // CPU_WRONG_CHANCE_BY_DIFFICULTY). Empty for a topic selection with no "correct grammar
  // mistakes" content at all (rare) — the CPU simply never rolls wrong in that case, same
  // graceful-fallback spirit as `pool`'s own empty-uvs case.
  const cgmPool = useRef((() => {
    const cgm = questions.filter((q): q is typeof q & { question: string; answer: string } => q.type === "correct grammar mistakes" && !!q.question && !!q.answer);
    return [...cgm].sort(() => Math.random() - 0.5);
  })()).current;

  const [phase, setPhase] = useState<Phase>(resumed ? "playing" : "intro");
  const [roundNumber, setRoundNumber] = useState(resumed?.roundNumber ?? 0);
  const [roundEntries, setRoundEntries] = useState<BountyRoundEntry[]>([]);
  const [bounties, setBounties] = useState<Bounty[]>([]);
  // Non-null only in the gap between the round finishing and the teacher dismissing the recap
  // screen (see handleRoundDone/dismissRoundRecap) — screen-only, same as every other post-round
  // review in this app (Order Up's review queue, Rocket Fuel's), so phones see no state change at
  // all while it's up; they're already idle waiting for the next round regardless.
  const [roundRecap, setRoundRecap] = useState<RoundRecapEntry[] | null>(null);
  const [gameScoreByTeam, setGameScoreByTeam] = useState<Record<string | number, number>>(() => resumed?.gameScoreByTeam ?? {});
  const [banner, setBanner] = useState<Banner | null>(null);
  // Solo only — a real correct sentence (reused from cgmPool's own `answer` field, never
  // fabricated) shown for a few seconds after the CPU's own round entry resolves correct, then
  // clears itself. Teacher feedback: a silent resolution gave no sense of what the CPU was doing,
  // while every human entry stays visible on screen the whole time (the teacher has to read it to
  // rule correct/wrong) — this closes that gap without handing the viewer any control over it.
  const [cpuCorrectReveal, setCpuCorrectReveal] = useState<{ text: string; key: number } | null>(null);
  const cpuCorrectRevealIdRef = useRef(0);

  const [inputMode, setInputMode] = useState<"screen" | "phone">(presetPhoneSession ? "phone" : "screen");
  // Must track presetPhoneSession the same way inputMode above does — see OrderUpGame.tsx's own
  // copy of this comment for the full bug: a teacher continuing a class-level phone session into
  // this game never saw the "qr" step (the phone join panel) at all.
  const [introStep, setIntroStep] = useState<"setup" | "qr">(presetPhoneSession ? "qr" : "setup");
  const [sessionCode, setSessionCode] = useState<string | null>(presetPhoneSession?.code ?? null);
  // True whenever sessionCode is a class-level code (either seeded from presetPhoneSession, or
  // obtained from onRequestPhoneSession when the teacher picks "Play on Phones" with no Class
  // Check-In already running) — decides whether the QR this game shows points at ?classJoin=
  // (ClassJoinScreen, which follows the teacher from game to game) or the old one-off ?join=&game=
  // (this game only, no "connect every player" for free, only a fallback if the context above has
  // no class-session concept at all).
  const [sessionIsClassLevel, setSessionIsClassLevel] = useState(!!presetPhoneSession);
  const [connectedTeamIds, setConnectedTeamIds] = useState<Set<string | number>>(new Set());
  const channelRef = useRef<RealtimeChannel | null>(null);

  const bountyIdRef = useRef(0);
  const bannerIdRef = useRef(0);

  const pushBanner = useCallback((text: React.ReactNode, kind: Banner["kind"]) => {
    const key = bannerIdRef.current++;
    setBanner({ text, kind, key });
    setTimeout(() => setBanner(prev => (prev?.key === key ? null : prev)), 2400);
  }, []);

  const currentPrompt = pool[roundNumber % pool.length];

  // The CPU's own round entry, alongside every real team's — see CPU_WRONG_CHANCE_BY_DIFFICULTY.
  // `submitted`/`text` are irrelevant for it (a dedicated card renders it, never RoundEntryCard),
  // only `resolved` matters, for `roundComplete` to correctly wait on it like any other entry.
  const seedRoundEntries = (): BountyRoundEntry[] => {
    // Screen mode (no phones) gets its text from the teacher transcribing it directly, which is
    // itself the "submission" — there's no separate submit step to wait on, unlike phone mode
    // where a connected phone still has to actually type and send one.
    const entries = propTeams.map(t => ({ teamId: t.id, text: "", submitted: inputMode !== "phone", resolved: false }));
    if (isSolo && cpuRef.current) entries.push({ teamId: cpuRef.current.id, text: "", submitted: true, resolved: false });
    return entries;
  };

  // Seeds the very first round (fresh start OR resume, both start with an empty roundEntries) the
  // moment play begins — every LATER round is seeded by goToNextRound below instead.
  useEffect(() => {
    if (phase !== "playing" || roundEntries.length > 0) return;
    setRoundEntries(seedRoundEntries());
    setBounties([]);
    setCpuCorrectReveal(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  useEffect(() => {
    if (phase === "final") { playSound("roundComplete"); stopMusic(); }
  }, [phase]);
  useEffect(() => {
    setMusicGame("bounty");
    return () => setMusicGame(null);
  }, []);
  // The intro screen rides the shared gameplay track; play switches to the "tension" context so a
  // different track starts the moment the game actually begins (same idiom as Hot Seat). Once a
  // Western track is uploaded, add a `bounty: { tension }` entry in music.ts's GAME_OVERRIDES.
  useEffect(() => {
    if (phase === "playing") setMusicContext("tension");
    return () => setMusicContext("gameplay");
  }, [phase]);

  useEffect(() => {
    if (!forceFinalRef) return;
    forceFinalRef.current = phase === "final" ? null : () => { setPhase("final"); return true; };
    return () => { if (forceFinalRef) forceFinalRef.current = null; };
  }, [forceFinalRef, phase]);

  useEffect(() => {
    if (!serializeStateRef) return;
    serializeStateRef.current = (): BountyBoardSnapshot => ({ roundNumber, gameScoreByTeam, cpuScore, difficulty });
    return () => { if (serializeStateRef) serializeStateRef.current = null; };
  }, [serializeStateRef, roundNumber, gameScoreByTeam, cpuScore, difficulty]);

  const submitRoundEntry = (teamId: string | number, text: string) => {
    setRoundEntries(prev => prev.map(e => (e.teamId === teamId ? { ...e, text, submitted: true } : e)));
  };

  const resolveRoundCorrect = (teamId: string | number) => {
    updateScore(teamId, BOUNTY_VALUE);
    setGameScoreByTeam(prev => ({ ...prev, [teamId]: (prev[teamId] ?? 0) + BOUNTY_VALUE }));
    setRoundEntries(prev => prev.map(e => (e.teamId === teamId ? { ...e, resolved: true } : e)));
    playSound("bounty");
    const team = teams.find(t => t.id === teamId);
    pushBanner(<><Icon name="check" size={14} /> <TeamIcon team={team} color="white" /> {team?.name ?? "A team"} got it! +{BOUNTY_VALUE} pts</>, "success");
  };

  const resolveRoundWrong = (teamId: string | number, wrongText: string) => {
    const id = bountyIdRef.current++;
    const value = BOUNTY_VALUE * 2;
    setBounties(prev => [...prev, { id, originalTeamId: teamId, wrongText, originalWrongText: wrongText, value, missCount: 1, excludedTeamId: teamId, claimedBy: undefined, resolved: false }]);
    const team = teams.find(t => t.id === teamId);
    pushBanner(<><Icon name="warning" size={14} /> {team?.name ?? "That"}'s sentence is now a bounty — {formatValue(value)}!</>, "wrong");
  };

  // Derived fresh on every render, same reasoning as `cpuAttemptingBountyId` further down — this
  // (not the raw `roundEntries` array) is what the effect below actually depends on. The previous
  // fix (2026-10) dropped `roundEntries` from the dependency array to stop every OTHER team's
  // submission from tearing down the CPU's pending timer, but that left a real gap: on the very
  // first "playing" render, this effect and the seeding effect above both fire in the same commit,
  // and this effect's closure still sees the OLD (empty) `roundEntries` from before that seed took
  // effect — with the array itself no longer a dependency, nothing ever told this effect the CPU's
  // entry had actually appeared, so its timer never got scheduled and the round could never
  // complete ("the CPU never submits its text, we wait forever" — a 100%-repro case, not the
  // original bug's intermittent one). A plain boolean recomputed every render flips false -> true
  // the instant the CPU's entry exists and is unresolved, which IS a real dependency change React
  // picks up — while still staying exactly true/unchanged (no rerun, no teardown) when some OTHER
  // team's entry resolves, since that never touches the CPU's own entry.
  const cpuEntryPending = isSolo && !!cpuRef.current && roundEntries.some(e => e.teamId === cpuRef.current!.id && !e.resolved);
  const cpuEntryScheduledRoundRef = useRef<number | null>(null);
  useEffect(() => {
    if (!isSolo || phase !== "playing" || !cpuRef.current || !cpuEntryPending) return;
    const cpuId = cpuRef.current.id;
    if (cpuEntryScheduledRoundRef.current === roundNumber) return;
    cpuEntryScheduledRoundRef.current = roundNumber;
    const delay = CPU_ENTRY_DELAY_MS.min + Math.random() * (CPU_ENTRY_DELAY_MS.max - CPU_ENTRY_DELAY_MS.min);
    const goWrong = cgmPool.length > 0 && Math.random() < CPU_WRONG_CHANCE_BY_DIFFICULTY[difficulty];
    const timer = setTimeout(() => {
      if (goWrong) {
        // Prefer a "correct grammar mistakes" item from the SAME topic as the round's own prompt,
        // so the CPU's submitted (wrong) sentence is at least topic-relevant instead of a totally
        // unrelated grammar point from wherever else cgmPool happened to draw from — falls back to
        // the full pool only when this round's own topic has no such content at all.
        const topicMatches = cgmPool.filter(item => item.sourceTopic === currentPrompt?.sourceTopic);
        const wrongCandidates = topicMatches.length > 0 ? topicMatches : cgmPool;
        const item = wrongCandidates[Math.floor(Math.random() * wrongCandidates.length)];
        resolveRoundWrong(cpuId, item.question);
      } else {
        // The CPU's "correct" sentence is the CURRENT ROUND's own example answer — the exact same
        // vocabulary/grammar point every human team is being asked to use right now, not a random
        // grab from cgmPool's unrelated "correct grammar mistakes" content (reported live: a
        // "good/bad" irregular-superlative round revealed an unrelated "fastest" sentence, since
        // cgmPool is a separate, round-independent pool with no connection to the active prompt).
        // Falls back to a random cgmPool answer only if this round's own prompt is somehow missing
        // its own answer. Still a genuinely real, pre-authored sentence, never fabricated. The text
        // is also written into the CPU's own round entry: the recap reads entry text, and leaving
        // it "" is what showed the CPU's card as an empty quote.
        const cpuText = currentPrompt?.answer
          ?? (cgmPool.length > 0 ? cgmPool[Math.floor(Math.random() * cgmPool.length)].answer : "");
        setRoundEntries(prev => prev.map(e => (e.teamId === cpuId ? { ...e, text: cpuText } : e)));
        resolveRoundCorrect(cpuId);
        if (cpuText) {
          const key = cpuCorrectRevealIdRef.current++;
          setCpuCorrectReveal({ text: cpuText, key });
          setTimeout(() => setCpuCorrectReveal(prev => (prev?.key === key ? null : prev)), CPU_CORRECT_REVEAL_MS);
        }
      }
    }, delay);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSolo, phase, roundNumber, difficulty, cpuEntryPending]);

  // Guarded inside the functional updater (not a separate read beforehand) — a screen click racing
  // a phone broadcast for the same bounty can't both succeed, same idiom as Order Up's claimTicket.
  // Solo's only carve-out from the exclusion rule below is the VERY FIRST claim on a bounty
  // (missCount === 1, i.e. still the original mistake, nobody has attempted a fix yet) — the CPU is
  // the only "other team" in that mode, so without this carve-out the exclusion rule would leave
  // the human with no claim button at all and hand every fresh mistake straight to the CPU. Once
  // either side has actually attempted a fix and gotten it wrong, though, the same rule as every
  // other mode applies in full: whoever just failed can't immediately re-claim it themselves — the
  // CPU never manually claims through this function at all (it claims through cpuBeginFixAttempt
  // above instead, which has no such carve-out), so this only ever gates the human's own re-claim.
  const claimBounty = (bountyId: number, teamId: string | number) => {
    setBounties(prev => prev.map(b => {
      if (b.id !== bountyId || b.claimedBy !== undefined) return b;
      if (isSolo) {
        if (b.missCount === 1) return { ...b, claimedBy: teamId };
        if (b.excludedTeamId === teamId) return b;
        return { ...b, claimedBy: teamId };
      }
      const otherTeamEligible = teams.some(t => t.id !== b.excludedTeamId);
      if (b.excludedTeamId === teamId && otherTeamEligible) return b;
      return { ...b, claimedBy: teamId };
    }));
  };

  const submitBountyFix = (bountyId: number, teamId: string | number, text: string) => {
    setBounties(prev => prev.map(b => (b.id === bountyId && b.claimedBy === teamId ? { ...b, fixText: text } : b)));
  };

  const resolveBountyCorrect = (bountyId: number) => {
    const bounty = bounties.find(b => b.id === bountyId);
    if (!bounty || bounty.claimedBy === undefined) return;
    const teamId = bounty.claimedBy;
    updateScore(teamId, bounty.value);
    setGameScoreByTeam(prev => ({ ...prev, [teamId]: (prev[teamId] ?? 0) + bounty.value }));
    setBounties(prev => prev.map(b => (b.id === bountyId ? { ...b, resolved: true } : b)));
    setRoundEntries(prev => prev.map(e => (e.teamId === bounty.originalTeamId ? { ...e, resolved: true } : e)));
    playSound("bounty");
    const team = teams.find(t => t.id === teamId);
    pushBanner(<><Icon name="check" size={14} /> <TeamIcon team={team} color="white" /> {team?.name ?? "A team"} claimed the bounty! +{bounty.value} pts</>, "success");
  };

  const resolveBountyWrong = (bountyId: number, wrongText: string) => {
    const bounty = bounties.find(b => b.id === bountyId);
    if (!bounty || bounty.claimedBy === undefined) return;
    const missCount = bounty.missCount + 1;
    const value = BOUNTY_VALUE * (missCount + 1);
    const excludedTeamId = bounty.claimedBy;
    setBounties(prev => prev.map(b => (b.id === bountyId ? { ...b, missCount, value, excludedTeamId, wrongText, claimedBy: undefined, fixText: undefined } : b)));
    pushBanner(<><Icon name="warning" size={14} /> Still wrong — the bounty is now {formatValue(value)}!</>, "wrong");
  };

  // Teacher's escape hatch — every bounty active right now traces back to THIS round's one shared
  // prompt (`currentPrompt`, every team answers the same question each round), so its `answer` is
  // always a valid model fix to reveal, whichever bounty this is. Without this, a prompt that's
  // genuinely too hard to "fix" exactly (a human-judged Correct/Wrong call, not a dice roll like the
  // solo CPU's own attempts) had no way out at all: nobody scores, but the round's own entry still
  // flips to resolved, so "Next Round" unblocks. Teacher feedback (2026-12): "once you tried to take
  // the bounty if you get the answer wrong it doesn't let you move to the next round" — confirmed
  // there was no bug in the claim/exclusion rotation itself (it always leaves someone eligible to
  // try again), the actual gap was that repeated failed attempts had no way to end short of an
  // eventual correct fix, which some prompts make close to impossible to ever land exactly.
  const revealAndClearBounty = (bountyId: number) => {
    const bounty = bounties.find(b => b.id === bountyId);
    if (!bounty || bounty.resolved) return;
    setBounties(prev => prev.map(b => (b.id === bountyId ? { ...b, resolved: true, revealed: true } : b)));
    setRoundEntries(prev => prev.map(e => (e.teamId === bounty.originalTeamId ? { ...e, resolved: true } : e)));
    pushBanner(<><Icon name="warning" size={14} /> Nobody fixed it — the correct answer was: "{currentPrompt.answer}"</>, "wrong");
  };

  // The CPU's role in this game: it never writes a real fix for the human's own freely-typed
  // mistake (there's no answer key for it to draw on, unlike its own round entries above), it only
  // races the clock against the human's OWN open bounty and then either fixes it or doesn't. This
  // only CLAIMS the bounty — the actual success/failure roll happens in the effect below, after a
  // short "working" delay, via resolveCpuFixSuccess/resolveCpuFixFailure. Splitting claim from
  // resolve (rather than doing both atomically) is what makes the CPU's attempt visible on screen,
  // the same way a human claim shows "Team X is fixing it" before they submit anything.
  const cpuBeginFixAttempt = (bountyId: number) => {
    const bounty = bounties.find(b => b.id === bountyId);
    const cpuId = cpuRef.current?.id;
    if (!bounty || bounty.claimedBy !== undefined || cpuId === undefined) return;
    setBounties(prev => prev.map(b => (b.id === bountyId ? { ...b, claimedBy: cpuId } : b)));
  };

  const resolveCpuFixSuccess = (bountyId: number, cpuId: string | number) => {
    const bounty = bounties.find(b => b.id === bountyId);
    if (!bounty) return;
    updateScore(cpuId, bounty.value);
    setGameScoreByTeam(prev => ({ ...prev, [cpuId]: (prev[cpuId] ?? 0) + bounty.value }));
    setBounties(prev => prev.map(b => (b.id === bountyId ? { ...b, resolved: true, cpuFixed: true } : b)));
    setRoundEntries(prev => prev.map(e => (e.teamId === bounty.originalTeamId ? { ...e, resolved: true } : e)));
    playSound("bounty");
    pushBanner(<><Icon name="robot" size={14} /> CPU fixed it! +{bounty.value} pts</>, "wrong");
  };

  // Mirrors resolveBountyWrong exactly (missCount/value escalate the same way a human's failed fix
  // would) except for the banner text — the CPU is the one who just failed here, not a human team.
  // Critically, this sets excludedTeamId to the CPU's own id, same mechanism every other "wrong
  // fix" in this file already uses to keep whoever just failed from immediately re-claiming their
  // own failure — without it, the CPU would reopen this bounty only to steal-attempt it again a
  // few seconds later, forever, since nothing else was stopping it from retrying its own mistake.
  const resolveCpuFixFailure = (bountyId: number) => {
    const bounty = bounties.find(b => b.id === bountyId);
    const cpuId = cpuRef.current?.id;
    if (!bounty || bounty.claimedBy === undefined || cpuId === undefined) return;
    const missCount = bounty.missCount + 1;
    const value = BOUNTY_VALUE * (missCount + 1);
    setBounties(prev => prev.map(b => (b.id === bountyId ? { ...b, missCount, value, excludedTeamId: cpuId, claimedBy: undefined, fixText: undefined } : b)));
    pushBanner(<><Icon name="robot" size={14} /> The CPU couldn't fix it correctly — it's back to you, now worth {formatValue(value)}!</>, "wrong");
  };

  // Solo only — the bounty the CPU is racing to steal. Explicitly excludes the CPU's own bounty
  // (originalTeamId === cpuId) now that the CPU submits a round entry of its own too — otherwise
  // it would eventually "steal" its own mistake, which makes no sense and would quietly award it
  // points for fixing itself. The human's own bounty and the CPU's own bounty CAN be open at the
  // same time now (both entries went wrong the same round); this only ever targets the human's.
  // Also excludes a bounty the CPU itself was just excluded from (see resolveCpuFixFailure) — the
  // same "whoever just failed can't immediately retry" rule applied to the CPU's own attempts, not
  // just the human's.
  const openBounty = bounties.find(b => !b.resolved && b.claimedBy === undefined && b.originalTeamId !== cpuRef.current?.id && b.excludedTeamId !== cpuRef.current?.id);
  const { timeLeft: cpuStealTimeLeft } = useTurnTimer(
    CPU_STEAL_SECONDS,
    isSolo && phase === "playing" && !!openBounty,
    () => { if (openBounty) cpuBeginFixAttempt(openBounty.id); },
    openBounty?.id ?? "none"
  );

  // Resolves the CPU's fix attempt (success or failure, see CPU_FIX_FAIL_CHANCE_BY_DIFFICULTY)
  // after a short working delay. Depends on `cpuAttemptingBountyId` (computed above, during render)
  // rather than the raw `bounties` array for the same reason the round-entry effect above no longer
  // depends on `roundEntries` (bug fixed 2026-10): depending on the whole array meant ANY unrelated
  // bounty changing (a human team claiming or resolving a different bounty) re-ran this effect mid-
  // delay, whose cleanup cleared the CPU's pending timer, after which the ref guard saw the same
  // bounty id as "already scheduled" and refused to reschedule it — silently stranding the CPU
  // "fixing" a bounty forever. Keying on just the id means the effect only reruns when the CPU
  // actually starts (or finishes) an attempt, not on every unrelated bounty update.
  const cpuAttemptingBountyId = isSolo && cpuRef.current
    ? bounties.find(b => b.claimedBy === cpuRef.current!.id && !b.resolved)?.id
    : undefined;
  const cpuFixScheduledBountyRef = useRef<number | null>(null);
  useEffect(() => {
    if (!isSolo || phase !== "playing" || !cpuRef.current) return;
    if (cpuAttemptingBountyId === undefined) { cpuFixScheduledBountyRef.current = null; return; }
    const cpuId = cpuRef.current.id;
    const attempting = bounties.find(b => b.id === cpuAttemptingBountyId);
    if (!attempting) return;
    if (cpuFixScheduledBountyRef.current === attempting.id) return;
    cpuFixScheduledBountyRef.current = attempting.id;
    const succeeds = Math.random() >= CPU_FIX_FAIL_CHANCE_BY_DIFFICULTY[difficulty];
    const delay = CPU_FIX_WORKING_MS.min + Math.random() * (CPU_FIX_WORKING_MS.max - CPU_FIX_WORKING_MS.min);
    const timer = setTimeout(() => {
      if (succeeds) resolveCpuFixSuccess(attempting.id, cpuId);
      else resolveCpuFixFailure(attempting.id);
    }, delay);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSolo, phase, difficulty, cpuAttemptingBountyId]);

  const roundComplete = roundEntries.length > 0 && roundEntries.every(e => e.resolved);
  const isLastRound = roundNumber >= totalRounds - 1;

  const goToNextRound = () => {
    if (isLastRound) { setPhase("final"); return; }
    const next = roundNumber + 1;
    setRoundNumber(next);
    setRoundEntries(seedRoundEntries());
    setBounties([]);
    setCpuCorrectReveal(null);
  };

  // Only ever called once roundComplete is already true (see the Next Round/Finish button below),
  // so every entry either never became a bounty (correct first try), has a resolved bounty with a
  // real fixText, or was revealed-and-cleared by the teacher (see revealAndClearBounty) — there's
  // no other "still open" case to handle here.
  const buildRoundRecap = (): RoundRecapEntry[] =>
    roundEntries.map(e => {
      const bounty = bounties.find(b => b.originalTeamId === e.teamId);
      if (!bounty) return { teamId: e.teamId, finalText: e.text };
      if (bounty.revealed) return { teamId: e.teamId, finalText: currentPrompt.answer ?? bounty.wrongText, originalWrongText: bounty.originalWrongText, revealed: true };
      if (bounty.cpuFixed) return { teamId: e.teamId, finalText: currentPrompt.answer ?? "", originalWrongText: bounty.originalWrongText, cpuFixed: true };
      return { teamId: e.teamId, finalText: bounty.fixText ?? bounty.wrongText, originalWrongText: bounty.originalWrongText };
    });

  const handleRoundDone = () => setRoundRecap(buildRoundRecap());

  const dismissRoundRecap = () => {
    setRoundRecap(null);
    goToNextRound();
  };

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

  // Shared by the intro QR and the mid-game reconnect badge below — class-level sessions point at
  // ClassJoinScreen (follows the teacher game to game), one-off sessions at this game's own
  // PhoneJoinScreen (see sessionIsClassLevel above).
  const buildJoinUrl = (code: string) =>
    sessionIsClassLevel
      ? `${window.location.origin}${window.location.pathname}?classJoin=${code}`
      : `${window.location.origin}${window.location.pathname}?join=${code}&game=bounty`;

  const handlePickScreenMode = () => {
    setInputMode("screen");
    setIntroStep("setup");
    setSessionCode(null);
    setConnectedTeamIds(new Set());
  };

  // Refs the phone-mode broadcaster reads synchronously — same pattern as every other phone-mode
  // game, keeps the channel effect's own dependency array from needing every fast-changing value.
  const phaseRef = useRef(phase);
  const roundNumberRef = useRef(roundNumber);
  const currentPromptRef = useRef(currentPrompt);
  const roundEntriesRef = useRef(roundEntries);
  const bountiesRef = useRef(bounties);
  const connectedTeamIdsRef = useRef<Set<string | number>>(new Set());
  const sendStateRef = useRef<(() => void) | null>(null);
  // Solo's `teams` array gets a new identity every time cpuScore changes — kept out of the channel
  // effect's own dependency array below (which uses the stable `propTeams` instead) so a CPU steal
  // doesn't tear down and reopen the realtime channel; sendState reads the current teams through
  // this ref instead, so phone clients still see live CPU scores without that reconnect.
  const teamsRef = useRef(teams);
  useEffect(() => { phaseRef.current = phase; }, [phase]);
  useEffect(() => { roundNumberRef.current = roundNumber; }, [roundNumber]);
  useEffect(() => { currentPromptRef.current = currentPrompt; }, [currentPrompt]);
  useEffect(() => { roundEntriesRef.current = roundEntries; }, [roundEntries]);
  useEffect(() => { bountiesRef.current = bounties; }, [bounties]);
  useEffect(() => { teamsRef.current = teams; }, [teams]);

  useEffect(() => {
    if (inputMode !== "phone" || !sessionCode) return;
    const channel = openBountyBoardChannel(sessionCode);
    channelRef.current = channel;

    const sendState = () => {
      const rawPhase = phaseRef.current;
      const mappedPhase: BountyBoardPhase = rawPhase === "intro" ? "lobby" : rawPhase === "final" ? "final" : "playing";
      const scores: Record<string, number> = {};
      teamsRef.current.forEach(t => { scores[String(t.id)] = t.score; });
      const payload: BountyBoardStatePayload = {
        phase: mappedPhase,
        roster: teamsRef.current.map(t => ({ id: t.id, name: t.name, color: t.color, mascot: t.mascot })),
        connectedTeamIds: Array.from(connectedTeamIdsRef.current),
        roundNumber: roundNumberRef.current,
        totalRounds,
        promptText: currentPromptRef.current?.question ?? "",
        roundEntries: roundEntriesRef.current,
        bounties: bountiesRef.current,
        scores,
        isSolo,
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

    // The single ingress point for all phone input — validates against live ref state, then calls
    // the exact same functions the screen's own buttons call.
    channel.on("broadcast", { event: "action" }, ({ payload }) => {
      const action = payload as BountyBoardActionPayload;
      if (phaseRef.current !== "playing") return;
      if (action.action === "submitRound") {
        const entry = roundEntriesRef.current.find(e => e.teamId === action.teamId);
        if (!entry || entry.resolved) return;
        submitRoundEntry(action.teamId, action.text);
      } else if (action.action === "claimBounty") {
        const bounty = bountiesRef.current.find(b => b.id === action.bountyId);
        if (!bounty || bounty.claimedBy !== undefined) return;
        if (!isSolo) {
          const otherTeamEligible = teamsRef.current.some(t => t.id !== bounty.excludedTeamId);
          if (bounty.excludedTeamId === action.teamId && otherTeamEligible) return;
        }
        claimBounty(action.bountyId, action.teamId);
      } else if (action.action === "submitBountyFix") {
        const bounty = bountiesRef.current.find(b => b.id === action.bountyId);
        if (!bounty || bounty.claimedBy !== action.teamId) return;
        submitBountyFix(action.bountyId, action.teamId, action.text);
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
  }, [inputMode, sessionCode, propTeams, totalRounds]);

  useEffect(() => {
    sendStateRef.current?.();
  }, [phase, roundNumber, roundEntries, bounties, teams]);

  useEffect(() => {
    if (phase === "final" && channelRef.current) {
      channelRef.current.send({ type: "broadcast", event: "ended", payload: {} });
    }
  }, [phase]);

  const arenaStyle: React.CSSProperties = {
    margin: "-20px", padding: "20px 20px 26px", borderRadius: "20px", position: "relative", overflow: "hidden",
    background: "radial-gradient(circle at 50% 0%, #FEF3C7 0%, #FDE9C0 55%, #F5DBA0 100%)",
  };

  // How to Play video: shared/HowToPlayModal.tsx — if this intro's rules change, the video (Desktop\classcade-videos) needs a re-make.
  if (phase === "intro") return (
    <div style={{ ...arenaStyle, textAlign: "center" }}>
      {STYLE_TAG}
      <div style={{ position: "relative", zIndex: 1 }}>
        <div style={{ background: "#F5E6C8", border: "3px solid #1A1A2E", borderRadius: "20px", padding: "28px 24px", marginBottom: "10px", color: "#78350F", maxWidth: "560px", margin: "0 auto 10px", boxShadow: "5px 5px 0 #1A1A2E" }}>
          <div style={{ marginBottom: "10px" }}><Icon name="sheriffStar" size={36} /></div>
          <div style={{ fontWeight: "900", fontSize: "20px", marginBottom: "10px", color: "#92400E" }}>Bounty Board</div>
          <div style={{ fontSize: "15px", lineHeight: 1.7 }}>
            Every round, one word goes up on the board — every team writes <strong style={{ color: "#92400E" }}>their own sentence</strong> for it, at the same time, then hands it in for the teacher to post.<br />
            Get it wrong and it becomes a <strong style={{ color: "#B91C1C" }}>bounty</strong>: a different team can claim it and fix your exact sentence for double the points — miss it again and it's worth even more!
          </div>
        </div>
        <HowToPlayBar gameId={GM.id} gameName={GM.name} gameIcon={GAME_ICONS[GM.id]} accentColor={GM.color} />
        <div style={{ display: "flex", gap: "10px", justifyContent: "center", flexWrap: "wrap", marginBottom: "22px" }}>
          {teams.map(t => (<div key={t.id} style={{ background: t.color.dark, border: "2px solid #1A1A2E", boxShadow: "3px 3px 0 #1A1A2E", borderRadius: "14px", padding: "10px 18px", fontWeight: "800", fontSize: "14px", color: "white", display: "flex", alignItems: "center", gap: "6px" }}><TeamIcon team={t} color="white" /> {t.name}</div>))}
        </div>
        {/* Always shown, even when a class-level session already exists (Class Check-In, or an
            earlier game's "Play on Phones") — a teacher choosing THIS game still needs the choice
            of Screen vs Phones for it specifically; picking Phones reuses the existing class-level
            code (see handlePickPhoneMode/ensurePhoneSession) rather than starting a new one. */}
        <>
          {introStep === "setup" && (
            <div style={{ marginBottom: "20px" }}>
              <div style={{ fontSize: "13px", color: "#92400E", fontWeight: "700", marginBottom: "10px" }}>How will answers get submitted?</div>
              <div style={{ display: "flex", gap: "10px", justifyContent: "center" }}>
                <button onClick={handlePickScreenMode} className="bb-btn" style={{
                  padding: "10px 20px", borderRadius: "12px", fontWeight: "800", fontSize: "14px", cursor: "pointer",
                  border: `2px solid ${inputMode === "screen" ? "#92400E" : "rgba(0,0,0,0.1)"}`,
                  background: inputMode === "screen" ? "rgba(146,64,14,0.1)" : "rgba(255,255,255,0.6)",
                  color: inputMode === "screen" ? "#92400E" : "#78350F",
                  display: "inline-flex", alignItems: "center", gap: "6px",
                }}><Icon name="screen" size={14} /> Play on Screen</button>
                <button onClick={handlePickPhoneMode} className="bb-btn" style={{
                  padding: "10px 20px", borderRadius: "12px", fontWeight: "800", fontSize: "14px", cursor: "pointer",
                  border: `2px solid ${inputMode === "phone" ? "#92400E" : "rgba(0,0,0,0.1)"}`,
                  background: inputMode === "phone" ? "rgba(146,64,14,0.1)" : "rgba(255,255,255,0.6)",
                  color: inputMode === "phone" ? "#92400E" : "#78350F",
                  display: "inline-flex", alignItems: "center", gap: "6px",
                }}><Icon name="phone" size={14} /> Play on Phones</button>
              </div>
            </div>
          )}

          {introStep === "qr" && sessionCode && (() => {
            const joinUrl = buildJoinUrl(sessionCode);
            return (
              <PhoneJoinPanel
                sessionCode={sessionCode} joinUrl={joinUrl} teams={propTeams} connectedTeamIds={connectedTeamIds}
                accent="#92400E" panelBg="linear-gradient(160deg,#FFFFFF,#FEF3C7)" borderColor="#FDE68A"
                footer={
                  <button onClick={handlePickScreenMode} style={{ background: "none", border: "none", color: "#9CA3AF", fontSize: "12px", fontWeight: "700", cursor: "pointer", textDecoration: "underline" }}>
                    Switch back to Play on Screen
                  </button>
                }
              >
                {/* Used to offer a "write it down, tell the teacher" (spoken) choice alongside
                    typing here — removed as a pointless extra decision, same reasoning as Order
                    Up's own copy of this fix: screen mode already covers teacher-transcribed
                    answers, so there was never a real reason to pick spoken over typing once
                    you're already on phones. */}
                <div style={{ fontSize: "12px", color: "#92400E99", marginBottom: "4px" }}>
                  A team types their sentence on their phone — it shows up here for you to judge.
                </div>
              </PhoneJoinPanel>
            );
          })()}
        </>
        {/* Solo only — how many mistakes the CPU makes, both in its own sentences (writing wrong
            ones more often) and in fixing yours (more likely to fail and hand it back to you).
            Same three-way picker idiom as Hot Potato's "CPU pass speed" row. */}
        {isSolo && (
          <div style={{ marginBottom: "20px" }}>
            <div style={{ fontSize: "13px", color: "#92400E", fontWeight: "700", marginBottom: "10px" }}><Icon name="robot" size={13} /> How good is the CPU?</div>
            <div style={{ display: "flex", gap: "10px", justifyContent: "center", flexWrap: "wrap" }}>
              {(["easy", "medium", "hard"] as const).map(d => {
                const selected = difficulty === d;
                const dotColor = d === "easy" ? "#22C55E" : d === "medium" ? "#EAB308" : "#EF4444";
                const label = d[0].toUpperCase() + d.slice(1);
                return (
                  <button key={d} onClick={() => setDifficulty(d)} className="bb-btn" style={{
                    padding: "10px 20px", borderRadius: "12px", fontWeight: "800", fontSize: "14px", cursor: "pointer",
                    border: `2px solid ${selected ? "#B91C1C" : "rgba(0,0,0,0.1)"}`,
                    background: selected ? "rgba(185,28,28,0.1)" : "rgba(255,255,255,0.6)",
                    color: selected ? "#B91C1C" : "#78350F",
                    display: "inline-flex", alignItems: "center", gap: "6px",
                  }}>
                    <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: dotColor, display: "inline-block" }} /> {label}
                  </button>
                );
              })}
            </div>
            <div style={{ fontSize: "11px", color: "#9A3412", marginTop: "6px" }}>
              Hard means a sharper CPU — it writes fewer wrong sentences and rarely fails to fix yours. Easy makes more of both kinds of mistakes.
            </div>
          </div>
        )}
        <button onClick={() => setPhase("playing")} className="bb-btn" style={{ display: "inline-flex", alignItems: "center", gap: "8px", background: "#B45309", color: "white", border: "3px solid #1A1A2E", borderRadius: "16px", padding: "16px 48px", fontSize: "19px", fontWeight: "900", cursor: "pointer", boxShadow: "6px 6px 0 #1A1A2E" }}><Icon name="sheriffStar" size={20} /> Open the Board!</button>
      </div>
    </div>
  );

  if (phase === "final") {
    const ranking = denseRank(teams, t => gameScoreByTeam[t.id] ?? 0).sort((a, b) => b.value - a.value);
    const winners = ranking.filter(r => r.rank === 0);
    const isTie = winners.length > 1;
    const headline = isTie
      ? `${winners.map(w => w.item.name).join(" & ")} tied for top bounty hunter!`
      : `${winners[0]?.item.name} is the top bounty hunter.`;
    return (
      <div style={{ ...arenaStyle, textAlign: "center" }}>
        {STYLE_TAG}
        <div style={{ position: "relative", zIndex: 1 }}>
          <div style={{ marginBottom: "6px" }}><Icon name="sheriffStar" size={44} color="#92400E" /></div>
          <div style={{ fontWeight: "900", fontSize: "22px", color: "#92400E", marginBottom: "4px" }}>The board is cleared!</div>
          <div style={{ fontSize: "13px", color: "#78350F", marginBottom: "16px" }}>{headline}</div>
          <div style={{ display: "grid", gridTemplateColumns: teamsGridCols(teams.length), gap: "10px", margin: "0 auto 20px", maxWidth: "760px" }}>
            {ranking.map(({ item: t, rank, value }) => (
              <div key={t.id} style={{ background: "#FEF3C7", border: "2px solid #1A1A2E", boxShadow: "3px 3px 0 #1A1A2E", borderRadius: "14px", padding: "12px" }}>
                <div><RankBadge rank={rank} size={20} /></div>
                <div style={{ fontWeight: "800", color: "#78350F", fontSize: "14px", marginTop: "4px" }}><TeamIcon team={t} /> {t.name}</div>
                <div style={{ color: "#92400E", fontWeight: "900", fontSize: "16px", marginTop: "4px" }}>{value} pts</div>
              </div>
            ))}
          </div>
          <button onClick={onEnd} className="bb-btn" style={{ display: "inline-flex", alignItems: "center", gap: "8px", background: "#B45309", color: "white", border: "3px solid #1A1A2E", borderRadius: "12px", padding: "12px 28px", fontSize: "16px", fontWeight: "800", cursor: "pointer", boxShadow: "4px 4px 0 #1A1A2E" }}><Icon name="checkeredFlag" size={16} /> End Game</button>
        </div>
      </div>
    );
  }

  if (roundRecap) {
    return (
      <div style={{ ...arenaStyle, textAlign: "center" }}>
        {STYLE_TAG}
        <div style={{ position: "relative", zIndex: 1 }}>
          <div style={{ marginBottom: "6px" }}><Icon name="sheriffStar" size={36} color="#92400E" /></div>
          <div style={{ fontWeight: "900", fontSize: "20px", color: "#92400E", marginBottom: "4px" }}>Round {roundNumber + 1} recap</div>
          <div style={{ fontSize: "13px", color: "#78350F", marginBottom: "18px" }}>Here's what everyone wrote this round.</div>
          <div style={{ display: "flex", gap: "12px", justifyContent: "center", flexWrap: "wrap", maxWidth: "900px", margin: "0 auto 20px" }}>
            {roundRecap.map(r => {
              const team = teams.find(t => t.id === r.teamId);
              return (
                <div key={r.teamId} style={{
                  width: "250px", background: "linear-gradient(160deg,#FFFBEB,#FEF3C7)", border: "2px solid #D97706",
                  borderRadius: "12px", padding: "12px", textAlign: "left", boxShadow: "0 4px 14px rgba(180,83,9,0.18)",
                }}>
                  <div style={{ fontSize: "12px", fontWeight: "800", color: team?.color.dark ?? "#78350F", marginBottom: "8px", display: "flex", alignItems: "center", gap: "6px" }}>
                    <TeamIcon team={team} /> {team?.name ?? "Team"}
                  </div>
                  {r.revealed ? (
                    <>
                      <div style={{ fontSize: "10px", fontWeight: "800", color: "#B91C1C", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "2px" }}>First try</div>
                      <div style={{ background: "#FEF2F2", border: "1px dashed #FCA5A5", borderRadius: "8px", padding: "6px 8px", marginBottom: "8px", fontSize: "12px", fontWeight: "600", color: "#7F1D1D", textDecoration: "line-through" }}>
                        "{r.originalWrongText}"
                      </div>
                      <div style={{ fontSize: "10px", fontWeight: "800", color: "#92400E", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "2px" }}>Nobody fixed it — the answer was</div>
                      <div style={{ background: "#FFFBEB", border: "1px dashed #FCD34D", borderRadius: "8px", padding: "6px 8px", fontSize: "13px", fontWeight: "800", color: "#92400E" }}>
                        "{r.finalText}"
                      </div>
                    </>
                  ) : r.cpuFixed ? (
                    <>
                      <div style={{ fontSize: "10px", fontWeight: "800", color: "#B91C1C", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "2px" }}>First try</div>
                      <div style={{ background: "#FEF2F2", border: "1px dashed #FCA5A5", borderRadius: "8px", padding: "6px 8px", marginBottom: "8px", fontSize: "12px", fontWeight: "600", color: "#7F1D1D", textDecoration: "line-through" }}>
                        "{r.originalWrongText}"
                      </div>
                      <div style={{ fontSize: "10px", fontWeight: "800", color: "#92400E", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "2px", display: "flex", alignItems: "center", gap: "4px" }}>
                        <Icon name="robot" size={10} /> The CPU fixed it — a model answer
                      </div>
                      {r.finalText ? (
                        <div style={{ background: "#FFFBEB", border: "1px dashed #FCD34D", borderRadius: "8px", padding: "6px 8px", fontSize: "13px", fontWeight: "800", color: "#92400E" }}>
                          "{r.finalText}"
                        </div>
                      ) : (
                        <div style={{ fontSize: "12px", fontWeight: "700", color: "#92400E" }}>Talk through how to fix it together.</div>
                      )}
                    </>
                  ) : r.originalWrongText ? (
                    <>
                      <div style={{ fontSize: "10px", fontWeight: "800", color: "#B91C1C", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "2px" }}>First try</div>
                      <div style={{ background: "#FEF2F2", border: "1px dashed #FCA5A5", borderRadius: "8px", padding: "6px 8px", marginBottom: "8px", fontSize: "12px", fontWeight: "600", color: "#7F1D1D", textDecoration: "line-through" }}>
                        "{r.originalWrongText}"
                      </div>
                      <div style={{ fontSize: "10px", fontWeight: "800", color: "#166534", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "2px" }}>Final version</div>
                      <div style={{ background: "#F0FDF4", border: "1px solid #BBF7D0", borderRadius: "8px", padding: "6px 8px", fontSize: "13px", fontWeight: "800", color: "#166534" }}>
                        "{r.finalText}"
                      </div>
                    </>
                  ) : (
                    <>
                      <div style={{ fontSize: "10px", fontWeight: "800", color: "#166534", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "2px", display: "flex", alignItems: "center", gap: "4px" }}>
                        <Icon name="check" size={10} /> Got it first try
                      </div>
                      {r.finalText && (
                        <div style={{ background: "#F0FDF4", border: "1px solid #BBF7D0", borderRadius: "8px", padding: "6px 8px", fontSize: "13px", fontWeight: "800", color: "#166534" }}>
                          "{r.finalText}"
                        </div>
                      )}
                    </>
                  )}
                  {r.originalWrongText && <RecapTeacherEdit firstTry={r.originalWrongText.replace(/^'(.*)'$/, "$1")} />}
                </div>
              );
            })}
          </div>
          <button onClick={dismissRoundRecap} className="bb-btn" style={{ display: "inline-flex", alignItems: "center", gap: "8px", background: "#B45309", color: "white", border: "3px solid #1A1A2E", borderRadius: "14px", padding: "12px 32px", fontSize: "15px", fontWeight: "900", cursor: "pointer", boxShadow: "4px 4px 0 #1A1A2E" }}>
            {isLastRound ? <><Icon name="trophy" size={16} /> See Final Results</> : <><Icon name="next" size={16} /> Next Round</>}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={arenaStyle}>
      {STYLE_TAG}
      {/* Suppressed for a Class Check-In sitting — the class-level badge (LessonGamesGenerator.tsx's
          renderClassCheckInBadge) is the only floating reconnect button shown then, and it's the
          only one pointing at the right (class, not per-game) join URL. */}
      {inputMode === "phone" && sessionCode && !presetPhoneSession && (
        <PhoneReconnectBadge
          sessionCode={sessionCode} joinUrl={buildJoinUrl(sessionCode)}
          teams={propTeams} connectedTeamIds={connectedTeamIds}
          accent="#92400E" panelBg="linear-gradient(160deg,#FFFFFF,#FEF3C7)" borderColor="#FDE68A"
        />
      )}
      {banner && (
        <div key={banner.key} style={{
          position: "absolute", top: "14px", left: "50%", zIndex: 20, whiteSpace: "nowrap",
          background: banner.kind === "success" ? "#22C55E" : "#B45309",
          border: "3px solid #1A1A2E",
          borderRadius: "14px", padding: "10px 22px", boxShadow: "4px 4px 0 #1A1A2E",
          animation: "bbBannerIn 2.4s ease-in-out forwards",
        }}>
          <span style={{ color: "white", fontWeight: "900", fontSize: "15px", textShadow: "0 1px 3px rgba(0,0,0,0.3)", display: "inline-flex", alignItems: "center", gap: "6px" }}>{banner.text}</span>
        </div>
      )}
      <div style={{ position: "relative", zIndex: 1 }}>
        <BoardHeader />
        <div style={{ textAlign: "center", marginBottom: "6px" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: "6px", padding: "5px 14px", background: "white", border: "2px solid #FDE68A", borderRadius: "999px", fontWeight: "900", fontSize: "13px", color: "#92400E" }}>
            Round {roundNumber + 1} of {totalRounds}
          </span>
        </div>
        <div style={{ maxWidth: "560px", margin: "0 auto 16px", textAlign: "center" }}>
          <div style={{ fontSize: "11px", fontWeight: "800", color: "#92400E", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "4px" }}>This round's word</div>
          <div style={{ background: "white", border: "2px solid #D97706", borderRadius: "12px", padding: "10px 16px", fontSize: "15px", fontWeight: "700", color: "#78350F", position: "relative" }}>
            {currentPrompt?.question}
            <div style={{ position: "absolute", top: "6px", right: "6px" }}>
              <FlagPromptButton gameId="bounty" questionData={currentPrompt} />
            </div>
          </div>
        </div>

        <div style={{ display: "flex", gap: "12px", justifyContent: "center", flexWrap: "wrap", marginBottom: "18px" }}>
          {roundEntries
            .filter(e => !e.resolved && !bounties.some(b => b.originalTeamId === e.teamId && !b.resolved))
            .map(e => (
              e.teamId === cpuRef.current?.id ? (
                <CpuRoundEntryCard key={e.teamId} team={teams.find(t => t.id === e.teamId)} />
              ) : (
                <RoundEntryCard
                  key={e.teamId}
                  entry={e}
                  team={teams.find(t => t.id === e.teamId)}
                  isPhoneMode={inputMode === "phone"}
                  onPost={text => submitRoundEntry(e.teamId, text)}
                  onCorrect={() => resolveRoundCorrect(e.teamId)}
                  onWrong={text => resolveRoundWrong(e.teamId, text)}
                />
              )
            ))}
          {cpuCorrectReveal && (
            <CpuCorrectRevealCard team={teams.find(t => t.id === cpuRef.current?.id)} text={cpuCorrectReveal.text} />
          )}
        </div>

        {bounties.some(b => !b.resolved) && (
          <>
            <div style={{ textAlign: "center", color: "#7F1D1D", fontWeight: "800", fontSize: "13px", marginBottom: "10px", display: "flex", alignItems: "center", justifyContent: "center", gap: "6px" }}>
              <Icon name="sheriffStar" size={14} /> Open bounties
            </div>
            <div style={{ display: "flex", gap: "12px", justifyContent: "center", flexWrap: "wrap", marginBottom: "10px" }}>
              {bounties.filter(b => !b.resolved).map(b => {
                // Solo is its own case, not a variant of the exclusion rule below: the human is
                // the manual-claim button for the ORIGINAL mistake (catching it before the CPU
                // does, missCount === 1), same carve-out claimBounty itself makes. Once the human
                // has actually attempted and failed their own fix, though, they're excluded exactly
                // like everyone else until the CPU's had its turn — same rule as multi-team. The
                // CPU is never a claimableTeams entry — it only ever claims automatically via the
                // steal countdown, through cpuBeginFixAttempt, never through this button.
                const humanExcluded = isSolo && b.missCount > 1 && b.excludedTeamId === propTeams[0]?.id;
                const claimableTeams = isSolo ? (humanExcluded ? [] : [propTeams[0]]) : (() => {
                  const eligible = teams.filter(t => t.id !== b.excludedTeamId);
                  return eligible.length > 0 ? eligible : teams;
                })();
                const isOpenBounty = b.id === openBounty?.id;
                const isCpuFixing = isSolo && !b.resolved && b.claimedBy === cpuRef.current?.id;
                return (
                  <BountyCard
                    key={b.id}
                    bounty={b}
                    team={b.claimedBy !== undefined ? teams.find(t => t.id === b.claimedBy) : undefined}
                    claimableTeams={claimableTeams}
                    cpuSteal={isSolo && isOpenBounty ? { timeLeft: cpuStealTimeLeft, totalSeconds: CPU_STEAL_SECONDS } : undefined}
                    isCpuFixing={isCpuFixing}
                    humanExcluded={humanExcluded}
                    isPhoneMode={inputMode === "phone"}
                    onClaim={teamId => claimBounty(b.id, teamId)}
                    onPostFix={text => { if (b.claimedBy !== undefined) submitBountyFix(b.id, b.claimedBy, text); }}
                    onCorrect={() => resolveBountyCorrect(b.id)}
                    onWrong={text => resolveBountyWrong(b.id, text)}
                    onReveal={b.missCount >= 2 ? () => revealAndClearBounty(b.id) : undefined}
                  />
                );
              })}
            </div>
          </>
        )}

        <div style={{ textAlign: "center", marginTop: "10px" }}>
          <button
            onClick={handleRoundDone}
            disabled={!roundComplete}
            className="bb-btn"
            title={roundComplete ? undefined : "Every bounty has to be cleared first"}
            style={{
              display: "inline-flex", alignItems: "center", gap: "8px",
              background: roundComplete ? "#B45309" : "#D1D5DB", color: "white",
              border: "3px solid #1A1A2E", borderRadius: "14px", padding: "12px 32px",
              fontSize: "15px", fontWeight: "900", cursor: roundComplete ? "pointer" : "not-allowed",
              boxShadow: roundComplete ? "4px 4px 0 #1A1A2E" : "none",
            }}
          >{isLastRound ? <><Icon name="trophy" size={16} /> Finish</> : <><Icon name="next" size={16} /> Next Round</>}</button>
        </div>
      </div>
    </div>
  );
}
