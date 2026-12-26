import { useEffect } from "react";
import { setMetaDescription } from "../../lib/pageMeta";
import { BADGES } from "../../data/studentRewards";
import { isStudentSide, rememberStudentSide } from "../../lib/studentSide";
import { Icon } from "../shared/Icon";

// The logged-out front door for students: what a phone visitor lands on, and what /students shows on
// any device. Teachers keep the big games homepage (a link at the bottom gets them there). Same fixed
// sky/navy/amber palette as the other public screens, with every colour spelled out so a phone's
// automatic dark mode has nothing to invert.
const INK = "#0C1E3D";
const SKY = "#0369A1";

export function StudentLanding({ onAuth, onTeacherSite }: { onAuth: () => void; onTeacherSite: () => void }) {
  useEffect(() => {
    if (!isStudentSide()) rememberStudentSide();
    document.title = "ClassCade for Students: Free English Practice, Lessons and Badges";
    setMetaDescription("Practice English on your phone for free: games, quick quizzes, short lessons from A1 to C1, daily streaks and badges. Make a free student account to save your progress.");
  }, []);

  const door: React.CSSProperties = {
    display: "flex", alignItems: "center", justifyContent: "center", gap: "10px", width: "100%", boxSizing: "border-box",
    minHeight: "56px", borderRadius: "16px", padding: "14px 18px", fontSize: "17px", fontWeight: 900,
    textDecoration: "none", cursor: "pointer", fontFamily: "inherit",
  };

  return (
    <div style={{ minHeight: "100vh", background: "#F0F9FF", fontFamily: "'Segoe UI',system-ui,sans-serif", color: INK }}>
      <div style={{ background: "linear-gradient(160deg,#0C1E3D 0%,#0369A1 45%,#0EA5E9 100%)", padding: "36px 20px 64px", textAlign: "center" }}>
        <Icon name="joystick" size={40} color="#FCD34D" style={{ marginBottom: "6px" }} />
        <div style={{ color: "#7DB8DB", fontSize: "15px", fontWeight: 800 }}>Class<span style={{ color: "#FCD34D" }}>Cade</span> for students</div>
        <h1 style={{ color: "#FFFFFF", fontSize: "30px", fontWeight: 900, lineHeight: 1.15, margin: "14px auto 0", maxWidth: "420px" }}>
          Practice English. Level up.
        </h1>
        <p style={{ color: "#BAE6FD", fontSize: "15px", lineHeight: 1.55, margin: "12px auto 0", maxWidth: "400px" }}>
          Games, quick quizzes and short lessons from A1 to C1. Free, and made for your phone.
        </p>
      </div>

      <div style={{ maxWidth: "460px", margin: "-40px auto 0", padding: "0 16px 56px" }}>
        <div style={{ background: "#FFFFFF", border: `3px solid ${INK}`, borderRadius: "20px", boxShadow: `5px 5px 0 ${INK}`, padding: "18px", display: "flex", flexDirection: "column", gap: "12px" }}>
          <button type="button" onClick={onAuth} style={{ ...door, background: "linear-gradient(135deg,#F59E0B,#D97706)", color: "#FFFFFF", border: `3px solid ${INK}` }}>
            <Icon name="person" size={20} color="#FFFFFF" /> Log in or sign up
          </button>
          <a href="/join" style={{ ...door, background: "#FFFFFF", color: SKY, border: `3px solid ${SKY}` }}>
            <Icon name="phone" size={20} /> Join a game in class
          </a>
          <a href="/play" style={{ ...door, background: "#FFFFFF", color: SKY, border: `3px solid ${SKY}` }}>
            <Icon name="controller" size={20} /> Play on your own
          </a>
          <a href="/practice" style={{ ...door, background: "#FFFFFF", color: SKY, border: `3px solid ${SKY}` }}>
            <Icon name="target" size={20} /> Try a practice quiz
          </a>
          <a href="/learn" style={{ ...door, background: "#FFFFFF", color: SKY, border: `3px solid ${SKY}` }}>
            <Icon name="learn" size={20} /> Browse lessons
          </a>
          <p style={{ margin: "2px 0 0", textAlign: "center", fontSize: "12.5px", color: "#4B5563", lineHeight: 1.5 }}>
            Games, quizzes and lessons work without an account. An account saves your level, streak and badges.
          </p>
        </div>

        <h2 style={{ fontSize: "18px", fontWeight: 900, margin: "30px 0 12px", textAlign: "center" }}>How it works</h2>
        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
          {[
            { icon: "learn" as const, title: "Learn something small", body: "Each lesson is one short, clear explanation with examples." },
            { icon: "target" as const, title: "Check yourself", body: "A quick quiz on exactly what you just learned." },
            { icon: "medal" as const, title: "Earn XP and badges", body: "Build a daily streak, level up and collect badges." },
          ].map(step => (
            <div key={step.title} style={{ display: "flex", alignItems: "center", gap: "14px", background: "#FFFFFF", border: "2px solid #BAE6FD", borderRadius: "14px", padding: "14px" }}>
              <span style={{ width: "44px", height: "44px", borderRadius: "50%", background: "#E0F2FE", color: SKY, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <Icon name={step.icon} size={22} />
              </span>
              <span>
                <span style={{ display: "block", fontWeight: 900, fontSize: "15px", color: INK }}>{step.title}</span>
                <span style={{ display: "block", fontSize: "13px", color: "#4B5563", marginTop: "2px", lineHeight: 1.4 }}>{step.body}</span>
              </span>
            </div>
          ))}
        </div>

        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", justifyContent: "center", margin: "22px 0 0" }}>
          {BADGES.slice(0, 6).map(b => (
            <span key={b.id} title={b.name} style={{ display: "inline-flex", alignItems: "center", gap: "6px", background: "#FEF3C7", border: "2px solid #F59E0B", color: "#92400E", borderRadius: "999px", padding: "5px 12px", fontSize: "12px", fontWeight: 800 }}>
              <Icon name={b.icon} size={14} /> {b.name}
            </span>
          ))}
        </div>

        <div style={{ marginTop: "36px", textAlign: "center", fontSize: "13px", color: "#4B5563", lineHeight: 1.6 }}>
          Did your teacher give you a class code? Log in or sign up above, then type it on your page.
          <div style={{ marginTop: "10px" }}>
            Are you a teacher?{" "}
            <button type="button" onClick={onTeacherSite} style={{ background: "none", border: "none", padding: 0, color: SKY, fontWeight: 800, fontSize: "13px", cursor: "pointer", textDecoration: "underline", fontFamily: "inherit" }}>
              Go to the teacher site
            </button>
          </div>
          <div style={{ marginTop: "10px", display: "flex", gap: "14px", justifyContent: "center", flexWrap: "wrap" }}>
            <a href="/privacy" style={{ color: "#6B7280", fontSize: "12px" }}>Privacy Policy</a>
            <a href="/terms" style={{ color: "#6B7280", fontSize: "12px" }}>Terms of Service</a>
          </div>
        </div>
      </div>
    </div>
  );
}
