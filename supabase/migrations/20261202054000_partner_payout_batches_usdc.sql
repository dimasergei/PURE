begin;

-- Reserve and reconcile external payments. These functions cannot send funds.
create table public.commerce_partner_payout_preferences (
  partner_id uuid primary key references public.commerce_partners(customer_id),
  method text not null check (method in ('bank','usdc_polygon')),
  address text,
  terms_version text not null check (terms_version='partner-2026-12-v2'),
  authorized_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((method='bank' and address is null) or (method='usdc_polygon' and address is not null
    and address ~ '^0x[0-9a-f]{40}$' and address<>'0x0000000000000000000000000000000000000000'))
);
create table public.commerce_partner_payout_batches (
  id uuid primary key,
  partner_id uuid not null references public.commerce_partners(customer_id),
  status text not null default 'prepared' check (status in ('prepared','processing','paid','canceled')),
  version integer not null default 1 check (version>0),
  method text not null check (method in ('bank','usdc_polygon')),
  amount_cents integer not null check (amount_cents>=10000),
  currency text not null default 'USD' check (currency='USD'),
  destination jsonb not null check (jsonb_typeof(destination)='object'),
  encrypted_details text,
  sender_address text,
  token_address text,
  chain_id integer,
  proof jsonb,
  reference text,
  tx_hash text,
  log_index integer,
  created_at timestamptz not null default now(),
  processing_at timestamptz,
  paid_at timestamptz,
  canceled_at timestamptz,
  check ((method='bank' and encrypted_details is not null
    and sender_address is null and token_address is null and chain_id is null)
    or (method='usdc_polygon' and encrypted_details is null
      and sender_address is not null and sender_address ~ '^0x[0-9a-f]{40}$'
      and sender_address<>'0x0000000000000000000000000000000000000000'
      and token_address is not null and token_address='0x3c499c542cef5e3811e1192ce70d8cc03d5c3359'
      and chain_id is not null and chain_id=137
      and destination->>'address' is not null and destination->>'address' ~ '^0x[0-9a-f]{40}$'
      and destination->>'address'<>'0x0000000000000000000000000000000000000000'
      and destination->>'address'<>sender_address
      and destination->>'network' is not distinct from 'polygon'
      and destination->>'asset' is not distinct from 'USDC'
      and destination->>'chain_id' is not distinct from '137')),
  check (reference is null or length(reference) between 8 and 180),
  check (tx_hash is null or tx_hash ~ '^0x[0-9a-f]{64}$'),
  check (log_index is null or log_index>=0),
  check ((status='paid' and reference is not null and proof is not null and paid_at is not null)
    or (status<>'paid' and reference is null and proof is null and paid_at is null)),
  check (status not in ('processing','paid') or processing_at is not null),
  check ((status='canceled')=(canceled_at is not null))
);
create unique index commerce_partner_payout_one_active_idx
  on public.commerce_partner_payout_batches(partner_id) where status in ('prepared','processing');
create unique index commerce_partner_payout_chain_event_idx
  on public.commerce_partner_payout_batches(chain_id,tx_hash,log_index) where tx_hash is not null;
create index commerce_partner_payout_batch_history_idx
  on public.commerce_partner_payout_batches(partner_id,created_at desc);

-- Paid items stay reserved forever. Cancellation releases items without erasing
-- history. One earning can subsequently produce one separate reversal offset.
create table public.commerce_partner_payout_items (
  batch_id uuid not null references public.commerce_partner_payout_batches(id),
  commission_id uuid not null references public.commerce_partner_commissions(id),
  kind text not null check (kind in ('earning','offset')),
  amount_cents integer not null check (amount_cents>=0),
  released_at timestamptz,
  primary key (batch_id,commission_id,kind)
);
create unique index commerce_partner_payout_reserved_item_idx
  on public.commerce_partner_payout_items(commission_id,kind) where released_at is null;

alter table public.commerce_partner_payout_preferences enable row level security;
alter table public.commerce_partner_payout_batches enable row level security;
alter table public.commerce_partner_payout_items enable row level security;
revoke all on public.commerce_partner_payout_preferences,public.commerce_partner_payout_batches,
  public.commerce_partner_payout_items from public,anon,authenticated,service_role;
grant select,insert,update on public.commerce_partner_payout_preferences,
  public.commerce_partner_payout_batches,public.commerce_partner_payout_items to service_role;
