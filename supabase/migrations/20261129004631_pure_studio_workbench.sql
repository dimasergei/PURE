-- Owner-only workbench; legacy chat remains intact until its first work run.
create table pure_admin.studio_projects (
 id uuid primary key default gen_random_uuid(), owner_hash text not null references pure_admin.accounts(owner_hash) on delete cascade,
 name text not null check(char_length(name) between 1 and 120), instructions text not null default '' check(char_length(instructions)<=16000),
 archived boolean not null default false, version int not null default 1,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(owner_hash,id));
create index studio_projects_owner on pure_admin.studio_projects(owner_hash,updated_at desc,id);
create table pure_admin.studio_memories (
 id uuid primary key default gen_random_uuid(),owner_hash text not null references pure_admin.accounts(owner_hash) on delete cascade,project_id uuid,
 title text not null check(char_length(title) between 1 and 120),content text not null check(char_length(content) between 1 and 4000),version int not null default 1,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),foreign key(owner_hash,project_id) references pure_admin.studio_projects(owner_hash,id));
create index studio_memories_owner on pure_admin.studio_memories(owner_hash,project_id,updated_at desc,id);
create table pure_admin.studio_settings(owner_hash text primary key references pure_admin.accounts(owner_hash) on delete cascade,
 value jsonb not null default '{}' check(jsonb_typeof(value)='object' and pg_column_size(value)<=16384),version int not null default 1,updated_at timestamptz not null default now());
create table pure_admin.studio_records(owner_hash text not null references pure_admin.accounts(owner_hash) on delete cascade,
 namespace text not null check(namespace in ('connection','oauth','device','job','schedule')),key text not null check(char_length(key) between 1 and 160),
 value jsonb not null check(jsonb_typeof(value)='object' and pg_column_size(value)<=65536),version int not null default 1,
 expires_at timestamptz,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),primary key(owner_hash,namespace,key));
create index studio_records_expiry on pure_admin.studio_records(expires_at) where expires_at is not null;
alter table pure_admin.studio_threads add column project_id uuid references pure_admin.studio_projects(id),add column history_version int not null default 1 check(history_version in (1,2)),add column active_run_id uuid;
create table pure_admin.studio_runs(
 id uuid primary key default gen_random_uuid(),owner_hash text not null references pure_admin.accounts(owner_hash) on delete cascade,
 thread_id uuid not null references pure_admin.studio_threads(id) on delete cascade,project_id uuid references pure_admin.studio_projects(id),request_id uuid not null,
 mode text not null check(mode in ('chat','work')),text text not null check(char_length(text)<=16000),attachment_ids uuid[] not null default '{}',connection_ids uuid[] not null default '{}',routing jsonb not null,
 status text not null default 'queued' check(status in ('queued','running','waiting','completed','failed','cancelled')),version int not null default 1,cancel_requested boolean not null default false,selected_model text,
 budget_usd numeric not null default 0 check(budget_usd between 0 and 5),reserved_usd numeric not null default 0 check(reserved_usd>=0),spent_usd numeric not null default 0 check(spent_usd>=0),
 model_calls int not null default 0,tool_calls int not null default 0,last_event_seq bigint not null default 0,
 checkpoint jsonb not null default '{}' check(jsonb_typeof(checkpoint)='object' and pg_column_size(checkpoint)<=262144),
 worker_id uuid,lease_token uuid,lease_epoch bigint not null default 0,lease_expires_at timestamptz,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),finished_at timestamptz,unique(owner_hash,request_id));
create index studio_runs_thread on pure_admin.studio_runs(owner_hash,thread_id,created_at desc,id);
create index studio_runs_queue on pure_admin.studio_runs(status,updated_at) where status in ('queued','running','waiting');
create table pure_admin.studio_messages(id uuid primary key default gen_random_uuid(),owner_hash text not null references pure_admin.accounts(owner_hash) on delete cascade,
 thread_id uuid not null references pure_admin.studio_threads(id) on delete cascade,run_id uuid references pure_admin.studio_runs(id) on delete cascade,seq bigint not null,
 message jsonb not null check(jsonb_typeof(message)='object' and octet_length(message::text)<=262144),created_at timestamptz not null default now(),unique(thread_id,seq));
create index studio_messages_owner on pure_admin.studio_messages(owner_hash,thread_id,seq);
create table pure_admin.studio_run_events(run_id uuid not null references pure_admin.studio_runs(id) on delete cascade,seq bigint not null,
 type text not null check(type ~ '^[a-z][a-z0-9_.-]{0,63}$'),payload jsonb not null check(octet_length(payload::text)<=262144),created_at timestamptz not null default now(),primary key(run_id,seq));
create table pure_admin.studio_run_steps(id uuid primary key default gen_random_uuid(),run_id uuid not null references pure_admin.studio_runs(id) on delete cascade,
 key text not null check(char_length(key) between 1 and 160),kind text not null check(kind in ('model','tool')),name text not null check(char_length(name) between 1 and 200),
 request jsonb not null check(pg_column_size(request)<=262144),fingerprint text not null,effect_mode text not null check(effect_mode in ('read_only','idempotent','non_idempotent')),
 status text not null default 'started' check(status in ('started','completed','failed','unknown')),result jsonb check(pg_column_size(result)<=262144),
 idempotency_key uuid not null default gen_random_uuid(),reserved_usd numeric not null default 0,actual_usd numeric,created_at timestamptz not null default now(),finished_at timestamptz,unique(run_id,key));
create table pure_admin.studio_files(id uuid primary key default gen_random_uuid(),owner_hash text not null references pure_admin.accounts(owner_hash) on delete cascade,request_id uuid not null,
 project_id uuid,thread_id uuid references pure_admin.studio_threads(id) on delete set null,run_id uuid references pure_admin.studio_runs(id) on delete set null,
 name text not null check(char_length(name) between 1 and 240),mime text not null check(char_length(mime) between 1 and 150),size bigint not null check(size between 0 and 20971520),
 kind text not null check(kind in ('upload','artifact','voice')),status text not null default 'pending' check(status in ('pending','ready','failed','deleting')),
 bucket text not null default 'pure-studio-private' check(bucket='pure-studio-private'),object_path text not null unique,sha256 text check(sha256 ~ '^[a-f0-9]{64}$'),
 extraction_status text not null default 'pending' check(extraction_status in ('pending','ready','unsupported','failed')),extraction_characters int not null default 0,extraction_truncated boolean not null default false,
 version int not null default 1,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),foreign key(owner_hash,project_id) references pure_admin.studio_projects(owner_hash,id),unique(owner_hash,request_id));
create index studio_files_owner on pure_admin.studio_files(owner_hash,project_id,created_at desc,id);
create table pure_admin.studio_file_text(file_id uuid primary key references pure_admin.studio_files(id) on delete cascade,content text not null check(char_length(content)<=250000),search tsvector generated always as(to_tsvector('simple',content)) stored);
create index studio_file_search on pure_admin.studio_file_text using gin(search);

