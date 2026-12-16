-- Fast Store: automatically expire unpaid orders and release reservations.
-- Runs every minute, independently of whether the app is open.

create extension if not exists pg_cron with schema pg_catalog;

do $$
begin
  if to_regprocedure('public.expire_fast_store_payment_orders()') is null then
    raise exception
      'Required function public.expire_fast_store_payment_orders() does not exist.';
  end if;

  if to_regnamespace('cron') is null then
    raise exception
      'The pg_cron extension is not available. Enable Supabase Cron first.';
  end if;

  perform cron.schedule(
    'fast-store-expire-payment-orders',
    '* * * * *',
    'select public.expire_fast_store_payment_orders();'
  );
end;
$$;
