import { useEffect, useState } from "react";
import type { SavedClass } from "../../types";
import { LEVELS_META, FREE_PLAN_LIMITS } from "../../data/constants";
import { listClasses, createClass, deleteClass, setLeaderboardVisibility } from "../../lib/classes";
import { hexToRgba, type Theme } from "../../data/themes";
import { Icon, type IconName } from "./Icon";
import { ClassCard } from "./ClassCard";
import { centeredRow, centeredCard } from "./centeredRow";
import { StudentHome } from "../student/StudentHome";
import { getClassCoverage, getClassSuggestions } from "../../lib/classMembership";
import { RoleRestricted } from "./RoleRestricted";

type Props = {
  onBack: () => void;
  onResumeClass: (savedClass: SavedClass) => void;
  onStartWithClass: (savedClass: SavedClass) => void;
  theme: Theme;
  isPaid: boolean;
  onUpgrade: () => void;
  // Defense-in-depth only -- see RoleRestricted's own comment. Undefined (an old database without
  // the student_accounts migration, or a caller that hasn't been updated to pass it) is treated as
  // authorized, same as every other role check in this codebase.
  role?: "teacher" | "student";
};

const BENEFITS: { icon: IconName; title: string; body: string }[] = [
  { icon: "trophy", title: "Teams and points", body: "They stay saved from one lesson to the next." },
  { icon: "chart", title: "Topics covered", body: "See what you've already taught this class." },
  { icon: "people", title: "Students", body: "They can join and practice at home." },
];

