-- Waterloo pickup uses the physical stock spreadsheet maintained by the team.
-- A new canonical inventory SKU can go live without another deployment. The
-- six historical aliases are bound to their verified label, strength and unit.
create function commerce_internal.waterloo_stock_key(s public.pure_stock_items)
returns text language sql immutable set search_path=pg_catalog,pg_temp as $$
  select case
    when s.sku in ('GC-50-V','RT-20-V','RT-30-V','TZ-10-V','TZ-30-V','WL-1010-V') and s.unit<>'vial' then null
    when s.sku = 'GC-50-V' and lower(s.product_name)='ghk-cu' and a.strength='50mg' then 'ghk-cu-50mg'
    when s.sku = 'RT-20-V' and lower(s.product_name)='retatrutide' and a.strength='20mg' then 'retatrutide-20mg'
    when s.sku = 'RT-30-V' and lower(s.product_name)='retatrutide' and a.strength='30mg' then 'retatrutide-30mg'
    when s.sku = 'TZ-10-V' and lower(s.product_name)='tirzepatide' and a.strength='10mg' then 'tirzepatide-10mg'
    when s.sku = 'TZ-30-V' and lower(s.product_name)='tirzepatide' and a.strength='30mg' then 'tirzepatide-30mg'
    when s.sku = 'WL-1010-V' and lower(s.product_name)='wolverine' and a.strength in ('10mg+10mg','10mg/10mg') then 'bpc-tb-500-10mg-10mg'
    -- An explicit canonical inventory SKU also requires its physical strength suffix.
    when a.strength<>'' and (right(lower(s.sku),length(a.suffix)+1)='-'||a.suffix
      or right(lower(s.sku),length(a.compact_suffix)+1)='-'||a.compact_suffix) then lower(s.sku)
    end
  from (select regexp_replace(lower(s.strength),'[[:space:]]+','','g') as strength,
    trim(both '-' from regexp_replace(lower(s.strength),'[^a-z0-9]+','-','g')) as suffix,
    trim(both '-' from regexp_replace(regexp_replace(lower(s.strength),'[[:space:]]+','','g'),'[^a-z0-9]+','-','g')) as compact_suffix) a
$$;

