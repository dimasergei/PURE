-- A lost response does not establish that a payment failed. Record a hold
-- without changing the invoice status, attempt, receipts or customer balance.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

-- The service role has read-only access to the checkout ledger. Restrict the
-- write to this exact operation, without granting table or schema privileges.
create function commerce_internal.request_unbound_card_cancellation(
  p_id uuid, p_attempt uuid, p_customer uuid, p_actor text
) returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  i public.commerce_invoices%rowtype;
  a public.commerce_gateway_attempts%rowtype;
begin
  if p_id is null or p_attempt is null or p_customer is null or p_actor is null
     or p_actor not in ('customer:' || p_customer::text, 'admin:unpaid-cancellation')
  then raise exception 'Invalid cancellation request' using errcode='22023'; end if;

  -- Use the same invoice -> attempt lock order as payment reconciliation.
  select * into i from public.commerce_invoices
    where id=p_id and customer_id=p_customer for update;
  if not found then raise exception 'Order not found' using errcode='P0002'; end if;
  select * into a from public.commerce_gateway_attempts
    where id=p_attempt and invoice_id=i.id for update;
  if not found or i.status is distinct from 'accepted' or i.kind is distinct from 'goods'
     or i.checkout_version is null or i.accepted_at is null or i.paid_at is not null
     or i.payment_snapshot->>'kind' is distinct from 'hosted_link'
     or i.currency is null or i.currency not in ('CAD','USD') or coalesce(i.total_cents,0)<50
     or a.method_id is distinct from i.method_id or a.amount_cents is distinct from i.total_cents
     or a.currency is distinct from i.currency or a.provider is distinct from 'pure_gateway'
     or a.operation is distinct from 'sale' or a.mode is distinct from 'live'
     or a.state is distinct from 'unknown' or a.error_code is distinct from 'pure_gateway_session_uncertain'
     or num_nonnulls(a.provider_session_id,a.redirect_url,a.provider_transaction_id,
                     a.settlement_address,a.rampex_link_id,a.rampex_provider)>0
  then raise exception 'This payment needs individual review' using errcode='PT409'; end if;

  perform 1 from public.commerce_payment_methods m
    join public.commerce_gateway_accounts g on g.method_id=m.id
    where m.id=i.method_id and m.kind='hosted_link' and m.native_provider=a.provider
      and g.provider=a.provider and g.mode=a.mode and g.account_tag=a.account_tag
    for share of m,g;
  if not found then raise exception 'Payment account changed' using errcode='PT409'; end if;

  if exists(select 1 from public.commerce_gateway_attempts where invoice_id=i.id and id<>a.id)
     or exists(select 1 from public.commerce_receipts where invoice_id=i.id)
     or exists(select 1 from public.commerce_events where invoice_id=i.id
         and action in ('payment_recorded','refund_recorded','card_gateway_cancellation_verified'))
     or not exists(select 1 from public.commerce_events where invoice_id=i.id and action='checkout_placed')
     or num_nonnulls(i.tracking_number,i.tracking_carrier,i.fulfillment_note)>0
     or exists(select 1 from public.commerce_fulfillment_items where invoice_id=i.id)
     or exists(select 1 from public.commerce_supplier_jobs where invoice_id=i.id)
     or exists(select 1 from public.admin_shipping_labels where source='commerce' and order_id=i.id)
  then raise exception 'Order activity needs review' using errcode='PT409'; end if;

  -- Require exactly the original indeterminate create event, including its
  -- lack of financial evidence. Any second event requires reconciliation.
  if not (select count(*)=1 and count(*) filter (
       where provider=a.provider and event_key='pure-gateway-create:'||a.id::text
         and outcome='unknown' and amount_cents is null and currency is null
         and provider_transaction_id is null)=1
     from public.commerce_gateway_events where attempt_id=a.id)
  then raise exception 'Payment evidence needs review' using errcode='PT409'; end if;

  if i.cancellation_requested_at is null and i.cancellation_status is null then
    update public.commerce_invoices set cancellation_requested_at=now(),cancellation_status='pending',
      version=version+1,updated_at=now() where id=i.id returning * into i;
    insert into public.commerce_events(invoice_id,action,actor,details)
      values(i.id,'unbound_card_cancellation_requested',p_actor,
        jsonb_build_object('attempt_id',a.id,'cancellation_status','pending','payment_verified',false));
  elsif i.cancellation_status is distinct from 'pending' or not exists(
    select 1 from public.commerce_events where invoice_id=i.id
      and action='unbound_card_cancellation_requested' and details->>'attempt_id'=a.id::text)
  then raise exception 'Review the existing cancellation' using errcode='PT409'; end if;
  return jsonb_build_object('id',i.id,'status',i.status,'cancellation_status',i.cancellation_status);
