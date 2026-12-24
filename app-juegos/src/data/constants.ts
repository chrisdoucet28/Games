// Antes: import { TeamColor, GameMode } from "../types";
import type { TeamColor, GameMode } from "../types";
import type { IconName } from "../components/shared/Icon";

export const TEAM_COLORS: TeamColor[] = [
  { name: "Red",    bg: "#EF4444", light: "#FEE2E2", dark: "#991B1B", emoji: "🔴" },
  { name: "Blue",   bg: "#3B82F6", light: "#DBEAFE", dark: "#1E3A8A", emoji: "🔵" },
  { name: "Green",  bg: "#22C55E", light: "#DCFCE7", dark: "#14532D", emoji: "🟢" },
  { name: "Yellow", bg: "#EAB308", light: "#FEF9C3", dark: "#713F12", emoji: "🟡" },
  { name: "Purple", bg: "#8B5CF6", light: "#EDE9FE", dark: "#4C1D95", emoji: "🟣" },
  { name: "Orange", bg: "#F97316", light: "#FFEDD5", dark: "#7C2D12", emoji: "🟠" },
  { name: "Pink",   bg: "#EC4899", light: "#FCE7F3", dark: "#831843", emoji: "🩷" },
  { name: "Teal",   bg: "#14B8A6", light: "#CCFBF1", dark: "#134E4A", emoji: "🩵" },
];

// Optional per-team mascot, independent of color — lets two teams share a color but not an
// identity, and gives teams a bit of personality beyond a plain colored circle.
export const MASCOT_OPTIONS: string[] = [
  "🐉", "🦄", "🤖", "🦊", "🐸", "🦁", "🐧", "🦖",
  "🐝", "🦋", "🐙", "🐰", "🐢", "🐺", "🦉", "🐯",
  "🍕", "👻", "🥷", "👽", "🐼", "🦈", "🐶", "🐱",
];

// Shared between the setup screen's level filter and anywhere a class's default level is picked
// (My Classes' "+ New Class" form, the inline Save & Exit picker) — one source of truth so the
// id/label/color set can't drift between the two pickers.
export const LEVELS_META = [
  { id: "all", desc: "All levels", color: "#6366F1" },
  { id: "A1", desc: "Beginner", color: "#22C55E" },
  { id: "A2", desc: "Elementary", color: "#84CC16" },
  { id: "B1", desc: "Intermediate", color: "#F59E0B" },
  { id: "B2", desc: "Upper-Int.", color: "#F97316" },
  { id: "C1", desc: "Advanced", color: "#EF4444" },
];

// Free-tier caps — a paid subscription (or promo redemption) lifts both. The class limit is
// enforced server-side too (a trigger on public.classes), since it's the real paywall; the team
// limit is UI-only (see the plan notes on why teams have no clean server-side enforcement point).
export const FREE_PLAN_LIMITS = { maxClasses: 1, maxTeams: 2 };

// 🚀 FREE LAUNCH PHASE — a deliberate go-to-market choice, not leftover test code: every account
// gets full premium access and skips the onboarding plan-choice screen, so early users hit zero
// paywall friction while the product is still building an audience. The plan is to flip this off
// and start charging once there's real traction — until then this is the intended production
// behavior, not a bypass to "remember to remove." It does NOT remove or replace the real billing
// system (Stripe checkout, promo codes, the subscriptions table all still work exactly as built)
// — it's a single switch read by `isPaidStatus()` (src/lib/subscription.ts) and App.tsx's
// onboarding gate.
//
// This does NOT mean unlimited: `enforce_free_class_limit` in Postgres still caps every account
// (paid-labeled or not) at a generous 20 classes, and a size check on saved game-state blobs
// still applies — both purely to bound scripted abuse, not to gate real teachers. Flip this back
// to false (and restore the real subscription-based 1-class limit in the trigger — see git
// history for `enforce_free_class_limit` before the free-launch-phase migration) when it's time
// to actually charge.
export const FREE_LAUNCH_ALL_PREMIUM = true;

// ✅ PAUSE LIFTED (see student-unpause branch): the flag below is now false, so the app behaves as it
// did before the pause: phones get the real app, and the teacher/student choice is back. The notes
// that follow describe what `true` does, kept so the switch can be flipped back if ever needed.
//
// 🛑 TEMPORARY PAUSE on student accounts — the owner's own decision (not a bug, not leftover test
// code) to hold off on any real student-account activity while they sort out an unrelated conflict
// at their day job and haven't yet turned on billing. While this is true, in App.tsx:
// - A phone-width visitor (any login state, any role, including the owner's own teacher account)
//   never reaches login/signup or the real app at all — just a plain "this is a demo, use a
//   computer" message pointing at the public /practice quiz. Device is read from screen width, not
//   user-agent sniffing.
// - A brand new account on a computer is auto-assigned 'teacher' with no choice ever shown
//   (RoleChooserScreen's "I'm a student" option never renders while this is on).
// - Any account already on role 'student' (from before this flag existed, or chosen since) sees
//   the same demo message instead of StudentHome, on any device.
// None of this touches data — no account is deleted, no class membership is removed, nothing in
// Supabase changes. It's purely a client-side gate, so flipping this back to false (planned for
// the same time Stripe/billing goes live) instantly restores every existing student account and
// the normal teacher/student choice with zero migration needed.
export const STUDENT_ACCOUNTS_PAUSED = false;

export function teamsGridCols(n: number): string {
  if (n <= 3) return `repeat(${n},1fr)`;
  if (n === 4) return "repeat(2,1fr)";
  return "repeat(3,1fr)"; // 5 → 3+2, natural CSS grid centering
}