-- New RPCs use the authenticated Node service role without owner elevation.
grant update(terms_version) on public.commerce_partners to service_role;
grant update(status,payout_reference,offset_payout_reference) on public.commerce_partner_commissions to service_role;
grant insert(id,partner_id,amount_cents,reference,actor) on public.commerce_partner_payouts to service_role;
grant insert(partner_id,action) on public.commerce_partner_settings_audit to service_role;
grant usage on sequence public.commerce_partner_settings_audit_id_seq to service_role;
grant usage on schema commerce_internal to service_role;

create function commerce_internal.partner_payout_batch_json(p_id uuid) returns jsonb
language sql stable security invoker set search_path=pg_catalog,pg_temp as $$
  select jsonb_build_object('id',b.id,'partner_id',b.partner_id,'status',b.status,'version',b.version,
    'method',b.method,'amount_cents',b.amount_cents,'currency',b.currency,'created_at',b.created_at,
    'processing_at',b.processing_at,'paid_at',b.paid_at,'canceled_at',b.canceled_at,
    'destination',b.destination,'sender_address',b.sender_address,'reference',b.reference,'tx_hash',b.tx_hash,
    'chain_id',b.chain_id,'token_address',b.token_address,
    'item_count',(select count(*) from public.commerce_partner_payout_items i where i.batch_id=b.id))
  from public.commerce_partner_payout_batches b where b.id=p_id;
$$;

create function public.commerce_partner_save_payout_preference(
  p_partner uuid,p_method text,p_address text,p_terms_version text,p_authorized boolean
) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare p public.commerce_partner_payout_preferences%rowtype; address_value text;
begin
  if p_partner is null or p_method is null or p_method not in ('bank','usdc_polygon')
    or p_terms_version is distinct from 'partner-2026-12-v2' or p_authorized is distinct from true then
    raise exception 'Accept the current payout terms and authorize the selected method' using errcode='22023';
  end if;
  address_value:=case when p_method='usdc_polygon' then lower(btrim(p_address)) else null end;
  if p_method='usdc_polygon' and (address_value is null or address_value !~ '^0x[0-9a-f]{40}$'
    or address_value='0x0000000000000000000000000000000000000000') then
    raise exception 'A valid Polygon receiving address is required' using errcode='22023';
  end if;
  perform 1 from public.commerce_partners where customer_id=p_partner and status='active' for update;
  if not found then raise exception 'Partner unavailable' using errcode='P0002'; end if;
  if p_method='bank' and not exists(select 1 from public.commerce_partner_banks where partner_id=p_partner) then
    raise exception 'Save bank details before selecting bank transfer' using errcode='22023';
  end if;
  insert into public.commerce_partner_payout_preferences(partner_id,method,address,terms_version,authorized_at)
    values(p_partner,p_method,address_value,p_terms_version,clock_timestamp())
    on conflict(partner_id) do update set method=excluded.method,address=excluded.address,
      terms_version=excluded.terms_version,authorized_at=excluded.authorized_at,updated_at=clock_timestamp()
    returning * into p;
  update public.commerce_partners set terms_version=p_terms_version where customer_id=p_partner;
  insert into public.commerce_partner_settings_audit(partner_id,action) values(p_partner,'payout_preference_'||p_method);
  return jsonb_build_object('method',p.method,'address',p.address,
    'network',case when p.method='usdc_polygon' then 'polygon' end,
    'chain_id',case when p.method='usdc_polygon' then 137 end,
    'asset',case when p.method='usdc_polygon' then 'USDC' end,
    'terms_version',p.terms_version,'authorized_at',p.authorized_at,'updated_at',p.updated_at);
end;
$$;

create function public.commerce_partner_payout_overview(p_partner uuid) returns jsonb
language sql stable security invoker set search_path=pg_catalog,pg_temp as $$
  select jsonb_build_object('preference',(
    select jsonb_build_object('method',p.method,'address',p.address,
      'network',case when p.method='usdc_polygon' then 'polygon' end,
      'chain_id',case when p.method='usdc_polygon' then 137 end,
      'asset',case when p.method='usdc_polygon' then 'USDC' end,
      'terms_version',p.terms_version,'authorized_at',p.authorized_at,'updated_at',p.updated_at)
    from public.commerce_partner_payout_preferences p where p.partner_id=p_partner
  ),'batches',coalesce((
    select jsonb_agg(commerce_internal.partner_payout_batch_json(b.id) order by b.created_at desc,b.id)
    from public.commerce_partner_payout_batches b where b.partner_id=p_partner
  ),'[]'::jsonb));
