-- Exact CAD prices for the finished cosmetic range. Retail research, bulk,
-- historical orders, payment routing and existing price checks stay intact.
begin;
set local lock_timeout='5s';
set local statement_timeout='30s';

-- A NULL result is reserved for unrelated IDs. Matching SKU identities must
-- have their published size, name, quantity and canonical USD basis.
create or replace function commerce_internal.cosmetic_unit_cents(p_item jsonb, p_rate integer)
returns integer language plpgsql immutable set search_path=pg_catalog,pg_temp as $body$
declare
  sku record;
  qty integer;
  tier integer;
  cad integer;
  usd integer;
begin
  select * into sku from (values
    ('copper-peptide-scalp-serum', 'GHK Copper Peptide Scalp Serum', '59 mL', 5800, false),
    ('copper-peptide-shampoo', 'GHK Copper Peptide Shampoo', '236 mL', 3200, false),
    ('copper-peptide-face-serum', 'GHK Copper Peptide Face Serum', '50 mL', 5800, false),
    ('peptide-night-moisturizer', 'GHK Copper Peptide Night Moisturizer', '59 mL', 5800, false),
    ('peptide-body-lotion', 'Peptide Recovery Body Lotion', '236 mL', 5800, false),
    ('copper-peptide-body-cream', 'GHK Copper Peptide Body Cream', '236 mL', 4200, false),
    ('peptide-conditioner', 'GHK Copper Peptide Conditioner', '236 mL', 3200, false),
    ('copper-peptide-balm', 'GHK Copper Peptide Body Balm', '236 mL', 3800, false),
    ('face-care-pair', 'Vanguard Face Duo', '2-piece set', 9900, true),
    ('nad-face-serum', 'NAD+ Brightening Face Serum', '50 mL', 5800, false),
    ('hair-care-set', 'Crown Hair Kit', '3-piece kit', 10900, true),
    ('body-care-set', 'Vanguard Body Set', '3-piece set', 11900, true)
  ) as products(id,product_name,product_size,base_cents,is_set)
  where products.id = p_item->>'id';
  if not found then return null; end if;
  if p_item->>'size' is distinct from sku.product_size or p_item->>'name' is distinct from sku.product_name
     or jsonb_typeof(p_item->'qty') is distinct from 'number'
     or coalesce(p_item->>'qty','') !~ '^(100|[1-9][0-9]?)$'
     or p_rate is null or p_rate not in (1000000,1423800)
  then raise exception 'Invalid cosmetic variant or quantity' using errcode='22023'; end if;
  qty := (p_item->>'qty')::integer;
  tier := case when qty>=10 then 3 when qty>=5 then 2 when qty>=3 then 1 else 0 end;
  cad := round(sku.base_cents::numeric*(100-tier*(case when sku.is_set then 5 else 10 end))/100)::integer;
  usd := round(cad::numeric*1000000/1423800)::integer;
  if p_item->'unit_price_usd_cents' is distinct from to_jsonb(usd) then
    raise exception 'Cosmetic price changed' using errcode='22023';
  end if;
  return case when p_rate=1423800 then cad else usd end;
end
$body$;
revoke all on function commerce_internal.cosmetic_unit_cents(jsonb,integer) from public,anon,authenticated;

-- Change the two places where the validator derives unit prices. The
-- pre-existing loops still check line totals, discounts, shipping and taxes.
-- Require both acknowledgements for mixed baskets. A retail-only cosmetic
-- basket never declares that the products are for laboratory research.
do $migration$
declare
  definition text := pg_get_functiondef('commerce_internal.validate_membership_checkout(jsonb)'::regprocedure);
  patch record;
  occurrences integer;
