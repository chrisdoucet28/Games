import { Fragment, useEffect } from "react";
import { Icon } from "./Icon";
import { TEAM_COLORS } from "../../data/constants";
import { setMetaDescription } from "../../lib/pageMeta";
import { ABOUT_TITLE, ABOUT_DESCRIPTION } from "../../lib/seo";
import { OUR_STORY, OUR_STORY_HEADING, OUR_STORY_SIGNATURE } from "../../data/ourStory";

// A real, stable, publicly-viewable page — same pattern as PrivacyPolicyScreen/
// TermsOfServiceScreen (rendered by App.tsx before the auth gate, based on
// window.location.pathname). This one exists for a growth reason, not a legal one: "built by a
// teacher, for teachers" is the single strongest trust signal in this niche, and it needs a real
// page to land on rather than living only in a tagline. Deliberately more colorful/playful than
// Privacy/Terms — those are legal boilerplate, this is meant to feel like the app itself.
// The words themselves live in data/ourStory.ts, shared with the static copy prerender.ts writes.
export function OurStoryScreen() {
  useEffect(() => {
    document.title = ABOUT_TITLE;
    setMetaDescription(ABOUT_DESCRIPTION);
  }, []);

  return (
    <div style={{ minHeight: "100vh", background: "#F0F9FF", fontFamily: "'Segoe UI',system-ui,sans-serif" }}>
      <div style={{ background: "linear-gradient(160deg,#0C1E3D 0%,#0369A1 45%,#0EA5E9 100%)", padding: "48px 20px 44px", textAlign: "center" }}>
        <Icon name="joystick" size={48} color="#FCD34D" style={{ marginBottom: "10px", filter: "drop-shadow(0 4px 16px rgba(0,0,0,0.4))" }} />
        <h1 style={{ color: "white", fontSize: "clamp(26px,5vw,34px)", fontWeight: "900", margin: 0, letterSpacing: "-0.01em" }}>
          Class<span style={{ color: "#FCD34D" }}>Cade</span>
        </h1>
        <p style={{ color: "#BAE6FD", fontSize: "14.5px", marginTop: "10px", fontWeight: "700" }}>The story behind the games</p>
      </div>

      <div style={{ maxWidth: "680px", margin: "0 auto", padding: "40px 20px 60px" }}>
        <div style={{ background: "white", borderRadius: "20px", padding: "36px 30px", boxShadow: "0 8px 30px rgba(12,30,61,0.08)", color: "#1F2937", fontSize: "16.5px", lineHeight: 1.75 }}>

          <h2 style={{ fontSize: "22px", fontWeight: "900", color: "#0C1E3D", margin: "0 0 18px" }}>{OUR_STORY_HEADING}</h2>

          {OUR_STORY.map((para, i) => (
            <Fragment key={i}>
              {para.callout ? (
                <div style={{ background: "linear-gradient(135deg,#FEF3C7,#FDE68A)", borderRadius: "16px", padding: "22px 24px", margin: "26px 0", display: "flex", gap: "14px", alignItems: "flex-start" }}>
                  <Icon name="party" size={24} color="#92400E" style={{ flexShrink: 0, marginTop: "2px" }} />
                  <p style={{ margin: 0, color: "#78350F", fontWeight: "600" }}>{para.text}</p>
                </div>
              ) : (
                <p>{para.text}</p>
              )}
              {/* The row of team-colour dots sits after the second paragraph, as it always has. */}
              {i === 1 && (
                <div style={{ display: "flex", justifyContent: "center", gap: "8px", margin: "28px 0" }}>
                  {TEAM_COLORS.slice(0, 6).map(c => (
                    <span key={c.name} style={{ width: "10px", height: "10px", borderRadius: "50%", background: c.bg, display: "inline-block" }} />
                  ))}
                </div>
              )}
            </Fragment>
          ))}

          <p style={{ fontWeight: "800", color: "#0C1E3D", marginTop: "24px" }}>{OUR_STORY_SIGNATURE}</p>
        </div>

        <div style={{ textAlign: "center", marginTop: "28px" }}>
          <a href="/" style={{ display: "inline-block", color: "#0369A1", fontWeight: "700", textDecoration: "none", fontSize: "15px" }}>← Back to ClassCade</a>
        </div>
      </div>
    </div>
  );
}
