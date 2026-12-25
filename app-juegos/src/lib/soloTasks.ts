import type { QuestionData } from "../types";
import { parseChoices } from "../hooks/useMoleGame";
import { loadTopicLibrary } from "../data/loadTopicLibrary";
import { TOPIC_OPTIONS } from "../data/topicOptions";
import { plainWords } from "./answerCheck";

// The questions for the solo versions of the classroom games. The student does what the class does:
// types the word or the sentence, or says their own sentence. Nobody is there to judge, so a typed question
// is only used when it has one clear answer, and gets a hint when the right word isn't obvious.
export type SoloTask =
  | { kind: "choose"; prompt: string; choices: string[]; correctIdx: number }
  // `start` is already in the box: the sentence with the mistake.
  | { kind: "type"; prompt: string; accepted: string[]; start?: string; long: boolean; label?: string; cue?: string }
  // Spoken or typed freely. `needs` are words to use; see checkOpen for what can and can't be checked.
  | { kind: "open"; prompt: string; starter?: string; sample?: string; needs: string[]; share?: number; min: number; mistake?: string };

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
const IRREGULAR = "be am is are was were been being|have has had having|do does did done|go goes went gone|get got gotten|make made|take took taken|come came|see saw seen|know knew known|think thought|give gave given|find found|tell told|say said|leave left|feel felt|bring brought|buy bought|begin began begun|keep kept|hold held|write wrote written|stand stood|hear heard|meet met|run ran|pay paid|sit sat|speak spoke spoken|lie lay lain|lead led|grow grew grown|lose lost|fall fell fallen|send sent|build built|understand understood|draw drew drawn|break broke broken|spend spent|rise rose risen|drive drove driven|wear wore worn|choose chose chosen|eat ate eaten|drink drank drunk|sleep slept|teach taught|catch caught|fly flew flown|forget forgot forgotten|sing sang sung|swim swam swum|win won|sell sold|steal stole stolen|throw threw thrown|wake woke woken|hide hid hidden|ride rode ridden|shake shook shaken|bite bit bitten|blow blew blown|fight fought|freeze froze frozen|hang hung|learn learnt|light lit|mean meant|ring rang rung|seek sought|shoot shot|show shown|shine shone|sink sank sunk|stick stuck|sweep swept|swear swore sworn|tear tore torn|deal dealt|dream dreamt|burn burnt|feed fed|bend bent|lend lent|good better best|bad worse worst|far further furthest|I me my mine|he him his|she her hers|we us our|they them their|many much more most|little less least".split("|").map(l => l.toLowerCase().split(" "));
const LEMMA = new Map(IRREGULAR.flatMap(l => l.map(w => [w, l[0]] as const)));
const PAST = new Set(IRREGULAR.slice(0, 85).flatMap(l => l.slice(1)).filter(w => !/ing$|^(am|is|are|been|has|does|goes|done|gone|seen|known|taken|given|written|spoken|broken|driven|chosen|eaten|stolen|worn|shown|flown|grown|fallen|drawn|thrown)$/.test(w)));
const LITTLE = new Set("a an the i you he she it we they me him her us them my your his its our their this that these those am is are was were be been being do does did have has had having not no than more most by if to who which that whose where when while and but of in on at for from with about as there".split(" "));
const stem = (w: string) => {
  const s = (LEMMA.get(w) ?? w).replace(/(ies|ied|ier|iest|ily)$/, "y").replace(/(ing|ed|es|er|est|ly|s|e|d)$/, "").replace(/([bdglmnprt])\1$/, "$1");
  return s.length < 2 ? w : s;
};
const near = (a: string, b: string) => { const [x, y] = [stem(a), stem(b)]; return x === y || (Math.min(x.length, y.length) >= 3 && Math.abs(x.length - y.length) <= 3 && (x.startsWith(y) || y.startsWith(x))); };
const TOPIC_LABEL = new Map(TOPIC_OPTIONS.map(t => [t.value as string, t.label as string]));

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

