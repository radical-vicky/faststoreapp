-- Fast Store: direct M-Pesa buyer-to-seller order flow.
-- Product payments are NOT collected by Fast Store.
-- Seller subscription payments remain separate.

begin;

-- Sellers have a dedicated M-Pesa receiving number.
alter table public.profiles
  add column if not exists mpesa_payment_phone text;

-- Preserve historical order statuses while adding the new workflow.
alter table public.orders
  add column if not exists payment_expires_at timestamptz,
  add column if not exists payment_submitted_at timestamptz,
  add column if not exists payment_confirmed_at timestamptz,
  add column if not exists payment_confirmed_by uuid references auth.users(id),
  add column if not exists payment_rejection_reason text,
  add column if not exists seller_mpesa_phone text;

do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.orders'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%status%'
  loop
    execute format('alter table public.orders drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.orders
  add constraint orders_status_check
  check (status in (
    'pending',
    'accepted',
    'declined',
    'awaiting_payment',
    'payment_submitted',
    'payment_rejected',
    'completed',
    'expired',
    'cancelled'
  ));

alter table public.orders
  alter column status set default 'awaiting_payment';

-- A reservation holds stock without reducing the seller's actual quantity.
create table if not exists public.fast_store_stock_reservations (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id) on delete cascade,
  listing_id uuid not null references public.listings(id) on delete restrict,
  quantity integer not null check (quantity > 0),
  expires_at timestamptz not null,
  released_at timestamptz,
  committed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists fast_store_stock_reservations_listing_idx
  on public.fast_store_stock_reservations(listing_id)
  where released_at is null and committed_at is null;

create table if not exists public.order_payment_proofs (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  uploaded_by uuid not null references auth.users(id),
  storage_path text not null,
  created_at timestamptz not null default now()
);

create index if not exists order_payment_proofs_order_idx
  on public.order_payment_proofs(order_id, created_at desc);

alter table public.fast_store_stock_reservations enable row level security;
alter table public.order_payment_proofs enable row level security;

drop policy if exists "Order participants read payment proofs"
  on public.order_payment_proofs;

create policy "Order participants read payment proofs"
on public.order_payment_proofs
for select
to authenticated
using (
  exists (
    select 1
    from public.orders o
    where o.id = order_payment_proofs.order_id
      and auth.uid() in (o.buyer_id, o.seller_id)
  )
);

drop policy if exists "Order participants read stock reservations"
  on public.fast_store_stock_reservations;

create policy "Order participants read stock reservations"
on public.fast_store_stock_reservations
for select
to authenticated
using (
  exists (
    select 1
    from public.orders o
    where o.id = fast_store_stock_reservations.order_id
      and auth.uid() in (o.buyer_id, o.seller_id)
  )
);

revoke insert, update, delete on public.fast_store_stock_reservations
  from anon, authenticated;
revoke insert, update, delete on public.order_payment_proofs
  from anon, authenticated;

grant select on public.fast_store_stock_reservations to authenticated;
grant select on public.order_payment_proofs to authenticated;

-- Private proof storage. Files use:
-- order-id/buyer-user-id/filename.jpg
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'order-payment-proofs',
  'order-payment-proofs',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = false,
    file_size_limit = 5242880,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "Buyers upload their order payment proof"
  on storage.objects;

create policy "Buyers upload their order payment proof"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'order-payment-proofs'
  and (storage.foldername(name))[2] = auth.uid()::text
  and exists (
    select 1
    from public.orders o
    where o.id::text = (storage.foldername(name))[1]
      and o.buyer_id = auth.uid()
      and o.status in ('awaiting_payment', 'payment_rejected')
      and o.payment_expires_at > now()
  )
);

drop policy if exists "Order participants read payment proof files"
  on storage.objects;

create policy "Order participants read payment proof files"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'order-payment-proofs'
  and exists (
    select 1
    from public.orders o
    where o.id::text = (storage.foldername(name))[1]
      and auth.uid() in (o.buyer_id, o.seller_id)
  )
);

