import { useEffect, useMemo, useRef, useState } from "react";
import { TOPIC_OPTIONS } from "../../data/topicOptions";
import { LEVELS_META } from "../../data/constants";
import { FOCUS_ORDER, FOCUS_LABEL, matchesTopicSearch } from "../../data/learnTopics";
import { getPracticeQuestions, type PracticeItem } from "../../lib/practiceContent";
import { setMetaDescription } from "../../lib/pageMeta";
import { PRACTICE_TITLE, PRACTICE_DESCRIPTION } from "../../lib/seo";
import { useStudentSession } from "../../hooks/useStudentSession";
import { getStudentStats, recordPracticeRound } from "../../lib/studentProgress";
import { BADGES, earnedBadgeIds, levelInfo, xpForRound, xpFromStats, type StudentStats } from "../../data/studentRewards";
import { PracticeQuizCard } from "./PracticeQuizCard";
import { Icon } from "./Icon";

// Public, no-login solo practice quiz — reachable at /practice, same pathname-check precedent as
// /learn (see App.tsx). Same visual family as PublicLearnIndexScreen.tsx/PrivacyPolicyScreen.tsx:
// fixed Sky/amber brand palette, not the per-teacher Theme system (a logged-out visitor has no
// teacher theme). No accounts, no backend — a session lives in React state only and resets on
// refresh; see the "Practice Mode" plan for why (no cross-device progress needed for v1).
const INK = "#0C1E3D";
const SKY = "#0369A1";
const BG = "#F0F9FF";

// A round is a short lesson check, not the topic's whole question bank (a single topic can hold
// well over 100 items) — the student picks 10, 15 or 25 and can always start another round.
const SESSION_LENGTHS = [10, 15, 25];
const DEFAULT_SESSION_LENGTH = 15;

const FOCUS_FILTERS = [{ id: "all", label: "All" }, ...FOCUS_ORDER.map(f => ({ id: f, label: FOCUS_LABEL[f] }))];
const TOPIC_LABEL_BY_ID: Record<string, string> = Object.fromEntries(TOPIC_OPTIONS.map(t => [t.value, t.label]));
const SELECTABLE_TOPICS = TOPIC_OPTIONS.filter(t => t.value !== "ai");

function scoreMessage(correct: number, total: number): string {
  if (total === 0) return "";
  const pct = correct / total;
  if (pct >= 0.9) return "Amazing work!";
  if (pct >= 0.7) return "Great job!";
  if (pct >= 0.5) return "Good effort — keep going!";
  return "Keep practicing, you've got this!";
}

// What a signed-in student gets back after a finished round — computed by comparing their totals
// from just before and just after it was recorded.
type RoundReward =
  | { status: "saving" }
  | { status: "error" }
  | { status: "saved"; xp: number; level: number; leveledUp: boolean; newBadgeNames: string[] };

