import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { QuestionData } from "../../types";
import { checkOpen, checkTyped, plainWords } from "../../lib/answerCheck";
import { soloTask, type SoloTask } from "../../lib/soloTasks";
import { KeepSentence, taskText, worthReading } from "../../lib/studentSentences";
import { checkVocab } from "../../lib/vocabCheck";
import { canListen, useSpeech } from "../../hooks/useSpeech";
import { Icon } from "../shared/Icon";
import { FormNote, TopicTag } from "../shared/TopicTag";
import { bigButton, SOLO_INK } from "./soloStyles";

// Takes the place of the question card and the teacher's Correct / Wrong buttons when a student plays a
// classroom game alone: the student types or says the answer here, and the computer checks it. It makes no
// sound itself: the game plays its own, exactly as when a teacher taps Correct or Wrong.
const LABEL: Record<string, string> = {
  "choose correct grammar": "Choose the right one",
  "correct grammar mistakes": "Correct the mistake",
  "rewrite sentences": "Write the sentence",
  "finish the sentence": "Finish the sentence",
  "fill in the blank": "Write the missing word",
  "use vocabulary in a sentence": "Use this in a sentence",
  "quick question": "Quick question",
  "open prompt": "Add to the prompt",
  "speaking task": "Speaking",
  minefield: "Say one full sentence",
};

export function SelfAnswer({ question, onAnswered, onStop, onDone, quick = false, label }: {
  question: QuestionData;
  // As soon as the student answers, for example to stop the clock.
  onAnswered?: (correct: boolean) => void;
  // While the student compares their answer with the class answer: the clock should wait.
  onStop?: () => void;
  // After the student has seen the right answer.
  onDone: (correct: boolean) => void;
  // Games against the clock: a right answer goes straight on, only a mistake stops to show the answer.
  quick?: boolean;
  label?: string;
}) {
  const task = useMemo(() => soloTask(question), [question]);
  const [result, setResult] = useState<boolean | null>(null);
  const [said, setSaid] = useState("");
  const [comparing, setComparing] = useState(false);
  if (!task) return null;

  const mark = (correct: boolean, text = "") => {
    if (result !== null) return;
    setSaid(text);
    onAnswered?.(correct);
    if (quick && correct) { onDone(true); return; }
    setResult(correct);
  };
  const open = task.kind === "open" && !task.compare;
  // A computer can only be sure when the answer is the same. If not, the student decides, looking at the class answer.
  const compare = task.kind === "open" ? task.compare : undefined;
  const submit = (ok: boolean, text: string) => {
    if (!ok || !compare || sameAsClass(text, compare)) { mark(ok, text); return; }
    setSaid(text);
    setComparing(true);
    onStop?.();
  };
  const answer = compare !== undefined ? compare : task.kind === "choose" ? task.choices[task.correctIdx] : task.kind === "type" ? task.accepted[0] : task.kind === "open" ? task.sample : undefined;

  return (
    <div style={{ background: "#FFFFFF", color: SOLO_INK, border: `4px solid ${SOLO_INK}`, borderRadius: 20, boxShadow: `4px 4px 0 ${SOLO_INK}`, padding: "12px 12px 16px", textAlign: "center", maxWidth: 640, margin: "0 auto", boxSizing: "border-box" }}>
      <div style={{ display: "inline-block", border: `2px solid ${SOLO_INK}`, borderRadius: 8, padding: "2px 10px", color: "#0369A1", fontWeight: 900, fontSize: 13, marginBottom: 8 }}>{label ?? LABEL[question.type ?? ""] ?? "Question"}</div>
      {task.kind === "type" && task.label && <div style={{ fontWeight: 900, fontSize: 15, color: "#7C2D12", marginBottom: 4 }}>{task.label}</div>}
      {question.type === "open prompt" && question.crewmateTopic && <div style={{ fontWeight: 900, fontSize: 17, marginBottom: 4 }}>{question.crewmateTopic}</div>}
      <TopicTag question={question} color="#B45309" />
      <div style={{ fontSize: "clamp(17px,2.6vw,22px)", lineHeight: 1.35, fontWeight: 800, marginBottom: 10, overflowWrap: "break-word" }}>{task.prompt}</div>
      {result === null && <FormNote question={question} color="#4B5563" />}
      {question.type === "finish the sentence" && question.hint && result === null && <div style={{ fontSize: 14, fontStyle: "italic", color: "#4B5563", margin: "-4px 0 10px" }}>{question.hint}</div>}
      {result !== null ? (
        <div role="status">
          <div style={{ border: `3px solid ${result ? "#22C55E" : "#EF4444"}`, borderRadius: 14, padding: "10px 12px", marginBottom: 12 }}>
            <div style={{ fontWeight: 900, fontSize: 18, color: result ? "#15803D" : "#B91C1C" }}><Icon name={result ? "check" : "close"} size={16} /> {open ? (result ? "Good, you said it!" : "Skipped") : result ? "Right!" : "Not quite"}</div>
            {said && (open || !result) && <div style={{ fontSize: 16, fontWeight: 700, marginTop: 4, overflowWrap: "break-word" }}>{open ? "You said: " : "You wrote: "}{said}</div>}
            {answer && <div style={{ fontWeight: 900, fontSize: 18, marginTop: 4, color: "#15803D", overflowWrap: "break-word" }}>{open ? (question.type === "quick question" ? "For example: " : "One way to say it: ") : ""}{answer}</div>}
            {question.hint && !open && <div style={{ fontSize: 14, color: "#374151", marginTop: 6, lineHeight: 1.4 }}>{question.hint}</div>}
          </div>
          <button type="button" autoFocus onClick={() => onDone(result)} style={bigButton("#FCD34D")}>Go on <Icon name="next" size={14} /></button>
        </div>
      ) : comparing ? (
        <div role="status">
          <div style={{ fontSize: 16, fontWeight: 700, overflowWrap: "break-word" }}>You wrote: {said}</div>
          <div style={{ border: "3px solid #22C55E", borderRadius: 14, padding: "8px 12px", margin: "8px 0 10px", fontWeight: 900, fontSize: 18, color: "#15803D", overflowWrap: "break-word" }}>{answer}</div>
          <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 8 }}>Does your answer mean the same?</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <button type="button" onClick={() => { onAnswered?.(true); onDone(true); }} style={bigButton("#86EFAC")}>Yes</button>
            <button type="button" onClick={() => { onAnswered?.(false); onDone(false); }} style={bigButton("#FCA5A5")}>No</button>
          </div>
        </div>
      ) : task.kind === "choose" ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))", gap: 8 }}>
          {task.choices.map((c, i) => <button key={c} type="button" onClick={() => mark(i === task.correctIdx)} style={{ ...bigButton("#E0F2FE"), minHeight: 48, padding: "8px 10px" }}>{c}</button>)}
        </div>
      ) : task.kind === "type" ? <TypeAnswer task={task} onMark={mark} /> : <SpeakAnswer task={task} question={question} onMark={submit} />}
    </div>
  );
}

