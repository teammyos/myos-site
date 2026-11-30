-- =====================================================================
-- BBM – מיגרציה 013 (30.11.2026): תהליכים – הערה ממוענת, תגובה להערה, "בוצע", ומיילים
-- =====================================================================

-- ---------- הערה: אל מי, תגובה למי, בוצע ----------
alter table public.process_comments add column if not exists to_id        uuid references public.app_users(id) on delete set null;
alter table public.process_comments add column if not exists to_name      text;
alter table public.process_comments add column if not exists parent_id    uuid references public.process_comments(id) on delete cascade;
alter table public.process_comments add column if not exists done_at      timestamptz;
alter table public.process_comments add column if not exists done_by_name text;

-- מי ומתי נקבעים במסד. אחרי שהערה נכתבה אפשר לשנות בה רק את הסימון "בוצע".
create or replace function public.process_comment_stamp() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid(); new.created_by_name := coalesce(public.current_user_name(), new.created_by_name); new.created_at := now();
    if new.done_at is not null then new.done_at := now(); new.done_by_name := public.current_user_name(); end if;
  else
    new.created_by := old.created_by; new.created_by_name := old.created_by_name; new.created_at := old.created_at;
    new.body := old.body; new.process_id := old.process_id; new.parent_id := old.parent_id; new.to_id := old.to_id;
    if new.done_at is not null and old.done_at is null then new.done_at := now(); new.done_by_name := public.current_user_name();
    elsif new.done_at is null then new.done_by_name := null;
    else new.done_at := old.done_at; new.done_by_name := old.done_by_name;
    end if;
  end if;
  new.to_name := (select coalesce(nullif(trim(full_name), ''), email) from public.app_users where id = new.to_id);
  return new;
end $$;
drop trigger if exists process_comments_stamp on public.process_comments;
create trigger process_comments_stamp before insert or update on public.process_comments for each row execute function public.process_comment_stamp();

drop policy if exists process_comments_update on public.process_comments;
create policy process_comments_update on public.process_comments for update using (public.can_edit_limited()) with check (public.can_edit_limited());
grant update on public.process_comments to authenticated;

-- ---------- מיילים (Edge Function notify) ----------
-- תהליך הוקצה למישהו אחר → מייל לאחראי
create or replace function public.notify_on_process_assign() returns trigger
language plpgsql security definer set search_path = public, private as $$
begin
  if new.assignee_id is not null and new.assignee_id is distinct from auth.uid()
     and (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id) then
    perform private.notify('process_assigned', new.id);
  end if;
  return new;
end $$;
drop trigger if exists asset_processes_notify_assign on public.asset_processes;
create trigger asset_processes_notify_assign after insert or update of assignee_id on public.asset_processes
  for each row execute function public.notify_on_process_assign();

-- הערה או תגובה שממוענת למישהו אחר → מייל לנמען
create or replace function public.notify_on_process_comment() returns trigger
language plpgsql security definer set search_path = public, private as $$
begin
  if new.to_id is not null and new.to_id is distinct from new.created_by then
    perform private.notify('process_comment', new.id);
  end if;
  return new;
end $$;
drop trigger if exists process_comments_notify on public.process_comments;
create trigger process_comments_notify after insert on public.process_comments
  for each row execute function public.notify_on_process_comment();

notify pgrst, 'reload schema';
