import { useMemo, useState } from "react";
import type { QuestionData } from "../../types";
import { shuffled, words } from "../../lib/soloGames";
import { lettersOf, soloTask, type SoloTask } from "../../lib/soloTasks";
import { playSound } from "../../lib/sounds";
import { Icon } from "../shared/Icon";
import { bigButton, SOLO_INK } from "./soloStyles";

// Takes the place of the question card and the teacher's Correct / Wrong buttons when a student plays a
// classroom game alone: the student answers here and the computer marks it.
const LABEL: Record<string, string> = {
  "choose correct grammar": "Choose the right one",
  "correct grammar mistakes": "Correct the mistake",
  "rewrite sentences": "Make the sentence",
  "use vocabulary in a sentence": "Make the sentence",
  "finish the sentence": "Finish the sentence",
  "fill in the blank": "Fill in the blank",
  "quick question": "Quick question",
};

export function SelfAnswer({ question, onAnswered, onDone, quick = false, label }: {
  question: QuestionData;
  // As soon as the student answers, for example to stop the clock.
  onAnswered?: (correct: boolean) => void;
  // After the student has seen the right answer.
  onDone: (correct: boolean) => void;
  // Games against the clock: a right answer goes straight on, only a mistake stops to show the answer.
  quick?: boolean;
  label?: string;
}) {
  const task = useMemo(() => soloTask(question), [question]);
  const [result, setResult] = useState<boolean | null>(null);
  if (!task) return null;

  const mark = (correct: boolean) => {
    if (result !== null) return;
    onAnswered?.(correct);
    if (quick && correct) { onDone(true); return; }
    playSound(correct ? "correct" : "wrong");
    setResult(correct);
  };
  const right = task.kind === "choose" ? task.choices[task.correctIdx] : task.kind === "spell" ? String(question.answer) : task.answer;

  return (
    <div style={{ background: "#FFFFFF", color: SOLO_INK, border: `4px solid ${SOLO_INK}`, borderRadius: 20, boxShadow: `4px 4px 0 ${SOLO_INK}`, padding: "12px 12px 16px", textAlign: "center", maxWidth: 640, margin: "0 auto", boxSizing: "border-box" }}>
      <div style={{ display: "inline-block", border: `2px solid ${SOLO_INK}`, borderRadius: 8, padding: "2px 10px", color: "#0369A1", fontWeight: 900, fontSize: 13, marginBottom: 10 }}>{label ?? LABEL[question.type ?? ""] ?? "Question"}</div>
      <div style={{ fontSize: "clamp(17px,2.6vw,22px)", lineHeight: 1.35, fontWeight: 800, marginBottom: 12, overflowWrap: "break-word" }}>{task.prompt}</div>
      {result === null ? <Answer task={task} onMark={mark} /> : (
        <div role="status">
          <div style={{ border: `3px solid ${result ? "#22C55E" : "#EF4444"}`, borderRadius: 14, padding: "10px 12px", marginBottom: 12 }}>
            <div style={{ fontWeight: 900, fontSize: 18, color: result ? "#15803D" : "#B91C1C" }}><Icon name={result ? "check" : "close"} size={16} /> {result ? "Right!" : "Not quite"}</div>
            <div style={{ fontWeight: 900, fontSize: 18, marginTop: 4, color: "#15803D", overflowWrap: "break-word" }}>{right}</div>
            {question.hint && <div style={{ fontSize: 14, color: "#374151", marginTop: 6, lineHeight: 1.4 }}>{question.hint}</div>}
          </div>
          <button type="button" autoFocus onClick={() => onDone(result)} style={bigButton("#FCD34D")}>Go on <Icon name="next" size={14} /></button>
        </div>
      )}
    </div>
  );
}

function Answer({ task, onMark }: { task: SoloTask; onMark: (correct: boolean) => void }) {
  if (task.kind === "choose") return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))", gap: 8 }}>
      {task.choices.map((c, i) => <button key={c} type="button" onClick={() => onMark(i === task.correctIdx)} style={{ ...bigButton("#E0F2FE"), minHeight: 48, padding: "8px 10px" }}>{c}</button>)}
    </div>
  );
  return task.kind === "build" ? <Build task={task} onMark={onMark} /> : <Spell task={task} onMark={onMark} />;
}

