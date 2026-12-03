-- Match the existing first-paid-order BAC entitlement. Pickup holds its physical
-- unit until payment determines which invoice actually receives the welcome gift.
create function public.commerce_waterloo_welcome_gift(p_customer uuid)
returns boolean language sql stable security definer set search_path=pg_catalog,pg_temp as $$
  select p_customer is not null
     and not exists (
       select from commerce_internal.first_order_bac_claims where customer_id=p_customer
     )
     and not exists (
       select from public.commerce_invoices where customer_id=p_customer and kind='goods'
         and (paid_at is not null or status in ('paid','processing','shipped','delivered','refunded'))
     )
$$;
revoke all on function public.commerce_waterloo_welcome_gift(uuid) from public,anon,authenticated,service_role;
grant execute on function public.commerce_waterloo_welcome_gift(uuid) to service_role;
