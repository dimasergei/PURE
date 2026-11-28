-- Durable owner-only Studio conversations. Provider calls happen only after a
-- successful atomic begin_turn; request tombstones prevent paid-call replays.
create table pure_admin.studio_threads (
  id uuid primary key default gen_random_uuid(),
  owner_hash text not null references pure_admin.accounts(owner_hash) on delete cascade,
  title text not null default 'New conversation' check (char_length(title) between 1 and 120),
  focus text not null default 'general' check (focus in ('general','suppliers','logistics','fulfillment','strategy')),
  model text not null default '' check (char_length(model) <= 200 and model !~ '[[:cntrl:]]'),
  context text not null default '' check (char_length(context) <= 12000),
  messages jsonb not null default '[]' check (
    jsonb_typeof(messages) = 'array' and jsonb_array_length(messages) <= 200 and pg_column_size(messages) <= 262144
  ),
  version integer not null default 1 check (version > 0),
  active_request uuid,
  lease_expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((active_request is null) = (lease_expires_at is null))
);
create index pure_admin_studio_threads_owner_recent on pure_admin.studio_threads(owner_hash,updated_at desc,id);

create table pure_admin.studio_requests (
  owner_hash text not null references pure_admin.accounts(owner_hash) on delete cascade,
  request_id uuid not null,
  -- Retain this identifier after a thread is deleted; no conversation text is
  -- retained here. Reusing a deleted thread's request cannot trigger a new call.
  thread_id uuid not null,
  fingerprint text not null check (fingerprint ~ '^[a-f0-9]{64}$'),
  model text not null check (char_length(model) between 1 and 200),
  status text not null check (status in ('running','completed','failed','stopped')),
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  primary key(owner_hash,request_id),
  check ((status = 'running') = (finished_at is null))
);
create index pure_admin_studio_requests_thread on pure_admin.studio_requests(owner_hash,thread_id);
alter table pure_admin.studio_threads enable row level security;
alter table pure_admin.studio_requests enable row level security;
revoke all on pure_admin.studio_threads,pure_admin.studio_requests from public,anon,authenticated,service_role;
grant select,insert,update,delete on pure_admin.studio_threads to service_role;
grant select,insert,update on pure_admin.studio_requests to service_role;

create function pure_admin.studio_assert_admin(p_actor_owner_hash text)
returns void language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
begin
  perform 1 from pure_admin.accounts a where a.owner_hash=p_actor_owner_hash and a.active and a.role='ADMIN' for share;
  if not found then raise exception using errcode='42501',message='Studio requires an active ADMIN account'; end if;
end;
$$;

create function pure_admin.studio_thread_json(p_thread_id uuid)
returns jsonb language sql stable security invoker set search_path=pg_catalog,pg_temp as $$
  select jsonb_build_object('id',t.id,'title',t.title,'focus',t.focus,'model',t.model,'context',t.context,
    'messages',t.messages,'version',t.version,'active_request',t.active_request,'lease_expires_at',t.lease_expires_at,
    'created_at',t.created_at,'updated_at',t.updated_at)
  from pure_admin.studio_threads t where t.id=p_thread_id;
$$;

create function pure_admin.studio_expire_turn(p_thread_id uuid)
returns boolean language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare t pure_admin.studio_threads%rowtype;
begin
  select * into t from pure_admin.studio_threads where id=p_thread_id for update;
  if not found or t.active_request is null or t.lease_expires_at>now() then return false; end if;
  update pure_admin.studio_requests set status='failed',finished_at=now()
    where owner_hash=t.owner_hash and request_id=t.active_request and status='running';
  update pure_admin.studio_threads set messages=t.messages||jsonb_build_array(jsonb_build_object(
      'role','assistant','content','','request_id',t.active_request,'model',t.model,
      'status','failed','reason','lease_expired','usage','{}'::jsonb,'created_at',now())),
    active_request=null,lease_expires_at=null,version=version+1,updated_at=now()
    where id=t.id;
  return true;
end;
$$;

