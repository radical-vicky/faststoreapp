-- Fast Store account services: notifications and support requests.

create table if not exists public.notifications (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    type text not null default 'general',
    title text not null,
    body text not null,
    data jsonb not null default '{}'::jsonb,
    read_at timestamptz,
    created_at timestamptz not null default now()
);

create index if not exists notifications_user_created_idx
on public.notifications(user_id, created_at desc);

alter table public.notifications enable row level security;

drop policy if exists "Users read own notifications" on public.notifications;
create policy "Users read own notifications"
on public.notifications for select to authenticated
using (user_id = auth.uid());

drop policy if exists "Users update own notifications" on public.notifications;
create policy "Users update own notifications"
on public.notifications for update to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
revoke update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;

create table if not exists public.support_requests (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    subject text not null check (char_length(trim(subject)) between 3 and 120),
    message text not null check (char_length(trim(message)) between 10 and 5000),
    status text not null default 'open'
      check (status in ('open','in_progress','resolved','closed')),
    admin_response text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists support_requests_user_created_idx
on public.support_requests(user_id, created_at desc);

alter table public.support_requests enable row level security;

drop policy if exists "Users read own support requests" on public.support_requests;
create policy "Users read own support requests"
on public.support_requests for select to authenticated
using (user_id = auth.uid() or public.is_fast_store_admin());

drop policy if exists "Users create own support requests" on public.support_requests;
create policy "Users create own support requests"
on public.support_requests for insert to authenticated
with check (user_id = auth.uid());

drop policy if exists "Admins update support requests" on public.support_requests;
create policy "Admins update support requests"
on public.support_requests for update to authenticated
using (public.is_fast_store_admin())
with check (public.is_fast_store_admin());

revoke all on public.support_requests from anon, authenticated;
grant select, insert on public.support_requests to authenticated;
grant update on public.support_requests to authenticated;

create or replace function public.fast_store_notify(
    p_user_id uuid,
    p_type text,
    p_title text,
    p_body text,
    p_data jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
begin
    if p_user_id is null then
        return;
    end if;

    insert into public.notifications(user_id, type, title, body, data)
    values (
        p_user_id,
        left(coalesce(p_type, 'general'), 40),
        left(coalesce(p_title, 'Fast Store update'), 120),
        left(coalesce(p_body, ''), 1000),
        coalesce(p_data, '{}'::jsonb)
    );
end;
$$;

revoke all on function public.fast_store_notify(uuid,text,text,text,jsonb)
from public, anon, authenticated;

-- Notify the seller when an administrator changes listing status.
create or replace function public.fast_store_listing_status_notification()
returns trigger
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
    v_title text;
    v_body text;
begin
    if new.status is not distinct from old.status then
        return new;
    end if;

    if new.status = 'active' then
        v_title := 'Product approved';
        v_body := '"' || new.title || '" is now visible in the marketplace.';
    elsif new.status = 'rejected' then
        v_title := 'Product needs changes';
        v_body := '"' || new.title || '" was not approved. Open My Products to view the review feedback.';
    elsif new.status = 'sold' then
        v_title := 'Product marked as sold';
        v_body := '"' || new.title || '" has been marked as sold.';
    else
        return new;
    end if;

    perform public.fast_store_notify(
        new.seller_id,
        'listing',
        v_title,
        v_body,
        jsonb_build_object('listing_id', new.id, 'status', new.status)
    );

    return new;
end;
$$;

drop trigger if exists fast_store_listing_status_notification
on public.listings;

create trigger fast_store_listing_status_notification
after update of status on public.listings
for each row
execute function public.fast_store_listing_status_notification();

-- Notify both conversation participants when a new message arrives.
create or replace function public.fast_store_message_notification()
returns trigger
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
    v_buyer uuid;
    v_seller uuid;
    v_recipient uuid;
begin
    select buyer_id, seller_id
    into v_buyer, v_seller
    from public.conversations
    where id = new.conversation_id;

    if new.sender_id = v_buyer then
        v_recipient := v_seller;
    elsif new.sender_id = v_seller then
        v_recipient := v_buyer;
    else
        return new;
    end if;

    perform public.fast_store_notify(
        v_recipient,
        'message',
        'New message',
        'You have received a new message in Fast Store.',
        jsonb_build_object('conversation_id', new.conversation_id)
    );

    return new;
end;
$$;

drop trigger if exists fast_store_message_notification on public.messages;

create trigger fast_store_message_notification
after insert on public.messages
for each row
execute function public.fast_store_message_notification();

-- Notify sellers when their subscription is activated or expires.
create or replace function public.fast_store_subscription_notification()
returns trigger
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
begin
    if new.status = 'active'
       and (tg_op = 'INSERT' or old.status is distinct from new.status) then
        perform public.fast_store_notify(
            new.seller_id,
            'subscription',
            'Seller subscription active',
            'Your Fast Store seller subscription is active.',
            jsonb_build_object('expires_at', new.expires_at)
        );
    elsif new.status = 'expired'
       and (tg_op = 'INSERT' or old.status is distinct from new.status) then
        perform public.fast_store_notify(
            new.seller_id,
            'subscription',
            'Seller subscription expired',
            'Your seller subscription has expired. Renew it to submit new products.',
            '{}'::jsonb
        );
    end if;

    return new;
end;
$$;

drop trigger if exists fast_store_subscription_notification
on public.seller_subscriptions;

create trigger fast_store_subscription_notification
after insert or update of status on public.seller_subscriptions
for each row
execute function public.fast_store_subscription_notification();

-- Add notifications to Supabase Realtime if not already present.
do $$
begin
    if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
       and not exists (
           select 1 from pg_publication_tables
           where pubname = 'supabase_realtime'
             and schemaname = 'public'
             and tablename = 'notifications'
       ) then
        execute 'alter publication supabase_realtime add table public.notifications';
    end if;
end;
$$;