$$;

create function public.commerce_prepare_partner_payout(
  p_id uuid,p_partner uuid,p_method text,p_sender_address text
) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare
  prior public.commerce_partner_payout_batches%rowtype;
  preference public.commerce_partner_payout_preferences%rowtype;
  bank public.commerce_partner_banks%rowtype;
  net_amount bigint; destination_value jsonb; encrypted_value text; sender_value text;
begin
  if p_id is null or p_partner is null or p_method is null or p_method not in ('bank','usdc_polygon') then
    raise exception 'Invalid payout request' using errcode='22023';
  end if;
  sender_value:=case when p_method='usdc_polygon' then lower(btrim(p_sender_address)) else null end;
  if p_method='usdc_polygon' and (sender_value is null or sender_value !~ '^0x[0-9a-f]{40}$'
    or sender_value='0x0000000000000000000000000000000000000000') then
    raise exception 'The sending Polygon wallet is required' using errcode='22023';
  end if;
  perform 1 from public.commerce_partners where customer_id=p_partner and status='active' for update;
  if not found then raise exception 'Partner unavailable' using errcode='P0002'; end if;
  select * into prior from public.commerce_partner_payout_batches where id=p_id;
  if found then
    if prior.partner_id is distinct from p_partner or prior.method is distinct from p_method
      or prior.sender_address is distinct from sender_value then
      raise exception 'Payout request reference conflict' using errcode='23505';
    end if;
    return commerce_internal.partner_payout_batch_json(prior.id);
  end if;
  if exists(select 1 from public.commerce_partner_payouts where id=p_id) then
    raise exception 'Payout request reference conflict' using errcode='23505';
  end if;
  if exists(select 1 from public.commerce_partner_payout_batches
    where partner_id=p_partner and status in ('prepared','processing')) then
    raise exception 'Finish or cancel the existing payout first' using errcode='PT409';
  end if;
  select * into preference from public.commerce_partner_payout_preferences where partner_id=p_partner;
  if found and preference.method is distinct from p_method then
    raise exception 'The partner selected a different payout method' using errcode='PT409';
  end if;
  if p_method='usdc_polygon' then
    if preference.partner_id is null or preference.method is distinct from 'usdc_polygon'
      or preference.terms_version is distinct from 'partner-2026-12-v2' then
      raise exception 'The partner must authorize crypto payouts first' using errcode='22023';
    end if;
    if sender_value=preference.address then raise exception 'Sending and receiving wallets must differ' using errcode='22023'; end if;
    destination_value:=jsonb_build_object('address',preference.address,'network','polygon','chain_id',137,'asset','USDC');
  else
    select * into bank from public.commerce_partner_banks where partner_id=p_partner;
    if not found then raise exception 'Bank details are missing' using errcode='22023'; end if;
    destination_value:=jsonb_build_object('bank_name',bank.bank_name,'account_type',bank.account_type,'country',bank.country,'last4',bank.last4);
    encrypted_value:=bank.encrypted_details;
  end if;
  perform public.commerce_refresh_partner(p_partner);
  perform c.id from public.commerce_partner_commissions c where c.partner_id=p_partner and
    ((c.status='eligible' and c.payout_reference is null and c.eligible_at<=now()
      and exists(select 1 from public.commerce_invoices v where v.id=c.invoice_id and v.status='delivered'))
    or (c.status='reversed' and c.payout_reference is not null and c.offset_payout_reference is null))
    order by c.id for update;
  select coalesce(sum(case when c.status='eligible' then c.amount_cents::bigint else -c.amount_cents::bigint end),0)
    into net_amount from public.commerce_partner_commissions c where c.partner_id=p_partner and
    ((c.status='eligible' and c.payout_reference is null and c.eligible_at<=now()
      and exists(select 1 from public.commerce_invoices v where v.id=c.invoice_id and v.status='delivered'))
    or (c.status='reversed' and c.payout_reference is not null and c.offset_payout_reference is null));
  if net_amount<10000 or net_amount>2147483647 then
    raise exception 'Eligible payout must be at least US$100 and within the ledger limit' using errcode='22023';
  end if;
  insert into public.commerce_partner_payout_batches(id,partner_id,method,amount_cents,destination,
    encrypted_details,sender_address,token_address,chain_id)
    values(p_id,p_partner,p_method,net_amount::integer,destination_value,encrypted_value,sender_value,
      case when p_method='usdc_polygon' then '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359' end,
      case when p_method='usdc_polygon' then 137 end);
  insert into public.commerce_partner_payout_items(batch_id,commission_id,kind,amount_cents)
    select p_id,c.id,case when c.status='eligible' then 'earning' else 'offset' end,c.amount_cents
    from public.commerce_partner_commissions c where c.partner_id=p_partner and
    ((c.status='eligible' and c.payout_reference is null and c.eligible_at<=now()
      and exists(select 1 from public.commerce_invoices v where v.id=c.invoice_id and v.status='delivered'))
    or (c.status='reversed' and c.payout_reference is not null and c.offset_payout_reference is null));
  insert into public.commerce_partner_settings_audit(partner_id,action) values(p_partner,'payout_prepared_'||p_method);
  return commerce_internal.partner_payout_batch_json(p_id);
