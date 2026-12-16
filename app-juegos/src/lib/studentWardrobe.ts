import { supabase } from "./supabaseClient";
import { EMPTY_WARDROBE, type WardrobeState } from "../data/studentWardrobe";

// A student's mascot, owned items and spent coins (see the student_wardrobe migration). Own row only.
// Both functions are best-effort from the home page's point of view: the caller decides how loudly to
// fail, and a database without the table just behaves like an empty wardrobe.
export async function getWardrobe(): Promise<WardrobeState> {
  const { data, error } = await supabase.from("student_wardrobe").select("mascot, equipped, owned, spent").maybeSingle();
  if (error) throw error;
  return data ? fromRow(data) : EMPTY_WARDROBE;
}

export function fromRow(row: { mascot?: string | null; equipped?: unknown; owned?: unknown; spent?: unknown }): WardrobeState {
  return {
    mascot: typeof row.mascot === "string" ? row.mascot : null,
    equipped: row.equipped && typeof row.equipped === "object" ? (row.equipped as WardrobeState["equipped"]) : {},
    owned: Array.isArray(row.owned) ? (row.owned as string[]) : [],
    spent: typeof row.spent === "number" ? row.spent : 0,
  };
}

export async function saveWardrobe(w: WardrobeState): Promise<void> {
  const { error } = await supabase
    .from("student_wardrobe")
    .upsert({ mascot: w.mascot, equipped: w.equipped, owned: w.owned, spent: w.spent, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  if (error) throw error;
}
