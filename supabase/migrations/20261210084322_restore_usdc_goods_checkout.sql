-- Native USDC settles in USD, including on CAD storefronts. Preserve the
-- recorded ingress country and all existing card and membership checks.
begin;
set local lock_timeout='5s';
set local statement_timeout='30s';

do $migration$
declare
  definition text:=pg_get_functiondef('commerce_internal.validate_membership_checkout(jsonb)'::regprocedure);
  before_text text:=$old$or (p_data->>'currency'='USD' and request#>>'{checkout,currency_country}' is distinct from 'US')$old$;
  after_text text:=$new$or (p_data->>'currency'='USD' and request#>>'{checkout,currency_country}' is distinct from 'US'
      and not coalesce((
        is_goods and not (request ? 'membership_addon')
        and request->>'research_builder_mode' is distinct from 'member_stack'
        and request->'checkout' ? 'currency_country'
        and method.active and method.kind='hosted_link' and method.currency='USD'
        and method.sale_scope in ('goods','both')
        and method.native_provider in ('polygon_usdc','base_usdc','ethereum_usdc')
        and exists(select 1 from public.commerce_gateway_accounts a
          where a.method_id=method.id and a.provider=method.native_provider and a.mode='live'
            and request#>>'{address,country}'=any(a.countries))
      ),false))$new$;
begin
  if length(definition)-length(replace(definition,before_text,''))<>length(before_text) then
    raise exception 'Unexpected checkout currency guard in validate_membership_checkout';
  end if;
  execute replace(definition,before_text,after_text);
end $migration$;
commit;
