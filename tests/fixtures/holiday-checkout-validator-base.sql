-- Isolated test fixture: production checkout validator read on 2026-12-08.
-- Source deployment: c7c8bf8af96747108f6e1f0f20a2896b3ba7e8a6.
-- No orders, credentials or personal data. Apply the new migrations to this baseline.
CREATE OR REPLACE FUNCTION commerce_internal.validate_membership_checkout(p_data jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
declare
  request jsonb:=p_data->'request'; pricing jsonb:=p_data->'pricing'; fx jsonb:=pricing->'fx';
  item jsonb; line jsonb; key text; n integer; quantity integer; unit_usd integer; unit integer; gross integer;
  is_cad boolean:=p_data->>'currency'='CAD'; is_goods boolean:=p_data->>'kind'='goods';
  version text; method public.commerce_payment_methods%rowtype; member public.commerce_memberships%rowtype;
  member_rate integer:=0; earning_rate integer:=0; coupon_rate integer:=0; base_rate integer:=0; crypto_rate integer:=0;
  member_applied boolean:=false; usd_member_applied boolean:=false; crypto_eligible boolean:=false; suppressed boolean:=false;
  code text; base_source text; source text; reason text; variant text; seen text[]:=array[]::text[]; product_ids text[]:=array[]::text[];
  rate integer:=1000000; quoted timestamptz; expiry timestamptz; rate_date date;
  amounts jsonb:='[]'::jsonb; usd_amounts jsonb:='[]'::jsonb; net_amounts jsonb:='[]'::jsonb; base_parts jsonb; crypto_parts jsonb;
  subtotal integer:=0; usd_subtotal integer:=0; base_discount integer:=0; usd_base_discount integer:=0;
  discounts integer:=0; member_discount integer:=0; coupon_discount integer:=0; crypto_discount integer:=0;
  line_base integer; line_member integer; line_coupon integer; line_crypto integer; usd_net integer; earning_basis integer; expected_earned integer;
  points integer:=(p_data->>'points_redeemed')::integer; credit integer:=(p_data->>'credit_redeemed_cents')::integer;
  expected_delivery jsonb; usd_delivery jsonb; delivery_extras jsonb; shipping integer:=0; extras integer:=0;
  fee integer; period text:=request->>'billing_period';
  addon jsonb:=request->'membership_addon';
  addon_plan text:=request->'membership_addon'->>'plan';
  addon_period text:=request->'membership_addon'->>'period';
  addon_usd integer:=0;addon_fee integer:=0;
  quantity_mode boolean:=coalesce(pricing->>'quantity_discount_version','') in ('pure-quantity-2026-11-v1','pure-bulk-2026-11-v1','pure-bulk-2026-11-v2');
  bulk_mode boolean:=request->'bulk_order'='true'::jsonb and pricing->>'quantity_discount_version' in ('pure-bulk-2026-11-v1','pure-bulk-2026-11-v2');
  bulk_units integer:=0;
  compound_units integer;
  compound_counts jsonb:='{}';
  compound_bulk boolean:=coalesce(pricing->>'quantity_discount_version'='pure-bulk-2026-11-v2',false);
  tier_rate integer:=0; winner_rate integer:=0; quantity_discount integer:=0; line_quantity_discount integer:=0; eligible_tier boolean:=false;
  usd_member_discount integer:=0; usd_coupon_discount integer:=0;
  second_parts jsonb; usd_second_parts jsonb;
  second_savings integer:=0; usd_second_savings integer:=0;
  second_applied boolean:=false; usd_second_applied boolean:=false;
  line_second integer:=0; offer text;
  rollout boolean:=pricing ? 'merchandise_offer';
  regular_price boolean:=coalesce(pricing->>'retail_price_policy'='regular-price-v1',false);
begin
  version:=case when is_cad then 'checkout-interac-cad-2026-11-v2' else 'checkout-2026-11-v8' end;
  if p_data->>'currency' is null or p_data->>'currency' not in ('USD','CAD')
    or p_data->>'kind' is null or p_data->>'kind' not in ('goods','membership')
    or p_data->>'checkout_version' is distinct from version
    or jsonb_typeof(request) is distinct from 'object' or jsonb_typeof(pricing) is distinct from 'object'
    or request->'checkout'->>'version' is distinct from 'checkout-2026-11-v8'
    or pricing->>'checkout_version' is distinct from version
    or pricing->>'conversion_version' is distinct from 'conversion-2026-11-v3'
    or pricing->>'terms_version' is distinct from 'launch-2026-11-v1'
    or pricing->>'currency' is distinct from p_data->>'currency'
    or coalesce(request->>'subscription','false')<>'false' or coalesce(request->>'research_builder','false')<>'false'
    or (request ? 'research_builder_mode' and request->>'research_builder_mode' not in ('one_time','member_stack'))
    or pricing ?| array['referral_discount','payment_discount','bank_discount_cents','payment_discount_cents','membership_gift','bulk_tier','delivery_tax']
    or jsonb_typeof(request->'items') is distinct from 'array' or jsonb_typeof(pricing->'lines') is distinct from 'array'
    or request->'checkout'->'method_id' is distinct from p_data->'method_id'
    or points is null or credit is null or points<0 or credit<0
    or pricing->'redeemed_points' is distinct from p_data->'points_redeemed'
    or pricing->'credit_cents' is distinct from p_data->'credit_redeemed_cents'
    or request->'checkout'->'points' is distinct from p_data->'points_redeemed'
    or request->'checkout'->'credit_cents' is distinct from p_data->'credit_redeemed_cents'
    or p_data->'tax_cents' is distinct from '0'::jsonb
  then raise exception 'Current PURE checkout details required' using errcode='22023';end if;
  if jsonb_array_length(request->'items') not between 1 and 60
    or jsonb_array_length(request->'items')<>jsonb_array_length(pricing->'lines')
    or (request ? 'bulk_order' and jsonb_typeof(request->'bulk_order') is distinct from 'boolean')
  then raise exception 'Invalid checkout items' using errcode='22023';end if;
  select * into method from public.commerce_payment_methods where id=(p_data->>'method_id')::uuid;
  if is_cad then
    if method.kind is distinct from 'interac' or method.provider_key is distinct from 'interac' or method.currency is distinct from 'CAD' or method.native_provider is not null
      or p_data->>'payment_currency' is distinct from 'CAD' or p_data->'manual_transfer' is distinct from 'true'::jsonb or p_data ? 'request_only'
      or request->'address'->>'country' is distinct from 'CA' or request->'checkout'->>'payment_kind' is distinct from 'interac'
      or request->'checkout' ?| array['request_only','usd_estimate']
      or coalesce(request->'checkout'->>'input_digest','') !~ '^[a-f0-9]{64}$'
      or request->'checkout'->'payment_method_version' is distinct from p_data->'method_version'
      or request->'preferred_payment'->'method_id' is distinct from p_data->'method_id'
      or request->'preferred_payment'->>'provider_key' is distinct from 'interac'
      or request->'preferred_payment'->>'currency' is distinct from 'CAD'
      or points<>0 or credit<>0
    then raise exception 'Invalid CAD Interac checkout or USD balance redemption' using errcode='22023';end if;
    if jsonb_typeof(fx) is distinct from 'object' or jsonb_typeof(fx->'fx_ppm') is distinct from 'number'
      or coalesce(fx->>'fx_ppm','') !~ '^[0-9]+$' or fx->'fx_ppm' is distinct from pricing->'fx_ppm'
      or fx->>'source' is distinct from 'Bank of Canada' or fx->>'series' is distinct from 'FXUSDCAD'
      or coalesce(fx->>'rate_date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      or jsonb_typeof(fx->'quoted_at') is distinct from 'string' or jsonb_typeof(fx->'expires_at') is distinct from 'string'
      or (fx-array['fx_ppm','source','series','rate_date','quoted_at','expires_at']) is distinct from '{}'::jsonb
    then raise exception 'Invalid CAD exchange-rate quote' using errcode='22023';end if;
    rate:=(fx->>'fx_ppm')::integer;quoted:=(fx->>'quoted_at')::timestamptz;expiry:=(fx->>'expires_at')::timestamptz;rate_date:=(fx->>'rate_date')::date;
    if rate not between 100000 and 10000000 or quoted>now()+interval '2 minutes' or expiry<=now() or expiry<=quoted or expiry>quoted+interval '30 minutes'
      or rate_date>(now() at time zone 'America/Toronto')::date or rate_date<(now() at time zone 'America/Toronto')::date-7
    then raise exception 'CAD exchange-rate quote changed or expired' using errcode='P0001';end if;
  else
    if pricing->'fx_ppm' is distinct from '1000000'::jsonb or method.currency is distinct from 'USD'
      or method.native_provider is null or method.native_provider not in ('rampex','polygon_usdc','pure_gateway','base_usdc','ethereum_usdc')
      or (method.native_provider='rampex' and not exists(select 1 from public.commerce_gateway_accounts where method_id=method.id and provider='rampex' and rampex_provider='hosted'))
    then raise exception 'Choose the current Card or Crypto checkout route' using errcode='22023';end if;
    crypto_eligible:=method.native_provider in ('polygon_usdc','base_usdc','ethereum_usdc') and is_goods;
  end if;
  member:=commerce_internal.active_paid_membership((p_data->>'customer_id')::uuid,now());
  if member.invoice_id is distinct from (p_data->>'membership_invoice_id')::uuid
  then raise exception 'Membership changed; refresh checkout' using errcode='PT409';end if;

  if addon is not null then
    if not is_goods or member.invoice_id is not null or p_data->>'plan' is not null
      or jsonb_typeof(addon) is distinct from 'object' or (addon-array['plan','period']) is distinct from '{}'::jsonb
      or addon_plan not in ('vip','elite') or addon_period not in ('monthly','annual')
      or request->'bulk_order'='true'::jsonb or request ? 'research_builder_mode'
      or request->'automatic_renewal'='true'::jsonb
      or points>0 or credit>0
    then raise exception 'Invalid PURE membership item' using errcode='22023';end if;
    addon_usd:=case addon_period when 'monthly' then case addon_plan when 'vip' then 1999 when 'elite' then 9999 end
      when 'annual' then case addon_plan when 'vip' then 19190 when 'elite' then 95990 end end;
    addon_fee:=round(addon_usd::numeric*rate/1000000)::integer;
    if pricing->'membership_addon' is distinct from jsonb_build_object('plan',addon_plan,'period',addon_period,
        'fee_usd_cents',addon_usd,'fee_cents',addon_fee,'name',case addon_plan when 'vip' then 'PURE WHITE' else 'PURE BLACK' end,
        'currency',p_data->>'currency')
      or p_data->'subtotal_cents' is null or addon_fee<1
    then raise exception 'PURE membership price changed' using errcode='22023';end if;
  elsif pricing ? 'membership_addon' then
    raise exception 'Unselected membership item' using errcode='22023';
  end if;

  if not is_goods then
    period:=request->>'billing_period';
    fee:=case period when 'monthly' then case p_data->>'plan' when 'vip' then 1999 when 'elite' then 9999 end
      when 'annual' then case p_data->>'plan' when 'vip' then 19190 when 'elite' then 95990 end end;
    item:=request->'items'->0;line:=pricing->'lines'->0;unit:=round(fee::numeric*rate/1000000)::integer;
    if member.invoice_id is not null or fee is null or p_data->>'plan' not in ('vip','elite')
      or jsonb_array_length(request->'items')<>1 or item->>'id' is distinct from 'membership-'||(p_data->>'plan')
      or item->>'size' is distinct from period or item->'qty' is distinct from '1'::jsonb
      or item->'unit_price_usd_cents' is distinct from to_jsonb(fee)
      or coalesce(item->>'name','')='' or item ?| array['membership_gift','bogo_free_units','free_qty','paid_qty']
      or pricing->>'billing_period' is distinct from period or coalesce(request->'checkout'->>'coupon','')<>''
      or pricing->>'billing_mode' is distinct from 'prepaid' or pricing->'automatic_renewal' is distinct from 'false'::jsonb
      or coalesce(request->>'automatic_renewal','false')<>'false'
      or points<>0 or credit<>0 or p_data->'earned_points' is distinct from '0'::jsonb
      or p_data->'discount_cents' is distinct from '0'::jsonb or pricing->'discount_cents' is distinct from '0'::jsonb
      or p_data->'shipping_cents' is distinct from '0'::jsonb
      or p_data->'subtotal_cents' is distinct from to_jsonb(unit) or pricing->'subtotal_cents' is distinct from to_jsonb(unit)
      or p_data->'total_cents' is distinct from to_jsonb(unit)
      or request ? 'research_builder_mode' or request->'bulk_order'='true'::jsonb
      or (request ? 'plan' and request->>'plan' is distinct from p_data->>'plan')
      or pricing ? 'referral'
    then raise exception 'Invalid or existing prepaid membership purchase' using errcode='22023';end if;
    foreach key in array array['id','name','size','qty','unit_price_usd_cents'] loop
      if line->key is distinct from item->key then raise exception 'Membership item changed' using errcode='22023';end if;
    end loop;
    if line->'unit_price_cents' is distinct from to_jsonb(unit) or line->'gross_cents' is distinct from to_jsonb(unit)
      or line->'line_total_cents' is distinct from to_jsonb(unit) or line->'discount_cents' is distinct from '0'::jsonb
      or coalesce((line->>'discount_bps')::integer,0)<>0
    then raise exception 'Membership fee changed' using errcode='22023';end if;
    foreach key in array array['coupon_discount_cents','membership_discount_cents','crypto_discount_cents','bogo_free_units'] loop
      if coalesce((pricing->>key)::integer,0)<>0 or coalesce((line->>key)::integer,0)<>0 then raise exception 'Membership fees cannot be discounted' using errcode='22023';end if;
    end loop;
    return;
  end if;

  if regular_price and (
    not rollout or request ? 'research_builder_mode' or pricing ?| array['bogo_campaign','affiliate_code','second_unit_discount_cents']
    or request->'checkout' ? 'affiliate_code' or coalesce(request #>> '{checkout,coupon}','')<>''
    or p_data->'discount_cents' is distinct from '0'::jsonb or pricing->'discount_cents' is distinct from '0'::jsonb
    or (quantity_mode and not coalesce(compound_bulk and bulk_mode,false))
  ) then raise exception 'Review the regular-price checkout' using errcode='22023';end if;
  if request->>'research_builder_mode'='member_stack' then
    perform commerce_internal.validate_member_stack_checkout(p_data);return;
  end if;
  if p_data->>'plan' is not null or period is not null or request->>'plan' is not null or pricing->>'billing_period' is not null
    or request->'research_use_confirmed' is distinct from 'true'::jsonb
  then raise exception 'Invalid goods checkout' using errcode='22023';end if;
  member_rate:=case coalesce(addon_plan,member.plan) when 'vip' then 500 when 'elite' then 1000 else 0 end;
  if regular_price then member_rate:=0;crypto_eligible:=false;end if;
  earning_rate:=case coalesce(addon_plan,member.plan) when 'vip' then 5 when 'elite' then 10 else 0 end;
  if pricing->>'membership_plan' is distinct from coalesce(addon_plan,member.plan)
    or pricing->'membership_discount_bps' is distinct from to_jsonb(member_rate)
    or pricing->'membership_benefits' is distinct from jsonb_build_object('free_shipping',member.invoice_id is not null or addon_plan is not null,'priority_fulfillment',coalesce(coalesce(addon_plan,member.plan)='elite',false),'free_bac_water_3ml',coalesce(coalesce(addon_plan,member.plan)='elite',false))
  then raise exception 'Membership benefits changed' using errcode='PT409';end if;
  code:=upper(btrim(coalesce(request->'checkout'->>'coupon','')));coupon_rate:=case when code='BLACKFRIDAY10' then 1000 when code='BLACKFRIDAY15' then 1500 when code='CARDTEST' then 9800 else 0 end;
  if code='CARDTEST' then
    if p_data->>'currency' is distinct from 'USD' or method.native_provider is distinct from 'pure_gateway'
      or request->'bulk_order'='true'::jsonb or request ? 'research_builder_mode'
      or member.invoice_id is not null or addon is not null
      or points<>0 or credit<>0 or quantity_mode
      or request->'checkout' ? 'affiliate_code' or pricing ? 'referral'
      or jsonb_array_length(request->'items')<>1 or request->'items'->0->'qty' is distinct from '1'::jsonb
      or pricing->>'promotion_version' is distinct from 'blackfriday10-2026-11-v1'
    then raise exception 'CARDTEST requires one retail item and Credit/Debit card' using errcode='22023';end if;
    if not exists(select 1 from public.commerce_card_test_entitlements
      where customer_id=(p_data->>'customer_id')::uuid and expires_at>clock_timestamp() and redeemed_invoice_id is null)
    then raise exception 'CARDTEST is unavailable for this account' using errcode='22023';end if;
    earning_rate:=0;
  end if;
  if code not in ('','BLACKFRIDAY15','BLACKFRIDAY10','CARDTEST') or request->'checkout'->>'coupon' is distinct from code
    or pricing->>'coupon_code' is distinct from code or (case when code='BLACKFRIDAY15' then pricing->>'promotion_version' is distinct from 'blackfriday15-2026-11-v1' when code='BLACKFRIDAY10' then pricing->>'promotion_version' is distinct from 'blackfriday10-2026-11-v1' else coalesce(pricing->>'promotion_version','') not in ('blackfriday15-2026-11-v1','blackfriday10-2026-11-v1') end)
    or pricing->'bogo_free_units' is distinct from '0'::jsonb
  then raise exception 'Coupon or promotion changed' using errcode='22023';end if;
  if pricing ? 'referral' and (jsonb_typeof(pricing->'referral') is distinct from 'object'
    or jsonb_typeof(pricing->'referral'->'partner_id') is distinct from 'string'
    or jsonb_typeof(pricing->'referral'->'code') is distinct from 'string'
    or jsonb_typeof(pricing->'referral'->'first_order') is distinct from 'boolean'
    or ((pricing->'referral')-array['partner_id','code','first_order']) is distinct from '{}'::jsonb)
  then raise exception 'Invalid neutral referral attribution' using errcode='22023';end if;
  if request->'checkout' ? 'affiliate_code' then
    if code<>'' or request->'bulk_order'='true'::jsonb
      or pricing->'affiliate_code' is distinct from request->'checkout'->'affiliate_code'
      or pricing->'referral'->'code' is distinct from pricing->'affiliate_code'
      or pricing->'referral'->'first_order' is distinct from 'true'::jsonb
    then raise exception 'Invalid affiliate discount' using errcode='22023'; end if;
    -- A legacy quote can still settle during the rolling deploy.
    if pricing->'coupon_discount_cents' <> '0'::jsonb then
      code:='AFFILIATE';
      coupon_rate:=2000;
    end if;
  elsif pricing ? 'affiliate_code' then
    raise exception 'Affiliate code missing from request' using errcode='22023';
  end if;
  for n in 0..jsonb_array_length(request->'items')-1 loop
    item:=request->'items'->n;
    foreach key in array array['qty','unit_price_usd_cents'] loop
      if jsonb_typeof(item->key) is distinct from 'number' or item->>key !~ '^[0-9]+$' then raise exception 'Invalid catalog amount' using errcode='22023';end if;
    end loop;
    quantity:=(item->>'qty')::integer;unit_usd:=(item->>'unit_price_usd_cents')::integer;variant:=(item->>'id')||'|'||(item->>'size');
    if quantity not between 1 and 100 or unit_usd not between 1 and 1000000 or nullif(item->>'id','') is null or nullif(item->>'name','') is null or nullif(item->>'size','') is null
      or variant=any(seen) or item ?| array['membership_gift','bogo_free_units','free_qty','paid_qty']
    then raise exception 'Invalid purchased product' using errcode='22023';end if;
    if request->>'research_builder_mode'='one_time' and (jsonb_array_length(request->'items')<>4 or quantity<>1 or item->>'id'=any(product_ids)
      or item->>'id' ~ '^(bac-|needle|syringe|supply|gift-)')
    then raise exception 'Research Builder requires four different compounds' using errcode='22023';end if;
    seen:=array_append(seen,variant);product_ids:=array_append(product_ids,item->>'id');unit:=round(unit_usd::numeric*rate/1000000)::integer;
    if unit<1 then raise exception 'Converted product amount is too small' using errcode='22023';end if;
    gross:=unit*quantity;subtotal:=subtotal+gross;usd_subtotal:=usd_subtotal+unit_usd*quantity;bulk_units:=bulk_units+quantity;
    compound_counts:=jsonb_set(compound_counts,array[item->>'id'],to_jsonb(coalesce((compound_counts->>(item->>'id'))::integer,0)+quantity));
    if subtotal>100000000 or usd_subtotal>100000000 then raise exception 'Checkout amount exceeds supported range' using errcode='22023';end if;
    amounts:=amounts||to_jsonb(gross);usd_amounts:=usd_amounts||to_jsonb(unit_usd*quantity);
  end loop;
  if (request->'bulk_order'='true'::jsonb and bulk_units>=10 and not bulk_mode)
    or (bulk_mode and (bulk_units<10 or pricing->'bulk_unit_count' is distinct from to_jsonb(bulk_units)))
    or (not bulk_mode and (pricing ? 'bulk_unit_count' or pricing->>'quantity_discount_version' in ('pure-bulk-2026-11-v1','pure-bulk-2026-11-v2')))
  then raise exception 'Bulk volume quote changed' using errcode='22023';end if;
  if compound_bulk and exists(select 1 from jsonb_each_text(compound_counts) c where c.value::integer<10) then
    raise exception 'Bulk minimum is 10 units per compound' using errcode='22023';
  end if;
  if rollout and pricing ? 'bogo_campaign' and (
    coalesce(pricing->>'merchandise_offer','') not in ('none','coupon')
    or code not in ('','BLACKFRIDAY10')
    or request->'checkout' ? 'affiliate_code'
    or request->'bulk_order'='true'::jsonb
    or request ? 'research_builder_mode'
    or addon is not null
  ) then raise exception 'The BOGO offer cannot be combined with this purchase' using errcode='22023';end if;
  if rollout and (p_data->>'discount_cents')::integer>0
    and pricing ?| array['campaign_bac','first_order_bac'] then
    raise exception 'Automatic gifts cannot be combined with discounted merchandise' using errcode='22023';
  end if;
  if bulk_mode then crypto_eligible:=false;end if;
  if quantity_mode then
    base_parts:='[]'::jsonb;
    for n in 0..jsonb_array_length(amounts)-1 loop
      quantity:=(request->'items'->n->>'qty')::integer;
      compound_units:=(compound_counts->>(request->'items'->n->>'id'))::integer;
      tier_rate:=case when regular_price then 0 when compound_bulk then case when compound_units>=50 then 6000 else 5000 end when bulk_mode then case when bulk_units>=50 then 5000 when bulk_units>=10 then 2000 else 0 end when quantity>=10 then 2000 when quantity>=5 then 1000 when quantity>=2 then 500 else 0 end;
      winner_rate:=greatest(tier_rate,member_rate,coupon_rate);
      line_base:=round((amounts->>n)::numeric*winner_rate/10000)::integer;
      base_parts:=base_parts||to_jsonb(line_base);base_discount:=base_discount+line_base;
      if tier_rate>member_rate and tier_rate>coupon_rate then eligible_tier:=true;quantity_discount:=quantity_discount+line_base;
      elsif member_rate>coupon_rate then member_discount:=member_discount+line_base;
      else coupon_discount:=coupon_discount+line_base;end if;
    end loop;
    if (not eligible_tier and not regular_price) or pricing->'quantity_discount_cents' is distinct from to_jsonb(quantity_discount)
      or pricing->>'quantity_discount_version' is distinct from (case when compound_bulk then 'pure-bulk-2026-11-v2' when bulk_mode then 'pure-bulk-2026-11-v1' else 'pure-quantity-2026-11-v1' end)
    then raise exception 'Invalid quantity savings' using errcode='22023';end if;
  else
    member_applied:=round(subtotal::numeric*member_rate/10000)>round(subtotal::numeric*coupon_rate/10000);
    base_rate:=case when member_applied then member_rate else coupon_rate end;
    base_discount:=round(subtotal::numeric*base_rate/10000)::integer;
    if code='CARDTEST' then
      if subtotal<=100 then raise exception 'CARDTEST requires more than $1.00 in merchandise' using errcode='22023';end if;
      base_discount:=least(base_discount,subtotal-100);
      base_parts:=jsonb_build_array(base_discount);
    else
      base_parts:=commerce_internal.checkout_discount_parts(amounts,base_rate);
    end if;
    if rollout and not regular_price and not coalesce((request->>'bulk_order')::boolean,false) and not (request ? 'research_builder_mode') then
      second_parts:=commerce_internal.checkout_second_unit_parts(request->'items',rate);
      select coalesce(sum(value::integer),0) into second_savings from jsonb_array_elements_text(second_parts);
      if second_savings>base_discount then
        second_applied:=true;
        base_parts:=second_parts;
        base_discount:=second_savings;
      end if;
    end if;
  end if;
  for n in 0..jsonb_array_length(amounts)-1 loop net_amounts:=net_amounts||to_jsonb((amounts->>n)::integer-(base_parts->>n)::integer);end loop;
  if crypto_eligible then
    expected_delivery:=commerce_internal.membership_delivery_quote(request->'checkout'->'delivery',request->'address'->>'country',subtotal-base_discount-round((subtotal-base_discount)::numeric*500/10000)::integer,coalesce(addon_plan,member.plan));
    suppressed:=points+credit>=subtotal-base_discount-round((subtotal-base_discount)::numeric*500/10000)::integer+(expected_delivery->>'total_cents')::integer;
  end if;
  crypto_rate:=case when crypto_eligible and not suppressed then 500 else 0 end;
  crypto_parts:=commerce_internal.checkout_discount_parts(net_amounts,crypto_rate);
  if not quantity_mode and not second_applied then
    member_discount:=case when member_applied then base_discount else 0 end;
    coupon_discount:=case when member_applied then 0 else base_discount end;
  end if;
  if rollout then
    offer:=case when bulk_mode then 'bulk' when second_applied then 'second_unit'
      when member_discount>0 then 'membership' when coupon_discount>0 and code='AFFILIATE' then 'affiliate'
      when coupon_discount>0 then 'coupon' else 'none' end;
    if pricing->>'merchandise_offer' is distinct from offer
      or pricing->'second_unit_discount_cents' is distinct from (case when second_applied then to_jsonb(second_savings) end)
    then raise exception 'Merchandise offer changed' using errcode='22023';end if;
  end if;
  crypto_discount:=round((subtotal-base_discount)::numeric*crypto_rate/10000)::integer;discounts:=base_discount+crypto_discount;
  base_source:=case when second_applied then 'second_unit' when quantity_discount>0 and (member_discount>0 or coupon_discount>0) then 'mixed' when quantity_discount>0 then 'quantity' when member_discount>0 then 'membership' when coupon_discount>0 then 'coupon' else 'none' end;
  source:=case when crypto_rate>0 then case when base_source='none' then 'crypto' else base_source||'_crypto' end else base_source end;
  if pricing->>'payment_discount_version' is distinct from 'pure-payments-2026-11-v2'
    or pricing->'crypto_discount_eligible' is distinct from to_jsonb(crypto_eligible)
    or pricing->'crypto_discount_suppressed_for_balance' is distinct from to_jsonb(suppressed)
    or pricing->>'discount_source' is distinct from source
  then raise exception 'Payment discount policy changed' using errcode='22023';end if;
  for n in 0..jsonb_array_length(request->'items')-1 loop
    item:=request->'items'->n;line:=pricing->'lines'->n;gross:=(amounts->>n)::integer;
    unit:=round((item->>'unit_price_usd_cents')::numeric*rate/1000000)::integer;line_base:=(base_parts->>n)::integer;line_crypto:=(crypto_parts->>n)::integer;
    line_quantity_discount:=0;line_second:=0;
    if quantity_mode then
      quantity:=(item->>'qty')::integer;
      compound_units:=(compound_counts->>(request->'items'->n->>'id'))::integer;
      tier_rate:=case when regular_price then 0 when compound_bulk then case when compound_units>=50 then 6000 else 5000 end when bulk_mode then case when bulk_units>=50 then 5000 when bulk_units>=10 then 2000 else 0 end when quantity>=10 then 2000 when quantity>=5 then 1000 when quantity>=2 then 500 else 0 end;
      winner_rate:=greatest(tier_rate,member_rate,coupon_rate);
      if tier_rate>member_rate and tier_rate>coupon_rate then
        line_quantity_discount:=line_base;line_member:=0;line_coupon:=0;
        reason:=case when bulk_mode then 'bulk_'||(case when (case when compound_bulk then compound_units else bulk_units end)>=50 then '50' else '10' end) else 'quantity_'||(case when quantity>=10 then '10' when quantity>=5 then '5' else '2' end) end;
      elsif member_rate>coupon_rate then
        line_member:=line_base;line_coupon:=0;reason:='membership_'||coalesce(addon_plan,coalesce(addon_plan,member.plan));
      else
        line_member:=0;line_coupon:=case when coupon_rate>0 then line_base else 0 end;
        reason:=case when code<>'' then 'coupon_'||lower(code) else 'none' end;
      end if;
    elsif second_applied then
      line_second:=line_base;line_member:=0;line_coupon:=0;
      winner_rate:=round(line_second::numeric*10000/gross)::integer;
      reason:=case when line_second>0 then 'second_unit' else 'none' end;
      if line->'second_unit_discount_cents' is distinct from to_jsonb(line_second)
        or line->'second_unit_discounted_qty' is distinct from to_jsonb(
          case when exists(select 1 from public.commerce_second_unit_variants v where v.variant_key=(item->>'id')||':'||(item->>'size'))
            then (item->>'qty')::integer/2 else 0 end)
      then raise exception 'Second-unit line savings changed' using errcode='22023';end if;
    else
      winner_rate:=base_rate;
      line_member:=case when member_applied then line_base else 0 end;line_coupon:=case when member_applied then 0 else line_base end;
      reason:=case when member_applied then 'membership_'||coalesce(addon_plan,member.plan) when code<>'' then 'coupon_'||lower(code) else 'none' end;
    end if;
    if crypto_rate>0 then
      reason:=case when line_second>0 or line_member>0 then reason||'_crypto_direct'
        when line_coupon>0 then 'coupon_'||lower(code)||'_crypto_direct'
        when line_quantity_discount>0 then reason||'_crypto_direct' else 'crypto_direct' end;
    end if;
    foreach key in array array['id','name','size','qty','unit_price_usd_cents'] loop
      if line->key is distinct from item->key then raise exception 'Quoted item differs from purchased item' using errcode='22023';end if;
    end loop;
    if line->'unit_price_cents' is distinct from to_jsonb(unit) or line->'gross_cents' is distinct from to_jsonb(gross)
      or line->'discount_cents' is distinct from to_jsonb(line_base+line_crypto)
      or line->'membership_discount_cents' is distinct from to_jsonb(line_member)
      or line->'coupon_discount_cents' is distinct from to_jsonb(line_coupon)
      or line->'crypto_discount_cents' is distinct from to_jsonb(line_crypto)
      or line->'line_total_cents' is distinct from to_jsonb(gross-line_base-line_crypto)
      or line->'discount_bps' is distinct from to_jsonb(winner_rate+(10000-winner_rate)*crypto_rate/10000)
      or (quantity_mode and line->'quantity_discount_cents' is distinct from to_jsonb(line_quantity_discount))
      or (not second_applied and line ?| array['second_unit_discount_cents','second_unit_discounted_qty'])
      or line->>'discount_reason' is distinct from reason or line->'bogo_free_units' is distinct from '0'::jsonb
      or line ?| array['membership_gift','free_qty','paid_qty','bank_discount_cents','payment_discount_cents','bulk_tier']
    then raise exception 'Membership, coupon or Crypto arithmetic changed' using errcode='22023';end if;
  end loop;
  if quantity_mode then
    for n in 0..jsonb_array_length(usd_amounts)-1 loop
      quantity:=(request->'items'->n->>'qty')::integer;
      compound_units:=(compound_counts->>(request->'items'->n->>'id'))::integer;
      tier_rate:=case when regular_price then 0 when compound_bulk then case when compound_units>=50 then 6000 else 5000 end when bulk_mode then case when bulk_units>=50 then 5000 when bulk_units>=10 then 2000 else 0 end when quantity>=10 then 2000 when quantity>=5 then 1000 when quantity>=2 then 500 else 0 end;
      winner_rate:=greatest(tier_rate,member_rate,coupon_rate);
      line_base:=round((usd_amounts->>n)::numeric*winner_rate/10000)::integer;
      usd_base_discount:=usd_base_discount+line_base;
      if tier_rate>member_rate and tier_rate>coupon_rate then null;
      elsif member_rate>coupon_rate then usd_member_discount:=usd_member_discount+line_base;
      else usd_coupon_discount:=usd_coupon_discount+line_base;end if;
    end loop;
  else
    usd_member_applied:=round(usd_subtotal::numeric*member_rate/10000)>round(usd_subtotal::numeric*coupon_rate/10000);
    usd_base_discount:=round(usd_subtotal::numeric*(case when usd_member_applied then member_rate else coupon_rate end)/10000)::integer;
    if rollout and not regular_price and not coalesce((request->>'bulk_order')::boolean,false) and not (request ? 'research_builder_mode') then
      usd_second_parts:=commerce_internal.checkout_second_unit_parts(request->'items',1000000);
      select coalesce(sum(value::integer),0) into usd_second_savings from jsonb_array_elements_text(usd_second_parts);
      if usd_second_savings>usd_base_discount then
        usd_second_applied:=true;
        usd_base_discount:=usd_second_savings;
      end if;
    end if;
    if not usd_second_applied then
      usd_member_discount:=case when usd_member_applied then usd_base_discount else 0 end;
      usd_coupon_discount:=case when usd_member_applied then 0 else usd_base_discount end;
    end if;
  end if;
  usd_net:=case when is_cad then usd_subtotal-usd_base_discount else subtotal-discounts end;
  if request #> '{checkout,guest}' = 'true'::jsonb then
    if is_goods is not true
      or (is_cad and (
        method.kind is distinct from 'interac'
        or method.provider_key is distinct from 'interac'
        or method.currency is distinct from 'CAD'
        or method.native_provider is not null
        or request #>> '{address,country}' is distinct from 'CA'
      ))
      or (not is_cad and coalesce(method.native_provider,'') not in ('pure_gateway','polygon_usdc','base_usdc','ethereum_usdc'))
      or member.invoice_id is not null or addon is not null
      or request->'bulk_order'='true'::jsonb or request ? 'research_builder_mode'
      or points<>0 or credit<>0 or pricing ? 'referral'
      or coalesce(request #>> '{checkout,affiliate_code}','')<>''
      or request #>> '{checkout,coupon}'='CARDTEST'
      or (p_data->>'total_cents')::integer<50
    then raise exception 'Invalid guest checkout sale' using errcode='22023';end if;
    earning_rate:=0;
  end if;
  earning_basis:=greatest(0,usd_net-points-credit);expected_earned:=floor(earning_basis::numeric*earning_rate/100)::integer;
  if pricing->'usd_earned_points_basis_cents' is distinct from to_jsonb(earning_basis) or p_data->'earned_points' is distinct from to_jsonb(expected_earned)
  then raise exception 'USD points earning basis changed' using errcode='22023';end if;
  if is_cad and pricing->'usd_basis' is distinct from (jsonb_build_object('currency','USD','subtotal_cents',usd_subtotal,
    'coupon_discount_cents',usd_coupon_discount,'membership_discount_cents',usd_member_discount,'merchandise_cents',usd_net)
    || case when usd_second_applied then jsonb_build_object('second_unit_discount_cents',usd_second_savings) else '{}'::jsonb end)
  then raise exception 'Canonical USD merchandise basis changed' using errcode='22023';end if;
  usd_delivery:=commerce_internal.membership_delivery_quote(request->'checkout'->'delivery',request->'address'->>'country',usd_net,coalesce(addon_plan,member.plan));
  if compound_bulk and request->'address'->>'country'='US' then
    if request->'checkout'->'delivery'->>'shipping' is distinct from 'express' then
      raise exception 'US bulk orders require express shipping' using errcode='22023';
    end if;
    usd_delivery:=usd_delivery||jsonb_build_object('shipping_cents',0,'total_cents',usd_delivery->'extras_cents');
  end if;
  expected_delivery:=usd_delivery;
  if is_cad then
    shipping:=round((usd_delivery->>'shipping_cents')::numeric*rate/1000000)::integer;
    select coalesce(jsonb_agg(value||jsonb_build_object('amount_cents',round((value->>'amount_cents')::numeric*rate/1000000)::integer) order by ordinality),'[]'::jsonb),coalesce(sum(round((value->>'amount_cents')::numeric*rate/1000000)::integer),0)::integer
      into delivery_extras,extras from jsonb_array_elements(usd_delivery->'extras') with ordinality;
    expected_delivery:=usd_delivery||jsonb_build_object('currency','CAD','shipping_cents',shipping,'extras',delivery_extras,'extras_cents',extras,'total_cents',shipping+extras);
  end if;
  shipping:=(expected_delivery->>'total_cents')::integer;
  if p_data->'subtotal_cents' is distinct from to_jsonb(subtotal+addon_fee) or pricing->'subtotal_cents' is distinct from to_jsonb(subtotal)
    or p_data->'discount_cents' is distinct from to_jsonb(discounts) or pricing->'discount_cents' is distinct from to_jsonb(discounts)
    or pricing->'membership_discount_cents' is distinct from to_jsonb(member_discount) or pricing->'coupon_discount_cents' is distinct from to_jsonb(coupon_discount)
    or pricing->'crypto_discount_cents' is distinct from to_jsonb(crypto_discount)
    or pricing->'delivery' is distinct from expected_delivery or p_data->'shipping_cents' is distinct from to_jsonb(shipping)
    or p_data->'total_cents' is distinct from to_jsonb(subtotal+addon_fee-discounts+shipping-points-credit)
    or points>subtotal-discounts or points+credit>subtotal-discounts+shipping
  then raise exception 'Checkout totals or delivery changed' using errcode='22023';end if;
end $function$;