export function soloTask(q: QuestionData): SoloTask | null {
  const question = String(q.question ?? ""), answer = String(q.answer ?? "").trim();
  if (!question) return null;
  // Tasks for two people don't work alone.
  if (q.type === "speaking task") return /partner|classmate|role-?play|your (group|team|teacher)|in (pairs|groups)|each other/i.test(question) ? null : speakingTask(question);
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
    case "fill in the blank": return blank(question, answer);
    case "quick question": {
      if (question.includes("___")) return (question.match(/___/g) ?? []).length === 1 ? blank(question, answer) : null;
      if (/^(fix|correct)/i.test(question)) return correct(question, answer, 8);
      if (/^(make (it )?(a |the )?(question|negative)|negative|question)\b[^:]*:/i.test(question) && singleAnswer(answer) && wordCount(answer) >= 3 && wordCount(answer) <= 8) return { kind: "type", prompt: question, accepted: [answer], long: true };
      return null;
    }
    default: return null;
  }
}

export type SoloPoolGame = "battleship" | "vault" | "castle" | "hill" | "hotpotato" | "minefield" | "zombie" | "cards" | "orderup";

type Grid = { colLabels: string[]; rowLabels: string[] };
type Entry = {
  questions?: QuestionData[];
  halfSentences?: { starter: string; hint?: string; exampleCompletion: string }[];
  hotPotatoPrompts?: QuestionData[];
  cardTasks?: { task: string }[];
  minefieldGrid?: Grid | Grid[];
};

// Every topic gets an equal share, so one big topic can't crowd out the others.
const mix = <T,>(buckets: T[][]): T[] => {
  const left = buckets.map(shuffle), out: T[] = [];
  while (left.some(b => b.length > 0)) shuffle(left).forEach(b => { const next = b.pop(); if (next) out.push(next); });
  return out;
};

const TYPES: Record<Exclude<SoloPoolGame, "minefield">, string[]> = {
  battleship: ["correct grammar mistakes"],
  vault: ["rewrite sentences"],
  castle: ["choose correct grammar", "correct grammar mistakes", "fill in the blank", "speaking task"],
  hill: ["fill in the blank"],
  hotpotato: ["quick question"],
  zombie: ["finish the sentence", "speaking task"],
  cards: ["speaking task"],
  orderup: ["rewrite sentences"],
};

export async function getSoloPool(game: SoloPoolGame, topicIds: string[]): Promise<QuestionData[]> {
  const library = await loadTopicLibrary() as unknown as Record<string, Entry>;
  // One classroom board, chosen from the student's topics: 25 squares, row by row.
  if (game === "minefield") {
    const boards = topicIds.flatMap(id => [library[id]?.minefieldGrid ?? []].flat().map(g => ({ id, g }))).filter(b => b.g.colLabels?.length === 5 && b.g.rowLabels?.length === 5);
    const board = shuffle(boards)[0];
    return board ? board.g.rowLabels.flatMap(row => board.g.colLabels.map(col => ({ type: "minefield", question: col, task: row, sourceTopic: board.id }))) : [];
  }
  return mix(topicIds.map(id => {
    const e = library[id];
    if (!e) return [];
    const all: QuestionData[] = [
      ...(e.questions ?? []),
      ...(e.halfSentences ?? []).map(h => ({ type: "finish the sentence", question: h.starter, answer: h.exampleCompletion, hint: h.hint })),
      ...(e.cardTasks ?? []).map(t => ({ type: "speaking task", question: t.task })),
      // Some topics have few quick questions with one clear answer, so their gap-fills join them.
      ...(e.hotPotatoPrompts ?? []).map(p => ({ type: "quick question", question: p.prompt, answer: p.answer, prompt: p.prompt, spanish: p.spanish })),
      ...(game === "hotpotato" ? (e.questions ?? []).filter(q => q.type === "fill in the blank" || q.type === "choose correct grammar").map(q => ({ ...q, type: "quick question", prompt: q.question })) : []),
    ];
    return all.map(q => ({ ...q, sourceTopic: id })).filter(q => TYPES[game].includes(q.type ?? "") && soloTask(q) !== null);
  }));
}