end;
$$;

create function public.commerce_start_partner_payout(p_id uuid,p_version integer) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare b public.commerce_partner_payout_batches%rowtype; partner uuid; net_amount bigint;
begin
  if p_id is null or p_version is null or p_version<1 then raise exception 'Invalid payout version' using errcode='22023'; end if;
  select partner_id into partner from public.commerce_partner_payout_batches where id=p_id;
  if not found then raise exception 'Payout unavailable' using errcode='P0002'; end if;
  perform 1 from public.commerce_partners where customer_id=partner and status='active' for update;
  if not found then raise exception 'Partner unavailable' using errcode='P0002'; end if;
  select * into b from public.commerce_partner_payout_batches where id=p_id for update;
  if b.status='processing' and p_version in (b.version,b.version-1) then
    return commerce_internal.partner_payout_batch_json(p_id);
  end if;
  if b.status<>'prepared' or b.version<>p_version then
    raise exception 'Payout changed; refresh before sending' using errcode='PT409';
  end if;
  if b.method='usdc_polygon' and not exists(select 1 from public.commerce_partner_payout_preferences p
    where p.partner_id=partner and p.method='usdc_polygon' and p.address=b.destination->>'address'
      and p.terms_version='partner-2026-12-v2') then
    raise exception 'Payout destination changed; cancel and prepare again' using errcode='PT409';
  end if;
  if b.method='bank' and (not exists(select 1 from public.commerce_partner_banks k
      where k.partner_id=partner and k.encrypted_details=b.encrypted_details)
    or exists(select 1 from public.commerce_partner_payout_preferences p where p.partner_id=partner and p.method<>'bank')) then
    raise exception 'Payout destination changed; cancel and prepare again' using errcode='PT409';
  end if;
  perform c.id from public.commerce_partner_commissions c
    join public.commerce_partner_payout_items i on i.commission_id=c.id
    where i.batch_id=p_id and i.released_at is null order by c.id for update of c;
  if exists(select 1 from public.commerce_partner_payout_items i
    join public.commerce_partner_commissions c on c.id=i.commission_id
    where i.batch_id=p_id and (i.released_at is not null or c.partner_id<>partner or c.amount_cents<>i.amount_cents
      or (i.kind='earning' and (c.status<>'eligible' or c.payout_reference is not null
        or c.eligible_at is null or c.eligible_at>now()
        or not exists(select 1 from public.commerce_invoices v where v.id=c.invoice_id and v.status='delivered')))
      or (i.kind='offset' and (c.status<>'reversed' or c.payout_reference is null or c.offset_payout_reference is not null)))) then
    raise exception 'Payout eligibility changed; cancel and prepare again' using errcode='PT409';
  end if;
  -- New earnings can wait; a new debt cannot be ignored before money is sent.
  if exists(select 1 from public.commerce_partner_commissions c where c.partner_id=partner
    and c.status='reversed' and c.payout_reference is not null and c.offset_payout_reference is null
    and not exists(select 1 from public.commerce_partner_payout_items i
      where i.batch_id=p_id and i.commission_id=c.id and i.kind='offset' and i.released_at is null)) then
    raise exception 'A new reversal changes this payout; cancel and prepare again' using errcode='PT409';
  end if;
  select sum(case when kind='earning' then amount_cents::bigint else -amount_cents::bigint end)
    into net_amount from public.commerce_partner_payout_items where batch_id=p_id and released_at is null;
  if net_amount is distinct from b.amount_cents::bigint then raise exception 'Payout snapshot changed' using errcode='PT409'; end if;
  update public.commerce_partner_payout_batches set status='processing',processing_at=clock_timestamp(),version=version+1 where id=p_id;
  insert into public.commerce_partner_settings_audit(partner_id,action) values(partner,'payout_processing_started');
  return commerce_internal.partner_payout_batch_json(p_id);
