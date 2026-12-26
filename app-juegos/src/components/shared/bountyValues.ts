// How long the CPU's real-but-uninteractable "correct" sentence stays on screen before it clears
// itself — see cpuCorrectReveal's own comment and CpuCorrectRevealCard below, which both share
// this single constant so the ring's drain animation and the timeout that actually clears the
// state can never drift apart.
export const CPU_CORRECT_REVEAL_MS = 5000;

export const bountyValue = (v: number): string => `💰 ${v} pts`;
