-- 020: הוספת ביקורת ישירות לנכס (פניית עובד, 12.2026)
-- עד עכשיו ביקורת הייתה קשורה רק לתמורה ציבורית (יובאה מהאקסל). מעכשיו אפשר לרשום ביקורת לכל נכס:
-- תאריך, ממצאים, הערות; מי רשם ומתי נקבעים בצד המסד (stamp_author), כמו בהערות.
-- הרצה חוזרת בטוחה.

alter table public.consideration_surveys alter column consideration_id drop not null;
alter table public.consideration_surveys add column if not exists asset_id uuid references public.assets(id) on delete cascade;
alter table public.consideration_surveys add column if not exists findings text;
alter table public.consideration_surveys add column if not exists created_by_name text;
create index if not exists consideration_surveys_asset on public.consideration_surveys(asset_id);

-- כל ביקורת שייכת לתמורה או לנכס
alter table public.consideration_surveys drop constraint if exists consideration_surveys_owner;
alter table public.consideration_surveys add constraint consideration_surveys_owner
  check (consideration_id is not null or asset_id is not null);

drop trigger if exists consideration_surveys_stamp on public.consideration_surveys;
create trigger consideration_surveys_stamp before insert or update on public.consideration_surveys
  for each row execute function public.stamp_author();

-- הרשאות: הוספה – כל מי שיש לו עריכה (גם מוגבלת), כמו קודם. מחיקה של ביקורת שנרשמה לנכס – רק מי שרשם, או מנהל.
drop policy if exists consideration_surveys_write on public.consideration_surveys;
drop policy if exists consideration_surveys_insert on public.consideration_surveys;
create policy consideration_surveys_insert on public.consideration_surveys for insert with check (public.can_edit_limited());
drop policy if exists consideration_surveys_update on public.consideration_surveys;
create policy consideration_surveys_update on public.consideration_surveys for update
  using (public.can_edit_limited()) with check (public.can_edit_limited());
drop policy if exists consideration_surveys_delete on public.consideration_surveys;
create policy consideration_surveys_delete on public.consideration_surveys for delete
  using (public.is_admin() or (created_by = auth.uid() and asset_id is not null));
