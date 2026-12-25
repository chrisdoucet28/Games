import { useMemo, useState } from "react";
import { LESSON_TOPICS, LEVEL_ORDER, LEVEL_COLOR } from "../../data/learnTopics";
import {
  XP_PER_CLASS_CHECKIN, XP_PER_CLASS_GAME, XP_PER_CORRECT_ANSWER, XP_PER_LESSON, XP_PER_PERFECT_ROUND,
  PERFECT_ROUND_MIN_QUESTIONS, type StudentStats,
} from "../../data/studentRewards";
import type { PracticeRound } from "../../lib/studentProgress";
import { Icon, type IconName } from "../shared/Icon";

// The Progress tab: totals, quiz scores by topic, finished lessons, and how XP works. `history` is null
// while loading and undefined when it can't be shown (the admin's view of a student).
const INK = "#0C1E3D";
const SKY = "#0369A1";
const MUTED = "#4B5563";
const TOPIC_BY_ID = new Map(LESSON_TOPICS.map(t => [t.id, t]));
const REVIEW_BELOW = 70;
// Every normal quiz has at least 10 questions. Shorter ones are a retry of missed questions, which says
// too little to replace a topic's score.
const MIN_SCORED_QUESTIONS = 10;

const pct = (r: PracticeRound) => Math.round((r.correct / r.total) * 100);
const shortDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });

type TopicScore = { id: string; title: string; latest: number; best: number; rounds: number };

// Only quizzes on ONE topic say anything about that topic: a mixed quiz stores a single total score.
function scoresByTopic(history: PracticeRound[]): TopicScore[] {
  const out = new Map<string, TopicScore>();
  for (const r of history) { // newest first, so the first one seen is the latest
    if (r.topics.length !== 1 || r.total < MIN_SCORED_QUESTIONS) continue;
    const id = r.topics[0];
    const topic = TOPIC_BY_ID.get(id);
    if (!topic) continue;
    const have = out.get(id);
    if (have) { have.best = Math.max(have.best, pct(r)); have.rounds += 1; }
    else out.set(id, { id, title: topic.lesson.title, latest: pct(r), best: pct(r), rounds: 1 });
  }
  return [...out.values()];
}