begin
  for patch in select * from (values
    ($old$  if request->>'research_builder_mode'='member_stack' then$old$,
     $new$  if exists (select 1 from jsonb_array_elements(request->'items') x
        where commerce_internal.cosmetic_unit_cents(x,rate) is not null) then
    if not exists (select 1 from jsonb_array_elements(request->'items') x
          where commerce_internal.cosmetic_unit_cents(x,rate) is null)
       and (request ? 'research_use_confirmed' or pricing ?| array['campaign_bac','first_order_bac','bundled_items'])
    then raise exception 'Unexpected research gift or consent on cosmetics' using errcode='22023'; end if;
    if request->'cosmetics_confirmed' is distinct from 'true'::jsonb
       or request->'bulk_order'='true'::jsonb or request ? 'research_builder_mode'
       or (method.kind is distinct from 'interac'
           and coalesce(method.native_provider,'') not in ('polygon_usdc','base_usdc','ethereum_usdc'))
       or (is_cad and (rate<>1423800 or fx->>'series' is distinct from 'PURE_CAD_CATALOG_V1'))
    then raise exception 'Invalid cosmetic checkout' using errcode='22023'; end if;
  elsif request ? 'cosmetics_confirmed' then
    raise exception 'Unexpected cosmetic acknowledgement' using errcode='22023';
  end if;
  if request->>'research_builder_mode'='member_stack' then$new$),
    ($old$    or request->'research_use_confirmed' is distinct from 'true'::jsonb$old$,
     $new$    or (request->'research_use_confirmed' is distinct from 'true'::jsonb and
        (request->'cosmetics_confirmed' is distinct from 'true'::jsonb or exists (
          select 1 from jsonb_array_elements(request->'items') x
          where commerce_internal.cosmetic_unit_cents(x,rate) is null)))$new$),
    ($old$'free_bac_water_3ml',coalesce(coalesce(addon_plan,member.plan)='elite',false)$old$,
     $new$'free_bac_water_3ml',coalesce(coalesce(addon_plan,member.plan)='elite',false) and request->'research_use_confirmed' is not distinct from 'true'::jsonb$new$),
    ($old$unit:=round(unit_usd::numeric*rate/1000000)::integer;$old$,
     $new$unit:=coalesce(commerce_internal.cosmetic_unit_cents(item,rate),round(unit_usd::numeric*rate/1000000)::integer);$new$),
    ($old$unit:=round((item->>'unit_price_usd_cents')::numeric*rate/1000000)::integer;$old$,
     $new$unit:=coalesce(commerce_internal.cosmetic_unit_cents(item,rate),round((item->>'unit_price_usd_cents')::numeric*rate/1000000)::integer);$new$)
  ) as edits(before_text,after_text)
  loop
    occurrences:=(length(definition)-length(replace(definition,patch.before_text,'')))/length(patch.before_text);
    if occurrences<>1 then raise exception 'Unexpected checkout definition at %',patch.before_text; end if;
    definition:=replace(definition,patch.before_text,patch.after_text);
  end loop;
  execute definition;
end
$migration$;
-- A welcome gift is awarded when payment is confirmed. Elite membership
-- fulfillment also has its own separate physical gift rule. Skip both only
-- for validated cosmetic-only requests, preserving mixed and earlier sales.
do $gifts$
declare
  edit record;
  definition text;
begin
  for edit in select * from (values
    ('commerce_internal.apply_first_paid_order_bac()'::regprocedure,
     $old$  if new.request_data #> '{checkout,guest}' = 'true'::jsonb or (new.pricing ? 'merchandise_offer'$old$,
     $new$  if new.request_data->'cosmetics_confirmed'='true'::jsonb
       and new.request_data->'research_use_confirmed' is distinct from 'true'::jsonb then
    return new;
  end if;
  if new.request_data #> '{checkout,guest}' = 'true'::jsonb or (new.pricing ? 'merchandise_offer'$new$),
    ('commerce_internal.fulfillment_seed(uuid)'::regprocedure,
     $old$  if gift then$old$,
     $new$  if gift and (r.request_data->'cosmetics_confirmed' is distinct from 'true'::jsonb
      or r.request_data->'research_use_confirmed'='true'::jsonb) then$new$)
  ) as edits(target,before_text,after_text)
  loop
    definition:=pg_get_functiondef(edit.target);
    if length(definition)-length(replace(definition,edit.before_text,''))<>length(edit.before_text)
    then raise exception 'Unexpected gift definition at %',edit.target; end if;
    execute replace(definition,edit.before_text,edit.after_text);
  end loop;
end
$gifts$;
commit;
