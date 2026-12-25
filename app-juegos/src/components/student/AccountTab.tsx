import { useState } from "react";
import { sendPasswordLink, type StudentLogin } from "../../lib/studentSettings";
import { supabase } from "../../lib/supabaseClient";

// The student's own settings: login, password, privacy, log out, and switching to a teacher account.
const SKY = "#0369A1";
const MUTED = "#4B5563";

export function AccountTab({ login, cardStyle, onSwitchToTeacher, switchError }: {
  login: StudentLogin | null; cardStyle: React.CSSProperties; onSwitchToTeacher: () => void; switchError: string;
}) {
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const changePassword = async () => {
    if (!login) return;
    setBusy(true);
    setMessage(null);
    try {
      await sendPasswordLink(login.email);
      setMessage({ ok: true, text: `We sent a link to ${login.email}. Open it to choose a new password.` });
    } catch {
      setMessage({ ok: false, text: "Couldn't send the email. Wait a minute and try again." });
    } finally {
      setBusy(false);
    }
  };

  const title: React.CSSProperties = { fontWeight: 900, fontSize: "18px", margin: "0 0 10px" };
  const button: React.CSSProperties = { background: "#FFFFFF", color: SKY, border: `2px solid ${SKY}`, borderRadius: "12px", padding: "11px 16px", fontSize: "14px", fontWeight: 900, cursor: "pointer", fontFamily: "inherit" };

  return (
    <>
      <div style={cardStyle}>
        <h2 style={title}>Login</h2>
        <div style={{ fontSize: "14px", color: MUTED, marginBottom: "12px", overflowWrap: "anywhere" }}>
          {login ? <>Your email: <strong>{login.email}</strong>{!login.hasPassword && ". You log in with Google."}</> : "Loading…"}
        </div>
        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
          {login?.hasPassword && <button type="button" disabled={busy} onClick={changePassword} style={button}>{busy ? "Sending…" : "Change password"}</button>}
          <button type="button" onClick={() => supabase.auth.signOut()} style={button}>Log out</button>
        </div>
        {message && <div role={message.ok ? "status" : "alert"} style={{ marginTop: "12px", borderRadius: "10px", padding: "10px 12px", fontSize: "14px", lineHeight: 1.45, background: message.ok ? "#DCFCE7" : "#FEE2E2", color: message.ok ? "#166534" : "#991B1B" }}>{message.text}</div>}
      </div>

      <div style={cardStyle}>
        <h2 style={title}>What your teacher can see</h2>
        <p style={{ margin: 0, fontSize: "14px", lineHeight: 1.55, color: MUTED }}>
          Only the name you typed when you joined the class. They can't see your email, quiz or solo game scores, XP or badges. If they suggest a topic, they see how many students finished it, but not who.
        </p>
        <p style={{ margin: "10px 0 0", fontSize: "14px" }}><a href="/privacy" style={{ color: SKY, fontWeight: 800 }}>Privacy Policy, and how to delete your account</a></p>
      </div>

      <div style={cardStyle}>
        <h2 style={title}>Are you a teacher?</h2>
        <p style={{ margin: "0 0 12px", fontSize: "14px", lineHeight: 1.5, color: MUTED }}>This is a student account. Switch it if you want to run games with a class.</p>
        <button type="button" onClick={() => { if (window.confirm("Switch this account to a teacher account? You will leave the classes you joined.")) onSwitchToTeacher(); }} style={button}>Switch to a teacher account</button>
        {switchError && <div role="alert" style={{ color: "#991B1B", fontSize: "14px", marginTop: "8px" }}>{switchError}</div>}
      </div>
    </>
  );
}
