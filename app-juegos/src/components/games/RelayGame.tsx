import { useEffect, useMemo, useRef, useState } from "react";
import { TeamIcon } from "../shared/TeamIcon";
import { Icon } from "../shared/Icon";
import type { RealtimeChannel } from "@supabase/supabase-js";
import type { GameProps } from "../../types";
import { teamsGridCols, GAME_MODES, GAME_ICONS, RELAY_QUESTION_STARTERS } from "../../data/constants";
import { denseRank } from "../../utils/ranking";
import { RankBadge } from "../shared/RankBadge";
import { GameTitle, GameSteps, GameChoice, GameNumbers } from "../shared/GameStart";
import { darkStart } from "../shared/startColors";
import { HowToPlayBar } from "../shared/HowToPlayModal";
import { FlagPromptButton } from "../shared/FlagPromptButton";
import { PhoneJoinPanel } from "../shared/PhoneJoinPanel";
import { PhoneReconnectBadge } from "../shared/PhoneReconnectBadge";
import { CustomWordsPanel } from "../shared/CustomWordsPanel";
import { useWordDeck } from "../../hooks/useWordDeck";
import { playSound } from "../../lib/sounds";
import { setMusicGame, setMusicContext, stopMusic } from "../../lib/music";
import { useRivals } from "../../hooks/useRivals";
import { useWordOnScreen } from "../../hooks/useWordOnScreen";
import { NoAnswerPhone } from "../shared/NoAnswerPhone";
import {
  crossedOut, guessPoints, loadRelayHelp, MAX_POINTS, MIN_POINTS, noNotes, pickedAnswer, questionIdeas, QUESTIONS_PER_PERSON,
  mixTopics, relayTopics, type RelayHelpBook, type RelayNotes,
} from "../../lib/relay";
import { TOPIC_OPTIONS } from "../../data/topicOptions";
import { RelayAnswer, RelayIdeas, RelayTopic, RelayWordBank } from "../shared/RelayHelp";
import { RelayJudge } from "../shared/RelayJudge";
import {
  generateSessionCode, openRelayChannel, closeChannel,
  type RelayPhase, type RelayStatePayload, type RelayActionPayload, type RelayHelpState, type RelayTeamState,
} from "../../lib/liveSession";

const GM = GAME_MODES.find(g => g.id === "relay")!;

// Solo only — how long the CPU "thinks" before its own turn resolves, and how long its result sits
// on screen before auto-continuing. Matches Vault Heist's CPU_ANSWER_MS_BY_DIFFICULTY /
// CPU_RESULT_MS naming.
type Difficulty = "easy" | "medium" | "hard";
const CPU_THINK_MS_BY_DIFFICULTY: Record<Difficulty, number> = { easy: 2200, medium: 1600, hard: 1000 };
const CPU_RESULT_MS = 1400;
// Once the student has finished, the computer players' last turns go by quickly.
const CPU_ALONE_MS = 350;
// The CPU never actually asks anything (see the comment on cpuTurnEffect below) — this is the
// hidden per-question roll that decides whether its silent "question" resolves as a guess. Higher
// = guesses sooner = scores more (earlier guesses are worth more points, see guessPoints) = a
// STRONGER opponent — so, same direction as every other solo CPU's difficulty table in this repo
// (e.g. Bounty Board's CPU_WRONG_CHANCE_BY_DIFFICULTY: easy fails often, hard rarely), hard must be
// the highest value here and easy the lowest. Caught live (teacher report, 2026-12): these three
// were accidentally entered in reverse — easy had the HIGHEST chance (0.35, guessing in ~3
// questions on average), making the "easy" CPU the fastest/strongest of the three, while "hard" had
// the lowest (0.12, often not guessing at all within the 5-question budget) and was actually the
// weakest — exactly backwards from the labels.
const CPU_GUESS_CHANCE_BY_DIFFICULTY: Record<Difficulty, number> = { easy: 0.12, medium: 0.22, hard: 0.35 };

type Phase = "welcome" | "ready" | "asking" | "reveal" | "final";
// Phone mode only. "turns": the original — one team asks one question, then the next team.
// "together": every team plays its own word at the same time in its own huddle (teacher request:
// groups talk amongst themselves instead of waiting for each other). Needs 2+ phones on every team
// (one asks, the rest know the word), since the other teams are too busy to answer for a one-phone
// team the way they can in "turns".
type PlayStyle = "turns" | "together";
// One team's reveal card in "together" mode — the same fields "turns" keeps in revealWord/revealInfo,
// but per team, since several teams can be mid-reveal at once.
type TeamReveal = { word: string; kind: "guessed" | "outOfQuestions"; points: number; teamFinished: boolean; startsNewRound: boolean };

const STYLE_TAG = (
  <style>{`
    @keyframes rlWordPop{0%{transform:scale(0.85);opacity:0}100%{transform:scale(1);opacity:1}}
    .rl-btn:hover:not(:disabled){filter:brightness(1.1)}
    .rl-btn:active:not(:disabled){transform:translate(4px,4px) !important;box-shadow:0 0 0 #1A1A2E !important}
  `}</style>
);

// What "Save & Exit" snapshots and "Resume" restores — the turn cursor, each team's per-slot
// progress, and each team's running word total. Resuming always lands on the "ready" screen for
// whoever's turn it was next (needsReadyByTeam resets to true for everyone, questionsUsedByTeam to
// 0) rather than trying to restore exact mid-word progress — same philosophy the original snapshot
// already used for not restoring the exact hidden words that were live when saved.
type RelaySnapshot = {
  teamIndex: number;
  slotIndexByTeam: Record<string, number>;
  wordsByTeam: Record<string | number, number>;
  // Optional: a game saved before speed-bonus scoring only has wordsByTeam (every word was a flat 10).
  pointsByTeam?: Record<string | number, number>;
  // The teacher's manual fallback (used for screen mode, and before phone mode has locked in real
  // per-team counts from QR joins).
  peoplePerTeam: number;
  // Each team's ACTUAL locked-in people count, keyed by team id — set once at kickoff (see
  // lockedPeoplePerTeamByTeam below). Optional: a game saved before per-team counts existed, or one
  // resumed before the "Let's Play!" lock-in ever happened, just falls back to peoplePerTeam
  // uniformly for every team (the old behavior).
  peoplePerTeamByTeam?: Record<string, number>;
  // How many full laps through the roster to play. Optional: a game saved before this existed only
  // ever played a single lap (see validateRelaySnapshot's own default below).
  roundsCount?: number;
  // Solo only.
  difficulty?: Difficulty;
  // The teacher's own word list, if they used one — a resumed game keeps playing it.
  customWords?: string[] | null;
  // Phone mode's "Take turns" vs "All at once" — optional, a game saved before it existed was "turns".
  playStyle?: PlayStyle;
};

function validateRelaySnapshot(raw: unknown, teamCount: number): RelaySnapshot | undefined {
  const s = raw as Partial<RelaySnapshot> | null | undefined;
  if (!s) return undefined;
  if (typeof s.teamIndex !== "number" || s.teamIndex < 0 || s.teamIndex >= teamCount) return undefined;
  const peoplePerTeam = typeof s.peoplePerTeam === "number" && s.peoplePerTeam >= 1 ? Math.min(s.peoplePerTeam, 6) : 1;
  // A game saved before rounds existed only ever played one lap through the roster — default to 1
  // (not the fresh-game default of 3) so a resumed older game keeps behaving exactly as it did when
  // it was saved, instead of suddenly gaining extra rounds nobody asked for.
  const roundsCount = typeof s.roundsCount === "number" && s.roundsCount >= 1 ? Math.min(s.roundsCount, 8) : 1;
  const peoplePerTeamByTeam: Record<string, number> | undefined = (() => {
    if (!s.peoplePerTeamByTeam || typeof s.peoplePerTeamByTeam !== "object") return undefined;
    const out: Record<string, number> = {};
    // Capped much higher than the manual picker's 1-6: a phone-derived count has no UI ceiling at
    // all while the game is live (it's just "however many phones joined this team"), so a real
    // locked-in value could legitimately exceed 6 — this only guards against corrupted data, not
    // against a real class size.
    Object.entries(s.peoplePerTeamByTeam).forEach(([k, v]) => {
      if (typeof v === "number" && v >= 1) out[k] = Math.min(v, 40);
    });
    return Object.keys(out).length > 0 ? out : undefined;
  })();
  const slotIndexByTeam: Record<string, number> = {};
  if (s.slotIndexByTeam && typeof s.slotIndexByTeam === "object") {
    Object.entries(s.slotIndexByTeam).forEach(([k, v]) => {
      if (typeof v !== "number" || v < 0) return;
      const teamPpt = peoplePerTeamByTeam?.[k] ?? peoplePerTeam;
      slotIndexByTeam[k] = Math.min(v, teamPpt * roundsCount);
    });
  }
  const difficulty = s.difficulty === "easy" || s.difficulty === "hard" ? s.difficulty : "medium";
  const customWords = Array.isArray(s.customWords)
    ? s.customWords.filter((w): w is string => typeof w === "string" && w.trim() !== "").slice(0, 200)
    : null;
  const wordsByTeam = s.wordsByTeam ?? {};
  // A game saved before speed-bonus scoring scored every word a flat 10.
  const pointsByTeam = s.pointsByTeam ?? Object.fromEntries(Object.entries(wordsByTeam).map(([k, w]) => [k, (w as number) * 10]));
  const playStyle: PlayStyle = s.playStyle === "together" ? "together" : "turns";
  return { teamIndex: s.teamIndex, slotIndexByTeam, wordsByTeam, pointsByTeam, peoplePerTeam, peoplePerTeamByTeam, roundsCount, difficulty, customWords, playStyle };
}

const START_COLORS = darkStart("#5EEAD4", "#CCFBF1", { panel: "rgba(0,0,0,0.22)" });

