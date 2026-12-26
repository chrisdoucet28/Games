-- Teacher review: a student in a class can send the sentences they wrote or said in a solo game to their
-- teacher, who marks each one "good" or writes a better version. The student reads that note on their own
-- page. It never changes a score. Sending is the student's choice (asked once in the app).

create table public.student_sentences (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null,                      -- made on the student's device, so a retry can't send it twice
  class_id uuid not null references public.classes(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  game_id text not null check (char_length(game_id) between 1 and 50),
  topic_id text not null check (char_length(topic_id) between 1 and 80),
  prompt text not null check (char_length(prompt) between 1 and 600),
  sentence text not null check (char_length(sentence) between 1 and 600),
  spoken boolean not null default false,        -- the browser wrote it down from the student's voice
  created_at timestamptz not null default now(),
  verdict text check (verdict in ('good', 'better')),
  correction text check (char_length(correction) between 1 and 600),
  reviewed_at timestamptz,
  seen_at timestamptz,
  unique (class_id, client_id),
  check ((verdict = 'better') = (correction is not null) or verdict is null and correction is null)
);
create index student_sentences_class_idx on public.student_sentences (class_id, created_at desc);
create index student_sentences_student_idx on public.student_sentences (student_id, created_at desc);
alter table public.student_sentences enable row level security;
revoke all on public.student_sentences from anon, authenticated;   -- every access is via the functions below

-- p_items: [{"id","game","topic","prompt","sentence","spoken"}, ...]. Each of the student's teachers gets a
-- sentence once, even with two classes together. Returns how many were sent.
create or replace function public.send_my_sentences(p_items jsonb)
returns integer
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  c record;
  r jsonb;
  today integer;
  added integer;
  sent integer := 0;
  best integer := 0;
begin
  if uid is null then raise exception 'Not logged in.'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 12 then return 0; end if;
  -- one call at a time per student, so the limits below can't be raced
  perform pg_advisory_xact_lock(hashtext('student_sentences:' || uid::text));
  for c in
    select distinct on (cl.user_id) cl.id
    from public.class_members m join public.classes cl on cl.id = m.class_id
    where m.student_id = uid and m.status = 'approved'
    order by cl.user_id, m.approved_at desc nulls last
  loop
    select count(*) into today from public.student_sentences
      where class_id = c.id and student_id = uid and created_at > now() - interval '1 day';
    sent := 0;
    for r in select * from jsonb_array_elements(p_items) loop
      exit when today >= 60;
      continue when jsonb_typeof(r) <> 'object'
        or coalesce(r ->> 'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        or char_length(coalesce(r ->> 'game', '')) not between 1 and 50
        or char_length(coalesce(r ->> 'topic', '')) not between 1 and 80
        or btrim(coalesce(r ->> 'prompt', '')) = '' or btrim(coalesce(r ->> 'sentence', '')) = '';
      insert into public.student_sentences (client_id, class_id, student_id, game_id, topic_id, prompt, sentence, spoken)
      values ((r ->> 'id')::uuid, c.id, uid, r ->> 'game', r ->> 'topic',
              left(btrim(r ->> 'prompt'), 600), left(btrim(r ->> 'sentence'), 600), coalesce(r ->> 'spoken', '') = 'true')
      on conflict (class_id, client_id) do nothing;
      get diagnostics added = row_count;
      today := today + added;
      sent := sent + 1;   -- already there counts as sent
    end loop;
    best := greatest(best, sent);
    -- keep the newest 300 per student and class
    delete from public.student_sentences where id in (
      select id from public.student_sentences where class_id = c.id and student_id = uid
      order by created_at desc, id offset 300);
  end loop;
  return best;
end;
$$;

-- Teacher: sentences from students who are still in one of their classes.
create or replace function public.list_student_sentences(p_checked boolean default false)
returns table (id uuid, class_id uuid, class_name text, member_id uuid, student_name text, game_id text, topic_id text,
               prompt text, sentence text, spoken boolean, created_at timestamptz, verdict text, correction text)
language sql security definer stable set search_path = public as $$
  select s.id, s.class_id, c.name, m.id, m.student_name, s.game_id, s.topic_id,
         s.prompt, s.sentence, s.spoken, s.created_at, s.verdict, s.correction
  from public.student_sentences s
  join public.classes c on c.id = s.class_id and c.user_id = auth.uid()
  join public.class_members m on m.class_id = s.class_id and m.student_id = s.student_id and m.status = 'approved'
  where (s.verdict is not null) = coalesce(p_checked, false)
  order by coalesce(s.reviewed_at, s.created_at) desc, s.id
  limit 300;
$$;

create or replace function public.count_student_sentences()
returns integer
language sql security definer stable set search_path = public as $$
  select count(*)::integer
  from public.student_sentences s
  join public.classes c on c.id = s.class_id and c.user_id = auth.uid()
  join public.class_members m on m.class_id = s.class_id and m.student_id = s.student_id and m.status = 'approved'
  where s.verdict is null;
$$;

-- Teacher: 'good' for one or many, or 'better' with the teacher's version for one. Can be changed later.
create or replace function public.review_student_sentences(p_ids uuid[], p_verdict text, p_correction text default null)
returns integer
language plpgsql security definer set search_path = public as $$
declare
  n integer;
  fixed text := nullif(btrim(coalesce(p_correction, '')), '');
begin
  if auth.uid() is null then raise exception 'Not logged in.'; end if;
  if p_verdict is null or p_verdict not in ('good', 'better') then raise exception 'Unknown answer.'; end if;
  if coalesce(array_length(p_ids, 1), 0) not between 1 and 300 then return 0; end if;
  if p_verdict = 'better' and (fixed is null or array_length(p_ids, 1) <> 1) then raise exception 'Write the better version first.'; end if;
  if char_length(fixed) > 600 then raise exception 'That is too long.'; end if;
  update public.student_sentences s
     set verdict = p_verdict, correction = case when p_verdict = 'better' then fixed end, reviewed_at = now(), seen_at = null
    from public.classes c, public.class_members m
   where s.id = any (p_ids) and c.id = s.class_id and c.user_id = auth.uid()
     and m.class_id = s.class_id and m.student_id = s.student_id and m.status = 'approved';
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Student: their own sentences and the teacher's notes.
create or replace function public.my_sentences()
returns table (id uuid, class_name text, game_id text, topic_id text, prompt text, sentence text, spoken boolean,
               created_at timestamptz, verdict text, correction text, seen boolean)
language sql security definer stable set search_path = public as $$
  select s.id, c.name, s.game_id, s.topic_id, s.prompt, s.sentence, s.spoken, s.created_at, s.verdict, s.correction, s.seen_at is not null
  from public.student_sentences s join public.classes c on c.id = s.class_id
  where s.student_id = auth.uid()
  order by (s.verdict is not null and s.seen_at is null) desc, s.created_at desc, s.id
  limit 100;
$$;

create or replace function public.mark_my_sentences_seen(p_ids uuid[])
returns void
language sql security definer set search_path = public as $$
  update public.student_sentences set seen_at = now()
  where student_id = auth.uid() and id = any (p_ids) and verdict is not null and seen_at is null;
$$;

revoke all on function public.send_my_sentences(jsonb) from public, anon;
revoke all on function public.list_student_sentences(boolean) from public, anon;
revoke all on function public.count_student_sentences() from public, anon;
revoke all on function public.review_student_sentences(uuid[], text, text) from public, anon;
revoke all on function public.my_sentences() from public, anon;
revoke all on function public.mark_my_sentences_seen(uuid[]) from public, anon;
grant execute on function public.send_my_sentences(jsonb) to authenticated;
grant execute on function public.list_student_sentences(boolean) to authenticated;
grant execute on function public.count_student_sentences() to authenticated;
grant execute on function public.review_student_sentences(uuid[], text, text) to authenticated;
grant execute on function public.my_sentences() to authenticated;
grant execute on function public.mark_my_sentences_seen(uuid[]) to authenticated;
