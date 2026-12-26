import { useEffect, useRef, useState } from "react";
import { TEAM_COLORS } from "../../data/constants";
import { checkTyped, lettersApart, plainWords } from "../../lib/answerCheck";
import { setMusicContext, setMusicGame } from "../../lib/music";
import { guessPoints, isYes, makeBank, QUESTIONS_PER_PERSON, shortAnswer, usefulQuestions, type RelayQuestion, type RelayWord } from "../../lib/relay";
import { pickRivals, shuffled, type SoloAnswer, type SoloGameProps, type SoloLevel } from "../../lib/soloGames";
import { playSound } from "../../lib/sounds";
import type { Team } from "../../types";
import { denseRank } from "../../utils/ranking";
import { Icon } from "../shared/Icon";
import { RankBadge } from "../shared/RankBadge";
import { TeamIcon } from "../shared/TeamIcon";
import { bigButton, SOLO_INK } from "./soloStyles";
import { SoloWordList } from "./SoloWordList";

// Word Relay for one student: the classroom's "all at once" way to play, where every team has its own secret word at the
// same time. In class the team answers the questions. Here the answers are prepared (data/relayQuestions.ts), so the
// student chooses a question. 5 questions a word and the classroom's points: 300, 230, 160, 80 or 10.
const WORDS = 6;
// How often a computer player finds its word on question 1, 2, 3, 4 and 5. The rest of the time it doesn't find it.
// Not measured with real students yet.
const RIVALS: Record<SoloLevel, number[]> = {
  easy: [0, 0.03, 0.12, 0.25, 0.25],
  medium: [0.01, 0.07, 0.27, 0.32, 0.15],
  hard: [0.02, 0.15, 0.42, 0.27, 0.08],
};
// The question a computer player finds its word on, or 0.
function rivalPlan(level: SoloLevel): number {
  let r = Math.random();
  for (const [i, p] of RIVALS[level].entries()) { r -= p; if (r < 0) return i + 1; }
  return 0;
}

type Turn = { word: RelayWord; bank: RelayWord[]; questions: RelayQuestion[]; rivals: number[] };
type Done = { word: RelayWord; on: number[] }; // the question you and the computer players found it on, or 0
const pointsFor = (on: number) => (on === 0 ? 0 : guessPoints(on, QUESTIONS_PER_PERSON));
const PAGE = 5; // questions on screen at a time

const ACCENT = "#5EEAD4", SOFT = "#CCFBF1", DEEP = "#022C22";
const card: React.CSSProperties = { background: DEEP, border: `4px solid ${SOLO_INK}`, borderRadius: 20, boxShadow: `5px 5px 0 ${SOLO_INK}`, padding: "14px 12px", marginBottom: 12 };
const label: React.CSSProperties = { fontSize: 15, fontWeight: 900, color: ACCENT, margin: "0 0 8px" };