const noArticle = (s: string) => s.trim().replace(/^(a|an|the)\s+/i, "");
const sameAsClass = (text: string, answer: string) =>
  checkTyped(noArticle(text), [answer, ...answer.split("/")].map(a => noArticle(a.replace(/\([^)]*\)/g, " "))).filter(a => /[a-z0-9]/i.test(a))) === "right";

// 16px or more: iPhones zoom the whole page in on a smaller box.
const box: React.CSSProperties = { width: "100%", boxSizing: "border-box", border: `3px solid ${SOLO_INK}`, borderRadius: 12, padding: "10px 12px", fontSize: 18, fontWeight: 700, fontFamily: "inherit", color: SOLO_INK, background: "#F8FAFC", textAlign: "center", marginBottom: 10 };
// The phone must not correct the English for the student.
const noHelp = { autoCorrect: "off", autoCapitalize: "off", autoComplete: "off", spellCheck: false, enterKeyHint: "done" as const };
const note: React.CSSProperties = { fontSize: 15, fontWeight: 800, color: "#B45309", marginBottom: 8 };
const plainButton: React.CSSProperties = { background: "none", border: "none", color: "#0369A1", fontSize: 15, fontWeight: 800, fontFamily: "inherit", textDecoration: "underline", cursor: "pointer", padding: "10px 8px" };

// The box grows with the sentence, so none of it is ever hidden.
function grow(el: HTMLElement | null) {
  if (!el || el.tagName !== "TEXTAREA") return;
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
}

// `judge`: for a sentence with no single right answer. It says right or wrong, or what the student should change first.
export function TypeAnswer({ task, judge, onMark }: { task: Extract<SoloTask, { kind: "type" }>; judge?: (text: string) => boolean | string; onMark: (correct: boolean, text: string) => void }) {
  const [text, setText] = useState(task.start ?? "");
  const [message, setMessage] = useState("");
  const triedRef = useRef(false);
  const field = useRef<HTMLTextAreaElement & HTMLInputElement>(null);
  useLayoutEffect(() => grow(field.current));
  useEffect(() => {
    const el = field.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  const check = () => {
    if (!text.trim()) return;
    if (task.start !== undefined && text.trim() === task.start.trim()) { setMessage("Change the sentence first. It has a mistake."); return; }
    if (judge) {
      const v = judge(text.trim());
      if (typeof v === "string") setMessage(v); else onMark(v, text.trim());
      return;
    }
    const verdict = checkTyped(text, task.accepted, task.start);
    // One small slip gets a second try: it may only be a typing mistake.
    if (verdict === "near" && !triedRef.current) { triedRef.current = true; setMessage("Nearly! Look again, then check one more time."); return; }
    onMark(verdict === "right", text.trim());
  };
  const shared = {
    ref: field, value: text, "aria-label": "Your answer", ...noHelp, style: box,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => { setText(e.target.value); setMessage(""); },
  };
  return (
    <form onSubmit={e => { e.preventDefault(); check(); }}>
      {task.cue && <div style={{ fontSize: 16, fontWeight: 800, color: "#4B5563", marginBottom: 8, whiteSpace: "pre-wrap" }}>{task.cue}</div>}
      {task.long ? <textarea rows={2} {...shared} style={{ ...box, resize: "none", lineHeight: 1.35, display: "block" }} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); check(); } }} /> : <input type="text" {...shared} />}
      {message && <div role="status" style={note}>{message}</div>}
      <button type="submit" disabled={!text.trim()} style={bigButton("#FCD34D", "#150F00", !text.trim())}>Check</button>
    </form>
  );
}

