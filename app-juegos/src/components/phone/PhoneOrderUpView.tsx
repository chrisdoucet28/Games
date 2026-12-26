import { useState } from "react";
import { checkOrderSentence } from "../../lib/phoneCheck";
import { TeamIcon } from "../shared/TeamIcon";
import { useSentenceCheck } from "../../hooks/useSentenceCheck";
import { SentenceTip } from "./SentenceTip";
import { OrderUpItem } from "../shared/OrderUpItem";
import type { OrderUpStatePayload, OrderUpActionPayload, OrderUpTicketInfo } from "../../lib/liveSession";

type Props = {
  state: OrderUpStatePayload;
  teamId: string | number;
  onAction: (payload: OrderUpActionPayload) => void;
  // Set when a student plays alone (OrderUpGame with selfPlay): the game checks the sentence instead of a teacher.
  solo?: {
    problem: { ticketId: number; text: string } | null;
    example: (ticket: OrderUpTicketInfo) => string | undefined;
    onRelease: (ticketId: number) => void;
    onSkip: (ticketId: number) => void;
  };
};

const quiet: React.CSSProperties = { background: "none", color: "#4B5563", border: "1px solid #D1D5DB", borderRadius: "10px", minHeight: "40px", padding: "8px 12px", fontSize: "15px", fontWeight: 700, fontFamily: "inherit", cursor: "pointer" };

