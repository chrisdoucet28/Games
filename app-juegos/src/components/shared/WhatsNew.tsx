import { useEffect, useRef } from "react";
import { latestNews } from "../../data/whatsNew";
import type { Theme } from "../../data/themes";
import { Icon } from "./Icon";

// The "What's new" popup. Opens by itself once a month (see data/whatsNew.ts) and from the button below.
export function WhatsNewModal({ theme, onClose }: { theme: Theme; onClose: () => void }) {
  const okRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    okRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="cc-no-print" onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 2000, background: "rgba(8,15,35,0.7)", display: "flex", padding: 16, overflowY: "auto", fontFamily: "'Segoe UI',system-ui,sans-serif" }}>
      <div role="dialog" aria-modal="true" aria-labelledby="cc-whats-new" onClick={e => e.stopPropagation()} style={{ margin: "auto", width: "100%", maxWidth: 480, boxSizing: "border-box", background: "white", border: "3px solid #0C1E3D", borderRadius: 20, padding: "24px 24px 22px", textAlign: "left" }}>
        <h2 id="cc-whats-new" style={{ margin: "0 0 18px", fontSize: 26, fontWeight: 900, color: "#0C1E3D", textAlign: "center", fontFamily: theme.headingFont }}>What's new</h2>
        <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 16 }}>
          {latestNews().map(item => (
            <li key={item.title} style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
              <span style={{ flexShrink: 0, width: 44, height: 44, borderRadius: 12, background: "#FACC15", color: "#0C1E3D", display: "flex", alignItems: "center", justifyContent: "center" }}><Icon name={item.icon} size={22} /></span>
              <span>
                <span style={{ display: "block", fontSize: 17, fontWeight: 900, color: "#0C1E3D" }}>{item.title}</span>
                <span style={{ display: "block", fontSize: 15, lineHeight: 1.45, color: "#374151", marginTop: 2 }}>{item.body}</span>
              </span>
            </li>
          ))}
        </ul>
        <button ref={okRef} type="button" onClick={onClose} style={{ display: "block", width: "100%", marginTop: 22, background: "#0C1E3D", color: "white", border: "none", borderRadius: 14, padding: "14px 20px", fontSize: 17, fontWeight: 900, cursor: "pointer", fontFamily: theme.headingFont }}>Got it</button>
      </div>
    </div>
  );
}

// Sits beside the yellow "?" so the home page itself doesn't get another button.
export function WhatsNewButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button" onClick={onClick} className="cc-no-print" data-help="whats-new"
      style={{ position: "fixed", left: 76, bottom: 69, zIndex: 1500, height: 40, background: "white", color: "#0C1E3D", border: "3px solid #0C1E3D", borderRadius: 999, padding: "0 16px", fontSize: 14, fontWeight: 900, cursor: "pointer", fontFamily: "'Segoe UI',system-ui,sans-serif" }}
    >What's new</button>
  );
}
