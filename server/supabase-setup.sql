create table if not exists public.vip_users (
    email          text primary key,
    user_id        uuid references auth.users(id) on delete set null,
    payment_intent text,
    is_active      boolean not null default true,
    expires_at     timestamptz,
    created_at     timestamptz not null default now()
);

alter table public.vip_users add column if not exists user_id uuid references auth.users(id) on delete set null;
alter table public.vip_users add column if not exists payment_intent text;
create index if not exists vip_users_user_id_idx on public.vip_users(user_id);

alter table public.vip_users enable row level security;
revoke all on table public.vip_users from anon, authenticated;

do $$
begin
    if to_regclass('public.rooms') is not null then
        execute 'alter table public.rooms enable row level security';
        execute 'revoke all on table public.rooms from anon, authenticated';
    end if;
end $$;

select tablename, rowsecurity from pg_tables
where schemaname = 'public' and tablename in ('vip_users', 'rooms');
