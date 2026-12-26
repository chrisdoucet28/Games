import { useEffect, useMemo, useState } from "react";
import { LESSON_TOPICS, LEVEL_ORDER, LEVEL_COLOR, FOCUS_ORDER } from "../../data/learnTopics";
import { BADGES, isBadgeEarned, levelInfo, localDayKey, xpFromStats, currentWeekDays, studyDaysThisWeek, weekStreak, WEEKLY_GOAL_OPTIONS, DEFAULT_WEEKLY_GOAL, type StudentStats } from "../../data/studentRewards";
import { EMPTY_WARDROBE, type WardrobeState } from "../../data/studentWardrobe";
import { getWardrobe, saveWardrobe } from "../../lib/studentWardrobe";
import { StudentAvatar } from "./StudentAvatar";
import { WardrobeModal } from "./WardrobeModal";
import { getLessonsDone, getPracticeHistory, getStudentStats, type PracticeRound } from "../../lib/studentProgress";
import { getStudentLogin, saveStudentSettings, type StudentLogin, type StudentSettings } from "../../lib/studentSettings";
import { clearPendingJoinCode, peekPendingJoinCode } from "../../lib/pendingJoin";
import { clearReturnToGame, gameJoinUrl, peekReturnToGame } from "../../lib/gameCode";
import { chooseRole, getProfile, updateProfile } from "../../lib/profile";
import { Icon, type IconName } from "../shared/Icon";
import { Confetti } from "../shared/Confetti";
import { MyClassesSection } from "./MyClassesSection";
import { ProgressTab } from "./ProgressTab";
import { AccountTab } from "./AccountTab";
import { SoloPicker } from "../solo/SoloPicker";
import { soloUrl } from "../../lib/soloGames";
import { CoveredForYouCard, type CoveredClass } from "./CoveredForYouCard";
import { SuggestedForYouCard } from "./SuggestedForYouCard";
import { MySentencesCard, NewNotesCard } from "./SentenceNotes";
import { getMySentences, markSentencesSeen, type MySentence } from "../../lib/studentSentences";
import { getMyClasses, getClassCoverage, getClassSuggestions } from "../../lib/classMembership";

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
const GOAL_KEY = "classcade.weeklyGoal";
const LEVEL_KEY = "classcade.studentLevel";

const readGoal = (): number => {
  try { const n = Number(localStorage.getItem(GOAL_KEY)); return WEEKLY_GOAL_OPTIONS.includes(n) ? n : DEFAULT_WEEKLY_GOAL; } catch { return DEFAULT_WEEKLY_GOAL; }
};
const readLevel = (): string => {
  try { const v = localStorage.getItem(LEVEL_KEY) || ""; return LEVEL_ORDER.includes(v) ? v : ""; } catch { return ""; }
};
const remember = (key: string, value: string) => {
  try { localStorage.setItem(key, value); } catch { /* storage blocked */ }
};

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

type Tab = "home" | "play" | "class" | "progress" | "badges" | "account";
const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: "home", label: "Home", icon: "house" },
  { id: "play", label: "Play", icon: "controller" },
  { id: "class", label: "Class", icon: "school" },
  { id: "progress", label: "Progress", icon: "chart" },
  { id: "badges", label: "Badges", icon: "medal" },
  { id: "account", label: "Account", icon: "gear" },
];
// The open tab is in the address (/#progress), so a refresh stays on it and links can point at one.
const tabFromHash = (): Tab => TABS.find(t => `#${t.id}` === window.location.hash)?.id ?? "home";

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
};

// `preview` is the read-only "see what your students see" view a teacher opens from a class card: the
// class's REAL covered topics, with made-up game points (a few lessons, a short streak) so the page
// looks lived-in. Nothing is read from or written to any account in this mode, and the buttons that
// would change an account (name, class join, switch type) are hidden.
// With `data` it shows one real student's numbers (admin only); without it, sample game points.
export type StudentPreview = {
  banner: string;
  classes: CoveredClass[];
  suggested?: CoveredClass[];
  onClose: () => void;
  data?: { stats: StudentStats; doneIds: string[]; displayName: string; wardrobe?: WardrobeState };
};

function sampleStats(): StudentStats {
  const now = new Date();
  const day = (back: number) => { const d = new Date(now); d.setDate(d.getDate() - back); return localDayKey(d); };
  return { lessonsDone: 4, rounds: 5, correctAnswers: 38, perfectRounds: 1, streakDays: 2, classCheckins: 3, classGames: 3, classWins: 1, classGameVariety: 2, activeDays: [day(0), day(1), day(3)] };
}

