import type { QuestionData } from "../types";
import { parseChoices } from "../hooks/useMoleGame";
import { loadTopicLibrary } from "../data/loadTopicLibrary";
import { TOPIC_OPTIONS } from "../data/topicOptions";
import { plainWords } from "./answerCheck";
import { near, PAST } from "./wordForms";
import { orderWords } from "./orderCheck";
import { vocabMin, vocabNeeds, type VocabNeeds } from "./vocabCheck";

// The questions for the solo versions of the classroom games. The student does what the class does:
// types the word or the sentence, or says their own sentence. Nobody is there to judge, so a typed question
// is only used when it has one clear answer, and gets a hint when the right word isn't obvious.
export type SoloTask =
  | { kind: "choose"; prompt: string; choices: string[]; correctIdx: number }
  // `start` is already in the box: the sentence with the mistake.
  | { kind: "type"; prompt: string; accepted: string[]; start?: string; long: boolean; label?: string; cue?: string }
  // Spoken or typed freely. `needs` are words to use; see checkOpen for what can and can't be checked.
  // `compare`: the class answer, when a computer can't be sure about the student's. The student then compares the two.
  | { kind: "open"; prompt: string; starter?: string; sample?: string; needs: string[]; share?: number; min: number; mistake?: string; compare?: string; typing?: boolean; vocab?: VocabNeeds };

