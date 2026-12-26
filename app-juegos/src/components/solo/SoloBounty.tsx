import { useEffect, useMemo, useRef, useState } from "react";
import { TEAM_COLORS } from "../../data/constants";
import { setMusicContext, setMusicGame } from "../../lib/music";
import { pickRivals, shuffled, type SoloAnswer, type SoloGameProps, type SoloLevel } from "../../lib/soloGames";
import { playSound } from "../../lib/sounds";
import { soloTask, type SoloTask } from "../../lib/soloTasks";
import type { QuestionData, Team } from "../../types";
import { BoardHeader, BountyCard, BountyStyles, CpuRoundEntryCard } from "../shared/BountyPieces";
import { Icon } from "../shared/Icon";
import { TeamIcon } from "../shared/TeamIcon";
import { TopicTag } from "../shared/TopicTag";
import { TurnTimerBar } from "../shared/TurnTimerBar";
import { SpeakAnswer, TypeAnswer } from "./SelfAnswer";
import { bigButton, SOLO_INK } from "./soloStyles";

// Bounty Board for one student, on the classroom game's own board (BountyBoardGame): 8 rounds, everybody
// writes a sentence with the same word, a wrong sentence becomes a WANTED poster, and anyone except its
// writer can fix it for the bounty. Here two computer players write too. Their wrong sentences are the
// topic's own "correct grammar mistakes", so the computer knows the right answer and can check the fix.
// Two differences: a computer can't judge the student's own sentence, only that it uses the word, so that
// one never becomes a poster; and a claimed bounty has a time limit, because nobody is there to say "hurry up".
const ROUNDS = 8;
const VALUE = 20;
const MAX_MISSES = 4; // after three wrong fixes the answer is shown
const TICK = 250;
// Player 1 is good and races for the bounties. Player 2 makes most of the mistakes. Checked by simulation:
// a student who gets 85% of the fixes right wins well over half of the games on Medium.
const RIVALS: Record<SoloLevel, { wrong: [number, number]; fixes: [number, number]; claimAfter: [number, number]; seconds: number }> = {
  easy: { wrong: [0.2, 0.65], fixes: [0.55, 0.5], claimAfter: [6, 22], seconds: 50 },
  medium: { wrong: [0.08, 0.65], fixes: [0.85, 0.5], claimAfter: [2, 12], seconds: 35 },
  hard: { wrong: [0.04, 0.65], fixes: [0.93, 0.5], claimAfter: [2, 8], seconds: 25 },
};

type FixTask = Extract<SoloTask, { kind: "type" }>;
type Wrong = { question: QuestionData; task: FixTask };
// What a computer player wrote: a wrong sentence, or nothing wrong.
type Entry = { player: 1 | 2; wrong: Wrong | null };
type Closed = { by: number | null };

const between = ([low, high]: [number, number]) => low + Math.random() * (high - low);
const tag: React.CSSProperties = { fontSize: 13, fontWeight: 800, marginBottom: 2 };
const line = (bg: string, border: string, color: string): React.CSSProperties => ({ background: bg, border: `1px solid ${border}`, borderRadius: 8, padding: "7px 9px", fontSize: 16, fontWeight: 800, color, overflowWrap: "break-word" });

