import { useState, useRef, useCallback, useEffect } from "react";
import { TeamIcon } from "../shared/TeamIcon";
import { Icon } from "../shared/Icon";
import type { RealtimeChannel } from "@supabase/supabase-js";
import type { GameProps, QuestionData } from "../../types";
import { useTurnTimer } from "../../hooks/useTurnTimer";
import { teamsGridCols, GAME_MODES, GAME_ICONS } from "../../data/constants";
import { denseRank } from "../../utils/ranking";
import { RankBadge } from "../shared/RankBadge";
import { OrderUpItem } from "../shared/OrderUpItem";
import { GameTitle, GameSteps, GameChoice, ScreenOrPhones } from "../shared/GameStart";
import { lightStart } from "../shared/startColors";
import { SelfAnswer } from "../solo/SelfAnswer";
import { useSelfFinish } from "../../hooks/useSelfFinish";
import { HowToPlayBar } from "../shared/HowToPlayModal";
import { FlagPromptButton } from "../shared/FlagPromptButton";
import { PhoneJoinPanel } from "../shared/PhoneJoinPanel";
import { PhoneReconnectBadge } from "../shared/PhoneReconnectBadge";
import { playSound } from "../../lib/sounds";
import { setMusicGame, stopMusic } from "../../lib/music";
import {
  generateSessionCode, openOrderUpChannel, closeChannel,
  type OrderUpPhase, type OrderUpStatePayload, type OrderUpActionPayload, type OrderUpTicketInfo,
} from "../../lib/liveSession";

const GM = GAME_MODES.find(g => g.id === "orderup")!;

// The diner queue used to always sit at a fixed 3 customers regardless of class size — a 2-team
// class found that overwhelming (2 people covering 3 orders) while a 5-team class found it too
// quiet (5 teams idling over the same 3). Capacity now scales with team count, and ramps up a
// little further from there as the session goes on.
const MAX_QUEUE_SLOTS_CAP = 6;
const SLOT_RAMP_INTERVAL = 4;
// At least team count + 2 (capped) — every team needs at least one order of its own available at
// all times just to have something to claim (see initialQueueSlots below, which starts the queue
// at exactly team count), so the max has to sit strictly above that floor or there'd be no room
// left to ramp up into. The +2 headroom is what actually grows over the session.
function maxQueueSlots(teamCount: number): number {
  return Math.max(2, Math.min(teamCount + 2, MAX_QUEUE_SLOTS_CAP));
}
// Never fewer than one order per team — a 2-team class used to open with only 1 ticket on the
// board (half of team count, rounded up), which meant one team had nothing to claim until the
// other team's order resolved. The whole point of team count as the floor is that every team can
// always claim something immediately; the queue only grows from here as SLOT_RAMP_INTERVAL orders
// get resolved, up to maxQueueSlots.
function initialQueueSlots(teamCount: number): number {
  return teamCount;
}
function currentQueueCapacity(resolvedCount: number, maxSlots: number, initialSlots: number): number {
  return Math.min(maxSlots, initialSlots + Math.floor(resolvedCount / SLOT_RAMP_INTERVAL));
}
// A shared round timer, rather than the old fully open-ended "End Game whenever" model — gives the
// class a race-against-the-clock target ("how many can we serve before time's up?") instead of just
// grinding until the teacher stops it. Picked on the intro screen like Vault Heist's timer speed.
// 8/12/18 min (not 5/8/12) — 5 minutes turned out to barely cover a couple of orders once claiming,
// writing, and judging are all factored in.
const SESSION_SECONDS_BY_LENGTH: Record<string, number> = { short: 480, medium: 720, long: 1080 };
// Every served ticket hands the serving team a dish matching that ticket's food icon — every time
// a team's running count of ONE dish type hits a multiple of DISH_SET_SIZE, they get an instant
// DISH_SET_BONUS combo payout on top of normal per-ticket points (paid immediately, not saved up
// for round-end, so it lands as a real live moment — banner and all — not a hidden final-screen
// calculation). Keeps paying out every DISH_SET_SIZE more of the same dish, no cap.
// Playing alone: a short shift, and customers who wait less because the notes are already on the screen.
const SELF_SESSION_SECONDS = 300;
const SELF_TICKET_SECONDS: Record<"easy" | "medium" | "hard", Record<number, number>> = {
  easy: { 1: 150, 2: 180, 3: 210 },
  medium: { 1: 100, 2: 130, 3: 160 },
  hard: { 1: 70, 2: 90, 3: 110 },
};
const DISH_SET_SIZE = 3;
const DISH_SET_BONUS = 30;
// Only charged against a ticket's claiming team when it expires — an unclaimed ticket expiring
// costs nobody (see the expiry interval below). Claiming is a real commitment now, not just "tap
// to open judging": once claimed, that team alone is on the hook if they don't finish in time.
const UNHAPPY_PENALTY = 5;
// Difficulty ramps over the course of the session rather than staying at a flat 50/40/10 the
// whole time — the first RAMP_TO_TWO_ITEM tickets resolved (served or expired) are 1-item only,
// tickets up to RAMP_TO_THREE_ITEM add in 2-item, and only after that does the full 50/40/10 mix
// (including 3-item) unlock. "Resolved" (not "generated") is the session clock, so it only
// advances as the class actually works through orders.
const RAMP_TO_TWO_ITEM = 5;
const RAMP_TO_THREE_ITEM = 15;
// Long on purpose — writing a full sentence (sometimes stacking several constraints) takes a lot
// longer than a shout-answer game's timer, and this is meant to be comfortable even for a slower
// writer, not a race. Teacher feedback: the old flat 100/150/200 died too quickly even for a
// typical class, so "medium" (the default) is now 20% longer than that old flat value, with
// "easy"/"hard" built around it the same way Race Track's own solo timer-speed dial works — picked
// once on the intro screen, same place.
type TicketDifficulty = "easy" | "medium" | "hard";
const TICKET_SECONDS_BY_DIFFICULTY: Record<TicketDifficulty, Record<number, number>> = {
  easy: { 1: 150, 2: 225, 3: 300 },
  medium: { 1: 120, 2: 180, 3: 240 },
  hard: { 1: 90, 2: 135, 3: 180 },
};
// Non-linear — stacking three constraints into one natural sentence is harder than linear, and
// this stays under the 50-100 range this app reserves for rarer bonus events elsewhere.
const ORDER_SCORE_BY_ITEM_COUNT: Record<number, number> = { 1: 10, 2: 25, 3: 45 };

// "Positive"/"negative"/"question" are sentence-FORM categories, not tense-specific content — the
// counterpart to how "negative"/"question" already work as transform tags in the rest of this
// app's content. They need no data lookup at all (there's no "positive" transform tag, nor should
// there be — it just means "write a normal affirmative statement"), so they're always available
// alongside whatever specific transform tags the selected topics themselves contain. There used to
// be an A1/A2-only gate here suppressing every other tag — but a topic's own level (e.g. "Future:
// Will and Going To" and "Zero/First Conditional" are all A2) has nothing to do with whether its
// specific grammar content is appropriate for Order Up: a teacher who explicitly picked that topic
// wants exactly that structure tested, not silently downgraded to bare positive/negative/question.
const SIMPLE_FORMS = ["positive", "negative", "question"] as const;
const SIMPLE_FORM_LABELS: Record<string, string> = {
  positive: "Positive",
  negative: "Negative",
  question: "Question",
};
// A sentence can't be both positive and negative at once — picking one on a ticket rules the
// other out of that same ticket entirely (question can still combine with either).
const MUTUALLY_EXCLUSIVE_FORMS: Record<string, string> = { positive: "negative", negative: "positive" };
// Capped at exactly 1 — stacking two or more unrelated grammar structures into one sentence (e.g.
// "too much/too many" + "past perfect", or even just "negative" + "third conditional") gets
// unwritable fast and only gets worse as more transform tags are added to the content over time.
// A multi-item ticket's other slot(s) always fall back to vocab words instead once this cap is hit.
const MAX_GRAMMAR_ITEMS_PER_TICKET = 1;

function autoLabel(tag: string): string {
  const cleaned = tag.replace(/^tense-/, "");
  return cleaned.split("-").map(w => w[0].toUpperCase() + w.slice(1)).join(" ");
}

// Hand-authored only for the tags whose auto-generated hyphen-split title case reads as gibberish
// to a non-linguist teacher — the rest of the ~80 transform tags in topics.ts are legible enough
// straight out of autoLabel (e.g. "first-conditional" -> "First Conditional").
const GRAMMAR_LABEL_OVERRIDES: Record<string, string> = {
  "ed-adjective": "-ED Adjective (e.g. bored)",
  "ing-adjective": "-ING Adjective (e.g. boring)",
  "can-cant-negative": "Can't (Negative Ability)",
  "can-cant-question": "Can...? (Question)",
  "be-used-to": "Be Used To",
  "get-used-to-recent": "Get Used To",
  "used-to-past": "Used To (Past Habit)",
  "literal-to-idiom": "Turn It Into an Idiom",
  "plain-to-phrasal-verb": "Turn It Into a Phrasal Verb",
  "phrasal-verb-to-plain": "Turn the Phrasal Verb Plain",
  "third-conditional-but-for": "3rd Conditional (But For...)",
  "third-conditional-inversion": "3rd Conditional (Had I...)",
  "causative-verb": "Causative (Have/Get Something Done)",
  "causative-active": "Causative (Active Form)",
  "question-tag": "Question Tag (..., isn't it?)",
  "imperative-to-polite-question": "Turn It Into a Polite Question",
  "wish-if-only": "Wish / If Only",
  "too-much-many": "Too Much / Too Many",
  "so-neither": "So Do I / Neither Do I",
  "prefer-rather": "I'd Prefer / I'd Rather",
  "reason-because": "Give a Reason (because)",
  "invitation-make": "Make an Invitation",
  "invitation-reject": "Reject an Invitation",
  "future-will-instant": "Future (will — instant decision)",
  "weather-description-select": "Describe the Weather (right now or in general)",
};

function grammarLabel(tag: string): string {
  return SIMPLE_FORM_LABELS[tag] ?? GRAMMAR_LABEL_OVERRIDES[tag] ?? autoLabel(tag);
}

