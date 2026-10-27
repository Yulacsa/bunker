-- Запусти в Supabase: Dashboard → SQL Editor → New query → встав і натисни Run.
--
-- Після останніх змін клієнт (браузер) більше НЕ звертається до таблиць
-- vip_users і rooms напряму. Їх читає/пише тільки сервер через service_role key,
-- який обходить RLS. Тому найбезпечніше: увімкнути RLS і не давати жодних
-- політик для anon / authenticated — тоді з браузера таблиці недоступні взагалі.

-- 1. VIP-користувачі: ніхто з браузера не читає список email і не робить себе VIP
alter table public.vip_users enable row level security;

-- Прибираємо старі політики, якщо вони були (назви можуть відрізнятися —
-- перевір у Authentication → Policies і видали всі для vip_users)
-- drop policy if exists "<назва політики>" on public.vip_users;

revoke all on table public.vip_users from anon, authenticated;

-- 2. Кімнати тепер повністю живуть на сервері (у памʼяті), таблиця rooms не потрібна.
--    Закриваємо її від браузера:
alter table public.rooms enable row level security;
revoke all on table public.rooms from anon, authenticated;

--    Або, якщо вона точно ніде більше не використовується, просто видали:
-- drop table public.rooms;

-- Перевірка: має повернути rowsecurity = true для обох таблиць
select tablename, rowsecurity from pg_tables
where schemaname = 'public' and tablename in ('vip_users', 'rooms');
