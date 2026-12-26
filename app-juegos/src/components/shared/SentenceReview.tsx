import { useEffect, useMemo, useState } from "react";
import { LESSON_TOPICS } from "../../data/learnTopics";
import { soloGame } from "../../lib/soloGames";
import { countStudentSentences, listStudentSentences, reviewSentences, type StudentSentence } from "../../lib/studentSentences";
import { Icon } from "./Icon";

// Where a teacher reads the sentences students sent from solo games: "Good", or a better version. Shown on the
// Students page and on the teacher's phone. Checking is optional, and the student's score never changes.
const TITLES = new Map(LESSON_TOPICS.map(t => [t.id, t.lesson.title]));
const INK = "#1E1B4B";
const MUTED = "#4B5563";

export function SentenceReview({ accent, headingFont }: { accent: string; headingFont?: string }) {
  const [checked, setChecked] = useState(false);
  const [rows, setRows] = useState<StudentSentence[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    listStudentSentences(checked).then(r => { if (!cancelled) setRows(r); }).catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [checked, attempt]);
  const reload = (c: boolean) => {
    setRows(null);
    setFailed(false);
    setError("");
    setChecked(c);
    setAttempt(n => n + 1);
  };

  // One block per student, in the order their newest sentence came in.
  const students = useMemo(() => {
    const map = new Map<string, StudentSentence[]>();
    (rows ?? []).forEach(r => map.set(r.member_id, [...(map.get(r.member_id) ?? []), r]));
    return [...map.values()];
  }, [rows]);

  const review = async (ids: string[], correction?: string): Promise<boolean> => {
    setBusy(true);
    setError("");
    try {
      await reviewSentences(ids, correction);
      setRows(prev => checked
        ? (prev ?? []).map(r => ids.includes(r.id) ? { ...r, verdict: correction ? "better" : "good", correction: correction ?? null } : r)
        : (prev ?? []).filter(r => !ids.includes(r.id)));
      return true;
    } catch {
      setError("That wasn't saved. Check your connection and try again.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const tab = (c: boolean, label: string) => (
    <button type="button" aria-pressed={checked === c} onClick={() => { if (c !== checked) reload(c); }} style={{ flex: 1, minHeight: 44, border: `2px solid ${accent}`, borderRadius: 12, background: checked === c ? accent : "#FFFFFF", color: checked === c ? "#FFFFFF" : accent, fontWeight: 900, fontSize: 15, fontFamily: "inherit", cursor: "pointer" }}>{label}</button>
  );

  return (
    <section aria-label="Student sentences" data-help="students-sentences" style={{ background: "#FFFFFF", border: `2px solid ${accent}`, borderRadius: 16, padding: "16px 16px 18px", color: INK }}>
      <h3 style={{ margin: 0, fontSize: 20, fontWeight: 900, fontFamily: headingFont }}><Icon name="chat" size={18} /> Student sentences</h3>
      <p style={{ margin: "4px 0 12px", fontSize: 15, lineHeight: 1.45, color: MUTED }}>Students can send you the sentences they make when they play alone. Tap Good, or correct it. They see your answer on their own page.</p>
      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>{tab(false, "To check")}{tab(true, "Checked")}</div>
      {error && <div role="alert" style={{ background: "#FEE2E2", color: "#991B1B", borderRadius: 10, padding: "10px 12px", fontSize: 14, marginBottom: 10 }}>{error}</div>}
      {failed ? (
        <div role="alert" style={{ fontSize: 15, color: MUTED }}>The sentences didn't load. <button type="button" onClick={() => reload(checked)} style={{ background: "none", border: "none", color: accent, fontWeight: 900, fontSize: 15, textDecoration: "underline", cursor: "pointer", fontFamily: "inherit", padding: 6 }}>Try again</button></div>
      ) : rows === null ? <div style={{ fontSize: 15, color: MUTED }}>Loading…</div>
        : students.length === 0 ? <div role="status" style={{ fontSize: 15, fontWeight: 700, color: MUTED }}>{checked ? "Nothing checked yet." : "Nothing to check right now."}</div>
          : students.map(mine => (
            <div key={mine[0].member_id} style={{ borderTop: "2px solid #E5E7EB", padding: "12px 0 4px" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 8 }}>
                <div style={{ minWidth: 0, overflowWrap: "anywhere" }}><strong style={{ fontSize: 18 }}>{mine[0].student_name}</strong> <span style={{ fontSize: 14, color: MUTED }}>{mine[0].class_name}</span></div>
                {!checked && mine.length > 1 && <button type="button" disabled={busy} onClick={() => { if (window.confirm(`Mark all ${mine.length} sentences from ${mine[0].student_name} as good?`)) void review(mine.map(r => r.id)); }} style={{ background: "none", border: "none", color: "#15803D", fontWeight: 900, fontSize: 14, textDecoration: "underline", cursor: "pointer", fontFamily: "inherit", padding: 6 }}>All {mine.length} are good</button>}
              </div>
              <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 10 }}>
                {mine.map(r => <Sentence key={r.id} row={r} busy={busy} onReview={c => review([r.id], c)} />)}
              </ul>
            </div>
          ))}
    </section>
  );
}

