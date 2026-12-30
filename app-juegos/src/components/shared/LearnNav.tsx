import { useEffect, useRef, useState } from "react";
import { LESSON_TOPICS, LEVEL_COLOR, FOCUS_LABEL, matchesTopicSearch, type LearnTopic } from "../../data/learnTopics";
import { FOCUS_ORDER, focusOf, levelOf, menuGroups, prevNext, relatedLessons, focusIndexHref } from "../../data/learnNav";
import { worksheetForTopic, worksheetPdf } from "../../data/worksheets";
import { useStudentSession } from "../../hooks/useStudentSession";
import { Icon } from "./Icon";

// Navigation for the public Learn pages (/learn and /learn/<id>): a menu bar with a dropdown per
// focus, breadcrumb, related lessons, previous/next, and the "play it as a game" card. Every link is
// a real <a href> so it also works with right-click / open-in-new-tab, and scripts/prerender.ts
// writes the same links into the static HTML Google reads (built from the same data/learnNav.ts).
// Same fixed Sky/navy brand palette as the pages around it, never the per-teacher theme.

const NAVY = "#0C1E3D";
const SKY = "#0369A1";
const CARD: React.CSSProperties = { background: "white", border: "2px solid rgba(3,105,161,0.2)", borderRadius: "16px" };

const lessonHref = (id: string) => `/learn/${id}`;

