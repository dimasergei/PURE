-- Member Stack is one goods purchase. Keep its verified membership entitlement,
-- four-compound selection and US-delivery rules; settle non-US visitors in the
-- same published Canadian price schedule as the rest of the store.
begin;
set local lock_timeout='5s';
set local statement_timeout='30s';
do $migration$
declare
  definition text:=pg_get_functiondef('commerce_internal.validate_member_stack_checkout(jsonb)'::regprocedure);
  patch record; occurrences integer;
begin
  for patch in select * from (values
    (1,$old$  tier_discount_bps integer;$old$,$new$  tier_discount_bps integer; rate integer:=coalesce((p->>'fx_ppm')::integer,0);
  usd_subtotal bigint:=0;usd_savings bigint:=0;$new$),
    (1,$old$or p_data->>'currency' is distinct from 'USD'$old$,$new$or p_data->>'currency' is null or p_data->>'currency' not in ('USD','CAD')$new$),
    (1,$old$or p->'delivery'->>'rate_version' is distinct from 'shipping-2026-11-v3'$old$,$new$or coalesce(p->'delivery'->>'rate_version','') not in ('shipping-2026-11-v3','shipping-2026-11-v4')$new$),
    (1,$old$or p->>'promotion_version' is distinct from 'blackfriday15-2026-11-v1'$old$,$new$or coalesce(p->>'promotion_version','') not in ('blackfriday15-2026-11-v1','blackfriday10-2026-11-v1')$new$),
    (1,$old$or p->'bundled_items' is distinct from '[{"id":"gift-bac-3","name":"BAC Water","size":"3 mL","qty":1,"unit_price_cents":0,"line_total_cents":0}]'::jsonb$old$,$new$or (p->'bundled_items' is distinct from '[{"id":"gift-bac-3","name":"BAC Water","size":"3 mL","qty":1,"unit_price_cents":0,"line_total_cents":0}]'::jsonb and p->'bundled_items' is distinct from '[{"id":"gift-bac-3","name":"Reconstitution Solution","size":"3 mL","qty":1,"unit_price_cents":0,"line_total_cents":0}]'::jsonb)$new$),
    (1,$old$    gross:=unit; discount:=floor(gross::numeric*tier_discount_bps/10000)::integer;$old$,$new$    usd_subtotal:=usd_subtotal+unit;
    usd_savings:=usd_savings+floor(unit::numeric*tier_discount_bps/10000)::integer;
    unit:=round(unit::numeric*rate/1000000)::integer;
    gross:=unit; discount:=floor(gross::numeric*tier_discount_bps/10000)::integer;$new$),
    (1,$old$or p->'currency' is distinct from '"USD"'::jsonb
    or p->'fx_ppm' is distinct from '1000000'::jsonb$old$,$new$or p->>'currency' is distinct from p_data->>'currency'
    or (p_data->>'currency'='USD' and rate<>1000000)
    or (p_data->>'currency'='CAD' and (
      rate<>1423800 or r#>>'{checkout,currency}' is distinct from 'CAD'
      or r#>>'{checkout,currency_country}'='US'
      or p_data->'manual_transfer' is distinct from 'false'::jsonb
      or p_data->>'payment_currency' is distinct from 'CAD'
      or p->'fx'->>'source' is distinct from 'PURE published catalog'
      or p->'fx'->>'series' is distinct from 'PURE_CAD_CATALOG_V1'
      or p->'fx'->>'rate_date' is distinct from '2026-12-09'
      or p->'fx'->'fx_ppm' is distinct from '1423800'::jsonb
      or p->'usd_basis' is distinct from jsonb_build_object('currency','USD','subtotal_cents',usd_subtotal,
        'coupon_discount_cents',0,'membership_discount_cents',0,'merchandise_cents',usd_subtotal-usd_savings)
    ))$new$)
  ) as edits(expected,before_text,after_text) loop
    occurrences:=(length(definition)-length(replace(definition,patch.before_text,'')))/length(patch.before_text);
    if occurrences<>patch.expected then raise exception 'Unexpected Member Stack currency contract at %',patch.before_text;end if;
    definition:=replace(definition,patch.before_text,patch.after_text);
  end loop;
  execute definition;
end
$migration$;
commit;
