# ClassCade

## What this is

ClassCade (formerly "Lesson Games Generator") is an ESL classroom game website built by a
language teacher for their own classroom and shared with colleagues. A teacher picks a level
(A1-C1), a focus (grammar / vocabulary / themes), and one or more topics, then plays one of 17
competitive team-based games built entirely around that content. A companion "🎓 Learn" section
gives concise study lessons that mirror exactly what the games test.

The user (repo owner) is a teacher, not a professional developer — explain tradeoffs plainly,
default to reusing existing patterns over introducing new ones, and don't assume prior software
engineering background.

## Repo layout

This repo root (`C:\Users\chris\OneDrive\Desktop\game`) is a thin wrapper — the actual app lives
one level down:

```
app-juegos/               ← the real project root (npm install / npm run dev / npm run build here)
  src/
    App.tsx               ← top-level: auth gate, theme/subscription state, PlanIntroScreen gate
    LessonGamesGenerator.tsx  ← the main orchestrator: screen state machine (welcome → setup →
                               game-select → game → results, plus classes/profile/learn/billing),
                               team setup, save/resume-to-class wiring
    data/
      topics.ts            ← every topic's question bank (TOPIC_OPTIONS metadata + per-topic
                               questions/spyRounds/minefieldGrid/hotSeatWords/etc.), ~25k lines
      lessons.ts            ← "Learn" screen content (LESSONS record), keyed by the same topic id
                               used in topics.ts — see "Learn/game parity" below
      constants.ts          ← TEAM_COLORS, MASCOT_OPTIONS, LEVELS_META, GAME_MODES, FREE_PLAN_LIMITS
      themes.ts             ← accent-color theme presets for shared (non-game) chrome
    components/
      games/                ← one file per game (17 total): AuctionGame, BattleshipGame,
                               CardShuffleGame, CastleGame, HotPotatoGame, HotSeatGame,
                               KingOfHillGame, MinefieldGame, OrderUpGame, RaceTrackGame,
                               RocketFuelGame, SpyAmongUsGame, VaultHeistGame, WordWhackGame,
                               ZombieSiegeGame, BountyBoardGame, RelayGame
      shared/               ← non-game screens: AuthScreen, ClassesScreen, ProfileScreen,
                               LearnScreen, BillingScreen, PlanIntroScreen, ScoreBoard,
                               QuestionCard, ThemeAmbience, Timer/TurnTimerBar, Confetti,
                               HowToPlayModal
    lib/                    ← Supabase data-access layer: supabaseClient, classes, profile,
                               subscription (one file per table/concern, thin CRUD wrappers)
    types/index.ts          ← shared TypeScript interfaces (Team, GameProps, Profile,
                               Subscription, SavedClass, QuestionData, etc.)
```

## Stack & environment

- Vite + React 19 + TypeScript, no server code of its own beyond Supabase Edge Functions.
- **Supabase** (project ref `jyzceovbrnagyiwzakov`) is the entire backend: Postgres (auth, classes,
  profiles, subscriptions, promo_codes), Auth (email/password + Google OAuth), and 4 Edge
  Functions for Stripe (`create-checkout-session`, `create-portal-session`, `stripe-webhook`,
  `redeem-promo-code`). Reachable via the Supabase MCP tools when connected.
- **Deploys automatically on push to `main`** to two places: Vercel (linked via GitHub
  integration, `.vercel/repo.json`) and GitHub Pages (`.github/workflows/deploy-pages.yml`).
  Pushing a feature branch should also get its own Vercel preview URL.
- `npm run build` = `tsc -b && vite build` — a broken build fails typecheck first. Run
  `npx tsc -b` from inside `app-juegos/` after any change as the fast correctness check.

## Core architectural rule: Learn/game content parity

Every topic in `topics.ts` (its `TOPIC_OPTIONS` entry + question bank) **must** have a matching
lesson in `lessons.ts`'s `LESSONS` record, keyed by the same topic id — and vice versa. Never add,
edit, or remove one without checking the other. This is the single most important standing rule
in this codebase; the two files are not allowed to drift apart.

Each `LESSONS` entry must also be fully **self-contained** — never write "you already know X" or
"see the Y lesson," even for a closely related topic. A teacher or student may open any single
lesson (via the full Learn library, a game's scoped "Review these topics" view, or a printed
handout) with no guarantee they've seen any other specific lesson first.

## Game rules: read before touching or describing a game

`GAME_RULES.md` (repo root) says what students really do in each of the 17 games: question type,
points, how it ends, screen vs phones, and classroom habits the code does not show (e.g. in Race Track
on screen, students raise a hand instead of shouting). Check the game's entry before writing help text,
a video, a post or an email about it, and update it whenever the game's rules change. Never guess a
classroom habit: ask the owner.

## Other standing conventions

- **Mascots**: teams can pick an emoji mascot independent of team color. When a game has its own
  core-identity icon (e.g. Rocket Fuel's rocket, Vault Heist's vault), add the mascot *alongside*
  it — don't replace it. Generic stand-in icons (a missile, an attack animation) are fine to
  replace outright.
