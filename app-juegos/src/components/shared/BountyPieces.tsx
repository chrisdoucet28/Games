import { useState } from "react";
import type { Bounty } from "../../lib/liveSession";
import type { GameProps } from "../../types";
import { bountyValue, CPU_CORRECT_REVEAL_MS } from "./bountyValues";
import { Icon } from "./Icon";
import { TeamIcon } from "./TeamIcon";
import { TurnTimerBar } from "./TurnTimerBar";

// What Bounty Board looks like: used by the classroom game and by the solo game (solo/SoloBounty.tsx).
export function BountyStyles() {
  return (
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
}

// A hand-painted wooden "Bounty Board" header — parchment posters pinned to a saloon board, not a
// kitchen or courtroom, so this game reads as its own place the moment it opens.
export function BoardHeader() {
  return (
    <div style={{ maxWidth: "700px", margin: "0 auto 16px", borderRadius: "10px", overflow: "hidden", boxShadow: "0 6px 18px rgba(120,53,15,0.25)" }}>
      <div style={{ height: "10px", background: "repeating-linear-gradient(90deg,#78350F 0 10px,#92400E 10px 20px)" }} />
      <div style={{ background: "linear-gradient(180deg,#F5E6C8,#EBD9AE)", padding: "8px 16px", textAlign: "center", border: "2px solid #78350F", borderTop: "none" }}>
        <span style={{ fontWeight: "900", fontSize: "14px", color: "#78350F", letterSpacing: "0.03em", display: "inline-flex", alignItems: "center", gap: "6px" }}><Icon name="sheriffStar" size={14} /> BOUNTY BOARD</span>
      </div>
    </div>
  );
}

// Hand-in-to-the-teacher mode only: teams write their sentence down (still a writing game), tell it
// to the teacher, and the teacher types what the team wrote so the WHOLE class can read it on the
// board, and only then rules right or wrong — the same order typing mode already gets for free
// (the phone's submission is on screen before Correct/Wrong appear). Posting an empty field is
// blocked so a wrong answer never becomes a bounty with nothing for the next team to correct.
export function PostToBoardPrompt({ value, onChange, onPost, placeholder }: { value: string; onChange: (text: string) => void; onPost: () => void; placeholder: string }) {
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

// Solo only — the CPU's own round entry, alongside the human's RoundEntryCard. Purely a "writing"
// poster with no interaction: resolution happens automatically (see the effect in the main
// component, right after resolveRoundWrong) via a hidden dice roll, never a teacher click, since
// there's no real CPU sentence for anyone to judge — just a wait, then this card disappears the
// same way a resolved human entry does (correct) or turns into a real bounty (wrong).
export function CpuRoundEntryCard({ team }: { team: GameProps["teams"][number] | undefined }) {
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
export function CpuCorrectRevealCard({ team, text }: { team: GameProps["teams"][number] | undefined; text: string }) {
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
export function BountyCard({ bounty, team, claimableTeams, isPhoneMode, onClaim, onPostFix, onCorrect, onWrong, onReveal, cpuSteal, isCpuFixing, humanExcluded, children }: {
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
  cpuSteal?: { name: string; timeLeft: number; totalSeconds: number };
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
  // The solo game only: its own button to claim the bounty, and the box where the student types the fix.
  children?: React.ReactNode;
}) {
  const [draft, setDraft] = useState("");
  const claimed = bounty.claimedBy !== undefined;
  const ready = claimed && (bounty.fixText ?? "").trim() !== "";

  return (
    <div style={{
      position: "relative", width: "400px", maxWidth: "100%", boxSizing: "border-box", background: "linear-gradient(160deg,#FFFBEB,#F5DEB3)", border: "6px double #7F1D1D",
      borderRadius: "10px", padding: "16px", textAlign: "center", animation: "bbPosterIn 0.4s ease-out",
      boxShadow: "0 4px 16px rgba(127,29,29,0.22)",
    }}>
      <div style={{ fontSize: "36px", fontWeight: "900", color: "#7F1D1D", letterSpacing: "0.12em", lineHeight: 1 }}>WANTED</div>
      <div style={{ fontSize: "16px", fontWeight: "800", color: "#7F1D1D", margin: "4px 0 10px" }}>Fix this sentence!</div>
      <div style={{ background: "white", border: "2px dashed #B91C1C", borderRadius: "8px", padding: "12px 10px", margin: "0 0 8px", fontSize: "24px", fontWeight: "800", lineHeight: 1.3, color: "#7F1D1D" }}>
        “{bounty.wrongText}”
      </div>
      <div style={{ fontWeight: "900", fontSize: "30px", color: "#B91C1C", marginBottom: "10px", animation: bounty.missCount >= 2 ? "bbUrgentPulse 1s ease-in-out infinite" : "none" }}>{bountyValue(bounty.value)}</div>

      {!claimed ? children ? children : (
        isPhoneMode ? (
          <div style={{ fontSize: "11px", fontWeight: "700", color: "#991B1B", padding: "6px 0" }}>Waiting for a team to claim on their phone…</div>
        ) : (
          <>
            {claimableTeams.length > 0 ? (
              <div style={{ display: "flex", gap: "4px", justifyContent: "center", flexWrap: "wrap" }}>
                {claimableTeams.map(t => (
                  <button key={t.id} onClick={() => onClaim(t.id)} className="bb-btn" style={{ background: t.color.bg, color: "white", border: "none", borderRadius: "8px", padding: "9px 16px", fontSize: "11px", fontWeight: "800", cursor: "pointer" }}><TeamIcon team={t} color="white" /> {t.name}</button>
                ))}
              </div>
            ) : !cpuSteal ? (
              <div style={{ fontSize: "11px", fontWeight: "700", color: "#991B1B", padding: "6px 0" }}>No eligible team yet</div>
            ) : null}
            {humanExcluded && (
              <div style={{ fontSize: "10.5px", fontWeight: "700", color: "#991B1B", padding: "4px 0 0" }}>You just tried. Another player goes first now.</div>
            )}
            {cpuSteal && (
              <div style={{ marginTop: claimableTeams.length > 0 ? "8px" : 0 }}>
                <div style={{ fontSize: "10px", fontWeight: "800", color: "#991B1B", marginBottom: "4px" }}><Icon name="robot" size={10} /> {cpuSteal.name} wants to fix it…</div>
                <TurnTimerBar timeLeft={cpuSteal.timeLeft} totalSeconds={cpuSteal.totalSeconds} />
              </div>
            )}
          </>
        )
      ) : (
        <>
          <div style={{ fontSize: "17px", fontWeight: "800", color: team?.color.dark ?? "#7F1D1D", marginBottom: "6px" }}><TeamIcon team={team} /> {team?.name === "You" ? "You are" : `${team?.name} is`} fixing it</div>
          {children ? children : isCpuFixing ? (
            <div style={{ fontSize: "11px", fontWeight: "700", color: "#991B1B", padding: "6px 0", display: "inline-flex", alignItems: "center", gap: "4px" }}>
              <Icon name="robot" size={11} style={{ animation: "bbCpuThinkPulse 1.1s ease-in-out infinite" }} /> Trying to fix it…
            </div>
          ) : !ready ? (
            isPhoneMode
              ? <div style={{ fontSize: "11px", fontWeight: "700", color: "#991B1B", padding: "4px 0", display: "inline-flex", alignItems: "center", gap: "4px" }}><Icon name="pencil" size={11} /> Typing a fix…</div>
              : <PostToBoardPrompt value={draft} onChange={setDraft} onPost={() => onPostFix(draft.trim())} placeholder="Type the fixed sentence they wrote, so the class can read it…" />
          ) : (
            <>
              <div style={{ background: "white", border: "2px solid #22C55E", borderRadius: "8px", padding: "10px", margin: "0 0 8px", fontSize: "22px", fontWeight: "800", color: "#7F1D1D", lineHeight: 1.35 }}>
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

