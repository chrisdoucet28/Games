import { useEffect, useState } from "react";
import type { SavedClass } from "../../types";
import { listClasses } from "../../lib/classes";
import { hexToRgba, type Theme } from "../../data/themes";
import { Icon } from "./Icon";
import { centeredRow, centeredCard } from "./centeredRow";
import { ClassStudentsPanel } from "./ClassStudentsPanel";
import { RoleRestricted } from "./RoleRestricted";
import { SentenceReview } from "./SentenceReview";

type Props = {
  onBack: () => void;
  onOpenClasses: () => void;
  theme: Theme;
  role?: "teacher" | "student";
};

const STEPS = [
  { title: "Make a class", body: "You only do this once for each group." },
  { title: "Share the class code", body: "Students make a free account and type it in, or open your invite link." },
  { title: "Approve them", body: "Their names show up here. You say yes or no." },
];

// Home page → Students. Student accounts used to be mentioned only inside a small link on each class
// card, so teachers didn't know they existed. This page says what they are and holds every class's
// code and student list in one place (the same panel My Classes shows).
export function StudentsScreen({ onBack, onOpenClasses, theme, role }: Props) {
  const [classes, setClasses] = useState<SavedClass[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (role === "student") return;
    listClasses()
      .then(setClasses)
      .catch(err => setError(err instanceof Error ? err.message : "Couldn't load your classes."));
  }, [role]);

  if (role === "student") return <RoleRestricted onBack={onBack} theme={theme} />;

  return (
    <div style={{ minHeight: "100vh", background: "#F0F9FF", padding: "20px 20px 130px", fontFamily: "'Segoe UI',system-ui,sans-serif", boxSizing: "border-box" }}>
      <div style={{ maxWidth: "640px", margin: "0 auto" }}>
        <button onClick={onBack} style={{ background: "none", border: `2px solid ${theme.accentSolid}`, color: theme.accentSolid, borderRadius: "10px", padding: "8px 16px", cursor: "pointer", fontWeight: "700", marginBottom: "20px", fontFamily: theme.headingFont }}>← Back</button>

        <div style={{ textAlign: "center", marginBottom: "20px" }}>
          <h2 style={{ fontSize: "30px", fontWeight: "900", color: theme.heroBg[0], margin: 0, fontFamily: theme.headingFont, display: "flex", alignItems: "center", justifyContent: "center", gap: "10px" }}><Icon name="people" size={26} /> Students</h2>
          <p style={{ color: "#374151", fontSize: "16px", lineHeight: 1.5, margin: "8px 0 0" }}>
            Students can have their own free account to read lessons and take practice quizzes at home. They also see the topics your class has covered. It's optional: they never need an account to play in class.
          </p>
        </div>

        <ol data-help="students-steps" style={{ listStyle: "none", margin: "0 0 24px", padding: 0, ...centeredRow(10) }}>
          {STEPS.map((s, i) => (
            <li key={s.title} style={{ ...centeredCard(3, 170, 10), background: "white", borderRadius: "14px", padding: "14px", textAlign: "center" }}>
              <div style={{ width: 30, height: 30, margin: "0 auto 6px", borderRadius: "50%", background: theme.accentSolid, color: "white", fontWeight: 900, fontSize: "16px", display: "flex", alignItems: "center", justifyContent: "center" }}>{i + 1}</div>
              <div style={{ fontWeight: 900, fontSize: "16px", color: "#1E1B4B" }}>{s.title}</div>
              <div style={{ fontSize: "14px", lineHeight: 1.4, color: "#4B5563", marginTop: "2px" }}>{s.body}</div>
            </li>
          ))}
        </ol>

        {error && <div role="alert" style={{ background: "#FEE2E2", color: "#991B1B", padding: "10px 14px", borderRadius: "10px", fontSize: "14px", marginBottom: "16px" }}>{error}</div>}

        {classes === null && !error && <div style={{ textAlign: "center", color: "#4B5563", padding: "20px 0" }}>Loading your classes…</div>}

        {classes?.length === 0 && (
          <div style={{ textAlign: "center" }}>
            <button data-help="students-make" onClick={onOpenClasses} style={{ background: `linear-gradient(135deg,${theme.accent[0]},${theme.accent[1]})`, color: "white", border: "none", borderRadius: "14px", padding: "14px 28px", fontSize: "17px", fontWeight: 900, cursor: "pointer", fontFamily: theme.headingFont }}>Make your first class</button>
          </div>
        )}

        {!!classes?.length && <div style={{ marginBottom: "16px" }}><SentenceReview accent={theme.accentSolid} headingFont={theme.headingFont} /></div>}

        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          {classes?.map(cls => (
            <div key={cls.id} data-help="students-class" style={{ background: "white", border: `2px solid ${hexToRgba(theme.accentSolid, 0.25)}`, borderRadius: "16px", padding: "16px 18px" }}>
              <div style={{ fontWeight: "900", fontSize: "18px", color: "#1E1B4B", fontFamily: theme.headingFont }}>{cls.name}</div>
              <ClassStudentsPanel classId={cls.id} theme={theme} label="Class code and students" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
