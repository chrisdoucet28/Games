-- Also deletes every sentence and teacher note.
drop function if exists public.mark_my_sentences_seen(uuid[]);
drop function if exists public.my_sentences();
drop function if exists public.review_student_sentences(uuid[], text, text);
drop function if exists public.count_student_sentences();
drop function if exists public.list_student_sentences(boolean);
drop function if exists public.send_my_sentences(jsonb);
drop table if exists public.student_sentences;
