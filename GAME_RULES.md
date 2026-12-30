# Game rules: what really happens in each of the 17 games

Read the entry for a game **before** writing about it, filming it, writing its help text or
changing it. The code does not show the classroom habits, and guessing from a game's name has
already produced wrong videos (King of the Hill shown as "fix the mistake" when it is "fill in the
blank"; Race Track shown with students shouting).

Rules for this file:
- When a game's scoring, timing, question type or steps change, update its entry in the same change,
  plus its "?" help (`src/data/screenHelp.ts`), and tell the owner its How to Play video is stale.
- **Class habit** lines come from the owner. Never invent one. If a game has none and it matters, ask.
- Numbers were read from the code on 2026-12-23. If the code disagrees, the code is right: fix this file.

## True for every game

- The **teacher judges** spoken and written answers and taps the result. Students never need an account.
- "Screen" = everything on the teacher's screen. "Phones" = students scan a game code (or type it at /join).
- Phones exist in 10 games: Sentence Auction, Word Whack, King of the Hill, Race Track, Rocket Fuel,
  Order Up, Bounty Board, Hot Seat, Word Relay and Spy Among Us. The other 7 are screen only:
  Battleship, Vault Heist, Hot Potato, Castle Defense, Minefield, Card Shuffle and Zombie Siege.
- Theme topics (food, travel...) have mostly speaking content, so games that want a grammar question
  fall back to speaking tasks there.

## A class with one team

- Two computer players, picked from Robo, Hoot, Dino and Penny, stay for the whole lesson. Their points add up from game to game on the
  scoreboard and the results page, but never on the class page. They start again at 0 with "Reset scores", a new team or another class.
- Their points are saved with the class (`rivals` on the team, never shown there), so they come back next lesson where they stopped.
- **Both play** in Sentence Auction, Race Track, Rocket Fuel, Bounty Board, Hot Seat and Word Relay. The start page asks how good they are.
- **One of them plays** in Battleship, Vault Heist, King of the Hill, Castle Defense, Hot Potato and Minefield.
- No computer players in Word Whack, Order Up, Card Shuffle and Zombie Siege. 
- **Spy Among Us:** the lesson's two and one more, so there are four players. The third one's points stay in that game.
- **Race Track:** after the student's turn, each computer player answers and rolls. A wrong answer keeps you where you are, and they still go.
- **Rocket Fuel:** their fuel is secret until the launch and follows how many sentences the student tried.
- **Hot Seat:** they try about as many words as the student did that turn, and at least 4.
- **Bounty Board:** the computer players try to fix the student's wrong sentence first. Their fix (right or wrong, from the rules in
  `lib/grammarCheck.ts`) goes on the poster and the teacher judges it. If it is wrong, or they can't find the mistake, the student can fix it for
  more points. The student gets the computer players' wrong sentences first, with no clock.

## Solo games (students playing alone, `/play`)

Separate, shorter versions for one student. Students type or say the answer, as close to class as possible.
- **Typed answers** are marked by the computer. Capitals, punctuation and short forms don't matter, and a small slip gets one more try.
- **Spoken answers** (or typed instead) are open. The browser turns speech into text. The game only checks that the student used the given
  words and said enough, then shows a model answer if there is one. It does not mark the grammar.
- They look, sound and play as close to the classroom games as one student alone allows: same music, same sound effects.
- **Computer players** answer right about 55-65% of the time on Easy, 75-85% on Medium and 85-95% on Hard (Vault Heist:
  less sure after two locks in one turn). In Race Track they buy and use Rockets; in Sentence Auction one that is behind may
  go ALL IN on the last sentence; in Castle Defense and King of the Hill they pick strong moves.
  A duel in King of the Hill gives the student 35, 25 or 18 seconds (double in theme topics).
- **Race Track:** the classroom board: 60 spaces, the same special spaces, coins and Shop, against two computer players.
  The classroom's zones: 1-15 type the correction, 16-30 choose, 31-45 type the missing word, 46-60 speaking task. Right = roll.
  Medium has 30 seconds to choose, 45 for a missing word and 75 for the rest; Hard 18, 30 and 50; Easy no clock.
