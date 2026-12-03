begin;

create function commerce_internal.is_local_pickup(o public.commerce_invoices)
returns boolean language sql immutable set search_path=pg_catalog as $$
  select coalesce(o.pricing #>> '{pickup,location_id}' = 'waterloo',false)
     or coalesce(o.request_data #>> '{pickup,location_id}' = 'waterloo',false)
     or coalesce(o.request_data #>> '{checkout,delivery,shipping}' = 'pickup',false)
$$;
revoke all on function commerce_internal.is_local_pickup(public.commerce_invoices) from public,anon,authenticated,service_role;

-- Protect stored postage, including callers using older service code or stale quotes.
create function commerce_internal.block_local_pickup_postage() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
begin
  if new.source='commerce' and new.status in ('quoted','purchasing') and exists(
    select 1 from public.commerce_invoices i where i.id=new.order_id and commerce_internal.is_local_pickup(i)
  ) then raise exception 'Local pickup cannot use carrier postage' using errcode='PT409'; end if;
  return new;
end $$;
create trigger local_pickup_postage before insert or update of status on public.admin_shipping_labels
  for each row execute function commerce_internal.block_local_pickup_postage();
revoke all on function commerce_internal.block_local_pickup_postage() from public,anon,authenticated,service_role;

-- Existing shipment endpoints and old clients cannot invent a carrier handoff.
create function commerce_internal.guard_local_pickup_shipment() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
begin
  if (new.status='shipped' or nullif(new.tracking_number,'') is not null or nullif(new.tracking_carrier,'') is not null) then
    if tg_table_name='commerce_invoices' then
      if commerce_internal.is_local_pickup(new) then
        raise exception 'Local pickup cannot be marked shipped' using errcode='PT409';
      end if;
    elsif exists(select 1 from public.commerce_invoices i where i.id=new.invoice_id and commerce_internal.is_local_pickup(i)) then
      raise exception 'Local pickup items cannot be marked shipped' using errcode='PT409';
    end if;
  end if;
  return new;
end $$;
create trigger local_pickup_order_shipment before update of status,tracking_carrier,tracking_number on public.commerce_invoices
  for each row execute function commerce_internal.guard_local_pickup_shipment();
create trigger local_pickup_item_shipment before update of status,tracking_carrier,tracking_number on public.commerce_fulfillment_items
  for each row execute function commerce_internal.guard_local_pickup_shipment();
revoke all on function commerce_internal.guard_local_pickup_shipment() from public,anon,authenticated,service_role;

create function public.commerce_complete_local_pickup(p_invoice uuid,p_version integer,p_note text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare
  o public.commerce_invoices;
  job public.commerce_supplier_jobs;
  audit_note text:=btrim(p_note);
begin
  if audit_note is null or length(audit_note) not between 8 and 1000 then
    raise exception 'A collection note is required' using errcode='22023';
  end if;
  -- Same lock order as postage and normal fulfillment operations.
  select * into job from public.commerce_supplier_jobs where invoice_id=p_invoice for update;
  select * into o from public.commerce_invoices where id=p_invoice for update;
  if o.id is null or o.kind<>'goods' or not commerce_internal.is_local_pickup(o)
     or o.status not in ('paid','processing') or o.cancellation_status is not null then
    raise exception 'A paid local pickup order awaiting collection is required' using errcode='PT409';
  end if;
  if o.version is distinct from p_version then raise exception 'Order changed' using errcode='PT409'; end if;
  if job.lease_until>now() or job.supplier_id is not null or job.payload is not null then
    raise exception 'Review the active supplier job before collection' using errcode='PT409';
  end if;

  perform commerce_internal.fulfillment_seed(p_invoice);
  perform 1 from public.commerce_fulfillment_items where invoice_id=p_invoice order by variant_key for update;
  if not found or exists(select 1 from public.commerce_fulfillment_items where invoice_id=p_invoice
      and (route<>'manual' or status not in ('pending','ordered') or tracking_carrier<>'' or tracking_number<>'')) then
    raise exception 'Review the pickup allocations before collection' using errcode='PT409';
  end if;
  update public.commerce_fulfillment_items set status='delivered',note=audit_note,
    version=version+1,updated_at=now() where invoice_id=p_invoice;
  update public.commerce_invoices set status='delivered',fulfillment_note=audit_note,
    version=version+1,updated_at=now() where id=p_invoice;
  insert into public.commerce_events(invoice_id,action,actor,details) values
    (p_invoice,'status_changed','admin:local-pickup',jsonb_build_object('from',o.status,'to','delivered','fulfillment','pickup','note',audit_note));
  return jsonb_build_object('id',p_invoice,'status','delivered','version',o.version+1);
end $$;
revoke all on function public.commerce_complete_local_pickup(uuid,integer,text) from public,anon,authenticated,service_role;
grant execute on function public.commerce_complete_local_pickup(uuid,integer,text) to service_role;
commit;