const shuffle = <T,>(items: T[]): T[] => {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};
const unquote = (s: string) => s.trim().replace(/^['‘"“](.*)['’"”]$/s, "$1").trim();

// One answer only: not "A / B", not a note in brackets, not a teacher's explanation.
const singleAnswer = (a: string) => !!a && !/[()/|→\n—;…]|\.\.\.|\bor\b/.test(a);
const wordCount = (s: string) => plainWords(s).length;

function correct(question: string, answer: string, maxWords = 16): SoloTask | null {
  // Two people talking: only the reply has the mistake.
  const talk = /^(.*['’”"])\s*[—–-]\s*(['‘“"].*)$/.exec(question.trim());
  if (talk) {
    const reply = correct(talk[2], answer, maxWords);
    return reply && reply.kind === "type" ? { ...reply, prompt: `Correct the reply to ${talk[1]}` } : null;
  }
  const start = unquote(question.replace(/^[^'‘"“:]{0,40}:\s*(?=['‘"“])/, ""));
  const a = plainWords(answer), s = plainWords(start);
  if (!singleAnswer(answer) || a.length < 2 || a.length > maxWords || Math.abs(a.length - s.length) > 4) return null;
  if (a.filter(w => s.includes(w)).length < a.length * 0.5 || start.toLowerCase() === answer.toLowerCase()) return null;
  return { kind: "type", prompt: "Correct this sentence.", accepted: [answer], start, long: true };
}

// ── Sentences from notes: 'she / call / her mum' → She didn't call her mum. ──
const LITTLE = new Set("a an the i you he she it we they me him her us them my your his its our their this that these those am is are was were be been being do does did have has had having not no than more most by if to who which that whose where when while and but of in on at for from with about as there".split(" "));
export const TOPIC_LABEL = new Map(TOPIC_OPTIONS.map(t => [t.value as string, t.label as string]));

// What to do with the notes, like "Past Simple: negative". In class the lock shows this before the question.
function rewriteLabel(q: QuestionData): string {
  const tag = (q.transform ?? "").replace(/^tense-/, "").replace(/-(select|form)$/, "").replace(/-/g, " ").trim();
  const form = q.form && q.form !== "positive" ? q.form : "";
  const plain = /^(negative|question|affirmative|positive)$/.test(tag);
  const base = plain ? `${TOPIC_LABEL.get(q.sourceTopic ?? "") ?? ""}: ${tag}` : tag.charAt(0).toUpperCase() + tag.slice(1);
  return form && !tag.includes(form) ? `${base}: ${form}` : base;
}

function rewrite(q: QuestionData, question: string, answer: string): SoloTask | null {
  const n = wordCount(answer);
  if (!singleAnswer(answer) || n < 3 || n > 12) return null;
  const label = rewriteLabel(q), given = plainWords(question.replace(/\//g, " ")), said = plainWords(answer);
  const known = plainWords(`${label} ${TOPIC_LABEL.get(q.sourceTopic ?? "") ?? ""}`);
  const base = (w: string) => w.replace(/(n't|'s|'re|'ll|'ve|'m|'d)$/, "");
  // Words the student can't guess from the notes: one becomes a hint, more than one and the question isn't used.
  const hidden = [...new Set(said.flatMap(w => w === "won't" ? ["will"] : w === "can't" || w === "cannot" ? ["can"] : /'ll$/.test(w) ? [base(w), "will"] : [base(w)]))]
    .filter(w => !LITTLE.has(w) && !given.some(g => near(g, w)) && !known.includes(w)
      && !(w === "will" && /future|will|first conditional/i.test(label)) && !(w === "would" && /second|third|conditional|would/i.test(label)));
  if (hidden.length > 2) return null;
  // Who it is about, when the notes don't say: 'close the door' → Could I close the door?
  const who = [...new Set(said.map(base))].filter(w => /^(i|you|we|they|he|she)$/.test(w) && !given.some(g => near(g, w)));
  const use = [...who.slice(0, 1).map(w => w === "i" ? "I" : w), ...hidden];
  const cues = use.length ? [`Use ${use.map(w => `“${w}”`).join(" and ")}.`] : [];
  if (/passive/i.test(label)) cues.push(said.includes("by") ? "Say who or what did it, with “by”." : "Don't say who did it.");
  const past = said.some(w => PAST.has(base(w)) || w === "didn't" || (/ed$/.test(w) && !given.includes(w))) && !said.some(w => /^(have|has|is|are|am|be|been|get|gets)$/.test(base(w)));
  if (past && !/past|perfect|reported|conditional|would|used to|irregular|wish/i.test(`${label} ${TOPIC_LABEL.get(q.sourceTopic ?? "") ?? ""}`) && !/yesterday|last |ago|in \d{4}|when /i.test(question)) cues.push("Talk about the past.");
  return { kind: "type", prompt: question, accepted: bothOrders(answer), long: true, label, cue: cues.join(" ") || undefined };
}

// "If it rains, we'll stay." and "We'll stay if it rains." are the same answer.
function bothOrders(answer: string): string[] {
  const s = answer.replace(/[.!?]$/, "");
  const front = /^(if|unless|when|because|although|while|since|as soon as|before|after) ([^,]+), (.+)$/i.exec(s);
  if (front) return [answer, `${front[3]} ${front[1]} ${front[2]}`];
  const back = /^([^,?]+?),? (if|unless|because|although|while|as soon as) (.+)$/i.exec(s);
  return back && !answer.endsWith("?") ? [answer, `${back[2]} ${back[3]}, ${back[1]}`] : [answer];
}

const firstLetters = (a: string) => a.split(" ").map(w => w.length < 2 ? w : w[0] + w.slice(1).replace(/[A-Za-z]/g, " _")).join("   ");

function blank(prompt: string, raw: string): SoloTask | null {
  const accepted = raw.replace(/…/g, " ").split("/").map(a => a.trim().replace(/\s+/g, " ")).filter(Boolean);
  if (accepted.length === 0 || accepted.some(a => !/^[A-Za-z][A-Za-z' -]*$/.test(a) || wordCount(a) > 4)) return null;
  // "(go)" or "(is/are)" in the sentence already tells the student which word it is.
  return { kind: "type", prompt, accepted, long: false, cue: /\([^)]+\)/.test(prompt) ? undefined : firstLetters(accepted[0]) };
}

// "Use 'just' or 'already' in…": the student has to use one of the words in quotes.
function speakingTask(prompt: string): SoloTask {
  const m = /\b(?:with|using|use|include)\b([^.?]*)/i.exec(prompt);
  const needs = m && !/^correct/i.test(prompt) ? [...m[1].matchAll(/['‘“"]([A-Za-z][^'’”"]*(?:['’](?:s|t|re|ll|ve|d|m)\b[^'’”"]*)*)['’”"]/g)].map(x => x[1].replace(/[…_.]+|\.\.\./g, " ").trim()).filter(p => p && wordCount(p) <= 4 && !/[/+]/.test(p)) : [];
  const mistake = /^correct\b[^:]*:\s*['‘“"](.+)['’”"]\.?$/i.exec(prompt)?.[1];
  return { kind: "open", prompt, needs, min: mistake ? Math.min(4, wordCount(mistake)) : 4, mistake };
}

const NOT_WORDS = /\([^)]*\)|[…_]+|\.\.\./g;
function minefieldTask(col: string, row: string): SoloTask {
  const needs = plainWords(`${col} ${row}`.replace(NOT_WORDS, " ").replace(/\b\w+(\/\w+)+\b/g, " ")).filter(w => w.length > 1 || w === "i");
  return { kind: "open", prompt: `${col} + ${row}`, needs: [...new Set(needs)], share: 0.5, min: 4 };
}

// Short questions with only one right answer: one of two things in the question ("before or after?"), yes or no,
// or a form of a word ("Comparative of 'tall'?").
function clearAnswers(question: string, answer: string): string[] | null {
  const short = answer.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
  if (!/[a-z0-9]/i.test(short) || /…|\+|\.\./.test(short)) return null;
  const yesNo = short.match(/^(yes|no)\b/i)?.[1];
  if (yesNo && !/answer '|reply|respond/i.test(question) && /^('|do|does|did|is|are|was|were|can|has|have|would|will)\b|\?$/i.test(question) && !/ or /.test(question)) return [short, yesNo];
  // "was/were writing" is two answers: was writing, were writing.
  const shared = short.match(/^(\S+\/\S+) (.+)$/);
  const options = shared ? shared[1].split("/").map(w => `${w} ${shared[2]}`) : short.split(/\s*\/\s*/);
  const asked = ` ${plainWords(question).join(" ")} `;
  if (/ or /i.test(question) && options.length === 1 && asked.includes(` ${plainWords(short).join(" ")} `)) return [short];
  const form = /→\s*(\?|\w+\?)|\b(comparative|superlative|plural|adverb|short form|past participle|past simple|past form|regular past|noun|adjective) (of|for|form)\b|^(regular|irregular) past\b|\b(past|perfect|continuous|possessive) of\b|^tag for\b|\b(day|month|season|number) (after|before)\b/i;
  return form.test(question) && options.every(o => wordCount(o) <= 4) ? options.flatMap(o => (/^(the|I|you|he|she|it|we|they) /i.test(o) ? [o, o.replace(/^\S+ /, "")] : [o])) : null;
}

// Hot Potato's own questions. Many have one clear answer to type. The others are free, or the class answer is an
// explanation: then the student types an answer and compares it, as the class does with the answer on the screen.
function quickQuestion(question: string, answer: string): SoloTask {
  const free = /^\(free/i.test(answer);
  if (!free) {
    const gap = (question.match(/___/g) ?? []).length === 1 ? blank(question, answer) : null;
    if (gap) return gap;
    if (/^(fix|correct)|fix it\.?$/i.test(question)) {
      const fixed = correct(question.replace(/\s*[-–—]\s*fix it\.?$/i, ""), answer, 14);
      if (fixed) return fixed;
    }
    if (/^(make (it )?(a |the )?(question|negative)|negative|question)\b[^:]*:/i.test(question) && singleAnswer(answer) && wordCount(answer) >= 3 && wordCount(answer) <= 8) return { kind: "type", prompt: question, accepted: [answer], long: true };
    const clear = clearAnswers(question, answer);
    if (clear) return { kind: "type", prompt: question, accepted: clear, long: false };
    return { kind: "open", prompt: question, needs: [], min: 1, compare: answer, typing: true };
  }
  const sample = answer.replace(/^\(free( answer)?\s*[—–:-]*\s*/i, "").replace(/\)$/, "").trim();
  return { kind: "open", prompt: question, needs: [], min: /\bsentence\b/i.test(question) ? 4 : 1, sample: sample || undefined, typing: true };
}

const FOR_TWO = /partner|classmate|role-?play|your (group|team|teacher)|in (pairs|groups)|each other/i;

export function soloTask(q: QuestionData): SoloTask | null {
  const question = String(q.question ?? ""), answer = String(q.answer ?? "").trim();
  if (!question) return null;
  // Tasks for two people don't work alone.
  if (q.type === "speaking task") return FOR_TWO.test(question) ? null : speakingTask(question);
  if (q.type === "open prompt") return FOR_TWO.test(question) ? null : { kind: "open", prompt: question, needs: [], min: 4 };
  if (q.type === "minefield") return minefieldTask(question, q.task ?? "");
  if (!answer) return null;
  switch (q.type) {
    case "choose correct grammar": {
      const p = parseChoices(q);
      return p && { kind: "choose", ...p };
    }
    case "correct grammar mistakes": return correct(question, answer);
    case "rewrite sentences": return rewrite(q, question, answer);
    case "finish the sentence": return { kind: "open", prompt: `${question} …`, starter: question, sample: `${question} ${answer}`, needs: [], min: 1 };
    case "use vocabulary in a sentence": return { kind: "open", prompt: question, sample: answer, needs: [], min: vocabMin(answer), vocab: vocabNeeds(question, answer) };
    case "fill in the blank": return blank(question, answer);
    case "quick question": return quickQuestion(question, answer);
    default: return null;
  }
}

export type SoloPoolGame = "battleship" | "vault" | "castle" | "hill" | "hotpotato" | "minefield" | "zombie" | "cards" | "orderup" | "rocket" | "bounty" | "spy" | "hotseat" | "relay";

type Grid = { colLabels: string[]; rowLabels: string[] };
type Entry = {
  questions?: QuestionData[];
  halfSentences?: { starter: string; hint?: string; exampleCompletion: string }[];
  hotPotatoPrompts?: QuestionData[];
  hotSeatWords?: { word: string }[];
  spyRounds?: QuestionData[];
  cardTasks?: { task: string }[];
  minefieldGrid?: Grid | Grid[];
};

// Every topic gets an equal share, so one big topic can't crowd out the others.
const mix = <T,>(buckets: T[][]): T[] => {
  const left = buckets.map(shuffle), out: T[] = [];
  while (left.some(b => b.length > 0)) shuffle(left).forEach(b => { const next = b.pop(); if (next) out.push(next); });
  return out;
};

const TYPES: Record<Exclude<SoloPoolGame, "minefield" | "orderup" | "bounty" | "spy" | "hotseat" | "relay">, string[]> = {
  battleship: ["correct grammar mistakes"],
  vault: ["rewrite sentences"],
  castle: ["choose correct grammar", "correct grammar mistakes", "fill in the blank", "speaking task"],
  hill: ["fill in the blank"],
  hotpotato: ["quick question"],
  zombie: ["finish the sentence", "speaking task", "open prompt"],
  cards: ["speaking task"],
  rocket: ["use vocabulary in a sentence"],
};

export async function getSoloPool(game: SoloPoolGame, topicIds: string[]): Promise<QuestionData[]> {
  const library = await loadTopicLibrary() as unknown as Record<string, Entry>;
  // The classroom board of each topic: 25 squares, row by row. The words change every round, like in class.
  if (game === "minefield") {
    const boards = topicIds.flatMap(id => [library[id]?.minefieldGrid ?? []].flat().map(g => ({ id, g }))).filter(b => b.g.colLabels?.length === 5 && b.g.rowLabels?.length === 5);
    return shuffle(boards).flatMap(b => b.g.rowLabels.flatMap(row => b.g.colLabels.map(col => ({ type: "minefield", question: col, task: row, sourceTopic: b.id }))));
  }
  // What the class gets: the topics' words, and their grammar points with an example sentence.
  if (game === "orderup") return mix(topicIds.map(id => [
    ...(library[id]?.questions ?? []).filter(q => q.type === "rewrite sentences" && q.transform),
    ...(library[id]?.hotSeatWords ?? []).filter(w => orderWords(w.word) !== null).map(w => ({ word: w.word }) as QuestionData),
  ].map(q => ({ ...q, sourceTopic: id }))));
  // All rounds of the topics, with what the computer players say. The game plays the first few and takes its list of topics to guess from the rest.
  if (game === "spy") {
    const { SPY_TALKS } = await import("../data/spyTalks");
    return mix(topicIds.map(id => (library[id]?.spyRounds ?? []).flatMap(r => {
      const talks = SPY_TALKS[id]?.[r.crewmateTopic ?? ""];
      return talks ? [{ ...r, talks, type: "speaking task", question: r.crewmatePrompt, spySourceTopic: id, sourceTopic: id }] : [];
    })));
  }
  // The topics' words that have hints. Grammar labels ("gerund as subject") have none: nobody could guess them.
  if (game === "hotseat") {
    const { HOT_SEAT_CLUES } = await import("../data/hotSeatClues");
    const seen = new Set<string>();
    return mix(topicIds.map(id => (library[id]?.hotSeatWords ?? []).flatMap(({ word }): QuestionData[] => {
      const key = word.toLowerCase(), clues = HOT_SEAT_CLUES[key];
      if (!clues || seen.has(key)) return [];
      seen.add(key);
      return [{ type: "hot seat", word, question: clues[0], hint: clues[1], answer: word, sourceTopic: id }];
    })));
  }
  // The same words, each with the yes/no questions of its topic.
  if (game === "relay") {
    const [{ HOT_SEAT_CLUES }, { RELAY_QUESTIONS }] = await Promise.all([import("../data/hotSeatClues"), import("../data/relayQuestions")]);
    return mix(topicIds.map(id => {
      const relay = (RELAY_QUESTIONS[id] ?? []).map(([text, yes]) => ({ text, yes: new Set(yes.toLowerCase().split(";")) }));
      const words = new Map((library[id]?.hotSeatWords ?? []).map(({ word }) => [word.toLowerCase(), word]));
      return relay.length === 0 ? [] : [...words].flatMap(([key, word]): QuestionData[] => {
        const clues = HOT_SEAT_CLUES[key];
        return clues ? [{ type: "hot seat", word, question: clues[0], hint: clues[1], answer: word, sourceTopic: id, relay } as QuestionData] : [];
      });
    }));
  }
  // The words, and the wrong sentences the computer players write.
  if (game === "bounty") return poolOf(topicIds, ["use vocabulary in a sentence", "correct grammar mistakes"]);
  // With theme topics only, every hill is a speaking move ("Give your opinion: ..."), as in class.
  const themes = topicIds.every(id => TOPIC_OPTIONS.find(t => t.value === id)?.focus === "theme");
  return poolOf(topicIds, game === "hill" && themes ? ["speaking task"] : TYPES[game]);
}

export async function poolOf(topicIds: string[], types: string[]): Promise<QuestionData[]> {
  const library = await loadTopicLibrary() as unknown as Record<string, Entry>;
  return mix(topicIds.map(id => {
    const e = library[id];
    if (!e) return [];
    const all: QuestionData[] = [
      ...(e.questions ?? []),
      ...(e.halfSentences ?? []).map(h => ({ type: "finish the sentence", question: h.starter, answer: h.exampleCompletion, hint: h.hint })),
      ...(e.cardTasks ?? []).map(t => ({ type: "speaking task", question: t.task })),
      ...(e.hotPotatoPrompts ?? []).map(p => ({ type: "quick question", question: p.prompt, answer: p.answer, prompt: p.prompt, spanish: p.spanish })),
      ...(e.spyRounds ?? []).map(r => ({ type: "open prompt", question: r.crewmatePrompt, crewmateTopic: r.crewmateTopic })),
    ];
    return all.map(q => ({ ...q, sourceTopic: id })).filter(q => types.includes(q.type ?? "") && soloTask(q) !== null);
  }));
}
