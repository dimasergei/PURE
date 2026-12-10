-- Order-level ratings and their credits stay in the original tables. A product
-- review is a separate voluntary submission against one verified purchase.
create table public.commerce_product_reviews (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null,
  invoice_id uuid not null references public.commerce_invoices(id),
  product_id text not null check (product_id ~ '^[a-z0-9][a-z0-9-]{0,79}$'),
  rating smallint not null check (rating between 1 and 5),
  feedback text not null check (char_length(btrim(feedback)) between 1 and 1500),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  moderated_at timestamptz,
  unique(customer_id,product_id)
);
create index commerce_product_review_public_idx on public.commerce_product_reviews(product_id,created_at desc,id desc) where status='approved';
create index commerce_product_review_queue_idx on public.commerce_product_reviews(status,created_at,id);
alter table public.commerce_product_reviews enable row level security;
revoke all on public.commerce_product_reviews from public, anon, authenticated, service_role;

-- Use the authenticated customer's due invitation, invoice, and finalized
-- priced line IDs, even if an old invoice request lists different items.
create function commerce_internal.product_review_invoice(p_customer uuid,p_product text)
returns uuid language sql stable security definer set search_path=pg_catalog,pg_temp as $$
  select i.id from public.commerce_review_invitations q
  join public.commerce_invoices i on i.id=q.invoice_id and i.customer_id=q.customer_id
  where q.customer_id=p_customer and q.due_at<=now()
    and i.kind='goods' and i.status='delivered' and i.paid_at is not null
    and i.pricing->'lines' @> jsonb_build_array(jsonb_build_object('id',p_product))
  order by q.due_at desc,i.id limit 1
$$;
create index if not exists commerce_review_invitation_due_customer_idx on public.commerce_review_invitations(customer_id,due_at desc);
revoke all on function commerce_internal.product_review_invoice(uuid,text) from public,anon,authenticated,service_role;

create function public.commerce_product_review_eligibility(p_customer uuid,p_product text)
returns jsonb language sql stable security definer set search_path=pg_catalog,pg_temp as $$
  select jsonb_build_object('status',coalesce(
    (select status from public.commerce_product_reviews where customer_id=p_customer and product_id=p_product),
    case when commerce_internal.product_review_invoice(p_customer,p_product) is null then 'ineligible' else 'eligible' end))
$$;

create function public.commerce_submit_product_review(p_customer uuid,p_product text,p_rating integer,p_feedback text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare source_invoice uuid;
begin
  if p_rating is null or p_rating not between 1 and 5 or p_product is null
    or p_product !~ '^[a-z0-9][a-z0-9-]{0,79}$' or p_feedback is null
    or char_length(btrim(p_feedback)) not between 1 and 1500 then
    raise exception 'Invalid product review' using errcode='22023';
  end if;
  source_invoice:=commerce_internal.product_review_invoice(p_customer,p_product);
  if source_invoice is null then raise exception 'No eligible purchase' using errcode='22023'; end if;
  insert into public.commerce_product_reviews(customer_id,invoice_id,product_id,rating,feedback)
    values(p_customer,source_invoice,p_product,p_rating,btrim(p_feedback)) on conflict(customer_id,product_id) do nothing;
  if not found then raise exception 'A review already exists' using errcode='22023'; end if;
  return jsonb_build_object('status','pending');
end $$;

create function public.commerce_product_review_summaries(p_products text[])
returns jsonb language sql stable security definer set search_path=pg_catalog,pg_temp as $$
  select coalesce(jsonb_object_agg(product_id,summary),'{}'::jsonb)
  from (
    select p.product_id,jsonb_build_object('count',count(r.id),'rating',round(avg(r.rating),1),
      'distribution',jsonb_build_array(count(*) filter (where r.rating=1),count(*) filter (where r.rating=2),
        count(*) filter (where r.rating=3),count(*) filter (where r.rating=4),count(*) filter (where r.rating=5))) summary
    from (select distinct unnest(p_products[1:60]) product_id) p left join public.commerce_product_reviews r
      on r.product_id=p.product_id and r.status='approved' group by p.product_id
  ) summarized
$$;

create function public.commerce_product_review_page(p_product text,p_offset integer)
returns jsonb language sql stable security definer set search_path=pg_catalog,pg_temp as $$
  select (public.commerce_product_review_summaries(array[p_product])->p_product)
    || jsonb_build_object('reviews',coalesce((select jsonb_agg(jsonb_build_object(
      'rating',r.rating,'feedback',r.feedback,'date',(r.created_at at time zone 'UTC')::date) order by r.created_at desc,r.id desc)
      from (select id,rating,feedback,created_at from public.commerce_product_reviews where product_id=p_product
        and status='approved' order by created_at desc,id desc limit 10 offset greatest(0,p_offset)) r),'[]'::jsonb))
$$;

create function public.commerce_product_review_queue(p_status text,p_offset integer)
returns jsonb language sql stable security definer set search_path=pg_catalog,pg_temp as $$
  select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at,r.id),'[]'::jsonb) from
    (select id,product_id,rating,feedback,status,created_at from public.commerce_product_reviews where status=p_status
     order by created_at,id limit 26 offset greatest(0,p_offset)) r
$$;

create function public.commerce_moderate_product_review(p_id uuid,p_previous text,p_status text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
begin
  if p_status is null or p_status not in ('approved','rejected') or p_status=p_previous then
    raise exception 'Invalid moderation action' using errcode='22023';
  end if;
  update public.commerce_product_reviews set status=p_status,moderated_at=now() where id=p_id and status=p_previous;
  if not found then raise exception 'Review has changed' using errcode='22023'; end if;
  return jsonb_build_object('status',p_status);
end $$;
revoke all on function public.commerce_product_review_eligibility(uuid,text),public.commerce_submit_product_review(uuid,text,integer,text),
  public.commerce_product_review_summaries(text[]),public.commerce_product_review_page(text,integer),
  public.commerce_product_review_queue(text,integer),public.commerce_moderate_product_review(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.commerce_product_review_eligibility(uuid,text),public.commerce_submit_product_review(uuid,text,integer,text),
  public.commerce_product_review_summaries(text[]),public.commerce_product_review_page(text,integer),
  public.commerce_product_review_queue(text,integer),public.commerce_moderate_product_review(uuid,text,text) to service_role;