end;
$$;

create function public.commerce_cancel_partner_payout(p_id uuid,p_version integer,p_no_funds_sent boolean) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare b public.commerce_partner_payout_batches%rowtype; partner uuid;
begin
  if p_id is null or p_version is null or p_version<1 or p_no_funds_sent is distinct from true then
    raise exception 'Confirm that no funds were sent before canceling' using errcode='22023';
  end if;
  select partner_id into partner from public.commerce_partner_payout_batches where id=p_id;
  if not found then raise exception 'Payout unavailable' using errcode='P0002'; end if;
  perform 1 from public.commerce_partners where customer_id=partner for update;
  select * into b from public.commerce_partner_payout_batches where id=p_id for update;
  if b.status='canceled' and p_version in (b.version,b.version-1) then return commerce_internal.partner_payout_batch_json(p_id); end if;
  if b.status not in ('prepared','processing') or b.version<>p_version then
    raise exception 'Payout changed; it cannot be canceled' using errcode='PT409';
  end if;
  update public.commerce_partner_payout_items set released_at=clock_timestamp() where batch_id=p_id and released_at is null;
  update public.commerce_partner_payout_batches set status='canceled',canceled_at=clock_timestamp(),version=version+1 where id=p_id;
  insert into public.commerce_partner_settings_audit(partner_id,action) values(partner,'payout_canceled_no_funds_sent');
  return commerce_internal.partner_payout_batch_json(p_id);
end;
$$;

create function public.commerce_complete_partner_payout(
  p_id uuid,p_version integer,p_reference text,p_proof jsonb,p_actor text
) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare
  b public.commerce_partner_payout_batches%rowtype; partner uuid; reference_value text;
  tx_value text; log_value integer; block_time timestamptz; verified_time timestamptz;
