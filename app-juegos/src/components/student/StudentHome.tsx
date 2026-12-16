import { useEffect, useMemo, useState } from "react";
import { LESSON_TOPICS, LEVEL_ORDER, LEVEL_COLOR, FOCUS_ORDER } from "../../data/learnTopics";
import { BADGES, isBadgeEarned, levelInfo, localDayKey, xpFromStats, type StudentStats } from "../../data/studentRewards";
import { MASCOT_OPTIONS } from "../../data/constants";
import { getLessonsDone, getStudentStats } from "../../lib/studentProgress";
import { chooseRole, getProfile, updateProfile } from "../../lib/profile";
import { Icon } from "../shared/Icon";
import { Confetti } from "../shared/Confetti";
import { MyClassesSection } from "./MyClassesSection";
import { CoveredForYouCard, type CoveredClass } from "./CoveredForYouCard";
import { getMyClasses, getClassCoverage } from "../../lib/classMembership";

// What a logged-in student sees instead of the teacher app: who they are (mascot, name), their level,
// today's goal and weekly streak, the next lesson to do, their classes, badges (with how close each
// locked one is) and progress through the A1-C1 library. Two big doors lead into the public Learn and
// Practice pages, which recognise a signed-in student and record progress (see useStudentSession).
// Same fixed sky/amber brand palette as the other public-facing screens, not the per-teacher Theme
// system. Every colour is spelled out (no inherited defaults) so a phone's automatic dark mode has
// nothing to invert into grey.
const INK = "#0C1E3D";
const SKY = "#0369A1";
const MUTED = "#4B5563";
const GOLD = "#F59E0B";

const EMPTY_STATS: StudentStats = { lessonsDone: 0, rounds: 0, correctAnswers: 0, perfectRounds: 0, streakDays: 0, classCheckins: 0, activeDays: [] };

const MASCOT_KEY = "classcade.studentMascot";
const SEEN_BADGES_KEY = "classcade.seenBadges";

const readMascot = (): string => {
  try { return localStorage.getItem(MASCOT_KEY) || "🦊"; } catch { return "🦊"; }
};
const readSeenBadges = (): string[] | null => {
  try {
    const raw = localStorage.getItem(SEEN_BADGES_KEY);
    return raw ? (JSON.parse(raw) as string[]) : null;
  } catch { return null; }
};
const writeSeenBadges = (ids: string[]) => {
  try { localStorage.setItem(SEEN_BADGES_KEY, JSON.stringify(ids)); } catch { /* storage blocked */ }
};

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
};

// The last seven calendar days ending today, oldest first, with the weekday initial for each.
function lastSevenDays(now = new Date()) {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now);
    d.setDate(d.getDate() - (6 - i));
    return { key: localDayKey(d), label: d.toLocaleDateString(undefined, { weekday: "narrow" }), isToday: i === 6 };
  });
}

// `preview` is the read-only "see what your students see" view a teacher opens from a class card: the
// class's REAL covered topics, with made-up game points (a few lessons, a short streak) so the page
// looks lived-in. Nothing is read from or written to any account in this mode, and the buttons that
// would change an account (name, class join, switch type) are hidden.
// With `data` it shows one real student's numbers (admin only); without it, sample game points.
export type StudentPreview = {
  banner: string;
  classes: CoveredClass[];
  onClose: () => void;
  data?: { stats: StudentStats; doneIds: string[]; displayName: string };
};

function sampleStats(): StudentStats {
  const now = new Date();
  const day = (back: number) => { const d = new Date(now); d.setDate(d.getDate() - back); return localDayKey(d); };
  return { lessonsDone: 4, rounds: 5, correctAnswers: 38, perfectRounds: 1, streakDays: 2, classCheckins: 3, activeDays: [day(0), day(1), day(3)] };
}

