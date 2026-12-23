import { useCallback, useEffect, useRef, useState } from "react";
import { SCREEN_HELP, type HelpItem } from "../../data/screenHelp";
import { Icon } from "./Icon";

// The "?" on a teacher screen. It explains the page ON the page: everything worth knowing about gets
// a yellow outline, and a small box beside each one says what it does. Next/Back walk through them, or
// the teacher taps any outlined thing to jump to it. (A first version was a side panel listing the
// features; the owner found it off to the side and counterproductive, 2026-12-23.)
// Text comes from data/screenHelp.ts. Renders nothing for a screen with no help written yet.
const INK = "#0C1E3D";
const YELLOW = "#FACC15";
const FONT = "'Segoe UI',system-ui,sans-serif";
const NAV = { borderRadius: 10, padding: "9px 16px", fontWeight: 800, fontSize: 14, cursor: "pointer", fontFamily: "inherit" } as const;

const findTarget = (id?: string) => (id ? document.querySelector<HTMLElement>(`[data-help="${id}"]`) : null);

type Box = { top: number; left: number; width: number; height: number };

function PageGuide({ title, items, skippable, onClose }: { title: string; items: HelpItem[]; skippable: boolean; onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const [boxes, setBoxes] = useState<(Box | null)[]>([]);
  const nextRef = useRef<HTMLButtonElement>(null);
  const item = items[index];
  const last = index === items.length - 1;

  // Follows every control each frame, so the outlines stay on them while the page scrolls or shifts.
  useEffect(() => {
    let frame = 0;
    let previous = "";
    const track = () => {
      const next = items.map(i => {
        const el = findTarget(i.target);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { top: r.top, left: r.left, width: r.width, height: r.height };
      });
      const key = JSON.stringify(next);
      if (key !== previous) { previous = key; setBoxes(next); }
      frame = requestAnimationFrame(track);
    };
    track();
    return () => cancelAnimationFrame(frame);
  }, [items]);

  // Only scrolls when the control or its explanation wouldn't fit on screen, so the page doesn't jump around.
  useEffect(() => {
    const el = findTarget(item.target);
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.top < 70 || r.bottom > window.innerHeight - 230) el.scrollIntoView({ block: "center" });
    }
    nextRef.current?.focus({ preventScroll: true });
  }, [item.target, index]);

  const step = useCallback((by: number) => setIndex(i => Math.max(0, Math.min(items.length - 1, i + by))), [items.length]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") step(1);
      else if (e.key === "ArrowLeft") step(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, step]);

  const box = boxes[index] ?? null;
  const width = Math.min(340, window.innerWidth - 24);
  const below = !!box && box.top + box.height + 220 < window.innerHeight;
  const bubblePosition = !box
    ? { top: "50%", left: "50%", transform: "translate(-50%,-50%)" }
    : {
        left: Math.max(12, Math.min(box.left + box.width / 2 - width / 2, window.innerWidth - width - 12)),
        ...(below ? { top: box.top + box.height + 18 } : { bottom: Math.max(12, window.innerHeight - box.top + 18) }),
      };

  return (
    <div className="cc-no-print" role="dialog" aria-modal="true" aria-label={`Help: ${title}`} onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 2100, fontFamily: FONT, overflow: "hidden", background: box ? "transparent" : "rgba(8,15,35,0.62)" }}>
      {box && (
        <div style={{ position: "fixed", top: box.top - 7, left: box.left - 7, width: box.width + 14, height: box.height + 14, boxSizing: "border-box", border: `4px solid ${YELLOW}`, borderRadius: 18, boxShadow: "0 0 0 9999px rgba(8,15,35,0.62)" }} />
      )}
      {boxes.map((b, i) => b && i !== index && (
        <button
          key={items[i].name} type="button" aria-label={`Explain: ${items[i].name}`}
          onClick={e => { e.stopPropagation(); setIndex(i); }}
          style={{ position: "fixed", top: b.top - 4, left: b.left - 4, width: b.width + 8, height: b.height + 8, boxSizing: "border-box", border: `2px solid ${YELLOW}`, borderRadius: 16, background: "transparent", cursor: "help", padding: 0 }}
        />
      ))}
      <div onClick={e => e.stopPropagation()} style={{ position: "fixed", width, boxSizing: "border-box", ...bubblePosition, background: "white", border: `3px solid ${INK}`, borderRadius: 16, padding: "14px 16px", textAlign: "left" }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
          <div aria-live="polite">
            <div style={{ fontWeight: 900, fontSize: 18, color: INK }}>{item.name}</div>
            <div style={{ fontSize: 15, color: "#374151", lineHeight: 1.45, margin: "4px 0 14px" }}>{item.body}{!box && item.where ? ` ${item.where}` : ""}</div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close help" style={{ background: "#F3F4F6", border: "none", borderRadius: 9, padding: 8, color: INK, cursor: "pointer", display: "flex", flexShrink: 0 }}><Icon name="close" size={14} /></button>
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: "#4B5563" }}>{index + 1} of {items.length}</span>
          <span style={{ display: "flex", gap: 8 }}>
            {index === 0 && skippable && <button type="button" onClick={onClose} style={{ ...NAV, background: "white", color: INK, border: `2px solid ${INK}` }}>Skip</button>}
            {index > 0 && <button type="button" onClick={() => step(-1)} style={{ ...NAV, background: "white", color: INK, border: `2px solid ${INK}` }}>Back</button>}
            <button ref={nextRef} type="button" onClick={() => (last ? onClose() : step(1))} style={{ ...NAV, background: INK, color: "white", border: `2px solid ${INK}` }}>{last ? "Done" : "Next"}</button>
          </span>
        </div>
      </div>
    </div>
  );
}

// `autoOpen` starts the guide without a tap: that is the first-time tour on the home page.
export function HelpButton({ screenId, autoOpen = false, onClosed }: { screenId: string; autoOpen?: boolean; onClosed?: () => void }) {
  const help = SCREEN_HELP[screenId];
  const [open, setOpen] = useState(false);
  const close = useCallback(() => { setOpen(false); onClosed?.(); }, [onClosed]);
  if (!help) return null;

  return (
    <>
      <button
        type="button" data-help="help-button" onClick={() => setOpen(true)} aria-label={`Help: what you can do on ${help.title}`}
        className="cc-no-print"
        style={{ position: "fixed", left: 16, bottom: 64, zIndex: 1500, width: 48, height: 48, borderRadius: "50%", background: YELLOW, color: INK, border: `3px solid ${INK}`, boxShadow: `3px 3px 0 ${INK}`, fontSize: 24, fontWeight: 900, lineHeight: 1, cursor: "pointer", fontFamily: FONT }}
      >?</button>
      {(open || autoOpen) && <PageGuide title={help.title} items={help.items} skippable={autoOpen} onClose={close} />}
    </>
  );
}
