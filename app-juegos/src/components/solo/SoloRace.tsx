import { useEffect, useRef, useState } from "react";
import { pickRivals, shuffled, stripQuotes, words, type SoloAnswer, type SoloGameProps, type SoloLevel, type McqItem, type SentenceItem, type FixItem } from "../../lib/soloGames";
import { playSound } from "../../lib/sounds";
import { Icon, type IconName } from "../shared/Icon";
import { MascotSprite } from "../shared/TeamIcon";
import { bigButton, panel, pill, SOLO_INK } from "./soloStyles";

// Race Track for one student: a right answer rolls the dice, a wrong one means staying put while two
// computer players take their turn. The question type changes along the track, as it does in class.
const COLS = 6, ROWS = 5, FINISH = COLS * ROWS - 1;
const RIVAL_ROLLS: Record<SoloLevel, number> = { easy: 0.42, medium: 0.58, hard: 0.74 };
const CLOCK: Record<SoloLevel, number | null> = { easy: null, medium: 1, hard: 0.6 };

type Question = { kind: "mcq"; item: McqItem } | { kind: "sentence"; item: SentenceItem } | { kind: "fix"; item: FixItem };
const SECONDS: Record<Question["kind"], number> = { mcq: 25, sentence: 25, fix: 60 };
const ZONES: { until: number; kind: Question["kind"]; label: string; color: string }[] = [
  { until: 10, kind: "mcq", label: "Choose the right word", color: "#166534" },
  { until: 20, kind: "sentence", label: "Correct, or a mistake?", color: "#1E40AF" },
  { until: FINISH + 1, kind: "fix", label: "Fix the sentence", color: "#9A3412" },
];
const zoneAt = (pos: number) => ZONES.find(z => pos < z.until) ?? ZONES[2];

type Special = { icon: IconName; move: number; text: string; color: string };
const SPECIALS: Special[] = [
  { icon: "bolt", move: 2, text: "Boost! 2 more spaces.", color: "#FACC15" },
  { icon: "bolt", move: 2, text: "Boost! 2 more spaces.", color: "#FACC15" },
  { icon: "rocket", move: 4, text: "Shortcut! 4 more spaces.", color: "#C4B5FD" },
  { icon: "mud", move: -1, text: "Mud. Back 1 space.", color: "#D6A574" },
  { icon: "explosion", move: -3, text: "Trap! Back 3 spaces.", color: "#FCA5A5" },
];
function buildSpecials(): Map<number, Special> {
  // Never on the first two squares or right before the finish.
  const squares = shuffled(Array.from({ length: FINISH - 5 }, (_, i) => i + 3));
  return new Map(SPECIALS.map((s, i) => [squares[i], s]));
}

const centre = (pos: number) => {
  const row = Math.floor(pos / COLS);
  const along = pos % COLS;
  const col = row % 2 === 0 ? along : COLS - 1 - along;
  return { x: ((col + 0.5) / COLS) * 100, y: ((ROWS - 1 - row + 0.5) / ROWS) * 100 };
};

type Racer = { name: string; mascot: string; pos: number };
type Step = { roll: number; to: number; note: string };
function move(from: number, specials: Map<number, Special>): Step {
  const roll = 1 + Math.floor(Math.random() * 6);
  const landed = Math.min(FINISH, from + roll);
  const special = specials.get(landed);
  return { roll, to: special ? Math.max(0, Math.min(FINISH, landed + special.move)) : landed, note: special?.text ?? "" };
}