const CUSTOMER_EMOJIS = ["🧑", "👩", "👨", "🧔", "👵", "👴", "🧑‍🦱", "👩‍🦱", "🧑‍🦰", "👩‍🦳"];
// Classic diner fare — one dish per BADGE, each drawn independently, so a multi-item order can mix
// dishes (e.g. a cookie + a pizza on the same ticket). What's shown on a badge is exactly the dish
// serving it hands the team, so bigger orders visibly advance (or complete) more than one combo at
// once — that variety is deliberate, not a limitation to work around.
const DINER_FOOD_EMOJIS = ["🍔", "🍟", "🌭", "🍕", "🥤", "🍦", "🥞", "🧇", "🍩", "🍪", "🥧", "🍰"];

function randomFrom<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

// A plain uniform pick from the full candidate list can land on the same grammar tag or vocab
// word several tickets in a row purely by chance — more noticeable the smaller the pool (a topic
// with only one or two transform tags feels "stuck" after just two repeats). `recent` is a shared
// mutable array (threaded across every generateTicket call for the whole session, including
// several tickets generated in the same top-up batch) holding the last few distinct picks of this
// kind; picking avoids them when that still leaves a real choice, and falls back to the full list
// otherwise so a genuinely tiny pool (or one with no other option left this ticket) never deadlocks.
const RECENT_AVOID_COUNT = 3;
function pickAvoidingRecent<T>(candidates: T[], recent: T[]): T {
  const avoid = new Set(recent);
  const fresh = candidates.filter(c => !avoid.has(c));
  const picked = randomFrom(fresh.length > 0 ? fresh : candidates);
  recent.push(picked);
  while (recent.length > RECENT_AVOID_COUNT) recent.shift();
  return picked;
}

// Each item's foodEmoji IS the dish that item hands the serving team (see resolveCorrect) — no
// separate ticket-level dish field, since a ticket can hand out several different dishes at once.
type TicketItem =
  | { kind: "grammar"; transform: string; label: string; foodEmoji: string }
  | { kind: "vocab"; word: string; foodEmoji: string };
// readyForJudging: screen-mode-only equivalent of a phone ticket's submittedSentence (see its own
// comment) — set the instant a team taps "Ready to judge" (they're done speaking), independent of
// whether the teacher has actually gotten to them yet. Needed because only ONE ticket can be
// actively judged at a time (judgingBlocked) — without this, a second team finishing while the
// teacher is still judging someone else had no way to freeze their own clock at all, the same gap
// phone's submittedSentence fix closed for typed answers.
type Ticket = { id: number; items: TicketItem[]; customerEmoji: string; totalSeconds: number; secondsLeft: number; claimedBy?: string | number; submittedSentence?: string; readyForJudging?: boolean; question?: QuestionData };
type JudgingState = { ticketId: number; teamId: string | number } | null;
type Phase = "intro" | "playing" | "final";
type Banner = { text: React.ReactNode; kind: "success" | "expired"; key: number };
type DishCounts = Record<string, number>;

function pickItemCount(resolvedCount: number): number {
  if (resolvedCount < RAMP_TO_TWO_ITEM) return 1;
  if (resolvedCount < RAMP_TO_THREE_ITEM) return Math.random() < 0.55 ? 1 : 2;
  const r = Math.random();
  if (r < 0.5) return 1;
  if (r < 0.9) return 2;
  return 3;
}

// A ticket's vocab badges show whatever form the word happens to be stored in — for most vocab
// (nouns, adjectives, base-form verbs) that's fine in any sentence, but the hotSeatWords pool
// several topics draw from (irregular_verbs, past_simple, and scattered individual entries
// elsewhere) store verbs in their PAST TENSE form, since that's literally what those topics teach.
// Pairing one of those with a "negative"/"question" grammar badge on the same ticket nudges a
// student toward an unwritable "Did you bought...?" instead of "Did you buy...?" — negative and
// question both need the auxiliary + BASE form, not the past form (feedback 7e1f04af). Covers
// every past-tense/participle form actually used as a hotSeatWords entry in topics.ts, cross-
// checked against the base form topics.ts itself documents alongside each one (e.g. "Yesterday I
// ___ to the park. (go)" confirms went -> go) — left out any word ambiguous between a verb and an
// adjective reading (e.g. "broken", "left") since the adjective reading already works fine as-is.
const PAST_TENSE_BASE_FORM: Record<string, string> = {
  ate: "eat", bought: "buy", broke: "break", took: "take", wrote: "write", written: "write",
  fell: "fall", drove: "drive", spoke: "speak", spoken: "speak", taught: "teach", slept: "sleep",
  lost: "lose", stolen: "steal", grown: "grow", forgotten: "forget", forgot: "forget",
  chose: "choose", ran: "run", caught: "catch", thought: "think", went: "go", gone: "go",
  saw: "see", seen: "see", came: "come", built: "build", was: "be", were: "be",
  eaten: "eat", played: "play", repaired: "repair", got: "get", said: "say",
};

// Picks each item's KIND with an even coin flip, independent of how large each pool is — the
// actual content is wildly lopsided (1200+ unique vocab words vs. ~85 grammar options across
// positive/negative/question + every topic's transform tags combined), so slicing one shuffled
// combined pool would make tickets almost never show a grammar badge. Falls back to whichever
// kind still has an unused entry if the flip lands on one this ticket has already exhausted.
function generateTicket(
  grammarPool: string[], vocabWordPool: string[], nextId: () => number, resolvedCount: number, difficulty: TicketDifficulty,
  recentGrammarTags: string[], recentVocabWords: string[],
): Ticket {
  const itemCount = pickItemCount(resolvedCount);
  const usedGrammar = new Set<string>();
  const usedVocab = new Set<string>();
  const excludedGrammar = new Set<string>();
  const items: TicketItem[] = [];
  let grammarCount = 0;
  // A 1-item ticket has nothing else on it to anchor ANY grammar item against — even a specific
  // named structure like "relative clause" sitting completely alone gives a student no concrete
  // content to build a sentence around (teacher report, live in class: a solo "relative clause"
  // dish with nothing else on it). This used to only exclude the bare positive/negative/question
  // forms, on the theory that a named structure was concrete enough by itself — it isn't. Grammar
  // (any of it) now stays available as the (single, capped) slot on 2-3 item tickets, where it's
  // always paired with at least one vocab word already; a solo ticket's lone slot is restricted to
  // vocab, falling back to grammar-alone only if this topic selection's vocab pool is empty (so a
  // ticket can still be generated at all rather than silently producing nothing).
  const soloTicket = itemCount === 1;
  for (let i = 0; i < itemCount; i++) {
    const grammarCandidates = grammarCount >= MAX_GRAMMAR_ITEMS_PER_TICKET
      ? []
      : grammarPool.filter(t => !usedGrammar.has(t) && !excludedGrammar.has(t));
    const vocabLeft = vocabWordPool.filter(w => !usedVocab.has(w));
    const grammarLeft = soloTicket && vocabLeft.length > 0 ? [] : grammarCandidates;
    if (!grammarLeft.length && !vocabLeft.length) break;
    const wantGrammar = Math.random() < 0.5;
    const useGrammar = wantGrammar ? grammarLeft.length > 0 : !vocabLeft.length && grammarLeft.length > 0;
    if (useGrammar) {
      const tag = pickAvoidingRecent(grammarLeft, recentGrammarTags);
      usedGrammar.add(tag);
      grammarCount += 1;
      const excluded = MUTUALLY_EXCLUSIVE_FORMS[tag];
      if (excluded) excludedGrammar.add(excluded);
      items.push({ kind: "grammar", transform: tag, label: grammarLabel(tag), foodEmoji: randomFrom(DINER_FOOD_EMOJIS) });
    } else {
      const word = pickAvoidingRecent(vocabLeft, recentVocabWords);
      usedVocab.add(word);
      items.push({ kind: "vocab", word, foodEmoji: randomFrom(DINER_FOOD_EMOJIS) });
    }
  }
  // This ticket's own grammar badge (if any) decides whether its vocab badges need the swap above
  // — a bare vocab badge, or one paired with "positive" or any other transform tag, keeps showing
  // the word's stored form unchanged.
  if (items.some(it => it.kind === "grammar" && (it.transform === "negative" || it.transform === "question"))) {
    items.forEach(it => {
      if (it.kind === "vocab" && PAST_TENSE_BASE_FORM[it.word]) it.word = PAST_TENSE_BASE_FORM[it.word];
    });
  }
  const secondsByItemCount = TICKET_SECONDS_BY_DIFFICULTY[difficulty];
  const totalSeconds = secondsByItemCount[items.length] ?? secondsByItemCount[1];
  return {
    id: nextId(),
    items,
    customerEmoji: randomFrom(CUSTOMER_EMOJIS),
    totalSeconds,
    secondsLeft: totalSeconds,
  };
}

// Playing alone, an order is one sentence to write from notes. A longer sentence is a bigger order.
function selfTicket(question: QuestionData, id: number, difficulty: TicketDifficulty): Ticket {
  const length = String(question.answer).trim().split(/\s+/).length;
  const dishes = length <= 6 ? 1 : length <= 9 ? 2 : 3;
  const totalSeconds = SELF_TICKET_SECONDS[difficulty][dishes];
  return {
    id, question, customerEmoji: randomFrom(CUSTOMER_EMOJIS), totalSeconds, secondsLeft: totalSeconds,
    items: Array.from({ length: dishes }, () => ({ kind: "vocab" as const, word: "", foodEmoji: randomFrom(DINER_FOOD_EMOJIS) })),
  };
}

