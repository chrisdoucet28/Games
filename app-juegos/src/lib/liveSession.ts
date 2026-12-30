import { supabase } from "./supabaseClient";
import type { RealtimeChannel } from "@supabase/supabase-js";
import type { TeamColor } from "../types";
import type { PhoneNeeds } from "./phoneCheck";
import type { ParsedMCQ, MissedMCQ, Difficulty } from "../hooks/useMoleGame";

// Short, hand-typeable fallback code — excludes visually ambiguous characters (0/O, 1/I/l) since
// a teacher might read it aloud, or a student might type it in manually if scanning fails.
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 5;

export function generateSessionCode(): string {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

export type AuctionRosterEntry = { id: string | number; name: string; color: TeamColor; mascot?: string | null };

// Mirrors AuctionGame.tsx's own local Phase type — kept as an independent literal union here
// rather than importing it, matching this file's existing "self-contained payload types" pattern.
export type AuctionPhase = "intro" | "betting" | "result" | "final";

// Broadcast from the teacher's screen -> every phone. Sent on every relevant change AND on a
// standing interval regardless — the interval resend is what lets a phone that subscribes mid-
// game (a late scanner, or a reconnect after dropping wifi) get a fresh copy within one interval,
// instead of needing a separate "hello, catch me up" handshake. `ts` doubles as a liveness check
// on the phone side — no state broadcast for ~12-15s means the teacher's tab is gone. `phase`
// lets a phone tell "hasn't started yet" from "round in progress" from "auction is over" without
// needing separate one-shot events for each (though "ended" below still exists as an immediate
// push, so a phone doesn't have to wait out a full interval to find out the game's done).
//
// `correct`/`results` are only populated once phase is "result" (or "final") — same "not a new
// leak" reasoning as everything else broadcast on this channel: the shared screen already reveals
// the answer and every team's outcome at that same moment, this just lets a phone show its own
// team's outcome too. A team that sat out (broke) has no entry in `results` — nothing to reveal.
export type AuctionResultInfo = { won: boolean; delta: number; vote: "true" | "false" | null; amount: number };

export type AuctionStatePayload = {
  phase: AuctionPhase;
  qi: number;
  sentence: string;
  roster: AuctionRosterEntry[];
  banks: Record<string, number>;
  connectedTeamIds: (string | number)[];
  ts: number;
  correct?: boolean;
  results?: Record<string, AuctionResultInfo>;
  // Correction Mode only: teams who correctly bet the sentence was wrong, and now owe a typed
  // correction before their win is final — see AuctionGame.tsx's resolveRound()/judgeCorrection().
  // A team in this list gets no `results` entry yet (that would leak the win before it's actually
  // confirmed), so PhoneAuctionView shows its own "write it" screen instead of the result overlay.
  pendingCorrectionTeamIds?: (string | number)[];
};

// Broadcast from a phone -> the teacher's screen. Sent on every local change and re-sent once on
// every (re)connect, so a bet made right before a drop isn't lost.
export type AuctionBetPayload = {
  teamId: string | number;
  vote: "true" | "false";
  amount: number;
};

// Broadcast from a phone -> the teacher's screen, Correction Mode only: the team's one typed
// attempt at the corrected sentence, sent once on submit (phone-side locks the field after, same
// "commit and wait" pattern as a placed bet — no resend-on-edit to support).
export type AuctionCorrectionPayload = {
  teamId: string | number;
  text: string;
};

function auctionChannelName(code: string): string {
  // Game-id prefixed, not a bare code — lets a second game adopt this same pattern later without
  // any risk of its channels colliding with Auction's.
  return `auction-${code}`;
}

// Presence key must be random per *connection*, not the teamId — two different devices both
// tracking the same teamId need to show up as two separate presence entries, not collapse into
// one, or "this team is already claimed" detection on the join screen breaks.
export function openAuctionChannel(code: string): RealtimeChannel {
  return supabase.channel(auctionChannelName(code), {
    config: { presence: { key: crypto.randomUUID() } },
  });
}

// Shared by every game's phone-mode channel teardown — never had any Auction-specific logic, so
// this is just the generic close, used by both Auction and Spy Among Us (and any future game).
export function closeChannel(channel: RealtimeChannel | null): void {
  if (channel) supabase.removeChannel(channel);
}

// --- Spy Among Us ---
//
// Mostly receive-only like it always was — each round's `roles` map covers every team's private
// role+prompt, broadcast to everyone on the channel, same "channel code is the trust boundary"
// model Auction already uses; a phone only ever *displays* its own team's entry. The one
// exception is voting (see SpyVoteActionPayload below): a connected phone can now cast its own
// team's vote directly, instead of the teacher tapping it in on the shared screen on its behalf.
export type SpyRosterEntry = { id: string | number; name: string; color: TeamColor; mascot?: string | null };

// Mirrors SpyAmongUsGame.tsx's own Phase type minus "intro" (collapses to "lobby" — see
// mapPhase in SpyAmongUsGame.tsx). Phones never show "peek":
// every team reads its role on its own phone.
export type SpyPhase =
  | "lobby" | "peek" | "discuss" | "order-roll" | "speak"
  | "vote" | "spy-guess" | "reveal" | "final";

// `topic` is the short crewmateTopic/spyTopic label (e.g. "Present Perfect (Travel)") — shown
// alongside `prompt` on the player's own card during play, not just at reveal, so a team can
// actually check their assigned topic against what the reveal later states instead of only
// finding out after the fact (caught live: a student disputed the reveal's stated topic because
// the card they'd been looking at the whole round never showed it in the first place).
export type SpyRoleInfo = { role: "spy" | "crew"; topic: string; prompt: string };

// Broadcast phone -> teacher's screen, only ever acted on during the "vote" phase. The teacher's
// screen already shows every team's current pick live as votes come in (walking around tapping
// each one in, in front of the whole class) — this is a connected team casting that same vote
// itself, from its own phone, instead. A dropped phone is still voted for the old way, by tapping
// the existing on-screen buttons; that path never goes away.
export type SpyVoteActionPayload = { teamId: string | number; suspectId: string | number };

// Only populated once phase is "reveal" — mirrors the exact reveal card the shared screen shows
// at that moment (spy identity, both prompts, the explanation, and the spy's own topic guess if
// the vote caught them) so a phone isn't just told "look at the big screen" for the one part of
// the round that actually matters most to see.
export type SpyRevealInfo = {
  spyTeamId: string | number;
  crewmateTopic: string;
  crewmatePrompt: string;
  spyTopic: string;
  spyPrompt: string;
  explanation: string;
  spyGuess: string | null;
};

export type SpyStatePayload = {
  phase: SpyPhase;
  ri: number;
  roster: SpyRosterEntry[];
  roles: Record<string, SpyRoleInfo>;
  speakOrder: (string | number)[];
  speakIdx: number;
  connectedTeamIds: (string | number)[];
  // Voter teamId -> accused suspect teamId, exactly as cast so far — same visibility every other
  // field here already has (the shared screen already shows this live, in public, as the vote
  // happens). Lets a phone show its own team's current pick and a live "X of Y voted" tally,
  // computed client-side from this same map.
  votes: Record<string, string | number>;
  reveal: SpyRevealInfo | null;
  // Only during "spy-guess": the topics the caught spy chooses from and its choice so far, as on the big screen.
  guessing?: { spyTeamId: string | number; options: string[]; guess: string | null } | null;
  ts: number;
};

function spyChannelName(code: string): string {
  return `spy-${code}`;
}

export function openSpyChannel(code: string): RealtimeChannel {
  return supabase.channel(spyChannelName(code), {
    config: { presence: { key: crypto.randomUUID() } },
  });
}

// --- Word Whack ---
//
// Bidirectional, unlike Spy Among Us — but not per-tap. The active team's phone runs the whole
// mole-spawn/duck/hit loop locally (via hooks/useMoleGame, the same hook the teacher's screen
// uses in screen mode) so there's zero network latency on the actual tapping, which matters on a
// game where a mole is only up for 2-5 seconds. The phone only ever sends one message per turn —
// a final report once its local 90s timer runs out — not a stream of per-hit events.
export type WhackRosterEntry = { id: string | number; name: string; color: TeamColor; mascot?: string | null };

// "turn" covers both "waiting" and "it's your turn" — a single broadcast reaches every phone at
// once, so which one applies is derived client-side per phone by comparing activeTeamId to that
// phone's own teamId, not baked into this shared field.
export type WhackPhase = "lobby" | "turn" | "review" | "final";

// Broadcast teacher's screen -> every phone. `pool`/`difficulty` are sent as-is (not secret —
// every phone gets the same question set a screen-mode player would see, same trust model as
// every other phone-mode game on this channel type). `activeTeamId`/`startRoundIdx` tell the
// active team's phone it's their turn and exactly which pool cursor to continue from, so the
// "no question repeats this playthrough" guarantee holds globally across screen- and phone-driven
// turns alike, not just within one team's turn.
export type WhackStatePayload = {
  phase: WhackPhase;
  pool: ParsedMCQ[];
  difficulty: Difficulty;
  turnSeconds: number;
  roster: WhackRosterEntry[];
  activeTeamId: string | number | null;
  // Which ONE of the active team's connected phones actually plays this turn — if several
  // teammates are connected, every one of them would otherwise independently believe it's their
  // turn and run their own full mole round, and the screen would add every report it got together
  // (no "already reported" guard), stacking a team's score instead of counting it once. The
  // screen picks this once per turn and rotates it the next time that team is up, so a multi-phone
  // team's turns actually take turns too, not just its people. Null whenever nobody's playing yet.
  activeDeviceId: string | null;
  startRoundIdx: number;
  // Names one specific turn (round + team) — the phone keys its turn clock on this, so a fresh
  // turn always gets a fresh clock and the same turn never does. Optional only so an older
  // screen build's broadcasts still parse.
  turnId?: string;
  scores: Record<string, number>;
  connectedTeamIds: (string | number)[];
  // Only populated once phase is "review"/"final" — every question that came up this game, for
  // the shared post-game review list (screen and phones show the identical list).
  playedRounds: ParsedMCQ[];
  ts: number;
};

// Broadcast phone -> teacher's screen, sent exactly once per phone-driven turn, when that phone's
// own local turn timer actually expires.
export type WhackTurnReportPayload = {
  teamId: string | number;
  // The phone that sent this — the screen only accepts a report from whichever device it actually
  // handed the turn to, so a stray report from a teammate's phone that also ran a round (an older
  // build, or a phone that reconnected mid-turn) can't double-count a team's score.
  deviceId: string;
  finalScore: number;
  bestCombo: number;
  endRoundIdx: number;
  playedRounds: ParsedMCQ[];
  // Optional, so a phone still on an older build can report too.
  missed?: MissedMCQ[];
};

// Broadcast phone -> teacher's screen while a phone-driven turn is running: once the moment the
// student turns the phone sideways (which is what starts their turn clock), then every few seconds
// until the turn ends. Carries how long ago the turn started by the PHONE's own clock, not a
// timestamp, so the screen can line its big countdown up with the phone's without the two
// devices' clocks having to agree. The repeats let the screen catch up if one message is lost.
export type WhackTurnClockPayload = {
  teamId: string | number;
  deviceId: string;
  turnId: string;
  elapsedMs: number;
};

function whackChannelName(code: string): string {
  return `whack-${code}`;
}

export function openWhackChannel(code: string): RealtimeChannel {
  return supabase.channel(whackChannelName(code), {
    config: { presence: { key: crypto.randomUUID() } },
  });
}

// --- Hot Seat ---
//
// Screen-authoritative, unlike Word Whack — no strict per-word timing pressure here (marking a
// word "Correct" a few hundred ms late is imperceptible), so the screen keeps running the exact
// same word-deck/timer/scoring logic it always has; a phone-driven turn is just that same state
// broadcast out, and phone taps folded back in as if they were local button clicks. See
// HotSeatGame.tsx for exactly where.
//
// Individual people, not one phone per team (same idea as Word Relay) — every connected phone is
// identified by its own deviceId (see getDeviceId), and at the start of each team's turn the
// screen randomly picks ONE of that team's connected devices to be the guesser (teacher feedback:
// a fixed/rotating order wasn't wanted, a fresh random pick each turn was). Two different, broader-
// than-you'd-guess pools follow from that one pick:
//   - wordVisibleDeviceIds: EVERY connected phone except the guesser's, regardless of team — other
//     teams get to watch along and see the word too while they wait their own turn, rather than a
//     blank "Team X is up" placeholder (teacher feedback: waiting teams want something to do).
//   - describerDeviceIds: the narrower subset that also gets the Correct/Skip/End Turn controls —
//     the rest of the guesser's own team in "groups" mode (falling back to every other connected
//     phone if the guesser's team has nobody else online, same as Word Relay's own one-phone-team
//     fallback), or literally everyone in "solo" mode, since "solo" means each team is really just
//     one person with no teammates of their own. Kept separate from word visibility on purpose: a
//     rival team can watch and feel included, but shouldn't be the one deciding whether a DIFFERENT
//     team's guess counts.
// With nobody at all connected to describe (describerDeviceIds empty), the word and controls fall
// back to the shared screen instead, same as Word Relay's own fallback.
export type HotSeatRosterEntry = { id: string | number; name: string; color: TeamColor; mascot?: string | null };

// Which specific card a phone shows during "turn" is derived client-side from its OWN deviceId
// against guesserDeviceId/describerDeviceIds/wordVisibleDeviceIds (see PhoneHotSeatView.tsx) — a
// single broadcast phase can't itself be "describing" for one phone and "guessing" for another at
// the same time.
export type HotSeatPhase = "lobby" | "turn" | "final";

export type HotSeatStatePayload = {
  phase: HotSeatPhase;
  // "groups": several real teams, each with its own members. "solo": every "team" is one person,
  // so the describing pool spans the whole connected class rather than staying inside one team.
  teamStructure: "groups" | "solo";
  roster: HotSeatRosterEntry[];
  activeTeamId: string | number | null;
  // This turn's guesser — null outside "play" (between turns, nobody's up yet) or when the active
  // team has no connected phone to pick from (screen-only fallback applies instead).
  guesserDeviceId: string | null;
  // Every connected phone (any team) that can see this turn's word — always excludes
  // guesserDeviceId, nothing else. Purely a display list; see describerDeviceIds for who can also
  // act on it.
  wordVisibleDeviceIds: string[];
  // The subset of wordVisibleDeviceIds that also holds the Correct/Skip/End Turn controls. Empty
  // (not just absent) is the signal nobody can act on a phone this turn; the screen uses the same
  // emptiness to decide whether IT needs to show the word and controls instead.
  describerDeviceIds: string[];
  currentWord: string;
  // Bumped every time currentWord is redrawn (correct/skip/new turn) -- lets an incoming action
  // broadcast be checked against "is this still the word the phone actually tapped for," instead
  // of the old wall-clock debounce, which didn't know whether two taps from two different phones
  // were for the same word or two different ones. See HotSeatGame.tsx's action handler.
  wordSeq: number;
  timeLeft: number;
  turnSeconds: number;
  turnCorrect: number;
  scores: Record<string, number>;
  connectedTeamIds: (string | number)[];
  ts: number;
};

// Broadcast phone -> screen. deviceId is validated against describerDeviceIds — the only phones
// ever allowed to act (see HotSeatGame.tsx); teamId travels alongside for scoring attribution.
// wordSeq echoes back whichever HotSeatStatePayload.wordSeq this phone last saw -- a "correct"/
// "skip" tap is only honoured if it still matches the screen's current word.
export type HotSeatActionPayload = { teamId: string | number; deviceId: string; action: "correct" | "skip" | "endTurn"; wordSeq: number };

function hotSeatChannelName(code: string): string {
  return `hotseat-${code}`;
}

export function openHotSeatChannel(code: string): RealtimeChannel {
  return supabase.channel(hotSeatChannelName(code), {
    config: { presence: { key: crypto.randomUUID() } },
  });
}

// --- Word Relay ---
//
// Twenty-questions style: each team has its own hidden word, and one person at a time (the
// "asker") has to ask yes/no questions to find it out while everyone else who knows the word
// answers. This is the only game whose phones are individual PEOPLE rather than one phone per
// team — several phones can join the same team, each identified by a per-device id (see
// getDeviceId), and the screen rotates the asker through them. The word is shown to every
// connected phone except the asker's (wordVisibleDeviceIds — other teams get to watch along while
// they wait their own turn, teacher feedback), but only the narrower answererDeviceIds also holds
// the controls (Right guess/Wrong or no guess/Change word) — a rival team can watch without being the
// one who decides whether THIS team's guess counts. Never shown on the main screen while any
// phone (asker's team or not) is connected to see it. See RelayGame.tsx for exactly where.
export type RelayRosterEntry = { id: string | number; name: string; color: TeamColor; mascot?: string | null };

export type RelayPhase = "lobby" | "ready" | "asking" | "reveal" | "final";

// Help for one team's current word (lib/relay.ts): up to three question ideas, the one they chose and its right answer
// (only shown to whoever answers), and the possible words that are crossed out.
export type RelayHelpState = { ideas: string[]; picked: string | null; answer: string | null; crossed: string[] };

export type RelayStatePayload = {
  phase: RelayPhase;
  roster: RelayRosterEntry[];
  // The team whose turn it is — during "reveal", the team that just guessed.
  activeTeamId: string | number | null;
  // The active team's current asker phone, or null when that team plays physically (no phones).
  askerDeviceId: string | null;
  // Connected device ids per team, current asker first, so a phone can say "you're #2 in line".
  askerQueueByTeam: Record<string, string[]>;
  // Every connected phone (any team) that can see this turn's word — just "not the asker," full
  // stop. Purely a display list; see answererDeviceIds for who can also act on it.
  wordVisibleDeviceIds: string[];
  // The subset of wordVisibleDeviceIds that also holds the controls this turn.
  answererDeviceIds: string[];
  // The possible words: the ones of the live word's topic (`topic`, only sent when there is more than one). Safe to show literally anyone,
  // including the asker, since it never narrows down which one is actually live. The screen
  // already shows this (see RelayGame.tsx's "Possible words this round") to fill the empty space
  // while phones handle a turn, but the asker themselves can't see the screen (facing away
  // in-person, or playing phone-only) — this lets their own phone show the same pool, which is
  // the whole reason it's there in the first place: helping whoever's building a question.
  wordPool: string[];
  topic?: string;
  // Only sent while a word is live (asking/reveal); the phone UI shows it to wordVisibleDeviceIds.
  currentWord: string;
  // True when no answerer phone is connected, so the main screen must show the word itself.
  screenShowsWord: boolean;
  phoneCountByTeam: Record<string, number>;
  questionsLeftByTeam: Record<string, number>;
  // A team's TOTAL question budget (a fixed number per person x the team's size).
  questionsPerTeam: number;
  // Words correctly guessed per team this game.
  wordsByTeam: Record<string, number>;
  // Points per team — a word is worth more the fewer questions it took (300 down to 10). Optional so a phone still
  // holding an older build keeps working (it falls back to showing words).
  pointsByTeam?: Record<string, number>;
  // Only set during "reveal": whether it's a guess or a person running out of questions, the points
  // that guess earned, and whether it was the team's last person (the team is then done).
  revealKind?: "guessed" | "outOfQuestions";
  revealPoints?: number;
  revealTeamFinished?: boolean;
  // Only set during "reveal": whether this reveal is a team completing a full lap through its
  // roster (looping back to person 1 with a fresh word for the next round) rather than an ordinary
  // "next person" swap — phones use this so they never say "someone new" when it's actually the
  // same person starting their next round (always true with one person per team).
  revealStartsNewRound?: boolean;
  // Whether this is a solo (1 real team, playing against a CPU) sitting — phones use this to soften
  // in-person-classroom phrasing ("walk to the front", "someone who knows the word") that doesn't
  // fit a single remote/solo student with no teammates or classmates physically present.
  isSolo: boolean;
  allTeamsFinished?: boolean;
  connectedTeamIds: (string | number)[];
  // "turns" (the original: one team asks one question, then the next team) or "together" (phone
  // mode only: every team plays its own word at the same time, in its own huddle, never waiting for
  // another team). Optional so a screen still on an older build is read as "turns". In "together",
  // the single-team fields above (activeTeamId, askerDeviceId, currentWord, reveal*) are unused —
  // each phone reads its own team's entry in byTeam instead.
  playStyle?: "turns" | "together";
  byTeam?: Record<string, RelayTeamState>;
  // "turns" mode only — bumped synchronously (not via React state) every time resolveTurn/
  // continueFromReveal/changeWord actually transitions the single shared turn, so a phone's tap
  // can be stamped with the turn it was responding to. See RelayActionPayload.seq.
  turnSeq?: number;
  // "turns" only: the asking team's help. In "together" every team has its own in byTeam.
  help?: RelayHelpState;
  ts: number;
};

// One team's own slice of a "together" game. `word` is that team's live word while asking, or the
// word it just finished with during its reveal — the asker's phone never shows it (same trust model
// as currentWord in "turns").
export type RelayTeamState = {
  phase: "asking" | "reveal" | "done";
  askerDeviceId: string | null;
  word: string;
  // 1-based question the asker is on, and that person's own budget — for "Question 2 of 5" and the
  // live "Right guess! +230" value.
  questionNumber: number;
  questionBudget: number;
  pointsIfGuessedNow: number;
  revealKind?: "guessed" | "outOfQuestions";
  revealPoints?: number;
  revealTeamFinished?: boolean;
  revealStartsNewRound?: boolean;
  help?: RelayHelpState;
  // This team's own possible words and topic, when there is more than one topic (each team's word has its own).
  wordPool?: string[];
  topic?: string;
  // Bumped synchronously inside resolveTogether/continueTogether/changeWordFor (never via React
  // state) the instant this team's turn actually transitions — never through a setState+render
  // round-trip, which is what let a second near-simultaneous tap for the same already-resolved
  // turn slip past the old teamPhaseOf()-based guard (see RelayActionPayload.seq, and CLAUDE.md's
  // "Known pending bug — Word Relay..." note on the race this fixes).
  seq: number;
};

// Broadcast phone -> screen. Validated screen-side: right phase, and the sender's deviceId must be
// one of the current answerers (in "together": a non-asker phone on the sender's own team).
export type RelayActionPayload = {
  teamId: string | number;
  deviceId: string;
  // "idea" and "cross" come from the asker's own phone. They never end a turn.
  action: "guessed" | "missed" | "next" | "changeWord" | "idea" | "cross";
  text?: string; // the chosen question ("" = none), or the word to cross out
  // What this phone's state said the turn's sequence number was when it was tapped (RelayTeamState.seq
  // in "together" mode, RelayStatePayload.turnSeq in "turns" mode). The screen drops a tap whose seq
  // no longer matches its own ref — and because that ref is bumped synchronously inside the very
  // function that performs the transition (not via setState+render), it has always already moved on
  // by the time a second, near-simultaneous tap for the same turn is processed, regardless of
  // whether React has re-rendered yet. Optional so a phone still on an older build (sends no seq) is
  // let through as before, same fail-open convention as every other stamp field in this file.
  seq?: number;
};

const DEVICE_ID_KEY = "classcade-device-id";

// A stable id for THIS phone/tab, sent along with the team claim so a game that cares about
// individual people (Word Relay) can tell two phones on the same team apart. sessionStorage, not
// localStorage: it survives a refresh of the same tab (so a phone doesn't turn into a "new person"
// mid-game) but a second tab is a second device, which is exactly what a phone-per-student setup
// looks like.
let memoryDeviceId: string | null = null;
export function getDeviceId(): string {
  if (memoryDeviceId) return memoryDeviceId;
  try {
    const existing = sessionStorage.getItem(DEVICE_ID_KEY);
    if (existing) { memoryDeviceId = existing; return existing; }
    const created = crypto.randomUUID();
    sessionStorage.setItem(DEVICE_ID_KEY, created);
    memoryDeviceId = created;
    return created;
  } catch {
    memoryDeviceId = crypto.randomUUID();
    return memoryDeviceId;
  }
}

function relayChannelName(code: string): string {
  return `relay-${code}`;
}

export function openRelayChannel(code: string): RealtimeChannel {
  return supabase.channel(relayChannelName(code), {
    config: { presence: { key: crypto.randomUUID() } },
  });
}

// --- Order Up ---
//
// Screen-authoritative, like Hot Seat — the shared floor's ticket queue, timers, and claim/expiry
// logic all keep running exactly as they do in screen mode; a phone-driven claim is just an
// "action" broadcast folded straight into the same claimTicket() screen-mode buttons already call.
// Unlike every other phone-mode game, several teams can be independently "active" at once here
// (each holding their own claimed ticket(s)) rather than one team having the floor at a time — the
// state broadcast just carries the whole live ticket board so every phone can render its own
// "claimed by me" vs. "still open" view off the same shared data.
export type OrderUpRosterEntry = { id: string | number; name: string; color: TeamColor; mascot?: string | null };

export type OrderUpPhase = "lobby" | "playing" | "final";

// Duplicated from OrderUpGame.tsx's own TicketItem rather than imported — matches this file's
// existing self-contained-payload-types convention (see AuctionPhase/SpyPhase above).
export type OrderUpTicketItem =
  | { kind: "grammar"; transform: string; label: string; foodEmoji: string }
  | { kind: "vocab"; word: string; foodEmoji: string };

export type OrderUpTicketInfo = {
  id: number;
  items: OrderUpTicketItem[];
  customerEmoji: string;
  totalSeconds: number;
  secondsLeft: number;
  claimedBy?: string | number;
  // Set once a phone submits its sentence for this ticket — undefined until then. Phone mode is
  // typing-only (there used to be a "spoken" alternative — a phone claimed a ticket but the team
  // showed/told the teacher in person, same as screen mode — removed as a pointless extra choice
  // that just confused teachers: screen mode already covers in-person answers, so there was never
  // a reason to pick it over typing once you're already using phones).
  submittedSentence?: string;
};

export type OrderUpStatePayload = {
  phase: OrderUpPhase;
  roster: OrderUpRosterEntry[];
  tickets: OrderUpTicketInfo[];
  sessionTimeLeft: number;
  scores: Record<string, number>;
  connectedTeamIds: (string | number)[];
  // Mirrors the screen's own judging?.ticketId ?? null — lets a phone tell "still mine to edit"
  // from "the teacher is looking at this right now," so a typed answer can't change out from under
  // an in-progress judgment.
  judgingTicketId: number | null;
  ts: number;
};

// Named claimTicket, not bare "claim" — PhoneJoinScreen.tsx already has its own unrelated
// team-identity "claim" (handleClaim/claimedTeamId) for joining the session in the first place;
// keeping the field name distinct avoids confusing the two concepts when skimming this file later.
export type OrderUpActionPayload =
  | { teamId: string | number; action: "claimTicket"; ticketId: number }
  | { teamId: string | number; action: "submitSentence"; ticketId: number; sentence: string };

function orderUpChannelName(code: string): string {
  return `orderup-${code}`;
}

export function openOrderUpChannel(code: string): RealtimeChannel {
  return supabase.channel(orderUpChannelName(code), {
    config: { presence: { key: crypto.randomUUID() } },
  });
}

// --- Race Track ---
//
// The simplest phone-mode game yet: one shared question goes up for the whole class at once (no
// ticket queue, no per-team content, nothing to type), so a phone's only job is to be a personal
// "BUZZ!" button. Screen-authoritative like every other game here — the screen alone decides who
// gets credited (buzzing is purely an input-timing signal feeding into the teacher's existing
// judgment, never a substitute for it).
export type RaceTrackRosterEntry = { id: string | number; name: string; color: TeamColor; mascot?: string | null };

// "interlude" covers the dice-roll/effect-reveal chain (RaceTrackGame.tsx's "rolling"/"effect"
// phases) — without a distinct value for that ~2-3s stretch, it would have to map to "lobby", which
// PhoneJoinScreen.tsx's shared pre-game gate reads as "hasn't started yet," wrongly telling a phone
// mid-race to go back to waiting.
export type RaceTrackPhase = "lobby" | "task" | "interlude" | "final";

// Mirrors RaceTrackGame.tsx's own SpaceId (plus its "start"/"finish" track-building specials) —
// kept as an independent literal union here rather than importing it, matching this file's
// existing self-contained payload types pattern. `icon` is a plain string (not the app's IconName
// union) for the same reason; PhoneRaceTrackView casts it when handing it to <Icon>.
export type RaceTrackSpaceKind =
  | "start" | "finish" | "normal" | "boost" | "mud" | "shortcut" | "trap" | "teleport" | "coin" | "shield" | "lucky" | "question";
export type RaceTrackSpaceInfo = { kind: RaceTrackSpaceKind; color: string; icon: string | null };

export type RaceTrackStatePayload = {
  phase: RaceTrackPhase;
  roster: RaceTrackRosterEntry[];
  connectedTeamIds: (string | number)[];
  // `${zone.id}:${typeIdx}` — mirrors the screen's own question-identity key. A new value means a
  // genuinely new question; every phone clears its buzzed-or-not display when this changes.
  taskKey: string;
  // This round's resolved buzz winner, or null while the buzzer is open. "Round" isn't always the
  // same as "question" — see rejectedTeamIds below.
  buzzedTeamId: string | number | null;
  // Teams marked "wrong" on the CURRENT question — excluded from re-buzzing until taskKey changes,
  // even though the buzzer itself reopens for everyone else once a team's marked wrong.
  rejectedTeamIds: (string | number)[];
  // Each team's current track position — a light phone-side context strip, not load-bearing.
  positions: Record<string, number>;
  // The actual board state (coins/shields/powerups/current tile) a phone never saw before — just
  // the bare position number above. Teacher feedback: a phone should show more than a buzzer and a
  // number, since the board itself already tracks all of this per team.
  coinsByTeam: Record<string, number>;
  shieldsByTeam: Record<string, number>;
  powerupsByTeam: Record<string, string[]>;
  // Each team's own current tile, derived from track[positions[id]] — lets a phone show the real
  // space (icon/color) its own car is sitting on without sending the whole 61-space track over.
  spaceByTeam: Record<string, RaceTrackSpaceInfo>;
  // The most recent roll's resolved outcome — the teacher's screen already shows this as a shared
  // "effect" card during "interlude"; mirrored here in plain text (no JSX) so the team it actually
  // happened to also sees it on their own phone, not just whoever can read the projector. Always
  // about whichever team just rolled (teamId), never a combined/ambiguous event.
  lastEffect: { teamId: string | number; text: string; color: string; icon: string } | null;
  ts: number;
};

// The only phone-originated action. Marking a buzz "wrong" and reopening the round is teacher-only,
// screen-side (RaceTrackGame.tsx's own markBuzzWrong) — never broadcast by a phone; phones just
// react to buzzedTeamId/rejectedTeamIds changing in the next state push, the same way they react to
// a new taskKey.
export type RaceTrackActionPayload = { teamId: string | number; action: "buzz"; ts: number };

function raceTrackChannelName(code: string): string {
  return `racetrack-${code}`;
}

export function openRaceTrackChannel(code: string): RealtimeChannel {
  return supabase.channel(raceTrackChannelName(code), {
    config: { presence: { key: crypto.randomUUID() } },
  });
}

// --- King of the Hill ---
//
// Unlike Race Track's buzzer, this one is a pure informational overlay, not a turn-taking gate.
// King of the Hill is turn-based — most of a turn has exactly one eligible team, nothing to race
// for. The one exception is a contested duel (a 2-team head-to-head over a zone someone already
// owns), where in grammar-mode content "the fastest correct answer wins." Both teams already
// answer out loud regardless of buzz order, so buzzing here just tells the teacher who hit their
// button first — they still make the same single Attacker/Defender/Neither judgment click they
// always have. Topic-mode content and solo (CPU) play don't get this at all — see KingOfHillGame.tsx.
export type HillRosterEntry = { id: string | number; name: string; color: TeamColor; mascot?: string | null };

// "idle" covers rolling (fires at the start of every round, not just the game's opening one),
// pick, answer, round-end — none of those have anything duel-specific for a phone to react to
// beyond the always-broadcast board/turn/score context below. "result" is its own phase (split
// out from "idle"): the brief window after a duel resolves, while the shared screen shows the
// crown/handshake outcome card and before the teacher clicks "Next Turn" — see HillDuelResult.
export type HillPhase = "lobby" | "idle" | "duel" | "result" | "final";

export type HillZoneInfo = { id: string; icon: string; pts: number; label: string };

// Only populated once phase is "result". Without this, a duel's own phone broadcast fell straight
// back to "idle" the instant it resolved, and neither the attacker's nor the defender's phone
// ever learned who actually won.
export type HillDuelResult = {
  zoneId: string;
  attackerId: string | number;
  defenderId: string | number;
  winnerId: string | number | null;
  reason: "attacker" | "defender" | "neither";
};

export type HillStatePayload = {
  phase: HillPhase;
  roster: HillRosterEntry[];
  connectedTeamIds: (string | number)[];
  // Only meaningful during "duel" — exactly which two teams are in the ring right now.
  attackerId: string | number | null;
  defenderId: string | number | null;
  // A new value means a genuinely new duel instance — resets buzzedTeamId on every connected phone.
  contestKey: string;
  buzzedTeamId: string | number | null;
  // The zone board itself — content differs by grammar vs theme mode, so broadcast rather than
  // hard-coded on the phone side; static for the whole session otherwise, same as roster.
  zones: HillZoneInfo[];
  // zoneId -> owning teamId, exactly mirroring the shared screen's own board state. A teacher
  // feedback request: a phone previously had no idea which zones existed, let alone who owned them.
  owners: Record<string, string | number>;
  // This game's running score per team (not the cross-game total) — same "scores" shape every
  // other phone-mode game already broadcasts.
  scores: Record<string, number>;
  // Whose turn it is right now — only meaningful while phase is "idle" (lets a phone show "it's
  // your turn, pick a zone on the screen!" even outside an actual duel).
  activeTeamId: string | number | null;
  duelResult: HillDuelResult | null;
  ts: number;
};

export type HillActionPayload = { teamId: string | number; action: "buzz"; ts: number };

function hillChannelName(code: string): string {
  return `hill-${code}`;
}

export function openHillChannel(code: string): RealtimeChannel {
  return supabase.channel(hillChannelName(code), {
    config: { presence: { key: crypto.randomUUID() } },
  });
}

// --- Bounty Board ---
//
// Screen-authoritative, same family as Order Up/Hot Seat — a phone-driven submit/claim/fix is just
// an "action" broadcast folded into the exact same functions the screen's own buttons call. Unlike
// Order Up's independent per-ticket queue, every team answers the SAME shared prompt each round,
// and a round can't advance until every entry (including every escalated re-claim) resolves
// correctly — so the state payload carries one prompt plus two flat lists (this round's original
// entries, and any bounties spawned from a wrong one) rather than a ticket board.
export type BountyBoardRosterEntry = { id: string | number; name: string; color: TeamColor; mascot?: string | null };

export type BountyBoardPhase = "lobby" | "playing" | "final";

// One team's status against the CURRENT round's shared prompt. `text` is the phone-typed draft/
// submission in phone mode; in screen mode it's whatever the teacher transcribed by hand instead
// (see BountyBoardGame.tsx's PostToBoardPrompt). `resolved` covers BOTH ways a team's round obligation gets
// satisfied: answered correctly immediately, or the bounty it spawned was eventually solved by
// someone else — a round only advances once every entry reads resolved.
export type BountyRoundEntry = {
  teamId: string | number;
  text: string;
  submitted: boolean;
  resolved: boolean;
};

// A currently-open (or just-resolved) bounty. The same `id` persists across every escalation —
// fields mutate in place on each miss rather than spawning a new bounty per attempt, so nothing has
// to chase an id chain to find "the current state of this team's original wrong answer."
export type Bounty = {
  id: number;
  originalTeamId: string | number;   // whose round entry this traces back to — flipping THIS
                                      // entry's resolved flag is what unblocks round advancement.
  wrongText: string;                 // the most recent wrong attempt — what a claimant must fix.
  // Set once, at bounty creation, and never touched again by any later failed fix — unlike
  // wrongText above, which gets overwritten on every miss so a claimant always sees the CURRENT
  // thing to fix. This is what the end-of-round recap screen contrasts against the bounty's own
  // fixText once resolved: the team's actual first attempt vs. whatever finally got approved,
  // regardless of how many escalations it took in between.
  originalWrongText: string;
  value: number;                     // current payout if claimed correctly: BOUNTY_VALUE * (missCount + 1).
  missCount: number;                 // consecutive wrong attempts so far, always >= 1 once it exists.
  excludedTeamId: string | number;   // most recent team to fail this — cannot reclaim until someone
                                      // else takes it over (then THAT team becomes excluded instead).
  claimedBy?: string | number;       // undefined = open for claiming.
  // Phone mode only — the claiming team's current fix draft/submission, same role as Order Up's
  // Ticket.submittedSentence. In screen mode this stays undefined; the teacher's transcription goes
  // straight onto `wrongText`/the fix text shown via PostToBoardPrompt instead.
  fixText?: string;
  resolved: boolean;
  // True only when the teacher's own "reveal & clear" escape hatch resolved this bounty — nobody
  // ever actually submitted an approved fix. Lets the round recap show this honestly (never as if
  // it were a real student submission) instead of silently treating it like any other resolved one.
  revealed?: boolean;
};

export type BountyBoardStatePayload = {
  phase: BountyBoardPhase;
  roster: BountyBoardRosterEntry[];
  connectedTeamIds: (string | number)[];
  roundNumber: number;
  totalRounds: number;
  promptText: string;
  promptTopic?: string; // shown above the word
  promptNote?: string; // shown under it: the verb has to change (lib/formNote)
  promptNeeds?: PhoneNeeds; // what the phone checks before sending (lib/phoneCheck.ts)
  roundEntries: BountyRoundEntry[];
  bounties: Bounty[];
  scores: Record<string, number>;
  // Solo (1 real team + a CPU) — the phone view needs this because the normal "you can't claim
  // your own bounty" rule inverts in solo: the CPU is racing to steal it instead, so the human is
  // the ONLY one who ever can claim it (see PhoneBountyBoardView's own use of this flag).
  isSolo: boolean;
  ts: number;
};

export type BountyBoardActionPayload =
  | { teamId: string | number; action: "submitRound"; text: string }
  | { teamId: string | number; action: "claimBounty"; bountyId: number }
  | { teamId: string | number; action: "submitBountyFix"; bountyId: number; text: string };

function bountyBoardChannelName(code: string): string {
  return `bounty-${code}`;
}

export function openBountyBoardChannel(code: string): RealtimeChannel {
  return supabase.channel(bountyBoardChannelName(code), {
    config: { presence: { key: crypto.randomUUID() } },
  });
}

// --- Class Check-In ---
//
// Not a tenth "game" — a class-scoped meta-channel opened once per sitting (see
// LessonGamesGenerator.tsx's "Start Class Check-In") that tells every checked-in phone WHICH
// specific per-game channel to open next. Every per-game channel above is already prefixed by its
// own game id (e.g. `orderup-${code}` vs `bounty-${code}`), so reusing the exact same code text
// across every one of them for a whole sitting is safe — no collision risk, and it means this
// payload only ever needs to say which game is active, never a new code. Purely a "here's what's
// active" beacon: actual gameplay actions for whichever game is live still flow over THAT game's
// own channel, opened separately by ClassJoinScreen.tsx — never over this one.
// `rosterId` is the team's stable id in the class's saved-team list (classes.team_roster) — how a
// logged-in student's account remembers "my team" between sittings (see ClassJoinScreen). Optional
// on purpose: a teacher screen older than this, or a team never saved to the class, just omits it and
// every phone behaves exactly as before.
export type ClassSessionRosterEntry = { id: string | number; name: string; color: TeamColor; mascot?: string | null; rosterId?: string | null };

export type ClassSessionStatePayload = {
  // The saved class this sitting belongs to (null when the check-in isn't linked to one). Only used
  // by optional student accounts to look up their own membership; ids are unguessable and every
  // database function still checks who is asking.
  classId?: string | null;
  // Which GameMode.id is currently on screen, or null between games (game-select/results/
  // topic-select) and during any non-phone-capable game — a checked-in phone shows the "watch the
  // shared screen" placeholder whenever this is null or isn't in PHONE_CAPABLE_GAME_IDS below.
  activeGame: string | null;
  roster: ClassSessionRosterEntry[];
  connectedTeamIds: (string | number)[];
  ts: number;
};

// No phone -> screen action type here on purpose — a phone never sends anything on this channel,
// it only ever reads `activeGame` to decide which per-game channel to open next. The team claim
// itself travels as Presence (`track()`), exactly like every other game's join screen, not as a
// broadcast event.

function classSessionChannelName(code: string): string {
  return `class-${code}`;
}

export function openClassSessionChannel(code: string): RealtimeChannel {
  return supabase.channel(classSessionChannelName(code), {
    config: { presence: { key: crypto.randomUUID() } },
  });
}

// --- Rocket Fuel ---
//
// Individual people, not one phone per team (same idea as Hot Seat/Word Relay) — every connected
// phone on EVERY team gets its own prompt and works it independently and privately, all at once,
// instead of one team going at a time while every other team's phones sit idle. (That's exactly
// what the first version of this did — teams took turns, one at a time — and teacher feedback
// playing it live was immediate: the other teams had nothing going on for them and just sat there.
// All-teams-at-once is a deliberate fix for that, not the original design.) Each connected phone
// runs its OWN clock, not a team-wide pool and not a shared game-wide pool — teacher feedback on an
// earlier version that pooled bonus time across a whole team: it let one fast/accurate student's
// bonus benefit teammates who hadn't done anything, and a slow typer on an otherwise-fast team got
// cut off early through no fault of their own. A device's clock starts at TURN_SECONDS the moment
// it's first dealt a prompt (a late joiner gets a full one, not whatever's left of someone else's),
// and a submission (right or wrong; see below) hands back a random time bonus to THAT device's own
// clock the moment it's SENT, rewarding steady work over accuracy. A device that runs out stops
// getting new prompts; the round as a whole ends once every connected device on every team has run
// out, or the teacher ends it early for everyone at once — see RocketFuelGame.tsx.
//
// Unlike Hot Seat/Relay, judging never happens live here: every submission from every team just
// queues into one shared pool, and the teacher works through a small review (Correct/Wrong per
// sentence, labeled by team) on the existing team-end screen once the round's over — see
// RocketFuelGame.tsx's reviewQueue/judgeSubmission. There's no live "correct" moment on a phone to
// react to (fuel is a secret until launch, same as always), which is exactly why the time bonus
// triggers on SEND, not on a judgment that hasn't happened yet.
export type RocketFuelRosterEntry = { id: string | number; name: string; color: TeamColor; mascot?: string | null };

export type RocketFuelPhase = "lobby" | "turn" | "final";

export type RocketFuelStatePayload = {
  phase: RocketFuelPhase;
  roster: RocketFuelRosterEntry[];
  // This device's own currently-assigned prompt — a different one per connected phone, on every
  // team at once, dealt out independently (see RocketFuelGame.tsx's promptsByDevice). Absent for
  // any device not currently working a prompt (between rounds, round just ended and is being
  // reviewed, this phone hasn't been dealt one yet, or its own clock has run out).
  // `needs`: what the phone checks before sending (lib/phoneCheck.ts).
  promptByDevice: Record<string, { word?: string; question: string; topic?: string; note?: string; needs?: PhoneNeeds }>;
  // This device's own remaining seconds — see the header comment above. Absent until the device is
  // first dealt a prompt; present and possibly 0 once it has been (0 means it's done for this turn,
  // not disconnected).
  timeLeftByDevice: Record<string, number>;
  // Seconds of thinking time left on this device's current prompt. Its clock above stands still
  // and its writing box stays shut until this hits 0 or the student taps "I'm ready" — the phone
  // version of screen mode's reading time.
  readingLeftByDevice: Record<string, number>;
  // The most recent time bonus THIS device earned — `key` only ever increases, so a phone can
  // tell "I haven't shown this one yet" from "this is the same bonus I already showed" even
  // across re-broadcasts. Absent for a device that's never earned one. Purely a display signal
  // for PhoneRocketFuelView's "Sent! +Ns bonus!" moment — timeLeftByDevice above is still the
  // source of truth for how much time a device actually has.
  lastBonusByDevice: Record<string, { amount: number; key: number }>;
  connectedTeamIds: (string | number)[];
  ts: number;
};

// Broadcast phone -> screen. "ready" ends this device's thinking time early and starts its clock.
// "skip" swaps this device's word for a new one, free, as on the screen. It names the word it is
// skipping, so a double tap can't skip two.
// Otherwise there's no live judging to react to from a phone, just "submit" — "here's my sentence
// for this prompt," validated against promptByDevice so a stray/duplicate
// send can't double-submit or submit for a prompt that's already moved on.
export type RocketFuelActionPayload =
  | { teamId: string | number; deviceId: string; action: "submit"; text: string }
  | { teamId: string | number; deviceId: string; action: "ready" }
  | { teamId: string | number; deviceId: string; action: "skip"; question: string };

function rocketChannelName(code: string): string {
  return `rocket-${code}`;
}

export function openRocketChannel(code: string): RealtimeChannel {
  return supabase.channel(rocketChannelName(code), {
    config: { presence: { key: crypto.randomUUID() } },
  });
}

// The 10 games whose own per-game channel a checked-in phone can actually open and drive — kept
// here (not duplicated in LessonGamesGenerator.tsx or ClassJoinScreen.tsx) since this file is
// already the single inventory of every phone-mode channel that exists.
export const PHONE_CAPABLE_GAME_IDS: ReadonlySet<string> = new Set([
  "auction", "spy", "whack", "hotseat", "orderup", "racetrack", "hill", "bounty", "relay", "rocket",
]);