create function public.pure_admin_studio_list_threads(p_actor_owner_hash text)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare thread_id uuid; result jsonb;
begin
  perform pure_admin.studio_assert_admin(p_actor_owner_hash);
  for thread_id in select id from pure_admin.studio_threads
    where owner_hash=p_actor_owner_hash and lease_expires_at<=now() order by id loop
    perform pure_admin.studio_expire_turn(thread_id);
  end loop;
  select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'title',t.title,'focus',t.focus,'model',t.model,
    'version',t.version,'message_count',jsonb_array_length(t.messages),'active_request',t.active_request,
    'lease_expires_at',t.lease_expires_at,'created_at',t.created_at,'updated_at',t.updated_at)
    order by t.updated_at desc,t.id),'[]'::jsonb) into result
    from pure_admin.studio_threads t where t.owner_hash=p_actor_owner_hash;
  return result;
end;
$$;

create function public.pure_admin_studio_get_thread(p_actor_owner_hash text,p_thread_id uuid)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
begin
  perform pure_admin.studio_assert_admin(p_actor_owner_hash);
  perform 1 from pure_admin.studio_threads where id=p_thread_id and owner_hash=p_actor_owner_hash for update;
  if not found then raise exception using errcode='P0002',message='Studio conversation unavailable'; end if;
  perform pure_admin.studio_expire_turn(p_thread_id);
  return pure_admin.studio_thread_json(p_thread_id);
end;
$$;

create function public.pure_admin_studio_save_thread(
  p_actor_owner_hash text,p_thread_id uuid default null,p_expected_version integer default null,
  p_title text default null,p_focus text default null,p_model text default null,p_context text default null
) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare t pure_admin.studio_threads%rowtype; saved_id uuid; new_title text; new_focus text; new_model text; new_context text;
begin
  perform pure_admin.studio_assert_admin(p_actor_owner_hash);
  if p_thread_id is not null then
    select * into t from pure_admin.studio_threads where id=p_thread_id and owner_hash=p_actor_owner_hash for update;
    if not found then raise exception using errcode='P0002',message='Studio conversation unavailable'; end if;
    perform pure_admin.studio_expire_turn(p_thread_id);
    select * into t from pure_admin.studio_threads where id=p_thread_id;
    if p_expected_version is null or p_expected_version<1 then
      raise exception using errcode='22023',message='Conversation version required';
    end if;
    if t.version<>p_expected_version or t.active_request is not null then
      raise exception using errcode='40001',message='Conversation changed or response is running';
    end if;
  elsif p_expected_version is not null and p_expected_version<>0 then
    raise exception using errcode='22023',message='New conversation cannot have an existing version';
  end if;
  new_title:=case when p_title is null then coalesce(t.title,'New conversation') else btrim(p_title) end;
  new_focus:=coalesce(p_focus,t.focus,'general');
  new_model:=case when p_model is null then coalesce(t.model,'') else btrim(p_model) end;
  new_context:=coalesce(p_context,t.context,'');
  if char_length(new_title) not between 1 and 120
    or new_focus not in ('general','suppliers','logistics','fulfillment','strategy')
    or char_length(new_model)>200 or new_model~'[[:cntrl:]]' or char_length(new_context)>12000 then
    raise exception using errcode='22023',message='Invalid conversation settings';
  end if;
  if p_thread_id is null then
    perform pg_advisory_xact_lock(hashtextextended('pure-studio-owner:'||p_actor_owner_hash,0));
    if (select count(*) from pure_admin.studio_threads where owner_hash=p_actor_owner_hash)>=100 then
      raise exception using errcode='54000',message='Conversation limit reached';
    end if;
    insert into pure_admin.studio_threads(owner_hash,title,focus,model,context)
      values(p_actor_owner_hash,new_title,new_focus,new_model,new_context) returning id into saved_id;
  else
    saved_id:=p_thread_id;
    if (t.title,t.focus,t.model,t.context) is distinct from (new_title,new_focus,new_model,new_context) then
      update pure_admin.studio_threads set title=new_title,focus=new_focus,model=new_model,context=new_context,
        version=version+1,updated_at=now() where id=saved_id;
    end if;
  end if;
  return pure_admin.studio_thread_json(saved_id);
end;
$$;

