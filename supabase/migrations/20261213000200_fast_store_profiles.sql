
-- =========================================================
-- FAST STORE: PROFILES, ACCOUNT ROLES AND SECURITY
-- =========================================================

create table if not exists public.profiles (
    id uuid primary key references auth.users(id) on delete cascade,

    full_name text not null default '',
    account_type text not null default 'buyer'
        check (account_type in ('buyer', 'seller', 'admin')),

    phone text,
    avatar_url text,

    seller_verified boolean not null default false,

    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists profiles_account_type_idx
    on public.profiles(account_type);

-- =========================================================
-- AUTOMATIC PROFILE CREATION AFTER SIGNUP
-- =========================================================

create or replace function public.handle_new_fast_store_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    requested_role text;
begin
    requested_role := coalesce(
        new.raw_user_meta_data ->> 'account_type',
        'buyer'
    );

    -- Users can register only as buyers or sellers.
    -- Admin access must be granted manually.
    if requested_role not in ('buyer', 'seller') then
        requested_role := 'buyer';
    end if;

    insert into public.profiles (
        id,
        full_name,
        account_type
    )
    values (
        new.id,
        coalesce(new.raw_user_meta_data ->> 'full_name', ''),
        requested_role
    )
    on conflict (id) do nothing;

    return new;
end;
$$;

drop trigger if exists on_fast_store_user_created on auth.users;

create trigger on_fast_store_user_created
after insert on auth.users
for each row
execute function public.handle_new_fast_store_user();

-- =========================================================
-- UPDATED AT
-- =========================================================

create or replace function public.set_fast_store_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

drop trigger if exists profiles_updated_at on public.profiles;

create trigger profiles_updated_at
before update on public.profiles
for each row
execute function public.set_fast_store_updated_at();

-- =========================================================
-- ADMIN CHECK
-- =========================================================

create or replace function public.is_fast_store_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (
        select 1
        from public.profiles
        where id = (select auth.uid())
          and account_type = 'admin'
    );
$$;

revoke all on function public.is_fast_store_admin() from public;
grant execute on function public.is_fast_store_admin()
    to authenticated;

-- =========================================================
-- ROW LEVEL SECURITY
-- =========================================================

alter table public.profiles enable row level security;

drop policy if exists "Profiles are publicly readable"
    on public.profiles;

create policy "Profiles are publicly readable"
on public.profiles
for select
to anon, authenticated
using (true);

drop policy if exists "Users update their own profile"
    on public.profiles;

create policy "Users update their own profile"
on public.profiles
for update
to authenticated
using (
    id = (select auth.uid())
    or (select public.is_fast_store_admin())
)
with check (
    id = (select auth.uid())
    or (select public.is_fast_store_admin())
);

-- =========================================================
-- COLUMN-LEVEL PERMISSIONS
-- Prevent users from changing account_type or seller_verified.
-- =========================================================

revoke update on public.profiles from anon, authenticated;

grant update (
    full_name,
    phone,
    avatar_url
)
on public.profiles to authenticated;

grant select on public.profiles to anon, authenticated;

-- Profile creation is handled by the secure auth trigger.
revoke insert, delete on public.profiles from anon, authenticated;

-- =========================================================
-- COMPLETE
-- =========================================================
