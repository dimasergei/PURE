-- New deliveries only. A buyer can use the same private code for different
-- eligible products. A unique customer/product key prevents repeated reviews.
begin;
set local lock_timeout='5s';

alter table public.commerce_product_reviews
  add column nickname text check (char_length(btrim(nickname)) between 1 and 40),
  add column headline text check (char_length(btrim(headline)) between 1 and 100),
  add column photo text check (length(photo)<=90000 and photo ~ '^data:image/jpeg;base64,/9j/[A-Za-z0-9+/=]+$'),
  add column publication_consent_at timestamptz;

create table commerce_internal.product_review_passes(
  invoice_id uuid primary key references public.commerce_invoices(id),
  digest bytea not null unique,
  recipient_digest bytea not null,
  opens_at timestamptz not null,
  expires_at timestamptz not null,
  stopped boolean not null default false
);
revoke all on commerce_internal.product_review_passes from public,anon,authenticated,service_role;

-- Both the reminder and the form use the same remaining verified products.
-- A repeat purchase does not let a customer review the same item twice.
create function commerce_internal.reviewable_products(p_customer uuid,p_lines jsonb)
returns jsonb language sql stable security invoker set search_path=pg_catalog,pg_temp as $$
  select coalesce(jsonb_agg(distinct x->>'id'),'[]'::jsonb)
    from jsonb_array_elements(case when jsonb_typeof(p_lines)='array' then p_lines else '[]'::jsonb end) x
    where x->>'id' is not null and not exists(select 1 from public.commerce_product_reviews r
      where r.customer_id=p_customer and r.product_id=x->>'id')
$$;
revoke all on function commerce_internal.reviewable_products(uuid,jsonb) from public,anon,authenticated,service_role;