- **Sentence Auction:** 10 sentences, 200 coins, bets 25/50/100, ALL IN once, against two computer players. Nobody drops below 25.
- **Word Whack:** 90 seconds, like the classroom phone. On a phone it starts once the phone is sideways.
- **The nine below are the classroom games themselves**, run with one student ("Player 1") against the computer. The student
  answers on their own screen.
  - **Battleship:** the wrong sentence is already in the box; the student corrects it. 4x4 sea, 5 ships each. Easy fires anywhere, Medium and Hard sometimes aim at a ship.
  - **Vault Heist:** write the sentence from the notes. 120, 90 or 60 seconds. The first open vault ends the game.
  - **King of the Hill:** type the missing word. With theme topics only, every hill is a speaking move (opinion, example...),
    as in class. Duels last 40, 30 or 20 seconds, twice that for speaking moves.
  - **Castle Defense:** sword = choose, shield = type the correction, focus = type the word, magic = speaking task.
  - **Hot Potato:** 5 rounds of 60 seconds. The classroom's own quick questions, answered in 36, 28 or 20 seconds. When there is one
    clear answer the game marks it. If not, the student sees the class answer and says whether theirs means the same. Secret awards stay.
  - **Minefield:** the classroom boards. Say a sentence with the top and side words. 7 mines. With two or more topics the words
    change after every round.
  - **Zombie Siege:** the classroom's order: finish the sentence in waves 1-5, speaking tasks in 6-8, longer prompts from 9.
  - **Card Shuffle:** the classroom speaking tasks. 5 rounds, no computer player. Star card 120, any other 30.
  - **Order Up:** 8 minutes, on the classroom's phone screen with the classroom's orders: 1, 2 or 3 things (words and at most one
    grammar point) for 10, 25 or 45 points. The student types one sentence of their own. The game checks the words, "not", the question
    mark and the key words of a grammar point. It does not mark the grammar.
  - **Rocket Fuel:** the classroom's words. Two turns of 120 seconds, 10 seconds to read each word. The bonus seconds add at most
    60 a turn (in class, judging uses them up). The game checks that the word is there and that the student said enough. The
    computer rocket follows the student's pace, so speaking and typing are equally fair. Fuel stays secret until the launch.
  - **Bounty Board** (its own screen, same look): write a sentence with the word, then fix the wrong sentences on the WANTED posters
    before the computer players do. Same points as in class. Fixed rules for typical learner mistakes (`lib/grammarCheck.ts`, no AI) check
    the student's own sentence. A mistake makes it a poster for 40: the computer players try first, and a wrong fix sends it back to the
    student for more points. After three wrong fixes the answer is shown. The rules miss many mistakes, and then the sentence counts as right.
    A verb that has not changed ("she break the ice") or a missing "be" ("he famous for") counts for every verb card (`scripts/check-word-forms.ts`).
    A sentence without the word on the card, or one that is too short, counts as a mistake too (`lib/ownSentence.ts`). A right computer
    player shows the card's example or its second sentence (`data/secondSentences.ts`); with none left it makes a mistake.
  - **Spy Among Us:** 4 rounds with three computer players. They "say" prepared sentences (`data/spyTalks.ts`), and the student can listen
    to them. The student is the spy once, never in round 1. A talk needs at least 8 words. On Hard the sentences are not shown
    again at the vote. It cannot tell if the student's own sentences are really about the topic.
  - **Hot Seat** (its own screen, same look): the student is always in the hot seat, 3 rounds of 90 seconds. Prepared hints
    (`data/hotSeatClues.ts`) take the place of teammates, and the student types the word. One hint: 15 points, two: 10, three: 5. The gaps show
    how many letters. Skipping is free. The computer players get as many words as the student got through (at least 4), so typing speed
    doesn't decide who wins. Grammar labels ("gerund as subject") are left out, so eight grammar topics have too few words on their own.
  - **Word Relay** (its own screen, same look): the classroom's "all at once" way to play. 6 secret words, 5 questions for each. The student
    sees ten possible words, chooses yes/no questions with prepared answers (`data/relayQuestions.ts`), crosses words out and types a
    guess. One guess after each question, same points as in class (300/230/160/80/10). A spelling mistake costs nothing. Two
    computer players look for their own words. Needs a topic with at least 10 words that can be guessed.
- Everything below is about the classroom versions.

**Sentences for the teacher.** A student in a class can send the sentences they made in a solo game to their teacher (at most 12 a game,
three words or more, not skipped ones). The result page asks once; after a yes they go by themselves, and the Account tab turns it on or off.
The teacher taps Good or corrects them on the Students page or the phone's Student sentences. The student reads the answer on their home page.
It never changes a score. Used by every solo game with a free sentence, not by typed answers with one right answer.

## Summary