// What the teacher preview shows the mascot wearing, so the wardrobe looks lived-in.
const SAMPLE_WARDROBE: WardrobeState = { mascot: "🦊", equipped: { hat: "hat_grad", bg: "bg_ocean" }, owned: ["hat_grad", "bg_ocean"], spent: 105 };

export function StudentHome({ onSwitchToTeacher, preview }: { onSwitchToTeacher: () => void; preview?: StudentPreview }) {
  const [coveredClasses, setCoveredClasses] = useState<CoveredClass[]>([]);
  const [suggestedClasses, setSuggestedClasses] = useState<CoveredClass[]>([]);
  const [stats, setStats] = useState<StudentStats | null>(null);
  const [sentences, setSentences] = useState<MySentence[]>([]);
  const [doneIds, setDoneIds] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [switchError, setSwitchError] = useState("");
  const [wardrobe, setWardrobe] = useState<WardrobeState>(EMPTY_WARDROBE);
  const [wardrobeOpen, setWardrobeOpen] = useState(false);
  const [goal, setGoal] = useState(readGoal);
  const [studentLevel, setStudentLevel] = useState(readLevel);
  // The old device-only mascot choice; a preview (teacher or admin) must never show the viewer's own.
  const legacyMascot = useMemo(() => (preview ? "🦊" : readMascot()), [preview]);
  const mascot = wardrobe.mascot ?? legacyMascot;
  const [displayName, setDisplayName] = useState("");
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [nameError, setNameError] = useState("");
  const [newBadges, setNewBadges] = useState<string[]>([]);
  const [history, setHistory] = useState<PracticeRound[] | null | undefined>(preview ? undefined : null);
  const [login, setLogin] = useState<StudentLogin | null>(null);
  // A student who followed a class invite link lands on the form with their code already in it.
  const [invitedCode] = useState(() => (preview ? null : peekPendingJoinCode()));
  const [tab, setTab] = useState<Tab>(() => preview ? "home" : invitedCode ? "class" : tabFromHash());
  const [returnCode, setReturnCode] = useState(() => (preview ? null : peekReturnToGame()));
  const openTab = (t: Tab) => {
    setTab(t);
    // Moving on without joining: don't bring them back to the form on every visit.
    if (!preview && t !== "class") clearPendingJoinCode();
    if (!preview) window.history.replaceState(null, "", t === "home" ? window.location.pathname + window.location.search : `#${t}`);
  };

  useEffect(() => {
    if (preview) {
      const first = preview.classes[0]?.topicIds ?? [];
      setStats(preview.data?.stats ?? sampleStats());
      setDoneIds(new Set(preview.data?.doneIds ?? first.slice(0, 2)));
      setDisplayName(preview.data ? preview.data.displayName : "Sample student");
      setCoveredClasses(preview.classes);
      setSuggestedClasses(preview.suggested ?? []);
      setWardrobe(preview.data ? (preview.data.wardrobe ?? EMPTY_WARDROBE) : SAMPLE_WARDROBE);
      return;
    }
    getWardrobe().then(setWardrobe).catch(() => {});
    getMySentences().then(setSentences).catch(() => {});
    document.title = "My Progress | ClassCade";
    getMyClasses()
      .then(async mine => {
        const approved = mine.filter(c => c.status === "approved");
        const loaded = await Promise.all(approved.map(async c => ({
          classId: c.class_id, className: c.class_name,
          topicIds: (await getClassCoverage(c.class_id).catch(() => [])).map(r => r.topicId),
        })));
        setCoveredClasses(loaded);
        setSuggestedClasses(await Promise.all(approved.map(async c => ({
          classId: c.class_id, className: c.class_name,
          topicIds: await getClassSuggestions(c.class_id).catch(() => [] as string[]),
        }))));
      })
      .catch(() => {});
    Promise.all([getStudentStats(), getLessonsDone()])
      .then(([s, lessons]) => { setStats(s); setDoneIds(new Set(lessons.keys())); })
      .catch(() => { setStats(EMPTY_STATS); setError("Couldn't load your progress just now. Try refreshing in a moment."); });
    getProfile().then(p => setDisplayName(p.display_name ?? "")).catch(() => {});
    getPracticeHistory().then(setHistory).catch(() => setHistory(undefined));
    // Level and goal: the account's copy wins. A choice made before they were saved to the account is
    // copied up once, so nobody has to pick again.
    getStudentLogin().then(l => {
      if (!l) return;
      setLogin(l);
      const { studyLevel, weeklyGoal } = l.settings;
      const copyUp: StudentSettings = {};
      if (studyLevel && LEVEL_ORDER.includes(studyLevel)) { setStudentLevel(studyLevel); remember(LEVEL_KEY, studyLevel); }
      else if (readLevel()) copyUp.studyLevel = readLevel();
      if (weeklyGoal && WEEKLY_GOAL_OPTIONS.includes(weeklyGoal)) { setGoal(weeklyGoal); remember(GOAL_KEY, String(weeklyGoal)); }
      else if (localStorage.getItem(GOAL_KEY)) copyUp.weeklyGoal = readGoal();
      if (Object.keys(copyUp).length > 0) saveStudentSettings(copyUp).catch(() => {});
    }).catch(() => {});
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

  // Weekly goal: study on N days this week (a class check-in counts as a study day). No daily streak, so
  // a student whose class meets three times a week isn't punished for the days in between.
  const weekDays = useMemo(() => currentWeekDays(), []);
  const studied = useMemo(() => new Set(stats?.activeDays ?? []), [stats]);
  const daysDone = studyDaysThisWeek(stats?.activeDays ?? []);
  const goalMet = daysDone >= goal;
  const streakWeeks = weekStreak(stats?.activeDays ?? [], goal);
  const coins = Math.max(0, level.xp - wardrobe.spent);
  const earnedBadgeSet = useMemo(() => new Set(badgeRows.filter(r => r.earned).map(r => r.badge.id)), [badgeRows]);

  // The first not-yet-finished lesson, walking the library in the same level -> focus -> topic order
  // the Learn pages display it in. There is no per-class teacher pacing tracked anywhere in this app,
  // so this is "pick up where you left off in the whole library", not "what your teacher covered".
  // Starts at the level the student picked (a class may begin mid-B1, so "start at A1" is wrong for them),
  // then wraps around to the levels below it once everything above is finished.
  const nextTopic = useMemo(() => {
    const at = Math.max(0, LEVEL_ORDER.indexOf(studentLevel));
    for (const lv of [...LEVEL_ORDER.slice(at), ...LEVEL_ORDER.slice(0, at)]) {
      for (const focus of FOCUS_ORDER) {
        const match = LESSON_TOPICS.find(t => t.meta.level === lv && (t.meta.focus ?? "grammar") === focus && !doneIds.has(t.id));
        if (match) return { topic: match, level: lv };
      }
    }
    return null;
  }, [doneIds, studentLevel]);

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

  // Saves a wardrobe change: shown at once, then written to the account; if the write fails the change is
  // rolled back so what's on screen never claims coins were spent that weren't.
  const changeWardrobe = (next: WardrobeState) => {
    const before = wardrobe;
    setWardrobe(next);
    if (isPreview) return;
    if (next.mascot) remember(MASCOT_KEY, next.mascot);
    saveWardrobe(next).catch(() => { setWardrobe(before); setError("Couldn't save that change. Please try again."); });
  };
  const saveSetting = (s: StudentSettings) => { saveStudentSettings(s).catch(() => setError("Saved on this device only. Check your connection and pick it again.")); };
  const pickGoal = (n: number) => { setGoal(n); if (!isPreview) { remember(GOAL_KEY, String(n)); saveSetting({ weeklyGoal: n }); } };
  const pickLevel = (lv: string) => { setStudentLevel(lv); if (!isPreview) { remember(LEVEL_KEY, lv); saveSetting({ studyLevel: lv }); } };

  const readNotes = (ids: string[]) => {
    setSentences(all => all.map(s => (ids.includes(s.id) ? { ...s, seen: true } : s)));
    markSentencesSeen(ids).catch(() => {}); // the notes simply come back on the next visit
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
            type="button" onClick={() => setWardrobeOpen(true)} aria-label="Change your mascot and outfit"
            style={{ position: "relative", width: "108px", height: "108px", padding: 0, border: "none", background: "none", cursor: "pointer", flexShrink: 0 }}
          >
            <svg width="108" height="108" viewBox="0 0 108 108" style={{ position: "absolute", inset: 0 }} aria-hidden="true">
              <circle cx="54" cy="54" r="46" fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="7" />
              <circle cx="54" cy="54" r="46" fill="none" stroke="#FCD34D" strokeWidth="7" strokeLinecap="round"
                strokeDasharray={RING} strokeDashoffset={RING * (1 - level.progress)} transform="rotate(-90 54 54)" />
            </svg>
            <span style={{ position: "absolute", inset: "14px" }}><StudentAvatar mascot={mascot} equipped={wardrobe.equipped} size={80} /></span>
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
              <span style={chip}><Icon name="flame" size={14} color="#FCD34D" /> {daysDone}/{goal} this week</span>
              <span style={chip}><Icon name="bolt" size={14} color="#FCD34D" /> {level.xp} XP</span>
              <span style={chip}><Icon name="coin" size={14} color="#FCD34D" /> {coins} coins</span>
              <span style={chip}><Icon name="medal" size={14} color="#FCD34D" /> {earnedCount}/{BADGES.length} badges</span>
              <button type="button" onClick={() => setWardrobeOpen(true)} style={{ ...chip, background: GOLD, color: INK, border: "none", cursor: "pointer" }}>Dress up</button>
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

        {returnCode && (
          <div style={{ ...card, background: "#FEF3C7", borderColor: GOLD, display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
            <strong style={{ flex: "1 1 180px", fontSize: "16px" }}>You're logged in. Your class game is waiting.</strong>
            <a href={gameJoinUrl(returnCode)} style={{ ...door, background: "linear-gradient(135deg,#F59E0B,#D97706)", color: "#FFFFFF", border: `3px solid ${INK}` }}>Back to the game</a>
            <button type="button" aria-label="Dismiss" onClick={() => { clearReturnToGame(); setReturnCode(null); }} style={{ background: "none", border: "none", color: "#92400E", cursor: "pointer", fontSize: "18px" }}>✕</button>
          </div>
        )}

        <nav aria-label="My page" style={{ display: "flex", gap: "4px", background: "#FFFFFF", border: `3px solid ${INK}`, borderRadius: "18px", padding: "5px", boxShadow: `4px 4px 0 ${INK}` }}>
          {TABS.filter(t => !isPreview || t.id !== "account").map(t => (
            <button key={t.id} type="button" onClick={() => openTab(t.id)} aria-current={tab === t.id ? "page" : undefined}
              style={{ flex: "1 1 0", minWidth: 0, minHeight: "54px", padding: "6px 2px", border: "none", borderRadius: "12px", cursor: "pointer", fontFamily: "inherit", fontWeight: 900, fontSize: "clamp(11px,3.2vw,15px)", background: tab === t.id ? SKY : "transparent", color: tab === t.id ? "#FFFFFF" : MUTED, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "3px" }}>
              <Icon name={t.icon} size={18} /> {t.label}
            </button>
          ))}
        </nav>

        {tab === "home" && <>
        <NewNotesCard sentences={sentences} cardStyle={card} onRead={readNotes} />
        <CoveredForYouCard classes={coveredClasses} doneIds={doneIds} cardStyle={card} onSeeAll={isPreview ? undefined : () => openTab("class")} />
        <SuggestedForYouCard classes={suggestedClasses} doneIds={doneIds} cardStyle={card} />

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,300px),1fr))", gap: "18px", alignItems: "start" }}>
          <div style={card}>
            <div style={cardTitle}>This week</div>
            <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "14px" }}>
              <span style={{ width: "40px", height: "40px", borderRadius: "50%", background: goalMet ? "#22C55E" : "#E5E7EB", color: goalMet ? "#FFFFFF" : "#4B5563", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <Icon name={goalMet ? "check" : "target"} size={20} />
              </span>
              <div>
                <div style={{ fontWeight: 900, fontSize: "15px" }}>{goalMet ? "Weekly goal reached!" : `${daysDone} of ${goal} study days`}</div>
                <div style={{ fontSize: "13px", color: MUTED }}>
                  {goalMet
                    ? "Anything extra this week is a bonus."
                    : `Study on ${goal - daysDone} more day${goal - daysDone === 1 ? "" : "s"} this week. A lesson, a quiz or a game counts.`}
                </div>
              </div>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: "6px" }}>
              {weekDays.map(d => {
                const on = studied.has(d.key);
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
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap", marginTop: "14px", fontSize: "12.5px", color: MUTED, fontWeight: 700 }}>
              <span>{streakWeeks > 0 ? `${streakWeeks} week${streakWeeks === 1 ? "" : "s"} in a row` : "A new week, a fresh start."}</span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                My goal:
                {WEEKLY_GOAL_OPTIONS.map(n => (
                  <button key={n} type="button" onClick={() => pickGoal(n)} aria-pressed={n === goal}
                    style={{ minWidth: "30px", padding: "3px 8px", borderRadius: "8px", border: `2px solid ${n === goal ? SKY : "#E5E7EB"}`, background: n === goal ? "#E0F2FE" : "#FFFFFF", color: n === goal ? SKY : MUTED, fontWeight: 900, cursor: "pointer" }}>{n}</button>
                ))}
                days
              </span>
            </div>
          </div>

          <div style={card}>
            <div style={cardTitle}>Continue learning</div>
            <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap", marginBottom: "12px", fontSize: "12.5px", fontWeight: 700, color: MUTED }}>
              <span>{studentLevel ? "Your level:" : "Pick your level:"}</span>
              {LEVEL_ORDER.map(lv => (
                <button key={lv} type="button" onClick={() => pickLevel(lv)} aria-pressed={lv === studentLevel}
                  style={{ padding: "3px 10px", borderRadius: "999px", border: `2px solid ${lv === studentLevel ? LEVEL_COLOR[lv] : "#E5E7EB"}`, background: lv === studentLevel ? LEVEL_COLOR[lv] : "#FFFFFF", color: lv === studentLevel ? "#FFFFFF" : MUTED, fontWeight: 900, cursor: "pointer" }}>{lv}</button>
              ))}
            </div>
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
          <button type="button" onClick={() => { openTab("play"); window.scrollTo(0, 0); }} style={{ ...door, fontSize: "16px", minHeight: "56px", fontFamily: "inherit", cursor: "pointer", background: "linear-gradient(135deg,#F59E0B,#D97706)", color: "#FFFFFF", border: `3px solid ${INK}` }}>
            <Icon name="controller" size={18} color="#FFFFFF" /> Play a game
          </button>
          <a href="/practice" style={{ ...door, fontSize: "16px", minHeight: "56px", background: "#FFFFFF", color: SKY, border: `3px solid ${SKY}` }}>
            <Icon name="target" size={18} /> Practice quiz
          </a>
          <a href="/learn" style={{ ...door, fontSize: "16px", minHeight: "56px", background: "#FFFFFF", color: SKY, border: `3px solid ${SKY}` }}>
            <Icon name="learn" size={18} /> Browse lessons
          </a>
          <a href="/join" style={{ ...door, fontSize: "16px", minHeight: "56px", background: "#FFFFFF", color: SKY, border: `3px solid ${SKY}` }}>
            <Icon name="phone" size={18} /> Join a game in class
          </a>
        </div>
        </>}

        {tab === "play" && (
          <div style={card}>
            <SoloPicker classes={coveredClasses} startLevel={studentLevel} onStart={(game, topics) => {
              // A teacher looking at the preview keeps it open; the game opens beside it.
              if (isPreview) window.open(soloUrl(game, topics), "_blank", "noopener");
              else window.location.href = soloUrl(game, topics);
            }} />
          </div>
        )}

        {tab === "class" && (isPreview
          ? <div style={{ ...card, fontSize: "14px", lineHeight: 1.5, color: MUTED }}>Here students type your class code, see the team they play on, and see every topic the class has covered.</div>
          : <><MyClassesSection cardStyle={card} doneIds={doneIds} invitedCode={invitedCode} /><MySentencesCard sentences={sentences} cardStyle={card} /></>)}

        {tab === "progress" && <ProgressTab stats={stats ?? EMPTY_STATS} doneIds={doneIds} history={history} cardStyle={card} />}

        {tab === "badges" && <div style={card}>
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
        </div>}

        {tab === "account" && !isPreview && <AccountTab login={login} cardStyle={card} onSwitchToTeacher={switchToTeacher} switchError={switchError} />}
      </div>

      {wardrobeOpen && (
        <WardrobeModal
          wardrobe={wardrobe} mascot={mascot} coins={coins} earnedBadges={earnedBadgeSet} readOnly={isPreview}
          onChange={changeWardrobe} onClose={() => setWardrobeOpen(false)}
        />
      )}
    </div>
  );
}
