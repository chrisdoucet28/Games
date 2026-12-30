import { GAME_MODES, GAME_ICONS } from "../../data/constants";
import { LESSON_TOPICS } from "../../data/learnTopics";
import { GameCategoryGuide } from "./GameCategoryGuide";
import { Icon, type IconName } from "./Icon";
import { HOME_H1 } from "../../lib/seo";

type Props = { onSignUp: () => void; onLogIn: () => void };

const realTopicCount = LESSON_TOPICS.length;

// A rounded "device frame" card — used to hold either a real screenshot (via <img>, once one is
// captured and dropped in public/screenshots/) or, until then, a tasteful illustrated mockup built
// from the app's own real data/colors so it reads as "the actual product" rather than stock art.
// Swap the `mockup` prop for `<img src="/screenshots/<name>.png" ... />` once real screenshots
// exist — the frame styling doesn't need to change.
function DeviceFrame({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      background: "white", borderRadius: "16px", padding: "10px", boxShadow: "0 20px 50px rgba(0,0,0,0.35)",
      border: "1px solid rgba(255,255,255,0.2)", maxWidth: "100%",
    }}>
      <div style={{ display: "flex", gap: "5px", padding: "0 4px 8px" }}>
        <div style={{ width: "9px", height: "9px", borderRadius: "50%", background: "#EF4444" }} />
        <div style={{ width: "9px", height: "9px", borderRadius: "50%", background: "#F59E0B" }} />
        <div style={{ width: "9px", height: "9px", borderRadius: "50%", background: "#22C55E" }} />
      </div>
      <div style={{ borderRadius: "10px", overflow: "hidden", background: "#F0F9FF" }}>
        {children}
      </div>
    </div>
  );
}

