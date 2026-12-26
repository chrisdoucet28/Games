// Decides if a typed or spoken answer means the same as the expected one. Capitals, punctuation, short forms
// (don't / do not) and British or American spelling never make an answer wrong.
const SHORT: Record<string, string[]> = {
  "won't": ["will not"], "can't": ["can not"], cannot: ["can not"], "shan't": ["shall not"], "let's": ["let us"],
  oclock: ["o'clock"], dont: ["do not"], doesnt: ["does not"], didnt: ["did not"], isnt: ["is not"], arent: ["are not"], wasnt: ["was not"], werent: ["were not"],
  havent: ["have not"], hasnt: ["has not"], hadnt: ["had not"], wont: ["will not"], cant: ["can not"], couldnt: ["could not"], shouldnt: ["should not"], wouldnt: ["would not"], mustnt: ["must not"],
  im: ["i am"], ive: ["i have"], theyre: ["they are"], youre: ["you are"], youve: ["you have"], hes: ["he is", "he has"], shes: ["she is", "she has"], its: ["its", "it is", "it has"], thats: ["that is"], whats: ["what is"],
};
const NUMBERS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const AMERICAN: Record<string, string> = { color: "colour", colors: "colours", favorite: "favourite", favorites: "favourites", neighbor: "neighbour", neighbors: "neighbours", neighborhood: "neighbourhood", behavior: "behaviour", center: "centre", theater: "theatre", traveling: "travelling", traveled: "travelled", canceled: "cancelled", gray: "grey", program: "programme", mom: "mum" };

export const plainWords = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/(\d),(?=\d{3})/g, "$1").replace(/[‘’`´]/g, "'").replace(/[-–—]/g, " ").replace(/[^a-z0-9' ]+/g, " ").split(/\s+/).map(w => w.replace(/^'+|'+$/g, "")).filter(Boolean);

function readings(word: string): string[] {
  if (SHORT[word]) return SHORT[word];
  if (/^\d+$/.test(word) && NUMBERS[+word]) return [NUMBERS[+word]];
  const m = /^(.+)('s|'d|n't|'re|'ll|'ve|'m)$/.exec(word);
  if (m) switch (m[2]) {
    case "n't": return [`${m[1]} not`];
    case "'re": return [`${m[1]} are`];
    case "'ll": return [`${m[1]} will`];
    case "'ve": return [`${m[1]} have`];
    case "'m": return [`${m[1]} am`];
    case "'d": return [`${m[1]} would`, `${m[1]} had`];
    default: return [`${m[1]} is`, `${m[1]} has`, `${m[1]}s`];
  }
  return [(AMERICAN[word] ?? word).replace(/is(e|es|ed|ing|ation)$/, "iz$1")];
}

// Every way to read the sentence with its short forms written out.
function allReadings(s: string): Set<string> {
  let out = [""];
  for (const w of plainWords(s)) out = readings(w).flatMap(r => out.map(o => `${o} ${r}`)).slice(0, 64);
  return new Set(out.map(o => o.trim()));
}

// The sentence with its short forms written out: don't → do not.
export const writtenOut = (s: string): string => [...allReadings(s)][0] ?? "";

const strict = (s: string) => s.toLowerCase().replace(/[‘’`´]/g, "'").replace(/\s+/g, " ").trim().replace(/^'|[.!?']+$/g, "");

function same(a: string, b: string): boolean {
  const left = allReadings(a);
  return [...allReadings(b)].some(r => left.has(r));
}

function wordsApart(a: string[], b: string[]): number {
  let row = b.map((_, j) => j + 1);
  row.unshift(0);
  a.forEach((w, i) => {
    const next = [i + 1];
    b.forEach((v, j) => next.push(Math.min(row[j + 1] + 1, next[j] + 1, row[j] + (w === v ? 0 : 1))));
    row = next;
  });
  return row[b.length];
}

export const lettersApart = (a: string, b: string) => wordsApart([...a], [...b]);

export type Verdict = "right" | "near" | "wrong";

// `mistake` is the sentence the student had to correct.
export function checkTyped(typed: string, accepted: string[], mistake?: string): Verdict {
  if (plainWords(typed).length === 0) return "wrong";
  // When the mistake is only a short form or an apostrophe, being relaxed about those would accept it.
  const picky = mistake !== undefined && accepted.some(a => same(a, mistake));
  if (accepted.some(a => picky ? strict(a) === strict(typed) : same(a, typed))) return "right";
  const longest = Math.max(...accepted.map(a => plainWords(a).length));
  if (longest === 1) return accepted.some(a => { const [x, y] = [plainWords(a)[0], plainWords(typed)[0]]; return x.length > 4 && plainWords(typed).length === 1 && wordsApart([...x], [...y]) === 1; }) ? "near" : "wrong";
  const sorted = (s: string) => plainWords(s).sort().join(" ");
  return accepted.some(a => wordsApart(plainWords(a), plainWords(typed)) <= 1 || sorted(a) === sorted(typed)) ? "near" : "wrong";
}

// Spoken or free sentences. Nobody can mark the grammar here, so this only checks that the student used the
// words they were given and said enough. Returns what is missing, or null.
export function checkOpen(text: string, task: { starter?: string; needs: string[]; share?: number; min: number; mistake?: string }): string | null {
  if (task.mistake && plainWords(text).join(" ").includes(plainWords(task.mistake).join(" "))) return "That still has the mistake.";
  const said = [...allReadings(text)][0]?.split(" ") ?? [];
  const has = (phrase: string) => plainWords(phrase).flatMap(w => readings(w)[0].split(" ")).every(w => said.includes(w));
  // Pressing the same words again and again isn't a sentence.
  let count = task.starter ? said.filter(Boolean).length : new Set(said.filter(Boolean)).size;
  if (task.starter) {
    const start = plainWords(task.starter).flatMap(w => readings(w)[0].split(" "));
    const repeated = start.filter((w, i) => said.slice(Math.max(0, i - 2), i + 3).includes(w)).length;
    if (repeated >= start.length * 0.6) count -= start.length;
  }
  if (count < task.min) return task.starter ? "Now finish the sentence." : "Say a bit more. Make a full sentence.";
  if (task.needs.length > 0) {
    const found = task.needs.filter(has).length;
    if (found < Math.max(1, Math.floor(task.needs.length * (task.share ?? 0)))) return task.share ? "Use the words from the top and the side." : `Use ${task.needs.slice(0, 3).map(n => `“${n}”`).join(" or ")}.`;
  }
  return null;
}