export function ClassesScreen({ onBack, onResumeClass, onStartWithClass, theme, isPaid, onUpgrade, role }: Props) {
  const [classes, setClasses] = useState<SavedClass[] | null>(null);
  // Read-only "see what students see" preview (see StudentHome's `preview` prop).
  const [previewFor, setPreviewFor] = useState<{ cls: SavedClass; topicIds: string[]; suggestedIds: string[] } | null>(null);
  const openPreview = async (cls: SavedClass) => {
    const topicIds = (await getClassCoverage(cls.id).catch(() => [])).map(r => r.topicId);
    const suggestedIds = await getClassSuggestions(cls.id).catch(() => [] as string[]);
    setPreviewFor({ cls, topicIds, suggestedIds });
  };
  const [error, setError] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [newSchool, setNewSchool] = useState("");
  const [newLevel, setNewLevel] = useState("all");
  const [creating, setCreating] = useState(false);
  const [formOpen, setFormOpen] = useState(false);

  const refresh = () => {
    listClasses()
      .then(setClasses)
      .catch(err => setError(err instanceof Error ? err.message : "Couldn't load your classes."));
  };

  useEffect(refresh, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    setError(null);
    try {
      const created = await createClass(newName.trim(), newSchool.trim() || null, newLevel === "all" ? null : newLevel);
      setNewName("");
      setNewSchool("");
      setNewLevel("all");
      setClasses(prev => (prev ? [created, ...prev] : [created]));
      setFormOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't create the class.");
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async ({ id, name }: SavedClass) => {
    if (!window.confirm(`Delete ${name} for good? Its teams, points and covered topics will be erased. This can't be undone.`)) return;
    setClasses(prev => prev?.filter(c => c.id !== id) ?? prev);
    try {
      await deleteClass(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't delete the class.");
      refresh();
    }
  };

  const handleToggleLeaderboard = async (cls: SavedClass) => {
    const nextHidden = !cls.hide_from_leaderboard;
    setClasses(prev => prev?.map(c => (c.id === cls.id ? { ...c, hide_from_leaderboard: nextHidden } : c)) ?? prev);
    try {
      await setLeaderboardVisibility(cls.id, nextHidden);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't update Leaderboard visibility.");
      refresh();
    }
  };

  if (role === "student") return <RoleRestricted onBack={onBack} theme={theme} />;

  if (previewFor) {
    return (
      <StudentHome
        onSwitchToTeacher={() => {}}
        preview={{
          banner: `Preview for ${previewFor.cls.name}. This is what your students see. The game points are samples, and the covered topics are real.`,
          classes: [{ classId: previewFor.cls.id, className: previewFor.cls.name, topicIds: previewFor.topicIds }],
          suggested: [{ classId: previewFor.cls.id, className: previewFor.cls.name, topicIds: previewFor.suggestedIds }],
          onClose: () => setPreviewFor(null),
        }}
      />
    );
  }

  const fieldLabel: React.CSSProperties = { display: "block", fontSize: "14px", fontWeight: 800, color: "#1F2937" };
  const fieldInput: React.CSSProperties = { display: "block", width: "100%", boxSizing: "border-box", marginTop: "5px", padding: "11px 13px", borderRadius: "10px", border: "2px solid #94A3B8", fontSize: "16px", color: "#111827", background: "white" };

  return (
    <div style={{ minHeight: "100vh", background: "#F0F9FF", padding: "20px 20px 130px", boxSizing: "border-box", fontFamily: "'Segoe UI',system-ui,sans-serif" }}>
      <div style={{ maxWidth: "640px", margin: "0 auto" }}>
        <button onClick={onBack} style={{ background: "none", border: `2px solid ${theme.accentSolid}`, color: theme.accentSolid, borderRadius: "10px", padding: "8px 16px", cursor: "pointer", fontWeight: "700", marginBottom: "20px", fontFamily: theme.headingFont, display: "inline-flex", alignItems: "center", gap: "6px" }}><Icon name="back" size={13} /> Back</button>

        <div style={{ textAlign: "center", marginBottom: "24px" }}>
          <h2 style={{ fontSize: "30px", fontWeight: "900", color: theme.heroBg[0], margin: 0, fontFamily: theme.headingFont, display: "flex", alignItems: "center", justifyContent: "center", gap: "10px" }}><Icon name="books" size={26} /> My Classes</h2>
          <p style={{ color: "#374151", fontSize: "16px", lineHeight: 1.45, margin: "8px 0 0" }}>Everything about each group you teach, in one place.</p>
        </div>

        {classes?.length === 0 && (
          <div style={{ marginBottom: "20px", ...centeredRow(10) }}>
            {BENEFITS.map(b => (
              <div key={b.title} style={{ ...centeredCard(3, 170, 10), background: "white", borderRadius: "14px", padding: "14px", textAlign: "center" }}>
                <Icon name={b.icon} size={26} color={theme.accentSolid} />
                <div style={{ fontWeight: 900, fontSize: "16px", color: "#1E1B4B", marginTop: "4px" }}>{b.title}</div>
                <div style={{ fontSize: "14px", lineHeight: 1.4, color: "#4B5563", marginTop: "2px" }}>{b.body}</div>
              </div>
            ))}
          </div>
        )}

        {classes === null ? null : !isPaid && classes.length >= FREE_PLAN_LIMITS.maxClasses ? (
          <div style={{ background: "white", border: "2px dashed #93C5FD", borderRadius: "12px", padding: "16px", marginBottom: "20px", textAlign: "center" }}>
            <div style={{ fontSize: "14px", color: "#374151", fontWeight: "700", marginBottom: "10px" }}>Free plan is limited to {FREE_PLAN_LIMITS.maxClasses} class. Upgrade for unlimited classes.</div>
            <button
              onClick={onUpgrade}
              style={{ background: `linear-gradient(135deg,${theme.accent[0]},${theme.accent[1]})`, color: "white", border: "none", borderRadius: "12px", padding: "10px 20px", fontWeight: "800", cursor: "pointer", fontFamily: theme.headingFont, display: "inline-flex", alignItems: "center", gap: "6px" }}
            >
              <Icon name="gem" size={14} /> Upgrade
            </button>
          </div>
        ) : (
          !formOpen && classes.length > 0 ? (
            <div style={{ textAlign: "center", marginBottom: "20px" }}>
              <button type="button" data-help="class-new" onClick={() => setFormOpen(true)} style={{ background: "white", border: `2px solid ${theme.accentSolid}`, color: theme.accentSolid, borderRadius: "12px", padding: "11px 20px", fontWeight: 800, fontSize: "16px", cursor: "pointer", fontFamily: theme.headingFont, display: "inline-flex", alignItems: "center", gap: "8px" }}>
                <Icon name="plus" size={14} /> New class
              </button>
            </div>
          ) : (
            <form onSubmit={handleCreate} data-help="class-new" style={{ background: "white", border: `2px solid ${hexToRgba(theme.accentSolid, 0.3)}`, borderRadius: "16px", padding: "16px 18px", marginBottom: "20px" }}>
              <h3 style={{ margin: "0 0 12px", fontSize: "18px", fontWeight: 900, color: "#1E1B4B", fontFamily: theme.headingFont }}>{classes.length === 0 ? "Make your first class" : "New class"}</h3>
              <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", marginBottom: "12px" }}>
                <label style={{ ...fieldLabel, flex: "2 1 220px" }}>Class name
                  <input value={newName} onChange={e => setNewName(e.target.value)} placeholder="e.g. Tuesday B2" style={fieldInput} />
                </label>
                <label style={{ ...fieldLabel, flex: "1 1 160px" }}>School (optional)
                  <input value={newSchool} onChange={e => setNewSchool(e.target.value)} style={fieldInput} />
                </label>
              </div>
              <div style={{ ...fieldLabel, marginBottom: "6px" }}>Level</div>
              <div role="radiogroup" aria-label="Level" style={{ display: "flex", gap: "7px", flexWrap: "wrap", marginBottom: "16px" }}>
                {LEVELS_META.map(l => (
                  <button
                    key={l.id} type="button" role="radio" aria-checked={newLevel === l.id} onClick={() => setNewLevel(l.id)}
                    style={{ background: newLevel === l.id ? l.color : "white", color: newLevel === l.id ? "white" : "#374151", border: `2px solid ${newLevel === l.id ? l.color : "#94A3B8"}`, borderRadius: "9px", padding: "7px 13px", cursor: "pointer", fontWeight: 700, fontSize: "14px" }}
                  >
                    {l.id === "all" ? "Any" : l.id}
                  </button>
                ))}
              </div>
              <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                <button
                  type="submit" disabled={creating || !newName.trim()}
                  style={{ background: `linear-gradient(135deg,${theme.accent[0]},${theme.accent[1]})`, color: "white", border: "none", borderRadius: "12px", padding: "12px 22px", fontSize: "16px", fontWeight: 800, cursor: creating || !newName.trim() ? "default" : "pointer", opacity: creating || !newName.trim() ? 0.6 : 1, fontFamily: theme.headingFont }}
                >
                  Create class
                </button>
                {classes.length > 0 && <button type="button" onClick={() => setFormOpen(false)} style={{ background: "none", border: "none", color: "#374151", fontWeight: 700, fontSize: "15px", cursor: "pointer", padding: "12px 8px" }}>Cancel</button>}
              </div>
            </form>
          )
        )}

        {error && (
          <div style={{ background: "#FEE2E2", color: "#991B1B", padding: "10px 14px", borderRadius: "10px", fontSize: "13px", marginBottom: "16px" }}>{error}</div>
        )}

        {classes === null ? !error && (
          <div style={{ textAlign: "center", color: "#4B5563", padding: "40px 0" }}>Loading your classes…</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
            {classes.map(cls => (
              <ClassCard
                key={cls.id} cls={cls} theme={theme} isPaid={isPaid}
                onResume={() => onResumeClass(cls)}
                onStart={() => onStartWithClass(cls)}
                onPreview={() => openPreview(cls)}
                onToggleLeaderboard={() => handleToggleLeaderboard(cls)}
                onDelete={() => handleDelete(cls)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
