-- Staff management preserves the real ADMIN identity of delegated sessions.
alter table pure_admin.accounts
  add column id uuid not null default gen_random_uuid(),
  add column version integer not null default 1 check (version > 0),
  add constraint pure_admin_accounts_id_key unique (id);

alter table pure_admin.sessions
  add column acting_as_owner_hash text
    check (acting_as_owner_hash is null or acting_as_owner_hash ~ '^[a-f0-9]{64}$')
    references pure_admin.accounts(owner_hash) on delete set null;

create table pure_admin.team_account_audit (
  id uuid primary key default gen_random_uuid(),
  actor_account_id uuid not null,
  target_account_id uuid not null,
  action text not null check (action in ('team_account_updated', 'team_view_started', 'team_view_stopped')),
  changed_fields text[] not null default '{}' check (changed_fields <@ array['username','email','password']::text[]),
  created_at timestamptz not null default now()
);
-- Identifiers survive account removal. No submitted values, credential hashes,
-- session hashes, or reset proofs are copied into the audit log.
create index pure_admin_team_account_audit_target_recent
  on pure_admin.team_account_audit(target_account_id, created_at desc);
alter table pure_admin.team_account_audit enable row level security;
revoke all on pure_admin.team_account_audit from public, anon, authenticated, service_role;
grant select, insert on pure_admin.team_account_audit to service_role;

create function public.pure_admin_resolve_workspace_session(p_session_hash text)
returns table (
  expires_at timestamptz, owner_hash text, username text, role text,
  acting_as_id uuid, acting_as_owner_hash text, acting_as_username text
) language sql stable security invoker set search_path = pg_catalog, pg_temp as $$
  select s.expires_at, actor.owner_hash, actor.username, actor.role,
    target.id, target.owner_hash, target.username
  from pure_admin.sessions s
  join pure_admin.accounts actor on actor.owner_hash = s.owner_hash and actor.active
  left join pure_admin.accounts target on target.owner_hash = s.acting_as_owner_hash
    and actor.role = 'ADMIN' and target.role = 'TEAM' and target.active
  where s.session_hash = p_session_hash and s.revoked_at is null and s.expires_at > now();
$$;

create function public.pure_admin_list_team_accounts(p_actor_owner_hash text)
returns table(id uuid, username text, email text, role text, active boolean, version integer)
language plpgsql stable security invoker set search_path = pg_catalog, pg_temp as $$
begin
  if not exists (
    select 1 from pure_admin.accounts actor
    where actor.owner_hash = p_actor_owner_hash and actor.role = 'ADMIN' and actor.active
  ) then raise exception using errcode = '42501', message = 'Administrator access required'; end if;
  return query
    select a.id, a.username, a.email, a.role, a.active, a.version
    from pure_admin.accounts a where a.role = 'TEAM' order by a.username, a.id;
end;
$$;

create function public.pure_admin_manage_team_account(
  p_actor_owner_hash text, p_account_id uuid, p_expected_version integer,
  p_username text default null, p_email text default null, p_password_hash text default null
) returns table(id uuid, username text, email text, role text, active boolean, version integer)
language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare
  actor_id uuid;
  target pure_admin.accounts%rowtype;
  next_username text;
  next_email text;
  changed text[] := '{}';
