import { useCallback, useEffect, useRef, useState } from "react";
import { getMyClasses } from "../../lib/classMembership";
import { getStudentLogin, saveStudentSettings } from "../../lib/studentSettings";
import { MAX_SENT, sendSentences, type OwnSentence } from "../../lib/studentSentences";
import { Icon } from "../shared/Icon";
import { bigButton } from "./soloStyles";

// On the result page of a solo game, for a student whose teacher has approved them in a class. The first time
// it asks; after a yes, sentences go by themselves. Students were told that teachers see only their name, so
// nothing is ever sent without that yes. It can be changed in the Account tab.
type State = "hidden" | "ask" | "sending" | "sent" | "failed" | "no";

export function SendToTeacher({ sentences }: { sentences: OwnSentence[] }) {
  const [state, setState] = useState<State>("hidden");
  const [sent, setSent] = useState(0);
  const [saveFailed, setSaveFailed] = useState(false);
  const started = useRef(false);

  const send = useCallback(async () => {
    setState("sending");
    try {
      const n = await sendSentences(sentences);
      setSent(n);
      setState(n > 0 ? "sent" : "hidden");
    } catch (err) {
      console.error("Couldn't send the sentences", err);
      setState("failed");
    }
  }, [sentences]);

  useEffect(() => {
    if (started.current || sentences.length === 0) return;
    started.current = true;
    (async () => {
      const [classes, login] = await Promise.all([getMyClasses(), getStudentLogin()]);
      if (!login || !classes.some(c => c.status === "approved") || login.settings.shareSentences === false) return;
      if (login.settings.shareSentences) await send(); else setState("ask");
    })().catch(() => { /* No connection: the game's result matters more than this. */ });
  }, [sentences, send]);

  const answer = (yes: boolean) => {
    setSaveFailed(false);
    saveStudentSettings({ shareSentences: yes }).catch(() => setSaveFailed(true));
    if (yes) void send(); else setState("no");
  };

  if (state === "hidden") return null;
  const n = Math.min(sentences.length, MAX_SENT);
  const text: React.CSSProperties = { margin: "4px 0 0", fontSize: 15, lineHeight: 1.45, color: "#374151" };
  return (
    <div role="status" style={{ border: "3px solid #0369A1", background: "#F0F9FF", borderRadius: 16, padding: "14px 14px 16px", margin: "0 0 18px" }}>
      {state === "ask" && <>
        <div style={{ fontWeight: 900, fontSize: 18 }}>Show your sentences to your teacher?</div>
        <p style={text}>Your teacher can read the sentences you make in solo games and send you a better version. Your score doesn't change.</p>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, margin: "12px 0 8px" }}>
          <button type="button" onClick={() => answer(true)} style={bigButton("#86EFAC")}>Yes, send</button>
          <button type="button" onClick={() => answer(false)} style={bigButton("#FFFFFF")}>No, thanks</button>
        </div>
        <div style={{ fontSize: 13, color: "#4B5563" }}>We ask once. You can change it in your Account tab.</div>
      </>}
      {state === "sending" && <div style={{ fontWeight: 800 }}>Sending {n === 1 ? "1 sentence" : `${n} sentences`} to your teacher…</div>}
      {state === "sent" && <><div style={{ fontWeight: 900, fontSize: 17, color: "#15803D" }}><Icon name="check" size={16} /> {sent === 1 ? "1 sentence" : `${sent} sentences`} sent to your teacher</div><p style={text}>Their notes will be on your home page.</p></>}
      {state === "failed" && <><div style={{ fontWeight: 900, marginBottom: 8 }}>Your sentences weren't sent.</div><button type="button" onClick={() => void send()} style={bigButton("#FCD34D")}>Try again</button></>}
      {state === "no" && <div style={{ fontWeight: 800 }}>OK, we won't send them. You can change this in your Account tab.</div>}
      {saveFailed && <p style={text}>We couldn't save your choice, so we may ask again.</p>}
    </div>
  );
}
