import { useState, useRef, useEffect } from "react";
import type { QuestionData } from "../types";
import { playSound } from "../lib/sounds";

// Extracted out of WordWhackGame.tsx so the exact same mole-spawn/duck/hit loop can run
// standalone on a phone during a phone-controlled turn (see PhoneWordWhackView.tsx) as well as
// on the teacher's screen — no gameplay-feel difference between the two, since it's the same code
// either way, just running on whichever device is actually driving that turn.

export const TOTAL_HOLES = 6;
export const BASE_HIT_PTS = 20;
export const COMBO_STEP = 5;
export const MAX_COMBO_BONUS = 40;

export type Difficulty = "easy" | "medium" | "hard";
export const DIFFICULTY_OPTIONS: Difficulty[] = ["easy", "medium", "hard"];
// Difficulty only changes how long each mole stays up before ducking — the 90s turn length never
// changes. Each mode still ramps faster as the clock runs down (t>60/t>30/t>10/else).
// All three tiers raised ~15% (2026-11), direct teacher feedback that even medium — the default,
// most players never touch the difficulty picker — felt too fast to read the prompt, find the
// right mole among up to 4, and click before it ducked, especially on a laptop trackpad rather
// than a touchscreen. Kept the same relative ramp shape and gap between tiers, just slower overall.
export const DUCK_MS: Record<Difficulty, [number, number, number, number]> = {
  easy: [6700, 5800, 5100, 4400],
  medium: [5600, 4800, 4100, 3500],
  hard: [5200, 4400, 3600, 3000],
};

export type ParsedMCQ = { prompt: string; choices: string[]; correctIdx: number };
// A question answered wrong, with the answer that was hit.
export type MissedMCQ = ParsedMCQ & { picked: string };

// "choose correct grammar" content already embeds its options in the question text itself,
// e.g. "'___ you ever tried sushi?' (Have/Did/Do)" — parsing that out means the entire existing
// pool becomes mole content for free, no new authoring needed.
export function parseChoices(q: QuestionData): ParsedMCQ | null {
  const text = q.question || "";
  const m = /\(([^)]+)\)\s*$/.exec(text);
  if (!m) return null;
  const raw = m[1];
  if (/\bor\b/i.test(raw)) return null; // skip compound multi-blank "X/Y or A/B" patterns — too messy for moles
  const parts = raw.split("/").map(s => s.trim()).filter(Boolean);
  if (parts.length < 2 || parts.length > 4) return null;
  const ans = (q.answer || "").trim().toLowerCase();
  const correctIdx = parts.findIndex(p => p.toLowerCase() === ans);
  if (correctIdx === -1) return null;
  const prompt = text.slice(0, m.index).trim();
  if (!prompt) return null;
  return { prompt, choices: parts, correctIdx };
}

// The pool is almost always smaller than what 2 rounds × several teams × 90 seconds each draws
// through, so spawnRound's modulo wrap (by design — see there) means the same question genuinely
// gets drawn more than once over a full game. That's fine for gameplay, but the post-game review
// list should show each distinct question once, not once per time it happened to come up —
// filters out duplicates both against what's already accumulated and within the same batch being
// merged in (a single turn can itself wrap the pool on a thin topic).
export function mergeUniqueRounds(prev: ParsedMCQ[], additions: ParsedMCQ[]): ParsedMCQ[] {
  const key = (r: ParsedMCQ) => `${r.prompt}|${r.choices.join(",")}`;
  const seen = new Set(prev.map(key));
  const result = [...prev];
  for (const r of additions) {
    const k = key(r);
    if (!seen.has(k)) {
      seen.add(k);
      result.push(r);
    }
  }
  return result;
}

export type Mole = { holeIdx: number; text: string; isCorrect: boolean; key: number };
export type Fx = { holeIdx: number; kind: "hit" | "miss"; key: number };

type UseMoleGameParams = {
  pool: ParsedMCQ[];
  difficulty: Difficulty;
  // Where in `pool` this turn starts drawing from — the global "never repeats a question this
  // playthrough" cursor is owned by whoever calls this hook (WordWhackGame.tsx on screen-mode
  // turns, or reported back over the wire on phone-mode turns), not by the hook itself.
  startRoundIdx: number;
  // True only while this turn should actually be spawning/ducking moles (screen-mode: phase ===
  // "playing"; phone-mode: the local turn timer is running) — mirrors the original component's
  // own `phase === "playing"` gate on spawnRound.
  active: boolean;
  // Changes once per turn (a simple incrementing counter works) — resets score/combo/playedRounds
  // the instant a new turn begins, independent of `active`, matching the original code's
  // startTeamTurn() resetting state before the countdown even starts (not just when moles start
  // popping up).
  resetKey: unknown;
  // Duck speed ramps as the 90s clock runs down — read fresh on every spawn rather than passed as
  // a plain number, so it doesn't need to be a hook dependency that would tear down/rebuild the
  // spawn loop every single second.
  turnTimeLeftRef: React.MutableRefObject<number>;
  // Told about every mole that gets hit (not the ones that hid in time). Only the solo game needs it,
  // to show the student which questions they missed.
  onAnswer?: (item: ParsedMCQ, correct: boolean) => void;
};

