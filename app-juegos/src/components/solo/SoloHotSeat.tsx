import { useEffect, useRef, useState } from "react";
import { TEAM_COLORS } from "../../data/constants";
import { checkTyped, lettersApart, plainWords } from "../../lib/answerCheck";
import { setMusicContext, setMusicGame } from "../../lib/music";
import { pickRivals, shuffled, type SoloAnswer, type SoloGameProps, type SoloLevel } from "../../lib/soloGames";
import { playSound } from "../../lib/sounds";
import type { QuestionData, Team } from "../../types";
import { denseRank } from "../../utils/ranking";
import { EmberField, HotSeatClock, HotSeatStyles, LavaGlow } from "../shared/HotSeatPieces";
import { Icon } from "../shared/Icon";
import { RankBadge } from "../shared/RankBadge";
import { TeamIcon } from "../shared/TeamIcon";
import { bigButton, SOLO_INK } from "./soloStyles";
import { SoloWordList } from "./SoloWordList";

// Hot Seat for one student, who is always the one in the hot seat: 3 rounds of 90 seconds, like in class. In class
// teammates describe the word. Here prepared hints do (data/hotSeatClues.ts), and the student types the word.
// A word with one hint is worth the classroom's 15 points. Each extra hint costs 5.
const ROUNDS = 3;
const TURN_SECONDS = 90;
const POINTS = [15, 10, 5];
// The computer players get as many words as the student got through, so a slow typist has the same chance as a fast
// one: what counts is knowing the words and needing few hints. `points` is how often a word costs 1, 2 or 3 hints.
// Not measured with real students yet.
const RIVALS: Record<SoloLevel, { right: number; hints: [number, number] }> = {
  easy: { right: 0.55, hints: [0.25, 0.65] },
  medium: { right: 0.75, hints: [0.4, 0.8] },
  hard: { right: 0.88, hints: [0.6, 0.9] },
};
const FEWEST = 4; // words a computer player gets, even if the student was stuck on one word all turn

type Result = { words: number; points: number };
type Played = { question: QuestionData; points: number };

function rivalTurn(level: SoloLevel, seen: number): Result {
  const { right, hints } = RIVALS[level];
  const out = { words: 0, points: 0 };
  for (let i = 0; i < Math.max(FEWEST, seen); i += 1) {
    if (Math.random() >= right) continue;
    const r = Math.random();
    out.words += 1;
    out.points += POINTS[r < hints[0] ? 0 : r < hints[1] ? 1 : 2];
  }
  return out;
}

const say = (n: number) => `${n} word${n === 1 ? "" : "s"}`;
const ACCENT = "#FDBA74", SOFT = "#FED7AA";
const small = (color: string): React.CSSProperties => ({ ...bigButton("rgba(0,0,0,0.3)", color), minHeight: 48, padding: "8px 10px", fontSize: 15 });
// Tapping a button must not close the phone's keyboard.
const keepKeyboard = (e: React.SyntheticEvent) => e.preventDefault();