export function SoloBounty({ questions, level, mascot, onFinish }: SoloGameProps) {
  const [teams] = useState<Team[]>(() => [{ name: "You", mascot }, ...pickRivals(mascot)].map((p, i) => ({ id: i, ...p, color: TEAM_COLORS[[3, 1, 0][i]], score: 0 })));
  const [words] = useState(() => shuffled(questions.pool.filter(q => q.type === "use vocabulary in a sentence")).slice(0, ROUNDS));
  const mistakes = useRef<Wrong[] | null>(null);
  const [round, setRound] = useState(0);
  const [scores, setScores] = useState([0, 0, 0]);
  const [mine, setMine] = useState<{ text: string } | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [shown, setShown] = useState(0); // how many computer players have handed in
  const [closed, setClosed] = useState<Record<number, Closed>>({});
  const [fixing, setFixing] = useState(false);
  const [answers, setAnswers] = useState<SoloAnswer[]>([]);
  const [banner, setBanner] = useState<{ text: string; good: boolean; key: number } | null>(null);

  useEffect(() => { setMusicGame("bounty"); setMusicContext("tension"); return () => setMusicContext("gameplay"); }, []);
  useEffect(() => {
    if (!banner) return;
    const t = setTimeout(() => setBanner(null), 2400);
    return () => clearTimeout(t);
  }, [banner]);

  const word = words[round];
  const task = useMemo(() => (word ? soloTask(word) : null), [word]);
  const say = (text: string, good: boolean) => setBanner(b => ({ text, good, key: (b?.key ?? 0) + 1 }));
  const pay = (player: number, points: number) => setScores(s => s.map((v, i) => (i === player ? v + points : v)));
  const log = (question: QuestionData, correct: boolean) =>
    setAnswers(a => [...a, { item: { kind: "reveal", sourceTopic: question.sourceTopic ?? "", question }, correct }]);

  // A mistake from the round's own topic if there is one, and never the same one twice in a game.
  const nextMistake = (): Wrong | null => {
    mistakes.current ??= shuffled(questions.pool).flatMap(q => {
      const t = q.type === "correct grammar mistakes" ? soloTask(q) : null;
      return t?.kind === "type" && t.start ? [{ question: q, task: t }] : [];
    });
    const left = mistakes.current;
    const i = left.findIndex(m => m.question.sourceTopic === word.sourceTopic);
    return left.splice(Math.max(i, 0), 1)[0] ?? null;
  };

  const handIn = (ok: boolean, text: string) => {
    log(word, ok);
    setMine({ text: ok ? text : "" });
    if (ok) { pay(0, VALUE); playSound("bounty"); say(`You got it! +${VALUE} pts`, true); }
    const wrong = RIVALS[level].wrong;
    setEntries(([1, 2] as const).map(player => ({ player, wrong: Math.random() < wrong[player - 1] ? nextMistake() : null })));
  };

  // The computer players hand in one after the other, once the student has finished writing.
  const handingIn = mine !== null && shown < entries.length ? entries[shown] : null;
  useEffect(() => {
    if (!handingIn) return;
    const t = setTimeout(() => {
      setShown(n => n + 1);
      const name = teams[handingIn.player].name;
      if (handingIn.wrong) say(`${name}'s sentence is now a bounty: ${VALUE * 2} pts!`, false);
      else { pay(handingIn.player, VALUE); say(`${name} got it! +${VALUE} pts`, true); }
    }, 1300);
    return () => clearTimeout(t);
  }, [handingIn, teams]);

  const close = (player: number, by: number | null, value: number) => {
    setClosed(c => ({ ...c, [player]: { by } }));
    if (by === null) { say("Nobody fixed it!", false); return; }
    pay(by, value);
    playSound("bounty");
    say(`${by === 0 ? "You" : teams[by].name} claimed the bounty! +${value} pts`, true);
  };

  const over = mine !== null && shown === 2 && entries.every(e => !e.wrong || closed[e.player]);
  const last = round + 1 >= words.length;
  const next = () => {
    if (!last) { setRound(round + 1); setMine(null); setEntries([]); setShown(0); setClosed({}); setBanner(null); window.scrollTo(0, 0); return; }
    const best = Math.max(scores[1], scores[2]), winner = teams[scores[1] >= scores[2] ? 1 : 2].name;
    const won = scores[0] > best;
    onFinish({
      won, headline: won ? "You're the top bounty hunter!" : scores[0] === best ? "A tie!" : `${winner} won this one!`,
      result: `You: ${scores[0]} pts. ${teams.slice(1).map((t, i) => `${t.name}: ${scores[i + 1]}`).join(". ")}.`,
      best: { value: scores[0], unit: "points" }, answers,
    });
  };

  if (!word || task?.kind !== "open") return null;
  const posters = entries.slice(0, shown).filter(e => e.wrong && !closed[e.player]);

  return (
    <div style={{ background: "radial-gradient(circle at 50% 0%, #FEF3C7 0%, #FDE9C0 55%, #F5DBA0 100%)", borderRadius: 20, padding: "14px 10px 18px", color: SOLO_INK, position: "relative" }}>
      <BountyStyles />
      {banner && (
        <div key={banner.key} role="status" style={{ position: "fixed", top: 60, left: "50%", zIndex: 20, width: "max-content", maxWidth: "92vw", boxSizing: "border-box", background: banner.good ? "#15803D" : "#B45309", color: "#FFFFFF", border: `3px solid ${SOLO_INK}`, borderRadius: 14, padding: "9px 16px", boxShadow: `4px 4px 0 ${SOLO_INK}`, fontWeight: 900, fontSize: 15, textAlign: "center", pointerEvents: "none", animation: "bbBannerIn 2.4s ease-in-out forwards" }}>{banner.text}</div>
      )}
      <BoardHeader />
      <div style={{ textAlign: "center", fontWeight: 900, fontSize: 14, color: "#92400E", margin: "-6px 0 8px" }}>Round {round + 1} of {words.length}</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 8, marginBottom: 14 }}>
        {teams.map((t, i) => (
          <div key={t.id} style={{ background: t.color.dark, border: `2px solid ${SOLO_INK}`, boxShadow: `3px 3px 0 ${SOLO_INK}`, borderRadius: 12, padding: "6px 4px", textAlign: "center", color: "#FFFFFF" }}>
            <div style={{ fontWeight: 800, fontSize: 14 }}><TeamIcon team={t} /> {t.name}</div>
            <div style={{ fontWeight: 900, fontSize: 17, color: "#FCD34D" }}>{scores[i]} pts</div>
          </div>
        ))}
      </div>

      {over ? (
        <div style={{ textAlign: "center" }}>
          <div style={{ fontWeight: 900, fontSize: 20, color: "#92400E" }}>Round {round + 1} recap</div>
          <div style={{ fontSize: 14, color: "#78350F", margin: "2px 0 12px" }}>Here's what everyone wrote this round.</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(230px,1fr))", gap: 10, marginBottom: 16 }}>
            {teams.map((t, i) => {
              const wrong = i > 0 ? entries[i - 1].wrong : null, by = closed[i]?.by;
              return (
                <div key={t.id} style={{ background: "linear-gradient(160deg,#FFFBEB,#FEF3C7)", border: "2px solid #D97706", borderRadius: 12, padding: 12, textAlign: "left" }}>
                  <div style={{ fontSize: 15, fontWeight: 800, color: t.color.dark, marginBottom: 6 }}><TeamIcon team={t} /> {t.name}</div>
                  {i === 0 && (
                    <>
                      <div style={{ ...tag, color: "#166534" }}>{mine.text ? "Your sentence" : "You skipped this one"}</div>
                      {mine.text && <div style={{ ...line("#F0FDF4", "#BBF7D0", "#166534"), marginBottom: 8 }}>“{mine.text}”</div>}
                      <div style={{ ...tag, color: "#92400E" }}>One way to say it</div>
                      <div style={line("#FFFBEB", "#FCD34D", "#92400E")}>“{word.answer}”</div>
                    </>
                  )}
                  {i > 0 && !wrong && <div style={{ fontSize: 15, fontWeight: 800, color: "#166534" }}><Icon name="check" size={13} /> Right first time</div>}
                  {wrong && (
                    <>
                      <div style={{ ...tag, color: "#B91C1C" }}>First try</div>
                      <div style={{ ...line("#FEF2F2", "#FCA5A5", "#7F1D1D"), fontWeight: 600, textDecoration: "line-through", marginBottom: 8 }}>“{wrong.task.start}”</div>
                      <div style={{ ...tag, color: "#166534" }}>{by === null || by === undefined ? "Nobody fixed it. The answer was" : `${by === 0 ? "You" : teams[by].name} fixed it`}</div>
                      <div style={line("#F0FDF4", "#BBF7D0", "#166534")}>“{wrong.task.accepted[0]}”</div>
                      {wrong.question.hint && <div style={{ fontSize: 14, color: "#374151", marginTop: 6, lineHeight: 1.4 }}>{wrong.question.hint}</div>}
                    </>
                  )}
                </div>
              );
            })}
          </div>
          <button type="button" onClick={next} style={bigButton("#B45309", "#FFFFFF")}><Icon name={last ? "trophy" : "next"} size={16} /> {last ? "See Final Results" : "Next Round"}</button>
        </div>
      ) : (
        <>
          {mine === null && (
            <div style={{ background: "#FFFFFF", border: `4px solid ${SOLO_INK}`, borderRadius: 20, boxShadow: `4px 4px 0 ${SOLO_INK}`, padding: "12px 12px 16px", textAlign: "center", maxWidth: 640, margin: "0 auto 14px" }}>
              <div style={{ fontWeight: 900, fontSize: 14, color: "#B45309", marginBottom: 6 }}>Everyone writes a sentence with this</div>
              <TopicTag question={word} color="#7C2D12" />
              <div style={{ fontWeight: 900, fontSize: "clamp(20px,5vw,30px)", lineHeight: 1.25, marginBottom: 12, overflowWrap: "break-word" }}>{task.prompt}</div>
              <SpeakAnswer key={round} task={{ ...task, typing: true }} question={word} onMark={handIn} />
            </div>
          )}
          <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
            {(mine === null ? [1, 2] : entries.slice(shown).map(e => e.player)).map(i => <CpuRoundEntryCard key={i} team={teams[i]} />)}
            {posters.map(e => (
              <Poster key={`${round}-${e.player}`} writer={e.player} wrong={e.wrong!} teams={teams} level={level} busy={fixing} onFixing={setFixing}
                onTried={ok => log(e.wrong!.question, ok)} onMiss={(who, value) => say(`${who === 0 ? "Not right" : `${teams[who].name} got it wrong`}. The bounty is now ${value} pts!`, false)}
                onClosed={(by, value) => close(e.player, by, value)} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

// One WANTED poster: who may claim it, who is fixing it, and what it is worth now.
function Poster({ writer, wrong, teams, level, busy, onFixing, onTried, onMiss, onClosed }: {
  writer: number; wrong: Wrong; teams: Team[]; level: SoloLevel;
  busy: boolean; // the student is already fixing the other poster
  onFixing: (on: boolean) => void;
  onTried: (correct: boolean) => void;
  onMiss: (who: number, value: number) => void;
  onClosed: (by: number | null, value: number) => void;
}) {
  const rules = RIVALS[level];
  const [claimedBy, setClaimedBy] = useState<number | null>(null);
  const [misses, setMisses] = useState(1); // the writer's own mistake is the first
  const [barred, setBarred] = useState(writer); // whoever got it wrong last lets someone else try
  const [left, setLeft] = useState(rules.seconds);
  const value = VALUE * (misses + 1);

  const finish = (who: number, ok: boolean) => {
    if (who === 0) { onFixing(false); onTried(ok); }
    if (ok) { onClosed(who, value); return; }
    if (misses + 1 >= MAX_MISSES) { onClosed(null, 0); return; }
    setMisses(misses + 1); setBarred(who); setClaimedBy(null);
    onMiss(who, value + VALUE);
  };
  const finishRef = useRef(finish);
  useEffect(() => { finishRef.current = finish; });

  // Nobody has it: a computer player reads it, then claims it.
  useEffect(() => {
    if (claimedBy !== null) return;
    const free = [1, 2].filter(p => p !== barred);
    const who = free.length === 1 ? free[0] : Math.random() < 0.75 ? 1 : 2;
    const t = setTimeout(() => setClaimedBy(who), barred === 0 ? 1500 : between(rules.claimAfter) * 1000);
    return () => clearTimeout(t);
  }, [claimedBy, barred, misses, rules]);

  // Somebody has it: a computer player needs a moment, the student has a time limit.
  useEffect(() => {
    if (claimedBy === null) return;
    if (claimedBy > 0) {
      const ok = Math.random() < rules.fixes[claimedBy - 1];
      const t = setTimeout(() => finishRef.current(claimedBy, ok), 2500);
      return () => clearTimeout(t);
    }
    const end = Date.now() + rules.seconds * 1000;
    const i = setInterval(() => {
      const s = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) { clearInterval(i); finishRef.current(0, false); }
    }, TICK);
    return () => clearInterval(i);
  }, [claimedBy, rules]);

  const claim = () => { setLeft(rules.seconds); setClaimedBy(0); onFixing(true); };
  const reply = wrong.task.prompt.startsWith("Correct the reply") ? wrong.task.prompt : null;
  return (
    <div style={{ width: 400, maxWidth: "100%" }}>
      <div style={{ textAlign: "center", fontWeight: 800, fontSize: 15, color: "#78350F", marginBottom: 4 }}>{teams[writer].name} wrote this{reply && <><br />{reply}</>}</div>
      <BountyCard
        bounty={{ id: writer, originalTeamId: writer, wrongText: wrong.task.start ?? "", originalWrongText: wrong.task.start ?? "", value, missCount: misses, excludedTeamId: barred, claimedBy: claimedBy ?? undefined, resolved: false }}
        team={claimedBy === null ? undefined : claimedBy === 0 ? { ...teams[0], name: "Your turn: you" } : teams[claimedBy]}
        claimableTeams={[]} isPhoneMode={false} onClaim={() => {}} onPostFix={() => {}} onCorrect={() => {}} onWrong={() => {}} isCpuFixing={claimedBy !== null && claimedBy > 0}
      >
        {claimedBy === null ? (
          barred === 0 ? <div style={{ fontSize: 14, fontWeight: 700, color: "#991B1B" }}>Someone else tries first now.</div> : (
            <>
              <button type="button" disabled={busy} onClick={claim} style={bigButton("#B91C1C", "#FFFFFF", busy)}><Icon name="pencil" size={16} /> {busy ? "Finish the other one first" : "I'll fix it!"}</button>
              <div style={{ fontSize: 14, fontWeight: 700, color: "#991B1B", marginTop: 8 }}>Be quick! {barred === writer && misses === 1 ? teams[writer === 1 ? 2 : 1].name : "Someone else"} is reading it too.</div>
            </>
          )
        ) : claimedBy === 0 ? (
          <>
            <div style={{ display: "flex", justifyContent: "center", marginBottom: 8 }}><TurnTimerBar timeLeft={left} totalSeconds={rules.seconds} /></div>
            <TypeAnswer task={wrong.task} onMark={ok => finish(0, ok)} />
          </>
        ) : undefined}
      </BountyCard>
    </div>
  );
}
