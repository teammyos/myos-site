-- =====================================================================
-- BBM – מיגרציה 019 (10.12.2026): ספר הקצאות
-- הטבלה כפי שהיא בגיליון "ספר הקצאות", בלי שיוך לנכסים (ייקבע באפיון נפרד).
-- כל העמודות טקסט, כדי לשמור את הערכים כמו שנכתבו באקסל.
-- status: active = תקפה, invalid = הוחלט שאינה תקפה (מסומנת באפרסק באקסל).
-- =====================================================================
create table if not exists public.allocations (
  id                uuid primary key default gen_random_uuid(),
  name              text,   -- שם העמותה
  org_number        text,   -- מס' העמותה
  map_no            text,   -- מס' במפה
  gush              text,
  helka             text,
  plan              text,   -- תוכנית תב"ע
  address           text,
  purpose           text,   -- מטרת ההקצאה
  decision_date     text,   -- תאריך ההחלטה (כמו שנכתב)
  area              text,   -- שטח
  old_note          text,   -- מקור המידע לשטח או כל הערה לספר הישן
  notes2            text,   -- הערות 2
  agreement         text,   -- הסכם בר רשות
  lot_area          text,   -- שטח המגרש
  allocated_area    text,   -- גודל השטח המוקצה
  area_source       text,   -- מקור המידע לשטח המוקצה
  survey            text,   -- האם קיים תשריט או מדידה של ההקצאות
  notes             text,   -- הערות
  total_area        text,   -- עמודה בלי כותרת באקסל ("שטח 16,132")
  status            text not null default 'active' check (status in ('active', 'invalid')),
  invalid_decision  text,   -- לפי איזו החלטה אינה תקפה
  source_color      text,   -- צבע השורה באקסל (לתיעוד)
  import_source_row int,
  created_by        uuid default auth.uid(),
  created_by_name   text,
  created_at        timestamptz not null default now()
);
create index if not exists allocations_parcel on public.allocations(gush, helka);

drop trigger if exists allocations_stamp on public.allocations;
create trigger allocations_stamp before insert or update on public.allocations for each row execute function public.stamp_author();

alter table public.allocations enable row level security;
drop policy if exists allocations_read on public.allocations;
create policy allocations_read on public.allocations for select using (public.can_read());
drop policy if exists allocations_write on public.allocations;
create policy allocations_write on public.allocations for all using (public.can_edit()) with check (public.can_edit());
grant select, insert, update, delete on public.allocations to authenticated;

notify pgrst, 'reload schema';
