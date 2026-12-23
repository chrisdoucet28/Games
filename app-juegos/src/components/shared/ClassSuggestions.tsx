import { useEffect, useMemo, useState } from "react";
import { LESSON_TOPICS, LEVEL_COLOR } from "../../data/learnTopics";
import { getClassSuggestions, setClassSuggestions, getSuggestionCounts, MAX_CLASS_SUGGESTIONS, type SuggestionCount } from "../../lib/classMembership";

// Teacher-side editor for a class's "suggested for students" topics. Entirely optional: collapsed by
// default, and a class with no suggestions simply shows nothing to its students. Saves on every change.
// Shows only how many students finished each one, never who.
const TOPIC_BY_ID = new Map(LESSON_TOPICS.map(t => [t.id, t]));

export function ClassSuggestions({ classId, accentColor, alwaysOpen = false }: { classId: string; accentColor: string; alwaysOpen?: boolean }) {
  const [open, setOpen] = useState(alwaysOpen);
  const [ids, setIds] = useState<string[] | null>(null);
  const [counts, setCounts] = useState<SuggestionCount[]>([]);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open || ids !== null) return;
    getClassSuggestions(classId).then(setIds).catch(() => setIds([]));
    getSuggestionCounts(classId).then(setCounts).catch(() => {});
  }, [open, ids, classId]);

  const save = async (next: string[]) => {
    const before = ids;
    setIds(next);
    setError("");
    try {
      await setClassSuggestions(classId, next);
      getSuggestionCounts(classId).then(setCounts).catch(() => {});
    } catch {
      setIds(before);
      setError("Couldn't save that. Please try again.");
    }
  };

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    return LESSON_TOPICS.filter(t => !ids?.includes(t.id) && t.lesson.title.toLowerCase().includes(q)).slice(0, 6);
  }, [query, ids]);

  const full = (ids?.length ?? 0) >= MAX_CLASS_SUGGESTIONS;

  return (
    <div style={alwaysOpen ? undefined : { marginTop: "8px" }}>
      {!alwaysOpen && <button
        type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
        style={{ background: "none", border: "none", padding: 0, color: accentColor, fontSize: "12.5px", fontWeight: 800, cursor: "pointer", textDecoration: "underline" }}
      >
        {open ? "Hide suggestions for students" : "Suggest topics to students"}
      </button>}
      {open && (
        <div style={{ marginTop: alwaysOpen ? 0 : "8px", background: "#F9FAFB", border: "1px solid #E5E7EB", borderRadius: "12px", padding: "12px" }}>
          <div style={{ fontSize: "14px", color: "#4B5563", marginBottom: "10px", lineHeight: 1.45 }}>
            Optional. Students in this class see these as topics worth reviewing. There are no due dates and nothing is required, and you only see how many students finished each one, never who.
          </div>
          {ids === null ? <div style={{ fontSize: "12px", color: "#6B7280" }}>Loading…</div> : (
            <>
              {ids.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: "6px", marginBottom: "10px" }}>
                  {ids.map(id => {
                    const t = TOPIC_BY_ID.get(id);
                    const c = counts.find(x => x.topicId === id);
                    return (
                      <div key={id} style={{ display: "flex", alignItems: "center", gap: "8px", background: "#FFFFFF", border: "1px solid #E5E7EB", borderRadius: "10px", padding: "6px 10px" }}>
                        {t?.meta.level && <span style={{ background: LEVEL_COLOR[t.meta.level] ?? accentColor, color: "#FFFFFF", borderRadius: "999px", padding: "1px 8px", fontSize: "11px", fontWeight: 800 }}>{t.meta.level}</span>}
                        <span style={{ flex: 1, fontSize: "13px", fontWeight: 700, color: "#111827" }}>{t?.lesson.title ?? id}</span>
                        {c && c.members > 0 && <span style={{ fontSize: "11.5px", color: "#4B5563", fontWeight: 700 }}>{c.done}/{c.members} done</span>}
                        <button type="button" onClick={() => save(ids.filter(x => x !== id))} aria-label={`Remove ${t?.lesson.title ?? id}`}
                          style={{ background: "none", border: "none", color: "#6B7280", cursor: "pointer", fontSize: "16px", padding: "0 4px" }}>✕</button>
                      </div>
                    );
                  })}
                </div>
              )}
              {full ? (
                <div style={{ fontSize: "12px", color: "#6B7280" }}>That's the maximum of {MAX_CLASS_SUGGESTIONS}. Remove one to add another.</div>
              ) : (
                <>
                  <input
                    value={query} onChange={e => setQuery(e.target.value)} placeholder="Search a topic to suggest…"
                    style={{ width: "100%", boxSizing: "border-box", padding: "8px 10px", borderRadius: "8px", border: "1px solid #D1D5DB", fontSize: "13px", color: "#111827", background: "#FFFFFF" }}
                  />
                  {matches.map(t => (
                    <button key={t.id} type="button" onClick={() => { save([...(ids ?? []), t.id]); setQuery(""); }}
                      style={{ display: "flex", alignItems: "center", gap: "8px", width: "100%", textAlign: "left", marginTop: "4px", background: "#FFFFFF", border: "1px solid #E5E7EB", borderRadius: "8px", padding: "7px 10px", cursor: "pointer", fontSize: "13px", color: "#111827", fontWeight: 700 }}>
                      {t.meta.level && <span style={{ background: LEVEL_COLOR[t.meta.level] ?? accentColor, color: "#FFFFFF", borderRadius: "999px", padding: "1px 8px", fontSize: "11px", fontWeight: 800 }}>{t.meta.level}</span>}
                      {t.lesson.title}
                      <span style={{ marginLeft: "auto", color: accentColor, fontWeight: 800 }}>+ Add</span>
                    </button>
                  ))}
                </>
              )}
            </>
          )}
          {error && <div role="alert" style={{ marginTop: "8px", fontSize: "12px", color: "#B91C1C" }}>{error}</div>}
        </div>
      )}
    </div>
  );
}