| Game | Students do | Question type | Phones | How it ends |
|---|---|---|---|---|
| Word Whack | tap the right word | choose correct grammar | yes | 2 turns per team, most points |
| Sentence Auction | judge a sentence and bet | true / false sentences | yes | sentences finish, biggest bank |
| Battleship | say the corrected sentence | correct grammar mistakes | no | last fleet with ships |
| Vault Heist | say the changed sentence | rewrite sentences | no | every vault opened, first finished is best |
| King of the Hill | say the missing word | fill in the blank | duels only | 5-7 rounds, most points |
| Hot Potato | say a short answer fast | Hot Potato prompts | no | 5 rounds, most points |
| Castle Defense | depends on the move | four types, one per move | no | last castle |
| Race Track | answer first | changes by zone | yes | first to the finish |
| Minefield | say a full sentence | grid of words | no | all safe tiles cleared, most points |
| Rocket Fuel | make a sentence with a word | use vocabulary in a sentence | yes | 2 turns per team, then launch |
| Order Up | **write** one sentence | sentence forms, grammar, words | yes | clock runs out, most points |
| Bounty Board | **write** one sentence, fix others' | use vocabulary in a sentence | yes | up to 8 rounds, most points |
| Hot Seat | describe a word | word list | yes | 3 rounds, most points |
| Word Relay | ask yes/no questions | word list | yes | chosen rounds, most points |
| Card Shuffle | follow a card, then speak | speaking tasks | no | up to 5 rounds, most points |
| Spy Among Us | speak 3-4 sentences, listen, vote | spy rounds | yes | 4 rounds, most points |
| Zombie Siege | say sentences any time | finish the sentence, later speaking | no | house falls, most points |

## Each game

### Word Whack (`whack`)
- One team at a time, 90 seconds, 2 turns each. A sentence with a missing word; hit the mole with the right word.
- 20 points a hit, +5 more for each hit in a row (up to +40 extra). Wrong mole: no points, the run
  resets, new question.
- Moles go down faster as time runs out. Mole speed: Easy, Medium, Hard.
- Phones: the playing team hits the moles on its own phone.
- After each turn, "Look at these again" lists that team's wrong answers with the right ones (also on its phone). The final
  review shows which team missed each question.

### Sentence Auction (`auction`)
- Everyone sees one sentence. Each team decides true or false **and** bets 25, 50, 100 or everything,
  from its own bank of 200. Right: win the bet. Wrong: lose it.
- Optional correction: a team that says a wrong sentence is wrong must also give the correct sentence to win.
- On phones, a correction that is still the same wrong sentence can't be sent.
- Bank at 0: sit out one round, then return with 25. The final bank is added to the team's score.
- **Class habit:** the choice and the bet are **secret**. On screen, teams whisper them to the teacher
  or write them down, so other teams do not hear. On phones they are private by themselves.

### Battleship (`battleship`)
- Choose a team (with 3+ teams), choose a square (25 seconds), then say the corrected sentence.
- Correct + ship 60. Correct + no ship 15. Wrong + ship 30. Wrong + no ship 0.
- 2 teams: 5x5 board, 7 ships. 3-4 teams: 4x4 board, 5 ships. 5 teams: 3x3 board, 4 ships (bigger boards
  took up to an hour). No ships left = out.
- **Class habit:** with 3+ teams, everybody attacks the team that is doing best.

### Vault Heist (`vault`)
- Dice decide the order. A card shows how to change the sentence (for example NEGATIVE), then the words appear.
- Right: one lock opens and the **same team goes again**. Locks pay 10, 20, 30, 40, 50, and each one pays
  only the first time a team opens it. Wrong: the last lock closes and the
  turn passes. Out of time: no lock is lost, the answer shows, next team.
- 5 locks open the vault. Finish bonus 100 / 50 / 33. Time per sentence 40, 30 or 25 seconds.
- **Secret awards** at the end: Lightning (fastest right answer) 100, Perfect Thief (fewest wrong or late
  answers) 100, Hot Streak (most locks opened in a row) 150. Ties all get full points. Never show these
  counts during the game: they are a surprise.
- **Class habit:** students **say** the sentence. Nobody writes in this game.

### King of the Hill (`hill`)
- Dice decide the order each round. Choose a zone, then fill in the blank. A free zone + right answer = yours.
- A zone another team owns = a duel on the same question; first correct answer wins. Taking it +30, defending it +20.
- End of each round, every zone you own pays: centre 50, North and South 30, all others 20.
- 2 teams: 5 zones, 7 rounds. 3 teams: 7 zones, 6 rounds. 4-5 teams: 9 zones, 5 rounds.
- Theme topics: zones become speaking moves (give your opinion, ask a question, give an example...).
- **Class habit:** in a duel on screen, students raise a hand. Phones are only used for the duels (buzz in).

