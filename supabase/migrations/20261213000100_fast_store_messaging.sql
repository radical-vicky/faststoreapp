create table if not exists public.conversations (
    id uuid primary key default gen_random_uuid(),
    listing_id uuid not null references public.listings(id) on delete cascade,
    buyer_id uuid not null references auth.users(id) on delete cascade,
    seller_id uuid not null references auth.users(id) on delete cascade,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    last_message_at timestamptz not null default now(),

    constraint conversations_distinct_participants
        check (buyer_id <> seller_id),

    constraint conversations_unique_listing_participants
        unique (listing_id, buyer_id, seller_id)
);

create table if not exists public.messages (
    id uuid primary key default gen_random_uuid(),
    conversation_id uuid not null
        references public.conversations(id) on delete cascade,
    sender_id uuid not null references auth.users(id) on delete cascade,
    body text not null check (
        char_length(trim(body)) between 1 and 5000
    ),
    created_at timestamptz not null default now()
);

create index if not exists conversations_buyer_last_message_idx
    on public.conversations (buyer_id, last_message_at desc);

create index if not exists conversations_seller_last_message_idx
    on public.conversations (seller_id, last_message_at desc);

create index if not exists messages_conversation_created_idx
    on public.messages (conversation_id, created_at);

alter table public.conversations enable row level security;
alter table public.messages enable row level security;

drop policy if exists "Participants can view conversations"
    on public.conversations;

create policy "Participants can view conversations"
on public.conversations
for select
to authenticated
using (
    auth.uid() = buyer_id
    or auth.uid() = seller_id
);

drop policy if exists "Participants can view messages"
    on public.messages;

create policy "Participants can view messages"
on public.messages
for select
to authenticated
using (
    exists (
        select 1
        from public.conversations c
        where c.id = messages.conversation_id
          and (
              c.buyer_id = auth.uid()
              or c.seller_id = auth.uid()
          )
    )
);

drop policy if exists "Participants can send messages"
    on public.messages;

create policy "Participants can send messages"
on public.messages
for insert
to authenticated
with check (
    sender_id = auth.uid()
    and exists (
        select 1
        from public.conversations c
        where c.id = messages.conversation_id
          and (
              c.buyer_id = auth.uid()
              or c.seller_id = auth.uid()
          )
    )
);

-- Securely create or reuse a conversation for a listing.
create or replace function public.start_listing_conversation(
    p_listing_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_user_id uuid;
    v_seller_id uuid;
    v_conversation_id uuid;
begin
    v_user_id := auth.uid();

    if v_user_id is null then
        raise exception 'You must sign in to contact a seller.';
    end if;

    select seller_id
    into v_seller_id
    from public.listings
    where id = p_listing_id
      and status = 'active';

    if v_seller_id is null then
        raise exception 'This listing is no longer available.';
    end if;

    if v_seller_id = v_user_id then
        raise exception 'You cannot contact yourself about your own listing.';
    end if;

    insert into public.conversations (
        listing_id,
        buyer_id,
        seller_id
    )
    values (
        p_listing_id,
        v_user_id,
        v_seller_id
    )
    on conflict (listing_id, buyer_id, seller_id)
    do update set updated_at = now()
    returning id into v_conversation_id;

    return v_conversation_id;
end;
$$;

revoke all on function public.start_listing_conversation(uuid)
    from public;

grant execute on function public.start_listing_conversation(uuid)
    to authenticated;

grant select on public.conversations to authenticated;
grant select, insert on public.messages to authenticated;

-- Update conversation activity whenever a message is sent.
create or replace function public.update_conversation_activity()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
    update public.conversations
    set last_message_at = new.created_at,
        updated_at = now()
    where id = new.conversation_id;

    return new;
end;
$$;

drop trigger if exists messages_update_conversation_activity
    on public.messages;

create trigger messages_update_conversation_activity
after insert on public.messages
for each row
execute function public.update_conversation_activity();

-- Enable Supabase Realtime for these tables when the publication exists.
do $$
begin
    if exists (
        select 1
        from pg_publication
        where pubname = 'supabase_realtime'
    ) then
        if not exists (
            select 1
            from pg_publication_tables
            where pubname = 'supabase_realtime'
              and schemaname = 'public'
              and tablename = 'messages'
        ) then
            execute 'alter publication supabase_realtime add table public.messages';
        end if;

        if not exists (
            select 1
            from pg_publication_tables
            where pubname = 'supabase_realtime'
              and schemaname = 'public'
              and tablename = 'conversations'
        ) then
            execute 'alter publication supabase_realtime add table public.conversations';
        end if;
    end if;
end;
$$;