create function pure_admin.work_run_json(p_id uuid) returns jsonb language sql stable security invoker set search_path=pg_catalog,pg_temp as $$
 select to_jsonb(r)-'owner_hash'-'checkpoint'-'worker_id'-'lease_token'-'lease_epoch'-'lease_expires_at' from pure_admin.studio_runs r where id=p_id;$$;
create function pure_admin.work_file_json(p_id uuid) returns jsonb language sql stable security invoker set search_path=pg_catalog,pg_temp as $$
 select (to_jsonb(f)-'owner_hash'-'request_id'-'sha256'-'extraction_status'-'extraction_characters'-'extraction_truncated')||jsonb_build_object('extraction',jsonb_build_object('status',f.extraction_status,'characters',f.extraction_characters,'truncated',f.extraction_truncated)) from pure_admin.studio_files f where id=p_id;$$;
create function pure_admin.work_run_lock(p_actor text,p_id uuid,p_lease uuid default null,p_epoch bigint default null,p_dispatch boolean default false) returns pure_admin.studio_runs language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
 declare r pure_admin.studio_runs;begin perform pure_admin.studio_assert_admin(p_actor);select * into r from pure_admin.studio_runs where id=p_id and owner_hash=p_actor for update;
 if not found then raise exception using errcode='P0002',message='Run unavailable';end if;
 if p_lease is not null and (r.status<>'running' or r.lease_token is distinct from p_lease or r.lease_epoch is distinct from p_epoch or r.lease_expires_at<=now()) then raise exception using errcode='40001',message='Run lease changed';end if;
 if p_dispatch and r.cancel_requested then raise exception using errcode='57014',message='Run cancelled';end if;return r;end;$$;
create function pure_admin.work_append(p_run uuid,p_messages jsonb,p_events jsonb) returns void language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
 declare r pure_admin.studio_runs;item jsonb;n bigint;total bigint;cnt int;begin select * into r from pure_admin.studio_runs where id=p_run for update;
 if jsonb_typeof(p_messages)<>'array' or jsonb_typeof(p_events)<>'array' or jsonb_array_length(p_messages)>32 or jsonb_array_length(p_events)>100 then raise exception using errcode='22023',message='Invalid append batch';end if;
 perform 1 from pure_admin.studio_threads where id=r.thread_id for update;
 select coalesce(max(seq),0),count(*),coalesce(sum(octet_length(message::text)),0) into n,cnt,total from pure_admin.studio_messages where thread_id=r.thread_id;
 for item in select value from jsonb_array_elements(p_messages) loop
 if jsonb_typeof(item)<>'object' or item->>'role' is null or item->>'role' not in ('user','assistant','tool') or octet_length(item::text)>262144 then raise exception using errcode='22023',message='Invalid provider message';end if;
 n:=n+1;cnt:=cnt+1;total:=total+octet_length(item::text);if cnt>512 or total>2097152 then raise exception using errcode='54000',message='Conversation transcript full';end if;
 insert into pure_admin.studio_messages(owner_hash,thread_id,run_id,seq,message) values(r.owner_hash,r.thread_id,r.id,n,item);end loop;
 select coalesce(sum(octet_length(payload::text)),0) into total from pure_admin.studio_run_events where run_id=p_run;n:=r.last_event_seq;
 for item in select value from jsonb_array_elements(p_events) loop
 if jsonb_typeof(item)<>'object' or item->>'type' is null or jsonb_typeof(item->'payload') is null then raise exception using errcode='22023',message='Invalid event';end if;
 n:=n+1;total:=total+octet_length((item->'payload')::text);if n>4000 or total>2097152 then raise exception using errcode='54000',message='Run event limit reached';end if;
 insert into pure_admin.studio_run_events(run_id,seq,type,payload) values(p_run,n,item->>'type',item->'payload');end loop;
 update pure_admin.studio_runs set last_event_seq=n where id=p_run;end;$$;

create function public.pure_admin_studio_project_list(p_actor_owner_hash text,p_include_archived boolean default false) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare result jsonb;begin perform pure_admin.studio_assert_admin(p_actor_owner_hash);select coalesce(jsonb_agg(to_jsonb(p)-'owner_hash' order by updated_at desc,id),'[]') into result from pure_admin.studio_projects p where owner_hash=p_actor_owner_hash and (p_include_archived or not archived);return result;end;$$;
create function public.pure_admin_studio_project_save(p_actor_owner_hash text,p_id uuid,p_expected_version int,p_name text,p_instructions text,p_archived boolean default false) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare p pure_admin.studio_projects;begin perform pure_admin.studio_assert_admin(p_actor_owner_hash);perform pg_advisory_xact_lock(hashtextextended('studio-project:'||p_actor_owner_hash,0));
if p_id is null then
 if p_expected_version is not null then raise exception using errcode='22023',message='New project has no version';end if;
 if (select count(*) from pure_admin.studio_projects where owner_hash=p_actor_owner_hash)>=100 then raise exception using errcode='54000',message='Project limit reached';end if;
 insert into pure_admin.studio_projects(owner_hash,name,instructions,archived) values(p_actor_owner_hash,btrim(p_name),p_instructions,p_archived) returning * into p;
else update pure_admin.studio_projects set name=btrim(p_name),instructions=p_instructions,archived=p_archived,version=version+1,updated_at=now() where id=p_id and owner_hash=p_actor_owner_hash and version=p_expected_version returning * into p;
 if not found then raise exception using errcode='40001',message='Project changed';end if;end if;return to_jsonb(p)-'owner_hash';end;$$;
create function public.pure_admin_studio_project_delete(p_actor_owner_hash text,p_id uuid,p_expected_version int) returns boolean language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
begin perform pure_admin.studio_assert_admin(p_actor_owner_hash);update pure_admin.studio_projects set archived=true,version=version+1,updated_at=now() where id=p_id and owner_hash=p_actor_owner_hash and version=p_expected_version;if not found then raise exception using errcode='40001',message='Project changed';end if;return true;end;$$;
create function public.pure_admin_studio_memory_list(p_actor_owner_hash text,p_project_id uuid default null) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare result jsonb;begin perform pure_admin.studio_assert_admin(p_actor_owner_hash);select coalesce(jsonb_agg(to_jsonb(m)-'owner_hash' order by updated_at desc,id),'[]') into result from pure_admin.studio_memories m where owner_hash=p_actor_owner_hash and (project_id is null or project_id=p_project_id);return result;end;$$;
create function public.pure_admin_studio_memory_save(p_actor_owner_hash text,p_id uuid,p_expected_version int,p_project_id uuid,p_title text,p_content text) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare m pure_admin.studio_memories;begin perform pure_admin.studio_assert_admin(p_actor_owner_hash);perform pg_advisory_xact_lock(hashtextextended('studio-memory:'||p_actor_owner_hash,0));
if p_project_id is not null and not exists(select 1 from pure_admin.studio_projects where id=p_project_id and owner_hash=p_actor_owner_hash and not archived) then raise exception using errcode='P0002',message='Project unavailable';end if;
if p_id is null then
 if p_expected_version is not null then raise exception using errcode='22023',message='New memory has no version';end if;
 if (select count(*) from pure_admin.studio_memories where owner_hash=p_actor_owner_hash)>=500 then raise exception using errcode='54000',message='Memory limit reached';end if;
 insert into pure_admin.studio_memories(owner_hash,project_id,title,content) values(p_actor_owner_hash,p_project_id,btrim(p_title),p_content) returning * into m;