export function ProgressTab({ stats, doneIds, history, cardStyle }: {
  stats: StudentStats; doneIds: Set<string>; history: PracticeRound[] | null | undefined; cardStyle: React.CSSProperties;
}) {
  const [openLevel, setOpenLevel] = useState<string | null>(null);
  const [allScores, setAllScores] = useState(false);
  const scores = useMemo(() => scoresByTopic(history ?? []), [history]);
  const review = scores.filter(s => s.latest < REVIEW_BELOW);
  const good = scores.filter(s => s.latest >= REVIEW_BELOW);
  const shownGood = allScores ? good : good.slice(0, 5);
  const byLevel = LEVEL_ORDER.map(level => {
    const topics = LESSON_TOPICS.filter(t => t.meta.level === level);
    return { level, topics, done: topics.filter(t => doneIds.has(t.id)) };
  }).filter(g => g.topics.length > 0);

  const tiles: { icon: IconName; value: number; label: string }[] = [
    { icon: "learn", value: stats.lessonsDone, label: "lessons finished" },
    { icon: "target", value: stats.rounds, label: "quizzes and games" },
    { icon: "check", value: stats.correctAnswers, label: "right answers" },
    { icon: "school", value: stats.classCheckins, label: "days played in class" },
    { icon: "controller", value: stats.classGames ?? 0, label: "class games" },
    { icon: "trophy", value: stats.classWins ?? 0, label: "class games won" },
  ];

  const title: React.CSSProperties = { fontWeight: 900, fontSize: "18px", margin: "0 0 12px", color: INK };
  const scoreRow = (s: TopicScore) => (
    <div key={s.id} style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap", border: "2px solid #E0F2FE", borderRadius: "12px", padding: "10px 12px" }}>
      <span style={{ background: s.latest < REVIEW_BELOW ? "#FEF3C7" : "#DCFCE7", color: s.latest < REVIEW_BELOW ? "#92400E" : "#166534", borderRadius: "999px", padding: "2px 10px", fontSize: "13px", fontWeight: 900 }}>{s.latest}%</span>
      <span style={{ flex: "1 1 150px", minWidth: 0 }}>
        <span style={{ display: "block", fontWeight: 800, fontSize: "14px" }}>{s.title}</span>
        {s.rounds > 1 && <span style={{ fontSize: "12.5px", color: MUTED }}>Best: {s.best}% in {s.rounds} tries</span>}
      </span>
      {s.latest < REVIEW_BELOW && <a href={`/learn/${s.id}`} style={{ color: SKY, fontWeight: 900, fontSize: "14px", textDecoration: "none" }}>Lesson</a>}
      <a href={`/practice?topic=${s.id}`} style={{ color: SKY, fontWeight: 900, fontSize: "14px", textDecoration: "none" }}>Try again</a>
    </div>
  );

  return (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))", gap: "10px" }}>
        {tiles.map(t => (
          <div key={t.label} style={{ background: "#FFFFFF", border: "2px solid #BAE6FD", borderRadius: "16px", padding: "14px 10px", textAlign: "center" }}>
            <Icon name={t.icon} size={20} color={SKY} />
            <div style={{ fontSize: "24px", fontWeight: 900, lineHeight: 1.2 }}>{t.value}</div>
            <div style={{ fontSize: "13px", color: MUTED, fontWeight: 700 }}>{t.label}</div>
          </div>
        ))}
      </div>

      {history !== undefined && (
        <div style={cardStyle}>
          <h2 style={title}>My scores</h2>
          {history === null ? <div style={{ color: MUTED, fontSize: "14px" }}>Loading…</div>
            : history.length === 0 ? (
              <div style={{ color: MUTED, fontSize: "14px", lineHeight: 1.5 }}>
                Your scores show here after your first quiz or solo game. <a href="/practice" style={{ color: SKY, fontWeight: 800 }}>Take a quiz</a>
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                {scores.length === 0 && <div style={{ color: MUTED, fontSize: "14px", lineHeight: 1.5 }}>Take a quiz or play a solo game on just one topic to see how well you know it.</div>}
                {review.length > 0 && <div style={{ fontWeight: 900, fontSize: "14px" }}>Good to review</div>}
                {review.map(scoreRow)}
                {good.length > 0 && <div style={{ fontWeight: 900, fontSize: "14px", marginTop: review.length ? "8px" : 0 }}>Going well</div>}
                {shownGood.map(scoreRow)}
                {good.length > shownGood.length && (
                  <button type="button" onClick={() => setAllScores(true)} style={{ background: "none", border: "none", color: SKY, fontWeight: 800, fontSize: "14px", cursor: "pointer", padding: "6px", fontFamily: "inherit" }}>Show all {good.length}</button>
                )}
                <div style={{ fontWeight: 900, fontSize: "14px", marginTop: "10px" }}>Last quizzes and games</div>
                {history.slice(0, 5).map(r => (
                  <div key={r.created_at} style={{ display: "flex", justifyContent: "space-between", gap: "10px", fontSize: "14px", borderBottom: "1px solid #E5E7EB", paddingBottom: "6px" }}>
                    <span style={{ color: MUTED, flexShrink: 0 }}>{shortDate(r.created_at)}</span>
                    <span style={{ flex: 1, minWidth: 0, fontWeight: 700 }}>{r.topics.length === 1 ? (TOPIC_BY_ID.get(r.topics[0])?.lesson.title ?? "Quiz") : `Mixed, ${r.topics.length} topics`}</span>
                    <span style={{ fontWeight: 900, flexShrink: 0 }}>{r.correct}/{r.total}</span>
                  </div>
                ))}
              </div>
            )}
        </div>
      )}

      <div style={cardStyle}>
        <h2 style={title}>Lessons finished · {doneIds.size}/{LESSON_TOPICS.length}</h2>
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          {byLevel.map(g => {
            const open = openLevel === g.level;
            return (
              <div key={g.level}>
                <button type="button" onClick={() => setOpenLevel(open ? null : g.level)} aria-expanded={open}
                  style={{ display: "block", width: "100%", background: "none", border: "none", padding: 0, cursor: "pointer", color: INK, fontFamily: "inherit" }}>
                  <span style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "14px", fontWeight: 800, marginBottom: "4px" }}>
                    <span style={{ background: LEVEL_COLOR[g.level], color: "#FFFFFF", borderRadius: "999px", padding: "1px 12px" }}>{g.level}</span>
                    <span>{g.done.length}/{g.topics.length} {open ? "▲" : "▼"}</span>
                  </span>
                  <span style={{ display: "block", height: "10px", background: "#E5E7EB", borderRadius: "999px", overflow: "hidden" }}>
                    <span style={{ display: "block", height: "100%", width: `${(g.done.length / g.topics.length) * 100}%`, background: LEVEL_COLOR[g.level] }} />
                  </span>
                </button>
                {open && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "10px" }}>
                    {g.topics.map(t => {
                      const done = doneIds.has(t.id);
                      return (
                        <a key={t.id} href={`/learn/${t.id}`} style={{ display: "inline-flex", alignItems: "center", gap: "5px", textDecoration: "none", background: done ? "#F0FDF4" : "#FFFFFF", border: `2px solid ${done ? "#86EFAC" : "#E5E7EB"}`, borderRadius: "10px", padding: "7px 10px", fontSize: "13px", fontWeight: 700, color: done ? "#166534" : "#374151" }}>
                          {done && <Icon name="check" size={12} />} {t.lesson.title}
                        </a>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div style={cardStyle}>
        <h2 style={title}>How to earn XP</h2>
        <div style={{ display: "flex", flexDirection: "column", gap: "8px", fontSize: "14px" }}>
          {([
            ["Finish a lesson", XP_PER_LESSON],
            ["Each right answer in a quiz or solo game", XP_PER_CORRECT_ANSWER],
            [`Every answer right, with ${PERFECT_ROUND_MIN_QUESTIONS} or more questions`, XP_PER_PERFECT_ROUND],
            ["A day you play in class on your phone", XP_PER_CLASS_CHECKIN],
            ["Each class game your team finishes", XP_PER_CLASS_GAME],
          ] as const).map(([what, xp]) => (
            <div key={what} style={{ display: "flex", justifyContent: "space-between", gap: "12px" }}>
              <span>{what}</span><strong style={{ color: "#B45309", whiteSpace: "nowrap" }}>+{xp} XP</strong>
            </div>
          ))}
        </div>
        <p style={{ margin: "12px 0 0", fontSize: "13px", color: MUTED, lineHeight: 1.5 }}>
          You get 1 coin for every XP, to dress up your mascot. Spending coins never lowers your level. Class XP needs a class you've joined, and you must be logged in on your phone.
        </p>
      </div>
    </>
  );
}
