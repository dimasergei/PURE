-- New Canadian card invoices retain the existing card account and settle in
-- their quoted currency. This only extends the supported currency contract;
-- it never rewrites historical invoices, payment methods, amounts or receipts.
-- The API binds new quotes to Vercel's trusted country header and signs the
-- published catalog schedule. All arithmetic is independently rechecked here.
begin;
set local lock_timeout='5s';
set local statement_timeout='30s';

do $migration$
declare
  target_name text; definition text; patch record; occurrences integer;
begin
  target_name:='commerce_internal.validate_membership_checkout(jsonb)';
  definition:=pg_get_functiondef(target_name::regprocedure);
  for patch in select * from (values
    (1,$old$is_cad boolean:=p_data->>'currency'='CAD';$old$,$new$is_cad boolean:=p_data->>'currency'='CAD';
  is_cad_card boolean:=p_data->>'currency'='CAD' and p_data->>'checkout_version'='checkout-2026-11-v8';$new$),
    (1,$old$version:=case when is_cad then 'checkout-interac-cad-2026-11-v2' else 'checkout-2026-11-v8' end;$old$,$new$version:=case when is_cad and not is_cad_card then 'checkout-interac-cad-2026-11-v2' else 'checkout-2026-11-v8' end;$new$),
    (1,$old$    if method.kind is distinct from 'interac' or method.provider_key is distinct from 'interac' or method.currency is distinct from 'CAD' or method.native_provider is not null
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
$old$,$new$    if is_cad_card then
      if not is_goods or method.kind is distinct from 'hosted_link'
        or method.native_provider is distinct from 'pure_gateway'
        or method.currency is null or method.currency not in ('USD','CAD')
        or p_data->>'payment_currency' is distinct from 'CAD'
        or p_data->'manual_transfer' is distinct from 'false'::jsonb
        or request#>>'{checkout,currency}' is distinct from 'CAD'
        or request#>>'{checkout,currency_country}'='US'
        or points<>0 or credit<>0 or p_data ? 'request_only'
      then raise exception 'Invalid Canadian card checkout' using errcode='22023';end if;
    else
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
    end if;
$new$),
    (1,$old$  select * into method from public.commerce_payment_methods where id=(p_data->>'method_id')::uuid;$old$,$new$  select * into method from public.commerce_payment_methods where id=(p_data->>'method_id')::uuid;
  if request->'checkout' ? 'currency' and (
    request#>>'{checkout,currency}' is distinct from p_data->>'currency'
    or (p_data->>'currency'='USD' and request#>>'{checkout,currency_country}' is distinct from 'US')
  ) then raise exception 'Checkout currency location changed' using errcode='22023';end if;$new$),
    (1,$old$or (is_cad and (
        method.kind$old$,$new$or (is_cad and not is_cad_card and (
        method.kind$new$),
    (1,$old$or fx->>'source' is distinct from 'Bank of Canada' or fx->>'series' is distinct from 'FXUSDCAD'$old$,$new$or not coalesce((
        (fx->>'source'='Bank of Canada' and fx->>'series'='FXUSDCAD')
        or (fx->>'source'='PURE published catalog' and fx->>'series'='PURE_CAD_CATALOG_V1'
          and fx->'fx_ppm'='1423800'::jsonb and fx->>'rate_date'='2026-12-09')
      ),false)$new$),
    (1,$old$or rate_date<(now() at time zone 'America/Toronto')::date-7$old$,$new$or (fx->>'source' is distinct from 'PURE published catalog' and rate_date<(now() at time zone 'America/Toronto')::date-7)$new$)
  ) as edits(expected,before_text,after_text) loop
    occurrences:=(length(definition)-length(replace(definition,patch.before_text,'')))/length(patch.before_text);
    if occurrences<>patch.expected then
      raise exception 'Unexpected currency contract in % at %: expected %, found %',target_name,patch.before_text,patch.expected,occurrences;
    end if;
    definition:=replace(definition,patch.before_text,patch.after_text);
  end loop;
  execute definition;

  target_name:='commerce_internal.place_membership_checkout(jsonb)';
  definition:=pg_get_functiondef(target_name::regprocedure);
  for patch in select * from (values
    (1,$old$is_cad boolean:=p_data->>'currency'='CAD';$old$,$new$is_cad boolean:=p_data->>'currency'='CAD';
  is_cad_card boolean:=p_data->>'currency'='CAD' and p_data->>'checkout_version'='checkout-2026-11-v8';$new$),
    (1,$old$version:=case when is_cad then 'checkout-interac-cad-2026-11-v2' else 'checkout-2026-11-v8' end;$old$,$new$version:=case when is_cad and not is_cad_card then 'checkout-interac-cad-2026-11-v2' else 'checkout-2026-11-v8' end;$new$),
    (1,$old$or method.currency is distinct from p_data->>'currency'$old$,$new$or (method.currency is distinct from p_data->>'currency' and not (
      is_cad_card and method.native_provider='pure_gateway' and method.currency in ('USD','CAD')
    ))$new$),
    (2,$old$  if is_cad then$old$,$new$  if is_cad and not is_cad_card then$new$),
    (2,$old$'manual_transfer',is_cad$old$,$new$'manual_transfer',is_cad and not is_cad_card$new$),
    (1,$old$snapshot:=jsonb_build_object('kind',method.kind,'label'$old$,$new$snapshot:=jsonb_build_object('kind',method.kind,'currency',p_data->>'currency','label'$new$)
  ) as edits(expected,before_text,after_text) loop
    occurrences:=(length(definition)-length(replace(definition,patch.before_text,'')))/length(patch.before_text);
    if occurrences<>patch.expected then
      raise exception 'Unexpected currency contract in % at %: expected %, found %',target_name,patch.before_text,patch.expected,occurrences;
    end if;
    definition:=replace(definition,patch.before_text,patch.after_text);
  end loop;
  execute definition;

  target_name:='commerce_internal.validate_regular_checkout(jsonb)';
  definition:=pg_get_functiondef(target_name::regprocedure);
  for patch in select * from (values
    (1,$old$if p_data->>'currency' is distinct from 'USD' then raise exception 'USD checkout required' using errcode='22023';end if;$old$,$new$if p_data->>'currency' is distinct from 'USD' and not (
    p_data->>'currency'='CAD' and p_data->>'checkout_version'='checkout-2026-11-v8'
    and p_data#>>'{request,checkout,currency}'='CAD'
  ) then raise exception 'Current card checkout currency required' using errcode='22023';end if;$new$)
  ) as edits(expected,before_text,after_text) loop
    occurrences:=(length(definition)-length(replace(definition,patch.before_text,'')))/length(patch.before_text);
    if occurrences<>patch.expected then
      raise exception 'Unexpected currency contract in % at %: expected %, found %',target_name,patch.before_text,patch.expected,occurrences;
    end if;
    definition:=replace(definition,patch.before_text,patch.after_text);
  end loop;
  execute definition;

  target_name:='public.commerce_place_checkout(jsonb)';
  definition:=pg_get_functiondef(target_name::regprocedure);
  for patch in select * from (values
    (1,$old$if p_data->>'currency' is distinct from 'USD' then raise exception 'USD checkout required' using errcode='22023';end if;$old$,$new$if p_data->>'currency' is distinct from 'USD' and not (
    p_data->>'currency'='CAD' and p_data->>'checkout_version'='checkout-2026-11-v8'
    and p_data#>>'{request,checkout,currency}'='CAD'
  ) then raise exception 'Current card checkout currency required' using errcode='22023';end if;$new$)
  ) as edits(expected,before_text,after_text) loop
    occurrences:=(length(definition)-length(replace(definition,patch.before_text,'')))/length(patch.before_text);
    if occurrences<>patch.expected then
      raise exception 'Unexpected currency contract in % at %: expected %, found %',target_name,patch.before_text,patch.expected,occurrences;
    end if;
    definition:=replace(definition,patch.before_text,patch.after_text);
  end loop;
  execute definition;

  target_name:='commerce_internal.cad_shipping_basis(jsonb,text,integer,jsonb,boolean)';
  definition:=pg_get_functiondef(target_name::regprocedure);
  for patch in select * from (values
    (1,$old$or fx->>'source' is distinct from 'Bank of Canada'
    or fx->>'series' is distinct from 'FXUSDCAD'$old$,$new$or not coalesce((
      (fx->>'source'='Bank of Canada' and fx->>'series'='FXUSDCAD')
      or (fx->>'source'='PURE published catalog' and fx->>'series'='PURE_CAD_CATALOG_V1'
        and fx->'fx_ppm'='1423800'::jsonb and fx->>'rate_date'='2026-12-09')
    ),false)$new$),
    (1,$old$or rate_date<(now() at time zone 'America/Toronto')::date-7$old$,$new$or (fx->>'source' is distinct from 'PURE published catalog' and rate_date<(now() at time zone 'America/Toronto')::date-7)$new$)
  ) as edits(expected,before_text,after_text) loop
    occurrences:=(length(definition)-length(replace(definition,patch.before_text,'')))/length(patch.before_text);
    if occurrences<>patch.expected then
      raise exception 'Unexpected currency contract in % at %: expected %, found %',target_name,patch.before_text,patch.expected,occurrences;
    end if;
    definition:=replace(definition,patch.before_text,patch.after_text);
  end loop;
  execute definition;

  target_name:='commerce_internal.partner_order_transition()';
  definition:=pg_get_functiondef(target_name::regprocedure);
  for patch in select * from (values
    (1,$old$if new.checkout_version in ('checkout-interac-cad-2026-11-v1','checkout-interac-cad-2026-11-v2') then$old$,$new$if new.currency='CAD' or new.checkout_version in ('checkout-interac-cad-2026-11-v1','checkout-interac-cad-2026-11-v2') then$new$)
  ) as edits(expected,before_text,after_text) loop
    occurrences:=(length(definition)-length(replace(definition,patch.before_text,'')))/length(patch.before_text);
    if occurrences<>patch.expected then
      raise exception 'Unexpected currency contract in % at %: expected %, found %',target_name,patch.before_text,patch.expected,occurrences;
    end if;
    definition:=replace(definition,patch.before_text,patch.after_text);
  end loop;
  execute definition;

  target_name:='commerce_internal.valid_prepaid_membership_invoice(uuid)';
  definition:=pg_get_functiondef(target_name::regprocedure);
  for patch in select * from (values
    (1,$old$or r.pricing->'fx'->>'source' is distinct from 'Bank of Canada' or r.pricing->'fx'->>'series' is distinct from 'FXUSDCAD'$old$,$new$or not coalesce((
      (r.pricing->'fx'->>'source'='Bank of Canada' and r.pricing->'fx'->>'series'='FXUSDCAD')
      or (r.pricing->'fx'->>'source'='PURE published catalog' and r.pricing->'fx'->>'series'='PURE_CAD_CATALOG_V1'
        and r.pricing->'fx'->'fx_ppm'='1423800'::jsonb and r.pricing->'fx'->>'rate_date'='2026-12-09')
    ),false)$new$)
  ) as edits(expected,before_text,after_text) loop
    occurrences:=(length(definition)-length(replace(definition,patch.before_text,'')))/length(patch.before_text);
    if occurrences<>patch.expected then
      raise exception 'Unexpected currency contract in % at %: expected %, found %',target_name,patch.before_text,patch.expected,occurrences;
    end if;
    definition:=replace(definition,patch.before_text,patch.after_text);
  end loop;
  execute definition;
end
$migration$;

commit;
