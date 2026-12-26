// Finds typical learner mistakes in a free sentence with fixed rules (no AI). Every rule knows the right fix, one
// wrong fix (for a computer player that gets it wrong) and a short reason. It only speaks up when it is sure: a
// sentence it finds nothing in can still have a mistake. `scripts/check-grammar-rules.ts` runs it over every
// correct sentence in the topics; none of them may be called wrong.
export type Mistake = { wrongFix: string; why: string };

const IRREGULAR = `go went gone|eat ate eaten|see saw seen|take took taken|write wrote written|give gave given|come came come|do did done|drink drank drunk|begin began begun|choose chose chosen|drive drove driven|fly flew flown|forget forgot forgotten|know knew known|ride rode ridden|sing sang sung|speak spoke spoken|steal stole stolen|swim swam swum|throw threw thrown|wear wore worn|break broke broken|fall fell fallen|grow grew grown|become became become|run ran run|buy bought bought|bring brought brought|build built built|catch caught caught|feel felt felt|find found found|get got got|have had had|hear heard heard|keep kept kept|leave left left|lose lost lost|make made made|meet met met|pay paid paid|say said said|sell sold sold|send sent sent|sit sat sat|sleep slept slept|spend spent spent|stand stood stood|teach taught taught|tell told told|think thought thought|understand understood understood|win won won|beat beat beaten|bend bent bent|bite bit bitten|bleed bled bled|blow blew blown|cost cost cost|cut cut cut|deal dealt dealt|dig dug dug|draw drew drawn|feed fed fed|fight fought fought|forgive forgave forgiven|freeze froze frozen|hang hung hung|hide hid hidden|hit hit hit|hold held held|hurt hurt hurt|lead led led|lend lent lent|let let let|overcome overcame overcome|oversleep overslept overslept|overspend overspent overspent|put put put|quit quit quit|read read read|rise rose risen|seek sought sought|set set set|shake shook shaken|shed shed shed|shoot shot shot|shut shut shut|sink sank sunk|split split split|spread spread spread|stick stuck stuck|strike struck struck|swear swore sworn|sweep swept swept|tear tore torn|unwind unwound unwound|wake woke woken`.split("|").map(r => r.split(" "));
const REGULAR = "agree arrive ask believe call clean close cook cry dance decide enjoy explain finish happen hate help invite learn like listen live look love move need open plan play prefer rain start stay stop study talk travel try use visit wait walk want wash watch work worry".split(" ").concat(`absorb accept achieve acquire adapt add admire admit adore advise afford allow announce answer apologise apologize appear apply argue arrest attend bake bargain behave belong boil borrow bruise brush cancel carry cause celebrate change chat check climb cohabit collaborate collect commute compare compete complain complete confuse congratulate connect consider contain continue control copy cough count create criticise cross damage date delay delegate delete deliver deny depend describe deserve destroy develop disagree disappear disconnect discover discuss dislike download dress drift drop earn employ encourage end exacerbate exchange exercise exist expand expect express extend fail fill fix fluctuate focus follow gain gossip graduate greet guess handle hurry identify ignore imagine immerse improve include increase indulge influence inform introduce invest investigate involve join joke jump kick kill kiss knock last laugh launch lift lock lower manage mark marry matter mention mind miss mitigate mix multitask notice offer order organise organize outsource own pack paint park pass persuade phone pick plummet point post pour practise practice prepare prescribe pretend prevent print prioritise procrastinate produce promise promote protect prove pull push raise reach realise realize receive recharge recognise recommend reconcile record recover recycle reduce refuse regret relax relocate rely remain remember remind remove rent repair repeat replace reply report request require resemble reserve resign respect rest retire return revise ruin rush save scare schedule score scream search seem separate serve share shop shout sign skip smell smile smoke solve sound spearhead spill sprain stare step stream streamline stress stretch strive struggle succeed suffer suggest suit support surprise surround suspect swap switch taste tend test thank threaten tidy tie touch train translate trust turn type unpack update upskill vote warn waste welcome wonder wrap book soar level double surge triple leverage source hand`.split(" ").filter(v => v !== "strive"));
const DOUBLES = new Set("begin forget get run sit stop swim win plan travel prefer admit chat control drop regret shop skip step swap wrap cut hit let put quit set shut split upset dig bet".split(" "));
const last = (v: string) => v + v.at(-1);
const s = (v: string) => v === "have" ? "has" : /(s|sh|ch|x|o)$/.test(v) ? v + "es" : /[^aeiou]y$/.test(v) ? v.slice(0, -1) + "ies" : v + "s";
const ing = (v: string) => (/^(die|lie|tie)$/.test(v) ? v[0] + "y" : DOUBLES.has(v) ? last(v) : /[^e]e$/.test(v) ? v.slice(0, -1) : v) + "ing";
const ed = (v: string) => DOUBLES.has(v) ? last(v) + "ed" : v.endsWith("e") ? v + "d" : /[^aeiou]y$/.test(v) ? v.slice(0, -1) + "ied" : v + "ed";
const BASES = [...IRREGULAR.map(v => v[0]), ...REGULAR];
const PAST: Record<string, string> = {}, PART: Record<string, string> = {}, FROM_S: Record<string, string> = {}, FROM_PAST: Record<string, string> = {}, PAST_TO_PART: Record<string, string> = {}, PART_TO_PAST: Record<string, string> = {}, FROM_ING: Record<string, string> = {};
for (const [b, p, pp] of [...IRREGULAR, ...REGULAR.map(v => [v, ed(v), ed(v)])]) {
  PAST[b] = p; PART[b] = pp; FROM_S[s(b)] = b; FROM_PAST[p] = b; PART_TO_PAST[pp] = p; FROM_ING[ing(b)] = b;
  if (p !== pp) PAST_TO_PART[p] = pp;
}
const any = (words: string[]) => `(${words.join("|")})`;
const B = any(BASES), ING = any(Object.keys(FROM_ING)), PP = any(Object.keys(PART_TO_PAST));
// Bases that are never a noun or an adjective after "have" or "be".
const ONLY_VERBS = any("go eat see take write give come begin choose forget know speak wear become bring buy hear keep lose meet pay sell send sleep spend teach tell think understand arrive ask believe decide enjoy explain happen learn listen prefer wait agree achieve acquire adapt admit afford apologise apologize appear apply argue attend belong borrow carry collaborate commute complain consider contain continue deny depend describe discover discuss exist expect forgive immerse improve include introduce invest manage mention organise overspend persuade procrastinate promise receive recommend refuse relax rely remind resemble retire seem suffer suggest tend translate".split(" "));
const WRONG_FORMS: Record<string, string> = { goed: "went", buyed: "bought", eated: "ate", runned: "ran", breaked: "broke", catched: "caught", teached: "taught", thinked: "thought", comed: "came", drinked: "drank", payed: "paid", feeled: "felt", speaked: "spoke", spended: "spent", getted: "got", maked: "made", writed: "wrote", taked: "took", gived: "gave", finded: "found", sleeped: "slept", swimmed: "swam", choosed: "chose", builded: "built", bringed: "brought", brang: "brought", cutted: "cut", hurted: "hurt", keeped: "kept", meeted: "met", sended: "sent", telled: "told", knowed: "knew", losed: "lost", selled: "sold", standed: "stood", readed: "read", hitted: "hit", drived: "drove", forgetted: "forgot", understanded: "understood", weared: "wore", stealed: "stole", singed: "sang", throwed: "threw", falled: "fell", growed: "grew", heared: "heard", sitted: "sat", gooder: "better", goodest: "best", badder: "worse", baddest: "worst", worser: "worse" };
const NO_PLURAL = "information advice furniture homework luggage equipment knowledge".split(" ");
const PLURALS: Record<string, string> = { childrens: "children", childs: "children", mans: "men", womans: "women", foots: "feet", tooths: "teeth", sheeps: "sheep" };
const SPELLING: Record<string, string> = { becouse: "because", becuase: "because", beacause: "because", becase: "because", wich: "which", recieve: "receive", beleive: "believe", tommorow: "tomorrow", tomorow: "tomorrow", tommorrow: "tomorrow", definately: "definitely", freind: "friend", freinds: "friends", goverment: "government", enviroment: "environment", diferent: "different", intresting: "interesting", realy: "really", alot: "a lot", untill: "until", finaly: "finally", happend: "happened", begining: "beginning", runing: "running", swiming: "swimming", geting: "getting", comming: "coming", writting: "writing", studing: "studying", helpfull: "helpful", usefull: "useful", carefull: "careful", beautifull: "beautiful", neccessary: "necessary", accomodation: "accommodation", seperate: "separate", confortable: "comfortable", stoped: "stopped", planed: "planned", bougth: "bought", tought: "thought", favorit: "favourite" };
const SHORT_ADJ: Record<string, [string, string]> = {};
for (const a of "big tall small cheap fast old young short long hot cold strong high rich warm nice safe".split(" ")) { const r = /^(big|hot)$/.test(a) ? last(a) : a.replace(/e$/, ""); SHORT_ADJ[a] = [r + "er", r + "est"]; }
const COMPARATIVES = any([...Object.values(SHORT_ADJ).map(a => a[0]), "better", "worse", "easier", "happier", "healthier", "busier", "heavier", "prettier"]);
const SUPERLATIVES = any([...Object.values(SHORT_ADJ).map(a => a[1]), "best", "worst", "easiest", "happiest", "healthiest", "busiest", "heaviest", "prettiest"]);
const ONE = "(?:my|his|her|our|your|the) (?:mother|father|brother|sister|friend|teacher|dog|cat|boss|son|daughter|husband|wife|uncle|aunt|mum|mom|dad|grandmother|grandfather|neighbour|neighbor|cousin)";
const MANY = "(?:my|his|her|our|your|the) (?:parents|friends|brothers|sisters|children|teachers|cousins|neighbours|neighbors|students|dogs|cats|kids|grandparents)";
const THINGS: Record<string, string> = { child: "children", person: "people", man: "men", woman: "women", country: "countries", city: "cities" };
for (const n of "book dog cat brother sister friend year week day month hour minute car house student teacher language apple room chair table ticket film movie song cousin time shop bag photo picture problem question idea".split(" ")) THINGS[n] = n + "s";
const N = any(Object.keys(THINGS));
const FREQ = "(?:(?:always|usually|often|never|sometimes|really|also|still|just|already) )?";
const BY = "(?= ?$|[.,!?;]| (?:ago|in|at|on|from|with|and|but|because|when|for|every|last|yesterday)\\b)";

