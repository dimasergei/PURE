-- New, verified paid orders only. No historical backfill, new cron schedule,
-- credentials, customer contact information, or network calls in the trigger.
create table public.commerce_trybe_orders (
 invoice_id uuid primary key references public.commerce_invoices(id),
 vid text not null check(vid ~ '^[A-Za-z0-9_-]{8,200}$'),
 snapshot jsonb not null check(jsonb_typeof(snapshot)='object'),
 state text not null default 'queued' check(state in ('queued','sending','retry','accepted','needs_review','skipped')),
 attempts integer not null default 0 check(attempts>=0),
 claim_token uuid, lease_until timestamptz,
 next_attempt_at timestamptz not null default now(),
 last_error text check(last_error is null or length(last_error)<=100),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index commerce_trybe_orders_due_idx
 on public.commerce_trybe_orders(next_attempt_at,created_at)
 where state in ('queued','sending','retry');
alter table public.commerce_trybe_orders enable row level security;
revoke all on public.commerce_trybe_orders from public,anon,authenticated,service_role;
grant select on public.commerce_trybe_orders to service_role;

create function commerce_internal.queue_trybe_order()
returns trigger language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare visitor text; lines jsonb;
begin
 if new.status in ('refunded','void') then
  -- A timeout can hide an accepted remote order. Any attempted delivery needs
  -- reconciliation; the documented Orders API has no refund/reversal method.
  update public.commerce_trybe_orders
  set state=case when attempts>0 then 'needs_review' else 'skipped' end,
      last_error=case when attempts>0 then 'refund_reversal_not_supported' else 'order_no_longer_paid' end,
      claim_token=null,lease_until=null,updated_at=now()
  where invoice_id=new.id and state<>'skipped';
  return new;
 end if;
 if new.kind<>'goods' or new.status<>'paid' or old.status='paid'
    or new.paid_at is null or new.total_cents is null or new.total_cents<=0
    or new.currency is null or new.currency not in ('USD','CAD')
    or upper(btrim(coalesce(new.request_data->'checkout'->>'coupon','')))='CARDTEST'
    or jsonb_typeof(new.request_data#>'{attribution,trybe_vid}') is distinct from 'string'
 then return new;end if;
 visitor:=new.request_data#>>'{attribution,trybe_vid}';
 if visitor !~ '^[A-Za-z0-9_-]{8,200}$' then return new;end if;
 -- Never copy request_data or an entire invoice into an analytics payload.
 select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
   'id',item->'id','name',item->'name','size',item->'size','qty',item->'qty',
   'unit_price_cents',item->'unit_price_cents','gross_cents',item->'gross_cents',
   'line_total_cents',item->'line_total_cents','discount_cents',item->'discount_cents'
 )) order by ordinal),'[]'::jsonb) into lines
 from jsonb_array_elements(case when jsonb_typeof(new.pricing->'lines')='array'
   then new.pricing->'lines' else '[]'::jsonb end) with ordinality as entries(item,ordinal);
 insert into public.commerce_trybe_orders(invoice_id,vid,snapshot)
 values(new.id,visitor,jsonb_build_object('id',new.id,'currency',new.currency,
   'total_cents',new.total_cents,'paid_at',new.paid_at,'pricing',jsonb_build_object('lines',lines)))
 on conflict(invoice_id) do nothing;
 return new;
end $$;
revoke all on function commerce_internal.queue_trybe_order() from public,anon,authenticated,service_role;
create trigger commerce_queue_trybe_order
 after update of status on public.commerce_invoices
 for each row when (old.status is distinct from new.status)
 execute function commerce_internal.queue_trybe_order();

