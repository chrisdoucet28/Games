-- Optional "suggested by your teacher" topics on a class. A teacher picks a few topics worth
-- reviewing; approved students see them as a gentle, skippable card. Nothing is mandatory: there are
-- no due dates, no overdue state, and a teacher only ever sees HOW MANY students finished each topic
-- (never which ones), so it can't become a checklist to police.
-- Rollback: supabase/rollbacks/20261216020000_class_suggestions.rollback.sql

create table public.class_suggestions (
  class_id uuid not null references public.classes (id) on delete cascade,
  topic_id text not null,
  suggested_at timestamptz not null default now(),
  primary key (class_id, topic_id)
);
alter table public.class_suggestions enable row level security;
-- No direct policies: every access goes through the functions below (same posture as class_topic_coverage).
revoke all on public.class_suggestions from anon, authenticated;

-- Teacher-only. Replaces the class's whole list (max 8) so removing a suggestion is just leaving it out.
create or replace function public.set_class_suggestions(p_class_id uuid, p_topic_ids text[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  ids text[];
begin
  if auth.uid() is null then
    raise exception 'Not logged in.';
  end if;
  if not exists (select 1 from public.classes where id = p_class_id and user_id = auth.uid()) then
    raise exception 'That class is not yours.';
  end if;
  select coalesce(array_agg(t), '{}') into ids
  from (select distinct t from unnest(coalesce(p_topic_ids, '{}')) as t limit 8) s;
  delete from public.class_suggestions where class_id = p_class_id and not (topic_id = any (ids));
  insert into public.class_suggestions (class_id, topic_id)
  select p_class_id, t from unnest(ids) as t
  on conflict (class_id, topic_id) do nothing;
end;
$$;

-- Teacher or approved student member. Empty for anyone else.
create or replace function public.get_class_suggestions(p_class_id uuid)
returns table (topic_id text, suggested_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Not logged in.';
  end if;
  if not exists (select 1 from public.classes where id = p_class_id and user_id = auth.uid())
     and not exists (select 1 from public.class_members where class_id = p_class_id and student_id = auth.uid() and status = 'approved') then
    return;
  end if;
  return query
  select s.topic_id, s.suggested_at from public.class_suggestions s
  where s.class_id = p_class_id order by s.suggested_at;
end;
$$;

-- Teacher-only: for each suggested topic, how many approved students have finished its lesson, and how
-- many approved students there are. Counts only, no names.
create or replace function public.class_suggestion_counts(p_class_id uuid)
returns table (topic_id text, done_count bigint, member_count bigint)
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Not logged in.';
  end if;
  if not exists (select 1 from public.classes where id = p_class_id and user_id = auth.uid()) then
    return;
  end if;
  return query
  select s.topic_id,
    (select count(distinct m.student_id) from public.class_members m
       join public.lesson_completions lc on lc.user_id = m.student_id and lc.topic_id = s.topic_id
      where m.class_id = p_class_id and m.status = 'approved'),
    (select count(*) from public.class_members m where m.class_id = p_class_id and m.status = 'approved')
  from public.class_suggestions s where s.class_id = p_class_id order by s.suggested_at;
end;
$$;

revoke all on function public.set_class_suggestions(uuid, text[]) from public, anon;
revoke all on function public.get_class_suggestions(uuid) from public, anon;
revoke all on function public.class_suggestion_counts(uuid) from public, anon;
grant execute on function public.set_class_suggestions(uuid, text[]) to authenticated;
grant execute on function public.get_class_suggestions(uuid) to authenticated;
grant execute on function public.class_suggestion_counts(uuid) to authenticated;
