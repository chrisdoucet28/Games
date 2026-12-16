-- Admin-only, read-only: lets the owner open a real student's home page exactly as that student
-- sees it. Two functions, both refuse anyone who is not an admin (public.is_admin()). They only
-- read; nothing here can change a student's account or progress. Rollback:
-- supabase/rollbacks/20261216000000_admin_student_view.rollback.sql

create or replace function public.admin_list_students()
returns table (id uuid, email text, display_name text, created_at timestamptz, lessons integer, rounds integer)
language plpgsql security definer stable set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Not authorized.'; end if;
  return query
    select p.id, u.email::text, p.display_name, p.created_at,
      (select count(*)::integer from public.lesson_completions l where l.user_id = p.id),
      (select count(*)::integer from public.practice_rounds r where r.user_id = p.id)
    from public.profiles p
    join auth.users u on u.id = p.id
    where p.role = 'student'
    order by p.created_at desc;
end;
$$;

-- Everything the student home page needs for one student, in the same shape the student's own
-- queries produce (lessons done, recent practice rounds, check-in count, approved classes with
-- their covered topics).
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

revoke all on function public.admin_list_students() from public, anon;
revoke all on function public.admin_student_overview(uuid) from public, anon;
grant execute on function public.admin_list_students() to authenticated;
grant execute on function public.admin_student_overview(uuid) to authenticated;