export function SoloHotSeat({ questions, level, mascot, onFinish }: SoloGameProps) {
  const [teams] = useState<Team[]>(() => [{ name: "You", mascot }, ...pickRivals(mascot)].map((p, i) => ({ id: i, ...p, color: TEAM_COLORS[[3, 1, 0][i]], score: 0 })));
  const deck = useRef<QuestionData[]>([]);
  const [phase, setPhase] = useState<"intro" | "play" | "turnend" | "final">("intro");
  const [round, setRound] = useState(0);
  const [timeLeft, setTimeLeft] = useState(TURN_SECONDS);
  const [word, setWord] = useState<QuestionData | null>(null);
  const [hints, setHints] = useState(1);
  const [typed, setTyped] = useState("");
  const [note, setNote] = useState("");
  const [turn, setTurn] = useState<Played[]>([]);
  const [results, setResults] = useState<Result[][]>([]); // one row a round: you, then the computer players
  const [shown, setShown] = useState(0); // how many computer players' results of this round are on screen
  const [answers, setAnswers] = useState<SoloAnswer[]>([]);
  const items = useRef(new Map<QuestionData, SoloAnswer["item"]>());
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => { setMusicGame("hotseat"); return () => setMusicContext("gameplay"); }, []);
  useEffect(() => { setMusicContext(phase === "play" ? "tension" : "gameplay"); }, [phase]);

  // Every word once, then all of them again, never the same word twice in a row.
  const draw = () => {
    if (deck.current.length === 0) deck.current = shuffled(questions.pool.filter(q => q !== word));
    setWord(deck.current.pop() ?? null);
    setHints(1); setTyped(""); setNote("");
  };

  const endTurn = () => {
    playSound("hotseat");
    setResults(all => [...all, [{ words: turn.filter(p => p.points > 0).length, points: turn.reduce((n, p) => n + p.points, 0) }, rivalTurn(level, turn.length), rivalTurn(level, turn.length)]]);
    setShown(0);
    setPhase("turnend");
    window.scrollTo(0, 0);
  };
  const endTurnRef = useRef(endTurn);
  useEffect(() => { endTurnRef.current = endTurn; });

  useEffect(() => {
    if (phase !== "play") return;
    const end = Date.now() + TURN_SECONDS * 1000;
    const i = setInterval(() => {
      const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setTimeLeft(left);
      if (left === 0) { clearInterval(i); endTurnRef.current(); }
    }, 250);
    return () => clearInterval(i);
  }, [phase, round]);

  useEffect(() => {
    if (phase !== "turnend" || shown >= 2) return;
    const t = setTimeout(() => setShown(n => n + 1), 1100);
    return () => clearTimeout(t);
  }, [phase, shown]);

  const startTurn = () => { setTurn([]); setTimeLeft(TURN_SECONDS); draw(); setPhase("play"); window.scrollTo(0, 0); };

  const close = (points: number) => {
    if (!word) return;
    // The same item for the same word, so a word that comes back is saved once.
    const item = items.current.get(word) ?? { kind: "reveal" as const, sourceTopic: word.sourceTopic ?? "", question: word };
    items.current.set(word, item);
    setAnswers(a => [...a, { item, correct: points > 0 }]);
    setTurn(t => [...t, { question: word, points }]);
    if (points > 0) playSound("correct");
    draw();
    input.current?.focus();
  };

  const type = (text: string) => {
    setTyped(text); setNote("");
    // No need to press Guess: the word counts as soon as it is there.
    if (word && checkTyped(text, [word.word!]) === "right") close(POINTS[hints - 1]);
  };
  const guess = (e: React.FormEvent) => {
    e.preventDefault();
    if (!word || !typed.trim()) return;
    playSound("wrong");
    const want = plainWords(word.word!), got = plainWords(typed);
    const apart = lettersApart(want.join(" "), got.join(" ")), length = want.join("").length;
    if (length > 3 && apart <= (length > 8 ? 2 : 1)) setNote("Almost! Check the spelling.");
    else if (want.length > got.length && got.some(w => w.length > 2 && want.includes(w))) setNote("Part of it is right. Look at the gaps.");
    else { setNote("Not this one. Look at the gaps and try again."); setTyped(""); }
    input.current?.focus();
  };

  const totals = teams.map((_, i) => results.reduce((sum, r) => ({ words: sum.words + r[i].words, points: sum.points + r[i].points }), { words: 0, points: 0 }));
  const last = round + 1 >= ROUNDS;
  const next = () => {
    if (last) { setPhase("final"); playSound("roundComplete"); } else { setRound(round + 1); setPhase("intro"); }
    window.scrollTo(0, 0);
  };
  const finish = () => {
    const best = Math.max(totals[1].points, totals[2].points), won = totals[0].points > best;
    onFinish({
      won,
      headline: won ? "You won the hot seat!" : totals[0].points === best ? "A tie!" : `${teams[totals[1].points >= totals[2].points ? 1 : 2].name} won this one!`,
      result: `You: ${totals[0].points} pts. ${teams.slice(1).map((t, i) => `${t.name}: ${totals[i + 1].points}`).join(". ")}.`,
      best: { value: totals[0].points, unit: "points" }, answers,
    });
  };

  const before = turn[turn.length - 1];
  return (
    <div style={{ position: "relative", overflow: "hidden", borderRadius: 20, padding: "12px 10px 18px", color: "#FFFFFF", background: "radial-gradient(ellipse at 50% 105%,#9A3412 0%,#431407 45%,#0A0300 100%)" }}>
      <EmberField />
      <LavaGlow />
      <HotSeatStyles />
      <div style={{ position: "relative", zIndex: 1, maxWidth: 640, margin: "0 auto" }}>
        {phase === "intro" && (
          <div style={{ textAlign: "center" }}>
            <div style={{ background: "#7C2D12", border: `4px solid ${SOLO_INK}`, boxShadow: `6px 6px 0 ${SOLO_INK}`, borderRadius: 20, padding: "22px 16px", marginBottom: 18 }}>
              <div style={{ fontWeight: 900, fontSize: 28, color: ACCENT, marginBottom: 6 }}>Hot Seat</div>
              <div style={{ fontWeight: 900, fontSize: 18, marginBottom: 14 }}>Round {round + 1} of {ROUNDS}</div>
              <div style={{ background: "rgba(0,0,0,0.3)", border: "1.5px solid #F9731655", borderRadius: 16, padding: 16 }}>
                <div style={{ fontSize: 14, fontWeight: 800, color: ACCENT, marginBottom: 6 }}>Up now</div>
                <div style={{ fontWeight: 900, fontSize: 32 }}><TeamIcon team={teams[0]} /> You</div>
              </div>
              <div style={{ fontSize: 15, lineHeight: 1.5, marginTop: 14 }}>Read the hint and type the word. {TURN_SECONDS} seconds!</div>
            </div>
            <button type="button" className="hs-btn" onClick={startTurn} style={bigButton("#F97316")}><Icon name="flame" size={18} /> Start your turn</button>
            <SoloWordList words={questions.pool} accent={ACCENT} />
          </div>
        )}

        {phase === "play" && word && (
          <>
            <div style={{ display: "flex", alignItems: "center", gap: 10, background: "#9A3412", border: `3px solid ${SOLO_INK}`, boxShadow: `4px 4px 0 ${SOLO_INK}`, borderRadius: 14, padding: "5px 12px 5px 6px", marginBottom: 10 }}>
              <HotSeatClock timeLeft={timeLeft} total={TURN_SECONDS} size={54} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 900, fontSize: 15 }}>Round {round + 1} of {ROUNDS}: {say(turn.filter(p => p.points > 0).length)}, {turn.reduce((n, p) => n + p.points, 0)} pts</div>
                <div role="status" style={{ fontWeight: 800, fontSize: 14, color: before && before.points > 0 ? "#BBF7D0" : SOFT, overflowWrap: "break-word" }}>
                  {before ? <>{before.points > 0 ? <Icon name="check" size={12} /> : "It was:"} {before.question.word}{before.points > 0 && ` +${before.points}`}</> : "Here we go!"}
                </div>
              </div>
            </div>

            <div style={{ background: "#1C0701", border: `4px solid ${SOLO_INK}`, borderRadius: 20, boxShadow: `5px 5px 0 ${SOLO_INK}`, padding: "12px 10px", marginBottom: 12 }}>
              <Gaps word={word.word!} first={hints > 2} />
              <ol style={{ listStyle: "none", margin: "10px 0 0", padding: 0, display: "flex", flexDirection: "column", gap: 6 }}>
                <Hint n={1}>{word.question}</Hint>
                {hints > 1 && <Hint n={2}>{word.hint}</Hint>}
              </ol>
            </div>

            <form onSubmit={guess} style={{ display: "flex", gap: 8, marginBottom: 8 }}>
              <input ref={input} autoFocus value={typed} onChange={e => type(e.target.value)} aria-label="Type the word" placeholder="Type the word" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} enterKeyHint="go" maxLength={60}
                style={{ flex: 1, minWidth: 0, minHeight: 50, boxSizing: "border-box", border: `3px solid ${SOLO_INK}`, borderRadius: 14, padding: "8px 14px", fontSize: 19, fontWeight: 800, fontFamily: "inherit", background: "#FFF7ED", color: SOLO_INK }} />
              <button type="submit" className="hs-btn" onMouseDown={keepKeyboard} style={{ ...bigButton("#22C55E"), width: "auto", minHeight: 50, padding: "8px 18px" }}>Guess</button>
            </form>
            <div role="status" style={{ minHeight: 20, textAlign: "center", fontWeight: 800, fontSize: 15, color: "#FDE68A", marginBottom: 6 }}>{note}</div>
            <div style={{ display: "grid", gridTemplateColumns: "3fr 2fr", gap: 10 }}>
              <button type="button" className="hs-btn" disabled={hints > 2} onMouseDown={keepKeyboard} onClick={() => setHints(hints + 1)} style={{ ...bigButton("#F97316", "#150F00", hints > 2), minHeight: 48, padding: "8px 10px", fontSize: 15 }}>
                {hints > 2 ? "No more hints" : `${hints === 1 ? "Another hint" : "First letter"} (-5 pts)`}
              </button>
              <button type="button" className="hs-btn" onMouseDown={keepKeyboard} onClick={() => close(0)} style={small(ACCENT)}>Skip</button>
            </div>
            <button type="button" onClick={endTurn} style={{ display: "block", margin: "12px auto 0", minHeight: 40, background: "none", border: "none", color: "#FCA5A5", fontWeight: 800, fontSize: 14, fontFamily: "inherit", textDecoration: "underline", cursor: "pointer" }}>End Turn</button>
          </>
        )}

        {phase === "turnend" && results[round] && (
          <div style={{ textAlign: "center" }}>
            <div style={{ fontWeight: 900, fontSize: 18, color: ACCENT, marginBottom: 10 }}>Round {round + 1} of {ROUNDS}</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 14 }}>
              {teams.map((t, i) => (
                <div key={t.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, background: t.color.dark, border: i === 0 ? "3px solid #22C55E" : `3px solid ${SOLO_INK}`, borderRadius: 14, padding: "10px 14px", textAlign: "left" }}>
                  <span style={{ fontWeight: 900, fontSize: 16 }}><TeamIcon team={t} /> {t.name}</span>
                  <span style={{ fontWeight: 800, fontSize: 15 }}>{i <= shown ? <>{say(results[round][i].words)} <strong style={{ color: "#FDE68A", marginLeft: 6 }}>+{results[round][i].points} pts</strong></> : "guessing..."}</span>
                </div>
              ))}
            </div>
            {turn.length > 0 && (
              <div style={{ background: "#1C0701", border: "2px solid #F9731655", borderRadius: 14, padding: "12px 14px", marginBottom: 14, textAlign: "left" }}>
                <div style={{ fontWeight: 900, fontSize: 15, color: ACCENT, marginBottom: 6 }}>Your words</div>
                {turn.map((p, i) => (
                  <div key={i} style={{ fontSize: 15, lineHeight: 1.6, fontWeight: 700, color: p.points > 0 ? "#BBF7D0" : "#FECACA" }}>
                    <Icon name={p.points > 0 ? "check" : "close"} size={12} /> {p.question.word}{p.points > 0 ? ` +${p.points}` : <span style={{ color: SOFT, fontWeight: 500 }}>: {p.question.question}</span>}
                  </div>
                ))}
              </div>
            )}
            {word && <p style={{ margin: "0 0 14px", fontSize: 15, fontWeight: 700, color: SOFT }}>When the turn ended, the word was <strong style={{ color: "#FFFFFF" }}>{word.word}</strong>.</p>}
            <button type="button" className="hs-btn" disabled={shown < 2} onClick={next} style={bigButton("#F97316", "#150F00", shown < 2)}>{last ? <><Icon name="trophy" size={18} /> See Final Results</> : "Start Next Round"}</button>
          </div>
        )}

        {phase === "final" && (
          <div style={{ textAlign: "center" }}>
            <Icon name="volcano" size={44} color={ACCENT} />
            <div style={{ fontWeight: 900, fontSize: 22, color: ACCENT, margin: "4px 0 14px" }}>Final results</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 8, marginBottom: 18 }}>
              {denseRank(teams, t => totals[Number(t.id)].points).sort((a, b) => b.value - a.value).map(({ item: t, rank, value }) => (
                <div key={t.id} style={{ background: t.color.dark, border: `2px solid ${SOLO_INK}`, boxShadow: `4px 4px 0 ${SOLO_INK}`, borderRadius: 14, padding: "12px 6px" }}>
                  <div><RankBadge rank={rank} size={22} /></div>
                  <div style={{ fontWeight: 800, fontSize: 15, marginTop: 4 }}><TeamIcon team={t} /> {t.name}</div>
                  <div style={{ color: ACCENT, fontWeight: 900, fontSize: 17, marginTop: 4 }}>{value} pts</div>
                  <div style={{ fontSize: 13, color: SOFT, fontWeight: 700, marginTop: 4 }}>{say(totals[Number(t.id)].words)}</div>
                </div>
              ))}
            </div>
            <button type="button" className="hs-btn" onClick={finish} style={bigButton("#F97316")}><Icon name="checkeredFlag" size={18} /> End Game</button>
          </div>
        )}
      </div>
    </div>
  );
}

