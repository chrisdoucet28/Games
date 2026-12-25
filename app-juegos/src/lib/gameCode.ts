// The two codes a student can meet, and the words for them. Use exactly these names everywhere:
//   "game code"  - 5 characters, new for each lesson, on the teacher's screen when students play on their
//                  phones. No account. Scan it, or type it at /join.
//   "class code" - 6 characters, stays the same, on the teacher's Students page. Joins the class with a
//                  free student account. Typed on the student's home page, or filled in by the invite link.
// The lengths differ (generateSessionCode vs. generate_class_join_code in the database), which is how each
// box can tell a student they typed the other kind.
export const GAME_CODE_LENGTH = 5;
export const CLASS_CODE_LENGTH = 6;

export const cleanCode = (raw: string) => raw.replace(/[^A-Za-z0-9]/g, "").toUpperCase();

// Every phone game runs on the class-level session (ensurePhoneSession), so one address fits them all.
export const gameJoinUrl = (code: string) => `/?classJoin=${encodeURIComponent(code)}`;

// Real pages like /join only exist on the main site: the GitHub Pages copy sits under a subpath with no
// page fallback. null there means "scan only".
export const siteAddress = (path: string): string | null =>
  import.meta.env.BASE_URL === "/" ? `${window.location.host.replace(/^www\./, "")}${path}` : null;

// A student who leaves the "tap your team" screen to log in first gets a way back to the same game.
const RETURN_KEY = "classcade.returnToGame";
export function parkReturnToGame(code: string): void {
  try { sessionStorage.setItem(RETURN_KEY, code); } catch { /* storage blocked */ }
}
export function peekReturnToGame(): string | null {
  try { return sessionStorage.getItem(RETURN_KEY); } catch { return null; }
}
export function clearReturnToGame(): void {
  try { sessionStorage.removeItem(RETURN_KEY); } catch { /* storage blocked */ }
}
