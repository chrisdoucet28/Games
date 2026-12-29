import { useState, useEffect, useRef, useCallback, useMemo, useSyncExternalStore, lazy, Suspense } from "react";
import * as Sentry from "@sentry/react";
import { TeamIcon, MASCOT_ICON_BY_EMOJI } from "./components/shared/TeamIcon";
import type { Team, GameMode, QuestionData, SavedClass, Subscription, TeamRosterEntry } from "./types";
import { TEAM_COLORS, GAME_MODES, GAME_ICONS, MASCOT_OPTIONS, LEVELS_META, FREE_PLAN_LIMITS, FREE_LAUNCH_ALL_PREMIUM, STUDENT_ACCOUNTS_PAUSED } from "./data/constants";
import { forgetRivals, onRivalsChange, rivalsOf, storedRivals, restoreRivals } from "./lib/soloOpponent";
import { filteredGameModes } from "./data/gameCategories";
import { GameSelectPanel } from "./components/shared/GameSelectPanel";
import { GameFilterBar } from "./components/shared/GameFilterBar";
import { HelpButton } from "./components/shared/HelpButton";
import { WhatsNewButton, WhatsNewModal } from "./components/shared/WhatsNew";
import { hasRecentNews, whatsNewPeriod } from "./data/whatsNew";
import { getSeenNotices, isNewTeacher, markNoticesSeen } from "./lib/teacherNotices";
import type { User } from "@supabase/supabase-js";
// TOPIC_OPTIONS (lightweight metadata, needed immediately for topic-select) lives in its own
// module now, separate from topics.ts's TOPIC_LIBRARY (the ~5MB actual question content) — see
// data/topicOptions.ts's header comment. TOPIC_LIBRARY itself is loaded via a dynamic import()
// inside startGame() below, only once a teacher actually starts a game, instead of a static
// top-level import that would put the whole content bank in every visitor's initial bundle.
import { TOPIC_OPTIONS } from "./data/topicOptions";
import { hexToRgba, type Theme } from "./data/themes";
import { LESSONS } from "./data/lessons";
import { matchesTopicSearch } from "./data/learnTopics";

import { ScoreBoard } from "./components/shared/ScoreBoard";
import { Confetti } from "./components/shared/Confetti";
import { ClassesScreen } from "./components/shared/ClassesScreen";
import { StudentsScreen } from "./components/shared/StudentsScreen";
import { SentenceCount } from "./components/shared/SentenceReview";
import { ProfileScreen } from "./components/shared/ProfileScreen";
import { LearnScreen } from "./components/shared/LearnScreen";
import { LESSON_TOPICS } from "./data/learnTopics";
import { LESSON_PLANS } from "./data/lessonPlans";
import { LeaderboardScreen } from "./components/shared/LeaderboardScreen";
import { BillingScreen } from "./components/shared/BillingScreen";
import { ThemeAmbience } from "./components/shared/ThemeAmbience";
import { FeedbackButton } from "./components/shared/FeedbackButton";
import { BrandBadge } from "./components/shared/BrandBadge";
import { Icon } from "./components/shared/Icon";
import { FloatingMascots, GameShowcase, HowItWorks, StatBand, EdTechBadge } from "./components/shared/WelcomeShowcase";
import { MascotIcon } from "./components/shared/MascotArt";
import { saveProgress, clearProgress, listClasses, createClass, upsertTeamRoster, deleteFromTeamRoster, saveTeams, getClass } from "./lib/classes";
import { recordClassCoverage, flushPendingCoverage, recordClassGame } from "./lib/classMembership";
import { isPaidStatus } from "./lib/subscription";
import { playSound, isSoundEnabled, setSoundEnabled, onSoundEnabledChange } from "./lib/sounds";
import { isMusicEnabled, setMusicEnabled, onMusicEnabledChange } from "./lib/music";
import { setMusicContext, stopMusic } from "./lib/music";
import { denseRank } from "./utils/ranking";
import { RankBadge } from "./components/shared/RankBadge";
import { PhoneJoinPanel } from "./components/shared/PhoneJoinPanel";
import { PhoneReconnectBadge } from "./components/shared/PhoneReconnectBadge";
import { generateSessionCode, openClassSessionChannel, closeChannel, type ClassSessionStatePayload } from "./lib/liveSession";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { loadTopicLibrary } from "./data/loadTopicLibrary";
// Code-split: each game only ever needed once a teacher actually picks it, but the plain static
// imports above put all 15 games (plus everything each one pulls in) into the one shared bundle
// every visitor downloads before ever seeing a game — most of a 7MB chunk. lazy() defers each
// game's own module (and its own subtree of imports) to a real network fetch triggered only by
// selecting it; the .then(...) adapter is needed because these are named exports, not default
// exports, which is all React.lazy() accepts directly. See the Suspense boundary around the
// render site below for the loading fallback shown during that fetch.
const AuctionGame = lazy(() => import("./components/games/AuctionGame").then(m => ({ default: m.AuctionGame })));
const MinefieldGame = lazy(() => import("./components/games/MinefieldGame").then(m => ({ default: m.MinefieldGame })));
const HotSeatGame = lazy(() => import("./components/games/HotSeatGame").then(m => ({ default: m.HotSeatGame })));
const RelayGame = lazy(() => import("./components/games/RelayGame").then(m => ({ default: m.RelayGame })));
const SpyAmongUsGame = lazy(() => import("./components/games/SpyAmongUsGame").then(m => ({ default: m.SpyAmongUsGame })));
const BattleshipGame = lazy(() => import("./components/games/BattleshipGame").then(m => ({ default: m.BattleshipGame })));
const VaultHeistGame = lazy(() => import("./components/games/VaultHeistGame").then(m => ({ default: m.VaultHeistGame })));
const CardShuffleGame = lazy(() => import("./components/games/CardShuffleGame").then(m => ({ default: m.CardShuffleGame })));
const CastleGame = lazy(() => import("./components/games/CastleGame").then(m => ({ default: m.CastleGame })));
const KingOfHillGame = lazy(() => import("./components/games/KingOfHillGame").then(m => ({ default: m.KingOfHillGame })));
const HotPotatoGame = lazy(() => import("./components/games/HotPotatoGame").then(m => ({ default: m.HotPotatoGame })));
const RaceTrackGame = lazy(() => import("./components/games/RaceTrackGame").then(m => ({ default: m.RaceTrackGame })));
const WordWhackGame = lazy(() => import("./components/games/WordWhackGame").then(m => ({ default: m.WordWhackGame })));
const RocketFuelGame = lazy(() => import("./components/games/RocketFuelGame").then(m => ({ default: m.RocketFuelGame })));
const ZombieSiegeGame = lazy(() => import("./components/games/ZombieSiegeGame").then(m => ({ default: m.ZombieSiegeGame })));
const OrderUpGame = lazy(() => import("./components/games/OrderUpGame").then(m => ({ default: m.OrderUpGame })));
const BountyBoardGame = lazy(() => import("./components/games/BountyBoardGame").then(m => ({ default: m.BountyBoardGame })));

// Same treatment for Lesson Plans — LessonPlanScreen.tsx (and lessonPlans.ts, which it pulls in)
// statically imports the full TOPIC_LIBRARY too. Both named exports below point at the same
// module specifier, so this only ever fetches that one chunk once, regardless of which renders first.
const LessonPlanScreen = lazy(() => import("./components/shared/LessonPlanScreen").then(m => ({ default: m.LessonPlanScreen })));
const LessonPlanSlideshow = lazy(() => import("./components/shared/LessonPlanScreen").then(m => ({ default: m.LessonPlanSlideshow })));