- **Themes (visual)**: `data/themes.ts` presets only skin the shared chrome (welcome/setup/game-select/
  results/My Classes/My Profile/Billing) — individual games keep their own fixed visual identity
  and are never themed. Colors that carry meaning (A1-C1 difficulty rainbow, correct/wrong
  feedback, destructive red) are also never themed.
- **Themes (lesson focus)** — do not call this category "topics": every topic in `topics.ts`/
  `topicOptions.ts` has a `focus` of `"grammar"`, `"vocabulary"`, or `"theme"` — never say or write
  "topic-focus" for this third category, since "topic" is also the generic word for any lesson at
  all (grammar, vocabulary, or theme) and using it for one specific category is what confused
  things the first time. The stored value is literally `"theme"` (code, `topics.ts`'s `category`
  field, and the `classes.focus` column in Supabase all use it), matching what the Setup screen and
  Learn library already show teachers ("Grammar, Vocabulary, or Themes?"). If a change ever
  reintroduces `"topic"` as a `focus`/`category` value, that's a regression of this exact rule —
  fix it back to `"theme"`.
- **Test accounts**: never sign up through the real `AuthScreen` form (sends real emails to
  whatever address is used). Create disposable test accounts via direct SQL insert into
  `auth.users`/`auth.identities` (see any recent Supabase-touching work for the exact template),
  and always fully delete them (in FK order: classes/subscriptions → identities → sessions →
  refresh_tokens → users) once done.
- **Verification scope**: live browser/Supabase verification (disposable accounts, screenshots)
  is for real behavioral or UI risk — new interaction logic, schema changes, anything that could
  plausibly be broken. A clean `tsc -b` plus a source-level diff review is the default bar for
  small, low-risk content or copy edits.
- **Hot Potato fill-in-blank `prompt`s for continuous tenses**: a `prompt` like `"'She ___ cooking
  when I arrived.' (was/were)"` only asks the student to pick the auxiliary — the fixed sentence
  text around the blank must already contain the actual `-ing` verb, or filling in the "correct"
  choice still produces a broken sentence. Caught live: `past_continuous` had
  `"'I ___ TV when you called.' (was/were)"` — answer "was" gives "I was TV when you called.",
  with no verb at all. Run `node app-juegos/scripts/check-hotpotato-continuous-blanks.js` after
  adding/editing Hot Potato content in `present_simple_vs_continuous`, `present_continuous_a1/a2`,
  `past_continuous`, `present_perfect_continuous`, or `future_continuous`. Scoped to those topics
  on purpose — the same `(was/were)`/`(am/is/are)` auxiliary-choice convention is also used for
  plain "to be" conjugation (`to_be`) and second-conditional subjunctive "were" (`second_conditional`),
  neither of which needs an `-ing` verb at all.
- **Hot Potato `hotPotatoPrompts` must never hand the answer away in the prompt**: the `prompt`
  field is read verbatim to the student, so a translation/production prompt that already states
  the target English phrase leaves nothing to actually produce. Caught live (teacher report,
  2026-12-07): `greetings_introductions` had `{prompt:"Say 'see you tomorrow' in English.",
  answer:"See you tomorrow!", ...}` — the English prompt itself states the exact answer. Fixed to
  `"Tell a friend you'll see them again tomorrow."`. This does NOT apply to the many legitimate
  prompts that show every option including the correct one (a `"___"` blank, a `"(was/were)"`
  choice list, an `"'X' or 'Y'"` pair) — those are the established, correct convention and are
  never the bug this rule describes. Run
  `node app-juegos/scripts/check-hotpotato-answer-in-prompt.js` after adding or editing any topic's
  `hotPotatoPrompts` before committing — swept all 2,204 existing items (2026-12-07) and this was
  the only one; it fails (non-zero exit) only on a prompt phrased as an instruction to produce a
  phrase that then states that exact phrase (quoted or not), never on a multi-option presentation.
- **Rocket Fuel / Bounty Board prompts must show the grammar**: the games print the topic name above
  the word (`TopicTag`), and the word itself is the form to use: `'wrote'`, not `'write'`;
  `'am meeting'`, not `'meet'`; `'have just finished'`, not `'just'`, when the topic teaches two
  tenses. A signal word alone (`'already'`) is fine only if the topic name makes the tense clear.
  Before changing many prompts at once, show the owner an old/new list first.
- **Mistake rules (`lib/grammarCheck.ts`)**: solo Bounty Board checks free sentences with fixed rules, no AI. A right sentence called
  wrong is worse than a missed mistake, so a rule stays quiet when unsure. After changing a rule or adding a topic, run
  `npx tsx scripts/check-grammar-rules.ts` in `app-juegos/`. No regex lookbehind there: older iPhones can't load it.
- **`hotSeatWords` are words, never grammar labels**: no "gerund as subject" or "so + adjective".
  Every word needs two hints in `hotSeatClues.ts` and belongs in the yes/no questions of
  `relayQuestions.ts`. Run `npx tsx scripts/check-hot-seat-clues.ts` and
  `npx tsx scripts/check-relay-questions.ts` in `app-juegos/`.
