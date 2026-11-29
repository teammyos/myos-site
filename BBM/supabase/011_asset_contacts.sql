-- =====================================================================
-- BBM – מיגרציה 011 (29.11.2026): שיוך איש קשר לנכס
-- איש קשר (רשומה ב-holders) יכול להיות משויך לנכס גם בלי להחזיק בו –
-- למשל יזם, עורך דין או איש קשר במקום. זה קשר נפרד מ"החזקה" (asset_holdings).
-- =====================================================================
create table if not exists public.asset_contacts (
  id               uuid primary key default gen_random_uuid(),
  asset_id         uuid not null references public.assets(id) on delete cascade,
  holder_id        uuid not null references public.holders(id) on delete cascade,
  role             text,            -- תפקיד מול הנכס: יזם / איש קשר / עורך דין / אחר
  created_by       uuid default auth.uid(),
  created_by_name  text,
  created_at       timestamptz not null default now(),
  unique (asset_id, holder_id)
);
create index if not exists asset_contacts_holder on public.asset_contacts(holder_id);

drop trigger if exists asset_contacts_stamp on public.asset_contacts;
create trigger asset_contacts_stamp before insert or update on public.asset_contacts for each row execute function public.stamp_author();

alter table public.asset_contacts enable row level security;
drop policy if exists asset_contacts_read on public.asset_contacts;
create policy asset_contacts_read on public.asset_contacts for select using (public.can_read());
drop policy if exists asset_contacts_insert on public.asset_contacts;
create policy asset_contacts_insert on public.asset_contacts for insert with check (public.can_edit());
drop policy if exists asset_contacts_delete on public.asset_contacts;
create policy asset_contacts_delete on public.asset_contacts for delete using (public.can_edit());
grant select, insert, delete on public.asset_contacts to authenticated;

-- סוג איש קשר חדש: יזם
insert into public.lookup_values (list_name, code, label, parent_code, sort_order)
select 'holder_type', 'developer', 'יזם', null, 5
where not exists (select 1 from public.lookup_values where list_name = 'holder_type' and code = 'developer');

notify pgrst, 'reload schema';
