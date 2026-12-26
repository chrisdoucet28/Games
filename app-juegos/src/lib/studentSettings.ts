import { supabase } from "./supabaseClient";

// A student's study level and weekly goal, kept on their account so they follow them to a new phone.
// shareSentences: the answer to "Show your sentences to your teacher?" (undefined = not asked yet).
// They live in the login's own metadata: small preferences nobody else reads, so no table is
// needed. The home page also keeps a device copy, so they show at once and still work offline.
export type StudentSettings = { studyLevel?: string; weeklyGoal?: number; shareSentences?: boolean };

export type StudentLogin = { settings: StudentSettings; email: string; hasPassword: boolean };

export async function getStudentLogin(): Promise<StudentLogin | null> {
  const { data } = await supabase.auth.getSession();
  const user = data.session?.user;
  if (!user) return null;
  const meta = user.user_metadata ?? {};
  const providers = (user.app_metadata?.providers as string[] | undefined) ?? [];
  return {
    email: user.email ?? "",
    // Someone who only ever used Google has no ClassCade password to change.
    hasPassword: providers.length === 0 || providers.includes("email"),
    settings: {
      studyLevel: typeof meta.study_level === "string" ? meta.study_level : undefined,
      weeklyGoal: typeof meta.weekly_goal === "number" ? meta.weekly_goal : undefined,
      shareSentences: typeof meta.share_sentences === "boolean" ? meta.share_sentences : undefined,
    },
  };
}

export async function saveStudentSettings(s: StudentSettings): Promise<void> {
  const data: Record<string, unknown> = {};
  if (s.studyLevel !== undefined) data.study_level = s.studyLevel;
  if (s.weeklyGoal !== undefined) data.weekly_goal = s.weeklyGoal;
  if (s.shareSentences !== undefined) data.share_sentences = s.shareSentences;
  const { error } = await supabase.auth.updateUser({ data });
  if (error) throw error;
}

export async function sendPasswordLink(email: string): Promise<void> {
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
  if (error) throw error;
}