-- Expire unpaid orders and release their stock reservations.
create or replace function public.expire_fast_store_payment_orders()
returns integer
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  expired_count integer;
begin
  with expired as (
    update public.orders
    set status = 'expired',
        updated_at = now()
    where status in ('awaiting_payment', 'payment_rejected')
      and payment_expires_at is not null
      and payment_expires_at <= now()
    returning id
  )
  update public.fast_store_stock_reservations r
  set released_at = now()
  where r.order_id in (select id from expired)
    and r.released_at is null
    and r.committed_at is null;

  get diagnostics expired_count = row_count;
  return expired_count;
end;
$$;

revoke all on function public.expire_fast_store_payment_orders() from public;
grant execute on function public.expire_fast_store_payment_orders() to authenticated;

-- Create an order and reserve stock for exactly five minutes.
create or replace function public.create_fast_store_order(
  p_listing_id uuid,
  p_quantity integer,
  p_fulfillment_method text,
  p_buyer_phone text
)
returns uuid
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_buyer uuid := auth.uid();
  v_listing public.listings%rowtype;
  v_buyer_profile public.profiles%rowtype;
  v_seller_profile public.profiles%rowtype;
  v_reserved integer;
  v_available integer;
  v_order_id uuid;
  v_buyer_phone text;
  v_seller_mpesa text;
  v_expires timestamptz := now() + interval '5 minutes';
begin
  if v_buyer is null then
    raise exception 'Please sign in before placing an order.';
  end if;

  if p_quantity is null or p_quantity < 1 then
    raise exception 'Choose a valid quantity.';
  end if;

  if p_fulfillment_method not in ('delivery', 'pickup') then
    raise exception 'Choose delivery or pickup.';
  end if;

  perform public.expire_fast_store_payment_orders();

  select *
  into v_listing
  from public.listings
  where id = p_listing_id
  for update;

  if not found or v_listing.status <> 'active' then
    raise exception 'This product is no longer available.';
  end if;

  if v_listing.seller_id = v_buyer then
    raise exception 'You cannot order your own product.';
  end if;

  if v_listing.fulfillment_method not in (p_fulfillment_method, 'both') then
    raise exception 'The selected delivery method is not available.';
  end if;

  select *
  into v_buyer_profile
  from public.profiles
  where id = v_buyer;

  select *
  into v_seller_profile
  from public.profiles
  where id = v_listing.seller_id;

  if not found then
    raise exception 'Seller account could not be found.';
  end if;

  v_buyer_phone := regexp_replace(coalesce(p_buyer_phone, ''), '[^0-9]', '', 'g');

  if length(v_buyer_phone) = 10 and left(v_buyer_phone, 1) in ('0') then
    v_buyer_phone := '254' || substring(v_buyer_phone from 2);
  end if;

  if length(v_buyer_phone) <> 12
     or v_buyer_phone !~ '^254(7|1)[0-9]{8}$' then
    raise exception 'Enter a valid Kenyan phone number.';
  end if;

  if coalesce(trim(v_seller_profile.phone), '') = '' then
    raise exception 'The seller has not provided a contact number.';
  end if;

  v_seller_mpesa := regexp_replace(
    coalesce(v_seller_profile.mpesa_payment_phone, ''),
    '[^0-9]',
    '',
    'g'
  );

  if length(v_seller_mpesa) = 10 and left(v_seller_mpesa, 1) = '0' then
    v_seller_mpesa := '254' || substring(v_seller_mpesa from 2);
  end if;

  if length(v_seller_mpesa) <> 12
     or v_seller_mpesa !~ '^254(7|1)[0-9]{8}$' then
    raise exception 'The seller has not registered a valid M-Pesa receiving number yet.';
  end if;

  select coalesce(sum(quantity), 0)::integer
  into v_reserved
  from public.fast_store_stock_reservations
  where listing_id = p_listing_id
    and released_at is null
    and committed_at is null;

  v_available := v_listing.quantity - v_reserved;

  if p_quantity > v_available then
    raise exception 'Only % item(s) are currently available.', greatest(v_available, 0);
  end if;

  update public.profiles
  set phone = v_buyer_phone
  where id = v_buyer;

  insert into public.orders (
    buyer_id,
    seller_id,
    buyer_name,
    seller_name,
    buyer_phone,
    seller_phone,
    seller_mpesa_phone,
    fulfillment_method,
    status,
    total_amount,
    currency,
    payment_expires_at
  )
  values (
    v_buyer,
    v_listing.seller_id,
    coalesce(nullif(v_buyer_profile.full_name, ''), 'Buyer'),
    coalesce(nullif(v_seller_profile.full_name, ''), 'Seller'),
    v_buyer_phone,
    v_seller_profile.phone,
    v_seller_mpesa,
    p_fulfillment_method,
    'awaiting_payment',
    v_listing.price * p_quantity,
    coalesce(v_listing.currency, 'KES'),
    v_expires
  )
  returning id into v_order_id;

  insert into public.order_items (
    order_id,
    listing_id,
    listing_title,
    unit_price,
    quantity,
    currency
  )
  values (
    v_order_id,
    v_listing.id,
    v_listing.title,
    v_listing.price,
    p_quantity,
    coalesce(v_listing.currency, 'KES')
  );

  insert into public.fast_store_stock_reservations (
    order_id,
    listing_id,
    quantity,
    expires_at
  )
  values (
    v_order_id,
    v_listing.id,
    p_quantity,
    v_expires
  );

  return v_order_id;
