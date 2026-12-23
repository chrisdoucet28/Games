import { useEffect, useState } from "react";
import { hexToRgba, type Theme } from "../../data/themes";
import { getProfile } from "../../lib/profile";
import { FlagLessonButton } from "./FlagLessonButton";
import { LESSON_TOPICS, LEVEL_ORDER, LEVEL_COLOR, FOCUS_ORDER, FOCUS_LABEL, matchesTopicSearch } from "../../data/learnTopics";
import { renderBold, renderMistake } from "../../data/learnTopicsRender";
import { LESSON_PLANS } from "../../data/lessonPlans";
import { LessonContent } from "./LessonContent";
import { Icon } from "./Icon";
import { TopicDiagram } from "./diagrams/GrammarDiagram";
import { WithHandoutFooter } from "./HandoutFooter";
import { HelpButton } from "./HelpButton";

type Props = {
  onBack: () => void;
  theme: Theme;
  // When set, only lessons for these topic ids are shown (used when launching Learn
  // from the game-select screen, scoped to the topics chosen for that game).
  filterTopicIds?: string[];
  // Present only for topics with an authored Lesson Plan (see data/lessonPlans.ts) — omitted
  // entirely when the caller doesn't support navigating there.
  onOpenLessonPlan?: (topicId: string) => void;
  // Switches to the full Lesson Plans index (the "Lesson Plans" pill in the mode toggle below).
  // Omitted on the game-scoped "Review these topics" view (filterTopicIds set) — jumping to the
  // full, unscoped index doesn't make sense from inside that flow.
  onOpenLessonPlanIndex?: () => void;
  // The teacher "?" button. It lives in here because an open lesson and the list need different help.
  showHelp?: boolean;
};

// Hides interactive chrome and reveals the ink-economical print block when the browser's
// print dialog is triggered — see the "learn-print-only" block below. Shrinking the page
// margins gives noticeably more usable space per sheet, which combined with PrintableLesson's
// tighter type helps most single lessons fit on one printed page instead of spilling onto a second.
const PRINT_CSS = `
  @page {
    margin: 9mm 12mm;
  }
  @media print {
    .learn-no-print { display: none !important; }
    .learn-print-only { display: block !important; }
    .learn-print-bg { background: white !important; padding: 0 !important; }
    /* Teacher feedback: the old flat height:110px cap here (regardless of each diagram's own
       viewBox aspect ratio) squashed every diagram down to the same height no matter how tall its
       content actually was, and — since the diagram's own bordered wrapper div (see any file in
       diagrams/*.tsx) stayed block-level at full container width instead of shrinking to match —
       left the now-tiny diagram floating in the top-left corner of a mostly-empty box. Capping by
       WIDTH instead fixes both: every diagram shares the exact same viewBox width (460, see
       diagrams/*.tsx), so one flat width applies the same scale factor to all of them — shrinking
       proportionally, never distorting or clipping — and making the wrapper div inline-block lets
       it shrink-to-fit that narrower content instead of leaving dead space around it. 320px keeps
       most lessons' diagrams reasonably close to their on-screen look while still landing most
       lessons on one printed page (verified across the full height range, 160-412 viewBox units,
       via Playwright-generated print PDFs) — a page spilling to a second sheet because its own
       diagram is genuinely tall is an acceptable tradeoff now; a warped or corner-bunched diagram
       is not. */
    .print-diagram-cap svg { width: 320px !important; height: auto !important; max-width: 100% !important; }
    .print-diagram-cap > div { display: inline-block !important; }
  }
  .learn-print-only { display: none; }
`;

