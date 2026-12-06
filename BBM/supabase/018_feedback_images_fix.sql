-- =====================================================================
-- BBM – מיגרציה 018 (6.12.2026): תיקון צירוף תמונות לפנייה
-- כלל ההרשאה של הוספת תמונה (מיגרציה 017) ספר את התמונות הקיימות מתוך אותה טבלה,
-- וזה יצר לולאה ("infinite recursion detected in policy") שחסמה כל צירוף של עובד.
-- הספירה עוברת לפונקציה נפרדת. הורץ ב-6.12 ונבדק בהרצה מבוטלת (rollback) בשם העובד.
-- =====================================================================
create or replace function public.feedback_image_count(p_feedback uuid) returns integer
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.feedback_images where feedback_id = p_feedback
$$;
revoke all on function public.feedback_image_count(uuid) from public;
grant execute on function public.feedback_image_count(uuid) to authenticated;

drop policy if exists feedback_images_insert on public.feedback_images;
create policy feedback_images_insert on public.feedback_images for insert to authenticated
  with check (exists (select 1 from public.feedback f where f.id = feedback_id and f.user_id = auth.uid() and f.status not in ('done', 'declined'))
              and public.feedback_image_count(feedback_id) < 3);
notify pgrst, 'reload schema';
