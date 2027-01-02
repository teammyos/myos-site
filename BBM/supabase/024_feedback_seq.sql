-- 024: מספר סידורי לפניות ("פנייה 12"), כדי שיהיה קל להתייחס לפנייה מסוימת בשיחה.
-- הפניות הקיימות ממוספרות לפי סדר ההגעה; פנייה חדשה מקבלת את המספר הבא. המספר קבוע ואינו משתנה.
-- הרצה חוזרת בטוחה.

alter table public.feedback add column if not exists seq integer;

-- מספור הפניות הקיימות (רק אלה שעוד בלי מספר), לפי תאריך הפתיחה
with base as (select coalesce(max(seq), 0) as m from public.feedback),
     numbered as (select id, row_number() over (order by created_at, id) as rn from public.feedback where seq is null)
update public.feedback f set seq = base.m + numbered.rn from numbered, base where f.id = numbered.id;

create sequence if not exists public.feedback_seq_seq owned by public.feedback.seq;
select setval('public.feedback_seq_seq', greatest((select coalesce(max(seq), 0) from public.feedback), 1), (select count(*) > 0 from public.feedback));
alter table public.feedback alter column seq set default nextval('public.feedback_seq_seq');
create unique index if not exists feedback_seq_key on public.feedback(seq);

-- המספר נקבע רק במסד: בהוספה תמיד המספר הבא, ובעדכון הוא לא משתנה
create or replace function public.feedback_keep_seq() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then new.seq := nextval('public.feedback_seq_seq');
  else new.seq := old.seq; end if;
  return new;
end $$;
drop trigger if exists feedback_keep_seq on public.feedback;
create trigger feedback_keep_seq before insert or update on public.feedback
  for each row execute function public.feedback_keep_seq();
