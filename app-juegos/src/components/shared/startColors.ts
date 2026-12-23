// Colors for a game's start page (components/shared/GameStart.tsx). Each game passes its own, so the
// layout is shared but every game keeps its own look.
export type StartColors = {
  accent: string; onAccent: string; title: string; text: string; muted: string;
  panel: string; selected: string; border: string;
};

// For games with a dark background. `accent` is a light color; `muted` is the small text.
export const darkStart = (accent: string, muted: string, over: Partial<StartColors> = {}): StartColors => ({
  accent, onAccent: "#150F00", title: accent, text: "#FFFFFF", muted,
  panel: "rgba(255,255,255,0.09)", selected: `${accent}2E`, border: "rgba(255,255,255,0.22)", ...over,
});

// For games with a light background. `accent` is a dark color.
export const lightStart = (accent: string, text: string, over: Partial<StartColors> = {}): StartColors => ({
  accent, onAccent: "#FFFFFF", title: accent, text, muted: text,
  panel: "rgba(255,255,255,0.8)", selected: "#FFFFFF", border: "rgba(0,0,0,0.16)", ...over,
});