else update pure_admin.studio_memories set project_id=p_project_id,title=btrim(p_title),content=p_content,version=version+1,updated_at=now() where id=p_id and owner_hash=p_actor_owner_hash and version=p_expected_version returning * into m;
 if not found then raise exception using errcode='40001',message='Memory changed';end if;end if;return to_jsonb(m)-'owner_hash';end;$$;
create function public.pure_admin_studio_memory_delete(p_actor_owner_hash text,p_id uuid,p_expected_version int) returns boolean language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
begin perform pure_admin.studio_assert_admin(p_actor_owner_hash);delete from pure_admin.studio_memories where id=p_id and owner_hash=p_actor_owner_hash and version=p_expected_version;if not found then raise exception using errcode='40001',message='Memory changed';end if;return true;end;$$;
create function public.pure_admin_studio_settings_get(p_actor_owner_hash text) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare r jsonb;begin perform pure_admin.studio_assert_admin(p_actor_owner_hash);select to_jsonb(s)-'owner_hash' into r from pure_admin.studio_settings s where owner_hash=p_actor_owner_hash;return coalesce(r,jsonb_build_object('value','{}'::jsonb,'version',0));end;$$;
create function public.pure_admin_studio_settings_save(p_actor_owner_hash text,p_expected_version int,p_value jsonb) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare r pure_admin.studio_settings;begin perform pure_admin.studio_assert_admin(p_actor_owner_hash);perform pg_advisory_xact_lock(hashtextextended('studio-settings:'||p_actor_owner_hash,0));
if p_expected_version=0 then insert into pure_admin.studio_settings(owner_hash,value) values(p_actor_owner_hash,p_value) on conflict do nothing returning * into r;
else update pure_admin.studio_settings set value=p_value,version=version+1,updated_at=now() where owner_hash=p_actor_owner_hash and version=p_expected_version returning * into r;end if;
if r.owner_hash is null then raise exception using errcode='40001',message='Settings changed';end if;return to_jsonb(r)-'owner_hash';end;$$;
create function public.pure_admin_studio_record_get(p_actor_owner_hash text,p_namespace text,p_key text) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare r jsonb;begin perform pure_admin.studio_assert_admin(p_actor_owner_hash);select to_jsonb(s)-'owner_hash' into r from pure_admin.studio_records s where owner_hash=p_actor_owner_hash and namespace=p_namespace and key=p_key and (expires_at is null or expires_at>now());return r;end;$$;
create function public.pure_admin_studio_record_list(p_actor_owner_hash text,p_namespace text,p_prefix text default '',p_limit int default 100) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare r jsonb;begin perform pure_admin.studio_assert_admin(p_actor_owner_hash);select coalesce(jsonb_agg(to_jsonb(s)-'owner_hash'),'[]') into r from (select * from pure_admin.studio_records where owner_hash=p_actor_owner_hash and namespace=p_namespace and starts_with(key,p_prefix) and (expires_at is null or expires_at>now()) order by updated_at desc,key limit greatest(1,least(p_limit,200)))s;return r;end;$$;
create function public.pure_admin_studio_record_put(p_actor_owner_hash text,p_namespace text,p_key text,p_value jsonb,p_expected_version int default null,p_expires_at timestamptz default null) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare r pure_admin.studio_records;begin perform pure_admin.studio_assert_admin(p_actor_owner_hash);perform pg_advisory_xact_lock(hashtextextended('studio-record:'||p_actor_owner_hash||':'||p_namespace,0));
delete from pure_admin.studio_records where owner_hash=p_actor_owner_hash and namespace='oauth' and expires_at<=now();
if p_namespace='oauth' and (p_expires_at is null or p_expires_at>now()+interval '15 minutes' or p_expires_at<=now()) then raise exception using errcode='22023',message='OAuth expiry required';end if;
if p_expected_version is null then
 if (select count(*) from pure_admin.studio_records where owner_hash=p_actor_owner_hash and namespace=p_namespace)>=(case when p_namespace='schedule' then 50 else 200 end) then raise exception using errcode='54000',message='Record limit reached';end if;
 insert into pure_admin.studio_records(owner_hash,namespace,key,value,expires_at) values(p_actor_owner_hash,p_namespace,p_key,p_value,p_expires_at) on conflict do nothing returning * into r;
else update pure_admin.studio_records set value=p_value,expires_at=p_expires_at,version=version+1,updated_at=now() where owner_hash=p_actor_owner_hash and namespace=p_namespace and key=p_key and version=p_expected_version returning * into r;end if;
if r.owner_hash is null then raise exception using errcode='40001',message='Record changed';end if;return to_jsonb(r)-'owner_hash';end;$$;
create function public.pure_admin_studio_record_delete(p_actor_owner_hash text,p_namespace text,p_key text,p_expected_version int) returns boolean language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
begin perform pure_admin.studio_assert_admin(p_actor_owner_hash);delete from pure_admin.studio_records where owner_hash=p_actor_owner_hash and namespace=p_namespace and key=p_key and version=p_expected_version;if not found then raise exception using errcode='40001',message='Record changed';end if;return true;end;$$;
create function public.pure_admin_studio_record_take(p_actor_owner_hash text,p_namespace text,p_key text) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare r pure_admin.studio_records;begin perform pure_admin.studio_assert_admin(p_actor_owner_hash);if p_namespace<>'oauth' then raise exception using errcode='22023',message='Only OAuth state may be consumed';end if;
delete from pure_admin.studio_records where owner_hash=p_actor_owner_hash and namespace=p_namespace and key=p_key and expires_at>now() returning * into r;return case when r.owner_hash is null then null else to_jsonb(r)-'owner_hash' end;end;$$;
-- Dispatch checks device permission and run cancellation in the same transaction
-- as the job claim. Record CAS alone cannot close those revocation races.
create function public.pure_admin_studio_device_claim_job(p_actor_owner_hash text,p_device_id uuid,p_job_key text,p_expected_version int,p_claim_hash text) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare d pure_admin.studio_records;j pure_admin.studio_records;r pure_admin.studio_runs;capability text;begin
 perform pure_admin.studio_assert_admin(p_actor_owner_hash);
 if p_claim_hash is null or p_claim_hash!~'^[a-f0-9]{64}$' or not starts_with(p_job_key,p_device_id::text||':') then raise exception using errcode='22023',message='Invalid device claim';end if;
 select * into d from pure_admin.studio_records where owner_hash=p_actor_owner_hash and namespace='device' and key=p_device_id::text for share;
 if not found or coalesce((d.value->>'expires_at')::timestamptz,'-infinity')<=now() then raise exception using errcode='42501',message='Device unavailable';end if;
 select * into j from pure_admin.studio_records where owner_hash=p_actor_owner_hash and namespace='job' and key=p_job_key for update;
 if not found or j.version is distinct from p_expected_version or j.value->>'status'<>'queued' then return null;end if;
 capability:=case when j.value->>'operation' in ('list_files','read_file','write_file') then 'files' when j.value->>'operation'='run_command' then 'shell' when starts_with(j.value->>'operation','browser_') then 'browser' else null end;
 if j.value->>'device_id' is distinct from p_device_id::text or capability is null or not coalesce(d.value->'capabilities' ? capability,false) or (j.value->>'operation' in ('browser_upload','browser_download') and not coalesce(d.value->'capabilities' ? 'files',false)) then raise exception using errcode='42501',message='Device capability unavailable';end if;
 select * into r from pure_admin.studio_runs where id=(j.value->>'run_id')::uuid and owner_hash=p_actor_owner_hash for share;
 if not found or r.cancel_requested or r.status in ('completed','failed','cancelled') or r.thread_id::text is distinct from j.value->>'thread_id' then
  update pure_admin.studio_records set value=value||jsonb_build_object('status','cancelled','finished_at',now()),version=version+1,updated_at=now() where owner_hash=p_actor_owner_hash and namespace='job' and key=p_job_key;return null;
 end if;
 update pure_admin.studio_records set value=value||jsonb_build_object('status','running','claim_hash',p_claim_hash,'started_at',now()),version=version+1,updated_at=now() where owner_hash=p_actor_owner_hash and namespace='job' and key=p_job_key returning * into j;
 return to_jsonb(j)-'owner_hash';
