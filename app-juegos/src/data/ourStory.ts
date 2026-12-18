// The words of the "Our Story" page (/about), kept here as plain data so the page a visitor sees
// (components/shared/OurStoryScreen.tsx) and the static copy Google fetches first
// (scripts/prerender.ts) are the same text and can never drift apart. Before this file existed,
// the static copy of /about held only its one-line description (~30 words), which Ahrefs' Site
// Audit flagged as "Low word count" (Dec 2026).
//
// Plain data on purpose (no JSX): prerender.ts imports it through a standalone Node/tsx run.
// The paragraph marked `callout` is shown in the yellow highlight box on the page.
export const OUR_STORY_HEADING = "Hi, I'm Teacher Chris.";

export const OUR_STORY: { text: string; callout?: boolean }[] = [
  {
    text: "I picked up that name teaching English in Korea. The classes I saw work best weren't the ones drilling grammar off a worksheet. They were the ones that turned into a game. Teams, points, a bit of competitive energy in the room, and suddenly a class that could've felt like homework felt like play instead.",
  },
  {
    text: "When I came back to teaching adults, I kept chasing that same feeling. Adults aren't kids, but the instinct held up. People learn better when they're laughing, not memorizing. I wanted my classes to feel less like \"here are ten rules to remember\" and more like \"you already know this, you just haven't noticed the pattern yet.\"",
  },
  {
    text: "Over around seven years of teaching, with kids of just about every age and mostly adults for a long stretch now, I built and rebuilt the games that became ClassCade, class by class, correction by correction. The one rule I never let go of: it had to work the same way no matter the grammar point, the topic, or who was in the room. A present perfect lesson and a past simple lesson shouldn't need two different tools.",
  },
  {
    text: "I know it works because of the students, not because of me. The real test has always been simple: after a round, do they ask what the website is called? They do, over and over, class after class. That's genuinely how ClassCade got built. Hours and hours of real use, watching what actually landed and throwing out what didn't.",
    callout: true,
  },
  {
    text: "ClassCade is that game, opened up for any English teacher to use. Any level, any class size, any topic. I hope it makes your classroom a little louder and a little more fun, the same way it did mine.",
  },
];

export const OUR_STORY_SIGNATURE = "Teacher Chris";