// Plain, ink-economical rendering of one lesson for the print handout — borders instead of
// colored fills, no theme colors, so it reads well on any printer (color or black & white).
// Sizes/spacing are deliberately tighter than the on-screen card (which has room to breathe)
// so a typical lesson's title + intro + sections + common-mistakes fits on a single printed page.
function PrintableLesson({ t, logoUrl }: { t: (typeof LESSON_TOPICS)[number]; logoUrl?: string | null }) {
  return (
    <WithHandoutFooter topicId={t.id}>
      {logoUrl && (
        <img src={logoUrl} alt="" style={{ display: "block", maxHeight: "34px", maxWidth: "160px", objectFit: "contain", marginBottom: "8px" }} />
      )}
      <span style={{ background: LEVEL_COLOR[t.meta.level ?? "A2"], color: "white", borderRadius: "999px", padding: "2px 9px", fontSize: "10px", fontWeight: "800" }}>{t.meta.level}</span>
      <h2 style={{ fontSize: "17px", fontWeight: "900", color: "#111827", margin: "5px 0 4px" }}>{t.lesson.title}</h2>
      <p style={{ color: "#374151", fontSize: "11.5px", lineHeight: 1.3, margin: "0 0 7px" }}>{t.lesson.intro}</p>

      <div className="print-diagram-cap" style={{ textAlign: "center", marginBottom: "4px" }}>
        <TopicDiagram topicId={t.id} variant="print" />
      </div>

      {t.lesson.sections.map((section, i) => (
        <div key={i} style={{ marginBottom: "6px" }}>
          <div style={{ fontWeight: "800", color: "#374151", fontSize: "10.5px", marginBottom: "2px", textTransform: "uppercase", letterSpacing: "0.03em" }}>{section.heading}</div>
          <ul style={{ margin: 0, paddingLeft: "16px", color: "#1F2937" }}>
            {section.body.map((line, j) => (
              <li key={j} style={{ marginBottom: "1px", lineHeight: 1.22, fontSize: "11px" }}>{renderBold(line)}</li>
            ))}
          </ul>
          {section.examples && section.examples.length > 0 && (
            <div style={{ border: "1px solid #D1D5DB", borderRadius: "5px", padding: "4px 8px", marginTop: "4px" }}>
              {section.examples.map((ex, j) => (
                <div key={j} style={{ fontSize: "10.5px", fontStyle: "italic", color: "#1F2937", lineHeight: 1.2, marginBottom: j < section.examples!.length - 1 ? "1px" : 0 }}>
                  {renderBold(ex)}
                </div>
              ))}
            </div>
          )}
        </div>
      ))}

      {t.lesson.commonMistakes.length > 0 && (
        <div style={{ border: "1px solid #9CA3AF", borderRadius: "5px", padding: "6px 8px", marginTop: "4px" }}>
          <div style={{ fontWeight: "800", color: "#111827", fontSize: "10px", marginBottom: "3px", textTransform: "uppercase", letterSpacing: "0.03em" }}>Common mistakes</div>
          {t.lesson.commonMistakes.map((m, i) => (
            <div key={i} style={{ fontSize: "10px", color: "#1F2937", marginBottom: i < t.lesson.commonMistakes.length - 1 ? "2px" : 0, lineHeight: 1.18 }}>{renderMistake(m, "print")}</div>
          ))}
        </div>
      )}
    </WithHandoutFooter>
  );
}

