begin;
set local lock_timeout='5s';
set local statement_timeout='30s';

-- Attribution uses normalized email only to connect purchase history. It never
-- replaces the random guest invoice owner, authorizes account access, or creates
-- an auth user. Existing invoice/referral rows remain the source of truth.
create index commerce_invoices_referral_email_idx
 on public.commerce_invoices ((lower(btrim(customer_email)))) where kind='goods';

create function commerce_internal.referral_identity(p_customer uuid,p_email text)
returns jsonb language sql volatile security definer set search_path=pg_catalog,pg_temp as $$
 select jsonb_build_object('partner_id',c.partner_id,'first_invoice_id',c.first_invoice_id)
 from (
  select r.partner_id,r.first_invoice_id,r.created_at,0 as priority
   from public.commerce_referrals r where r.customer_id=p_customer
  union all
  select r.partner_id,r.first_invoice_id,r.created_at,1
   from auth.users u join public.commerce_referrals r on r.customer_id=u.id
   where u.email_confirmed_at is not null and lower(btrim(u.email))=lower(btrim(p_email))
  union all
  select r.partner_id,r.first_invoice_id,r.created_at,2
   from public.commerce_invoices i join public.commerce_referrals r on r.customer_id=i.customer_id
   where i.kind='goods' and lower(btrim(i.customer_email))=lower(btrim(p_email))
    and (i.status in ('paid','processing','shipped','delivered','refunded') or (i.status='void' and i.paid_at is not null))
 ) c order by c.priority,c.created_at,c.first_invoice_id limit 1
$$;
revoke all on function commerce_internal.referral_identity(uuid,text) from public,anon,authenticated,service_role;

create function commerce_internal.referral_has_paid_history(p_customer uuid,p_email text,p_exclude uuid default null)
returns boolean language plpgsql volatile security definer set search_path=pg_catalog,pg_temp as $$
declare historical boolean:=false; email_key text:=lower(btrim(p_email));
begin
 if exists(
  select 1 from public.commerce_invoices i where i.kind='goods'
   and (p_exclude is null or i.id<>p_exclude)
   and (i.status in ('paid','processing','shipped','delivered','refunded') or (i.status='void' and i.paid_at is not null))
   and (i.customer_id=p_customer or lower(btrim(i.customer_email))=email_key or exists(
    select 1 from auth.users u where u.id=i.customer_id and u.email_confirmed_at is not null and lower(btrim(u.email))=email_key
   ))
 ) then return true;end if;
 if to_regclass('public.store_orders') is not null then
  execute 'select exists(select 1 from public.store_orders where lower(btrim(customer_email))=$1 and payment_status in (''paid'',''partially_refunded'',''refunded''))'
   into historical using email_key;
 end if;
 return historical;
end $$;
revoke all on function commerce_internal.referral_has_paid_history(uuid,text,uuid) from public,anon,authenticated,service_role;

-- Only authenticated-account eligibility calls this service-only RPC. Guest
-- requests never query it, so arbitrary email inputs cannot reveal purchase
-- history or the identity of a previous partner.
create function public.commerce_referral_email_context(p_customer uuid,p_email text)
returns jsonb language plpgsql volatile security definer set search_path=pg_catalog,pg_temp as $$
declare identity jsonb; partner jsonb; historical boolean;
begin
 if not exists(select 1 from auth.users u where u.id=p_customer and u.email_confirmed_at is not null
  and lower(btrim(u.email))=lower(btrim(p_email)))
 then raise exception 'Verified account required' using errcode='22023';end if;
 identity:=commerce_internal.referral_identity(p_customer,p_email);
 historical:=identity is not null or commerce_internal.referral_has_paid_history(p_customer,p_email);
 if identity is not null then
  select jsonb_build_object('customer_id',p.customer_id,'code',p.code,'status',p.status) into partner
   from public.commerce_partners p where p.customer_id=(identity->>'partner_id')::uuid and p.status='active'
    and p.customer_id<>p_customer and not exists(
     select 1 from auth.users u where u.id=p.customer_id and lower(btrim(u.email))=lower(btrim(p_email))
    );
 end if;
 return jsonb_build_object('has_paid_history',historical,'partner',partner);
end $$;
revoke all on function public.commerce_referral_email_context(uuid,text) from public,anon,authenticated;
grant execute on function public.commerce_referral_email_context(uuid,text) to service_role;

