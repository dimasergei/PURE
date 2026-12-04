-- Only newly quoted purchases opt in. Existing quotes and saved invoice snapshots
-- remain valid for the app versions that issued them during a rolling release.
do $migration$
declare
  body text := pg_get_functiondef('commerce_internal.validate_membership_checkout(jsonb)'::regprocedure);
  patch record;
begin
  for patch in select * from (values
    (1, $old$rollout boolean:=pricing ? 'merchandise_offer';$old$,
        $new$rollout boolean:=pricing ? 'merchandise_offer';
  regular_price boolean:=coalesce(pricing->>'retail_price_policy'='regular-price-v1',false);$new$),
    (1, $old$  if request->>'research_builder_mode'='member_stack' then$old$,
        $new$  if regular_price and (
    not rollout or request ? 'research_builder_mode' or pricing ?| array['bogo_campaign','affiliate_code','second_unit_discount_cents']
    or request->'checkout' ? 'affiliate_code' or coalesce(request #>> '{checkout,coupon}','')<>''
    or p_data->'discount_cents' is distinct from '0'::jsonb or pricing->'discount_cents' is distinct from '0'::jsonb
    or (quantity_mode and not coalesce(compound_bulk and bulk_mode,false))
  ) then raise exception 'Review the regular-price checkout' using errcode='22023';end if;
  if request->>'research_builder_mode'='member_stack' then$new$),
    (1, $old$  earning_rate:=case coalesce(addon_plan,member.plan)$old$,
        $new$  if regular_price then member_rate:=0;crypto_eligible:=false;end if;
  earning_rate:=case coalesce(addon_plan,member.plan)$new$),
    (3, $old$tier_rate:=case when compound_bulk$old$, $new$tier_rate:=case when regular_price then 0 when compound_bulk$new$),
    (1, $old$if not eligible_tier or pricing->'quantity_discount_cents'$old$,
        $new$if (not eligible_tier and not regular_price) or pricing->'quantity_discount_cents'$new$),
    (2, $old$if rollout and not coalesce((request->>'bulk_order')$old$,
        $new$if rollout and not regular_price and not coalesce((request->>'bulk_order')$new$)
  ) as edits(expected, before_text, after_text)
  loop
    if (length(body)-length(replace(body,patch.before_text,'')))/length(patch.before_text) <> patch.expected then
      raise exception 'Unexpected checkout validator definition at %', patch.before_text;
    end if;
    body := replace(body,patch.before_text,patch.after_text);
  end loop;
  execute body;
end
$migration$;

-- Bulk orders still require the same minimum per compound and shipping service.
-- This insert trigger verifies that an opted-in order was priced without savings.
do $migration$
declare
  body text := pg_get_functiondef('commerce_internal.validate_bulk_offer()'::regprocedure);
  old_check text := $old$new.pricing->>'discount_source' is distinct from 'quantity'$old$;
begin
  if strpos(body,old_check)=0 then raise exception 'Unexpected bulk offer trigger definition';end if;
  execute replace(body,old_check,$new$new.pricing->>'discount_source' is distinct from
      (case when new.pricing->>'retail_price_policy'='regular-price-v1' then 'none' else 'quantity' end)
    or (new.pricing->>'retail_price_policy'='regular-price-v1' and new.discount_cents is distinct from 0)$new$);
end
$migration$;
