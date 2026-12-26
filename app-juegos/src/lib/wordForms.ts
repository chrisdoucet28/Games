// Which words are forms of the same word: go / went / going, happy / happier.
const IRREGULAR = "be am is are was were been being|have has had having|do does did done|go goes went gone|get got gotten|make made|take took taken|come came|see saw seen|know knew known|think thought|give gave given|find found|tell told|say said|leave left|feel felt|bring brought|buy bought|begin began begun|keep kept|hold held|write wrote written|stand stood|hear heard|meet met|run ran|pay paid|sit sat|speak spoke spoken|lie lay lain|lead led|grow grew grown|lose lost|fall fell fallen|send sent|build built|understand understood|draw drew drawn|break broke broken|spend spent|rise rose risen|drive drove driven|wear wore worn|choose chose chosen|eat ate eaten|drink drank drunk|sleep slept|teach taught|catch caught|fly flew flown|forget forgot forgotten|sing sang sung|swim swam swum|win won|sell sold|steal stole stolen|throw threw thrown|wake woke woken|hide hid hidden|ride rode ridden|shake shook shaken|bite bit bitten|blow blew blown|fight fought|freeze froze frozen|hang hung|learn learnt|light lit|mean meant|ring rang rung|seek sought|shoot shot|show shown|shine shone|sink sank sunk|stick stuck|sweep swept|swear swore sworn|tear tore torn|deal dealt|dream dreamt|burn burnt|feed fed|bend bent|lend lent|good better best|bad worse worst|far further furthest|I me my mine|he him his|she her hers|we us our|they them their|many much more most|little less least|forgive forgave forgiven".split("|").map(l => l.toLowerCase().split(" "));
const LEMMA = new Map(IRREGULAR.flatMap(l => l.map(w => [w, l[0]] as const)));
export const PAST = new Set(IRREGULAR.slice(0, 85).flatMap(l => l.slice(1)).filter(w => !/ing$|^(am|is|are|been|has|does|goes|done|gone|seen|known|taken|given|written|spoken|broken|driven|chosen|eaten|stolen|worn|shown|flown|grown|fallen|drawn|thrown)$/.test(w)));
export const stem = (w: string) => {
  const s = (LEMMA.get(w) ?? w).replace(/(ies|ied|ier|iest|ily)$/, "y").replace(/(ing|ed|es|er|est|ly|s|e|d)$/, "").replace(/([bdglmnprt])\1$/, "$1");
  return s.length < 2 ? w : s;
};
export const near = (a: string, b: string) => { const [x, y] = [stem(a), stem(b)]; return x === y || (Math.min(x.length, y.length) >= 3 && Math.abs(x.length - y.length) <= 3 && (x.startsWith(y) || y.startsWith(x))); };
// Like near, but stricter with short words, so "car" isn't "card".
const oneMore = (a: string, b: string) => a === b + "e" || (a === b + "d" && !b.endsWith("e"));
// miss / missed, hand / handed, shed / sheds: a plain ending on the word itself.
const withEnding = (a: string, b: string) => b.length >= 3 && ["s", "es", "ed", "ing"].some(end => a === b + end);
const irregularPair = (a: string, b: string) => LEMMA.has(a) && LEMMA.get(a) === LEMMA.get(b);
export const sameWord = (a: string, b: string) => irregularPair(a, b) || withEnding(a, b) || withEnding(b, a) || (stem(a) === stem(b) && !oneMore(a, b) && !oneMore(b, a)) || (Math.min(a.length, b.length) >= 5 && near(a, b));