export function SoloRace({ questions, level, mascot, onFinish }: SoloGameProps) {
  const [specials] = useState(buildSpecials);
  const [racers, setRacers] = useState<Racer[]>(() => [{ name: "You", mascot }, ...pickRivals(mascot)].map(r => ({ ...r, pos: 0 })));
  const drawnRef = useRef({ mcq: 1, sentence: 0, fix: 0 });
  // Works through each pool in order and starts again when it runs out. The first multiple-choice question
  // is already on screen when the race starts, so that count begins at 1.
  const draw = (pos: number): Question => {
    let kind = zoneAt(pos).kind;
    if (kind === "fix" && questions.fixes.length === 0) kind = "mcq";
    const n = drawnRef.current[kind]++;
    if (kind === "fix") return { kind, item: questions.fixes[n % questions.fixes.length] };
    if (kind === "sentence") return { kind, item: questions.sentences[n % questions.sentences.length] };
    return { kind, item: questions.mcq[n % questions.mcq.length] };
  };
  const [question, setQuestion] = useState<Question>(() => ({ kind: "mcq", item: questions.mcq[0] }));
  const [turn, setTurn] = useState(1);
  const [result, setResult] = useState<{ correct: boolean; timedOut: boolean; step: Step | null; rivals: string[]; over: boolean } | null>(null);
  const [answers, setAnswers] = useState<SoloAnswer[]>([]);

  const pace = CLOCK[level];
  const secondsFor = (kind: Question["kind"]) => (pace === null ? null : Math.round(SECONDS[kind] * pace));
  const seconds = secondsFor(question.kind);
  const [timeLeft, setTimeLeft] = useState<number | null>(seconds);

  const answer = (correct: boolean, timedOut = false) => {
    if (result) return;
    playSound(correct ? "correct" : "wrong");
    setAnswers(a => [...a, { item: question.item, correct }]);
    const step = correct ? move(racers[0].pos, specials) : null;
    const next = racers.map((r, i) => (i === 0 && step ? { ...r, pos: step.to } : r));
    let over = next[0].pos >= FINISH;
    const notes: string[] = [];
    for (let i = 1; i < next.length && !over; i += 1) {
      if (Math.random() < RIVAL_ROLLS[level]) {
        const s = move(next[i].pos, specials);
        next[i] = { ...next[i], pos: s.to };
        notes.push(`${next[i].name} rolls ${s.roll}.${s.note ? ` ${s.note}` : ""}`);
        over = s.to >= FINISH;
      } else notes.push(`${next[i].name} gets it wrong and stays.`);
    }
    setRacers(next);
    setResult({ correct, timedOut, step, rivals: notes, over });
  };

  const answerRef = useRef(answer);
  useEffect(() => { answerRef.current = answer; });
  useEffect(() => {
    if (seconds === null || result) return;
    const endAt = Date.now() + seconds * 1000;
    const t = setInterval(() => {
      const left = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
      setTimeLeft(left);
      if (left === 0) { clearInterval(t); answerRef.current(false, true); }
    }, 250);
    return () => clearInterval(t);
  }, [turn, seconds, result]);

  const next = () => {
    if (!result) return;
    if (result.over) {
      const won = racers[0].pos >= FINISH;
      const ahead = racers.filter(r => r.pos > racers[0].pos).length;
      const winner = racers.find(r => r.pos >= FINISH)?.name ?? "";
      onFinish({
        won, headline: won ? "You won the race!" : `${winner} got there first!`,
        result: won ? `You reached the finish in ${turn} turns.` : `You came ${ahead === 1 ? "2nd" : "3rd"}, ${FINISH - racers[0].pos} spaces from the finish.`,
        best: won ? { value: turn, lowerIsBetter: true, unit: "turns" } : null, answers,
      });
      return;
    }
    const upcoming = draw(racers[0].pos);
    setQuestion(upcoming);
    setTimeLeft(secondsFor(upcoming.kind));
    setTurn(turn + 1);
    setResult(null);
  };

  const right = question.kind === "mcq" ? question.item.choices[question.item.correctIdx]
    : question.kind === "sentence" ? (question.item.isCorrect ? "The sentence is correct." : "The sentence has a mistake.")
      : String(question.item.question.answer);
  const why = question.kind === "sentence" ? question.item.explanation : undefined;
  const zone = ZONES.find(z => z.kind === question.kind) ?? ZONES[0];

  return (
    <div>
      <div style={{ position: "relative", width: "100%", aspectRatio: `${COLS} / ${ROWS * 0.86}`, marginBottom: 12 }} role="img"
        aria-label={racers.map(r => `${r.name}: space ${r.pos} of ${FINISH}`).join(", ")}>
        {Array.from({ length: FINISH + 1 }, (_, pos) => {
          const c = centre(pos), s = specials.get(pos);
          return (
            <div key={pos} style={{ position: "absolute", left: `${c.x}%`, top: `${c.y}%`, width: `${100 / COLS - 1.2}%`, height: `${100 / ROWS - 2.4}%`, transform: "translate(-50%,-50%)", boxSizing: "border-box", borderRadius: 10, border: `2px solid ${SOLO_INK}`, background: pos === FINISH ? "repeating-conic-gradient(#FFFFFF 0 25%,#1A1A2E 0 50%) 0 0/16px 16px" : zoneAt(pos).color, display: "flex", alignItems: "flex-start", justifyContent: "flex-end", padding: 3, color: s?.color ?? "rgba(255,255,255,.55)", fontSize: 10, fontWeight: 800 }}>
              {s ? <Icon name={s.icon} size={17} /> : pos === 0 ? "Start" : pos === FINISH ? "" : pos}
            </div>
          );
        })}
        {racers.map((r, i) => {
          const c = centre(r.pos);
          // Everyone on one square still shows: the student in front, rivals tucked behind.
          const dx = i === 0 ? 0 : i === 1 ? -14 : 14;
          return (
            <div key={r.name} style={{ position: "absolute", left: `${c.x}%`, top: `${c.y}%`, transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${i === 0 ? 5 : -4}px))`, transition: "left .6s ease, top .6s ease", zIndex: i === 0 ? 3 : 2, width: i === 0 ? 38 : 28, height: i === 0 ? 38 : 28, borderRadius: "50%", background: i === 0 ? "#FCD34D" : "#CBD5E1", border: `2px solid ${SOLO_INK}`, boxSizing: "border-box", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <MascotSprite mascot={r.mascot} fallback={null} size={i === 0 ? 30 : 21} />
            </div>
          );
        })}
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 10 }}>
        <span style={{ ...pill, background: zone.color }}>{zone.label}</span>
        {timeLeft !== null && seconds !== null && !result && <span style={{ ...pill, color: timeLeft <= 5 ? "#FCA5A5" : "#FFFFFF" }}><Icon name="clock" size={14} /> {timeLeft}s</span>}
      </div>

      <div style={{ ...panel, color: "#FFFFFF" }}>
        <div style={{ fontSize: "clamp(18px,4.8vw,24px)", lineHeight: 1.35, fontWeight: 800, textAlign: "center", marginBottom: 12 }}>
          {question.kind === "mcq" ? question.item.prompt : question.kind === "sentence" ? question.item.sentence : stripQuotes(String(question.item.question.question))}
        </div>
        {!result ? (
          question.kind === "mcq" ? (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))", gap: 8 }}>
              {question.item.choices.map((c, i) => <button key={`${turn}-${c}`} type="button" onClick={() => answer(i === question.item.correctIdx)} style={bigButton("#F8FAFC")}>{c}</button>)}
            </div>
          ) : question.kind === "sentence" ? (
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" onClick={() => answer(question.item.isCorrect)} style={bigButton("#86EFAC")}><Icon name="check" size={16} /> Correct</button>
              <button type="button" onClick={() => answer(!question.item.isCorrect)} style={bigButton("#FCA5A5")}><Icon name="close" size={16} /> Mistake</button>
            </div>
          ) : <SentenceTiles key={turn} answer={right} onCheck={ok => answer(ok)} />
        ) : (
          <div role="status">
            <div style={{ background: result.correct ? "#14532D" : "#7F1D1D", borderRadius: 12, padding: "10px 14px", marginBottom: 10, lineHeight: 1.45 }}>
              <div style={{ fontWeight: 900, fontSize: 18 }}>
                {result.correct && result.step ? `Right! You roll ${result.step.roll}. ${result.step.note}` : result.timedOut ? "Out of time. You stay here." : "Not this time. You stay here."}
              </div>
              {!result.correct && <div style={{ fontSize: 16, marginTop: 4 }}>Answer: <strong>{right}</strong></div>}
              {why && <div style={{ fontSize: 14, marginTop: 4 }}>{why}</div>}
            </div>
            {result.rivals.length > 0 && <div style={{ fontSize: 14, color: "#CBD5E1", lineHeight: 1.5, marginBottom: 12 }}>{result.rivals.map(n => <div key={n}>{n}</div>)}</div>}
            <button type="button" onClick={next} style={bigButton("#FCD34D")}>{result.over ? "See the result" : "Next question"} <Icon name="next" size={16} /></button>
          </div>
        )}
      </div>
    </div>
  );
}

// The words of the correct sentence, mixed up. Tap to place a word, tap it again to take it back.
function SentenceTiles({ answer, onCheck }: { answer: string; onCheck: (correct: boolean) => void }) {
  const [tiles] = useState(() => shuffled(words(answer)));
  const [placed, setPlaced] = useState<number[]>([]);
  const tile = (i: number, onClick: () => void) => (
    <button key={i} type="button" onClick={onClick}
      style={{ minHeight: 44, padding: "8px 13px", borderRadius: 10, border: `2px solid ${SOLO_INK}`, background: "#F8FAFC", color: "#150F00", fontSize: 17, fontWeight: 800, fontFamily: "inherit", cursor: "pointer" }}>{tiles[i]}</button>
  );
  const full = placed.length === tiles.length;
  return (
    <div>
      <div style={{ fontSize: 14, color: "#CBD5E1", textAlign: "center", marginBottom: 8 }}>This has a mistake. Tap the words to write it correctly.</div>
      <div style={{ minHeight: 60, boxSizing: "border-box", border: "2px dashed #94A3B8", borderRadius: 12, padding: 7, display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
        {placed.map(i => tile(i, () => setPlaced(p => p.filter(x => x !== i))))}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "center", marginBottom: 12 }}>
        {tiles.map((_, i) => (placed.includes(i) ? null : tile(i, () => setPlaced(p => (p.includes(i) ? p : [...p, i])))))}
      </div>
      <button type="button" disabled={!full} onClick={() => onCheck(placed.map(i => tiles[i]).join(" ") === words(answer).join(" "))} style={bigButton("#FCD34D", "#150F00", !full)}>Check</button>
    </div>
  );
}