begin
  -- Prevent concurrent actor deactivation/demotion while this write commits.
  select a.id into actor_id from pure_admin.accounts a
    where a.owner_hash = p_actor_owner_hash and a.role = 'ADMIN' and a.active for share;
  if not found then raise exception using errcode = '42501', message = 'Administrator access required'; end if;
  select a.* into target from pure_admin.accounts a
    where a.id = p_account_id and a.role = 'TEAM' for update;
  if not found then raise exception using errcode = 'P0002', message = 'TEAM account unavailable'; end if;
  if p_expected_version is null or p_expected_version < 1 then
    raise exception using errcode = '22023', message = 'Account version required';
  end if;
  if target.version <> p_expected_version then
    raise exception using errcode = '40001', message = 'Account changed; refresh before saving';
  end if;
  next_username := case when p_username is null then target.username else lower(btrim(p_username)) end;
  next_email := case when p_email is null then target.email else lower(btrim(p_email)) end;
  if next_username is null or next_username !~ '^[a-z0-9][a-z0-9_.-]{2,31}$'
    or next_email is null or length(next_email) > 254
    or next_email !~ '^[^[:space:],;<>@]+@[^[:space:],;<>@]+\.[^[:space:],;<>@]+$'
    or (p_password_hash is not null and p_password_hash !~ '^scrypt-v1\$[a-f0-9]{32}\$[a-f0-9]{128}$') then
    raise exception using errcode = '22023', message = 'Invalid TEAM account details';
  end if;
  -- Account row precedes credential lock, matching password sign-in/reset.
  perform pg_advisory_xact_lock(hashtextextended('pure-admin-password:' || target.owner_hash, 0));
  if next_username is distinct from target.username then changed := array_append(changed, 'username'); end if;
  if next_email is distinct from target.email then changed := array_append(changed, 'email'); end if;
  if p_password_hash is not null and not exists (
    select 1 from pure_admin.credentials c
    where c.owner_hash = target.owner_hash and c.password_hash = p_password_hash
  ) then changed := array_append(changed, 'password'); end if;

  if cardinality(changed) > 0 then
    update pure_admin.accounts a set username = next_username, email = next_email,
      version = a.version + 1, updated_at = now() where a.id = target.id;
    if 'password' = any(changed) then
      insert into pure_admin.credentials(owner_hash, password_hash)
        values (target.owner_hash, p_password_hash)
        on conflict (owner_hash) do update
          set password_hash = excluded.password_hash, updated_at = now();
    end if;
    -- A viewing ADMIN retains its own session and the return-to-ADMIN control.
    update pure_admin.sessions s set revoked_at = now()
      where s.owner_hash = target.owner_hash and s.revoked_at is null;
    update pure_admin.login_requests r set consumed_at = now()
      where r.owner_hash = target.owner_hash and r.consumed_at is null;
    delete from pure_admin.password_attempts where owner_hash = target.owner_hash;
    insert into pure_admin.team_account_audit(actor_account_id, target_account_id, action, changed_fields)
      values (actor_id, target.id, 'team_account_updated', changed);
  end if;
  return query select a.id, a.username, a.email, a.role, a.active, a.version
    from pure_admin.accounts a where a.id = target.id;
end;
$$;

create function public.pure_admin_set_team_view(
  p_actor_owner_hash text, p_actor_session_hash text, p_target_account_id uuid default null
) returns boolean language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare
  actor_id uuid;
  target_owner text;
  previous_owner text;
  previous_id uuid;
begin
  select a.id into actor_id from pure_admin.accounts a
    where a.owner_hash = p_actor_owner_hash and a.role = 'ADMIN' and a.active for share;
  if not found then raise exception using errcode = '42501', message = 'Administrator access required'; end if;
  if p_target_account_id is not null then
    select a.owner_hash into target_owner from pure_admin.accounts a
      where a.id = p_target_account_id and a.role = 'TEAM' and a.active for share;
    if not found then raise exception using errcode = 'P0002', message = 'Active TEAM account unavailable'; end if;
  end if;
  select s.acting_as_owner_hash into previous_owner from pure_admin.sessions s
    where s.session_hash = p_actor_session_hash and s.owner_hash = p_actor_owner_hash
      and s.revoked_at is null and s.expires_at > now() for update;
  if not found then raise exception using errcode = '42501', message = 'Active administrator session required'; end if;
  if previous_owner is not distinct from target_owner then return true; end if;
  update pure_admin.sessions s set acting_as_owner_hash = target_owner
    where s.session_hash = p_actor_session_hash and s.owner_hash = p_actor_owner_hash;
  if previous_owner is not null then
    select a.id into previous_id from pure_admin.accounts a where a.owner_hash = previous_owner;
    if previous_id is not null then
      insert into pure_admin.team_account_audit(actor_account_id, target_account_id, action)
        values (actor_id, previous_id, 'team_view_stopped');
    end if;
  end if;
  if target_owner is not null then
    insert into pure_admin.team_account_audit(actor_account_id, target_account_id, action)
      values (actor_id, p_target_account_id, 'team_view_started');
  end if;
  return true;