const am = (p: string) => /^i$/i.test(p) ? "am" : /^(he|she|it)$/i.test(p) ? "is" : "are";
const isOne = (p: string) => /^(he|she|it)$/i.test(p);

// `at` is what comes before the match. Return [right, wrong, why], or null when the rule should stay quiet.
type Fix = [string, string, string] | null;
type Rule = { re: RegExp; fix: (m: string[], at: string, after: string) => Fix };
const rule = (source: string, fix: Rule["fix"]): Rule => ({ re: new RegExp(`\\b${source}(?![\\w'-])`, "gi"), fix });
const low = (x: string | undefined) => (x ?? "").toLowerCase();

// Where a new clause starts, so the word after it is the subject of its verb ("I saw him go" is not a mistake).
const starts = (at: string) => {
  if (/(^|[.!?;—–])\s*["“']?$/.test(at)) return true;
  if (/(^|[.!?;])\s*(yesterday|today|tomorrow|now|then|sometimes|usually|every (day|week|month|year|morning|night|weekend|summer)|last (week|night|month|year|weekend|summer)|this (morning|week|year)|on (mon|tues|wednes|thurs|fri|satur|sun)days?|(in|on) the (morning|afternoon|evening|weekend)|at (night|home|school|work)|after (school|work|that)),?\s*$/i.test(at)) return true;
  if (/\b(suggest|recommend|insist|demand|propos|request|essential|important|vital|imperative|necessary|crucial|advis|rather|wish|as if|as though|ask|order|command|better|lest)/i.test(at)) return false;
  if (/^\W*(do|does|did|can|could|will|would|should|must|may|might|have|has|had|let|only|never|not|rarely|seldom|hardly|little|no)\b/i.test(at) && !/\b(because|if|when)\s*$/i.test(at)) return false;
  if (/\b(because|when|if|but|although|while|that|think|says?|said|know)\s*$/i.test(at)) return true;
  if (/(,|\band|\bso)\s*$/i.test(at)) return !/\b(can|could|will|would|should|must|may|might|did|does|do|let|make|makes|made|help|helps|helped|see|saw|watch|hear|heard|to)\b|'ll|'d|n't/i.test(at);
  return false;
};
const pretending = (at: string) => /\b(if|unless|wish|though|suppose|imagine|rather|were|only)\b/i.test(at);
const UNREAL = /\b(would|wouldn't|could|couldn't) (not )?have\b/i;
const IN_PAST = /\b(yesterday|last (week|night|month|year|summer|weekend)|ago|when (i|you|he|she|we|they) (was|were|\w+ed|went|came|got|saw|had))\b/i;
const DO_THING = /^ (not|my|his|her|their|our|your|the|a|an|homework|it|that|this|exercise|sport|yoga|well|some)\b/i;
// A wrong fix for a wrong "be", "have" or "do": another form that is wrong too.
const WRONG_BE: Record<string, string> = { are: "were", is: "was", was: "is", "aren't": "weren't", "isn't": "wasn't", "wasn't": "isn't", "don't": "not", "doesn't": "not", "haven't": "not has", "hasn't": "not have", has: "having" };
const FIRST = /(^|[.!?;—–]|\b(and|but|so|because)|,)\s*$/i;
const LOOSE = /\b(as|all|everything|anything|what|whatever|best|than|thing|things|how|place|party|where)\b/i;

// Adjectives that need "be" ("She famous"). Words that can also be a verb ("it interested me") only count with their preposition.
const NEEDS_BE = new RegExp(`adaptable|absent|afraid|allergic|ambitious|angry|artistic|awake|aware|awkward|bald|brave|careful|careless|cheerful|clever|close-knit|cloudy|compulsory|confident|creative|dangerous|different|difficult|dizzy|efficient|expensive|famous|flexible|foggy|friendly|funny|furious|generous|hardworking|healthy|helpful|honest|hungry|ill|illegal|immature|inconvenient|innovative|irregular|impatient|important|impossible|innocent|intelligent|irresponsible|jealous|kind(?! of)|lazy|muscular|peaceful|rainy|self-aware|snowy|tall|uncomfortable|unfortunate|vegan|well-connected|cold|hot|likely|unlikely|loyal|nervous|noisy|outgoing|patient|polite|popular|possible|productive|proud|punctual|ready|reliable|responsible|rude|sad|sensitive|serious|shy|similar|spicy|stubborn|sunny|talented|talkative|terrible|thirsty|trustworthy|unfit|unfriendly|unhappy|useful|windy|exhausted|overwhelmed|seasick`);
const NEEDS_BE_TOO = `(?:absorbed in|addicted to|allergic to|based in|embarrassed about|fascinated by|good at|bad at|interested in|known (?:for|as)|married to|obsessed with|passionate about|scared of|situated (?:in|on|near)|surrounded by|terrified of|tired of|bored with)(?! (?:which|whom))|(?:${COMPARATIVES}|quieter) than`;
const MISSING_BE = "(?:very|so|really|not|always|never|too|quite|completely|absolutely) ";

const RULES: Rule[] = [
  rule(any(Object.keys(SPELLING)), ([w]) => [SPELLING[low(w)], w, `The spelling is “${SPELLING[low(w)]}”.`]),
  rule(any(Object.keys(WRONG_FORMS)), ([w], at) => { const past = WRONG_FORMS[low(w)], b = FROM_PAST[past], r = b && /\bto\s*$/i.test(at) ? b : b && /\b(have|has|had|haven't|hasn't|hadn't|never|ever|already)\s*$/i.test(at) && /\b(have|has|had|haven't|hasn't|hadn't)\b|'ve/i.test(at) ? PART[b] : past; return [r, b ? (r === b ? past : b) : `more ${r}`, `We don't say “${low(w)}”. It is “${r}”.`]; }),
  rule(any([...NO_PLURAL.map(n => n + "s"), "knowledges"]), ([w]) => [low(w).slice(0, -1), `many ${low(w).slice(0, -1)}`, `“${low(w).slice(0, -1)}” has no plural.`]),
  rule(any(Object.keys(PLURALS)), ([w], _at, after) => /^ (room|book|game|part|cloth|toy|voice|name|parent|bedroom|shoe|hospital|teacher|work|job|dream)/.test(after) ? null : [PLURALS[low(w)], `${PLURALS[low(w)]}s`, `The plural is “${PLURALS[low(w)]}”.`]),
  rule(`an? (${NO_PLURAL.join("|")})${BY}`, ([, n]) => [`some ${n}`, `one ${n}`, `Don't use “a” or “an” with “${low(n)}”.`]),
  rule("(i|you|he|she|we|they) uses? to(?= [a-z])", ([, p], at) => !starts(at) || /\b(that|which|what)\s*$/i.test(at) ? null : [`${p} used to`, `${p} was used to`, "For the past, say “used to”."]),
  rule("(i|you|he|she|it|we|they) (always|usually|often|never|sometimes) (am|is|are)", ([, p, f], at) => { if (!starts(at)) return null; const b = am(p); return [`${p} ${b} ${f}`, `${p} ${f} be`, `“${low(f)}” goes after “${b}”.`]; }),
  rule("(i|he|she|we|they) (?:have|has) ((?:\\d+|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty) years)(?= ?(?:$|[.,!?]))", ([, p, y], at) => !starts(at) ? null : [`${p} ${am(p)} ${y} old`, `${p} ${am(p)} having ${y}`, `For ages, use “be”: “${am(p)}”.`]),
  // didn't went, doesn't goes, don't can
  rule(`(didn't|did not|doesn't|does not|don't|do not) ${FREQ}(${[...Object.keys(FROM_PAST), ...Object.keys(FROM_S)].join("|")})`, ([all, aux, v]) => {
    const b = FROM_PAST[low(v)] ?? FROM_S[low(v)];
    if (b === low(v)) return null;
    const head = all.slice(0, all.length - v.length);
    return [head + b, `${head}to ${b}`, `After “${low(aux)}”, use the base form: “${b}”.`];
  }),
  rule("(don't|doesn't|didn't) (can|must|should|will)", ([, d, m]) => { const past = low(d) === "didn't", r = low(m) === "will" ? "won't" : low(m) === "can" && past ? "couldn't" : low(m) === "can" ? "can't" : `${low(m)}n't`; return [r, `${d} to ${m}`, `Say “${r}”. “${low(m)}” doesn't need “do”.`]; }),
  rule(`(did|does|do) (i|you|he|she|we|they) (${[...Object.keys(FROM_PAST), ...Object.keys(FROM_S)].join("|")})`, ([, d, p, v], at) => {
    const b = FROM_PAST[low(v)] ?? FROM_S[low(v)];
    if (b === low(v) || !/(^|[.?!,]\s*|\b(what|where|when|why|how|who)\s)$/i.test(at)) return null;
    return [`${d} ${p} ${b}`, `${d} ${p} to ${b}`, `In a question with “${low(d)}”, use the base form: “${b}”.`];
  }),
  // can to swim, must goes
  rule(`(can|can't|cannot|could|couldn't|should|shouldn't|must|mustn't|will|won't|would|wouldn't|might) (not )?to ${B}`, ([, m, not = "", v], at) =>
    LOOSE.test(at) || /\b(the|a|an|my|your|his|her|their|our|free|strong|in|of|from|no)\s*$/i.test(at) ? null : [`${m} ${not}${v}`, `${m} ${not}${ing(low(v))}`, `After “${low(m)}”, don't use “to”.`]),
  rule(`(can|can't|cannot|could|couldn't|should|shouldn't|must|mustn't|will|won't|would|wouldn't|might) (not )?(${[...Object.keys(FROM_S), ...Object.keys(FROM_PAST)].join("|")})`, ([, m, not = "", v], at, after) => {
    const b = FROM_S[low(v)] ?? FROM_PAST[low(v)];
    if (!FROM_S[low(v)] && !/\b(i|you|he|she|it|we|they)\s*$/i.test(at)) return null; // "must finished" may be a passive
    if (b === low(v) || LOOSE.test(at) || /\b(the|a|an|my|your|his|her|their|our|free|strong|this|that|no|of)\s*$/i.test(at)) return null;
    if (!FROM_S[low(v)] && /^(would|could)/i.test(m) && /\b(if|had|hadn't)\b/i.test(at + after)) return [`${m} ${not}have ${PART[b]}`, `${m} ${not}${b}`, `Say “${low(m)} have ${PART[b]}” about the past.`];
    return [`${m} ${not}${b}`, `${m} ${not}to ${b}`, `After “${low(m)}”, use the base form: “${b}”.`];
  }),
  rule(`(want|wants|wanted|need|needs|needed|decided|tried|hope|hopes|going|used|have|has|had|like|likes) to (${Object.keys(FROM_PAST).join("|")})`, ([, w, v]) => { const b = FROM_PAST[low(v)]; return b === low(v) ? null : [`${w} to ${b}`, `${w} ${b}`, `After “to”, use the base form: “${b}”.`]; }),
  rule(`(want|wants|wanted|hope|hopes|hoped|decided|decide|decides) (${"go eat see buy become meet learn sleep listen speak write pay know understand tell visit travel".split(" ").join("|")})`, ([, w, v]) => [`${w} to ${v}`, `${w} ${ing(low(v))}`, `Say “${low(w)} to ${low(v)}”.`]),
  rule(`(wants?|wanted|hopes?|hoped|decided?|decides|promised?|refused?) ${ING}`, ([, w, v]) => [`${w} to ${FROM_ING[low(v)]}`, `${w} ${FROM_ING[low(v)]}`, `Say “${low(w)} to ${FROM_ING[low(v)]}”.`]),
  rule(`(enjoy|enjoys|enjoyed|avoid|avoids|avoided) to ${B}`, ([, w, v]) => [`${w} ${ing(low(v))}`, `${w} ${low(v)}`, `After “${low(w)}”, use the “-ing” form.`]),
  rule(`(enjoy|enjoys|enjoyed|avoid|avoids|avoided) (${"go eat see buy swim learn listen speak write cook read sing play watch run ride travel".split(" ").join("|")})`, ([, w, v]) => [`${w} ${ing(low(v))}`, `${w} to ${v}`, `After “${low(w)}”, use the “-ing” form.`]),
  rule(`(forward) to (see|hear|meet|visit|go|speak|get|start|work|travel)(?! (?:of|from (?:home|abroad)))`, ([, w, v]) => [`${w} to ${ing(low(v))}`, `${w} ${ing(low(v))}`, "After “look forward to”, use the “-ing” form."]),
  rule("(good|bad|interested|instead) (at|in|of) (play|swim|cook|speak|sing|write|make|run|drive|learn|go|buy|eat|become|watch)", ([, a, p, v]) => (low(a) === "instead") !== (low(p) === "of") ? null : [`${a} ${p} ${ing(low(v))}`, `${a} to ${v}`, `After “${low(a)} ${low(p)}”, use the “-ing” form.`]),
  rule("(without) (say|eat|go|think|ask|tell|speak|know|see|listen)", ([, a, v]) => [`${a} ${ing(low(v))}`, `${a} to ${v}`, "After “without”, use the “-ing” form."]),
  rule(`(let|lets|let's) (me|him|her|us|them|you) to ${B}`, ([, l, p, v]) => [`${l} ${p} ${v}`, `${l} ${p} ${ing(low(v))}`, "After “let” and a person, don't use “to”."]),
  // I have seen him yesterday; yesterday I go
  rule(`(i|you|he|she|we|they)(?: have| has|'ve) ${PP} ((?:(?!(?:i|you|he|she|we|they|it|who|which|that|what|since|and|but|because|than|about|of)\\b)[\\w'-]+ ){0,6})(yesterday|last (?:week|night|month|year|summer|weekend)|(?:\\w+ ){1,2}(?:days?|weeks?|months?|years?|hours?) ago)`, ([, p, v, mid, t], at) => !starts(at) ? null : [`${p} ${PART_TO_PAST[low(v)]} ${mid}${t}`, `${p} had ${v} ${mid}${t}`, `With “${low(t)}”, use the past simple: “${PART_TO_PAST[low(v)]}”.`]),
  rule(`(i|you|he|she|we|they) (${"go goes eat eats see sees buy buys meet meets take takes come comes visit visits watch watches play plays make makes get gets fall falls arrive arrives lose loses speak speaks write writes cook cooks".split(" ").join("|")}) ((?:(?!(?:i|you|he|she|we|they|it|who|which|that|what|where|since|and|but|because|than|about|of)\\b)[\\w'-]+ ){0,6})(yesterday|last (?:week|night|month|year|summer|weekend)|(?:\\w+ ){1,2}(?:days?|weeks?|months?|years?|hours?) ago)`, ([, p, v, mid, t], at) => { const b = PAST[low(v)] ? low(v) : FROM_S[low(v)]; return !starts(at) ? null : [`${p} ${PAST[b]} ${mid}${t}`, `${p} ${isOne(p) ? "is" : low(p) === "i" ? "am" : "are"} ${ing(b)} ${mid}${t}`, `“${t[0].toUpperCase()}${t.slice(1)}” is in the past, so say “${PAST[b]}”.`]; }),
  rule(`(yesterday,?|last (?:week|night|month|year|summer|weekend),?) (i|you|he|she|we|they)(?: have| has|'ve) ${PP}`, ([, t, p, v], at) => !FIRST.test(at) ? null : [`${t} ${p} ${PART_TO_PAST[low(v)]}`, `${t} ${p} had ${v}`, `“${t.replace(",", "")}” is in the past and finished, so say “${PART_TO_PAST[low(v)]}”.`]),
  rule(`(yesterday,?|last (?:week|night|month|year|summer|weekend),?) (i|you|he|she|we|they) ${any(["go", "goes", "eat", "eats", "see", "sees", "buy", "buys", "meet", "meets", "take", "takes", "come", "comes", "visit", "visits", "watch", "watches", "play", "plays", "make", "makes", "get", "gets", "write", "writes", "cook", "cooks", "have", "has"])}`, ([, t, p, v], at) => { if (!FIRST.test(at)) return null; const b = PAST[low(v)] ? low(v) : FROM_S[low(v)]; return [`${t} ${p} ${PAST[b]}`, `${t} ${p} ${isOne(p) ? "is" : low(p) === "i" ? "am" : "are"} ${ing(b)}`, `“${t.replace(",", "")}” is in the past, so say “${PAST[b]}”.`]; }),
  // he go, my brother have, everybody are
  rule(`(he|she|it|everyone|everybody|someone|somebody|nobody|${ONE}) (${FREQ})(${BASES.join("|")}|are|don't|haven't|aren't)`, ([, p, f = "", v], at, after) => {
    if (!starts(at) || (/ /.test(p) && /\band\s*$/i.test(at))) return null;
    const known: Record<string, string> = { are: "is", "don't": "doesn't", "haven't": "hasn't", "aren't": "isn't" };
    if (UNREAL.test(at + after) || (low(v) === "do" && !DO_THING.test(after)) || (/^nobody$/i.test(p) && /n't/.test(v))) return null;
    if (PAST[low(v)] === low(v)) return null; // "he cut" is right for the past
    const r = known[low(v)] ?? (IN_PAST.test(at + after) ? PAST[low(v)] : s(low(v)));
    if (low(v) === "come" && /\bwhen\b/i.test(at)) return null;
    return [`${p} ${f}${r}`, `${p} ${f}${WRONG_BE[low(v)] ?? ing(low(v))}`, `With “${low(p)}”, say “${r}”.`];
  }),
  rule(`(he|she|it|everyone|everybody|${ONE}) (were|weren't)`, ([, p, v], at) => !starts(at) || pretending(at) || (/ /.test(p) && /\band\s*$/i.test(at)) ? null : [`${p} ${low(v).replace("were", "was")}`, `${p} ${low(v).replace("were", "are")}`, `With “${low(p)}”, say “${low(v).replace("were", "was")}”.`]),
  // they goes, I has, you was
  rule(`(i|you|we|they|${MANY}) (${FREQ})(${Object.keys(FROM_S).join("|")}|is|was|isn't|wasn't|doesn't|hasn't)`, ([, p, f = "", v], at, after) => {
    const w = low(v), me = low(p) === "i";
    if (!starts(at) || (me && /^was/.test(w)) || (me && w === "isn't")) return null;
    const known: Record<string, string> = { is: me ? "am" : "are", was: "were", "isn't": "aren't", "wasn't": "weren't", "doesn't": "don't", "hasn't": "haven't" };
    if (UNREAL.test(at + after) || (w === "does" && !DO_THING.test(after)) || (w === "doesn't" && /^ (is|are|am)\b/i.test(after))) return null;
    const r = known[w] ?? (IN_PAST.test(at + after) ? PAST[FROM_S[w]] : FROM_S[w]);
    return [`${p} ${f}${r}`, `${p} ${f}${WRONG_BE[w] ?? ing(FROM_S[w])}`, `With “${me ? "I" : low(p)}”, say “${r}”.`];
  }),
  rule("(many people|most people|some people|people|children|the police|the children) (is|was|has|isn't|wasn't|hasn't|likes|wants|needs|thinks|goes)", ([, p, v], at) => {
    if (!starts(at) && !/\bthe\s*$/i.test(at)) return null;
    const known: Record<string, string> = { is: "are", was: "were", has: "have", "isn't": "aren't", "wasn't": "weren't", "hasn't": "haven't" }, r = known[low(v)] ?? FROM_S[low(v)];
    return [`${p} ${r}`, `${p} ${WRONG_BE[low(v)] ?? ing(FROM_S[low(v)])}`, `“${low(p)}” is plural, so say “${r}”.`];
  }),
  rule("(news) (are|were)", ([, n, v]) => [`${n} ${low(v) === "are" ? "is" : "was"}`, `${n} ${low(v) === "are" ? "were" : "are"}`, "“News” is singular."]),
  // I am go, she is work, I am agree
  rule("(i'm|i am|you're|you are|we're|we are|they're|they are|he's|he is|she's|she is) (not )?agree", ([, p, not], at) => { if (!starts(at)) return null; const w = p.split(/[' ]/)[0], one = isOne(w); return [`${w} ${not ? (one ? "doesn't " : "don't ") : ""}${one && !not ? "agrees" : "agree"}`, `${p} ${not ?? ""}agreeing`, "“Agree” is a verb. Don't use “be” with it."]; }),
  rule(`(i'm|i am|i was|you're|you are|we're|we are|we were|they're|they are|they were|he's|he is|he was|she's|she is|she was) (not )?${ONLY_VERBS}`, ([, p, not = "", v], at, after) => !starts(at) || LOOSE.test(at) || /^ (to|from|by|for)\b/.test(after) && !/^(go|listen|wait)$/i.test(v) ? null : [`${p} ${not}${ing(low(v))}`, `${p} ${not}to ${v}`, `After “${low(p).split(/[' ]/).at(-1)!.replace(/^(m)$/, "am").replace(/^(re)$/, "are").replace(/^(s)$/, "is")}”, use “${ing(low(v))}”.`]),
  // she singing, I tired
  rule(`(i|you|he|she|it|we|they) (not |always )?${ING}`, ([, p, x = "", v], at) => !starts(at) || /\b(imagine|hate|love|mind|without|of|about)\b/i.test(at) ? null : [`${p} ${am(p)} ${x}${v}`, `${p} ${x}be ${v}`, `Before “${low(v)}”, you need “${am(p)}”.`]),
  rule("(i|he|she|we|they) (very |so |not )?(happy|hungry|thirsty|sad|angry|sick|afraid|tired|bored|excited|sleepy|late|busy|ill)", ([, p, x = "", a], at) => !starts(at) ? null : [`${p} ${am(p)} ${x}${a}`, `${p} ${isOne(p) ? "has" : "have"} ${x}${a}`, `Before “${low(a)}”, you need “be”: “${am(p)}”.`]),
  // I not like, she no have
  rule(`(i|you|he|she|it|we|they) (?:not|no) (like|want|have|know|understand|need|go|think|speak|eat|live|work|play|believe)`, ([, p, v], at) => !starts(at) ? null : [`${p} ${isOne(p) ? "doesn't" : "don't"} ${v}`, `${p} ${isOne(p) ? "isn't" : p.toLowerCase() === "i" ? "am not" : "aren't"} ${v}`, `Make the negative with “${isOne(p) ? "doesn't" : "don't"}”.`]),
  // have went, has finish
  rule(`(have|has|had|haven't|hasn't|hadn't|i've|you've|we've|they've) ((?:already|just|never|ever|not|recently|finally) )?(${Object.keys(PAST_TO_PART).join("|")})`, ([, h, x = "", v], at) => !x && !/n't|'ve/.test(h) && !/(^|[.!?,]\s*|\b(because|and|but|that|if)\s)(i|you|he|she|it|we|they|\w+ \w+)\s$/i.test(at) ? null : [`${h} ${x}${PAST_TO_PART[low(v)]}`, `${h} ${x}${FROM_PAST[low(v)]}`, `After “${low(h).replace(/^.*'ve$/, "have")}”, say “${PAST_TO_PART[low(v)]}”.`]),
  rule(`(have|has|had|haven't|hasn't|hadn't|i've|you've|we've|they've) ((?:already|just|never|ever|not|recently|finally) )?(${"go eat see take write give begin choose forget know speak wear bring buy hear lose meet send sleep spend teach tell think arrive decide learn finish visit live start".split(" ").join("|")})`, ([, h, x = "", v], at) => (/^(finish|visit|live|start)$/i.test(v) && !x) || (!x && !/n't|'ve/.test(h) && !/(^|[.!?,]\s*|\b(because|and|but|that|if)\s)(i|you|he|she|it|we|they)\s$/i.test(at)) ? null : [`${h} ${x}${PART[low(v)]}`, `${h} ${x}${ing(low(v))}`, `After “${low(h).replace(/^.*'ve$/, "have")}”, say “${PART[low(v)]}”.`]),
  rule("(is|was|were|are|been|being) (wrote|stole|took|gave|ate|chose|drove|threw|spoke|wore|began|saw|knew|forgot)", ([, b, v]) => [`${b} ${PAST_TO_PART[low(v)]}`, `${b} ${FROM_PAST[low(v)]}`, `After “${low(b)}”, say “${PAST_TO_PART[low(v)]}”.`]),
  rule("(what|where|when|why|how) (you|they|we) (live|want|do|go|think|like|work|study|need|play|eat)(?= ?\\?| (?:in|on|at|every|to|for|with)\\b[^,.]*\\?$)", ([, w, p, v], at) => !/(^|[.!?]\s*)$/.test(at) ? null : [`${w} do ${p} ${v}`, `${w} are ${p} ${v}`, "In a question, put “do” before the subject."]),
  rule(`(i|he|she|we|they) (${"live lives work works study studies know knows".split(" ").join("|")}) ((?:(?!(?:i|you|he|she|we|they|it|who|which|that|what|since|and|but|because)\\b)[\\w'-]+ ){0,4})since ((?:\\d+|two|three|four|five|six|seven|eight|nine|ten|many) (?:years|months|weeks|days|hours))(?! (?:ago|before|earlier))`, ([, p, v, mid, t], at) => { const b = PAST[low(v)] ? low(v) : FROM_S[low(v)], h = isOne(p) ? "has" : "have"; return !starts(at) ? null : [`${p} ${h} ${PART[b]} ${mid}for ${t}`, `${p} ${v} ${mid}for ${t}`, `It started in the past and is still true, so say “${h} ${PART[b]}”, and “for” with a length of time.`]; }),
  // if she will come, I will...
  rule(`(if) (i|he|she|we|they) will ${B}`, ([, i, p, v], at, after) => !/(^|[.!?]\s*)$/.test(at) || !/,|\b(will|'ll)\b/.test(after) || /^(help|make)$/i.test(v) ? null : [`${i} ${p} ${isOne(p) ? s(low(v)) : v}`, `${i} ${p} would ${v}`, "After “if”, use the present, not “will”."]),
  rule(`(if) (i|he|she|we|they) would ${any(BASES.filter(b => b !== "like" && b !== "prefer"))}`, ([, i, p, v], at) => !/(^|[.!?]\s*)$/.test(at) ? null : [`${i} ${p} ${PAST[low(v)]}`, `${i} ${p} will ${v}`, `After “if”, say “${PAST[low(v)]}”, not “would ${low(v)}”.`]),
  // more big, more better, too much expensive
  rule(`more ${COMPARATIVES}`, ([, a], at, after) => /\band\s*$/i.test(at) || /^ (jobs|food|days|schools|than)/.test(after) && !/^ than/.test(after) ? null : [a, `more ${low(a)}er`.replace("eer", "er"), `“${low(a)}” is enough. Don't add “more”.`]),
  rule(`(the )?most ${SUPERLATIVES}`, ([, the = "", a]) => [`${the}${a}`, `${the}more ${a}`, `“${low(a)}” is enough. Don't add “most”.`]),
  rule(`more ${any(Object.keys(SHORT_ADJ))} than`, ([, a]) => [`${SHORT_ADJ[low(a)][0]} than`, `more ${SHORT_ADJ[low(a)][0]} than`, `Say “${SHORT_ADJ[low(a)][0]}”, not “more ${low(a)}”.`]),
  rule(`the most ${any(Object.keys(SHORT_ADJ))}`, ([, a]) => [`the ${SHORT_ADJ[low(a)][1]}`, `the more ${a}`, `Say “the ${SHORT_ADJ[low(a)][1]}”, not “the most ${low(a)}”.`]),
  rule("too much (big|expensive|tired|difficult|hot|cold|happy|small|hard|far|old|young|long|short|late|dangerous|boring|loud)", ([, a], _at, after) => /^ \w/.test(after) && !/^ (for|to|and|but|because)\b/.test(after) ? null : [`too ${a}`, `too many ${a}`, `Before an adjective, say “too”, not “too much”.`]),
  // many money, much people, two book
  rule("too many (money|homework|information|water|furniture|advice|traffic|luggage|rain|food|music)", ([, n], _at, after) => /^ \w+s\b/.test(after) ? null : [`too much ${n}`, `too many ${n}s`, `You can't count “${low(n)}”, so say “too much”.`]),
  rule("many (money|homework|information|water|furniture|advice|traffic|luggage|rain|food|music)", ([, n], _at, after) => /^ \w+s\b/.test(after) ? null : [`a lot of ${n}`, `many ${n}s`, `You can't count “${low(n)}”, so don't use “many”.`]),
  rule("much (people|friends|children|books|things|cars|students|countries|languages|problems|questions|days|hours|times)", ([, n], at) => /\bhow\s*$/i.test(at) ? null : [`many ${n}`, `much of ${n}`, `You can count “${low(n)}”, so say “many”.`]),
  rule(`(two|three|four|five|six|seven|eight|nine|ten|many|several) ${N}${BY}`, ([, x, n]) => [`${x} ${THINGS[low(n)]}`, `${x} of ${n}`, `After “${low(x)}”, use the plural: “${THINGS[low(n)]}”.`]),
  rule("(every) (days|weeks|months|years|mornings|nights)", ([, e, d]) => [`${e} ${d.slice(0, -1)}`, `${e} the ${d}`, `After “every”, use the singular: “${low(d).slice(0, -1)}”.`]),
  rule("(this) (people|children|books|shoes|things|days|men|women)", ([, , n], at) => /\bof\s*$/i.test(at) ? null : [`${/(^|[.!?]\s*)$/.test(at) ? "These" : "these"} ${n}`, `that ${n}`, `With “${low(n)}”, say “these”.`]),
  rule("(there) is (many|two|three|four|five|six|seven|eight|nine|ten|some people|lots of people)(?! (?:hundred|per))", ([, t, n]) => [`${t} are ${n}`, `${t} be ${n}`, "With more than one, say “there are”."]),
  // a apple, an car
  rule("a ([aeio][a-z]+)", ([all, w]) => all[0] === "A" && w[0] !== low(w)[0] || /^(and|or|is|in|as|at|it|if|on|of|are|am|one|once|ones|oneself|eu\w*|ewe|also|a|i|al|et|la)$/i.test(w) ? null : [`${all[0] === "A" ? "An" : "an"} ${w}`, `the an ${w}`, `Say “an” before “${low(w)}”.`]),
  rule("an ([bcdfgjklmnpqrstvwyz][a-z]*[aeiou][a-z]*|house|holiday|hotel|hospital|happy|hot|horse|book)", ([all, w]) => w[0] !== low(w)[0] ? null : [`${all[0] === "A" ? "A" : "a"} ${w}`, `the a ${w}`, `Say “a” before “${low(w)}”.`]),
  // prepositions and fixed pairs
  rule("(depend|depends|depended|depending) (of|from|in)", ([, d]) => [`${d} on`, `${d} at`, `Say “${low(d)} on”.`]),
  rule("(interested) (on|for|about|at)", ([, d]) => [`${d} in`, `${d} of`, "Say “interested in”."]),
  rule("(listen|listens|listened|listening) (music|me|him|the radio|the music|the teacher)", ([, l, o]) => [`${l} to ${o}`, `${l} at ${o}`, `Say “${low(l)} to”.`]),
  rule("(arrive|arrives|arrived) to (school|work|(?:the|my|his|her|our) (?:airport|station|party|hotel|office|school|house|restaurant|cinema|bus stop))", ([, a, o]) => [`${a} at ${o}`, `${a} on ${o}`, `Say “${low(a)} at” or “${low(a)} in”, not “to”.`]),
  rule("(discuss|discusses|discussed) about(?! (?:once|twice|\\d|two|three))", ([, d]) => [`${d}`, `${d} on`, `Don't use “about” after “${low(d)}”.`]),
  rule("(explain|explains|explained) (me|him|us)", ([, e, p]) => [`${e} to ${p}`, `${e} for ${p}`, `Say “${low(e)} to ${low(p)}”.`]),
  rule("(say|said|says) (me|him|us|them)", ([, v, p]) => { const r = { say: "tell", said: "told", says: "tells" }[low(v)]!; return [`${r} ${p}`, `${r} to ${p}`, `With a person, say “${r}”.`]; }),
  rule("(go|goes|went|going|come|came|get|got) to home(?! (?:of|town|depot))", ([, v]) => [`${v} home`, `${v} at home`, "Don't use “to” before “home”."]),
  rule("(in|at) (monday|tuesday|wednesday|thursday|friday|saturday|sunday)s?", ([all, p, d]) => [`${p[0] === "I" || p[0] === "A" ? "On" : "on"} ${d}${all.endsWith("s") ? "s" : ""}`, `to ${d}`, "With days, say “on”."]),
  rule("(on|at) the (morning|afternoon|evening)(?! (?:of|before|after|shift|news|show|train|bus|flight|we|i|she|he|they|that|when))", ([, p, t]) => [`${p[0] === low(p)[0] ? "in" : "In"} the ${t}`, `for the ${t}`, `Say “in the ${low(t)}”.`]),
  rule("(in|on) ((?:\\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve) o'clock)", ([, p, t]) => [`${p[0] === low(p)[0] ? "at" : "At"} ${t}`, `for ${t}`, "With the time, say “at”."]),
  rule("(since) ((?:\\d+|two|three|four|five|six|seven|eight|nine|ten|many) (?:years|months|weeks|days|hours))(?! (?:ago|before|earlier))", ([, , t], at) => !/\b(have|has|haven't|hasn't|had|hadn't)\b|'ve/i.test(at) || !/\b(been|known|had|\w+ed|\w+en)\b/i.test(at) ? null : [`for ${t}`, `during ${t}`, "Use “for” with a length of time."]),
  rule("(afraid) from", ([, a]) => [`${a} of`, `${a} to`, "Say “afraid of”."]),
  rule("(responsible) of", ([, a]) => [`${a} for`, `${a} to`, "Say “responsible for”."]),
  rule("(allergic) (of|with|at)", ([, a]) => [`${a} to`, `${a} for`, "Say “allergic to”."]),
  rule("(i'm|i am|he's|he is|she's|she is) born", ([, p]) => { const w = p.split(/[' ]/)[0]; return [`${w} was born`, `${w} born`, "Say “was born”."]; }),
  rule("(i|he|she|we|they) born", ([, p], at) => !starts(at) ? null : [`${p} ${isOne(p) || low(p) === "i" ? "was" : "were"} born`, `${p} ${am(p)} born`, "Say “was born” or “were born”."]),
  rule("(i|he|she|we|they) (?:have|has) ((?:\\d+|[a-z]+) years old)", ([, p, y], at) => !starts(at) ? null : [`${p} ${am(p)} ${y}`, `${p} ${am(p)} having ${y}`, `For ages, use “be”: “${am(p)}”.`]),
  rule("(i|he|she|we|they) be", ([, p], at) => !starts(at) ? null : [`${p} ${am(p)}`, `${p} being`, `After “${p}”, say “${am(p)}”, not “be”.`]),
  rule(`(i|you|he|she|it|we|they|${ONE}|${MANY}) (${MISSING_BE})?((?:(?:${NEEDS_BE.source})(?= ?$|[.,!?;]| (?:for|of|to|about|in|at|on|with|from|by|and|but|because|when|if|that|today|now|yesterday|every|than|as|after|before)\\b(?! (?:course|sort))))|${NEEDS_BE_TOO})`, ([, p, x = "", a], at, after) => {
    if (!starts(at) || (/ /.test(p) && /\band\s*$/i.test(at))) return null;
    const many = /^(you|we|they)$/i.test(p) || new RegExp(`^${MANY}$`, "i").test(p), i = low(p) === "i", past = IN_PAST.test(at + after);
    const b = past ? (many ? "were" : "was") : i ? "am" : many ? "are" : "is";
    return [`${p} ${b} ${x}${a}`, `${p} ${many || i ? "have" : "has"} ${x}${a}`, `Before “${low(a)}”, you need “be”: “${b}”.`];
  }),
  // I am used to wake up, I used to waking up
  rule(`((?:i|he|she|we)(?: (?:am|is|are|was|were)|'(?:m|s|re))(?: not)?|(?:get|gets|got|getting)) used to ${B}`, ([, p, v], _at, after) => /^ of\b/.test(after) || /^(work|travel|play|change|cook|rain|dance|help|talk|control|stress|exercise|practice|support|respect)$/i.test(v) && !/^ (a|an|the|my|for|to|late|early|hard|every)\b/.test(after) ? null : [`${p} used to ${ing(low(v))}`, `${p} use to ${v}`, `After “be used to” or “get used to”, use the “-ing” form: “${ing(low(v))}”.`]),
  rule(`(i|you|he|she|we|they) used to ${ING}`, ([, p, v], at) => !starts(at) ? null : [`${p} used to ${FROM_ING[low(v)]}`, `${p} use to ${FROM_ING[low(v)]}`, `For something in the past, say “used to ${FROM_ING[low(v)]}”.`]),
  rule("(i|he|she|we|they) (interested in|afraid of|allergic to|responsible for|proud of|hungry|busy|late for)", ([, p, a], at) => !starts(at) ? null : [`${p} ${am(p)} ${a}`, `${p} ${low(p) === "i" || !isOne(p) ? "have" : "has"} ${a}`, `You need “${am(p)}” here: “${low(p) === "i" ? "I" : low(p)} ${am(p)} ${low(a)}”.`]),
  rule("(it's|it is) depends?", ([, i]) => [`${i[0]}t depends`, `${i} depending`, "Say “it depends”."]),
  // I don't know nothing
  rule("(don't|doesn't|didn't|can't|couldn't|won't|haven't|hasn't) (\\w+) (nothing|nobody|nowhere)(?! (?:but|else))", ([, a, v, n]) => { const r = low(n).replace("no", "any"); return [`${a} ${v} ${r}`, `${a} ${v} no ${r}`, `Use only one negative: “${low(a)}” and “${r}”.`]; }),
  rule("(man|woman|person|people|teacher|friend|boy|girl|doctor) which(?= (?:is|are|was|were|has|had|have|can|will|lives?|lived|works?|worked|helps?|helped|speaks?|likes?|wants?)\\b)", ([, n]) => [`${n} who`, `${n} what`, "For people, say “who”."]),
  rule("(everything|all|something|nothing) what", ([, n], at) => low(n) === "all" && !/(^|[.!?,]\s*)$/.test(at) ? null : [`${n} that`, `${n} which`, `After “${low(n)}”, say “that”.`]),
];

// The first capital letter must survive the change.
const keepCapital = (from: string, to: string) => /^[A-Z]/.test(from) && !/^[A-Z]/.test(to) ? to[0].toUpperCase() + to.slice(1) : to;

// Every mistake the rules are sure of, in the order they are fixed. `text` is the sentence with all of them fixed.
// The forms of a verb the rules know, or null: for scripts/check-word-forms.ts and the note under a card.
export const verbForms = (v: string) => (BASES.includes(v) ? { base: v, s: s(v), past: PAST[v], part: PART[v], ing: ing(v) } : null);

export function findMistakes(sentence: string): { text: string; mistakes: Mistake[] } {
  let text = sentence.replace(/[‘’`´]/g, "'").replace(/\s+/g, " ").trim();
  const mistakes: Mistake[] = [];
  for (const { re, fix } of RULES) {
    for (let from = 0, turns = 0; turns < 6; turns++) {
      re.lastIndex = from;
      const m = re.exec(text);
      if (!m) break;
      const at = text.slice(0, m.index), after = text.slice(m.index + m[0].length);
      from = m.index + 1;
      if (/[\w'-]$/.test(at)) continue; // inside a longer word (older iPhones have no lookbehind)
      const found = fix(m, at, after);
      if (!found || found[0] === m[0]) continue;
      const put = (r: string) => at + keepCapital(m[0], r) + after;
      mistakes.push({ wrongFix: put(found[1]), why: found[2] });
      text = put(found[0]);
    }
  }
  return { text, mistakes };
}
