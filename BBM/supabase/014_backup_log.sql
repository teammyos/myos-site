-- =====================================================================
-- BBM – מיגרציה 014 (30.11.2026): יומן גיבויים
-- הגיבוי עצמו הוא קובץ שהמנהל מוריד מהדף "גיבוי". כאן נרשם רק מתי ומי גיבה,
-- כדי שהמערכת תזכיר למנהל כשעבר יותר משבוע מהגיבוי האחרון.
-- =====================================================================
create table if not exists public.backup_log (
  id               uuid primary key default gen_random_uuid(),
  created_by       uuid default auth.uid(),
  created_by_name  text,
  created_at       timestamptz not null default now(),
  row_counts       jsonb not null default '{}'::jsonb,
  total_rows       integer
);
drop trigger if exists backup_log_stamp on public.backup_log;
create trigger backup_log_stamp before insert or update on public.backup_log for each row execute function public.stamp_author();

alter table public.backup_log enable row level security;
drop policy if exists backup_log_read on public.backup_log;
create policy backup_log_read on public.backup_log for select using (public.is_admin());
drop policy if exists backup_log_insert on public.backup_log;
create policy backup_log_insert on public.backup_log for insert with check (public.is_admin());
grant select, insert on public.backup_log to authenticated;

notify pgrst, 'reload schema';
