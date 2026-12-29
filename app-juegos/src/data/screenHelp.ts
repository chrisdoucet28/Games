// The "?" help on each teacher screen (components/shared/HelpButton.tsx) — ONLY the features on that
// screen, one plain sentence each. When a feature is added, renamed, moved or removed, update its
// entry here in the same change, or the help will be wrong.
//
// `target` matches a data-help="..." attribute on the real control, which the guide scrolls to and
// highlights. If the control isn't on the page right now (e.g. an option from a game's start page,
// mid-game), the explanation shows in the middle of the screen with `where` added.
export type HelpItem = { name: string; body: string; target?: string; where?: string };
export type ScreenHelp = { title: string; items: HelpItem[] };

const TOP_BAR: HelpItem[] = [
  { name: "Back to games", body: "Not the right game for this class? Go back and choose another one. Points won in this game don't count.", target: "back-to-games" },
  { name: "Save & Exit", body: "Stop in the middle of a game and carry on from the same place next class. You pick or create a class to save it to.", target: "save-exit" },
  { name: "End Game", body: "Finish early. You still see the results, and the points are kept.", target: "end-game" },
  { name: "Music and Sound", body: "Turn the background music or the sound effects on and off separately.", target: "music-sound" },
];

const START = "Choose this on the game's start page.";
const ONE_TEAM = "This shows on the start page when you play with one team.";
const phones = (body: string): HelpItem => ({ name: "Screen or phones", body: `${body} Students scan a game code. No account needed.`, target: "start-where", where: START });
const OPPONENT: HelpItem = { name: "Only one team?", body: "They can play against the computer or against the teacher.", target: "start-opponent", where: ONE_TEAM };
const game = (title: string, items: HelpItem[]): ScreenHelp => ({ title, items: [...items, ...TOP_BAR] });