### Hot Potato (`hotpotato`)
- Everyone starts at 0. The team with the potato answers (15, 20, 25 or 30 seconds).
- Right: the potato moves to the next team. Wrong or too slow: keep it and get a new question.
- When the round clock ends, the team holding it gets 0 and every other team gets points. 5 rounds, worth
  20, 40, 60, 80 and 100.
- **Secret awards** at the end: Lightning (fastest right answer) 50, Big Brain (most right answers) 75,
  Cool Hands (held the potato least time) 100. Ties all get full points. Never show these counts during
  the game: they are a surprise.
- The teacher can look at all the questions before starting.

### Castle Defense (`castle`)
- Choose a move (25 seconds). Each move always has the same question type:
  Sword = choose the right word, Magic = speaking, Defend = fix the mistake, Focus = fill in the blank.
- Right: the move works. Wrong: the turn ends.
- 150 HP. Attacks roll a die: damage is die x 5 x level. Magic costs 50 MP and does 1.75 times the damage.
- Start with 20 MP, +8 each turn, Focus +30. Defend halves damage for 3 turns and gives 20 points.
- 0 HP = the castle falls. Last castle wins.
- **Class habit:** with 3+ teams, everybody attacks the team that is doing best.

### Race Track (`racetrack`)
- All teams see the same question. The first team to answer correctly rolls and moves. 60 spaces.
- The question type follows the **leading** car: 1-15 fix the mistake, 16-30 choose, 31-45 fill in
  the blank, 46-60 speaking.
- A wrong answer locks that team out until the next question; the others can still try.
- A teleport jumps up to 10 spaces forward or back, and never into the last 10 spaces.
- Special spaces (boost, shortcut, mud, trap, teleport, shield, coin, lucky, question). Coins buy
  help in the Shop: Rocket 15, Swap 20, Shield 10, Double Roll 20, Banana Trap 10.
- Finish points 300 / 195 / 120 / 60 / 30. One student alone races a clock (45, 30 or 18 seconds).
- **Class habit:** on screen, students **raise a hand** first and then answer. No shouting the
  answer. On phones they press BUZZ first and then say the answer.

### Minefield (`minefield`)
- 5x5 board with 7 hidden mines. Pick a tile, then say one full sentence using the top word, the side
  word and your own idea. Some topics change the words every round.
- Right on a safe tile +75. A mine **-110 even if the sentence is right**. Wrong on a safe tile: 0, and
  the tile stays for another try.
- Ends when all 18 safe tiles are cleared.

### Rocket Fuel (`rocket`)
- Each team gets 2 turns of 120 seconds. A word appears, with 10 seconds to think (the clock waits),
  then make a sentence with it.
- Right: fuel, worth 20 points, and sometimes 5-15 extra seconds. A word can be skipped for free, on screen and on phones.
- Fuel is secret until the launch. Rockets fall one at a time, lowest first. Launch bonus 50 / 30 / 15 / 5.
- Phones: every student on the team gets their own word and **types** a sentence, also with 10 seconds
  to think and an "I'm ready" button. The teacher marks them after the turn.
- **Word check on phones** (also in Order Up and Bounty Board): if a word is missing or the sentence is very short, the phone says so
  before sending. The student fixes it or taps "Send it anyway". One word alone can't be sent. It never checks grammar: the teacher does.

### Order Up (`orderup`)
- Customers wait with 1, 2 or 3 things on their order: a sentence form, a grammar point or a word. A
  team claims a customer and **writes ONE sentence** that has everything on the order.
- 10, 25 or 45 points for 1, 2 or 3 things. Serving the same food three times: +30.
- Wrong: no points lost, the customer goes back and any team can try. Claimed but too slow: -5.
- Orders get harder during the game. 8, 12 or 18 minutes.
- On screen, students write on paper and show the teacher. On phones they type.
- **Class habit:** a real A2 class did not understand this game by the end (owner, December 2026).

### Bounty Board (`bounty`)
- Every team gets the same word and **writes** its own sentence at the same time. Right: 20.
- A wrong sentence becomes a WANTED poster for 40. A **different** team claims it and fixes it. Each
  wrong fix raises it by 20 (60, 80...).
- Up to 8 rounds. On screen, students write on paper and the teacher types it on the board. On phones they type, and a fix that is
  still the same wrong sentence can't be sent.