export function SoloRelay({ questions, level, mascot, onFinish }: SoloGameProps) {
  const [teams] = useState<Team[]>(() => [{ name: "You", mascot }, ...pickRivals(mascot)].map((p, i) => ({ id: i, ...p, color: TEAM_COLORS[[3, 1, 0][i]], score: 0 })));
  const pool = questions.pool as RelayWord[];
  const deck = useRef<RelayWord[]>([]);
  const [phase, setPhase] = useState<"intro" | "play" | "reveal" | "final">("intro");
  const [turn, setTurn] = useState<Turn | null>(null);
  const [asked, setAsked] = useState<RelayQuestion[]>([]);
  const [page, setPage] = useState(0);
  const [crossed, setCrossed] = useState<string[]>([]);
  const [typed, setTyped] = useState("");
  const [note, setNote] = useState("");
  const [guessed, setGuessed] = useState(false); // one guess after each question
  const [done, setDone] = useState<Done[]>([]);
  const [answers, setAnswers] = useState<SoloAnswer[]>([]);
  const answerRef = useRef<HTMLDivElement>(null);

  useEffect(() => { setMusicGame("relay"); return () => setMusicContext("gameplay"); }, []);
  useEffect(() => { setMusicContext(phase === "play" || phase === "reveal" ? "tension" : "gameplay"); }, [phase]);

  const nextWord = () => {
    if (deck.current.length === 0) deck.current = shuffled(pool);
    const word = deck.current.pop()!;
    const bank = makeBank(word, pool);
    setTurn({ word, bank, questions: usefulQuestions(word, bank), rivals: [rivalPlan(level), rivalPlan(level)] });
    setAsked([]); setPage(0); setCrossed([]); setTyped(""); setNote(""); setGuessed(false);
    setPhase("play");
    playSound("relay");
    window.scrollTo(0, 0);
  };

  const ask = (q: RelayQuestion) => {
    if (!turn || asked.length >= QUESTIONS_PER_PERSON) return;
    setAsked([...asked, q]); setGuessed(false); setTyped(""); setNote("");
    // A chosen question leaves the list, so the last page can get empty.
    if (page * PAGE >= turn.questions.length - asked.length - 1) setPage(0);
    requestAnimationFrame(() => answerRef.current?.scrollIntoView({ block: "nearest" }));
  };

  const endWord = (found: boolean) => {
    if (!turn) return;
    const { word } = turn;
    setDone([...done, { word, on: [found ? asked.length : 0, ...turn.rivals] }]);
    const question = { type: "hot seat", word: word.word, question: word.question, hint: word.hint, answer: word.word, sourceTopic: word.sourceTopic };
    setAnswers([...answers, { item: { kind: "reveal", sourceTopic: word.sourceTopic ?? "", question }, correct: found }]);
    playSound(found ? "correct" : "wrong");
    setPhase("reveal");
    window.scrollTo(0, 0);
  };

  const guess = (e: React.FormEvent) => {
    e.preventDefault();
    if (!turn || !typed.trim() || guessed) return;
    if (checkTyped(typed, [turn.word.word]) === "right") { endWord(true); return; }
    const got = plainWords(typed).join(" ");
    const other = turn.bank.find(w => plainWords(w.word).join(" ") === got);
    if (!other) {
      // Not one of the ten words: a typing mistake costs nothing.
      const near = turn.bank.some(w => lettersApart(plainWords(w.word).join(" "), got) <= 2);
      setNote(near ? "Almost! Check the spelling." : "Type one of the ten words.");
      return;
    }
    if (asked.length >= QUESTIONS_PER_PERSON) { endWord(false); return; }
    playSound("wrong");
    setGuessed(true); setTyped("");
    setCrossed(c => [...new Set([...c, other.word])]);
    setNote(`No, it isn't "${other.word}". Ask another question.`);
  };

  const totals = teams.map((_, i) => ({ points: done.reduce((n, d) => n + pointsFor(d.on[i]), 0), words: done.filter(d => d.on[i] > 0).length }));
  const finish = () => {
    const best = Math.max(totals[1].points, totals[2].points), won = totals[0].points > best;
    onFinish({
      won,
      headline: won ? "You won the relay!" : totals[0].points === best ? "A tie!" : `${teams[totals[1].points >= totals[2].points ? 1 : 2].name} won this one!`,
      result: `You: ${totals[0].points} pts. ${teams.slice(1).map((t, i) => `${t.name}: ${totals[i + 1].points}`).join(". ")}.`,
      best: { value: totals[0].points, unit: "points" }, answers,
    });
  };

  const left = turn ? turn.questions.filter(q => !asked.includes(q)) : [];
  const last = asked[asked.length - 1];
  const noMore = asked.length >= QUESTIONS_PER_PERSON || left.length === 0;
  const round = done[done.length - 1];

  return (
    <div style={{ borderRadius: 20, padding: "12px 10px 18px", color: "#FFFFFF", background: "radial-gradient(ellipse at 50% -10%,#0F766E 0%,#134E4A 55%,#042F2E 100%)" }}>
      <div style={{ maxWidth: 640, margin: "0 auto" }}>
        {phase === "intro" && (
          <div style={{ textAlign: "center" }}>
            <div style={{ ...card, padding: "22px 16px", marginBottom: 18 }}>
              <div style={{ fontWeight: 900, fontSize: 28, color: ACCENT, marginBottom: 12 }}>Word Relay</div>
              <div style={{ display: "flex", justifyContent: "center", flexWrap: "wrap", gap: "6px 16px", fontWeight: 900, fontSize: 18, marginBottom: 14 }}>
                {teams.map(t => <span key={t.id}><TeamIcon team={t} /> {t.name}</span>)}
              </div>
              <div style={{ fontSize: 16, lineHeight: 1.5, color: SOFT }}>Everyone has a secret word. Ask yes or no questions to find yours. {WORDS} words, {QUESTIONS_PER_PERSON} questions for each.</div>
            </div>
            <button type="button" onClick={nextWord} style={bigButton("#14B8A6")}>Get my first word</button>
            <SoloWordList words={pool} accent={ACCENT} />
          </div>
        )}

        {phase === "play" && turn && (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 6, marginBottom: 10 }}>
              {teams.map((t, i) => {
                const found = i > 0 && turn.rivals[i - 1] > 0 && turn.rivals[i - 1] <= asked.length;
                return (
                  <div key={t.id} style={{ background: t.color.dark, border: `2px solid ${found ? "#22C55E" : SOLO_INK}`, borderRadius: 12, padding: "6px 4px", textAlign: "center" }}>
                    <div style={{ fontWeight: 900, fontSize: 14, whiteSpace: "nowrap" }}><TeamIcon team={t} /> {t.name}: {totals[i].points}</div>
                    <div role={i ? "status" : undefined} style={{ fontWeight: 800, fontSize: 13, color: found ? "#BBF7D0" : SOFT }}>{found ? `Got it! +${pointsFor(turn.rivals[i - 1])}` : i === 0 ? `Word ${done.length + 1} of ${WORDS}` : "asking..."}</div>
                  </div>
                );
              })}
            </div>

            <div ref={answerRef} style={{ ...card, scrollMarginTop: 8 }}>
              {!last && <p style={{ margin: 0, textAlign: "center", fontSize: 16, fontWeight: 800, lineHeight: 1.45 }}>One of these ten words is your secret word. Choose a question below.</p>}
              {last && (
                <>
                  {asked.slice(0, -1).map(q => <Asked key={q.text} q={q} word={turn.word.word} />)}
                  <div role="status" style={{ background: isYes(last, turn.word.word) ? "#166534" : "#991B1B", border: `3px solid ${SOLO_INK}`, borderRadius: 14, padding: "10px 12px", margin: "4px 0 10px", textAlign: "center" }}>
                    <div style={{ fontSize: 15, fontWeight: 700 }}>{last.text}</div>
                    <div style={{ fontSize: 21, fontWeight: 900 }}>{shortAnswer(last.text, isYes(last, turn.word.word))}</div>
                  </div>
                  {!guessed && (
                    <form onSubmit={guess} style={{ display: "flex", gap: 8 }}>
                      <input value={typed} onChange={e => { setTyped(e.target.value); setNote(""); }} aria-label="Type the secret word" placeholder="Is it...?" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} enterKeyHint="go" maxLength={60}
                        style={{ flex: 1, minWidth: 0, minHeight: 50, boxSizing: "border-box", border: `3px solid ${SOLO_INK}`, borderRadius: 14, padding: "8px 12px", fontSize: 18, fontWeight: 800, fontFamily: "inherit", background: "#F0FDFA", color: SOLO_INK }} />
                      <button type="submit" disabled={!typed.trim()} style={{ ...bigButton("#22C55E", "#150F00", !typed.trim()), width: "auto", minHeight: 50, padding: "8px 12px", whiteSpace: "nowrap", fontSize: 16 }}>Guess +{pointsFor(asked.length)}</button>
                    </form>
                  )}
                  {note && <div role="status" style={{ textAlign: "center", fontWeight: 800, fontSize: 15, color: "#FDE68A", marginTop: 8 }}>{note}</div>}
                  {noMore && !guessed && <div style={{ textAlign: "center", fontWeight: 800, fontSize: 15, color: SOFT, marginTop: 8 }}>No more questions. This is your last guess!</div>}
                  {noMore && <button type="button" onClick={() => endWord(false)} style={{ ...bigButton("rgba(0,0,0,0.3)", ACCENT), minHeight: 46, padding: "6px 10px", fontSize: 15, marginTop: 10 }}>{guessed ? "See the word" : "I don't know"}</button>}
                </>
              )}
            </div>

            <h3 style={label}>Possible words <span style={{ color: SOFT, fontWeight: 700 }}>(tap to cross out)</span></h3>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 7, marginBottom: 14 }}>
              {turn.bank.map(({ word }) => {
                const out = crossed.includes(word);
                return (
                  <button key={word} type="button" aria-pressed={out} onClick={() => setCrossed(c => (out ? c.filter(w => w !== word) : [...c, word]))}
                    style={{ minHeight: 42, background: out ? "transparent" : "rgba(20,184,166,0.3)", color: out ? "#8FB8B2" : "#F0FDFA", border: `2px solid ${out ? "#3F6F69" : "#2DD4BF"}`, borderRadius: 10, padding: "6px 12px", fontSize: 16, fontWeight: 800, fontFamily: "inherit", textDecoration: out ? "line-through" : "none", cursor: "pointer", overflowWrap: "anywhere" }}>{word}</button>
                );
              })}
            </div>

            {!noMore && (
              <>
                <h3 style={label}>Question {asked.length + 1} of {QUESTIONS_PER_PERSON}</h3>
                <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                  {left.slice(page * PAGE, page * PAGE + PAGE).map(q => (
                    <button key={q.text} type="button" onClick={() => ask(q)} style={{ minHeight: 46, textAlign: "left", background: "#F0FDFA", color: SOLO_INK, border: `3px solid ${SOLO_INK}`, borderRadius: 12, boxShadow: `3px 3px 0 ${SOLO_INK}`, padding: "8px 12px", fontSize: 16, fontWeight: 800, fontFamily: "inherit", lineHeight: 1.3, cursor: "pointer" }}>{q.text}</button>
                  ))}
                  {left.length > PAGE && <button type="button" onClick={() => setPage((page + 1) * PAGE >= left.length ? 0 : page + 1)} style={{ ...bigButton("rgba(0,0,0,0.3)", ACCENT), minHeight: 46, padding: "6px 10px", fontSize: 15 }}><Icon name="shuffle" size={15} /> Other questions</button>}
                </div>
              </>
            )}
          </>
        )}

        {phase === "reveal" && turn && round && (
          <div style={{ textAlign: "center" }}>
            <div style={{ ...card, borderColor: round.on[0] ? "#22C55E" : "#F59E0B", padding: "18px 14px" }}>
              <Icon name={round.on[0] ? "check" : "close"} size={34} color={round.on[0] ? "#4ADE80" : "#FBBF24"} />
              <div style={{ fontWeight: 800, fontSize: 16, color: ACCENT, margin: "4px 0" }}>{round.on[0] ? `You guessed it! +${pointsFor(round.on[0])}` : "The word was"}</div>
              <div style={{ fontWeight: 900, fontSize: "clamp(28px,9vw,48px)", lineHeight: 1.1, overflowWrap: "anywhere" }}>{round.word.word}</div>
              <div style={{ fontSize: 16, color: SOFT, marginTop: 8, lineHeight: 1.4 }}>{round.word.question}</div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 14 }}>
              {teams.map((t, i) => (
                <div key={t.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, background: t.color.dark, border: i === 0 ? "3px solid #22C55E" : `3px solid ${SOLO_INK}`, borderRadius: 14, padding: "9px 14px", textAlign: "left" }}>
                  <span style={{ fontWeight: 900, fontSize: 16 }}><TeamIcon team={t} /> {t.name}</span>
                  <span style={{ fontWeight: 800, fontSize: 15 }}>{round.on[i] ? `question ${round.on[i]}` : "not this time"} <strong style={{ color: "#FDE68A", marginLeft: 6 }}>{totals[i].points} pts</strong></span>
                </div>
              ))}
            </div>
            {!round.on[0] && (
              <div style={{ ...card, textAlign: "left" }}>
                <div style={label}>Your questions</div>
                {asked.map(q => <Asked key={q.text} q={q} word={round.word.word} />)}
              </div>
            )}
            <button type="button" onClick={() => { if (done.length < WORDS) nextWord(); else { setPhase("final"); playSound("roundComplete"); window.scrollTo(0, 0); } }} style={bigButton("#14B8A6")}>
              {done.length < WORDS ? `Next word (${done.length + 1} of ${WORDS})` : <><Icon name="trophy" size={18} /> See Final Results</>}
            </button>
          </div>
        )}

        {phase === "final" && (
          <div style={{ textAlign: "center" }}>
            <Icon name="megaphone" size={44} color={ACCENT} />
            <div style={{ fontWeight: 900, fontSize: 22, color: ACCENT, margin: "4px 0 14px" }}>Final results</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 8, marginBottom: 18 }}>
              {denseRank(teams, t => totals[Number(t.id)].points).sort((a, b) => b.value - a.value).map(({ item: t, rank, value }) => (
                <div key={t.id} style={{ background: t.color.dark, border: `2px solid ${SOLO_INK}`, boxShadow: `4px 4px 0 ${SOLO_INK}`, borderRadius: 14, padding: "12px 6px" }}>
                  <div><RankBadge rank={rank} size={22} /></div>
                  <div style={{ fontWeight: 800, fontSize: 15, marginTop: 4 }}><TeamIcon team={t} /> {t.name}</div>
                  <div style={{ color: ACCENT, fontWeight: 900, fontSize: 17, marginTop: 4 }}>{value} pts</div>
                  <div style={{ fontSize: 13, color: SOFT, fontWeight: 700, marginTop: 4 }}>{totals[Number(t.id)].words} of {WORDS} words</div>
                </div>
              ))}
            </div>
            <button type="button" onClick={finish} style={bigButton("#14B8A6")}><Icon name="checkeredFlag" size={18} /> End Game</button>
          </div>
        )}
      </div>
    </div>
  );
}

function Asked({ q, word }: { q: RelayQuestion; word: string }) {
  const yes = isYes(q, word);
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 15, fontWeight: 700, lineHeight: 1.6 }}>
      <span>{q.text}</span><strong style={{ color: yes ? "#86EFAC" : "#FCA5A5" }}>{yes ? "Yes" : "No"}</strong>
    </div>
  );
}
