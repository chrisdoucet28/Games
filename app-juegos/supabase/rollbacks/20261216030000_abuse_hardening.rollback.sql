drop trigger if exists cap_class_topic_coverage_trigger on public.class_topic_coverage;
drop trigger if exists cap_class_members_trigger on public.class_members;
drop trigger if exists cap_lesson_completions_trigger on public.lesson_completions;
drop function if exists public.cap_class_topic_coverage();
drop function if exists public.cap_class_members();
drop function if exists public.cap_lesson_completions();
alter table public.class_suggestions drop constraint if exists class_suggestions_topic_len;
alter table public.class_topic_coverage drop constraint if exists class_topic_coverage_topic_len;
alter table public.student_wardrobe drop constraint if exists student_wardrobe_equipped_size_guard;
alter table public.feedback drop constraint if exists feedback_game_id_length_guard;
-- The previous feedback trigger function (per-user limit only) is in the original migration history.
