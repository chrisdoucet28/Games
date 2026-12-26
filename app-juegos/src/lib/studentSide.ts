import { supabase } from "./supabaseClient";

// Which front page a logged-out visitor belongs to. The Learn, quiz and game pages are shared, so "back" has to know if
// someone came from the student page (/students) or the teacher home page (/). Kept in this browser only.
const KEY = "classcade.studentSide";
// "account": was logged in as a student here, so the home page itself shows the student page once the login has run out.
type Side = "visitor" | "account";

const read = (): string | null => { try { return localStorage.getItem(KEY); } catch { return null; } };
export function rememberStudentSide(side: Side = "visitor") { try { localStorage.setItem(KEY, side); } catch { /* storage blocked */ } }
export function forgetStudentSide() { try { localStorage.removeItem(KEY); } catch { /* storage blocked */ } }
export const isStudentSide = () => read() !== null;
export const hadStudentAccount = () => read() === "account";

// After logging out a student sees the student page again, not the teacher home page.
export function logOutStudent() {
  rememberStudentSide();
  window.history.replaceState(null, "", "/students");
  void supabase.auth.signOut();
}
