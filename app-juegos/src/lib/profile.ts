import { supabase } from "./supabaseClient";
import type { Profile } from "../types";

// A row always exists by the time a user can call this — a database trigger creates a blank
// profile the instant an account signs up (see the create_profiles_table migration). RLS already
// scopes both of these to the caller's own row, but PostgREST separately refuses to run an
// unfiltered UPDATE/DELETE regardless of RLS, so `.eq("id", ...)` is required even though RLS
// alone would already make it safe.
async function currentUserId(): Promise<string> {
  const { data, error } = await supabase.auth.getUser();
  if (error) throw error;
  if (!data.user) throw new Error("Not logged in.");
  return data.user.id;
}

export async function getProfile(): Promise<Profile> {
  const userId = await currentUserId();
  const { data, error } = await supabase.from("profiles").select("*").eq("id", userId).single();
  if (error) throw error;
  return data as Profile;
}

export async function updateProfile(patch: { displayName?: string; themeId?: string; hasCompletedPlanIntro?: boolean }): Promise<Profile> {
  const userId = await currentUserId();
  const dbPatch: Record<string, unknown> = {};
  if (patch.displayName !== undefined) dbPatch.display_name = patch.displayName || null;
  if (patch.themeId !== undefined) dbPatch.theme_id = patch.themeId;
  if (patch.hasCompletedPlanIntro !== undefined) dbPatch.has_completed_plan_intro = patch.hasCompletedPlanIntro;
  const { data, error } = await supabase
    .from("profiles")
    .update(dbPatch)
    .eq("id", userId)
    .select()
    .single();
  if (error) throw error;
  return data as Profile;
}

// Answering the monthly-update question, from anywhere (sign-up follow-through, the one-time prompt,
// or the My Profile toggle) — any answer also marks the prompt as seen so it never comes back. The
// consent timestamp is stamped by a database trigger, not sent from here.
export async function setMarketingOptIn(optIn: boolean): Promise<void> {
  const userId = await currentUserId();
  const { error } = await supabase
    .from("profiles")
    .update({ marketing_opt_in: optIn, marketing_prompt_seen: true })
    .eq("id", userId);
  if (error) throw error;
}

// Google sign-up can't carry the sign-up form's checkbox through the OAuth redirect the way
// email sign-up does (auth metadata → handle_new_user), so its answer is parked here and applied on
// first login (App.tsx). If it's ever lost (different browser, cleared storage), that account just
// gets the one-time question instead — never a silent opt-in.
const PENDING_OPT_IN_KEY = "classcade.pendingMarketingOptIn";

export function parkPendingMarketingOptIn(optIn: boolean): void {
  try { localStorage.setItem(PENDING_OPT_IN_KEY, optIn ? "1" : "0"); } catch { /* storage blocked */ }
}

export function takePendingMarketingOptIn(): boolean | null {
  try {
    const raw = localStorage.getItem(PENDING_OPT_IN_KEY);
    if (raw === null) return null;
    localStorage.removeItem(PENDING_OPT_IN_KEY);
    return raw === "1";
  } catch {
    return null;
  }
}

// The only way an account's type changes — a database trigger blocks a direct UPDATE of role. The
// function itself refuses to turn an account that already has classes into a student account, and
// its error message is written to be shown to the person as-is.
export async function chooseRole(role: "teacher" | "student"): Promise<void> {
  const { error } = await supabase.rpc("set_my_role", { new_role: role });
  if (error) throw error;
  // The monthly update email is for teachers only. Every sign-up form defaults to "yes" (set before
  // anyone has said what they are), so becoming a student switches it off right here. Best effort:
  // the role change above already succeeded and must not be undone by this.
  if (role === "student") await setMarketingOptIn(false).catch(() => {});
}

// A student who signed up from a student page (or the phone landing) already said what they are, so
// the teacher/student question is skipped for them. The answer is parked here across the email
// confirmation / Google redirect and used once, on first login (App.tsx). Never changes an account
// that has already chosen.
const PENDING_ROLE_KEY = "classcade.pendingSignupRole";

// Stored with a timestamp so a marker left behind by an abandoned sign-up (or one finished on another
// device) can't turn a different person's account on this browser into a student weeks later.
const PENDING_ROLE_TTL_MS = 3 * 24 * 60 * 60 * 1000;

export function parkPendingSignupRole(role: "student"): void {
  try { localStorage.setItem(PENDING_ROLE_KEY, JSON.stringify({ role, at: Date.now() })); } catch { /* storage blocked */ }
}

// A teacher sign-up on this browser cancels any student marker left by someone else earlier.
export function clearPendingSignupRole(): void {
  try { localStorage.removeItem(PENDING_ROLE_KEY); } catch { /* storage blocked */ }
}

export function takePendingSignupRole(): "student" | null {
  try {
    const raw = localStorage.getItem(PENDING_ROLE_KEY);
    if (raw === null) return null;
    localStorage.removeItem(PENDING_ROLE_KEY);
    const parsed = JSON.parse(raw) as { role?: string; at?: number };
    return parsed.role === "student" && typeof parsed.at === "number" && Date.now() - parsed.at < PENDING_ROLE_TTL_MS ? "student" : null;
  } catch {
    return null;
  }
}

const BRANDING_BUCKET = "branding";
type BrandingKind = "avatar" | "logo";
const BRANDING_COLUMN: Record<BrandingKind, "avatar_url" | "org_logo_url"> = { avatar: "avatar_url", logo: "org_logo_url" };

// Overwrites any previous upload of the same kind for this user (fixed filename, `upsert: true`)
// rather than accumulating orphaned files — a teacher only ever needs their single current
// picture/logo, never a history of past ones. The `?t=` cache-bust is needed because the URL
// itself doesn't change on re-upload, so without it the browser (and any already-open tab) would
// keep showing the old cached image.
async function uploadBrandingImage(kind: BrandingKind, file: File): Promise<string> {
  const userId = await currentUserId();
  const ext = file.name.split(".").pop() ?? "png";
  const path = `${userId}/${kind}.${ext}`;
  const { error: uploadError } = await supabase.storage.from(BRANDING_BUCKET).upload(path, file, { upsert: true });
  if (uploadError) throw uploadError;
  const { data } = supabase.storage.from(BRANDING_BUCKET).getPublicUrl(path);
  const url = `${data.publicUrl}?t=${Date.now()}`;
  const { error: updateError } = await supabase.from("profiles").update({ [BRANDING_COLUMN[kind]]: url }).eq("id", userId);
  if (updateError) throw updateError;
  return url;
}

// Clears the profile's pointer to the image; the storage object itself is left in place (harmless
// — the fixed filename means the next upload of that kind just overwrites it via `upsert`).
async function removeBrandingImage(kind: BrandingKind): Promise<void> {
  const userId = await currentUserId();
  const { error } = await supabase.from("profiles").update({ [BRANDING_COLUMN[kind]]: null }).eq("id", userId);
  if (error) throw error;
}

export const uploadAvatar = (file: File) => uploadBrandingImage("avatar", file);
export const uploadOrgLogo = (file: File) => uploadBrandingImage("logo", file);
export const removeAvatar = () => removeBrandingImage("avatar");
export const removeOrgLogo = () => removeBrandingImage("logo");
