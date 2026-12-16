import { useEffect, useState } from "react";
import { listClasses } from "../../lib/classes";
import { recordClassCoverage } from "../../lib/classMembership";
import type { SavedClass } from "../../types";

// Shown on a game's Results screen when the game was played WITHOUT a class attached (started straight
// from the homepage). Without this, those games never reach a class's "topics covered" list, which
// is what students see on their home page. Optional by design: "Not for a class" is the default and
// nothing is recorded unless the teacher picks one.
export function ClassCoverageAssign({ topicIds }: { topicIds: string[] }) {
  const [classes, setClasses] = useState<SavedClass[] | null>(null);
  const [pick, setPick] = useState("");
  const [state, setState] = useState<"idle" | "saving" | "done" | "error">("idle");

  useEffect(() => {
    let cancelled = false;
    listClasses().then(c => { if (!cancelled) setClasses(c); }).catch(() => { if (!cancelled) setClasses([]); });
    return () => { cancelled = true; };
  }, []);

  if (!classes || classes.length === 0 || topicIds.length === 0) return null;

  const save = async () => {
    if (!pick) return;
    setState("saving");
    const ok = await recordClassCoverage(pick, topicIds);
    setState(ok ? "done" : "error");
  };

  return (
    <div style={{ background: "rgba(255,255,255,0.12)", border: "1px solid rgba(255,255,255,0.25)", borderRadius: "16px", padding: "14px 18px", maxWidth: "600px", margin: "0 auto 24px", textAlign: "left" }}>
      {state === "done" ? (
        <div style={{ fontWeight: 800, fontSize: "14px" }}>Saved. These topics now show as covered for that class.</div>
      ) : (
        <>
          <div style={{ fontWeight: 800, fontSize: "14px", marginBottom: "8px" }}>Was this game for one of your classes? (optional)</div>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <select
              value={pick} onChange={e => setPick(e.target.value)}
              style={{ flex: "1 1 180px", padding: "9px 10px", borderRadius: "10px", border: "none", fontSize: "14px", background: "#FFFFFF", color: "#0C1E3D" }}
            >
              <option value="">Not for a class</option>
              {classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <button
              type="button" onClick={save} disabled={!pick || state === "saving"}
              style={{ background: pick ? "#F59E0B" : "rgba(255,255,255,0.25)", color: "#FFFFFF", border: "none", borderRadius: "10px", padding: "9px 16px", fontWeight: 800, fontSize: "14px", cursor: pick ? "pointer" : "not-allowed" }}
            >
              {state === "saving" ? "Saving…" : "Add to class"}
            </button>
          </div>
          {state === "error" && <div role="alert" style={{ color: "#FCA5A5", fontSize: "12.5px", marginTop: "6px" }}>Couldn't save that. Please try again.</div>}
        </>
      )}
    </div>
  );
}