end;$$;

alter table pure_admin.studio_runs add column last_message_seq bigint not null default 0;
create function public.pure_admin_studio_run_start(p_actor_owner_hash text,p_thread_id uuid,p_expected_thread_version int,p_request_id uuid,p_mode text,p_text text,p_attachment_ids uuid[],p_routing jsonb,p_project_id uuid,p_project_version int,p_connection_ids uuid[]) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare t pure_admin.studio_threads;r pure_admin.studio_runs;old pure_admin.studio_requests;project pure_admin.studio_projects;fingerprint text;budget numeric:=0;pid uuid;
begin perform pure_admin.studio_assert_admin(p_actor_owner_hash);
if p_request_id is null or p_mode not in ('chat','work') or p_text is null or char_length(p_text)>16000 or (char_length(btrim(p_text))=0 and coalesce(cardinality(p_attachment_ids),0)=0) or coalesce(cardinality(p_attachment_ids),0)>20 or coalesce(cardinality(p_connection_ids),0)>20 or jsonb_typeof(p_routing)<>'object' or pg_column_size(p_routing)>4096 or p_routing->>'mode' is null or p_routing->>'mode' not in ('auto_free','fixed_free','fixed_paid') then raise exception using errcode='22023',message='Invalid run';end if;
if p_routing->>'mode'='fixed_paid' then
 if p_routing->'allow_paid' is distinct from 'true'::jsonb or jsonb_typeof(p_routing->'budget_usd')<>'number' then raise exception using errcode='22023',message='Paid budget required';end if;
 budget:=(p_routing->>'budget_usd')::numeric;if budget<=0 or budget>5 then raise exception using errcode='22023',message='Invalid paid budget';end if;
end if;
if p_routing->>'mode'<>'auto_free' and (coalesce(char_length(p_routing->>'model_id'),0) not between 1 and 200) then raise exception using errcode='22023',message='Model required';end if;
fingerprint:=encode(sha256(convert_to(jsonb_build_array(p_thread_id,p_mode,p_text,coalesce(p_attachment_ids,'{}'),p_routing,p_project_id,p_project_version,coalesce(p_connection_ids,'{}'))::text,'UTF8')),'hex');
select * into t from pure_admin.studio_threads where id=p_thread_id and owner_hash=p_actor_owner_hash for update;
if not found then raise exception using errcode='P0002',message='Conversation unavailable';end if;
select * into old from pure_admin.studio_requests where owner_hash=p_actor_owner_hash and request_id=p_request_id;
if found then
 if old.fingerprint<>fingerprint then raise exception using errcode='23505',message='Request identifier reused';end if;
 select * into r from pure_admin.studio_runs where owner_hash=p_actor_owner_hash and request_id=p_request_id;
 if not found then raise exception using errcode='23505',message='Request was deleted';end if;
 return jsonb_build_object('created',false,'run',pure_admin.work_run_json(r.id));end if;
perform pure_admin.studio_expire_turn(p_thread_id);select * into t from pure_admin.studio_threads where id=p_thread_id;
if t.version is distinct from p_expected_thread_version or t.active_request is not null or t.active_run_id is not null then raise exception using errcode='40001',message='Conversation changed or busy';end if;
pid:=coalesce(p_project_id,t.project_id);
if pid is not null then select * into project from pure_admin.studio_projects where id=pid and owner_hash=p_actor_owner_hash and not archived for share;
 if not found then raise exception using errcode='P0002',message='Project unavailable';end if;
 if p_project_version is not null and project.version<>p_project_version then raise exception using errcode='40001',message='Project changed';end if;end if;