create function public.pure_admin_studio_delete_thread(p_actor_owner_hash text,p_thread_id uuid,p_expected_version integer)
returns boolean language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare t pure_admin.studio_threads%rowtype;
begin
  perform pure_admin.studio_assert_admin(p_actor_owner_hash);
  select * into t from pure_admin.studio_threads where id=p_thread_id and owner_hash=p_actor_owner_hash for update;
  if not found then raise exception using errcode='P0002',message='Studio conversation unavailable'; end if;
  perform pure_admin.studio_expire_turn(p_thread_id);
  select * into t from pure_admin.studio_threads where id=p_thread_id;
  if p_expected_version is null or p_expected_version<1 then
    raise exception using errcode='22023',message='Conversation version required';
  end if;
  if t.version<>p_expected_version or t.active_request is not null then
    raise exception using errcode='40001',message='Conversation changed or response is running';
  end if;
  delete from pure_admin.studio_threads where id=p_thread_id and owner_hash=p_actor_owner_hash;
  return true;
end;
$$;

create function public.pure_admin_studio_begin_turn(
  p_actor_owner_hash text,p_thread_id uuid,p_expected_version integer,
  p_request_id uuid,p_user_text text,p_model text
) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare t pure_admin.studio_threads%rowtype; previous pure_admin.studio_requests%rowtype;
  fingerprint text; next_messages jsonb; selected_model text;
begin
  perform pure_admin.studio_assert_admin(p_actor_owner_hash);
  selected_model:=btrim(p_model);
  if p_request_id is null or p_user_text is null or char_length(btrim(p_user_text))=0
    or char_length(p_user_text)>16000 or octet_length(p_user_text)>64000
    or selected_model is null or char_length(selected_model) not between 1 and 200
    or selected_model~'[[:cntrl:]]' then
    raise exception using errcode='22023',message='Invalid Studio message or model';
  end if;
  fingerprint:=encode(sha256(convert_to(jsonb_build_array(p_thread_id,p_user_text,selected_model)::text,'UTF8')),'hex');
  select * into t from pure_admin.studio_threads where id=p_thread_id and owner_hash=p_actor_owner_hash for update;
  if not found then raise exception using errcode='P0002',message='Studio conversation unavailable'; end if;
  perform pure_admin.studio_expire_turn(p_thread_id);
  select * into t from pure_admin.studio_threads where id=p_thread_id;
  select * into previous from pure_admin.studio_requests
    where owner_hash=p_actor_owner_hash and request_id=p_request_id;
  if found then
    if previous.thread_id<>p_thread_id or previous.fingerprint<>fingerprint then
      raise exception using errcode='23505',message='Request identifier was already used for different input';
    end if;
    return jsonb_build_object('started',false,'status',previous.status,'thread',pure_admin.studio_thread_json(p_thread_id));
  end if;
  if p_expected_version is null or p_expected_version<1 then
    raise exception using errcode='22023',message='Conversation version required';
  end if;
  if t.version<>p_expected_version or t.active_request is not null then
    raise exception using errcode='40001',message='Conversation changed or response is running';
  end if;
  next_messages:=t.messages||jsonb_build_array(jsonb_build_object('role','user','content',p_user_text,
    'request_id',p_request_id,'model',selected_model,'created_at',now()));
  -- Reserve two message slots and 70 KiB for the complete maximum response,
  -- usage object and metadata BEFORE authorizing an external paid request.
  if jsonb_array_length(t.messages)+2>200 or pg_column_size(next_messages)+71680>262144 then
    raise exception using errcode='54000',message='Conversation history is full; start a new conversation';
  end if;
  insert into pure_admin.studio_requests(owner_hash,request_id,thread_id,fingerprint,model,status)
    values(p_actor_owner_hash,p_request_id,p_thread_id,fingerprint,selected_model,'running');
  update pure_admin.studio_threads set messages=next_messages,model=selected_model,version=version+1,
    active_request=p_request_id,lease_expires_at=now()+interval '330 seconds',updated_at=now() where id=p_thread_id;
  return jsonb_build_object('started',true,'status','running','thread',pure_admin.studio_thread_json(p_thread_id));
end;
$$;

create function public.pure_admin_studio_finish_turn(
  p_actor_owner_hash text,p_thread_id uuid,p_request_id uuid,p_content text,
  p_model text,p_status text,p_usage jsonb default '{}'
) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare t pure_admin.studio_threads%rowtype; request pure_admin.studio_requests%rowtype;
  next_messages jsonb; selected_model text; usage jsonb;