function SelfTicketCard({ ticket, cooking, disabled, onTake }: { ticket: Ticket; cooking: boolean; disabled: boolean; onTake: () => void }) {
  const pct = Math.max(0, (ticket.secondsLeft / ticket.totalSeconds) * 100);
  const urgent = pct < 25;
  return (
    <button type="button" disabled={disabled} onClick={onTake} className="ou-btn" style={{
      flex: "1 1 0", minWidth: 0, maxWidth: 200, boxSizing: "border-box", padding: "8px 6px", textAlign: "center", fontFamily: "inherit", color: "#831843",
      background: cooking ? "#FEF9C3" : "white", border: `3px solid ${urgent ? "#EF4444" : cooking ? "#F59E0B" : "#1A1A2E"}`, borderRadius: 16, cursor: disabled ? "default" : "pointer",
      opacity: disabled && !cooking ? 0.55 : 1, animation: "ouCustomerIn 0.4s ease-out",
    }}>
      <span style={{ display: "block", height: 10, background: "#FBCFE8", borderRadius: 5, overflow: "hidden", marginBottom: 6 }}>
        <span style={{ display: "block", height: "100%", width: `${pct}%`, background: urgent ? "#EF4444" : "#F43F5E", transition: "width 1s linear" }} />
      </span>
      <span style={{ display: "block", fontSize: 38, lineHeight: 1.1, animation: urgent ? "ouUrgentPulse 0.8s ease-in-out infinite" : "none" }}>{ticket.customerEmoji}</span>
      <span style={{ display: "block", fontSize: 22, whiteSpace: "nowrap" }}>{ticket.items.map(i => i.foodEmoji).join("")}</span>
      <span style={{ display: "block", fontWeight: 900, fontSize: 15 }}>{cooking ? "Cooking…" : `+${ORDER_SCORE_BY_ITEM_COUNT[ticket.items.length]}`}</span>
    </button>
  );
}

