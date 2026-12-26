import { useCallback, useEffect, useRef, useState } from "react";
import { LESSON_TOPICS } from "../../data/learnTopics";
import { useRoundReward } from "../../hooks/useRoundReward";
import { useStudentSession } from "../../hooks/useStudentSession";
import { setMetaDescription } from "../../lib/pageMeta";
import { PLAY_DESCRIPTION, PLAY_TITLE } from "../../lib/seo";
import { getSoloQuestions, MAX_SOLO_TOPICS, saveBest, soloGame, soloUrl, type SoloGameId, type SoloLevel, type SoloGameProps, type SoloOutcome, type SoloQuestions } from "../../lib/soloGames";
import { setMusicGame, startGameMusic, stopMusic } from "../../lib/music";
import { playSound } from "../../lib/sounds";
import { soloTask } from "../../lib/soloTasks";
import { KeepSentence, type OwnSentence } from "../../lib/studentSentences";
import { getWardrobe } from "../../lib/studentWardrobe";
import type { PracticeItem } from "../../lib/practiceContent";
import { BackBar } from "../shared/BackBar";
import { Confetti } from "../shared/Confetti";
import { GameChoice, GameTitle } from "../shared/GameStart";
import { Icon } from "../shared/Icon";
import { MissedList, RewardBox } from "../shared/RoundSummary";
import { darkStart } from "../shared/startColors";
import { SendToTeacher } from "./SendToTeacher";
import { SoloAuction } from "./SoloAuction";
import { SoloBounty } from "./SoloBounty";
import { SoloClassroom } from "./SoloClassroom";
import { SoloPicker } from "./SoloPicker";
import { SoloHotSeat } from "./SoloHotSeat";
import { SoloRelay } from "./SoloRelay";
import { SoloRace } from "./SoloRace";
import { SoloWhack } from "./SoloWhack";
import { SoundButtons } from "./SoundButtons";
import { bigButton } from "./soloStyles";

// /play: solo games for one student, no account needed (same as /practice). Logged-in students earn the
// same XP as for a quiz, because a finished game is saved as a practice round.
const INK = "#0C1E3D";
const SKY = "#0369A1";
const OWN: Partial<Record<SoloGameId, React.ComponentType<SoloGameProps>>> = { whack: SoloWhack, auction: SoloAuction, racetrack: SoloRace, bounty: SoloBounty, hotseat: SoloHotSeat, relay: SoloRelay };
const MASCOT_KEY = "classcade.studentMascot";
// The practice_rounds table takes at most 50 questions per round.
const MAX_SAVED = 50;
// Word Whack comes back to the same questions within one game. Only the first try at each one is saved,
// so a fast game can't earn far more XP than a lesson, and the score shows what they really knew.
const firstTries = (answers: SoloOutcome["answers"]) => {
  const seen = new Set<PracticeItem>();
  return answers.filter(a => !seen.has(a.item) && seen.add(a.item));
};
const LABEL = new Map(LESSON_TOPICS.map(t => [t.id, t.meta.label]));

const fromUrl = () => {
  const p = new URLSearchParams(window.location.search);
  return {
    game: soloGame(p.get("game"))?.id ?? null,
    topics: [...new Set((p.get("topics") ?? "").split(",").filter(id => LABEL.has(id)))].slice(0, MAX_SOLO_TOPICS),
  };
};
const deviceMascot = () => { try { return localStorage.getItem(MASCOT_KEY) || "🦊"; } catch { return "🦊"; } };

