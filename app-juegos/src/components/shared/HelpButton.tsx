import { useEffect, useRef, useState } from "react";
import { SCREEN_HELP, type HelpItem } from "../../data/screenHelp";
import { Icon } from "./Icon";

// The "?" on a teacher screen: lists only what THIS screen can do (data/screenHelp.ts), and "Show me"
// points at the real control. Renders nothing for a screen with no help written yet. Sits just above
// the Feedback button, in the same spot in-game, so it never moves between screens.
const INK = "#0C1E3D";
const YELLOW = "#FACC15";
const FONT = "'Segoe UI',system-ui,sans-serif";

const findTarget = (id?: string) => (id ? document.querySelector<HTMLElement>(`[data-help="${id}"]`) : null);

function Highlight({ item, onDone }: { item: HelpItem; onDone: () => void }) {
  const [rect, setRect] = useState<DOMRect | null>(null);
  const onDoneRef = useRef(onDone);
  useEffect(() => { onDoneRef.current = onDone; });

  useEffect(() => {
    const el = findTarget(item.target);
    if (!el) { onDoneRef.current(); return; }
    el.scrollIntoView({ block: "center" });
    // Follows the control every frame, so the ring stays on it if the page scrolls or shifts.
    let frame = 0;
    const track = () => {
      if (!el.isConnected) { onDoneRef.current(); return; }
      const next = el.getBoundingClientRect();
      setRect(prev => prev && prev.top === next.top && prev.left === next.left && prev.width === next.width && prev.height === next.height ? prev : next);
      frame = requestAnimationFrame(track);
    };
    track();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onDoneRef.current(); };
    window.addEventListener("keydown", onKey);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("keydown", onKey); };
  }, [item.target]);

  if (!rect) return null;
  const width = Math.min(300, window.innerWidth - 24);
  const left = Math.max(12, Math.min(rect.left + rect.width / 2 - width / 2, window.innerWidth - width - 12));
  const below = rect.bottom + 190 < window.innerHeight;
  return (
    <div onClick={onDone} style={{ position: "fixed", inset: 0, zIndex: 2100, fontFamily: FONT }}>
      <div style={{ position: "fixed", top: rect.top - 7, left: rect.left - 7, width: rect.width + 14, height: rect.height + 14, boxSizing: "border-box", border: `4px solid ${YELLOW}`, borderRadius: 18, boxShadow: "0 0 0 9999px rgba(8,15,35,0.62)" }} />
      <div role="status" style={{ position: "fixed", left, width, boxSizing: "border-box", ...(below ? { top: rect.bottom + 18 } : { bottom: Math.max(12, window.innerHeight - rect.top + 18) }), background: "white", border: `3px solid ${INK}`, borderRadius: 14, padding: "12px 14px", textAlign: "left" }}>
        <div style={{ fontWeight: 900, fontSize: 16, color: INK }}>{item.name}</div>
        <div style={{ fontSize: 14, color: "#374151", lineHeight: 1.45, margin: "4px 0 10px" }}>{item.body}</div>
        <button type="button" autoFocus onClick={onDone} style={{ background: INK, color: "white", border: "none", borderRadius: 9, padding: "8px 16px", fontWeight: 800, fontSize: 13, cursor: "pointer", fontFamily: "inherit" }}>Got it</button>
      </div>
    </div>
  );
}

export function HelpButton({ screenId }: { screenId: string }) {
  const help = SCREEN_HELP[screenId];
  const [open, setOpen] = useState(false);
  const [showing, setShowing] = useState<HelpItem | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!help) return null;

  return (
    <>
      <button
        type="button" onClick={() => setOpen(true)} aria-label={`Help: what you can do on ${help.title}`}
        className="cc-no-print"
        style={{ position: "fixed", left: 16, bottom: 64, zIndex: 1500, width: 48, height: 48, borderRadius: "50%", background: YELLOW, color: INK, border: `3px solid ${INK}`, boxShadow: `3px 3px 0 ${INK}`, fontSize: 24, fontWeight: 900, lineHeight: 1, cursor: "pointer", fontFamily: FONT }}
      >?</button>

      {open && (
        <div className="cc-no-print" onClick={() => setOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 2000, background: "rgba(8,15,35,0.45)", fontFamily: FONT }}>
          <div
            role="dialog" aria-modal="true" aria-label={`Help: ${help.title}`} onClick={e => e.stopPropagation()}
            style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: "min(400px,100%)", boxSizing: "border-box", background: "white", overflowY: "auto", padding: "20px 20px 28px", textAlign: "left", borderRight: `3px solid ${INK}` }}
          >
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10, marginBottom: 8 }}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: "#4B5563" }}>What you can do here</div>
                <h2 style={{ margin: "2px 0 0", fontSize: 22, fontWeight: 900, color: INK }}>{help.title}</h2>
              </div>
              <button type="button" autoFocus onClick={() => setOpen(false)} aria-label="Close help" style={{ background: "#F3F4F6", border: "none", borderRadius: 10, padding: 10, color: INK, cursor: "pointer", display: "flex" }}><Icon name="close" size={16} /></button>
            </div>
            {help.items.map(item => {
              const visible = !!findTarget(item.target);
              return (
                <div key={item.name} style={{ padding: "13px 0", borderTop: "1px solid #E5E7EB" }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                    <div style={{ fontWeight: 800, fontSize: 16, color: INK }}>{item.name}</div>
                    {visible && (
                      <button type="button" onClick={() => { setOpen(false); setShowing(item); }} aria-label={`Show me: ${item.name}`} style={{ flexShrink: 0, background: "white", color: INK, border: `2px solid ${INK}`, borderRadius: 9, padding: "5px 11px", fontWeight: 800, fontSize: 13, cursor: "pointer", fontFamily: "inherit" }}>Show me</button>
                    )}
                  </div>
                  <div style={{ fontSize: 14.5, color: "#374151", lineHeight: 1.5, marginTop: 3 }}>{item.body}{!visible && item.where ? ` ${item.where}` : ""}</div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {showing && <Highlight item={showing} onDone={() => setShowing(null)} />}
    </>
  );
}
