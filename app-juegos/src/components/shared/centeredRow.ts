import type { CSSProperties } from "react";

// A row of cards that wraps on small screens, with any leftover card in the MIDDLE of its row and
// the same width as the cards above it (a CSS grid would leave it stuck on the left).
export const centeredRow = (gap: number): CSSProperties => ({ display: "flex", flexWrap: "wrap", justifyContent: "center", gap });

export const centeredCard = (count: number, min: number, gap: number): CSSProperties => {
  const half = `calc(50% - ${gap / 2}px)`;
  // Below the width where two cards fit, one card takes the whole row.
  const maxWidth = `min(100%, max(${half}, calc((${2 * min + gap}px - 100%) * 999)))`;
  // Four cards go straight from one row to two rows of two, never three and one.
  const basis = count === 4 ? `max(${min}px, min(${half}, calc((${4 * min + 3 * gap}px - 100%) * 999)))` : `${min}px`;
  return { flex: `1 1 ${basis}`, maxWidth, boxSizing: "border-box" };
};