// Remembered while the student plays, so someone on a bus doesn't choose typing every time.
let prefersTyping = false;

// `question` goes with the sentence to the student's teacher, if they send it (see SendToTeacher).
// `anything`: the game itself decides what is wrong with the sentence, so only a single word is stopped here.
export function SpeakAnswer({ task, question, onMark, anything = false }: { task: Extract<SoloTask, { kind: "open" }>; question: QuestionData; anything?: boolean; onMark: (correct: boolean, text: string) => void }) {
  const keep = useContext(KeepSentence);
  const [typing, setTyping] = useState(() => !!task.typing || prefersTyping || !canListen());
  const [text, setText] = useState("");
  const [message, setMessage] = useState("");
  // "Say more" adds to what was said before.
  const before = useRef("");
  const field = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => grow(field.current));
  const { listening, problem, start, stop, halt } = useSpeech(heard => setText(`${before.current} ${heard}`.trim()));
  const blocked = problem === "blocked";
  const showTyping = typing || blocked;
  const choose = (t: boolean) => { if (!task.typing) prefersTyping = t; setTyping(t); setMessage(""); };
  const check = () => {
    halt();
    const missing = anything ? (plainWords(text).length < 2 ? "Write a full sentence." : null) : (task.vocab && checkVocab(text, task.vocab)) ?? checkOpen(text, task);
    if (missing) { setMessage(missing); return; }
    if (!task.compare && question.sourceTopic && worthReading(text)) keep?.({ topic: question.sourceTopic, prompt: taskText(question), sentence: text.trim(), spoken: !showTyping });
    onMark(true, text.trim());
  };
  const speak = (more: boolean) => { before.current = more ? text : ""; if (!more) setText(""); setMessage(""); start(); };
  return (
    <form onSubmit={e => { e.preventDefault(); check(); }}>
      {blocked && <div role="status" style={note}>The microphone isn't working here, so type your answer.</div>}
      {!showTyping && (text === "" || listening) && (
        <button type="button" onClick={listening ? stop : () => speak(false)} style={{ ...bigButton(listening ? "#FCA5A5" : "#86EFAC"), minHeight: 64, fontSize: 19 }}>
          <Icon name="mic" size={22} /> {listening ? "Listening… take your time" : "Tap and speak"}
        </button>
      )}
      {(showTyping || text !== "") && (
        <textarea ref={field} rows={task.typing ? 1 : 2} autoFocus={task.typing} aria-label="Your answer" value={text} readOnly={listening} {...noHelp} placeholder={task.starter ? "Finish the sentence" : task.typing ? "Your answer" : "Your sentence"}
          onChange={e => { setText(e.target.value); setMessage(""); }} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); check(); } }}
          style={{ ...box, resize: "none", lineHeight: 1.35, display: "block", marginTop: listening ? 12 : 0 }} />
      )}
      {(message || (problem === "silent" && !text)) && <div role="status" style={{ ...note, marginTop: 8 }}>{message || "We didn't hear anything. Try again."}</div>}
      {text !== "" && <button type="submit" style={bigButton("#FCD34D")}>Check</button>}
      <div style={{ display: "flex", justifyContent: "center", flexWrap: "wrap", gap: 4, marginTop: 6 }}>
        {!showTyping && text !== "" && !listening && <><button type="button" onClick={() => speak(true)} style={plainButton}>Say more</button><button type="button" onClick={() => speak(false)} style={plainButton}>Start again</button></>}
        {!listening && !blocked && canListen() && <button type="button" onClick={() => choose(!typing)} style={plainButton}>{typing ? "Speak instead" : "Type instead"}</button>}
        {!listening && <button type="button" onClick={() => onMark(false, "")} style={plainButton}>Skip</button>}
      </div>
      {!showTyping && !listening && text === "" && <div style={{ fontSize: 13, color: "#4B5563", lineHeight: 1.35 }}>Your browser turns your voice into text. ClassCade doesn't keep the sound.</div>}
    </form>
  );
}
