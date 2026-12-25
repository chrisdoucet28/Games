import { useEffect } from "react";
import { Icon } from "./Icon";

// What a logged-out visitor on a phone sees first. It deliberately does not guess who they are: a
// teacher who finds ClassCade on their phone and a student sent here by their teacher both get the
// same two equal choices. Same fixed sky/navy/amber palette as the student page, every colour spelled
// out so a phone's automatic dark mode has nothing to invert.
const INK = "#0C1E3D";
const SKY = "#0369A1";

export function PhoneFrontDoor({ onTeacher, onStudent }: { onTeacher: () => void; onStudent: () => void }) {
  useEffect(() => { document.title = "ClassCade: English Classroom Games and Free Practice"; }, []);

  const door: React.CSSProperties = {
    display: "flex", alignItems: "center", justifyContent: "center", gap: "10px", width: "100%", boxSizing: "border-box",
    minHeight: "60px", borderRadius: "16px", padding: "14px 18px", fontSize: "18px", fontWeight: 900,
    textDecoration: "none", cursor: "pointer", fontFamily: "inherit",
  };

  return (
    <div style={{ minHeight: "100vh", background: "#F0F9FF", fontFamily: "'Segoe UI',system-ui,sans-serif", color: INK }}>
      <div style={{ background: "linear-gradient(160deg,#0C1E3D 0%,#0369A1 45%,#0EA5E9 100%)", padding: "40px 20px 70px", textAlign: "center" }}>
        <Icon name="joystick" size={44} color="#FCD34D" style={{ marginBottom: "6px" }} />
        <h1 style={{ color: "#FFFFFF", fontSize: "32px", fontWeight: 900, margin: "8px 0 0" }}>Class<span style={{ color: "#FCD34D" }}>Cade</span></h1>
        <p style={{ color: "#BAE6FD", fontSize: "15px", lineHeight: 1.55, margin: "12px auto 0", maxWidth: "380px" }}>
          Classroom games and free English practice. Who is using ClassCade today?
        </p>
      </div>

      <div style={{ maxWidth: "460px", margin: "-44px auto 0", padding: "0 16px 56px" }}>
        <div style={{ background: "#FFFFFF", border: `3px solid ${INK}`, borderRadius: "20px", boxShadow: `5px 5px 0 ${INK}`, padding: "18px", display: "flex", flexDirection: "column", gap: "12px" }}>
          <button type="button" onClick={onTeacher} style={{ ...door, background: "linear-gradient(135deg,#F59E0B,#D97706)", color: "#FFFFFF", border: `3px solid ${INK}` }}>
            <Icon name="school" size={22} color="#FFFFFF" /> I'm a teacher
          </button>
          <button type="button" onClick={onStudent} style={{ ...door, background: "#FFFFFF", color: SKY, border: `3px solid ${SKY}` }}>
            <Icon name="person" size={22} /> I'm a student
          </button>
        </div>

        <p style={{ textAlign: "center", fontSize: "13px", color: "#4B5563", margin: "26px 0 10px" }}>No account needed for these:</p>
        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
          <a href="/join" style={{ ...door, minHeight: "50px", fontSize: "16px", background: "#FFFFFF", color: SKY, border: "2px solid #BAE6FD" }}>
            <Icon name="phone" size={20} /> Join a game in class
          </a>
          <a href="/practice" style={{ ...door, minHeight: "50px", fontSize: "16px", background: "#FFFFFF", color: SKY, border: "2px solid #BAE6FD" }}>
            <Icon name="target" size={20} /> Try a practice quiz
          </a>
          <a href="/learn" style={{ ...door, minHeight: "50px", fontSize: "16px", background: "#FFFFFF", color: SKY, border: "2px solid #BAE6FD" }}>
            <Icon name="learn" size={20} /> Browse lessons
          </a>
        </div>

        <div style={{ marginTop: "32px", display: "flex", gap: "14px", justifyContent: "center", flexWrap: "wrap" }}>
          <a href="/privacy" style={{ color: "#6B7280", fontSize: "12px" }}>Privacy Policy</a>
          <a href="/terms" style={{ color: "#6B7280", fontSize: "12px" }}>Terms of Service</a>
        </div>
      </div>
    </div>
  );
}
