import { useEffect, useState } from "react";
import type { SavedClass, Subscription } from "../../types";
import type { Theme } from "../../data/themes";
import { isPaidStatus } from "../../lib/subscription";
import { listClasses } from "../../lib/classes";
import { listClassMembers } from "../../lib/classMembership";
import { LEVELS_META } from "../../data/constants";
import { Icon, type IconName } from "../shared/Icon";
import { ClassStudentsPanel } from "../shared/ClassStudentsPanel";
import { ClassCoverageSummary } from "../shared/ClassCoverageSummary";
import { ClassSuggestions } from "../shared/ClassSuggestions";
import { SentenceReview } from "../shared/SentenceReview";
import { countStudentSentences } from "../../lib/studentSentences";
import { ProfileScreen } from "../shared/ProfileScreen";
import { BillingScreen } from "../shared/BillingScreen";

// The stripped-down teacher home for phones: only what a teacher actually does on a phone (check on
// classes, approve students, hand out the class code, open lessons, manage their account). Starting
// games, team setup and the live check-in need a big screen, so they stay on the computer site and a
// link at the bottom switches to it. Same fixed sky/navy/amber palette as the phone front door, every
// colour spelled out so a phone's automatic dark mode has nothing to invert. The sub-screens reuse the
// existing class panels and profile/billing screens untouched.
const INK = "#0C1E3D";
const SKY = "#0369A1";

type View = "home" | "classes" | "sentences" | "profile" | "billing";

type Props = {
  email: string | null;          // null = not logged in
  theme: Theme;
  onThemeChange: (t: Theme) => void;
  subscription: Subscription;
  onSubscriptionChange: (s: Subscription) => void;
  checkoutReturn?: "success" | "cancel" | null;
  onLogin: () => void;
  onLogout: () => void;
  onFullSite: () => void;
};

