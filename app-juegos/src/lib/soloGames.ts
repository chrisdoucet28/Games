import { getPracticeQuestions, type PracticeItem } from "./practiceContent";
import { getSoloPool, poolOf, soloTask, type SoloPoolGame } from "./soloTasks";
import type { QuestionData } from "../types";
import type { IconName } from "../components/shared/Icon";

// Solo games: the classroom games, played by one student alone at /play. Nobody is there to judge an
// answer: lib/soloTasks.ts picks what the computer can check, and lib/answerCheck.ts checks it.
// Word Whack, Sentence Auction, Race Track, Bounty Board, Hot Seat and Word Relay have their own solo component; the others run the real
// classroom component through components/solo/SoloClassroom.tsx.
export type SoloGameId = "whack" | "auction" | "racetrack" | SoloPoolGame;
export type SoloLevel = "easy" | "medium" | "hard";

export type McqItem = Extract<PracticeItem, { kind: "mcq" }>;
export type SentenceItem = Extract<PracticeItem, { kind: "auction" }>;
export type FixItem = Extract<PracticeItem, { kind: "reveal" }>;
// `pool` is for the games that run the classroom component, the other lists for the rest.
export type SoloQuestions = { mcq: McqItem[]; sentences: SentenceItem[]; fixes: FixItem[]; blanks: FixItem[]; speaking: FixItem[]; pool: QuestionData[]; enough: boolean };
const OWN_COMPONENT = ["whack", "auction", "racetrack"];
const MIN_POOL = 6;

export type SoloAnswer = { item: PracticeItem; correct: boolean };
export type SoloOutcome = {
  won: boolean;
  headline: string;
  result: string;
  // Compared with the best on this device. Race Track counts turns, so there a lower number is better.
  best: { value: number; lowerIsBetter?: boolean; unit: string } | null;
  answers: SoloAnswer[];
};
export type SoloGameProps = { questions: SoloQuestions; level: SoloLevel; mascot: string; onFinish: (o: SoloOutcome) => void; onLeave: () => void };