export function useMoleGame({ pool, difficulty, startRoundIdx, active, resetKey, turnTimeLeftRef, onAnswer }: UseMoleGameParams) {
  const [moles, setMoles] = useState<Mole[]>([]);
  const [prompt, setPrompt] = useState("");
  const [combo, setCombo] = useState(0);
  const [bestCombo, setBestCombo] = useState(0);
  const [turnScore, setTurnScore] = useState(0);
  const [fx, setFx] = useState<Fx | null>(null);
  const [playedRounds, setPlayedRounds] = useState<ParsedMCQ[]>([]);
  const [missed, setMissed] = useState<MissedMCQ[]>([]);

  const fxIdRef = useRef(0);
  const currentRef = useRef<ParsedMCQ | null>(null);
  const roundTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const roundIdxRef = useRef(startRoundIdx);
  const comboRef = useRef(0);
  const bestComboRef = useRef(0);
  const turnScoreRef = useRef(0);

  const spawnFx = (holeIdx: number, kind: "hit" | "miss") => {
    const key = fxIdRef.current++;
    setFx({ holeIdx, kind, key });
    setTimeout(() => setFx(prev => (prev?.key === key ? null : prev)), 500);
  };

  const spawnRound = () => {
    if (roundTimerRef.current) clearTimeout(roundTimerRef.current);
    if (!pool.length) return;
    const idx = roundIdxRef.current % pool.length;
    roundIdxRef.current += 1;
    const item = pool[idx];
    currentRef.current = item;
    const holeIndices = Array.from({ length: TOTAL_HOLES }, (_, i) => i).sort(() => Math.random() - 0.5).slice(0, item.choices.length);
    const newMoles: Mole[] = holeIndices.map((holeIdx, i) => ({ holeIdx, text: item.choices[i], isCorrect: i === item.correctIdx, key: fxIdRef.current++ }));
    setMoles(newMoles);
    setPrompt(item.prompt);
    setPlayedRounds(prev => [...prev, item]);

    const t = turnTimeLeftRef.current;
    const [calm, warm, brisk, frantic] = DUCK_MS[difficulty];
    const duckMs = t > 60 ? calm : t > 30 ? warm : t > 10 ? brisk : frantic;
    roundTimerRef.current = setTimeout(() => {
      comboRef.current = 0;
      setCombo(0);
      setMoles([]);
      spawnRound();
    }, duckMs);
  };

  // Resets everything for a fresh turn — fires the instant a new turn begins (matching the
  // original startTeamTurn()'s timing), independent of when moles actually start spawning.
  useEffect(() => {
    roundIdxRef.current = startRoundIdx;
    comboRef.current = 0;
    bestComboRef.current = 0;
    turnScoreRef.current = 0;
    setMoles([]);
    setPrompt("");
    setCombo(0);
    setBestCombo(0);
    setTurnScore(0);
    setPlayedRounds([]);
    setMissed([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);

  useEffect(() => {
    if (!active) { if (roundTimerRef.current) clearTimeout(roundTimerRef.current); return; }
    spawnRound();
    return () => { if (roundTimerRef.current) clearTimeout(roundTimerRef.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, resetKey]);

  const hitMole = (mole: Mole) => {
    if (!active) return;
    // The mallet thwack — fires for the physical whack itself, right or wrong, since scoring here
    // only reaches onUpdateScore once at the end of the whole turn (see WordWhackGame's
    // finalTurnScore), too late to double as the game's own hit/miss feedback.
    playSound("whack");
    // ANY click ends the round, correct or not — previously a wrong click only removed that one
    // mole and let the round keep running, so a student could rapid-click every hole and the
    // correct one was guaranteed to be among them, for free. Treating a miss the same as a hit
    // (round over, board clears, next question after the same short pause) makes a wrong guess
    // cost the round's points instead of costing nothing, which is what actually discourages
    // spam-clicking — the combo reset alone wasn't enough, since the base points per hit still
    // came through at a much higher rate than reading-then-clicking ever could.
    if (roundTimerRef.current) clearTimeout(roundTimerRef.current);
    if (currentRef.current) onAnswer?.(currentRef.current, mole.isCorrect);
    if (mole.isCorrect) {
      const bonus = Math.min(MAX_COMBO_BONUS, comboRef.current * COMBO_STEP);
      turnScoreRef.current += BASE_HIT_PTS + bonus;
      setTurnScore(turnScoreRef.current);
      comboRef.current += 1;
      setCombo(comboRef.current);
      if (comboRef.current > bestComboRef.current) { bestComboRef.current = comboRef.current; setBestCombo(bestComboRef.current); }
      spawnFx(mole.holeIdx, "hit");
    } else {
      comboRef.current = 0;
      setCombo(0);
      spawnFx(mole.holeIdx, "miss");
      const item = currentRef.current;
      if (item) setMissed(prev => [...prev, { prompt: item.prompt, choices: item.choices, correctIdx: item.correctIdx, picked: mole.text }]);
    }
    setMoles([]);
    // A brief pause before the next mole pops up — long enough to see the hit/miss fx land and to
    // stop a reflexive next click from landing mid pop-up on the new mole.
    roundTimerRef.current = setTimeout(() => spawnRound(), 260);
  };

  return { moles, prompt, combo, bestCombo, turnScore, fx, hitMole, playedRounds, missed, roundIdxRef };
}
