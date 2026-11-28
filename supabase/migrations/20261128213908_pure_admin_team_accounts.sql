-- Named staff accounts reuse the existing password and session owner keys.
-- This additive migration deliberately does not provision accounts or change
-- credentials: the existing owner password must survive the rollout unchanged.
create table pure_admin.accounts (
  owner_hash text primary key check (owner_hash ~ '^[a-f0-9]{64}$'),
  username text not null unique check (username ~ '^[a-z0-9][a-z0-9_.-]{2,31}$'),
  role text not null check (role in ('ADMIN', 'TEAM')),
  email text check (
    email is null or (
      email = lower(btrim(email)) and length(email) <= 254
      and email ~ '^[^[:space:],;<>@]+@[^[:space:],;<>@]+\.[^[:space:],;<>@]+$'
    )
  ),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (role = 'ADMIN' or email is not null)
);

alter table pure_admin.accounts enable row level security;
revoke all on pure_admin.accounts from public, anon, authenticated;
grant select, insert, update, delete on pure_admin.accounts to service_role;

create function public.pure_admin_get_account(p_username text)
returns table(owner_hash text, username text, role text, email text)
language sql stable security invoker set search_path = pg_catalog, pg_temp as $$
  select a.owner_hash, a.username, a.role, a.email
  from pure_admin.accounts a
  where a.username = lower(btrim(p_username)) and a.active;
$$;

create function public.pure_admin_get_account_by_owner(p_owner_hash text)
returns table(owner_hash text, username text, role text, email text)
language sql stable security invoker set search_path = pg_catalog, pg_temp as $$
  select a.owner_hash, a.username, a.role, a.email
  from pure_admin.accounts a
  where a.owner_hash = p_owner_hash and a.active;
$$;

create function public.pure_admin_resolve_session(p_session_hash text)
returns table(expires_at timestamptz, owner_hash text, username text, role text)
language sql stable security invoker set search_path = pg_catalog, pg_temp as $$
  select s.expires_at, a.owner_hash, a.username, a.role
  from pure_admin.sessions s
  join pure_admin.accounts a on a.owner_hash = s.owner_hash
  where s.session_hash = p_session_hash
    and s.revoked_at is null and s.expires_at > now() and a.active;
$$;

-- Password/session helpers remain compatible with the previous deployment while
-- the owner account is provisioned. A mapped inactive account always fails.
-- Session resolution above requires a current active account on every request.
create or replace function public.pure_admin_create_password_session(
  p_session_hash text, p_owner_hash text, p_expires_at timestamptz, p_password_hash text
) returns boolean language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare account_active boolean;
begin
  if p_session_hash is null or p_session_hash !~ '^[a-f0-9]{64}$'
     or p_owner_hash is null or p_owner_hash !~ '^[a-f0-9]{64}$'
     or p_expires_at is null or p_expires_at <= now()
     or p_expires_at > now() + interval '7 days 1 minute' then
    raise exception 'Invalid admin session';
  end if;
  select a.active into account_active from pure_admin.accounts a
    where a.owner_hash = p_owner_hash for share;
  if found and not account_active then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended('pure-admin-password:' || p_owner_hash, 0));
  if not exists (
    select 1 from pure_admin.credentials
    where owner_hash = p_owner_hash and password_hash = p_password_hash
  ) then return false; end if;
  insert into pure_admin.sessions(session_hash, owner_hash, expires_at)
    values (p_session_hash, p_owner_hash, p_expires_at);
  delete from pure_admin.password_attempts where owner_hash = p_owner_hash;
  delete from pure_admin.sessions where expires_at < now() - interval '1 day';
  return true;
end;
$$;

create or replace function public.pure_admin_set_password(
  p_nonce_hash text, p_owner_hash text, p_password_hash text,
  p_session_hash text, p_expires_at timestamptz
) returns boolean language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare consumed integer; account_active boolean;
begin
  if p_nonce_hash is null or p_nonce_hash !~ '^[a-f0-9]{64}$'
     or p_owner_hash is null or p_owner_hash !~ '^[a-f0-9]{64}$'
     or p_session_hash is null or p_session_hash !~ '^[a-f0-9]{64}$'
     or p_password_hash is null or p_password_hash !~ '^scrypt-v1\$[a-f0-9]{32}\$[a-f0-9]{128}$'
     or p_expires_at is null or p_expires_at <= now()
     or p_expires_at > now() + interval '7 days 1 minute' then
    raise exception 'Invalid password setup';
  end if;
  select a.active into account_active from pure_admin.accounts a
    where a.owner_hash = p_owner_hash for share;
  if found and not account_active then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended('pure-admin-password:' || p_owner_hash, 0));
  update pure_admin.login_requests set consumed_at = now()
    where nonce_hash = p_nonce_hash and owner_hash = p_owner_hash
      and purpose = 'password_setup' and consumed_at is null and expires_at > now();
  get diagnostics consumed = row_count;
  if consumed <> 1 then return false; end if;
  insert into pure_admin.credentials(owner_hash, password_hash)
    values (p_owner_hash, p_password_hash)
    on conflict (owner_hash) do update
      set password_hash = excluded.password_hash, updated_at = now();
  update pure_admin.sessions set revoked_at = now()
    where owner_hash = p_owner_hash and revoked_at is null;
  update pure_admin.login_requests set consumed_at = now()
    where owner_hash = p_owner_hash and consumed_at is null;
  delete from pure_admin.password_attempts where owner_hash = p_owner_hash;
  insert into pure_admin.sessions(session_hash, owner_hash, expires_at)
    values (p_session_hash, p_owner_hash, p_expires_at);
  return true;
end;
$$;

revoke all on function public.pure_admin_get_account(text) from public, anon, authenticated;
revoke all on function public.pure_admin_get_account_by_owner(text) from public, anon, authenticated;
revoke all on function public.pure_admin_resolve_session(text) from public, anon, authenticated;
revoke all on function public.pure_admin_create_password_session(text,text,timestamptz,text) from public, anon, authenticated;
revoke all on function public.pure_admin_set_password(text,text,text,text,timestamptz) from public, anon, authenticated;
grant execute on function public.pure_admin_get_account(text) to service_role;
grant execute on function public.pure_admin_get_account_by_owner(text) to service_role;
grant execute on function public.pure_admin_resolve_session(text) to service_role;
grant execute on function public.pure_admin_create_password_session(text,text,timestamptz,text) to service_role;
grant execute on function public.pure_admin_set_password(text,text,text,text,timestamptz) to service_role;