### Hot Seat (`hotseat`)
- One student cannot see the word. The team describes it: no saying it, no spelling it.
- 90 seconds a turn, 15 points a word, skipping is free, 3 rounds. The teacher can use their own words.
- Three ways to play: screen; phones in teams; phones when **every team is one student** (then all the
  other students describe). Never call the third one "whole class".

### Word Relay (`relay`)
- One student per team cannot see their team's word and asks **yes/no questions** to find it.
- 5 questions per student. Guess on question 1, 2, 3, 4 or 5: 300 / 230 / 160 / 80 / 10. Then a
  teammate comes up with a new word. A round = everyone has had a turn. The teacher chooses the rounds.
- **Every turn: one question, then one guess** (or none). Naming a word is a guess. A wrong guess costs no points, but the turn is over.
- With two or more topics, every word belongs to one topic. Its name is shown, and only that topic's words are the possible words. The
  topics take turns from word to word, so two teams often have different ones.
- Two buttons end a turn: "Right guess" and "Wrong guess" (or no guess). Whoever answers has them on the phone, and the teacher always has
  them on the big screen. They sleep for a moment when a turn starts, so a double tap can't end two turns.
- Without phones, the word is hidden at the start of every turn until the teacher taps "Show the word".
- **"Need a question?"** (free): three ideas from the topic. The student says one out loud; whoever answers sees the right answer. After
  "Wrong guess", the words that don't fit are crossed out. Anyone asking can also tap a word to cross it out. With a teacher's own words
  there are no ideas, only the tapping. On the big screen, "all at once" shows the plain list: every team has a different word.
- Three ways to play: screen (one question, then the next team); phones all at once (needs 2 or more
  phones per team); phones taking turns (the one for teams of one student: other teams answer).
- Screen and phones-taking-turns are the same game.
- With phones, the word is never on the big screen by itself. If no phone can answer, the teacher can tap "Show the word here" (Hot Seat too).

### Card Shuffle (`cards`)
- 4 cards, one has a star. See the star, watch the cards move, every team picks a card (25 seconds;
  two teams may pick the same one). Then each team does the speaking task.
- Correct on the star card 120, correct on another card 30, wrong 0. Up to 5 rounds, faster each time.

### Spy Among Us (`spy`)
- 4 rounds. One team is secretly the spy and has a **different topic with the same grammar**.
- See your card in secret, 2 minutes to prepare quietly, then each team talks (3-4 sentences, never
  naming the topic). Everybody votes.
- Voted for the spy: 60. Spy not caught: spy gets 100. Spy caught: the spy guesses the others' topic,
  right = 60 for the spy, wrong = 80 for every other team.
- **1 or 2 teams:** computer players make it four (three or two of them), with the normal rules. They say prepared sentences
  (`data/spyTalks.ts`) and vote. On Hard their sentences are not shown again at the vote. One team is the spy exactly once, never in
  round 1; with two teams, a team is the spy about half of the rounds.
- **Listen button:** some rounds have recorded voices (`lib/spyVoices.ts`): computer player 1 is always Will, 2 Jessica, 3 Chris. There a computer
  spy is always the player whose voice has the spy's sentence. Other rounds use the device's own voice, for all the players.
- The computer players can't hear students, so when a team is the spy, how often they vote for it depends only on their level.
- The computer players vote one by one after all the people have voted, and everybody sees it (screen and phones). From then on
  the people's votes are fixed. A caught computer spy shows which topic it chooses before the answer comes.
- The teacher can play in the place of one computer player, with one team or two: reads a card, speaks, votes and can be the spy.
- There is always a vote. The old way for two players (guess each other's topic) was removed on 27 Dec 2026.
- With one team on the big screen, its card stays on the screen, unless the teacher plays too.
- On screen, the other teams look down while one team reads its card.

### Zombie Siege (`zombie`)
- All teams protect the **same house**. No turns: any team can say a sentence at any time.
- Rounds 1-5 finish the sentence, 6-8 speaking tasks, 9 and up open prompts. There is time to read first
  (60 seconds in round 1, less later).
- The prompt changes when **every team still in the game** has said a good sentence. The same team can speak
  again and again before that; nobody has to wait. A tick on a team's button means it
  has already spoken on this prompt (it can still speak again).
- The bar at the top counts how many zombies are left in this wave.
- **Class habit:** some students think they must wait for everyone else to speak before they can speak again.
  They don't. Say this clearly when explaining the game.
- Good sentence: +20 and a chair on the weakest door, or (1 in 4) a surprise power-up.
- Guns shoot and reload by themselves (3 bullets). A zombie inside costs one team an axe. Each team has
  2; the third time, that team is out. Waves get bigger and the teacher starts each one.
