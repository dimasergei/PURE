-- Older clients may still present a quoted discount. Enforce retirement only
-- when a new invoice is created, so existing invoices can finish their lifecycle.
create function commerce_internal.reject_retired_checkout_coupon()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  if 'BLACKFRIDAY10' in (
    upper(btrim(new.request_data #>> '{checkout,coupon}')),
    upper(btrim(new.request_data #>> '{checkout,affiliate_code}')),
    upper(btrim(new.pricing ->> 'coupon_code')),
    upper(btrim(new.pricing ->> 'affiliate_code'))
  ) then
    raise exception 'That coupon code is not available.' using errcode = '22023';
  end if;
  return new;
end;
$$;

revoke all on function commerce_internal.reject_retired_checkout_coupon()
  from public, anon, authenticated, service_role;

create trigger reject_retired_checkout_coupon
after insert on public.commerce_invoices
for each row execute function commerce_internal.reject_retired_checkout_coupon();