perform id from pure_admin.studio_files where owner_hash=p_actor_owner_hash and id=any(coalesce(p_attachment_ids,'{}')) order by id for share;
if exists(select 1 from unnest(coalesce(p_attachment_ids,'{}')) x where not exists(select 1 from pure_admin.studio_files f where f.id=x and f.owner_hash=p_actor_owner_hash and f.status='ready')) then raise exception using errcode='P0002',message='Attachment unavailable';end if;
if exists(select 1 from unnest(coalesce(p_connection_ids,'{}')) x where not exists(select 1 from pure_admin.studio_records c where c.owner_hash=p_actor_owner_hash and c.namespace='connection' and c.key=x::text and (c.expires_at is null or c.expires_at>now()))) then raise exception using errcode='P0002',message='Connection unavailable';end if;
perform pg_advisory_xact_lock(hashtextextended('studio-run:'||p_actor_owner_hash,0));
if (select count(*) from pure_admin.studio_runs where owner_hash=p_actor_owner_hash)>=1000 then raise exception using errcode='54000',message='Run retention limit reached';end if;
if t.history_version=1 then insert into pure_admin.studio_messages(owner_hash,thread_id,seq,message) select p_actor_owner_hash,p_thread_id,ordinality,value from jsonb_array_elements(t.messages) with ordinality;end if;
insert into pure_admin.studio_runs(owner_hash,thread_id,project_id,request_id,mode,text,attachment_ids,connection_ids,routing,budget_usd,checkpoint)
values(p_actor_owner_hash,p_thread_id,pid,p_request_id,p_mode,p_text,coalesce(p_attachment_ids,'{}'),coalesce(p_connection_ids,'{}'),p_routing,budget,jsonb_build_object('context',jsonb_build_object('thread_context',t.context,'project_instructions',coalesce(project.instructions,'')))) returning * into r;
insert into pure_admin.studio_requests(owner_hash,request_id,thread_id,fingerprint,model,status) values(p_actor_owner_hash,p_request_id,p_thread_id,fingerprint,'__studio_workbench__','running');
update pure_admin.studio_threads set history_version=2,active_run_id=r.id,project_id=pid,version=version+1,updated_at=now() where id=p_thread_id;
perform pure_admin.work_append(r.id,jsonb_build_array(jsonb_build_object('role','user','content',p_text)),jsonb_build_array(jsonb_build_object('type','queued','payload',jsonb_build_object('status','queued'))));
update pure_admin.studio_runs set last_message_seq=(select max(seq) from pure_admin.studio_messages where thread_id=p_thread_id) where id=r.id;
return jsonb_build_object('created',true,'run',pure_admin.work_run_json(r.id));end;$$;
create function public.pure_admin_studio_run_get(p_actor_owner_hash text,p_run_id uuid) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare r pure_admin.studio_runs;m jsonb;prior jsonb;prior_count int;begin r:=pure_admin.work_run_lock(p_actor_owner_hash,p_run_id);select coalesce(jsonb_agg(message order by seq),'[]') into m from pure_admin.studio_messages where thread_id=r.thread_id and seq<=r.last_message_seq;
with candidates as(select f.id,max(previous.created_at) latest from pure_admin.studio_runs previous cross join lateral unnest(previous.attachment_ids) attachment(id) join pure_admin.studio_files f on f.id=attachment.id and f.owner_hash=p_actor_owner_hash and f.status='ready'
where previous.owner_hash=p_actor_owner_hash and previous.thread_id=r.thread_id and previous.id<>r.id and previous.last_message_seq<r.last_message_seq and not(f.id=any(r.attachment_ids)) group by f.id),ordered as(select id,latest,row_number() over(order by latest desc,id) n from candidates)
select coalesce(jsonb_agg(id order by latest desc,id) filter(where n<=100),'[]'),count(*) into prior,prior_count from ordered;
return jsonb_build_object('run',pure_admin.work_run_json(r.id),'messages',m,'checkpoint',r.checkpoint-'context','context',coalesce(r.checkpoint->'context','{}')||jsonb_build_object('prior_attachment_ids',prior,'prior_attachments_omitted',prior_count>100));end;$$;
create function public.pure_admin_studio_run_list(p_actor_owner_hash text,p_thread_id uuid default null,p_limit int default 30,p_runnable boolean default false) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare result jsonb;begin perform pure_admin.studio_assert_admin(p_actor_owner_hash);select coalesce(jsonb_agg(pure_admin.work_run_json(id)),'[]') into result from (select id from pure_admin.studio_runs where owner_hash=p_actor_owner_hash and (p_thread_id is null or thread_id=p_thread_id) and (not p_runnable or status='queued' or (status='running' and lease_expires_at<=now()) or (status='waiting' and checkpoint ? 'pending_tool')) order by case when p_runnable then created_at end asc,created_at desc,id limit greatest(1,least(p_limit,100)))q;return result;end;$$;
create function public.pure_admin_studio_run_by_request(p_actor_owner_hash text,p_request_id uuid) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare rid uuid;begin perform pure_admin.studio_assert_admin(p_actor_owner_hash);select id into rid from pure_admin.studio_runs where owner_hash=p_actor_owner_hash and request_id=p_request_id;return pure_admin.work_run_json(rid);end;$$;
create function public.pure_admin_studio_run_claim(p_actor_owner_hash text,p_run_id uuid,p_worker_id uuid) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare r pure_admin.studio_runs;result jsonb;begin r:=pure_admin.work_run_lock(p_actor_owner_hash,p_run_id);
if p_worker_id is null then raise exception using errcode='22023',message='Worker required';end if;
if r.status in ('completed','failed','cancelled') or (r.status='running' and r.lease_expires_at>now()) then return jsonb_build_object('claimed',false,'run',pure_admin.work_run_json(r.id));end if;
if r.cancel_requested then
 update pure_admin.studio_run_steps set status='unknown',finished_at=now() where run_id=r.id and status='started';
 update pure_admin.studio_runs set status='cancelled',finished_at=now(),lease_token=null,lease_expires_at=null,version=version+1 where id=r.id;
 update pure_admin.studio_threads set active_run_id=null,version=version+1 where id=r.thread_id and active_run_id=r.id;
 update pure_admin.studio_requests set status='stopped',finished_at=now() where owner_hash=p_actor_owner_hash and request_id=r.request_id;
 return jsonb_build_object('claimed',false,'run',pure_admin.work_run_json(r.id));end if;
if r.status='running' and exists(select 1 from pure_admin.studio_run_steps where run_id=r.id and status='started') then
 update pure_admin.studio_run_steps set status='unknown',finished_at=now() where run_id=r.id and status='started';
 update pure_admin.studio_runs set status='waiting',lease_token=null,lease_expires_at=null,version=version+1,updated_at=now() where id=r.id;
 perform pure_admin.work_append(r.id,'[]',jsonb_build_array(jsonb_build_object('type','error','payload',jsonb_build_object('code','RECONCILIATION_REQUIRED'))));return jsonb_build_object('claimed',false,'run',pure_admin.work_run_json(r.id));end if;
if exists(select 1 from pure_admin.studio_run_steps where run_id=r.id and status='unknown') then return jsonb_build_object('claimed',false,'run',pure_admin.work_run_json(r.id));end if;

