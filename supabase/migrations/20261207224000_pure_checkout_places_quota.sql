-- Only the server may reserve an outbound Google Places call. Keep address text,
-- place IDs, session tokens, and unmasked network identifiers out of the ledger.
create table commerce_internal.places_monthly_usage (
  billing_month date not null,
  operation text not null check (operation in ('autocomplete','details')),
  calls integer not null check (calls between 1 and 10000),
  primary key (billing_month, operation)
);
create table commerce_internal.places_peer_usage (
  peer_hash text primary key,
  minute_start timestamptz not null,
  calls integer not null check (calls between 1 and 30)
);
create index places_peer_usage_expiry_idx on commerce_internal.places_peer_usage(minute_start);
revoke all on commerce_internal.places_monthly_usage, commerce_internal.places_peer_usage from public, anon, authenticated;

create function public.pure_reserve_places_request(p_operation text, p_peer_hash text, p_month_limit integer)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  clock_at timestamptz := clock_timestamp();
  pacific timestamp := clock_at at time zone 'America/Los_Angeles';
  budget_month date := date_trunc('month', pacific)::date;
  minute_at timestamptz := date_trunc('minute', clock_at);
begin
  if p_operation is null or p_operation not in ('autocomplete','details')
     or p_peer_hash is null or p_peer_hash !~ '^[0-9a-f]{64}$'
     or p_month_limit is null or p_month_limit not between 1 and 10000 then
    return false;
  end if;
  -- Keep in-flight calls away from the monthly billing boundary.
  if pacific >= budget_month + interval '1 month' - interval '1 minute' then return false; end if;

  delete from commerce_internal.places_peer_usage where minute_start < minute_at - interval '1 day';
  insert into commerce_internal.places_peer_usage as p (peer_hash, minute_start, calls)
    values (p_peer_hash, minute_at, 1)
    on conflict (peer_hash) do update set minute_start=excluded.minute_start,
      calls=case when p.minute_start = excluded.minute_start then p.calls+1 else 1 end
    where p.minute_start < excluded.minute_start or (p.minute_start=excluded.minute_start and p.calls<30);
  if not found then return false; end if;

  insert into commerce_internal.places_monthly_usage as m (billing_month, operation, calls)
    values (budget_month, p_operation, 1)
    on conflict (billing_month, operation) do update set calls=m.calls+1 where m.calls < p_month_limit;
  return found;
end;
$$;
revoke all on function public.pure_reserve_places_request(text,text,integer) from public, anon, authenticated;
grant execute on function public.pure_reserve_places_request(text,text,integer) to service_role;
