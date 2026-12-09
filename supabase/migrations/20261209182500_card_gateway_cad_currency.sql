-- Preserve each saved card charge's actual currency through payment and reversals.
-- Existing route IDs, account tags, merchant details and historical invoices are unchanged.
begin;
set local lock_timeout='5s';
set local statement_timeout='30s';

create or replace function commerce_internal.validate_pure_gateway_reversal(
  p_invoice public.commerce_invoices, p_attempt public.commerce_gateway_attempts,
  p_account_tag text, p_evidence jsonb
) returns void language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
  if p_invoice.id is null or p_invoice.checkout_version is null or p_invoice.kind<>'goods'
    or (p_invoice.currency is null or p_invoice.currency not in ('CAD','USD')) or coalesce(p_invoice.total_cents,0)<50
    or p_attempt.invoice_id is distinct from p_invoice.id or p_attempt.method_id is distinct from p_invoice.method_id
    or p_attempt.provider is distinct from 'pure_gateway' or p_attempt.operation is distinct from 'sale'
    or p_attempt.mode is distinct from 'live' or p_attempt.amount_cents is distinct from p_invoice.total_cents
    or p_attempt.currency is distinct from p_invoice.currency
    or p_account_tag is null or p_account_tag !~ '^[a-f0-9]{64}$'
    or p_attempt.account_tag is distinct from p_account_tag
    or not exists(select 1 from public.commerce_gateway_accounts
      where method_id=p_invoice.method_id and provider='pure_gateway' and mode='live' and account_tag=p_account_tag)
    or jsonb_typeof(p_evidence) is distinct from 'object' or octet_length(p_evidence::text)>10000
    or p_attempt.provider_session_id is null or p_attempt.provider_session_id !~ '^pi_[A-Za-z0-9_]{6,120}$'
    or p_evidence->>'paymentIntentId' is distinct from p_attempt.provider_session_id
    or lower(p_evidence#>>'{metadata,orderId}') is distinct from p_invoice.id::text
    or p_evidence->'amount' is distinct from to_jsonb(p_invoice.total_cents)
    or p_evidence->>'currency' is distinct from lower(p_invoice.currency) or p_evidence->'livemode' is distinct from 'true'::jsonb
  then raise exception 'Stripe evidence does not match the saved order and payment attempt' using errcode='22023';end if;
end $$;
revoke all on function commerce_internal.validate_pure_gateway_reversal(public.commerce_invoices,public.commerce_gateway_attempts,text,jsonb)
  from public,anon,authenticated,service_role;


create or replace function public.commerce_configure_pure_gateway(p_data jsonb,p_actor text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare mid uuid; current_method public.commerce_payment_methods%rowtype; a public.commerce_gateway_accounts%rowtype; country text; codes text[];
begin
 if jsonb_typeof(p_data) is distinct from 'object' then raise exception 'Invalid gateway configuration' using errcode='22023'; end if;
 mid:=(p_data->>'id')::uuid;
 if mid is null or p_data->>'provider' is distinct from 'pure_gateway' or p_data->>'mode' is distinct from 'live'
  or (p_data->>'currency' is null or p_data->>'currency' not in ('CAD','USD')) or p_data->>'sale_scope' is distinct from 'goods'
  or coalesce(p_data->>'account_tag','') !~ '^[a-f0-9]{64}$' or p_data->>'confirmed' is distinct from 'true'
  or jsonb_typeof(p_data->'active') is distinct from 'boolean' or (p_data->>'version')::integer is null or (p_data->>'version')::integer<0
  or length(coalesce(p_actor,''))<8 or length(coalesce(p_data->>'label','')) not between 3 and 80
  or length(coalesce(p_data->>'payee','')) not between 2 and 180 or length(coalesce(p_data->>'approval_reference','')) not between 8 and 400
  or jsonb_typeof(p_data->'countries') is distinct from 'array' then raise exception 'Invalid gateway configuration' using errcode='22023'; end if;
 select array_agg(value) into codes from jsonb_array_elements_text(p_data->'countries');
 if codes is null or cardinality(codes) not between 1 and 60 then raise exception 'Approved destinations required' using errcode='22023'; end if;
 foreach country in array codes loop if country is null or country !~ '^[A-Z]{2}$' then raise exception 'Invalid country' using errcode='22023'; end if; end loop;
 select * into current_method from public.commerce_payment_methods where id=mid for update;
 if found then
  select * into a from public.commerce_gateway_accounts where method_id=mid for update;
  if current_method.version is distinct from (p_data->>'version')::integer then raise exception 'Gateway changed' using errcode='PT409'; end if;
  if current_method.native_provider is distinct from 'pure_gateway' or current_method.currency is distinct from p_data->>'currency'
   or a.provider is distinct from 'pure_gateway' or a.account_tag is distinct from p_data->>'account_tag' then
   raise exception 'Use a new route for a different gateway account' using errcode='22023'; end if;
  update public.commerce_payment_methods set label=p_data->>'label',payee=p_data->>'payee',acceptance_reference=p_data->>'approval_reference',
   active=(p_data->>'active')::boolean,sale_scope='goods',version=version+1,updated_at=now() where id=mid;
  update public.commerce_gateway_accounts set countries=codes where method_id=mid;
 else
  if (p_data->>'version')::integer is distinct from 0 then raise exception 'Unknown gateway' using errcode='P0002'; end if;
  insert into public.commerce_payment_methods(id,kind,label,currency,payee,instructions,allowed_host,acceptance_reference,active,provider_key,display_order,sale_scope,native_provider)
  values(mid,'hosted_link',p_data->>'label',p_data->>'currency',p_data->>'payee','Pay by card on the secure payment page. Payment is confirmed automatically and updates this order.','getpurelabs.com',p_data->>'approval_reference',(p_data->>'active')::boolean,'custom',1,'goods','pure_gateway');
  insert into public.commerce_gateway_accounts(method_id,provider,mode,account_tag,countries) values(mid,'pure_gateway','live',p_data->>'account_tag',codes);
 end if;
 insert into public.commerce_events(method_id,action,actor,details) values(mid,'native_gateway_configured',p_actor,jsonb_build_object('provider','pure_gateway','mode','live','active',p_data->'active','countries',codes));
 return jsonb_build_object('id',mid,'saved',true);
end $$;


revoke all on function public.commerce_configure_pure_gateway(jsonb,text) from public,anon,authenticated;
grant execute on function public.commerce_configure_pure_gateway(jsonb,text) to service_role;
commit;
