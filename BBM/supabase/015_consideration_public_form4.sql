-- =====================================================================
-- BBM – מיגרציה 015 (3.12.2026): תמורה ציבורית – טופס 4 לשטח הציבורי, וסוג התחייבות
-- (פניית משתמש מ-1.12 + הערת המנהל)
-- =====================================================================
-- טופס 4 נפרד לשטח הציבורי / ליחידה עצמה (בנוסף לטופס 4 של הבניין כולו)
alter table public.considerations add column if not exists has_public_form4  boolean;
alter table public.considerations add column if not exists public_form4_date date;
-- סוג ההתחייבות של היזם: רמת מעטפת / רמת גמר. מחליף בהדרגה את "היזם בונה את השטח" (developer_builds), שנשאר במסד.
alter table public.considerations add column if not exists commitment_type text;
alter table public.considerations drop constraint if exists considerations_commitment_type_check;
alter table public.considerations add constraint considerations_commitment_type_check check (commitment_type is null or commitment_type in ('shell', 'finish'));
notify pgrst, 'reload schema';
