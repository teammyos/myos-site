-- =====================================================================
-- BBM – מיגרציה 016 (3.12.2026): הערה פנימית של המנהל על פנייה
-- בטבלה נפרדת ולא כעמודה ב-feedback, כי השולח רואה את השורה שלו ב-feedback.
-- כאן רואה וכותב מנהל בלבד; ההערה לא נשלחת במייל ולא מוצגת לשולח.
-- =====================================================================
create table if not exists public.feedback_internal (
  feedback_id      uuid primary key references public.feedback(id) on delete cascade,
  note             text,
  updated_by_name  text,
  updated_at       timestamptz not null default now()
);
create or replace function public.feedback_internal_stamp() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now(); new.updated_by_name := public.current_user_name();
  return new;
end $$;
drop trigger if exists feedback_internal_stamp on public.feedback_internal;
create trigger feedback_internal_stamp before insert or update on public.feedback_internal for each row execute function public.feedback_internal_stamp();

alter table public.feedback_internal enable row level security;
drop policy if exists feedback_internal_admin on public.feedback_internal;
create policy feedback_internal_admin on public.feedback_internal for all using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.feedback_internal to authenticated;

notify pgrst, 'reload schema';
