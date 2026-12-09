begin;
set local lock_timeout='5s';
set local statement_timeout='30s';

-- New quotes carry a signed-rate shipping snapshot. Unmarked quotes retain the
-- historical USD threshold, so old deployments and saved invoice data still work.
-- The API verifies the rate token. The database independently validates its
-- metadata and recomputes the CAD merchandise basis from validated invoice lines.
create function commerce_internal.cad_shipping_basis(
  p_policy jsonb, p_currency text, p_merchandise integer,
  p_payment_fx jsonb default null, p_check_snapshot boolean default true
) returns integer
language plpgsql stable security invoker
set search_path=pg_catalog,pg_temp
as $function$
declare
  fx jsonb; rate integer; quoted timestamptz; expiry timestamptz; rate_date date;
  merchandise_cad integer;
begin
  if p_policy is null then return p_merchandise; end if;
  if p_currency is null or p_currency not in ('USD','CAD')
    or p_merchandise is null or p_merchandise<0 or p_check_snapshot is null
    or jsonb_typeof(p_policy) is distinct from 'object'
    or p_policy->>'version' is distinct from 'cad-shipping-2026-12-v1'
    or p_policy->>'currency' is distinct from 'CAD'
    or p_policy->'threshold_cents' is distinct from '14900'::jsonb
    or jsonb_typeof(p_policy->'merchandise_cents') is distinct from 'number'
    or coalesce(p_policy->>'merchandise_cents','') !~ '^[0-9]+$'
    or (p_policy-array['version','currency','threshold_cents','merchandise_cents','fx']) is distinct from '{}'::jsonb
  then raise exception 'Invalid CAD shipping policy' using errcode='22023'; end if;
  fx:=p_policy->'fx';
  if jsonb_typeof(fx) is distinct from 'object'
    or jsonb_typeof(fx->'fx_ppm') is distinct from 'number'
    or coalesce(fx->>'fx_ppm','') !~ '^[0-9]+$'
    or fx->>'source' is distinct from 'Bank of Canada'
    or fx->>'series' is distinct from 'FXUSDCAD'
    or coalesce(fx->>'rate_date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    or jsonb_typeof(fx->'quoted_at') is distinct from 'string'
    or jsonb_typeof(fx->'expires_at') is distinct from 'string'
    or (fx-array['fx_ppm','source','series','rate_date','quoted_at','expires_at']) is distinct from '{}'::jsonb
    or (p_currency='CAD' and fx is distinct from p_payment_fx)
  then raise exception 'Invalid CAD shipping exchange-rate quote' using errcode='22023'; end if;
  rate:=(fx->>'fx_ppm')::integer;
  quoted:=(fx->>'quoted_at')::timestamptz;
  expiry:=(fx->>'expires_at')::timestamptz;
  rate_date:=(fx->>'rate_date')::date;
  if rate not between 100000 and 10000000
    or not isfinite(quoted) or not isfinite(expiry)
    or quoted>now()+interval '2 minutes' or expiry<=now()
    or expiry is distinct from quoted+interval '30 minutes'
    or rate_date>(now() at time zone 'America/Toronto')::date
    or rate_date<(now() at time zone 'America/Toronto')::date-7
  then raise exception 'CAD shipping exchange-rate quote changed or expired' using errcode='P0001'; end if;
  merchandise_cad:=case p_currency when 'CAD' then p_merchandise
    else round(p_merchandise::numeric*rate/1000000)::integer end;
  if p_check_snapshot and p_policy->'merchandise_cents' is distinct from to_jsonb(merchandise_cad)
  then raise exception 'CAD shipping merchandise basis changed' using errcode='22023'; end if;
  -- Reuse the existing destination, service, membership and extra-fee rules.
  -- These sentinels select its free/paid branches without changing legacy helpers.
  return case when merchandise_cad>=14900 then 25000 else 0 end;
end
$function$;

revoke all on function commerce_internal.cad_shipping_basis(jsonb,text,integer,jsonb,boolean)
  from public,anon,authenticated,service_role;

do $migration$
declare
  definition text:=pg_get_functiondef('commerce_internal.validate_membership_checkout(jsonb)'::regprocedure);
  patch record;
begin
  for patch in select * from (values
    ($old$expected_delivery:=commerce_internal.membership_delivery_quote(request->'checkout'->'delivery',request->'address'->>'country',subtotal-base_discount-round((subtotal-base_discount)::numeric*500/10000)::integer,coalesce(addon_plan,member.plan));$old$,
     $new$expected_delivery:=commerce_internal.membership_delivery_quote(request->'checkout'->'delivery',request->'address'->>'country',
      commerce_internal.cad_shipping_basis(pricing->'shipping_policy',p_data->>'currency',
        subtotal-base_discount-round((subtotal-base_discount)::numeric*500/10000)::integer,fx,false),
      coalesce(addon_plan,member.plan));$new$),
    ($old$usd_delivery:=commerce_internal.membership_delivery_quote(request->'checkout'->'delivery',request->'address'->>'country',usd_net,coalesce(addon_plan,member.plan));$old$,
     $new$usd_delivery:=commerce_internal.membership_delivery_quote(request->'checkout'->'delivery',request->'address'->>'country',
    commerce_internal.cad_shipping_basis(pricing->'shipping_policy',p_data->>'currency',
      case when pricing ? 'shipping_policy' and is_cad then subtotal-discounts else usd_net end,fx),
    coalesce(addon_plan,member.plan));$new$)
  ) as edits(before_text,after_text)
  loop
    if (length(definition)-length(replace(definition,patch.before_text,'')))/length(patch.before_text)<>1 then
      raise exception 'Unexpected checkout shipping validator definition at %',patch.before_text;
    end if;
    definition:=replace(definition,patch.before_text,patch.after_text);
  end loop;
  execute definition;
end
$migration$;

commit;