- **Rocket Fuel `use vocabulary in a sentence` content**: Rocket Fuel gives a student ONE
  word/phrase and asks them to build ONE sentence with it — never a pre-built two-line dialogue
  exchange (a `question` with no real word/phrase, just a vague scenario description, and an
  `answer` that's two separate quoted utterances back and forth). Caught live: `what_time_is_it`
  had an item whose `question` was "asking and answering together — a quick time check" and whose
  `answer` was a full Q&A pair — nothing for the student to construct. Run
  `node app-juegos/scripts/check-rocket-fuel-vocab.js` after adding or editing any topic's
  "use vocabulary in a sentence" items before committing — it fails (non-zero exit) only on the
  literal dialogue-exchange pattern (two quoted utterances in one answer). It is NOT a signal to
  flag every two-part answer: reply-tag phrases whose whole grammatical point is responding to a
  preceding statement (e.g. `so_neither`'s "So do I.") are a legitimate, reviewed exception — the
  game is teacher-judged, not auto-graded, so a worked example dialogue there is reference for the
  teacher, not something boxing the student in, and the word/phrase itself is still real and
  singular. See the script's own `ALLOWED_DIALOGUE_TOPICS` list for the current exception set.
  **The `question` is only the word or short phrase, in single quotes** (`"'both'"`, `"'has broken'"`,
  `"'as...as'"`): no dash with a context after it, no grammar description ("past simple of 'go'"), no
  repeats inside a topic. The game promises "a word appears" and gives 10 seconds; the meaning belongs in
  `hint`. For a grammar topic, use real words from the example answer (`'will be opened'`), not the name of
  the tense. Run `npx tsx scripts/check-one-word-prompts.ts` (it also checks that the example uses the word).
  A second, subtler failure mode the script does NOT catch (it needs a human/Claude judgment
  call, not a reliable regex): a `question` bundling two independent words/phrases together
  (e.g. `"'wearing' + 'trainers' in present continuous"`, `"'cash' vs 'card'"`) or an `answer`
  that stitches two different target forms into one utterance (e.g. `"'will' + 'going to' —
  spontaneous decision vs fixed plan"` answered with one sentence using both). Simplify to ONE
  word/phrase per item — check whether the other half already has its own standalone item
  elsewhere in the topic before just deleting it. The one legitimate exception: a topic whose
  own grammar point IS a tense/aspect contrast (e.g. `present_simple_vs_continuous`,
  `present_perfect_continuous`'s "vs simple" item) — there, both forms appearing in one sentence
  is the actual skill being tested, not two bundled targets, so leave those alone. A compound
  grammar structure with two syntactic slots that are inherently one grammar point (`"'so' +
  adjective + 'that'"`, `"'enough' + noun + 'to' + infinitive"`) is also fine — that's one
  structure, not two words.
- **Ideas for later** live in `IDEAS.md` (repo root). When the owner likes an idea but it isn't built right away, add it there in the
  same turn; when it is built, move it to `UPDATES.md`. Nothing on that list is approved to build.
- **Word forms on cards**: cards show dictionary forms ("be used to"). `lib/formNote.ts` writes the note under them and
  `lib/grammarCheck.ts` finds the wrong forms, so a new verb has to be in its lists. After adding `use vocabulary in a sentence`
  items, run `npx tsx scripts/check-word-forms.ts` from `app-juegos/`: it tries right and wrong forms on every card and names verbs the
  rules don't know.
- **Bounty Board second sentences**: after adding a topic or changing its `use vocabulary in a sentence` items, run
  `npx tsx scripts/make-second-sentences.ts` and then `npx tsx scripts/check-own-sentences.ts` from `app-juegos/`. The first finds a second
  right sentence for each card in the topic's own content, for the second computer player. The second checks that the game never
  calls a right example wrong.
- **Billing**: free tier = 1 class + 2 teams per game (the class limit is enforced server-side by
  a Postgres trigger, not just the UI; the team limit is UI-only, a deliberate tradeoff). Paid =
  unlimited classes + up to 5 teams. `public.subscriptions` is Stripe-agnostic by design (a
  `provider` column) so a second payment provider (Mercado Pago is the planned one) can slot in
  without a schema rewrite.
- **Sentence Auction content (`auctionSentences`)**: every sentence must be independently written.
  Never write a correct sentence immediately followed by the same sentence with one word swapped
  to make it wrong — students pattern-match "the second of each near-identical pair is the broken
  one" almost instantly and stop reading. This is the one rule that actually matters here; a
  strictly alternating true/false/true/false sequence with otherwise-independent sentences is not
  a real problem and isn't worth fixing on its own. Run
  `node app-juegos/scripts/check-auction-sentences.js` after adding or editing any topic's
  `auctionSentences` before committing — it fails (non-zero exit) only on the near-duplicate
  pattern; alternation is reported as an FYI-only warning, not something to act on. See the
  comment on `auctionSentences` in `LessonGamesGenerator.tsx` for the same rule inline.
- **Building a topic from a teacher-supplied reference document**: never assume a player has read
  the source document — every game and lesson always assumes the player's only source of knowledge
  is the Learn lesson page itself. Don't lift a specific example phrase or scenario line verbatim
  from the source (e.g. a document's own illustrative dialogue), especially one built around an
  uncommon word the source had to gloss/define for its own reader — that word is then untaught and
  unexplained in ClassCade's own content, silently assuming the player saw the original document.
  A word from the source is fine to reuse *only* if it's actually decomposed and explained through
  the topic's own taught mechanism (e.g. an adjective built from a prefix/suffix the lesson
  explicitly teaches) or if it's common enough that no learner needs it explained at all. When in
  doubt, swap the word for a different, self-contained example rather than the source's own.
- **Vault Heist rewrite-sentence `transform` tags**: give each `transform` tag its own precise
  meaning — Vault Heist shows the tag verbatim (kebab-case → "LIKE THIS") on the lock-reveal card
  *before* the student sees the actual question, promising what kind of transformation is coming.
  If one topic's rewrite items actually test two or more distinguishable sub-skills (e.g. some
  items are prefix-only, others suffix-only), give each its own tag rather than one blanket tag
  covering both — a generic tag shown on every card regardless of which sub-skill that specific
  item tests reads as mislabeled/wrong to a teacher mid-game, even though it's technically a
  content-authoring gap rather than a game-logic bug. This applies just as much to the bare
  `negative`/`question`/`affirmative` tags as to custom ones — those three are reused across many
  topics precisely so unrelated topics' pools don't collide (see `AMBIGUOUS_TRANSFORMS` in
  `VaultHeistGame.tsx`), but that scoping is per-*topic*, not per-tense. A single topic mixing,
  say, present simple and past simple items under a bare `"negative"` tag has the same bug as a
  blanket custom tag: use `transform:"tense-<name>"` + `form:"negative"|"question"` instead (see
  `irregular_verbs` or `past_simple` for the established pattern) whenever one topic's rewrite
  content actually spans more than one tense or structure. The specific, narrow failure mode this
  produces: two items share the exact same `question` fragment text but differ only by `form`
  (one affirmative/implicit, one negative or a question) — with no `form` tag, the admin topic
  browser's "rewrite sentences" list shows what looks like an unlabeled duplicate, and the
  in-game lock reveal doesn't disclose which form is expected (caught live in `past_continuous`,
  2026-11). Run `node app-juegos/scripts/check-vault-form-tags.js` after adding or editing any
  topic's `rewrite sentences` items before committing — it fails (non-zero exit) only on this
  exact duplicate-fragment/missing-form pattern, not on every negative/question-shaped item (most
  rewrite topics — invitations, suggestions, clarification requests, indefinite pronouns — are
  inherently phrased as a question/negative by their own function, not transformed from a
  positive sentence, and don't need the tag).
- **Vault Heist `transform` tags must never name the answer to the skill being tested** — a second,
  distinct failure mode from the one above, caught live in `auxiliary_verbs_be_do`
  (2026-11): its items used `transform:"be-question-negative"`/`"do-question-negative"`, so the
  lock-reveal card literally told the student "use BE" or "use DO" *before* they answered —
  the exact thing the topic exists to make them figure out from the sentence's own verb. Same bug,
  same fix, in `subject_object_questions`'s `"subject-question"`/`"object-question"` tags (told the
  student which word-order the topic is entirely about choosing). Both were merged into one shared,
  non-disclosing tag per topic (bare `"negative"`/`"question"` for auxiliary_verbs_be_do since the
  fragment already made that choice unrecoverable any other way; a fresh neutral tag,
  `"question-word-order"`, for subject_object_questions, chosen to not collide with the unrelated
  existing `"wh-question"` tag).
  The test before giving a topic's rewrite pool a transform tag (or a family of them): **does this
  tag's name supply information the fragment itself withholds, and is recovering that missing
  information the actual grammar point being tested?** If yes, the tag is unauthored content, not
  a label — rename it to something that discloses *which transformation variant is wanted* (that
  part is fine and often necessary) without disclosing *the answer to the inference the student is
  supposed to make*. This is a judgment call, not a script-checkable pattern (a reliable check would
  also misfire on the legitimate uses below), so apply this test by hand to every new topic's
  transform-tag scheme. Calibration — these are NOT the same bug, don't "fix" them:
  `causative-active`/`causative-passive` and `permission-formal`/`permission-informal`/
  `permission-polite` share an identical fragment across tags (e.g. `'use your phone'` → three
  different required registers) but the fragment is genuinely, arbitrarily ambiguous between
  several equally-correct outputs with nothing in the sentence itself to decide between them — the
  tag is disclosing *which variant is wanted*, exactly like a `form` tag does, not revealing an
  inference. `modal-obligation`/`modal-no-obligation` are fine too, for the opposite reason: the
  fragment already contains the modal itself (`'she / have to / wake up early'`), so there's no
  hidden choice to leak — the skill being tested is forming the sentence correctly, not picking the
  modal.
- **Vault Heist rewrite-sentence fragments must only show words that specific answer needs**: the
  `question` field is a literal set of words the player is meant to build the answer from — never
  show a word or clause there that the correct answer for that exact item doesn't use. When one
  scenario's fragment is naturally shared across multiple transform variants that need different
  subsets of it (e.g. an excuse's cause vs. cause+consequence), give each variant its own trimmed
  `question` field rather than reusing the full fragment on every variant. The reverse gap matters
  just as much: if a production lock's own topic has several different valid fixed phrasings for
  the same function (e.g. `invitations`' `invitation-reject` locks in one specific polite-refusal
  opener per item — "I'm afraid", "That's so kind, but", "Thanks for asking, but", etc. — out of
  many equally correct options), the fragment must include that item's own specific fixed-phrase
  words, not just the variable content (event/time/reason) — otherwise the player has no way to
  know which of several correct phrasings the answer key actually expects, and a different, equally
  valid response gets marked wrong purely because nothing ever cued which one to use.
- **Vault Heist answers must keep the fragment's own word order — never silently restructure the
  sentence, non-negotiable**: a player reads a `question` fragment left to right and builds the
  answer by adding grammar glue (conjugating a verb, inserting "is"/"isn't"/"Is", adding articles)
  roughly in place — they do not, and should not be expected to, pick up a chunk from the end of
  the fragment and move it to the front, or invent a different sentence type the fragment never
  suggested. This is a stricter, more fundamental version of the "fragment must only show words the
  answer needs" rule above: even when every word in the fragment genuinely appears in the answer,
  the item is still broken if the answer's *order* doesn't match. Caught live, twice, in the same
  `giving_directions` topic (2026-11) — both earlier "fixes" to it were wrong because they kept
  patching the fragment's wording while leaving the answer's reordering in place: fragment `'the
  bank / be / around the corner, to your left'` kept getting answered as "Turn left for the bank,
  just around the corner" (subject moved from front to middle, a new verb "turn" introduced, the
  location clue's own words scattered around it) — a student reading the fragment in order will
  always produce "The bank is around the corner, to your left" instead, and they are not wrong to.
  The actual fix was to rewrite the *answer* to match the fragment's order (`"The bank is around
  the corner, to your left."`), not to keep reshaping the fragment around an answer that reorders
  it. Same rule for negative/question forms: negate or invert in place (`'the bank / not / be /
  around the corner...'` → `"The bank isn't around the corner..."`; `'the bank / be / around the
  corner...'` → `"Is the bank around the corner...?"`) — never introduce a rule-out-the-opposite
  framing ("It isn't on your right — turn left...") that requires inventing content nowhere in the
  fragment just to explain why the order changed. The test: read the fragment's chunks in order,
  then read the answer's chunks in order — do they line up one-for-one, with only conjugation/
  function-word glue added between them? If producing the answer requires relocating a chunk, the
  answer (not the fragment) is what needs rewriting. **`giving_directions` was the confirmed
  instance; a heuristic-assisted first pass over the rest of Vault Heist's rewrite-sentences
  content has since been done (2026-12) and came back clean, but a fully exhaustive sweep is still
  pending.** `scripts/check-vault-fragment-order.js` flags items where the answer's word order
  looks reordered from the fragment's; every one of its 485 flagged items (out of 6,438 total
  rewrite-sentences items) was read by hand and turned out to be a false positive — legitimate
  English (passive voice, reported speech backshift, causative "have/get X done by Y",
  nominalization, double comparatives, conditional-question fronting, "because"/"despite"/"in
  spite of"/"instead of" clause-fronting, cleft sentences, inversion, relative clauses,
  subject/object question formation), not an authoring mistake — `basic_word_order`'s items are
  even explicitly labeled `(fix the order)`, a deliberate scramble-and-correct exercise the rule
  was never meant to flag. The heuristic only catches one specific signature (a verbatim content
  word landing out of its fragment-relative order), so the ~5,950 items it never flagged at all
  haven't actually been read — a different kind of mistake could still be hiding there unflagged.
  Treat any topic's fragment/answer pair with the same suspicion until it's actually been read by
  eye; this rule is a judgment call, not something a script can fully verify.
- **Minefield's `minefieldGrid` — non-negotiable, check on every single new topic**:
  `MinefieldGame.tsx` hard-codes a 5x5 board (`ROWS = 5, COLS = 5`) and indexes `colLabels`/
  `rowLabels` by that fixed size regardless of how many entries the arrays actually have — a topic
  with fewer than 5 of either isn't a smaller grid, it's tiles rendering `undefined` text to a
  player. **Every `minefieldGrid` must have exactly 5 `colLabels` and exactly 5 `rowLabels`, always
  — count them before moving on, every time, no exceptions.** And both arrays must be real,
  half-sentence-shaped ideas — a genuine sentence opener/subject and a genuine verb-phrase/blank
  continuation — never abstract category labels ("Get = Obtain") or bare topic words. The game
  shows a picked tile's col label + row label side by side plus "+ your idea"; the student builds
  one full sentence combining all three aloud, and the teacher judges it live — there's no
  auto-graded correct/incorrect pairing, so never frame a grid as "match the correct pairs,
  mismatched pairs are the mines" (the mines are random hidden tiles, unrelated to grammar).
  Follow the established shape: `colLabels` = a subject or sentence-opener (e.g. `["I", "She",
  "They", "We", "He"]` or `["I always …", "She needs to …", ...]`), `rowLabels` = a verb-phrase or
  blank-templated continuation (e.g. `["___ (go) to…", ...]` or `["… give up …", ...]`) that reads
  as one coherent sentence stem when combined with any column — see `irregular_verbs`,
  `present_perfect`, or `phrasal_verbs` for the pattern. It's fine for a row's base-form word to
  need student-supplied conjugation depending on the column (that's the actual speaking practice).
  This conversation (`new-topics`) is where every new topic in this repo is authored, so this check
  belongs in the build checklist for every single topic from here on — not something to catch on
  a later audit. Three more things the game-lesson-changes audit found breaking this rule, so check
  all of them together:
  1. **The opener always goes in `colLabels`, never `rowLabels`.** A grid with complete independent
     sentences in `colLabels` and the actual sentence-opener sitting in `rowLabels` has the axes
     backwards — verify the column really is what starts the sentence, not what finishes it.
  2. **Every column must combine grammatically with every row**, including plural/singular
     agreement — e.g. a "One of the…" column needs plural nouns on every row, not a mix of
     singular ones; a linking-verb column needs a predicate adjective on every row, not a bare
     noun that doesn't attach to it.
  3. **Leave a real gap to fill, never a pre-completed sentence.** A column/row that's already a
     fully-formed correct sentence ("My hometown is bigger than most other cities") gives the
     player nothing to produce — just something to read aloud. Use a bracketed base form the
     player must transform themselves (`"___ (big) than…"` → bigger), matching the blank-templated
     convention already required above, applied strictly: if a native speaker could read the cell
     text aloud without changing a single word, it's not testing production.
  4. **`minefieldGrid.instructions` is a real field rendered live to players**, describing which
     axis is "top" vs "side" and how to combine them — not just internal documentation. Any fix
     that swaps or reshapes an axis must update this text too, not just the two label arrays.
- **Spy Among Us `spyRounds` — non-negotiable, check on every single new grammar topic**: for a
  grammar-category topic that teaches ONE target structure, `crewmatePrompt` and `spyPrompt` must
  use that SAME structure, differing only by real-world scenario/topic (e.g. crewmate talks about
  their morning routine, spy talks about their weekend routine — both in present simple). Never
  let the spy's prompt use a genuinely different tense/structure (e.g. crewmate in present simple,
  spy in present continuous) — that turns the spy into an instant-obvious "different verb form"
  giveaway a listening student catches by ear before the content even registers, which defeats the
  actual "spot the odd one out by listening" mechanic. **There is no contrast exception.** The
  game is "catch the spy because they're talking about a different *subject*" — never because they
  used a different grammar form, tense, word-set or register. That holds even for topics whose whole
  lesson is a contrast (`auxiliary_verbs_be_do`, `subject_object_questions`,
  `present_simple_vs_continuous`, `modal_verbs`, `understanding_get`, `articles`...): both prompts
  must ask for the SAME grammar (for a contrast topic, ask both sides to use *both* forms) and
  differ only by real-world scenario. The same goes for vocabulary topics — both sides must be asked
  to use the topic's own vocabulary (never idioms-vs-plain-wording, formal-vs-informal,
  professional-vs-casual, or a neighbouring vocabulary domain for the spy) — and for any pair that
  would differ by person or tense ("you" vs "someone else", present vs childhood). A theme topic
  whose two sides simply take different angles on the subject (advantages vs disadvantages, city vs
  country) is fine — that *is* a different subject. Test every round: if the two prompts were
  swapped between players, could a listener tell who has which one from the *language* alone? If
  yes, rewrite it. History: this rule used to allow "sub-skills this topic exists to teach" as
  contrasts; the teacher removed that exemption (2026-09) after noticing students still caught the
  spy by grammar. Two more rules, both non-negotiable:
  1. **`spyPrompt` must be fully self-contained**, exactly like `crewmatePrompt` — the player
     controlling the spy only ever sees their own prompt during play, never the crewmate's, until
     the post-round reveal. Never phrase it as "…instead", "the same kind of claim", or anything
     else that assumes the reader has also seen the crewmate's prompt.
  2. **Don't hand-author `spyGuessOptions`.** The game builds the guess list itself at runtime by
     pooling every `crewmateTopic`/`spyTopic` string used across that topic's own `spyRounds` (no
     fabricated decoys) — the field itself was removed from every topic and from the `QuestionData`
     type (2026-12), so there's nothing left to accidentally hand-author; don't reintroduce it. What
     actually matters instead: give each round
     genuinely distinct `crewmateTopic`/`spyTopic` label strings (even when two rounds share the
     same grammar, label them differently, e.g. `"...(Duration, Studying)"` vs
     `"...(Duration, Exercising)"`) so the topic has at least 4 rounds contributing 8 distinct
     labels between them — otherwise the auto-built guess pool degenerates into a near-binary
     coin flip.
  **`crewmateTopic`/`spyTopic` naming consistency: all 140 topics swept (2026-12).** The reported
  symptom ("they all kinda look different and are not very organized in name") was originally
  fixed only for `present_perfect`. The actual bug, once correctly scoped: round-to-round label
  FORMAT inconsistency *within one topic* — some rounds wrapped in a `"Name (Scenario)"`
  convention, others bare phrases with no consistent template. (The first attempt at this sweep
  wrongly checked whether crewmate and spy labels shared the same base text — that's expected to
  differ for theme topics, different angles are the whole point; only checking round-to-round
  consistency within a topic gave a clean signal.) Found and fixed 24 topics mixing conventions:
  `phrasal_verbs`, `feelings`, `free_time_hobbies`, `used_to_past`, `cultural_differences`,
  `city_vs_country`, `daily_life_a2`, `food_and_eating`, `ordering_food`, `making_excuses`,
  `comparatives`, `superlatives`, `school_and_study`, `friends_and_family`, `free_time_a2`,
  `my_town_city`, `days_dates_prepositions_time`, `house_objects_rooms_there_is_are`,
  `possessive_adjectives_pronouns`, `describing_locations`, `common_idioms`, `modals_obligation`,
  `modals_possibility`, `media_misinformation` — every one now has exactly 4 rounds contributing 8
  distinct, consistently-formatted labels. Along the way, `media_misinformation` turned out to
  have a more serious bug in 3 of its 4 rounds: the crewmate side used technical/analytical
  vocabulary (fact-check, media literacy, echo chamber, filter bubble) while the spy side was
  written in deliberately plain, jargon-free language — a vocabulary-register tell, the exact
  "no contrast exception" violation the rule above exists to prevent, not just a naming issue.
  Rewrote both sides of all 3 rounds to the same plain register. A new topic's labels should
  still be checked by eye against this same standard — nothing automated catches a repeat of
  either failure mode.
  **Every round also needs prepared talks** for the solo game: 4 short talks (3 crewmates, then the spy) in `src/data/spyTalks.ts`.
  When you add, reword or rename a round, update its talks and run `npx tsx scripts/check-spy-talks.ts` from `app-juegos/`
  (it fails if a round has no talks or if talks are left over from an old name). Rounds in `src/data/spyClips.ts` have ElevenLabs
  recordings. A round with changed talks goes back to the device's voice by itself, until it is recorded again
  (`scripts/generate-spy-voices.ts`, then `scripts/upload-spy-voices.ts`).
