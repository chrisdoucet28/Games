-- Abuse hardening (2026-12-16 security review). Rollback: supabase/rollbacks/20261216030000_abuse_hardening.rollback.sql
--
-- 1. feedback: the old per-user limit compared user_id = new.user_id, which is never true for a
--    logged-out visitor (NULL), so anonymous submissions had NO limit at all. Now every submission is
--    counted per visitor (a hashed network address the database reads itself, never trusted from the
--    client) and against an overall ceiling that holds even if the address is faked.
-- 2. Row caps on student/class tables that had none, so a script can't fill the database.
-- 3. Admin-only functions are no longer callable by logged-out visitors (they already refused them).

alter table public.feedback add column if not exists client_key text;
create index if not exists feedback_client_key_created_idx on public.feedback (client_key, created_at desc);
create index if not exists feedback_created_idx on public.feedback (created_at desc);
alter table public.feedback add constraint feedback_game_id_length_guard check (game_id is null or char_length(game_id) <= 50) not valid;

create or replace function public.enforce_feedback_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  hdrs json;
  ip text;
  per_user constant integer := 20;     -- signed-in: per hour (unchanged)
  per_visitor constant integer := 8;   -- logged-out, per network address, per hour
  anon_total constant integer := 60;   -- logged-out, everyone together, per hour
  all_total constant integer := 200;   -- everyone together, per hour (circuit breaker)
begin
  begin
    hdrs := current_setting('request.headers', true)::json;
  exception when others then
    hdrs := null;
  end;
  ip := coalesce(
    nullif(hdrs ->> 'cf-connecting-ip', ''),
    nullif(trim(split_part(reverse(coalesce(hdrs ->> 'x-forwarded-for', '')), ',', 1)), '')
  );
  -- reverse() so the LAST (proxy-added) entry is read, not one the sender prepended.
  if ip is not null and hdrs ->> 'cf-connecting-ip' is null then ip := reverse(ip); end if;
  new.client_key := case when ip is null then null else md5('classcade-feedback:' || ip) end;

  if new.user_id is not null then
    if (select count(*) from public.feedback where user_id = new.user_id and created_at > now() - interval '1 hour') >= per_user then
      raise exception 'Too much feedback submitted recently. Please wait a bit before sending more.';
    end if;
  else
    if new.client_key is not null
       and (select count(*) from public.feedback where client_key = new.client_key and created_at > now() - interval '1 hour') >= per_visitor then
      raise exception 'Too much feedback submitted recently. Please wait a bit before sending more.';
    end if;
    if (select count(*) from public.feedback where user_id is null and created_at > now() - interval '1 hour') >= anon_total then
      raise exception 'Feedback is busy right now. Please try again a little later.';
    end if;
  end if;
  if (select count(*) from public.feedback where created_at > now() - interval '1 hour') >= all_total then
    raise exception 'Feedback is busy right now. Please try again a little later.';
  end if;
  return new;
end;
$$;

-- 2. caps -----------------------------------------------------------------------------------------
create or replace function public.cap_lesson_completions()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.lesson_completions where user_id = new.user_id) >= 400 then
    raise exception 'Lesson limit reached.';
  end if;
  return new;
end;
$$;
drop trigger if exists cap_lesson_completions_trigger on public.lesson_completions;
create trigger cap_lesson_completions_trigger before insert on public.lesson_completions
  for each row execute function public.cap_lesson_completions();

alter table public.student_wardrobe add constraint student_wardrobe_equipped_size_guard check (pg_column_size(equipped) < 2000) not valid;
alter table public.class_topic_coverage add constraint class_topic_coverage_topic_len check (char_length(topic_id) between 1 and 80) not valid;
alter table public.class_suggestions add constraint class_suggestions_topic_len check (char_length(topic_id) between 1 and 80) not valid;

create or replace function public.cap_class_members()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.class_members where class_id = new.class_id and status = 'pending') >= 100 then
    raise exception 'This class has too many waiting requests. Ask your teacher to clear some first.';
  end if;
  if (select count(*) from public.class_members where class_id = new.class_id) >= 300 then
    raise exception 'This class is full.';
  end if;
  return new;
end;
$$;
drop trigger if exists cap_class_members_trigger on public.class_members;
create trigger cap_class_members_trigger before insert on public.class_members
  for each row execute function public.cap_class_members();

create or replace function public.cap_class_topic_coverage()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.class_topic_coverage where class_id = new.class_id) >= 400 then
    return null; -- quietly ignore: coverage writes must never break a game
  end if;
  return new;
end;
$$;
drop trigger if exists cap_class_topic_coverage_trigger on public.class_topic_coverage;
create trigger cap_class_topic_coverage_trigger before insert on public.class_topic_coverage
  for each row execute function public.cap_class_topic_coverage();

-- 3. admin functions: signed-in only (each still checks is_admin() itself) -------------------------
revoke execute on function public.admin_growth_stats() from public, anon;
revoke execute on function public.admin_list_teachers() from public, anon;
revoke execute on function public.admin_most_flagged_games() from public, anon;
revoke execute on function public.admin_signups_by_week() from public, anon;
grant execute on function public.admin_growth_stats() to authenticated;
grant execute on function public.admin_list_teachers() to authenticated;
grant execute on function public.admin_most_flagged_games() to authenticated;
grant execute on function public.admin_signups_by_week() to authenticated;
