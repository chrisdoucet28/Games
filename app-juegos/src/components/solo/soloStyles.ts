import type { CSSProperties } from "react";

// The chunky ink-outlined look of the classroom games, shared by the solo versions.
export const SOLO_INK = "#1A1A2E";
export const GOOD = "#22C55E";
export const BAD = "#EF4444";

export const bigButton = (bg: string, color = "#150F00", disabled = false): CSSProperties => ({
  display: "flex", alignItems: "center", justifyContent: "center", gap: 8, width: "100%", minHeight: 54, boxSizing: "border-box",
  background: disabled ? "#6B7280" : bg, color: disabled ? "#E5E7EB" : color, border: `3px solid ${SOLO_INK}`, borderRadius: 14,
  boxShadow: `4px 4px 0 ${SOLO_INK}`, padding: "12px 18px", fontSize: 17, fontWeight: 900, fontFamily: "inherit",
  cursor: disabled ? "not-allowed" : "pointer",
});

export const panel: CSSProperties = {
  background: "rgba(255,255,255,0.1)", border: `2px solid ${SOLO_INK}`, borderRadius: 14, padding: "14px 16px", boxShadow: `3px 3px 0 ${SOLO_INK}`,
};

export const pill: CSSProperties = {
  display: "inline-flex", alignItems: "center", gap: 6, background: "rgba(255,255,255,0.12)", border: `2px solid ${SOLO_INK}`,
  borderRadius: 10, padding: "6px 12px", fontSize: 14, fontWeight: 800, color: "#FFFFFF",
};
