-- Fast Store: secure buyer and seller profiles

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  account_type text not null default 'buyer',
  seller_verified boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles
  add column if not exists full_name text;

alter table public.profiles
  add column if not exists account_type text not null default 'buyer';

alter table public.profiles
  add column if not exists seller_verified boolean not null default false;

alter table public.profiles
  add column if not exists created_at timestamptz not null default now();

alter table public.profiles
  add column if not exists updated_at timestamptz not null default now();

-- Create a profile automatically for every new Auth user.
create or replace function public.handle_fast_store_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  profile_name text;
  profile_role text;
begin
  profile_name := nullif(
    trim(coalesce(new.raw_user_meta_data ->> 'full_name', '')),
    ''
  );

  profile_role := case
    when new.raw_user_meta_data ->> 'account_type' in ('buyer', 'seller')
      then new.raw_user_meta_data ->> 'account_type'
    else 'buyer'
  end;

  insert into public.profiles (
    id,
    full_name,
    account_type,
    seller_verified
  )
  values (
    new.id,
    profile_name,
    profile_role,
    false
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_fast_store_auth_user_created on auth.users;

create trigger on_fast_store_auth_user_created
after insert on auth.users
for each row
execute function public.handle_fast_store_new_user();

-- Protect account type and seller verification from user edits.
create or replace function public.protect_fast_store_profile_fields()
returns trigger
language plpgsql
set search_path = public, auth, pg_temp
as $$
begin
  if auth.uid() is not null then
    if new.id is distinct from old.id then
      raise exception 'Profile ownership cannot be changed.';
    end if;

    if new.account_type is distinct from old.account_type then
      raise exception 'Account type cannot be changed directly.';
    end if;

    if new.seller_verified is distinct from old.seller_verified then
      raise exception 'Seller verification can only be changed by an administrator.';
    end if;
  end if;

  new.updated_at := now();

  return new;
end;
$$;

drop trigger if exists protect_fast_store_profile_fields
on public.profiles;

create trigger protect_fast_store_profile_fields
before update on public.profiles
for each row
execute function public.protect_fast_store_profile_fields();

-- Backfill profiles for existing Auth users without overwriting profiles.
insert into public.profiles (
  id,
  full_name,
  account_type,
  seller_verified
)
select
  u.id,
  nullif(trim(coalesce(u.raw_user_meta_data ->> 'full_name', '')), ''),
  case
    when u.raw_user_meta_data ->> 'account_type' in ('buyer', 'seller')
      then u.raw_user_meta_data ->> 'account_type'
    else 'buyer'
  end,
  false
from auth.users u
on conflict (id) do nothing;

-- Enable row-level security.
alter table public.profiles enable row level security;

-- Users can read their own profile.
drop policy if exists "Users can read own Fast Store profile"
on public.profiles;

create policy "Users can read own Fast Store profile"
on public.profiles
for select
to authenticated
using (id = auth.uid());

-- Users can update ordinary fields on their own profile.
-- The trigger above protects account_type and seller_verified.
drop policy if exists "Users can update own Fast Store profile"
on public.profiles;

create policy "Users can update own Fast Store profile"
on public.profiles
for update
to authenticated
using (id = auth.uid())
with check (id = auth.uid());

-- Do not allow users to insert or delete profile rows directly.
revoke insert, delete on public.profiles from anon, authenticated;

grant select, update on public.profiles to authenticated;
