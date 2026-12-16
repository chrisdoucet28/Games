-- Undo for supabase/migrations/20261216000000_admin_student_view.sql. Only drops the two read-only
-- admin functions; no data is touched.
drop function if exists public.admin_student_overview(uuid);
drop function if exists public.admin_list_students();