begin
  reference_value:=btrim(p_reference);
  if p_id is null or p_version is null or p_version<1 or reference_value is null
    or length(reference_value) not between 8 and 180 or p_actor is null or length(btrim(p_actor)) not between 8 and 180
    or jsonb_typeof(p_proof) is distinct from 'object' or octet_length(p_proof::text)>10000 then
    raise exception 'Invalid payout evidence' using errcode='22023';
  end if;
  select partner_id into partner from public.commerce_partner_payout_batches where id=p_id;
  if not found then raise exception 'Payout unavailable' using errcode='P0002'; end if;
  -- A later suspension or refund must not block recording a payment already sent.
  perform 1 from public.commerce_partners where customer_id=partner for update;
  select * into b from public.commerce_partner_payout_batches where id=p_id for update;
  if b.status not in ('processing','paid') then
    raise exception 'Start the payout before recording payment' using errcode='PT409';
  end if;
  if b.method='bank' then
    if p_proof->>'type' is distinct from 'bank_manual' or p_proof->'funds_sent' is distinct from 'true'::jsonb then
      raise exception 'Confirm the completed external bank transfer' using errcode='22023';
    end if;
  else
    tx_value:=lower(p_proof->>'tx_hash');
    if p_proof->>'type' is distinct from 'usdc_polygon_transfer'
      or p_proof->>'chain_id' is distinct from '137'
      or lower(p_proof->>'token_address') is distinct from b.token_address
      or lower(p_proof->>'from_address') is distinct from b.sender_address
      or lower(p_proof->>'to_address') is distinct from b.destination->>'address'
      or tx_value is null or tx_value !~ '^0x[0-9a-f]{64}$'
      or coalesce(p_proof->>'log_index','') !~ '^[0-9]{1,10}$'
      or coalesce(p_proof->>'amount_units','') !~ '^[0-9]{1,20}$'
      or coalesce(p_proof->>'block_number','') !~ '^[0-9]{1,16}$'
      or coalesce(p_proof->>'finalized_block_number','') !~ '^[0-9]{1,16}$'
      or coalesce(lower(p_proof->>'block_hash'),'') !~ '^0x[0-9a-f]{64}$'
      or p_proof->>'block_timestamp' is null or p_proof->>'verified_at' is null then
      raise exception 'Incomplete or mismatched Polygon USDC proof' using errcode='22023';
    end if;
    if (p_proof->>'log_index')::bigint>2147483647
      or (p_proof->>'amount_units')::numeric is distinct from (b.amount_cents::bigint*10000)::numeric
      or (p_proof->>'block_number')::bigint>(p_proof->>'finalized_block_number')::bigint then
      raise exception 'Polygon transfer amount or finality does not match' using errcode='22023';
    end if;
    log_value:=(p_proof->>'log_index')::integer;
    begin
      block_time:=(p_proof->>'block_timestamp')::timestamptz;
      verified_time:=(p_proof->>'verified_at')::timestamptz;
    exception when invalid_datetime_format or datetime_field_overflow then
      raise exception 'Invalid Polygon verification timestamp' using errcode='22023';
    end;
    if not isfinite(block_time) or not isfinite(verified_time)
      or block_time<date_trunc('second',b.processing_at) or verified_time<block_time
      or verified_time>clock_timestamp()+interval '5 minutes'
      or reference_value is distinct from 'polygon:'||tx_value||':'||log_value::text then
      raise exception 'Polygon transaction does not match this payout window' using errcode='22023';
    end if;
  end if;
  if b.status='paid' then
    if p_version not in (b.version,b.version-1) or b.reference is distinct from reference_value
      or b.tx_hash is distinct from tx_value or b.log_index is distinct from log_value then
      raise exception 'Payout was already recorded with different evidence' using errcode='23505';
    end if;
    return commerce_internal.partner_payout_batch_json(p_id);
  end if;
  if b.version<>p_version then raise exception 'Payout version changed' using errcode='PT409'; end if;
  if exists(select 1 from public.commerce_partner_payout_items i
    join public.commerce_partner_commissions c on c.id=i.commission_id
    where i.batch_id=p_id and (i.released_at is not null or c.partner_id<>partner
      or (i.kind='earning' and c.payout_reference is not null)
      or (i.kind='offset' and c.offset_payout_reference is not null))) then
    raise exception 'A reserved commission was already settled' using errcode='PT409';
  end if;
  insert into public.commerce_partner_payouts(id,partner_id,amount_cents,reference,actor)
    values(b.id,partner,b.amount_cents,reference_value,btrim(p_actor));
  -- Only frozen IDs are settled. An earning reversed after processing started
  -- retains reversed status and gains a payout reference, creating a future debt.
  update public.commerce_partner_commissions c
    set status=case when c.status='reversed' then 'reversed' else 'paid' end,payout_reference=reference_value
    from public.commerce_partner_payout_items i
    where i.batch_id=p_id and i.commission_id=c.id and i.kind='earning' and i.released_at is null;
  update public.commerce_partner_commissions c set offset_payout_reference=reference_value
    from public.commerce_partner_payout_items i
    where i.batch_id=p_id and i.commission_id=c.id and i.kind='offset' and i.released_at is null;
  update public.commerce_partner_payout_batches set status='paid',version=version+1,
    paid_at=clock_timestamp(),reference=reference_value,proof=p_proof,tx_hash=tx_value,log_index=log_value where id=p_id;
  insert into public.commerce_partner_settings_audit(partner_id,action) values(partner,'payout_recorded_'||b.method);
  return commerce_internal.partner_payout_batch_json(p_id);
end;
$$;

create function public.commerce_partner_read_payout_bank(p_id uuid) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare b public.commerce_partner_payout_batches%rowtype;
begin
  select * into b from public.commerce_partner_payout_batches where id=p_id and method='bank' and status<>'canceled';
  if not found then raise exception 'Bank payout unavailable' using errcode='P0002'; end if;
  insert into public.commerce_partner_settings_audit(partner_id,action) values(b.partner_id,'admin_bank_details_read');
  return jsonb_build_object('partner_id',b.partner_id,'encrypted_details',b.encrypted_details);
end;
$$;