// Ordered from least speaking asked of students to most — use this order for game-selection UI.
export const GAME_MODES: GameMode[] = [
  { id: "whack",     name: "Word Whack", icon: "🔨",  desc: "90 seconds per team — whack the correct answer before it ducks", color: "#84CC16", tag: "No speech · pure reflexes · warm-up" },
  { id: "auction",   name: "Sentence Auction",  icon: "🏛️", desc: "Bet points on correct or incorrect sentences", color: "#8B5CF6", tag: "No speech · silent judgment · icebreaker" },
  { id: "battleship",name: "Battleship", icon: "⚓",  desc: "Attack coordinates by answering correctly", color: "#3B82F6", tag: "Short spoken corrections · low-pressure" },
  { id: "vault",     name: "Vault Heist", icon: "🔐",  desc: "Crack your team's vault by rewriting sentences correctly — one wrong answer re-locks your last crack", color: "#D4AF37", tag: "Short answers · high-stakes accuracy · no partial credit" },
  { id: "hill",      name: "King of the Hill", icon: "👑",  desc: "Capture zones by answering questions", color: "#EC4899", tag: "Quick spoken completions · head-to-head" },
  { id: "hotpotato", name: "Hot Potato", icon: "🥔",  desc: "Answer fast and pass the potato — don't be holding it when time runs out", color: "#F97316", tag: "Short answers · timed bursts" },
  { id: "castle",    name: "Castle Defense", icon: "🏰",  desc: "Correct answers let you attack enemies", color: "#10B981", tag: "Short answers + occasional full speech" },
  { id: "racetrack", name: "Race Track", icon: "🏁",  desc: "Answer correctly to roll dice and race around the track", color: "#F7C948", tag: "Ramps from short answers to speaking" },
  { id: "minefield", name: "Minefield", icon: "💣",  desc: "Combine sentence fragments to speak — and dodge the mines", color: "#EF4444", tag: "Full sentences, spoken aloud" },
  { id: "rocket",    name: "Rocket Fuel", icon: "🚀",  desc: "Use the given word in a sentence to fuel your team's rocket", color: "#6366F1", tag: "Original sentences, prompt after prompt" },
  { id: "orderup",   name: "Order Up", icon: "🍽️",  desc: "Customers order food tied to grammar or vocabulary targets — write one sentence that satisfies every item on the ticket before their patience runs out", color: "#F43F5E", tag: "Full sentences, written — not spoken · shared floor" },
  { id: "bounty",    name: "Bounty Board", icon: "🤠",  desc: "One wanted sentence per round — get it wrong and it becomes an open bounty any OTHER team can claim by fixing it, worth more every time it's missed", color: "#B45309", tag: "Full sentences, written · escalating stakes" },
  { id: "hotseat",   name: "Hot Seat", icon: "🔥",  desc: "Describe words to your teammate — no spelling allowed", color: "#EF4444", tag: "Nonstop improvised talking" },
  { id: "relay",     name: "Word Relay", icon: "📱",  desc: "Every team has a hidden word — one person at a time comes up and asks yes/no questions to work it out. Guess it and a teammate swaps in with a new word", color: "#0D9488", tag: "Asking questions aloud · most words wins" },
  { id: "cards",     name: "Card Shuffle", icon: "🃏",  desc: "Follow the star card, pick a card and do its speaking task", color: "#F59E0B", tag: "One open speaking prompt" },
  { id: "spy",       name: "Spy Among Us", icon: "🕵️",  desc: "Speak freely, listen carefully, find who has a different topic", color: "#374151", tag: "Sustained free conversation" },
  { id: "zombie",    name: "Zombie Siege", icon: "🧟",  desc: "Add sentences to a shared prompt to barricade the house — clear each wave of zombies before the next, bigger one arrives", color: "#65A30D", tag: "Free-for-all sentence-throwing · wave-based pressure" },
];

// GAME_MODES.icon stays the original raw emoji (kept for reference — nothing besides the mapping
// below reads it anymore) since changing that field's meaning would ripple through 15 game files'
// GM.icon reads. This is the actual custom-icon lookup used by every render site instead — one
// Record<> so a missing/misspelled id fails to typecheck rather than silently rendering nothing.
export const GAME_ICONS: Record<string, IconName> = {
  whack: "hammer",
  auction: "gavel",
  battleship: "anchor",
  vault: "safe",
  hill: "crown",
  hotpotato: "potato",
  castle: "castle",
  racetrack: "checkeredFlag",
  minefield: "mine",
  rocket: "rocket",
  orderup: "plate",
  bounty: "sheriffStar",
  hotseat: "flame",
  relay: "megaphone",
  cards: "cardTilt",
  spy: "search",
  zombie: "skull",
};

export const TASK_TYPES: string[] = ["fill in the blank", "correct grammar mistakes", "use vocabulary in a sentence", "choose correct grammar", "rewrite sentences", "speaking task"];

// Word Relay's generic yes/no question frames — not tied to any topic's specific words, since the
// skill Word Relay practices is forming a yes/no question at all (auxiliary verb + inversion),
// which is the same skill regardless of whether the words are animals, jobs, or abstract theme
// vocabulary. Lives here (not in RelayGame.tsx) so PhoneRelayView.tsx can show the asker's own
// phone the same list without statically importing the whole game component — RelayGame.tsx is
// normally lazy-loaded, and the phone view isn't, so that import broke the code-splitting.
export const RELAY_QUESTION_STARTERS = [
  "Is it a...?",
  "Is it bigger/smaller than a...?",
  "Does it have...?",
  "Does it...?",
  "Can it...?",
  "Can you...with it?",
  "Do you use it for...?",
  "Have you ever...?",
];