export const SOLO_GAMES: {
  id: SoloGameId; name: string; icon: IconName; blurb: string; minutes: string;
  accent: string; muted: string; bg: string;
  steps: { title: string; body: string }[];
  levelQuestion: string; levels: { id: SoloLevel; title: string; body: string }[];
}[] = [
  {
    id: "whack", name: "Word Whack", icon: "hammer", blurb: "Hit the mole with the right word before it hides.", minutes: "2 min",
    accent: "#BEF264", muted: "#D9F99D", bg: "radial-gradient(ellipse at 50% -10%,#65A30D 0%,#365314 45%,#0F1A05 100%)",
    steps: [
      { title: "Read", body: "On a phone, turn it sideways. A sentence appears with a gap." },
      { title: "Whack", body: "Hit the mole with the right word before it hides." },
      { title: "Combo", body: "Right answers in a row are worth more points." },
    ],
    levelQuestion: "How fast are the moles?",
    levels: [{ id: "easy", title: "Easy", body: "They stay longer." }, { id: "medium", title: "Medium", body: "In between." }, { id: "hard", title: "Hard", body: "They hide fast." }],
  },
  {
    id: "auction", name: "Sentence Auction", icon: "gavel", blurb: "Is the sentence right or wrong? Bet your coins on it.", minutes: "4 min",
    accent: "#FCD34D", muted: "#DDD6FE", bg: "radial-gradient(ellipse at 50% -10%,#6D28D9 0%,#2E1065 45%,#0F0524 100%)",
    steps: [
      { title: "Read", body: "Is the sentence correct, or does it have a mistake?" },
      { title: "Bet", body: "Bet more when you are sure. Right wins the bet, wrong loses it." },
      { title: "Beat them", body: "After 10 sentences, finish richer than two computer players." },
    ],
    levelQuestion: "How good are the computer players?",
    levels: [{ id: "easy", title: "Easy", body: "They guess a lot." }, { id: "medium", title: "Medium", body: "Usually right." }, { id: "hard", title: "Hard", body: "Very often right." }],
  },
  {
    id: "racetrack", name: "Race Track", icon: "checkeredFlag", blurb: "Answer to roll the dice. Get to the finish first.", minutes: "7 min",
    accent: "#FCA5A5", muted: "#CBD5E1", bg: "radial-gradient(ellipse at 40% 40%,#0E2040 0%,#060E1C 100%)",
    steps: [
      { title: "Answer", body: "Get it right to roll the dice. The questions change: fix, choose, fill in, speak." },
      { title: "Watch out", body: "Boosts push you forward. Mud and traps slow you down. Coins buy power-ups in the shop." },
      { title: "Win", body: "Reach the finish before two computer players." },
    ],
    levelQuestion: "How hard is the race?",
    levels: [{ id: "easy", title: "Easy", body: "No clock, slow rivals." }, { id: "medium", title: "Medium", body: "A clock on each question." }, { id: "hard", title: "Hard", body: "Less time, fast rivals." }],
  },
  {
    id: "battleship", name: "Battleship", icon: "anchor", blurb: "Correct mistakes to sink the computer's ships.", minutes: "8 min",
    accent: "#93C5FD", muted: "#DBEAFE", bg: "radial-gradient(ellipse at 50% -10%,#1E40AF 0%,#0C1B3A 45%,#020617 100%)",
    steps: [
      { title: "Aim", body: "Tap a square on the computer's sea." },
      { title: "Answer", body: "Type the correction. A right answer scores double when you hit a ship." },
      { title: "Sink", body: "Find all 5 ships before the computer finds yours." },
    ],
    levelQuestion: "How good is the computer?",
    levels: [{ id: "easy", title: "Easy", body: "It fires anywhere." }, { id: "medium", title: "Medium", body: "It sometimes finds a ship." }, { id: "hard", title: "Hard", body: "It finds ships often." }],
  },
  {
    id: "vault", name: "Vault Heist", icon: "safe", blurb: "Write sentences to open five locks first.", minutes: "7 min",
    accent: "#E8C766", muted: "#E8DDC4", bg: "radial-gradient(circle at 30% 0%,#292116 0%,#0F0B05 55%,#050302 100%)",
    steps: [
      { title: "Look", body: "The lock tells you what kind of sentence it needs." },
      { title: "Write", body: "Use the notes to write the full sentence. Right: a lock opens and you go again." },
      { title: "Careful", body: "A wrong answer closes your last lock. Open all 5 first to win." },
    ],
    levelQuestion: "How hard is the heist?",
    levels: [{ id: "easy", title: "Easy", body: "Lots of time." }, { id: "medium", title: "Medium", body: "Less time." }, { id: "hard", title: "Hard", body: "Not much time, clever computer." }],
  },
  {
    id: "hill", name: "King of the Hill", icon: "crown", blurb: "Answer to take hills and keep them.", minutes: "7 min",
    accent: "#FCD34D", muted: "#FDE68A", bg: "radial-gradient(ellipse at 50% -10%,#DB2777 0%,#831843 45%,#1F0A1F 100%)",
    steps: [
      { title: "Choose", body: "Pick a hill. The big ones are worth more points." },
      { title: "Answer", body: "Type the missing word. In a theme topic, say your opinion or an example." },
      { title: "Defend", body: "Take a hill from the computer in a race against the clock." },
    ],
    levelQuestion: "How hard is the computer?",
    levels: [{ id: "easy", title: "Easy", body: "It attacks less." }, { id: "medium", title: "Medium", body: "In between." }, { id: "hard", title: "Hard", body: "It attacks a lot. Less time." }],
  },
  {
    id: "castle", name: "Castle Defense", icon: "castle", blurb: "Attack, defend and cast magic. Last castle standing wins.", minutes: "8 min",
    accent: "#6EE7B7", muted: "#D1FAE5", bg: "radial-gradient(circle at 30% 0%,#1E3A2F 0%,#0B0B1F 55%,#050510 100%)",
    steps: [
      { title: "Choose", body: "Attack, cast magic, raise a shield or focus." },
      { title: "Answer", body: "Choose, type or speak. Every move has its own kind of question." },
      { title: "Act", body: "Right: your move works. Wrong: your turn ends." },
    ],
    levelQuestion: "How strong is the computer?",
    levels: [{ id: "easy", title: "Easy", body: "It misses a lot." }, { id: "medium", title: "Medium", body: "It misses sometimes." }, { id: "hard", title: "Hard", body: "It almost never misses." }],
  },
  {
    id: "hotpotato", name: "Hot Potato", icon: "potato", blurb: "Quick questions! Pass the potato before it explodes.", minutes: "7 min",
    accent: "#FED7AA", muted: "#FFEDD5", bg: "linear-gradient(160deg,#9A3412 0%,#7C2D12 60%,#431407 100%)",
    steps: [
      { title: "Answer", body: "You have the potato? Type a short answer fast." },
      { title: "Pass", body: "Right: the computer gets it. Wrong or too slow: you keep it." },
      { title: "Boom", body: "Don't be holding it when the round ends!" },
    ],
    levelQuestion: "How fast is the game?",
    levels: [{ id: "easy", title: "Easy", body: "More time to answer." }, { id: "medium", title: "Medium", body: "In between." }, { id: "hard", title: "Hard", body: "Less time, fast computer." }],
  },
  {
    id: "minefield", name: "Minefield", icon: "mine", blurb: "Pick a tile, say a sentence, watch out for mines.", minutes: "7 min",
    accent: "#BBF7D0", muted: "#D1FAE5", bg: "linear-gradient(160deg,#365314 0%,#1A2E05 100%)",
    steps: [
      { title: "Pick", body: "Each tile has words at the top and at the side." },
      { title: "Speak", body: "Say one full sentence with both. You can type instead." },
      { title: "Boom", body: "7 tiles hide a mine. Nobody knows where!" },
    ],
    levelQuestion: "How good is the computer?",
    levels: [{ id: "easy", title: "Easy", body: "It makes mistakes." }, { id: "medium", title: "Medium", body: "Usually right." }, { id: "hard", title: "Hard", body: "Almost always right." }],
  },
  {
    id: "zombie", name: "Zombie Siege", icon: "skull", blurb: "Say sentences to stop the zombies.", minutes: "5 min",
    accent: "#BEF264", muted: "#ECFCCB", bg: "radial-gradient(circle at 50% 0%,#1A2E1A 0%,#0D1A0D 55%,#050805 100%)",
    steps: [
      { title: "Read", body: "You get a sentence to finish, or something to talk about." },
      { title: "Speak", body: "Say it out loud to push the zombies back. You can type instead." },
      { title: "Survive", body: "Stay alive for as many waves as you can." },
    ],
    levelQuestion: "How fast are the zombies?",
    levels: [{ id: "easy", title: "Easy", body: "Slow." }, { id: "medium", title: "Medium", body: "In between." }, { id: "hard", title: "Hard", body: "Fast." }],
  },
  {
    id: "cards", name: "Card Shuffle", icon: "cardTilt", blurb: "Follow the star card, then speak.", minutes: "4 min",
    accent: "#FDE047", muted: "#FEE2E2", bg: "radial-gradient(ellipse at 50% -10%,#DC2626 0%,#7F1D1D 48%,#2A0505 100%)",
    steps: [
      { title: "Watch", body: "One card has a star. Watch it while the cards move." },
      { title: "Pick", body: "Tap the card you think has the star." },
      { title: "Speak", body: "Do the speaking task on the card. The star card is worth more." },
    ],
    levelQuestion: "How fast do the cards move?",
    levels: [{ id: "easy", title: "Easy", body: "Slow." }, { id: "medium", title: "Medium", body: "In between." }, { id: "hard", title: "Hard", body: "Fast." }],
  },
  {
    id: "orderup", name: "Order Up", icon: "plate", blurb: "Write one sentence with everything the customer wants.", minutes: "8 min",
    accent: "#FBCFE8", muted: "#FCE7F3", bg: "linear-gradient(160deg,#9D174D 0%,#500724 100%)",
    steps: [
      { title: "Claim", body: "Tap a customer. They want 1, 2 or 3 things, like a word or a question." },
      { title: "Write", body: "Type one sentence of your own with everything on the order." },
      { title: "Serve", body: "Be quick! The game checks that nothing is missing, but not your grammar." },
    ],
    levelQuestion: "How patient are the customers?",
    levels: [{ id: "easy", title: "Easy", body: "Very patient." }, { id: "medium", title: "Medium", body: "In between." }, { id: "hard", title: "Hard", body: "In a hurry." }],
  },
  {
    id: "rocket", name: "Rocket Fuel", icon: "rocket", blurb: "Make sentences with new words to fuel your rocket.", minutes: "6 min",
    accent: "#A5B4FC", muted: "#E0E7FF", bg: "radial-gradient(ellipse at 50% 110%,#312E81 0%,#0B0B2E 55%,#030014 100%)",
    steps: [
      { title: "Think", body: "A word appears. You get 10 seconds to think before the clock starts." },
      { title: "Make a sentence", body: "Say or type your own sentence with it. Every sentence is fuel, and sometimes extra time." },
      { title: "Launch", body: "After 2 rounds the rockets launch. Fly higher than the computer!" },
    ],
    levelQuestion: "How much fuel does the computer get?",
    levels: [{ id: "easy", title: "Easy", body: "Not much." }, { id: "medium", title: "Medium", body: "In between." }, { id: "hard", title: "Hard", body: "A lot. You need to be quick." }],
  },
  {
    id: "bounty", name: "Bounty Board", icon: "sheriffStar", blurb: "Write sentences, then fix the wrong ones for a bounty.", minutes: "9 min",
    accent: "#FCD34D", muted: "#FDE9C0", bg: "radial-gradient(ellipse at 50% -10%,#92400E 0%,#451A03 45%,#1C0A00 100%)",
    steps: [
      { title: "Write", body: "Write your own sentence with the word on the board." },
      { title: "Hunt", body: "A wrong sentence becomes a WANTED poster. Claim it before someone else does." },
      { title: "Fix it", body: "Correct the sentence to win the bounty. Every wrong try makes it worth more." },
    ],
    levelQuestion: "How good are the computer players?",
    levels: [{ id: "easy", title: "Easy", body: "Slow to claim." }, { id: "medium", title: "Medium", body: "In between." }, { id: "hard", title: "Hard", body: "Quick, and usually right." }],
  },
  {
    id: "spy", name: "Spy Among Us", icon: "ufo", blurb: "Everyone talks about the same topic, except the spy. Who is it?", minutes: "8 min",
    accent: "#38BDF8", muted: "#CBD5E1", bg: "radial-gradient(ellipse at 50% -15%,#1E293B 0%,#0F172A 55%,#020617 100%)",
    steps: [
      { title: "Read", body: "You get a secret topic. Everyone has the same one, except the spy. Sometimes that's you!" },
      { title: "Speak", body: "Say or type 2 or 3 sentences about it, but don't give the topic away. Listen to the others." },
      { title: "Vote", body: "Vote for the spy. A caught spy can still win points by guessing your topic." },
    ],
    levelQuestion: "How good are the computer players?",
    levels: [{ id: "easy", title: "Easy", body: "They often vote wrong." }, { id: "medium", title: "Medium", body: "In between." }, { id: "hard", title: "Hard", body: "Sharp, and you hear each talk only once." }],
  },
  {
    id: "hotseat", name: "Hot Seat", icon: "volcano", blurb: "Read the hint, guess the word. Beat the clock!", minutes: "6 min",
    accent: "#FDBA74", muted: "#FED7AA", bg: "radial-gradient(ellipse at 50% 105%,#9A3412 0%,#431407 45%,#0A0300 100%)",
    steps: [
      { title: "Read", body: "You're in the hot seat! A hint describes a secret word." },
      { title: "Guess", body: "Type the word for 15 points. Every extra hint costs 5." },
      { title: "Go fast", body: "3 rounds of 90 seconds. You can skip a word." },
    ],
    levelQuestion: "How good are the computer players?",
    levels: [{ id: "easy", title: "Easy", body: "They miss a lot." }, { id: "medium", title: "Medium", body: "In between." }, { id: "hard", title: "Hard", body: "They know most words." }],
  },
  {
    id: "relay", name: "Word Relay", icon: "megaphone", blurb: "Ask yes or no questions. Find the secret word.", minutes: "6 min",
    accent: "#5EEAD4", muted: "#CCFBF1", bg: "radial-gradient(ellipse at 50% -10%,#0F766E 0%,#134E4A 55%,#042F2E 100%)",
    steps: [
      { title: "Ask", body: "One of ten words is the secret word. Choose a yes or no question." },
      { title: "Think", body: "Read the answer and cross out the words that don't fit." },
      { title: "Guess", body: "Type the word. You have 5 questions, and the first ones are worth the most." },
    ],
    levelQuestion: "How good are the computer players?",
    levels: [{ id: "easy", title: "Easy", body: "They often miss." }, { id: "medium", title: "Medium", body: "In between." }, { id: "hard", title: "Hard", body: "They guess fast." }],
  },
];

