-- Recognize the active GHK-Cu stock label while retaining the historical alias.
-- Only exact GHK-Cu 50 mg vials match. Stock, costs and reservation rules stay intact.
create or replace function commerce_internal.waterloo_stock_key(s public.pure_stock_items)
returns text language sql immutable set search_path=pg_catalog,pg_temp as $$
  select case
    when s.sku in ('GC-50-V','GK-50-V','RT-20-V','RT-30-V','TZ-10-V','TZ-30-V','WL-1010-V') and s.unit<>'vial' then null
    when s.sku in ('GC-50-V','GK-50-V') and lower(s.product_name)='ghk-cu' and a.strength='50mg' then 'ghk-cu-50mg'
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
