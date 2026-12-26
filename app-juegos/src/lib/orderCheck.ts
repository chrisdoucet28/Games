import type { OrderUpTicketItem } from "./liveSession";
import { plainWords, writtenOut } from "./answerCheck";
import { PAST, sameWord } from "./wordForms";

// Order Up alone: does the student's sentence have everything on the order? In class the teacher decides.
// Here only what a computer can see for sure is checked: the words, "not" or "?", and the key words of a
// grammar point (GRAMMAR below). Nothing here marks the grammar of the whole sentence.

// Some words in the lists are grammar notes for the teacher ("because + clause", "so vs such"). These
// can't be asked for as a word, or are a mistake on purpose, so a student alone never gets them.
const NOT_A_WORD = / vs |mistake\)|missing|starts a|joins two|starting a|reference|stative|unfinished|own object|no article|^in prison|^the prison|^to buy|\(general|unique|superlatives/i;
const GRAMMAR_TERM = /^(gerund|noun|adjective|adverb|clause|duration|verb|infinitive|continuous|simple|past|participle|ing|transport|clock|time)$/;
// "hand in your notice": my, his or her notice is fine too.
const OWNER = new Set(["your", "my", "his", "her", "their", "our"]);

// The words a sentence needs for this label; each one is a list of choices ("at/in"). Null = don't use it.
export function orderWords(label: string): string[][] | null {
  if (NOT_A_WORD.test(label)) return null;
  const [first, ...rest] = label.replace(/\([^)]*\)/g, " ").split("+");
  const after = rest.join(" ").split(/[\s-]+/).filter(w => w && !GRAMMAR_TERM.test(w.toLowerCase()));
  const words = `${first} ${after.join(" ")}`.replace(/…|\.{2,}/g, " ").trim().split(/\s+/).filter(Boolean)
    .map(w => w.split("/").flatMap(x => { const p = plainWords(x); return p.length ? [p.join(" ")] : []; })).filter(w => w.length > 0);
  return words.length > 0 ? words : null;
}

export const has = (said: string[], written: string[], need: string, exact: boolean) => OWNER.has(need)
  ? written.some(w => OWNER.has(w))
  : need.split(" ").every(part => said.includes(part) || (!exact && (written.some(w => sameWord(w, part)) || writtenOut(part).split(" ").every(p => written.some(w => sameWord(w, p))))));

const NOT = /\b(not|never|no|nobody|nothing|none|nowhere|neither|nor|cannot)\b|n't\b/;

// The key words of a grammar point, all found in every example of that point in topics.ts.
const GRAMMAR: [RegExp, RegExp][] = [
  [/^unless-clause$/, /\bunless\b/],
  [/^(first|second|zero)-conditional$|^mixed-conditional$/, /\b(if|unless|when|had|were|should)\b/],
  [/^zero-conditional-when$/, /\bwhen\b/],
  [/^third-conditional$/, /\b(if|had)\b/],
  [/^third-conditional-but-for$/, /\bbut for\b/],
  [/^wish-if-only$/, /\b(wish|wishes|wished|if only)\b/],
  [/^reason-because$|^join-reason$/, /\b(because|since|as|due to|owing to|considering|seeing)\b/],
  [/^reason-so$/, /\bso\b/],
  [/^contrast-clause$/, /\b(although|though|while|whereas|but)\b/],
  [/^despite/, /\b(despite|in spite of)\b/],
  [/^however-connector$/, /\b(however|nevertheless|nonetheless|even so)\b/],
  [/^yet-contrast$/, /\byet\b/],
  [/^personality-contrast-but$/, /\bbut\b/],
  [/^so-that-emphasis$/, /\bso\b.*\bthat\b/],
  [/^so-neither$/, /\b(so|neither|nor)\b/],
  [/^there-is-are$/, /\bthere('s)?\b/],
  [/^too-much-many$/, /\btoo\b/],
  [/^(enough)$/, /\benough\b/],
  [/^much-many$/, /\b(much|many)\b/],
  [/^a-lot-of$/, /\b(a lot of|lots of)\b/],
  [/^equative-as-as$|^non-equative-not-as-as$/, /\bas\b.*\bas\b/],
  [/^non-equative-less-than$/, /\bless\b/],
  [/^(be-used-to|used-to-past|tense-used-to|get-used-to-.*)$/, /\bused? to\b/],
  [/^possessive-whose$/, /\bwhose\b/],
  [/^how-many-question$/, /\bhow many\b/],
  [/^what-colour-question$/, /\bwhat colou?r\b/],
  [/^suggestion-lets$/, /\blet's\b|\blet us\b/],
  [/^suggestion-shall-we$/, /\bshall\b/],
  [/^future-perfect$/, /\b(will|won't)\b|'ll\b/],
  [/^passive-future/, /\b(will|won't)\b|'ll\b/],
  [/^future-will-instant$/, /\b(will|won't)\b|'ll\b/],
  [/^future-going-to$/, /\bgoing to\b/],
  [/(?<!embedded)-question$|^question|^permission-|^question-tag$|^excuse-why-question$/, /\?/],
];

export const grammarSeen = (tag: string, sentence: string): boolean => {
  const text = sentence.toLowerCase().replace(/[‘’`´]/g, "'");
  if (tag === "negative") return NOT.test(text);
  if (tag === "question") return text.includes("?");
  if (tag === "positive") return !/\bnot\b|n't\b|\?/.test(text);
  return GRAMMAR.every(([t, needs]) => !t.test(tag) || needs.test(text));
};

// What is still missing from the order, in words for the student, or null when everything is there.
export function checkOrder(sentence: string, items: OrderUpTicketItem[]): string | null {
  const said = plainWords(sentence), written = writtenOut(sentence).split(" ");
  const vocab = items.flatMap(i => (i.kind === "vocab" ? [i.word] : []));
  const alone = items.length === vocab.length;
  for (const word of vocab) {
    // "went" on its own asks for "went", not "go".
    const exact = alone && PAST.has(word.toLowerCase());
    if (!(orderWords(word) ?? []).every(choices => choices.some(c => has(said, written, c, exact)))) return `Use “${word}” in your sentence.`;
  }
  for (const item of items) {
    if (item.kind !== "grammar" || grammarSeen(item.transform, sentence)) continue;
    if (item.transform === "negative") return "This customer wants a negative sentence. Use “not” or “n't”.";
    if (item.transform === "question") return "This customer wants a question. Finish it with a question mark.";
    if (item.transform === "positive") return "This customer wants a normal sentence, not a negative or a question.";
    return `The sentence needs this too: ${item.label}.`;
  }
  const given = vocab.reduce((n, w) => n + (orderWords(w)?.length ?? 0), 0);
  return new Set(said).size < Math.max(3, given + 2) ? "Say a bit more. Make a full sentence." : null;
}