// Shown for the brief moment a lazily-loaded game's own chunk is still being fetched (see the
// lazy() calls above) — matches the dark game-screen background it sits inside so it never reads
// as a flash of unstyled content, and names the actual game so it's clear something is happening.
function GameLoadingFallback({ name }: { name: string }) {
  return (
    <div style={{ minHeight: "320px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "14px", padding: "40px 20px" }}>
      <style>{`@keyframes ccGameLoadSpin { to { transform: rotate(360deg); } }`}</style>
      <div style={{ width: "40px", height: "40px", borderRadius: "50%", border: "4px solid #E5E7EB", borderTopColor: "#0EA5E9", animation: "ccGameLoadSpin 0.8s linear infinite" }} />
      <span style={{ color: "#6B7280", fontWeight: "700", fontSize: "14px" }}>Loading {name}…</span>
    </div>
  );
}

// Scoped specifically to the one game actually on screen, separate from main.tsx's app-wide
// Sentry.ErrorBoundary — without this, a crash inside any single game's own logic (an edge case
// in one team's saved data, a bad question record, anything) would blow away the *entire* session
// via the app-wide boundary: the teacher's whole class, scores, and team setup, gone to a bare
// "reload the page" screen. This contains it to just the game area — everything else (teams,
// scores, the class link) survives, and the teacher can pick a different game or retry this one
// without losing the period's work. Still reported to Sentry exactly like the outer boundary.
function GameCrashFallback({ name, message, buttonLabel, onBack }: { name: string; message: string; buttonLabel: string; onBack: () => void }) {
  return (
    <div style={{ minHeight: "320px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "12px", padding: "40px 20px", textAlign: "center" }}>
      <Icon name="warning" size={36} color="#F59E0B" />
      <div style={{ fontSize: "17px", fontWeight: "800", color: "#1F2937" }}>{name} hit a snag.</div>
      <div style={{ color: "#6B7280", fontSize: "14px", maxWidth: "360px" }}>{message}</div>
      <button
        onClick={onBack}
        style={{ marginTop: "4px", padding: "10px 22px", borderRadius: "10px", border: "none", background: "#4F46E5", color: "white", fontWeight: "700", fontSize: "14px", cursor: "pointer" }}
      >
        {buttonLabel}
      </button>
    </div>
  );
}

type TopicOption = {
  value: string;
  label: string;
  level: string | null;
  focus: string | null;
  order?: number;
};

type TopicLibraryEntry = {
  questions: QuestionData[];
  minefieldGrid?: {
    topic: string;
    instructions: string;
    colLabels: string[];
    rowLabels: string[];
  };
  // Sentence Auction content. CONTENT RULE (not enforced by this type — see
  // scripts/check-auction-sentences.js): each sentence must be independently written. Never write
  // a correct sentence immediately followed by the same sentence with one word swapped to make it
  // wrong — students pattern-match "the second of each near-identical pair is the broken one"
  // almost instantly and stop reading the actual content. (isCorrect strictly alternating
  // true/false/true/false is NOT a problem on its own, as long as the sentences are independent —
  // don't rewrite content just to break up an alternating sequence.) Run the checker script after
  // adding/editing any topic's auctionSentences before committing.
  auctionSentences?: QuestionData[];
  cardTasks?: { task: string }[];
  spyRounds?: QuestionData[];
  hotSeatWords?: QuestionData[];
  hotPotatoPrompts?: QuestionData[];
  // Zombie Siege's easier early-round content (prototype) — a sentence starter (the given half)
  // that a team completes aloud with their own free ending, genuinely in between multiple choice
  // (fully closed) and an open speaking prompt (fully open). Optional per topic; a topic without
  // it just keeps using spyRounds-shaped content for every round, exactly like before this
  // existed. exampleCompletion is a reference answer for the teacher judging it, not the only
  // correct completion — same convention as every other open-response field in this codebase.
  halfSentences?: { starter: string; hint?: string; exampleCompletion?: string }[];
};

type MinefieldGridData = NonNullable<TopicLibraryEntry["minefieldGrid"]>;

type UnsavedSession = {
  teams: Team[];
  selectedTopics: string[];
  selectedGame: string;
  level: string;
  focus: string;
  questionsSnapshot: QuestionData[];
  minefieldGridData: MinefieldGridData | MinefieldGridData[] | null;
  gameState: unknown;
};

const realTopicOptions = TOPIC_OPTIONS.filter(o => o.value !== "ai") as TopicOption[];

const shuffle = <T,>(items: T[]) => {
  const shuffled = [...items];

  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  return shuffled;
};

const buildBalancedMixedPool = <T,>(topicBuckets: T[][]) => {
  const activeBuckets = topicBuckets.map(bucket => shuffle(bucket)).filter(bucket => bucket.length > 0);
  const mixed: T[] = [];

  while (activeBuckets.length > 0) {
    const bucketOrder = shuffle(activeBuckets.map((_, index) => index));
    const emptiedBuckets: number[] = [];

    bucketOrder.forEach(bucketIndex => {
      const nextItem = activeBuckets[bucketIndex].shift();
      if (nextItem) mixed.push(nextItem);
      if (activeBuckets[bucketIndex].length === 0) emptiedBuckets.push(bucketIndex);
    });

    [...new Set(emptiedBuckets)].sort((a, b) => b - a).forEach(bucketIndex => {
      activeBuckets.splice(bucketIndex, 1);
    });
  }

  return mixed;
};

const DEFAULT_TEAM_NAMES = ["Team Red", "Team Blue", "Team Green", "Team Yellow", "Team Purple"];

const uniqueValues = (values: string[]) => Array.from(new Set(values));

const getTopicOption = (value: string) => realTopicOptions.find(o => o.value === value);

const getTopicLabel = (value: string) => getTopicOption(value)?.label ?? value;

// Sorted by the optional teaching-sequence `order` (levels/topics without one keep their existing
// relative position, since Array.sort is stable and they all compare equal via the same fallback).
const getFilteredTopicOptions = (level: string, focus: string) =>
  realTopicOptions
    .filter(o => (level === "all" || o.level === level) && (focus === "all" || o.focus === focus))
    .sort((a, b) => (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER));

// Takes the topic library as a parameter (rather than closing over a module-level import) because
// its only caller, startGame() below, loads TOPIC_LIBRARY via a dynamic import() right before
// calling this — see the import comment near the top of this file for why.
const getSelectedTopicEntries = (selectedTopics: string[], library: Record<string, unknown>) =>
  selectedTopics
    .map(value => library[value] as TopicLibraryEntry | undefined)
    .filter((entry): entry is TopicLibraryEntry => Boolean(entry));

const cardTasksAsQuestions = (tasks: { task: string }[]): QuestionData[] =>
  tasks.map(ct => ({
    type: "speaking task",
    question: ct.task,
    answer: "Open - teacher judges",
    hint: undefined,
    difficulty: "medium"
  }));

const buildMinefieldGrids = (entries: TopicLibraryEntry[]) =>
  entries.map(entry => entry.minefieldGrid).filter((grid): grid is MinefieldGridData => Boolean(grid));

type LessonGamesGeneratorProps = {
  theme: Theme;
  onThemeChange: (theme: Theme) => void;
  subscription: Subscription;
  onSubscriptionChange: (s: Subscription) => void;
  // Set once, right after a Stripe checkout redirect lands back on the app — see App.tsx.
  checkoutRedirect: "success" | "cancel" | null;
  // Set once, when the first-login welcome screen's "Explore Learn" button was used instead of
  // the plain "Let's go!" — see App.tsx and WelcomeIntroScreen.tsx.
  initialScreen?: "learn" | null;
  // App.tsx's own confirmed roleInfo.role while logged in, always 'teacher' while isAnonymous (see
  // below) — defense-in-depth for ClassesScreen/BillingScreen (see RoleRestricted's comment), not
  // the real gate.
  role: "teacher" | "student";
  // True for a visitor with no account yet — welcome/topic-select/team-setup/game-select all work
  // the same either way (nothing on those screens touches Supabase), but anything that actually
  // needs an account routes through onRequireAuth instead of running directly. See startGame,
  // openSavePicker, and goToAccountScreen below for the three places that matters, and App.tsx's
  // `!session` branch for how this prop gets set.
  isAnonymous?: boolean;
  // The signed-in account, only used to show the first-time tour and "What's new" once each.
  user?: User;
  // Opens the sign-in/sign-up modal (App.tsx owns it, not this component) with a human-readable
  // `reason` ("to start this game", "to open My Classes", ...) and a `resume` callback that
  // App.tsx calls exactly once, right after a session actually appears, to run whatever action was
  // waiting on it. Only ever provided alongside isAnonymous — see the gated call sites below.
  onRequireAuth?: (reason: string, resume: () => void) => void;
  // Fired whenever internal `screen` state enters/leaves "game" — lets App.tsx's StatusBadge hide
  // its own Music button during gameplay, since the game top bar shows its own Music button right
  // next to Sound Effects then. Keeps exactly one Music button on screen at a time.
  onGameScreenChange?: (isGameScreen: boolean) => void;
};

export default function LessonGamesGenerator({ theme, onThemeChange, subscription, onSubscriptionChange, checkoutRedirect, initialScreen, role, isAnonymous, user, onRequireAuth, onGameScreenChange }: LessonGamesGeneratorProps) {
  // Read inside startGame/openSavePicker/goToAccountScreen instead of the raw `isAnonymous` prop
  // directly — App.tsx keeps this SAME LessonGamesGenerator instance mounted across the anonymous→
  // logged-in transition (so in-progress team/topic state survives it), but a gated action's own
  // resume callback (e.g. "now actually call startGame(mode)") is captured as a closure at the
  // moment someone first clicks it, BEFORE that transition — by the time App.tsx calls it back,
  // `isAnonymous` has already flipped to false on a newer render, yet that stale closure's own
  // captured copy of the prop would still read true, re-triggering the auth prompt forever instead
  // of ever actually running. A ref sidesteps this: every closure shares the same mutable box, so
  // whichever one runs always sees the CURRENT value, not whatever it was when first captured.
  const isAnonymousRef = useRef(isAnonymous);
  useEffect(() => { isAnonymousRef.current = isAnonymous; }, [isAnonymous]);
  // Retry any "topics covered" writes that failed earlier (dropped connection mid-class).
  useEffect(() => { if (!isAnonymous) void flushPendingCoverage(); }, [isAnonymous]);
  const [screen, setScreen] = useState<"welcome" | "classes" | "students" | "profile" | "learn" | "lessonplan" | "lessonplan-play" | "leaderboard" | "billing" | "topic-select" | "team-setup" | "game-select" | "game" | "results">(
    checkoutRedirect ? "billing" : initialScreen ?? "welcome"
  );
  // The lesson a teacher is en route to play — set the moment a topic is picked (from the Lesson
  // Plan index, or Learn's "Start Lesson Plan" button) and read once team-setup's CTA is clicked,
  // so team-setup knows to route to "lessonplan-play" instead of "game-select". Every team-setup
  // entry point that ISN'T a lesson explicitly clears this, so no path can misroute on stale state
  // left over from a previous visit.
  const [pendingLessonTopicId, setPendingLessonTopicId] = useState<string | null>(null);
  // Background music context: "gameplay" only for the actual game screen, "ambient" everywhere
  // else in the app (menus, setup, lesson plans, results...). The louder "tension" context is set
  // separately by useTurnTimer whenever a timed turn is actively running, and reverts to
  // "gameplay" (not this effect) once that timer stops — see its own comment.
  useEffect(() => {
    if (screen === "game") setMusicContext("gameplay");
    // Lesson Plans is real reading/teaching content, not a menu — music under it (even the quiet
    // ambient bed) competes with the teacher actually presenting, so it goes silent instead. This
    // also covers team-setup when it's reached via a lesson plan (pendingLessonTopicId set) rather
    // than the normal game flow — team-setup is shared between both, and without this check the
    // ambient bed would suddenly kick in there mid-lesson-plan before going silent again on
    // "lessonplan-play".
    else if (screen === "lessonplan" || screen === "lessonplan-play" || (screen === "team-setup" && pendingLessonTopicId)) stopMusic();
    else setMusicContext("ambient");
  }, [screen, pendingLessonTopicId]);
  useEffect(() => {
    onGameScreenChange?.(screen === "game");
  }, [screen, onGameScreenChange]);
  // Where Learn's own "Back" should return to — it can now be reached from 3 different places
  // (the welcome screen's own Learn button, game-select's "Review these topics", and results'
  // "Review these topics"), so a single learnFilter-based binary no longer captures it.
  const [learnReturnTo, setLearnReturnTo] = useState<"welcome" | "game-select" | "results">("welcome");
  const isPaid = isPaidStatus(subscription.status);
  // The class this session is tied to, if any. Games started via "Start a Game" (not through "My
  // Classes") leave this null — but "Save & Exit" is still available; clicking it with no class
  // linked opens showSavePicker so the teacher can pick/create one on the spot instead of losing
  // the save entirely.
  const [activeClassId, setActiveClassId] = useState<string | null>(null);
  // Topics played so far with no class attached. When these teams are later saved to a class, the
  // topics are added to it quietly (see addPlayedTopicsTo). Emptied when the teams stop being the
  // same group: another class is opened, or the teams are reset.
  const playedWithoutClassRef = useRef(new Set<string>());
  const addPlayedTopicsTo = (classId: string) => {
    const topics = [...playedWithoutClassRef.current];
    playedWithoutClassRef.current.clear();
    if (topics.length > 0) void recordClassCoverage(classId, topics);
  };
  // Display-only companion to activeClassId — team-setup's Saved Teams panel names which class is
  // linked (not just an "Autosaved" pill with no context), so a teacher can actually tell whether
  // they're still on last period's class before naming new teams into it. Kept in sync everywhere
  // activeClassId itself changes to a genuinely different class (or clears); re-affirming the same
  // already-active class (saveTeamsToRoster/saveTeamsToClass/saveToClass's own defaulted-classId
  // calls) doesn't need to touch it.
  const [activeClassName, setActiveClassName] = useState<string | null>(null);

  // The currently-linked class's own live record, re-fetched whenever activeClassId changes --
  // just enough to know if IT has an unfinished game, so team-setup's Saved Teams panel can offer
  // "Resume" right where a class is already naturally linked (auto-matched roster names, the
  // in-panel Switch/link drawer, or My Classes) -- no extra screen, no extra step. null while
  // nothing's linked, or while the fetch for a freshly-linked class hasn't resolved yet.
  const [activeClassFull, setActiveClassFull] = useState<SavedClass | null>(null);
  useEffect(() => {
    if (!activeClassId) { setActiveClassFull(null); return; }
    let cancelled = false;
    getClass(activeClassId).then(cls => { if (!cancelled) setActiveClassFull(cls); }).catch(() => {});
    return () => { cancelled = true; };
  }, [activeClassId]);

  // Mirrors activeClassId into localStorage so a browser refresh (which wipes every piece of React
  // state above, teams/scores included) isn't a dead end: a teacher who refreshes mid-class and
  // then starts a fresh, unlinked session under the same team names has no way to get their real
  // scores back, and silently starting over at 0 reads as "my team randomly lost its points" (a
  // real report — a teacher's team kept its 150 points right up until a refresh + a fresh Lesson
  // Plan start put it back at 0 under the same name). This alone doesn't restore anything by
  // itself — see lastClassCandidate below, which turns a stored id back into an actual on-screen
  // "continue where you left off?" choice on next load, rather than silently auto-resuming.
  const LAST_CLASS_STORAGE_KEY = "classcade_last_active_class_id";
  useEffect(() => {
    try {
      if (activeClassId) localStorage.setItem(LAST_CLASS_STORAGE_KEY, activeClassId);
      else localStorage.removeItem(LAST_CLASS_STORAGE_KEY);
    } catch { /* private browsing / storage disabled — nothing to persist, nothing to break */ }
  }, [activeClassId]);
  // Fetched once per fresh page load only (empty deps) — if the teacher dismisses it or explicitly
  // starts an unlinked game (which clears the stored id too, see the Welcome screen's "Start a
  // Game" button), it simply won't come back until the next real page load.
  const [lastClassCandidate, setLastClassCandidate] = useState<SavedClass | null>(null);
  useEffect(() => {
    let stored: string | null = null;
    try { stored = localStorage.getItem(LAST_CLASS_STORAGE_KEY); } catch { /* ignore */ }
    if (!stored) return;
    getClass(stored).then(cls => { if (cls) setLastClassCandidate(cls); }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Local-only safety net for a session that was NEVER linked to a class at all -- a quick "Start
  // a Game" with no class picked has nowhere in the database to autosave to (see the class-linked
  // autosave effect further down), so a genuine crash there used to lose everything with zero
  // recovery (teacher report: a full black screen/browser disappearing mid-class, no class linked).
  // Mirrors lastClassCandidate's "offer, never auto-apply" UX one section up, but reads/writes a
  // local JSON snapshot instead of a class row, since there's no class id to key off of here.
  const UNSAVED_SESSION_STORAGE_KEY = "classcade_unsaved_session";
  const [unsavedSessionCandidate, setUnsavedSessionCandidate] = useState<UnsavedSession | null>(null);
  useEffect(() => {
    try {
      const stored = localStorage.getItem(UNSAVED_SESSION_STORAGE_KEY);
      if (stored) setUnsavedSessionCandidate(JSON.parse(stored));
    } catch { /* malformed/unavailable storage -- nothing to offer */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const clearUnsavedSession = () => {
    try { localStorage.removeItem(UNSAVED_SESSION_STORAGE_KEY); } catch { /* ignore */ }
  };
  // "Class Check-In" — one persistent join code/channel for a whole class-linked sitting, so a
  // student scans once and their phone auto-follows every later game switch (see startGame/
  // handleGameEnd below), instead of re-scanning a fresh per-game code every time. Only ever set
  // while activeClassId is (see handleStartClassCheckIn), and reset alongside every place
  // activeClassId itself gets cleared or switched to a different class.
  const [classSessionCode, setClassSessionCode] = useState<string | null>(null);
  const [classConnectedTeamIds, setClassConnectedTeamIds] = useState<Set<string | number>>(new Set());
  const classChannelRef = useRef<RealtimeChannel | null>(null);
  // Written synchronously by startGame/handleGameEnd/resumeClass (never by React state — this is
  // read inside the broadcast effect's own closure, which must always see the LATEST active game,
  // not whatever it was when the effect last ran) and read by the state-broadcast effect below.
  const classActiveGameRef = useRef<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [showSavePicker, setShowSavePicker] = useState(false);
  // Which action the picker should run once a class is picked/created — "exit" (mid-game
  // Save & Exit), "teams" (game-select screen's "Save teams to class"), or "link" (team-setup's
  // "Load saved teams" — just links the picked class and hydrates its roster in place, no save).
  const [pendingSaveAction, setPendingSaveAction] = useState<"exit" | "link" | "teams" | null>(null);
  const [pickerClasses, setPickerClasses] = useState<SavedClass[] | null>(null);
  const [pickerNewName, setPickerNewName] = useState("");
  const [pickerNewSchool, setPickerNewSchool] = useState("");
  const [pickerNewLevel, setPickerNewLevel] = useState("all");
  const [pickerBusy, setPickerBusy] = useState(false);
  const [pickerError, setPickerError] = useState<string | null>(null);
  const [numTeams, setNumTeams] = useState(2);
  const [teamNames, setTeamNames] = useState(DEFAULT_TEAM_NAMES);
  const [teamColors, setTeamColors] = useState([0, 1, 2, 3, 4]);
  const [teamMascots, setTeamMascots] = useState<(string | null)[]>([null, null, null, null, null]);
  // Which saved-roster entry (if any) each active slot maps to, parallel to teamNames/teamColors/
  // teamMascots — lets the roster autosave below UPDATE that entry in place when a slot is renamed
  // instead of leaving the old name behind as an orphaned chip and creating a fresh one under the
  // new name every single edit (exactly what a name-only match does, and what teacher feedback
  // flagged: "every time I make a change it creates another team"). Set when a roster chip is
  // tapped into a slot (toggleRosterTeam) or when a save resolves a brand-new id for a
  // previously-unknown slot (saveTeamsToRoster/handleSetup); cleared back to null anywhere the
  // slot itself is cleared/replaced/shifted (resetTeamsToNormal, toggleRosterTeam's removal path).
  // Deliberately NOT touched by the plain name/color/mascot edit handlers below — a manual rename
  // of an already-linked slot should keep pointing at the same roster entry, not lose it.
  const [teamRosterIds, setTeamRosterIds] = useState<(string | null)[]>([null, null, null, null, null]);
  // True only while every active team slot still holds its just-reset/just-linked default content
  // — lets toggleRosterTeam tell "teacher hasn't set up teams yet" apart from "teacher's real teams
  // just happen to be named Team Red/Team Blue" (a perfectly normal thing to actually want), which
  // a name-string comparison alone can't. Also gates the roster autosave effect below, so clicking
  // around without actually naming/recoloring/mascot-ing anything doesn't write junk placeholder
  // entries into the class's saved-teams roster. Cleared the instant a slot's actual CONTENT is
  // edited (rename, recolor, mascot, hydrating a class's real roster, or the first roster tap
  // itself) — deliberately NOT by the "how many teams?" count buttons alone, since revealing or
  // hiding a slot doesn't touch what's actually named. See every setter below for where it flips
  // false, and resetTeamsToNormal for the one place it flips back to true.
  const [teamsUntouched, setTeamsUntouched] = useState(true);
  const [teams, setTeams] = useState<Team[]>([]);
  const rivalState = useSyncExternalStore(onRivalsChange, storedRivals);
  // Another class starts with its own computer players, even if its team has the same name.
  const rivalsClassRef = useRef(activeClassId);
  useEffect(() => {
    if (rivalsClassRef.current !== activeClassId) forgetRivals();
    rivalsClassRef.current = activeClassId;
  }, [activeClassId]);
  // Every team ever played under the active class, for the tap-to-toggle "saved teams" picker —
  // empty (and the picker hidden) whenever no class is active or it has no roster yet.
  const [teamRoster, setTeamRoster] = useState<TeamRosterEntry[]>([]);
  const [rosterSaveStatus, setRosterSaveStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [teamsSaveStatus, setTeamsSaveStatus] = useState<"idle" | "saving" | "saved">("idle");
  // Game-select's "More options" dropdown (Reset all scores to 0 / Reset teams to normal / Edit
  // teams & settings) — collapsed in here since they're all "tidy up between classes" actions, not
  // ones a teacher reaches for every lesson, unlike Save teams to class / Change topics which stay
  // as their own buttons.
  // Game-select's filter bar — narrows which game cards show (and what Surprise Me! picks from)
  // by "I need…" category. Empty set = no restriction, the default, same as before this existed.
  const [categoryFilter, setCategoryFilter] = useState<Set<string>>(new Set());
  const toggleCategoryFilter = (id: string) => setCategoryFilter(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const clearGameFilters = () => setCategoryFilter(new Set());
  const [questions, setQuestions] = useState<QuestionData[]>([]);
  const [level, setLevel] = useState("all");
  const [focus, setFocus] = useState("all");
  const [selectedTopics, setSelectedTopics] = useState<string[]>([]);
  // "Play it with your class" on a public lesson page links to "/?playTopic=<id>": start a game for
  // that one topic, straight to team setup. Read once on mount, then removed from the address so a
  // refresh does not repeat it. An unknown id is just ignored.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get("playTopic");
    if (!id) return;
    params.delete("playTopic");
    const rest = params.toString();
    window.history.replaceState({}, "", window.location.pathname + (rest ? "?" + rest : ""));
    const opt = getTopicOption(id);
    if (!opt) return;
    setSelectedTopics([id]);
    if (opt.level) setLevel(opt.level);
    if (opt.focus) setFocus(opt.focus);
    setPendingLessonTopicId(null);
    setScreen("team-setup");
  }, []);
  // null = full Learn library (launched from welcome); an array = scoped to a game's chosen
  // topics (launched from game-select) — also tells the Learn screen where "back" should go.
  const [learnFilter, setLearnFilter] = useState<string[] | null>(null);
  const [topicSearch, setTopicSearch] = useState("");
  // The unfiltered topic list runs to 120+ entries — on a narrow screen that's an enormous
  // amount of scrolling before reaching team setup, so it starts capped with a "Show all" expand.
  const [showAllTopics, setShowAllTopics] = useState(false);
  // Accordion, not a per-team Set — only one team's mascot grid open at a time keeps the (already
  // tall, up to 5x) teams section compact by default instead of showing all ~24 icons per team.
  const [expandedMascotTeam, setExpandedMascotTeam] = useState<number | null>(null);

  const [loadingGame, setLoadingGame] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [selectedGame, setSelectedGame] = useState<GameMode | null>(null);
  const [confetti, setConfetti] = useState(false);
  const [, setIsFullscreen] = useState(false);
  const [minefieldGridData, setMinefieldGridData] = useState<MinefieldGridData | MinefieldGridData[] | null>(null);
  const appRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  // Gives every screen its own browser tab title instead of a static "ClassCade" everywhere —
  // matters for a teacher who keeps several tabs open (e.g. one mid-game, one browsing Learn).
  // "game" is the one screen that needs a runtime value (which game is actually being played)
  // rather than a fixed per-screen label.
  useEffect(() => {
    const titles: Record<typeof screen, string> = {
      welcome: "ClassCade",
      "topic-select": "Choose Topics - ClassCade",
      "team-setup": "Team Setup - ClassCade",
      "game-select": "Choose a Game - ClassCade",
      game: selectedGame ? `${selectedGame.name} - ClassCade` : "ClassCade",
      results: "Results - ClassCade",
      classes: "My Classes - ClassCade",
      students: "Students - ClassCade",
      profile: "My Profile - ClassCade",
      learn: "Learn - ClassCade",
      lessonplan: "Lesson Plans - ClassCade",
      "lessonplan-play": "Lesson Plan - ClassCade",
      leaderboard: "Leaderboard - ClassCade",
      billing: "Billing - ClassCade",
    };
    document.title = titles[screen];
  }, [screen, selectedGame]);



  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      appRef.current?.requestFullscreen?.();
    } else {
      document.exitFullscreen?.();
    }
  };

  const updateScore = useCallback((teamId: string | number, delta: number, opts?: { silent?: boolean }) => {
    // Every one of the 15 games routes every score change through this one function, so it's the
    // single chokepoint for "points gained/lost" feedback sounds rather than something wired into
    // each game individually. `silent` opts out for a game whose own Tier 2 sound already covers
    // this exact moment (see the GameProps.onUpdateScore comment).
    if (!opts?.silent) {
      if (delta > 0) playSound("correct");
      else if (delta < 0) playSound("wrong");
    }
    setTeams(ts => ts.map(t => t.id === teamId ? { ...t, score: Math.max(0, t.score + delta) } : t));
  }, []);

  // Puts every team back to its untouched default: 0 points, no mascot, and the original
  // index-based color/name pairing (Team Red = slot 0, Team Blue = slot 1, ...). Resets both the
  // setup-screen editing state and the live `teams` array so it works from either screen.
  const resetTeamsToNormal = () => {
    playedWithoutClassRef.current.clear();
    setTeamNames(DEFAULT_TEAM_NAMES.slice());
    setTeamColors([0, 1, 2, 3, 4]);
    setTeamMascots([null, null, null, null, null]);
    setTeamRosterIds([null, null, null, null, null]);
    setTeamsUntouched(true);
    setTeams(ts => ts.map((t, i) => ({
      ...t,
      name: DEFAULT_TEAM_NAMES[i] ?? t.name,
      color: TEAM_COLORS[i] ?? t.color,
      mascot: null,
      score: 0,
      rivals: undefined,
    })));
  };

  // Saved-team picker: a roster card's "selected" state is derived from whether its name is
  // currently among the active team slots, rather than tracked as separate state — toggling a
  // card is just a quick-fill/quick-remove shortcut against the same teamNames/teamColors/
  // teamMascots/numTeams state the manual editor below already uses, so nothing downstream
  // (handleSetup, score-by-name continuity) needs to know or care where a team name came from.
  const isRosterTeamActive = (entry: TeamRosterEntry) =>
    teamNames.slice(0, numTeams).some(n => n.trim().toLowerCase() === entry.name.trim().toLowerCase());

  // Mirrors the four team-slot pieces of state, updated synchronously (not just via useEffect)
  // inside toggleRosterTeam itself — same idea as this codebase's existing pausedRef/
  // turnCorrectRef pattern. Needed because two roster cards tapped in quick succession fire
  // before React re-renders, so reading the plain state variables for index math in the second
  // call would see stale, pre-first-toggle values and corrupt the result.
  const teamSlotsRef = useRef({ names: teamNames, colors: teamColors, mascots: teamMascots, rosterIds: teamRosterIds, count: numTeams });
  useEffect(() => {
    teamSlotsRef.current = { names: teamNames, colors: teamColors, mascots: teamMascots, rosterIds: teamRosterIds, count: numTeams };
  }, [teamNames, teamColors, teamMascots, teamRosterIds, numTeams]);

  const toggleRosterTeam = (entry: TeamRosterEntry) => {
    const cap = isPaid ? 5 : FREE_PLAN_LIMITS.maxTeams;
    const { names, colors, mascots, rosterIds, count } = teamSlotsRef.current;
    const key = entry.name.trim().toLowerCase();
    const activeIdx = names.slice(0, count).findIndex(n => n.trim().toLowerCase() === key);

    let nextNames = [...names];
    let nextColors = [...colors];
    let nextMascots = [...mascots];
    let nextRosterIds = [...rosterIds];
    let nextCount = count;
    // Whether the result still counts as an untouched blank slate — true again only via the
    // nextCount===0 fallback below (which lands back on the real defaults); every other outcome
    // leaves at least one deliberately-chosen team in place, real even when it's a bare removal
    // down to a single remaining team.
    let nextUntouched = false;

    if (activeIdx !== -1) {
      for (let i = activeIdx; i < count - 1; i++) {
        nextNames[i] = nextNames[i + 1];
        nextColors[i] = nextColors[i + 1];
        nextMascots[i] = nextMascots[i + 1];
        nextRosterIds[i] = nextRosterIds[i + 1];
      }
      nextCount = count - 1;
      // The shift above leaves the now-unused trailing slot holding whatever it shifted down from
      // (a duplicate of the team now sitting one slot earlier) — invisible while numTeams stays at
      // nextCount, but it resurfaces as a duplicate-named team the moment "How many teams?" goes
      // back up, since nothing else ever repopulates that slot. Reset it to its own untouched
      // default so bumping the count back up always reveals a fresh slot, not stale data.
      nextNames[nextCount] = DEFAULT_TEAM_NAMES[nextCount];
      nextColors[nextCount] = nextCount;
      nextMascots[nextCount] = null;
      nextRosterIds[nextCount] = null;
      // Untapping a class's only real team would otherwise leave 0 active teams — a state the
      // "how many teams?" buttons above can never produce themselves, and nothing downstream
      // (handleSetup, game-select) expects. Land back on the normal untouched defaults instead of
      // an empty roster.
      if (nextCount === 0) {
        nextNames = DEFAULT_TEAM_NAMES.slice();
        nextColors = [0, 1, 2, 3, 4];
        nextMascots = [null, null, null, null, null];
        nextRosterIds = [null, null, null, null, null];
        nextCount = 2;
        nextUntouched = true;
      }
    } else {
      // Teacher feedback: tapping a saved team while the editor still shows the untouched "Team
      // Red"/"Team Blue" placeholders should leave exactly that one team, not that team stacked
      // behind the placeholders — the defaults were never a real choice to begin with, so a saved
      // team replaces them outright instead of appending after them. Gated on teamsUntouched
      // (tracked explicitly, not inferred from the names) rather than comparing names against
      // DEFAULT_TEAM_NAMES directly — a teacher who deliberately kept "Team Red"/"Team Blue" as
      // their actual team names (a perfectly normal choice) would otherwise have that real setup
      // silently overwritten the first time they tapped a saved team to add a third. Once any real
      // edit happens, further taps go back to the normal add/remove behavior below.
      if (teamsUntouched) {
        nextNames = DEFAULT_TEAM_NAMES.slice();
        nextColors = [0, 1, 2, 3, 4];
        nextMascots = [null, null, null, null, null];
        nextRosterIds = [null, null, null, null, null];
        nextNames[0] = entry.name;
        const idx = TEAM_COLORS.findIndex(c => c.name === entry.color.name);
        nextColors[0] = idx === -1 ? 0 : idx;
        nextMascots[0] = entry.mascot;
        nextRosterIds[0] = entry.id;
        nextCount = 1;
      } else {
        if (count >= cap) return;
        nextNames[count] = entry.name;
        const idx = TEAM_COLORS.findIndex(c => c.name === entry.color.name);
        nextColors[count] = idx === -1 ? count : idx;
        nextMascots[count] = entry.mascot;
        nextRosterIds[count] = entry.id;
        nextCount = count + 1;
      }
    }

    teamSlotsRef.current = { names: nextNames, colors: nextColors, mascots: nextMascots, rosterIds: nextRosterIds, count: nextCount };
    setTeamNames(nextNames);
    setTeamColors(nextColors);
    setTeamMascots(nextMascots);
    setTeamRosterIds(nextRosterIds);
    setNumTeams(nextCount);
    setTeamsUntouched(nextUntouched);
  };

  // Deletes a saved team for good — its roster preset AND its actual score (so it also drops off
  // the leaderboard, which reads from that same score). Confirmed first since there's no undo; if
  // the team is one of today's active slots, deselects it from the current setup too, so a
  // just-deleted team can't still be sitting in the lineup about to be played.
  const removeFromRoster = (entry: TeamRosterEntry) => {
    if (!activeClassId) return;
    if (!window.confirm(`Delete ${entry.name} for good? This can't be undone, and their score will be erased from the leaderboard.`)) return;
    if (isRosterTeamActive(entry)) toggleRosterTeam(entry);
    setTeamRoster(prev => prev.filter(r => r.id !== entry.id));
    deleteFromTeamRoster(activeClassId, entry.id).catch(() => {});
  };

  // Roster entries otherwise only get saved when leaving setup for game-select (handleSetup) or
  // via Save & Exit mid-game — both require picking a topic and/or a game first. This lets a
  // teacher just reorganize their saved teams (add/rename/recolor) and persist it immediately,
  // without being forced through the rest of the setup flow. Takes an explicit classId (defaulting
  // to activeClassId) rather than only reading the closure variable, so the save-picker flow below
  // can call this the instant a class is picked/created without waiting on a state update to land.
  const saveTeamsToRoster = (classId: string | null = activeClassId) => {
    if (!classId) return;
    setActiveClassId(classId);
    // Matches handleSetup's own existing-score lookup — a team whose name didn't change keeps
    // whatever score it already has, rather than this save action looking like it zeroes it out.
    const existingScores = Object.fromEntries(teams.map(t => [t.name, t.score]));
    const currentTeams = teamNames.slice(0, numTeams).map((name, i) => ({
      id: i, name, color: TEAM_COLORS[teamColors[i] ?? i], mascot: teamMascots[i] ?? null,
      score: existingScores[name] ?? 0,
    }));
    const currentRosterIds = teamRosterIds.slice(0, numTeams);
    setRosterSaveStatus("saving");
    upsertTeamRoster(classId, currentTeams, currentRosterIds)
      .then(({ roster, resolvedIds }) => {
        setTeamRoster(roster);
        // Write the resolved ids (including any freshly created for a slot that had none) back
        // into per-slot state, so the NEXT edit updates these same rows instead of matching by
        // name alone again — this is what stops a slot from drifting to a fresh duplicate entry
        // every time it's renamed.
        setTeamRosterIds(prev => {
          const next = [...prev];
          resolvedIds.forEach((id, i) => { next[i] = id; });
          teamSlotsRef.current = { ...teamSlotsRef.current, rosterIds: next };
          return next;
        });
        setRosterSaveStatus("saved");
        setTimeout(() => setRosterSaveStatus("idle"), 1400);
      })
      .catch(() => setRosterSaveStatus("idle"));
  };

  // Auto-save once a class is linked — teams named/edited on team-setup should feel automatically
  // saved (like a video game's autosave), not require an explicit button. A baseline snapshot is
  // captured any time activeClassId actually CHANGES to a different class (covers both the first
  // link and later switching to a different one via "Switch" — see dispatchPendingSave's "link"
  // branch, which resets the editing slots to blank defaults on every link so a switch can never
  // leave the previous class's team names sitting in the editor about to be autosaved into the new
  // class's roster). Reads teamSlotsRef, already kept in sync a few lines above this — its own
  // effect runs first in the same commit, so it reflects whatever the same click handler that
  // changed activeClassId also set in that same batch (startWithClass's pre-fill, or the reset on
  // link/switch) — so that hydration/reset never itself counts as an edit. Any later change that
  // actually differs from the baseline debounces a write via saveTeamsToRoster.
  const autosaveBaselineRef = useRef<{ names: string[]; colors: number[]; mascots: (string | null)[]; count: number } | null>(null);
  const prevActiveClassIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (activeClassId && activeClassId !== prevActiveClassIdRef.current) {
      const { names, colors, mascots, count } = teamSlotsRef.current;
      autosaveBaselineRef.current = { names: [...names], colors: [...colors], mascots: [...mascots], count };
    } else if (!activeClassId) {
      autosaveBaselineRef.current = null;
    }
    prevActiveClassIdRef.current = activeClassId;
  }, [activeClassId]);

  useEffect(() => {
    if (!activeClassId) return;
    // Still the untouched "Team Red"/"Team Blue" blank slate — e.g. a teacher just clicking the
    // "3" team-count button before naming anything, or hitting "Reset teams to normal" — nothing
    // real to save yet. Without this, those generic placeholder names got permanently written into
    // the class's saved-teams roster as if they were genuine picks, cluttering it with junk chips
    // indistinguishable from teams the teacher actually named.
    if (teamsUntouched) return;
    const baseline = autosaveBaselineRef.current;
    if (!baseline) return;
    const current = teamSlotsRef.current;
    const changed = current.count !== baseline.count
      || current.names.slice(0, current.count).some((n, i) => n !== baseline.names[i])
      || current.colors.slice(0, current.count).some((c, i) => c !== baseline.colors[i])
      || current.mascots.slice(0, current.count).some((m, i) => m !== baseline.mascots[i]);
    if (!changed) return;
    const timer = setTimeout(() => {
      saveTeamsToRoster(activeClassId);
      autosaveBaselineRef.current = { names: [...current.names], colors: [...current.colors], mascots: [...current.mascots], count: current.count };
    }, 800);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeClassId, teamNames, teamColors, teamMascots, numTeams, teamsUntouched]);

  // Game-select equivalent — here `teams` already IS the live, scored session (unlike setup,
  // where scores are still keyed off the previous session by name until handleSetup runs), so
  // this checkpoints those real scores to classes.teams as well as syncing the roster, with no
  // in-progress-game bookkeeping touched (no specific game has been chosen yet on this screen).
  // Same explicit-classId reasoning as saveTeamsToRoster above.
  const saveTeamsToClass = (classId: string | null = activeClassId) => {
    if (!classId) return;
    setActiveClassId(classId);
    addPlayedTopicsTo(classId);
    setTeamsSaveStatus("saving");
    Promise.all([
      saveTeams(classId, teams),
      upsertTeamRoster(classId, teams).then(({ roster }) => setTeamRoster(roster)),
    ])
      .then(() => {
        setTeamsSaveStatus("saved");
        setTimeout(() => setTeamsSaveStatus("idle"), 1400);
      })
      .catch(() => setTeamsSaveStatus("idle"));
  };

  // Index of the game card currently lit up mid-spin, or null when no spin is running.
  const [randomSpinIndex, setRandomSpinIndex] = useState<number | null>(null);
  const randomSpinTimeoutRef = useRef<number | null>(null);
  // Games left with "Back to games" since the last finished one; "Surprise Me!" skips them.
  const turnedDownRef = useRef<Set<string>>(new Set());
  // The "Leave this game?" question.
  const [leaveGameOpen, setLeaveGameOpen] = useState<false | "new" | "resumed">(false);

  useEffect(() => {
    return () => {
      if (randomSpinTimeoutRef.current !== null) window.clearTimeout(randomSpinTimeoutRef.current);
    };
  }, []);

  // Wheel-style reveal: hops the highlight across the game cards, starting fast and easing to a
  // stop on the randomly chosen game, then launches it — same picture as a spinning prize wheel.
  const playRandomGame = () => {
    if (loadingGame || randomSpinIndex !== null) return;

    // Steps through the games in on-screen order (grouped by block), not GAME_MODES order — the
    // highlight index is compared against that same order in GameSelectPanel. Narrowed by the
    // filter bar's current selection, same as the cards themselves — if a filter combination
    // leaves nothing to pick from, the button is disabled below before this can ever run on an
    // empty list.
    const games = filteredGameModes(categoryFilter);
    if (games.length === 0) return;
    // Never the game the class has just turned down with "Back to games" (unless nothing else is left).
    const fresh = games.filter(g => !turnedDownRef.current.has(g.id));
    const choices = fresh.length > 0 ? fresh : games;
    const targetIndex = games.indexOf(choices[Math.floor(Math.random() * choices.length)]);
    const totalSteps = games.length * 3 + targetIndex;

    const runStep = (step: number) => {
      setRandomSpinIndex(step % games.length);

      if (step >= totalSteps) {
        randomSpinTimeoutRef.current = window.setTimeout(() => {
          setRandomSpinIndex(null);
          startGame(games[targetIndex]);
        }, 500);
        return;
      }

      const progress = step / totalSteps;
      const delay = 45 + progress * progress * 280;
      randomSpinTimeoutRef.current = window.setTimeout(() => runStep(step + 1), delay);
    };

    runStep(0);
  };

  // `cls.teams` is a permanent, ever-growing ledger, not "today's lineup" — every normal save path
  // deliberately merges onto it forever (see lib/classes.ts's mergeTeamsForPersist) rather than
  // ever dropping a name, because the leaderboard sync trigger depends on exactly that to keep
  // every team's entry alive. A class that's used more than a handful of differently-named teams
  // across its history can end up with `cls.teams` far bigger than the 5-team-per-game cap this
  // app otherwise enforces everywhere — reproduced live: a class with 11 historical teams had
  // "Start New Game" and "Resume" both load all 11 as if they were meant to play today (teacher
  // report, 2026-12-22). `active_team_names` (wholesale-replaced on every save, never merged — see
  // its own comment on SavedClass) is the small, always-current subset this is actually for:
  // resolves to the real Team objects for just those names, capped to the plan's team limit, with
  // fresh sequential ids (0, 1, 2, ...) matching the same invariant handleSetup's own builtTeams
  // always has — reusing `cls.teams`' original (possibly non-sequential, post-filtering) ids here
  // would desync every piece of code that assumes a team's id equals its position. A class saved
  // before this field existed has it null; rather than guess which handful of a potentially-huge
  // history was actually "current," that's left as a blank slate — every one of its teams is still
  // one tap away from the Saved Teams roster panel.
  const resolveActiveTeams = (cls: SavedClass): Team[] => {
    const cap = isPaid ? 5 : FREE_PLAN_LIMITS.maxTeams;
    const activeNames = (cls.active_team_names ?? []).slice(0, cap);
    return activeNames
      .map(name => cls.teams.find(t => t.name.trim().toLowerCase() === name.trim().toLowerCase()))
      .filter((t): t is Team => !!t)
      .map((t, i) => ({ ...t, id: i }));
  };

  // Loads a class's own saved teams — names, colors, mascots, AND their actual current scores —
  // into the live editor state. Shared by startWithClass below and by dispatchPendingSave's "link"
  // branch further down, which used to call resetTeamsToNormal() instead (wiping every score to 0
  // the moment a teacher used "Switch"/"Load saved teams…" to link a class mid-sitting — a real,
  // reproducible report: "Santiago" showed 0 right after linking, before anyone had even picked a
  // team yet, because nothing ever re-loaded his actual saved score at that point).
  const hydrateTeamsFromClass = (cls: SavedClass) => {
    const activeTeams = resolveActiveTeams(cls);
    if (activeTeams.length === 0) return;
    setNumTeams(activeTeams.length);
    setTeamNames(prev => {
      const next = [...prev];
      activeTeams.forEach((t, i) => { next[i] = t.name; });
      return next;
    });
    setTeamColors(prev => {
      const next = [...prev];
      activeTeams.forEach((t, i) => {
        const idx = TEAM_COLORS.findIndex(c => c.name === t.color.name);
        next[i] = idx === -1 ? i : idx;
      });
      return next;
    });
    setTeamMascots(prev => {
      const next = [...prev];
      activeTeams.forEach((t, i) => { next[i] = t.mascot ?? null; });
      return next;
    });
    setTeams(activeTeams);
    // A real class's own saved teams, not a blank slate — a later roster tap in team-setup
    // should append to this lineup, not treat it as still-untouched placeholders to replace.
    setTeamsUntouched(false);
  };

  // "Start New Game" from My Classes — brings the class's persistent roster/scores into the
  // normal setup flow, same as if the teacher had typed those names in themselves.
  const startWithClass = (cls: SavedClass) => {
    playedWithoutClassRef.current.clear();
    setActiveClassId(cls.id);
    setActiveClassName(cls.name);
    // Pre-selects step 1 of Game Setup with this class's own level, so a teacher who already told
    // us "this is my B2 class" doesn't have to re-pick it every single time they start a game.
    setLevel(cls.default_level ?? "all");
    setTeamRoster(cls.team_roster ?? []);
    hydrateTeamsFromClass(cls);
    // Starting fresh on purpose supersedes whatever was left resumable on this class — if an
    // earlier session was abandoned without ever hitting Save & Exit or reaching its own natural
    // end (just closing the tab mid-game), its in_progress flag never got cleared, and "Resume"
    // on this class would otherwise keep offering that stale, superseded game forever, not
    // whatever's actually started here. Best-effort: if this fails, My Classes just shows one
    // extra (harmless) Resume option next time, not a reason to block starting the new game.
    // Passes the resolved ACTIVE subset, not cls.teams wholesale — clearProgress also writes
    // active_team_names (see its own comment in lib/classes.ts), and passing the full historical
    // ledger here would instantly re-inflate it back past the team cap for any class with more
    // than a handful of teams in its history, undoing resolveActiveTeams' whole point.
    if (cls.in_progress) clearProgress(cls.id, resolveActiveTeams(cls)).catch(() => {});
    setScreen("topic-select");
  };

  // Every way into a game goes through here, so "Back to games" can put the points back to what they
  // were before it. `resumed`: a saved game that was opened again.
  const beforeGameRef = useRef<{ teams: Team[]; rivals: ReturnType<typeof storedRivals>; resumed: boolean } | null>(null);
  const enterGame = (teamsBefore: Team[], resumed: boolean) => {
    beforeGameRef.current = { teams: teamsBefore, rivals: resumed ? null : storedRivals(), resumed };
    setLeaveGameOpen(false);
    setScreen("game");
  };

  // "Resume" from My Classes — skips setup/game-select entirely and drops straight back into
  // the exact game, teams, topics, and question pool that were in play when it was saved.
  const resumeClass = (cls: SavedClass) => {
    playedWithoutClassRef.current.clear();
    setActiveClassId(cls.id);
    setActiveClassName(cls.name);
    // Same fix as hydrateTeamsFromClass above: `cls.teams` is the class's whole history, not just
    // whoever was actually mid-game when this was saved — resolveActiveTeams narrows it to that.
    // Falls back to cls.teams itself (still capped) only for a class saved before active_team_names
    // existed, so an old in-progress save can still be resumed rather than landing on nothing.
    const activeTeams = resolveActiveTeams(cls);
    setTeams(activeTeams.length > 0 ? activeTeams : cls.teams.slice(0, isPaid ? 5 : FREE_PLAN_LIMITS.maxTeams));
    setSelectedTopics(cls.selected_topics ?? []);
    setLevel(cls.level ?? "all");
    setFocus(cls.focus ?? "all");
    const matchedGame = GAME_MODES.find(g => g.id === cls.selected_game) ?? null;
    setSelectedGame(matchedGame);
    setQuestions(cls.questions_snapshot ?? []);
    setMinefieldGridData((cls.minefield_grid_data as MinefieldGridData | MinefieldGridData[] | null) ?? null);
    setResumeGameState(cls.game_state ?? null);
    // The saved game this class was mid-playing no longer matches anything real (the only way
    // that happens is a game being renamed/retired since it was saved) — landing on "game" with
    // no selectedGame renders nothing at all and leaves the teacher on a blank, stuck screen with
    // no way back short of a refresh. Teams/topics/level/focus above are all still perfectly
    // valid, so send them to game-select with those already loaded and a clear explanation,
    // instead of a dead end — one tap to pick any current game and keep going with the same roster.
    if (!matchedGame) {
      setLoadError("That saved game isn't available anymore, but your teams and topics are still here — pick a game to keep going.");
      setScreen("game-select");
      return;
    }
    setLoadError("");
    // Resume normally skips team-setup (where Class Check-In gets started) entirely, so there's
    // usually no code yet to broadcast on — but if the teacher is already mid check-in for THIS
    // same class and resumes a different saved game for it, a checked-in phone should still follow.
    if (classSessionCode && cls.id === activeClassId) broadcastClassActiveGame(cls.selected_game ?? null);
    enterGame(activeTeams.length > 0 ? activeTeams : cls.teams.slice(0, isPaid ? 5 : FREE_PLAN_LIMITS.maxTeams), true);
  };

  // Same idea as resumeClass above, but for the local-only unlinked-session snapshot (see
  // unsavedSessionCandidate's own comment) — no class row to re-link, just the raw game state.
  const resumeUnsavedSession = (snap: UnsavedSession) => {
    playedWithoutClassRef.current.clear();
    setActiveClassId(null);
    setActiveClassName(null);
    setTeams(snap.teams);
    setSelectedTopics(snap.selectedTopics);
    setLevel(snap.level);
    setFocus(snap.focus);
    const matchedGame = GAME_MODES.find(g => g.id === snap.selectedGame) ?? null;
    setSelectedGame(matchedGame);
    setQuestions(snap.questionsSnapshot);
    setMinefieldGridData(snap.minefieldGridData);
    setResumeGameState(snap.gameState ?? null);
    setUnsavedSessionCandidate(null);
    clearUnsavedSession();
    // Same dead-end guard as resumeClass: a renamed/retired game still lands with teams/topics
    // loaded and a clear way forward instead of a blank "game" screen.
    if (!matchedGame) {
      setLoadError("That saved game isn't available anymore, but your teams and topics are still here — pick a game to keep going.");
      setScreen("game-select");
      return;
    }
    setLoadError("");
    enterGame(snap.teams, true);
  };

  // One button for the "sorry class, that's all the time we have today" moment — saves the exact
  // in-progress state, then backs out to My Classes so there's nothing left to accidentally keep
  // playing (and scoring) against an already-saved snapshot. A save that fails leaves the teacher
  // right where they were, so they can just try again.
  const saveToClass = async (classId: string) => {
    if (!selectedGame) return;
    setActiveClassId(classId);
    setSaveStatus("saving");
    try {
      await saveProgress(classId, {
        teams,
        selectedTopics,
        selectedGame: selectedGame.id,
        level,
        focus,
        questionsSnapshot: questions,
        minefieldGridData,
        gameState: serializeStateRef.current?.() ?? null,
      });
      addPlayedTopicsTo(classId);
      upsertTeamRoster(classId, teams).then(({ roster }) => setTeamRoster(roster)).catch(() => {});
      // This session is now class-linked, so the Supabase-backed autosave above takes over --
      // the local unlinked-session snapshot would otherwise sit there offering to "restore" a
      // game that's actually already saved for real.
      clearUnsavedSession();
      setUnsavedSessionCandidate(null);
      setSaveStatus("saved");
      setTimeout(() => { setSaveStatus("idle"); setScreen("classes"); }, 900);
    } catch {
      setSaveStatus("error");
      setTimeout(() => setSaveStatus("idle"), 3000);
    }
  };

  // Games started directly (not via "My Classes") have no activeClassId yet — instead of hiding
  // a save button entirely in that case, open a quick pick-or-create prompt so the save still
  // lands somewhere, then behaves exactly like a class-linked save from then on. Shared by all
  // pending actions (mid-game Save & Exit, game-select's "Save teams to class", team-setup's
  // "Load saved teams") — pendingSaveAction remembers which one to actually run once a class
  // comes back from the picker.
  // My Classes/Leaderboard/My Profile/Billing (and the free-tier team-count lock, which also
  // points at Billing) all need a real account to show anything meaningful — wraps the same
  // setScreen call those buttons already made, so a click behaves exactly as before once logged
  // in, and opens the auth prompt first when it isn't.
  // The first-time tour and the monthly "What's new" popup (home page only). The closed flags keep
  // them shut straight away; markNoticesSeen is what remembers it for next time.
  const [closedNotices, setClosedNotices] = useState({ tour: false, whatsNew: false });
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  const closeTour = useCallback(() => {
    if (!user || role !== "teacher" || getSeenNotices(user).tour || !isNewTeacher(user)) return;
    setClosedNotices({ tour: true, whatsNew: true });
    markNoticesSeen(user, { tour: true, whatsNew: whatsNewPeriod() });
  }, [user, role]);
  const closeWhatsNew = useCallback(() => {
    setWhatsNewOpen(false);
    setClosedNotices(c => ({ ...c, whatsNew: true }));
    if (user && getSeenNotices(user).whatsNew !== whatsNewPeriod()) markNoticesSeen(user, { whatsNew: whatsNewPeriod() });
  }, [user]);

  const goToAccountScreen = (target: "classes" | "students" | "leaderboard" | "profile" | "billing") => {
    if (isAnonymousRef.current) {
      const reason = target === "classes" ? "to open My Classes"
        : target === "students" ? "to add your students"
        : target === "leaderboard" ? "to see the leaderboard"
        : target === "profile" ? "to open My Profile"
        : "to upgrade your plan";
      onRequireAuth?.(reason, () => setScreen(target));
      return;
    }
    setScreen(target);
  };

  const openSavePicker = (action: "exit" | "link" | "teams") => {
    // Saving/resuming into a class needs an account to save TO — see startGame's matching gate.
    if (isAnonymousRef.current) {
      onRequireAuth?.("to save your teams to a class", () => openSavePicker(action));
      return;
    }
    setPendingSaveAction(action);
    setPickerError(null);
    setPickerClasses(null);
    setShowSavePicker(true);
    listClasses()
      .then(setPickerClasses)
      .catch(err => setPickerError(err instanceof Error ? err.message : "Couldn't load your classes."));
  };

  const handleSaveAndExit = () => {
    if (!selectedGame) return;
    if (activeClassId) {
      saveToClass(activeClassId);
      return;
    }
    openSavePicker("exit");
  };

  // Game-select screen's "Save teams to class" — see openSavePicker above.
  const handleSaveTeamsToClass = () => {
    if (activeClassId) {
      saveTeamsToClass(activeClassId);
      return;
    }
    openSavePicker("teams");
  };

  // Runs whichever action was pending once a class has actually been picked/created — takes the
  // full class row (not just an id) since "link" needs its team_roster right away, with no round
  // trip back through listClasses. "link" just hydrates state in place (same data startWithClass
  // loads) rather than running a save — that's what turns this picker into a "which save file"
  // prompt instead of a one-way save action.
  const dispatchPendingSave = (cls: SavedClass) => {
    const action = pendingSaveAction;
    setPendingSaveAction(null);
    if (action === "link") {
      playedWithoutClassRef.current.clear();
      // Switching to a different class mid-sitting — any check-in still active is for the OLD
      // class and must not keep broadcasting under its old code (a teacher switching classes has
      // to explicitly re-click "Start Class Check-In" for the new one).
      if (classSessionCode) closeClassSession();
      setActiveClassId(cls.id);
      setActiveClassName(cls.name);
      setTeamRoster(cls.team_roster ?? []);
      // Loads this class's own saved teams — names AND their real current scores, same as
      // startWithClass — rather than blanking the editor to Team Red/Team Blue at 0. Switching from
      // an already-linked class straight to a different one still can't leave the FIRST class's team
      // names sitting in the editor about to autosave into the SECOND class's roster: a class with no
      // CURRENTLY active teams (hydrateTeamsFromClass no-ops when resolveActiveTeams finds none —
      // either a genuinely empty class, or one saved before active_team_names existed) still needs
      // the clean slate, so that case falls through to the same reset as before. Checked via
      // resolveActiveTeams, not cls.teams.length, for the same reason hydrateTeamsFromClass itself
      // does: cls.teams can be a large historical ledger with nothing currently active in it.
      if (resolveActiveTeams(cls).length > 0) hydrateTeamsFromClass(cls); else resetTeamsToNormal();
    } else if (action === "teams") saveTeamsToClass(cls.id);
    else saveToClass(cls.id);
  };

  const handlePickClassForSave = (cls: SavedClass) => {
    setShowSavePicker(false);
    dispatchPendingSave(cls);
  };

  const handleCreateClassForSave = async () => {
    if (!pickerNewName.trim()) return;
    setPickerBusy(true);
    setPickerError(null);
    try {
      const created = await createClass(pickerNewName.trim(), pickerNewSchool.trim() || null, pickerNewLevel === "all" ? null : pickerNewLevel);
      setPickerNewName("");
      setPickerNewSchool("");
      setPickerNewLevel("all");
      setShowSavePicker(false);
      dispatchPendingSave(created);
    } catch (err) {
      setPickerError(err instanceof Error ? err.message : "Couldn't create the class.");
    } finally {
      setPickerBusy(false);
    }
  };

  // Shared between the modal picker (mid-game Save & Exit, game-select's "Save teams to class")
  // and team-setup's inline slide-out drawer (see renderClassLinkDrawer below) — same list-or-
  // create-a-class body, just mounted in two different containers. `listMaxHeight` lets the drawer
  // cap the class list to a scrollable region instead of growing the whole page.
  const renderClassPickerBody = (listMaxHeight?: string) => (
    <>
      {pickerError && <div style={{ background: "#FEE2E2", color: "#991B1B", padding: "8px 12px", borderRadius: "8px", fontSize: "13px", marginBottom: "12px" }}>{pickerError}</div>}

      {pickerClasses === null ? (
        <div style={{ textAlign: "center", color: "#6B7280", padding: "16px 0" }}>Loading your classes…</div>
      ) : pickerClasses.length > 0 ? (
        <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginBottom: "16px", maxHeight: listMaxHeight, overflowY: listMaxHeight ? "auto" : undefined, paddingRight: listMaxHeight ? "4px" : undefined }}>
          {pickerClasses.map(cls => (
            <button
              key={cls.id} onClick={() => handlePickClassForSave(cls)}
              style={{ textAlign: "left", background: "#F0F9FF", border: "2px solid #E5E7EB", borderRadius: "10px", padding: "10px 14px", cursor: "pointer", fontWeight: 700, color: theme.heroBg[0], fontSize: "14px", flexShrink: 0 }}
            >
              {cls.name}
              {cls.in_progress && pendingSaveAction !== "link" && <span style={{ display: "flex", alignItems: "center", gap: "4px", fontWeight: 500, fontSize: "12px", color: "#B45309", marginTop: "2px" }}><Icon name="warning" size={11} /> Has a game in progress — saving here will replace it</span>}
            </button>
          ))}
        </div>
      ) : null}

      {!isPaid && pickerClasses !== null && pickerClasses.length >= FREE_PLAN_LIMITS.maxClasses ? (
        <div style={{ background: "#F0F9FF", border: "2px dashed #93C5FD", borderRadius: "10px", padding: "14px", textAlign: "center" }}>
          <div style={{ fontSize: "13px", color: "#374151", fontWeight: "700", marginBottom: "8px" }}>Free plan is limited to {FREE_PLAN_LIMITS.maxClasses} class. Upgrade for unlimited classes.</div>
          <button
            onClick={() => { setShowSavePicker(false); setScreen("billing"); }}
            style={{ background: `linear-gradient(135deg,${theme.accent[0]},${theme.accent[1]})`, color: "white", border: "none", borderRadius: "10px", padding: "8px 16px", fontWeight: 800, cursor: "pointer", fontFamily: theme.headingFont, display: "inline-flex", alignItems: "center", gap: "6px" }}
          >
            <Icon name="gem" size={14} /> Upgrade
          </button>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          <div style={{ fontWeight: 900, fontSize: "15px", color: theme.heroBg[0] }}>{pickerClasses && pickerClasses.length > 0 ? "Or make a new class" : "Make a new class"}</div>
          <input
            aria-label="Class name" value={pickerNewName} onChange={e => setPickerNewName(e.target.value)} placeholder="e.g. Tuesday B2 Advanced"
            style={{ padding: "10px 12px", borderRadius: "10px", border: "2px solid #94A3B8", fontSize: "14px", boxSizing: "border-box" }}
          />
          <input
            aria-label="School (optional)" value={pickerNewSchool} onChange={e => setPickerNewSchool(e.target.value)} placeholder="School (optional)"
            style={{ padding: "10px 12px", borderRadius: "10px", border: "2px solid #94A3B8", fontSize: "14px", boxSizing: "border-box" }}
          />
          <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
            <span style={{ fontSize: "12px", color: "#6B7280", fontWeight: "700", marginRight: "2px" }}>Level:</span>
            {LEVELS_META.map(l => (
              <button
                key={l.id} type="button" onClick={() => setPickerNewLevel(l.id)}
                style={{
                  background: pickerNewLevel === l.id ? l.color : "white",
                  color: pickerNewLevel === l.id ? "white" : "#374151",
                  border: `2px solid ${pickerNewLevel === l.id ? l.color : "#E5E7EB"}`,
                  borderRadius: "8px", padding: "5px 10px", cursor: "pointer", fontWeight: "700", fontSize: "12px",
                }}
              >
                {l.id === "all" ? "Any" : l.id}
              </button>
            ))}
          </div>
          <button
            onClick={handleCreateClassForSave} disabled={pickerBusy || !pickerNewName.trim()}
            style={{ background: `linear-gradient(135deg,${theme.accent[0]},${theme.accent[1]})`, color: "white", border: "none", borderRadius: "10px", padding: "10px 16px", fontWeight: 800, cursor: pickerBusy ? "default" : "pointer", opacity: pickerBusy || !pickerNewName.trim() ? 0.6 : 1, fontFamily: theme.headingFont }}
          >
            Create class
          </button>
        </div>
      )}
    </>
  );

  // The modal picker — still used for mid-game Save & Exit and game-select's "Save teams to
  // class", where there's no "Saved Teams" panel to slide a drawer out of. Team-setup's own
  // "link"/"switch" action uses renderClassLinkDrawer below instead (see openSavePicker's callers).
  const renderSavePicker = () => (
    showSavePicker && pendingSaveAction !== "link" && (
      <div style={{ position: "fixed", inset: 0, background: "rgba(15,10,46,0.75)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 2000, padding: "20px" }}>
        <div style={{ background: "white", borderRadius: "20px", padding: "24px", maxWidth: "420px", width: "100%", maxHeight: "80vh", overflowY: "auto", fontFamily: "'Segoe UI',system-ui,sans-serif" }}>
          <h3 style={{ margin: "0 0 6px", fontSize: "18px", fontWeight: 900, color: theme.heroBg[0], fontFamily: theme.headingFont }}>Save to which class?</h3>
          <p style={{ margin: "0 0 16px", fontSize: "13px", color: "#6B7280" }}>Pick a class or make a new one. You'll find it later in My Classes.</p>
          {renderClassPickerBody()}
          <button onClick={() => setShowSavePicker(false)} style={{ marginTop: "16px", background: "none", border: "none", color: "#374151", fontWeight: 700, cursor: "pointer" }}>Cancel</button>
        </div>
      </div>
    )
  );

  // Team-setup's "Load saved teams…"/"Switch" — expands in place under the Saved Teams panel
  // instead of a modal dialog, so picking a class reads as part of that panel rather than an
  // interruption. The class list itself scrolls within a fixed height once there are more than a
  // handful, rather than the drawer (or the whole page) growing indefinitely.
  const renderClassLinkDrawer = () => (
    showSavePicker && pendingSaveAction === "link" && (
      <div className="cc-slide-drawer" style={{ margin: "14px auto 0", maxWidth: "460px", textAlign: "left", border: `2px solid ${hexToRgba(theme.accentSolid, 0.3)}`, borderRadius: "12px", padding: "14px", background: "#F8FAFF" }}>
        <p style={{ margin: "0 0 12px", fontSize: "14px", color: "#374151" }}>Pick a class to bring back its teams and points, or make a new one.</p>
        {renderClassPickerBody("220px")}
        <button onClick={() => setShowSavePicker(false)} style={{ marginTop: "12px", background: "none", border: "none", color: "#374151", fontWeight: 700, cursor: "pointer", fontSize: "13px" }}>Cancel</button>
      </div>
    )
  );

  // Topic-select's "Continue" — the only validation that ever belonged to topic selection, not
  // team setup, so it moves with the split rather than staying on handleSetup below. This path
  // never carries a pending lesson (that's picked from the Lesson Plan index instead), but clears
  // it defensively so team-setup's CTA can never misroute on state left over from a prior visit.
  const handleContinueToTeamSetup = () => {
    setLoadError("");
    if (selectedTopics.length === 0) {
      setLoadError("Choose at least one topic.");
      return;
    }
    setPendingLessonTopicId(null);
    setScreen("team-setup");
  };

  const handleSetup = async () => {
    const existingScores = Object.fromEntries(teams.map(t => [t.name, t.score]));
    // `teams` only ever reflects whoever was active in the session that's currently loaded in
    // memory — if that was a smaller lineup (e.g. one student played solo last time), a name not
    // in it isn't necessarily new; it may just have sat out, with its real score still safely on
    // the class record. Falling back straight to 0 here is exactly what silently zeroed out two
    // students' scores after a one-student sitting and then selecting all three again (feedback:
    // "the other two students had lost their points"). Fetch the class's actual last-persisted
    // scores as a fallback before ever defaulting to 0, so a name only reads as genuinely new if
    // it isn't in EITHER source.
    let persistedScores: Record<string, number> = {};
    const rivalsByName = new Map(teams.map(t => [t.name, t.rivals]));
    if (activeClassId) {
      try {
        const cls = await getClass(activeClassId);
        persistedScores = Object.fromEntries((cls?.teams ?? []).map(t => [t.name, t.score]));
        cls?.teams.forEach(t => { if (t.rivals) rivalsByName.set(t.name, t.rivals); });
      } catch {
        // Best-effort — if this fails, fall through to the same 0-default as before rather than
        // blocking setup entirely over a transient fetch error.
      }
    }
    const builtTeams = teamNames.slice(0, numTeams).map((name, i) => ({
      id: i, name, color: TEAM_COLORS[teamColors[i] ?? i], mascot: teamMascots[i] ?? null,
      score: existingScores[name] ?? persistedScores[name] ?? 0, rivals: rivalsByName.get(name),
    }));
    if (builtTeams.every(t => t.score === 0)) forgetRivals();
    setTeams(builtTeams);
    if (activeClassId) {
      upsertTeamRoster(activeClassId, builtTeams, teamRosterIds.slice(0, numTeams))
        .then(({ roster, resolvedIds }) => {
          setTeamRoster(roster);
          // Same write-back saveTeamsToRoster does, so a Class Check-In started right after Continue
          // already knows each team's saved id (used to link student accounts to their team).
          setTeamRosterIds(prev => {
            const next = [...prev];
            resolvedIds.forEach((id, i) => { next[i] = id; });
            return next;
          });
        })
        .catch(() => {});
    }
    // A pending lesson topic means the teacher arrived here via the Lesson Plan index (topic
    // already fixed before this screen was ever reached) — send them into that lesson's slideshow
    // instead of the usual game-select.
    setScreen(pendingLessonTopicId ? "lessonplan-play" : "game-select");
  };

  const toggleTopicSelection = (topicValue: string) => {
    setSelectedTopics(current => {
      if (current.includes(topicValue)) {
        return current.filter(value => value !== topicValue);
      }

      return [...current, topicValue];
    });
  };

  const selectAllVisibleTopics = () => {
    const visibleTopicValues = getFilteredTopicOptions(level, focus)
      .filter(o => matchesTopicSearch(o.label, topicSearch))
      .map(o => o.value);
    setSelectedTopics(current => uniqueValues([...current, ...visibleTopicValues]));
  };

  const clearSelectedTopics = () => {
    setSelectedTopics([]);
  };

  // Torn down at every place activeClassId itself gets cleared or switched to a different class
  // (see the "Done with this class"/topic-select Back/Learn-lesson-plan-entry/"Switch class"
  // sites below) — a stale channel left open would keep broadcasting the OLD class's roster/game
  // state under a code nobody should still be using.
  const closeClassSession = () => {
    closeChannel(classChannelRef.current);
    classChannelRef.current = null;
    classActiveGameRef.current = null;
    setClassSessionCode(null);
    setClassConnectedTeamIds(new Set());
  };

  // The explicit "Start Class Check-In" button — kept as its own name since that's what the button
  // calls, but the real logic now lives in ensurePhoneSession below (shared with the implicit path:
  // a game asking for a phone session on its own, see onRequestPhoneSession).
  const handleStartClassCheckIn = () => ensurePhoneSession();

  // A persistent, single floating badge for the whole class-linked sitting — shown on every
  // screen a class session realistically spans (topic-select, game-select, game, results) EXCEPT
  // team-setup, which already shows the QR inline (see the plan: one-time-only by the teacher's
  // own choice, not a gap to patch over with a second copy here). Each of the 9 phone-capable
  // games suppresses its OWN PhoneReconnectBadge whenever presetPhoneSession is set (see those
  // files), so this is always the only floating "reconnect a phone" button on screen at once —
  // never two competing ones, and never one pointing at the wrong (per-game, not class-level)
  // join URL.
  const renderClassCheckInBadge = () => classSessionCode ? (
    <PhoneReconnectBadge
      sessionCode={classSessionCode}
      joinUrl={`${window.location.origin}${window.location.pathname}?classJoin=${classSessionCode}`}
      teams={teams}
      connectedTeamIds={classConnectedTeamIds}
      accent={theme.accentSolid}
      panelBg="linear-gradient(160deg,#1E293B,#0F172A)"
      borderColor={`${theme.accentSolid}66`}
    />
  ) : null;

  // The teams phones can join. On Team Setup that is what's on the page right now: `teams` is only
  // rebuilt on Continue, so a team added or renamed there would otherwise be missing from phones.
  const phoneTeams = useMemo<Team[]>(() => screen !== "team-setup" ? teams : teamNames.slice(0, numTeams).map((name, i) => ({
    id: i, name, color: TEAM_COLORS[teamColors[i] ?? i], mascot: teamMascots[i] ?? null, score: 0,
  })), [screen, teams, teamNames, numTeams, teamColors, teamMascots]);

  // Broadcasts the class channel's current state — called immediately on every relevant change
  // (see the two call sites in startGame/handleGameEnd/resumeClass below) AND on a standing
  // interval, same "resend regardless of change" liveness convention every other phone-mode game
  // channel already uses (see e.g. OrderUpGame.tsx's own sendState/interval pair) — a phone that
  // subscribes mid-sitting gets a fresh copy within one interval tick instead of waiting for the
  // next actual game switch.
  const sendClassSessionState = useCallback(() => {
    const channel = classChannelRef.current;
    if (!channel) return;
    // Which saved team (classes.team_roster entry) each on-screen team is, so a logged-in student's
    // phone can remember/auto-pick "my team". Team ids are slot indexes, parallel to teamRosterIds;
    // when a slot never got its id written back (a quick Continue before the autosave ran) the same
    // name match upsertTeamRoster itself falls back to is used instead. Purely additive — phones
    // without accounts ignore it.
    const rosterIdFor = (t: Team): string | null => {
      const bySlot = typeof t.id === "number" ? teamRosterIds[t.id] : null;
      if (bySlot) return bySlot;
      const key = t.name.trim().toLowerCase();
      return teamRoster.find(r => r.name.trim().toLowerCase() === key)?.id ?? null;
    };
    const payload: ClassSessionStatePayload = {
      activeGame: classActiveGameRef.current,
      classId: activeClassId,
      roster: phoneTeams.map(t => ({ id: t.id, name: t.name, color: t.color, mascot: t.mascot, rosterId: rosterIdFor(t) })),
      connectedTeamIds: Array.from(classConnectedTeamIds),
      ts: Date.now(),
    };
    channel.send({ type: "broadcast", event: "state", payload });
  }, [phoneTeams, classConnectedTeamIds, activeClassId, teamRosterIds, teamRoster]);

  useEffect(() => {
    if (!classSessionCode) return;
    sendClassSessionState();
    const interval = setInterval(sendClassSessionState, 4000);
    return () => clearInterval(interval);
  }, [classSessionCode, sendClassSessionState]);

  // Unmount-only safety net — Supabase presence times out server-side on its own, but this keeps
  // a hard navigation away from ever leaking the channel client-side.
  useEffect(() => {
    return () => closeChannel(classChannelRef.current);
  }, []);

  // The single hook point for "a new game (or no game) is now active" — sets the ref synchronously
  // (read by sendClassSessionState's closure) and fires one broadcast right away rather than
  // waiting for the next interval tick, so a checked-in phone switches the instant the teacher does.
  const broadcastClassActiveGame = (gameId: string | null) => {
    classActiveGameRef.current = gameId;
    sendClassSessionState();
  };

  // Starts (or, if already running, just returns) the class-level session — the single mechanism
  // behind both "Start Class Check-In" and a game's own "Play on Phones" picking up a class-level
  // code on its own the first time it's used. Teacher feedback: switching from Race Track straight
  // into Bounty Board made students rescan a second QR, because without this, each game only ever
  // generated its OWN one-off code — Class Check-In (the thing that already makes a checked-in
  // phone follow the teacher from game to game with no rescanning) only ever started if the teacher
  // remembered to tap that button BEFORE any student scanned anything. Idempotent (returns the
  // existing code rather than generating a second one) so it's always safe to call from a game that
  // doesn't know whether Class Check-In already happened elsewhere.
  const ensurePhoneSession = (): string => {
    if (classSessionCode) return classSessionCode;
    const code = generateSessionCode();
    setClassSessionCode(code);
    const channel = openClassSessionChannel(code);
    classChannelRef.current = channel;
    channel.on("presence", { event: "sync" }, () => {
      const presenceState = channel.presenceState<{ teamId: string | number }>();
      const ids = new Set<string | number>();
      Object.values(presenceState).forEach(entries => entries.forEach(entry => ids.add(entry.teamId)));
      setClassConnectedTeamIds(ids);
    });
    channel.subscribe();
    // Called mid-game (not just from the pre-game "Start Class Check-In" button), so the usual
    // startGame-time broadcast already ran and no-opped against a still-null classSessionCode —
    // this is what tells a phone that just landed on ClassJoinScreen which game to actually open.
    classActiveGameRef.current = selectedGame?.id ?? null;
    sendClassSessionState();
    return code;
  };

  const startGame = async (mode: GameMode) => {
    // The one choke point every "Play" entry reaches (game-select's own tiles, the Lesson Plans
    // hand-off, and the "Surprise me" wheel spin) — gating here instead of at each call site means
    // none of them can ever bypass it. See isAnonymousRef's own comment for why this reads the ref,
    // not the prop directly.
    if (isAnonymousRef.current) {
      onRequireAuth?.("to start this game", () => startGame(mode));
      return;
    }
    setSelectedGame(mode);
    setLoadingGame(true);
    setLoadError("");
    // Every fresh game launch (as opposed to "Resume") starts cold — clears out any snapshot left
    // over from an earlier resume in this same session so it can never leak into an unrelated game.
    setResumeGameState(null);
    setPaused(false);
    // Starting a brand-new game abandons whatever unlinked-session snapshot was sitting in
    // localStorage (if any) -- it's about to be overwritten with this new game's own progress, and
    // keeping the old one around would offer the WRONG game back on a later crash/reload.
    clearUnsavedSession();
    setUnsavedSessionCandidate(null);

    try {
      // The one place this file ever needs the actual question content, not just topic metadata —
      // loaded on demand right here instead of a top-level import (see the import comment above).
      const TOPIC_LIBRARY = await loadTopicLibrary();
      const selectedEntries = getSelectedTopicEntries(selectedTopics, TOPIC_LIBRARY);
      if (selectedEntries.length === 0) {
        setLoadError("Topic data not found.");
        setLoadingGame(false);
        return;
      }

      if (mode.id === "minefield") {
        const minefieldGrids = buildMinefieldGrids(selectedEntries);
        if (minefieldGrids.length === 0) {
          setLoadError("Minefield grid data not found for the selected topic.");
          setLoadingGame(false);
          return;
        }

        setMinefieldGridData(minefieldGrids.length === 1 ? minefieldGrids[0] : minefieldGrids);
        setQuestions([]);
        if (classSessionCode) broadcastClassActiveGame(mode.id);
        enterGame(teams, false);
        setLoadingGame(false);
        return;
      }

      // Parallel to selectedEntries (same filter as getSelectedTopicEntries, same order) -- safe to
      // zip by index, unlike selectedTopics itself, which may contain a topic id that never
      // resolved in TOPIC_LIBRARY and would misalign a direct zip (same reasoning the vault/spy/
      // zombie branches below already rely on, just via their own per-topic lookup instead).
      // Used to tag every question with sourceTopic so a flagged prompt (FlagPromptButton) can
      // always be traced back to which topic it came from, even out of a mixed selection -- before
      // this, only vault/spy/zombie tagged anything, so every other game's flags had no topic at
      // all for the admin feedback queue to show.
      const survivingTopicValues = selectedTopics.filter(value => Boolean(TOPIC_LIBRARY[value as keyof typeof TOPIC_LIBRARY]));
      const questionBuckets = selectedEntries.map((entry, i) => (entry.questions ?? []).map(q => ({ ...q, sourceTopic: survivingTopicValues[i] })));
      const cardTaskBuckets = selectedEntries.map((entry, i) => cardTasksAsQuestions(entry.cardTasks ?? []).map(q => ({ ...q, sourceTopic: survivingTopicValues[i] })));
      const allCardTasks = selectedEntries.flatMap(entry => entry.cardTasks ?? []);
      const selectedFocuses = uniqueValues(selectedTopics.map(value => getTopicOption(value)?.focus).filter((value): value is string => Boolean(value)));
      const isMixedSelection = selectedTopics.length > 1;
      const isThemeOnlySelection = selectedFocuses.length === 1 && selectedFocuses[0] === "theme";
      const mixByTopic = (buckets: QuestionData[][]) => isMixedSelection ? buildBalancedMixedPool(buckets) : shuffle(buckets.flat());

      let qs: QuestionData[] = [];

      if (mode.id === "auction") {
        qs = mixByTopic(selectedEntries.map((entry, i) => (entry.auctionSentences ?? []).map(s => ({ ...s, sourceTopic: survivingTopicValues[i] }))));
      } else if (mode.id === "cards") {
        qs = mixByTopic(cardTaskBuckets);
      } else if (mode.id === "spy") {
        // Tagged with which selected topic each round came from (by TOPIC_OPTIONS value, looked up
        // per-topic rather than zipped by index against selectedEntries, since that array silently
        // drops any topic value that doesn't resolve in TOPIC_LIBRARY and would misalign a zip) —
        // SpyAmongUsGame uses this to scope its guess options to "same topic" instead of the whole
        // mixed pool.
        qs = mixByTopic(selectedTopics.map(value => {
          const entry = TOPIC_LIBRARY[value as keyof typeof TOPIC_LIBRARY] as TopicLibraryEntry | undefined;
          return (entry?.spyRounds ?? []).map(r => ({ ...r, spySourceTopic: value }));
        }));
      } else if (mode.id === "zombie") {
        // Zombie Siege reuses Spy Among Us's spyRounds content (crewmateTopic/crewmatePrompt) for
        // its sentence-response prompts — short grammar-topic labels with a scenario/example-word
        // cue, not the fixed-answer drill format the other mixed-pool games use. Tagging follows
        // the same per-topic-lookup reasoning as the "spy" branch above.
        // Also merges in a three-tier easy on-ramp (per teacher request), mapped onto the same
        // crewmateTopic/crewmatePrompt shape so SiegeQuestionCard needs no structural changes:
        // - halfSentences where a topic has it (sentence-starter items a team completes aloud),
        //   tagged type:"finish the sentence" — authored for every topic in the library.
        // - every topic's own cardTasks (already guaranteed non-empty, see the Card Shuffle
        //   round-shortfall fix), tagged type:"speaking task" — a single open task with no
        //   crewmate/spy roleplay framing, so it reads as easier than the full spyRounds prompt
        //   even though it's not grammar-scoped the way halfSentences is.
        // ZombieSiegeGame's own round-based picking logic (pickNextQuestion) is what actually
        // prefers one tier over another for a given round; topics missing a tier just fall through
        // to the next one down, all the way to spyRounds exactly as before any of this existed.
        qs = mixByTopic(selectedTopics.map(value => {
          const entry = TOPIC_LIBRARY[value as keyof typeof TOPIC_LIBRARY] as TopicLibraryEntry | undefined;
          return [
            ...(entry?.spyRounds ?? []).map(r => ({ ...r, spySourceTopic: value })),
            ...(entry?.halfSentences ?? []).map(h => ({
              // crewmateTopic is set to the starter/task itself (never displayed for this type —
              // see SiegeQuestionCard) purely so pickNextQuestion's "don't immediately repeat the
              // same crewmateTopic" dedup logic treats each item as distinct, instead of every
              // item in a tier colliding under one shared label.
              type: "finish the sentence" as const,
              crewmateTopic: h.starter,
              crewmatePrompt: h.starter,
              hint: h.hint,
              answer: h.exampleCompletion,
              spySourceTopic: value,
            })),
            ...(entry?.cardTasks ?? []).map(ct => ({
              type: "speaking task" as const,
              crewmateTopic: ct.task,
              crewmatePrompt: ct.task,
              spySourceTopic: value,
            })),
          ];
        }));
      } else if (mode.id === "hotseat" || mode.id === "relay") {
        qs = mixByTopic(selectedEntries.map((entry, i) => (entry.hotSeatWords ?? []).map(w => ({ ...w, sourceTopic: survivingTopicValues[i] }))));
      } else if (mode.id === "hotpotato") {
        qs = mixByTopic(selectedEntries.map((entry, i) => (entry.hotPotatoPrompts ?? []).map(p => ({ ...p, sourceTopic: survivingTopicValues[i] }))));
      } else if (mode.id === "orderup") {
        // Merges two source arrays no other branch combines: transform-tagged rewrite-sentence
        // items (grammar targets) and hotSeatWords (vocab targets) — OrderUpGame splits this back
        // into its two pools by shape (q.transform vs q.word), same "merge upstream, filter-by-
        // shape downstream" pattern Battleship/Castle already use for questions+cardTasks.
        qs = mixByTopic(selectedEntries.map((entry, i) => [
          ...questionBuckets[i].filter(q => q.type === "rewrite sentences" && q.transform),
          ...(entry.hotSeatWords ?? []).map(w => ({ ...w, sourceTopic: survivingTopicValues[i] })),
        ]));
      } else if (mode.id === "battleship") {
        // Battleship's identity is error-hunting: always merge entry.questions (which now
        // includes L1-interference-flavored mistakes for theme content) with cardTasks,
        // rather than dropping grammar content entirely for theme-only selections.
        qs = mixByTopic(selectedEntries.map((_entry, index) => [...questionBuckets[index], ...cardTaskBuckets[index]]));
      } else if (mode.id === "castle" || mode.id === "racetrack" || mode.id === "whack" || mode.id === "rocket" || mode.id === "bounty") {
        qs = mixByTopic(selectedEntries.map((_entry, index) => [...questionBuckets[index], ...cardTaskBuckets[index]]));
      } else if (mode.id === "vault") {
        // Tagged with which selected topic each question came from (by TOPIC_OPTIONS value, looked
        // up per-topic rather than zipped by index against selectedEntries — same reasoning as
        // spy/zombie above). VaultHeistGame needs this because generic transform tags like
        // "negative"/"question" are shared across dozens of topics spanning many different tenses;
        // without knowing the source topic it can't scope a lock's category to one specific tense.
        qs = mixByTopic(selectedTopics.map(value => {
          const entry = TOPIC_LIBRARY[value as keyof typeof TOPIC_LIBRARY] as TopicLibraryEntry | undefined;
          return [...(entry?.questions ?? []), ...cardTasksAsQuestions(entry?.cardTasks ?? [])].map(q => ({ ...q, sourceTopic: value }));
        }));
      } else if (isThemeOnlySelection && allCardTasks.length > 0) {
        qs = mixByTopic(cardTaskBuckets);
      } else {
        qs = isMixedSelection
          ? mixByTopic(selectedEntries.map((_entry, index) => [...questionBuckets[index], ...cardTaskBuckets[index]]))
          : mixByTopic(questionBuckets);
      }

      // Card-task ("speaking task") objects only render correctly for games using the shared
      // QuestionCard component (vault, cards, battleship, castle/racetrack/whack/rocket, and the
      // generic default branch above) or that already merge cardTasks into their own pool.
      // Auction, Spy/Zombie, Hot Seat, Hot Potato, and Order Up each expect a completely different
      // object shape (sentence/isCorrect, crewmateTopic/spyTopic, word, prompt/answer, ticket
      // shape) - silently substituting cardTasks here for those games renders broken/empty content
      // (e.g. Auction showing empty quotation marks, since `s.sentence` is undefined on a
      // speaking-task object) instead of a clear "no content" message. Confirmed live: this exact
      // bug hit Auction when a topic (comparatives_superlatives) had zero auctionSentences.
      const CARDTASK_INCOMPATIBLE_MODES = new Set(["auction", "spy", "zombie", "hotseat", "hotpotato", "orderup", "relay"]);
      if (qs.length === 0 && allCardTasks.length > 0 && !CARDTASK_INCOMPATIBLE_MODES.has(mode.id)) {
        qs = mixByTopic(cardTaskBuckets);
      }

      if (qs.length === 0) {
        setLoadError("No game content found for the selected topic combination.");
        setLoadingGame(false);
        return;
      }

      setQuestions(isMixedSelection ? qs : shuffle(qs));
      if (classSessionCode) broadcastClassActiveGame(mode.id);
      enterGame(teams, false);
    } catch {
      setLoadError("An error occurred loading the game.");
    } finally {
      setLoadingGame(false);
    }
  };

  // Registered by whichever game is currently mounted (see GameProps.forceFinalRef) so the
  // top-bar "End Game" button can push it into its own final/results phase first, instead of
  // jumping straight past it to the app-level results screen.
  const forceFinalRef = useRef<(() => boolean) | null>(null);

  // Phase 2: registered by whichever full-board-state game is currently mounted (see
  // GameProps.serializeStateRef) so "Save & Exit" can capture its exact in-progress state
  // (cracked locks, revealed tiles, etc.) instead of always saving game_state as null. Only the
  // 8 full-state-tier games register into this — the rest leave it untouched, so saving under
  // them just keeps behaving like session-level-only save (round restarts on resume).
  const serializeStateRef = useRef<(() => unknown) | null>(null);
  // The game_state snapshot restored by "Resume" (see resumeClass below), fed back in as
  // initialGameState so the freshly-mounted game can seed itself from it instead of starting
  // cold. Cleared whenever a game is started fresh (see startGame) so a stale snapshot from an
  // earlier resume can never leak into an unrelated new game.
  const [resumeGameState, setResumeGameState] = useState<unknown>(null);
  // Meaningful for the continuous-real-time games (Zombie Siege, Order Up, and Rocket Fuel's phone
  // mode, where every connected device runs its own clock with nobody pacing it) — see
  // GameProps.paused. Every other game is turn-based and has nothing running that needs a pause,
  // so the header button below only ever appears for those.
  const [paused, setPaused] = useState(false);
  const [soundEnabled, setSoundEnabledState] = useState(isSoundEnabled);
  useEffect(() => onSoundEnabledChange(setSoundEnabledState), []);
  const [musicEnabled, setMusicEnabledState] = useState(isMusicEnabled);
  useEffect(() => onMusicEnabledChange(setMusicEnabledState), []);

  // A topic counts as covered as soon as a game for a class starts (not only when it reaches Results):
  // a game that is saved and resumed later, abandoned when class ends, or closed with the tab still
  // means the class worked on that topic. Re-recording the same topic is a harmless no-op.
  useEffect(() => {
    if (screen !== "game") return;
    if (!activeClassId) selectedTopics.forEach(id => playedWithoutClassRef.current.add(id));
    else if (selectedTopics.length > 0) void recordClassCoverage(activeClassId, selectedTopics);
  }, [screen, activeClassId, selectedTopics]);
  // Same for a Lesson Plan taught to a class.
  useEffect(() => {
    if (screen !== "lessonplan-play" || !pendingLessonTopicId) return;
    if (!activeClassId) playedWithoutClassRef.current.add(pendingLessonTopicId);
    else void recordClassCoverage(activeClassId, [pendingLessonTopicId]);
  }, [screen, activeClassId, pendingLessonTopicId]);

  // Background autosave while a class-linked game is actually being played. Before this, scores
  // only ever persisted at a game's natural end (clearProgress) or an explicit "Save & Exit"
  // (saveProgress) -- a genuine crash (browser/OS dying outright, not just closing the tab) mid-game
  // lost everything scored since the last of those checkpoints, with no way for a teacher to get it
  // back (reported live: a full black screen/browser disappearing mid-class with 5 teams playing).
  // Debounced after each score change so a quick run of points fires one write, not one per point,
  // but a crash now loses at most a couple of seconds of play rather than a whole session. Silent by
  // design -- no saveStatus/UI, no roster upsert -- this runs constantly as a safety net, it isn't
  // the teacher-facing "Save & Exit" action. `screen`/`activeClassId` are in the dependency array
  // (not just `teams`) specifically so leaving the game screen or unlinking the class cancels any
  // still-pending save via the cleanup below -- without that, a save queued right before a natural
  // game end could still land afterward and overwrite clearProgress's "nothing to resume" state with
  // a stale in-progress snapshot.
  useEffect(() => {
    if (screen !== "game" || !selectedGame || !activeClassId) return;
    const classId = activeClassId;
    const timer = setTimeout(() => {
      saveProgress(classId, {
        teams,
        selectedTopics,
        selectedGame: selectedGame.id,
        level,
        focus,
        questionsSnapshot: questions,
        minefieldGridData,
        gameState: serializeStateRef.current?.() ?? null,
      }).catch(() => {});
    }, 1500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teams, screen, activeClassId, selectedGame, selectedTopics, level, focus, questions, minefieldGridData]);

  // Same safety net as the class-linked autosave above, but for a session with NO class linked at
  // all -- see unsavedSessionCandidate's own comment further up for why that case has nowhere in
  // the database to save to. Writes to localStorage instead of Supabase; same 1500ms debounce, same
  // "cancel on leaving the game screen" guard via the dependency array, so it never clobbers
  // clearUnsavedSession's cleanup with a stale snapshot after a natural game end.
  useEffect(() => {
    if (screen !== "game" || !selectedGame || activeClassId) return;
    const timer = setTimeout(() => {
      try {
        const snapshot: UnsavedSession = {
          teams,
          selectedTopics,
          selectedGame: selectedGame.id,
          level,
          focus,
          questionsSnapshot: questions,
          minefieldGridData,
          gameState: serializeStateRef.current?.() ?? null,
        };
        localStorage.setItem(UNSAVED_SESSION_STORAGE_KEY, JSON.stringify(snapshot));
      } catch { /* private browsing / storage full -- nothing to persist, nothing to break */ }
    }, 1500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teams, screen, activeClassId, selectedGame, selectedTopics, level, focus, questions, minefieldGridData]);

  // "Back to games": the class saw the game and wants another one. On the start page nothing has happened
  // yet, so it goes straight back; later it asks first. The points of the game that was left don't count
  // (End Game keeps them).
  const pausedBeforeLeaveRef = useRef(false);
  const leaveGame = () => {
    const before = beforeGameRef.current;
    const teamsBefore = before?.teams ?? teams;
    setLeaveGameOpen(false);
    setTeams(teamsBefore);
    if (before) restoreRivals(before.rivals);
    if (activeClassId) clearProgress(activeClassId, teamsBefore).catch(() => {});
    clearUnsavedSession();
    if (selectedGame) turnedDownRef.current.add(selectedGame.id);
    if (classSessionCode) broadcastClassActiveGame(null);
    setScreen("game-select");
  };
  const handleBackToGames = () => {
    if (!beforeGameRef.current?.resumed && document.querySelector("[data-game-start]")) { leaveGame(); return; }
    // The games with a clock that never stops wait while the question is open.
    pausedBeforeLeaveRef.current = paused;
    setPaused(true);
    setLeaveGameOpen(beforeGameRef.current?.resumed ? "resumed" : "new");
  };
  const cancelLeaveGame = () => { setLeaveGameOpen(false); setPaused(pausedBeforeLeaveRef.current); };

  const handleGameEnd = () => {
    turnedDownRef.current.clear();
    setLeaveGameOpen(false);
    // The class's running scores persist either way; a naturally-finished game just has nothing
    // left to resume, so the in-progress snapshot gets cleared rather than left stale.
    if (activeClassId) clearProgress(activeClassId, teams).catch(() => {});
    // Same idea for the unlinked-session local snapshot -- a naturally-finished game has nothing
    // left to recover, whether or not a class was ever linked.
    clearUnsavedSession();
    // Reaching Results (not just starting) is "actually taught" — see the migration's own comment.
    if (activeClassId && selectedTopics.length > 0) void recordClassCoverage(activeClassId, selectedTopics);
    // Quietly note which game and how each saved team ranked, so linked students earn class-game badges.
    if (activeClassId && selectedGame && teams.length > 0) {
      const ranked = denseRank(teams, t => t.score);
      void recordClassGame(activeClassId, selectedGame.id, ranked.map(r => {
        const bySlot = typeof r.item.id === "number" ? teamRosterIds[r.item.id] : null;
        const key = r.item.name.trim().toLowerCase();
        return { rosterId: bySlot ?? teamRoster.find(x => x.name.trim().toLowerCase() === key)?.id ?? null, rank: r.rank };
      }));
    }
    // Nothing playable on a checked-in phone until the next game starts — falls back to the
    // "watch the shared screen" placeholder the instant gameplay ends, symmetric with startGame.
    if (classSessionCode) broadcastClassActiveGame(null);
    playSound("win");
    setConfetti(true);
    setScreen("results");
    setTimeout(() => setConfetti(false), 4000);
  };

  // The top-bar button: try to hand off to the active game's own final screen first. Only fall
  // through to ending the whole session immediately if the game has no final phase to show, or
  // can't safely produce one right now (e.g. an elimination game with several teams still alive).
  const handleTopBarEndGame = () => {
    if (forceFinalRef.current && forceFinalRef.current()) return;
    handleGameEnd();
  };

  // One team: the two computer players it met this lesson stand on the scoreboard and the results page too.
  // They are never part of `teams`, so nothing about them is saved to a class.
  const standings = teams.length === 1 ? [...teams, ...rivalsOf(teams[0], rivalState)] : teams;

  // Dense rank on score — two teams tied for first both get gold and share the "wins" headline
  // instead of an arbitrary array-order winner (the old `sort()[0]` picked one team as "the
  // winner" even when another team had the exact same score).
  const finalRanking = teams.length ? denseRank(standings, t => t.score).sort((a, b) => b.value - a.value) : [];
  const winners = finalRanking.filter(r => r.rank === 0).map(r => r.item);

  // At most one of these opens by itself on the home page. A new teacher gets the tour and not also
  // "What's new" that month, since everything is new to them.
  const seenNotices = user && role === "teacher" ? getSeenNotices(user) : null;
  const showTour = Boolean(user && seenNotices && !closedNotices.tour && !seenNotices.tour && isNewTeacher(user));
  const showWhatsNew = whatsNewOpen || Boolean(seenNotices && !showTour && !closedNotices.whatsNew && seenNotices.whatsNew !== whatsNewPeriod() && hasRecentNews());

  if (screen === "welcome") return (
    <div ref={appRef} style={{ minHeight: "100vh", position: "relative", overflowX: "hidden", background: `linear-gradient(160deg,${theme.heroBg[0]} 0%,${theme.heroBg[1]} 45%,${theme.heroBg[2]} 100%)`, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "32px 20px 40px", fontFamily: "'Segoe UI',system-ui,sans-serif" }}>
      <ThemeAmbience themeId={theme.id} />
      <div style={{ maxWidth: "1000px", width: "100%", textAlign: "center", flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", position: "relative", zIndex: 1 }}>
        <div style={{ marginBottom: "28px", position: "relative", maxWidth: "720px", width: "100%", marginLeft: "auto", marginRight: "auto" }}>
          <FloatingMascots />
          <Icon name="joystick" size={64} color="#FCD34D" style={{ marginBottom: "14px", filter: "drop-shadow(0 4px 16px rgba(0,0,0,0.4))" }} />
          <h1 style={{ fontSize: "clamp(34px,6.5vw,60px)", fontWeight: "900", color: "white", margin: "0 0 10px", letterSpacing: "-0.02em", lineHeight: 1.1, textShadow: "0 2px 24px rgba(0,0,0,0.4)", fontFamily: theme.headingFont }}>
            Class<span style={{ color: "#FCD34D" }}>Cade</span>
          </h1>
          <p style={{ color: theme.accent[1], fontSize: "clamp(15px,2.5vw,18px)", margin: "0", lineHeight: 1.7, maxWidth: "500px", marginLeft: "auto", marginRight: "auto" }}>
            Turn any grammar or vocabulary point into a team game your class actually wants to play.<br />
            Zero prep. Ready in seconds.
          </p>
        </div>
        {/* "Continue where you left off?" — only ever appears once per fresh page load (see
            lastClassCandidate above), and only offers, never auto-applies: a refresh might just as
            easily mean "I'm done with that class, starting a new period" as "I didn't mean to lose
            my place." Shows each team's actual current score so a teacher can tell at a glance
            whether this is really the session they want back, before committing to it. */}
        {lastClassCandidate && (
          <div style={{ background: "rgba(255,255,255,0.12)", border: "1px solid rgba(255,255,255,0.25)", borderRadius: "16px", padding: "14px 18px", marginBottom: "20px", display: "flex", alignItems: "center", gap: "14px", flexWrap: "wrap", justifyContent: "center", backdropFilter: "blur(8px)" }}>
            <div style={{ textAlign: "left" }}>
              <div style={{ color: "white", fontWeight: "800", fontSize: "14px" }}>Continue "{lastClassCandidate.name}"?</div>
              <div style={{ color: "rgba(255,255,255,0.75)", fontSize: "12.5px", marginTop: "2px" }}>
                {lastClassCandidate.teams.length > 0
                  ? lastClassCandidate.teams.map(t => `${t.name} (${t.score})`).join(" · ")
                  : "No teams saved yet"}
              </div>
            </div>
            <div style={{ display: "flex", gap: "8px" }}>
              <button
                onClick={() => {
                  const cls = lastClassCandidate;
                  setLastClassCandidate(null);
                  if (cls.in_progress) resumeClass(cls); else startWithClass(cls);
                }}
                style={{ background: "white", color: theme.heroBg[0], border: "none", borderRadius: "10px", padding: "9px 18px", fontSize: "13px", fontWeight: "800", cursor: "pointer", fontFamily: theme.headingFont }}
              >Continue</button>
              <button
                onClick={() => setLastClassCandidate(null)}
                title="Dismiss"
                style={{ background: "none", border: "1px solid rgba(255,255,255,0.35)", color: "white", borderRadius: "10px", padding: "9px 14px", fontSize: "13px", fontWeight: "800", cursor: "pointer" }}
              >✕</button>
            </div>
          </div>
        )}
        {/* Same "offer, never auto-apply" banner as lastClassCandidate above, but for a quick-play
            session that was never linked to a class at all (see unsavedSessionCandidate's own
            comment) — covers the crash-recovery gap lastClassCandidate can't, since there's no
            class row to re-fetch here. Only one of the two banners can show at a time in practice:
            starting any game clears this one, and a class-linked game uses the other path. */}
        {!lastClassCandidate && unsavedSessionCandidate && (
          <div style={{ background: "rgba(255,255,255,0.12)", border: "1px solid rgba(255,255,255,0.25)", borderRadius: "16px", padding: "14px 18px", marginBottom: "20px", display: "flex", alignItems: "center", gap: "14px", flexWrap: "wrap", justifyContent: "center", backdropFilter: "blur(8px)" }}>
            <div style={{ textAlign: "left" }}>
              <div style={{ color: "white", fontWeight: "800", fontSize: "14px" }}>
                You didn't save "{GAME_MODES.find(g => g.id === unsavedSessionCandidate.selectedGame)?.name ?? "your last game"}" last time — continue?
              </div>
              <div style={{ color: "rgba(255,255,255,0.75)", fontSize: "12.5px", marginTop: "2px" }}>
                {unsavedSessionCandidate.teams.length > 0
                  ? unsavedSessionCandidate.teams.map(t => `${t.name} (${t.score})`).join(" · ")
                  : "No teams saved yet"}
              </div>
            </div>
            <div style={{ display: "flex", gap: "8px" }}>
              <button
                onClick={() => resumeUnsavedSession(unsavedSessionCandidate)}
                style={{ background: "white", color: theme.heroBg[0], border: "none", borderRadius: "10px", padding: "9px 18px", fontSize: "13px", fontWeight: "800", cursor: "pointer", fontFamily: theme.headingFont }}
              >Continue</button>
              <button
                onClick={() => { setUnsavedSessionCandidate(null); clearUnsavedSession(); }}
                title="Dismiss"
                style={{ background: "none", border: "1px solid rgba(255,255,255,0.35)", color: "white", borderRadius: "10px", padding: "9px 14px", fontSize: "13px", fontWeight: "800", cursor: "pointer" }}
              >✕</button>
            </div>
          </div>
        )}
        {/* Primary fork: "games or lesson plans" is the first real decision after login — both
            equally weighted (same size/padding/font-weight), distinguished only by which gradient
            each uses, so neither reads as the "default" choice over the other. Each gets a short
            hint underneath (not on the button itself, so the button label stays scannable) telling
            a new teacher what to actually expect time-wise before they click — the two paths take
            genuinely different amounts of class time and this is the one place that says so. */}
        <div style={{ display: "flex", gap: "16px", justifyContent: "center", flexWrap: "wrap", marginBottom: "18px" }}>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "8px" }}>
            <button data-help="home-start" onClick={() => { setActiveClassId(null); setActiveClassName(null); setPendingLessonTopicId(null); setScreen("topic-select"); }} style={{ background: `linear-gradient(135deg,${theme.cta[0]},${theme.cta[1]})`, color: "white", border: "none", borderRadius: "16px", padding: "18px 48px", fontSize: "20px", fontWeight: "900", cursor: "pointer", boxShadow: `0 8px 32px ${hexToRgba(theme.cta[1], 0.45)}`, letterSpacing: "0.01em", fontFamily: theme.headingFont, display: "inline-flex", alignItems: "center", gap: "8px" }}><Icon name="rocket" size={20} /> Start a Game</button>
            <span style={{ color: "rgba(255,255,255,0.65)", fontSize: "12.5px", fontWeight: "700" }}>Perfect for the last 30 minutes of class!</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "8px" }}>
            <button data-help="home-lessons" onClick={() => setScreen("lessonplan")} style={{ background: `linear-gradient(135deg,${theme.accent[0]},${theme.accent[1]})`, color: "white", border: "none", borderRadius: "16px", padding: "18px 48px", fontSize: "20px", fontWeight: "900", cursor: "pointer", boxShadow: `0 8px 32px ${hexToRgba(theme.accent[1], 0.45)}`, letterSpacing: "0.01em", fontFamily: theme.headingFont, display: "inline-flex", alignItems: "center", gap: "8px" }}><Icon name="school" size={20} /> Lesson Plans</button>
            <span style={{ color: "rgba(255,255,255,0.65)", fontSize: "12.5px", fontWeight: "700" }}>~30 min lesson + ~30 min playing</span>
          </div>
        </div>

        {/* Secondary toolbar: one shared quiet pill (not 4-5 independent bordered buttons) so this
            reads as a lower-priority row instead of competing with the primary fork above it. */}
        <div style={{ display: "inline-flex", alignItems: "center", gap: "2px", background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.15)", borderRadius: "999px", padding: "6px", flexWrap: "wrap", justifyContent: "center" }}>
          <button data-help="home-classes" onClick={() => goToAccountScreen("classes")} style={{ background: "none", border: "none", color: "rgba(255,255,255,0.75)", borderRadius: "999px", padding: "10px 18px", fontSize: "14px", fontWeight: "700", cursor: "pointer", fontFamily: theme.headingFont, display: "inline-flex", alignItems: "center", gap: "6px" }}><Icon name="books" size={14} /> My Classes</button>
          {!STUDENT_ACCOUNTS_PAUSED && (
            <button data-help="home-students" onClick={() => goToAccountScreen("students")} style={{ background: "none", border: "none", color: "rgba(255,255,255,0.75)", borderRadius: "999px", padding: "10px 18px", fontSize: "14px", fontWeight: "700", cursor: "pointer", fontFamily: theme.headingFont, display: "inline-flex", alignItems: "center", gap: "6px" }}><Icon name="people" size={14} /> Students <SentenceCount loggedIn={!isAnonymous && role !== "student"} /></button>
          )}
          <button data-help="home-learn" onClick={() => { setLearnFilter(null); setLearnReturnTo("welcome"); setScreen("learn"); }} style={{ background: "none", border: "none", color: "rgba(255,255,255,0.75)", borderRadius: "999px", padding: "10px 18px", fontSize: "14px", fontWeight: "700", cursor: "pointer", fontFamily: theme.headingFont, display: "inline-flex", alignItems: "center", gap: "6px" }}><Icon name="learn" size={14} /> Learn</button>
          <button onClick={() => goToAccountScreen("leaderboard")} style={{ background: "none", border: "none", color: "rgba(255,255,255,0.75)", borderRadius: "999px", padding: "10px 18px", fontSize: "14px", fontWeight: "700", cursor: "pointer", fontFamily: theme.headingFont, display: "inline-flex", alignItems: "center", gap: "6px" }}><Icon name="trophy" size={14} /> Leaderboard</button>
          <button onClick={() => goToAccountScreen("profile")} style={{ background: "none", border: "none", color: "rgba(255,255,255,0.75)", borderRadius: "999px", padding: "10px 18px", fontSize: "14px", fontWeight: "700", cursor: "pointer", fontFamily: theme.headingFont, display: "inline-flex", alignItems: "center", gap: "6px" }}><Icon name="person" size={14} /> My Profile</button>
          {/* Hidden during the free-launch phase — see FREE_LAUNCH_ALL_PREMIUM in data/constants.ts.
              Everyone already has premium, so there's nothing useful for this button to show (and
              clicking into BillingScreen would render a confusing paid-but-no-real-subscription
              state). Just delete this guard clause to bring it back once billing is re-enabled. */}
          {!FREE_LAUNCH_ALL_PREMIUM && (
            <button onClick={() => goToAccountScreen("billing")} style={{ background: "none", border: "none", color: "rgba(255,255,255,0.75)", borderRadius: "999px", padding: "10px 18px", fontSize: "14px", fontWeight: "700", cursor: "pointer", fontFamily: theme.headingFont, display: "inline-flex", alignItems: "center", gap: "6px" }}><Icon name="gem" size={14} /> {isPaid ? "My Plan" : "Upgrade"}</button>
          )}
        </div>
        <GameShowcase headingFont={theme.headingFont} />
        <HowItWorks accent={`linear-gradient(135deg,${theme.cta[0]},${theme.cta[1]})`} headingFont={theme.headingFont} />
        <StatBand topics={realTopicOptions.length} games={GAME_MODES.length} headingFont={theme.headingFont} />
        <EdTechBadge />
      </div>
      <HelpButton screenId="welcome" autoOpen={showTour} onClosed={closeTour} />
      {user && <WhatsNewButton onClick={() => setWhatsNewOpen(true)} />}
      {showWhatsNew && <WhatsNewModal theme={theme} onClose={closeWhatsNew} />}
      <FeedbackButton />
      <BrandBadge isPaid={isPaid} />
    </div>
  );

  if (screen === "classes") return (
    <>
      <ClassesScreen
        onBack={() => setScreen("welcome")}
        onResumeClass={resumeClass}
        onStartWithClass={startWithClass}
        theme={theme}
        isPaid={isPaid}
        onUpgrade={() => setScreen("billing")}
        role={role}
      />
      {role !== "student" && <HelpButton screenId="classes" />}
      <FeedbackButton />
      <BrandBadge isPaid={isPaid} />
    </>
  );

  if (screen === "students") return (
    <>
      <StudentsScreen onBack={() => setScreen("welcome")} onOpenClasses={() => setScreen("classes")} theme={theme} role={role} />
      {role !== "student" && <HelpButton screenId="students" />}
      <FeedbackButton />
      <BrandBadge isPaid={isPaid} />
    </>
  );

  if (screen === "leaderboard") return (
    <>
      <LeaderboardScreen onBack={() => setScreen("welcome")} theme={theme} />
      {role !== "student" && <HelpButton screenId="leaderboard" />}
      <FeedbackButton />
      <BrandBadge isPaid={isPaid} />
    </>
  );

  if (screen === "profile") return (
    <>
      <ProfileScreen onBack={() => setScreen("welcome")} theme={theme} onThemeChange={onThemeChange} isPaid={isPaid} onUpgrade={() => setScreen("billing")} />
      {role !== "student" && <HelpButton screenId="profile" />}
      <FeedbackButton />
      <BrandBadge isPaid={isPaid} />
    </>
  );

  if (screen === "billing") return (
    <>
      <BillingScreen
        onBack={() => setScreen("welcome")}
        theme={theme}
        subscription={subscription}
        onSubscriptionChange={onSubscriptionChange}
        justReturnedFrom={checkoutRedirect}
        role={role}
      />
      <FeedbackButton />
      <BrandBadge isPaid={isPaid} />
    </>
  );

  if (screen === "learn") return (
    <>
      <LearnScreen
        onBack={() => setScreen(learnReturnTo)}
        theme={theme}
        filterTopicIds={learnFilter ?? undefined}
        showHelp={role !== "student"}
        // Topic is already fixed (whatever lesson was open in Learn) before team-setup — same
        // ordering as picking one from the Lesson Plan index below.
        onOpenLessonPlan={id => { setPendingLessonTopicId(id); if (classSessionCode) closeClassSession(); setActiveClassId(null); setActiveClassName(null); setScreen("team-setup"); }}
        onOpenLessonPlanIndex={() => { setPendingLessonTopicId(null); setScreen("lessonplan"); }}
      />
      <FeedbackButton />
      <BrandBadge isPaid={isPaid} />
    </>
  );

  // Browsable index only — picking a topic here routes through team-setup (teams are required for
  // every lesson) before the actual slideshow ("lessonplan-play" below) ever renders.
  if (screen === "lessonplan") return (
    <>
      <Sentry.ErrorBoundary fallback={<GameCrashFallback name="Lesson Plans" message="We've been notified. Try again, or head back to the welcome screen." buttonLabel="Back to Welcome" onBack={() => setScreen("welcome")} />}>
        <Suspense fallback={<GameLoadingFallback name="Lesson Plans" />}>
          <LessonPlanScreen
            onBack={() => setScreen("welcome")}
            theme={theme}
            onOpenLearn={() => { setLearnFilter(null); setLearnReturnTo("welcome"); setScreen("learn"); }}
            onSelectTopic={topicId => { setPendingLessonTopicId(topicId); setScreen("team-setup"); }}
          />
        </Suspense>
      </Sentry.ErrorBoundary>
      <HelpButton screenId="lesson-plans" />
      <FeedbackButton />
      <BrandBadge isPaid={isPaid} />
    </>
  );

  if (screen === "lessonplan-play") {
    const pendingTopic = pendingLessonTopicId
      ? LESSON_TOPICS.find(t => t.id === pendingLessonTopicId && LESSON_PLANS[t.id])
      : undefined;
    // Shouldn't normally happen (this screen is only ever reached via a topic already picked from
    // the index or Learn), but stale/refreshed state should recover to the index rather than crash.
    if (!pendingTopic) { setScreen("lessonplan"); return null; }
    return (
      <>
        <Sentry.ErrorBoundary
          key={pendingTopic.id}
          fallback={<GameCrashFallback name={pendingTopic.lesson.title} message="We've been notified. Your teams are still safe — head back to the Lesson Plans list." buttonLabel="Back to Lesson Plans" onBack={() => { setPendingLessonTopicId(null); setScreen("lessonplan"); }} />}
        >
          <Suspense fallback={<GameLoadingFallback name={pendingTopic.lesson.title} />}>
            <LessonPlanSlideshow
              key={pendingTopic.id}
              topic={pendingTopic}
              theme={theme}
              teams={teams}
              onBack={() => { setPendingLessonTopicId(null); setScreen("lessonplan"); }}
              onPlayGameForTopic={(topicId) => {
                setSelectedTopics([topicId]);
                const opt = getTopicOption(topicId);
                if (opt?.level) setLevel(opt.level);
                if (opt?.focus) setFocus(opt.focus);
                // Teams were already picked for this lesson (team-setup ran on the way in) — carry
                // them straight into game-select instead of asking again.
                setPendingLessonTopicId(null);
                setScreen("game-select");
              }}
            />
          </Suspense>
        </Sentry.ErrorBoundary>
        <HelpButton screenId="lesson-play" />
        <FeedbackButton />
        <BrandBadge isPaid={isPaid} />
      </>
    );
  }

  if (screen === "topic-select") {
    const filteredTopics = getFilteredTopicOptions(level, focus).filter(o => matchesTopicSearch(o.label, topicSearch));
    const TOPIC_DEFAULT_CAP = 30;
    const TOPIC_DEFAULT_CAP_PER_LEVEL = 6;
    const isSearchingTopics = topicSearch.trim() !== "";

    // "All levels" buckets topics by level (each bucket keeping that level's own teaching-sequence
    // order, already applied by getFilteredTopicOptions) purely to cap the collapsed default
    // evenly per level below — not for display grouping (a per-chip level badge turned out to be
    // enough on its own; see renderTopicChip). A single level picked has nothing to bucket, so that
    // case stays the flat list it always was.
    const topicsByLevel: TopicOption[][] = level === "all"
      ? LEVELS_META.filter(l => l.id !== "all")
          .map(l => filteredTopics.filter(o => o.level === l.id))
          .filter(bucket => bucket.length > 0)
      : [];

    // Collapsed default: one flat cap for a single level, a PER-LEVEL cap when every level is
    // mixed together. Without the per-level split, "all levels"'s default view was whichever
    // topics happened to have the lowest raw order number once every level's own independent
    // 1, 2, 3… teaching sequence got compared side by side — not a deliberate balance, just
    // whichever levels' early lessons happened to sort first. Capping per level instead guarantees
    // every level gets a fair sample in the collapsed view.
    const collapsedCount = level === "all"
      ? topicsByLevel.reduce((sum, bucket) => sum + Math.min(TOPIC_DEFAULT_CAP_PER_LEVEL, bucket.length), 0)
      : Math.min(TOPIC_DEFAULT_CAP, filteredTopics.length);
    const hasHiddenWhenCollapsed = !isSearchingTopics && filteredTopics.length > collapsedCount;
    const topicsAreCapped = hasHiddenWhenCollapsed && !showAllTopics;

    const visibleTopics = topicsAreCapped ? filteredTopics.slice(0, TOPIC_DEFAULT_CAP) : filteredTopics;
    // Topics stay clustered by level in reading order (each level's chips land next to each
    // other), just rendered as one flat grid rather than separate headed sections.
    const visibleTopicsAcrossLevels = topicsByLevel.flatMap(bucket => topicsAreCapped ? bucket.slice(0, TOPIC_DEFAULT_CAP_PER_LEVEL) : bucket);
    const totalVisibleNow = level === "all" ? visibleTopicsAcrossLevels.length : visibleTopics.length;
    const selectedTopicOptions = selectedTopics.map(getTopicOption).filter((option): option is TopicOption => Boolean(option));
    const selectedTopicSummary = selectedTopicOptions.map(o => o.label).join(", ");
    const FOCUS_META = [
      { id: "all", icon: "*", label: "All", desc: "Grammar, words & themes" },
      { id: "grammar", icon: "G", label: "Grammar", desc: "Structures & rules" },
      { id: "vocabulary", icon: "V", label: "Vocabulary", desc: "Words in context" },
      { id: "theme", icon: "T", label: "Themes", desc: "Real-world subjects" },
    ];

    return (
      <div style={{ minHeight: "100vh", background: "#F0F9FF", padding: "clamp(10px,4vw,20px)", fontFamily: "'Segoe UI',system-ui,sans-serif" }}>
        {renderSavePicker()}
        {renderClassCheckInBadge()}
        <div style={{ maxWidth: "720px", margin: "0 auto" }}>
          <button onClick={() => { if (classSessionCode) closeClassSession(); setActiveClassId(null); setActiveClassName(null); setScreen("welcome"); }} style={{ background: "none", border: `2px solid ${theme.accentSolid}`, color: theme.accentSolid, borderRadius: "10px", padding: "8px 16px", cursor: "pointer", fontWeight: "700", marginBottom: "20px", fontFamily: theme.headingFont, display: "inline-flex", alignItems: "center", gap: "6px" }}><Icon name="back" size={13} /> Back</button>

          <div style={{ textAlign: "center", marginBottom: "28px" }}>
            <h2 style={{ fontSize: "32px", fontWeight: "900", color: theme.heroBg[0], margin: 0, fontFamily: theme.headingFont, display: "flex", alignItems: "center", justifyContent: "center", gap: "10px" }}><Icon name="gear" size={28} /> Game Setup</h2>
            <p style={{ color: "#6B7280", marginTop: "8px" }}>Set up your class, then pick one or more topics and a game</p>
          </div>

          <div style={{ background: "white", border: `2px solid ${hexToRgba(theme.accentSolid, 0.25)}`, borderRadius: "16px", padding: "clamp(14px,4vw,20px)", marginBottom: "16px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "14px" }}>
              <div style={{ background: theme.accentSolid, color: "white", borderRadius: "50%", width: "28px", height: "28px", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: "900", fontSize: "14px", flexShrink: 0 }}>1</div>
              <div>
                <div style={{ fontWeight: "800", color: theme.heroBg[0], fontSize: "16px", fontFamily: theme.headingFont }}>What level is your class?</div>
                <div style={{ color: "#6B7280", fontSize: "12px", marginTop: "2px" }}>Filters the topic list below</div>
              </div>
            </div>
            <div data-help="topic-level" style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "16px" }}>
              {LEVELS_META.map(l => (
                <button key={l.id} onClick={() => setLevel(l.id)} style={{
                  background: level === l.id ? l.color : "white",
                  color: level === l.id ? "white" : "#374151",
                  border: `3px solid ${level === l.id ? l.color : "#D1D5DB"}`,
                  borderRadius: "12px", padding: "10px 16px", cursor: "pointer",
                  textAlign: "center", minWidth: "72px", transition: "all 0.15s",
                  fontWeight: level === l.id ? "900" : "700"
                }}>
                  <div style={{ fontSize: "18px", fontWeight: "900" }}>{l.id}</div>
                  <div style={{ fontSize: "11px", opacity: 0.85, marginTop: "2px" }}>{l.desc}</div>
                </button>
              ))}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "14px" }}>
              <div style={{ background: theme.accentSolid, color: "white", borderRadius: "50%", width: "28px", height: "28px", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: "900", fontSize: "14px", flexShrink: 0 }}>2</div>
              <div>
                <div style={{ fontWeight: "800", color: theme.heroBg[0], fontSize: "16px", fontFamily: theme.headingFont }}>Grammar, Vocabulary, or Themes?</div>
                <div style={{ color: "#6B7280", fontSize: "12px", marginTop: "2px" }}>Filters the topic list below</div>
              </div>
            </div>
            <div data-help="topic-focus" style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
              {FOCUS_META.map(f => (
                <button key={f.id} onClick={() => setFocus(f.id)} style={{
                  flex: 1, minWidth: "120px", background: focus === f.id ? theme.accentSolid : "white",
                  color: focus === f.id ? "white" : "#374151",
                  border: `3px solid ${focus === f.id ? theme.accentSolid : "#D1D5DB"}`,
                  borderRadius: "12px", padding: "14px 12px", cursor: "pointer",
                  textAlign: "left", transition: "all 0.15s"
                }}>
                  <div style={{ fontWeight: "800", fontSize: "16px" }}>{f.icon} {f.label}</div>
                  <div style={{ fontSize: "12px", opacity: 0.75, marginTop: "3px" }}>{f.desc}</div>
                </button>
              ))}
            </div>
          </div>

          <div style={{ background: "white", border: `2px solid ${hexToRgba(theme.accentSolid, 0.25)}`, borderRadius: "16px", padding: "clamp(14px,4vw,20px)", marginBottom: "16px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "14px" }}>
              <div style={{ background: theme.accentSolid, color: "white", borderRadius: "50%", width: "28px", height: "28px", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: "900", fontSize: "14px", flexShrink: 0 }}>3</div>
              <div>
                <div style={{ fontWeight: "800", color: theme.heroBg[0], fontSize: "16px", fontFamily: theme.headingFont }}>Choose topic mix</div>
                <div style={{ color: "#6B7280", fontSize: "12px", marginTop: "2px" }}>
                  {filteredTopics.length > 0
                    ? topicsAreCapped
                      ? `Showing ${totalVisibleNow} of ${filteredTopics.length} topics - ${selectedTopics.length} selected`
                      : `${filteredTopics.length} topic${filteredTopics.length !== 1 ? "s" : ""} shown - ${selectedTopics.length} selected`
                    : topicSearch.trim() !== ""
                      ? `No topics match "${topicSearch.trim()}"`
                      : "No built-in topics match these filters"}
                </div>
              </div>
            </div>

            <div data-help="topic-search" style={{ position: "relative", marginBottom: "14px" }}>
              <Icon name="search" size={15} color="#9CA3AF" style={{ position: "absolute", left: "14px", top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }} />
              <input
                type="text"
                value={topicSearch}
                onChange={e => setTopicSearch(e.target.value)}
                placeholder="Search topics..."
                style={{
                  width: "100%", boxSizing: "border-box", padding: "11px 40px 11px 38px",
                  border: `2px solid ${hexToRgba(theme.accentSolid, 0.25)}`, borderRadius: "12px", fontSize: "14px",
                  fontWeight: "600", color: theme.heroBg[0], outline: "none",
                }}
              />
              {topicSearch !== "" && (
                <button
                  type="button"
                  onClick={() => setTopicSearch("")}
                  aria-label="Clear search"
                  style={{ position: "absolute", right: "10px", top: "50%", transform: "translateY(-50%)", background: hexToRgba(theme.accentSolid, 0.12), border: "none", borderRadius: "50%", width: "22px", height: "22px", color: theme.accentSolid, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
                >
                  <Icon name="close" size={10} />
                </button>
              )}
            </div>
            {selectedTopics.length > 0 && (
              <div style={{ background: hexToRgba(theme.accentSolid, 0.12), border: `2px solid ${hexToRgba(theme.accentSolid, 0.4)}`, color: theme.accentSolid, borderRadius: "12px", padding: "10px 12px", fontWeight: "700", fontSize: "13px", marginBottom: "12px", lineHeight: 1.5 }}>
                Playing with: {selectedTopicSummary}
              </div>
            )}
            {filteredTopics.length > 0 && (
              <>
                <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px", flexWrap: "wrap", marginBottom: "10px" }}>
                  <button data-help="topic-clear" type="button" onClick={clearSelectedTopics} style={{ background: "white", border: "2px solid #FCA5A5", color: "#B91C1C", borderRadius: "999px", padding: "6px 14px", fontWeight: "800", fontSize: "12px", cursor: "pointer" }}>
                    Deselect all
                  </button>
                  <button data-help="topic-all" type="button" onClick={selectAllVisibleTopics} style={{ background: "white", border: `2px solid ${hexToRgba(theme.accentSolid, 0.4)}`, color: theme.accentSolid, borderRadius: "999px", padding: "6px 14px", fontWeight: "800", fontSize: "12px", cursor: "pointer" }}>
                    Select all {filteredTopics.length}
                  </button>
                </div>
                {(() => {
                  // One shared chip renderer for both paths below, so the level badge and
                  // selected/unselected styling never drift apart between the grouped and flat
                  // layouts.
                  const renderTopicChip = (o: TopicOption, i: number) => {
                    const isSelected = selectedTopics.includes(o.value);
                    const levelColor = LEVELS_META.find(l => l.id === o.level)?.color || "#6366F1";
                    return (
                      <button key={o.value} data-help={i === 0 ? "topic-pick" : undefined} onClick={() => toggleTopicSelection(o.value)} style={{
                        background: isSelected ? levelColor : "#F0F9FF",
                        color: isSelected ? "white" : theme.heroBg[0],
                        border: `2px solid ${isSelected ? levelColor : hexToRgba(theme.accentSolid, 0.25)}`,
                        borderRadius: "10px", padding: "10px 14px",
                        cursor: "pointer", textAlign: "left", transition: "all 0.15s",
                        fontWeight: isSelected ? "800" : "700", fontSize: "13px", lineHeight: 1.4
                      }}>
                        {/* Always-on level badge — previously the only level signal was this same
                            chip's own background color, and only once selected, which meant two
                            similarly-named topics at different levels were indistinguishable while
                            still picking. */}
                        <span style={{
                          display: "inline-block", fontSize: "9px", fontWeight: "900", letterSpacing: "0.03em",
                          padding: "1px 5px", borderRadius: "999px", marginRight: "5px", verticalAlign: "1px",
                          background: isSelected ? "rgba(255,255,255,0.3)" : hexToRgba(levelColor, 0.15),
                          color: isSelected ? "white" : levelColor,
                        }}>{o.level}</span>
                        {o.label}
                      </button>
                    );
                  };

                  const chipsToRender = level === "all" ? visibleTopicsAcrossLevels : visibleTopics;

                  return (
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(130px,1fr))", gap: "8px" }}>
                      {chipsToRender.map(renderTopicChip)}
                    </div>
                  );
                })()}
                {topicsAreCapped && (
                  <button type="button" onClick={() => setShowAllTopics(true)} style={{ width: "100%", marginTop: "10px", background: "#F0F9FF", border: `2px dashed ${hexToRgba(theme.accentSolid, 0.4)}`, color: theme.accentSolid, borderRadius: "10px", padding: "10px", fontWeight: "800", fontSize: "13px", cursor: "pointer" }}>
                    Show all {filteredTopics.length} topics
                  </button>
                )}
                {showAllTopics && hasHiddenWhenCollapsed && (
                  <button type="button" onClick={() => setShowAllTopics(false)} style={{ width: "100%", marginTop: "10px", background: "none", border: "none", color: "#6B7280", borderRadius: "10px", padding: "8px", fontWeight: "700", fontSize: "12px", cursor: "pointer" }}>
                    Show fewer topics
                  </button>
                )}
              </>
            )}
          </div>

          {loadError && <div style={{ color: "#DC2626", fontWeight: "800", textAlign: "center", marginBottom: "12px" }}>{loadError}</div>}

          <button data-help="topic-go" onClick={handleContinueToTeamSetup} disabled={selectedTopics.length === 0} style={{ width: "100%", background: selectedTopics.length === 0 ? "#CBD5E1" : `linear-gradient(135deg,${theme.accent[0]},${theme.accent[1]})`, color: "white", border: "none", borderRadius: "16px", padding: "18px", fontSize: "20px", fontWeight: "900", cursor: selectedTopics.length === 0 ? "not-allowed" : "pointer", fontFamily: theme.headingFont, display: "flex", alignItems: "center", justifyContent: "center", gap: "8px" }}>
            Continue <Icon name="next" size={20} />
          </button>
        </div>
        <HelpButton screenId="topic-select" />
        <FeedbackButton />
        <BrandBadge isPaid={isPaid} />
      </div>
    );
  }

  const setupCard: React.CSSProperties = { background: "white", border: `2px solid ${hexToRgba(theme.accentSolid, 0.3)}`, borderRadius: "16px", padding: "clamp(14px,4vw,22px)", marginBottom: "16px", textAlign: "center" };
  const setupNote: React.CSSProperties = { color: "#374151", fontSize: "15px", lineHeight: 1.45, margin: "0 auto 14px", maxWidth: "620px" };
  const setupButton: React.CSSProperties = { background: "white", color: theme.accentSolid, border: `2px solid ${theme.accentSolid}`, borderRadius: "12px", padding: "11px 20px", fontWeight: 800, fontSize: "16px", cursor: "pointer", fontFamily: theme.headingFont, display: "inline-flex", alignItems: "center", gap: "8px" };
  const setupHeading = (step: number, title: string, optional: boolean) => (
    <h3 style={{ margin: "0 0 8px", display: "flex", alignItems: "center", justifyContent: "center", flexWrap: "wrap", gap: "6px 10px", fontSize: "19px", fontWeight: 900, color: theme.heroBg[0], fontFamily: theme.headingFont }}>
      <span style={{ width: 30, height: 30, borderRadius: "50%", background: theme.accentSolid, color: "white", fontSize: "16px", display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{step}</span>
      {title}
      {optional && <span style={{ fontSize: "13px", fontWeight: 700, color: "#374151", background: "#E2E8F0", borderRadius: "999px", padding: "3px 10px", fontFamily: "'Segoe UI',system-ui,sans-serif" }}>Optional</span>}
    </h3>
  );
  if (screen === "team-setup") return (
    <div style={{ minHeight: "100vh", background: "#F0F9FF", padding: "clamp(10px,4vw,20px) clamp(10px,4vw,20px) 130px", boxSizing: "border-box", fontFamily: "'Segoe UI',system-ui,sans-serif" }}>
      {renderSavePicker()}
      <div style={{ maxWidth: "1100px", margin: "0 auto" }}>
        <button
          onClick={() => setScreen(pendingLessonTopicId ? "lessonplan" : "topic-select")}
          style={{ background: "none", border: `2px solid ${theme.accentSolid}`, color: theme.accentSolid, borderRadius: "10px", padding: "8px 16px", cursor: "pointer", fontWeight: "700", marginBottom: "20px", fontFamily: theme.headingFont, display: "inline-flex", alignItems: "center", gap: "6px" }}
        ><Icon name="back" size={13} /> Back</button>

        <div style={{ textAlign: "center", marginBottom: "28px" }}>
          <h2 style={{ fontSize: "32px", fontWeight: "900", color: theme.heroBg[0], margin: 0, fontFamily: theme.headingFont, display: "flex", alignItems: "center", justifyContent: "center", gap: "10px" }}><Icon name="people" size={28} /> Team Setup</h2>
          <p style={{ color: "#374151", fontSize: "16px", margin: "8px 0 0" }}>Names, colors, and mascots for each team</p>
        </div>

        <style>{`
          @keyframes ccSlideDown { from { opacity: 0; transform: translateY(-8px); } to { opacity: 1; transform: translateY(0); } }
          .cc-slide-drawer { animation: ccSlideDown 0.18s ease-out; transform-origin: top; }
        `}</style>
        <div style={{ display: "flex", gap: "16px", flexWrap: "wrap", marginBottom: "16px", alignItems: "flex-start" }}>
          {/* Saved Teams panel — its own visually distinct section rather than a strip squeezed
              into the top of the team-editor card. Three states: no class linked yet (a "start new
              game vs. load game" style CTA), linked with an empty roster, or linked with saved
              teams to tap in. */}
          <div data-help="setup-class" style={{ flex: "1 1 260px", minWidth: "240px", background: "white", border: `2px solid ${hexToRgba(theme.accentSolid, 0.25)}`, borderRadius: "16px", padding: "clamp(14px,4vw,20px)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: activeClassId ? "2px" : "12px" }}>
              <Icon name="folder" size={16} color={theme.accentSolid} />
              <span style={{ fontWeight: "800", color: theme.heroBg[0], fontSize: "15px", fontFamily: theme.headingFont, flex: 1 }}>Saved Teams</span>
              {activeClassId && (
                <span style={{ fontSize: "11px", fontWeight: "700", color: rosterSaveStatus === "saving" ? "#9CA3AF" : "#166534", display: "inline-flex", alignItems: "center", gap: "4px" }}>
                  {rosterSaveStatus === "saving" ? "Saving…" : <><Icon name="check" size={10} /> Autosaved</>}
                </span>
              )}
            </div>
            {activeClassId && (
              // Names which class is actually linked — otherwise a teacher moving fast between
              // back-to-back classes has no way to tell (from this screen alone) whether they're
              // still on the previous period's class before naming new teams into it. "Switch"
              // reopens the same link picker so this isn't a one-way door once linked.
              <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "12px", fontSize: "12px", color: "#6B7280" }}>
                <span>Linked to <strong style={{ color: theme.heroBg[0] }}>{activeClassName ?? "this class"}</strong></span>
                <button
                  type="button"
                  onClick={() => openSavePicker("link")}
                  style={{ background: "none", border: "none", color: theme.accentSolid, fontWeight: "800", fontSize: "12px", cursor: "pointer", padding: 0, textDecoration: "underline" }}
                >Switch</button>
              </div>
            )}
            {/* The linked class already has a game in progress -- same "Resume X" a teacher would see
                on My Classes for this exact class. */}
            {activeClassFull?.in_progress && (
              <div style={{ marginBottom: "14px" }}>
                <button type="button" onClick={() => resumeClass(activeClassFull)} style={{ background: `linear-gradient(135deg,${theme.cta[0]},${theme.cta[1]})`, color: "white", border: "none", borderRadius: "12px", padding: "13px 22px", fontSize: "17px", fontWeight: 900, cursor: "pointer", fontFamily: theme.headingFont, display: "inline-flex", alignItems: "center", gap: "8px" }}>
                  <Icon name="play" size={16} /> Resume {GAME_MODES.find(g => g.id === activeClassFull.selected_game)?.name ?? "an unavailable game"}
                </button>
              </div>
            )}
            {!activeClassId ? (
              <div style={{ border: "2px dashed #93C5FD", borderRadius: "12px", padding: "16px", textAlign: "center" }}>
                <p style={{ color: "#6B7280", fontSize: "13px", margin: "0 0 12px" }}>Link this session to a class to load its saved teams — like picking a save file.</p>
                <button
                  onClick={() => openSavePicker("link")}
                  style={{ background: theme.accentSolid, color: "white", border: "none", borderRadius: "10px", padding: "9px 16px", fontWeight: "800", fontSize: "13px", cursor: "pointer", fontFamily: theme.headingFont, display: "inline-flex", alignItems: "center", gap: "6px" }}
                ><Icon name="folder" size={13} /> Load saved teams…</button>
              </div>
            ) : teamRoster.length === 0 ? (
              <p style={{ color: "#9CA3AF", fontSize: "13px", fontStyle: "italic", margin: 0 }}>No saved teams yet for this class — name a team on the right and it'll be saved here automatically.</p>
            ) : (
              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                {teamRoster.map(entry => {
                  const isActive = isRosterTeamActive(entry);
                  const cap = isPaid ? 5 : FREE_PLAN_LIMITS.maxTeams;
                  // Replacing the untouched defaults collapses down to 1 team rather than adding
                  // on top of them, so it never actually needs extra capacity — only a genuine
                  // append (teams already set up) should hit the plan cap.
                  const locked = !isActive && numTeams >= cap && !teamsUntouched;
                  // The roster itself (classes.team_roster) only ever stores name/color/mascot —
                  // score lives on the live `teams` array instead, so it's looked up here by the
                  // same name match handleSetup uses. This is what a teacher asked for directly:
                  // seeing a team's current points right on the chip they're about to tap, not only
                  // after tapping it (in the card further down).
                  const rosterScore = teams.find(t => t.name.trim().toLowerCase() === entry.name.trim().toLowerCase())?.score ?? 0;
                  return (
                    <div key={entry.id} style={{ position: "relative" }}>
                      <button
                        type="button"
                        onClick={() => locked ? goToAccountScreen("billing") : toggleRosterTeam(entry)}
                        title={locked ? `Free plan is limited to ${cap} teams — upgrade to unlock more` : undefined}
                        style={{
                          background: isActive ? entry.color.bg : "#F0F9FF",
                          color: isActive ? "white" : "#374151",
                          border: `2px solid ${isActive ? entry.color.bg : "#D1D5DB"}`,
                          borderRadius: "999px", padding: "8px 16px 8px 12px", cursor: "pointer",
                          fontWeight: isActive ? "800" : "700", fontSize: "13px", opacity: locked ? 0.5 : 1,
                          display: "inline-flex", alignItems: "center", gap: "6px",
                        }}
                      >
                        <TeamIcon team={entry} color={isActive ? "white" : undefined} /> {entry.name}
                        {rosterScore > 0 && (
                          <span style={{
                            background: isActive ? "rgba(255,255,255,0.28)" : "rgba(0,0,0,0.08)",
                            color: isActive ? "white" : "#6B7280",
                            borderRadius: "999px", padding: "2px 8px", fontSize: "11px", fontWeight: "800",
                          }}>{rosterScore} pts</span>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); removeFromRoster(entry); }}
                        title="Delete this team for good"
                        style={{
                          position: "absolute", top: "-6px", right: "-6px", width: "18px", height: "18px", borderRadius: "50%",
                          background: "#EF4444", color: "white", border: "2px solid white", fontSize: "10px", lineHeight: 1, cursor: "pointer",
                          padding: 0, display: "flex", alignItems: "center", justifyContent: "center",
                        }}
                      ><Icon name="close" size={9} /></button>
                    </div>
                  );
                })}
              </div>
            )}
            {renderClassLinkDrawer()}
          </div>

          <section data-help="setup-teams" style={{ ...setupCard, flex: "2 1 480px", minWidth: "min(100%, 280px)", boxSizing: "border-box", marginBottom: 0 }}>
          {setupHeading(1, "How many teams?", false)}
          <div style={{ display: "flex", gap: "10px", marginBottom: "16px", flexWrap: "wrap", alignItems: "center", justifyContent: "center" }}>
            {[1, 2, 3, 4, 5].map(n => {
              const locked = !isPaid && n > FREE_PLAN_LIMITS.maxTeams;
              return (
                <button
                  key={n}
                  onClick={() => { if (locked) { goToAccountScreen("billing"); return; } setNumTeams(n); }}
                  title={locked ? `Free plan is limited to ${FREE_PLAN_LIMITS.maxTeams} teams — upgrade to unlock more` : undefined}
                  style={{ background: numTeams === n ? theme.accentSolid : "white", color: numTeams === n ? "white" : locked ? "#9CA3AF" : "#374151", border: `3px solid ${numTeams === n ? theme.accentSolid : "#D1D5DB"}`, borderRadius: "12px", padding: "10px 24px", fontSize: "18px", fontWeight: "800", cursor: "pointer", opacity: locked ? 0.6 : 1, display: "inline-flex", alignItems: "center", gap: "5px" }}
                >
                  {locked && <Icon name="lock" size={13} />}{n}
                </button>
              );
            })}
            {!isPaid && (
              <span style={{ color: "#4B5563", fontSize: "14px", fontWeight: "700", display: "inline-flex", alignItems: "center", gap: "5px" }}><Icon name="gem" size={13} /> Upgrade for up to 5 teams</span>
            )}
          </div>
          <p style={setupNote}>Type a name, then pick a color and a mascot.</p>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "16px" }}>
            {Array.from({ length: numTeams }).map((_, i) => {
              const color = TEAM_COLORS[teamColors[i] ?? i];
              // Same name match (trimmed, case-insensitive) handleSetup itself uses to decide
              // whether this slot keeps its points or starts over at 0 — shown live, before the
              // teacher ever commits to it, so a name that's about to stop matching (a typo, an
              // accidental edit, a roster tap that swapped in a differently-cased copy) is visible
              // right here instead of silently discovered later as "my team lost its points."
              const carriedOverScore = teams.find(t => t.name.trim().toLowerCase() === teamNames[i]?.trim().toLowerCase())?.score ?? 0;

              return (
                <div key={i} style={{ flex: "0 1 290px", minWidth: "min(100%, 240px)", boxSizing: "border-box", textAlign: "left", border: `3px solid ${color.bg}`, borderRadius: "14px", overflow: "hidden", background: "white" }}>
                  <div style={{ background: color.bg, padding: "10px 12px", display: "flex", alignItems: "center", gap: "8px" }}>
                    <TeamIcon team={{ mascot: teamMascots[i], color }} size={18} color="white" />
                    <span style={{ color: "white", fontWeight: "800", fontSize: "14px" }}>{color.name}</span>
                    {carriedOverScore > 0 && (
                      <span style={{ marginLeft: "auto", color: "white", background: "rgba(0,0,0,0.22)", borderRadius: "999px", padding: "3px 10px", fontSize: "11.5px", fontWeight: "800", whiteSpace: "nowrap" }}>
                        Keeps {carriedOverScore} pt{carriedOverScore === 1 ? "" : "s"}
                      </span>
                    )}
                  </div>
                  <input
                    value={teamNames[i]}
                    onChange={e => {
                      const next = [...teamNames];
                      next[i] = e.target.value;
                      setTeamNames(next);
                      setTeamsUntouched(false);
                    }}
                    style={{
                      width: "100%",
                      padding: "12px 14px",
                      fontSize: "15px",
                      fontWeight: "700",
                      border: "none",
                      borderBottom: `2px solid ${color.bg}20`,
                      color: color.dark,
                      background: color.light,
                      outline: "none",
                      boxSizing: "border-box"
                    }}
                    placeholder="Team name..."
                  />
                  <div style={{ background: color.light, padding: "12px", display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "7px" }}>
                    {TEAM_COLORS.map((swatch, swatchIndex) => (
                      <button
                        key={swatchIndex}
                        type="button"
                        onClick={() => {
                          const next = [...teamColors];
                          next[i] = swatchIndex;
                          setTeamColors(next);
                          setTeamsUntouched(false);
                        }}
                        title={swatch.name}
                        aria-label={`${teamNames[i] || `Team ${i + 1}`} color ${swatch.name}`}
                        style={{
                          width: "26px",
                          height: "26px",
                          borderRadius: "50%",
                          background: swatch.bg,
                          cursor: "pointer",
                          border: teamColors[i] === swatchIndex ? `3px solid ${swatch.dark}` : `2px solid ${swatch.bg}`,
                          transform: teamColors[i] === swatchIndex ? "scale(1.2)" : "scale(1)",
                          transition: "all 0.15s",
                          flexShrink: 0,
                          boxShadow: teamColors[i] === swatchIndex ? `0 0 0 2px white, 0 0 0 4px ${swatch.bg}` : "none"
                        }}
                      />
                    ))}
                  </div>
                  {expandedMascotTeam === i ? (
                    <div style={{ background: "white", padding: "10px 12px", borderTop: `1px solid ${color.bg}20` }}>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(44px,1fr))", gap: "8px", marginBottom: "8px" }}>
                        <button
                          type="button" title="No mascot"
                          onClick={() => { const next = [...teamMascots]; next[i] = null; setTeamMascots(next); setTeamsUntouched(false); setExpandedMascotTeam(null); }}
                          style={{ width: "44px", height: "44px", borderRadius: "10px", color: "#9CA3AF", background: teamMascots[i] == null ? "#F3F4F6" : "transparent", border: teamMascots[i] == null ? `2px solid ${color.bg}` : "1px solid #E5E7EB", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
                        ><Icon name="close" size={16} /></button>
                        {MASCOT_OPTIONS.map(m => (
                          <button
                            key={m} type="button" title={m}
                            onClick={() => { const next = [...teamMascots]; next[i] = m; setTeamMascots(next); setTeamsUntouched(false); setExpandedMascotTeam(null); }}
                            style={{
                              width: "44px", height: "44px", borderRadius: "10px", cursor: "pointer",
                              background: teamMascots[i] === m ? color.light : "transparent",
                              border: teamMascots[i] === m ? `2px solid ${color.bg}` : "1px solid transparent",
                              display: "flex", alignItems: "center", justifyContent: "center",
                            }}
                          ><MascotIcon name={MASCOT_ICON_BY_EMOJI[m]} size={26} /></button>
                        ))}
                      </div>
                      <button type="button" onClick={() => setExpandedMascotTeam(null)} style={{ background: "none", border: "none", color: "#6B7280", fontWeight: "700", fontSize: "12px", cursor: "pointer", padding: "2px 0" }}>
                        Done
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setExpandedMascotTeam(i)}
                      style={{ width: "100%", boxSizing: "border-box", background: "white", padding: "10px 12px", borderTop: `1px solid ${color.bg}20`, borderLeft: "none", borderRight: "none", borderBottom: "none", display: "flex", alignItems: "center", gap: "8px", cursor: "pointer", textAlign: "left" }}
                    >
                      {/* teamMascots[i] can hold an emoji that's no longer a real key in
                          MASCOT_ICON_BY_EMOJI (retired from MASCOT_OPTIONS with no compat entry
                          added, or a roster entry saved under an older option set) — a teacher's
                          already-saved data is never something to trust blindly, so this falls
                          through to "No mascot" rather than crashing on an undefined lookup. */}
                      {teamMascots[i] && MASCOT_ICON_BY_EMOJI[teamMascots[i]!] ? <MascotIcon name={MASCOT_ICON_BY_EMOJI[teamMascots[i]!]} size={24} /> : <Icon name="plus" size={16} color={color.dark} />}
                      <span style={{ fontSize: "13px", fontWeight: "700", color: "#374151", flex: 1 }}>
                        {teamMascots[i] && MASCOT_ICON_BY_EMOJI[teamMascots[i]!] ? MASCOT_ICON_BY_EMOJI[teamMascots[i]!].replace(/^./, c => c.toUpperCase()) : "Pick a mascot"}
                      </span>
                      <span style={{ fontSize: "13px", fontWeight: "800", color: color.dark }}>{teamMascots[i] ? "Change" : "Choose"}</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          <button type="button" data-help="setup-reset" onClick={() => resetTeamsToNormal()} style={{ background: "none", border: "none", color: "#374151", fontWeight: 700, fontSize: "14px", cursor: "pointer", marginTop: "16px", padding: "6px", textDecoration: "underline", fontFamily: "inherit" }}>Reset names, mascots and points</button>
          </section>
        </div>

        {/* Class-linked sittings only: one persistent code for the whole class period, so students scan
            once and follow every later game switch. */}
        <section data-help="setup-phones" style={setupCard}>
          {setupHeading(2, "Are students using their phones?", true)}
          {!activeClassId ? (
            <p style={{ ...setupNote, marginBottom: 0 }}>Some games can be played on phones. When you start one, you'll get a game code for students to scan. They scan just once for the whole lesson.</p>
          ) : !classSessionCode ? (
            <>
              <p style={setupNote}>Students scan one game code now, with no account needed. Their phones then follow you from game to game.</p>
              <button type="button" onClick={handleStartClassCheckIn} style={setupButton}><Icon name="phone" size={16} /> Show the game code</button>
            </>
          ) : (
            <>
              <p style={setupNote}>Students scan this or type the game code, just once. Their phones follow you from game to game.</p>
              <PhoneJoinPanel
                sessionCode={classSessionCode}
                joinUrl={`${window.location.origin}${window.location.pathname}?classJoin=${classSessionCode}`}
                teams={phoneTeams}
                connectedTeamIds={classConnectedTeamIds}
                accent={theme.accentSolid}
                panelBg="linear-gradient(160deg,#1E293B,#0F172A)"
                borderColor={`${theme.accentSolid}66`}
              />
            </>
          )}
        </section>

        <button data-help="setup-go" onClick={handleSetup} style={{ width: "100%", background: `linear-gradient(135deg,${theme.accent[0]},${theme.accent[1]})`, color: "white", border: "none", borderRadius: "16px", padding: "18px", fontSize: "20px", fontWeight: "900", cursor: "pointer", fontFamily: theme.headingFont, display: "flex", alignItems: "center", justifyContent: "center", gap: "8px" }}>
          {pendingLessonTopicId ? <><Icon name="school" size={20} /> Start Lesson</> : <><Icon name="controller" size={20} /> Choose a Game!</>}
        </button>

      </div>
      <HelpButton screenId="team-setup" />
      <FeedbackButton />
      <BrandBadge isPaid={isPaid} />
    </div>
  );

  if (screen === "game-select") {
    const filteredCount = filteredGameModes(categoryFilter).length;
    return (
    <div style={{ minHeight: "100vh", background: "#F0F9FF", padding: "20px", fontFamily: "'Segoe UI',system-ui,sans-serif" }}>
      {renderSavePicker()}
      {renderClassCheckInBadge()}
      <div style={{ maxWidth: "760px", margin: "0 auto" }}>

        <div style={{ background: `linear-gradient(135deg,${theme.heroBg[0]},${theme.heroBg[2]})`, borderRadius: "20px", padding: "20px 24px", marginBottom: "20px", color: "white", position: "relative", overflow: "hidden" }}>
          <ThemeAmbience themeId={theme.id} variant="compact" />
          <div style={{ textAlign: "center", marginBottom: "16px", position: "relative", zIndex: 1 }}>
            <div style={{ fontSize: "13px", fontWeight: "700", color: theme.accent[1], marginBottom: "4px", letterSpacing: "0.06em", textTransform: "uppercase" }}>Current Topic Mix</div>
            <div style={{ fontSize: "clamp(18px,4vw,26px)", fontWeight: "900", lineHeight: 1.2, fontFamily: theme.headingFont }}>
              {selectedTopics.length === 1 ? getTopicLabel(selectedTopics[0]) : `${selectedTopics.length} topics mixed`}
            </div>
            {selectedTopics.length > 1 && (
              <div style={{ color: theme.accent[1], fontWeight: "700", fontSize: "13px", marginTop: "8px", lineHeight: 1.5 }}>
                {selectedTopics.map(getTopicLabel).join(" + ")}
              </div>
            )}
            {selectedTopics.some(id => LESSONS[id]) && (
              <button
                data-help="review-topics"
                onClick={() => { setLearnFilter(selectedTopics.filter(id => LESSONS[id])); setLearnReturnTo("game-select"); setScreen("learn"); }}
                style={{ background: "white", color: theme.heroBg[0], border: "none", borderRadius: "16px", padding: "18px 36px", fontSize: "19px", fontWeight: "900", cursor: "pointer", marginTop: "16px", fontFamily: theme.headingFont, display: "inline-flex", alignItems: "center", gap: "10px", boxShadow: "0 6px 20px rgba(0,0,0,0.25)" }}
              >
                <Icon name="bookOpen" size={19} /> Review these topics
              </button>
            )}
          </div>
        </div>

        <ScoreBoard teams={standings} headingFont={theme.headingFont} />
        {/* All four actions stay visible and look like real buttons. They used to be pale 12px pills
            with half of them inside a "More options" menu, and teachers told us they never knew they
            could reset points or change topics (2026-12). "Reset teams to normal" lives on Team Setup,
            one tap away through Edit teams. */}
        <style>{`
          .cc-team-action { background: white; color: #0C1E3D; border: 2px solid #64748B; border-radius: 12px; padding: 10px 18px; font-size: 14px; font-weight: 800; font-family: inherit; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 7px; }
          .cc-team-action:hover { background: #E0F2FE; border-color: #0C1E3D; }
          .cc-team-action:focus-visible { outline: 3px solid #0C1E3D; outline-offset: 2px; }
          @media (max-width: 560px) {
            .cc-team-actions-row { display: grid !important; grid-template-columns: repeat(2,1fr); }
            .cc-team-action { padding: 10px 8px; }
          }
        `}</style>
        <div className="cc-team-actions-row" style={{ margin: "14px 0 20px", display: "flex", gap: "10px", justifyContent: "center", flexWrap: "wrap" }}>
          <button data-help="change-topics" className="cc-team-action" onClick={() => setScreen("topic-select")}><Icon name="target" size={15} /> Change topics</button>
          <button data-help="edit-teams" className="cc-team-action" onClick={() => setScreen("team-setup")}><Icon name="people" size={15} /> Edit teams</button>
          <button
            data-help="reset-scores" className="cc-team-action"
            onClick={() => {
              if (teams.some(t => t.score !== 0) && !window.confirm("Put every team back to 0 points?")) return;
              setTeams(ts => ts.map(t => ({ ...t, score: 0 })));
              forgetRivals();
            }}
          ><Icon name="refresh" size={15} /> Reset scores</button>
          <button
            data-help="save-teams" className="cc-team-action"
            onClick={handleSaveTeamsToClass} disabled={teamsSaveStatus === "saving"}
            style={teamsSaveStatus === "saved" ? { background: "#DCFCE7", borderColor: "#22C55E", color: "#166534" } : undefined}
          >
            {teamsSaveStatus === "saving" ? "Saving…" : teamsSaveStatus === "saved" ? <><Icon name="check" size={15} /> Saved!</> : <><Icon name="save" size={15} /> Save teams to class</>}
          </button>
        </div>

        {loadError && <div style={{ color: "red", fontWeight: "bold", textAlign: "center" }}>{loadError}</div>}

      </div>

      {/* Games grouped by the job a teacher needs done (data/gameCategories.ts), each group with its
          help-level dial in a box beside the cards — wider than the 760px column above so that box
          has room. The filter bar narrows both the cards below AND what Surprise Me! (above) picks
          from — same filteredGameModes() call feeds both. */}
      <div style={{ maxWidth: "1120px", margin: "28px auto 0" }}>
        <GameFilterBar
          activeCategoryIds={categoryFilter}
          onToggleCategory={toggleCategoryFilter} onClear={clearGameFilters}
          visibleCount={filteredCount} totalCount={GAME_MODES.length}
        >
          {/* Inside the filter box on purpose: teachers didn't know the filter applied to it. */}
          <button
            data-help="surprise"
            onClick={playRandomGame}
            disabled={loadingGame || randomSpinIndex !== null || filteredCount === 0}
            style={{ background: `linear-gradient(135deg,${theme.cta[0]},${theme.cta[1]})`, color: "white", border: "none", borderRadius: "14px", padding: "13px 26px", fontSize: "16px", fontWeight: "800", cursor: (loadingGame || randomSpinIndex !== null || filteredCount === 0) ? "not-allowed" : "pointer", opacity: (loadingGame || randomSpinIndex !== null || filteredCount === 0) ? 0.6 : 1, fontFamily: theme.headingFont, boxShadow: `0 6px 20px ${hexToRgba(theme.cta[1], 0.35)}`, display: "inline-flex", alignItems: "center", gap: "8px" }}
          >
            <Icon name="dice" size={17} /> {randomSpinIndex !== null ? "Picking..." : "Surprise Me!"}
          </button>
        </GameFilterBar>
        <GameSelectPanel
          theme={theme} loadingGame={loadingGame} randomSpinIndex={randomSpinIndex}
          onPick={g => startGame(g)}
          activeCategoryIds={categoryFilter}
        />
      </div>
      <div style={{ height: "50px" }} />
      <HelpButton screenId="game-select" />
      <FeedbackButton />
      <BrandBadge isPaid={isPaid} />
    </div>
    );
  }

  if (screen === "game" && selectedGame) {
    const selectedLevels = uniqueValues(selectedTopics.map(value => getTopicOption(value)?.level).filter((value): value is string => Boolean(value)));
    const hotPotatoLevel = selectedLevels.length === 1 ? selectedLevels[0] : "mixed";
    const orderUpLevel = hotPotatoLevel;

    return (
      <div ref={appRef} style={{ minHeight: "100vh", background: "#0F0A2E", fontFamily: "'Segoe UI',system-ui,sans-serif" }}>
        {renderSavePicker()}
        {renderClassCheckInBadge()}
        <HelpButton screenId={`game:${selectedGame.id}`} />
        {leaveGameOpen && (
          <div
            role="dialog" aria-modal="true" aria-labelledby="cc-leave-game"
            onClick={cancelLeaveGame} onKeyDown={e => { if (e.key === "Escape") cancelLeaveGame(); }}
            style={{ position: "fixed", inset: 0, zIndex: 2050, background: "rgba(8,15,35,0.7)", display: "flex", alignItems: "center", justifyContent: "center", padding: "16px" }}
          >
            <div onClick={e => e.stopPropagation()} style={{ background: "white", borderRadius: "18px", padding: "22px", width: "min(420px, 100%)", boxSizing: "border-box", textAlign: "center" }}>
              <h3 id="cc-leave-game" style={{ margin: "0 0 8px", fontSize: "21px", fontWeight: 900, color: theme.heroBg[0], fontFamily: theme.headingFont }}>Leave this game?</h3>
              <p style={{ margin: "0 0 18px", fontSize: "15px", lineHeight: 1.5, color: "#374151" }}>
                {leaveGameOpen === "resumed" ? "The saved game will be deleted, and points won since it was opened won't count." : "The points from this game won't count."} To keep the points, use End Game.
              </p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", justifyContent: "center" }}>
                <button autoFocus onClick={cancelLeaveGame} style={{ background: "white", color: theme.heroBg[0], border: `2px solid ${theme.heroBg[0]}`, borderRadius: "12px", padding: "11px 18px", fontSize: "15px", fontWeight: 800, cursor: "pointer", fontFamily: theme.headingFont }}>Keep playing</button>
                <button onClick={leaveGame} style={{ background: `linear-gradient(135deg,${theme.cta[0]},${theme.cta[1]})`, color: "white", border: "2px solid transparent", borderRadius: "12px", padding: "11px 18px", fontSize: "15px", fontWeight: 800, cursor: "pointer", fontFamily: theme.headingFont }}>Choose another game</button>
              </div>
            </div>
          </div>
        )}
        <div style={{ background: `linear-gradient(90deg,${theme.accent[0]},${theme.accent[1]})`, padding: "12px 20px", display: "flex", flexWrap: "wrap", gap: "8px 14px", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px 14px" }}>
            <button
              data-help="back-to-games" onClick={handleBackToGames} disabled={saveStatus === "saving"}
              style={{ background: "white", color: theme.heroBg[0], border: "none", borderRadius: "8px", padding: "7px 14px 7px 10px", cursor: "pointer", fontWeight: "800", fontFamily: theme.headingFont, display: "inline-flex", alignItems: "center", gap: "6px" }}
            ><Icon name="back" size={13} /> Back to games</button>
            <h2 style={{ color: "white", margin: 0, fontSize: "20px", fontFamily: theme.headingFont, display: "flex", alignItems: "center", gap: "8px" }}><Icon name={GAME_ICONS[selectedGame.id]} size={20} color="white" /> {selectedGame.name}</h2>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px" }}>
            <button
              data-help="save-exit"
              onClick={handleSaveAndExit} disabled={saveStatus === "saving"}
              title="Save exactly where you are and come back to it next class"
              style={{ background: saveStatus === "saved" ? "#22C55E" : saveStatus === "error" ? "#EF4444" : "rgba(255,255,255,0.15)", color: "white", border: "none", borderRadius: "8px", padding: "6px 12px", cursor: saveStatus === "saving" ? "default" : "pointer", fontWeight: "700", fontFamily: theme.headingFont }}
            >
              {saveStatus === "saving" ? "Saving…" : saveStatus === "saved" ? <><Icon name="check" size={13} /> Saved!</> : saveStatus === "error" ? <><Icon name="warning" size={13} /> Failed — try again</> : <><Icon name="save" size={13} /> Save & Exit</>}
            </button>
            <div data-help="music-sound" style={{ display: "flex", gap: "10px" }}>
            <button
              onClick={() => setMusicEnabled(!musicEnabled)}
              title={musicEnabled ? "Music is on — click to mute background music" : "Music is off — click to play background music"}
              style={{ background: musicEnabled ? "rgba(255,255,255,0.3)" : "rgba(255,255,255,0.15)", color: "white", border: "none", borderRadius: "8px", padding: "6px 12px", cursor: "pointer", fontWeight: "700", fontFamily: theme.headingFont }}
            ><Icon name={musicEnabled ? "musicOn" : "musicOff"} size={13} /> Music</button>
            <button
              onClick={() => setSoundEnabled(!soundEnabled)}
              title={soundEnabled ? "Sound effects are on — click to mute" : "Sound effects are off — click to unmute"}
              style={{ background: soundEnabled ? "rgba(255,255,255,0.3)" : "rgba(255,255,255,0.15)", color: "white", border: "none", borderRadius: "8px", padding: "6px 12px", cursor: "pointer", fontWeight: "700", fontFamily: theme.headingFont }}
            ><Icon name={soundEnabled ? "soundOn" : "soundOff"} size={13} /> Sound</button>
            </div>
            <button onClick={toggleFullscreen} style={{ background: "rgba(255,255,255,0.15)", color: "white", border: "none", borderRadius: "8px", padding: "6px 12px", cursor: "pointer", fontWeight: "700", fontFamily: theme.headingFont }}><Icon name="fullscreen" size={13} /> Fullscreen</button>
            <button data-help="end-game" onClick={handleTopBarEndGame} style={{ background: "rgba(255,255,255,0.15)", color: "white", border: "none", borderRadius: "8px", padding: "6px 12px", cursor: "pointer", fontWeight: "700", fontFamily: theme.headingFont }}><Icon name="checkeredFlag" size={13} /> End Game</button>
          </div>
        </div>
        <div style={{ padding: "16px", maxWidth: "900px", margin: "0 auto" }}>
          <ScoreBoard teams={standings} headingFont={theme.headingFont} />
          <div style={{ background: "white", borderRadius: "20px", padding: "20px", marginTop: "16px" }}>
            <Sentry.ErrorBoundary
              key={selectedGame.id}
              fallback={<GameCrashFallback name={selectedGame.name} message="We've been notified. Your teams and scores are still safe — pick a game to keep going." buttonLabel="Back to Choose a Game" onBack={() => setScreen("game-select")} />}
            >
            <Suspense fallback={<GameLoadingFallback name={selectedGame.name} />}>
              {selectedGame.id === "auction" && <AuctionGame questions={questions} teams={teams} forceFinalRef={forceFinalRef} serializeStateRef={serializeStateRef} initialGameState={resumeGameState} onUpdateScore={updateScore} onEnd={handleGameEnd} presetPhoneSession={classSessionCode ? { code: classSessionCode } : undefined} onRequestPhoneSession={ensurePhoneSession} />}
              {selectedGame.id === "minefield" && <MinefieldGame questions={[]} gridData={minefieldGridData} teams={teams} forceFinalRef={forceFinalRef} serializeStateRef={serializeStateRef} initialGameState={resumeGameState} onUpdateScore={updateScore} onEnd={handleGameEnd} />}
              {selectedGame.id === "hotseat" && <HotSeatGame questions={questions} teams={teams} forceFinalRef={forceFinalRef} serializeStateRef={serializeStateRef} initialGameState={resumeGameState} onUpdateScore={updateScore} onEnd={handleGameEnd} presetPhoneSession={classSessionCode ? { code: classSessionCode } : undefined} onRequestPhoneSession={ensurePhoneSession} />}
              {selectedGame.id === "relay" && <RelayGame questions={questions} teams={teams} forceFinalRef={forceFinalRef} serializeStateRef={serializeStateRef} initialGameState={resumeGameState} onUpdateScore={updateScore} onEnd={handleGameEnd} presetPhoneSession={classSessionCode ? { code: classSessionCode } : undefined} onRequestPhoneSession={ensurePhoneSession} />}
              {selectedGame.id === "spy" && <SpyAmongUsGame questions={questions} teams={teams} forceFinalRef={forceFinalRef} serializeStateRef={serializeStateRef} initialGameState={resumeGameState} onUpdateScore={updateScore} onEnd={handleGameEnd} presetPhoneSession={classSessionCode ? { code: classSessionCode } : undefined} onRequestPhoneSession={ensurePhoneSession} />}
              {selectedGame.id === "battleship" && <BattleshipGame questions={questions} teams={teams} forceFinalRef={forceFinalRef} serializeStateRef={serializeStateRef} initialGameState={resumeGameState} onUpdateScore={updateScore} onEnd={handleGameEnd} />}
              {selectedGame.id === "vault" && <VaultHeistGame questions={questions} teams={teams} forceFinalRef={forceFinalRef} serializeStateRef={serializeStateRef} initialGameState={resumeGameState} onUpdateScore={updateScore} onEnd={handleGameEnd} />}
              {selectedGame.id === "cards" && <CardShuffleGame questions={questions} teams={teams} forceFinalRef={forceFinalRef} serializeStateRef={serializeStateRef} initialGameState={resumeGameState} onUpdateScore={updateScore} onEnd={handleGameEnd} />}
              {selectedGame.id === "castle" && <CastleGame questions={questions} teams={teams} forceFinalRef={forceFinalRef} serializeStateRef={serializeStateRef} initialGameState={resumeGameState} onUpdateScore={updateScore} onEnd={handleGameEnd} />}
              {selectedGame.id === "hill" && <KingOfHillGame questions={questions} teams={teams} forceFinalRef={forceFinalRef} serializeStateRef={serializeStateRef} initialGameState={resumeGameState} onUpdateScore={updateScore} onEnd={handleGameEnd} presetPhoneSession={classSessionCode ? { code: classSessionCode } : undefined} onRequestPhoneSession={ensurePhoneSession} />}
              {selectedGame.id === "hotpotato" && <HotPotatoGame questions={questions} teams={teams} forceFinalRef={forceFinalRef} serializeStateRef={serializeStateRef} initialGameState={resumeGameState} onUpdateScore={updateScore} onEnd={handleGameEnd} level={hotPotatoLevel} />}
              {selectedGame.id === "racetrack" && <RaceTrackGame questions={questions} teams={teams} forceFinalRef={forceFinalRef} serializeStateRef={serializeStateRef} initialGameState={resumeGameState} onUpdateScore={updateScore} onEnd={handleGameEnd} presetPhoneSession={classSessionCode ? { code: classSessionCode } : undefined} onRequestPhoneSession={ensurePhoneSession} />}
              {selectedGame.id === "whack" && <WordWhackGame questions={questions} teams={teams} forceFinalRef={forceFinalRef} serializeStateRef={serializeStateRef} initialGameState={resumeGameState} onUpdateScore={updateScore} onEnd={handleGameEnd} presetPhoneSession={classSessionCode ? { code: classSessionCode } : undefined} onRequestPhoneSession={ensurePhoneSession} />}
              {selectedGame.id === "rocket" && <RocketFuelGame questions={questions} teams={teams} forceFinalRef={forceFinalRef} serializeStateRef={serializeStateRef} initialGameState={resumeGameState} onUpdateScore={updateScore} onEnd={handleGameEnd} paused={paused} onTogglePause={() => setPaused(p => !p)} presetPhoneSession={classSessionCode ? { code: classSessionCode } : undefined} onRequestPhoneSession={ensurePhoneSession} />}
              {selectedGame.id === "zombie" && <ZombieSiegeGame questions={questions} teams={teams} forceFinalRef={forceFinalRef} serializeStateRef={serializeStateRef} initialGameState={resumeGameState} onUpdateScore={updateScore} onEnd={handleGameEnd} paused={paused} onTogglePause={() => setPaused(p => !p)} />}
              {selectedGame.id === "orderup" && <OrderUpGame questions={questions} teams={teams} forceFinalRef={forceFinalRef} serializeStateRef={serializeStateRef} initialGameState={resumeGameState} onUpdateScore={updateScore} onEnd={handleGameEnd} level={orderUpLevel} paused={paused} onTogglePause={() => setPaused(p => !p)} presetPhoneSession={classSessionCode ? { code: classSessionCode } : undefined} onRequestPhoneSession={ensurePhoneSession} />}
              {selectedGame.id === "bounty" && <BountyBoardGame questions={questions} teams={teams} forceFinalRef={forceFinalRef} serializeStateRef={serializeStateRef} initialGameState={resumeGameState} onUpdateScore={updateScore} onEnd={handleGameEnd} presetPhoneSession={classSessionCode ? { code: classSessionCode } : undefined} onRequestPhoneSession={ensurePhoneSession} />}
            </Suspense>
            </Sentry.ErrorBoundary>
          </div>
        </div>
      </div>
    );
  }

  if (screen === "results") {
    // This screen shows the running cross-game total (finalRanking is denseRank(teams, t =>
    // t.score) above), not a settled result — a class can keep playing more games afterward via
    // "Play Again"/"New Lesson", so "wins!" overstated it as final. "is winning" (current
    // standings) matches what's actually being shown; each game's own end screen is what
    // declares who won that specific game.
    const headline = winners.length > 1 ? `${winners.map(w => w.name).join(" & ")} are tied for the lead!` : `${winners[0]?.name} is winning!`;
    return (
      <div style={{ minHeight: "100vh", background: `linear-gradient(135deg,${theme.heroBg[0]},${theme.heroBg[2]})`, padding: "20px", textAlign: "center", color: "white", fontFamily: "'Segoe UI',system-ui,sans-serif" }}>
        {renderClassCheckInBadge()}
        <Confetti active={confetti} />
        <div style={{ fontSize: "80px", margin: "20px 0" }}>🏆</div>
        <h1 style={{ fontSize: "clamp(24px,5vw,40px)", fontWeight: "900", margin: "0 0 8px", fontFamily: theme.headingFont }}>Game Over!</h1>
        <p style={{ color: theme.accent[1], fontSize: "18px", marginBottom: "28px" }}>{headline} 🎉</p>

        <div data-help="results-points" style={{ background: "rgba(255,255,255,0.08)", borderRadius: "20px", padding: "24px", maxWidth: "600px", margin: "0 auto 24px" }}>
          {finalRanking.map(({ item: t, rank, value }, i) => (
            <div key={t.id} style={{ display: "flex", alignItems: "center", gap: "16px", padding: "12px 0", borderBottom: i < finalRanking.length - 1 ? "1px solid rgba(255,255,255,0.1)" : "none" }}>
              <div><RankBadge rank={rank} size={32} /></div>
              <div style={{ flex: 1, textAlign: "left", fontWeight: "900", fontSize: "20px", fontFamily: theme.headingFont }}>{t.name}</div>
              <div style={{ fontWeight: "900", fontSize: "28px", color: t.color.bg }}>{value}</div>
            </div>
          ))}
        </div>
        
        <div style={{ display: "flex", gap: "12px", justifyContent: "center", flexWrap: "wrap" }}>
          <button data-help="results-again" onClick={() => setScreen("game-select")} style={{ background: `linear-gradient(135deg,${theme.cta[0]},${theme.cta[1]})`, color: "white", border: "none", borderRadius: "14px", padding: "14px 28px", fontSize: "17px", fontWeight: "800", cursor: "pointer", fontFamily: theme.headingFont }}>🎮 Play Again</button>
          {selectedTopics.some(id => LESSONS[id]) && (
            <button
              data-help="results-review"
              onClick={() => { setLearnFilter(selectedTopics.filter(id => LESSONS[id])); setLearnReturnTo("results"); setScreen("learn"); }}
              style={{ background: "white", color: theme.heroBg[0], border: "none", borderRadius: "14px", padding: "14px 28px", fontSize: "17px", fontWeight: "800", cursor: "pointer", fontFamily: theme.headingFont, display: "inline-flex", alignItems: "center", gap: "8px" }}
            >
              <Icon name="bookOpen" size={16} /> Review these topics
            </button>
          )}
          <button data-help="results-new" onClick={() => setScreen("topic-select")} style={{ background: `linear-gradient(135deg,${theme.accent[0]},${theme.accent[1]})`, color: "white", border: "none", borderRadius: "14px", padding: "14px 28px", fontSize: "17px", fontWeight: "800", cursor: "pointer", fontFamily: theme.headingFont }}>📚 New Lesson</button>
        </div>
        {/* Every other button here continues WITH whatever class is currently linked — nothing on
            this screen otherwise gets a teacher back to "no class linked" once one is, so a
            back-to-back class right after this one would otherwise have to go through it. Lower
            visual weight (plain text, not a filled button) since it's the "leave" action, not a
            "keep going" one. */}
        <button
          data-help="results-done"
          onClick={() => { if (classSessionCode) closeClassSession(); playedWithoutClassRef.current.clear(); setActiveClassId(null); setActiveClassName(null); setScreen("welcome"); }}
          style={{ background: "none", border: "none", color: "rgba(255,255,255,0.65)", fontWeight: "700", fontSize: "13px", cursor: "pointer", marginTop: "18px", textDecoration: "underline" }}
        >Done with this class — back to Home</button>
        <HelpButton screenId="results" />
        <FeedbackButton />
        <BrandBadge isPaid={isPaid} />
      </div>
    );
  }

  return null;
}