end;
$$;

-- Buyer submits a private proof image. The five-minute deadline is checked here.
create or replace function public.submit_fast_store_order_payment_proof(
  p_order_id uuid,
  p_storage_path text
)
returns uuid
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_order public.orders%rowtype;
  v_proof_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Please sign in.';
  end if;

  perform public.expire_fast_store_payment_orders();

  select *
  into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found or v_order.buyer_id <> auth.uid() then
    raise exception 'Order not found.';
  end if;

  -- Return NULL rather than raising, so the expiry update can commit.
  if v_order.status = 'expired' then
    return null;
  end if;

  if v_order.status not in ('awaiting_payment', 'payment_rejected') then
    raise exception 'This order is not waiting for payment proof.';
  end if;


  if p_storage_path is null
     or split_part(p_storage_path, '/', 1) <> p_order_id::text
     or split_part(p_storage_path, '/', 2) <> auth.uid()::text then
    raise exception 'Invalid payment proof file path.';
  end if;

  insert into public.order_payment_proofs (
    order_id,
    uploaded_by,
    storage_path
  )
  values (
    p_order_id,
    auth.uid(),
    p_storage_path
  )
  returning id into v_proof_id;

  update public.orders
  set status = 'payment_submitted',
      payment_submitted_at = now(),
      payment_rejection_reason = null,
      updated_at = now()
  where id = p_order_id;

  return v_proof_id;
end;
$$;