export function StudentHome({ onSwitchToTeacher, preview }: { onSwitchToTeacher: () => void; preview?: StudentPreview }) {
  const [coveredClasses, setCoveredClasses] = useState<CoveredClass[]>([]);
  const [stats, setStats] = useState<StudentStats | null>(null);
  const [doneIds, setDoneIds] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [switchError, setSwitchError] = useState("");
  const [mascot, setMascot] = useState(readMascot);
  const [pickingMascot, setPickingMascot] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [nameError, setNameError] = useState("");
  const [newBadges, setNewBadges] = useState<string[]>([]);

  useEffect(() => {
    if (preview) {
      const first = preview.classes[0]?.topicIds ?? [];
      setStats(preview.data?.stats ?? sampleStats());
      setDoneIds(new Set(preview.data?.doneIds ?? first.slice(0, 2)));
      setDisplayName(preview.data ? preview.data.displayName : "Sample student");
      setCoveredClasses(preview.classes);
      return;
    }
    document.title = "My Progress | ClassCade";
    getMyClasses()
      .then(async mine => {
        const approved = mine.filter(c => c.status === "approved");
        const loaded = await Promise.all(approved.map(async c => ({
          classId: c.class_id, className: c.class_name,
          topicIds: (await getClassCoverage(c.class_id).catch(() => [])).map(r => r.topicId),
        })));
        setCoveredClasses(loaded);
      })
      .catch(() => {});
    Promise.all([getStudentStats(), getLessonsDone()])
      .then(([s, lessons]) => { setStats(s); setDoneIds(new Set(lessons.keys())); })
      .catch(() => { setStats(EMPTY_STATS); setError("Couldn't load your progress just now. Try refreshing in a moment."); });
    getProfile().then(p => setDisplayName(p.display_name ?? "")).catch(() => {});
  }, [preview]);

  const level = useMemo(() => levelInfo(xpFromStats(stats ?? EMPTY_STATS)), [stats]);
  const badgeRows = useMemo(() => BADGES.map(b => {
    const p = b.progress(stats ?? EMPTY_STATS, level.level);
    return { badge: b, current: p.current, target: p.target, earned: p.current >= p.target };
  }), [stats, level.level]);
  const earnedCount = badgeRows.filter(r => r.earned).length;
  // The locked badge that is closest to done, shown as "Next up".
  const nextBadge = useMemo(
    () => badgeRows.filter(r => !r.earned && !r.badge.id.startsWith("level_")).sort((a, b) => b.current / b.target - a.current / a.target)[0] ?? null,
    [badgeRows],
  );

  // Celebrate badges earned since the student last looked. The very first visit only records what is
  // already earned (a student with history shouldn't get a pile of confetti for old badges).
  useEffect(() => {
    if (!stats || preview) return; // a preview must never touch this device's "seen badges" memory
    const earnedIds = BADGES.filter(b => isBadgeEarned(b, stats, level.level)).map(b => b.id);
    const seen = readSeenBadges();
    if (seen === null) { writeSeenBadges(earnedIds); return; }
    const fresh = earnedIds.filter(id => !seen.includes(id));
    if (fresh.length > 0) { setNewBadges(fresh); writeSeenBadges(earnedIds); }
  }, [stats, level.level, preview]);

  const week = useMemo(() => lastSevenDays(), []);
  const activeDays = useMemo(() => new Set(stats?.activeDays ?? []), [stats]);
  const doneToday = activeDays.has(week[6].key);

  const byLevel = useMemo(() => LEVEL_ORDER.map(lv => {
    const topics = LESSON_TOPICS.filter(t => t.meta.level === lv);
    return { level: lv, total: topics.length, done: topics.filter(t => doneIds.has(t.id)).length };
  }).filter(g => g.total > 0), [doneIds]);

  // The first not-yet-finished lesson, walking the library in the same level -> focus -> topic order
  // the Learn pages display it in. There is no per-class teacher pacing tracked anywhere in this app,
  // so this is "pick up where you left off in the whole library", not "what your teacher covered".
  const nextTopic = useMemo(() => {
    for (const lv of LEVEL_ORDER) {
      for (const focus of FOCUS_ORDER) {
        const match = LESSON_TOPICS.find(t => t.meta.level === lv && (t.meta.focus ?? "grammar") === focus && !doneIds.has(t.id));
        if (match) return { topic: match, level: lv };
      }
    }
    return null;
  }, [doneIds]);

  const isPreview = !!preview;
  const switchToTeacher = async () => {
    setSwitchError("");
    try {
      await chooseRole("teacher");
      onSwitchToTeacher();
    } catch (err) {
      setSwitchError(err instanceof Error ? err.message : "Couldn't switch. Please try again.");
    }
  };

  const pickMascot = (m: string) => {
    setMascot(m);
    setPickingMascot(false);
    try { localStorage.setItem(MASCOT_KEY, m); } catch { /* storage blocked */ }
  };

  const saveName = async () => {
    setNameError("");
    try {
      const clean = nameDraft.trim().slice(0, 30);
      await updateProfile({ displayName: clean });
      setDisplayName(clean);
      setEditingName(false);
    } catch {
      setNameError("Couldn't save that. Please try again.");
    }
  };

  const card: React.CSSProperties = { background: "#FFFFFF", border: `3px solid ${INK}`, borderRadius: "20px", boxShadow: `5px 5px 0 ${INK}`, padding: "18px", color: INK };
  const cardTitle: React.CSSProperties = { fontWeight: 900, fontSize: "13px", color: "#6B7280", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "12px" };
  const door: React.CSSProperties = {
    display: "flex", alignItems: "center", justifyContent: "center", gap: "8px", textDecoration: "none", borderRadius: "14px",
    padding: "12px", fontSize: "15px", fontWeight: 900, minHeight: "50px", boxSizing: "border-box",
  };
  const chip: React.CSSProperties = {
    display: "inline-flex", alignItems: "center", gap: "6px", background: "rgba(255,255,255,0.16)", color: "#FFFFFF",
    borderRadius: "999px", padding: "5px 12px", fontSize: "13px", fontWeight: 800,
  };

  const RING = 2 * Math.PI * 46;

  return (
    <div style={{ minHeight: "100vh", background: "#F0F9FF", fontFamily: "'Segoe UI',system-ui,sans-serif", color: INK, colorScheme: "light" }}>
      <Confetti active={newBadges.length > 0} />
      {preview && (
        <div style={{ position: "sticky", top: 0, zIndex: 50, background: "#FEF3C7", borderBottom: "3px solid #F59E0B", padding: "10px 16px", display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap", justifyContent: "space-between" }}>
          <span style={{ color: "#92400E", fontWeight: 800, fontSize: "13.5px" }}>
            {preview.banner}
          </span>
          <button type="button" onClick={preview.onClose} style={{ background: "#0C1E3D", color: "#FFFFFF", border: "none", borderRadius: "10px", padding: "8px 16px", fontWeight: 800, cursor: "pointer" }}>Close preview</button>
        </div>
      )}

      <div style={{ background: "linear-gradient(160deg,#0C1E3D 0%,#0369A1 55%,#0EA5E9 100%)", padding: "28px 18px 74px" }}>
        <div style={{ maxWidth: "920px", margin: "0 auto", display: "flex", alignItems: "center", gap: "18px", flexWrap: "wrap" }}>
          <button
            type="button" onClick={() => setPickingMascot(true)} aria-label="Change your mascot"
            style={{ position: "relative", width: "108px", height: "108px", padding: 0, border: "none", background: "none", cursor: "pointer", flexShrink: 0 }}
          >
            <svg width="108" height="108" viewBox="0 0 108 108" style={{ position: "absolute", inset: 0 }} aria-hidden="true">
              <circle cx="54" cy="54" r="46" fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="7" />
              <circle cx="54" cy="54" r="46" fill="none" stroke="#FCD34D" strokeWidth="7" strokeLinecap="round"
                strokeDasharray={RING} strokeDashoffset={RING * (1 - level.progress)} transform="rotate(-90 54 54)" />
            </svg>
            <span style={{ position: "absolute", inset: "14px", borderRadius: "50%", background: "#FFFFFF", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "46px" }}>{mascot}</span>
            <span style={{ position: "absolute", bottom: "-2px", left: "50%", transform: "translateX(-50%)", background: GOLD, color: INK, border: `2px solid ${INK}`, borderRadius: "999px", padding: "1px 10px", fontSize: "12px", fontWeight: 900, whiteSpace: "nowrap" }}>
              Level {level.level}
            </span>
          </button>

          <div style={{ flex: "1 1 220px", minWidth: 0 }}>
            <div style={{ color: "#BAE6FD", fontSize: "13px", fontWeight: 700 }}>{greeting()}</div>
            {editingName ? (
              <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap", marginTop: "4px" }}>
                <input
                  autoFocus value={nameDraft} maxLength={30} onChange={e => setNameDraft(e.target.value)}
                  onKeyDown={e => { if (e.key === "Enter") saveName(); }}
                  placeholder="Your name"
                  style={{ padding: "8px 10px", borderRadius: "10px", border: "2px solid #FFFFFF", fontSize: "16px", fontWeight: 700, color: INK, background: "#FFFFFF", width: "170px", maxWidth: "100%" }}
                />
                <button type="button" onClick={saveName} style={{ background: GOLD, color: INK, border: `2px solid ${INK}`, borderRadius: "10px", padding: "8px 14px", fontWeight: 900, cursor: "pointer" }}>Save</button>
                <button type="button" onClick={() => setEditingName(false)} style={{ background: "none", border: "none", color: "#BAE6FD", fontWeight: 700, cursor: "pointer" }}>Cancel</button>
                {nameError && <div role="alert" style={{ color: "#FCA5A5", fontSize: "12px", width: "100%" }}>{nameError}</div>}
              </div>
            ) : (
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <h1 style={{ color: "#FFFFFF", fontSize: "26px", fontWeight: 900, margin: 0, overflowWrap: "anywhere" }}>{displayName || "Your progress"}</h1>
                {!isPreview && <button
                  type="button" aria-label={displayName ? "Change your name" : "Add your name"}
                  onClick={() => { setNameDraft(displayName); setEditingName(true); }}
                  style={{ background: "rgba(255,255,255,0.16)", border: "none", borderRadius: "8px", width: "30px", height: "30px", color: "#FFFFFF", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}
                >
                  <Icon name="pencil" size={14} color="#FFFFFF" />
                </button>}
              </div>
            )}
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "10px" }}>
              <span style={chip}><Icon name="flame" size={14} color="#FCD34D" /> {stats?.streakDays ?? 0}-day streak</span>
              <span style={chip}><Icon name="bolt" size={14} color="#FCD34D" /> {level.xp} XP</span>
              <span style={chip}><Icon name="medal" size={14} color="#FCD34D" /> {earnedCount}/{BADGES.length} badges</span>
            </div>
            <div style={{ color: "#BAE6FD", fontSize: "12px", fontWeight: 700, marginTop: "10px" }}>{level.nextLevelAt - level.xp} XP to level {level.level + 1}</div>
          </div>
        </div>
      </div>

      <div style={{ maxWidth: "920px", margin: "-52px auto 0", padding: "0 16px 60px", display: "flex", flexDirection: "column", gap: "18px" }}>
        {error && <div role="alert" style={{ background: "#FEF3C7", color: "#92400E", borderRadius: "10px", padding: "10px 12px", fontSize: "13px" }}>{error}</div>}

        {newBadges.length > 0 && (
          <div role="status" style={{ ...card, background: "#FEF3C7", borderColor: GOLD, display: "flex", alignItems: "center", gap: "12px" }}>
            <span style={{ color: "#B45309" }}><Icon name="sparkle" size={30} /></span>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 900, fontSize: "16px", color: INK }}>New badge{newBadges.length > 1 ? "s" : ""} unlocked!</div>
              <div style={{ fontSize: "13px", color: "#92400E", fontWeight: 700 }}>{newBadges.map(id => BADGES.find(b => b.id === id)?.name).filter(Boolean).join(", ")}</div>
            </div>
            <button type="button" onClick={() => setNewBadges([])} aria-label="Dismiss" style={{ background: "none", border: "none", color: "#92400E", cursor: "pointer", fontSize: "18px" }}>✕</button>
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,300px),1fr))", gap: "18px", alignItems: "start" }}>
          <div style={card}>
            <div style={cardTitle}>Today</div>
            <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "14px" }}>
              <span style={{ width: "40px", height: "40px", borderRadius: "50%", background: doneToday ? "#22C55E" : "#E5E7EB", color: doneToday ? "#FFFFFF" : "#6B7280", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <Icon name={doneToday ? "check" : "target"} size={20} />
              </span>
              <div>
                <div style={{ fontWeight: 900, fontSize: "15px" }}>{doneToday ? "Today's goal done!" : "Today's goal"}</div>
                <div style={{ fontSize: "13px", color: MUTED }}>{doneToday ? "Nice work. Come back tomorrow to keep your streak." : "Finish one lesson or one practice quiz to keep your streak alive."}</div>
              </div>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: "6px" }}>
              {week.map(d => {
                const on = activeDays.has(d.key);
                return (
                  <div key={d.key} style={{ flex: 1, textAlign: "center" }}>
                    <div style={{
                      width: "100%", maxWidth: "40px", aspectRatio: "1", margin: "0 auto", borderRadius: "50%", boxSizing: "border-box",
                      background: on ? "linear-gradient(135deg,#FBBF24,#F59E0B)" : "#F3F4F6", border: d.isToday ? `3px solid ${INK}` : "3px solid transparent",
                      color: on ? INK : "#D1D5DB", display: "flex", alignItems: "center", justifyContent: "center",
                    }}>
                      <Icon name={on ? "flame" : "check"} size={16} />
                    </div>
                    <div style={{ fontSize: "11px", fontWeight: 800, color: d.isToday ? INK : "#6B7280", marginTop: "4px" }}>{d.label}</div>
                  </div>
                );
              })}
            </div>
          </div>

          <div style={card}>
            <div style={cardTitle}>Continue learning</div>
            {nextTopic ? (
              <>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "6px", flexWrap: "wrap" }}>
                  <span style={{ background: LEVEL_COLOR[nextTopic.level], color: "#FFFFFF", borderRadius: "999px", padding: "2px 10px", fontSize: "12px", fontWeight: 800 }}>{nextTopic.level}</span>
                  <span style={{ fontWeight: 900, fontSize: "17px", color: INK }}>{nextTopic.topic.lesson.title}</span>
                </div>
                <p style={{ margin: "0 0 14px", fontSize: "13px", lineHeight: 1.5, color: MUTED }}>
                  {nextTopic.topic.lesson.intro.length > 120 ? `${nextTopic.topic.lesson.intro.slice(0, 117).trimEnd()}...` : nextTopic.topic.lesson.intro}
                </p>
                <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                  <a href={`/learn/${nextTopic.topic.id}`} style={{ ...door, flex: "1 1 140px", background: "linear-gradient(135deg,#F59E0B,#D97706)", color: "#FFFFFF", border: `3px solid ${INK}` }}>
                    <Icon name="learn" size={16} color="#FFFFFF" /> Start lesson
                  </a>
                  <a href={`/practice?topic=${nextTopic.topic.id}`} style={{ ...door, flex: "1 1 140px", background: "#FFFFFF", color: SKY, border: `3px solid ${SKY}` }}>
                    <Icon name="target" size={16} /> Practice it
                  </a>
                </div>
              </>
            ) : (
              <div style={{ textAlign: "center", color: MUTED, fontSize: "14px", fontWeight: 700, padding: "8px 0" }}>
                You've finished every lesson in the library. Amazing work!
              </div>
            )}
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,200px),1fr))", gap: "12px" }}>
          <a href="/practice" style={{ ...door, fontSize: "16px", minHeight: "56px", background: "linear-gradient(135deg,#F59E0B,#D97706)", color: "#FFFFFF", border: `3px solid ${INK}` }}>
            <Icon name="target" size={18} color="#FFFFFF" /> Practice quiz
          </a>
          <a href="/learn" style={{ ...door, fontSize: "16px", minHeight: "56px", background: "#FFFFFF", color: SKY, border: `3px solid ${SKY}` }}>
            <Icon name="learn" size={18} /> Browse lessons
          </a>
        </div>

        <CoveredForYouCard classes={coveredClasses} doneIds={doneIds} cardStyle={card} />

        {!isPreview && <MyClassesSection cardStyle={card} doneIds={doneIds} />}

        <div style={card}>
          <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: "10px", flexWrap: "wrap", marginBottom: "12px" }}>
            <div style={{ fontWeight: 900, fontSize: "18px" }}>Badges · {earnedCount}/{BADGES.length}</div>
            {nextBadge && (
              <div style={{ fontSize: "12.5px", color: MUTED, fontWeight: 700 }}>
                Next up: <span style={{ color: INK, fontWeight: 900 }}>{nextBadge.badge.name}</span> ({nextBadge.current}/{nextBadge.target})
              </div>
            )}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(130px,1fr))", gap: "10px" }}>
            {badgeRows.map(({ badge: b, current, target, earned }) => (
              <div
                key={b.id}
                title={b.description}
                style={{
                  textAlign: "center", padding: "14px 8px 12px", borderRadius: "14px",
                  background: earned ? "linear-gradient(160deg,#FEF3C7,#FDE68A)" : "#F3F4F6",
                  border: `2px solid ${earned ? GOLD : "#E5E7EB"}`, boxShadow: earned ? "0 3px 0 #D97706" : "none",
                }}
              >
                <div style={{
                  width: "50px", height: "50px", margin: "0 auto 6px", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center",
                  background: earned ? "linear-gradient(135deg,#FBBF24,#D97706)" : "#E5E7EB", color: earned ? "#FFFFFF" : "#6B7280",
                }}>
                  <Icon name={earned ? b.icon : "lock"} size={24} />
                </div>
                <div style={{ fontWeight: 900, fontSize: "13px", color: earned ? INK : "#4B5563" }}>{b.name}</div>
                <div style={{ fontSize: "11px", color: earned ? "#92400E" : "#6B7280", marginTop: "2px", lineHeight: 1.3, minHeight: "28px" }}>{b.description}</div>
                {!earned && (
                  <div style={{ marginTop: "6px" }}>
                    <div style={{ height: "6px", background: "#D1D5DB", borderRadius: "999px", overflow: "hidden" }}>
                      <div style={{ height: "100%", width: `${(current / target) * 100}%`, background: SKY }} />
                    </div>
                    <div style={{ fontSize: "10.5px", fontWeight: 800, color: "#6B7280", marginTop: "3px" }}>{current}/{target}</div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        <div style={card}>
          <div style={{ fontWeight: 900, fontSize: "18px", marginBottom: "12px" }}>Lessons finished · {stats?.lessonsDone ?? 0}/{LESSON_TOPICS.length}</div>
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            {byLevel.map(g => (
              <a key={g.level} href="/learn" style={{ textDecoration: "none", display: "block", color: INK }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "13px", fontWeight: 800, marginBottom: "4px" }}>
                  <span style={{ background: LEVEL_COLOR[g.level], color: "#FFFFFF", borderRadius: "999px", padding: "1px 12px" }}>{g.level}</span>
                  <span style={{ color: INK }}>{g.done}/{g.total}</span>
                </div>
                <div style={{ height: "10px", background: "#E5E7EB", borderRadius: "999px", overflow: "hidden" }}>
                  <div style={{ height: "100%", width: `${(g.done / g.total) * 100}%`, background: LEVEL_COLOR[g.level], borderRadius: "999px" }} />
                </div>
              </a>
            ))}
          </div>
        </div>

        {!isPreview && <div style={{ textAlign: "center" }}>
          <button onClick={switchToTeacher} style={{ background: "none", border: "none", color: "#6B7280", fontSize: "12px", fontWeight: 700, cursor: "pointer", textDecoration: "underline" }}>
            Actually, I'm a teacher. Switch my account type.
          </button>
          {switchError && <div role="alert" style={{ color: "#991B1B", fontSize: "12px", marginTop: "6px" }}>{switchError}</div>}
        </div>}
      </div>

      {pickingMascot && (
        <div onClick={() => setPickingMascot(false)} style={{ position: "fixed", inset: 0, background: "rgba(10,15,30,0.6)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, padding: "20px" }}>
          <div onClick={e => e.stopPropagation()} style={{ ...card, maxWidth: "380px", width: "100%" }}>
            <div style={{ fontWeight: 900, fontSize: "18px", marginBottom: "4px" }}>Pick your mascot</div>
            <div style={{ fontSize: "13px", color: MUTED, marginBottom: "14px" }}>It shows next to your level.</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(6,1fr)", gap: "8px" }}>
              {MASCOT_OPTIONS.map(m => (
                <button
                  key={m} type="button" onClick={() => pickMascot(m)} aria-label={`Choose ${m}`}
                  style={{ fontSize: "28px", padding: "6px 0", borderRadius: "12px", cursor: "pointer", background: m === mascot ? "#E0F2FE" : "#FFFFFF", border: `2px solid ${m === mascot ? SKY : "#E5E7EB"}` }}
                >{m}</button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