export function PracticeScreen() {
  useEffect(() => {
    document.title = PRACTICE_TITLE;
    setMetaDescription(PRACTICE_DESCRIPTION);
  }, []);

  // Everything student-specific is additive: logged out (and for teachers) this screen behaves
  // exactly as it always has. `?topic=<id>` (used by the lesson page's "Practice this topic" link)
  // just preselects that topic.
  const { isStudent, loggedIn } = useStudentSession();
  const [statsBefore, setStatsBefore] = useState<StudentStats | null>(null);
  const [reward, setReward] = useState<RoundReward | null>(null);
  const roundIdRef = useRef("");
  useEffect(() => {
    if (!isStudent) return;
    getStudentStats().then(setStatsBefore).catch(() => {});
  }, [isStudent]);

  const [screen, setScreen] = useState<"picker" | "quiz" | "summary">("picker");
  const [levelFilter, setLevelFilter] = useState("all");
  const [focusFilter, setFocusFilter] = useState("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedTopics, setSelectedTopics] = useState<string[]>(() => {
    const params = new URLSearchParams(window.location.search);
    // ?topics=a,b,c (comma-separated) -- used by "Practice everything covered" on a class's
    // coverage panel. Checked first; ?topic=<id> (singular, the lesson page's own "Practice this
    // topic" link) still works unchanged for backward compatibility.
    const topics = params.get("topics");
    if (topics) {
      const ids = topics.split(",").map(s => s.trim()).filter(id => SELECTABLE_TOPICS.some(t => t.value === id));
      if (ids.length > 0) return ids;
    }
    const topic = params.get("topic");
    return topic && SELECTABLE_TOPICS.some(t => t.value === topic) ? [topic] : [];
  });
  const [sessionLength, setSessionLength] = useState(DEFAULT_SESSION_LENGTH);

  const [items, setItems] = useState<PracticeItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [missed, setMissed] = useState<PracticeItem[]>([]);

  const filteredTopics = useMemo(() => {
    return SELECTABLE_TOPICS.filter(t =>
      (levelFilter === "all" || t.level === levelFilter) &&
      (focusFilter === "all" || t.focus === focusFilter) &&
      matchesTopicSearch(t.label, searchTerm)
    );
  }, [levelFilter, focusFilter, searchTerm]);

  const toggleTopic = (value: string) => {
    setSelectedTopics(prev => prev.includes(value) ? prev.filter(v => v !== value) : [...prev, value]);
  };

  // The same questions they just got wrong, as a new round.
  const retryMissed = () => {
    roundIdRef.current = crypto.randomUUID();
    setReward(null);
    setItems(missed);
    setMissed([]);
    setCurrentIndex(0);
    setCorrectCount(0);
    setScreen("quiz");
    window.scrollTo(0, 0);
  };

  const startQuiz = async () => {
    setLoading(true);
    setScreen("quiz");
    setReward(null);
    // Generated when the round STARTS so recording it twice (a re-render, a retry) can't double the XP.
    roundIdRef.current = crypto.randomUUID();
    // The pool is already shuffled (and interleaved across topics), so the first N is a fair random
    // sample — a session is a quick lesson check, not the topic's entire question bank.
    // If the question bank can't be downloaded (a dropped phone connection, and the one automatic
    // reload in main.tsx already used up), say so instead of leaving "Loading questions…" up forever.
    let pool: PracticeItem[];
    try {
      pool = (await getPracticeQuestions(selectedTopics)).slice(0, sessionLength);
    } catch (error) {
      console.error("Practice questions failed to load", error);
      setLoadFailed(true);
      setLoading(false);
      return;
    }
    setLoadFailed(false);
    setItems(pool);
    setCurrentIndex(0);
    setCorrectCount(0);
    setMissed([]);
    setLoading(false);
  };

  const handleAnswered = (correct: boolean) => {
    if (correct) setCorrectCount(c => c + 1);
    else setMissed(prev => [...prev, items[currentIndex]]);
  };

  // Called from handleNext (not an effect on the summary screen) because React StrictMode runs
  // effects twice in dev — this must fire exactly once per finished round. Topics come from the
  // questions actually asked, since the round is a random slice and may not touch every topic picked.
  const reportRound = async () => {
    const topics = [...new Set(items.map(i => i.sourceTopic))];
    setReward({ status: "saving" });
    try {
      const before = statsBefore ?? (await getStudentStats());
      await recordPracticeRound({ id: roundIdRef.current, topics, correct: correctCount, total: items.length });
      const after = await getStudentStats();
      const beforeBadges = new Set(earnedBadgeIds(before));
      const beforeLevel = levelInfo(xpFromStats(before)).level;
      const afterLevel = levelInfo(xpFromStats(after)).level;
      setStatsBefore(after);
      setReward({
        status: "saved",
        xp: xpForRound(correctCount, items.length),
        level: afterLevel,
        leveledUp: afterLevel > beforeLevel,
        newBadgeNames: BADGES.filter(b => earnedBadgeIds(after).includes(b.id) && !beforeBadges.has(b.id)).map(b => b.name),
      });
    } catch {
      setReward({ status: "error" });
    }
  };

  const handleNext = () => {
    if (currentIndex + 1 >= items.length) {
      setScreen("summary");
      if (isStudent) void reportRound();
    } else {
      // Absolute (not `i => i + 1`) so two taps landing on the same stale button set the same
      // question instead of skipping one — or running past the end of the round.
      setCurrentIndex(currentIndex + 1);
    }
  };

  return (
    <div style={{ minHeight: "100vh", background: BG, fontFamily: "'Segoe UI',system-ui,sans-serif" }}>
      {/* Full-height intro hero only on the picker — it's a one-time "here's what this page is"
          moment. On a phone, keeping it at full size through the quiz and summary too ate roughly a
          third of the screen on every single question for chrome that had already done its job (and
          on the summary, its own "pick a few topics" copy sits oddly right above a finished score).
          A slim bar during quiz/summary keeps the branding and back-to-picker link without the tax. */}
      {screen === "picker" ? (
        <div style={{ background: "linear-gradient(160deg,#0C1E3D 0%,#0369A1 45%,#0EA5E9 100%)", padding: "40px 20px 32px", textAlign: "center" }}>
          <Icon name="target" size={36} color="white" style={{ marginBottom: "8px" }} />
          <h1 style={{ color: "white", fontSize: "26px", fontWeight: "900", margin: 0 }}>Practice on Your Own</h1>
          <p style={{ color: "#BAE6FD", fontSize: "14px", maxWidth: "480px", margin: "10px auto 0", lineHeight: 1.6 }}>
            {/* "No account needed" is only true — and only worth saying — to someone who doesn't have
                one yet; a signed-in visitor has already logged in to see whatever page sent them here
                (or is logged in from earlier), so telling them the opposite of what's now true reads
                as a leftover from the logged-out version of this page, not a real message. */}
            {loggedIn
              ? "Pick a few topics and check yourself with an instant quiz — great practice any time, right from your phone."
              : "Pick a few topics and check yourself with an instant quiz — no account needed, works great on your phone."}
          </p>
        </div>
      ) : (
        <div style={{ background: "linear-gradient(160deg,#0C1E3D 0%,#0369A1 45%,#0EA5E9 100%)", padding: "14px 20px", display: "flex", alignItems: "center", justifyContent: "center", gap: "8px" }}>
          <Icon name="target" size={16} color="white" />
          <span style={{ color: "white", fontSize: "15px", fontWeight: "900" }}>Practice on Your Own</span>
        </div>
      )}

      <div style={{ maxWidth: "480px", margin: "0 auto", padding: "24px 20px 100px" }}>
        {screen === "picker" && (
          <PracticePicker
            levelFilter={levelFilter} setLevelFilter={setLevelFilter}
            focusFilter={focusFilter} setFocusFilter={setFocusFilter}
            searchTerm={searchTerm} setSearchTerm={setSearchTerm}
            filteredTopics={filteredTopics}
            selectedTopics={selectedTopics} toggleTopic={toggleTopic}
            sessionLength={sessionLength} setSessionLength={setSessionLength}
            onStart={startQuiz}
          />
        )}

        {screen === "quiz" && (
          <PracticeQuiz
            loading={loading}
            loadFailed={loadFailed}
            items={items}
            currentIndex={currentIndex}
            correctCount={correctCount}
            onAnswered={handleAnswered}
            onNext={handleNext}
            onBackToPicker={() => setScreen("picker")}
          />
        )}

        {screen === "summary" && (
          <PracticeSummary
            correctCount={correctCount}
            total={items.length}
            isStudent={isStudent}
            loggedIn={loggedIn}
            reward={reward}
            missed={missed}
            onRetryMissed={retryMissed}
            onPracticeAgain={startQuiz}
            onChangeTopics={() => setScreen("picker")}
          />
        )}

        <a href="/" style={{ display: "inline-flex", alignItems: "center", gap: "6px", marginTop: "28px", color: SKY, fontWeight: "700", textDecoration: "none" }}>
          <Icon name="back" size={13} /> {isStudent ? "Back to my page" : "Back to ClassCade"}
        </a>
      </div>
    </div>
  );
}