// Screen-authoritative, like PhoneHotSeatView — this view never generates its own tickets or runs
// its own timers, it just renders whatever the screen's latest broadcast says and forwards a claim
// tap back as a one-shot action. Unlike every other phone-mode game, several teams (including this
// one) can be simultaneously "active" here — there's no single "my turn" concept, just an ever-
// changing shared board every connected phone renders its own claimed-vs-open view off of.
export function PhoneOrderUpView({ state, teamId, onAction, solo }: Props) {
  const team = state.roster.find(t => t.id === teamId);
  const { tipFor, trySend, sendAnyway } = useSentenceCheck();
  // Keyed by ticket id, not a single value — a team can hold several claimed tickets at once.
  // Local edits shadow the broadcast value until submitted; a reconnecting phone naturally
  // prefills from the ticket's own submittedSentence, so no sync effect is needed.
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [exampleFor, setExampleFor] = useState<number | null>(null);

  const wrapStyle: React.CSSProperties = solo ? { fontFamily: "inherit", color: "#831843" } : {
    minHeight: "100vh", padding: "20px 18px", fontFamily: "'Segoe UI',system-ui,sans-serif", color: "#831843",
    background: "radial-gradient(ellipse at 50% -10%,#FFE4E6 0%,#FFF1F2 60%,#FFFFFF 100%)",
  };

  if (state.phase === "final") {
    return (
      <div style={{ ...wrapStyle, textAlign: "center", display: "flex", flexDirection: "column", justifyContent: "center" }}>
        <div style={{ fontSize: "44px", marginBottom: "10px" }}>🔔</div>
        <div style={{ fontWeight: "900", fontSize: "20px", color: "#BE185D" }}>Kitchen's closed!</div>
        <div style={{ color: "#9D174D", fontSize: "14px", marginTop: "8px" }}>Check the big screen for final results.</div>
      </div>
    );
  }

  if (state.phase === "lobby") {
    return (
      <div style={{ ...wrapStyle, textAlign: "center", display: "flex", flexDirection: "column", justifyContent: "center" }}>
        <div style={{ fontSize: "36px", marginBottom: "6px" }}><TeamIcon team={team} size={36} /></div>
        <div style={{ fontWeight: "900", fontSize: "18px", color: "#BE185D", marginBottom: "8px" }}>You're in as {team?.name}!</div>
        <div style={{ color: "#9D174D", fontSize: "14px", lineHeight: 1.6 }}>Get ready — waiting for your teacher to open the diner…</div>
      </div>
    );
  }

  const myTickets = state.tickets.filter(t => t.claimedBy === teamId);
  const openTickets = state.tickets.filter(t => t.claimedBy === undefined);

  return (
    <div style={wrapStyle}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "14px" }}>
        <span style={{ fontWeight: "900", fontSize: "18px" }}><TeamIcon team={team} /> {team?.name}</span>
        <span style={{ fontSize: "16px", fontWeight: "800", color: "#BE185D" }}>{state.scores[String(teamId)] ?? 0} pts</span>
      </div>

      {myTickets.length > 0 && (
        <div style={{ marginBottom: "18px" }}>
          <div style={{ fontSize: "16px", fontWeight: "800", color: "#BE185D", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "8px" }}>Your claimed orders</div>
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {myTickets.map(t => {
              const value = drafts[t.id] ?? t.submittedSentence ?? "";
              const send = () => onAction({ teamId, action: "submitSentence", ticketId: t.id, sentence: value.trim() });
              const problem = solo ? null : checkOrderSentence(value, t.items);
              const isBeingJudged = state.judgingTicketId === t.id;
              const submitted = t.submittedSentence !== undefined && t.submittedSentence === value;
              return (
                <div key={t.id} style={{ background: "white", border: "2px solid #BE185D", borderRadius: "14px", padding: "10px 12px" }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "6px" }}>
                    <span style={{ fontSize: "32px" }}>{t.customerEmoji}</span>
                    <span style={{ fontSize: "16px", fontWeight: "800", color: t.secondsLeft <= t.totalSeconds * 0.25 ? "#EF4444" : "#9D174D" }}>⏱️ {t.secondsLeft}s</span>
                  </div>
                  <div style={{ marginBottom: "8px" }}>{t.items.map((item, i) => <OrderUpItem key={i} item={item} />)}</div>
                  {isBeingJudged ? (
                    <>
                      {/* The actual submitted text, not `value` — once judging has opened, any
                          further local edit is just a draft for the *next* attempt (if this one's
                          marked Wrong) and must never be shown as "what your teacher is reading,"
                          which is specifically the text that was submitted before they opened it. */}
                      <div style={{ background: "#FEF9C3", border: "1px solid #FDE68A", borderRadius: "8px", padding: "8px 10px", fontSize: "16px", fontWeight: "700", color: "#854D0E" }}>
                        {t.submittedSentence || "(nothing submitted)"}
                      </div>
                      <div style={{ fontSize: "16px", color: "#9D174D", marginTop: "6px" }}>👀 Your teacher is reading this now.</div>
                    </>
                  ) : (
                    <>
                      <textarea
                        value={value}
                        onChange={e => setDrafts(prev => ({ ...prev, [t.id]: e.target.value }))}
                        maxLength={300}
                        rows={2}
                        aria-label="Your sentence"
                        autoFocus={!!solo}
                        {...(solo ? { autoCorrect: "off", spellCheck: false } : {})}
                        placeholder="Type your sentence…"
                        style={{ width: "100%", boxSizing: "border-box", border: "1px solid #FBCFE8", borderRadius: "8px", padding: "6px 8px", fontSize: "16px", fontFamily: "inherit", resize: "vertical" }}
                      />
                      <SentenceTip tip={value.trim() ? tipFor(String(t.id), problem) : null} onSendAnyway={() => sendAnyway(send)} />
                      {solo?.problem?.ticketId === t.id && <div role="status" style={{ fontSize: "15px", fontWeight: 800, color: "#B45309", margin: "4px 0" }}>{solo.problem.text}</div>}
                      {solo && exampleFor === t.id && <div style={{ fontSize: "15px", fontWeight: 700, color: "#15803D", margin: "4px 0" }}>{solo.example(t)}</div>}
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", flexWrap: "wrap", gap: "8px", marginTop: "6px" }}>
                        {solo && <button type="button" onClick={() => solo.onRelease(t.id)} style={quiet}>Give it back</button>}
                        {solo?.example(t) && exampleFor !== t.id && <button type="button" onClick={() => setExampleFor(t.id)} style={quiet}>See an example</button>}
                        {submitted && <span style={{ fontSize: "16px", fontWeight: "800", color: "#22C55E" }}>✅ Submitted</span>}
                        <button
                          onClick={() => (solo ? send() : trySend(String(t.id), problem, send))}
                          disabled={value.trim() === ""}
                          style={{
                            background: value.trim() === "" ? "#D1D5DB" : "linear-gradient(135deg,#BE185D,#F43F5E)", color: "white", border: "none",
                            borderRadius: "8px", padding: "10px 20px", fontSize: "16px", fontWeight: "800",
                            cursor: value.trim() === "" ? "not-allowed" : "pointer",
                          }}
                        >{solo ? "Serve" : "Submit"}</button>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div style={{ fontSize: "16px", fontWeight: "800", color: "#9D174D", textTransform: "uppercase", letterSpacing: "0.02em", marginBottom: "8px" }}>Tap a customer to claim it</div>
      {openTickets.length === 0 ? (
        <div style={{ fontSize: "16px", color: "#9D174D", opacity: 0.7, padding: "8px 0" }}>No open orders right now.</div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          {openTickets.map(t => (
            <div key={t.id} style={{ display: "flex", flexDirection: "column" }}>
            <button
              type="button"
              onClick={() => onAction({ teamId, action: "claimTicket", ticketId: t.id })}
              style={{ background: "white", border: "1.5px dashed #FBCFE8", borderRadius: "14px", padding: "10px 12px", textAlign: "left", cursor: "pointer" }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "6px" }}>
                <span style={{ fontSize: "32px" }}>{t.customerEmoji}</span>
                <span style={{ fontSize: "16px", fontWeight: "800", color: "#F43F5E" }}>Claim!</span>
              </div>
              <div>{t.items.map((item, i) => <OrderUpItem key={i} item={item} />)}</div>
            </button>
            {solo && <button type="button" onClick={() => solo.onSkip(t.id)} style={{ ...quiet, border: "none", alignSelf: "flex-end" }}>Skip this customer</button>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