create function public.commerce_claim_trybe_orders(p_limit integer default 4)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare item public.commerce_trybe_orders%rowtype; token uuid; result jsonb:='[]'::jsonb;
begin
 -- Normally handled synchronously by the status trigger, retained here to
 -- fail closed if a future status path makes a queued order unpayable.
 update public.commerce_trybe_orders as orders
 set state=case when orders.attempts>0 then 'needs_review' else 'skipped' end,
     last_error=case when orders.attempts>0 then 'refund_reversal_not_supported' else 'order_no_longer_paid' end,
     claim_token=null,lease_until=null,updated_at=now()
 from public.commerce_invoices as invoice
 where invoice.id=orders.invoice_id and orders.state in ('queued','sending','retry')
   and invoice.status not in ('paid','processing','shipped','delivered');
 for item in
  select orders.* from public.commerce_trybe_orders as orders
  join public.commerce_invoices as invoice on invoice.id=orders.invoice_id
  where orders.state in ('queued','sending','retry') and orders.next_attempt_at<=now()
    and (orders.lease_until is null or orders.lease_until<=now())
    and invoice.status in ('paid','processing','shipped','delivered') and invoice.paid_at is not null
  order by orders.next_attempt_at,orders.created_at,orders.invoice_id
  limit greatest(1,least(10,coalesce(p_limit,4)))
  for update of orders skip locked
 loop
  token:=gen_random_uuid();
  update public.commerce_trybe_orders
  set state='sending',attempts=attempts+1,claim_token=token,
      lease_until=now()+interval '90 seconds',updated_at=now()
  where invoice_id=item.invoice_id;
  result:=result||jsonb_build_array(jsonb_build_object('invoice_id',item.invoice_id,
    'vid',item.vid,'snapshot',item.snapshot,'claim_token',token,'attempts',item.attempts+1));
 end loop;
 return result;
end $$;

create function public.commerce_finish_trybe_order(
 p_invoice uuid,p_claim uuid,p_outcome text,p_error text,p_next_attempt_at timestamptz
) returns boolean language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare changed integer;
begin
 if p_invoice is null or p_claim is null or p_outcome is null
    or p_outcome not in ('accepted','retry','needs_review')
    or (p_error is not null and (length(p_error)>100 or p_error !~ '^[A-Za-z0-9_:-]+$'))
 then raise exception 'Invalid Trybe delivery result' using errcode='22023';end if;
 update public.commerce_trybe_orders
 set state=p_outcome,last_error=case when p_outcome='accepted' then null else p_error end,
     claim_token=null,lease_until=null,
     next_attempt_at=case when p_outcome='retry'
       then greatest(now()+interval '1 second',coalesce(p_next_attempt_at,now()+interval '1 minute'))
       else next_attempt_at end,
     updated_at=now()
 where invoice_id=p_invoice and state='sending' and claim_token=p_claim and lease_until>now();
 get diagnostics changed=row_count;
 return changed=1;
end $$;
revoke all on function public.commerce_claim_trybe_orders(integer),
 public.commerce_finish_trybe_order(uuid,uuid,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.commerce_claim_trybe_orders(integer),
 public.commerce_finish_trybe_order(uuid,uuid,text,text,timestamptz) to service_role;

-- Add a wake condition to the existing signed worker. Its job, cadence, Vault
-- secret and existing email/supplier/crypto behavior remain unchanged.
create or replace function commerce_internal.dispatch_due_invoice_emails()
returns bigint language plpgsql set search_path to 'pg_catalog','pg_temp' as $$
declare signing_key text; ts text; nonce text; signature text;
begin
 if not exists(select 1 from public.commerce_notifications where state in ('queued','failed','sending') and next_attempt_at<=now())
 and not exists(select 1 from public.commerce_supplier_jobs j where j.status in ('queued','retry','working','submitted') and j.next_attempt_at<=now() and (j.lease_until is null or j.lease_until<now()) and exists(select 1 from public.commerce_supplier_settings where enabled and verified_at is not null and max_order_cents>0))
 and not exists(select 1 from public.commerce_polygon_usdc_intents where status in ('open','submitted') and updated_at<=now()-interval '45 seconds')
 and not exists(select 1 from public.commerce_trybe_orders where state in ('queued','sending','retry') and next_attempt_at<=now() and (lease_until is null or lease_until<=now()))
 then return null;end if;
 select decrypted_secret into signing_key from vault.decrypted_secrets where name='altapure_invoice_worker';
 if signing_key is null or length(signing_key)<32 then return null;end if;
 ts:=floor(extract(epoch from clock_timestamp()))::bigint::text;
 nonce:=gen_random_uuid()::text;
 signature:=encode(extensions.hmac(convert_to('invoice-email-retry'||chr(10)||ts||chr(10)||nonce,'UTF8'),convert_to(signing_key,'UTF8'),'sha256'),'hex');
 return net.http_post(url:='https://getpurelabs.com/api/customer-config?commerce=worker',
 headers:=jsonb_build_object('Content-Type','application/json','x-commerce-job-time',ts,'x-commerce-job-nonce',nonce,'x-commerce-job-signature',signature),
 body:='{}'::jsonb,timeout_milliseconds:=55000);
end $$;
revoke all on function commerce_internal.dispatch_due_invoice_emails() from public,anon,authenticated,service_role;