const tileStyle: React.CSSProperties = { minHeight: 44, padding: "6px 11px", borderRadius: 10, border: `2px solid ${SOLO_INK}`, background: "#E0F2FE", color: "#150F00", fontSize: 16, fontWeight: 800, fontFamily: "inherit", cursor: "pointer" };

function Build({ task, onMark }: { task: Extract<SoloTask, { kind: "build" }>; onMark: (correct: boolean) => void }) {
  const [tiles] = useState(() => shuffled([...words(task.answer), ...task.extra]));
  const [placed, setPlaced] = useState<number[]>([]);
  const need = words(task.answer).length;
  const ready = placed.length > 0 && (task.extra.length > 0 || placed.length === need);
  return (
    <div>
      <div style={{ fontSize: 14, color: "#4B5563", marginBottom: 8 }}>Tap the words in the right order.{task.extra.length > 0 ? " You don't need them all." : ""}</div>
      <div style={{ minHeight: 62, boxSizing: "border-box", border: "2px dashed #64748B", borderRadius: 12, padding: 7, display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
        {placed.map(i => <button key={i} type="button" onClick={() => setPlaced(p => p.filter(x => x !== i))} style={tileStyle}>{tiles[i]}</button>)}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "center", marginBottom: 12 }}>
        {tiles.map((t, i) => placed.includes(i) ? null : <button key={i} type="button" onClick={() => setPlaced(p => p.includes(i) ? p : [...p, i])} style={tileStyle}>{t}</button>)}
      </div>
      <button type="button" disabled={!ready} onClick={() => onMark(placed.map(i => tiles[i]).join(" ") === words(task.answer).join(" "))} style={bigButton("#FCD34D", "#150F00", !ready)}>Check</button>
    </div>
  );
}

function Spell({ task, onMark }: { task: Extract<SoloTask, { kind: "spell" }>; onMark: (correct: boolean) => void }) {
  const [placed, setPlaced] = useState<number[]>([]);
  const need = lettersOf(task.answer).length;
  const full = placed.length === need;
  const slots = [...task.answer];
  return (
    <div>
      <div style={{ fontSize: 14, color: "#4B5563", marginBottom: 8 }}>Tap the letters to spell it. You don't need them all.</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 4, justifyContent: "center", marginBottom: 12 }}>
        {slots.map((ch, i) => {
          if (!/[a-z]/i.test(ch)) return <span key={i} style={{ minWidth: ch === " " ? 14 : 8, fontSize: 24, fontWeight: 900 }}>{ch === " " ? "" : ch}</span>;
          const at = lettersOf(task.answer.slice(0, i)).length;
          const tile = placed[at];
          return (
            <button key={i} type="button" aria-label={tile === undefined ? "Empty letter" : `Take back ${task.tiles[tile]}`} disabled={tile === undefined} onClick={() => setPlaced(p => p.slice(0, at))}
              style={{ width: 27, height: 40, padding: 0, border: "none", borderBottom: `3px solid ${SOLO_INK}`, background: "transparent", color: SOLO_INK, fontSize: 22, fontWeight: 900, fontFamily: "inherit", cursor: "pointer" }}>{tile === undefined ? "" : task.tiles[tile]}</button>
          );
        })}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "center", marginBottom: 12 }}>
        {task.tiles.map((t, i) => (
          <button key={i} type="button" disabled={placed.includes(i) || full} onClick={() => setPlaced(p => p.includes(i) || p.length >= need ? p : [...p, i])}
            style={{ ...tileStyle, width: 44, padding: 0, fontSize: 20, opacity: placed.includes(i) ? 0.25 : 1 }}>{t}</button>
        ))}
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <button type="button" disabled={placed.length === 0} onClick={() => setPlaced(p => p.slice(0, -1))} style={{ ...bigButton("#E0F2FE", "#150F00", placed.length === 0), width: "auto" }}>Undo</button>
        <button type="button" disabled={!full} onClick={() => onMark(task.accepted.includes(placed.map(i => task.tiles[i]).join("")))} style={bigButton("#FCD34D", "#150F00", !full)}>Check</button>
      </div>
    </div>
  );
}
