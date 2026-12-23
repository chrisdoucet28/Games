import type { User } from "@supabase/supabase-js";
import { supabase } from "./supabaseClient";

// Remembers which one-time notices a teacher has already closed: the first-time tour, and this
// month's "What's new". Saved on the account itself (auth user_metadata, so no table is needed) so
// it follows the teacher to other computers, with a copy in this browser in case that save fails.
export type SeenNotices = { tour?: boolean; whatsNew?: string };

const NEW_TEACHER_DAYS = 30;
const storageKey = (userId: string) => `classcade_notices_${userId}`;

function readLocal(userId: string): SeenNotices {
  try { return JSON.parse(localStorage.getItem(storageKey(userId)) ?? "{}") ?? {}; } catch { return {}; }
}

export function getSeenNotices(user: User): SeenNotices {
  const saved = (user.user_metadata?.notices ?? {}) as SeenNotices;
  const local = readLocal(user.id);
  // Periods look like "2027-01", so the later one is simply the larger string.
  const whatsNew = [saved.whatsNew, local.whatsNew].filter((p): p is string => typeof p === "string").sort().pop();
  return { tour: Boolean(saved.tour || local.tour), whatsNew };
}

export function markNoticesSeen(user: User, seen: SeenNotices) {
  const notices = { ...getSeenNotices(user), ...seen };
  try { localStorage.setItem(storageKey(user.id), JSON.stringify(notices)); } catch { /* private mode: the account copy below still works */ }
  supabase.auth.updateUser({ data: { notices } }).catch(() => {});
}

// The tour is for people who just arrived, not teachers who have used ClassCade for months.
export function isNewTeacher(user: User, now = Date.now()): boolean {
  return now - new Date(user.created_at).getTime() < NEW_TEACHER_DAYS * 86_400_000;
}