update pure_admin.studio_runs set status='running',worker_id=p_worker_id,lease_token=gen_random_uuid(),lease_epoch=lease_epoch+1,lease_expires_at=now()+interval '330 seconds',version=version+1,updated_at=now() where id=r.id returning * into r;
result:=public.pure_admin_studio_run_get(p_actor_owner_hash,r.id);return result||jsonb_build_object('claimed',true,'lease_token',r.lease_token,'lease_epoch',r.lease_epoch);end;$$;
create function public.pure_admin_studio_run_checkpoint(p_actor_owner_hash text,p_run_id uuid,p_lease_token uuid,p_lease_epoch bigint,p_state text,p_checkpoint jsonb,p_messages jsonb,p_events jsonb) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare r pure_admin.studio_runs;first_seq bigint;result jsonb;begin
if p_lease_token is null or p_lease_epoch is null then raise exception using errcode='22023',message='Lease required';end if;
r:=pure_admin.work_run_lock(p_actor_owner_hash,p_run_id,p_lease_token,p_lease_epoch);first_seq:=r.last_event_seq;
if p_state is null or p_state not in ('running','queued','waiting','completed','failed','cancelled') or jsonb_typeof(p_checkpoint)<>'object' then raise exception using errcode='22023',message='Invalid checkpoint';end if;
if p_state in ('queued','completed','failed') and exists(select 1 from pure_admin.studio_run_steps where run_id=r.id and status in ('started','unknown')) then raise exception using errcode='40001',message='Unresolved effect';end if;
if p_state='waiting' and exists(select 1 from pure_admin.studio_run_steps where run_id=r.id and status='started' and key is distinct from p_checkpoint#>>'{pending_tool,step_key}') then raise exception using errcode='40001',message='Unresolved effect';end if;
if p_state='cancelled' then update pure_admin.studio_run_steps set status='unknown',finished_at=now() where run_id=r.id and status='started';end if;
perform pure_admin.work_append(r.id,coalesce(p_messages,'[]'),coalesce(p_events,'[]'));
update pure_admin.studio_runs set status=p_state,checkpoint=p_checkpoint||jsonb_build_object('context',r.checkpoint->'context'),
 lease_token=case when p_state='running' then lease_token else null end,lease_expires_at=case when p_state='running' then now()+interval '330 seconds' else null end,
 last_message_seq=(select coalesce(max(seq),0) from pure_admin.studio_messages where thread_id=r.thread_id),version=version+1,updated_at=now(),finished_at=case when p_state in ('completed','failed','cancelled') then now() else null end where id=r.id;
if p_state in ('completed','failed','cancelled') then update pure_admin.studio_threads set active_run_id=null,version=version+1,updated_at=now() where id=r.thread_id and active_run_id=r.id;
 update pure_admin.studio_requests set status=case when p_state='completed' then 'completed' when p_state='cancelled' then 'stopped' else 'failed' end,finished_at=now() where owner_hash=p_actor_owner_hash and request_id=r.request_id;end if;
select coalesce(jsonb_agg(to_jsonb(e) order by seq),'[]') into result from pure_admin.studio_run_events e where run_id=r.id and seq>first_seq;return jsonb_build_object('run',pure_admin.work_run_json(r.id),'events',result);end;$$;
create function public.pure_admin_studio_run_cancel(p_actor_owner_hash text,p_run_id uuid,p_request_id uuid) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare r pure_admin.studio_runs;begin if p_request_id is null then raise exception using errcode='22023',message='Request identifier required';end if;r:=pure_admin.work_run_lock(p_actor_owner_hash,p_run_id);
if r.status in ('completed','failed','cancelled') then return pure_admin.work_run_json(r.id);end if;
update pure_admin.studio_runs set cancel_requested=true,version=version+1,updated_at=now() where id=r.id;
if r.status<>'running' or r.lease_expires_at<=now() then
 update pure_admin.studio_run_steps set status='unknown',finished_at=now() where run_id=r.id and status='started';
 update pure_admin.studio_runs set status='cancelled',finished_at=now(),lease_token=null,lease_expires_at=null where id=r.id;update pure_admin.studio_threads set active_run_id=null,version=version+1,updated_at=now() where id=r.thread_id and active_run_id=r.id;
 update pure_admin.studio_requests set status='stopped',finished_at=now() where owner_hash=p_actor_owner_hash and request_id=r.request_id;end if;
return pure_admin.work_run_json(r.id);end;$$;
create function public.pure_admin_studio_run_events(p_actor_owner_hash text,p_run_id uuid,p_after_seq bigint default 0,p_limit int default 100) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare r pure_admin.studio_runs;events jsonb;cursor bigint;begin r:=pure_admin.work_run_lock(p_actor_owner_hash,p_run_id);select coalesce(jsonb_agg(to_jsonb(e) order by seq),'[]'),coalesce(max(seq),p_after_seq) into events,cursor from(select * from pure_admin.studio_run_events where run_id=r.id and seq>greatest(p_after_seq,0) order by seq limit greatest(1,least(p_limit,100)))e;return jsonb_build_object('run',pure_admin.work_run_json(r.id),'events',events,'next_seq',cursor);end;$$;
create function public.pure_admin_studio_step_begin(p_actor_owner_hash text,p_run_id uuid,p_lease_token uuid,p_lease_epoch bigint,p_step_key text,p_kind text,p_name text,p_request jsonb,p_effect_mode text,p_reserve_usd numeric default 0) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare r pure_admin.studio_runs;s pure_admin.studio_run_steps;fp text;begin
if p_lease_token is null or p_lease_epoch is null or p_reserve_usd is null or p_reserve_usd<0 then raise exception using errcode='22023',message='Invalid effect claim';end if;
r:=pure_admin.work_run_lock(p_actor_owner_hash,p_run_id,p_lease_token,p_lease_epoch,true);
fp:=encode(sha256(convert_to(jsonb_build_array(p_kind,p_name,p_request,p_effect_mode,p_reserve_usd)::text,'UTF8')),'hex');
select * into s from pure_admin.studio_run_steps where run_id=r.id and key=p_step_key;
if found then if s.fingerprint<>fp then raise exception using errcode='23505',message='Step identifier reused';end if;return jsonb_build_object('execute',false,'step',to_jsonb(s)-'fingerprint');end if;
if r.spent_usd+r.reserved_usd+p_reserve_usd>r.budget_usd then raise exception using errcode='54000',message='Run budget exhausted';end if;
if (p_kind='model' and r.model_calls>=24) or (p_kind='tool' and r.tool_calls>=64) then raise exception using errcode='54000',message='Run step limit reached';end if;
insert into pure_admin.studio_run_steps(run_id,key,kind,name,request,fingerprint,effect_mode,reserved_usd) values(r.id,p_step_key,p_kind,p_name,p_request,fp,p_effect_mode,p_reserve_usd) returning * into s;
update pure_admin.studio_runs set reserved_usd=reserved_usd+p_reserve_usd,model_calls=model_calls+case when p_kind='model' then 1 else 0 end,tool_calls=tool_calls+case when p_kind='tool' then 1 else 0 end,selected_model=case when p_kind='model' then p_name else selected_model end,version=version+1,updated_at=now() where id=r.id;
return jsonb_build_object('execute',true,'step',to_jsonb(s)-'fingerprint');end;$$;
create function public.pure_admin_studio_step_finish(p_actor_owner_hash text,p_run_id uuid,p_lease_token uuid,p_lease_epoch bigint,p_step_key text,p_state text,p_result jsonb,p_actual_usd numeric default null) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare r pure_admin.studio_runs;s pure_admin.studio_run_steps;actual numeric;begin
if p_lease_token is null or p_lease_epoch is null or p_state is null or p_state not in ('completed','failed','unknown') or (p_actual_usd is not null and (p_actual_usd<0 or p_actual_usd>100)) then raise exception using errcode='22023',message='Invalid effect result';end if;
r:=pure_admin.work_run_lock(p_actor_owner_hash,p_run_id,p_lease_token,p_lease_epoch);
select * into s from pure_admin.studio_run_steps where run_id=r.id and key=p_step_key for update;if not found then raise exception using errcode='P0002',message='Step unavailable';end if;
if s.status<>'started' then return to_jsonb(s)-'fingerprint';end if;
actual:=case when p_state='unknown' then null else coalesce(p_actual_usd,s.reserved_usd) end;
update pure_admin.studio_run_steps set status=p_state,result=p_result,actual_usd=actual,finished_at=now() where id=s.id returning * into s;
update pure_admin.studio_runs set reserved_usd=reserved_usd-case when p_state='unknown' then 0 else s.reserved_usd end,spent_usd=spent_usd+coalesce(actual,0),version=version+1,updated_at=now() where id=r.id;
return to_jsonb(s)-'fingerprint';end;$$;
create function public.pure_admin_studio_file_reserve(p_actor_owner_hash text,p_request_id uuid,p_name text,p_mime text,p_size bigint,p_kind text,p_project_id uuid default null,p_thread_id uuid default null,p_run_id uuid default null) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare f pure_admin.studio_files;fid uuid:=gen_random_uuid();account_id uuid;begin perform pure_admin.studio_assert_admin(p_actor_owner_hash);perform pg_advisory_xact_lock(hashtextextended('studio-file:'||p_actor_owner_hash,0));
select * into f from pure_admin.studio_files where owner_hash=p_actor_owner_hash and request_id=p_request_id;
if found then if (f.name,f.mime,f.size,f.kind,f.project_id,f.thread_id,f.run_id) is distinct from (p_name,p_mime,p_size,p_kind,p_project_id,p_thread_id,p_run_id) then raise exception using errcode='23505',message='Upload identifier reused';end if;return pure_admin.work_file_json(f.id);end if;
if p_project_id is not null and not exists(select 1 from pure_admin.studio_projects where id=p_project_id and owner_hash=p_actor_owner_hash and not archived) then raise exception using errcode='P0002',message='Project unavailable';end if;
if p_thread_id is not null and not exists(select 1 from pure_admin.studio_threads where id=p_thread_id and owner_hash=p_actor_owner_hash) then raise exception using errcode='P0002',message='Conversation unavailable';end if;
if p_run_id is not null and not exists(select 1 from pure_admin.studio_runs where id=p_run_id and owner_hash=p_actor_owner_hash and (p_thread_id is null or thread_id=p_thread_id)) then raise exception using errcode='P0002',message='Run unavailable';end if;
if (select count(*) from pure_admin.studio_files where owner_hash=p_actor_owner_hash)>=500 or (select coalesce(sum(size),0) from pure_admin.studio_files where owner_hash=p_actor_owner_hash)+p_size>262144000 then raise exception using errcode='54000',message='File quota reached';end if;
select id into account_id from pure_admin.accounts where owner_hash=p_actor_owner_hash;
insert into pure_admin.studio_files(id,owner_hash,request_id,project_id,thread_id,run_id,name,mime,size,kind,object_path) values(fid,p_actor_owner_hash,p_request_id,p_project_id,p_thread_id,p_run_id,p_name,p_mime,p_size,p_kind,account_id::text||'/'||fid::text);return pure_admin.work_file_json(fid);end;$$;
create function public.pure_admin_studio_file_get(p_actor_owner_hash text,p_id uuid,p_with_text boolean default false) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare result jsonb;begin perform pure_admin.studio_assert_admin(p_actor_owner_hash);if not exists(select 1 from pure_admin.studio_files where id=p_id and owner_hash=p_actor_owner_hash) then raise exception using errcode='P0002',message='File unavailable';end if;result:=pure_admin.work_file_json(p_id);if p_with_text then result:=result||jsonb_build_object('text',(select content from pure_admin.studio_file_text where file_id=p_id));end if;return result;end;$$;
create function public.pure_admin_studio_file_by_request(p_actor_owner_hash text,p_request_id uuid) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare fid uuid;begin perform pure_admin.studio_assert_admin(p_actor_owner_hash);select id into fid from pure_admin.studio_files where owner_hash=p_actor_owner_hash and request_id=p_request_id;return pure_admin.work_file_json(fid);end;$$;
create function public.pure_admin_studio_file_list(p_actor_owner_hash text,p_project_id uuid default null,p_thread_id uuid default null,p_limit int default 100) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare result jsonb;begin perform pure_admin.studio_assert_admin(p_actor_owner_hash);select coalesce(jsonb_agg(pure_admin.work_file_json(id)),'[]') into result from(select id from pure_admin.studio_files where owner_hash=p_actor_owner_hash and (p_project_id is null or project_id=p_project_id) and (p_thread_id is null or thread_id=p_thread_id) order by created_at desc,id limit greatest(1,least(p_limit,200)))q;return result;end;$$;
create function public.pure_admin_studio_file_complete(p_actor_owner_hash text,p_id uuid,p_size bigint,p_mime text,p_sha256 text,p_text text,p_extraction_status text,p_truncated boolean default false) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare f pure_admin.studio_files;begin perform pure_admin.studio_assert_admin(p_actor_owner_hash);select * into f from pure_admin.studio_files where id=p_id and owner_hash=p_actor_owner_hash for update;if not found then raise exception using errcode='P0002',message='File unavailable';end if;
if f.status='deleting' or p_size is null or p_size<0 or p_size>f.size or p_sha256 is null or p_sha256!~'^[a-f0-9]{64}$' or p_extraction_status is null or p_extraction_status not in ('ready','unsupported','failed') or char_length(coalesce(p_text,''))>250000 then raise exception using errcode='22023',message='Invalid stored file';end if;
if f.status='ready' then if f.sha256<>p_sha256 then raise exception using errcode='40001',message='Stored file changed';end if;return pure_admin.work_file_json(f.id);end if;
insert into pure_admin.studio_file_text(file_id,content) values(f.id,coalesce(p_text,'')) on conflict(file_id) do update set content=excluded.content;
update pure_admin.studio_files set status='ready',size=p_size,mime=p_mime,sha256=p_sha256,extraction_status=p_extraction_status,extraction_characters=char_length(coalesce(p_text,'')),extraction_truncated=p_truncated,version=version+1,updated_at=now() where id=f.id;return pure_admin.work_file_json(f.id);end;$$;
create function public.pure_admin_studio_file_delete(p_actor_owner_hash text,p_id uuid,p_expected_version int,p_confirmed boolean default false) returns boolean language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare f pure_admin.studio_files;begin perform pure_admin.studio_assert_admin(p_actor_owner_hash);select * into f from pure_admin.studio_files where id=p_id and owner_hash=p_actor_owner_hash for update;if not found then return true;end if;
if f.version is distinct from p_expected_version then raise exception using errcode='40001',message='File changed';end if;
if exists(select 1 from pure_admin.studio_runs where owner_hash=p_actor_owner_hash and f.id=any(attachment_ids) and status not in ('completed','failed','cancelled')) then raise exception using errcode='40001',message='File is used by an active run';end if;
if p_confirmed then if f.status<>'deleting' then raise exception using errcode='40001',message='File deletion not reserved';end if;delete from pure_admin.studio_files where id=f.id;
else update pure_admin.studio_files set status='deleting',version=version+1,updated_at=now() where id=f.id;end if;return true;end;$$;
create function public.pure_admin_studio_file_search(p_actor_owner_hash text,p_query text,p_project_id uuid default null,p_limit int default 10) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare result jsonb;begin perform pure_admin.studio_assert_admin(p_actor_owner_hash);if p_query is null or char_length(p_query)>500 then raise exception using errcode='22023',message='Invalid search';end if;
select coalesce(jsonb_agg(jsonb_build_object('id',q.id,'name',q.name,'excerpt',q.excerpt)),'[]') into result from(select f.id,f.name,ts_headline('simple',t.content,plainto_tsquery('simple',p_query),'StartSel=, StopSel=, MaxWords=80, MinWords=20') excerpt from pure_admin.studio_file_text t join pure_admin.studio_files f on f.id=t.file_id where f.owner_hash=p_actor_owner_hash and f.status='ready' and (p_project_id is null or f.project_id=p_project_id) and t.search@@plainto_tsquery('simple',p_query) order by ts_rank(t.search,plainto_tsquery('simple',p_query)) desc,f.id limit greatest(1,least(p_limit,20)))q;return result;end;$$;
-- No legacy paid request can start once a thread has upgraded; the constraint
-- also fences clients that were open before deployment.
alter table pure_admin.studio_threads add constraint studio_work_turn_fence check((active_run_id is null or active_request is null) and (history_version=1 or active_request is null));
create function pure_admin.work_thread_guard() returns trigger language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
begin
if old.active_run_id is not null then
 if tg_op='DELETE' then raise exception using errcode='40001',message='Run is active';end if;
 if (new.title,new.context,new.focus,new.model,new.project_id) is distinct from (old.title,old.context,old.focus,old.model,old.project_id) then raise exception using errcode='40001',message='Run is active';end if;
end if;if tg_op='DELETE' then return old;else return new;end if;end;$$;
create trigger studio_work_thread_guard before update or delete on pure_admin.studio_threads for each row execute function pure_admin.work_thread_guard();
create or replace function pure_admin.studio_thread_json(p_thread_id uuid) returns jsonb language sql stable security invoker set search_path=pg_catalog,pg_temp as $$
select jsonb_build_object('id',t.id,'title',t.title,'focus',t.focus,'model',t.model,'context',t.context,'version',t.version,'active_request',t.active_request,'lease_expires_at',t.lease_expires_at,'created_at',t.created_at,'updated_at',t.updated_at,'project_id',t.project_id,'history_version',t.history_version,'active_run_id',t.active_run_id,
'messages',case when t.history_version=1 then t.messages else coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'role',m.message->>'role','content',case when jsonb_typeof(m.message->'content')='string' then m.message->>'content' else '' end,'request_id',r.request_id,'model',coalesce(m.message->>'model',r.selected_model,t.model),'status',coalesce(m.message->>'status',case when r.status='failed' then 'failed' when r.status='cancelled' then 'stopped' else 'completed' end),'usage',coalesce(m.message->'usage','{}'),'created_at',m.created_at) order by m.seq) from pure_admin.studio_messages m left join pure_admin.studio_runs r on r.id=m.run_id where m.thread_id=t.id and m.message->>'role' in ('user','assistant') and coalesce(m.message->>'content','')<>''),'[]') end)
from pure_admin.studio_threads t where t.id=p_thread_id;$$;
create or replace function public.pure_admin_studio_list_threads(p_actor_owner_hash text) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare tid uuid;result jsonb;begin perform pure_admin.studio_assert_admin(p_actor_owner_hash);
for tid in select id from pure_admin.studio_threads where owner_hash=p_actor_owner_hash and lease_expires_at<=now() order by id loop perform pure_admin.studio_expire_turn(tid);end loop;
select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'title',t.title,'focus',t.focus,'model',t.model,'version',t.version,'message_count',case when t.history_version=1 then jsonb_array_length(t.messages) else(select count(*) from pure_admin.studio_messages where thread_id=t.id) end,'active_request',t.active_request,'lease_expires_at',t.lease_expires_at,'created_at',t.created_at,'updated_at',t.updated_at,'project_id',t.project_id,'history_version',t.history_version,'active_run_id',t.active_run_id) order by t.updated_at desc,t.id),'[]') into result from pure_admin.studio_threads t where owner_hash=p_actor_owner_hash;return result;end;$$;
create function public.pure_admin_studio_schedule_thread(p_actor_owner_hash text,p_thread_id uuid,p_title text) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare existing_owner text;begin
 perform pure_admin.studio_assert_admin(p_actor_owner_hash);
 if p_thread_id is null or p_title is null or char_length(btrim(p_title)) not between 1 and 120 then raise exception using errcode='22023',message='Invalid scheduled conversation';end if;
 perform pg_advisory_xact_lock(hashtextextended('pure-studio-owner:'||p_actor_owner_hash,0));
 select owner_hash into existing_owner from pure_admin.studio_threads where id=p_thread_id;
 if found then
  if existing_owner<>p_actor_owner_hash then raise exception using errcode='P0002',message='Conversation unavailable';end if;
  return pure_admin.studio_thread_json(p_thread_id);
 end if;
 if (select count(*) from pure_admin.studio_threads where owner_hash=p_actor_owner_hash)>=100 then raise exception using errcode='54000',message='Conversation limit reached';end if;
 insert into pure_admin.studio_threads(id,owner_hash,title,focus,model,context) values(p_thread_id,p_actor_owner_hash,btrim(p_title),'general','','') on conflict(id) do nothing;
 if not exists(select 1 from pure_admin.studio_threads where id=p_thread_id and owner_hash=p_actor_owner_hash) then raise exception using errcode='P0002',message='Conversation unavailable';end if;
 return pure_admin.studio_thread_json(p_thread_id);
