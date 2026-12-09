begin;
set local lock_timeout='5s';
set local statement_timeout='30s';

-- The code used to activate a holiday tier does not reassign a customer's
-- commission partner. The existing neutral referral snapshot remains separate.
create function commerce_internal.holiday_sale_rate(
  p_data jsonb, p_subtotal integer, p_now timestamptz default now()
) returns integer
language plpgsql stable security invoker
set search_path=pg_catalog,pg_temp
as $function$
declare
  pricing jsonb:=p_data->'pricing'; request jsonb:=p_data->'request';
  offer jsonb:=pricing->'holiday_sale'; activation jsonb;
  currency text:=p_data->>'currency'; customer uuid:=(p_data->>'customer_id')::uuid;
  entered jsonb:=request #> '{checkout,holiday_activation}';
  subtotal_cad integer; minimum integer; discount integer;
begin
  if offer is null then
    if request #>> '{checkout,coupon}'='HOLIDAY' or entered is not null then
      raise exception 'Holiday Sale quote required' using errcode='22023';
    end if;
    return null;
  end if;
  if p_data->>'kind' is distinct from 'goods'
    or request->'bulk_order'='true'::jsonb or request ? 'research_builder_mode'
    or request->'subscription'='true'::jsonb or request->'research_builder'='true'::jsonb
    or request #>> '{checkout,coupon}' is distinct from 'HOLIDAY'
    or request->'checkout' ? 'affiliate_code'
    or pricing ?| array['affiliate_code','bogo_campaign','quantity_discount_version','retail_price_policy']
    or pricing->>'coupon_code' is distinct from 'HOLIDAY'
    or jsonb_typeof(offer) is distinct from 'object'
    or offer->>'version' is distinct from 'holiday-cad-2026-12-v1'
    or offer->>'currency' is distinct from 'CAD'
    or offer->>'starts_at' is distinct from '2026-12-08T05:00:00.000Z'
    or offer->>'ends_at' is distinct from '2026-12-19T05:00:00.000Z'
    or (offer-array['version','currency','subtotal_cents','minimum_cents','discount_bps','starts_at','ends_at','activation','fx']) is distinct from '{}'::jsonb
    or jsonb_typeof(offer->'subtotal_cents') is distinct from 'number'
    or coalesce(offer->>'subtotal_cents','') !~ '^[0-9]+$'
    or offer->'fx' is distinct from pricing #> '{shipping_policy,fx}'
  then raise exception 'Invalid CAD Holiday Sale quote' using errcode='22023'; end if;
  if p_now is null or not isfinite(p_now) or p_now<'2026-12-08T05:00:00Z'::timestamptz or p_now>='2026-12-19T05:00:00Z'::timestamptz then
    raise exception 'Holiday Sale is not active' using errcode='P0001';
  end if;
  -- Reuse the private signed-rate metadata checks and independently verify the
  -- PRE-discount CAD subtotal; shipping still uses the AFTER-discount basis.
  perform commerce_internal.cad_shipping_basis(jsonb_build_object(
    'version','cad-shipping-2026-12-v1','currency','CAD','threshold_cents',14900,
    'merchandise_cents',offer->'subtotal_cents','fx',offer->'fx'),
    currency,p_subtotal,pricing->'fx');
  subtotal_cad:=(offer->>'subtotal_cents')::integer;
  minimum:=case when subtotal_cad>=35000 then 35000 when subtotal_cad>=20000 then 20000 when subtotal_cad>=10000 then 10000 else 0 end;
  discount:=case minimum when 35000 then 4000 when 20000 then 3000 when 10000 then 1500 else 0 end;
  if discount=0 or offer->'minimum_cents' is distinct from to_jsonb(minimum)
    or offer->'discount_bps' is distinct from to_jsonb(discount)
  then raise exception 'Holiday Sale minimum or tier changed' using errcode='22023'; end if;
  activation:=offer->'activation';
  if entered is null then
    if activation is distinct from jsonb_build_object('type','promo','code','HOLIDAY') then
      raise exception 'Holiday Sale activation changed' using errcode='22023';
    end if;
  else
    if request #> '{checkout,guest}'='true'::jsonb
      or jsonb_typeof(entered) is distinct from 'object'
      or jsonb_typeof(entered->'code') is distinct from 'string'
      or jsonb_typeof(entered->'partner_id') is distinct from 'string'
      or (entered-array['code','partner_id']) is distinct from '{}'::jsonb
      or activation is distinct from entered||jsonb_build_object('type','partner')
      or not exists(select 1 from public.commerce_partner_codes c join public.commerce_partners p on p.customer_id=c.partner_id
        where c.code=entered->>'code' and p.customer_id=(entered->>'partner_id')::uuid
          and p.status='active' and p.customer_id<>customer)
    then raise exception 'Holiday Sale partner code changed' using errcode='22023'; end if;
  end if;
  return discount;
end
$function$;
revoke all on function commerce_internal.holiday_sale_rate(jsonb,integer,timestamptz)
  from public,anon,authenticated,service_role;

do $migration$
declare
  definition text:=pg_get_functiondef('commerce_internal.validate_membership_checkout(jsonb)'::regprocedure);
  patch record;
begin
  for patch in select * from (values
    ($old$if code not in ('','BLACKFRIDAY15','BLACKFRIDAY10','CARDTEST')$old$,
     $new$if code not in ('','BLACKFRIDAY15','BLACKFRIDAY10','CARDTEST','HOLIDAY')$new$),
    ($old$  if (request->'bulk_order'='true'::jsonb and bulk_units>=10 and not bulk_mode)$old$,
     $new$  coupon_rate:=coalesce(commerce_internal.holiday_sale_rate(p_data,subtotal),coupon_rate);
  if (request->'bulk_order'='true'::jsonb and bulk_units>=10 and not bulk_mode)$new$),
    ($old$  version:=case when is_cad then 'checkout-interac-cad-2026-11-v2' else 'checkout-2026-11-v8' end;$old$,
     $new$  if (pricing ? 'holiday_sale' or request->'checkout' ? 'holiday_activation') and
    (not is_goods or request ? 'research_builder_mode' or request->'bulk_order'='true'::jsonb) then
    raise exception 'Holiday Sale requires regular merchandise' using errcode='22023';
  end if;
  version:=case when is_cad then 'checkout-interac-cad-2026-11-v2' else 'checkout-2026-11-v8' end;$new$)
  ) as edits(before_text,after_text)
  loop
    if (length(definition)-length(replace(definition,patch.before_text,'')))/length(patch.before_text)<>1 then
      raise exception 'Unexpected checkout Holiday Sale validator definition at %',patch.before_text;
    end if;
    definition:=replace(definition,patch.before_text,patch.after_text);
  end loop;
  execute definition;
end
$migration$;

-- Reserve the public promotion code without taking an existing partner alias.
do $reserved$
begin
  if exists(select 1 from public.commerce_partner_codes where code='HOLIDAY') then
    raise exception 'HOLIDAY is already assigned to a partner; review the promotion code';
  end if;
end
$reserved$;
create function commerce_internal.reserve_holiday_promo_code() returns trigger
language plpgsql security invoker set search_path=pg_catalog,pg_temp
as $function$
begin
  if new.code='HOLIDAY' then raise exception 'This promotion code is reserved' using errcode='22023';end if;
  return new;
end
$function$;
revoke all on function commerce_internal.reserve_holiday_promo_code() from public,anon,authenticated,service_role;
create trigger reserve_holiday_promo_code before insert or update of code on public.commerce_partner_codes
for each row execute function commerce_internal.reserve_holiday_promo_code();

commit;