function totalDishes(counts: DishCounts | undefined): number {
  if (!counts) return 0;
  return Object.values(counts).reduce((sum, c) => sum + c, 0);
}
function formatClock(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

const STYLE_TAG = (
  <style>{`
    @keyframes ouCustomerIn{0%{opacity:0;transform:translateY(14px) scale(0.92)}100%{opacity:1;transform:translateY(0) scale(1)}}
    @keyframes ouBannerIn{0%{opacity:0;transform:translate(-50%,-16px) scale(0.9)}15%{opacity:1;transform:translate(-50%,0) scale(1.03)}25%{transform:translate(-50%,0) scale(1)}85%{opacity:1;transform:translate(-50%,0) scale(1)}100%{opacity:0;transform:translate(-50%,-10px) scale(0.96)}}
    @keyframes ouUrgentPulse{0%,100%{opacity:1}50%{opacity:0.5}}
    .ou-btn:hover:not(:disabled){filter:brightness(1.08)}
    .ou-btn:active:not(:disabled){transform:translate(4px,4px) !important;box-shadow:0 0 0 #1A1A2E !important}
  `}</style>
);

// A cute little diner facade — striped awning + hanging sign — sitting above the queue, so the
// board reads as "customers lined up outside a restaurant" rather than an abstract stack of cards.
function DinerFacade() {
  return (
    <div style={{ maxWidth: "700px", margin: "0 auto 16px", borderRadius: "16px 16px 6px 6px", overflow: "hidden", boxShadow: "0 6px 18px rgba(190,24,93,0.18)" }}>
      <div style={{ height: "30px", background: "repeating-linear-gradient(45deg,#F43F5E 0 16px,#FFF1F2 16px 32px)" }} />
      <div style={{ background: "linear-gradient(180deg,#FFE4E6,#FFF1F2)", padding: "8px 16px", textAlign: "center" }}>
        <span style={{ fontWeight: "900", fontSize: "14px", color: "#9D174D", letterSpacing: "0.03em", display: "inline-flex", alignItems: "center", gap: "6px" }}><Icon name="plate" size={14} /> ORDER UP DINER</span>
      </div>
    </div>
  );
}

// Classic diner floor tile strip, purely decorative, anchored along the bottom of the scene.
const floorStrip = (
  <div style={{
    position: "absolute", left: 0, right: 0, bottom: 0, height: "14px",
    background: "repeating-linear-gradient(90deg,#FDA4AF 0 20px,#FFF1F2 20px 40px)",
    opacity: 0.6, pointerEvents: "none",
  }} />
);

// Phone mode is always typing — there used to be a "spoken" alternative (a phone claimed a ticket
// but the team showed/told the teacher in person, same as screen mode), removed as a pointless
// extra choice: screen mode already covers in-person answers, so picking phones over the shared
// screen only ever made sense if you wanted typing. isPhoneMode now doubles as "does this ticket
// carry a typed sentence" — screen mode never populates ticket.submittedSentence at all.
function TicketCard({ ticket, teams, judging, isPhoneMode, onClaim, onMarkReady, onOpenJudging, onRelease, onCorrect, onWrong, onSkip }: {
  ticket: Ticket;
  teams: GameProps["teams"];
  judging: JudgingState;
  isPhoneMode: boolean;
  onClaim: (ticketId: number, teamId: string | number) => void;
  onMarkReady: (ticketId: number) => void;
  onOpenJudging: (ticketId: number) => void;
  onRelease: (ticketId: number) => void;
  onCorrect: () => void;
  onWrong: () => void;
  onSkip: (ticketId: number) => void;
}) {
  const isJudging = judging?.ticketId === ticket.id;
  const judgingTeam = isJudging ? teams.find(t => t.id === judging!.teamId) : null;
  const claimedTeam = ticket.claimedBy !== undefined ? teams.find(t => t.id === ticket.claimedBy) : null;
  // Whether this ticket has actually reached the "Judge it" stage yet — phone via a real
  // submission, screen mode via its own separate "Ready to judge" tap (see Ticket.readyForJudging's
  // own comment for why these need to be two different, independently-freezing signals).
  const showJudgeButton = isPhoneMode ? !!ticket.submittedSentence : !!ticket.readyForJudging;
  // Another ticket is already being judged — the "Judge it" tap on this one would no-op, so show
  // it dimmed rather than let a teacher tap it and wonder why nothing happened. Only relevant once
  // this ticket has actually reached the Judge-it stage — marking ready is never blocked.
  const judgingBlocked = judging !== null && !isJudging;
  const pct = Math.max(0, (ticket.secondsLeft / ticket.totalSeconds) * 100);
  const urgent = pct < 25;

  return (
    <div style={{
      position: "relative", flex: "1 1 240px", maxWidth: "300px", boxSizing: "border-box", background: "linear-gradient(160deg,#FFFFFF,#FFF1F2)", border: `2px solid ${urgent ? "#EF4444" : "#FBCFE8"}`,
      borderRadius: "16px", padding: "12px", textAlign: "center", animation: "ouCustomerIn 0.4s ease-out",
      boxShadow: urgent ? "0 0 16px rgba(239,68,68,0.4)" : "0 4px 14px rgba(190,24,93,0.12)",
    }}>
      <div style={{ position: "absolute", top: "6px", right: "6px" }}>
        <FlagPromptButton gameId="orderup" questionData={ticket} />
      </div>
      {/* Timer sits right above the customer's head, not buried under the order — a small clock,
          not a generic progress bar, so it visually reads as "their patience," not "loading." */}
      <div style={{ height: "10px", background: "#FBCFE8", borderRadius: "5px", overflow: "hidden", margin: "3px 34px 10px 0" }}>
        <div style={{ height: "100%", width: `${pct}%`, background: urgent ? "#EF4444" : "#F43F5E", transition: "width 1s linear" }} />
      </div>
      <div style={{ fontSize: "44px", lineHeight: 1, animation: urgent ? "ouUrgentPulse 0.8s ease-in-out infinite" : "none" }}>{ticket.customerEmoji}</div>

      <div style={{ background: "white", border: "1px dashed #FBCFE8", borderRadius: "10px", padding: "6px", margin: "8px 0", minHeight: "40px" }}>
        {ticket.items.map((item, i) => <OrderUpItem key={i} item={item} />)}
      </div>

      {isJudging ? (
        <div>
          {isPhoneMode && ticket.submittedSentence ? (
            <div style={{ background: "white", border: "1px solid #FBCFE8", borderRadius: "8px", padding: "6px 10px", margin: "0 0 8px", fontSize: "16px", fontWeight: "700", color: "#831843" }}>
              “{ticket.submittedSentence}”
            </div>
          ) : (
            <div style={{ fontSize: "15px", fontWeight: "800", color: "#9D174D", marginBottom: "6px" }}>
              <TeamIcon team={judgingTeam} /> {judgingTeam?.name}: does the sentence have everything?
            </div>
          )}
          <div style={{ display: "flex", gap: "6px", justifyContent: "center" }}>
            <button onClick={onCorrect} className="ou-btn" style={{ display: "inline-flex", alignItems: "center", gap: "5px", background: "#22C55E", color: "white", border: "2px solid #1A1A2E", borderRadius: "10px", padding: "8px 12px", fontSize: "16px", fontWeight: "700", cursor: "pointer", boxShadow: "3px 3px 0 #1A1A2E" }}><Icon name="check" size={13} /> Serve it!</button>
            <button onClick={onWrong} className="ou-btn" style={{ display: "inline-flex", alignItems: "center", gap: "5px", background: "#EF4444", color: "white", border: "2px solid #1A1A2E", borderRadius: "10px", padding: "8px 12px", fontSize: "16px", fontWeight: "700", cursor: "pointer", boxShadow: "3px 3px 0 #1A1A2E" }}><Icon name="close" size={12} /> Wrong</button>
          </div>
        </div>
      ) : claimedTeam ? (
        <div>
          <div style={{ fontSize: "15px", fontWeight: "800", color: claimedTeam.color.dark, marginBottom: "8px" }}>
            <TeamIcon team={claimedTeam} /> Claimed by {claimedTeam.name}
          </div>
          {isPhoneMode && ticket.submittedSentence && (
            <div style={{ background: "white", border: "1px solid #FBCFE8", borderRadius: "8px", padding: "6px 10px", margin: "0 0 8px", fontSize: "16px", fontWeight: "700", color: "#831843" }}>
              “{ticket.submittedSentence}”
            </div>
          )}
          <div style={{ display: "flex", gap: "6px", justifyContent: "center", flexWrap: "wrap" }}>
            {isPhoneMode && !ticket.submittedSentence ? (
              <div style={{ fontSize: "15px", fontWeight: "700", color: "#9D174D", padding: "8px 0", display: "inline-flex", alignItems: "center", gap: "4px" }}><Icon name="pencil" size={11} /> {claimedTeam.name} is typing…</div>
            ) : !showJudgeButton ? (
              // Screen mode, not yet marked ready — tapping this freezes the ticket's own clock
              // right away (see Ticket.readyForJudging) without touching the single judging slot,
              // so it's never blocked by whichever OTHER ticket the teacher is currently judging.
              <button
                onClick={() => onMarkReady(ticket.id)}
                className="ou-btn"
                style={{
                  background: "#F43F5E", color: "white", border: "2px solid #1A1A2E", boxShadow: "3px 3px 0 #1A1A2E",
                  borderRadius: "10px", padding: "8px 12px", fontSize: "16px", fontWeight: "700",
                  display: "inline-flex", alignItems: "center", gap: "5px", cursor: "pointer", transition: "transform 0.15s ease",
                }}
              ><Icon name="hand" size={13} /> Ready to judge</button>
            ) : (
              <button
                onClick={() => onOpenJudging(ticket.id)}
                disabled={judgingBlocked}
                className="ou-btn"
                title={judgingBlocked ? "Finish judging the current order first" : undefined}
                style={{
                  background: judgingBlocked ? "#D1D5DB" : "#F43F5E", color: "white", border: "2px solid #1A1A2E",
                  boxShadow: judgingBlocked ? "none" : "3px 3px 0 #1A1A2E",
                  borderRadius: "10px", padding: "8px 12px", fontSize: "16px", fontWeight: "700",
                  display: "inline-flex", alignItems: "center", gap: "5px",
                  cursor: judgingBlocked ? "not-allowed" : "pointer", transition: "transform 0.15s ease",
                }}
              ><Icon name="check" size={13} /> Judge it</button>
            )}
            {/* The disabled button's own `title` is a hover-only tooltip — invisible on the touch
                screens/projectors this game is actually played on, so a teacher tapping a greyed-out
                "Judge it" with no visible reason sees exactly "it doesn't let me judge it" (teacher
                report, 2026-11-20). Same explanation, just always on screen instead of hidden. Only
                shown once the Judge-it button itself is actually the one on screen — marking ready
                is never blocked, so the hint would be misleading any earlier than this. */}
            {judgingBlocked && showJudgeButton && (
              <div style={{ fontSize: "10.5px", fontWeight: "700", color: "#9D174D99", width: "100%" }}>Finish judging the current order first</div>
            )}
            <button onClick={() => onRelease(ticket.id)} className="ou-btn" style={{
              background: "none", color: "#4B5563", border: "1px solid #E5E7EB", borderRadius: "10px",
              padding: "8px 10px", fontSize: "15px", fontWeight: "700", cursor: "pointer", transition: "transform 0.15s ease",
            }}>Release claim</button>
          </div>
        </div>
      ) : (
        <div>
          {isPhoneMode ? (
            <div style={{ fontSize: "15px", fontWeight: "700", color: "#9D174D", padding: "6px 0", display: "inline-flex", alignItems: "center", gap: "4px" }}><Icon name="phone" size={11} /> Waiting for a team to claim on their phone…</div>
          ) : (
            <div style={{ display: "flex", gap: "4px", justifyContent: "center", flexWrap: "wrap" }}>
              {teams.map(t => (
                <button key={t.id} onClick={() => onClaim(ticket.id, t.id)} className="ou-btn" style={{
                  background: t.color.bg, color: "white", border: "none", borderRadius: "8px",
                  padding: "7px 12px", fontSize: "15px", fontWeight: "800", cursor: "pointer", transition: "transform 0.15s ease",
                }}><TeamIcon team={t} color="white" /> {t.name}</button>
              ))}
            </div>
          )}
          {/* No penalty and no stats impact, unlike an expired ticket — this is a deliberate "nobody
              wants this one" call, not a failure, so it shouldn't cost the class anything. Stays a
              teacher/class call regardless of input mode, so it never moves to phones. */}
          <button onClick={() => onSkip(ticket.id)} className="ou-btn" style={{
            marginTop: "6px", background: "none", color: "#4B5563", border: "1px solid #E5E7EB",
            borderRadius: "8px", padding: "3px 10px", fontSize: "13px", fontWeight: "700", cursor: "pointer", transition: "transform 0.15s ease",
            display: "inline-flex", alignItems: "center", gap: "4px",
          }}><Icon name="next" size={10} /> Skip — no one got it</button>
        </div>
      )}
    </div>
  );
}

// A round-length countdown drives its own "final" phase (results + set-collection payout), but the
// always-present top-bar "End Game" button in LessonGamesGenerator.tsx can still bail out early at
// any time, same as every other game — this only adds a natural end, it doesn't remove the old one.
// What "Save & Exit" snapshots and "Resume" restores — the session length choice, seconds left on
// the shared session clock, the difficulty ramp's resolved-order count, and each team's dish/combo
// tally. Resuming skips straight to "playing" with a fresh (empty) ticket queue that immediately
// tops back up via the existing capacity effect, rather than trying to restore the exact tickets
// and per-ticket countdowns that were on screen when it was saved.
type OrderUpSnapshot = {
  sessionLength: string;
  sessionSecondsLeft: number;
  resolvedCount: number;
  dishCounts: Record<string | number, DishCounts>;
  comboBonusByTeam: Record<string | number, number>;
  gameScoreByTeam: Record<string | number, number>;
  ticketDifficulty?: TicketDifficulty;
};

function validateOrderUpSnapshot(raw: unknown): OrderUpSnapshot | undefined {
  const s = raw as Partial<OrderUpSnapshot> | null | undefined;
  if (!s || !SESSION_SECONDS_BY_LENGTH[s.sessionLength ?? ""]) return undefined;
  if (typeof s.sessionSecondsLeft !== "number" || s.sessionSecondsLeft <= 0) return undefined;
  if (typeof s.resolvedCount !== "number" || s.resolvedCount < 0) return undefined;
  return {
    sessionLength: s.sessionLength!,
    sessionSecondsLeft: s.sessionSecondsLeft,
    resolvedCount: s.resolvedCount,
    dishCounts: s.dishCounts ?? {},
    comboBonusByTeam: s.comboBonusByTeam ?? {},
    gameScoreByTeam: s.gameScoreByTeam ?? {},
    ticketDifficulty: s.ticketDifficulty === "easy" || s.ticketDifficulty === "hard" ? s.ticketDifficulty : "medium",
  };
}

const START_COLORS = lightStart("#BE185D", "#500724", { muted: "#831843" });

export function OrderUpGame({ questions, teams, onUpdateScore, onEnd, forceFinalRef, paused, onTogglePause, serializeStateRef, initialGameState, presetPhoneSession, onRequestPhoneSession, selfPlay }: GameProps) {
  const resumed = useRef(validateOrderUpSnapshot(initialGameState)).current;

  // A ref (not just the `paused` prop) so the per-ticket countdown interval's closure always reads
  // the latest value without needing to tear down and rebuild the interval every time pause toggles.
  const pausedRef = useRef(false);
  useEffect(() => { pausedRef.current = !!paused; }, [paused]);

  const contentGrammarTags = useRef([
    ...new Set(questions.filter(q => q.type === "rewrite sentences" && q.transform).map(q => q.transform as string)),
  ]).current;
  const grammarPool = useRef([...SIMPLE_FORMS, ...contentGrammarTags]).current;
  const vocabWordPool = useRef([...new Set(questions.filter(q => q.word).map(q => q.word as string))]).current;

  const [phase, setPhase] = useState<Phase>(resumed || selfPlay ? "playing" : "intro");
  const [showPreview, setShowPreview] = useState(false);
  const [sessionLength, setSessionLength] = useState<string>(resumed?.sessionLength ?? "medium");
  const [ticketDifficulty, setTicketDifficulty] = useState<TicketDifficulty>(resumed?.ticketDifficulty ?? selfPlay?.level ?? "medium");
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [judging, setJudging] = useState<JudgingState>(null);
  const [banner, setBanner] = useState<Banner | null>(null);
  // Per-team tally of collected dishes by emoji, e.g. { teamId: { "🍔": 2, "🍟": 1 } } — one dish is
  // added whenever that team serves a ticket. Combo bonuses fire live off this (see resolveCorrect)
  // the instant one dish type's count hits a multiple of DISH_SET_SIZE.
  const [dishCounts, setDishCounts] = useState<Record<string | number, DishCounts>>(() => resumed?.dishCounts ?? {});
  // Running total of combo bonuses already paid out per team — purely for the final screen's
  // display (the actual points already landed live via onUpdateScore when each combo fired).
  const [comboBonusByTeam, setComboBonusByTeam] = useState<Record<string | number, number>>(() => resumed?.comboBonusByTeam ?? {});
  // Points earned in THIS game only (serve + combo bonuses, minus unhappy-customer penalties) —
  // team.score is the cross-game running total, so the final screen ranking by it declared
  // whoever was ahead overall the "best dinner rush" even when another team scored more here.
  const [gameScoreByTeam, setGameScoreByTeam] = useState<Record<string | number, number>>(() => resumed?.gameScoreByTeam ?? {});

  // "Play on Phones" — lets a team claim from their seat instead of walking up to the shared
  // screen. Available at any team count, including true solo — every ticket is auto-claimed for
  // the sole team the instant it's generated (see the top-up effect below), so solo play still
  // gets everything phone mode offers except an actual claiming step, since there's nobody else to
  // claim against. Always defaults to screen, even on Resume, same as every other phone-mode game.
  const [inputMode, setInputMode] = useState<"screen" | "phone">(presetPhoneSession ? "phone" : "screen");
  // Must track presetPhoneSession the same way inputMode above does — a teacher continuing a
  // class-level phone session into this game starts already in "phone" mode with a sessionCode
  // ready, but introStep used to stay stuck at "setup" regardless, which hid the "qr" step (the
  // phone join panel) entirely.
  const [introStep, setIntroStep] = useState<"setup" | "qr">(presetPhoneSession ? "qr" : "setup");
  const [sessionCode, setSessionCode] = useState<string | null>(presetPhoneSession?.code ?? null);
  // See BountyBoardGame.tsx's own copy of this for the full explanation — true whenever sessionCode
  // is class-level (so the QR points at ?classJoin=, which follows the teacher game to game).
  const [sessionIsClassLevel, setSessionIsClassLevel] = useState(!!presetPhoneSession);
  const [connectedTeamIds, setConnectedTeamIds] = useState<Set<string | number>>(new Set());
  const channelRef = useRef<RealtimeChannel | null>(null);

  const ticketIdRef = useRef(0);
  const bannerIdRef = useRef(0);
  // The session's difficulty "clock" — advances only as orders actually get resolved (served or
  // expired), not as tickets are merely generated, so the ramp tracks real class progress.
  const resolvedCountRef = useRef(resumed?.resolvedCount ?? 0);
  // Last few distinct grammar tags / vocab words generated, across the whole session — see
  // pickAvoidingRecent above. Plain mutable arrays (not state) since generateTicket itself appends
  // to them as a side effect, including across several tickets spawned in the same top-up batch.
  const recentGrammarTagsRef = useRef<string[]>([]);
  const recentVocabWordsRef = useRef<string[]>([]);

  const pushBanner = useCallback((text: React.ReactNode, kind: Banner["kind"]) => {
    const key = bannerIdRef.current++;
    setBanner({ text, kind, key });
    setTimeout(() => setBanner(prev => (prev?.key === key ? null : prev)), 2400);
  }, []);

  const maxSlots = maxQueueSlots(teams.length);
  // One student alone still gets two customers to choose between.
  const initialSlots = selfPlay ? 2 : initialQueueSlots(teams.length);
  const selfNextRef = useRef(0);
  const selfServedRef = useRef(0);
  useSelfFinish(selfPlay, phase === "final", () => {
    const served = selfServedRef.current;
    return { won: served >= 5, headline: served === 0 ? "The kitchen is closed!" : `You served ${served} ${served === 1 ? "customer" : "customers"}!`, result: `You got ${gameScoreByTeam[teams[0].id] ?? 0} points.` };
  });

  // Combo bonuses are already paid out live as they happen (see resolveCorrect) — nothing left to
  // settle here, this just moves to the results screen.
  // Small delay before flipping phase: the shared session timer's onExpire plays "timesUp" right
  // before calling this (the only normal way a session ends), and without the delay the "final"
  // phase effect below fires "roundComplete" back-to-back on top of it — same "give the last Tier-1
  // sound room to land" fix as the win-banner delays elsewhere (see GAMEOVER_DELAY_MS in
  // VaultHeistGame.tsx), just for audio spacing here instead of a banner.
  const handleSessionEnd = useCallback(() => {
    setTimeout(() => setPhase("final"), 900);
  }, []);

  useEffect(() => {
    if (phase === "final") { playSound("roundComplete"); stopMusic(); }
  }, [phase]);
  // Custom Suno tension track — see GAME_OVERRIDES in lib/music.ts.
  useEffect(() => {
    setMusicGame("orderup");
    return () => setMusicGame(null);
  }, []);

  useEffect(() => {
    if (!forceFinalRef) return;
    forceFinalRef.current = phase === "final" ? null : () => { handleSessionEnd(); return true; };
    return () => { if (forceFinalRef) forceFinalRef.current = null; };
  }, [forceFinalRef, phase, handleSessionEnd]);

  // On resume, seed the shared session clock from the exact seconds left when it was saved rather
  // than handing back a full fresh session (`resumed` is stable for this mount, so this stays
  // pinned to the resumed value rather than re-deriving on every sessionLength change).
  const sessionSeconds = selfPlay ? SELF_SESSION_SECONDS : resumed ? resumed.sessionSecondsLeft : SESSION_SECONDS_BY_LENGTH[sessionLength];
  const { timeLeft: sessionTimeLeft } = useTurnTimer(sessionSeconds, phase === "playing", handleSessionEnd, undefined, paused);

  useEffect(() => {
    if (!serializeStateRef) return;
    serializeStateRef.current = (): OrderUpSnapshot => ({
      sessionLength,
      sessionSecondsLeft: sessionTimeLeft,
      resolvedCount: resolvedCountRef.current,
      dishCounts,
      comboBonusByTeam,
      gameScoreByTeam,
      ticketDifficulty,
    });
    return () => { if (serializeStateRef) serializeStateRef.current = null; };
  }, [serializeStateRef, sessionLength, sessionTimeLeft, dishCounts, comboBonusByTeam, gameScoreByTeam, ticketDifficulty]);

  // Tops the queue up to whatever the current ramp allows — fires on mount (spawning the first
  // customer) and again after every resolution (serve/expire), since removing a ticket changes
  // tickets.length and re-triggers this effect. Reading resolvedCountRef.current here (rather than
  // a state value) always reflects the latest count, including a threshold just crossed by the
  // resolution that caused this re-run, so the ramp advances at the moment it should rather than
  // one resolution late.
  useEffect(() => {
    if (phase !== "playing") return;
    const capacity = currentQueueCapacity(resolvedCountRef.current, maxSlots, initialSlots);
    if (tickets.length < capacity) {
      const needed = capacity - tickets.length;
      // Never auto-claimed, solo included — a lone team still has to tap a ticket to claim it, same
      // as any other team count, and that stays true for every ticket all game (a solo auto-claim
      // used to grab the first open order the instant it appeared, which meant a second order
      // arriving alongside it was the only one ever shown as unclaimed — feedback from live play).
      const newTickets = Array.from({ length: needed }, () => selfPlay ? selfTicket(questions[selfNextRef.current++ % questions.length], ticketIdRef.current++, ticketDifficulty) : generateTicket(
        grammarPool, vocabWordPool, () => ticketIdRef.current++, resolvedCountRef.current, ticketDifficulty,
        recentGrammarTagsRef.current, recentVocabWordsRef.current,
      ));
      setTickets(prev => [...prev, ...newTickets]);
    }
  }, [phase, tickets.length, grammarPool, vocabWordPool, maxSlots, initialSlots, ticketDifficulty, questions, selfPlay]);

  // Mirrors `tickets` for the interval below to read synchronously — the interval callback needs
  // to call onUpdateScore/pushBanner as plain statements, not from inside setTickets' own updater
  // function (React can invoke a setState updater during its own render pass, and calling a
  // DIFFERENT component's setState — onUpdateScore reaches back up to LessonGamesGenerator — from
  // inside one triggers "Cannot update a component while rendering a different component"; the
  // same hazard useTurnTimer.ts's own onExpire comment already warns about).
  const ticketsRef = useRef<Ticket[]>([]);
  useEffect(() => { ticketsRef.current = tickets; }, [tickets]);

  useEffect(() => {
    if (phase !== "playing") return;
    const id = setInterval(() => {
      if (pausedRef.current) return;
      const survivors: Ticket[] = [];
      const expiredTickets: Ticket[] = [];
      ticketsRef.current.forEach(t => {
        // The ticket currently open in judging is frozen, not just protected from expiring — a
        // teacher mid-judgment (reading a typed answer, listening to a spoken one) shouldn't come
        // back to a countdown that quietly ran out while their attention was elsewhere. It picks
        // back up exactly where it left off once judging closes (resolved, skipped, or released).
        // A ticket carrying a genuine phone submission is frozen the same way, even before the
        // teacher has opened judging on it — a team that pressed Submit has done everything asked
        // of them, and from that moment the only remaining delay is the teacher's bandwidth (other
        // tickets, other teams), not theirs. Without this, a ticket could still expire out from
        // under a team that submitted on time, just because the teacher hadn't gotten to it yet
        // (teacher report, live in class). readyForJudging is the screen-mode counterpart — a team
        // that tapped "Ready to judge" is just as done as one that pressed Submit, even if a
        // DIFFERENT ticket is the one currently open in judging (only one can be at a time).
        if (t.submittedSentence !== undefined || t.readyForJudging || t.id === judgingRef.current?.ticketId) { survivors.push(t); return; }
        const secondsLeft = t.secondsLeft - 1;
        if (secondsLeft <= 0) expiredTickets.push(t);
        else survivors.push({ ...t, secondsLeft });
      });
      // No inline replacement here — the top-up effect above handles spawning new customers once
      // tickets.length changes, so capacity growth from the ramp is picked up naturally.
      setTickets(survivors);
      if (expiredTickets.length > 0) {
        resolvedCountRef.current += expiredTickets.length;
        // Only a ticket's claiming team is on the hook when it expires — an unclaimed ticket
        // expiring costs nobody, since no one ever committed to it.
        const claimedExpired = expiredTickets.filter(t => t.claimedBy !== undefined);
        const unclaimedCount = expiredTickets.length - claimedExpired.length;
        if (selfPlay) claimedExpired.forEach(t => { if (t.question) selfPlay.onAnswer(t.question, false); });
        if (claimedExpired.length > 0) {
          const penaltyByTeam = new Map<string | number, number>();
          claimedExpired.forEach(t => {
            const teamId = t.claimedBy!;
            penaltyByTeam.set(teamId, (penaltyByTeam.get(teamId) ?? 0) + UNHAPPY_PENALTY);
          });
          penaltyByTeam.forEach((amount, teamId) => {
            onUpdateScore(teamId, -amount);
            setGameScoreByTeam(prev => ({ ...prev, [teamId]: (prev[teamId] ?? 0) - amount }));
          });
        }
        if (claimedExpired.length === 1 && unclaimedCount === 0) {
          const team = teams.find(t => t.id === claimedExpired[0].claimedBy);
          pushBanner(<><Icon name="warning" size={14} /> <TeamIcon team={team} color="white" /> {team?.name ?? "A team"}'s customer left unhappy! -{UNHAPPY_PENALTY}pts</>, "expired");
        } else if (claimedExpired.length > 0) {
          const totalPenalty = claimedExpired.length * UNHAPPY_PENALTY;
          const extra = unclaimedCount > 0 ? ` (+${unclaimedCount} unclaimed, no penalty)` : "";
          pushBanner(<><Icon name="warning" size={14} /> {claimedExpired.length} claimed customer{claimedExpired.length > 1 ? "s" : ""} left unhappy! -{totalPenalty}pts total{extra}</>, "expired");
        } else {
          pushBanner(selfPlay ? <><Icon name="warning" size={14} /> {unclaimedCount > 1 ? "Some customers" : "A customer"} got tired of waiting.</> : <><Icon name="warning" size={14} /> {unclaimedCount > 1 ? `${unclaimedCount} customers left — nobody had claimed them.` : "A customer left — nobody had claimed them."}</>, "expired");
        }
      }
    }, 1000);
    return () => clearInterval(id);
  }, [phase, pushBanner, teams, onUpdateScore, selfPlay]);

  // If the ticket currently being judged just expired out from under the teacher, drop the judge
  // view instead of leaving it pointed at a ticket that no longer exists.
  useEffect(() => {
    if (judging && !tickets.some(t => t.id === judging.ticketId)) setJudging(null);
  }, [tickets, judging]);

  // A team commitment, not "open judging" — claiming just marks the ticket theirs (checked inside
  // the functional updater, not via a separate read beforehand, so two near-simultaneous claims on
  // the same ticket — a screen tap racing a phone broadcast, say — can't both succeed). Judging is
  // now a distinct, later step (see openJudging).
  const claimTicket = (ticketId: number, teamId: string | number) => {
    setTickets(prev => prev.map(t => (t.id === ticketId && t.claimedBy === undefined ? { ...t, claimedBy: teamId } : t)));
  };

  // Teacher-only, screen-side: brings up Serve/Wrong for an already-claimed ticket. No-ops if
  // another ticket is already being judged — the teacher can only listen to one team at a time, and
  // this stops a second "ready to judge" tap from silently stealing the judging slot out from under
  // whichever team is already up, the exact bug the old single-slot claim design had.
  const openJudging = (ticketId: number) => {
    if (judging) return;
    const ticket = tickets.find(t => t.id === ticketId);
    if (ticket?.claimedBy === undefined) return;
    setJudging({ ticketId, teamId: ticket.claimedBy });
  };

  // Screen mode's "Ready to judge" tap — freezes this ticket's clock the instant a team is done
  // speaking, same as a phone team's Submit, WITHOUT opening judging (that's still the separate,
  // later "Judge it" step below, still capped to one at a time). Splitting these apart is the
  // whole fix: before, "Ready to judge" and "open judging" were the same single action, so only
  // the FIRST team to finish ever got frozen — any other team finishing while that one was still
  // being judged had no way to register "we're done" at all, and kept ticking (teacher report,
  // live in class, after the equivalent phone-mode fix above).
  const markReadyForJudging = (ticketId: number) => {
    setTickets(prev => prev.map(t => (t.id === ticketId && t.claimedBy !== undefined ? { ...t, readyForJudging: true } : t)));
  };

  // No-penalty bail-out for a team that claimed something they realize they can't finish — the
  // per-ticket counterpart to the existing no-penalty "Skip" a class can already use on an
  // unclaimed ticket nobody wants to attempt. Clears any typed draft (and screen mode's "ready"
  // flag) too, so the next team to claim this ticket (same team retrying, or a different one)
  // doesn't inherit stale state.
  const releaseClaim = (ticketId: number) => {
    setTickets(prev => prev.map(t => (t.id === ticketId ? { ...t, claimedBy: undefined, submittedSentence: undefined, readyForJudging: undefined } : t)));
  };

  // Typing mode only — records a team's current sentence for a ticket they hold. Checking
  // `t.claimedBy === teamId` inside the functional updater (not a separate read beforehand) closes
  // the same race claimTicket already guards against: a submission delayed just long enough to
  // arrive after this ticket was marked Wrong (which clears claimedBy) and reclaimed by someone
  // else shouldn't attach a stale sentence to the new claimant's ticket. Stays freely editable —
  // there's no "final" submit here, just whatever the team's phone last sent; it only locks once
  // the teacher actually opens judging on it (enforced client-side in PhoneOrderUpView.tsx via
  // judgingTicketId, not here — this function itself never needs to know about judging).
  const submitSentence = (ticketId: number, teamId: string | number, sentence: string) => {
    setTickets(prev => prev.map(t => (t.id === ticketId && t.claimedBy === teamId ? { ...t, submittedSentence: sentence } : t)));
  };

  const resolveCorrect = () => serveOrder(judging);
  const serveOrder = (judging: JudgingState) => {
    if (!judging) return;
    const ticket = tickets.find(t => t.id === judging.ticketId);
    if (!ticket) { setJudging(null); return; }
    const score = ORDER_SCORE_BY_ITEM_COUNT[ticket.items.length] ?? ORDER_SCORE_BY_ITEM_COUNT[1];
    playSound("orderup");
    selfServedRef.current += 1;
    onUpdateScore(judging.teamId, score);
    setGameScoreByTeam(prev => ({ ...prev, [judging.teamId]: (prev[judging.teamId] ?? 0) + score }));
    resolvedCountRef.current += 1;

    // One dish per badge, not one dish for the whole ticket — a multi-item order can advance (or
    // complete) several different combos at once. Tally gains per distinct emoji first (an order
    // can carry two badges of the same dish), then read the team's current counts from render-time
    // state (safe here — a click handler, not an interval, so the closure is already fresh) to work
    // out how many DISH_SET_SIZE thresholds each gain crosses via floor-division deltas, which
    // correctly credits multiple combo completions in one serve if a big gain jumps clean over more
    // than one threshold.
    const gains: Record<string, number> = {};
    ticket.items.forEach(item => { gains[item.foodEmoji] = (gains[item.foodEmoji] ?? 0) + 1; });
    const existingCounts = dishCounts[judging.teamId] ?? {};
    let comboBonusEarned = 0;
    const comboParts: string[] = [];
    Object.entries(gains).forEach(([emoji, gain]) => {
      const before = existingCounts[emoji] ?? 0;
      const after = before + gain;
      const combosHit = Math.floor(after / DISH_SET_SIZE) - Math.floor(before / DISH_SET_SIZE);
      if (combosHit > 0) {
        comboBonusEarned += combosHit * DISH_SET_BONUS;
        comboParts.push(combosHit > 1 ? `${emoji}×${combosHit} combos` : `${emoji} combo`);
      }
    });

    setDishCounts(prev => {
      const teamCounts = { ...(prev[judging.teamId] ?? {}) };
      Object.entries(gains).forEach(([emoji, gain]) => {
        teamCounts[emoji] = (teamCounts[emoji] ?? 0) + gain;
      });
      return { ...prev, [judging.teamId]: teamCounts };
    });
    if (comboBonusEarned > 0) {
      onUpdateScore(judging.teamId, comboBonusEarned);
      setComboBonusByTeam(prev => ({ ...prev, [judging.teamId]: (prev[judging.teamId] ?? 0) + comboBonusEarned }));
      setGameScoreByTeam(prev => ({ ...prev, [judging.teamId]: (prev[judging.teamId] ?? 0) + comboBonusEarned }));
    }
    // No inline replacement — removing this ticket changes tickets.length, which re-triggers the
    // top-up effect to spawn a new customer if the current ramp capacity allows it.
    setTickets(prev => prev.filter(t => t.id !== ticket.id));
    pushBanner(
      <>
        <Icon name="check" size={14} /> Order served! +{score} pts{comboBonusEarned > 0 && <> · {comboParts.join(" · ")}! +{comboBonusEarned} pts</>}
      </>,
      "success",
    );
    setJudging(null);
  };

  // Wrong doesn't cost the ticket itself — it just goes back to the open pool (claimedBy cleared),
  // same team or a different one can reclaim and try again.
  const resolveWrong = () => {
    if (judging) {
      const ticketId = judging.ticketId;
      setTickets(prev => prev.map(t => (t.id === ticketId ? { ...t, claimedBy: undefined, submittedSentence: undefined, readyForJudging: undefined } : t)));
    }
    setJudging(null);
  };

  // Removes an unclaimed ticket outright — no penalty, no resolvedCount bump, no dish/combo
  // credit. Distinct from letting it expire (which costs every team UNHAPPY_PENALTY points and
  // advances the difficulty ramp) — this is the teacher/class choosing to pass on an order nobody
  // wants to attempt, not a failure. The top-up effect picks up the freed slot on its own once
  // tickets.length changes, same as any other removal.
  const skipTicket = (ticketId: number) => setTickets(prev => prev.filter(t => t.id !== ticketId));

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
      : `${window.location.origin}${window.location.pathname}?join=${code}&game=orderup`;

  const handlePickScreenMode = () => {
    setInputMode("screen");
    setIntroStep("setup");
    setSessionCode(null);
    setConnectedTeamIds(new Set());
  };

  // Refs the phone-mode broadcaster reads synchronously, so opening/closing the realtime channel
  // only happens when phone mode itself toggles on/off, not on every tickets/phase/timer change —
  // same pattern as every other phone-mode game.
  const phaseRef = useRef(phase);
  const sessionTimeLeftRef = useRef(sessionTimeLeft);
  const connectedTeamIdsRef = useRef<Set<string | number>>(new Set());
  const judgingRef = useRef(judging);
  const sendStateRef = useRef<(() => void) | null>(null);
  useEffect(() => { phaseRef.current = phase; }, [phase]);
  useEffect(() => { sessionTimeLeftRef.current = sessionTimeLeft; }, [sessionTimeLeft]);
  useEffect(() => { judgingRef.current = judging; }, [judging]);

  // Opens/closes the realtime channel only when phone mode itself is toggled on/off. Screen-
  // authoritative like Hot Seat — the ticket queue, timers, and claim/expiry logic all keep running
  // exactly as they do in screen mode; a phone's claim tap is just folded into the exact same
  // claimTicket() function the screen's own buttons call.
  useEffect(() => {
    if (inputMode !== "phone" || !sessionCode) return;
    const channel = openOrderUpChannel(sessionCode);
    channelRef.current = channel;

    const sendState = () => {
      const rawPhase = phaseRef.current;
      const mappedPhase: OrderUpPhase = rawPhase === "intro" ? "lobby" : rawPhase === "final" ? "final" : "playing";
      const broadcastTickets: OrderUpTicketInfo[] = ticketsRef.current.map(t => ({
        id: t.id, items: t.items, customerEmoji: t.customerEmoji,
        totalSeconds: t.totalSeconds, secondsLeft: t.secondsLeft, claimedBy: t.claimedBy,
        submittedSentence: t.submittedSentence,
      }));
      const scores: Record<string, number> = {};
      teams.forEach(t => { scores[String(t.id)] = t.score; });
      const payload: OrderUpStatePayload = {
        phase: mappedPhase,
        roster: teams.map(t => ({ id: t.id, name: t.name, color: t.color, mascot: t.mascot })),
        tickets: broadcastTickets,
        sessionTimeLeft: sessionTimeLeftRef.current,
        scores,
        connectedTeamIds: Array.from(connectedTeamIdsRef.current),
        judgingTicketId: judgingRef.current?.ticketId ?? null,
        ts: Date.now(),
      };
      channel.send({ type: "broadcast", event: "state", payload });
    };
    sendStateRef.current = sendState;

    channel.on("presence", { event: "sync" }, () => {
      const presenceState = channel.presenceState<{ teamId: string | number }>();
      const ids = new Set<string | number>();
      Object.values(presenceState).forEach(entries => entries.forEach(entry => ids.add(entry.teamId)));
      connectedTeamIdsRef.current = ids;
      setConnectedTeamIds(ids);
      sendState();
    });

    // The only place phone input actually touches game logic — validates each action against the
    // live ticket state, then calls the exact same function a screen-mode click would.
    channel.on("broadcast", { event: "action" }, ({ payload }) => {
      const action = payload as OrderUpActionPayload;
      if (phaseRef.current !== "playing") return;
      const ticket = ticketsRef.current.find(t => t.id === action.ticketId);
      if (action.action === "claimTicket") {
        if (!ticket || ticket.claimedBy !== undefined) return;
        claimTicket(action.ticketId, action.teamId);
      } else if (action.action === "submitSentence") {
        if (!ticket || ticket.claimedBy !== action.teamId) return;
        submitSentence(action.ticketId, action.teamId, action.sentence);
      }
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

  // Piggybacks on the existing per-second expiry tick (tickets changes every second while playing)
  // instead of a second parallel timer — same trick Hot Seat's timeLeft-keyed effect uses. Also
  // fires immediately on a claim/release/judge resolution, so a phone's own board never sits stale
  // for up to 4s waiting on the standing interval above.
  useEffect(() => {
    sendStateRef.current?.();
  }, [phase, tickets, sessionTimeLeft]);

  // Tells every connected phone the session is over the moment it actually ends.
  useEffect(() => {
    if (phase === "final" && channelRef.current) {
      channelRef.current.send({ type: "broadcast", event: "ended", payload: {} });
    }
  }, [phase]);

  const arenaStyle: React.CSSProperties = {
    margin: "-20px", padding: "20px 20px 26px", borderRadius: "20px", position: "relative", overflow: "hidden",
    background: "radial-gradient(circle at 50% 0%, #FFF1F2 0%, #FFE4E6 55%, #FECDD3 100%)",
  };

  // How to Play video: shared/HowToPlayModal.tsx — if this intro's rules change, the video (Desktop\classcade-videos) needs a re-make.
  if (phase === "intro") return (
    <div style={{ ...arenaStyle, textAlign: "center" }}>
      {STYLE_TAG}
      <div style={{ position: "relative", zIndex: 1 }}>
        <GameTitle icon="plate" name="Order Up Diner" colors={START_COLORS} />
        <GameSteps
          colors={START_COLORS}
          note={<>Longer orders are worth more points.</>}
          steps={[
            { title: "Choose", body: "Pick a customer. Each dish is one thing they want, like a word or a question." },
            { title: inputMode === "phone" ? "Type" : "Write", body: "Make one sentence with everything they want." },
            { title: "Serve", body: "Right: you get points. Too slow: the customer leaves and you lose points." },
          ]}
        />
        <HowToPlayBar gameId={GM.id} gameName={GM.name} gameIcon={GAME_ICONS[GM.id]} accentColor={GM.color} />
        <div style={{ display: "flex", gap: "10px", justifyContent: "center", flexWrap: "wrap", marginBottom: "22px" }}>
          {teams.map(t => (<div key={t.id} style={{ background: t.color.dark, border: "2px solid #1A1A2E", boxShadow: "3px 3px 0 #1A1A2E", borderRadius: "14px", padding: "10px 18px", fontWeight: "800", fontSize: "14px", color: "white", display: "flex", alignItems: "center", gap: "6px" }}><TeamIcon team={t} color="white" /> {t.name}</div>))}
        </div>
        {/* Always shown, even when a class-level session already exists (Class Check-In, or an
            earlier game's "Play on Phones") — a teacher choosing THIS game still needs the choice
            of Screen vs Phones for it specifically; picking Phones reuses the existing class-level
            code (see handlePickPhoneMode/ensurePhoneSession) rather than starting a new one. */}
        <>
          <ScreenOrPhones
            question="How will teams answer?" colors={START_COLORS}
            screen="Teams write their sentence down and you judge it."
            phone="Teams type it on their phones. You judge it here."
            value={inputMode} onScreen={handlePickScreenMode} onPhone={() => { if (introStep !== "qr") handlePickPhoneMode(); }}
          />

          {introStep === "qr" && sessionCode && (() => {
            const joinUrl = buildJoinUrl(sessionCode);
            return (
              <PhoneJoinPanel
                sessionCode={sessionCode} joinUrl={joinUrl} teams={teams} connectedTeamIds={connectedTeamIds}
                accent="#BE185D" panelBg="linear-gradient(160deg,#FFFFFF,#FFE4E6)" borderColor="#FBCFE8"
              >
                {/* Used to offer a "Show your teacher" (spoken) choice alongside typing here —
                    removed as a pointless extra decision: screen mode already covers in-person
                    answers, so there was never a real reason to pick spoken over typing once
                    you're already on phones. Caught live: a teacher picked it without realizing
                    what it meant, then couldn't figure out why her students couldn't type. */}
                <div style={{ fontSize: "11px", color: "#9D174D99", marginBottom: "4px" }}>
                  A team types their sentence on their phone once they claim an order — it shows up here for you to judge.
                </div>
              </PhoneJoinPanel>
            );
          })()}
        </>
        <GameChoice
          question="How long will you play?" colors={START_COLORS} helpId="start-length"
          value={sessionLength} onChange={setSessionLength}
          choices={[
            { id: "short", title: "8 minutes" },
            { id: "medium", title: "12 minutes" },
            { id: "long", title: "18 minutes" },
          ]}
        />
        <GameChoice
          question="How patient are the customers?" colors={START_COLORS} helpId="start-difficulty"
          value={ticketDifficulty} onChange={setTicketDifficulty}
          choices={[
            { id: "easy", title: "Easy", body: `Up to ${TICKET_SECONDS_BY_DIFFICULTY.easy[3] / 60} minutes an order` },
            { id: "medium", title: "Medium", body: `Up to ${TICKET_SECONDS_BY_DIFFICULTY.medium[3] / 60} minutes an order` },
            { id: "hard", title: "Hard", body: `Up to ${TICKET_SECONDS_BY_DIFFICULTY.hard[3] / 60} minutes an order` },
          ]}
        />
        <div style={{ marginBottom: "18px" }}>
          <button data-help="start-preview" onClick={() => setShowPreview(v => !v)} className="ou-btn" style={{ display: "inline-flex", alignItems: "center", gap: "6px", background: showPreview ? "#BE185D" : "rgba(255,255,255,0.6)", color: showPreview ? "white" : "#9D174D", border: "2px solid #FBCFE8", borderRadius: "10px", padding: "8px 20px", fontWeight: "800", fontSize: "13px", cursor: "pointer", transition: "all 0.15s" }}>
            {showPreview ? "Hide word & grammar list" : <><Icon name="eye" size={13} /> Preview words & grammar points</>}
          </button>
          {showPreview && (
            <div style={{ background: "rgba(255,255,255,0.75)", border: "2px solid #FBCFE8", borderRadius: "14px", padding: "16px", marginTop: "12px", textAlign: "left", maxWidth: "560px", margin: "12px auto 0" }}>
              {vocabWordPool.length > 0 && (
                <div style={{ marginBottom: grammarPool.length > 0 ? "14px" : 0 }}>
                  <div style={{ fontWeight: "800", fontSize: "12px", color: "#9D174D", marginBottom: "6px", textTransform: "uppercase", letterSpacing: "0.04em" }}>Possible vocabulary words</div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                    {[...vocabWordPool].sort().map((word, i) => (
                      <span key={`${word}-${i}`} style={{ background: "#FEF9C3", color: "#854D0E", border: "1px solid #FDE68A", borderRadius: "6px", padding: "4px 10px", fontSize: "12px", fontWeight: "700" }}>{word}</span>
                    ))}
                  </div>
                </div>
              )}
              {grammarPool.length > 0 && (
                <div>
                  <div style={{ fontWeight: "800", fontSize: "12px", color: "#9D174D", marginBottom: "6px", textTransform: "uppercase", letterSpacing: "0.04em" }}>Possible grammar points</div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                    {/* grammarPool itself isn't deduped against SIMPLE_FORMS (a topic's own content
                        can legitimately use "negative"/"question" as transform tags too) — dedupe
                        here so the preview never shows the same label twice. */}
                    {[...new Set(grammarPool)].map(tag => (
                      <span key={tag} style={{ background: "#FCE7F3", color: "#9D174D", border: "1px solid #FBCFE8", borderRadius: "6px", padding: "4px 10px", fontSize: "12px", fontWeight: "700" }}>{grammarLabel(tag)}</span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
        <button onClick={() => setPhase("playing")} className="ou-btn" style={{ display: "inline-flex", alignItems: "center", gap: "8px", background: "#F43F5E", color: "white", border: "3px solid #1A1A2E", borderRadius: "16px", padding: "16px 48px", fontSize: "19px", fontWeight: "900", cursor: "pointer", boxShadow: "6px 6px 0 #1A1A2E" }}><Icon name="bell" size={20} /> Open the Diner!</button>
      </div>
    </div>
  );

  if (phase === "final") {
    // Dense rank on points earned in THIS game (gameScoreByTeam), not team.score (the cross-game
    // running total) — two teams tied for first both get gold instead of an arbitrary
    // array-order winner/runner-up split.
    const ranking = denseRank(teams, t => gameScoreByTeam[t.id] ?? 0).sort((a, b) => b.value - a.value);
    const winners = ranking.filter(r => r.rank === 0);
    const isTie = winners.length > 1;
    const headline = isTie
      ? `${winners.map(w => w.item.name).join(" & ")} tied for the best dinner rush!`
      : `${winners[0]?.item.name} served the best dinner rush.`;
    return (
      <div style={{ ...arenaStyle, textAlign: "center" }}>
        {STYLE_TAG}
        <div style={{ position: "relative", zIndex: 1 }}>
          <div style={{ marginBottom: "6px" }}><Icon name="bell" size={44} color="#BE185D" /></div>
          <div style={{ fontWeight: "900", fontSize: "22px", color: "#BE185D", marginBottom: "4px" }}>Kitchen's closed!</div>
          <div style={{ fontSize: "13px", color: "#9D174D", marginBottom: "16px" }}>{headline}</div>
          <div style={{ display: "grid", gridTemplateColumns: teamsGridCols(teams.length), gap: "10px", margin: "0 auto 20px", maxWidth: "760px" }}>
            {ranking.map(({ item: t, rank, value }) => {
              const counts = dishCounts[t.id];
              const bonus = comboBonusByTeam[t.id] ?? 0;
              const served = totalDishes(counts);
              const dishEntries = Object.entries(counts ?? {});
              return (
                <div key={t.id} style={{ background: "#FFF1F2", border: "2px solid #1A1A2E", boxShadow: "3px 3px 0 #1A1A2E", borderRadius: "14px", padding: "12px" }}>
                  <div><RankBadge rank={rank} size={20} /></div>
                  <div style={{ fontWeight: "800", color: "#831843", fontSize: "14px", marginTop: "4px" }}><TeamIcon team={t} /> {t.name}</div>
                  <div style={{ color: "#BE185D", fontWeight: "900", fontSize: "16px", marginTop: "4px" }}>{value} pts</div>
                  <div style={{ fontSize: "11px", color: "#9D174D", marginTop: "4px" }}>{served} order{served === 1 ? "" : "s"} served</div>
                  {dishEntries.length > 0 && (
                    <div style={{ display: "flex", gap: "3px", justifyContent: "center", flexWrap: "wrap", marginTop: "6px" }}>
                      {dishEntries.map(([emoji, count]) => (
                        <span key={emoji} style={{ background: "#FEF9C3", borderRadius: "8px", padding: "2px 6px", fontSize: "11px", fontWeight: "800", color: "#854D0E" }}>{emoji}×{count}</span>
                      ))}
                    </div>
                  )}
                  {bonus > 0 && (
                    <div style={{ fontSize: "11px", fontWeight: "800", color: "#15803D", marginTop: "6px", display: "flex", alignItems: "center", justifyContent: "center", gap: "4px" }}>+{bonus} from combos <Icon name="party" size={11} /></div>
                  )}
                </div>
              );
            })}
          </div>
          <button onClick={onEnd} className="ou-btn" style={{ display: "inline-flex", alignItems: "center", gap: "8px", background: "#F43F5E", color: "white", border: "3px solid #1A1A2E", borderRadius: "12px", padding: "12px 28px", fontSize: "16px", fontWeight: "800", cursor: "pointer", boxShadow: "4px 4px 0 #1A1A2E" }}><Icon name="checkeredFlag" size={16} /> End Game</button>
        </div>
      </div>
    );
  }

  return (
    <div style={arenaStyle}>
      {STYLE_TAG}
      {floorStrip}
      {/* Suppressed for a Class Check-In sitting — the class-level badge (LessonGamesGenerator.tsx's
          renderClassCheckInBadge) is the only floating reconnect button shown then, and it's the
          only one pointing at the right (class, not per-game) join URL. */}
      {inputMode === "phone" && sessionCode && !presetPhoneSession && (
        <PhoneReconnectBadge
          sessionCode={sessionCode} joinUrl={buildJoinUrl(sessionCode)}
          teams={teams} connectedTeamIds={connectedTeamIds}
          accent="#BE185D" panelBg="linear-gradient(160deg,#FFFFFF,#FFE4E6)" borderColor="#FBCFE8"
        />
      )}
      {paused && (
        <div onClick={onTogglePause} style={{
          position: "absolute", inset: 0, zIndex: 30, cursor: "pointer", borderRadius: "20px",
          background: "rgba(69,10,10,0.72)", display: "flex", alignItems: "center", justifyContent: "center",
        }}>
          <div style={{ textAlign: "center", color: "white" }}>
            <div style={{ marginBottom: "8px" }}><Icon name="pause" size={44} color="#FDA4AF" /></div>
            <div style={{ fontWeight: "900", fontSize: "22px", color: "#FDA4AF" }}>Paused</div>
            <div style={{ fontSize: "14px", color: "#FECDD3", marginTop: "6px", fontWeight: "700" }}>Tap to resume</div>
          </div>
        </div>
      )}
      {banner && (
        <div key={banner.key} style={{
          position: "absolute", top: "14px", left: "50%", zIndex: 20, whiteSpace: "nowrap",
          background: banner.kind === "success" ? "#22C55E" : "#F43F5E",
          border: "3px solid #1A1A2E",
          borderRadius: "14px", padding: "10px 22px", boxShadow: "4px 4px 0 #1A1A2E",
          animation: "ouBannerIn 2.4s ease-in-out forwards",
        }}>
          <span style={{ color: "white", fontWeight: "900", fontSize: "15px", textShadow: "0 1px 3px rgba(0,0,0,0.3)", display: "inline-flex", alignItems: "center", gap: "6px" }}>{banner.text}</span>
        </div>
      )}
      <div style={{ position: "relative", zIndex: 1 }}>
        {!(selfPlay && tickets.some(t => t.claimedBy !== undefined)) && <DinerFacade />}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "8px", margin: "0 auto 10px" }}>
          <div style={{
            display: "inline-flex", alignItems: "center", gap: "6px", padding: "5px 14px",
            background: sessionTimeLeft <= 30 ? "#FEE2E2" : "white", border: `2px solid ${sessionTimeLeft <= 30 ? "#EF4444" : "#FBCFE8"}`,
            borderRadius: "999px", fontWeight: "900", fontSize: "13px", color: sessionTimeLeft <= 30 ? "#B91C1C" : "#BE185D",
            animation: sessionTimeLeft <= 30 ? "ouUrgentPulse 0.8s ease-in-out infinite" : "none",
          }}>
            <Icon name="clock" size={13} /> {formatClock(sessionTimeLeft)} left in the rush
          </div>
          {/* Right next to the countdown a teacher is already watching, not just up in the generic
              top bar, so it's actually noticed and used, not just present. */}
          {onTogglePause && (
            <button onClick={onTogglePause} className="ou-btn" title="Freeze the clock so you can explain something to the class" style={{
              background: paused ? "#F59E0B" : "#D97706", color: "white",
              border: paused ? "2px solid #FDE68A" : "2px solid rgba(255,255,255,0.6)",
              borderRadius: "999px", padding: "5px 12px", fontSize: "13px", fontWeight: "800", cursor: "pointer",
              display: "inline-flex", alignItems: "center", gap: "5px",
              boxShadow: paused ? "0 0 0 3px rgba(245,158,11,0.35)" : "0 2px 6px rgba(217,119,6,0.45)",
            }}>
              {paused ? <><Icon name="play" size={13} /> Resume</> : <><Icon name="pause" size={13} /> Pause</>}
            </button>
          )}
        </div>
        <div style={{ textAlign: "center", color: "#BE185D", fontWeight: "900", fontSize: "19px", marginBottom: "12px", display: "flex", alignItems: "center", justifyContent: "center", gap: "6px" }}>
          <Icon name="plate" size={19} /> {selfPlay ? (tickets.some(t => t.claimedBy !== undefined) ? "Cook the order!" : "Tap a customer to take their order") : <>{inputMode === "phone" ? "Type" : "Write"} one sentence with everything the customer wants</>}
        </div>
        {Object.keys(dishCounts).length > 0 && (
          <div style={{ display: "flex", gap: "8px", justifyContent: "center", flexWrap: "wrap", marginBottom: "14px" }}>
            {teams.filter(t => totalDishes(dishCounts[t.id]) > 0).map(t => (
              <div key={t.id} style={{ display: "flex", alignItems: "center", gap: "5px", background: "white", border: `1.5px solid ${t.color.bg}`, borderRadius: "999px", padding: "3px 10px" }}>
                <span style={{ fontWeight: "800", fontSize: "11px", color: t.color.dark }}><TeamIcon team={t} /> {t.name}:</span>
                {Object.entries(dishCounts[t.id] ?? {}).map(([emoji, count]) => (
                  <span key={emoji} style={{ fontSize: "11px", fontWeight: "700", color: "#854D0E" }}>{emoji}×{count}</span>
                ))}
              </div>
            ))}
          </div>
        )}
        {selfPlay && (() => {
          const cooking = tickets.find(t => t.claimedBy !== undefined);
          const me = teams[0].id;
          return (
            <>
              <div style={{ display: "flex", gap: 8, justifyContent: "center", marginBottom: 12 }}>
                {tickets.map(t => <SelfTicketCard key={t.id} ticket={t} cooking={t === cooking} disabled={!!cooking} onTake={() => claimTicket(t.id, me)} />)}
              </div>
              {cooking?.question && (
                <>
                  <SelfAnswer key={cooking.id} question={cooking.question} quick label="Cook the sentence"
                    onAnswered={ok => { selfPlay.onAnswer(cooking.question!, ok); if (!ok) setJudging({ ticketId: cooking.id, teamId: me }); }}
                    onDone={ok => { if (ok) serveOrder({ ticketId: cooking.id, teamId: me }); else resolveWrong(); }} />
                  {!judging && (
                    <div style={{ textAlign: "center", marginTop: 10 }}>
                      <button type="button" onClick={() => releaseClaim(cooking.id)} className="ou-btn" style={{ background: "white", color: "#831843", border: "2px solid #831843", borderRadius: 10, padding: "8px 16px", fontSize: 15, fontWeight: 800, fontFamily: "inherit", cursor: "pointer" }}>Choose another customer</button>
                    </div>
                  )}
                </>
              )}
            </>
          );
        })()}
        <div style={{ display: selfPlay ? "none" : "flex", gap: "12px", justifyContent: "center", flexWrap: "wrap" }}>
          {!selfPlay && tickets.map(t => (
            <TicketCard
              key={t.id} ticket={t} teams={teams} judging={judging} isPhoneMode={inputMode === "phone"}
              onClaim={claimTicket} onMarkReady={markReadyForJudging} onOpenJudging={openJudging} onRelease={releaseClaim}
              onCorrect={resolveCorrect} onWrong={resolveWrong} onSkip={skipTicket}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
