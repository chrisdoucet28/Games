import { useEffect } from "react";
import { LEVEL_COLOR } from "../../data/learnTopics";
import { WORKSHEETS, worksheetsByLevel, worksheetPdf, worksheetPreview, type Worksheet } from "../../data/worksheets";
import { setMetaDescription } from "../../lib/pageMeta";
import { WORKSHEETS_TITLE, WORKSHEETS_H1, WORKSHEETS_DESCRIPTION } from "../../lib/seo";
import { useStudentSession } from "../../hooks/useStudentSession";
import { Icon } from "./Icon";
import { LearnNavBar } from "./LearnNav";

const NAVY = "#0C1E3D";
const SKY = "#0369A1";
const BORDER = "2px solid rgba(3,105,161,0.2)";

// Public, no-login page at /worksheets listing every printable PDF. Same look as /learn. The list
// itself lives in data/worksheets.ts.
export function WorksheetsScreen() {
  useEffect(() => {
    document.title = WORKSHEETS_TITLE;
    setMetaDescription(WORKSHEETS_DESCRIPTION);
  }, []);
  const { loggedIn, studentSide, home } = useStudentSession();

  return (
    <div style={{ minHeight: "100vh", background: "#F0F9FF", fontFamily: "'Segoe UI',system-ui,sans-serif" }}>
      <div style={{ background: "linear-gradient(160deg,#0C1E3D 0%,#0369A1 45%,#0EA5E9 100%)", padding: "48px 20px 40px", textAlign: "center" }}>
        <Icon name="printer" size={40} color="white" style={{ marginBottom: "8px" }} />
        <h1 style={{ color: "white", fontSize: "28px", fontWeight: "900", margin: 0 }}>{WORKSHEETS_H1}</h1>
        <p style={{ color: "#BAE6FD", fontSize: "15px", maxWidth: "520px", margin: "10px auto 0", lineHeight: 1.6 }}>
          {WORKSHEETS.length} printable PDFs. Page 1 explains the grammar, page 2 is practice and page 3 is the answer key.
          No account needed.
        </p>
      </div>

      <LearnNavBar />

      <div style={{ maxWidth: "760px", margin: "0 auto", padding: "32px 20px 60px" }}>
        <p style={{ display: "flex", alignItems: "center", gap: "10px", background: "white", border: BORDER, borderRadius: "12px", padding: "12px 16px", margin: "0 0 24px", color: NAVY, fontSize: "14px", lineHeight: 1.5 }}>
          <Icon name="printer" size={18} color={SKY} />
          <span><b>Printing for a class?</b> Print pages 1 and 2 for students. Page 3 has the answers.</span>
        </p>
        {worksheetsByLevel().map(group => (
          <section key={group.level} style={{ marginBottom: "30px" }}>
            <h2 style={{ display: "flex", alignItems: "center", gap: "8px", margin: "0 0 14px" }}>
              <span style={{ background: LEVEL_COLOR[group.level], color: "white", borderRadius: "999px", padding: "3px 12px", fontSize: "13px", fontWeight: "800" }}>{group.level}</span>
              <span style={{ color: "#6B7280", fontSize: "12px", fontWeight: "700" }}>{group.items.length} worksheet{group.items.length === 1 ? "" : "s"}</span>
            </h2>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(min(100%,300px),1fr))", gap: "16px" }}>
              {group.items.map(w => <WorksheetCard key={w.file} w={w} />)}
            </div>
          </section>
        ))}

        {/* Same rule as /learn: never pitched at someone who already has an account. */}
        {!loggedIn && !studentSide && (
          <div style={{ textAlign: "center", background: "white", border: BORDER, borderRadius: "16px", padding: "28px 20px" }}>
            <div style={{ fontWeight: "900", fontSize: "17px", color: NAVY, marginBottom: "8px" }}>Finish the lesson with a game</div>
            <p style={{ color: "#4B5563", fontSize: "14px", margin: "0 0 16px", lineHeight: 1.5 }}>
              Every worksheet here has a matching team game on ClassCade, ready to play on your classroom
              screen. Free to start, no credit card needed.
            </p>
            <a href="/" style={{ display: "inline-block", background: "linear-gradient(135deg,#F59E0B,#D97706)", color: "white", borderRadius: "12px", padding: "12px 28px", fontSize: "15px", fontWeight: "900", textDecoration: "none" }}>
              Sign Up Free
            </a>
          </div>
        )}

        <a href={home.href} style={{ display: "inline-flex", alignItems: "center", gap: "6px", marginTop: "24px", color: SKY, fontWeight: "700", textDecoration: "none" }}><Icon name="back" size={13} /> {home.label}</a>
      </div>
    </div>
  );
}

function WorksheetCard({ w }: { w: Worksheet }) {
  const pdf = worksheetPdf(w);
  return (
    <div style={{ background: "white", border: BORDER, borderRadius: "16px", padding: "16px", display: "flex", flexDirection: "column" }}>
      <a href={pdf} target="_blank" rel="noopener" tabIndex={-1} aria-hidden="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", background: "#E0F2FE", borderRadius: "10px", padding: "10px" }}>
        {([1, 2] as const).map(page => (
          <img key={page} src={worksheetPreview(w, page)} alt="" width={480} height={679} loading="lazy" style={{ width: "100%", height: "auto", display: "block", borderRadius: "4px", boxShadow: "0 2px 8px rgba(12,30,61,0.18)" }} />
        ))}
      </a>
      <h3 style={{ fontWeight: "900", color: NAVY, fontSize: "17px", margin: "14px 0 4px" }}>{w.title}</h3>
      <p style={{ color: "#4B5563", fontSize: "13.5px", lineHeight: 1.5, margin: "0 0 14px" }}>{w.covers}</p>
      <div style={{ marginTop: "auto", display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px 16px" }}>
        <a href={pdf} target="_blank" rel="noopener" aria-label={`Open the ${w.title} worksheet PDF`} style={{ display: "inline-flex", alignItems: "center", gap: "8px", minHeight: "44px", boxSizing: "border-box", background: SKY, color: "white", borderRadius: "12px", padding: "10px 20px", fontSize: "14px", fontWeight: "900", textDecoration: "none" }}>
          <Icon name="printer" size={15} color="white" /> Open PDF
        </a>
        <a href={`/learn/${w.topicId}`} aria-label={`Read the ${w.title} lesson`} style={{ color: SKY, fontWeight: 800, fontSize: "13px", textDecoration: "none", padding: "10px 0" }}>Read the lesson</a>
      </div>
    </div>
  );
}
