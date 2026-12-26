import { useEffect, useState } from "react";
import { useAuth } from "./useAuth";
import { getProfile } from "../lib/profile";
import { isStudentSide } from "../lib/studentSide";
import { isSupabaseConfigured } from "../lib/supabaseClient";

// For the public pages (/learn, /learn/<id>, /practice), which render before any auth code runs in
// App.tsx and must look exactly the same to a logged-out visitor (and to Google) as they always
// have. This never blocks rendering: `isStudent` is simply false until — and unless — a logged-in
// student is confirmed, and `ready` only says whether that answer is final yet.
// `studentSide` is also true for a logged-out visitor who came from the student page, and `home` is where "back" goes.
export function useStudentSession(): { ready: boolean; isStudent: boolean; loggedIn: boolean; studentSide: boolean; home: { href: string; label: string } } {
  const { session, loading } = useAuth();
  const userId = session?.user.id ?? null;
  const [role, setRole] = useState<"teacher" | "student" | null>(null);

  useEffect(() => {
    if (!userId || !isSupabaseConfigured) {
      setRole(null);
      return;
    }
    let cancelled = false;
    getProfile()
      // `role` is undefined until the student_accounts migration exists — treated as a teacher.
      .then(p => { if (!cancelled) setRole(p.role ?? "teacher"); })
      .catch(() => { if (!cancelled) setRole("teacher"); });
    return () => { cancelled = true; };
  }, [userId]);

  const isStudent = role === "student", loggedIn = userId !== null;
  const [cameFromStudents] = useState(isStudentSide);
  const studentSide = isStudent || (!loggedIn && cameFromStudents);
  const home = isStudent ? { href: "/", label: "Back to my page" } : studentSide ? { href: "/students", label: "Back to the student page" } : { href: "/", label: "Back to ClassCade" };
  return { ready: !loading && (!userId || role !== null), isStudent, loggedIn, studentSide, home };
}