interface PracticePickerProps {
  levelFilter: string; setLevelFilter: (v: string) => void;
  focusFilter: string; setFocusFilter: (v: string) => void;
  searchTerm: string; setSearchTerm: (v: string) => void;
  filteredTopics: typeof TOPIC_OPTIONS;
  selectedTopics: string[]; toggleTopic: (v: string) => void;
  sessionLength: number; setSessionLength: (n: number) => void;
  onStart: () => void;
}

function PracticePicker({ levelFilter, setLevelFilter, focusFilter, setFocusFilter, searchTerm, setSearchTerm, filteredTopics, selectedTopics, toggleTopic, sessionLength, setSessionLength, onStart }: PracticePickerProps) {
  return (
    <div>
      <div style={{ marginBottom: "16px" }}>
        <div style={{ color: "#6B7280", fontSize: "12px", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "8px" }}>Level</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
          {LEVELS_META.map(l => (
            <button key={l.id} onClick={() => setLevelFilter(l.id)} style={chipStyle(levelFilter === l.id, l.color)}>
              {l.id === "all" ? "All" : l.id}
            </button>
          ))}
        </div>
      </div>

      <div style={{ marginBottom: "20px" }}>
        <div style={{ color: "#6B7280", fontSize: "12px", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "8px" }}>Focus</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
          {FOCUS_FILTERS.map(f => (
            <button key={f.id} onClick={() => setFocusFilter(f.id)} style={chipStyle(focusFilter === f.id, SKY)}>
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div style={{ marginBottom: "20px" }}>
        <div style={{ color: "#6B7280", fontSize: "12px", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "8px" }}>Questions per round</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
          {SESSION_LENGTHS.map(n => (
            <button key={n} onClick={() => setSessionLength(n)} style={chipStyle(sessionLength === n, SKY)}>{n}</button>
          ))}
        </div>
      </div>

      <div style={{ position: "relative", marginBottom: "14px" }}>
        <Icon name="search" size={14} color="#9CA3AF" style={{ position: "absolute", left: "12px", top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }} />
        <input
          type="text"
          value={searchTerm}
          onChange={e => setSearchTerm(e.target.value)}
          placeholder="Search topics..."
          style={{
            width: "100%", boxSizing: "border-box", padding: "9px 34px 9px 32px",
            border: "2px solid #E5E7EB", borderRadius: "10px", fontSize: "13px",
            fontWeight: "600", color: INK, outline: "none",
          }}
        />
        {searchTerm !== "" && (
          <button
            type="button"
            onClick={() => setSearchTerm("")}
            aria-label="Clear search"
            style={{ position: "absolute", right: "8px", top: "50%", transform: "translateY(-50%)", background: "#F3F4F6", border: "none", borderRadius: "50%", width: "18px", height: "18px", color: "#6B7280", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
          >
            <Icon name="close" size={9} />
          </button>
        )}
      </div>

      <div style={{ color: "#6B7280", fontSize: "12px", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "8px" }}>
        Topics ({filteredTopics.length})
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginBottom: "24px" }}>
        {filteredTopics.map(t => (
          <button key={t.value} onClick={() => toggleTopic(t.value)} style={chipStyle(selectedTopics.includes(t.value), "#F59E0B")}>
            {selectedTopics.includes(t.value) && <Icon name="check" size={11} color="white" style={{ marginRight: "5px" }} />}
            {t.label}
          </button>
        ))}
        {filteredTopics.length === 0 && (
          <p style={{ color: "#6B7280", fontSize: "13px" }}>No topics match this filter — try a different search, level, or focus.</p>
        )}
      </div>

      <div style={{ position: "fixed", left: 0, right: 0, bottom: 0, background: "white", borderTop: `2px solid ${INK}`, padding: "14px 20px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
        <span style={{ fontSize: "13px", fontWeight: 800, color: INK }}>{selectedTopics.length} selected</span>
        <button
          onClick={onStart}
          disabled={selectedTopics.length === 0}
          style={{
            background: selectedTopics.length === 0 ? "#D1D5DB" : "linear-gradient(135deg,#F59E0B,#D97706)",
            color: "white", border: `3px solid ${INK}`, borderRadius: "14px", padding: "13px 26px",
            fontSize: "15px", fontWeight: 900, cursor: selectedTopics.length === 0 ? "not-allowed" : "pointer", minHeight: "48px",
          }}
        >
          Start Practicing
        </button>
      </div>
    </div>
  );
}

function chipStyle(active: boolean, activeColor: string): React.CSSProperties {
  return {
    display: "inline-flex", alignItems: "center", background: active ? activeColor : "white",
    color: active ? "white" : INK, border: `2px solid ${active ? activeColor : "#E5E7EB"}`,
    borderRadius: "999px", padding: "9px 16px", fontSize: "13px", fontWeight: 800, cursor: "pointer", minHeight: "40px",
  };
}

interface PracticeQuizProps {
  loading: boolean;
  loadFailed: boolean;
  items: PracticeItem[];
  currentIndex: number;
  correctCount: number;
  onAnswered: (correct: boolean) => void;
  onNext: () => void;
  onBackToPicker: () => void;
}

function PracticeQuiz({ loading, loadFailed, items, currentIndex, correctCount, onAnswered, onNext, onBackToPicker }: PracticeQuizProps) {
  if (loading) {
    return <p style={{ textAlign: "center", color: "#6B7280", fontWeight: 700 }}>Loading questions…</p>;
  }

  if (loadFailed) {
    return (
      <div style={{ textAlign: "center" }}>
        <p style={{ color: "#6B7280", fontSize: "14px", marginBottom: "16px" }}>
          The questions didn't load. Check your internet connection and try again.
          {/* A reload, not another import(): Chrome remembers a failed module download for the rest of
              the page's life, so asking again without reloading would fail the same way. */}
        </p>
        <button onClick={() => window.location.reload()} style={{ background: SKY, color: "white", border: "none", borderRadius: "12px", padding: "12px 24px", fontSize: "14px", fontWeight: 800, cursor: "pointer" }}>
          Try Again
        </button>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div style={{ textAlign: "center" }}>
        <p style={{ color: "#6B7280", fontSize: "14px", marginBottom: "16px" }}>
          No practice questions found for those topics yet — try picking a few more.
        </p>
        <button onClick={onBackToPicker} style={{ background: SKY, color: "white", border: "none", borderRadius: "12px", padding: "12px 24px", fontSize: "14px", fontWeight: 800, cursor: "pointer" }}>
          Choose Different Topics
        </button>
      </div>
    );
  }

  const current = items[currentIndex];

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "14px" }}>
        <button onClick={onBackToPicker} style={{ background: "none", border: "none", color: SKY, fontWeight: 800, fontSize: "13px", cursor: "pointer", padding: 0, display: "flex", alignItems: "center", gap: "4px" }}>
          <Icon name="back" size={12} /> Topics
        </button>
        <span style={{ fontSize: "13px", fontWeight: 800, color: "#6B7280" }}>Question {currentIndex + 1} of {items.length}</span>
      </div>
      <div style={{ height: "6px", background: "#E5E7EB", borderRadius: "999px", marginBottom: "20px", overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${((currentIndex) / items.length) * 100}%`, background: "linear-gradient(90deg,#F59E0B,#D97706)" }} />
      </div>

      <PracticeQuizCard
        key={currentIndex}
        item={current}
        topicLabel={TOPIC_LABEL_BY_ID[current.sourceTopic] ?? current.sourceTopic}
        onAnswered={onAnswered}
        onNext={onNext}
      />

      <p style={{ textAlign: "center", color: "#9CA3AF", fontSize: "12px", marginTop: "16px" }}>{correctCount} correct so far</p>
    </div>
  );
}

interface PracticeSummaryProps {
  correctCount: number; total: number;
  isStudent: boolean; loggedIn: boolean; reward: RoundReward | null;
  missed: PracticeItem[]; onRetryMissed: () => void;
  onPracticeAgain: () => void; onChangeTopics: () => void;
}

// A missed question and its answer, for the list after a round.
function missedText(item: PracticeItem): { question: string; answer: string } {
  if (item.kind === "mcq") return { question: item.prompt, answer: item.choices[item.correctIdx] };
  if (item.kind === "auction") return { question: item.sentence, answer: item.explanation ?? (item.isCorrect ? "This sentence is correct." : "This sentence has a mistake.") };
  return { question: String(item.question.question ?? ""), answer: String(item.question.answer ?? "") };
}

function PracticeSummary({ correctCount, total, isStudent, loggedIn, reward, missed, onRetryMissed, onPracticeAgain, onChangeTopics }: PracticeSummaryProps) {
  const pct = total === 0 ? 0 : Math.round((correctCount / total) * 100);
  return (
    <div style={{ textAlign: "center", background: "white", border: `3px solid ${INK}`, borderRadius: "18px", boxShadow: `5px 5px 0 ${INK}`, padding: "32px 24px" }}>
      <Icon name="trophy" size={40} color="#F59E0B" style={{ marginBottom: "10px" }} />
      <div style={{ fontSize: "32px", fontWeight: 900, color: INK }}>{correctCount} / {total}</div>
      <div style={{ fontSize: "14px", color: "#6B7280", fontWeight: 700, marginBottom: "6px" }}>{pct}% correct</div>
      <p style={{ fontSize: "16px", fontWeight: 800, color: SKY, margin: "10px 0 16px" }}>{scoreMessage(correctCount, total)}</p>

      {isStudent && reward && (
        <div style={{ background: "#FEF3C7", border: "2px solid #F59E0B", borderRadius: "14px", padding: "12px 14px", margin: "0 0 20px", fontSize: "14px", color: INK }}>
          {reward.status === "saving" && <span style={{ fontWeight: 700 }}>Saving your progress…</span>}
          {reward.status === "error" && <span style={{ fontWeight: 700, color: "#991B1B" }}>Couldn't save this round's progress — check your connection and try another round.</span>}
          {reward.status === "saved" && (
            <>
              <div style={{ fontSize: "20px", fontWeight: 900, color: "#B45309" }}>+{reward.xp} XP</div>
              <div style={{ fontWeight: 800, marginTop: "2px" }}>{reward.leveledUp ? `Level up! You're now level ${reward.level}` : `Level ${reward.level}`}</div>
              {reward.newBadgeNames.map(name => (
                <div key={name} style={{ fontWeight: 800, color: "#15803D", marginTop: "6px" }}>New badge: {name}</div>
              ))}
              <a href="/" style={{ display: "inline-block", marginTop: "8px", color: SKY, fontWeight: 800, fontSize: "13px", textDecoration: "none" }}>See my progress →</a>
            </>
          )}
        </div>
      )}
      {!loggedIn && (
        <p style={{ fontSize: "13px", color: "#4B5563", margin: "0 0 20px", lineHeight: 1.5 }}>
          Want to earn XP, levels and badges? <a href="/students" style={{ color: SKY, fontWeight: 800 }}>Log in as a student</a> to keep track of your progress.
        </p>
      )}
      {loggedIn && !isStudent && <div style={{ marginBottom: "8px" }} />}
      {missed.length > 0 && (
        <div style={{ textAlign: "left", marginBottom: "20px" }}>
          <div style={{ fontWeight: 900, fontSize: "16px", color: INK, marginBottom: "8px" }}>Look at these again</div>
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {missed.map((item, i) => {
              const m = missedText(item);
              return (
                <div key={i} style={{ border: "2px solid #E0F2FE", borderRadius: "12px", padding: "10px 12px", fontSize: "14px", lineHeight: 1.45 }}>
                  <div style={{ color: "#374151" }}>{m.question}</div>
                  <div style={{ color: "#15803D", fontWeight: 800, marginTop: "4px" }}>{m.answer}</div>
                  <a href={`/learn/${item.sourceTopic}`} style={{ color: SKY, fontWeight: 800, fontSize: "13px" }}>Read the lesson: {TOPIC_LABEL_BY_ID[item.sourceTopic] ?? item.sourceTopic}</a>
                </div>
              );
            })}
          </div>
        </div>
      )}
      <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
        {missed.length > 0 && (
          <button onClick={onRetryMissed} style={{ background: SKY, color: "white", border: `3px solid ${INK}`, borderRadius: "14px", padding: "14px", fontSize: "15px", fontWeight: 900, cursor: "pointer", minHeight: "50px" }}>
            Try the ones I missed ({missed.length})
          </button>
        )}
        <button onClick={onPracticeAgain} style={{ background: "linear-gradient(135deg,#F59E0B,#D97706)", color: "white", border: `3px solid ${INK}`, borderRadius: "14px", padding: "14px", fontSize: "15px", fontWeight: 900, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: "8px", minHeight: "50px" }}>
          <Icon name="shuffle" size={16} color="white" /> Practice Again
        </button>
        <button onClick={onChangeTopics} style={{ background: "white", color: SKY, border: `2px solid ${SKY}`, borderRadius: "14px", padding: "14px", fontSize: "15px", fontWeight: 800, cursor: "pointer", minHeight: "50px" }}>
          Choose Different Topics
        </button>
      </div>
    </div>
  );
}
