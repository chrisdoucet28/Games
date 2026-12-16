import { supabase } from "./supabaseClient";
import type { TeamRosterEntry } from "../types";

// Thin wrappers over the class-membership functions in the 20260921000000_class_membership
// migration. Every write there is a database function that checks who is calling — the tables
// themselves can't be written from the client at all. What each side can see is decided in the
// database too: a teacher only ever gets a student's typed name + status (never an email, never
// attendance); attendance and XP belong to the student.

export type MemberStatus = "pending" | "approved";

// --- Teacher side -------------------------------------------------------------------------------

export type ClassMemberRow = {
  id: string;
  student_name: string;
  status: MemberStatus;
  requested_at: string;
};

// Creates the class's join code the first time it's asked for; afterwards returns the same one.
export async function ensureClassJoinCode(classId: string): Promise<string> {
  const { data, error } = await supabase.rpc("ensure_class_join_code", { p_class_id: classId });
  if (error) throw error;
  return data as string;
}

export async function regenerateClassJoinCode(classId: string): Promise<string> {
  const { data, error } = await supabase.rpc("regenerate_class_join_code", { p_class_id: classId });
  if (error) throw error;
  return data as string;
}

export async function listClassMembers(classId: string): Promise<ClassMemberRow[]> {
  const { data, error } = await supabase.rpc("list_class_members", { p_class_id: classId });
  if (error) throw error;
  return (data ?? []) as ClassMemberRow[];
}

// Approving keeps the student; declining just removes the pending request.
export async function decideClassMember(memberId: string, approve: boolean): Promise<void> {
  const { error } = await supabase.rpc("decide_class_member", { p_member_id: memberId, p_approve: approve });
  if (error) throw error;
}

export async function removeClassMember(memberId: string): Promise<void> {
  const { error } = await supabase.rpc("remove_class_member", { p_member_id: memberId });
  if (error) throw error;
}

// --- Student side -------------------------------------------------------------------------------

export type JoinResult =
  | { ok: true; status: MemberStatus; class_name: string; already?: boolean }
  | { ok: false; error: string };

// Expected problems (wrong code, blank name, too many tries) come back as { ok: false, error } with
// a message written to be shown as-is; only genuine failures throw.
export async function requestJoinClass(code: string, name: string): Promise<JoinResult> {
  const { data, error } = await supabase.rpc("request_join_class", { p_code: code, p_name: name });
  if (error) throw error;
  return data as JoinResult;
}

export async function leaveClass(classId: string): Promise<void> {
  const { error } = await supabase.rpc("leave_class", { p_class_id: classId });
  if (error) throw error;
}

export type MyClass = {
  class_id: string;
  class_name: string;
  school: string | null;
  teacher_name: string | null;
  status: MemberStatus;
  // The saved team this student picked in a Class Check-In, or null if they haven't yet.
  team: TeamRosterEntry | null;
  last_checkin_on: string | null;
  checkins: number;
};

export async function getMyClasses(): Promise<MyClass[]> {
  const { data, error } = await supabase.rpc("my_classes");
  if (error) throw error;
  return (data ?? []) as MyClass[];
}

// Remembers which of the class's saved teams this student picked. Resolves false (never throws)
// when they aren't an approved member or the team isn't that class's — callers on the phone join
// screen treat every failure as "nothing to do", so an account can never get in the way of class.
export async function linkMyTeam(classId: string, rosterId: string): Promise<boolean> {
  try {
    const { data, error } = await supabase.rpc("link_my_team", { p_class_id: classId, p_roster_id: rosterId });
    return !error && data === true;
  } catch {
    return false;
  }
}

// Counts today as a check-in. True only the first time each day; false for everything else.
export async function recordClassAttendance(classId: string): Promise<boolean> {
  try {
    // The student's own calendar day, so a late-evening check-in isn't filed under tomorrow (UTC).
    const now = new Date();
    const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const { data, error } = await supabase.rpc("record_class_attendance", { p_class_id: classId, p_day: day });
    return !error && data === true;
  } catch {
    return false;
  }
}

// One class's saved-team link for the signed-in student (approved members only), for the phone join
// screen — never throws.
export async function getMyClassLink(classId: string): Promise<MyClass | null> {
  try {
    const all = await getMyClasses();
    return all.find(c => c.class_id === classId && c.status === "approved") ?? null;
  } catch {
    return null;
  }
}

// --- Shared (teacher + student) ------------------------------------------------------------------
// Backed by the 20260930000000_class_topic_coverage migration — see its own comment for why this
// exists (classes.selected_topics only ever reflects whatever game is currently in progress).

export type ClassCoverageEntry = { topicId: string; firstCoveredAt: string };