begin
  perform pure_admin.studio_assert_admin(p_actor_owner_hash);
  select * into t from pure_admin.studio_threads where id=p_thread_id and owner_hash=p_actor_owner_hash for update;
  if not found then raise exception using errcode='P0002',message='Studio conversation unavailable'; end if;
  perform pure_admin.studio_expire_turn(p_thread_id);
  select * into t from pure_admin.studio_threads where id=p_thread_id;
  select * into request from pure_admin.studio_requests
    where owner_hash=p_actor_owner_hash and request_id=p_request_id and thread_id=p_thread_id;
  if not found then raise exception using errcode='P0002',message='Studio response request unavailable'; end if;
  -- Retries never append twice. In particular an expired worker cannot overwrite
  -- a subsequent turn or revive the generation by completing its old request.
  if request.status<>'running' then return pure_admin.studio_thread_json(p_thread_id); end if;
  if t.active_request is distinct from p_request_id or t.lease_expires_at<=now() then
    raise exception using errcode='40001',message='Studio response lease is no longer active';
  end if;
  selected_model:=coalesce(nullif(btrim(p_model),''),request.model);
  usage:=coalesce(p_usage,'{}'::jsonb);
  if p_content is null or octet_length(p_content)>64000 or char_length(p_content)>64000
    or p_status is null or p_status not in ('completed','failed','stopped')
    or (p_status='completed' and char_length(btrim(p_content))=0)
    or char_length(selected_model) not between 1 and 200 or selected_model~'[[:cntrl:]]'
    or jsonb_typeof(usage)<>'object' or pg_column_size(usage)>4096 then
    raise exception using errcode='22023',message='Invalid Studio response';
  end if;
  next_messages:=t.messages||jsonb_build_array(jsonb_build_object('role','assistant','content',p_content,
    'request_id',p_request_id,'model',selected_model,'status',p_status,'usage',usage,'created_at',now()));
  if jsonb_array_length(next_messages)>200 or pg_column_size(next_messages)>262144 then
    raise exception using errcode='54000',message='Studio response exceeds conversation storage';
  end if;
  update pure_admin.studio_requests set status=p_status,finished_at=now()
    where owner_hash=p_actor_owner_hash and request_id=p_request_id;
  update pure_admin.studio_threads set messages=next_messages,active_request=null,lease_expires_at=null,
    version=version+1,updated_at=now() where id=p_thread_id;
  return pure_admin.studio_thread_json(p_thread_id);
end;
$$;

revoke all on function pure_admin.studio_assert_admin(text) from public,anon,authenticated;
revoke all on function pure_admin.studio_thread_json(uuid) from public,anon,authenticated;
revoke all on function pure_admin.studio_expire_turn(uuid) from public,anon,authenticated;
revoke all on function public.pure_admin_studio_list_threads(text) from public,anon,authenticated;
revoke all on function public.pure_admin_studio_get_thread(text,uuid) from public,anon,authenticated;
revoke all on function public.pure_admin_studio_save_thread(text,uuid,integer,text,text,text,text) from public,anon,authenticated;
revoke all on function public.pure_admin_studio_delete_thread(text,uuid,integer) from public,anon,authenticated;
revoke all on function public.pure_admin_studio_begin_turn(text,uuid,integer,uuid,text,text) from public,anon,authenticated;
revoke all on function public.pure_admin_studio_finish_turn(text,uuid,uuid,text,text,text,jsonb) from public,anon,authenticated;
grant execute on function pure_admin.studio_assert_admin(text) to service_role;
grant execute on function pure_admin.studio_thread_json(uuid) to service_role;
grant execute on function pure_admin.studio_expire_turn(uuid) to service_role;
grant execute on function public.pure_admin_studio_list_threads(text) to service_role;
grant execute on function public.pure_admin_studio_get_thread(text,uuid) to service_role;
grant execute on function public.pure_admin_studio_save_thread(text,uuid,integer,text,text,text,text) to service_role;
grant execute on function public.pure_admin_studio_delete_thread(text,uuid,integer) to service_role;
grant execute on function public.pure_admin_studio_begin_turn(text,uuid,integer,uuid,text,text) to service_role;
grant execute on function public.pure_admin_studio_finish_turn(text,uuid,uuid,text,text,text,jsonb) to service_role;