end;
$$;

-- Bind login to the username actually verified, preventing stale-username login
-- from minting a session after an administrator's concurrent rename.
create function public.pure_admin_create_account_password_session(
  p_session_hash text, p_owner_hash text, p_expires_at timestamptz,
  p_password_hash text, p_username text
) returns boolean language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
begin
  if p_session_hash is null or p_session_hash !~ '^[a-f0-9]{64}$'
    or p_owner_hash is null or p_owner_hash !~ '^[a-f0-9]{64}$'
    or p_expires_at is null or p_expires_at <= now()
    or p_expires_at > now() + interval '7 days 1 minute' then
    raise exception using errcode = '22023', message = 'Invalid account session';
  end if;
  perform 1 from pure_admin.accounts a where a.owner_hash = p_owner_hash
    and a.username = p_username and a.active for share;
  if not found then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended('pure-admin-password:' || p_owner_hash, 0));
  if not exists (select 1 from pure_admin.credentials c
    where c.owner_hash = p_owner_hash and c.password_hash = p_password_hash) then return false; end if;
  insert into pure_admin.sessions(session_hash, owner_hash, expires_at)
    values (p_session_hash, p_owner_hash, p_expires_at);
  delete from pure_admin.password_attempts where owner_hash = p_owner_hash;
  delete from pure_admin.sessions where expires_at < now() - interval '1 day';
  return true;
end;
$$;

-- Bind reset requests to the saved username/mailbox snapshot selected by the
-- server. A concurrent profile change either blocks this request or consumes
-- its nonce before a message sent to the old mailbox can reset the password.
create function public.pure_admin_request_account_password_setup(
  p_nonce_hash text, p_owner_hash text, p_ip_hash text, p_expires_at timestamptz,
  p_username text, p_email text
) returns text language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
begin
  perform 1 from pure_admin.accounts a where a.owner_hash = p_owner_hash and a.active
    and a.username = p_username and a.email is not distinct from p_email for share;
  if not found then return 'account_changed'; end if;
  return public.pure_admin_request_password_setup(p_nonce_hash, p_owner_hash, p_ip_hash, p_expires_at);
end;
$$;

revoke all on function public.pure_admin_resolve_workspace_session(text) from public, anon, authenticated;
revoke all on function public.pure_admin_list_team_accounts(text) from public, anon, authenticated;
revoke all on function public.pure_admin_manage_team_account(text,uuid,integer,text,text,text) from public, anon, authenticated;
revoke all on function public.pure_admin_set_team_view(text,text,uuid) from public, anon, authenticated;
revoke all on function public.pure_admin_create_account_password_session(text,text,timestamptz,text,text) from public, anon, authenticated;
revoke all on function public.pure_admin_request_account_password_setup(text,text,text,timestamptz,text,text) from public, anon, authenticated;
grant execute on function public.pure_admin_resolve_workspace_session(text) to service_role;
grant execute on function public.pure_admin_list_team_accounts(text) to service_role;
grant execute on function public.pure_admin_manage_team_account(text,uuid,integer,text,text,text) to service_role;
grant execute on function public.pure_admin_set_team_view(text,text,uuid) to service_role;
grant execute on function public.pure_admin_create_account_password_session(text,text,timestamptz,text,text) to service_role;
grant execute on function public.pure_admin_request_account_password_setup(text,text,text,timestamptz,text,text) to service_role;
