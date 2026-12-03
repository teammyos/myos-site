-- =====================================================================
-- BBM – מיגרציה 017 (3.12.2026): פניות – "ממתין להבהרה" ותמונות מצורפות
-- =====================================================================

-- ---------- סטטוס "ממתין להבהרה": מייל לשולח עם הערת המנהל, והפנייה נשארת פתוחה ----------
alter table public.feedback drop constraint if exists feedback_status_check;
alter table public.feedback add constraint feedback_status_check check (status in ('new', 'in_progress', 'clarify', 'done', 'declined'));

create or replace function public.notify_on_feedback_status() returns trigger
language plpgsql security definer set search_path = public, private as $$
begin
  if new.status in ('done', 'declined', 'clarify') and new.status is distinct from old.status then
    perform private.notify('feedback_status', new.id);
  end if;
  return new;
end $$;

-- השולח עונה על בקשת ההבהרה: התשובה מתווספת לתוכן הפנייה, הפנייה חוזרת ל"חדשה", והמנהלים מקבלים מייל
create or replace function public.feedback_reply(p_id uuid, p_text text) returns void
language plpgsql security definer set search_path = public, private as $$
declare f public.feedback;
begin
  select * into f from public.feedback where id = p_id;
  if f.id is null or f.user_id is distinct from auth.uid() then raise exception 'הפנייה לא נמצאה'; end if;
  if f.status <> 'clarify' then raise exception 'הפנייה לא ממתינה להבהרה'; end if;
  if length(trim(coalesce(p_text, ''))) = 0 then raise exception 'חסר טקסט'; end if;
  update public.feedback
     set body = left(f.body || E'\n\n— הבהרה מהשולח (' || to_char(now() at time zone 'Asia/Jerusalem', 'DD.MM.YYYY') || E'):\n' || trim(p_text), 5000),
         status = 'new'
   where id = p_id;
  perform private.notify('feedback', p_id);
end $$;
revoke all on function public.feedback_reply(uuid, text) from public;
grant execute on function public.feedback_reply(uuid, text) to authenticated;

-- ---------- תמונות מצורפות לפנייה ----------
-- התמונה נשמרת כטקסט (data URL מוקטן) בטבלה רגילה, ולא כקובץ באחסון: כך היא עוברת באותו ערוץ של שאר הנתונים,
-- רק השולח והמנהלים רואים אותה, והיא נמחקת אוטומטית כשהפנייה נסגרת.
create table if not exists public.feedback_images (
  id           uuid primary key default gen_random_uuid(),
  feedback_id  uuid not null references public.feedback(id) on delete cascade,
  data         text not null check (data like 'data:image/%' and length(data) <= 1400000),
  created_at   timestamptz not null default now()
);
create index if not exists feedback_images_feedback on public.feedback_images(feedback_id);

alter table public.feedback_images enable row level security;
drop policy if exists feedback_images_select on public.feedback_images;
create policy feedback_images_select on public.feedback_images for select to authenticated
  using (public.is_admin() or exists (select 1 from public.feedback f where f.id = feedback_id and f.user_id = auth.uid()));
drop policy if exists feedback_images_insert on public.feedback_images;
create policy feedback_images_insert on public.feedback_images for insert to authenticated
  with check (exists (select 1 from public.feedback f where f.id = feedback_id and f.user_id = auth.uid() and f.status not in ('done', 'declined'))
              and (select count(*) from public.feedback_images i where i.feedback_id = feedback_images.feedback_id) < 3);
drop policy if exists feedback_images_delete on public.feedback_images;
create policy feedback_images_delete on public.feedback_images for delete to authenticated using (public.is_admin());
grant select, insert, delete on public.feedback_images to authenticated;

-- פנייה שנסגרה ("טופלה" / "לא תטופל") – התמונות שלה נמחקות
create or replace function public.feedback_images_cleanup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status in ('done', 'declined') and new.status is distinct from old.status then
    delete from public.feedback_images where feedback_id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists feedback_images_cleanup on public.feedback;
create trigger feedback_images_cleanup after update of status on public.feedback
  for each row execute function public.feedback_images_cleanup();

notify pgrst, 'reload schema';
