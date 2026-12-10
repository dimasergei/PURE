begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

-- Guard new invoice creation across checkout, repeat orders and manual invoices.
-- Existing snapshots remain available for payments, fulfillment and refunds.
create function commerce_internal.reject_retired_goods()
returns trigger language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if exists (
    select 1 from jsonb_array_elements(new.request_data -> 'items') as item
    where item ->> 'id' in (
      'copper-peptide-scalp-serum', 'copper-peptide-shampoo', 'copper-peptide-face-serum',
      'peptide-night-moisturizer', 'peptide-body-lotion', 'copper-peptide-body-cream',
      'peptide-conditioner', 'copper-peptide-balm', 'face-care-pair', 'nad-face-serum',
      'hair-care-set', 'body-care-set'
    )
  ) then
    raise exception 'This product has been retired. Remove it from your cart.' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function commerce_internal.reject_retired_goods() from public;
create trigger refuse_retired_goods before insert on public.commerce_invoices
for each row when (new.kind = 'goods') execute function commerce_internal.reject_retired_goods();
commit;