function Sentence({ row, busy, onReview }: { row: StudentSentence; busy: boolean; onReview: (correction?: string) => Promise<boolean> }) {
  const [writing, setWriting] = useState(false);
  const [text, setText] = useState("");
  const clean = text.trim();
  const same = clean === row.sentence.trim();
  const button = (bg: string): React.CSSProperties => ({ minHeight: 44, padding: "8px 16px", background: bg, color: INK, border: `2px solid ${INK}`, borderRadius: 12, fontSize: 15, fontWeight: 900, fontFamily: "inherit", cursor: "pointer" });
  return (
    <li style={{ background: "#F9FAFB", border: "2px solid #E5E7EB", borderRadius: 14, padding: "10px 12px 12px", overflowWrap: "anywhere" }}>
      <div style={{ fontSize: 13, lineHeight: 1.4, color: MUTED }}>{[soloGame(row.game_id)?.name, TITLES.get(row.topic_id)].filter(Boolean).join(" · ")}</div>
      <div style={{ fontSize: 14, lineHeight: 1.4, color: MUTED, marginTop: 2 }}>{row.prompt}</div>
      <div style={{ fontSize: 18, fontWeight: 800, lineHeight: 1.35, margin: "6px 0 2px" }}>{row.sentence}</div>
      {row.spoken && <div style={{ fontSize: 13, color: MUTED }}><Icon name="mic" size={12} /> Spoken. The phone wrote it down, so it may have misheard a word.</div>}
      {row.verdict === "good" && !writing && <div style={{ fontSize: 15, fontWeight: 900, color: "#15803D", marginTop: 4 }}><Icon name="check" size={13} /> Good</div>}
      {row.verdict === "better" && !writing && <div style={{ fontSize: 16, fontWeight: 900, color: "#15803D", marginTop: 4 }}>Your version: {row.correction}</div>}
      {writing ? (
        <form onSubmit={async e => { e.preventDefault(); if (!clean || same) return; if (await onReview(clean)) setWriting(false); }} style={{ marginTop: 8 }}>
          <textarea autoFocus aria-label="Your better version" value={text} maxLength={600} rows={2} onChange={e => setText(e.target.value)} style={{ width: "100%", boxSizing: "border-box", border: `2px solid ${INK}`, borderRadius: 12, padding: "10px 12px", fontSize: 17, fontWeight: 700, fontFamily: "inherit", color: INK, background: "#FFFFFF", resize: "vertical" }} />
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
            <button type="submit" disabled={busy || !clean || same} style={{ ...button("#FCD34D"), opacity: busy || !clean || same ? 0.5 : 1 }}>Send to student</button>
            <button type="button" onClick={() => setWriting(false)} style={button("#FFFFFF")}>Cancel</button>
          </div>
        </form>
      ) : (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
          {row.verdict !== "good" && <button type="button" disabled={busy} onClick={() => void onReview()} style={button("#86EFAC")}><Icon name="check" size={13} /> Good</button>}
          <button type="button" disabled={busy} onClick={() => { setText(row.correction ?? row.sentence); setWriting(true); }} style={button("#FFFFFF")}>{row.verdict === "better" ? "Change it" : "Correct it"}</button>
        </div>
      )}
    </li>
  );
}

// The red number on the Students button: how many sentences wait to be read.
export function SentenceCount({ loggedIn }: { loggedIn: boolean }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!loggedIn) return;
    let cancelled = false;
    countStudentSentences().then(c => { if (!cancelled) setN(c); }).catch(() => {});
    return () => { cancelled = true; };
  }, [loggedIn]);
  if (!loggedIn || n === 0) return null;
  return <span aria-label={`${n} sentences to check`} style={{ background: "#DC2626", color: "#FFFFFF", borderRadius: 999, padding: "1px 8px", fontSize: 12, fontWeight: 900 }}>{n > 99 ? "99+" : n}</span>;
}
