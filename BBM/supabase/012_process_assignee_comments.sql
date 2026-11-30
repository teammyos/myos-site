-- =====================================================================
-- BBM – מיגרציה 012 (30.11.2026): תהליכים – אחראי לביצוע ושרשור הערות
-- =====================================================================

-- ---------- אחראי לביצוע (מתוך משתמשי המערכת) ----------
alter table public.asset_processes add column if not exists assignee_id uuid references public.app_users(id) on delete set null;
alter table public.asset_processes add column if not exists assignee_name text;

-- שם האחראי נקבע בצד המסד לפי המשתמש שנבחר
create or replace function public.process_assignee_name() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.assignee_name := (select coalesce(nullif(trim(full_name), ''), email) from public.app_users where id = new.assignee_id);
  return new;
end $$;
drop trigger if exists asset_processes_assignee on public.asset_processes;
create trigger asset_processes_assignee before insert or update on public.asset_processes for each row execute function public.process_assignee_name();

-- רשימת המשתמשים המאושרים, לבחירת אחראי (שם בלבד; טבלת המשתמשים עצמה נשארת סגורה)
create or replace function public.list_assignees() returns table (id uuid, name text)
language sql stable security definer set search_path = public as $$
  select u.id, coalesce(nullif(trim(u.full_name), ''), u.email) from public.app_users u
  where u.approved and public.can_read() order by 2
$$;
revoke all on function public.list_assignees() from public;
grant execute on function public.list_assignees() to authenticated;

-- ---------- שרשור הערות בתוך תהליך ----------
create table if not exists public.process_comments (
  id               uuid primary key default gen_random_uuid(),
  process_id       uuid not null references public.asset_processes(id) on delete cascade,
  body             text not null check (length(trim(body)) between 1 and 5000),
  created_by       uuid default auth.uid(),
  created_by_name  text,
  created_at       timestamptz not null default now()
);
create index if not exists process_comments_process on public.process_comments(process_id, created_at);

drop trigger if exists process_comments_stamp on public.process_comments;
create trigger process_comments_stamp before insert or update on public.process_comments for each row execute function public.stamp_author();

alter table public.process_comments enable row level security;
drop policy if exists process_comments_read on public.process_comments;
create policy process_comments_read on public.process_comments for select using (public.can_read());
drop policy if exists process_comments_insert on public.process_comments;
create policy process_comments_insert on public.process_comments for insert with check (public.can_edit_limited());
drop policy if exists process_comments_delete on public.process_comments;
create policy process_comments_delete on public.process_comments for delete using (created_by = auth.uid() or public.is_admin());
grant select, insert, delete on public.process_comments to authenticated;

notify pgrst, 'reload schema';
