-- Class game results: when a teacher finishes a game linked to a class, the app quietly records which
-- game it was and how each saved team ranked. A student who joined that class and linked their team
-- (class_members.team_roster_id) sees it on their OWN home page only (badges + a little XP).
-- Teachers get no new screen and no per-student results. Nothing here is visible during class.

create table public.class_game_results (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  game_id text not null check (char_length(game_id) between 1 and 50),
  team_roster_id text not null check (char_length(team_roster_id) between 1 and 80),
  rank integer not null check (rank between 0 and 20),   -- 0 = first place (ties share a rank)
  teams_count integer not null check (teams_count between 1 and 20),
  played_at timestamptz not null default now()
);
create index class_game_results_class_idx on public.class_game_results (class_id, played_at desc);
alter table public.class_game_results enable row level security;
revoke all on public.class_game_results from anon, authenticated;   -- every access is via the functions below

-- Teacher-only, quietly ignores anything it doesn't like (never disrupts the moment a game ends).
-- p_results: [{"roster_id": "...", "rank": 0}, ...]
create or replace function public.record_class_game(p_class_id uuid, p_game_id text, p_results jsonb)
returns void
language plpgsql security definer set search_path = public as $$
declare
  n integer;
  r jsonb;
begin
  if auth.uid() is null then raise exception 'Not logged in.'; end if;
  if jsonb_typeof(p_results) <> 'array' then return; end if;
  n := jsonb_array_length(p_results);
  if n < 1 or n > 20 then return; end if;
  if p_game_id is null or char_length(p_game_id) not between 1 and 50 then return; end if;
  if not exists (select 1 from public.classes where id = p_class_id and user_id = auth.uid()) then return; end if;
  -- the same game ending twice in a row (end button then final screen) counts once
  if exists (select 1 from public.class_game_results
             where class_id = p_class_id and game_id = p_game_id and played_at > now() - interval '3 minutes') then return; end if;
  -- cap per class so a runaway client can't grow the table forever
  if (select count(*) from public.class_game_results where class_id = p_class_id) >= 1500 then return; end if;
  for r in select * from jsonb_array_elements(p_results) loop
    continue when (r ->> 'roster_id') is null or (r ->> 'rank') is null;
    continue when (r ->> 'rank') !~ '^\d{1,2}$';
    -- only real saved teams of this class
    continue when not exists (
      select 1 from public.classes c, jsonb_array_elements(coalesce(c.team_roster, '[]'::jsonb)) t
      where c.id = p_class_id and t ->> 'id' = r ->> 'roster_id');
    insert into public.class_game_results (class_id, game_id, team_roster_id, rank, teams_count)
    values (p_class_id, p_game_id, r ->> 'roster_id', least((r ->> 'rank')::integer, 20), n);
  end loop;
end;
$$;

-- A student's own totals. Only counts classes where they are an approved member and linked a team.
create or replace function public.my_class_game_stats()
returns jsonb
language sql security definer stable set search_path = public as $$
  select jsonb_build_object(
    'played', count(*)::integer,
    'wins', count(*) filter (where g.rank = 0 and g.teams_count >= 2)::integer,
    'distinct_games', count(distinct g.game_id)::integer)
  from public.class_game_results g
  join public.class_members m on m.class_id = g.class_id and m.team_roster_id = g.team_roster_id
  where m.student_id = auth.uid() and m.status = 'approved';
$$;

revoke all on function public.record_class_game(uuid, text, jsonb) from public, anon;
revoke all on function public.my_class_game_stats() from public, anon;
grant execute on function public.record_class_game(uuid, text, jsonb) to authenticated;
grant execute on function public.my_class_game_stats() to authenticated;

-- Admin "view as student" gets the same numbers.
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
    'games', (select jsonb_build_object(
                'played', count(*)::integer,
                'wins', count(*) filter (where g.rank = 0 and g.teams_count >= 2)::integer,
                'distinct_games', count(distinct g.game_id)::integer)
              from public.class_game_results g
              join public.class_members m on m.class_id = g.class_id and m.team_roster_id = g.team_roster_id
              where m.student_id = p_student and m.status = 'approved'),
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

-- Check-in day: the app now passes the student's own local date so a late-evening check-in lands on
-- the day the student actually experienced. Only today +/- 1 (UTC) is accepted; anything else falls
-- back to the server's UTC date.
drop function if exists public.record_class_attendance(uuid);
create or replace function public.record_class_attendance(p_class_id uuid, p_day date default null)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  utc_today date := (now() at time zone 'utc')::date;
  d date;
  inserted integer;
begin
  if uid is null then raise exception 'Not logged in.'; end if;
  if not exists (select 1 from public.class_members where class_id = p_class_id and student_id = uid and status = 'approved') then
    return false;
  end if;
  d := case when p_day is not null and p_day between utc_today - 1 and utc_today + 1 then p_day else utc_today end;
  insert into public.class_attendance (class_id, student_id, day) values (p_class_id, uid, d)
  on conflict do nothing;
  get diagnostics inserted = row_count;
  return inserted > 0;
end;
$$;
revoke all on function public.record_class_attendance(uuid, date) from public, anon;
grant execute on function public.record_class_attendance(uuid, date) to authenticated;
