import { supabase } from "./supabaseClient";
import { streakFromDates, localDayKey, type StudentStats } from "../data/studentRewards";
import { fromRow } from "./studentWardrobe";

export interface GrowthStats {
  total_teachers: number;
  total_students: number;
  total_classes: number;
  real_paid_subs: number;
  promo_redeemed_total: number;
}

export interface WeeklySignups {
  week_start: string;
  signups: number;
}

export interface FlaggedGame {
  game_id: string;
  total: number;
  unreviewed: number;
}

export interface AdminTeacher {
  id: string;
  email: string;
  display_name: string | null;
  created_at: string;
  is_paid: boolean;
  class_count: number;
}

export interface AutoFixRun {
  id: string;
  ran_at: string;
  rows_found: number;
  rows_fixed: number;
  rows_skipped: number;
  summary: string;
  had_errors: boolean;
}

export async function getGrowthStats(): Promise<GrowthStats> {
  const { data, error } = await supabase.rpc("admin_growth_stats").single();
  if (error) throw error;
  return data as GrowthStats;
}

export async function getSignupsByWeek(): Promise<WeeklySignups[]> {
  const { data, error } = await supabase.rpc("admin_signups_by_week");
  if (error) throw error;
  return (data ?? []) as WeeklySignups[];
}

export async function getMostFlaggedGames(): Promise<FlaggedGame[]> {
  const { data, error } = await supabase.rpc("admin_most_flagged_games");
  if (error) throw error;
  return (data ?? []) as FlaggedGame[];
}

export async function listTeachers(): Promise<AdminTeacher[]> {
  const { data, error } = await supabase.rpc("admin_list_teachers");
  if (error) throw error;
  return (data ?? []) as AdminTeacher[];
}

export interface MarketingOptIn {
  email: string;
  display_name: string | null;
  opted_in_at: string | null;
}

// Teachers who said yes to the monthly update email (sign-up checkbox, one-time prompt, or the My
// Profile toggle) — the only list that's ever OK to send marketing email to.
export async function listMarketingOptIns(): Promise<MarketingOptIn[]> {
  const { data, error } = await supabase.rpc("admin_marketing_opt_ins");
  if (error) throw error;
  return (data ?? []) as MarketingOptIn[];
}

export async function listAutoFixRuns(): Promise<AutoFixRun[]> {
  const { data, error } = await supabase
    .from("auto_fix_runs")
    .select("*")
    .order("ran_at", { ascending: false })
    .limit(10);
  if (error) throw error;
  return (data ?? []) as AutoFixRun[];
}

// Wipes the whole activity log -- it's just a running feed for the admin panel (the routine's own
// Supabase MCP tools never read it back), so clearing it has no effect on the routine's actual
// queue/status work. `.not("id", "is", null)` is the standard Supabase JS pattern for "delete
// every row" -- the client refuses a bare `.delete()` with no filter at all.
export async function clearAutoFixRuns(): Promise<void> {
  const { error } = await supabase.from("auto_fix_runs").delete().not("id", "is", null);
  if (error) throw error;
}

export interface AdminStudent {
  id: string;
  email: string;
  display_name: string | null;
  created_at: string;
  lessons: number;
  rounds: number;
}

export async function listStudents(): Promise<AdminStudent[]> {
  const { data, error } = await supabase.rpc("admin_list_students");
  if (error) throw error;
  return (data ?? []) as AdminStudent[];
}

type StudentOverview = {
  display_name: string | null;
  lessons: { topic_id: string; completed_at: string }[];
  rounds: { created_at: string; correct: number; total: number }[];
  checkins: number;
  checkin_days?: string[];
  games?: { played?: number; wins?: number; distinct_games?: number } | null;
  wardrobe?: { mascot?: string | null; equipped?: unknown; owned?: unknown; spent?: unknown } | null;
  classes: { class_id: string; class_name: string; topic_ids: string[] }[];
};

// One real student's numbers, turned into exactly what StudentHome shows (same maths the student's own
// page uses), for the admin's read-only "view as student" screen.
export async function getStudentView(studentId: string) {
  const { data, error } = await supabase.rpc("admin_student_overview", { p_student: studentId });
  if (error) throw error;
  const o = data as StudentOverview;
  const stats: StudentStats = {
    lessonsDone: o.lessons.length,
    rounds: o.rounds.length,
    correctAnswers: o.rounds.reduce((n, r) => n + r.correct, 0),
    perfectRounds: o.rounds.filter(r => r.total >= 10 && r.correct === r.total).length,
    streakDays: streakFromDates([...o.lessons.map(l => l.completed_at), ...o.rounds.map(r => r.created_at)]),
    classCheckins: o.checkins,
    classGames: o.games?.played ?? 0, classWins: o.games?.wins ?? 0, classGameVariety: o.games?.distinct_games ?? 0,
    activeDays: [...new Set([...[...o.lessons.map(l => l.completed_at), ...o.rounds.map(r => r.created_at)].map(iso => localDayKey(new Date(iso))), ...(o.checkin_days ?? [])])],
  };
  return {
    stats,
    doneIds: o.lessons.map(l => l.topic_id),
    displayName: o.display_name ?? "",
    wardrobe: o.wardrobe ? fromRow(o.wardrobe) : undefined,
    classes: o.classes.map(c => ({ classId: c.class_id, className: c.class_name, topicIds: c.topic_ids })),
  };
}