// ── Menu bar ────────────────────────────────────────────────────────────────────────────────────
// Grammar / Vocabulary / Themes dropdowns (each grouped A1-C1) plus a search box. Sticks to the top
// so it's reachable from anywhere on a long lesson. The panel opens on click (not hover) so it works
// the same on a phone, and closes on outside click, Escape, or picking something.
export function LearnNavBar({ currentId }: { currentId?: string }) {
  const { home } = useStudentSession();
  const [open, setOpen] = useState<string | null>(null);
  const [term, setTerm] = useState("");
  const barRef = useRef<HTMLDivElement>(null);

  const current = currentId ? LESSON_TOPICS.find(t => t.id === currentId) : undefined;
  const currentFocus = current ? focusOf(current) : null;

  useEffect(() => {
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) { setOpen(null); setTerm(""); }
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(null); setTerm(""); } };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  const results = term.trim() === "" ? [] : LESSON_TOPICS.filter(t => matchesTopicSearch(t.lesson.title, term)).slice(0, 8);

  return (
    <div style={{ position: "sticky", top: 0, zIndex: 50, background: "white", borderBottom: "2px solid rgba(3,105,161,0.2)", boxShadow: "0 2px 8px rgba(12,30,61,0.06)" }}>
      <div ref={barRef} style={{ position: "relative", maxWidth: "760px", margin: "0 auto", padding: "8px 12px", display: "flex", flexWrap: "wrap", alignItems: "center", gap: "6px" }}>
        {/* A row of its own, so leaving never means scrolling to the end of the page. */}
        <div style={{ flex: "1 0 100%", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <a href={home.href} style={{ color: NAVY, fontWeight: 800, fontSize: "14px", textDecoration: "none", padding: "8px", display: "flex", alignItems: "center", gap: "7px" }}>
            <Icon name="back" size={13} color={NAVY} /> {home.label}
          </a>
          <a href="/worksheets" style={{ color: SKY, fontWeight: 800, fontSize: "13px", textDecoration: "none", padding: "8px", display: "inline-flex", alignItems: "center", gap: "6px" }}>
            <Icon name="printer" size={14} color={SKY} /> Free worksheets
          </a>
        </div>
        <a href="/learn" style={{ color: SKY, fontWeight: 900, fontSize: "13px", textDecoration: "none", padding: "8px 8px", display: "inline-flex", alignItems: "center", gap: "5px" }}>
          <Icon name="learn" size={14} color={SKY} /> Learn
        </a>
        {FOCUS_ORDER.map(focus => {
          const isOpen = open === focus;
          const isHere = currentFocus === focus;
          return (
            <button
              key={focus}
              type="button"
              aria-expanded={isOpen}
              aria-haspopup="true"
              onClick={() => { setOpen(isOpen ? null : focus); setTerm(""); }}
              style={{
                background: isOpen ? SKY : isHere ? "rgba(3,105,161,0.1)" : "none", color: isOpen ? "white" : NAVY,
                border: "none", borderRadius: "8px", padding: "8px 10px", fontFamily: "inherit", fontWeight: 800, fontSize: "13px", cursor: "pointer",
              }}
            >
              {FOCUS_LABEL[focus]} <span aria-hidden="true" style={{ fontSize: "10px" }}>▾</span>
            </button>
          );
        })}
        <div style={{ position: "relative", flex: "1 1 130px", minWidth: "120px" }}>
          <Icon name="search" size={13} color="#9CA3AF" style={{ position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }} />
          <input
            type="text"
            value={term}
            onChange={e => { setTerm(e.target.value); setOpen(null); }}
            onKeyDown={e => { if (e.key === "Enter" && results[0]) window.location.href = lessonHref(results[0].id); }}
            placeholder="Search lessons..."
            aria-label="Search lessons"
            style={{ width: "100%", boxSizing: "border-box", padding: "8px 10px 8px 30px", border: "2px solid rgba(3,105,161,0.2)", borderRadius: "10px", fontSize: "13px", fontWeight: 600, color: NAVY, outline: "none", fontFamily: "inherit" }}
          />
        </div>

        {open && (
          <div role="menu" style={{ position: "absolute", left: "12px", right: "12px", top: "100%", ...CARD, borderRadius: "0 0 14px 14px", maxHeight: "65vh", overflowY: "auto", padding: "14px 16px", boxShadow: "0 12px 28px rgba(12,30,61,0.18)" }}>
            {menuGroups(open).map(g => (
              <div key={g.level} style={{ marginBottom: "14px" }}>
                <span style={{ background: LEVEL_COLOR[g.level], color: "white", borderRadius: "999px", padding: "2px 10px", fontSize: "11px", fontWeight: 800 }}>{g.level}</span>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(210px,1fr))", gap: "2px 12px", marginTop: "6px" }}>
                  {g.topics.map(t => (
                    <a key={t.id} href={lessonHref(t.id)} role="menuitem" style={{ padding: "6px 4px", fontSize: "13px", fontWeight: t.id === currentId ? 900 : 600, color: t.id === currentId ? SKY : "#374151", textDecoration: "none" }}>
                      {t.lesson.title}
                    </a>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {term.trim() !== "" && (
          <div role="listbox" style={{ position: "absolute", left: "12px", right: "12px", top: "100%", ...CARD, borderRadius: "0 0 14px 14px", padding: "6px 8px", boxShadow: "0 12px 28px rgba(12,30,61,0.18)" }}>
            {results.length === 0 && <div style={{ padding: "10px 8px", color: "#6B7280", fontSize: "13px" }}>No lessons match "{term.trim()}"</div>}
            {results.map(t => (
              <a key={t.id} href={lessonHref(t.id)} role="option" aria-selected={false} style={{ display: "flex", alignItems: "center", gap: "8px", padding: "8px", fontSize: "13px", fontWeight: 700, color: NAVY, textDecoration: "none" }}>
                <span style={{ background: LEVEL_COLOR[levelOf(t)], color: "white", borderRadius: "999px", padding: "1px 8px", fontSize: "10px", fontWeight: 800 }}>{levelOf(t)}</span>
                {t.lesson.title}
                <span style={{ marginLeft: "auto", color: "#9CA3AF", fontSize: "11px", fontWeight: 700 }}>{FOCUS_LABEL[focusOf(t)]}</span>
              </a>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Breadcrumb ──────────────────────────────────────────────────────────────────────────────────
export function LearnBreadcrumb({ topic }: { topic: LearnTopic }) {
  const { home } = useStudentSession();
  const focus = focusOf(topic);
  const level = levelOf(topic);
  const link: React.CSSProperties = { color: "#BAE6FD", textDecoration: "none", fontWeight: 700 };
  return (
    <nav aria-label="Breadcrumb" style={{ fontSize: "12px", color: "#7DB8DB", marginBottom: "4px" }}>
      <a href={home.href} style={link}>ClassCade</a> › <a href="/learn" style={link}>Learn</a> › <a href={focusIndexHref(focus, level)} style={link}>{FOCUS_LABEL[focus]} {level}</a> › <span aria-current="page">{topic.lesson.title}</span>
    </nav>
  );
}

// ── Play it as a game ───────────────────────────────────────────────────────────────────────────
// Visitors and students get the solo quiz (works on a phone, no account). A signed-in teacher's main
// button is a game for their class instead, with the solo quiz as the small link. A signed-out
// visitor who is a teacher still gets a small "play it with your class" link.
export function PlayAsGameCard({ topic, isTeacher, forStudent = false }: { topic: LearnTopic; isTeacher: boolean; forStudent?: boolean }) {
  const solo = `/practice?topic=${topic.id}`;
  const classGame = `/?playTopic=${topic.id}`;
  const btn: React.CSSProperties = {
    display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "8px", minHeight: "42px", padding: "9px 20px", flexShrink: 0,
    borderRadius: "10px", fontSize: "14px", fontWeight: 900, textDecoration: "none", background: "linear-gradient(135deg,#F59E0B,#D97706)", color: "white", border: `2px solid ${NAVY}`,
  };
  const small: React.CSSProperties = { color: SKY, fontWeight: 800, fontSize: "12px", textDecoration: "none" };
  // A flat strip, not a tall card: text on the left, button on the right (stacks on a narrow phone).
  return (
    <div style={{ ...CARD, display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px 16px", padding: "12px 16px", marginTop: "20px" }}>
      <div style={{ flex: "1 1 240px", minWidth: 0 }}>
        <div style={{ fontWeight: 900, fontSize: "15px", color: NAVY }}>Play it as a game</div>
        <div style={{ color: "#4B5563", fontSize: "12.5px", lineHeight: 1.4, marginTop: "2px" }}>
          {isTeacher
            ? "A team game for your class on this lesson, or a quick solo quiz."
            : "A quick quiz on this topic. No account needed, works on your phone."}
          {" "}
          <a href={isTeacher ? solo : forStudent ? `/play?topics=${topic.id}` : classGame} style={small}>{isTeacher ? "Try the solo quiz" : forStudent ? "Or play a game alone" : "Teacher? Play it with your class"}</a>
        </div>
      </div>
      {isTeacher
        ? <a href={classGame} style={btn}><Icon name="joystick" size={15} color="white" /> Play with your class</a>
        : <a href={solo} style={btn}><Icon name="play" size={15} color="white" /> Play the quiz</a>}
    </div>
  );
}

// ── Printable worksheet ─────────────────────────────────────────────────────────────────────────
// Only on lessons that have a PDF in data/worksheets.ts.
export function LessonWorksheet({ topic }: { topic: LearnTopic }) {
  const sheet = worksheetForTopic(topic.id);
  if (!sheet) return null;
  return (
    <div style={{ ...CARD, display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px 16px", padding: "12px 16px", marginTop: "20px" }}>
      <div style={{ flex: "1 1 240px", minWidth: 0 }}>
        <div style={{ fontWeight: 900, fontSize: "15px", color: NAVY }}>Free worksheet</div>
        <div style={{ color: "#4B5563", fontSize: "12.5px", lineHeight: 1.4, marginTop: "2px" }}>
          A PDF to print: the rules, practice and an answer key.{" "}
          <a href="/worksheets" style={{ color: SKY, fontWeight: 800, fontSize: "12px", textDecoration: "none" }}>See all worksheets</a>
        </div>
      </div>
      <a href={worksheetPdf(sheet)} target="_blank" rel="noopener" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "8px", minHeight: "42px", padding: "9px 20px", flexShrink: 0, borderRadius: "10px", fontSize: "14px", fontWeight: 900, textDecoration: "none", background: SKY, color: "white" }}>
        <Icon name="printer" size={15} color="white" /> Open PDF
      </a>
    </div>
  );
}

// ── Related + previous/next ─────────────────────────────────────────────────────────────────────
export function RelatedLessons({ topic }: { topic: LearnTopic }) {
  const related = relatedLessons(topic);
  if (related.length === 0) return null;
  return (
    <div style={{ ...CARD, padding: "18px 20px", marginTop: "20px" }}>
      <div style={{ fontWeight: 900, fontSize: "15px", color: NAVY, marginBottom: "10px" }}>Related lessons</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(210px,1fr))", gap: "8px" }}>
        {related.map(r => (
          <a key={r.id} href={lessonHref(r.id)} style={{ display: "flex", alignItems: "center", gap: "8px", border: "2px solid rgba(3,105,161,0.15)", borderRadius: "10px", padding: "10px 12px", textDecoration: "none", color: NAVY, fontWeight: 700, fontSize: "13px" }}>
            <span style={{ background: LEVEL_COLOR[levelOf(r)], color: "white", borderRadius: "999px", padding: "1px 8px", fontSize: "10px", fontWeight: 800, flexShrink: 0 }}>{levelOf(r)}</span>
            {r.lesson.title}
          </a>
        ))}
      </div>
    </div>
  );
}

export function PrevNextButtons({ topic }: { topic: LearnTopic }) {
  const { prev, next } = prevNext(topic);
  if (!prev && !next) return null;
  const box: React.CSSProperties = { flex: "1 1 0", minWidth: 0, ...CARD, borderRadius: "12px", padding: "12px 14px", textDecoration: "none", display: "block" };
  return (
    <div style={{ display: "flex", gap: "10px", marginTop: "20px" }}>
      {prev ? (
        <a href={lessonHref(prev.id)} style={box}>
          <div style={{ color: "#9CA3AF", fontSize: "11px", fontWeight: 800, textTransform: "uppercase" }}>‹ Previous</div>
          <div style={{ color: NAVY, fontWeight: 800, fontSize: "13px", marginTop: "2px" }}>{prev.lesson.title}</div>
        </a>
      ) : <div style={{ flex: "1 1 0" }} />}
      {next ? (
        <a href={lessonHref(next.id)} style={{ ...box, textAlign: "right" }}>
          <div style={{ color: "#9CA3AF", fontSize: "11px", fontWeight: 800, textTransform: "uppercase" }}>Next ›</div>
          <div style={{ color: NAVY, fontWeight: 800, fontSize: "13px", marginTop: "2px" }}>{next.lesson.title}</div>
        </a>
      ) : <div style={{ flex: "1 1 0" }} />}
    </div>
  );
}