function Tile({ icon, label, hint, badge, onClick, href }: { icon: IconName; label: string; hint: string; badge?: number; onClick?: () => void; href?: string }) {
  const style: React.CSSProperties = {
    display: "flex", alignItems: "center", gap: "14px", width: "100%", boxSizing: "border-box", textAlign: "left",
    background: "#FFFFFF", border: `3px solid ${INK}`, borderRadius: "18px", boxShadow: `4px 4px 0 ${INK}`,
    padding: "16px", minHeight: "76px", cursor: "pointer", fontFamily: "inherit", textDecoration: "none", color: INK,
  };
  const inner = (
    <>
      <span style={{ position: "relative", width: "48px", height: "48px", borderRadius: "14px", background: "#E0F2FE", color: SKY, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
        <Icon name={icon} size={26} />
        {badge ? (
          <span aria-label={`${badge} waiting`} style={{ position: "absolute", top: "-8px", right: "-8px", minWidth: "24px", height: "24px", padding: "0 6px", boxSizing: "border-box", borderRadius: "999px", background: "#DC2626", color: "#FFFFFF", border: "2px solid #FFFFFF", fontSize: "13px", fontWeight: 900, display: "flex", alignItems: "center", justifyContent: "center" }}>
            {badge}
          </span>
        ) : null}
      </span>
      <span style={{ flex: 1 }}>
        <span style={{ display: "block", fontSize: "18px", fontWeight: 900 }}>{label}</span>
        <span style={{ display: "block", fontSize: "13px", color: "#4B5563", marginTop: "2px", lineHeight: 1.35 }}>{hint}</span>
      </span>
      <Icon name="next" size={18} color={SKY} />
    </>
  );
  return href ? <a href={href} style={style}>{inner}</a> : <button type="button" onClick={onClick} style={style}>{inner}</button>;
}

function PhoneClasses({ theme, onBack }: { theme: Theme; onBack: () => void }) {
  const [classes, setClasses] = useState<SavedClass[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    listClasses().then(setClasses).catch(err => setError(err instanceof Error ? err.message : "Couldn't load your classes."));
  }, []);

  return (
    <div style={{ minHeight: "100vh", background: "#F0F9FF", fontFamily: "'Segoe UI',system-ui,sans-serif", color: INK }}>
      <div style={{ background: "linear-gradient(160deg,#0C1E3D 0%,#0369A1 100%)", padding: "16px 16px 22px" }}>
        <button type="button" onClick={onBack} style={{ background: "rgba(255,255,255,0.16)", color: "#FFFFFF", border: "none", borderRadius: "999px", padding: "8px 14px", fontWeight: 800, fontSize: "14px", cursor: "pointer", display: "inline-flex", alignItems: "center", gap: "6px", fontFamily: "inherit" }}>
          <Icon name="back" size={14} /> Back
        </button>
        <h1 style={{ color: "#FFFFFF", fontSize: "26px", fontWeight: 900, margin: "12px 0 0" }}>My Classes</h1>
        <p style={{ color: "#BAE6FD", fontSize: "13.5px", margin: "4px 0 0", lineHeight: 1.45 }}>Approve students, share your class code, and see what each class has covered.</p>
      </div>
      <div style={{ maxWidth: "520px", margin: "0 auto", padding: "16px 14px 48px" }}>
        {error && <div style={{ background: "#FEE2E2", color: "#991B1B", borderRadius: "12px", padding: "12px", fontSize: "14px", fontWeight: 700 }}>{error}</div>}
        {!classes && !error && <div style={{ color: "#4B5563", textAlign: "center", padding: "30px 0" }}>Loading…</div>}
        {classes && classes.length === 0 && (
          <div style={{ background: "#FFFFFF", border: "2px solid #BAE6FD", borderRadius: "16px", padding: "20px", textAlign: "center", color: "#4B5563", fontSize: "14.5px", lineHeight: 1.5 }}>
            You haven't made a class yet. Classes are created on the computer site, under My Classes.
          </div>
        )}
        {classes?.map(cls => (
          <div key={cls.id} style={{ background: "#FFFFFF", border: `3px solid ${INK}`, borderRadius: "18px", boxShadow: `4px 4px 0 ${INK}`, padding: "16px", marginBottom: "16px" }}>
            <div style={{ fontSize: "19px", fontWeight: 900, color: INK }}>{cls.name}</div>
            <div style={{ fontSize: "13px", color: "#4B5563", marginTop: "3px" }}>
              {[cls.school, cls.default_level && cls.default_level !== "all" ? (LEVELS_META.find(l => l.id === cls.default_level)?.desc ?? cls.default_level) : null].filter(Boolean).join(" · ") || "Any level"}
            </div>
            <ClassStudentsPanel classId={cls.id} theme={theme} />
            <ClassCoverageSummary classId={cls.id} accentColor={SKY} />
            <ClassSuggestions classId={cls.id} accentColor={SKY} />
          </div>
        ))}
        <p style={{ textAlign: "center", color: "#6B7280", fontSize: "12.5px", lineHeight: 1.5, margin: "8px 0 0" }}>
          Games run best on a computer, so starting a game isn't here.
        </p>
      </div>
    </div>
  );
}

export function TeacherPhoneHome({ email, theme, onThemeChange, subscription, onSubscriptionChange, checkoutReturn, onLogin, onLogout, onFullSite }: Props) {
  const [view, setView] = useState<View>("home");
  const [waiting, setWaiting] = useState(0);
  const [toCheck, setToCheck] = useState(0);
  const loggedIn = email !== null;

  useEffect(() => { document.title = "ClassCade for Teachers"; }, []);

  // Students waiting for approval across all of this teacher's classes — the red number on My Classes.
  useEffect(() => {
    if (!loggedIn || view !== "home") return;
    let cancelled = false;
    countStudentSentences().then(n => { if (!cancelled) setToCheck(n); }).catch(() => {});
    (async () => {
      try {
        const classes = await listClasses();
        const counts = await Promise.all(classes.map(c => listClassMembers(c.id).then(m => m.filter(x => x.status === "pending").length).catch(() => 0)));
        if (!cancelled) setWaiting(counts.reduce((a, b) => a + b, 0));
      } catch { if (!cancelled) setWaiting(0); }
    })();
    return () => { cancelled = true; };
  }, [loggedIn, view]);

  // Coming back from a Stripe checkout lands on Plan & billing so the result is shown.
  useEffect(() => { if (checkoutReturn) setView("billing"); }, [checkoutReturn]);

  if (view === "classes") return <PhoneClasses theme={theme} onBack={() => setView("home")} />;
  if (view === "sentences") return (
    <div style={{ minHeight: "100vh", background: "#F0F9FF", fontFamily: "'Segoe UI',system-ui,sans-serif", color: INK, padding: "14px 14px 48px", boxSizing: "border-box" }}>
      <div style={{ maxWidth: "560px", margin: "0 auto" }}>
        <button type="button" onClick={() => { setView("home"); countStudentSentences().then(setToCheck).catch(() => {}); }} style={{ background: "#FFFFFF", color: SKY, border: `2px solid ${SKY}`, borderRadius: "999px", minHeight: "44px", padding: "8px 16px", fontWeight: 800, fontSize: "14px", cursor: "pointer", display: "inline-flex", alignItems: "center", gap: "6px", fontFamily: "inherit", marginBottom: "12px" }}><Icon name="back" size={14} /> Back</button>
        <SentenceReview accent={SKY} />
      </div>
    </div>
  );
  if (view === "profile") return (
    <ProfileScreen onBack={() => setView("home")} theme={theme} onThemeChange={onThemeChange} isPaid={isPaidStatus(subscription.status)} onUpgrade={() => setView("billing")} />
  );
  if (view === "billing") return (
    <BillingScreen onBack={() => setView("home")} theme={theme} subscription={subscription} onSubscriptionChange={onSubscriptionChange} justReturnedFrom={checkoutReturn ?? null} role="teacher" />
  );

  const needLogin = (open: View) => () => (loggedIn ? setView(open) : onLogin());
  const mailLink = `mailto:${loggedIn ? email : ""}?subject=${encodeURIComponent("ClassCade link for my computer")}&body=${encodeURIComponent(window.location.origin)}`;

  return (
    <div style={{ minHeight: "100vh", background: "#F0F9FF", fontFamily: "'Segoe UI',system-ui,sans-serif", color: INK }}>
      <div style={{ background: "linear-gradient(160deg,#0C1E3D 0%,#0369A1 45%,#0EA5E9 100%)", padding: "18px 18px 64px", textAlign: "center" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", textAlign: "left" }}>
          <span style={{ color: "#BAE6FD", fontSize: "12px", fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{loggedIn ? email : "Not logged in"}</span>
          <button type="button" onClick={loggedIn ? onLogout : onLogin} style={{ background: "rgba(255,255,255,0.16)", color: "#FFFFFF", border: "none", borderRadius: "999px", padding: "7px 14px", fontWeight: 800, fontSize: "13px", cursor: "pointer", fontFamily: "inherit", flexShrink: 0 }}>
            {loggedIn ? "Log out" : "Log in"}
          </button>
        </div>
        <Icon name="joystick" size={40} color="#FCD34D" style={{ marginTop: "10px" }} />
        <h1 style={{ color: "#FFFFFF", fontSize: "30px", fontWeight: 900, margin: "6px 0 0" }}>Class<span style={{ color: "#FCD34D" }}>Cade</span></h1>
        <p style={{ color: "#BAE6FD", fontSize: "14.5px", lineHeight: 1.5, margin: "8px auto 0", maxWidth: "340px" }}>Your classes and lessons, on your phone.</p>
      </div>

      <div style={{ maxWidth: "460px", margin: "-40px auto 0", padding: "0 16px 48px", display: "flex", flexDirection: "column", gap: "14px" }}>
        <Tile icon="school" label="My Classes" hint={loggedIn ? (waiting > 0 ? `${waiting} ${waiting === 1 ? "student is" : "students are"} waiting for approval` : "Students, class code, what you've covered") : "Log in to see your classes"} badge={waiting} onClick={needLogin("classes")} />
        <Tile icon="chat" label="Student sentences" hint={!loggedIn ? "Log in to read them" : toCheck > 0 ? `${toCheck} to check` : "What students write when they play alone"} badge={toCheck} onClick={needLogin("sentences")} />
        <Tile icon="learn" label="Lessons" hint="Browse and search every lesson, and share a link" href="/learn" />
        <Tile icon="person" label="My Profile" hint="Your name, logo and look" onClick={needLogin("profile")} />
        <Tile icon="gem" label="Plan & billing" hint="See or change your plan" onClick={needLogin("billing")} />

        <div style={{ background: "#FFFFFF", border: "2px solid #BAE6FD", borderRadius: "16px", padding: "16px", marginTop: "6px", fontSize: "13.5px", lineHeight: 1.55, color: "#374151" }}>
          <strong style={{ color: INK }}>Want to play a game?</strong> Games run best on a computer with a big screen. Open ClassCade there.
          <div style={{ marginTop: "10px" }}>
            <a href={mailLink} style={{ color: SKY, fontWeight: 800 }}>Email myself the link</a>
          </div>
        </div>

        <div style={{ textAlign: "center", marginTop: "6px" }}>
          <button type="button" onClick={onFullSite} style={{ background: "none", border: "none", color: SKY, fontWeight: 800, fontSize: "14px", textDecoration: "underline", cursor: "pointer", fontFamily: "inherit", padding: "8px" }}>
            Use the full site
          </button>
          <div style={{ marginTop: "10px", display: "flex", gap: "14px", justifyContent: "center", flexWrap: "wrap" }}>
            <a href="/privacy" style={{ color: "#6B7280", fontSize: "12px" }}>Privacy Policy</a>
            <a href="/terms" style={{ color: "#6B7280", fontSize: "12px" }}>Terms of Service</a>
          </div>
        </div>
      </div>
    </div>
  );
}
