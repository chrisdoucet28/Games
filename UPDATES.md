# ClassCade Updates Log

Purpose: work on this repo happens across several parallel conversation threads/branches
(`new-topics`, `game-lesson-changes`, `new-features`, `vault-heist` — see CLAUDE.md's "Git
workflow" section). No single chat sees everything the others ship. This file is the one place
that stays in sync across all of them, so:

- **Any session, on any branch, can read this to catch up** on what's shipped recently without
  re-deriving it from git log.
- **It's the source material for the monthly customer-update email** (written in a separate
  marketing conversation — this file is not the email itself, just what feeds it).

**The rule** (also stated in CLAUDE.md): whenever a change that's a genuinely new feature or a
real player/teacher-facing bug fix gets merged to `main`, add a dated one-liner (plus 1-2 sentences
if it needs context) under the current month's "Customer-facing" list below, in plain language a
teacher or marketing writer can use without translation. Pure content/wording edits (a single
sentence fix, a topic's internal naming cleanup) don't need an entry here unless there were enough
of them to be a real pattern worth knowing about — those go in "Internal / content-quality work"
instead, kept brief, and are NOT meant for customer emails.

Start a new `## <Month> <Year>` section at the top of the relevant list the first time something
is logged in a new month.

---

## December 2026

### Customer-facing (new features & fixes)

- **(Dec 30) Spy Among Us: the computer players have real-sounding voices.** Press Listen and each computer player speaks in its own voice. 103 topics have the new voices (all of A1 and A2, and almost all of B1). The other topics still use the device's own voice.
- **(Dec 29) Free worksheets page.** All eight printable grammar worksheets (PDF, A1 to B1) are now on one page: playclasscade.com/worksheets. No account needed. Page 1 explains the grammar, page 2 is practice and page 3 is the answer key. The matching lessons link to their worksheet too.
- **(Dec 30) Spy Among Us: see how the computer players vote.** They now vote one by one in front of everybody, on the big screen and on phones. When a computer player is caught, everybody sees the topics and the one it chooses.
- **(Dec 30) Race Track: fairer teleports.** A teleport now jumps up to 10 spaces forward or back and never into the last 10 spaces, so it can't decide the race.
- **(Dec 29) Rocket Fuel on phones: skip a word.** Students playing on their phones can now skip a word that is too hard, for free, the same as on the big screen.
- **(Dec 29) Vault Heist: a better mix for past simple.** Half of the prompts are now normal past simple sentences (regular and irregular verbs), a quarter are negatives and a quarter are questions. Before, about two thirds were negatives or questions.
- **(Dec 29) Changed your mind about a game?** Every game now has a "Back to games" button at the top. On the start page it goes straight back to the list. In the middle of a game it asks first, and the points from that game don't count. "Surprise Me!" won't pick the same game again right away.
- **(Dec 28) Word Relay is clearer.** Every turn is one yes/no question, then one guess. Naming a word is a guess. There are two buttons now: "Right guess" and "Wrong guess". With phones, the teacher can press them on the big screen too. Without phones, the word stays hidden at the start of every turn until the teacher shows it.
- **(Dec 28) New Word Relay video.** How to Play now shows the one-guess rule, the two buttons and games with several topics.
- **(Dec 28) Word Relay with several topics.** Every secret word now comes from one topic. The game shows which one, and only that topic's words, so it can be guessed in five questions.
- **(Dec 28) The secret word stays secret.** In Word Relay and Hot Seat with phones, the word could show on the big screen for a moment when a student's phone went to sleep. Now it only shows there if the teacher taps "Show the word here".
- **(Dec 27) New Spy Among Us How to Play video.** It now shows how small classes play: computer players join so there are always four players, and the teacher can play too.
- **(Dec 26) Spy Among Us for small classes.** With one or two teams, computer players now join so there are always four players and a real vote. They say their own sentences, vote, and can be the Spy. You choose how good they are. The teacher can also play, in the place of one of them. The old version where two players guess each other's topic is gone.
- **(Dec 26) Help for stuck students in Word Relay.** In class, "Need a question?" gives three yes/no questions to choose from. Whoever answers sees the right answer, and the words that don't fit are crossed out. Students can also tap words to cross them out themselves. It works on the big screen and on phones. A teacher's own word list has the crossing out, but no question ideas.
- **(Dec 26) Word forms are checked on every card.** Cards show a verb as in a dictionary ("be used to", "break the ice"). A short note now says that the verb has to change, on the big screen, on phones and in the games for one student. For one student, Bounty Board now finds sentences like "She break the ice", "He famous for his music" or "I am used to wake up early" for every verb and most adjectives on the cards.
- **(Dec 26) Missing words count in Bounty Board.** For one student, a sentence without the word on the card ("was about leave"), or one that is too short, now becomes a bounty too. Before, the game only gave a reminder. Every computer player now shows a real sentence at the end of the round.
- **(Dec 26) More time to speak.** The microphone now waits through pauses, so slow or shy speakers can finish their sentence.
- **(Dec 26) Your card stays on the screen in Spy Among Us.** In the game for one student, the topic and the prompt are right above the speaking button.
- **(Dec 26) Computer players remember their points.** In a class with one team, the same two computer players come back next lesson with the points they had.
- **(Dec 26) Students stay on the student pages.** "Back" in Learn, the quiz and the games now returns a student to the student page, and it is always at the top.
- **(Dec 26) Your own sentence can become a bounty.** In Bounty Board for one student, the game now spots typical grammar mistakes in the student's sentence. It goes on a WANTED poster, the computer players try to fix it, and if they get it wrong the student can win it back for more points.
- **(Dec 26) Bounty Board with one team is closer to the real game.** The computer players now show their fix of the student's wrong sentence. The teacher judges it, and a wrong fix goes back to the student for more points.
- **(Dec 26) Clearer words in Rocket Fuel and Bounty Board.** The topic name is now above every word, on the big screen and on phones. 142 unclear prompts now show the grammar ("wrote", not "write").
- **(Dec 26) A word list before you start.** Hot Seat and Word Relay for one student now show all the words first, by topic. Grammar labels like "gerund as subject" are gone from both games: every word can be described.
- **(Dec 26) Computer players for a class with one team.** With one team, two computer players (from Robo, Hoot, Dino and Penny) stay
  for the whole lesson and collect points on the scoreboard. Both play in Sentence Auction, Race Track, Rocket Fuel, Bounty Board, Hot
  Seat and Word Relay. One of them plays in Battleship, Vault Heist, King of the Hill, Castle Defense, Hot Potato and Minefield.
- **(Dec 26) Rocket Fuel and Bounty Board prompts are now one word or phrase**, without the extra explanation after it.
- **(Dec 26) King of the Hill names the right team when time runs out.** It could name another team and use up that team's free retry.
- **(Dec 26) Word Relay for one player.** The student asks yes or no questions, crosses out words and types the secret word before two
  computer players find theirs. More than 1,600 prepared questions for 134 topics. All 17 games now work alone.
- **(Dec 26) Hot Seat for one player.** The student reads a hint, types the word and tries to beat two computer players in 3 rounds of
  90 seconds. Extra hints cost points. It has hints for almost 2,000 words.
- **(Dec 26) Phones check the word before sending.** In Rocket Fuel, Bounty Board and Order Up, a student's phone now says when the
  word is missing or the sentence is very short, so the teacher gets fewer unfinished sentences. Students can still send it. In
  Bounty Board and Sentence Auction, a phone won't send a correction that hasn't changed. The teacher still marks the grammar.
- **(Dec 26) Read your students' sentences.** Students in a class can send their teacher the sentences they write or say in the games
  they play alone. The teacher taps Good or corrects the sentence (Students page, or on the phone), and the student sees it on
  their own page. Students choose whether to send them, and scores don't change.
- **(Dec 26) Three more games students can play alone.** Rocket Fuel, Bounty Board and Spy Among Us, so 15 of the 17 games now
  work alone. In Spy Among Us three computer players talk about a topic, and the student listens and finds the odd one out.
- **(Dec 26) Tougher computer players in the solo games.** In Race Track, Sentence Auction, Vault Heist, King of the Hill,
  Castle Defense and Minefield they are right more often and play smarter, so winning on Medium takes some work.
- **(Dec 25) Word Whack shows what each team got wrong.** After every turn the screen lists the questions the team missed, with
  the word they hit and the right one. The review at the end shows which team missed each question. Phones show it too.
- **(Dec 25) Shorter topic lists for students.** Solo games and the practice quiz now show one level at a time, in small groups
  such as "Past and perfect tenses", instead of one very long list.
- **(Dec 25) Solo games sound like the classroom games:** the same music and sound effects, with separate Music and Sounds buttons.
- **(Dec 25) Music no longer goes silent in the middle of a game** when it changes twice in under a second. This was in the
  classroom games too.
- **(Dec 25) Nine more games students can play alone.** Battleship, Vault Heist, King of the Hill, Castle Defense, Hot
  Potato, Order Up, Minefield, Zombie Siege and Card Shuffle now run against the computer, or solo. Students type their
  answers, or say them out loud in the speaking games. Typed answers are marked. Spoken ones are checked only for the
  right words and enough length, not for grammar. Every game asks the same kind of questions as in class.
- **(Dec 25) Race Track alone has the classroom's four zones:** fix the mistake, choose, fill in the blank, speak.
- **(Dec 25) Castle Defense:** "Next Turn" no longer starts an extra turn after the last castle has fallen.
- **(Dec 25) The back button stays at the top** when a student plays or practises, so there is no scrolling to leave.
- **(Dec 25) Fairer multiple-choice questions.** We read all 2,878 and fixed 222: 18 had a wrong or confusing answer and
  204 had a second option that was also right. The fixes show in every game, the practice quiz and lesson plans.
- **(Dec 25) Games students can play alone.** Word Whack, Sentence Auction and Race Track now have one-player versions
  in a new Play tab on the student page, and at playclasscade.com/play without an account. Students pick a topic or what
  their class covered. Games earn XP and coins like quizzes, and show every question they got wrong.
- **(Dec 25) Students can type the game code.** If a phone can't scan, students go to playclasscade.com/join and
  type the 5-character game code on the teacher's screen. No account needed.
- **(Dec 25) Clear names for the two codes.** The *game code* is for playing in class and is new each lesson. The
  *class code* is for joining a class with a student account and stays the same. Every page now uses those names.
- **(Dec 25) Class invite links open the student sign-up.** Before, they opened the teacher one. The class code is
  also kept when a student confirms their email in a new tab.
- **(Dec 25) A better student page.** It now has five tabs: Home, My class, Progress, Badges and Account. Progress
  shows quiz scores by topic, what to review, class games played and won, every finished lesson, and how XP works.
- **(Dec 25) Real characters on the student page.** Students now pick from the same 24 characters the games use,
  with newly drawn hats, glasses and items to dress them up.
- **(Dec 25) Students can review their mistakes.** After a quiz they see each question they missed with its answer,
  and can try just those again. Their level and weekly goal now follow them to a new phone.
- **(Dec 23) New How to Play videos for all 17 games.** Slower, with less text and simple English. When the
  phone version is different, both are shown side by side.
- **(Dec 23) Hot Potato and Vault Heist have new points and secret awards.** Each Hot Potato round and each vault
  lock is worth more than the last. At the end, three surprise awards give extra points.
- **(Dec 23) Zombie Siege has a new look.** A big counter shows how many zombies are left, the prompt and team
  buttons fit next to the map, and a tick shows which teams have spoken. The prompt also no longer gets stuck
  when a team is out.
- **(Dec 23) Battleship is shorter with 5 teams.** They now play on 3x3 boards.
- **(Dec 23) Rocket Fuel on phones: time to think.** Students get 10 seconds before the clock starts, or tap
  "I'm ready". At the end, the losing rockets now fall one at a time.
- **(Dec 23) Easier to read.** Bigger moles and questions in Word Whack, clearer orders in Order Up, bigger topics
  in Spy Among Us, long questions that fit in Race Track, and real points on the King of the Hill zones.
- **(Dec 23) The yellow "?" is on more pages.** Choosing topics, Lesson Plans, Learn, Students,
  Leaderboard, My Profile and the results page now have it. Tap it and the page explains itself.
- **(Dec 23) My Classes is easier to use.** Each class has three tabs: Play, Students and Progress.
  Deleting a class now asks first.
- **(Dec 23) Clearer Team Setup.** The phone code explains what it does, and teams you add or rename
  show up on students' phones right away.
- **(Dec 23) Topics are added to a class by themselves.** Play first and save your teams to a class
  afterwards, and the topics you played are marked as covered. The "Was this game for one of your
  classes?" box after a game is gone.
- **(Dec 23) A new Students page.** The Students button on the home page gives each class a code and
  shows its student list, with three steps for adding students.
- **(Dec 23) Every game is easier to start.** All 17 games open with three short steps in simple
  English and clear choices. Word Relay and Hot Seat now show every way to play in one question, and
  you can switch between your screen and students' phones without losing the choice.
- **(Dec 23) A yellow "?" help button** on the home page, Choose a Game and every game. It explains
  what's on that page, right on the page.
- **(Dec 23) Choose a Game: clearer buttons.** Change topics, Edit teams, Reset scores and Save teams
  are all visible, and Surprise Me sits with the filter it follows.
- **(Dec 23) "What's new" popup and a first-time tour.** The popup comes back on the 5th of each month;
  new teachers get a short tour of the home page instead.
- **(Dec 23) New A2 grammar topic: Making Plans (Present Continuous).** Talking about arranged
  plans and weekends, turning down invitations, and getting the word order right. Comes with a
  lesson, a word-order diagram, a lesson plan, a listening and all the games. The other present
  continuous topics now only cover things happening now or around now.
- **(Dec 23) New B2 grammar topic: Predictions & Impressions.** Ten phrases students often struggle
  to build sentences with (*tends to, is likely to, is known for, seems to…*), with its own Learn
  lesson, lesson plan and a narrated reading, ready to play in the games.
- **(Dec 22) Order Up Diner: fairer, less frustrating timing.** Tickets no longer start with a
  lone grammar item and nothing else to pair it with; a ticket's clock now freezes the moment a
  phone team hits Submit *or* a screen-mode team marks their order "Ready to judge" — so a team
  that finished in time never loses an order just because the teacher couldn't get to it fast
  enough.
- **(Dec 22) Fixed: Resume/Start New Game was pulling in a class's entire team history**, not
  just the teams meant for that session.
- **(Dec 22) Added background autosave during gameplay** (previously only saved at game-end or on
  a deliberate Save & Exit) and **local crash recovery for one-off game sessions that aren't tied
  to a class.**
- **(Dec 22) Bounty Board: the CPU opponent's answers now actually relate to the round being
  played**, instead of occasionally revealing a sentence about a completely different grammar
  point.
- **(Dec 22) Castle & Race Track: speaking-task prompts were quietly showing up about twice as
  often as everything else** in the question pool — fixed.
- **(Dec 21) New stripped-down teacher phone home screen**: classes, join requests, lessons,
  profile, and plan, with a one-tap "Share this lesson" button.
- **(Dec 21) The phone sign-in flow now asks "teacher or student?"** instead of assuming everyone
  joining is a student.
- **(Dec 21) Minefield: fixed a stray "Teacher judges" button, an overlapping explosion
  animation, and a bug where the CPU's move could register twice.**
- **(Dec 18) Spy Among Us: in a 2-team game, every screen now gets the same spy topic**, closing
  a gap where the teacher's own join screen could show something different.
- **(Dec 18) The Practice page no longer crashes if its question-bank download fails** — it
  degrades gracefully instead.
- **(Dec 17) Bounty Board recap screen overhaul**: the teacher can now write in the *correct*
  version of a wrong sentence for the class to see, and the recap shows the CPU's actual answer
  instead of ever mislabeling a student's wrong sentence as the CPU's fix.
- **(Dec 17) Word Whack now has one shared turn clock** that starts correctly regardless of
  whether players join from a class check-in phone or the main screen.
- **(Dec 16) Student accounts, part 1**: a dedicated student landing/home page with 15 earnable
  badges, a weekly goal (replacing the old daily streak), coins, and a mascot wardrobe (hats/
  glasses) that saves to the student's account.
- **(Dec 16) Teachers can now see exactly what a student sees** — a read-only "preview as student"
  view, plus an admin-only view of any real student's home page for support purposes.
- **(Dec 16) Class coverage tracking**: games/lesson-plans starting now record which class they
  covered, retry if the save fails, and let a teacher assign an unlinked session to a class after
  the fact. Students see a "your class covered" card reflecting it.
- **(Dec 16) Teacher-set optional topic suggestions**: teachers can flag extra topics per class;
  students see them as a skippable suggestion card, teachers only see aggregate counts (no
  per-student tracking).
- **(Dec 16) Learn pages redesign**: menu bar, breadcrumb trail, related-lesson links, prev/next
  navigation, a "play this as a game" shortcut, and search.
- **(Dec 16) Promo codes are now redeemed atomically**, with an attempt limit and a hard one-use-
  per-user rule enforced on the database side (previously more exploitable).
- **(Dec 11) Added the EdTech Index badge to the public homepage.**
- **(Dec 7) Rocket Fuel: teachers get a shared Pause button** usable from the main screen.
- **(Dec 7) Hot Potato: fixed a prompt that handed its own answer away**, and swept the rest of
  the topic for the same issue.
- **(Dec 7) Order Up: "finish judging the current order first" is now always visible**, not just
  on hover — much clearer on touch devices.
- **(Dec 7) Bounty Board: added a teacher escape hatch** for when nobody in the room can fix a
  bounty.
- **(Dec 3) Fixed a Word Relay bug where two phones tapping "next" near-simultaneously could skip
  a player in the asking order**, plus a word-bank toggle that reset incorrectly on team switch
  and inverted CPU difficulty.
- **(Dec 1) Fixed a Minefield grid and a Hot Potato hint** that were showing broken/incomplete
  content for two topics.

### Internal / content-quality work (not for customer emails)

- Word Whack: conservative pass trimming 31 "choose correct grammar" items where a second clause
  was purely decorative (didn't affect which multiple-choice option was correct).
- Spy Among Us: unified round-label naming conventions across 24 topics; also caught and fixed a
  vocabulary-register mismatch in `media_misinformation` that was giving listeners a non-grammar
  "tell" for spotting the spy.
- Vault Heist: built and ran a heuristic flagger for fragment/answer word-order mismatches across
  all rewrite-sentence content; all ~485 flagged items turned out to be false positives (legitimate
  advanced grammar), confirming the content is clean so far — a fully exhaustive manual sweep is
  still pending.
- Various single-item content corrections from the feedback table (wording fixes, answer-key
  corrections, a stale explanation rewritten in plainer language) — see `public.feedback` admin
  notes for specifics on any individual item.
- SEO technical fixes from the Ahrefs site audit (meta tags, crawlability — not visible to users
  as a "feature").
