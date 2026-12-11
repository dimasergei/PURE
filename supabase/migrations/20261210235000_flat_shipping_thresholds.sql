begin;
set local lock_timeout='5s';
set local statement_timeout='30s';

-- Extend the existing snapshot validator in place. Preserve its role grants,
-- signed FX checks, legacy v1 policy and unmarked historical invoices.
do $migration$
declare
  definition text := pg_get_functiondef('commerce_internal.cad_shipping_basis(jsonb,text,integer,jsonb,boolean)'::regprocedure);
  patch record;
begin
  for patch in select * from (values
    ($old$or p_policy->>'version' is distinct from 'cad-shipping-2026-12-v1'
    or p_policy->>'currency' is distinct from 'CAD'
    or p_policy->'threshold_cents' is distinct from '14900'::jsonb$old$,
     $new$or (case p_policy->>'version'
      when 'cad-shipping-2026-12-v1' then
        p_policy->>'currency' is distinct from 'CAD' or p_policy->'threshold_cents' is distinct from '14900'::jsonb
      when 'flat-shipping-2026-12-v2' then
        p_policy->>'currency' is distinct from p_currency or
        p_policy->'threshold_cents' is distinct from to_jsonb(case p_currency when 'CAD' then 15000 else 10000 end)
      else true end)$new$),
    ($old$merchandise_cad:=case p_currency when 'CAD' then p_merchandise$old$,
     $new$if p_policy->>'version'='flat-shipping-2026-12-v2' then
    if p_check_snapshot and p_policy->'merchandise_cents' is distinct from to_jsonb(p_merchandise)
    then raise exception 'CAD shipping merchandise basis changed' using errcode='22023'; end if;
    -- The existing service/fee helper uses 25000 and 0 as its eligible/ineligible inputs.
    return case when p_merchandise >= (p_policy->>'threshold_cents')::integer then 25000 else 0 end;
  end if;
  merchandise_cad:=case p_currency when 'CAD' then p_merchandise$new$)
  ) as edits(old_source,new_source)
  loop
    if (length(definition)-length(replace(definition,patch.old_source,'')))/length(patch.old_source)<>1 then
      raise exception 'Unexpected shipping validator definition';
    end if;
    definition:=replace(definition,patch.old_source,patch.new_source);
  end loop;
  execute definition;
end
$migration$;
commit;
