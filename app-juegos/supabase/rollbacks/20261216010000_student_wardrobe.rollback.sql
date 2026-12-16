-- Undo for supabase/migrations/20261216010000_student_wardrobe.sql. Drops every student's wardrobe
-- (owned items, spent coins) and puts the admin overview back to its previous shape (see
-- 20261216000000_admin_student_view.sql for that version).
drop table if exists public.student_wardrobe;
