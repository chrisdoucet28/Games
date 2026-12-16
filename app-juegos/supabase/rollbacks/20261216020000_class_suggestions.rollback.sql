drop function if exists public.class_suggestion_counts(uuid);
drop function if exists public.get_class_suggestions(uuid);
drop function if exists public.set_class_suggestions(uuid, text[]);
drop table if exists public.class_suggestions;
