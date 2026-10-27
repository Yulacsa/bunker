-- Налаштування бази для гри БУНКЕР.
-- Запусти в Supabase: Dashboard → SQL Editor → New query → встав увесь файл → Run.
-- Скрипт можна запускати повторно — він нічого не зламає (if not exists / if exists).
--
-- Браузер (клієнт) НЕ звертається до цих таблиць напряму — тільки сервер гри
-- через service_role key, який обходить RLS. Тому RLS вмикаємо без жодних політик:
-- з браузера таблиці недоступні взагалі.

-- 1. Хто має преміум
create table if not exists public.vip_users (
    email          text primary key,                                   -- email покупця (нижній регістр)
    user_id        uuid references auth.users(id) on delete set null, -- акаунт (переживе зміну email)
    payment_intent text,                                               -- платіж Stripe (для повернення грошей)
    is_active      boolean not null default true,
    expires_at     timestamptz,                                        -- null = назавжди
    created_at     timestamptz not null default now()
);

-- Для старих баз, де таблиця вже була без цих колонок
alter table public.vip_users add column if not exists user_id uuid references auth.users(id) on delete set null;
alter table public.vip_users add column if not exists payment_intent text;
create index if not exists vip_users_user_id_idx on public.vip_users(user_id);

alter table public.vip_users enable row level security;
revoke all on table public.vip_users from anon, authenticated;
-- Якщо раніше були політики на vip_users — видали їх у Authentication → Policies

-- 2. Стара таблиця rooms (кімнати тепер живуть на сервері гри). Якщо вона є — закриваємо.
do $$
begin
    if to_regclass('public.rooms') is not null then
        execute 'alter table public.rooms enable row level security';
        execute 'revoke all on table public.rooms from anon, authenticated';
    end if;
end $$;
-- Або просто видали її: drop table if exists public.rooms;

-- Перевірка: rowsecurity має бути true
select tablename, rowsecurity from pg_tables
where schemaname = 'public' and tablename in ('vip_users', 'rooms');