export function SoloScreen() {
  const [{ game: gameId, topics }, setChoice] = useState(fromUrl);
  const [phase, setPhase] = useState<"pick" | "ready" | "play" | "done">(() => (gameId && topics.length > 0 ? "ready" : "pick"));
  const [level, setLevel] = useState<SoloLevel>("medium");
  const [questions, setQuestions] = useState<SoloQuestions | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [round, setRound] = useState(0);
  const [outcome, setOutcome] = useState<(SoloOutcome & { before: number | null; isNew: boolean }) | null>(null);
  const [mascot, setMascot] = useState(deviceMascot);
  const { isStudent, loggedIn } = useStudentSession();
  const { reward, report, reset, retry } = useRoundReward(isStudent);
  const isStudentRef = useRef(isStudent);
  useEffect(() => { isStudentRef.current = isStudent; }, [isStudent]);
  const game = soloGame(gameId);
  // The student's own sentences in this game, for their teacher.
  const [sentences, setSentences] = useState<OwnSentence[]>([]);
  const keepSentence = useCallback((s: Omit<OwnSentence, "id" | "game">) => {
    if (!gameId) return;
    setSentences(all => (all.some(x => x.sentence.toLowerCase() === s.sentence.toLowerCase()) ? all : [...all, { ...s, id: crypto.randomUUID(), game: gameId }]));
  }, [gameId]);

  useEffect(() => { document.title = PLAY_TITLE; setMetaDescription(PLAY_DESCRIPTION); }, []);
  useEffect(() => {
    if (isStudent) getWardrobe().then(w => { if (w.mascot) setMascot(w.mascot); }).catch(() => {});
  }, [isStudent]);

  // Freshly shuffled for every game, so playing again is not the same questions in the same order.
  const topicKey = topics.join(",");
  useEffect(() => {
    if (phase !== "ready" || !topicKey || !gameId) return;
    let cancelled = false;
    getSoloQuestions(gameId, topicKey.split(","))
      .then(q => { if (!cancelled) { setQuestions(q); setLoadFailed(false); } })
      .catch(err => { console.error("Solo game questions failed to load", err); if (!cancelled) setLoadFailed(true); });
    return () => { cancelled = true; };
  }, [phase, topicKey, gameId]);
  // The music would play on after the game.
  useEffect(() => { if (phase !== "play") { stopMusic(); setMusicGame(null); } }, [phase]);
  // In class the winners' fanfare comes on the next screen, after the game's own end sound.
  const won = phase === "done" && !!outcome?.won;
  useEffect(() => {
    if (!won) return;
    const t = setTimeout(() => playSound("win"), 2500);
    return () => clearTimeout(t);
  }, [won]);
  useEffect(() => stopMusic, []);

  const toStartPage = () => { setQuestions(null); setPhase("ready"); window.scrollTo(0, 0); };
  const choose = (g: SoloGameId, t: string[]) => {
    setChoice({ game: g, topics: t });
    window.history.replaceState(null, "", soloUrl(g, t));
    toStartPage();
  };
  const start = () => { if (gameId) startGameMusic(gameId); reset(); setOutcome(null); setSentences([]); setRound(r => r + 1); setPhase("play"); window.scrollTo(0, 0); };

  const finish = useCallback((o: SoloOutcome) => {
    if (!gameId) return;
    const best = o.best ? saveBest(gameId, level, o.best) : { before: null, isNew: false };
    setOutcome({ ...o, ...best });
    setPhase("done");
    window.scrollTo(0, 0);
    // The classroom games play this themselves.
    if (OWN[gameId] && gameId !== "hotseat" && gameId !== "relay") playSound("roundComplete");
    const saved = firstTries(o.answers).slice(0, MAX_SAVED);
    if (isStudentRef.current && saved.length > 0) {
      void report({
        id: crypto.randomUUID(), correct: saved.filter(a => a.correct).length, total: saved.length,
        topics: [...new Set(saved.map(a => a.item.sourceTopic))].slice(0, MAX_SOLO_TOPICS),
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameId, level]);

  const Own = gameId ? OWN[gameId] : undefined;
  const page: React.CSSProperties = { minHeight: "100vh", fontFamily: "'Segoe UI',system-ui,sans-serif", colorScheme: "light" };
  const topBar = (label: string, onClick: () => void) => (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, padding: "10px 14px", background: "rgba(0,0,0,.28)" }}>
      <button type="button" onClick={onClick} style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "rgba(255,255,255,.16)", color: "#FFFFFF", border: "none", borderRadius: 10, minHeight: 40, padding: "8px 14px", fontSize: 14, fontWeight: 800, fontFamily: "inherit", cursor: "pointer" }}><Icon name="back" size={13} /> {label}</button>
      <SoundButtons />
    </div>
  );

  if (phase === "pick" || !game || !gameId) return (
    <div style={{ ...page, background: "#F0F9FF" }}>
      <BackBar isStudent={isStudent} />
      <div style={{ background: "linear-gradient(160deg,#0C1E3D 0%,#0369A1 45%,#0EA5E9 100%)", padding: "30px 20px 26px", textAlign: "center" }}>
        <Icon name="controller" size={36} color="#FCD34D" />
        <h1 style={{ color: "#FFFFFF", fontSize: "26px", fontWeight: 900, margin: "6px 0 0" }}>Play on your own</h1>
        <p style={{ color: "#BAE6FD", fontSize: "15px", margin: "8px auto 0", maxWidth: "440px", lineHeight: 1.5 }}>The ClassCade games, made for one player.{loggedIn ? "" : " You don't need an account."}</p>
      </div>
      <div style={{ maxWidth: "760px", margin: "0 auto", padding: "22px 16px 40px" }}>
        <SoloPicker key={topicKey} initialGame={gameId} initialTopics={topics} onStart={choose} />
      </div>
    </div>
  );

  const backToPick = () => {
    if (isStudent) { window.location.assign("/#play"); return; }
    setPhase("pick");
    window.scrollTo(0, 0);
  };

  if (phase === "done" && outcome) {
    const correct = outcome.answers.filter(a => a.correct).length;
    // A question missed twice is listed once.
    // Nobody marks a sentence of your own, so games with only those don't say "right".
    const spoken = outcome.answers.length > 0 && outcome.answers.every(a => a.item.kind === "reveal" && (a.item.question.type === "order" || soloTask(a.item.question)?.kind === "open"));
    const missed = [...new Set<PracticeItem>(outcome.answers.filter(a => !a.correct).map(a => a.item))];
    return (
      <div style={{ ...page, background: "#F0F9FF", color: INK }}>
        <Confetti active={outcome.won} />
        <div style={{ background: game.bg }}>{topBar("Other games", backToPick)}</div>
        <div style={{ maxWidth: "520px", margin: "0 auto", padding: "22px 16px 50px" }}>
          <div style={{ background: "#FFFFFF", border: `3px solid ${INK}`, borderRadius: "18px", boxShadow: `5px 5px 0 ${INK}`, padding: "24px 18px", textAlign: "center" }}>
            <Icon name={outcome.won ? "trophy" : game.icon} size={42} color="#F59E0B" />
            <h1 style={{ fontSize: "26px", fontWeight: 900, margin: "6px 0 4px" }}>{outcome.headline}</h1>
            <p style={{ margin: "0 0 6px", fontSize: "16px", fontWeight: 700, color: "#374151", lineHeight: 1.45 }}>{outcome.result}</p>
            {outcome.isNew && outcome.before !== null && <p style={{ margin: "0 0 6px", fontWeight: 900, color: "#B45309" }}>New best on this device!</p>}
            {!outcome.isNew && outcome.before !== null && <p style={{ margin: "0 0 6px", fontSize: "14px", fontWeight: 700, color: "#4B5563" }}>Best on this device: {outcome.before} {outcome.best?.unit}</p>}
            <p style={{ margin: "8px 0 16px", fontSize: "16px", fontWeight: 900, color: SKY }}>
              {outcome.answers.length === 0 ? "You didn't answer any questions this time." : spoken ? `You answered ${correct} of ${outcome.answers.length}` : `${correct} of ${outcome.answers.length} answers right`}
            </p>
            {reward && <RewardBox reward={reward} onRetry={retry} />}
            {reward && firstTries(outcome.answers).length < outcome.answers.length && <p style={{ margin: "-10px 0 18px", fontSize: "13px", color: "#4B5563" }}>Each question earns XP once per game, on your first try.</p>}
            {!loggedIn && <p style={{ fontSize: "14px", color: "#374151", margin: "0 0 18px", lineHeight: 1.5 }}>Want to earn XP and coins for playing? <a href="/students" style={{ color: SKY, fontWeight: 800 }}>Log in as a student</a></p>}
            {isStudent && <SendToTeacher sentences={sentences} />}
            <MissedList items={missed} />
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              <button type="button" onClick={toStartPage} style={bigButton("#F59E0B")}><Icon name="refresh" size={16} /> Play again</button>
              <button type="button" onClick={backToPick} style={bigButton("#FFFFFF", SKY)}>Choose another game or topic</button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const colors = darkStart(game.accent, game.muted);
  const thin = questions !== null && !questions.enough;
  const props = { level, mascot, onFinish: finish, onLeave: toStartPage };
  return (
    <div style={{ ...page, background: game.bg, color: "#FFFFFF" }}>
      {topBar(phase === "play" ? "Leave game" : "Other games", phase === "play" ? toStartPage : backToPick)}
      <div style={{ maxWidth: phase === "play" && gameId !== "whack" ? "860px" : "620px", margin: "0 auto", padding: phase !== "play" ? "14px 14px 40px" : Own ? "12px 8px 40px" : "0 0 40px" }}>
        {phase === "play" && questions ? (
          <KeepSentence.Provider value={keepSentence}>
            {Own ? <Own key={round} questions={questions} {...props} /> : <SoloClassroom key={round} gameId={gameId} questions={questions} {...props} />}
          </KeepSentence.Provider>
        ) : (
          <div style={{ textAlign: "center" }}>
            <GameTitle icon={game.icon} name={game.name} colors={colors} />
            {/* One line per step, so the Start button fits on a phone screen. */}
            <ol style={{ listStyle: "none", margin: "0 0 12px", padding: "12px 14px", background: colors.panel, borderRadius: 16, display: "flex", flexDirection: "column", gap: 10, textAlign: "left" }}>
              {game.steps.map((s, i) => (
                <li key={s.title} style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                  <span style={{ width: 28, height: 28, flexShrink: 0, borderRadius: "50%", background: colors.accent, color: colors.onAccent, fontWeight: 900, display: "flex", alignItems: "center", justifyContent: "center" }}>{i + 1}</span>
                  <span style={{ fontSize: 15, lineHeight: 1.4, color: colors.muted }}><strong style={{ color: colors.text }}>{s.title}.</strong> {s.body}</span>
                </li>
              ))}
            </ol>
            <p style={{ margin: "0 0 14px", fontSize: 15, fontWeight: 700 }}>{topics.length === 1 ? `Topic: ${LABEL.get(topics[0])}` : `${topics.length} topics mixed together`}</p>
            <GameChoice question={game.levelQuestion} choices={game.levels} value={level} onChange={setLevel} colors={colors} />
            {loadFailed ? (
              <>
                <p style={{ fontWeight: 700 }}>The questions didn't load. Check your internet connection.</p>
                {/* A reload, because the browser remembers a failed download until the page is loaded again. */}
                <button type="button" onClick={() => window.location.reload()} style={bigButton(game.accent)}>Try again</button>
              </>
            ) : thin ? <p style={{ fontWeight: 700 }}>This topic doesn't have enough questions for this game. Please choose another one.</p>
              : <button type="button" disabled={!questions} onClick={start} style={bigButton(game.accent, "#150F00", !questions)}>{questions ? <><Icon name="play" size={16} /> Start</> : "Loading questions…"}</button>}
          </div>
        )}
      </div>
    </div>
  );
}