create function commerce_internal.waterloo_slot_valid(p_value text,p_now timestamptz)
returns boolean language plpgsql stable set search_path=pg_catalog,pg_temp as $$
declare t timestamptz; opening int; closing int; local_slot timestamp; local_now timestamp; first_day date;
begin
  if p_value is null or p_value !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:00:00[.]000Z$' or p_now is null then return false; end if;
  t:=p_value::timestamptz;
  if t<=p_now or to_char(t at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS".000Z"')<>p_value then return false; end if;
  local_now:=p_now at time zone 'America/Toronto';
  local_slot:=t at time zone 'America/Toronto';
  first_day:=local_now::date + case when extract(hour from local_now)>=14 then 1 else 0 end;
  if extract(isodow from local_slot) in (6,7) then opening:=11;closing:=18;else opening:=9;closing:=21;end if;
  return local_slot::date between first_day and first_day+6 and extract(hour from local_slot)>=opening and extract(hour from local_slot)<closing;
exception when invalid_datetime_format or datetime_field_overflow then return false;
end $$;

-- Preserve every existing shipping calculation and let the existing membership
-- and CAD wrappers apply their ordinary logic to the zero-dollar result.
alter function commerce_internal.regular_delivery_quote(jsonb,text,integer) rename to shipped_delivery_quote;
create function commerce_internal.regular_delivery_quote(p_selection jsonb,p_country text,p_merchandise integer)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
begin
  if (p_selection->>'shipping') is distinct from 'pickup' then
    return commerce_internal.shipped_delivery_quote(p_selection,p_country,p_merchandise);
  end if;
  if p_country is distinct from 'CA' or p_merchandise is null or p_merchandise<0
    or p_selection is distinct from jsonb_build_object('shipping','pickup','extras','[]'::jsonb,'pickup_at',p_selection->>'pickup_at')
    or not commerce_internal.waterloo_slot_valid(p_selection->>'pickup_at',statement_timestamp()) then
    raise exception 'Invalid pickup selection' using errcode='PT409';
  end if;
  return jsonb_build_object('selection',p_selection,'shipping_cents',0,'country','CA','rate_version','shipping-2026-11-v4',
                            'extras','[]'::jsonb,'extras_cents',0,'total_cents',0);
end $$;

create function public.commerce_waterloo_availability(p_items jsonb)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,pg_temp as $$
begin
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 200
    or exists(select from jsonb_array_elements(p_items) r where jsonb_typeof(r->'qty') is distinct from 'number'
      or (r->>'qty') !~ '^[1-9][0-9]{0,5}$' or (r->>'qty')::numeric>100000
      or jsonb_typeof(r->'sku_key') is distinct from 'string' or (r->>'sku_key') !~ '^[a-z0-9-]{1,160}$')
    or (select count(distinct x->>'sku_key') from jsonb_array_elements(p_items) x)<>jsonb_array_length(p_items) then
    raise exception 'Invalid pickup requirements' using errcode='22023';
  end if;
  return (select jsonb_agg(jsonb_build_object('sku_key',r->>'sku_key','available',(
    select count(*)=1 and coalesce(min(s.quantity),-1)>=(r->>'qty')::integer
    from public.pure_stock_items s where s.location='Waterloo, ON' and not s.archived
      and commerce_internal.waterloo_stock_key(s)=r->>'sku_key'
  ))) from jsonb_array_elements(p_items) r);
end $$;

create table commerce_internal.waterloo_reservations (
  invoice_id uuid not null references public.commerce_invoices(id),
  stock_id uuid not null references public.pure_stock_items(id),
  sku_key text not null,
  qty integer not null check (qty between 1 and 100000),
  reserved_at timestamptz not null default now(),
  released_at timestamptz,
  released_qty integer not null default 0,
  review_qty integer not null default 0,
  check (released_qty>=0 and review_qty>=0 and released_qty+review_qty<=qty),
  primary key (invoice_id,stock_id)
);
alter table commerce_internal.waterloo_reservations enable row level security;

create function commerce_internal.reserve_waterloo_order() returns trigger
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare
  req jsonb:=new.request_data; p jsonb:=new.pricing->'pickup'; sel jsonb:=req#>'{checkout,delivery}';
  physical jsonb; needs_welcome boolean; demand record; stock public.pure_stock_items%rowtype; start_at text:=sel->>'pickup_at';
begin
  if new.kind is distinct from 'goods' or sel->>'shipping' is distinct from 'pickup' or req#>>'{address,country}' is distinct from 'CA'
    or sel->'extras' is distinct from '[]'::jsonb or new.shipping_cents is distinct from 0
    or req#>>'{pickup,location_id}' is distinct from 'waterloo' or req#>>'{pickup,scheduled_at}' is distinct from start_at
    or p->>'location_id' is distinct from 'waterloo' or p->>'start' is distinct from start_at or p->>'scheduled_at' is distinct from start_at
    or p->>'timezone' is distinct from 'America/Toronto' or req#>>'{pickup,timezone}' is distinct from 'America/Toronto'
    or p->>'address' is distinct from '145 Columbia St. W, Waterloo, ON N2L 0K7, Canada' or p->>'address' is distinct from req#>>'{pickup,address}'
    or coalesce(p->>'label','')='' or not commerce_internal.waterloo_slot_valid(start_at,clock_timestamp())
    or p->>'end' is distinct from to_char((start_at::timestamptz+interval '1 hour') at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS".000Z"')
    or new.pricing#>'{delivery,selection}' is distinct from sel then
    raise exception 'Pickup selection changed' using errcode='PT409';
  end if;

  needs_welcome:=req#>'{checkout,guest}' is distinct from 'true'::jsonb and new.discount_cents=0
    and not exists(select from jsonb_array_elements(coalesce(new.pricing->'bundled_items','[]'::jsonb)) g where g->>'id'='gift-bac-3')
    and public.commerce_waterloo_welcome_gift(new.customer_id);
  if coalesce(p->'welcome_bac_reserved','false'::jsonb) is distinct from to_jsonb(needs_welcome) then
    raise exception 'Pickup stock eligibility changed' using errcode='PT409';
  end if;

  -- Reconcile the full physical contents independently of the submitted
  -- reservation, including additional BOGO vials and every bundled BAC unit.
  with all_lines as (
    select value as line from jsonb_array_elements(req->'items')
    union all select value from jsonb_array_elements(coalesce(new.pricing#>'{bogo_campaign,free_units}','[]'::jsonb))
    union all select value from jsonb_array_elements(coalesce(new.pricing->'bundled_items','[]'::jsonb))
    union all select '{"id":"gift-bac-3","size":"3 mL","qty":1}'::jsonb where needs_welcome
  ), grouped as (
    select (case when line->>'id'='gift-bac-3' then 'bac-3' else line->>'id' end)||'-'||
      trim(both '-' from regexp_replace(lower(line->>'size'),'[^a-z0-9]+','-','g')) as k,sum((line->>'qty')::integer) as q
    from all_lines group by 1
  )
  select jsonb_agg(jsonb_build_object('sku_key',k,'qty',q) order by k collate "C") into physical from grouped;
  if physical is null or p->'items' is distinct from physical or exists (
    select from jsonb_array_elements(public.commerce_waterloo_availability(physical)) r where r->'available' is distinct from 'true'::jsonb
  ) then raise exception 'Pickup stock unavailable' using errcode='PT409'; end if;

  for demand in select * from jsonb_to_recordset(physical) as x(sku_key text,qty integer) order by sku_key collate "C" loop
    begin
      select s.* into strict stock from public.pure_stock_items s where s.location='Waterloo, ON' and not s.archived
        and commerce_internal.waterloo_stock_key(s)=demand.sku_key for update;
    exception when no_data_found or too_many_rows then raise exception 'Pickup stock unavailable' using errcode='PT409';end;
    if stock.quantity is null or stock.quantity<demand.qty then raise exception 'Pickup stock changed' using errcode='PT409';end if;
    perform public.pure_stock_command(gen_random_uuid(), jsonb_build_object('action','adjust','id',stock.id,'expected_version',stock.version,
      'mode','remove','quantity',demand.qty,'reason','Waterloo pickup reservation for '||new.id),'checkout:waterloo');
    insert into commerce_internal.waterloo_reservations(invoice_id,stock_id,sku_key,qty) values(new.id,stock.id,demand.sku_key,demand.qty);
  end loop;
  if not commerce_internal.waterloo_slot_valid(start_at,clock_timestamp()) then raise exception 'Pickup window expired' using errcode='PT409'; end if;
  return new;
end $$;

create trigger reserve_waterloo_pickup after insert on public.commerce_invoices for each row
when (new.request_data#>>'{checkout,delivery,shipping}'='pickup' or new.request_data ? 'pickup' or new.pricing ? 'pickup' or new.pricing#>>'{delivery,selection,shipping}'='pickup')
execute function commerce_internal.reserve_waterloo_order();

create function commerce_internal.release_waterloo_units(p_invoice uuid,p_stock uuid,p_qty integer,p_reason text) returns void
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare hold commerce_internal.waterloo_reservations%rowtype; stock public.pure_stock_items%rowtype;
begin
  select * into strict hold from commerce_internal.waterloo_reservations where invoice_id=p_invoice and stock_id=p_stock for update;
  if p_qty<1 or p_qty>hold.qty-hold.released_qty-hold.review_qty then raise exception 'Invalid pickup stock release' using errcode='PT409';end if;
  select * into strict stock from public.pure_stock_items where id=hold.stock_id for update;
  if stock.archived or stock.quantity is null or stock.location<>'Waterloo, ON' or commerce_internal.waterloo_stock_key(stock) is distinct from hold.sku_key then
    update commerce_internal.waterloo_reservations set review_qty=review_qty+p_qty where invoice_id=p_invoice and stock_id=p_stock;
    insert into public.commerce_events(invoice_id,action,actor,details) values(p_invoice,'pickup_stock_review','checkout:waterloo',jsonb_build_object('stock_id',p_stock,'quantity',p_qty,'reason',p_reason));
  else
    perform public.pure_stock_command(gen_random_uuid(), jsonb_build_object('action','adjust','id',stock.id,'expected_version',stock.version,
      'mode','add','quantity',p_qty,'reason',p_reason||' for '||p_invoice),'checkout:waterloo');
    update commerce_internal.waterloo_reservations set released_qty=released_qty+p_qty,
      released_at=case when released_qty+p_qty=qty then now() else released_at end where invoice_id=p_invoice and stock_id=p_stock;
  end if;
end $$;

create function commerce_internal.release_waterloo_order() returns trigger
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare hold record; spare_gift boolean:=new.status='paid'; n integer;
begin
  for hold in select * from commerce_internal.waterloo_reservations where invoice_id=new.id and qty>released_qty+review_qty
    and (not spare_gift or sku_key='bac-3-3-ml') order by sku_key collate "C" for update loop
    n:=case when spare_gift then 1 else hold.qty-hold.released_qty-hold.review_qty end;
    perform commerce_internal.release_waterloo_units(new.id,hold.stock_id,n,
      case when spare_gift then 'Unused conditional welcome gift' else 'Cancelled uncollected Waterloo pickup' end);
  end loop;
  return new;
end $$;

-- An earlier order can earn the first-order gift after this one was placed.
-- The existing BEFORE payment trigger has made the award decision by now.
create trigger release_unearned_waterloo_gift after update of status on public.commerce_invoices for each row
when (old.status='accepted' and new.status='paid' and new.pricing#>>'{pickup,location_id}'='waterloo'
  and new.pricing#>'{pickup,welcome_bac_reserved}'='true'::jsonb and new.pricing->'first_order_bac' is distinct from 'true'::jsonb)
execute function commerce_internal.release_waterloo_order();

create trigger release_waterloo_pickup after update of status on public.commerce_invoices for each row
when (new.pricing#>>'{pickup,location_id}'='waterloo' and ((old.status='accepted' and new.status='void' and old.paid_at is null)
   or (old.status in ('paid','processing') and new.status='refunded')))
execute function commerce_internal.release_waterloo_order();

create function public.commerce_place_local_pickup(p_data jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
begin
  if p_data#>>'{request,checkout,delivery,shipping}' is distinct from 'pickup' then raise exception 'Invalid pickup request' using errcode='22023';end if;
  if p_data->>'currency'='CAD' then return public.commerce_place_interac_checkout(p_data);end if;
  return public.commerce_place_checkout(p_data);
end $$;

revoke all on function commerce_internal.waterloo_stock_key(public.pure_stock_items), commerce_internal.waterloo_slot_valid(text,timestamptz),
  commerce_internal.reserve_waterloo_order(), commerce_internal.release_waterloo_units(uuid,uuid,integer,text), commerce_internal.release_waterloo_order(), commerce_internal.regular_delivery_quote(jsonb,text,integer)
  from public,anon,authenticated,service_role;
revoke all on commerce_internal.waterloo_reservations from public,anon,authenticated,service_role;
revoke all on function public.commerce_waterloo_availability(jsonb),public.commerce_place_local_pickup(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.commerce_waterloo_availability(jsonb),public.commerce_place_local_pickup(jsonb) to service_role;

-- Never release an offline transfer or unresolved provider charge on a timer.
create function commerce_internal.expire_waterloo_holds() returns integer
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare invoice record; completed integer:=0;
begin
  for invoice in
    select i.id,i.customer_id from public.commerce_invoices i
    where i.pricing#>>'{pickup,location_id}'='waterloo' and i.status='accepted' and i.paid_at is null
      and i.currency='USD' and i.expires_at<=now() and i.cancellation_requested_at is null
      and exists(select from public.commerce_gateway_accounts g where g.method_id=i.method_id)
      and not exists(select from public.commerce_receipts r where r.invoice_id=i.id and r.kind='payment')
      and not exists(select from public.commerce_gateway_attempts a where a.invoice_id=i.id and a.state<>'declined')
    order by i.expires_at,i.id limit 30 for update of i skip locked
  loop
    perform public.commerce_cancel_checkout(invoice.id,invoice.customer_id);
    insert into public.commerce_events(invoice_id,action,actor,details)
      values(invoice.id,'pickup_reservation_expired','checkout:waterloo','{}'::jsonb);
    completed:=completed+1;
  end loop;
  return completed;
end $$;
revoke all on function commerce_internal.expire_waterloo_holds() from public,anon,authenticated,service_role;
select cron.schedule('pure-expire-waterloo-pickup','*/10 * * * *','select commerce_internal.expire_waterloo_holds()');