// Called right when a game reaches its Results screen for a class-linked session (see
// LessonGamesGenerator's handleGameEnd) — never throws, same "don't disrupt the moment a game ends
// over a best-effort write" posture as recordClassAttendance's own caller.
// A failed write used to vanish silently (supabase-js returns errors instead of throwing, so the old
// try/catch never saw them). Failures are now parked here and retried the next time the app starts or
// another coverage write happens, so a dropped connection mid-class doesn't lose the topic.
const PENDING_COVERAGE_KEY = "classcade.pendingCoverage";
type PendingCoverage = { classId: string; topicIds: string[] };

function readPending(): PendingCoverage[] {
  try { return JSON.parse(localStorage.getItem(PENDING_COVERAGE_KEY) || "[]") as PendingCoverage[]; } catch { return []; }
}
function writePending(list: PendingCoverage[]) {
  try { localStorage.setItem(PENDING_COVERAGE_KEY, JSON.stringify(list.slice(-20))); } catch { /* storage blocked */ }
}

async function writeCoverage(classId: string, topicIds: string[]): Promise<boolean> {
  try {
    const { error } = await supabase.rpc("record_class_coverage", { p_class_id: classId, p_topic_ids: topicIds });
    return !error;
  } catch {
    return false;
  }
}

// Resolves true when the write landed. Never throws, so it can't disrupt a game or a lesson.
export async function recordClassCoverage(classId: string, topicIds: string[]): Promise<boolean> {
  if (topicIds.length === 0) return true;
  const ok = await writeCoverage(classId, topicIds);
  if (!ok) writePending([...readPending(), { classId, topicIds }]);
  return ok;
}

// Retries anything that failed earlier. Called once when a teacher's app loads.
export async function flushPendingCoverage(): Promise<void> {
  const list = readPending();
  if (list.length === 0) return;
  writePending([]);
  for (const item of list) {
    if (!(await writeCoverage(item.classId, item.topicIds))) writePending([...readPending(), item]);
  }
}

export async function getClassCoverage(classId: string): Promise<ClassCoverageEntry[]> {
  const { data, error } = await supabase.rpc("get_class_coverage", { p_class_id: classId });
  if (error) throw error;
  return ((data ?? []) as { topic_id: string; first_covered_at: string }[]).map(row => ({ topicId: row.topic_id, firstCoveredAt: row.first_covered_at }));
}

// --- Teacher suggestions -------------------------------------------------------------------------
// Optional "worth reviewing" topics a teacher sets on a class (20261216020000_class_suggestions).
// Students see them as a skippable card; the teacher sees only counts, never which student.

export const MAX_CLASS_SUGGESTIONS = 8;
export type SuggestionCount = { topicId: string; done: number; members: number };

export async function getClassSuggestions(classId: string): Promise<string[]> {
  const { data, error } = await supabase.rpc("get_class_suggestions", { p_class_id: classId });
  if (error) throw error;
  return ((data ?? []) as { topic_id: string }[]).map(r => r.topic_id);
}

export async function setClassSuggestions(classId: string, topicIds: string[]): Promise<void> {
  const { error } = await supabase.rpc("set_class_suggestions", { p_class_id: classId, p_topic_ids: topicIds });
  if (error) throw error;
}

export async function getSuggestionCounts(classId: string): Promise<SuggestionCount[]> {
  const { data, error } = await supabase.rpc("class_suggestion_counts", { p_class_id: classId });
  if (error) throw error;
  return ((data ?? []) as { topic_id: string; done_count: number; member_count: number }[])
    .map(r => ({ topicId: r.topic_id, done: Number(r.done_count), members: Number(r.member_count) }));
}

// Teacher side, called quietly when a class-linked game ends: which game, and each saved team's rank
// (0 = first). Teams that aren't saved class teams are skipped. Never throws; nothing shows on screen.
export async function recordClassGame(classId: string, gameId: string, results: { rosterId: string | null; rank: number }[]): Promise<void> {
  const rows = results.filter(r => r.rosterId).map(r => ({ roster_id: r.rosterId, rank: r.rank }));
  if (rows.length === 0) return;
  try { await supabase.rpc("record_class_game", { p_class_id: classId, p_game_id: gameId, p_results: rows }); } catch { /* best effort */ }
}

// Student side: totals from class games their linked team played in. Zeros on any failure.
export async function getMyClassGameStats(): Promise<{ played: number; wins: number; distinctGames: number }> {
  try {
    const { data, error } = await supabase.rpc("my_class_game_stats");
    if (error || !data) return { played: 0, wins: 0, distinctGames: 0 };
    const d = data as { played?: number; wins?: number; distinct_games?: number };
    return { played: d.played ?? 0, wins: d.wins ?? 0, distinctGames: d.distinct_games ?? 0 };
  } catch { return { played: 0, wins: 0, distinctGames: 0 }; }
}
