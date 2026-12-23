// The "?" help on each teacher screen (components/shared/HelpButton.tsx) — ONLY the features on that
// screen, one plain sentence each. When a feature is added, renamed, moved or removed, update its
// entry here in the same change, or the help will be wrong.
//
// `target` matches a data-help="..." attribute on the real control, which "Show me" scrolls to and
// highlights. If the control isn't on the page right now (e.g. an option from a game's start page,
// mid-game), the item shows `where` instead of a "Show me" that would do nothing.
export type HelpItem = { name: string; body: string; target?: string; where?: string };
export type ScreenHelp = { title: string; items: HelpItem[] };

const TOP_BAR: HelpItem[] = [
  { name: "Save & Exit", body: "Stop in the middle of a game and carry on from the same place next class. You pick or create a class to save it to.", target: "save-exit" },
  { name: "End Game", body: "Finish early. You still see the results, and the points are kept.", target: "end-game" },
  { name: "Music and Sound", body: "Turn the background music or the sound effects on and off separately.", target: "music-sound" },
];

export const SCREEN_HELP: Record<string, ScreenHelp> = {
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
  "game:auction": {
    title: "Sentence Auction",
    items: [
      { name: "Correction Mode", body: "When a sentence is wrong, teams also have to correct it to win their bet. You decide if the correction is right.", target: "auction-correction", where: "Choose this on the game's start page." },
      { name: "Play on Phones", body: "Teams bet secretly on their own phones by scanning a code. No account needed.", target: "auction-phones", where: "Choose this on the game's start page." },
      { name: "Auction bank", body: "Each team bets from its own 200 points. What's left at the end is added to their score." },
      { name: "Bankrupt teams", body: "A team with no points sits out one round, then comes back with 25." },
      ...TOP_BAR,
    ],
  },
};