export const soloGame = (id: string | null) => SOLO_GAMES.find(g => g.id === id) ?? null;

// The practice_rounds table takes at most 10 topics per round.
export const MAX_SOLO_TOPICS = 10;
export const soloUrl = (game: SoloGameId | null, topics: string[]) =>
  `/play?${game ? `game=${game}&` : ""}topics=${topics.slice(0, MAX_SOLO_TOPICS).join(",")}`;

export const words = (sentence: string) => sentence.trim().split(/\s+/);
export const stripQuotes = (s: string) => s.trim().replace(/^['"‘“]([\s\S]*)['"’”]$/, "$1");

// A correction the student can type: exactly one answer, not "A / B" or a note.
function isBuildable(item: PracticeItem): item is FixItem {
  if (item.kind !== "reveal" || item.question.type !== "correct grammar mistakes") return false;
  return soloTask(item.question)?.kind === "type";
}

export async function getSoloQuestions(game: SoloGameId, topicIds: string[]): Promise<SoloQuestions> {
  if (!OWN_COMPONENT.includes(game)) {
    const pool = await getSoloPool(game as SoloPoolGame, topicIds);
    return { mcq: [], sentences: [], fixes: [], blanks: [], speaking: [], pool, enough: pool.length >= (game === "spy" ? 3 : game === "hotseat" || game === "relay" ? 10 : MIN_POOL) };
  }
  const asItems = (types: string[]) => (game !== "racetrack" ? Promise.resolve([]) : poolOf(topicIds, types).then(qs => qs.map((q): FixItem => ({ kind: "reveal", sourceTopic: q.sourceTopic ?? "", question: q }))));
  const [all, blanks, speaking] = await Promise.all([getPracticeQuestions(topicIds), asItems(["fill in the blank"]), asItems(["speaking task"])]);
  const mcq = all.filter((i): i is McqItem => i.kind === "mcq");
  const sentences = all.filter((i): i is SentenceItem => i.kind === "auction");
  return { mcq, sentences, fixes: all.filter(isBuildable), blanks, speaking, pool: [], enough: mcq.length > 0 && sentences.length > 0 };
}

export function shuffled<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export type Rival = { name: string; mascot: string };
const RIVALS: Rival[] = [{ name: "Robo", mascot: "🤖" }, { name: "Hoot", mascot: "🦉" }, { name: "Dino", mascot: "🦖" }, { name: "Penny", mascot: "🐧" }];
// Two computer players that never look like the student.
export const pickRivals = (mascot: string): Rival[] => shuffled(RIVALS.filter(r => r.mascot !== mascot)).slice(0, 2);

const BEST_KEY = "classcade.soloBest";
function readBests(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(BEST_KEY) ?? "{}") as Record<string, number>; } catch { return {}; }
}
// Saves the score if it is a new best, and says what the best was before.
export function saveBest(game: SoloGameId, level: SoloLevel, best: NonNullable<SoloOutcome["best"]>): { before: number | null; isNew: boolean } {
  const bests = readBests();
  // Race Track counts turns, so its best belongs to one track length.
  const key = game === "racetrack" ? `racetrack60.${level}` : `${game}.${level}`;
  const before = typeof bests[key] === "number" ? bests[key] : null;
  const isNew = best.value > 0 && (before === null || (best.lowerIsBetter ? best.value < before : best.value > before));
  if (isNew) {
    try { localStorage.setItem(BEST_KEY, JSON.stringify({ ...bests, [key]: best.value })); } catch { /* storage blocked */ }
  }
  return { before, isNew };
}
