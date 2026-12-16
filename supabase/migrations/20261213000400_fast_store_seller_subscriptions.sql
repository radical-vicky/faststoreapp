-- FAST STORE SELLER SUBSCRIPTIONS
-- KSh 1,000 for 30 days
-- M-Pesa Buy Goods STK Push
-- Payment activation only through verified server callback.

create extension if not exists pgcrypto;

-- Remove duplicate signup trigger.
-- Keep the original trigger from the earlier profiles migration.
drop trigger if exists on_fast_store_auth_user_created on auth.users;

-- Remove public access to private profile records.
drop policy if exists "Profiles are publicly readable" on public.profiles;

-- Public seller directory containing safe fields only.
create or replace view public.public_seller_profiles
with (security_barrier = true)
as
select
    id,
    full_name,
    avatar_url,
    seller_verified
from public.profiles
where account_type = 'seller';

grant select on public.public_seller_profiles to anon, authenticated;

-- =========================================================
-- SUBSCRIPTIONS
-- =========================================================

create table if not exists public.seller_subscriptions (
    id uuid primary key default gen_random_uuid(),
    seller_id uuid not null unique references public.profiles(id) on delete cascade,
    status text not null default 'inactive'
        check (status in ('inactive', 'active', 'expired')),
    starts_at timestamptz,
    expires_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists seller_subscriptions_seller_idx
on public.seller_subscriptions(seller_id);

create index if not exists seller_subscriptions_expiry_idx
on public.seller_subscriptions(expires_at);

alter table public.seller_subscriptions enable row level security;

drop policy if exists "Sellers read own subscriptions"
on public.seller_subscriptions;

create policy "Sellers read own subscriptions"
on public.seller_subscriptions
for select
to authenticated
using (
    seller_id = (select auth.uid())
    or (select public.is_fast_store_admin())
);

revoke all on public.seller_subscriptions from anon, authenticated;
grant select on public.seller_subscriptions to authenticated;

-- =========================================================
-- PAYMENT RECORDS
-- =========================================================

create table if not exists public.seller_subscription_payments (
    id uuid primary key default gen_random_uuid(),
    seller_id uuid not null references public.profiles(id) on delete cascade,
    amount_kes integer not null default 1000
        check (amount_kes = 1000),
    phone_number text not null,
    status text not null default 'pending'
        check (status in ('pending', 'paid', 'failed')),
    merchant_request_id text,
    checkout_request_id text unique,
    mpesa_receipt text unique,
    result_code text,
    result_description text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    paid_at timestamptz
);

create index if not exists seller_subscription_payments_seller_idx
on public.seller_subscription_payments(seller_id, created_at desc);

create index if not exists seller_subscription_payments_checkout_idx
on public.seller_subscription_payments(checkout_request_id);

alter table public.seller_subscription_payments enable row level security;

drop policy if exists "Sellers read own subscription payments"
on public.seller_subscription_payments;

create policy "Sellers read own subscription payments"
on public.seller_subscription_payments
for select
to authenticated
using (
    seller_id = (select auth.uid())
    or (select public.is_fast_store_admin())
);

revoke all on public.seller_subscription_payments from anon, authenticated;
grant select on public.seller_subscription_payments to authenticated;

-- =========================================================
-- UPDATED_AT TRIGGER
-- =========================================================

create or replace function public.set_seller_subscription_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

drop trigger if exists seller_subscriptions_updated_at
on public.seller_subscriptions;

create trigger seller_subscriptions_updated_at
before update on public.seller_subscriptions
for each row
execute function public.set_seller_subscription_updated_at();

drop trigger if exists seller_subscription_payments_updated_at
on public.seller_subscription_payments;

create trigger seller_subscription_payments_updated_at
before update on public.seller_subscription_payments
for each row
execute function public.set_seller_subscription_updated_at();

-- =========================================================
-- ATOMIC PAYMENT COMPLETION
-- Called only by the service-role Edge Function.
-- Idempotent: duplicate callbacks never extend twice.
-- =========================================================

create or replace function public.complete_fast_store_subscription_payment(
    p_payment_id uuid,
    p_checkout_request_id text,
    p_receipt text,
    p_amount integer,
    p_phone text
)
returns boolean
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
    v_payment public.seller_subscription_payments%rowtype;
    v_now timestamptz := now();
begin
    if coalesce(auth.role(), '') <> 'service_role' then
        raise exception 'Not authorized';
    end if;

    if p_amount <> 1000 or nullif(trim(p_receipt), '') is null then
        raise exception 'Invalid payment confirmation';
    end if;

    select *
    into v_payment
    from public.seller_subscription_payments
    where id = p_payment_id
      and checkout_request_id = p_checkout_request_id
    for update;

    if not found then
        raise exception 'Payment record not found';
    end if;

    if v_payment.amount_kes <> p_amount then
        raise exception 'Payment amount mismatch';
    end if;

    if v_payment.status = 'paid' then
        return true;
    end if;

    if v_payment.status <> 'pending' then
        raise exception 'Payment is not pending';
    end if;

    update public.seller_subscription_payments
    set
        status = 'paid',
        mpesa_receipt = p_receipt,
        result_code = '0',
        result_description = 'Payment confirmed by Daraja STK Query',
        paid_at = v_now,
        updated_at = v_now
    where id = p_payment_id;

    insert into public.seller_subscriptions (
        seller_id,
        status,
        starts_at,
        expires_at
    )
    values (
        v_payment.seller_id,
        'active',
        v_now,
        v_now + interval '30 days'
    )
    on conflict (seller_id)
    do update set
        status = 'active',
        starts_at = case
            when public.seller_subscriptions.expires_at > v_now
            then public.seller_subscriptions.starts_at
            else v_now
        end,
        expires_at = greatest(
            coalesce(public.seller_subscriptions.expires_at, v_now),
            v_now
        ) + interval '30 days',
        updated_at = v_now;

    return true;
end;
$$;

revoke all on function public.complete_fast_store_subscription_payment(
    uuid, text, text, integer, text
) from public, anon, authenticated;

grant execute on function public.complete_fast_store_subscription_payment(
    uuid, text, text, integer, text
) to service_role;

-- =========================================================
-- EXPIRE OLD SUBSCRIPTIONS
-- =========================================================

create or replace function public.expire_fast_store_subscriptions()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_count integer;
begin
    update public.seller_subscriptions
    set status = 'expired',
        updated_at = now()
    where status = 'active'
      and expires_at <= now();

    get diagnostics v_count = row_count;
    return v_count;
end;
$$;

revoke all on function public.expire_fast_store_subscriptions()
from public, anon, authenticated;

grant execute on function public.expire_fast_store_subscriptions()
to service_role;

-- =========================================================
-- LISTING SUBMISSION MUST REQUIRE ACTIVE SUBSCRIPTION
-- =========================================================

drop policy if exists "Verified sellers can create listings"
on public.listings;

create policy "Subscribed verified sellers can create listings"
on public.listings
for insert
to authenticated
with check (
    seller_id = (select auth.uid())
    and status in ('draft', 'pending')
    and exists (
        select 1
        from public.profiles p
        where p.id = (select auth.uid())
          and p.account_type = 'seller'
          and p.seller_verified = true
    )
    and exists (
        select 1
        from public.seller_subscriptions s
        where s.seller_id = (select auth.uid())
          and s.status = 'active'
          and s.starts_at <= now()
          and s.expires_at > now()
    )
);

-- Restrict payment and subscription writes to server-side functions.
revoke insert, update, delete
on public.seller_subscriptions
from anon, authenticated;

revoke insert, update, delete
on public.seller_subscription_payments
from anon, authenticated;

grant all on public.seller_subscriptions to service_role;
grant all on public.seller_subscription_payments to service_role;