function GameSelectMockup() {
  const preview = GAME_MODES.slice(0, 6);
  return (
    <div style={{ padding: "16px", fontFamily: "'Segoe UI',system-ui,sans-serif" }}>
      <div style={{ background: "linear-gradient(135deg,#0369A1,#0EA5E9)", borderRadius: "10px", padding: "10px 14px", color: "white", fontSize: "11px", fontWeight: "800", marginBottom: "12px", textAlign: "center" }}>
        Past Simple · 🔴 Team Red 40 · 🔵 Team Blue 30
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: "8px" }}>
        {preview.map(g => (
          <div key={g.id} style={{ background: "white", border: `2px solid ${g.color}`, borderRadius: "10px", padding: "10px 6px", textAlign: "center" }}>
            <div><Icon name={GAME_ICONS[g.id]} size={20} color={g.color} /></div>
            <div style={{ fontSize: "9px", fontWeight: "800", color: "#111827", marginTop: "2px" }}>{g.name}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function LessonMockup() {
  return (
    <div style={{ padding: "18px", fontFamily: "'Segoe UI',system-ui,sans-serif" }}>
      <span style={{ background: "#F59E0B", color: "white", borderRadius: "999px", padding: "2px 10px", fontSize: "9px", fontWeight: "800" }}>A2</span>
      <div style={{ fontSize: "15px", fontWeight: "900", color: "#0C1E3D", margin: "6px 0 4px" }}>Past Simple</div>
      <div style={{ fontSize: "10px", color: "#4B5563", lineHeight: 1.5, marginBottom: "10px" }}>
        Use the past simple to talk about finished actions at a specific time in the past.
      </div>
      <div style={{ background: "rgba(3,105,161,0.08)", borderLeft: "3px solid #0369A1", borderRadius: "0 6px 6px 0", padding: "6px 10px", fontSize: "10px", fontStyle: "italic", color: "#374151" }}>
        She <strong>visited</strong> her grandmother last weekend.
      </div>
    </div>
  );
}

// Depicts the concrete moment the two paths connect — a finished Lesson Plan handing off straight
// into a game on the same topic — since that link is the whole point of the two-path pitch above
// and is otherwise invisible from a static screenshot of either screen alone.
function LessonPlanHandoffMockup() {
  return (
    <div style={{ padding: "22px 18px", fontFamily: "'Segoe UI',system-ui,sans-serif", textAlign: "center" }}>
      <div style={{ marginBottom: "8px" }}><Icon name="checkeredFlag" size={26} color="#0369A1" /></div>
      <div style={{ fontSize: "14px", fontWeight: "900", color: "#0C1E3D", marginBottom: "4px" }}>Lesson complete!</div>
      <div style={{ fontSize: "10.5px", color: "#6B7280", marginBottom: "12px" }}>Print this as a worksheet, or head back to try another topic.</div>
      <div style={{ background: "linear-gradient(135deg,#0369A1,#0EA5E9)", color: "white", borderRadius: "10px", padding: "10px 14px", fontSize: "11px", fontWeight: "800", display: "inline-flex", alignItems: "center", gap: "6px" }}>
        <Icon name="rocket" size={13} /> Play a Game on This Topic
      </div>
    </div>
  );
}

function ScoreboardMockup() {
  const rows = [
    { color: "#EF4444", name: "Team Red", score: 90 },
    { color: "#3B82F6", name: "Team Blue", score: 70 },
  ];
  return (
    <div style={{ padding: "18px", fontFamily: "'Segoe UI',system-ui,sans-serif", textAlign: "center" }}>
      <div style={{ fontSize: "13px", fontWeight: "900", color: "#0C1E3D", marginBottom: "10px", display: "flex", alignItems: "center", justifyContent: "center", gap: "6px" }}><Icon name="trophy" size={16} /> Final Scores</div>
      {rows.map(r => (
        <div key={r.name} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "white", border: `2px solid ${r.color}`, borderRadius: "8px", padding: "6px 10px", marginBottom: "6px" }}>
          <span style={{ fontSize: "11px", fontWeight: "800", color: r.color }}>{r.name}</span>
          <span style={{ fontSize: "13px", fontWeight: "900", color: "#111827" }}>{r.score}</span>
        </div>
      ))}
    </div>
  );
}

// Two genuinely different entry points, not sequential steps — a teacher picks whichever fits
// today's lesson. Framed as a fork (mirroring the in-app welcome screen's own two-tier CTA)
// rather than a numbered "how it works" list, since the old 4-step version only ever described
// the game path and had no room for Lesson Plans at all.
const PATHS: { icon: IconName; title: string; hint: string; body: string }[] = [
  { icon: "rocket", title: "Start a Game", hint: "Perfect for the last 30 minutes of class!", body: "Pick a level and topic, set up teams (or use the ready-made defaults), and play — zero prep, ready in seconds." },
  { icon: "school", title: "Lesson Plans", hint: "~30 min lesson + ~30 min playing", body: "A full presentation-practice-production lesson on one topic, then a button at the end drops the class straight into a game on that same topic — no re-picking anything." },
];

const FEATURES: { icon: IconName; title: string; body: string }[] = [
  { icon: "school", title: "Lesson Plans that end in a game", body: "A full ~30-minute presentation-practice-production lesson for every topic, finishing with one click straight into a matching game." },
  { icon: "controller", title: `${GAME_MODES.length} competitive games`, body: `From silent judgment calls to full free conversation — ${GAME_MODES.length} team-based formats.` },
  { icon: "learn", title: "A matching Learn lesson for every topic", body: `${realTopicCount}+ lessons, one for every game topic, free to browse without an account.` },
  { icon: "books", title: "Classes & teams that save", body: "Set up a class once — teams, mascots, and scores carry over between lessons." },
  { icon: "phone", title: "Phone-controlled play modes", body: "Students buzz in, type answers, or claim tickets from their own phones for select games." },
  { icon: "palette", title: "Accent themes", body: "Give the shared screen a look that fits your classroom, without touching any game's own identity." },
  { icon: "bolt", title: "Zero prep, ready in seconds", body: "No slides to build — pick a topic and a game (or a Lesson Plan), and you're going." },
];

export function MarketingLanding({ onSignUp, onLogIn }: Props) {
  return (
    <div>
      {/* Hero */}
      <div style={{ textAlign: "center", marginBottom: "24px" }}>
        <Icon name="joystick" size={48} color="#FCD34D" style={{ marginBottom: "8px", filter: "drop-shadow(0 4px 16px rgba(0,0,0,0.4))" }} />
        <div style={{ fontSize: "28px", fontWeight: "900", color: "white", margin: 0, letterSpacing: "-0.01em" }}>
          Class<span style={{ color: "#FCD34D" }}>Cade</span>
        </div>
        {/* The page's real H1 carries the search keywords; the wordmark above stays the visual brand. */}
        <h1 style={{ fontSize: "17px", fontWeight: "800", color: "#E0F2FE", margin: "8px 0 0", lineHeight: 1.35 }}>{HOME_H1}</h1>
        <p style={{ color: "#BAE6FD", fontSize: "14px", lineHeight: 1.6, margin: "10px 0 0" }}>
          A classroom game website built for English teachers. Jump straight into one of{" "}
          {GAME_MODES.length} competitive team games, or start with a full Lesson Plan that ends
          by dropping the class straight into a game — either way, built around{" "}
          {realTopicCount}+ grammar, vocabulary, and theme topics, from A1 to C1. No prep, ready
          in seconds.
        </p>
      </div>

      <div style={{ background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.15)", borderRadius: "20px", padding: "28px 24px", backdropFilter: "blur(8px)", textAlign: "center" }}>
        <div style={{ color: "#BAE6FD", fontSize: "13px", fontWeight: "700", marginBottom: "16px" }}>
          ClassCade uses a free account (email or Google) so your classes, teams, and scores are saved between lessons.
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
          <button
            type="button" onClick={onSignUp}
            style={{ width: "100%", background: "linear-gradient(135deg,#F59E0B,#D97706)", color: "white", border: "none", borderRadius: "12px", padding: "13px", fontSize: "15px", fontWeight: "900", cursor: "pointer" }}
          >
            Sign Up Free
          </button>
          <button
            type="button" onClick={onLogIn}
            style={{ width: "100%", background: "rgba(255,255,255,0.1)", color: "white", border: "1px solid rgba(255,255,255,0.25)", borderRadius: "12px", padding: "13px", fontSize: "15px", fontWeight: "800", cursor: "pointer" }}
          >
            Log In
          </button>
        </div>
      </div>

      <div style={{ display: "flex", justifyContent: "center", margin: "28px 0" }}>
        <div style={{ maxWidth: "300px", width: "100%" }}>
          <DeviceFrame><GameSelectMockup /></DeviceFrame>
        </div>
      </div>

      {/* Two ways to start — the fork mirrors the in-app welcome screen's own two-tier CTA, so a
          teacher sees the same choice here before signing up as they'll see the moment they log
          in. Bigger and more prominent than a plain feature card, since this is the single most
          important thing a new teacher needs to understand about how the site works. */}
      <Section title="Two ways to run a class" subtitle={`Pick whichever fits today's lesson — both lead to the same ${GAME_MODES.length} games.`}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))", gap: "16px" }}>
          {PATHS.map(p => (
            <div key={p.title} style={{ background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.2)", borderRadius: "16px", padding: "22px 20px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "10px" }}>
                <div style={{ width: "36px", height: "36px", borderRadius: "50%", background: "#F59E0B", color: "white", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><Icon name={p.icon} size={18} /></div>
                <div style={{ color: "white", fontWeight: "900", fontSize: "17px" }}>{p.title}</div>
              </div>
              <div style={{ color: "#FCD34D", fontWeight: "800", fontSize: "13px", marginBottom: "8px" }}>{p.hint}</div>
              <div style={{ color: "#BAE6FD", fontSize: "13px", lineHeight: 1.55 }}>{p.body}</div>
            </div>
          ))}
        </div>
      </Section>

      {/* Games grouped by what a teacher needs (same blocks as the in-app game-select page) */}
      <Section title="Pick a game by what you need" subtitle="Every game is filed under the job it does — no guessing which one fits today's lesson.">
        <GameCategoryGuide />
      </Section>

      {/* Feature grid */}
      <Section title="What's included" subtitle="Everything below is free to start.">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: "14px" }}>
          {FEATURES.map(f => (
            <div key={f.title} style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.15)", borderRadius: "14px", padding: "16px 14px" }}>
              <div style={{ marginBottom: "8px" }}><Icon name={f.icon} size={22} color="#FCD34D" /></div>
              <div style={{ color: "white", fontWeight: "800", fontSize: "14px", marginBottom: "4px" }}>{f.title}</div>
              <div style={{ color: "#BAE6FD", fontSize: "12px", lineHeight: 1.5 }}>{f.body}</div>
            </div>
          ))}
        </div>
      </Section>

      {/* Screenshot showcase */}
      <Section title="See it in action">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: "20px", justifyItems: "center" }}>
          <DeviceFrame><LessonMockup /></DeviceFrame>
          <DeviceFrame><LessonPlanHandoffMockup /></DeviceFrame>
          <DeviceFrame><ScoreboardMockup /></DeviceFrame>
        </div>
      </Section>

      {/* Learn preview */}
      <Section title={<><Icon name="learn" size={18} color="white" /> Free Learn lessons</>} subtitle="No account needed to browse.">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: "10px", marginBottom: "16px" }}>
          {LESSON_TOPICS.slice(0, 6).map(t => (
            <a key={t.id} href={`/learn/${t.id}`} style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.15)", borderRadius: "12px", padding: "12px 14px", textDecoration: "none", display: "block" }}>
              <div style={{ color: "white", fontWeight: "800", fontSize: "13px" }}>{t.lesson.title}</div>
              <div style={{ color: "#7DB8DB", fontSize: "11px", marginTop: "2px" }}>{t.meta.level}</div>
            </a>
          ))}
        </div>
        <div style={{ textAlign: "center", display: "flex", flexDirection: "column", gap: "8px" }}>
          <a href="/learn" style={{ color: "#FCD34D", fontWeight: "800", fontSize: "13px", textDecoration: "none", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "4px" }}>Browse all free lessons <Icon name="next" size={12} /></a>
          <a href="/worksheets" style={{ color: "#FCD34D", fontWeight: "800", fontSize: "13px", textDecoration: "none", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "4px" }}>Free printable worksheets <Icon name="next" size={12} /></a>
          <a href="/practice" style={{ color: "#FCD34D", fontWeight: "800", fontSize: "13px", textDecoration: "none", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "4px" }}>Or try a self-check practice quiz <Icon name="next" size={12} /></a>
        </div>
      </Section>

      {/* Final CTA */}
      <div style={{ textAlign: "center", background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.15)", borderRadius: "20px", padding: "28px 24px", marginTop: "32px" }}>
        <div style={{ color: "white", fontWeight: "900", fontSize: "17px", marginBottom: "14px" }}>Ready to try it with your class?</div>
        <button
          type="button" onClick={onSignUp}
          style={{ background: "linear-gradient(135deg,#F59E0B,#D97706)", color: "white", border: "none", borderRadius: "12px", padding: "13px 32px", fontSize: "15px", fontWeight: "900", cursor: "pointer" }}
        >
          Sign Up Free
        </button>
      </div>
    </div>
  );
}

function Section({ title, subtitle, children }: { title: React.ReactNode; subtitle?: string; children: React.ReactNode }) {
  return (
    <div style={{ marginTop: "40px" }}>
      <div style={{ textAlign: "center", marginBottom: "20px" }}>
        <h2 style={{ color: "white", fontSize: "20px", fontWeight: "900", margin: 0 }}>{title}</h2>
        {subtitle && <p style={{ color: "#7DB8DB", fontSize: "13px", margin: "6px 0 0" }}>{subtitle}</p>}
      </div>
      {children}
    </div>
  );
}
