-- PURE Studio Operator, release 1. No automatic business writes.
-- The only application entry point is public.pure_operator_rpc. Existing
-- storefront and legacy Studio grants are intentionally unchanged.
create schema pure_operator;
revoke all on schema pure_operator from public, anon, authenticated;
grant usage on schema pure_operator to service_role;

create table pure_operator.personas (
 id uuid primary key default gen_random_uuid(), version text not null unique check(length(version) between 1 and 120),
 rules text not null check(length(rules) between 1 and 64000), active boolean not null default false,
 created_at timestamptz not null default now()
);
create unique index operator_one_active_persona on pure_operator.personas(active) where active;
create table pure_operator.agent_runs (
 id uuid primary key default gen_random_uuid(), owner_hash text not null references pure_admin.accounts(owner_hash),
 job_id text not null check(job_id ~ '^[a-z][a-z0-9-]{0,79}$'),
 tier text not null check(tier in ('T0','T1','T2','T3','T4')), model text,
 escalated_from text check(escalated_from in ('T0','T1','T2','T3','T4')),
 status text not null default 'queued' check(status in ('queued','running','completed','waiting_approval','failed','capped','lint_dead','cancelled')),
 cost_usd numeric(18,8) not null default 0 check(cost_usd >= 0),
 reserved_usd numeric(18,8) not null default 0 check(reserved_usd >= 0),
 cost_basis text not null default 'usage' check(cost_basis in ('usage','reservation')),
 hops int not null default 0 check(hops between 0 and 8), lint_fails int not null default 0 check(lint_fails >= 0),
 snapshot_json jsonb not null default '{}' check(jsonb_typeof(snapshot_json)='object' and pg_column_size(snapshot_json)<=131072),
 request_json jsonb not null check(jsonb_typeof(request_json)='object' and pg_column_size(request_json)<=131072),
 output text not null default '' check(length(output)<=64000), reason text,
 persona_version text references pure_operator.personas(version),
 max_writes int not null default 1 check(max_writes between 0 and 50), write_count int not null default 0 check(write_count>=0 and write_count<=max_writes),
 cancel_requested boolean not null default false, worker_id uuid, lease_token uuid, lease_until timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), finished_at timestamptz
);
create index operator_runs_owner_created on pure_operator.agent_runs(owner_hash,created_at desc,id);
create index operator_runs_thread_created on pure_operator.agent_runs(owner_hash,(snapshot_json#>>'{context,thread_id}'),created_at desc,id);
create index operator_runs_active on pure_operator.agent_runs(owner_hash,status,lease_until) where status in ('queued','running');
create table pure_operator.agent_steps (
 id uuid primary key default gen_random_uuid(), run_id uuid not null references pure_operator.agent_runs(id), seq int not null,
 kind text not null default 'tool' check(kind in ('model','tool')), tool text not null check(length(tool) between 1 and 160),
 args_json jsonb not null default '{}' check(pg_column_size(args_json)<=65536),
 result_json jsonb not null default 'null' check(pg_column_size(result_json)<=131072), ok boolean, ms int not null default 0 check(ms>=0),
 usage_json jsonb not null default 'null' check(pg_column_size(usage_json)<=16384),
 reserved_usd numeric(18,8) not null default 0 check(reserved_usd>=0), actual_usd numeric(18,8) check(actual_usd>=0),
 read_target text, read_value jsonb, started_at timestamptz not null default now(), finished_at timestamptz,
 unique(run_id,seq), check((read_target is null)=(read_value is null)),
 check(read_target is null or (kind='tool' and ok is true))
);
create table pure_operator.approvals (
 id uuid primary key default gen_random_uuid(), run_id uuid not null references pure_operator.agent_runs(id),
 tool text not null check(length(tool) between 1 and 160), target text not null check(length(target) between 1 and 500),
 before_json jsonb not null, after_json jsonb not null,
 payload_json jsonb not null check(jsonb_typeof(payload_json)='object' and pg_column_size(payload_json)<=65536),
 expected_effect text not null check(length(btrim(expected_effect)) between 1 and 4000),
 rollback_json jsonb not null check(jsonb_typeof(rollback_json)='object' and rollback_json<>'{}'::jsonb and pg_column_size(rollback_json)<=65536),
 idem_key text not null unique check(length(idem_key) between 1 and 200),
 read_step_id uuid not null references pure_operator.agent_steps(id),
 status text not null default 'pending' check(status in ('pending','executing','approved','rejected','uncertain','rolling_back','rolled_back','rollback_uncertain','cancelled','stale','failed')),
 decided_by text, decided_at timestamptz, decision_id uuid, claim_token uuid, claimed_at timestamptz,
 rollback_token_hash text check(rollback_token_hash ~ '^[a-f0-9]{64}$'),
 result_json jsonb not null default 'null', reason text,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index operator_approvals_queue on pure_operator.approvals(status,created_at,id);
create index operator_approvals_run on pure_operator.approvals(run_id,status);
create table pure_operator.tool_audit (
 id uuid primary key default gen_random_uuid(), run_id uuid not null references pure_operator.agent_runs(id),
 step_id uuid references pure_operator.agent_steps(id), approval_id uuid references pure_operator.approvals(id),
 tool text not null, write boolean not null,
 before_json jsonb not null default 'null', after_json jsonb not null default 'null',
 expected_effect text, rollback_json jsonb, idem_key text,
 phase text not null check(phase in ('read','execute','rollback')), receipt_json jsonb not null default 'null',
 created_at timestamptz not null default now(), unique(approval_id,phase),
 check(not write or (approval_id is not null and expected_effect is not null and length(btrim(expected_effect))>0 and rollback_json is not null and jsonb_typeof(rollback_json)='object' and rollback_json<>'{}'::jsonb and idem_key is not null and length(idem_key)>0))
);
create unique index operator_audit_write_idem on pure_operator.tool_audit(idem_key) where write;
create table pure_operator.queue_state (
 owner_hash text primary key references pure_admin.accounts(owner_hash), halted boolean not null default false,
 reason text, decision_id uuid, updated_at timestamptz not null default now()
);
create table pure_operator.webhook_receipts (
 id uuid primary key default gen_random_uuid(), provider text not null check(provider in ('stripe','shippo')),
 event_id text not null check(length(event_id) between 1 and 240), digest text not null check(digest ~ '^[a-f0-9]{64}$'),
 payload_json jsonb not null check(jsonb_typeof(payload_json)='object' and pg_column_size(payload_json)<=131072),
 owner_hash text not null references pure_admin.accounts(owner_hash), created_at timestamptz not null default now(), unique(provider,event_id)
);
-- Manual stock is deliberately independent of the catalog. Only an explicitly
-- verified link permits sales to be attributed to a stock row. No inferred SKU joins.
create table pure_operator.stock_variant_links (
 stock_item_id uuid primary key references public.pure_stock_items(id), variant_key text not null unique,
 legacy_product_id text, legacy_variant_size text,
 confirmed_by text not null references pure_admin.accounts(owner_hash), confirmed_at timestamptz not null default now(),
 check(length(variant_key) between 3 and 240),
 check((legacy_product_id is null)=(legacy_variant_size is null))
);

create view pure_operator.v_stock_cover with (security_invoker=true) as
with commerce_demand as (
 select f.variant_key, sum((f.item->>'qty')::numeric) as units
 from public.commerce_fulfillment_items f join public.commerce_invoices i on i.id=f.invoice_id
 where i.paid_at>=now()-interval '14 days' and i.paid_at<=now()
 and i.status in ('paid','processing','shipped','delivered') and (f.item->>'qty') ~ '^[1-9][0-9]{0,8}$'
 group by f.variant_key
), legacy_demand as (
 select l.stock_item_id,sum(oi.quantity)::numeric as units
 from pure_operator.stock_variant_links l
 join public.store_order_items oi on oi.product_id=l.legacy_product_id and oi.variant_size=l.legacy_variant_size
 join public.store_orders o on o.id=oi.order_id
 where o.payment_status='paid' and o.paid_at>=now()-interval '14 days' and o.paid_at<=now()
 group by l.stock_item_id
), demand as (
 select s.id,s.sku,s.product_name,s.strength,s.quantity::numeric as on_hand,s.minimum,s.unit_cost,s.currency,s.version,
 l.variant_key,case when l.stock_item_id is null then null else (coalesce(c.units,0)+coalesce(d.units,0))/14.0 end as avg_daily_units_14d
 from public.pure_stock_items s left join pure_operator.stock_variant_links l on l.stock_item_id=s.id
 left join commerce_demand c on c.variant_key=l.variant_key left join legacy_demand d on d.stock_item_id=s.id where not s.archived
)
select *,on_hand/nullif(avg_daily_units_14d,0) as stock_cover_days from demand;

alter table pure_operator.personas enable row level security;
alter table pure_operator.agent_runs enable row level security;
alter table pure_operator.agent_steps enable row level security;
alter table pure_operator.approvals enable row level security;
alter table pure_operator.tool_audit enable row level security;
alter table pure_operator.queue_state enable row level security;
alter table pure_operator.webhook_receipts enable row level security;
alter table pure_operator.stock_variant_links enable row level security;
revoke all on all tables in schema pure_operator from public,anon,authenticated,service_role;
revoke all on all sequences in schema pure_operator from public,anon,authenticated,service_role;

create function pure_operator.audit_immutable() returns trigger language plpgsql
set search_path=pg_catalog,pg_temp as $$begin raise exception using errcode='42501',message='Operator audit is append-only';end;$$;
create trigger operator_audit_append_only before update or delete on pure_operator.tool_audit for each row execute function pure_operator.audit_immutable();

create function pure_operator.assert_actor(p_actor text) returns void language plpgsql security definer
set search_path=pg_catalog,pg_temp as $$
declare role_claim text;
begin
 role_claim:=coalesce(nullif(current_setting('request.jwt.claim.role',true),''),nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'role','');
 if role_claim<>'service_role' or p_actor is null or p_actor!~'^[a-f0-9]{64}$' then raise exception using errcode='42501',message='Server ADMIN RPC only';end if;
 perform 1 from pure_admin.accounts where owner_hash=p_actor and active and role='ADMIN' for share;
 if not found then raise exception using errcode='42501',message='Active ADMIN required';end if;
end;$$;
create function pure_operator.run_json(p_id uuid) returns jsonb language sql stable security invoker
set search_path=pg_catalog,pg_temp as $$
 select to_jsonb(r)-array['owner_hash','worker_id','lease_token','lease_until','request_json'] from pure_operator.agent_runs r where r.id=p_id;
$$;
create function pure_operator.approval_json(p_id uuid) returns jsonb language sql stable security invoker
set search_path=pg_catalog,pg_temp as $$
 select (to_jsonb(a)-array['claim_token','rollback_token_hash'])||jsonb_build_object('rollback_available',a.status='approved' and a.rollback_token_hash is not null)
 from pure_operator.approvals a where a.id=p_id;
$$;
create function pure_operator.complete_decided_run(p_id uuid) returns void language sql security invoker
set search_path=pg_catalog,pg_temp as $$
 -- Called while the originating run is locked, inside the decision transaction.
 -- Unconfirmed provider effects stay unresolved; stopped runs never reopen.
 update pure_operator.agent_runs r set status='completed',finished_at=now(),updated_at=now()
 where r.id=p_id and r.status='waiting_approval' and not r.cancel_requested
 and not exists(select 1 from pure_operator.approvals a where a.run_id=p_id
  and a.status in ('pending','executing','uncertain','rolling_back','rollback_uncertain'));
$$;
create function pure_operator.queue_json(p_actor text) returns jsonb language sql stable security invoker
set search_path=pg_catalog,pg_temp as $$
 select jsonb_build_object('halted',coalesce((select halted from pure_operator.queue_state where owner_hash=p_actor),false),
 'reason',(select reason from pure_operator.queue_state where owner_hash=p_actor),'updated_at',(select updated_at from pure_operator.queue_state where owner_hash=p_actor),
 'pending_count',(select count(*) from pure_operator.approvals a join pure_operator.agent_runs r on r.id=a.run_id where r.owner_hash=p_actor and a.status='pending'));
$$;
create function pure_operator.expire_work(p_actor text) returns void language plpgsql security invoker
set search_path=pg_catalog,pg_temp as $$
declare r pure_operator.agent_runs;
begin
 -- A crashed call can have been billed. Preserve its reservation as a visibly
 -- estimated cost; never replay an unfinished provider request implicitly.
 for r in select * from pure_operator.agent_runs where owner_hash=p_actor and status='running' and lease_until<=now() for update loop
  update pure_operator.agent_steps set ok=false,result_json=jsonb_build_object('error','worker_interrupted','cost_basis','reservation'),
   actual_usd=reserved_usd,finished_at=now() where run_id=r.id and finished_at is null;
  update pure_operator.agent_runs set status='capped',reason='Worker interrupted; reserved cost retained pending reconciliation.',
   cost_usd=cost_usd+reserved_usd,cost_basis=case when reserved_usd>0 then 'reservation' else cost_basis end,
   reserved_usd=0,lease_token=null,lease_until=null,finished_at=now(),updated_at=now() where id=r.id;
  update pure_operator.approvals set status='cancelled',reason='Originating run expired.',updated_at=now() where run_id=r.id and status='pending';
 end loop;
 update pure_operator.approvals a set status=case when a.status='executing' then 'uncertain' else 'rollback_uncertain' end,
  reason='Execution acknowledgement missing; reconcile the provider receipt before another attempt.',updated_at=now()
 from pure_operator.agent_runs expired_run where expired_run.id=a.run_id and expired_run.owner_hash=p_actor and a.status in ('executing','rolling_back') and a.claimed_at<now()-interval '5 minutes';
end;$$;

create function pure_operator.snapshot(p_names jsonb) returns jsonb language plpgsql security invoker
set search_path=pg_catalog,pg_temp as $$
declare result jsonb:='{}'; name text; body jsonb; source_name text; missing text; coverage numeric; first_paid timestamptz; metadata jsonb; total_rows bigint;
begin
 if jsonb_typeof(p_names) is distinct from 'array' or jsonb_array_length(p_names)>20 then raise exception using errcode='22023',message='Bounded snapshot names required';end if;
 select min(t) into first_paid from (
  select min(paid_at) t from public.commerce_invoices where paid_at is not null
  union all select min(paid_at) t from public.store_orders where paid_at is not null
 ) q;
 coverage:=case when first_paid is null then null else least(14,greatest(0,floor(extract(epoch from now()-first_paid)/86400))) end;
 for name in select jsonb_array_elements_text(p_names) loop
  body:='null'::jsonb;source_name:=null;missing:=null;metadata:='{}'::jsonb;
  case name
   when 'stock_cover' then
    source_name:='pure_operator.v_stock_cover; public.commerce_fulfillment_items; public.commerce_invoices; public.store_order_items; public.store_orders';
    select count(*) into total_rows from public.pure_stock_items where not archived;
    select coalesce(jsonb_agg(to_jsonb(q) order by q.stock_cover_days asc nulls last,q.id),'[]') into body
     from(select * from pure_operator.v_stock_cover order by stock_cover_days asc nulls last,id limit 20) q;
    metadata:=jsonb_build_object('row_limit',20,'total_rows',total_rows,'truncated',total_rows>20,
     'rank_by','stock_cover_days asc nulls last, id',
     'units_basis','Paid physical units: commerce_fulfillment_items.item.qty including complimentary units, plus verified linked store_order_items.quantity; 14-day denominator. Unlinked demand is null; linked rows without paid units are zero.');
    missing:='Unlinked stock rows have null demand. Coverage uses paid physical units, including complimentary units; zero demand gives null stock cover.';
   when 'orders_14d' then
    source_name:='public.commerce_invoices + public.store_orders';
    select coalesce(jsonb_agg(to_jsonb(q)),'[]') into body from (
     select currency,count(*) as paid_orders,sum(total_cents) as collected_cents,sum(shipping_cents) as shipping_collected_cents,sum(tax_cents) as tax_collected_cents
     from (
      select currency,total_cents,shipping_cents,tax_cents from public.commerce_invoices where paid_at>=now()-interval '14 days' and status in ('paid','processing','shipped','delivered')
      union all select currency,total_cents,shipping_cents,tax_cents from public.store_orders where paid_at>=now()-interval '14 days' and payment_status='paid'
     ) paid group by currency
    ) q;
   when 'margin_14d' then
    source_name:='public.commerce_invoices + public.store_orders';
    body:=jsonb_build_object('gross_margin_usd',null,'contribution_usd',null,'units_to_hold_contribution',null);
    missing:='Verified per-order COGS, processor fees and carrier costs are not joined. Revenue is not margin.';
   when 'cart_recovery' then
    source_name:='public.commerce_invoices';
    select coalesce(jsonb_agg(to_jsonb(q)),'[]') into body from (
     select id,status,currency,total_cents,created_at,expires_at,null::text as marketing_consent
     from public.commerce_invoices where status in ('draft','pending','accepted') and created_at>=now()-interval '14 days' and paid_at is null order by created_at desc,id limit 30
    ) q;
    missing:='Marketing consent and previous outreach must be checked before proposing a message.';
   when 'winback' then
    source_name:='public.commerce_invoices';
    select jsonb_build_object('candidates',count(*),'marketing_consent',null) into body from (
     select customer_id,max(paid_at) last_paid from public.commerce_invoices where paid_at is not null and status in ('paid','processing','shipped','delivered') group by customer_id having max(paid_at)<now()-interval '30 days'
    ) q;
    missing:='Candidate count is not permission to send. Consent and suppression records are required.';
   when 'review_candidates' then
    source_name:='public.commerce_invoices';
    select coalesce(jsonb_agg(to_jsonb(q)),'[]') into body from (
     select id,public_order_number,updated_at,null::boolean as previously_requested from public.commerce_invoices where status='delivered' and updated_at>=now()-interval '14 days' order by updated_at desc,id limit 30
    ) q;
    missing:='Delivery state is recorded; prior request and contact permission remain unverified.';
   when 'supplier_orders' then
    source_name:='public.commerce_invoices + public.commerce_fulfillment_items';
    select coalesce(jsonb_agg(to_jsonb(q)),'[]') into body from (
     select i.id,i.public_order_number,i.status,i.paid_at,count(f.variant_key) as physical_lines
     from public.commerce_invoices i left join public.commerce_fulfillment_items f on f.invoice_id=i.id
     where i.status in ('paid','processing') group by i.id,i.public_order_number,i.status,i.paid_at order by i.paid_at nulls last,i.id limit 30
    ) q;
   when 'operator_context' then
    source_name:='operator release 1 configuration';body:=jsonb_build_object('auto_allow',jsonb_build_array(),'live_writes','approval_required','default_max_writes',1);
   when 'support_queue' then missing:='Read the connected support system; no verified support queue table is configured.';
   when 'catalog_prices' then missing:='Read the versioned server catalog; no price table was inferred from inventory costs.';
   else missing:='Snapshot source is not configured.';
  end case;
  result:=result||jsonb_build_object(name,jsonb_strip_nulls(jsonb_build_object('source',source_name,'generated_at',now(),'window_days',14,
   'coverage_days',coverage,'coverage_basis','earliest_paid_order','insufficient_history',coverage is null or coverage<14,'data',body,'missing_reason',missing))
   ||jsonb_build_object('source',source_name,'coverage_days',coverage,'data',body)||metadata);
 end loop;
 return result;
end;$$;

create function pure_operator.rpc(p_actor_owner_hash text,p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare
 r pure_operator.agent_runs; s pure_operator.agent_steps; a pure_operator.approvals; old_a pure_operator.approvals;
 persona pure_operator.personas; item public.pure_stock_items; hook pure_operator.webhook_receipts;
 result jsonb; payload jsonb; actual jsonb; before_row jsonb; command jsonb; rollback_command jsonb;
 rid uuid; sid uuid; token uuid; decision uuid; reserve numeric; cost numeric; lim int; seqno int;
 fingerprint jsonb; prior_fingerprint jsonb; new_status text; action_name text; reason_text text; native boolean;
begin
 perform pure_operator.assert_actor(p_actor_owner_hash);
 if p_action is null or jsonb_typeof(p_data) is distinct from 'object' or pg_column_size(p_data)>262144 then raise exception using errcode='22023',message='Invalid operator RPC';end if;
 perform pure_operator.expire_work(p_actor_owner_hash);

 if p_action='webhook_record' then
  if p_data->>'provider' not in ('stripe','shippo') or p_data->>'eventId' is null or p_data->>'digest' is null then raise exception using errcode='22023',message='Verified webhook metadata required';end if;
  perform pg_advisory_xact_lock(hashtextextended('operator-hook:'||(p_data->>'provider')||':'||(p_data->>'eventId'),0));
  select * into hook from pure_operator.webhook_receipts where provider=p_data->>'provider' and event_id=p_data->>'eventId';
  if found then
   if hook.owner_hash<>p_actor_owner_hash or hook.digest is distinct from p_data->>'digest' or hook.payload_json is distinct from p_data->'payload' then raise exception using errcode='23505',message='Webhook event id reused with different content';end if;
   return jsonb_build_object('received',true,'duplicate',true,'id',hook.id);
  end if;
  insert into pure_operator.webhook_receipts(provider,event_id,digest,payload_json,owner_hash) values(p_data->>'provider',p_data->>'eventId',p_data->>'digest',p_data->'payload',p_actor_owner_hash) returning id into sid;
  return jsonb_build_object('received',true,'duplicate',false,'id',sid);
 end if;

 if p_action='persona_get' then select to_jsonb(p) into result from pure_operator.personas p where active;return result;end if;
 if p_action='persona_ensure' then
  perform pg_advisory_xact_lock(hashtextextended('pure-operator-persona',0));
  select * into persona from pure_operator.personas where version=p_data->>'version';
  if found and persona.rules is distinct from p_data->>'rules' then raise exception using errcode='40001',message='Persona version is immutable';end if;
  update pure_operator.personas set active=false where active and version is distinct from p_data->>'version';
  insert into pure_operator.personas(version,rules,active) values(p_data->>'version',p_data->>'rules',true)
   on conflict(version) do update set active=true returning * into persona;
  return to_jsonb(persona);
 end if;
 if p_action in ('queue_get','queue_halt','queue_resume') then
  if p_action<>'queue_get' then
   if length(btrim(p_data->>'reason')) not between 1 and 4000 or p_data->>'reason' is null then raise exception using errcode='22023',message='Queue reason required';end if;
   if p_action='queue_resume' then decision:=(p_data->>'decisionId')::uuid;if decision is null then raise exception using errcode='22023',message='Explicit resume decision required';end if;end if;
   insert into pure_operator.queue_state(owner_hash,halted,reason,decision_id) values(p_actor_owner_hash,p_action='queue_halt',p_data->>'reason',decision)
   on conflict(owner_hash) do update set halted=excluded.halted,reason=excluded.reason,decision_id=excluded.decision_id,updated_at=now();
  end if;
  return pure_operator.queue_json(p_actor_owner_hash);
 end if;
 if p_action='snapshot' then return pure_operator.snapshot(p_data->'names');end if;
 if p_action='inventory_item' then
  select to_jsonb(i) into result from public.pure_stock_items i where id=(p_data->>'id')::uuid;
  if result is null then raise exception using errcode='P0002',message='Inventory item unavailable';end if;return result;
 end if;
 if p_action='inventory_list' then
  lim:=greatest(1,least(coalesce((p_data->>'limit')::int,30),100));
  select coalesce(jsonb_agg(to_jsonb(q) order by q.id),'[]') into result from (
   select * from public.pure_stock_items where not archived and (coalesce(p_data->>'search','')='' or strpos(lower(sku||' '||product_name||' '||strength),lower(left(p_data->>'search',160)))>0) order by id limit lim
  ) q;return result;
 end if;
 if p_action='run_start' then
  rid:=(p_data->>'id')::uuid;
  if rid is null or jsonb_typeof(p_data->'snapshot') is distinct from 'object' then raise exception using errcode='22023',message='Run id and snapshot required';end if;
  fingerprint:=jsonb_build_object('job_id',p_data->>'jobId','tier',p_data->>'tier','model',p_data->>'model','persona_version',p_data->>'personaVersion',
   'max_writes',coalesce((p_data->>'maxWrites')::int,1),'snapshot',p_data->'snapshot');
  select * into r from pure_operator.agent_runs where id=rid;
  if found then
   if r.owner_hash<>p_actor_owner_hash or r.request_json is distinct from fingerprint then raise exception using errcode='23505',message='Run id reused';end if;
   return pure_operator.run_json(rid);
  end if;
  insert into pure_operator.agent_runs(id,owner_hash,job_id,tier,model,persona_version,max_writes,snapshot_json,request_json,status,reason)
  values(rid,p_actor_owner_hash,p_data->>'jobId',p_data->>'tier',p_data->>'model',p_data->>'personaVersion',coalesce((p_data->>'maxWrites')::int,1),p_data->'snapshot',fingerprint,
   case when coalesce((select halted from pure_operator.queue_state where owner_hash=p_actor_owner_hash),false) then 'capped' else 'queued' end,
   case when coalesce((select halted from pure_operator.queue_state where owner_hash=p_actor_owner_hash),false) then 'Queue halted; an explicit ADMIN resume is required.' else null end);
  return pure_operator.run_json(rid);
 end if;
 if p_action='run_list' then
  lim:=greatest(1,least(coalesce((p_data->>'limit')::int,30),100));
  if p_data?'threadId' and ((p_data->>'threadId')::uuid is null) then raise exception using errcode='22023',message='Thread id required';end if;
  select coalesce(jsonb_agg(pure_operator.run_json(q.id) order by q.created_at desc,q.id),'[]') into result from(
   select id,created_at from pure_operator.agent_runs where owner_hash=p_actor_owner_hash and (not p_data?'threadId' or snapshot_json#>>'{context,thread_id}'=lower(p_data->>'threadId')) order by created_at desc,id limit lim
  ) q;return result;
 end if;
 if p_action in ('approval_list','approval_get') then
  if p_action='approval_get' then
   select pure_operator.approval_json(ap.id) into result from pure_operator.approvals ap join pure_operator.agent_runs rr on rr.id=ap.run_id where ap.id=(p_data->>'id')::uuid and rr.owner_hash=p_actor_owner_hash;
   if result is null then raise exception using errcode='P0002',message='Approval unavailable';end if;return result;
  end if;
  lim:=greatest(1,least(coalesce((p_data->>'limit')::int,50),100));
  if p_data?'statuses' and jsonb_typeof(p_data->'statuses')<>'array' then raise exception using errcode='22023',message='Approval statuses must be an array';end if;
  select coalesce(jsonb_agg(pure_operator.approval_json(q.id) order by q.pending desc,q.created_at desc,q.id),'[]') into result from (
   select ap.id,ap.created_at,ap.status='pending' as pending from pure_operator.approvals ap join pure_operator.agent_runs rr on rr.id=ap.run_id
   where rr.owner_hash=p_actor_owner_hash and (not p_data?'statuses' or p_data->'statuses'?ap.status) order by (ap.status='pending') desc,ap.created_at desc,ap.id limit lim
  ) q;return result;
 end if;

 if p_action in ('run_get','run_claim','run_checkpoint','run_cancel','hop_reserve','hop_finish','step_record') then rid:=(p_data->>'id')::uuid;
 elsif p_action='approval_propose' then rid:=(p_data->>'runId')::uuid;
 elsif p_action in ('approval_claim','approval_finish','approval_uncertain','approval_stale','approval_fail','approval_reject','rollback_claim','rollback_finish','rollback_uncertain','native_approve','native_rollback') then
  select * into a from pure_operator.approvals where id=(p_data->>'id')::uuid;
  if not found then raise exception using errcode='P0002',message='Approval unavailable';end if;rid:=a.run_id;
 else raise exception using errcode='22023',message='Unknown operator action';end if;
 select * into r from pure_operator.agent_runs where id=rid and owner_hash=p_actor_owner_hash for update;
 if not found then raise exception using errcode='P0002',message='Run unavailable';end if;
 if a.id is not null then select * into a from pure_operator.approvals where id=a.id for update;end if;
 if p_action='run_get' then return pure_operator.run_json(rid);end if;
 if p_action='run_cancel' then
  update pure_operator.agent_runs set cancel_requested=true,status='cancelled',reason='Cancelled by ADMIN.',finished_at=now(),updated_at=now(),lease_token=null,lease_until=null,
   cost_usd=cost_usd+reserved_usd,cost_basis=case when reserved_usd>0 then 'reservation' else cost_basis end,reserved_usd=0 where id=rid;
  update pure_operator.agent_steps set ok=false,actual_usd=reserved_usd,result_json=jsonb_build_object('cancelled',true,'cost_basis','reservation'),finished_at=now() where run_id=rid and finished_at is null;
  update pure_operator.approvals set status='cancelled',reason='Originating run cancelled.',updated_at=now() where run_id=rid and status='pending';
  return pure_operator.run_json(rid);
 end if;
 if p_action='run_claim' then
  if r.status<>'queued' or r.cancel_requested then return jsonb_build_object('run',pure_operator.run_json(rid),'leaseToken',null,'claimed',false);end if;
  if coalesce((select halted from pure_operator.queue_state where owner_hash=p_actor_owner_hash),false) then
   update pure_operator.agent_runs set status='capped',reason='Queue halted.',updated_at=now(),finished_at=now() where id=rid;
   return jsonb_build_object('run',pure_operator.run_json(rid),'leaseToken',null,'claimed',false);
  end if;
  token:=gen_random_uuid();
  update pure_operator.agent_runs set status='running',worker_id=(p_data->>'workerId')::uuid,lease_token=token,lease_until=now()+interval '5 minutes',updated_at=now() where id=rid;
  return jsonb_build_object('run',pure_operator.run_json(rid),'leaseToken',token,'claimed',true);
 end if;
 if p_action in ('run_checkpoint','hop_reserve','hop_finish','step_record','approval_propose') then
  if r.cancel_requested then raise exception using errcode='57014',message='Run cancelled';end if;
  if r.status<>'running' or r.lease_token is null or r.lease_token is distinct from (p_data->>'leaseToken')::uuid or r.lease_until<=now() then raise exception using errcode='40001',message='Worker lease unavailable';end if;
 end if;
 if p_action='run_checkpoint' then
  new_status:=p_data->>'status';
  if new_status not in ('running','completed','waiting_approval','failed','capped','lint_dead','cancelled') then raise exception using errcode='22023',message='Invalid run status';end if;
  if p_data?'lintFails' and (p_data->>'lintFails')::int<r.lint_fails then raise exception using errcode='22023',message='Lint count cannot decrease';end if;
  if p_data?'escalatedFrom' and r.escalated_from is not null and r.escalated_from is distinct from p_data->>'escalatedFrom' then raise exception using errcode='54000',message='One escalation only';end if;
  if p_data?'tier' and p_data->>'tier' is distinct from r.tier and r.escalated_from is not null then raise exception using errcode='54000',message='One tier escalation only';end if;
  if new_status<>'running' and r.reserved_usd>0 then raise exception using errcode='40001',message='Settle the in-flight model call first';end if;
  if p_data?'snapshot' then
   if jsonb_typeof(p_data->'snapshot') is distinct from 'object' then raise exception using errcode='22023',message='Snapshot must be an object';end if;
   if r.hops>0 then raise exception using errcode='40001',message='Snapshot is immutable after the first model hop';end if;
   if p_data->'snapshot'->'context' is distinct from r.snapshot_json->'context' or p_data->'snapshot'->'job' is distinct from r.snapshot_json->'job' then raise exception using errcode='40001',message='Run context and job identity are immutable';end if;
   if r.snapshot_json?'data' and r.snapshot_json->'data'<>'null'::jsonb and p_data->'snapshot' is distinct from r.snapshot_json then raise exception using errcode='40001',message='Prepared snapshot is immutable';end if;
  end if;
  update pure_operator.agent_runs set status=new_status,output=case when p_data?'output' then p_data->>'output' else output end,
   snapshot_json=case when p_data?'snapshot' then p_data->'snapshot' else snapshot_json end,
   tier=coalesce(p_data->>'tier',tier),model=case when p_data?'model' then p_data->>'model' else model end,
   escalated_from=coalesce(p_data->>'escalatedFrom',escalated_from),lint_fails=coalesce((p_data->>'lintFails')::int,lint_fails),
   reason=case when p_data?'reason' then p_data->>'reason' else reason end,updated_at=now(),
   lease_until=case when new_status='running' then now()+interval '5 minutes' else null end,
   lease_token=case when new_status='running' then lease_token else null end,
   finished_at=case when new_status='running' then null else now() end where id=rid;
  if new_status in ('failed','capped','lint_dead','cancelled') then
   update pure_operator.approvals set status='cancelled',reason='Originating run stopped: '||new_status||'.',updated_at=now() where run_id=rid and status='pending';
  end if;
  return pure_operator.run_json(rid);
 end if;
 if p_action in ('hop_reserve','step_record') then
  reserve:=case when p_action='step_record' then 0 else (p_data->>'maxCostUsd')::numeric end;
  native:=p_action='hop_reserve' and coalesce(p_data->>'kind','model')='model';
  if reserve is null or reserve<0 or reserve>100 or reserve::text in ('NaN','Infinity','-Infinity') then raise exception using errcode='22023',message='Finite cost reservation required';end if;
  if (native and r.hops>=8) or r.cost_usd+r.reserved_usd+reserve>0.35 then
   reason_text:=case when native and r.hops>=8 then 'HOP_CAP=8 reached.' else 'COST_CAP_USD=0.35 would be exceeded.' end;
   update pure_operator.agent_runs set status='capped',reason=reason_text,finished_at=now(),updated_at=now(),lease_token=null,lease_until=null where id=rid;
   update pure_operator.approvals set status='cancelled',reason='Originating run capped.',updated_at=now() where run_id=rid and status='pending';
   return jsonb_build_object('capped',true,'reason',reason_text);
  end if;
  select coalesce(max(seq),0)+1 into seqno from pure_operator.agent_steps where run_id=rid;
  insert into pure_operator.agent_steps(run_id,seq,kind,tool,args_json,reserved_usd,ok,result_json,ms,read_target,read_value,actual_usd,finished_at)
  values(rid,seqno,case when p_action='step_record' then 'tool' else coalesce(p_data->>'kind','model') end,coalesce(p_data->>'tool','model'),coalesce(p_data->'args','{}'),reserve,
   case when p_action='step_record' then (p_data->>'ok')::boolean else null end,case when p_action='step_record' then p_data->'result' else 'null'::jsonb end,
   coalesce((p_data->>'ms')::int,0),p_data->>'readTarget',case when p_data?'readTarget' then p_data->'readValue' else null end,
   case when p_action='step_record' then 0 else null end,case when p_action='step_record' then now() else null end) returning * into s;
  update pure_operator.agent_runs set hops=hops+case when native then 1 else 0 end,reserved_usd=reserved_usd+reserve,lease_until=now()+interval '5 minutes',updated_at=now() where id=rid;
  if p_action='step_record' then
   insert into pure_operator.tool_audit(run_id,step_id,tool,write,before_json,after_json,phase,receipt_json) values(rid,s.id,s.tool,false,'null',s.result_json,'read',jsonb_build_object('ok',s.ok));
   return to_jsonb(s);
  end if;
  return jsonb_build_object('stepId',s.id,'reservedCostUsd',reserve,'remainingCostUsd',0.35-r.cost_usd-r.reserved_usd-reserve);
 end if;
 if p_action='hop_finish' then
  select * into s from pure_operator.agent_steps where id=(p_data->>'stepId')::uuid and run_id=rid for update;
  if not found then raise exception using errcode='P0002',message='Step unavailable';end if;
  cost:=(p_data->>'actualCostUsd')::numeric;
  if cost is null or cost<0 or cost::text in ('NaN','Infinity','-Infinity') or jsonb_typeof(p_data->'ok')<>'boolean' then raise exception using errcode='22023',message='Confirmed cost and outcome required';end if;
  if s.finished_at is not null then
   if s.actual_usd is distinct from cost or s.ok is distinct from (p_data->>'ok')::boolean or s.result_json is distinct from p_data->'result' or s.usage_json is distinct from coalesce(p_data->'usage','null'::jsonb) then raise exception using errcode='40001',message='Step receipt is immutable';end if;
   return pure_operator.run_json(rid);
  end if;
  update pure_operator.agent_steps set ok=(p_data->>'ok')::boolean,result_json=p_data->'result',actual_usd=cost,
   usage_json=coalesce(p_data->'usage','null'::jsonb),
   ms=coalesce((p_data->>'ms')::int,0),read_target=p_data->>'readTarget',read_value=case when p_data?'readTarget' then p_data->'readValue' else null end,finished_at=now() where id=s.id;
  new_status:=case when r.cost_usd+cost+greatest(0,r.reserved_usd-s.reserved_usd)>0.35 then 'capped' else r.status end;
  update pure_operator.agent_runs set cost_usd=cost_usd+cost,reserved_usd=greatest(0,reserved_usd-s.reserved_usd),
   cost_basis=case when coalesce((p_data->>'costUncertain')::boolean,false) then 'reservation' else cost_basis end,
   status=new_status,reason=case when new_status='capped' then 'Reported provider cost exceeded COST_CAP_USD=0.35.' else reason end,
   lease_until=case when new_status='running' then now()+interval '5 minutes' else null end,
   lease_token=case when new_status='running' then lease_token else null end,
   finished_at=case when new_status='running' then null else now() end,updated_at=now() where id=rid;
  if new_status='capped' then
   update pure_operator.approvals set status='cancelled',reason='Originating run capped.',updated_at=now() where run_id=rid and status='pending';
  end if;
  if s.kind='tool' then insert into pure_operator.tool_audit(run_id,step_id,tool,write,before_json,after_json,phase,receipt_json) values(rid,s.id,s.tool,false,'null',p_data->'result','read',jsonb_build_object('ok',(p_data->>'ok')::boolean));end if;
  return pure_operator.run_json(rid);
 end if;

 if p_action='approval_propose' then
  select * into s from pure_operator.agent_steps where id=(p_data->>'readStepId')::uuid and run_id=rid and ok is true and read_target=p_data->>'target';
  if not found or s.read_value is distinct from p_data->'before' then raise exception using errcode='40001',message='Successful read of this target in this run required';end if;
  select * into old_a from pure_operator.approvals where idem_key=p_data->>'idemKey';
  if found then
   fingerprint:=jsonb_build_array(rid,p_data->>'tool',p_data->>'target',p_data->'before',p_data->'after',p_data->'payload',p_data->>'expectedEffect',p_data->'rollback',s.id);
   prior_fingerprint:=jsonb_build_array(old_a.run_id,old_a.tool,old_a.target,old_a.before_json,old_a.after_json,old_a.payload_json,old_a.expected_effect,old_a.rollback_json,old_a.read_step_id);
   if fingerprint is distinct from prior_fingerprint then raise exception using errcode='23505',message='Approval key reused';end if;return pure_operator.approval_json(old_a.id);
  end if;
  if (select count(*) from pure_operator.approvals where run_id=rid and status not in ('rejected','cancelled','failed','stale'))>=r.max_writes then raise exception using errcode='54000',message='Approval write cap reached';end if;
  insert into pure_operator.approvals(run_id,tool,target,before_json,after_json,payload_json,expected_effect,rollback_json,idem_key,read_step_id)
  values(rid,p_data->>'tool',p_data->>'target',p_data->'before',p_data->'after',p_data->'payload',p_data->>'expectedEffect',p_data->'rollback',p_data->>'idemKey',s.id) returning id into sid;
  return pure_operator.approval_json(sid);
 end if;
 if p_action='approval_reject' then
  if a.status='rejected' then return pure_operator.approval_json(a.id);end if;
  if a.status<>'pending' then raise exception using errcode='40001',message='Only pending approval can be rejected';end if;
  if p_data->>'note' is null or length(p_data->>'note')>4000 then raise exception using errcode='22023',message='Rejection note required';end if;
  update pure_operator.approvals set status='rejected',reason=p_data->>'note',decided_by=p_actor_owner_hash,decided_at=now(),updated_at=now() where id=a.id;
  perform pure_operator.complete_decided_run(rid);
  return pure_operator.approval_json(a.id);
 end if;
 if p_action in ('approval_claim','native_approve') then
  if a.status<>'pending' then
   if p_action='native_approve' and a.status in ('approved','rolled_back') then return jsonb_build_object('approval',pure_operator.approval_json(a.id),'result',a.result_json,'alreadyApplied',true);end if;
   if p_action='approval_claim' then return jsonb_build_object('approval',pure_operator.approval_json(a.id),'claimToken',null,'claimed',false);end if;
   raise exception using errcode='40001',message='Approval is not pending';
  end if;
  if r.cancel_requested or r.status in ('cancelled','failed','capped','lint_dead') then raise exception using errcode='57014',message='Originating run stopped';end if;
  if r.status not in ('completed','waiting_approval') then raise exception using errcode='40001',message='Finish the originating run before executing its proposal';end if;
  if r.write_count>=r.max_writes then raise exception using errcode='54000',message='Run write cap reached';end if;
  decision:=(p_data->>'decisionId')::uuid;if decision is null then raise exception using errcode='22023',message='Explicit approval decision required';end if;
  token:=gen_random_uuid();
  if p_action='approval_claim' then
   update pure_operator.approvals set status='executing',decision_id=decision,claim_token=token,claimed_at=now(),decided_by=p_actor_owner_hash,decided_at=now(),updated_at=now() where id=a.id;
   update pure_operator.agent_runs set write_count=write_count+1,updated_at=now() where id=rid;
   return jsonb_build_object('approval',pure_operator.approval_json(a.id),'claimToken',token,'claimed',true);
  end if;
 end if;
 if p_action in ('approval_finish','approval_uncertain','approval_stale','approval_fail','rollback_finish','rollback_uncertain') then
  if a.claim_token is null or a.claim_token is distinct from (p_data->>'claimToken')::uuid then raise exception using errcode='40001',message='Execution claim unavailable';end if;
 end if;
 if p_action='rollback_uncertain' then
  if a.status not in ('rolling_back','rollback_uncertain') then raise exception using errcode='40001',message='Rollback claim state changed';end if;
  update pure_operator.approvals set status='rollback_uncertain',reason=left(p_data->>'reason',4000),updated_at=now() where id=a.id;
  return pure_operator.approval_json(a.id);
 end if;
 if p_action in ('approval_uncertain','approval_stale','approval_fail') then
  if a.status not in ('executing','uncertain') then raise exception using errcode='40001',message='Execution claim state changed';end if;
  new_status:=case when p_action='approval_stale' then 'stale' when p_action='approval_fail' and coalesce((p_data->>'effectNotStarted')::boolean,false) then 'failed' else 'uncertain' end;
  if new_status in ('stale','failed') then update pure_operator.agent_runs set write_count=greatest(0,write_count-1),updated_at=now() where id=rid;end if;
  update pure_operator.approvals set status=new_status,reason=left(p_data->>'reason',4000),updated_at=now() where id=a.id;
  perform pure_operator.complete_decided_run(rid);
  return pure_operator.approval_json(a.id);
 end if;
 if p_action='approval_finish' then
  if a.status='approved' then return pure_operator.approval_json(a.id);end if;
  if a.status not in ('executing','uncertain') or p_data->>'rollbackTokenHash' is null or (p_data->>'rollbackTokenHash')!~'^[a-f0-9]{64}$' then raise exception using errcode='40001',message='Approval execution receipt required';end if;
  update pure_operator.approvals set status='approved',result_json=p_data->'result',rollback_token_hash=p_data->>'rollbackTokenHash',reason=null,updated_at=now() where id=a.id;
  insert into pure_operator.tool_audit(run_id,step_id,approval_id,tool,write,before_json,after_json,expected_effect,rollback_json,idem_key,phase,receipt_json)
  values(rid,a.read_step_id,a.id,a.tool,true,a.before_json,p_data->'after',a.expected_effect,a.rollback_json,a.idem_key,'execute',p_data->'result');
  perform pure_operator.complete_decided_run(rid);
  return pure_operator.approval_json(a.id);
 end if;
 if p_action in ('rollback_claim','native_rollback') then
  if a.rollback_token_hash is null or a.rollback_token_hash is distinct from p_data->>'tokenHash' then raise exception using errcode='42501',message='Rollback token invalid';end if;
  if a.status='rolled_back' and p_action='native_rollback' then return jsonb_build_object('approval',pure_operator.approval_json(a.id),'result',a.result_json,'alreadyApplied',true);end if;
  if a.status<>'approved' then
   if p_action='rollback_claim' then return jsonb_build_object('approval',pure_operator.approval_json(a.id),'claimToken',null,'claimed',false);end if;
   raise exception using errcode='40001',message='Rollback is unavailable';
  end if;
  if p_action='rollback_claim' then
   token:=gen_random_uuid();update pure_operator.approvals set status='rolling_back',claim_token=token,claimed_at=now(),updated_at=now() where id=a.id;
   return jsonb_build_object('approval',pure_operator.approval_json(a.id),'claimToken',token,'claimed',true);
  end if;
 end if;
 if p_action='rollback_finish' then
  if a.status='rolled_back' then return pure_operator.approval_json(a.id);end if;
  if a.status not in ('rolling_back','rollback_uncertain') then raise exception using errcode='40001',message='Rollback execution state changed';end if;
  insert into pure_operator.tool_audit(run_id,step_id,approval_id,tool,write,before_json,after_json,expected_effect,rollback_json,idem_key,phase,receipt_json)
  values(rid,a.read_step_id,a.id,a.tool,true,a.after_json,p_data->'after','Rollback: '||a.expected_effect,jsonb_build_object('restore',a.after_json),a.idem_key||':rollback','rollback',p_data->'result');
  update pure_operator.approvals set status='rolled_back',result_json=p_data->'result',reason=null,updated_at=now() where id=a.id;
  perform pure_operator.complete_decided_run(rid);
  return pure_operator.approval_json(a.id);
 end if;

 if p_action in ('native_approve','native_rollback') then
  if a.tool not in ('inventory_adjust','inventory_update','inventory_archive') or a.rollback_json->>'kind'<>'native_stock_restore' then raise exception using errcode='22023',message='Verified native adapter required';end if;
  command:=a.payload_json->'command';action_name:=command->>'action';
  if action_name is distinct from substring(a.tool from 11) or command->>'id' is null or a.target is distinct from 'inventory:'||(command->>'id') then raise exception using errcode='22023',message='Inventory target mismatch';end if;
  select * into item from public.pure_stock_items where id=(command->>'id')::uuid for update;
  if not found then raise exception using errcode='P0002',message='Inventory item unavailable';end if;
  before_row:=to_jsonb(item);
  if p_action='native_approve' then
   if p_data->>'rollbackTokenHash' is null or (p_data->>'rollbackTokenHash')!~'^[a-f0-9]{64}$' then raise exception using errcode='22023',message='Rollback token required';end if;
   if before_row is distinct from a.before_json or a.rollback_json->'before' is distinct from a.before_json or a.rollback_json->>'id' is distinct from item.id::text then raise exception using errcode='40001',message='Inventory changed after the reviewed read';end if;
   if action_name='adjust' and item.quantity is null then raise exception using errcode='22023',message='Unknown stock quantity has no verified native rollback';end if;
   -- Same transaction: one existing-stock operation, its existing stock event,
   -- the approval receipt, and the operator audit either all commit or none do.
   result:=public.pure_stock_command(a.id,command,p_actor_owner_hash);
   actual:=result->'item';
   if (actual-array['version','updated_at']) is distinct from (a.after_json-array['version','updated_at']) then raise exception using errcode='40001',message='Executed stock state differs from reviewed after state';end if;
   update pure_operator.approvals set status='approved',result_json=result,rollback_token_hash=p_data->>'rollbackTokenHash',decision_id=decision,
    decided_by=p_actor_owner_hash,decided_at=now(),reason=null,updated_at=now() where id=a.id;
   update pure_operator.agent_runs set write_count=write_count+1,updated_at=now() where id=rid;
   insert into pure_operator.tool_audit(run_id,step_id,approval_id,tool,write,before_json,after_json,expected_effect,rollback_json,idem_key,phase,receipt_json)
   values(rid,a.read_step_id,a.id,a.tool,true,before_row,actual,a.expected_effect,a.rollback_json,a.idem_key,'execute',result);
  else
   select after_json into actual from pure_operator.tool_audit where approval_id=a.id and phase='execute';
   if actual is null or before_row is distinct from actual then raise exception using errcode='40001',message='Inventory changed after approval; rollback requires a new review';end if;
   rollback_command:=jsonb_build_object('action',action_name,'id',item.id,'expected_version',item.version,'reason','Rollback approved operator change');
   if action_name='adjust' then rollback_command:=rollback_command||jsonb_build_object('mode','set','quantity',a.before_json->'quantity');
   elsif action_name='archive' then rollback_command:=rollback_command||jsonb_build_object('archived',a.before_json->'archived');
   else
    select jsonb_object_agg(k,a.before_json->k) into payload from jsonb_object_keys(command->'item') k;
    rollback_command:=rollback_command||jsonb_build_object('item',payload);
   end if;
   -- Stable per-approval UUID for retries; the outer row lock deduplicates even
   -- if the HTTP response is lost after commit.
   token:=md5(a.id::text||':rollback')::uuid;
   result:=public.pure_stock_command(token,rollback_command,p_actor_owner_hash);actual:=result->'item';
   if (actual-array['version','updated_at']) is distinct from (a.before_json-array['version','updated_at']) then raise exception using errcode='40001',message='Rollback state mismatch';end if;
   insert into pure_operator.tool_audit(run_id,step_id,approval_id,tool,write,before_json,after_json,expected_effect,rollback_json,idem_key,phase,receipt_json)
   values(rid,a.read_step_id,a.id,a.tool,true,before_row,actual,'Rollback: '||a.expected_effect,jsonb_build_object('kind','native_stock_restore','id',item.id,'before',before_row),a.idem_key||':rollback','rollback',result);
   update pure_operator.approvals set status='rolled_back',result_json=result,reason=null,updated_at=now() where id=a.id;
  end if;
  perform pure_operator.complete_decided_run(rid);
  return jsonb_build_object('approval',pure_operator.approval_json(a.id),'result',result,'alreadyApplied',false);
 end if;
 raise exception using errcode='22023',message='Unsupported operator action';
end;$$;

-- Definer code stays out of the exposed schema. Explicit grants apply to RPCs
-- only; even service_role has no direct access to the operator tables or view.
create function public.pure_operator_rpc(p_actor_owner_hash text,p_action text,p_data jsonb default '{}') returns jsonb
language sql security invoker set search_path=pg_catalog,pg_temp as $$
 select pure_operator.rpc(p_actor_owner_hash,p_action,p_data);
$$;
revoke all on all functions in schema pure_operator from public,anon,authenticated,service_role;
grant execute on function pure_operator.rpc(text,text,jsonb) to service_role;
revoke all on function public.pure_operator_rpc(text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.pure_operator_rpc(text,text,jsonb) to service_role;