-- Never award the private order-rating credit to a synthetic guest identity.
-- Registered customers still have their separate order survey on day seven.
create or replace function commerce_internal.queue_review_invitation()
returns trigger language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare event_id uuid; due timestamptz:=now()+interval '168 hours';
  secret text:=replace(gen_random_uuid()::text,'-','');
  guest boolean:=coalesce(new.request_data #> '{checkout,guest}'='true'::jsonb,false);
  action_name text; day_number integer;
begin
  if new.kind<>'goods' or new.status<>'delivered' or old.status='delivered' or new.paid_at is null then return new; end if;
  insert into commerce_internal.product_review_passes(invoice_id,digest,recipient_digest,opens_at,expires_at)
    values(new.id,sha256(convert_to(secret,'UTF8')),
      sha256(convert_to(new.customer_id::text||'|'||new.customer_email,'UTF8')),
      due,due+interval '45 days') on conflict(invoice_id) do nothing;
  if not found then return new; end if;
  if not guest then
    insert into public.commerce_review_invitations(invoice_id,customer_id,due_at)
      values(new.id,new.customer_id,due) on conflict(invoice_id) do nothing;
  end if;
  foreach day_number in array array[7,21] loop
    action_name:=case when day_number=21 then 'product_review_reminder'
      when guest then 'guest_review_invitation' else 'review_invitation' end;
    insert into public.commerce_events(invoice_id,action,actor)
      values(new.id,action_name,'review-scheduler') returning id into event_id;
    insert into public.commerce_notifications(event_id,invoice_id,audience,event_action,snapshot,next_attempt_at)
      values(event_id,new.id,'customer',action_name,jsonb_build_object('id',new.id,'customer_email',new.customer_email,
        'review_code',secret),now()+day_number*interval '24 hours');
  end loop;
  return new;
end $$;

-- Check the claim under the same lock as the existing outbox worker, before
-- any send. Keep unrelated reminder and payment guards intact.
do $guard$
declare src text:=pg_get_functiondef('public.commerce_claim_notification(uuid,jsonb)'::regprocedure);
  needle text:='if n.envelope is null then';
begin
  if array_length(string_to_array(src,needle),1) is distinct from 2 then raise exception 'Unexpected claim function'; end if;
  execute replace(src,needle,$check$if n.event_action in ('review_invitation','guest_review_invitation','product_review_reminder')
      and n.snapshot ? 'review_code' and (
      r.status is distinct from 'delivered' or r.paid_at is null or r.customer_email is distinct from (n.snapshot->>'customer_email')
      or not exists(select 1 from commerce_internal.product_review_passes p where p.invoice_id=n.invoice_id
         and p.digest=sha256(convert_to(n.snapshot->>'review_code','UTF8'))
         and p.recipient_digest=sha256(convert_to(r.customer_id::text||'|'||r.customer_email,'UTF8'))
         and not p.stopped and now()>=p.opens_at and now()<p.expires_at)
      or (n.event_action<>'review_invitation' and
          commerce_internal.reviewable_products(r.customer_id,r.pricing->'lines')='[]'::jsonb)
      or (n.event_action='product_review_reminder' and (
         exists(select 1 from public.commerce_product_reviews x where x.invoice_id=n.invoice_id)
         or not exists(select 1 from public.commerce_notifications t where t.invoice_id=n.invoice_id
           and t.event_action in ('review_invitation','guest_review_invitation') and t.state='accepted')))) then
    update public.commerce_notifications set state='skipped',last_error='review_no_longer_due',claim_token=null,lease_until=null,updated_at=now() where id=p_id;
    return jsonb_build_object('claimed',false,'state','skipped');
  end if;
  $check$||needle);
end $guard$;

create function public.commerce_guest_product_review(p_code text,p_action text,p_review jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare sale public.commerce_invoices%rowtype; available jsonb; product text:=p_review->>'product_id';
begin
  if p_code is null or p_code !~ '^[a-f0-9]{32}$' then raise exception 'Unavailable' using errcode='22023'; end if;
  if p_action='stop' then
    update commerce_internal.product_review_passes set stopped=true where digest=sha256(convert_to(p_code,'UTF8'));
    if not found then raise exception 'Unavailable' using errcode='22023'; end if;
    return jsonb_build_object('stopped',true);
  end if;
  select i.* into sale from commerce_internal.product_review_passes p
    join public.commerce_invoices i on i.id=p.invoice_id where p.digest=sha256(convert_to(p_code,'UTF8'))
      and p.recipient_digest=sha256(convert_to(i.customer_id::text||'|'||i.customer_email,'UTF8'))
      and now()>=p.opens_at and now()<p.expires_at and i.kind='goods' and i.paid_at is not null
      and i.status='delivered' for share of i;
  if not found then raise exception 'Unavailable' using errcode='22023'; end if;
  available:=commerce_internal.reviewable_products(sale.customer_id,sale.pricing->'lines');
  if p_action='items' then return jsonb_build_object('ids',available); end if;
  if p_action is distinct from 'submit' or product is null or not available ? product
    or p_review->'consent' is distinct from 'true'::jsonb or coalesce(p_review->>'rating','') !~ '^[1-5]$'
    or char_length(btrim(coalesce(p_review->>'nickname',''))) not between 1 and 40
    or char_length(btrim(coalesce(p_review->>'headline',''))) not between 1 and 100
    or char_length(btrim(coalesce(p_review->>'feedback',''))) not between 1 and 1500 then
    raise exception 'Unavailable' using errcode='22023';
  end if;
  insert into public.commerce_product_reviews(customer_id,invoice_id,product_id,rating,feedback,nickname,headline,photo,publication_consent_at)
    values(sale.customer_id,sale.id,product,(p_review->>'rating')::int,btrim(p_review->>'feedback'),btrim(p_review->>'nickname'),
      btrim(p_review->>'headline'),p_review->>'photo',now()) on conflict(customer_id,product_id) do nothing;
  if not found then raise exception 'Unavailable' using errcode='22023'; end if;
  return jsonb_build_object('status','pending');
end $$;
revoke all on function public.commerce_guest_product_review(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.commerce_guest_product_review(text,text,jsonb) to service_role;

create or replace function public.commerce_product_review_queue(p_status text,p_offset integer)
returns jsonb language sql stable security definer set search_path=pg_catalog,pg_temp as $$
  select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at,r.id),'[]'::jsonb) from
    (select id,product_id,rating,feedback,nickname,headline,photo,status,created_at from public.commerce_product_reviews where status=p_status
     order by created_at,id limit 26 offset greatest(0,p_offset)) r
$$;

-- Aggregate rating always describes the entire approved sample. Only the
-- displayed reviews and their pagination count change with filters.
create function public.commerce_filtered_product_reviews(p_product text,p_offset integer,p_sort text,p_stars integer)
returns jsonb language sql stable security definer set search_path=pg_catalog,pg_temp as $$
  with visible as (
    select id,rating,feedback,nickname,headline,photo,created_at from public.commerce_product_reviews
      where product_id=p_product and status='approved' and (p_stars=0 or rating=p_stars)
  ), ranked as (
    select *,row_number() over (order by case when p_sort='highest' then rating end desc,
      case when p_sort='lowest' then rating end asc,case when p_sort='oldest' then created_at end asc,
      created_at desc,id desc) ord from visible
  )
  select (public.commerce_product_review_summaries(array[p_product])->p_product)
    || jsonb_build_object('matches',(select count(*) from visible),'reviews',coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'rating',rating,'feedback',feedback,'nickname',nickname,'headline',headline,'photo',photo,
      'date',(created_at at time zone 'UTC')::date)) order by ord)
      from ranked where ord>greatest(0,p_offset) and ord<=greatest(0,p_offset)+10),'[]'::jsonb))
$$;
revoke all on function public.commerce_filtered_product_reviews(text,integer,text,integer) from public,anon,authenticated;
grant execute on function public.commerce_filtered_product_reviews(text,integer,text,integer) to service_role;
commit;
