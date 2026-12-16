-- FAST STORE SUBSCRIPTION PAYMENT PHONE VALIDATION
-- Verify callback phone against the phone used for the STK Push.
-- Do not edit the previously applied migration.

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
    v_callback_phone text;
    v_stored_phone text;
begin
    if coalesce(auth.role(), '') <> 'service_role' then
        raise exception 'Not authorized';
    end if;

    if p_amount <> 1000
       or nullif(trim(p_receipt), '') is null
       or nullif(trim(p_phone), '') is null then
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

    -- Compare digits only to allow harmless formatting differences.
    v_callback_phone := regexp_replace(p_phone, '[^0-9]', '', 'g');
    v_stored_phone := regexp_replace(v_payment.phone_number, '[^0-9]', '', 'g');

    if v_callback_phone <> v_stored_phone then
        raise exception 'M-Pesa phone number does not match the payment request';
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