-- Cached v1 enrollment forms remain compatible during the rolling deployment;
-- selecting crypto nevertheless requires explicit acceptance of v2 above.
create or replace function public.commerce_join_partner(p_customer uuid,p_code text,p_terms text) returns jsonb
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare p public.commerce_partners%rowtype;
begin
  if p_customer is null or p_code is null or p_code !~ '^[A-Z0-9][A-Z0-9_-]{2,23}$'
    or p_code in ('BOGO','ADMIN','ALTAPURE','ALTAPURELABS','SUPPORT','GOLD','PLATINUM')
    or p_terms is null or p_terms not in ('partner-2026-11-v1','partner-2026-12-v2') then
    raise exception 'Invalid enrollment' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_customer::text,61));
  select * into p from public.commerce_partners where customer_id=p_customer;
  if not found then
    insert into public.commerce_partners(customer_id,code,terms_version) values(p_customer,p_code,p_terms) returning * into p;
    insert into public.commerce_partner_codes(code,partner_id) values(p_code,p_customer);
  end if;
  return jsonb_build_object('code',p.code,'status',p.status,'created_at',p.created_at);
end;
$$;

-- Preserve old payment reconciliation, but never consume an active reservation.
create or replace function public.commerce_record_partner_payout(
  p_id uuid,p_partner uuid,p_amount integer,p_reference text,p_actor text
) returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare prior public.commerce_partner_payouts%rowtype; available integer;
begin
  if p_id is null or p_partner is null or p_amount is null or p_amount<10000
    or p_reference is null or length(trim(p_reference))<8 or length(p_reference)>180
    or p_actor is null or length(p_actor)<8 then raise exception 'Invalid payout record' using errcode='22023'; end if;
  perform 1 from public.commerce_partners where customer_id=p_partner and status='active' for update;
  if not found then raise exception 'Partner unavailable' using errcode='P0002'; end if;
  select * into prior from public.commerce_partner_payouts where id=p_id;
  if found then
    if prior.partner_id<>p_partner or prior.amount_cents<>p_amount or prior.reference<>p_reference then
      raise exception 'Payout reference conflict' using errcode='23505';
    end if;
    return jsonb_build_object('id',prior.id,'replayed',true);
  end if;
  if exists(select 1 from public.commerce_partner_payout_batches where id=p_id
    or (partner_id=p_partner and status in ('prepared','processing'))) then
    raise exception 'Use the prepared payout to record this payment' using errcode='PT409';
  end if;
  perform public.commerce_refresh_partner(p_partner);
  select (public.commerce_partner_summary(p_partner)->>'eligible_cents')::integer into available;
  if available<>p_amount then raise exception 'Payout balance changed' using errcode='PT409'; end if;
  insert into public.commerce_partner_payouts(id,partner_id,amount_cents,reference,actor) values(p_id,p_partner,p_amount,p_reference,p_actor);
  update public.commerce_partner_commissions set status='paid',payout_reference=p_reference where partner_id=p_partner and status='eligible';
  update public.commerce_partner_commissions set offset_payout_reference=p_reference
    where partner_id=p_partner and status='reversed' and payout_reference is not null and offset_payout_reference is null;
  return jsonb_build_object('id',p_id,'replayed',false,'amount_cents',p_amount);
end;
$$;

revoke all on function commerce_internal.partner_payout_batch_json(uuid),
  public.commerce_partner_save_payout_preference(uuid,text,text,text,boolean),
  public.commerce_partner_payout_overview(uuid),public.commerce_prepare_partner_payout(uuid,uuid,text,text),
  public.commerce_start_partner_payout(uuid,integer),public.commerce_cancel_partner_payout(uuid,integer,boolean),
  public.commerce_complete_partner_payout(uuid,integer,text,jsonb,text),public.commerce_partner_read_payout_bank(uuid),
  public.commerce_join_partner(uuid,text,text),public.commerce_record_partner_payout(uuid,uuid,integer,text,text)
  from public,anon,authenticated;
grant execute on function commerce_internal.partner_payout_batch_json(uuid),
  public.commerce_partner_save_payout_preference(uuid,text,text,text,boolean),
  public.commerce_partner_payout_overview(uuid),public.commerce_prepare_partner_payout(uuid,uuid,text,text),
  public.commerce_start_partner_payout(uuid,integer),public.commerce_cancel_partner_payout(uuid,integer,boolean),
  public.commerce_complete_partner_payout(uuid,integer,text,jsonb,text),public.commerce_partner_read_payout_bank(uuid),
  public.commerce_join_partner(uuid,text,text),public.commerce_record_partner_payout(uuid,uuid,integer,text,text)
  to service_role;

commit;