export function RelayGame({ questions, teams: propTeams, onUpdateScore: onRealScore, onEnd, forceFinalRef, serializeStateRef, initialGameState, presetPhoneSession, onRequestPhoneSession }: GameProps) {
  // One team: two computer players take their turns too. Everything below reads `teams` (the team and those two), not `propTeams`.
  const { teams, updateScore, isSolo, isRival } = useRivals(propTeams, onRealScore);
  const resumed = useRef(validateRelaySnapshot(initialGameState, teams.length)).current;

  const [phase, setPhase] = useState<Phase>(resumed ? "ready" : "welcome");
  // The word on the big screen is hidden at the start of EVERY turn, until the teacher taps: the next student may still be
  // looking. Holds the turn (turnSeq) it was opened for, so the next turn is hidden again by itself.
  const [wordOpenFor, setWordOpenFor] = useState<number | null>(null);

  // "Play on Phones" — available whenever there's more than one team. Each phone is one PERSON:
  // several phones can join the same team, and the screen rotates which one is the asker.
  const [inputMode, setInputMode] = useState<"screen" | "phone">(presetPhoneSession ? "phone" : "screen");
  // Must track presetPhoneSession the same way inputMode above does — see OrderUpGame.tsx's own
  // copy of this comment for the full bug: a teacher continuing a class-level phone session into
  // this game never saw the "qr" step (where the playStyle toggle below lives), so it silently
  // stranded on "together" with no way to switch to "Take turns."
  const [introStep, setIntroStep] = useState<"setup" | "qr">(presetPhoneSession ? "qr" : "setup");
  const [sessionCode, setSessionCode] = useState<string | null>(presetPhoneSession?.code ?? null);
  const [connectedTeamIds, setConnectedTeamIds] = useState<Set<string | number>>(new Set());
  // Connected phone (device) ids per team, in the order each was first seen — stable, so the asker
  // rotation doesn't reshuffle when someone reconnects. Only phones that report a deviceId appear.
  const [connectedByTeam, setConnectedByTeam] = useState<Record<string, string[]>>({});
  // Every phone ever seen per team this session, same order as deviceRosterRef (connected or not) —
  // the "together" asker rotation runs through this (see rotationList).
  const [knownByTeam, setKnownByTeam] = useState<Record<string, string[]>>({});
  const deviceRosterRef = useRef<Record<string, string[]>>({});
  // Each team's current asker (a device id). Falls back to the first connected phone whenever the
  // stored one isn't connected any more.
  const [askerByTeam, setAskerByTeam] = useState<Record<string, string>>({});
  // See PlayStyle. Defaults to "together" (the teacher's preferred phone mode); only ever takes
  // effect in phone mode with 2+ real teams — `together` below is the one flag everything reads.
  const [playStyle, setPlayStyle] = useState<PlayStyle>(() => resumed?.playStyle ?? "together");
  const together = inputMode === "phone" && playStyle === "together" && !isSolo;
  // "together" only: each team's own phase ("asking" until it guesses or runs out, then "reveal"
  // until one of its phones taps Next) and the reveal card it's showing. A team with no entry is
  // asking; a finished team out of its reveal is "done" (see teamPhaseOf).
  const [teamPhaseByTeam, setTeamPhaseByTeam] = useState<Record<string, "asking" | "reveal">>({});
  const [revealByTeam, setRevealByTeam] = useState<Record<string, TeamReveal>>({});
  const channelRef = useRef<RealtimeChannel | null>(null);

  useEffect(() => {
    if (phase === "final") { playSound("roundComplete"); stopMusic(); }
  }, [phase]);
  useEffect(() => {
    setMusicGame("relay");
    return () => setMusicGame(null);
  }, []);
  // Welcome screen rides the shared gameplay track; play switches to "tension" so a different
  // track starts when the game actually begins (same idiom as Hot Seat / Bounty Board).
  useEffect(() => {
    if (phase !== "welcome" && phase !== "final") setMusicContext("tension");
    return () => setMusicContext("gameplay");
  }, [phase === "welcome" || phase === "final"]);

  useEffect(() => {
    if (!forceFinalRef) return;
    forceFinalRef.current = phase === "final" ? null : () => { setPhase("final"); return true; };
    return () => { if (forceFinalRef) forceFinalRef.current = null; };
  }, [forceFinalRef, phase]);

  // The teacher's manual fallback — used directly for screen mode (there's no device count to read
  // instead), and as a placeholder for phone mode before kickoff locks in the real per-team counts.
  const [peoplePerTeam, setPeoplePerTeam] = useState(() => resumed?.peoplePerTeam ?? 1);
  // Each team's ACTUAL people count for this game, keyed by team id — null until kickoff ("Let's
  // Play!"), which fills it in: for phone mode, each team's count is how many distinct phones
  // actually joined it (so an uneven class — 1 phone on Red, 3 on Blue — just works, nobody has to
  // type a number that doesn't match reality); for screen mode, every team gets the manual
  // peoplePerTeam value, same as before. Locked once at kickoff and never recalculated afterward, so
  // a phone disconnecting/reconnecting mid-game can't quietly change a team's turn budget.
  const [lockedPeoplePerTeamByTeam, setLockedPeoplePerTeamByTeam] = useState<Record<string, number> | null>(
    () => resumed?.peoplePerTeamByTeam ?? null
  );
  const peoplePerTeamFor = (teamKey: string): number => lockedPeoplePerTeamByTeam?.[teamKey] ?? peoplePerTeam;
  // How many full laps through that roster to play before the game ends — same picker idiom as
  // peoplePerTeam. Without this a team was permanently done the moment its own roster had each had
  // one turn (one word per person, ever, then sit out the rest of the game) — far too short,
  // especially a solo team's default "1 person per team", which used to mean a one-word game.
  // Defaults to 3, matching Hot Seat's own fixed TOTAL_ROUNDS.
  const [roundsCount, setRoundsCount] = useState(() => resumed?.roundsCount ?? 3);
  // A team's lifetime turn budget: every person on ITS OWN roster, repeated for roundsCount laps —
  // replaces the old flat peoplePerTeam cap everywhere a team's "am I finished" check used it. Per
  // team now, not a single shared number, since peoplePerTeamFor can differ by team.
  const totalTurnsForTeam = (teamKey: string): number => peoplePerTeamFor(teamKey) * roundsCount;
  // How many questions the person in `slot` gets — 0 once the slot is past that team's lifetime budget.
  const questionsForSlot = (teamKey: string, slot: number): number => (slot >= totalTurnsForTeam(teamKey) ? 0 : QUESTIONS_PER_PERSON);
  const [difficulty, setDifficulty] = useState<Difficulty>(() => resumed?.difficulty ?? "medium");
  const [teamIndex, setTeamIndex] = useState(() => resumed?.teamIndex ?? 0);
  // Bumped once per resolveTurn call — see the CPU turn effect's own comment for why this exists
  // (phase alone isn't always enough to detect a genuinely new CPU turn).
  const [turnSeq, setTurnSeq] = useState(0);
  // Cumulative turns a team has used across its whole game (NOT reset at a round boundary) — a
  // team is finished once this reaches totalTurnsForTeam(key). The current person within the
  // current round is slot % peoplePerTeamFor(key); the current round is
  // Math.floor(slot / peoplePerTeamFor(key)). Replaces the old single global roundIndex, which
  // tracked one shared budget for the whole team regardless of how many people were on it.
  const [slotIndexByTeam, setSlotIndexByTeam] = useState<Record<string, number>>(() => resumed?.slotIndexByTeam ?? {});
  // How many of the CURRENT slot's own questions (see questionsForSlot) have been used — always starts fresh on
  // resume (same "don't try to restore exact mid-word progress" philosophy as the original
  // snapshot not restoring the exact hidden words that were live when saved).
  const [questionsUsedByTeam, setQuestionsUsedByTeam] = useState<Record<string, number>>({});
  // True for a team whose current slot hasn't had its "someone new, get ready" beat shown yet —
  // set whenever a slot advances (a guess, or running out of questions), cleared the moment that
  // team's next turn actually starts. Every team starts true (their very first person still needs
  // to physically come up) — except the resumed team itself: resume lands `phase` on "ready"
  // directly (below), bypassing goToNextTeam (the normal place this flag gets consumed), so it's
  // cleared here instead — otherwise this same team's NEXT turn would show "get ready" again for
  // no reason once the rotation cycles back to it.
  const [needsReadyByTeam, setNeedsReadyByTeam] = useState<Record<string, boolean>>(() => {
    const initial = Object.fromEntries(teams.map(t => [String(t.id), true]));
    if (resumed) initial[String(teams[resumed.teamIndex]?.id)] = false;
    return initial;
  });
  const [wordsByTeam, setWordsByTeam] = useState<Record<string | number, number>>(() => resumed?.wordsByTeam ?? {});
  // Points per team (the ranking), separate from words guessed now that a word's value depends on
  // how fast it was guessed.
  const [pointsByTeam, setPointsByTeam] = useState<Record<string | number, number>>(() => resumed?.pointsByTeam ?? {});
  const [showWordList, setShowWordList] = useState(false);
  // The word a team just finished with, shown on the reveal card — teamWords already holds their NEXT word.
  const [revealWord, setRevealWord] = useState("");
  // What the reveal card is announcing: a guess (with the points it earned) or a person running out
  // of questions, and whether that was the team's LAST person — in which case the team is done and
  // everyone on it sits down instead of "someone new takes over".
  const [revealInfo, setRevealInfo] = useState<{ kind: "guessed" | "outOfQuestions"; points: number; teamFinished: boolean }>({ kind: "guessed", points: 0, teamFinished: false });

  // The word pool and its shuffled deck (every word once per lap, reshuffled when exhausted, no repeat
  // across a lap boundary) live in the shared hook, along with the teacher's own-words mode — see
  // hooks/useWordDeck.ts.
  const topics = useMemo(() => relayTopics(questions), [questions]);
  const { words, customWords, drawWord, applyCustomWords, resetToTopicWords } = useWordDeck(questions, resumed?.customWords, list => mixTopics(list, topics));
  // More than one topic: a word's own topic, and only that topic's words, are shown (lib/relay.ts).
  const manyTopics = !customWords && topics.ids.length > 1;
  const topicName = (id: string) => TOPIC_OPTIONS.find(o => o.value === id)?.label ?? id;
  const topicFor = (word: string) => (manyTopics ? topics.topicOf.get(word.toLowerCase()) : undefined);
  const possibleWords = (word: string) => topics.wordsOf.get(topicFor(word) ?? "") ?? words;
  const topicLabel = (word: string) => { const id = topicFor(word); return id ? topicName(id) : undefined; };

  useEffect(() => {
    if (!serializeStateRef) return;
    serializeStateRef.current = (): RelaySnapshot => ({
      teamIndex, slotIndexByTeam, wordsByTeam, pointsByTeam, peoplePerTeam,
      peoplePerTeamByTeam: lockedPeoplePerTeamByTeam ?? undefined, roundsCount, difficulty, customWords, playStyle,
    });
    return () => { if (serializeStateRef) serializeStateRef.current = null; };
  }, [serializeStateRef, teamIndex, slotIndexByTeam, wordsByTeam, pointsByTeam, peoplePerTeam, lockedPeoplePerTeamByTeam, roundsCount, difficulty, customWords, playStyle]);

  // Every real team has its own hidden word at all times — the CPU never does (see cpuTurnEffect
  // below), so it's drawn from propTeams, not the CPU-augmented `teams`, to avoid burning a real
  // deck word on a word nobody will ever see.
  const [teamWords, setTeamWords] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    if (words.length > 0) propTeams.forEach(t => { initial[String(t.id)] = drawWord(); });
    return initial;
  });

  // Applied from the welcome screen (nothing has been played yet): swap the pool, then re-deal every
  // real team a hidden word from the new list (never the CPU — see teamWords' own init above).
  const redealTeamWords = () => {
    const fresh: Record<string, string> = {};
    propTeams.forEach(t => { fresh[String(t.id)] = drawWord(); });
    setTeamWords(fresh);
  };
  const handleApplyCustomWords = (list: string[]) => {
    applyCustomWords(list);
    redealTeamWords();
  };
  const handleResetWords = () => {
    resetToTopicWords();
    redealTeamWords();
  };

  // Question ideas and crossed-out words, per team (lib/relay.ts). Not saved: a resumed game starts with new words.
  const [helpBook, setHelpBook] = useState<RelayHelpBook>(() => new Map());
  useEffect(() => {
    let gone = false;
    loadRelayHelp(questions).then(book => { if (!gone) setHelpBook(book); }).catch(() => { /* the game works without ideas */ });
    return () => { gone = true; };
  }, [questions]);
  const [notesByTeam, setNotesByTeam] = useState<Record<string, RelayNotes>>({});
  // The turn and the word: notes about another word are never shown.
  const notesFor = (key: string, all = notesByTeam): RelayNotes => {
    const of = `${slotIndexByTeam[key] ?? 0}|${teamWords[key] ?? ""}`;
    return all[key]?.of === of ? all[key] : noNotes(of);
  };
  const updateNotes = (key: string, change: (n: RelayNotes) => RelayNotes) => setNotesByTeam(prev => ({ ...prev, [key]: change(notesFor(key, prev)) }));
  const helpFor = (key: string): RelayHelpState => {
    const word = teamWords[key] ?? "", notes = notesFor(key), answer = customWords ? null : pickedAnswer(word, notes, helpBook);
    return {
      ideas: customWords ? [] : questionIdeas(word, notes, helpBook), picked: answer?.question ?? null, answer: answer?.answer ?? null,
      crossed: crossedOut(word, notes, possibleWords(word), customWords ? new Map() : helpBook),
    };
  };
  const pickIdea = (key: string, text: string | null) => { if (!text || helpFor(key).ideas.includes(text)) updateNotes(key, n => ({ ...n, picked: text })); };
  const toggleCross = (key: string, word: string) => {
    if (!words.includes(word)) return;
    const now = helpFor(key).crossed.includes(word);
    updateNotes(key, n => ({ ...n, crossed: { ...n.crossed, [word]: !now } }));
  };
  // The chosen question was asked and answered: now its words can be crossed out.
  const noteAsked = (key: string) => updateNotes(key, n => (n.picked ? { ...n, asked: [...n.asked, n.picked], picked: null } : n));

  const currentTeam = teams[teamIndex];
  const currentKey = String(currentTeam?.id);
  const wordHidden = wordOpenFor !== turnSeq;
  const isCpuTurn = !!currentTeam && isRival(currentTeam.id);
  const isTeamFinished = (teamKey: string) => (slotIndexByTeam[teamKey] ?? 0) >= totalTurnsForTeam(teamKey);
  const allTeamsFinished = teams.every(t => isTeamFinished(String(t.id)));
  // Whether the CURRENT reveal is a team completing a full lap (finishing this round and looping
  // back to person 1 with a fresh word) rather than an ordinary "next person" swap — with that
  // team's own peoplePerTeamFor === 1 this is every non-finishing reveal, since there's only ever
  // one person to loop back to. Drives both the screen's own reveal message and the phones' (never
  // say "someone new" when it's actually the same person starting their next round).
  const currentPeoplePerTeam = peoplePerTeamFor(currentKey);
  const revealStartsNewRound = !revealInfo.teamFinished && currentPeoplePerTeam > 0 && (slotIndexByTeam[currentKey] ?? 0) % currentPeoplePerTeam === 0;

  // --- Who is asking, and who answers (phone mode) ---
  // Who the asker rotation runs through. "turns": only currently-connected phones (unchanged).
  // "together": every phone EVER seen on that team, connected or not — so a phone whose screen
  // locks mid-word doesn't hand the asker role to a teammate who has already seen the word (and on
  // a 2-phone team, leave nobody holding the buttons). The asker doesn't need their phone at all to
  // ask out loud, so a sleeping asker phone is harmless; the team's other phones keep the controls.
  const rotationList = (teamKey: string): string[] =>
    together ? (knownByTeam[teamKey] ?? []) : (connectedByTeam[teamKey] ?? []);
  const rotatedDevices = (teamKey: string): string[] => {
    const list = rotationList(teamKey);
    const stored = askerByTeam[teamKey];
    const at = stored ? list.indexOf(stored) : 0;
    return at <= 0 ? list : [...list.slice(at), ...list.slice(0, at)];
  };
  const teamDevices = connectedByTeam[currentKey] ?? [];
  const askerDeviceId = inputMode === "phone" ? (rotatedDevices(currentKey)[0] ?? null) : null;
  const allDevices = Object.values(connectedByTeam).flat();
  const otherDevices = allDevices.filter(d => !teamDevices.includes(d));
  // Every connected phone except the asker's can WATCH the word — other teams get to follow along
  // while they wait their own turn (teacher feedback), not just stare at a placeholder.
  const wordVisibleDeviceIds = inputMode === "phone" ? allDevices.filter(d => d !== askerDeviceId) : [];
  // Answerers are the narrower subset that also holds the controls: the asking team's other
  // phones, or — if there are none (a one-phone team, or every team is a single student) —
  // everyone else's phones. During the reveal the whole guessing team can move things along. A
  // rival team can watch (wordVisibleDeviceIds) without being the one who decides whether THIS
  // team's guess counts, which is why answerers stay team-scoped even though word visibility
  // doesn't. With no answerer phone connected at all, the teacher can show the word on the screen,
  // which then holds the controls instead (never by itself: see useWordOnScreen).
  let answererDeviceIds: string[] = [];
  if (inputMode === "phone") {
    const own = phase === "reveal" ? teamDevices : teamDevices.filter(d => d !== askerDeviceId);
    answererDeviceIds = own.length > 0 ? own : otherDevices;
  }
  const noAnswerPhone = inputMode === "phone" && answererDeviceIds.length === 0;
  const wordOnScreen = useWordOnScreen(noAnswerPhone, `${currentKey}|${slotIndexByTeam[currentKey] ?? 0}|${teamWords[currentKey] ?? ""}`);
  const screenShowsWord = inputMode !== "phone" || wordOnScreen.shown;
  const phoneFlow = inputMode === "phone" && allDevices.length > 0;

  // How many of the CURRENT slot's own questions a team has left — 0 once that team is finished.
  const questionsLeftFor = (teamI: number) => {
    const key = String(teams[teamI]?.id);
    if (isTeamFinished(key)) return 0;
    return Math.max(0, questionsForSlot(key, slotIndexByTeam[key] ?? 0) - (questionsUsedByTeam[key] ?? 0));
  };

  // Plain refs (never React state) the phone broadcast handler below guards phone taps against —
  // bumped synchronously inside the very function that performs each transition, so by the time a
  // second, near-simultaneous tap for the SAME already-resolved turn is processed, the ref has
  // already moved on. This is race-free regardless of whether React has re-rendered yet: unlike
  // `liveRef` (refreshed only by a useEffect AFTER a render commits), reading `.current` on a plain
  // ref always gets the value as of right now, and JS runs one broadcast handler to completion
  // before the next one starts. Replaces the old wall-clock debounce + teamPhaseOf()/stampOf()
  // staleness-prone guard, which could let two taps both land on the same turn if they arrived
  // close enough together that React hadn't yet re-rendered between them (see CLAUDE.md's "Known
  // pending bug — Word Relay can skip a person in the asking order"). `phoneActionSeqRef` is for
  // "turns" mode (one shared turn); `phoneActionSeqByTeamRef` is for "together" mode (one per team).
  const phoneActionSeqRef = useRef(0);
  const phoneActionSeqByTeamRef = useRef<Record<string, number>>({});
  const bumpTeamSeq = (key: string) => {
    phoneActionSeqByTeamRef.current = { ...phoneActionSeqByTeamRef.current, [key]: (phoneActionSeqByTeamRef.current[key] ?? 0) + 1 };
  };

  // --- Turn actions ---
  const advanceAskerFor = (teamKey: string) => {
    const list = rotationList(teamKey);
    if (list.length === 0) return;
    const current = rotatedDevices(teamKey)[0];
    const next = list[(list.indexOf(current) + 1) % list.length];
    setAskerByTeam(prev => ({ ...prev, [teamKey]: next }));
  };

  // Finds the next team still short of totalTurnsPerTeam, cycling from just after `fromIndex` —
  // skips any team that's already used up its full lifetime turn budget. Returns -1 once every team
  // is done.
  const findNextActiveTeamIndex = (fromIndex: number, slotIndexSnapshot: Record<string, number>): number => {
    for (let step = 1; step <= teams.length; step++) {
      const idx = (fromIndex + step) % teams.length;
      const key = String(teams[idx].id);
      if ((slotIndexSnapshot[key] ?? 0) < totalTurnsForTeam(key)) return idx;
    }
    return -1;
  };

  // Picks who goes next and whether they need the "someone new, get ready" beat — called with the
  // JUST-UPDATED slot/ready snapshots (not the outer state, which may not have committed yet within
  // the same call — see markMissed) so it never reads stale data about the team it's about to hand
  // off to.
  const goToNextTeam = (slotIndexSnapshot: Record<string, number>, needsReadySnapshot: Record<string, boolean>) => {
    const nextIdx = findNextActiveTeamIndex(teamIndex, slotIndexSnapshot);
    if (nextIdx === -1) { setPhase("final"); return; }
    setTeamIndex(nextIdx);
    const nextKey = String(teams[nextIdx].id);
    const nextNeedsReady = needsReadySnapshot[nextKey] ?? true;
    // One-shot: consume the flag the moment we act on it, so the SAME person's later turns (no
    // further swap in between) never show "get ready" again.
    if (nextNeedsReady) setNeedsReadyByTeam(prev => ({ ...prev, [nextKey]: false }));
    // CPU never gets the human "send someone up" beat — it has no one to send.
    const skipToAsking = phoneFlow || isRival(teams[nextIdx].id) || !nextNeedsReady;
    setPhase(skipToAsking ? "asking" : "ready");
  };

  // The shared resolution for both a guess and a miss — reused as-is for the CPU's own silent turn
  // (see cpuTurnEffect below), so a CPU "question" goes through exactly the same slot/budget
  // bookkeeping a human one does.
  const resolveTurn = (guessed: boolean) => {
    if (!currentTeam) return;
    // Every resolution bumps this, unconditionally — the CPU turn effect below depends on it
    // instead of (only) `phase`, because when the CPU is the only team left active, `phase` cycles
    // straight back to the same "asking" string every time (no human turn in between to visit a
    // different value), which React's dependency comparison would otherwise see as "unchanged" and
    // never re-fire the effect for the CPU's next turn.
    setTurnSeq(s => s + 1);
    // A SEPARATE, synchronous ref (not React state) the phone broadcast handler guards on — see
    // phoneActionSeqRef's own comment below for why this one has to be a ref, not setState.
    phoneActionSeqRef.current += 1;
    const key = currentKey;
    const prevSlot = slotIndexByTeam[key] ?? 0;
    let newSlot = prevSlot;
    let newUsed = questionsUsedByTeam[key] ?? 0;
    let swapped = false;
    let exhausted = false;
    const budget = questionsForSlot(key, prevSlot);

    if (guessed) {
      // The guess happens during question (questions used so far + 1) — earlier = more points.
      const points = guessPoints(newUsed + 1, budget);
      updateScore(currentTeam.id, points);
      setWordsByTeam(prev => ({ ...prev, [currentTeam.id]: (prev[currentTeam.id] ?? 0) + 1 }));
      setPointsByTeam(prev => ({ ...prev, [currentTeam.id]: (prev[currentTeam.id] ?? 0) + points }));
      playSound("relay");
      setRevealWord(teamWords[key] ?? "");
      setRevealInfo({ kind: "guessed", points, teamFinished: prevSlot + 1 >= totalTurnsForTeam(key) });
      newSlot = prevSlot + 1;
      newUsed = 0;
      swapped = true;
    } else {
      noteAsked(key);
      newUsed += 1;
      // Ran out of this person's own share without guessing — a safety valve so one stuck word can't
      // stall this team's slot forever; the next teammate takes over instead.
      if (newUsed >= budget) { newSlot = prevSlot + 1; newUsed = 0; swapped = true; exhausted = true; }
    }

    const nextSlotIndexByTeam = { ...slotIndexByTeam, [key]: newSlot };
    const nextNeedsReadyByTeam = swapped ? { ...needsReadyByTeam, [key]: true } : needsReadyByTeam;

    setSlotIndexByTeam(nextSlotIndexByTeam);
    setQuestionsUsedByTeam(prev => ({ ...prev, [key]: newUsed }));
    if (swapped) {
      setNeedsReadyByTeam(nextNeedsReadyByTeam);
      if (newSlot < totalTurnsForTeam(key) && !isRival(key)) {
        const fresh = drawWord();
        setTeamWords(prev => ({ ...prev, [key]: fresh }));
      }
      advanceAskerFor(key);
    }

    if (guessed) { setPhase("reveal"); return; }
    // A person running out of questions gets the same reveal beat a guess does (the word, plus
    // "swap" or — for a team's last person — "everyone sit down"). Without it a team's final person
    // just kept standing at the front while the game silently moved on without them. Skipped for the
    // CPU, which has no one standing at the front and no real word to show.
    if (exhausted && !isCpuTurn) {
      setRevealWord(teamWords[key] ?? "");
      setRevealInfo({ kind: "outOfQuestions", points: 0, teamFinished: newSlot >= totalTurnsForTeam(key) });
      setPhase("reveal");
      return;
    }
    // An ordinary question hands off to the next team immediately, same round-robin as always.
    goToNextTeam(nextSlotIndexByTeam, nextNeedsReadyByTeam);
  };

  const markGuessed = () => resolveTurn(true);
  const markMissed = () => resolveTurn(false);
  const changeWord = () => {
    phoneActionSeqRef.current += 1;
    const fresh = drawWord();
    setTeamWords(prev => ({ ...prev, [currentKey]: fresh }));
  };
  // Runs on a later render (after markGuessed's own updates have fully committed), so reading the
  // outer slotIndexByTeam/needsReadyByTeam state directly here is safe.
  const continueFromReveal = () => { phoneActionSeqRef.current += 1; goToNextTeam(slotIndexByTeam, needsReadyByTeam); };

  // --- "together" mode (see PlayStyle): every team runs its own word at once ---
  // Same slot/budget/points bookkeeping as resolveTurn, but for ONE team, with no turn hand-off:
  // a question just uses one up, and a guess (or running out) puts only that team into its own
  // reveal while every other team keeps going. Every write is a functional per-team merge, because
  // two different teams' phones can tap within the same render — a whole-object write built from
  // this render's state would silently undo the other team's update.
  const teamPhaseOf = (key: string): "asking" | "reveal" | "done" => {
    if (teamPhaseByTeam[key] === "reveal") return "reveal";
    return isTeamFinished(key) ? "done" : "asking";
  };
  const resolveTogether = (key: string, guessed: boolean) => {
    const team = teams.find(t => String(t.id) === key);
    if (!team || teamPhaseOf(key) !== "asking") return;
    bumpTeamSeq(key);
    const prevSlot = slotIndexByTeam[key] ?? 0;
    const used = questionsUsedByTeam[key] ?? 0;
    const budget = questionsForSlot(key, prevSlot);
    let points = 0;
    if (guessed) {
      points = guessPoints(used + 1, budget);
      updateScore(team.id, points);
      setWordsByTeam(prev => ({ ...prev, [team.id]: (prev[team.id] ?? 0) + 1 }));
      setPointsByTeam(prev => ({ ...prev, [team.id]: (prev[team.id] ?? 0) + points }));
      playSound("relay");
    }
    if (!guessed) noteAsked(key);
    const newUsed = guessed ? 0 : used + 1;
    if (!guessed && newUsed < budget) {
      setQuestionsUsedByTeam(prev => ({ ...prev, [key]: newUsed }));
      return;
    }
    const newSlot = prevSlot + 1;
    const teamFinished = newSlot >= totalTurnsForTeam(key);
    const ppt = peoplePerTeamFor(key);
    setRevealByTeam(prev => ({ ...prev, [key]: {
      word: teamWords[key] ?? "", kind: guessed ? "guessed" : "outOfQuestions", points, teamFinished,
      startsNewRound: !teamFinished && ppt > 0 && newSlot % ppt === 0,
    } }));
    setSlotIndexByTeam(prev => ({ ...prev, [key]: newSlot }));
    setQuestionsUsedByTeam(prev => ({ ...prev, [key]: 0 }));
    if (!teamFinished) {
      const fresh = drawWord();
      setTeamWords(prev => ({ ...prev, [key]: fresh }));
    }
    advanceAskerFor(key);
    setTeamPhaseByTeam(prev => ({ ...prev, [key]: "reveal" }));
  };
  const continueTogether = (key: string) => {
    if (teamPhaseOf(key) !== "reveal") return;
    bumpTeamSeq(key);
    setTeamPhaseByTeam(prev => ({ ...prev, [key]: "asking" }));
  };
  const changeWordFor = (key: string) => {
    if (teamPhaseOf(key) !== "asking") return;
    bumpTeamSeq(key);
    const fresh = drawWord();
    setTeamWords(prev => ({ ...prev, [key]: fresh }));
  };
  // The game ends once every team is finished AND has tapped through its own last reveal (so the
  // last team still gets to see its final word before the results take over the screen).
  const everyTeamDone = together && teams.every(t => teamPhaseOf(String(t.id)) === "done");
  useEffect(() => {
    if (everyTeamDone && (phase === "asking" || phase === "ready")) setPhase("final");
  }, [everyTeamDone, phase]);

  // The CPU never actually asks anything — same house rule as every other CPU integration in this
  // codebase (there's no legitimate question for it to ask, so it doesn't pretend to). Its "turn"
  // is a hidden roll behind a short think delay, run through the exact same resolveTurn a human's
  // Guessed/Not yet click would use, so all the slot/budget bookkeeping stays identical either way.
  useEffect(() => {
    if (phase !== "asking" || !isCpuTurn) return;
    const timer = setTimeout(() => {
      resolveTurn(Math.random() < CPU_GUESS_CHANCE_BY_DIFFICULTY[difficulty]);
    }, isTeamFinished(String(propTeams[0].id)) ? CPU_ALONE_MS : CPU_THINK_MS_BY_DIFFICULTY[difficulty]);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, isCpuTurn, difficulty, turnSeq]);

  // A CPU guess still routes through the shared "reveal" phase for consistent bookkeeping, but
  // there's no word to show and no human to click "Next team" — it auto-continues instead.
  useEffect(() => {
    if (phase !== "reveal" || !isCpuTurn) return;
    const timer = setTimeout(() => continueFromReveal(), CPU_RESULT_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, isCpuTurn]);

  const wordForPayload = phase === "asking" ? (teamWords[currentKey] ?? "") : phase === "reveal" ? revealWord : "";

  const buildPayload = (): RelayStatePayload => {
    const mapped: RelayPhase = phase === "welcome" ? "lobby" : phase;
    const wordsOut: Record<string, number> = {};
    const leftOut: Record<string, number> = {};
    const countOut: Record<string, number> = {};
    const queueOut: Record<string, string[]> = {};
    const pointsOut: Record<string, number> = {};
    teams.forEach((t, i) => {
      const k = String(t.id);
      wordsOut[k] = wordsByTeam[t.id] ?? 0;
      pointsOut[k] = pointsByTeam[t.id] ?? 0;
      leftOut[k] = phase === "final" ? 0 : questionsLeftFor(i);
      countOut[k] = (connectedByTeam[k] ?? []).length;
      queueOut[k] = rotatedDevices(k);
    });
    const inPlay = phase === "ready" || phase === "asking" || phase === "reveal";
    return {
      phase: mapped,
      roster: teams.map(t => ({ id: t.id, name: t.name, color: t.color, mascot: t.mascot })),
      activeTeamId: inPlay && !together ? (currentTeam?.id ?? null) : null,
      askerDeviceId: inPlay && !together ? askerDeviceId : null,
      askerQueueByTeam: queueOut,
      wordVisibleDeviceIds: inPlay && !together ? wordVisibleDeviceIds : [],
      answererDeviceIds: inPlay && !together ? answererDeviceIds : [],
      // Always sent, not phase-gated — safe for anyone including the asker (see liveSession.ts),
      // and the pool itself doesn't change mid-game.
      wordPool: together ? words : possibleWords(teamWords[currentKey] ?? ""),
      topic: together ? undefined : topicLabel(teamWords[currentKey] ?? ""),
      currentWord: together ? "" : wordForPayload,
      screenShowsWord: together ? false : screenShowsWord,
      phoneCountByTeam: countOut,
      questionsLeftByTeam: leftOut,
      questionsPerTeam: QUESTIONS_PER_PERSON * totalTurnsForTeam(currentKey),
      wordsByTeam: wordsOut,
      pointsByTeam: pointsOut,
      revealKind: phase === "reveal" ? revealInfo.kind : undefined,
      revealPoints: phase === "reveal" ? revealInfo.points : undefined,
      revealTeamFinished: phase === "reveal" ? revealInfo.teamFinished : undefined,
      revealStartsNewRound: phase === "reveal" ? revealStartsNewRound : undefined,
      isSolo,
      allTeamsFinished,
      connectedTeamIds: Array.from(connectedTeamIds),
      playStyle: together ? "together" : "turns",
      byTeam: together ? buildByTeam() : undefined,
      turnSeq: phoneActionSeqRef.current,
      help: phase === "asking" && !together && !isCpuTurn ? helpFor(currentKey) : undefined,
      ts: Date.now(),
    };
  };
  function buildByTeam(): Record<string, RelayTeamState> {
    const out: Record<string, RelayTeamState> = {};
    const inPlay = phase === "ready" || phase === "asking";
    propTeams.forEach(t => {
      const key = String(t.id);
      const tPhase = teamPhaseOf(key);
      const reveal = revealByTeam[key];
      const slot = slotIndexByTeam[key] ?? 0;
      const budget = questionsForSlot(key, slot);
      const qNum = Math.min((questionsUsedByTeam[key] ?? 0) + 1, Math.max(budget, 1));
      out[key] = {
        phase: tPhase,
        askerDeviceId: inPlay ? (rotatedDevices(key)[0] ?? null) : null,
        word: !inPlay ? "" : tPhase === "asking" ? (teamWords[key] ?? "") : tPhase === "reveal" ? (reveal?.word ?? "") : "",
        questionNumber: qNum,
        questionBudget: budget,
        pointsIfGuessedNow: budget > 0 ? guessPoints(qNum, budget) : MIN_POINTS,
        revealKind: tPhase === "reveal" ? reveal?.kind : undefined,
        revealPoints: tPhase === "reveal" ? reveal?.points : undefined,
        revealTeamFinished: tPhase === "reveal" ? reveal?.teamFinished : undefined,
        revealStartsNewRound: tPhase === "reveal" ? reveal?.startsNewRound : undefined,
        help: inPlay && tPhase === "asking" ? helpFor(key) : undefined,
        wordPool: manyTopics && inPlay ? possibleWords(teamWords[key] ?? "") : undefined,
        topic: inPlay ? topicLabel(teamWords[key] ?? "") : undefined,
        seq: phoneActionSeqByTeamRef.current[key] ?? 0,
      };
    });
    return out;
  }

  // Refs the phone-mode channel reads synchronously, so opening/closing the realtime channel only
  // happens when phone mode itself toggles on/off, not on every state change — same pattern as every
  // other phone-mode game. Refreshed every render (no dependency array) so an incoming phone action
  // always calls the latest closure.
  const buildPayloadRef = useRef(buildPayload);
  const sendStateRef = useRef<(() => void) | null>(null);
  const liveRef = useRef({ phase, askerDeviceId, currentKey, isCpuTurn, pickIdea, toggleCross, answererDeviceIds, markGuessed, markMissed, changeWord, continueFromReveal, together, knownByTeam, teamPhaseOf, rotatedDevices, resolveTogether, continueTogether, changeWordFor });
  useEffect(() => {
    buildPayloadRef.current = buildPayload;
    liveRef.current = { phase, askerDeviceId, currentKey, isCpuTurn, pickIdea, toggleCross, answererDeviceIds, markGuessed, markMissed, changeWord, continueFromReveal, together, knownByTeam, teamPhaseOf, rotatedDevices, resolveTogether, continueTogether, changeWordFor };
  });

  useEffect(() => {
    if (inputMode !== "phone" || !sessionCode) return;
    const channel = openRelayChannel(sessionCode);
    channelRef.current = channel;

    const sendState = () => {
      channel.send({ type: "broadcast", event: "state", payload: buildPayloadRef.current() });
    };
    sendStateRef.current = sendState;

    channel.on("presence", { event: "sync" }, () => {
      const presenceState = channel.presenceState<{ teamId: string | number; deviceId?: string }>();
      const teamIds = new Set<string | number>();
      const live: Record<string, Set<string>> = {};
      Object.values(presenceState).forEach(entries => entries.forEach(entry => {
        teamIds.add(entry.teamId);
        if (!entry.deviceId) return;
        const key = String(entry.teamId);
        if (!live[key]) live[key] = new Set();
        live[key].add(entry.deviceId);
        if (!deviceRosterRef.current[key]) deviceRosterRef.current[key] = [];
        if (!deviceRosterRef.current[key].includes(entry.deviceId)) deviceRosterRef.current[key].push(entry.deviceId);
      }));
      const byTeam: Record<string, string[]> = {};
      Object.keys(deviceRosterRef.current).forEach(key => {
        byTeam[key] = deviceRosterRef.current[key].filter(id => live[key]?.has(id));
      });
      setConnectedTeamIds(teamIds);
      setConnectedByTeam(byTeam);
      setKnownByTeam(Object.fromEntries(Object.entries(deviceRosterRef.current).map(([k, v]) => [k, [...v]])));
    });

    // The only place phone input touches game logic — only a current answerer's phone is allowed
    // to act, then the exact same functions a screen click would call.
    channel.on("broadcast", { event: "action" }, ({ payload }) => {
      const action = payload as RelayActionPayload;
      const live = liveRef.current;
      if (live.together) {
        // Only a phone actually on the team it claims to act for; the asker (who can't see the
        // word) never judges their own guess, but anyone on the team can move past the reveal.
        const key = String(action.teamId);
        if (live.phase !== "asking" || !(live.knownByTeam[key] ?? []).includes(action.deviceId)) return;
        // Drop a tap that isn't for this team's CURRENT turn — see phoneActionSeqByTeamRef's own
        // comment for why a direct ref read (never liveRef) is what makes this race-free. A phone
        // still on an older build sends no seq, and is let through as before.
        if (action.seq !== undefined && action.seq !== (phoneActionSeqByTeamRef.current[key] ?? 0)) return;
        const tPhase = live.teamPhaseOf(key);
        const isAsker = live.rotatedDevices(key)[0] === action.deviceId;
        if (action.action === "guessed" && tPhase === "asking" && !isAsker) live.resolveTogether(key, true);
        else if (action.action === "missed" && tPhase === "asking" && !isAsker) live.resolveTogether(key, false);
        else if (action.action === "changeWord" && tPhase === "asking" && !isAsker) live.changeWordFor(key);
        else if (action.action === "next" && tPhase === "reveal") live.continueTogether(key);
        else if (action.action === "idea" && tPhase === "asking" && isAsker) live.pickIdea(key, action.text || null);
        else if (action.action === "cross" && tPhase === "asking" && isAsker) live.toggleCross(key, action.text ?? "");
        return;
      }
      if (action.action === "idea" || action.action === "cross") {
        if (live.phase !== "asking" || live.isCpuTurn || action.deviceId !== live.askerDeviceId) return;
        if (action.seq !== undefined && action.seq !== phoneActionSeqRef.current) return;
        if (action.action === "idea") live.pickIdea(live.currentKey, action.text || null);
        else live.toggleCross(live.currentKey, action.text ?? "");
        return;
      }
      if (!live.answererDeviceIds.includes(action.deviceId)) return;
      // Same race-free guard as above, for the single shared turn.
      if (action.seq !== undefined && action.seq !== phoneActionSeqRef.current) return;
      if (action.action === "guessed" && live.phase === "asking") live.markGuessed();
      else if (action.action === "missed" && live.phase === "asking") live.markMissed();
      else if (action.action === "changeWord" && live.phase === "asking") live.changeWord();
      else if (action.action === "next" && live.phase === "reveal") live.continueFromReveal();
    });

    channel.subscribe(status => {
      if (status === "SUBSCRIBED") sendState();
    });

    const interval = setInterval(sendState, 4000);

    return () => {
      clearInterval(interval);
      closeChannel(channel);
      channelRef.current = null;
      sendStateRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inputMode, sessionCode, teams]);

  useEffect(() => {
    sendStateRef.current?.();
  }, [notesByTeam, helpBook, phase, teamIndex, slotIndexByTeam, questionsUsedByTeam, teamWords, revealWord, revealInfo, connectedByTeam, askerByTeam, wordsByTeam, pointsByTeam, teamPhaseByTeam, revealByTeam, together]);

  useEffect(() => {
    if (phase === "final" && channelRef.current) {
      channelRef.current.send({ type: "broadcast", event: "ended", payload: {} });
    }
  }, [phase]);

  const [sessionIsClassLevel, setSessionIsClassLevel] = useState(!!presetPhoneSession);

  const handlePickPhoneMode = () => {
    setInputMode("phone");
    if (onRequestPhoneSession) {
      setSessionCode(onRequestPhoneSession());
      setSessionIsClassLevel(true);
    } else {
      setSessionCode(generateSessionCode());
      setSessionIsClassLevel(false);
    }
    setIntroStep("qr");
  };

  const buildJoinUrl = (code: string) =>
    sessionIsClassLevel
      ? `${window.location.origin}${window.location.pathname}?classJoin=${code}`
      : `${window.location.origin}${window.location.pathname}?join=${code}&game=relay`;

  const handlePickScreenMode = () => {
    setInputMode("screen");
    setIntroStep("setup");
    setSessionCode(null);
    setConnectedTeamIds(new Set());
    setConnectedByTeam({});
    setKnownByTeam({});
    deviceRosterRef.current = {};
  };

  const arenaStyle: React.CSSProperties = {
    margin: "-20px", padding: "20px", borderRadius: "20px", position: "relative", overflow: "hidden",
    background: "radial-gradient(ellipse at 50% -10%,#0F766E 0%,#134E4A 55%,#042F2E 100%)",
  };

  if (!currentTeam || words.length === 0) {
    return (
      <div style={{ ...arenaStyle, textAlign: "center", padding: "24px" }}>
        {STYLE_TAG}
        <div style={{ position: "relative", zIndex: 1 }}>
          <div style={{ fontWeight: "900", fontSize: "20px", color: "white", marginBottom: "10px" }}>Word Relay needs words to play.</div>
          <button onClick={onEnd} className="rl-btn" style={{ background: "#0D9488", color: "white", border: "3px solid #1A1A2E", borderRadius: "14px", padding: "12px 28px", fontWeight: "900", cursor: "pointer", boxShadow: "4px 4px 0 #1A1A2E" }}>End Game</button>
        </div>
      </div>
    );
  }

  const wordListToggle = (
    <div style={{ marginBottom: "18px" }}>
      <button onClick={() => setShowWordList(v => !v)} className="rl-btn" style={{ background: showWordList ? "#0F766E" : "rgba(255,255,255,0.08)", color: showWordList ? "white" : "#99F6E4", border: "2px solid #14B8A688", borderRadius: "10px", padding: "8px 20px", fontWeight: "800", cursor: "pointer", transition: "transform 0.15s ease" }}>
        {showWordList ? "Hide word list" : "Show all words"}
      </button>
      {showWordList && (
        <div style={{ background: "rgba(0,0,0,0.3)", border: "2px solid #14B8A655", borderRadius: "14px", padding: "16px", marginTop: "12px", textAlign: "left", display: "flex", flexWrap: "wrap", gap: "6px" }}>
          {(manyTopics ? topics.ids.map(id => ({ name: topicName(id), list: words.filter(w => topicFor(w) === id) })) : [{ name: "", list: words }]).flatMap(({ name, list }) => [
            name && <div key={name} style={{ flexBasis: "100%", color: "#FDE68A", fontWeight: "800", fontSize: "15px", marginTop: "4px" }}>{name}</div>,
            ...[...list].sort().map(word => (
            <span key={name + word} style={{ background: "rgba(20,184,166,0.18)", color: "#99F6E4", border: "1px solid #14B8A655", borderRadius: "6px", padding: "4px 10px", fontSize: "13px", fontWeight: "700" }}>{word}</span>
          ))])}
        </div>
      )}
    </div>
  );

  // Which real teams (never the CPU — it can't hold a phone) still have zero phones connected while
  // phone mode is selected — the "Let's Play!" gate right below the welcome screen's word list.
  const teamsWithoutAPhone = inputMode === "phone"
    ? propTeams.filter(t => (connectedByTeam[String(t.id)] ?? []).length === 0).map(t => t.name)
    : [];
  // "together" also needs a SECOND phone on every team — someone has to see the word and answer,
  // and the other teams are busy with their own words (see PlayStyle).
  const teamsNeedingSecondPhone = together
    ? propTeams.filter(t => (connectedByTeam[String(t.id)] ?? []).length === 1).map(t => t.name)
    : [];
  const startBlocked = teamsWithoutAPhone.length > 0 || teamsNeedingSecondPhone.length > 0;

  // How to Play video: shared/HowToPlayModal.tsx — if this welcome screen's rules change, the video (Desktop\classcade-videos) needs a re-make.
  if (phase === "welcome") {
    return (
      <div style={{ ...arenaStyle, textAlign: "center" }}>
        {STYLE_TAG}
        <div style={{ position: "relative", zIndex: 1 }}>
          <GameTitle icon="megaphone" name="Word Relay" colors={START_COLORS} />
          <GameSteps
            colors={START_COLORS}
            note={<>After each word, {isSolo ? "you get a new one" : "the next teammate takes a turn"}.{manyTopics && " Every word comes from one topic. Only that topic's words are shown."}</>}
            steps={[
              together
                ? { title: "Split up", body: "Every team plays at once. One person guesses. Teammates see the word on their phones." }
                : isSolo ? { title: "Get a word", body: "You have a secret word to find." }
                : inputMode === "phone" ? { title: "Get a word", body: "One person guesses. Teammates see the secret word on their phones." }
                : { title: "Come up", body: "One person from each team comes to the front. Each has a secret word to find." },
              { title: "Ask", body: together
                ? `Ask one yes/no question at a time. You get up to ${QUESTIONS_PER_PERSON}.`
                : `Ask one yes/no question. You get up to ${QUESTIONS_PER_PERSON}, one each turn.` },
              { title: "Guess once", body: `One guess after each question. Naming a word is a guess. Fewer questions, more points: ${MAX_POINTS} down to ${MIN_POINTS}.` },
            ]}
          />
          <HowToPlayBar gameId={GM.id} gameName={GM.name} gameIcon={GAME_ICONS[GM.id]} accentColor={GM.color} />
          <div style={{ display: "flex", gap: "10px", justifyContent: "center", flexWrap: "wrap", marginBottom: "18px" }}>
            {teams.map((t, i) => (
              <div key={t.id} style={{ background: t.color.dark, border: "2px solid #1A1A2E", boxShadow: "3px 3px 0 #1A1A2E", borderRadius: "14px", padding: "10px 18px", fontWeight: "800", fontSize: "14px", color: "white", display: "flex", alignItems: "center", gap: "6px" }}>
                {i + 1}. <TeamIcon team={t} color="white" /> {t.name}
              </div>
            ))}
          </div>

          {/* Always shown, even when a class-level session already exists (Class Check-In, or an
              earlier game's "Play on Phones") — a teacher choosing THIS game still needs the choice
              of Screen vs Phones for it specifically; picking Phones reuses the existing class-level
              code (see handlePickPhoneMode/ensurePhoneSession) rather than starting a new one.
              Available at any real team count, including true solo (one student, playing
              online/remotely) — the asker/answerer split below already handles a one-phone team
              (its own lone phone becomes the asker, and the teacher's screen falls back to holding
              the word and the controls since there's no second phone to be the answerer), the same
              fallback a one-phone team already needed for in-person play. */}
          <>
            {/* All the ways to play in ONE question that never disappears, so a teacher sees them all
                before choosing and can change their mind. "All at once" vs "Take turns" is PlayStyle;
                solo has nobody to play alongside, so it only gets one phone choice. */}
            <GameChoice
              question="How do you want to play?" colors={START_COLORS} helpId="start-where"
              value={inputMode === "screen" ? "screen" : isSolo ? "turns" : playStyle}
              onChange={id => {
                if (id === "screen") { handlePickScreenMode(); return; }
                if (!isSolo) setPlayStyle(id);
                if (introStep !== "qr") handlePickPhoneMode();
              }}
              choices={isSolo ? [
                { id: "screen", icon: "screen", title: "On this screen", body: "The teacher keeps track of the questions." },
                { id: "turns", icon: "phone", title: "On a phone", body: "The student plays from their own phone." },
              ] : [
                { id: "screen", icon: "screen", title: "On this screen", body: "One person from each team comes up. No phones." },
                { id: "together", icon: "bolt", title: "Phones: all at once", body: "Every team plays at the same time. 2 phones or more per team." },
                { id: "turns", icon: "phone", title: "Phones: take turns", body: "One question, then the next team. Choose this if every team is one student." },
              ]}
            />

              {introStep === "qr" && sessionCode && (() => {
                const joinUrl = buildJoinUrl(sessionCode);
                const phoneCountByTeam: Record<string, number> = {};
                // propTeams, not teams — the CPU can never hold a phone, so it must never show up
                // as something a real device could tap to "join as" (same pattern Bounty Board's
                // own PhoneJoinPanel call already uses).
                propTeams.forEach(t => { phoneCountByTeam[String(t.id)] = (connectedByTeam[String(t.id)] ?? []).length; });
                return (
                  <PhoneJoinPanel
                    sessionCode={sessionCode} joinUrl={joinUrl} teams={propTeams} connectedTeamIds={connectedTeamIds}
                    phoneCountByTeam={phoneCountByTeam}
                    accent="#5EEAD4" panelBg="linear-gradient(160deg,#0F766E,#022C22)" borderColor="#2DD4BF66"
                    footer={
                      <div style={{ fontSize: "14px", color: "#CCFBF1", lineHeight: 1.5 }}>
                        Every student can join. Uneven teams are fine.
                      </div>
                    }
                  />
                );
              })()}
          </>

          {/* Screen mode has no device data to count, so it stays a manual, uniform-across-teams
              picker — the teacher's own explicit call, applied to every team the same way. Phone
              mode skips this entirely (see the explainer below it): each team's real count comes
              from how many phones actually join it, so an uneven class never has to be forced into
              one shared number. */}
          {inputMode === "screen" && (
            <GameNumbers question={isSolo ? "How many people are playing?" : "How many people are on each team?"} options={[1, 2, 3, 4, 5, 6]} value={peoplePerTeam} onChange={setPeoplePerTeam} colors={START_COLORS} helpId="start-teams" />
          )}

          {/* How many full laps through that roster to play — without this a team was done for good
              the moment its own roster had each had one turn (one word per person, ever). Same
              picker idiom as peoplePerTeam, applied uniformly for the same reason. */}
          <GameNumbers
            question="How many rounds?" options={[1, 2, 3, 4, 5, 6]} value={roundsCount} onChange={setRoundsCount} colors={START_COLORS} helpId="start-length"
            note={inputMode === "phone"
              ? "Everyone on the team gets one word each round."
              : `Everyone gets one word each round: ${peoplePerTeam * roundsCount} word${peoplePerTeam * roundsCount === 1 ? "" : "s"} per team.`}
          />

          {/* The teacher's own words instead of the topic's — e.g. "which celebrity am I?" (see
              hooks/useWordDeck.ts). Only here on the one-time welcome screen, before anything has
              been played. Each real team gets its own word from the list — the CPU never does. */}
          <div data-help="start-words" style={{ maxWidth: "540px", margin: "0 auto" }}>
            <CustomWordsPanel
              theme={{ accent: "#5EEAD4", accentSolid: "#0D9488" }}
              teamCount={propTeams.length} tipBelow={Math.max(10, propTeams.length * 4)}
              active={customWords} onApply={handleApplyCustomWords} onReset={handleResetWords}
            />
          </div>

          {isSolo && (
            <GameChoice
              question="How good are the computer players?" colors={START_COLORS} helpId="start-difficulty"
              value={difficulty} onChange={setDifficulty}
              choices={[
                { id: "easy", title: "Easy", body: "They guess slowly." },
                { id: "medium", title: "Medium", body: "In between." },
                { id: "hard", title: "Hard", body: "They guess fast." },
              ]}
            />
          )}

          {wordListToggle}
          {/* Every real team needs at least one phone connected before phone mode can start — a team
              that never joined would otherwise silently lock in at 1 "phantom" person nobody is
              actually playing. Screen mode has no device data to check, so it's never gated. */}
          {teamsWithoutAPhone.length > 0 && (
            <div style={{ fontSize: "13px", color: "#FCA5A5", fontWeight: "700", marginBottom: "10px" }}>
              Waiting for a phone to join: {teamsWithoutAPhone.join(", ")}
            </div>
          )}
          {teamsNeedingSecondPhone.length > 0 && (
            <div style={{ fontSize: "13px", color: "#FDE68A", fontWeight: "700", marginBottom: "10px", maxWidth: "460px", marginLeft: "auto", marginRight: "auto", lineHeight: 1.5 }}>
              "All at once" needs a 2nd phone on: {teamsNeedingSecondPhone.join(", ")}. Or choose "Phones: take turns" above.
            </div>
          )}
          <button
            disabled={startBlocked}
            onClick={() => {
              if (startBlocked) return;
              // Consumes team 0's own needsReady flag right here, same as goToNextTeam does for
              // every later hand-off — otherwise this first team's SECOND turn (no swap in between)
              // would spuriously show "send someone up" again for the same person still standing.
              setNeedsReadyByTeam(prev => ({ ...prev, [currentKey]: false }));
              // Locks in each team's real people count for the whole game, right as it starts —
              // phone mode reads however many phones actually joined each team (every real team is
              // guaranteed at least 1 by the gate above); screen mode just uses the manual picker for
              // every team, same as before. Frozen here and never recalculated — late joiners aren't
              // what this (or any) game here is built for, so a disconnect/reconnect afterward never
              // changes a team's turn budget mid-game.
              const locked: Record<string, number> = {};
              propTeams.forEach(t => {
                const key = String(t.id);
                locked[key] = inputMode === "phone" ? Math.max(1, (connectedByTeam[key] ?? []).length) : peoplePerTeam;
              });
              // The computer players get as many turns as the one real team.
              if (isSolo) teams.slice(1).forEach(t => { locked[String(t.id)] = locked[String(propTeams[0].id)] ?? peoplePerTeam; });
              setLockedPeoplePerTeamByTeam(locked);
              setTeamPhaseByTeam({});
              setRevealByTeam({});
              setPhase(phoneFlow ? "asking" : "ready");
            }}
            className="rl-btn"
            style={{
              display: "inline-flex", alignItems: "center", gap: "8px", color: "white", border: "3px solid #1A1A2E",
              borderRadius: "16px", padding: "16px 48px", fontSize: "19px", fontWeight: "900",
              background: startBlocked ? "#134E4A" : "#0D9488",
              cursor: startBlocked ? "not-allowed" : "pointer",
              opacity: startBlocked ? 0.6 : 1,
              boxShadow: "6px 6px 0 #1A1A2E",
            }}
          >
            <Icon name="megaphone" size={20} /> Let's Play!
          </button>
        </div>
      </div>
    );
  }

  if (phase === "final") {
    const ranking = denseRank(teams, t => pointsByTeam[t.id] ?? 0).sort((a, b) => b.value - a.value);
    const winners = ranking.filter(r => r.rank === 0);
    const isTie = winners.length > 1;
    const headline = isTie
      ? `${winners.map(w => w.item.name).join(" & ")} tied for the most points!`
      : `${winners[0]?.item.name} scored the most points!`;
    return (
      <div style={{ ...arenaStyle, textAlign: "center" }}>
        {STYLE_TAG}
        <div style={{ position: "relative", zIndex: 1 }}>
          <div style={{ marginBottom: "6px" }}><Icon name="megaphone" size={44} color="#5EEAD4" /></div>
          <div style={{ fontWeight: "900", fontSize: "22px", color: "#5EEAD4", marginBottom: "16px" }}>{headline}</div>
          <div style={{ display: "grid", gridTemplateColumns: teamsGridCols(teams.length), gap: "10px", margin: "0 auto 20px", maxWidth: "760px" }}>
            {ranking.map(({ item: t, rank, value }) => (
              <div key={t.id} style={{ background: t.color.dark, border: "2px solid #1A1A2E", boxShadow: "4px 4px 0 #1A1A2E", borderRadius: "14px", padding: "12px" }}>
                <div><RankBadge rank={rank} size={22} /></div>
                <div style={{ fontWeight: "800", color: "white", fontSize: "14px", marginTop: "4px" }}><TeamIcon team={t} /> {t.name}</div>
                <div style={{ color: "#5EEAD4", fontWeight: "900", fontSize: "16px", marginTop: "4px" }}>{value} pts</div>
                <div style={{ fontSize: "11px", color: "#99F6E4", fontWeight: "700", marginTop: "4px" }}>{wordsByTeam[t.id] ?? 0} {wordsByTeam[t.id] === 1 ? "word" : "words"} guessed</div>
              </div>
            ))}
          </div>
          <button onClick={onEnd} className="rl-btn" style={{ display: "inline-flex", alignItems: "center", gap: "8px", background: "#0D9488", color: "white", border: "3px solid #1A1A2E", borderRadius: "14px", padding: "13px 34px", fontSize: "17px", fontWeight: "900", cursor: "pointer", boxShadow: "5px 5px 0 #1A1A2E" }}><Icon name="checkeredFlag" size={18} /> End Game</button>
        </div>
      </div>
    );
  }

  // "together" mode's screen: a live race board, one card per team, never showing a live word
  // (every asker in the room can see the screen). Each team's own state comes from its phones.
  if (together) {
    return (
      <div style={arenaStyle}>
        {STYLE_TAG}
        <style>{`@keyframes rlCardPop{0%{transform:scale(1)}40%{transform:scale(1.06)}100%{transform:scale(1)}}`}</style>
        {sessionCode && !presetPhoneSession && (
          <PhoneReconnectBadge
            sessionCode={sessionCode} joinUrl={buildJoinUrl(sessionCode)}
            teams={teams} connectedTeamIds={connectedTeamIds}
            phoneCountByTeam={Object.fromEntries(teams.map(t => [String(t.id), (connectedByTeam[String(t.id)] ?? []).length]))}
            accent="#5EEAD4" panelBg="linear-gradient(160deg,#0F766E,#022C22)" borderColor="#2DD4BF66"
          />
        )}
        <div style={{ position: "relative", zIndex: 1 }}>
          <div style={{ background: "#134E4A", border: "3px solid #1A1A2E", borderRadius: "14px", padding: "14px 16px", marginBottom: "16px", textAlign: "center", color: "white", boxShadow: "4px 4px 0 #1A1A2E" }}>
            <div style={{ fontWeight: "900", fontSize: "20px" }}>⚡ Every team at once!</div>
            <div style={{ fontWeight: "700", fontSize: "13px", opacity: 0.9, marginTop: "4px" }}>
              Huddle with your team — the words are on your phones, never on this screen.
            </div>
            {phase === "ready" && (
              <button onClick={() => setPhase("asking")} className="rl-btn" style={{ marginTop: "12px", background: "#0D9488", color: "white", border: "3px solid #1A1A2E", borderRadius: "14px", padding: "12px 30px", fontSize: "17px", fontWeight: "900", cursor: "pointer", boxShadow: "4px 4px 0 #1A1A2E" }}>Start!</button>
            )}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: teamsGridCols(teams.length), gap: "12px", marginBottom: "16px" }}>
            {teams.map(t => {
              const key = String(t.id);
              const tPhase = teamPhaseOf(key);
              const reveal = revealByTeam[key];
              const ppt = peoplePerTeamFor(key);
              const slot = slotIndexByTeam[key] ?? 0;
              const budget = questionsForSlot(key, slot);
              const qNum = Math.min((questionsUsedByTeam[key] ?? 0) + 1, Math.max(budget, 1));
              // Connected phones that can see the word (everyone but the asker) — 0 means nobody on the
              // team can answer or tap until a teammate wakes their phone or rejoins.
              const answerPhones = (connectedByTeam[key] ?? []).filter(d => d !== rotatedDevices(key)[0]).length;
              const guessedNow = tPhase === "reveal" && reveal?.kind === "guessed";
              const accent = tPhase === "done" ? "#64748B" : tPhase === "reveal" ? (guessedNow ? "#22C55E" : "#F59E0B") : "#1A1A2E";
              return (
                <div key={t.id} style={{
                  background: t.color.dark, border: `3px solid ${accent}`, borderRadius: "16px", padding: "14px 12px",
                  color: "white", textAlign: "center", boxShadow: "4px 4px 0 #1A1A2E", opacity: tPhase === "done" ? 0.65 : 1,
                  animation: guessedNow ? "rlCardPop 0.5s ease-out" : undefined,
                }}>
                  <div style={{ fontWeight: "900", fontSize: "16px" }}><TeamIcon team={t} color="white" /> {t.name}</div>
                  <div style={{ color: "#5EEAD4", fontWeight: "900", fontSize: "30px", lineHeight: 1.1, marginTop: "6px" }}>{pointsByTeam[t.id] ?? 0}</div>
                  <div style={{ fontSize: "11px", fontWeight: "800", opacity: 0.85 }}>points · {wordsByTeam[t.id] ?? 0} {wordsByTeam[t.id] === 1 ? "word" : "words"}</div>
                  <div style={{ background: "rgba(0,0,0,0.3)", borderRadius: "10px", padding: "8px", marginTop: "10px", fontSize: "13px", fontWeight: "800", minHeight: "40px", display: "flex", flexDirection: "column", justifyContent: "center" }}>
                    {tPhase === "done" && <>✅ Finished — sit down</>}
                    {tPhase === "reveal" && reveal && (guessedNow
                      ? <>🎉 Guessed “{reveal.word}”! <span style={{ color: "#86EFAC" }}>+{reveal.points}</span></>
                      : <>⏱️ Out of questions — it was “{reveal.word}”</>)}
                    {tPhase === "asking" && (
                      <>
                        {topicLabel(teamWords[key] ?? "") && <div style={{ color: "#FDE68A", fontSize: "15px", marginBottom: "3px" }}>Topic: {topicLabel(teamWords[key] ?? "")}</div>}
                        <div>🙋 Asking… question {qNum} of {budget}</div>
                        {(roundsCount > 1 || ppt > 1) && (
                          <div style={{ fontSize: "11px", opacity: 0.8, marginTop: "2px" }}>
                            {[roundsCount > 1 ? `Round ${Math.floor(slot / ppt) + 1} of ${roundsCount}` : "", ppt > 1 ? `Person ${(slot % ppt) + 1} of ${ppt}` : ""].filter(Boolean).join(" · ")}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                  {/* The teacher can press too: the team's phones do the same (whoever is first). */}
                  {tPhase === "asking" && phase === "asking" && (
                    <div style={{ marginTop: "10px" }}>
                      <RelayJudge key={`${slot}|${qNum}`} small points={guessPoints(qNum, budget)} onRight={() => resolveTogether(key, true)} onWrong={() => resolveTogether(key, false)} />
                    </div>
                  )}
                  {tPhase === "reveal" && reveal && (
                    <button onClick={() => continueTogether(key)} className="rl-btn" style={{ marginTop: "10px", width: "100%", minHeight: "48px", background: "#0D9488", color: "white", border: "3px solid #1A1A2E", borderRadius: "12px", fontSize: "15px", fontWeight: "900", cursor: "pointer", boxShadow: "3px 3px 0 #1A1A2E" }}>{reveal.teamFinished ? "Finish" : "Next word →"}</button>
                  )}
                  {tPhase !== "done" && answerPhones === 0 && (
                    <div style={{ fontSize: "11px", color: "#FDE68A", fontWeight: "800", marginTop: "8px" }}>⚠️ No teammate phone connected — wake a phone up or rejoin</div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Same filler the turn-based screen shows while phones hold the word: the possible words (with more than one
              topic every team has its own list, on its phones) and the question starters. */}
          <div style={{ background: "#022C22", border: "3px dashed #0D9488", borderRadius: "22px", padding: "18px", display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: "18px" }}>
            {!manyTopics && <div>
              <div style={{ fontSize: "11px", fontWeight: "800", color: "#5EEAD499", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "8px", textAlign: "center" }}>Possible words</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", justifyContent: "center", maxHeight: "220px", overflowY: "auto" }}>
                {[...words].sort().map((word, i) => (
                  <span key={`${word}-${i}`} style={{ background: "rgba(20,184,166,0.18)", color: "#99F6E4", border: "1px solid #14B8A655", borderRadius: "6px", padding: "4px 10px", fontSize: "13px", fontWeight: "700" }}>{word}</span>
                ))}
              </div>
            </div>}
            <div>
              <div style={{ fontSize: "11px", fontWeight: "800", color: "#5EEAD499", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "8px", textAlign: "center" }}>Question starters</div>
              <div style={{ display: "flex", flexDirection: "column", gap: "6px", maxHeight: "220px", overflowY: "auto" }}>
                {RELAY_QUESTION_STARTERS.map(q => (
                  <div key={q} style={{ background: "rgba(20,184,166,0.1)", color: "#CCFBF1", border: "1px solid #14B8A640", borderRadius: "8px", padding: "6px 10px", fontSize: "13px", fontWeight: "700", textAlign: "center" }}>{q}</div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const help = phase === "asking" && !isCpuTurn ? helpFor(currentKey) : null;
  const bigBtn = (bg: string, color = "white"): React.CSSProperties => ({
    background: bg, color, border: "3px solid #1A1A2E", borderRadius: "14px", padding: "16px", fontSize: "18px",
    fontWeight: "900", cursor: "pointer", boxShadow: "4px 4px 0 #1A1A2E",
  });

  const scoreStrip = (
    <div style={{ display: "flex", gap: "8px", justifyContent: "center", flexWrap: "wrap", marginTop: "16px" }}>
      {teams.map((t, i) => {
        const key = String(t.id);
        const finished = isTeamFinished(key);
        return (
          <div key={t.id} style={{ background: t.color.dark, border: `2px solid ${t.id === currentTeam.id ? "#5EEAD4" : "#1A1A2E"}`, borderRadius: "12px", padding: "8px 14px", color: "white", fontSize: "12px", fontWeight: "800", textAlign: "center", opacity: finished ? 0.6 : 1 }}>
            <div><TeamIcon team={t} color="white" /> {t.name}</div>
            <div style={{ color: "#5EEAD4", fontSize: "14px" }}>{pointsByTeam[t.id] ?? 0} pts</div>
            <div style={{ opacity: 0.85, fontWeight: "700" }}>{wordsByTeam[t.id] ?? 0} {wordsByTeam[t.id] === 1 ? "word" : "words"}</div>
            {!finished && (roundsCount > 1 || peoplePerTeamFor(key) > 1) && (() => {
              const ppt = peoplePerTeamFor(key);
              const raw = slotIndexByTeam[key] ?? 0;
              const parts: string[] = [];
              if (roundsCount > 1) parts.push(`Round ${Math.floor(raw / ppt) + 1} of ${roundsCount}`);
              if (ppt > 1) parts.push(`Person ${(raw % ppt) + 1} of ${ppt}`);
              return <div style={{ opacity: 0.85, fontWeight: "700" }}>{parts.join(" · ")}</div>;
            })()}
            <div style={{ opacity: 0.8, fontWeight: "700" }}>{finished ? "Finished — sitting down" : `${questionsLeftFor(i)} questions left`}</div>
          </div>
        );
      })}
    </div>
  );

  const askerLabel = inputMode === "phone" && askerDeviceId
    ? `Asker: phone ${teamDevices.indexOf(askerDeviceId) + 1} of ${teamDevices.length}`
    : null;
  const currentSlotRaw = slotIndexByTeam[currentKey] ?? 0;
  const currentPersonNumber = Math.min((currentSlotRaw % currentPeoplePerTeam) + 1, currentPeoplePerTeam);
  const currentRoundNumber = Math.min(Math.floor(currentSlotRaw / currentPeoplePerTeam) + 1, roundsCount);
  const currentBudget = questionsForSlot(currentKey, currentSlotRaw);
  const currentQuestionNumber = Math.min((questionsUsedByTeam[currentKey] ?? 0) + 1, Math.max(currentBudget, 1));
  // What a correct guess would earn right now — shown live on the button so the stakes are visible.
  const pointsIfGuessedNow = currentBudget > 0 ? guessPoints(currentQuestionNumber, currentBudget) : MIN_POINTS;
  const judge = (
    <RelayJudge
      key={turnSeq} points={pointsIfGuessedNow} onRight={markGuessed} onWrong={markMissed}
    />
  );

  return (
    <div style={arenaStyle}>
      {STYLE_TAG}
      {/* Suppressed for a Class Check-In sitting — the class-level badge (LessonGamesGenerator.tsx's
          renderClassCheckInBadge) is the only floating reconnect button shown then, and it's the
          only one pointing at the right (class, not per-game) join URL. */}
      {inputMode === "phone" && sessionCode && !presetPhoneSession && (
        <PhoneReconnectBadge
          sessionCode={sessionCode} joinUrl={buildJoinUrl(sessionCode)}
          teams={teams} connectedTeamIds={connectedTeamIds}
          phoneCountByTeam={Object.fromEntries(teams.map(t => [String(t.id), (connectedByTeam[String(t.id)] ?? []).length]))}
          accent="#5EEAD4" panelBg="linear-gradient(160deg,#0F766E,#022C22)" borderColor="#2DD4BF66"
        />
      )}
      <div style={{ position: "relative", zIndex: 1 }}>
        <div style={{ background: "#134E4A", border: "3px solid #1A1A2E", borderRadius: "14px", padding: "14px 16px", marginBottom: "16px", textAlign: "center", color: "white", boxShadow: "4px 4px 0 #1A1A2E" }}>
          <div style={{ fontWeight: "900", fontSize: "18px" }}><TeamIcon team={currentTeam} /> {currentTeam.name}'s turn</div>
          <div style={{ fontWeight: "800", fontSize: "13px", opacity: 0.9, marginTop: "4px" }}>
            {isTeamFinished(currentKey)
              ? "Finished — everyone sits down"
              : <>{roundsCount > 1 ? `Round ${currentRoundNumber} of ${roundsCount} · ` : ""}{currentPeoplePerTeam > 1 ? `Person ${currentPersonNumber} of ${currentPeoplePerTeam} · ` : ""}Question {currentQuestionNumber} of {currentBudget}{askerLabel ? ` · ${askerLabel}` : ""}</>}
          </div>
        </div>

        {phase === "ready" && (
          <div style={{ background: "#022C22", border: "4px solid #1A1A2E", borderRadius: "22px", padding: "32px 18px", textAlign: "center", boxShadow: "6px 6px 0 #1A1A2E" }}>
            <div style={{ fontSize: "40px", marginBottom: "8px" }}>🙋</div>
            <div style={{ fontWeight: "900", fontSize: "22px", color: "#5EEAD4", marginBottom: "8px" }}>{isSolo ? "Get ready to ask!" : `${currentTeam.name}: send someone up!`}</div>
            <div style={{ color: "#CCFBF1", fontSize: "15px", fontWeight: "600", lineHeight: 1.6, maxWidth: "460px", margin: "0 auto 20px" }}>
              {isSolo
                ? <>Don't peek at the word — <strong>look away from the screen</strong> (or just don't look) while you get ready to ask. When you're ready, reveal it.</>
                : <>Whoever is asking steps to the front and <strong>faces away from the screen</strong>. When they're ready, show the word to the teacher and the class.</>}
            </div>
            <button onClick={() => { if (noAnswerPhone) wordOnScreen.show(); setWordOpenFor(turnSeq); setPhase("asking"); }} className="rl-btn" style={bigBtn("#0D9488")}>Show the word</button>
          </div>
        )}

        {/* The CPU never actually asks anything (see cpuTurnEffect) — a short "thinking" card
            instead of a real word, no buttons, the effect resolves it on its own. */}
        {phase === "asking" && isCpuTurn && (
          <div style={{ background: "#022C22", border: "4px dashed #6B7280", borderRadius: "22px", padding: "34px 18px", textAlign: "center" }}>
            <div style={{ marginBottom: "10px", fontSize: "40px" }}><TeamIcon team={currentTeam} /></div>
            <div style={{ fontWeight: "900", fontSize: "18px", color: "#5EEAD4", marginBottom: "6px" }}>{currentTeam.name} asks a question…</div>
            <div style={{ color: "#99F6E4", fontSize: "14px", fontWeight: "600" }}>{currentTeam.name} has a different word to find.</div>
          </div>
        )}

        {phase === "asking" && !isCpuTurn && (screenShowsWord ? (
          <>
            <div style={{ position: "relative", background: "#022C22", border: "4px solid #1A1A2E", borderRadius: "22px", padding: "26px 18px", textAlign: "center", marginBottom: "16px", boxShadow: "6px 6px 0 #1A1A2E" }}>
              <div style={{ position: "absolute", top: "10px", right: "10px", display: "flex", alignItems: "center", gap: "6px" }}>
                {!wordHidden && (
                  <button
                    onClick={() => setWordOpenFor(null)}
                    style={{ background: "rgba(255,255,255,0.08)", color: "#5EEAD4", border: "1.5px solid #14B8A666", borderRadius: "8px", padding: "5px 9px", fontSize: "13px", fontWeight: "800", cursor: "pointer", whiteSpace: "nowrap" }}
                  >
                    Hide the word
                  </button>
                )}
                <FlagPromptButton gameId="relay" questionData={{ raw: teamWords[currentKey] }} />
              </div>
              {wordHidden ? (
                <>
                  <div style={{ color: "#CCFBF1", fontWeight: "800", fontSize: "16px", margin: "14px 0 10px" }}>{isSolo ? "Look away from the screen." : `${currentTeam.name}'s student looks away.`}</div>
                  <button onClick={() => setWordOpenFor(turnSeq)} className="rl-btn" style={{ ...bigBtn("#0D9488"), padding: "12px 28px", marginBottom: "16px" }}>Show the word</button>
                  <RelayTopic name={topicLabel(teamWords[currentKey])} />
                  <div style={{ color: "#5EEAD4", fontWeight: "800", fontSize: "14px" }}>Possible words</div>
                  <div style={{ minHeight: "120px", padding: "8px 0" }}>
                    <RelayWordBank words={possibleWords(teamWords[currentKey])} crossed={help?.crossed} onToggle={w => toggleCross(currentKey, w)} />
                  </div>
                </>
              ) : (
                <>
                  <div style={{ color: "#5EEAD4", fontWeight: "800", fontSize: "13px", textTransform: "uppercase", margin: "16px 0 10px" }}>The secret word</div>
                  <div key={teamWords[currentKey]} style={{ background: "rgba(0,0,0,0.35)", borderRadius: "18px", border: "3px solid #14B8A655", padding: "24px 12px", color: "#F0FDFA", fontWeight: "900", fontSize: "clamp(36px,9vw,72px)", lineHeight: 1.05, minHeight: "120px", display: "flex", alignItems: "center", justifyContent: "center", overflowWrap: "anywhere", textShadow: "0 0 18px rgba(45,212,191,0.6)", animation: "rlWordPop 0.25s ease-out" }}>
                    {teamWords[currentKey]}
                  </div>
                </>
              )}
            </div>
            {/* The right answer stays hidden with the word: the asker may be looking. */}
            {!wordHidden && <RelayAnswer help={help} />}
            <div style={{ maxWidth: "520px", margin: "0 auto 14px" }}>
              <RelayIdeas key={notesFor(currentKey).of} help={help} short={!wordHidden} onPick={q => pickIdea(currentKey, q)} />
              {wordHidden && help?.picked && <div style={{ color: "#CCFBF1", fontSize: "14px", fontWeight: "700", textAlign: "center", marginTop: "8px" }}>Press "Show word" to see the right answer.</div>}
            </div>
            {/* One thing at a time: first show the word, then these. */}
            {!wordHidden && judge}
            <div style={{ textAlign: "center", marginTop: "10px" }}>
              <button onClick={changeWord} style={{ background: "none", border: "none", color: "#99F6E499", fontSize: "12px", fontWeight: "700", cursor: "pointer", textDecoration: "underline" }}>Change this word</button>
            </div>
          </>
        ) : (
          <div style={{ background: "#022C22", border: "3px dashed #0D9488", borderRadius: "22px", padding: "24px 18px", textAlign: "center" }}>
            <RelayTopic name={topicLabel(teamWords[currentKey] ?? "")} />
            {noAnswerPhone && <NoAnswerPhone who="the student who is asking" onShow={() => { wordOnScreen.show(); setWordOpenFor(turnSeq); }} />}
            <div style={{ fontWeight: "900", fontSize: "16px", color: "#5EEAD4", marginBottom: "2px" }}>Asking time!</div>
            <div style={{ color: "#99F6E499", fontSize: "11px", fontWeight: "600", marginBottom: "14px" }}>The exact word stays off this screen so the asker can't see it.</div>
            {/* Fills the space the word card would otherwise leave empty — the full pool, not the
                one live word, so this is never a spoiler even if the asker glances up — plus
                generic question-starter frames (see RELAY_QUESTION_STARTERS) so the asker has something
                to lean on while building their yes/no question. */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: "18px", textAlign: "left" }}>
              <div>
                <div style={{ fontSize: "11px", fontWeight: "800", color: "#5EEAD499", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "8px", textAlign: "center" }}>Possible words this round</div>
                <div style={{ maxHeight: "300px", overflowY: "auto" }}>
                  <RelayWordBank words={possibleWords(teamWords[currentKey])} crossed={help?.crossed} onToggle={w => toggleCross(currentKey, w)} />
                </div>
              </div>
              <div>
                <div style={{ fontSize: "11px", fontWeight: "800", color: "#5EEAD499", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "8px", textAlign: "center" }}>Question starters</div>
                <div style={{ display: "flex", flexDirection: "column", gap: "6px", maxHeight: "260px", overflowY: "auto", marginBottom: "10px" }}>
                  {RELAY_QUESTION_STARTERS.map(q => (
                    <div key={q} style={{ background: "rgba(20,184,166,0.1)", color: "#CCFBF1", border: "1px solid #14B8A640", borderRadius: "8px", padding: "6px 10px", fontSize: "13px", fontWeight: "700", textAlign: "center" }}>{q}</div>
                  ))}
                </div>
                <RelayIdeas key={notesFor(currentKey).of} help={help} onPick={q => pickIdea(currentKey, q)} />
              </div>
            </div>
            {/* The phones that answer have the same two buttons: whoever is first. */}
            <div style={{ marginTop: "18px" }}>{judge}</div>
          </div>
        ))}

        {phase === "reveal" && isCpuTurn && (
          <div style={{ background: "#022C22", border: "4px solid #6B7280", borderRadius: "22px", padding: "28px 18px", textAlign: "center", boxShadow: "6px 6px 0 #1A1A2E" }}>
            <div style={{ fontSize: "40px", marginBottom: "6px" }}><TeamIcon team={currentTeam} /></div>
            <div style={{ color: "#5EEAD4", fontWeight: "800", fontSize: "13px", textTransform: "uppercase" }}>{currentTeam.name} guessed it! +{revealInfo.points}</div>
          </div>
        )}

        {phase === "reveal" && !isCpuTurn && (() => {
          const guessedIt = revealInfo.kind === "guessed";
          return (
          <div style={{ background: "#022C22", border: `4px solid ${guessedIt ? "#22C55E" : "#F59E0B"}`, borderRadius: "22px", padding: "28px 18px", textAlign: "center", boxShadow: "6px 6px 0 #1A1A2E" }}>
            <div style={{ fontSize: "40px", marginBottom: "6px" }}>{guessedIt ? "🎉" : "⏱️"}</div>
            <div style={{ color: "#5EEAD4", fontWeight: "800", fontSize: "13px", textTransform: "uppercase", marginBottom: "8px" }}>
              {guessedIt ? `${currentTeam.name} guessed it! +${revealInfo.points}` : `${currentTeam.name} ran out of questions — the word was:`}
            </div>
            <div style={{ fontWeight: "900", fontSize: "clamp(32px,8vw,60px)", color: "#F0FDFA", lineHeight: 1.1, marginBottom: "10px", overflowWrap: "anywhere" }}>{revealWord}</div>
            {/* A team's last person just finished: nobody is left to swap in, so the team is DONE —
                tell them to sit down instead of promising "someone new takes over". */}
            <div style={{ color: "#CCFBF1", fontSize: "16px", fontWeight: "800", marginBottom: "18px" }}>
              {revealInfo.teamFinished
                ? (allTeamsFinished
                    ? "That was the last turn — every team is finished!"
                    : `${currentTeam.name} is finished! Everyone on ${currentTeam.name}: sit down and wait while the other teams finish.`)
                : revealStartsNewRound
                  ? `Round ${currentRoundNumber - 1} complete! ${currentTeam.name} goes again with a new word — round ${currentRoundNumber} of ${roundsCount}.`
                  : inputMode === "phone" && askerDeviceId
                    ? "Time to swap — the next phone in line takes over next turn!"
                    : `Time to swap — someone new from ${currentTeam.name} takes over next turn!`}
            </div>
            <button onClick={continueFromReveal} className="rl-btn" style={bigBtn("#0D9488")}>{allTeamsFinished ? "See final results" : "Next team →"}</button>
          </div>
          );
        })()}

        {scoreStrip}
      </div>
    </div>
  );
}
