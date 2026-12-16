-- Student wardrobe: one row per student with the mascot they picked, the items they own and have
-- on, and how many coins they have spent. Coins are earned alongside XP (1 coin per XP, worked out
-- in the app from lessons and practice), so only the SPENT total is stored here. It is cosmetic game
-- points, so the app is trusted to keep the numbers honest, like the other student progress tables.
-- Also extends the admin read-only overview with check-in days and the wardrobe.
-- Rollback: supabase/rollbacks/20261216010000_student_wardrobe.rollback.sql

create table public.student_wardrobe (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  mascot text check (mascot is null or char_length(mascot) <= 16),
  equipped jsonb not null default '{}'::jsonb,
  owned text[] not null default '{}' check (cardinality(owned) <= 80),
  spent integer not null default 0 check (spent >= 0),
  updated_at timestamptz not null default now()
);
alter table public.student_wardrobe enable row level security;
revoke all on public.student_wardrobe from anon;

create policy "student_wardrobe_select_own" on public.student_wardrobe
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "student_wardrobe_insert_own" on public.student_wardrobe
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'student')
  );
create policy "student_wardrobe_update_own" on public.student_wardrobe
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create or replace function public.admin_student_overview(p_student uuid)
returns jsonb
language plpgsql security definer stable set search_path = '' as $$
declare result jsonb;
begin
  if not public.is_admin() then raise exception 'Not authorized.'; end if;
  select jsonb_build_object(
    'display_name', p.display_name,
    'lessons', coalesce((select jsonb_agg(jsonb_build_object('topic_id', l.topic_id, 'completed_at', l.completed_at))
                         from public.lesson_completions l where l.user_id = p_student), '[]'::jsonb),
    'rounds', coalesce((select jsonb_agg(jsonb_build_object('created_at', x.created_at, 'correct', x.correct, 'total', x.total) order by x.created_at desc)
                        from (select r.created_at, r.correct, r.total from public.practice_rounds r
                              where r.user_id = p_student order by r.created_at desc limit 120) x), '[]'::jsonb),
    'checkins', (select count(*)::integer from public.class_attendance a where a.student_id = p_student),
    'checkin_days', coalesce((select jsonb_agg(distinct a.day) from public.class_attendance a where a.student_id = p_student), '[]'::jsonb),
    'wardrobe', (select to_jsonb(w) - 'user_id' from public.student_wardrobe w where w.user_id = p_student),
    'classes', coalesce((select jsonb_agg(jsonb_build_object(
                  'class_id', c.id, 'class_name', c.name,
                  'topic_ids', coalesce((select jsonb_agg(t.topic_id order by t.first_covered_at desc)
                                         from public.class_topic_coverage t where t.class_id = c.id), '[]'::jsonb)))
                from public.class_members m join public.classes c on c.id = m.class_id
                where m.student_id = p_student and m.status = 'approved'), '[]'::jsonb)
  ) into result
  from public.profiles p where p.id = p_student;
  return result;
end;
$$;
