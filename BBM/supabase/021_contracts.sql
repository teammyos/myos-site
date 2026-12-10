-- =====================================================================
-- BBM – מיגרציה 021 (10.12.2026): חוזים לנכסים מושכרים
-- חוזה הוא רשומה נפרדת מ"החזקה": לנכס יכולים להיות כמה חוזים לאורך זמן (חידושים),
-- ולכל חוזה צדדים, תקופה, דמי שימוש ותנאים. שינוי בדמי השימוש נרשם בהיסטוריה.
-- הנתונים שיובאו מקובץ חברת הניהול (דמי שימוש ותוקף חוזה בהחזקה) מועתקים לחוזים.
-- העמודות הישנות בהחזקה נשארות כמו שהן, אבל המערכת קוראת מעכשיו מהחוזים.
-- =====================================================================
create table if not exists public.asset_contracts (
  id               uuid primary key default gen_random_uuid(),
  asset_id         uuid not null references public.assets(id) on delete cascade,
  holder_id        uuid references public.holders(id),   -- השוכר (איש קשר)
  contract_no      text,     -- מספר חוזה
  contract_type    text,     -- סוג ההתקשרות (טקסט חופשי)
  lessor           text,     -- המשכיר
  via_company      text,     -- באמצעות (חברת ניהול)
  tenant_signer    text,     -- החותם מטעם השוכר
  signed_date      date,
  start_date       date,
  end_date         date,
  option_terms     text,     -- אופציה להארכה
  permitted_use    text,     -- מטרת השימוש המותרת
  monthly_fee      numeric,  -- דמי שימוש לחודש, לפני מע"מ
  vat_applies      boolean,
  indexation       text,     -- הצמדה
  payment_terms    text,     -- מועד ואופן התשלום
  guarantees       text,     -- ערבויות ובטחונות
  terminated_date  date,     -- הסתיים מוקדם / בוטל
  notes            text,
  created_by       uuid default auth.uid(),
  created_by_name  text,
  created_at       timestamptz not null default now()
);
create index if not exists asset_contracts_asset on public.asset_contracts(asset_id);

create table if not exists public.contract_fee_changes (
  id               uuid primary key default gen_random_uuid(),
  contract_id      uuid not null references public.asset_contracts(id) on delete cascade,
  effective_date   date,
  old_fee          numeric,
  new_fee          numeric,
  note             text,
  created_by       uuid default auth.uid(),
  created_by_name  text,
  created_at       timestamptz not null default now()
);
create index if not exists contract_fee_changes_contract on public.contract_fee_changes(contract_id);

drop trigger if exists asset_contracts_stamp on public.asset_contracts;
create trigger asset_contracts_stamp before insert or update on public.asset_contracts for each row execute function public.stamp_author();
drop trigger if exists contract_fee_changes_stamp on public.contract_fee_changes;
create trigger contract_fee_changes_stamp before insert or update on public.contract_fee_changes for each row execute function public.stamp_author();

alter table public.asset_contracts      enable row level security;
alter table public.contract_fee_changes enable row level security;

drop policy if exists asset_contracts_read on public.asset_contracts;
create policy asset_contracts_read on public.asset_contracts for select using (public.can_read());
drop policy if exists asset_contracts_insert on public.asset_contracts;
create policy asset_contracts_insert on public.asset_contracts for insert with check (public.can_edit());
drop policy if exists asset_contracts_update on public.asset_contracts;
create policy asset_contracts_update on public.asset_contracts for update using (public.can_edit()) with check (public.can_edit());
drop policy if exists asset_contracts_delete on public.asset_contracts;
create policy asset_contracts_delete on public.asset_contracts for delete using (public.is_admin());

drop policy if exists contract_fee_changes_read on public.contract_fee_changes;
create policy contract_fee_changes_read on public.contract_fee_changes for select using (public.can_read());
drop policy if exists contract_fee_changes_insert on public.contract_fee_changes;
create policy contract_fee_changes_insert on public.contract_fee_changes for insert with check (public.can_edit());
drop policy if exists contract_fee_changes_delete on public.contract_fee_changes;
create policy contract_fee_changes_delete on public.contract_fee_changes for delete using (public.is_admin());

grant select, insert, update, delete on public.asset_contracts, public.contract_fee_changes to authenticated;

-- העתקת הנתונים הקיימים: לכל החזקה נוכחית שיש בה דמי שימוש או תוקף חוזה נפתח חוזה אחד.
-- רץ רק לנכס שעוד אין לו חוזה, כך שהרצה חוזרת לא מכפילה.
insert into public.asset_contracts (asset_id, holder_id, lessor, via_company, end_date, monthly_fee, vat_applies, notes, created_by_name)
select h.asset_id, h.holder_id, 'עיריית בני ברק', a.managed_by, h.contract_end, h.monthly_fee, h.vat_applies,
       'נפתח אוטומטית מנתוני קובץ חברת הניהול (יובאו ב-21.11.2026). פרטי החוזה המלאים עוד לא הוזנו.', 'יובא מהקובץ'
from public.asset_holdings h
join public.assets a on a.id = h.asset_id
where (h.monthly_fee is not null or h.contract_end is not null)
  and (h.end_date is null or h.end_date > current_date)
  and not exists (select 1 from public.asset_contracts c where c.asset_id = h.asset_id);

notify pgrst, 'reload schema';