end;$$;

-- RLS is defense in depth; custom ADMIN cookie sessions never become Supabase
-- authenticated JWTs. The service role and explicit actor checks are required.
do $$declare name text;fn regprocedure;begin
foreach name in array array['studio_projects','studio_memories','studio_settings','studio_records','studio_runs','studio_messages','studio_run_events','studio_run_steps','studio_files','studio_file_text'] loop
 execute format('alter table pure_admin.%I enable row level security',name);
 execute format('revoke all on pure_admin.%I from public,anon,authenticated,service_role',name);
 execute format('grant select,insert,update,delete on pure_admin.%I to service_role',name);
end loop;
for fn in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace where
(n.nspname='pure_admin' and p.proname like 'work_%') or (n.nspname='public' and p.proname in (
'pure_admin_studio_project_list','pure_admin_studio_project_save','pure_admin_studio_project_delete','pure_admin_studio_memory_list','pure_admin_studio_memory_save','pure_admin_studio_memory_delete','pure_admin_studio_settings_get','pure_admin_studio_settings_save','pure_admin_studio_record_get','pure_admin_studio_record_list','pure_admin_studio_record_put','pure_admin_studio_record_delete','pure_admin_studio_record_take','pure_admin_studio_device_claim_job','pure_admin_studio_run_start','pure_admin_studio_run_get','pure_admin_studio_run_by_request','pure_admin_studio_run_list','pure_admin_studio_run_claim','pure_admin_studio_run_checkpoint','pure_admin_studio_run_cancel','pure_admin_studio_run_events','pure_admin_studio_step_begin','pure_admin_studio_step_finish','pure_admin_studio_file_reserve','pure_admin_studio_file_get','pure_admin_studio_file_by_request','pure_admin_studio_file_list','pure_admin_studio_file_complete','pure_admin_studio_file_delete','pure_admin_studio_file_search','pure_admin_studio_schedule_thread')) loop
 execute format('revoke all on function %s from public,anon,authenticated',fn);execute format('grant execute on function %s to service_role',fn);
end loop;end;$$;
