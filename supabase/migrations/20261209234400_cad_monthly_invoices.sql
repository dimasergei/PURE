-- Native Canadian monthly invoices use the accepted published price schedule.
-- No existing plan, invoice, payment route, or historical amount is rewritten.
-- Retain the current three-delivery, regular-price, and payment-choice protections.
do $guard$
begin
 if strpos(pg_get_functiondef('public.pure_repeat_save(uuid,uuid,text,jsonb,text,integer)'::regprocedure),'retail_price_policy')=0
   or strpos(pg_get_functiondef('public.pure_repeat_save(uuid,uuid,text,jsonb,text,integer)'::regprocedure),'repeat_term_can_edit')=0
   or strpos(pg_get_functiondef('commerce_internal.issue_repeat_invoice(uuid)'::regprocedure),'payment_choice')=0
   or strpos(pg_get_functiondef('public.pure_repeat_choose_payment(uuid,uuid,uuid,integer,integer,jsonb)'::regprocedure),'settlement_cents')=0
 then raise exception 'Unexpected monthly invoice functions; review before applying native CAD support'; end if;
end $guard$;

CREATE OR REPLACE FUNCTION public.pure_repeat_save(p_id uuid, p_owner uuid, p_email text, p_snapshot jsonb, p_digest text, p_version integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
declare p public.pure_repeat_plans%rowtype; q jsonb:=p_snapshot->'pricing'; r jsonb:=p_snapshot->'request';
 row_data jsonb; item jsonb; n integer; idx integer:=0; rate integer; qty integer; unit integer; net integer;
 units integer:=0; sub integer:=0; disc integer:=0; ship integer; amount integer; invoice uuid;
 invoice_currency text:=q->>'currency'; fx_rate integer; usd_sub integer:=0; usd_net integer:=0;
 expected_delivery jsonb; expected_extras jsonb; expected_ship integer; expected_protection integer;
begin
 if p_id is null or p_owner is null or p_email is null or p_email<>lower(trim(p_email)) or length(p_email) not between 3 and 254
   or
  (p_snapshot->>'terms' is distinct from 'pure-monthly-invoice-v1'
    and not coalesce(p_snapshot->>'terms'='pure-monthly-invoice-v2'
        and p_snapshot->>'kind'='builder' and p_snapshot->>'payment_choice'='per_invoice',false)) or coalesce(p_snapshot->>'kind','') not in ('product','builder')
   or p_digest is null or p_digest !~ '^[0-9a-f]{64}$' or octet_length(p_snapshot::text)>45000
   or jsonb_typeof(q->'lines') is distinct from 'array' or jsonb_typeof(r->'items') is distinct from 'array'
   or jsonb_typeof(q->'bundled_items') is distinct from 'array' or coalesce(invoice_currency,'') not in ('CAD','USD')
   or r->'address'->>'country' is null or r->>'name' is null or r->>'name'='' then
   raise exception 'Invalid monthly terms' using errcode='22023';
 end if;
 fx_rate:=case when invoice_currency='CAD' then 1423800 else 1000000 end;
 if q->'fx_ppm' is distinct from to_jsonb(fx_rate)
   or (invoice_currency='CAD' and (
     p_snapshot->>'payment_choice' is distinct from 'per_invoice'
     or p_snapshot->>'currency_country'='US'
     or q->'price_schedule' is distinct from '{"source":"PURE published catalog","series":"PURE_CAD_CATALOG_V1","fx_ppm":1423800,"rate_date":"2026-12-09"}'::jsonb
   )) then raise exception 'Monthly price schedule changed' using errcode='22023'; end if;
 n:=jsonb_array_length(r->'items'); rate:=case when q->>'retail_price_policy'='regular-price-v1' then 0 when p_snapshot->>'kind'='product' then 1000 else 4000 end;
 if n not between 1 and 60 or jsonb_array_length(q->'lines')<>n or (p_snapshot->>'kind'='product' and n<>1) then
    raise exception 'Invalid monthly selections' using errcode='22023'; end if;
 for item in select value from jsonb_array_elements(r->'items') loop
   row_data:=q->'lines'->idx; idx:=idx+1; qty:=(item->>'qty')::integer; unit:=(item->>'unit_price_usd_cents')::integer;
   if qty is null or unit is null or qty not between 1 and 60 or unit not between 1 and 1000000 or item->>'id' is null
     or item->>'size' is null or not row_data @> item then raise exception 'Invalid invoice line' using errcode='22023'; end if;
   usd_sub:=usd_sub+unit*qty; usd_net:=usd_net+round(unit::numeric*(10000-rate)/10000)::int*qty;
   unit:=round(unit::numeric*fx_rate/1000000)::int;
   if row_data->'unit_price_cents' is distinct from to_jsonb(unit)
     or row_data->'gross_cents' is distinct from to_jsonb(unit*qty) then
     raise exception 'Invoice currency amount changed' using errcode='22023'; end if;
   net:=round(unit::numeric*(10000-rate)/10000)::int*qty; units:=units+qty; sub:=sub+unit*qty; disc:=disc+unit*qty-net;
   if row_data->'line_total_cents' is distinct from to_jsonb(net) or row_data->'discount_bps' is distinct from to_jsonb(rate)
      or row_data->'discount_cents' is distinct from to_jsonb(unit*qty-net) then raise exception 'Line total changed' using errcode='22023'; end if;
 end loop;
 if invoice_currency='CAD' and q->'usd_basis' is distinct from jsonb_build_object('currency','USD',
   'subtotal_cents',usd_sub,'coupon_discount_cents',0,'membership_discount_cents',0,'merchandise_cents',usd_net)
 then raise exception 'Monthly commission basis changed' using errcode='22023'; end if;
 if units>60 or (p_snapshot->>'kind'='builder' and units%4<>0) or q->'bundled_items' is distinct from
   (case when p_snapshot->>'kind'='product' then '[]'::jsonb else jsonb_build_array(jsonb_build_object('id','gift-bac-3','name','Reconstitution Solution','size','3 mL','qty',units/4,'unit_price_cents',0,'line_total_cents',0)) end)
 then raise exception 'Incomplete set' using errcode='22023'; end if;

 if invoice_currency='CAD' then
   if q#>>'{delivery,selection,shipping}' is distinct from (case when p_snapshot->>'kind'='builder' then 'express' else 'economy' end)
     then raise exception 'Monthly delivery service changed' using errcode='22023'; end if;
   expected_delivery:=commerce_internal.regular_delivery_quote(q#>'{delivery,selection}',r#>>'{address,country}',0);
   expected_ship:=round((expected_delivery->>'shipping_cents')::numeric*fx_rate/1000000)::int;
   if r#>>'{address,country}' in ('CA','US') and (p_snapshot->>'kind'='builder' or sub-disc>=14900) then expected_ship:=0; end if;
   select coalesce(jsonb_agg(value||jsonb_build_object('amount_cents',round((value->>'amount_cents')::numeric*fx_rate/1000000)::int)),'[]'::jsonb)
     into expected_extras from jsonb_array_elements(expected_delivery->'extras');
   select coalesce(sum((value->>'amount_cents')::int),0)::int into expected_protection from jsonb_array_elements(expected_extras);
   expected_delivery:=expected_delivery||jsonb_build_object('shipping_cents',expected_ship,'extras',expected_extras,
     'extras_cents',expected_protection,'total_cents',expected_ship+expected_protection);
   if q->'delivery' is distinct from expected_delivery then raise exception 'Monthly delivery price changed' using errcode='22023'; end if;
 end if;
 ship:=(q->'delivery'->>'shipping_cents')::int;
 if p_snapshot->>'payment_choice'='per_invoice' then
   if q#>'{delivery,selection,extras}'='["protection"]'::jsonb then
     select ship+round(price_cents::numeric*fx_rate/1000000)::int into ship from public.commerce_delivery_options where id='protection' and enabled
       and round(price_cents::numeric*fx_rate/1000000)::int=(q#>>'{delivery,extras_cents}')::int;
   elsif q#>'{delivery,selection,extras}' is distinct from '[]'::jsonb or q#>'{delivery,extras_cents}' is distinct from '0'::jsonb then
     raise exception 'Invalid shipment protection' using errcode='22023';
   end if;
   if ship is null or q#>'{delivery,total_cents}' is distinct from to_jsonb(ship) then
     raise exception 'Delivery amount changed' using errcode='22023';
   end if;
 end if;
 amount:=sub-disc+ship;

 if ship is null or ship<0 or amount not between 1 and 100000000 or q->'subtotal_cents' is distinct from to_jsonb(sub)
  or q->'discount_cents' is distinct from to_jsonb(disc) or p_snapshot->'total_cents' is distinct from to_jsonb(amount)
 then raise exception 'Monthly total changed' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_owner::text,0));
 select * into p from public.pure_repeat_plans where id=p_id for update;
 if p_version is null then
   if found then
     if p.customer_id<>p_owner or p.enrollment_digest<>p_digest then raise exception 'Plan reference conflict' using errcode='23505'; end if;
     return jsonb_build_object('plan_id',p.id,'invoice_id',(select c.invoice_id from commerce_internal.repeat_invoice_cycles c where c.plan_id=p.id and c.cycle=1));
   end if;

   if p_snapshot->>'terms'='pure-monthly-invoice-v2' and exists (
     select 1 from public.pure_repeat_plans
     where customer_id=p_owner and snapshot->>'terms'='pure-monthly-invoice-v2' and status in ('active','paused')
   ) then raise exception 'Finish the current three-delivery term first' using errcode='P3S01'; end if;
   if (select count(*) from public.pure_repeat_plans where customer_id=p_owner and status in ('active','paused'))>=10
     or (select count(*) from public.commerce_invoices where customer_id=p_owner and status in ('requested','issued','accepted') and coalesce(expires_at,now()+interval '1 day')>now())>=10
   then raise exception 'Too many open plans or orders' using errcode='P0001';end if;
   insert into public.pure_repeat_plans(id,customer_id,customer_email,snapshot,enrollment_digest,next_due_at)
   values(p_id,p_owner,p_email,p_snapshot,p_digest,now());
   invoice:=commerce_internal.issue_repeat_invoice(p_id);
 else
   if p.id is null or p.customer_id<>p_owner then raise exception 'Missing plan' using errcode='P0002';end if;
   if p.version<>p_version or p.status='canceled' or p.snapshot->>'kind' is distinct from p_snapshot->>'kind'
   then raise exception 'Stale plan revision' using errcode='PT409';end if;

   if p.snapshot->>'terms' is distinct from p_snapshot->>'terms'
        or p.snapshot#>'{pricing,retail_price_policy}' is distinct from q->'retail_price_policy'
        or coalesce(p.snapshot#>>'{pricing,currency}','USD') is distinct from invoice_currency
        or p.snapshot#>'{pricing,price_schedule}' is distinct from q->'price_schedule' then
     raise exception 'The original plan terms must be retained' using errcode='PT409';
   end if;
   if p.snapshot->>'terms'='pure-monthly-invoice-v2'
     and not commerce_internal.repeat_term_can_edit(p.id,p.status,p.cycle) then
     raise exception 'Selections can be changed after the first shipment and before the final invoice' using errcode='P3S02';
   end if;
   update public.pure_repeat_plans set snapshot=p_snapshot,customer_email=p_email,version=version+1 where id=p.id;
 end if;
 return jsonb_build_object('plan_id',p_id,'invoice_id',invoice,'total_cents',amount);
end $function$
;

CREATE OR REPLACE FUNCTION commerce_internal.issue_repeat_invoice(p_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
declare
 p public.pure_repeat_plans%rowtype; m public.commerce_payment_methods%rowtype; invoice uuid:=gen_random_uuid();
 r jsonb; q jsonb; amount integer; method_snapshot jsonb; verified_email text; invoice_currency text;
begin
 select * into strict p from public.pure_repeat_plans where id=p_id for update;
 if p.status<>'active' or (p.snapshot->>'terms'='pure-monthly-invoice-v2' and p.cycle>=3) then raise exception 'Plan inactive' using errcode='PT409'; end if;
 select lower(trim(email)) into verified_email from auth.users where id=p.customer_id and email_confirmed_at is not null;
 if verified_email is null then raise exception 'Account email requires verification' using errcode='P0001';end if;
 r:=p.snapshot->'request'; q:=p.snapshot->'pricing'; amount:=(p.snapshot->>'total_cents')::integer;
 invoice_currency:=coalesce(q->>'currency','USD');
 if invoice_currency not in ('CAD','USD') then raise exception 'Unsupported saved invoice currency' using errcode='22023'; end if;
 if p.snapshot->>'payment_choice' is distinct from 'per_invoice' then
 select * into m from public.commerce_payment_methods where id=(p.snapshot->>'method_id')::uuid for share;
 if m.id is null or not m.active or m.version is distinct from (p.snapshot->>'method_version')::integer or (m.currency<>invoice_currency and not (m.native_provider='pure_gateway' and m.currency in ('USD','CAD'))) or (invoice_currency='CAD' and m.native_provider<>'pure_gateway') or m.sale_scope not in ('goods','both')
   or not exists(select 1 from public.commerce_gateway_accounts a where a.method_id=m.id and a.mode='live'
     and a.provider=m.native_provider and a.provider in ('pure_gateway','rampex','polygon_usdc','base_usdc','ethereum_usdc')
     and (a.provider<>'rampex' or a.rampex_provider='hosted') and r->'address'->>'country'=any(a.countries))
 then raise exception 'Payment method unavailable for this destination' using errcode='P0001'; end if;
 end if;
 if not exists(select 1 from public.commerce_delivery_options where id=q->'delivery'->'selection'->>'shipping' and enabled)
 then raise exception 'Delivery method unavailable' using errcode='P0001'; end if;
 method_snapshot:=jsonb_build_object('kind',m.kind,'label',m.label,'payee',m.payee,'instructions',m.instructions,
   'method_version',m.version,'currency',invoice_currency,'payment_url','https://getpurelabs.com/pay.html?invoice='||invoice);
 if p.snapshot->>'payment_choice'='per_invoice' then
   method_snapshot:=null;
   r:=r||'{"payment_choice":"per_invoice"}'::jsonb;
 end if;
 r:=r||jsonb_build_object('research_use_confirmed',true,'repeat_plan_id',p.id,'repeat_cycle',p.cycle+1,'repeat_terms',p.snapshot->>'terms',
   'checkout',jsonb_build_object('method_id',m.id,'currency',invoice_currency,'payment_currency',invoice_currency,'currency_country',p.snapshot->'currency_country','version','checkout-2026-11-v8','points',0,'credit_cents',0,'coupon','','delivery',q->'delivery'->'selection'));
 insert into public.commerce_invoices(id,customer_id,customer_email,customer_name,kind,request_digest,request_data,terms_version,
    status,currency,pricing,subtotal_cents,discount_cents,shipping_cents,tax_cents,total_cents,method_id,payment_snapshot,expires_at,
    accepted_at,checkout_version,points_redeemed,credit_redeemed_cents,earned_points)
 values(invoice,p.customer_id,verified_email,r->>'name','goods',encode(sha256(convert_to(r::text,'UTF8')),'hex'),r,'launch-2026-11-v1',
    'accepted',invoice_currency,q,(q->>'subtotal_cents')::integer,(q->>'discount_cents')::integer,coalesce((q->'delivery'->>'total_cents')::integer,(q->'delivery'->>'shipping_cents')::integer),0,
    amount,m.id,method_snapshot,now()+interval '24 hours',now(),'checkout-2026-11-v8',0,0,0);
 insert into commerce_internal.repeat_invoice_cycles(plan_id,cycle,invoice_id) values(p.id,p.cycle+1,invoice);
 insert into public.commerce_events(invoice_id,action,actor,details)
 values(invoice,'checkout_placed','monthly-invoice',jsonb_build_object('amount_cents',amount,'currency',invoice_currency,'repeat_plan_id',p.id));
 update public.pure_repeat_plans set customer_email=verified_email,cycle=cycle+1,latest_invoice_id=invoice,version=version+1,
    next_due_at=greatest(next_due_at,now())+interval '1 month',resumed_unpaid=false,pause_reason=null where id=p.id;
 return invoice;
end $function$
;

CREATE OR REPLACE FUNCTION public.pure_repeat_choose_payment(p_owner uuid, p_invoice uuid, p_method uuid, p_version integer, p_total integer, p_fx jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
declare
 r public.commerce_invoices%rowtype;
 m public.commerce_payment_methods%rowtype;
 snapshot jsonb;
 transfer_cents integer;
 rate integer;
begin
 select * into r from public.commerce_invoices where id=p_invoice and customer_id=p_owner for update;
 if not found or r.request_data->>'payment_choice' is distinct from 'per_invoice' then
   raise exception 'Invoice not found' using errcode='P0002';
 end if;
 if r.status<>'accepted' or r.cancellation_requested_at is not null or r.expires_at is null or r.expires_at<=now()
    or r.currency not in ('USD','CAD') or r.total_cents is distinct from p_total then
   raise exception 'Invoice unavailable' using errcode='PT409';
 end if;
 if r.method_id is not null then
   if r.method_id=p_method then return; end if;
   raise exception 'A payment method was already selected' using errcode='PT409';
 end if;
 select * into m from public.commerce_payment_methods where id=p_method and active and version=p_version and sale_scope in ('goods','both') for share;
 if not found then raise exception 'Method unavailable' using errcode='PT409';end if;
 snapshot:=jsonb_build_object('kind',m.kind,'label',m.label,'currency',r.currency,'method_version',m.version,'payee',m.payee,'instructions',m.instructions);
 if m.kind='interac' and m.provider_key='interac' and m.native_provider is null and m.currency='CAD' and r.request_data#>>'{address,country}'='CA' then
   if r.currency='CAD' then
     if p_fx is not null then raise exception 'Native CAD invoice does not use a second conversion' using errcode='22023'; end if;
     transfer_cents:=r.total_cents;
   else
   rate:=(p_fx->>'fx_ppm')::integer;
   if rate is null or rate not between 100000 and 10000000 or p_fx->>'series' is distinct from 'FXUSDCAD'
     or p_fx->>'source' is distinct from 'Bank of Canada' or coalesce((p_fx->>'expires_at')::timestamptz,now())<=now() then
     raise exception 'Exchange rate unavailable' using errcode='PT409';
   end if;
   transfer_cents:=round(r.total_cents::numeric*rate/1000000)::integer;
   end if;
   if transfer_cents not between 1 and 100000000 then raise exception 'Transfer amount outside limits' using errcode='22023';end if;
   snapshot:=snapshot||jsonb_build_object('currency','CAD','settlement_cents',transfer_cents,'fx',p_fx,'payment_reference',coalesce(r.public_order_number,'INV-'||upper(r.id::text)));
 elsif m.kind='hosted_link' and (m.currency=r.currency or (m.native_provider='pure_gateway' and m.currency in ('USD','CAD')))
   and (r.currency='USD' or m.native_provider='pure_gateway') and exists(select 1 from public.commerce_gateway_accounts a where a.method_id=m.id and a.provider=m.native_provider and a.mode='live'
    and a.provider in ('rampex','pure_gateway','polygon_usdc','base_usdc','ethereum_usdc') and (a.provider<>'rampex' or a.rampex_provider='hosted') and r.request_data#>>'{address,country}'=any(a.countries)) then
   snapshot:=snapshot||jsonb_build_object('payment_url','https://getpurelabs.com/pay.html?invoice='||r.id);
 else raise exception 'Method unavailable for destination' using errcode='PT409';
 end if;
 update public.commerce_invoices set method_id=m.id,payment_snapshot=snapshot,version=version+1,updated_at=now(),
 request_data=jsonb_set(jsonb_set(request_data,'{checkout,method_id}',to_jsonb(m.id)),
   '{checkout,payment_currency}',to_jsonb(case when m.kind='interac' then 'CAD' else r.currency end)) where id=r.id;
end $function$
;

revoke all on function commerce_internal.issue_repeat_invoice(uuid) from public,anon,authenticated,service_role;
revoke all on function public.pure_repeat_save(uuid,uuid,text,jsonb,text,integer),
 public.pure_repeat_choose_payment(uuid,uuid,uuid,integer,integer,jsonb) from public,anon,authenticated;
grant execute on function public.pure_repeat_save(uuid,uuid,text,jsonb,text,integer),
 public.pure_repeat_choose_payment(uuid,uuid,uuid,integer,integer,jsonb) to service_role;