export function LearnScreen({ onBack, theme, filterTopicIds, onOpenLessonPlan, onOpenLessonPlanIndex, showHelp }: Props) {
  const visibleTopics = filterTopicIds ? LESSON_TOPICS.filter(t => filterTopicIds.includes(t.id)) : LESSON_TOPICS;
  const [searchTerm, setSearchTerm] = useState("");

  // Paid-only branding perk (see ProfileScreen/BrandBadge) — org_logo_url is only ever set by a
  // paid account uploading one, so no separate isPaid check is needed here to decide whether to
  // print it.
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  useEffect(() => {
    getProfile().then(p => setLogoUrl(p.org_logo_url)).catch(() => {});
  }, []);

  // If exactly one of the chosen topics has a lesson, jump straight to it — no need to
  // make the teacher pick from a list of one.
  const [selectedId, setSelectedId] = useState<string | null>(() =>
    filterTopicIds && visibleTopics.length === 1 ? visibleTopics[0].id : null
  );
  const selected = selectedId ? visibleTopics.find(t => t.id === selectedId) ?? LESSON_TOPICS.find(t => t.id === selectedId) : null;

  if (selected) {
    return (
      <div className="learn-print-bg" style={{ minHeight: "100vh", background: "#F0F9FF", padding: "20px", fontFamily: "'Segoe UI',system-ui,sans-serif" }}>
        <style>{PRINT_CSS}</style>
        <div style={{ maxWidth: "640px", margin: "0 auto" }}>
          <div className="learn-no-print" style={{ display: "flex", flexWrap: "wrap", gap: "10px", marginBottom: "20px" }}>
            <button
              onClick={filterTopicIds && visibleTopics.length === 1 ? onBack : () => setSelectedId(null)}
              style={{ background: "none", border: `2px solid ${theme.accentSolid}`, color: theme.accentSolid, borderRadius: "10px", padding: "8px 16px", cursor: "pointer", fontWeight: "700", fontFamily: theme.headingFont, display: "inline-flex", alignItems: "center", gap: "6px" }}
            >
              <Icon name="back" size={13} /> {filterTopicIds && visibleTopics.length === 1 ? "Back" : "Back to Learn"}
            </button>
            <button
              data-help="learn-print"
              onClick={() => window.print()}
              style={{ background: theme.accentSolid, border: "none", color: "white", borderRadius: "10px", padding: "8px 16px", cursor: "pointer", fontWeight: "700", fontFamily: theme.headingFont, display: "inline-flex", alignItems: "center", gap: "6px" }}
            >
              <Icon name="printer" size={14} /> Print
            </button>
            <FlagLessonButton topicId={selected.id} topicTitle={selected.lesson.title} theme={theme} />
            {onOpenLessonPlan && LESSON_PLANS[selected.id] && (
              <button
                data-help="learn-plan"
                onClick={() => onOpenLessonPlan(selected.id)}
                style={{ background: theme.accentSolid, border: "none", color: "white", borderRadius: "10px", padding: "8px 16px", cursor: "pointer", fontWeight: "700", fontFamily: theme.headingFont, display: "inline-flex", alignItems: "center", gap: "6px" }}
              >
                <Icon name="school" size={14} /> Start Lesson Plan
              </button>
            )}
          </div>

          <div className="learn-no-print">
            <LessonContent
              lesson={selected.lesson}
              theme={theme}
              topicId={selected.id}
              levelBadge={<span style={{ background: LEVEL_COLOR[selected.meta.level ?? "A2"], color: "white", borderRadius: "999px", padding: "3px 12px", fontSize: "12px", fontWeight: "800" }}>{selected.meta.level}</span>}
            />
          </div>

          <div className="learn-print-only">
            <PrintableLesson t={selected} logoUrl={logoUrl} />
          </div>
        </div>
        {showHelp && <HelpButton screenId="learn-lesson" />}
      </div>
    );
  }

  const searchedTopics = visibleTopics.filter(t => matchesTopicSearch(t.lesson.title, searchTerm));
  const byLevel = LEVEL_ORDER
    .map(level => ({ level, topics: searchedTopics.filter(t => t.meta.level === level) }))
    .filter(g => g.topics.length > 0);

  return (
    <div className="learn-print-bg" style={{ minHeight: "100vh", background: "#F0F9FF", padding: "20px", fontFamily: "'Segoe UI',system-ui,sans-serif" }}>
      <style>{PRINT_CSS}</style>
      <div className={filterTopicIds ? "learn-no-print" : undefined} style={{ maxWidth: "720px", margin: "0 auto" }}>
        <button onClick={onBack} style={{ background: "none", border: `2px solid ${theme.accentSolid}`, color: theme.accentSolid, borderRadius: "10px", padding: "8px 16px", cursor: "pointer", fontWeight: "700", marginBottom: "20px", fontFamily: theme.headingFont, display: "inline-flex", alignItems: "center", gap: "6px" }}><Icon name="back" size={13} /> Back</button>

        <div style={{ textAlign: "center", marginBottom: "24px" }}>
          <h2 style={{ fontSize: "30px", fontWeight: "900", color: theme.heroBg[0], margin: 0, fontFamily: theme.headingFont, display: "flex", alignItems: "center", justifyContent: "center", gap: "10px" }}>
            <Icon name="learn" size={26} /> {filterTopicIds ? "Learn: This Game's Topics" : "Learn"}
          </h2>
          <p style={{ color: "#6B7280", marginTop: "8px" }}>
            {filterTopicIds ? "A quick refresher on the topics you picked for this game." : "Quick, no-fluff explanations — the same things the games actually test."}
          </p>
          {!filterTopicIds && onOpenLessonPlanIndex && (
            <div data-help="learn-switch" style={{ display: "inline-flex", background: "white", border: `2px solid ${hexToRgba(theme.accentSolid, 0.25)}`, borderRadius: "999px", padding: "4px", marginTop: "14px" }}>
              <div style={{ background: theme.accentSolid, color: "white", borderRadius: "999px", padding: "8px 18px", fontWeight: "800", fontSize: "13px", fontFamily: theme.headingFont, display: "inline-flex", alignItems: "center", gap: "6px" }}>
                <Icon name="learn" size={14} /> Learn
              </div>
              <button
                onClick={onOpenLessonPlanIndex}
                style={{ background: "none", border: "none", color: theme.accentSolid, borderRadius: "999px", padding: "8px 18px", fontWeight: "800", fontSize: "13px", fontFamily: theme.headingFont, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: "6px" }}
              >
                <Icon name="school" size={14} /> Lesson Plans
              </button>
            </div>
          )}
          {filterTopicIds && visibleTopics.length > 0 && (
            <button
              data-help="learn-print-all"
              onClick={() => window.print()}
              style={{ background: theme.accentSolid, border: "none", color: "white", borderRadius: "10px", padding: "8px 16px", cursor: "pointer", fontWeight: "700", fontFamily: theme.headingFont, marginTop: "14px", display: "inline-flex", alignItems: "center", gap: "6px" }}
            >
              <Icon name="printer" size={14} /> Print handouts ({visibleTopics.length})
            </button>
          )}
        </div>

        {visibleTopics.length > 0 && (
          <div data-help="learn-search" style={{ position: "relative", marginBottom: "20px" }}>
            <Icon name="search" size={15} color="#9CA3AF" style={{ position: "absolute", left: "14px", top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }} />
            <input
              type="text"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              placeholder="Search lessons..."
              style={{
                width: "100%", boxSizing: "border-box", padding: "11px 40px 11px 38px",
                border: `2px solid ${hexToRgba(theme.accentSolid, 0.25)}`, borderRadius: "12px", fontSize: "14px",
                fontWeight: "600", color: theme.heroBg[0], outline: "none",
              }}
            />
            {searchTerm !== "" && (
              <button
                type="button"
                onClick={() => setSearchTerm("")}
                aria-label="Clear search"
                style={{ position: "absolute", right: "10px", top: "50%", transform: "translateY(-50%)", background: hexToRgba(theme.accentSolid, 0.12), border: "none", borderRadius: "50%", width: "22px", height: "22px", color: theme.accentSolid, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
              >
                <Icon name="close" size={10} />
              </button>
            )}
          </div>
        )}

        {visibleTopics.length === 0 ? (
          <div style={{ textAlign: "center", color: "#6B7280", padding: "40px 0" }}>No lessons yet — check back soon.</div>
        ) : searchedTopics.length === 0 ? (
          <div style={{ textAlign: "center", color: "#6B7280", padding: "40px 0" }}>No topics match "{searchTerm.trim()}"</div>
        ) : (
          byLevel.map(group => (
            <div key={group.level} style={{ marginBottom: "24px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "14px" }}>
                <span style={{ background: LEVEL_COLOR[group.level], color: "white", borderRadius: "999px", padding: "3px 12px", fontSize: "13px", fontWeight: "800" }}>{group.level}</span>
                <span style={{ color: "#9CA3AF", fontSize: "12px", fontWeight: "700" }}>{group.topics.length} lesson{group.topics.length === 1 ? "" : "s"}</span>
              </div>
              {FOCUS_ORDER.filter(focus => group.topics.some(t => (t.meta.focus ?? "grammar") === focus)).map(focus => (
                <div key={focus} style={{ marginBottom: "16px" }}>
                  <div style={{ color: "#6B7280", fontSize: "12px", fontWeight: "800", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "8px" }}>{FOCUS_LABEL[focus]}</div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(200px,1fr))", gap: "10px" }}>
                    {group.topics.filter(t => (t.meta.focus ?? "grammar") === focus).map(t => (
                      <button
                        key={t.id} data-help="learn-pick" onClick={() => setSelectedId(t.id)}
                        style={{ textAlign: "left", background: "white", border: `2px solid ${hexToRgba(theme.accentSolid, 0.25)}`, borderRadius: "12px", padding: "14px 16px", cursor: "pointer", fontFamily: "inherit" }}
                      >
                        <div style={{ fontWeight: "800", color: theme.heroBg[0], fontSize: "14px", fontFamily: theme.headingFont }}>{t.lesson.title}</div>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ))
        )}
      </div>

      {filterTopicIds && visibleTopics.length > 0 && (
        <div className="learn-print-only" style={{ maxWidth: "720px", margin: "0 auto" }}>
          {visibleTopics.map((t, i) => (
            <div key={t.id} style={{ pageBreakBefore: i === 0 ? undefined : "always" }}>
              <PrintableLesson t={t} logoUrl={logoUrl} />
            </div>
          ))}
        </div>
      )}
      {showHelp && <HelpButton screenId={filterTopicIds ? "learn-game" : "learn"} />}
    </div>
  );
}