// One line for every letter, so the student sees how long the word is and how many words there are.
function Gaps({ word, first }: { word: string; first: boolean }) {
  const count = word.replace(/[^\p{L}\d]/gu, "").length;
  const size = count > 16 ? 14 : count > 9 ? 18 : 24;
  return (
    <div role="img" aria-label={`${word.split(" ").map(w => `${w.length} letters`).join(", ")}${first ? `, starting with ${word.split(" ").map(w => w[0]).join(", ")}` : ""}`}
      style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: `8px ${size}px`, background: "rgba(0,0,0,0.4)", border: "3px solid #F9731655", borderRadius: 16, padding: "12px 8px" }}>
      {word.split(" ").map((w, i) => (
        <span key={i} style={{ display: "inline-flex", gap: 4 }}>
          {[...w].map((c, j) => /[\p{L}\d]/u.test(c)
            ? <span key={j} style={{ width: size, height: size * 1.35, borderBottom: `3px solid ${ACCENT}`, textAlign: "center", fontWeight: 900, fontSize: size, lineHeight: 1.3, color: "#FFF7ED" }}>{first && j === 0 ? c : ""}</span>
            : <span key={j} style={{ fontWeight: 900, fontSize: size, lineHeight: 1.3, color: ACCENT }}>{c}</span>)}
        </span>
      ))}
    </div>
  );
}

function Hint({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li style={{ background: "#FFF7ED", color: SOLO_INK, borderRadius: 12, padding: "8px 12px", fontSize: 17, lineHeight: 1.35, fontWeight: 700, overflowWrap: "break-word" }}>
      <span style={{ color: "#9A3412", fontWeight: 900, fontSize: 14 }}>Hint {n}: </span>{children}
    </li>
  );
}