- **`cardTasks` — non-negotiable, check on every single new topic**: every game that reads
  `cardTasks` (`CastleGame.tsx`, `CardShuffleGame.tsx`, `ZombieSiegeGame.tsx`,
  `BattleshipGame.tsx`, `KingOfHillGame.tsx`, `RaceTrackGame.tsx`) renders it as `type: "speaking
  task"` — always an open, out-loud response the teacher listens to and judges live, never a typed
  or written one. Two rules follow directly from that and both are non-negotiable:
  1. **Never write a task whose verb implies writing** ("Write a paragraph...", "Write five
     sentences...") — every task is spoken aloud, so use a speaking verb (Say/Describe/Explain/
     Tell/Ask/Talk about/Make a sentence...). "Turn this into formal *writing*" has the same
     problem even without the verb "write" — say "a more formal *sentence*" instead.
  2. **Never dictate the entire expected utterance**, leaving the student nothing to actually
     produce. "Answer this question with 'None': 'How many pets do you have?'" hands over the
     complete answer — there's nothing left to speak except a memorized word. This is different
     from constraining the *form* while leaving the *content* open (a legitimate, common pattern:
     "Say a sentence with 'X'...", "Answer using 'because'...", "Correct this mistake: '...'" —
     all of these require the student to actually construct something). The test: could two
     different students genuinely produce two different, both-correct answers to this exact task?
     If not, it's not a speaking prompt, it's a script.
  Caught live in gameplay: a `quantifiers` task read "Answer this question with 'None': 'How many
  pets do you have?'" and another read "Write a short paragraph about your city..." while the
  in-game UI showed "SPEAKING PROMPT" / "Open response — teacher listens and judges" — neither
  belonged there. Same fix as the Minefield rule above: this conversation authors every new
  topic's `cardTasks`, so check every single task against both rules before moving on, every time.
