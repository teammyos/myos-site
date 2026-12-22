-- =====================================================================
-- BBM – מיגרציה 023 (22.12.2026): מחיקת משתמש בידי מנהל
-- מוחק את המשתמש לגמרי (גם את חשבון הכניסה שלו), ולכן הוא יוכל להירשם מחדש רק כמשתמש חדש.
-- תנאים: רק מנהל; לא את עצמו; רק משתמש חסום / ממתין (קודם חוסמים, אחר כך מוחקים).
-- מה קורה לנתונים: מה שהמשתמש רשם (הערות, תהליכים, חוזים…) נשאר, עם שמו כפי שנרשם.
-- תהליכים שהיה אחראי עליהם נשארים בלי אחראי. פניות ששלח בדף הפניות נמחקות יחד איתו.
-- =====================================================================
create or replace function public.admin_delete_user(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'רק מנהל רשאי למחוק משתמש'; end if;
  if p_id = auth.uid() then raise exception 'אי אפשר למחוק את המשתמש של עצמך'; end if;
  if exists (select 1 from public.app_users where id = p_id and approved) then
    raise exception 'קודם חוסמים את המשתמש, ורק אחר כך מוחקים';
  end if;
  delete from auth.users where id = p_id;
end $$;
revoke all on function public.admin_delete_user(uuid) from public, anon;
grant execute on function public.admin_delete_user(uuid) to authenticated;

notify pgrst, 'reload schema';
