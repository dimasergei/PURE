-- Abandoned checkout recovery.
-- The checkout funnel loses roughly four of every five card attempts at the card field, and until now the
-- only follow-up was the single "order received" email. This queues one reminder an hour after an accepted
-- invoice is created and one last reminder four hours before it expires. Both reuse the existing
-- notification outbox, its retry worker and its idempotency, so no new sender is involved.
create table public.commerce_checkout_reminders (
  invoice_id uuid not null references public.commerce_invoices(id) on delete cascade,
  stage integer not null check (stage between 1 and 2),
  queued_at timestamptz not null default now(),
  primary key (invoice_id, stage)
);
alter table public.commerce_checkout_reminders enable row level security;
revoke all on public.commerce_checkout_reminders from public,anon,authenticated,service_role;

create function commerce_internal.queue_checkout_reminders()
returns integer language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare r record; event_id uuid; queued integer := 0; due_stage integer;
begin
  -- Stage 1 one hour after the order was saved, stage 2 four hours before the 24 hour expiry. Only an
  -- unpaid, still-open invoice qualifies; void, paid and refunded orders are skipped by the status check.
  for r in
    select i.*,
      case when not exists (select 1 from public.commerce_checkout_reminders c where c.invoice_id=i.id)
             and i.created_at <= now() - interval '1 hour' then 1
           when exists (select 1 from public.commerce_checkout_reminders c where c.invoice_id=i.id and c.stage=1)
             and not exists (select 1 from public.commerce_checkout_reminders c where c.invoice_id=i.id and c.stage=2)
             and i.expires_at is not null and i.expires_at <= now() + interval '4 hours' then 2
      end as stage
    from public.commerce_invoices i
    where i.status='accepted' and i.kind='goods' and i.paid_at is null
      and i.expires_at > now() and i.created_at <= now() - interval '1 hour'
      and (i.customer_email is not null or i.customer_id is not null)
    order by i.created_at
    limit 25
  loop
    due_stage := r.stage;
    if due_stage is null then continue; end if;
    insert into public.commerce_checkout_reminders(invoice_id,stage) values(r.id,due_stage) on conflict do nothing;
    if not found then continue; end if;
    insert into public.commerce_events(invoice_id,action,actor)
      values(r.id,'checkout_reminder','reminder-scheduler') returning id into event_id;
    insert into public.commerce_notifications(event_id,invoice_id,audience,event_action,snapshot)
      values(event_id,r.id,'customer','checkout_reminder',jsonb_build_object(
        'id',r.id,'kind',r.kind,'status',r.status,'currency',r.currency,'total_cents',r.total_cents,
        'customer_name',r.customer_name,'customer_email',r.customer_email,
        'public_order_number',r.public_order_number,'checkout_version',r.checkout_version,
        'expires_at',r.expires_at,'reminder_stage',due_stage));
    queued := queued + 1;
  end loop;
  return queued;
end $$;
revoke all on function commerce_internal.queue_checkout_reminders() from public,anon,authenticated,service_role;

select cron.schedule('pure-checkout-reminders','*/15 * * * *','select commerce_internal.queue_checkout_reminders();');
