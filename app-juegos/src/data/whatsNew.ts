import type { IconName } from "../components/shared/Icon";

// The "What's new" popup on the home page (components/shared/WhatsNew.tsx). To announce something,
// add it at the TOP with the date it goes live. Only things a teacher would want to know about, in
// one or two plain sentences: the popup shows the newest three.
//
// Every teacher sees the popup once a month: it comes back on the 5th (owner's choice, 2026-12-23).
// It skips a month with nothing recent in it, so nobody is shown months-old "news".
export type WhatsNewItem = { date: string; icon: IconName; title: string; body: string };

export const WHATS_NEW: WhatsNewItem[] = [
  { date: "2026-12-26", icon: "robot", title: "Only one team? Play against two others", body: "With one team, computer players join in and collect points for the whole lesson. In most games you choose how good they are." },
  { date: "2026-12-26", icon: "phone", title: "Phones check the word first", body: "In Rocket Fuel, Bounty Board and Order Up, phones tell students when the word is missing. You still mark the grammar." },
  { date: "2026-12-26", icon: "chat", title: "Read your students' sentences", body: "Students can send you the sentences they make when they play alone. Open Students, then tap Good or correct them." },
  { date: "2026-12-25", icon: "hammer", title: "Word Whack shows the mistakes", body: "After each turn you see the questions the team got wrong and the right answers. The review at the end shows which team missed what." },
  { date: "2026-12-25", icon: "controller", title: "Games students can play alone", body: "All 17 games now have versions for one player. Students choose a game and a topic, or what your class covered." },
  { date: "2026-12-25", icon: "phone", title: "Can't scan? Type the code", body: "Students can go to playclasscade.com/join and type the game code on your screen. No account needed." },
  { date: "2026-12-25", icon: "chart", title: "A better page for students", body: "Students can see their quiz scores, what to review and every lesson they finished. After a quiz they can try the ones they missed." },
  { date: "2026-12-23", icon: "people", title: "Add your students", body: "The new Students button gives each class a class code. Students join with it and practice at home." },
  { date: "2026-12-23", icon: "help", title: "Not sure what something does?", body: "Tap the yellow ? on the home page, on Choose a Game or in any game. It shows you what's on that page." },
  { date: "2026-12-23", icon: "phone", title: "Easier to start a game", body: "Each game now opens with three short steps and all the ways to play it, like on your screen or on students' phones." },
];

const SHOWN = 3;
const RESET_DAY = 5;

// The most recent 5th of a month, moved back by `monthsAgo` more months. Local time on purpose.
const periodStart = (now: Date, monthsAgo = 0) =>
  new Date(now.getFullYear(), now.getMonth() - (now.getDate() < RESET_DAY ? 1 : 0) - monthsAgo, RESET_DAY);

// Names the current month-long period, e.g. "2027-01" from 5 January to 4 February 2027.
export function whatsNewPeriod(now = new Date()): string {
  const start = periodStart(now);
  return `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, "0")}`;
}

// Opens by itself only when something was added in this period or the one before it.
export function hasRecentNews(now = new Date()): boolean {
  const oldest = periodStart(now, 1);
  return WHATS_NEW.some(item => new Date(`${item.date}T00:00:00`) >= oldest);
}

export const latestNews = () => WHATS_NEW.slice(0, SHOWN);