export const SCREEN_HELP: Record<string, ScreenHelp> = {
  // Also the first-time tour: it opens by itself once for a new teacher (LessonGamesGenerator.tsx).
  welcome: {
    title: "Home",
    items: [
      { name: "Welcome to ClassCade!", body: "Here is a quick look around. It takes less than a minute." },
      { name: "Start a Game", body: "Pick a topic, set up your teams and choose a game. The questions are ready for you.", target: "home-start" },
      { name: "Lesson Plans", body: "A full lesson to teach from your screen, with a game at the end.", target: "home-lessons" },
      { name: "My Classes", body: "Save a class to keep its teams and points, and to see which topics you've covered.", target: "home-classes" },
      { name: "Students", body: "Give your students a class code to join your class, so they can practice at home.", target: "home-students" },
      { name: "Learn", body: "A short lesson for every topic, which you can also print.", target: "home-learn" },
      { name: "Need help?", body: "Tap the yellow ? any time. It explains the page you're on.", target: "help-button" },
    ],
  },
  classes: {
    title: "My Classes",
    items: [
      { name: "New class", body: "Make one for each group you teach. You only do it once.", target: "class-new" },
      { name: "Play", body: "Start a game with this class's teams and points, or carry on with a game you stopped.", target: "class-play", where: "Make a class first to see this." },
      { name: "Students", body: "Get the class code, approve students, and suggest topics for them to review at home.", target: "class-students", where: "Make a class first to see this." },
      { name: "Progress", body: "See every topic this class has covered.", target: "class-progress", where: "Make a class first to see this." },
      { name: "Settings", body: "Show or hide the class on the Leaderboard, or delete it.", target: "class-settings", where: "Make a class first to see this." },
    ],
  },
  students: {
    title: "Students",
    items: [
      { name: "How it works", body: "Student accounts are free and optional. Students never need one to play in class.", target: "students-steps" },
      { name: "Student sentences", body: "Students can send you the sentences they make when they play alone. Tap Good or Correct it. It's optional.", target: "students-sentences", where: "Make a class first to see this." },
      { name: "Your class", body: "Tap here to get the class code and invite link, and to see who has joined. You approve each student.", target: "students-class", where: "Make a class first to see this." },
    ],
  },
  "topic-select": {
    title: "Game Setup",
    items: [
      { name: "Level", body: "Shows only the topics for that level.", target: "topic-level" },
      { name: "Type of topic", body: "Grammar, vocabulary, or real-world themes like food and travel.", target: "topic-focus" },
      { name: "Search", body: "Looking for something? Type part of its name.", target: "topic-search" },
      { name: "Pick your topics", body: "Tap one topic or several. If you pick several, the questions are mixed. Tap again to take one off.", target: "topic-pick" },
      { name: "Select all", body: "Adds every topic in the list. Good for a big review.", target: "topic-all" },
      { name: "Deselect all", body: "Clears your choices so you can start again.", target: "topic-clear" },
      { name: "Continue", body: "Next you set up your teams, then choose a game.", target: "topic-go" },
    ],
  },
  "lesson-plans": {
    title: "Lesson Plans",
    items: [
      { name: "Pick a lesson", body: "Each one is about 30 minutes: you explain, students practice, then they speak. You set up your teams first.", target: "plans-pick" },
      { name: "Search", body: "Looking for something? Type part of its name.", target: "learn-search" },
      { name: "Two ways to sort", body: "By Type groups grammar, vocabulary and themes. Recommended Order shows what to teach first.", target: "plans-order" },
      { name: "Learn", body: "Switch to the short lessons, which you can read or print on one topic at a time.", target: "learn-switch" },
    ],
  },
  "lesson-play": {
    title: "Lesson Plan",
    items: [
      { name: "One step at a time", body: "This shows how far you are. Tap Next or Continue to go on, and Previous to go back.", target: "lesson-step" },
      { name: "Whose turn?", body: "With two or more teams, each question shows the team that answers it." },
      { name: "Answers", body: "Answers stay hidden until you tap the button, so students can try first." },
      { name: "Read or listen", body: "Near the end there is a short real-world text. When it has audio, you choose if students read it or listen first.", target: "lesson-reading" },
      { name: "Finish with a game", body: "The last step can start a game on the same topic, with the same teams.", target: "lesson-game" },
      { name: "Print", body: "Prints the whole lesson as a worksheet. You can do it from any step.", target: "lesson-print" },
      { name: "Exit", body: "Goes back to the list of lessons. Your place isn't saved.", target: "lesson-exit", where: "It shows from step 2." },
    ],
  },
  learn: {
    title: "Learn",
    items: [
      { name: "Pick a lesson", body: "Every game topic has a short lesson. Open one to teach from your screen or to print.", target: "learn-pick" },
      { name: "Search", body: "Looking for something? Type part of its name.", target: "learn-search" },
      { name: "Lesson Plans", body: "Switch to full 30-minute lessons, with practice and speaking.", target: "learn-switch" },
    ],
  },
  "learn-game": {
    title: "This game's topics",
    items: [
      { name: "Your topics", body: "The short lessons for the topics you picked. Open one to go over it with your class.", target: "learn-pick" },
      { name: "Print handouts", body: "Prints all of these lessons together, one after the other.", target: "learn-print-all" },
    ],
  },
  "learn-lesson": {
    title: "Lesson",
    items: [
      { name: "Print", body: "Makes a handout of this lesson for your students.", target: "learn-print" },
      { name: "Start Lesson Plan", body: "Teaches this topic as a full lesson, with practice and speaking.", target: "learn-plan" },
      { name: "See a mistake?", body: "Tell us here if something is wrong or could be better.", target: "learn-flag" },
    ],
  },
  leaderboard: {
    title: "Leaderboard",
    items: [
      { name: "Teams from every class", body: "Points from teams saved in a class show here. Only the team name, mascot and color appear.", target: "board-team" },
      { name: "New start each semester", body: "The points here go back to zero every semester." },
      { name: "Want to stay off it?", body: "Go to My Classes, open the class's Settings, and turn the Leaderboard off." },
    ],
  },
  profile: {
    title: "My Profile",
    items: [
      { name: "Colors", body: "Pick the colors for your ClassCade pages. The games keep their own look.", target: "profile-theme" },
      { name: "Picture and logo", body: "Your logo appears on the handouts you print.", target: "profile-logo" },
      { name: "Save", body: "Tap here to keep a new name or new colors.", target: "profile-save" },
      { name: "Emails", body: "Turn our updates on or off. We write about once a month.", target: "profile-email" },
    ],
  },
  results: {
    title: "Results",
    items: [
      { name: "Points so far", body: "Points from every game add up here, so you can play more than one game in a lesson.", target: "results-points" },
      { name: "Play Again", body: "Choose another game with the same topics. Teams keep their points.", target: "results-again" },
      { name: "Review these topics", body: "Opens the short lessons for what you just played.", target: "results-review" },
      { name: "New Lesson", body: "Pick different topics. Teams keep their points.", target: "results-new" },
      { name: "Finished?", body: "Tap here before your next class comes in, so their game isn't saved to this one.", target: "results-done" },
    ],
  },
  "team-setup": {
    title: "Team Setup",
    items: [
      { name: "Saved Teams", body: "Pick one of your classes here. It brings back the teams and points from last time, and saves today's topics. You can skip it.", target: "setup-class" },
      { name: "Teams", body: "Pick how many teams. Then type names and choose a color and mascot for each one.", target: "setup-teams" },
      { name: "Reset", body: "Puts names, colors and mascots back to normal, with 0 points.", target: "setup-reset" },
      { name: "Phones", body: "Students scan one game code and stay connected for every phone game in the lesson.", target: "setup-phones" },
      { name: "Ready?", body: "Tap here when your teams are set.", target: "setup-go" },
    ],
  },
  "game-select": {
    title: "Choose a Game",
    items: [
      { name: "Pick what your class needs", body: "Tap one or more, like Vocabulary or Writing, to see only those games.", target: "game-filter" },
      { name: "Surprise Me!", body: "Picks a random game for you. If you tapped a need first, it only picks from those games.", target: "surprise" },
      { name: "Change topics", body: "Switch to different grammar or vocabulary. Your teams keep their points.", target: "change-topics" },
      { name: "Edit teams", body: "Change team names, colors, mascots or the number of teams.", target: "edit-teams" },
      { name: "Reset scores", body: "Puts every team back to 0 points.", target: "reset-scores" },
      { name: "Save teams to class", body: "Keeps these teams and their points, so they're ready next lesson.", target: "save-teams" },
      { name: "Review these topics", body: "Opens the short lesson for your topic, to teach or remind the class before playing.", target: "review-topics" },
      { name: "Phone label", body: "Games with this label can be played on students' phones. The rest are played on your screen.", target: "phone-label" },
    ],
  },
  "game:auction": game("Sentence Auction", [
    { name: "When a sentence is wrong", body: "Move on after the explanation, or make teams write the correct sentence to win their bet. You decide if they got it right.", target: "auction-correction", where: START },
    phones("On your screen, teams write down their bet or whisper it to you, and you tap them in when all are ready. On phones, every bet is secret."),
    { name: "Betting points", body: "Each team bets from its own 200 points. What's left at the end is added to their score." },
    { name: "No points left", body: "A team with no points sits out one round, then comes back with 25." },
  ]),
  "game:whack": game("Word Whack", [
    phones("Hit the moles here, or on the playing team's own phone."),
    { name: "Mole speed", body: "How long each mole stays up. The time for each turn doesn't change.", target: "start-difficulty", where: START },
  ]),
  "game:battleship": game("Battleship", [
    { name: "Points", body: "A hit with a correct answer is 60 points. A lucky hit with a wrong answer is 30. A correct answer that misses is 15." },
    OPPONENT,
  ]),
  "game:vault": game("Vault Heist", [
    { name: "Time for each sentence", body: "Give your class more or less time to rewrite each sentence.", target: "start-difficulty", where: START },
    { name: "Out of time", body: "The answer is shown and the next team plays. No lock is lost." },
    { name: "Points", body: "The locks pay 10, 20, 30, 40 and 50 points. A lock pays only the first time a team opens it." },
    { name: "Secret awards", body: "At the end, three surprise awards give extra points. Nothing on screen shows who is winning them." },
    { ...OPPONENT, name: "The computer", body: "With only one team, the computer plays against them. You choose how good it is." },
  ]),
  "game:hill": game("King of the Hill", [
    phones("Phones are only for the moments when two teams fight for a zone."),
    OPPONENT,
  ]),
  "game:hotpotato": game("Hot Potato", [
    { name: "See the questions first", body: "Shows every question and answer in the game, so you can teach anything new before playing.", target: "start-preview", where: START },
    { name: "Answer time", body: "Give teams more or less time. Longer answers also make each round longer.", target: "start-difficulty", where: START },
    { name: "Points", body: "The rounds pay 20, 40, 60, 80 and 100 points to every team except the one holding the potato." },
    { name: "Secret awards", body: "At the end, three surprise awards give extra points. Nothing on screen shows who is winning them." },
  ]),
  "game:castle": game("Castle Defense", [
    { name: "Four moves", body: "Attack, cast a spell, raise a shield or recover. Each one has its own kind of question." },
    OPPONENT,
  ]),
  "game:racetrack": game("Race Track", [
    phones("On your screen, teams raise a hand to answer, no shouting. On phones, they press a buzzer."),
    { name: "The Shop", body: "Teams collect coins on the track and spend them on power-ups, like extra spaces or a shield." },
  ]),
  "game:minefield": game("Minefield", [
    { name: "Wrong on a safe tile", body: "The team gets no points and the tile stays, so another team can try it." },
    OPPONENT,
  ]),
  "game:rocket": game("Rocket Fuel", [
    phones("One team at a time out loud, or everyone typing at once on their phones."),
    { name: "Skip a word", body: "Swap a word that's too hard for a new one. It costs nothing." },
    { name: "Extra time", body: "A correct sentence can give a few extra seconds." },
  ]),
  "game:orderup": game("Order Up", [
    phones("Judge sentences out loud or on paper, or have teams type them on their phones."),
    { name: "Game length", body: "Choose 8, 12 or 18 minutes to fit the time you have.", target: "start-length", where: START },
    { name: "Customer patience", body: "Give teams more or less time to write each sentence.", target: "start-difficulty", where: START },
    { name: "See the words first", body: "Shows the words and grammar that can come up in the game.", target: "start-preview", where: START },
    { name: "Three of the same food", body: "A team that serves the same food three times gets 30 extra points." },
    { name: "Only one team?", body: "The game is the same. They try to serve as many customers as they can before time runs out." },
  ]),
  "game:bounty": game("Bounty Board", [
    phones("Teams write their sentences down, or type them on their phones."),
    { name: "The computer", body: "With only one team, the computer plays against them. You choose how good it is.", target: "start-difficulty", where: ONE_TEAM },
  ]),
  "game:hotseat": game("Hot Seat", [
    { name: "Three ways to play", body: "On your screen, on phones, or on phones with no teams: every team is one student, and everyone else describes. Students scan a game code. No account needed.", target: "start-where", where: START },
    { name: "Use your own words", body: "Type your own list, like famous people or this week's vocabulary.", target: "start-words", where: START },
  ]),
  "game:relay": game("Word Relay", [
    { name: "Three ways to play", body: "On your screen, on phones with every team at once, or on phones taking turns. If every team is one student, choose taking turns: the other teams answer the questions. Students scan a game code. No account needed.", target: "start-where", where: START },
    { name: "Questions and guesses", body: "Every turn is one yes/no question, then one guess if the student wants. Naming a word is a guess. A wrong guess costs no points, but the turn is over. With phones, the teacher can press the same two buttons on the big screen.", where: "During the game." },
    { name: "Need a question?", body: "A student who is stuck can open three ideas and say one out loud. Whoever answers sees the right answer, and the words that don't fit are crossed out.", where: "This button shows during the game." },
    { name: "Rounds", body: "More rounds means more words for every student.", target: "start-length", where: START },
    { name: "Use your own words", body: "Type your own list, like famous people or this week's vocabulary.", target: "start-words", where: START },
  ]),
  "game:cards": game("Card Shuffle", [
    { name: "The star card", body: "A good answer on the star card is 120 points. On any other card it's 30." },
  ]),
  "game:spy": game("Spy Among Us", [
    phones("On phones, each team reads its secret topic in private."),
    { name: "Who else is playing?", body: "With one or two teams, computer players make it four. They say their sentences and vote. The teacher can also play, in the place of one of them.", target: "start-opponent", where: "This shows on the start page when you have one or two teams." },
    { name: "Caught spies get a chance", body: "If the class catches the Spy, the Spy can still score by guessing everyone else's topic." },
  ]),
  "game:zombie": game("Zombie Siege", [
    { name: "No turns", body: "Any team can add as many sentences as they like, whenever they're ready. You decide if each one is good." },
    { ...OPPONENT, name: "Help from the teacher", body: "With only one team, you can defend the house with them." },
  ]),

};
