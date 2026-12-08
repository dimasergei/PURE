-- Resolve stale reviewed/uncertain card attempts only from verified terminal
-- provider evidence. Close already-verified sandbox tests without pretending
-- that a live charge was canceled or refunded.
begin;
set local lock_timeout='5s';
set local statement_timeout='30s';

create or replace function public.commerce_apply_pure_gateway_cancellation(
  p_invoice uuid, p_attempt uuid, p_customer uuid, p_account_tag text, p_evidence jsonb, p_actor text
) returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare
  order_row public.commerce_invoices%rowtype;
  attempt public.commerce_gateway_attempts%rowtype;
  result jsonb;
begin
  if p_customer is null or p_actor is null or p_actor not in ('customer:'||p_customer::text,
    'admin:unpaid-cancellation','admin:card-cancellation','admin:card-reconciliation','verified-gateway:pure_gateway')
  then raise exception 'Invalid card cancellation actor' using errcode='22023';end if;
  select * into order_row from public.commerce_invoices where id=p_invoice and customer_id=p_customer for update;
  if not found then raise exception 'Order not found' using errcode='P0002';end if;
  select * into attempt from public.commerce_gateway_attempts where id=p_attempt and invoice_id=p_invoice for update;
  perform commerce_internal.validate_pure_gateway_reversal(order_row,attempt,p_account_tag,p_evidence);
  if p_evidence->>'status' is distinct from 'canceled' or p_evidence->'amountReceived' is distinct from '0'::jsonb
    or p_evidence->'amountRefunded' is distinct from '0'::jsonb
    or attempt.state not in ('started','redirected','unknown','review','declined')
    or attempt.provider_transaction_id is not null
    or exists(select 1 from public.commerce_receipts where invoice_id=p_invoice)
  then raise exception 'Stripe has not verified this payment as canceled and unpaid' using errcode='22023';end if;
  if order_row.status='void' and attempt.state='declined' then
    return jsonb_build_object('id',order_row.id,'status','void','payment_state','canceled','replayed',true,'already_canceled',true);
  end if;
  if order_row.status<>'accepted' then raise exception 'Order is not awaiting payment' using errcode='P0001';end if;

  -- Only this specialized terminal-evidence path may clear sticky review/unknown.
  -- Keep the ordinary result recorder conservative for delayed worker messages.
  -- The invoice lock prevents a new attempt racing the proof and cancellation.
  update public.commerce_gateway_attempts set state='declined',error_code='pure_gateway_canceled',updated_at=now()
    where id=attempt.id;
  result:=public.commerce_finish_gateway_attempt(attempt.id,'pure-gateway-canceled:'||attempt.provider_session_id,
    'declined',null,null,null,null,'pure_gateway_canceled');
  if result->>'state' is distinct from 'declined' then raise exception 'Card cancellation needs reconciliation' using errcode='P0001';end if;
  result:=public.commerce_cancel_checkout(order_row.id,p_customer);
  insert into public.commerce_events(invoice_id,action,actor,details)
    values(order_row.id,'card_gateway_cancellation_verified',p_actor,
      jsonb_build_object('attempt_id',attempt.id,'payment_intent_id',attempt.provider_session_id,'previous_attempt_state',attempt.state));
  return result||jsonb_build_object('payment_state','canceled');
end $$;

create or replace function public.commerce_cancel_verified_test_order(
  p_invoice uuid, p_attempt uuid, p_customer uuid, p_account_tag text, p_actor text
) returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare
  order_row public.commerce_invoices%rowtype;
  attempt public.commerce_gateway_attempts%rowtype;
  result jsonb;
begin
  if p_customer is null or p_actor is distinct from 'admin:unpaid-cancellation'
  then raise exception 'Only the administrator may close a verified test order' using errcode='22023';end if;
  select * into order_row from public.commerce_invoices where id=p_invoice and customer_id=p_customer for update;
  if not found then raise exception 'Order not found' using errcode='P0002';end if;
  select * into attempt from public.commerce_gateway_attempts where id=p_attempt and invoice_id=p_invoice for update;
  if order_row.checkout_version is null or order_row.kind is distinct from 'goods'
    or order_row.currency is distinct from 'USD' or coalesce(order_row.total_cents,0)<50
    or order_row.paid_at is not null
    or attempt.id is null or attempt.invoice_id is distinct from order_row.id
    or attempt.method_id is distinct from order_row.method_id or attempt.provider is distinct from 'pure_gateway'
    or attempt.operation is distinct from 'sale' or attempt.mode is distinct from 'live'
    or attempt.amount_cents is distinct from order_row.total_cents or attempt.currency is distinct from order_row.currency
    or p_account_tag is null or p_account_tag !~ '^[a-f0-9]{64}$' or attempt.account_tag is distinct from p_account_tag
    or not exists(select 1 from public.commerce_gateway_accounts
      where method_id=order_row.method_id and provider='pure_gateway' and mode='live' and account_tag=p_account_tag)
    or attempt.provider_session_id is null or attempt.provider_session_id !~ '^pi_[A-Za-z0-9_]{6,120}$'
    or attempt.provider_transaction_id is not null
    or exists(select 1 from public.commerce_receipts where invoice_id=p_invoice)
    or not exists(select 1 from public.commerce_gateway_events where attempt_id=attempt.id and provider='pure_gateway'
      and event_key='pure-gateway-review:'||attempt.provider_session_id||':pure_gateway_test_payment'
      and outcome='review' and provider_transaction_id is null)
  then raise exception 'The saved payment was not verified as a test-only payment' using errcode='22023';end if;
  if order_row.status='void' and attempt.state='declined' and attempt.error_code='pure_gateway_test_payment_canceled' then
    return jsonb_build_object('id',order_row.id,'status','void','payment_state','test_canceled','test_order',true,'replayed',true,'already_canceled',true);
  end if;
  if order_row.status<>'accepted' or attempt.state is distinct from 'review'
    or attempt.error_code is distinct from 'pure_gateway_test_payment'
    or exists(select 1 from public.commerce_gateway_attempts where invoice_id=p_invoice and id<>attempt.id and state<>'declined')
  then raise exception 'The test order has another payment state that must be resolved' using errcode='P0001';end if;

  update public.commerce_gateway_attempts set state='declined',error_code='pure_gateway_test_payment_canceled',updated_at=now()
    where id=attempt.id;
  insert into public.commerce_gateway_events(provider,event_key,attempt_id,outcome)
    values('pure_gateway','pure-gateway-test-order-canceled:'||attempt.id::text,attempt.id,'declined');
  result:=public.commerce_cancel_checkout(order_row.id,p_customer);
  insert into public.commerce_events(invoice_id,action,actor,details)
    values(order_row.id,'card_gateway_test_order_canceled',p_actor,jsonb_build_object(
      'attempt_id',attempt.id,'payment_intent_id',attempt.provider_session_id,
      'reason','Previously verified Stripe test payment; no live funds received',
      'previous_attempt_state',attempt.state,'previous_error_code',attempt.error_code,'live_refund_issued',false));
  return result||jsonb_build_object('payment_state','test_canceled','test_order',true);
end $$;

revoke all on function public.commerce_apply_pure_gateway_cancellation(uuid,uuid,uuid,text,jsonb,text),
  public.commerce_cancel_verified_test_order(uuid,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.commerce_apply_pure_gateway_cancellation(uuid,uuid,uuid,text,jsonb,text),
  public.commerce_cancel_verified_test_order(uuid,uuid,uuid,text,text) to service_role;
commit;
