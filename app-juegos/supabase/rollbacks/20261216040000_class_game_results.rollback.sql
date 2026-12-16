drop function if exists public.record_class_attendance(uuid, date);
create or replace function public.record_class_attendance(p_class_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); inserted integer;
begin
  if uid is null then raise exception 'Not logged in.'; end if;
  if not exists (select 1 from public.class_members where class_id = p_class_id and student_id = uid and status = 'approved') then return false; end if;
  insert into public.class_attendance (class_id, student_id, day) values (p_class_id, uid, (now() at time zone 'utc')::date) on conflict do nothing;
  get diagnostics inserted = row_count;
  return inserted > 0;
end; $$;
revoke all on function public.record_class_attendance(uuid) from public, anon;
grant execute on function public.record_class_attendance(uuid) to authenticated;
drop function if exists public.my_class_game_stats();
drop function if exists public.record_class_game(uuid, text, jsonb);
drop table if exists public.class_game_results;
-- admin_student_overview: re-apply 20261216010000_student_wardrobe.sql's version to drop the 'games' key.
