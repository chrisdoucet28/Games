import { useEffect, useRef, useState } from "react";
import type { RocketFuelStatePayload, RocketFuelActionPayload } from "../../lib/liveSession";
import { checkOwnSentence } from "../../lib/phoneCheck";
import { TeamIcon } from "../shared/TeamIcon";
import { useSentenceCheck } from "../../hooks/useSentenceCheck";
import { SentenceTip } from "./SentenceTip";

type Props = {
  state: RocketFuelStatePayload;
  teamId: string | number;
  deviceId: string;
  onAction: (payload: RocketFuelActionPayload) => void;
};

// Screen-authoritative, like every other phone view — this never runs its own game logic, just
// renders whatever the screen's latest broadcast says and forwards a submission back as a
// one-shot action. Individual people, not one phone per team: every phone connected, on EVERY
// team at once, works its own prompt independently and privately (promptByDevice is keyed by
// deviceId, a different prompt per phone, dealt out in parallel) — there's no guesser/describer
// split like Hot Seat, since nobody here needs to be shielded from seeing anything, and no team
// has to wait idle for another team's turn to finish. Judging never happens on a phone; the
// teacher reviews every submission afterward on the big screen (see liveSession.ts's Rocket Fuel
// section), so this view's only job is prompt in, sentence out.
export function PhoneRocketFuelView({ state, teamId, deviceId, onAction }: Props) {
  const team = state.roster.find(t => t.id === teamId);
  const myPrompt = state.promptByDevice[deviceId];
  // Each phone runs its OWN clock now, not a shared team pool — see liveSession.ts's Rocket Fuel
  // section for why. Undefined until this device is first dealt a prompt.
  const myTimeLeft = state.timeLeftByDevice[deviceId];

  // Thinking time on the current word. "I'm ready" opens the writing box at once instead of waiting
  // for the screen to confirm it.
  const readingLeft = state.readingLeftByDevice?.[deviceId] ?? 0;
  const [readyTapped, setReadyTapped] = useState(false);
  const hasPrompt = !!myPrompt;
  useEffect(() => { if (!hasPrompt) setReadyTapped(false); }, [hasPrompt]);
  const thinking = readingLeft > 0 && !readyTapped;

  const [draft, setDraft] = useState("");
  const { tipFor, trySend, sendAnyway } = useSentenceCheck();
  // Owns the "Sent!" screen's whole lifetime, independent of whether the new prompt has arrived
  // yet — bonus starts null (not known yet) and fills in once the screen's broadcast carries it,
  // which is what actually triggers moving on (see the effects below). Also what stops a
  // double-tap from submitting the same prompt twice.
  const [submitted, setSubmitted] = useState<{ bonus: number | null } | null>(null);
  // The bonus "key" (see liveSession.ts's lastBonusByDevice) current at the moment of submission
  // — only a LATER key means a genuinely new bonus arrived, not a stale/repeated broadcast.
  const bonusKeyAtSubmitRef = useRef(0);

  useEffect(() => {
    // A genuinely new prompt arrived (different question text) — clear the draft so the input
    // box reopens fresh rather than carrying over the last prompt's leftovers.
    setDraft("");
  }, [myPrompt?.question]);

  useEffect(() => {
    if (!submitted || submitted.bonus !== null) return;
    const entry = state.lastBonusByDevice[deviceId];
    if (entry && entry.key !== bonusKeyAtSubmitRef.current) setSubmitted({ bonus: entry.amount });
  }, [state.lastBonusByDevice, submitted, deviceId]);

  useEffect(() => {
    if (!submitted) return;
    // Once the bonus is known, hold the "Sent!" screen a beat so it's actually readable before
    // moving on to the next prompt. If it never arrives (lost connection, teacher ended the turn
    // mid-flight), don't get stuck showing "Sent!" forever — fall through after a few seconds
    // either way.
    const t = setTimeout(() => setSubmitted(null), submitted.bonus !== null ? 1400 : 3000);
    return () => clearTimeout(t);
  }, [submitted]);

  const wrapStyle: React.CSSProperties = {
    minHeight: "100vh", padding: "24px 20px", fontFamily: "'Segoe UI',system-ui,sans-serif", color: "white",
    background: "radial-gradient(ellipse at 50% 105%,#4338CA 0%,#1E1B4B 45%,#030014 100%)",
  };

  if (state.phase === "final") {
    return (
      <div style={{ ...wrapStyle, textAlign: "center", display: "flex", flexDirection: "column", justifyContent: "center" }}>
        <div style={{ fontSize: "56px", marginBottom: "12px" }}>🚀</div>
        <div style={{ fontWeight: "900", fontSize: "24px", color: "#A5B4FC" }}>Thanks for playing!</div>
        <div style={{ color: "#C7D2FE", fontSize: "16px", marginTop: "10px" }}>Check the big screen for the launch!</div>
      </div>
    );
  }

  // Just submitted — shown regardless of whether the screen's already dealt the next prompt (see
  // the effects above for why this has its own independent lifetime), so checked first.
  if (submitted) {
    return (
      <div style={{ ...wrapStyle, textAlign: "center", display: "flex", flexDirection: "column", justifyContent: "center" }}>
        <div style={{ fontSize: "52px", marginBottom: "12px" }}>✅</div>
        <div style={{ fontWeight: "900", fontSize: "22px", color: "#A5B4FC", marginBottom: "10px" }}>Sent!</div>
        {submitted.bonus !== null && submitted.bonus > 0 ? (
          <div style={{ fontSize: "22px", fontWeight: "900", color: "#5EEAD4", marginTop: "6px" }}>⏱️ +{submitted.bonus}s bonus!</div>
        ) : (
          // Covers both "bonus not known yet" (null) and "this one just happened to be 0" — a
          // 0-second bonus is the same as no bonus from the student's point of view, so it gets
          // the same neutral message rather than a "+0s bonus!" that reads like a glitch.
          <div style={{ color: "#C7D2FE", fontSize: "15px" }}>Getting your next word…</div>
        )}
      </div>
    );
  }

  // A prompt is currently assigned to THIS phone — the next most important thing to show.
  if (myPrompt) {
    const text = draft.trim();
    const problem = checkOwnSentence(text, myPrompt.needs);
    const send = () => {
      bonusKeyAtSubmitRef.current = state.lastBonusByDevice[deviceId]?.key ?? 0;
      onAction({ teamId, deviceId, action: "submit", text });
      setSubmitted({ bonus: null });
      setReadyTapped(false);
    };
    const skipButton = (
      <button
        onClick={() => { setReadyTapped(false); onAction({ teamId, deviceId, action: "skip", question: myPrompt.question }); }}
        style={{ width: "100%", background: "rgba(255,255,255,0.1)", color: "#C7D2FE", border: "2px solid #A5B4FC55", borderRadius: "14px", padding: "14px", marginTop: "14px", fontSize: "16px", fontWeight: "700", fontFamily: "inherit", cursor: "pointer" }}
      >
        Skip this word
      </button>
    );
    return (
      <div style={wrapStyle}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "16px" }}>
          <span style={{ fontWeight: "900", fontSize: "18px" }}><TeamIcon team={team} size={20} /> {team?.name}</span>
          {thinking ? (
            <span style={{ background: "#FCD34D", color: "#1E1B4B", borderRadius: "10px", padding: "5px 11px", fontSize: "14px", fontWeight: "900" }}>
              📖 Think: {readingLeft}s
            </span>
          ) : myTimeLeft !== undefined && (
            <span style={{ display: "inline-flex", alignItems: "center", gap: "5px", background: "rgba(0,0,0,0.3)", border: "1.5px solid #A5B4FC66", borderRadius: "10px", padding: "5px 11px", fontSize: "14px", fontWeight: "900", color: myTimeLeft > 20 ? "#A5B4FC" : "#FCA5A5" }}>
              ⏱️ {myTimeLeft}s
            </span>
          )}
        </div>
        <div style={{ background: "linear-gradient(160deg,#1E1B4B,#0B0B2E)", border: "4px solid #4338CA", borderRadius: "24px", padding: "26px 18px", textAlign: "center", marginBottom: "18px", boxShadow: "0 0 36px rgba(67,56,202,0.4)" }}>
          <div style={{ color: "#A5B4FC", fontWeight: "800", fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.03em", marginBottom: "12px" }}>Use this word in a sentence</div>
          <div style={{ background: "rgba(0,0,0,0.4)", borderRadius: "18px", border: "3px solid #4338CA55", padding: "20px 12px", color: "#E0E7FF", fontWeight: "900", fontSize: "clamp(28px,10vw,40px)", lineHeight: 1.2, overflowWrap: "anywhere" }}>
            {myPrompt.topic && <div style={{ color: "#FDE68A", fontSize: "15px", lineHeight: 1.3, marginBottom: "6px" }}>{myPrompt.topic}</div>}
            {myPrompt.question}
            {myPrompt.note && <div style={{ color: "#C7D2FE", fontSize: "14px", fontWeight: "700", lineHeight: 1.35, marginTop: "8px" }}>{myPrompt.note}</div>}
          </div>
        </div>
        {thinking ? (
          <div style={{ textAlign: "center" }}>
            <div style={{ fontWeight: "900", fontSize: "20px", marginBottom: "6px" }}>Think of your sentence 💭</div>
            <div style={{ color: "#C7D2FE", fontSize: "15px", fontWeight: "600", marginBottom: "18px" }}>You can write in {readingLeft} seconds.</div>
            <button
              onClick={() => { setReadyTapped(true); onAction({ teamId, deviceId, action: "ready" }); }}
              style={{ width: "100%", background: "linear-gradient(135deg,#4338CA,#6366F1)", color: "white", border: "none", borderRadius: "16px", padding: "20px", fontSize: "19px", fontWeight: "900", cursor: "pointer" }}
            >
              I'm ready ✏️
            </button>
            {skipButton}
          </div>
        ) : (<>
        <textarea
          value={draft}
          onChange={e => setDraft(e.target.value)}
          maxLength={300}
          rows={4}
          placeholder="Type your sentence…"
          style={{ width: "100%", boxSizing: "border-box", border: "2px solid #4338CA66", borderRadius: "14px", padding: "14px 14px", fontSize: "18px", fontFamily: "inherit", resize: "vertical", marginBottom: "14px" }}
        />
        <SentenceTip tip={text ? tipFor(myPrompt.question, problem) : null} onSendAnyway={() => sendAnyway(send)} />
        <button
          onClick={() => { if (text) trySend(myPrompt.question, problem, send); }}
          disabled={!text}
          style={{
            width: "100%", background: !text ? "#4B5563" : "linear-gradient(135deg,#4338CA,#6366F1)", color: "white", border: "none",
            borderRadius: "16px", padding: "20px", fontSize: "19px", fontWeight: "900", cursor: !text ? "not-allowed" : "pointer",
          }}
        >
          Submit ⛽
        </button>
        {skipButton}
        <div style={{ textAlign: "center", color: "#C7D2FE99", fontSize: "13px", fontWeight: "600", marginTop: "12px" }}>
          Your teacher checks these after the turn — no rush, just do your best.
        </div>
        </>)}
      </div>
    );
  }

  // This device's own clock ran out — distinct from the team's turn being over, since teammates
  // on their own slower (or bonus-extended) clocks might still be going. Only true mid-turn:
  // once the whole team's turn actually ends, the screen clears every device's clock back to
  // undefined (see clearPromptsForTeam), which falls through to the generic view below instead.
  if (myTimeLeft !== undefined && myTimeLeft <= 0) {
    return (
      <div style={{ ...wrapStyle, textAlign: "center", display: "flex", flexDirection: "column", justifyContent: "center" }}>
        <div style={{ fontSize: "48px", marginBottom: "12px" }}>⏰</div>
        <div style={{ fontWeight: "900", fontSize: "20px", color: "#A5B4FC", marginBottom: "10px" }}>Time's up for you!</div>
        <div style={{ color: "#C7D2FE", fontSize: "15px", lineHeight: 1.5 }}>Nice work — the rest of your team might still be going. Hang tight.</div>
      </div>
    );
  }

  // No prompt assigned to this phone right now. Every team plays at once now, so there's no
  // "some other team's turn" case to show anymore — if the game's already under way (phase
  // "turn") and this phone has no prompt, the round it was part of has just ended and every
  // team's phones lose their prompts together (see RocketFuelGame.tsx's endTurn), so it's always
  // "the teacher's reviewing now," never "wait for someone else." The only other case is the game
  // not having started yet (phase "lobby").
  const roundInProgress = state.phase === "turn";
  return (
    <div style={{ ...wrapStyle, textAlign: "center", display: "flex", flexDirection: "column", justifyContent: "center" }}>
      <div style={{ fontSize: "26px", marginBottom: "6px" }}><TeamIcon team={team} size={26} /></div>
      <div style={{ fontWeight: "900", fontSize: "20px", marginBottom: "20px" }}>{team?.name}</div>
      <div style={{ fontSize: "44px", marginBottom: "10px" }}>{roundInProgress ? "📋" : "🚀"}</div>
      <div style={{ fontWeight: "800", fontSize: "18px", color: "#A5B4FC", marginBottom: "22px" }}>
        {roundInProgress
          ? "Nice work! Your teacher's checking everyone's answers now."
          : "Get ready — waiting for the game to start…"}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: "8px", maxWidth: "320px", margin: "0 auto", width: "100%" }}>
        {state.roster.map(t => (
          <div key={t.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "rgba(255,255,255,0.06)", border: "1.5px solid rgba(255,255,255,0.15)", borderRadius: "12px", padding: "10px 14px" }}>
            <span style={{ fontSize: "15px", fontWeight: "700" }}><TeamIcon team={t} /> {t.name}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