end $$;

-- Resolve the private function at definition time. No new USAGE grant on
-- commerce_internal and no public SECURITY DEFINER endpoint are required.
create function public.commerce_request_unbound_card_cancellation(
  p_id uuid, p_attempt uuid, p_customer uuid, p_actor text
) returns jsonb language sql security invoker set search_path = pg_catalog, pg_temp
begin atomic
  select commerce_internal.request_unbound_card_cancellation(p_id,p_attempt,p_customer,p_actor);
end;
revoke all on function commerce_internal.request_unbound_card_cancellation(uuid,uuid,uuid,text),
  public.commerce_request_unbound_card_cancellation(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function commerce_internal.request_unbound_card_cancellation(uuid,uuid,uuid,text),
  public.commerce_request_unbound_card_cancellation(uuid,uuid,uuid,text) to service_role,postgres;

-- A delayed binding response must never reactivate a card checkout after a
-- hold. Attempts already locked by begin_gateway_attempt replay as unclaimed.
create function commerce_internal.guard_pending_card_launch()
returns trigger language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
begin
  if exists(select 1 from public.commerce_invoices where id=new.invoice_id
            and cancellation_requested_at is not null for update)
  then raise exception 'Cancellation requested. Card checkout remains on hold' using errcode='PT409'; end if;
  return new;
end $$;
revoke all on function commerce_internal.guard_pending_card_launch() from public,anon,authenticated,service_role;
create trigger guard_pending_card_launch
  before insert or update of provider_session_id,redirect_url,state on public.commerce_gateway_attempts
  for each row when (new.provider='pure_gateway' and new.operation='sale'
    and (new.state in ('started','redirected') or new.redirect_url is not null or new.provider_session_id is not null))
  execute function commerce_internal.guard_pending_card_launch();

-- Exclude held checkouts before the queue's LIMIT and recheck on claim in
-- case a reminder was queued just before the cancellation. Preserve grants,
-- existing delivery retries, and all non-reminder notification paths.
do $guard$
declare
  src text; needle text; replacement text;
begin
  src:=pg_get_functiondef('commerce_internal.queue_checkout_reminders()'::regprocedure);
  needle:=$old$where i.status='accepted' and i.kind='goods' and i.paid_at is null$old$;
  if array_length(string_to_array(src,needle),1) is distinct from 2 then
    raise exception 'Unexpected reminder scheduler definition';
  end if;
  execute replace(src,needle,needle||' and i.cancellation_requested_at is null');

  src:=pg_get_functiondef('public.commerce_claim_notification(uuid,jsonb)'::regprocedure);
  needle:='select * into r from public.commerce_invoices where id=n.invoice_id;';
  replacement:=$new$if n.event_action='checkout_reminder' and n.audience='customer' then
   select * into r from public.commerce_invoices where id=n.invoice_id for share;
   if r.cancellation_requested_at is not null then
     update public.commerce_notifications set state='skipped',last_error='cancellation_requested',
       claim_token=null,lease_until=null,updated_at=now() where id=p_id;
     return jsonb_build_object('claimed',false,'state','skipped');
   end if;
 else
   select * into r from public.commerce_invoices where id=n.invoice_id;
 end if;$new$;
  if array_length(string_to_array(src,needle),1) is distinct from 2 then
    raise exception 'Unexpected notification claim definition';
  end if;
  execute replace(src,needle,replacement);
end $guard$;
commit;
