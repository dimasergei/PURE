-- Stamp Venice runs only when the new server supplies its private provider marker.
-- Old application instances remain tagged OpenRouter during rolling deployment.
-- Existing nonterminal runs keep their original checkpoint. The new worker
-- never repeats their old model or pending tool requests across providers.
-- Keep paid consent, the shared task budget, invoker security and owner locks.
BEGIN;

create or replace function public.pure_admin_studio_run_start(p_actor_owner_hash text,p_thread_id uuid,p_expected_thread_version int,p_request_id uuid,p_mode text,p_text text,p_attachment_ids uuid[],p_routing jsonb,p_project_id uuid,p_project_version int,p_connection_ids uuid[]) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare t pure_admin.studio_threads;r pure_admin.studio_runs;old pure_admin.studio_requests;project pure_admin.studio_projects;fingerprint text;budget numeric:=0;pid uuid;run_provider text:='openrouter';
begin perform pure_admin.studio_assert_admin(p_actor_owner_hash);
if p_request_id is null or p_mode not in ('chat','work') or p_text is null or char_length(p_text)>16000 or (char_length(btrim(p_text))=0 and coalesce(cardinality(p_attachment_ids),0)=0) or coalesce(cardinality(p_attachment_ids),0)>20 or coalesce(cardinality(p_connection_ids),0)>20 or jsonb_typeof(p_routing)<>'object' or pg_column_size(p_routing)>4096 or p_routing->>'mode' is null or p_routing->>'mode' not in ('auto_free','fixed_free','fixed_paid','auto_paid') then raise exception using errcode='22023',message='Invalid run';end if;
if p_routing ? 'provider' then
 if p_routing->'provider' is distinct from '"venice"'::jsonb then raise exception using errcode='22023',message='Invalid provider';end if;
 run_provider:='venice';p_routing:=p_routing-'provider';
end if;
if p_routing->>'mode' in ('fixed_paid','auto_paid') then
 if p_routing->'allow_paid' is distinct from 'true'::jsonb or jsonb_typeof(p_routing->'budget_usd') is distinct from 'number' then raise exception using errcode='22023',message='Paid budget required';end if;
 budget:=(p_routing->>'budget_usd')::numeric;if budget<0.000001 or budget>5 or budget<>trunc(budget,6) then raise exception using errcode='22023',message='Invalid paid budget';end if;
elsif p_routing->'allow_paid'='true'::jsonb or (p_routing ? 'budget_usd' and p_routing->'budget_usd' is distinct from '0'::jsonb) then
 raise exception using errcode='22023',message='Free routing cannot spend';
end if;
if p_routing->>'mode' in ('fixed_free','fixed_paid') and (coalesce(char_length(p_routing->>'model_id'),0) not between 1 and 200) then raise exception using errcode='22023',message='Model required';end if;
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
values(p_actor_owner_hash,p_thread_id,pid,p_request_id,p_mode,p_text,coalesce(p_attachment_ids,'{}'),coalesce(p_connection_ids,'{}'),p_routing,budget,jsonb_build_object('provider',run_provider,'context',jsonb_build_object('thread_context',t.context,'project_instructions',coalesce(project.instructions,'')))) returning * into r;
insert into pure_admin.studio_requests(owner_hash,request_id,thread_id,fingerprint,model,status) values(p_actor_owner_hash,p_request_id,p_thread_id,fingerprint,'__studio_workbench__','running');
update pure_admin.studio_threads set history_version=2,active_run_id=r.id,project_id=pid,version=version+1,updated_at=now() where id=p_thread_id;
perform pure_admin.work_append(r.id,jsonb_build_array(jsonb_build_object('role','user','content',p_text)),jsonb_build_array(jsonb_build_object('type','queued','payload',jsonb_build_object('status','queued'))));
update pure_admin.studio_runs set last_message_seq=(select max(seq) from pure_admin.studio_messages where thread_id=p_thread_id) where id=r.id;
return jsonb_build_object('created',true,'run',pure_admin.work_run_json(r.id));end;$$;

REVOKE ALL ON FUNCTION public.pure_admin_studio_run_start(text,uuid,int,uuid,text,text,uuid[],jsonb,uuid,int,uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.pure_admin_studio_run_start(text,uuid,int,uuid,text,text,uuid[],jsonb,uuid,int,uuid[]) TO service_role;
COMMIT;