-- Seller confirms only after checking their actual M-Pesa account.
-- This is the only order action that commits stock and records the sale.
create or replace function public.confirm_fast_store_order_payment(
  p_order_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_order public.orders%rowtype;
  v_item public.order_items%rowtype;
  v_listing public.listings%rowtype;
  v_reservation public.fast_store_stock_reservations%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Please sign in.';
  end if;

  select *
  into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found or v_order.seller_id <> auth.uid() then
    raise exception 'Order not found.';
  end if;

  if v_order.status <> 'payment_submitted' then
    raise exception 'There is no submitted payment proof to confirm.';
  end if;

  select *
  into v_item
  from public.order_items
  where order_id = p_order_id
  limit 1;

  if not found or v_item.listing_id is null then
    raise exception 'The original listing is no longer available.';
  end if;

  select *
  into v_reservation
  from public.fast_store_stock_reservations
  where order_id = p_order_id
  for update;

  if not found
     or v_reservation.released_at is not null
     or v_reservation.committed_at is not null
     or v_reservation.quantity <> v_item.quantity then
    raise exception 'This order no longer has a valid stock reservation.';
  end if;

  select *
  into v_listing
  from public.listings
  where id = v_item.listing_id
  for update;

  if not found or v_listing.quantity < v_item.quantity then
    raise exception 'The available stock has changed. Please contact support.';
  end if;

  update public.listings
  set quantity = quantity - v_item.quantity,
      status = case
        when quantity - v_item.quantity = 0 then 'sold'
        else status
      end,
      updated_at = now()
  where id = v_listing.id;

  update public.fast_store_stock_reservations
  set committed_at = now()
  where order_id = p_order_id
    and released_at is null
    and committed_at is null;

  update public.orders
  set status = 'completed',
      payment_confirmed_at = now(),
      payment_confirmed_by = auth.uid(),
      updated_at = now()
  where id = p_order_id;

  return true;
end;
$$;

-- Seller rejection retains the reason and releases stock if the payment
-- deadline has already elapsed. Otherwise the buyer can resubmit proof.
create or replace function public.reject_fast_store_order_payment(
  p_order_id uuid,
  p_reason text
)
returns text
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_order public.orders%rowtype;
  v_new_status text;
begin
  if auth.uid() is null then
    raise exception 'Please sign in.';
  end if;

  if length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Please provide a reason for rejecting the proof.';
  end if;

  select *
  into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found or v_order.seller_id <> auth.uid() then
    raise exception 'Order not found.';
  end if;

  if v_order.status <> 'payment_submitted' then
    raise exception 'This order has no payment proof awaiting review.';
  end if;

  if v_order.payment_expires_at <= now() then
    v_new_status := 'expired';

    update public.fast_store_stock_reservations
    set released_at = now()
    where order_id = p_order_id
      and released_at is null
      and committed_at is null;
  else
    v_new_status := 'payment_rejected';
  end if;

  update public.orders
  set status = v_new_status,
      payment_rejection_reason = trim(p_reason),
      updated_at = now()
  where id = p_order_id;

  return v_new_status;
end;
$$;

-- Keep the legacy RPC from bypassing seller payment verification.
create or replace function public.update_fast_store_order_status(
  p_order_id uuid,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
begin
  raise exception 'Order status must be changed through the secure payment confirmation flow.';
end;
$$;

revoke all on function public.create_fast_store_order(uuid, integer, text, text) from public;
revoke all on function public.submit_fast_store_order_payment_proof(uuid, text) from public;
revoke all on function public.confirm_fast_store_order_payment(uuid) from public;
revoke all on function public.reject_fast_store_order_payment(uuid, text) from public;
revoke all on function public.update_fast_store_order_status(uuid, text) from public;

grant execute on function public.create_fast_store_order(uuid, integer, text, text) to authenticated;
grant execute on function public.submit_fast_store_order_payment_proof(uuid, text) to authenticated;
grant execute on function public.confirm_fast_store_order_payment(uuid) to authenticated;
grant execute on function public.reject_fast_store_order_payment(uuid, text) to authenticated;

-- Keep the existing seller inventory actions while protecting reserved stock.
create or replace function public.manage_fast_store_listing(
  p_listing_id uuid,
  p_action text,
  p_changes jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $function$
declare
  v_listing public.listings%rowtype;
  v_status text;
  v_reserved integer := 0;
  v_new_quantity integer;
  v_allowed_keys text[] := array[
    'title','description','price','item_condition','quantity',
    'negotiable','county','town','specific_location',
    'location_latitude','location_longitude','fulfillment_method'
  ];
  v_key text;
begin
  if auth.uid() is null then
    raise exception 'Please sign in.';
  end if;

  -- Release expired reservations before checking or changing inventory.
  perform public.expire_fast_store_payment_orders();

  if p_action not in ('update','archive','sold','resubmit','delete') then
    raise exception 'Unsupported product action.';
  end if;

  select *
  into v_listing
  from public.listings
  where id = p_listing_id
    and seller_id = auth.uid()
  for update;

  if not found then
    raise exception 'Product not found or you do not have permission.';
  end if;

  -- The listing row is locked before checking reservations. Order creation
  -- also locks this row, preventing a concurrent reservation race.
  select coalesce(sum(quantity), 0)::integer
  into v_reserved
  from public.fast_store_stock_reservations
  where listing_id = p_listing_id
    and released_at is null
    and committed_at is null;

  if p_action = 'delete' then
    if v_listing.status not in ('draft','pending','sold','archived') then
      raise exception 'Only draft, pending, sold or archived products can be deleted.';
    end if;

    if v_reserved > 0 then
      raise exception 'This product has active buyer reservations. Resolve those orders before deleting it.';
    end if;

    if exists (
      select 1
      from public.order_items oi
      inner join public.orders o on o.id = oi.order_id
      where oi.listing_id = p_listing_id
        and o.status in ('pending','accepted')
    ) then
      raise exception 'This product cannot be removed while an order is pending or accepted. Resolve the order first.';
    end if;

    delete from public.listings where id = p_listing_id;

    return jsonb_build_object(
      'success',true,
      'status','deleted',
      'order_history_preserved',true
    );
  end if;

  if p_action = 'archive' then
    if v_listing.status <> 'active' then
      raise exception 'Only published products can be archived.';
    end if;

    if v_reserved > 0 then
      raise exception 'This product has active buyer reservations. Resolve those orders before archiving it.';
    end if;

    update public.listings
    set status = 'archived', updated_at = now()
    where id = p_listing_id;

    return jsonb_build_object('success',true,'status','archived');
  end if;

  if p_action = 'sold' then
    if v_listing.status <> 'active' then
      raise exception 'Only published products can be marked as sold.';
    end if;

    if v_reserved > 0 then
      raise exception 'This product has active buyer reservations. Resolve those orders before marking it sold.';
    end if;

    update public.listings
    set status = 'sold', updated_at = now()
    where id = p_listing_id;

    return jsonb_build_object('success',true,'status','sold');
  end if;

  if p_action = 'resubmit' then
    if v_listing.status <> 'rejected' then
      raise exception 'Only rejected products can be resubmitted.';
    end if;

    update public.listings
    set status = 'pending',
        rejection_reason = null,
        updated_at = now()
    where id = p_listing_id;

    return jsonb_build_object('success',true,'status','pending');
  end if;

  if jsonb_typeof(p_changes) <> 'object' then
    raise exception 'Invalid product changes.';
  end if;

  for v_key in select jsonb_object_keys(p_changes)
  loop
    if not (v_key = any(v_allowed_keys)) then
      raise exception 'Unsupported product field: %', v_key;
    end if;
  end loop;

  if v_listing.status not in ('draft','pending','active','rejected') then
    raise exception 'This product cannot be edited in its current status.';
  end if;

  if p_changes ? 'quantity' then
    v_new_quantity := (p_changes->>'quantity')::integer;

    if v_new_quantity is null or v_new_quantity < v_reserved then
      raise exception 'Quantity cannot be lower than the % item(s) currently reserved by buyers.', v_reserved;
    end if;
  end if;

  update public.listings
  set
    title = coalesce(p_changes->>'title', title),
    description = coalesce(p_changes->>'description', description),
    price = coalesce((p_changes->>'price')::numeric, price),
    item_condition = coalesce(p_changes->>'item_condition', item_condition),
    quantity = coalesce((p_changes->>'quantity')::integer, quantity),
    negotiable = coalesce((p_changes->>'negotiable')::boolean, negotiable),
    county = coalesce(p_changes->>'county', county),
    town = coalesce(p_changes->>'town', town),
    specific_location = case
      when p_changes ? 'specific_location'
      then p_changes->>'specific_location'
      else specific_location
    end,
    location_latitude = case
      when p_changes ? 'location_latitude'
      then (p_changes->>'location_latitude')::double precision
      else location_latitude
    end,
    location_longitude = case
      when p_changes ? 'location_longitude'
      then (p_changes->>'location_longitude')::double precision
      else location_longitude
    end,
    fulfillment_method = coalesce(
      p_changes->>'fulfillment_method', fulfillment_method
    ),
    status = case
      when status in ('active','rejected') then 'pending'
      else status
    end,
    rejection_reason = case
      when status in ('active','rejected') then null
      else rejection_reason
    end,
    updated_at = now()
  where id = p_listing_id
  returning status into v_status;

  return jsonb_build_object(
    'success',true,
    'status',v_status,
    'requires_admin_review',v_status = 'pending'
  );
end;
$function$;

revoke all on function public.manage_fast_store_listing(uuid,text,jsonb)
from public, anon;

grant execute on function public.manage_fast_store_listing(uuid,text,jsonb)
to authenticated;

commit;




