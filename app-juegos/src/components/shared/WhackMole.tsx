import { MascotSprite } from "./TeamIcon";
import type { CSSProperties } from "react";

// Word Whack's mole: a drawn mole holding a big word sign, shared by the big screen
// (WordWhackGame) and the phone (PhoneWordWhackView) so both always look the same. `scale` 1 = the
// big screen. The whole mole, sign included, is one button, so tapping any part of it is a hit.
export function WhackMole({ text, mascot, scale = 1, onHit, animation }: {
  text: string;
  mascot?: string | null;
  scale?: number;
  onHit: () => void;
  animation?: string;
}) {
  const px = (n: number) => `${Math.round(n * scale)}px`;
  const longestWord = Math.max(...text.split(/\s+/).map(w => w.length));
  const base = longestWord > 13 ? 14 : longestWord > 10 || text.length > 18 ? 17 : text.length > 9 ? 20 : 25;
  const sign: CSSProperties = {
    position: "absolute", left: 0, right: 0, bottom: 0, minHeight: px(48), boxSizing: "border-box",
    display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center",
    background: "#FFFBEB", color: "#1A1A2E", border: `${Math.max(2, Math.round(3 * scale))}px solid #1A1A2E`, borderRadius: px(12),
    padding: `${px(4)} ${px(5)}`, fontWeight: 900, fontSize: px(base), lineHeight: 1.1,
    // A long single word ("extracurricular") has nowhere to wrap on its own; without this it would
    // spill past the edge of the sign.
    overflowWrap: "break-word", wordBreak: "break-word", hyphens: "auto",
    boxShadow: "0 4px 0 rgba(0,0,0,0.35)",
  };
  return (
    <button type="button" onClick={onHit} className="ww-mole" aria-label={text} style={{
      position: "absolute", left: 0, right: 0, margin: "0 auto", bottom: px(8), width: "100%", maxWidth: px(176), height: px(118),
      padding: 0, border: "none", background: "none", cursor: "pointer", animation,
    }}>
      <svg viewBox="0 0 120 100" aria-hidden="true" style={{ position: "absolute", left: "50%", top: 0, width: px(112), marginLeft: px(-56), display: "block" }}>
        <circle cx="26" cy="24" r="11" fill="#78350F" stroke="#1A1A2E" strokeWidth="4" />
        <circle cx="94" cy="24" r="11" fill="#78350F" stroke="#1A1A2E" strokeWidth="4" />
        <path d="M14 98 V54 C14 22 36 5 60 5 C84 5 106 22 106 54 V98 Z" fill="#A16207" stroke="#1A1A2E" strokeWidth="4" />
        <ellipse cx="60" cy="58" rx="25" ry="17" fill="#FDE68A" />
        <circle cx="42" cy="36" r="7.5" fill="#fff" /><circle cx="78" cy="36" r="7.5" fill="#fff" />
        <circle cx="43.5" cy="37" r="4.2" fill="#1A1A2E" /><circle cx="76.5" cy="37" r="4.2" fill="#1A1A2E" />
        <ellipse cx="60" cy="49" rx="9" ry="6.5" fill="#F472B6" stroke="#1A1A2E" strokeWidth="3" />
      </svg>
      {mascot && (
        <span style={{ position: "absolute", right: "8%", top: 0 }}><MascotSprite mascot={mascot} fallback={null} size={Math.round(30 * scale)} /></span>
      )}
      <span style={sign}>{text}</span>
    </button>
  );
}