- **`choose correct grammar` items must end in a trailing `(option1/option2)` group — non-
  negotiable, check on every single new topic**: Word Whack (`useMoleGame.ts`'s `parseChoices`)
  extracts a topic's mole-whacking choices by regex from the very end of the `question` string —
  it requires the text to end with a parenthesized, slash-separated list of 2-4 options (e.g.
  `"'The homework must ___ finished by Friday.' (must be/must been/must being)"`), with `answer`
  matching one of those options exactly (case-insensitive). Every other game that reads this same
  question type (RaceTrack, Castle, LessonPlanScreen) just displays it as plain text for a teacher
  to judge aloud, so a topic authored with a different phrasing (e.g. `"Which is correct? 'X.' /
  'Y.'"`, answer = the full sentence) looks completely fine everywhere else in the app — the
  breakage only surfaces the moment a teacher picks that topic for Word Whack specifically, where
  it silently yields zero parseable items and the game shows "No multiple-choice content found for
  this topic selection." Caught live: `basic_word_order` had all 20 of its `choose correct
  grammar` items in the alternate full-sentence format, so Word Whack couldn't spawn a single mole
  for it. Fixed by rewriting every item to the blank + `(a/b)` convention; a scripted sweep of all
  135 topics against Word Whack's actual parsing logic confirmed it was the only offender — but
  since nothing else in the app would ever catch a repeat of this, verify the format by eye (or
  with a quick parse check) for every new topic's `choose correct grammar` pool before moving on.
- **"How to Play" videos**: each game's intro screen has a long How to Play button (`HowToPlayBar`)
  right under its description box, above the teams, which opens that game's animated explainer
  video — never autoplaying, the teacher presses play (`components/shared/HowToPlayModal.tsx`,
  which holds the gameId → file map). They replaced the old scripted step-by-step walkthroughs (`data/tutorials/`,
  deleted 2026-11). The videos are built outside this repo (HyperFrames project in
  `Desktop\classcade-videos`, one `games/<game>/build.cjs` each) and hosted on the Vercel Blob
  media store (`video/how-to/<gameId>-vN.mp4` + `.jpg` poster). Blobs are cached for a year, so a
  re-made video is uploaded under a new `-vN` name and the map entry bumped — never overwrite in
  place. Each game's intro block has a one-line comment pointing at this. When you change a game's
  core rules/scoring/phases, flag that its video is now stale and needs a re-make — nothing keeps
  it in sync automatically. A stale video is a UX papercut, not wrong grammar content, so this is
  a reminder rather than an enforced rule.
- **Monthly updates log (`UPDATES.md`, repo root)**: whenever a change merged to `main` is a
  genuinely new feature or a real player/teacher-facing bug fix (not a single wording tweak),
  add a dated one-liner to that month's "Customer-facing" list in `UPDATES.md` before ending your
  turn — plain language a teacher or the marketing conversation can use without translation. This
  is the one place that stays in sync across `new-topics`/`game-lesson-changes`/`new-features`/
  `vault-heist` since no single chat sees what the others ship; read it to catch up, and keep it
  current rather than letting another session discover the gap. A batch of content-only edits
  (topic wording, single-item answer-key fixes) goes in that same month's "Internal /
  content-quality work" list instead, kept brief — that list is not meant to feed customer emails.
  See the file's own header for the full rule.

- **Lesson dates for Google (`src/data/lessonDates.ts`)**: each public lesson page's JSON-LD carries
  `datePublished`/`dateModified`, read from a generated file. After adding or editing lessons in
  `lessons.ts`, run `node scripts/update-lesson-dates.js` from `app-juegos/` (needs full git
  history, not a shallow clone) and commit the regenerated file. A lesson missing from it simply
  ships without dates, never with a made-up one. Added 2026-12 after Ahrefs' Site Audit flagged
  "Article page missing machine-readable dates" on all 140 lessons.
- **About page text lives in `src/data/ourStory.ts`**, shared by `OurStoryScreen.tsx` and the static
  copy `scripts/prerender.ts` writes for Google. Edit the story there, not in the screen.
- **"?" help on teacher screens**: `components/shared/HelpButton.tsx` explains the current screen on
  the screen itself: it outlines the real controls (found by their `data-help="..."` attribute) and
  walks through them with a small box beside each one. Text lives in `data/screenHelp.ts`. Never turn
  it back into a side panel or list; the owner rejected that. Whenever a teacher-facing feature is
  added, renamed, moved or removed, update its entry (and attribute) in the same change. Never put a
  feature teachers need behind a hover-only `title` tooltip, a pale grey button or an unlabeled menu:
  teachers told us they never found those (2026-12).
- **Game start pages**: build them from `components/shared/GameStart.tsx`: `GameSteps` (2-4 short
  numbered steps, not a paragraph) and `GameChoice` (a plain question with choices that say what they
  do, never an ON/OFF switch explained in small grey text). Each game passes its own colors.

- **Topic groups for students (`data/topicGroups.ts`)**: solo games and the practice quiz list topics in small groups. After
  adding a topic, put its id in one group and run `npx tsx scripts/check-topic-groups.ts` from `app-juegos/`.
- **Sound files are mp3 only** (older iPhones can't play ogg). iPhones also ignore `audio.volume`, so play sounds through
  `lib/sounds.ts` / `lib/music.ts`, never with a bare `new Audio()`.
- **"What's new" popup** (`data/whatsNew.ts`): when something teachers would want to know about goes live,
  add it at the top of that list as well as to UPDATES.md. Every teacher sees the popup once a month,
  from the 5th; it shows the newest three items. The home page's "?" help (`welcome` in
  `data/screenHelp.ts`) doubles as the first-time tour for new teachers.

## Git workflow (multiple concurrent focus areas)

Work on this repo is split across parallel conversation threads by concern, each on its own
long-lived branch off `main`:

- **`new-topics`** — adding new topics/question banks to `topics.ts` (+ matching Learn lessons).
- **`game-lesson-changes`** — fixes/changes to the 14 other existing games, or corrections to
  existing Learn lessons/topics content not specific to Vault Heist.
- **`new-features`** — new functionality: new screens, new games, new backend architecture.
- **`vault-heist`** — carved out of `game-lesson-changes` because Vault Heist alone generates a
  disproportionate, recurring stream of content/bug work (see the `vault_heist_needs_work` and
  `vault_heist_content_classification_standard` memory files for the full history) — any work
  scoped to `VaultHeistGame.tsx` or its rewrite-sentences content/locks in `topics.ts` belongs here
  instead of `game-lesson-changes`.

Check out the branch matching the current conversation's focus before making changes, rather than
committing to `main` directly. Merge back (PR or direct merge) when a batch of work is ready. If
`main` has moved since a branch was created, merge `main` into that branch before starting new
work on it, so it isn't building on a stale base.
