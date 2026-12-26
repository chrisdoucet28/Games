import { createContext } from "react";
import type { QuestionData } from "../types";
import { plainWords } from "./answerCheck";
import { supabase } from "./supabaseClient";

// Teacher review: a student's own sentences from a solo game go to their teacher, who marks them good or
// writes a better version. The database decides who sees what (20261226000000_student_sentences.sql).

export type OwnSentence = { id: string; game: string; topic: string; prompt: string; sentence: string; spoken: boolean };

// The answer box hands over each sentence of the student's own here; SoloScreen keeps them until the game ends.
export const KeepSentence = createContext<((s: Omit<OwnSentence, "id" | "game">) => void) | null>(null);

// One or two words tell a teacher nothing.
export const worthReading = (text: string) => plainWords(text).length >= 3;

// The task in words that make sense away from the game.
export function taskText(q: QuestionData): string {
  if (q.type === "use vocabulary in a sentence") return `Use in a sentence: ${q.question}`;
  if (q.type === "finish the sentence") return `Finish the sentence: ${q.question} …`;
  if (q.type === "minefield") return `One sentence with: ${q.question} + ${q.task ?? ""}`;
  return String(q.question ?? "");
}

// More than this from one game would only bury the teacher.
export const MAX_SENT = 12;

export async function sendSentences(items: OwnSentence[]): Promise<number> {
  const { data, error } = await supabase.rpc("send_my_sentences", { p_items: items.slice(0, MAX_SENT) });
  if (error) throw error;
  return (data as number | null) ?? 0;
}

type Row = { id: string; class_name: string; game_id: string; topic_id: string; prompt: string; sentence: string; spoken: boolean; created_at: string; verdict: "good" | "better" | null; correction: string | null };
export type MySentence = Row & { seen: boolean };
export type StudentSentence = Row & { class_id: string; member_id: string; student_name: string };

export async function getMySentences(): Promise<MySentence[]> {
  const { data, error } = await supabase.rpc("my_sentences");
  if (error) throw error;
  return (data ?? []) as MySentence[];
}

export async function markSentencesSeen(ids: string[]): Promise<void> {
  const { error } = await supabase.rpc("mark_my_sentences_seen", { p_ids: ids });
  if (error) throw error;
}

export async function listStudentSentences(checked: boolean): Promise<StudentSentence[]> {
  const { data, error } = await supabase.rpc("list_student_sentences", { p_checked: checked });
  if (error) throw error;
  return (data ?? []) as StudentSentence[];
}

export async function countStudentSentences(): Promise<number> {
  const { data, error } = await supabase.rpc("count_student_sentences");
  if (error) throw error;
  return (data as number | null) ?? 0;
}

export async function reviewSentences(ids: string[], correction?: string): Promise<void> {
  const { data, error } = await supabase.rpc("review_student_sentences", { p_ids: ids, p_verdict: correction ? "better" : "good", p_correction: correction ?? null });
  if (error) throw error;
  if (!data) throw new Error("This student isn't in your class anymore.");
}