create function commerce_internal.validate_guest_partner_attribution(p_data jsonb)
returns void language plpgsql stable security definer set search_path=pg_catalog,pg_temp as $$
declare ref jsonb:=p_data#>'{pricing,guest_referral}'; pid uuid;
begin
 if not (p_data->'pricing' ? 'guest_referral') then return;end if;
 if p_data->>'kind' is distinct from 'goods' or p_data#>'{request,checkout,guest}' is distinct from 'true'::jsonb
  or jsonb_typeof(ref) is distinct from 'object' or ref->>'version' is distinct from 'guest-referral-2026-12-v1'
  or coalesce(ref->>'partner_id','') !~ '^[a-fA-F0-9]{8}(-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}$'
  or coalesce(ref->>'code','') !~ '^[A-Z0-9][A-Z0-9_-]{2,23}$'
  or ref-array['version','partner_id','code'] is distinct from '{}'::jsonb
  or p_data->'pricing' ? 'referral' or coalesce(p_data#>>'{request,checkout,affiliate_code}','')<>''
 then raise exception 'Invalid guest partner attribution' using errcode='22023';end if;
 pid:=(ref->>'partner_id')::uuid;
 if not exists(select 1 from public.commerce_partners p join public.commerce_partner_codes c on c.partner_id=p.customer_id
  where p.customer_id=pid and p.status='active' and c.code=ref->>'code')
 then raise exception 'Guest partner code changed' using errcode='PT409';end if;
 -- Self-referral and history are intentionally resolved after payment, without
 -- changing guest totals or disclosing whether this unverified email exists.
end $$;
revoke all on function commerce_internal.validate_guest_partner_attribution(jsonb) from public,anon,authenticated,service_role;

-- Add metadata validation to the installed checkout validator. Its pricing,
-- guest discount, gateway, shipping and eligibility guards remain intact.
do $$
declare definition text:=pg_get_functiondef('commerce_internal.validate_membership_checkout(jsonb)'::regprocedure);
 anchor text:=$anchor$  version:=case when is_cad then 'checkout-interac-cad-2026-11-v2' else 'checkout-2026-11-v8' end;$anchor$;
begin
 if position(anchor in definition)=0 or position('validate_guest_partner_attribution(p_data)' in definition)>0 then
  raise exception 'Expected current checkout validator for guest attribution';
 end if;
 definition:=replace(definition,anchor,E'  perform commerce_internal.validate_guest_partner_attribution(p_data);\n'||anchor);
 execute definition;
end $$;

create or replace function commerce_internal.validate_referral(p_customer uuid,p_email text,p_ref jsonb)
returns void language plpgsql volatile security definer set search_path=pg_catalog,pg_temp as $$
declare pid uuid:=(p_ref->>'partner_id')::uuid; identity jsonb; existing uuid; historical boolean;
begin
 if pid is null or pid=p_customer or not exists(select 1 from public.commerce_partners p
  where p.customer_id=pid and p.status='active' and exists(select 1 from public.commerce_partner_codes c where c.partner_id=pid and c.code=p_ref->>'code'))
  or exists(select 1 from auth.users u where u.id=pid and lower(btrim(u.email))=lower(btrim(p_email)))
 then raise exception 'Referral unavailable' using errcode='P0001';end if;
 perform pg_advisory_xact_lock(hashtextextended('referral-email:'||lower(btrim(p_email)),0));
 identity:=commerce_internal.referral_identity(p_customer,p_email);
 existing:=(identity->>'partner_id')::uuid;
 historical:=commerce_internal.referral_has_paid_history(p_customer,p_email);
 if existing is not null and existing<>pid then raise exception 'Existing referral differs' using errcode='PT409';end if;
 if p_ref->>'first_order'='true' and (existing is not null or historical)
 then raise exception 'First-order discount already used' using errcode='PT409';end if;
 if existing is null and historical then raise exception 'Referral requires a new customer' using errcode='PT409';end if;
 if p_ref->>'first_order'='true' and exists(select 1 from public.commerce_invoices i where i.status='accepted'
  and (i.customer_id=p_customer or lower(btrim(i.customer_email))=lower(btrim(p_email)))
  and i.pricing->'referral'->>'first_order'='true')
 then raise exception 'Finish or cancel the pending referred order first' using errcode='P0001';end if;
end $$;
revoke all on function commerce_internal.validate_referral(uuid,text,jsonb) from public,anon,authenticated,service_role;

create function commerce_internal.record_paid_referral(p_invoice public.commerce_invoices)
returns table(partner_id uuid,first_invoice_id uuid)
language plpgsql volatile security definer set search_path=pg_catalog,pg_temp as $$
declare identity jsonb; candidate jsonb; pid uuid; first_id uuid; email_key text:=lower(btrim(p_invoice.customer_email));
begin
 -- The parent trigger already holds the customer lock. Distinct guest UUIDs
 -- additionally serialize on email, so only the first successful payment can
 -- establish a new referral; unpaid/abandoned checkout never reserves it.
 -- VOLATILE history helpers take fresh snapshots after the advisory wait under
 -- the checkout RPC's READ COMMITTED isolation, including another payer's commit.
 perform pg_advisory_xact_lock(hashtextextended('referral-email:'||email_key,0));
 identity:=commerce_internal.referral_identity(p_invoice.customer_id,email_key);
 if identity is not null then
  pid:=(identity->>'partner_id')::uuid;first_id:=(identity->>'first_invoice_id')::uuid;
 else
  candidate:=case when p_invoice.request_data#>'{checkout,guest}'='true'::jsonb
   then p_invoice.pricing->'guest_referral' else p_invoice.pricing->'referral' end;
  if candidate is null or coalesce(candidate->>'partner_id','') !~ '^[a-fA-F0-9]{8}(-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}$'
   or commerce_internal.referral_has_paid_history(p_invoice.customer_id,email_key,p_invoice.id) then return;end if;
  pid:=(candidate->>'partner_id')::uuid;first_id:=p_invoice.id;
  if not exists(select 1 from public.commerce_partners p join public.commerce_partner_codes c on c.partner_id=p.customer_id
   where p.customer_id=pid and p.status='active' and c.code=candidate->>'code') then return;end if;
 end if;
 if pid=p_invoice.customer_id or exists(select 1 from auth.users u where u.id=pid and lower(btrim(u.email))=email_key)
  or not exists(select 1 from public.commerce_partners p where p.customer_id=pid and p.status='active') then return;end if;
 -- Mirror the purchase's isolated owner into the established referral table.
 -- Reports and fulfillment still join by customer_id, while first_invoice_id
 -- ensures repeat guest/account purchases keep the original 10% rate.
 insert into public.commerce_referrals(customer_id,partner_id,first_invoice_id)
  values(p_invoice.customer_id,pid,first_id) on conflict(customer_id) do nothing;
 return query select r.partner_id,r.first_invoice_id from public.commerce_referrals r where r.customer_id=p_invoice.customer_id;
end $$;
revoke all on function commerce_internal.record_paid_referral(public.commerce_invoices) from public,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION commerce_internal.partner_order_transition()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
declare pid uuid;first_id uuid;basis integer;rate integer;
begin
 if new.kind<>'goods' or old.status=new.status then return new; end if;
 perform 1 from public.commerce_partners where customer_id in (select partner_id from public.commerce_partner_commissions where invoice_id=new.id) for update;
 if new.status='paid' and old.status='accepted' and new.checkout_version in ('checkout-2026-11-v3','checkout-2026-11-v4','checkout-2026-11-v5','checkout-2026-11-v6','checkout-2026-11-v7','checkout-2026-11-v8','checkout-interac-cad-2026-11-v1','checkout-interac-cad-2026-11-v2') then
  perform pg_advisory_xact_lock(hashtextextended(new.customer_id::text,0));
  select r.partner_id,r.first_invoice_id into pid,first_id
   from commerce_internal.record_paid_referral(new) r;
  if pid is not null and exists(select 1 from public.commerce_partners where customer_id=pid and status='active') then
   if new.checkout_version in ('checkout-interac-cad-2026-11-v1','checkout-interac-cad-2026-11-v2') then
    if new.currency is distinct from 'CAD' or new.pricing->'usd_basis'->>'currency' is distinct from 'USD'
     or jsonb_typeof(new.pricing->'usd_basis'->'merchandise_cents') is distinct from 'number'
     or coalesce(new.pricing->'usd_basis'->>'merchandise_cents','') !~ '^[0-9]+$'
    then raise exception 'Validated USD commission basis unavailable' using errcode='P0001'; end if;
    basis:=(new.pricing->'usd_basis'->>'merchandise_cents')::integer;
    if basis not between 0 and 100000000 then raise exception 'Invalid USD commission basis' using errcode='P0001'; end if;
   else
    basis:=greatest(0,new.subtotal_cents-new.discount_cents-new.points_redeemed-new.credit_redeemed_cents-coalesce((new.pricing->'membership_addon'->>'fee_cents')::integer,0));
   end if;
   rate:=case when first_id=new.id then 4000 else 1000 end;
   insert into public.commerce_partner_commissions(invoice_id,partner_id,basis_cents,rate_bps,amount_cents)
    values(new.id,pid,basis,rate,floor(basis::numeric*rate/10000)::integer) on conflict(invoice_id) do nothing;
  end if;
 elsif new.status='delivered' then
  update public.commerce_partner_commissions set eligible_at=(date_trunc('month',now() at time zone 'UTC')+interval '1 month') at time zone 'UTC' where invoice_id=new.id and status='pending';
 elsif new.status in ('refunded','void') then
  update public.commerce_partner_commissions set status='reversed' where invoice_id=new.id;
 end if;
 return new;
end $function$
;
revoke all on function commerce_internal.partner_order_transition() from public,anon,authenticated,service_role;

commit;
