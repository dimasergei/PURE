create table pure_admin.studio_steering(run_id uuid not null references pure_admin.studio_runs(id) on delete cascade,request_id uuid not null,instruction text not null check(length(instruction) between 1 and 4000),received_at timestamptz not null default clock_timestamp(),applied boolean not null default false,primary key(run_id,request_id));
alter table pure_admin.studio_steering enable row level security;
revoke all on pure_admin.studio_steering from public,anon,authenticated;
grant select,insert,update on pure_admin.studio_steering to service_role;
create function public.pure_admin_studio_run_steer(p_actor_owner_hash text,p_run_id uuid,p_request_id uuid,p_text text) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$ declare r pure_admin.studio_runs;old pure_admin.studio_steering;begin
r:=pure_admin.work_run_lock(p_actor_owner_hash,p_run_id);select * into old from pure_admin.studio_steering where run_id=r.id and request_id=p_request_id;
if found then if old.instruction<>p_text then raise exception using errcode='23505',message='Request ID conflict';end if;return jsonb_build_object('received',true,'applied',old.applied);end if;
if r.status not in ('queued','running','waiting') or r.cancel_requested or r.mode<>'work' then raise exception using errcode='22023',message='Task is no longer active';end if;
insert into pure_admin.studio_steering(run_id,request_id,instruction) values(r.id,p_request_id,p_text);perform pure_admin.work_append(r.id,'[]',jsonb_build_array(jsonb_build_object('type','steer_received','payload',jsonb_build_object('request_id',p_request_id))));return '{"received":true,"applied":false}'::jsonb;end;$$;
-- Intercept only ordinary final answers or pre-model boundaries. Never override cancellation, approvals, or uncertain tool results.
create function public.pure_admin_studio_steer_checkpoint(p_actor_owner_hash text,p_run_id uuid,p_lease_token uuid,p_lease_epoch bigint,p_state text,p_checkpoint jsonb,p_messages jsonb,p_events jsonb) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$ declare r pure_admin.studio_runs; notes text; ids uuid[]; extra jsonb:='[]';saved jsonb; begin
if p_lease_token is null or p_lease_epoch is null then raise exception using errcode='22023',message='Lease required';end if;r:=pure_admin.work_run_lock(p_actor_owner_hash,p_run_id,p_lease_token,p_lease_epoch,true);select string_agg(instruction,E'\n\n' order by received_at,request_id),array_agg(request_id) into notes,ids from (select * from pure_admin.studio_steering where run_id=r.id and not applied order by received_at,request_id limit 8) q;
if notes is not null then extra:=jsonb_build_array(jsonb_build_object('role','user','content',notes));update pure_admin.studio_steering set applied=true where run_id=r.id and request_id=any(ids);p_events:=jsonb_build_array(jsonb_build_object('type','steer_applied','payload',jsonb_build_object('request_ids',ids)));p_state:='running';p_checkpoint:=p_checkpoint||'{"phase":"model","output_text":""}';elsif p_state='running' then return jsonb_build_object('run',pure_admin.work_run_json(r.id),'events','[]'::jsonb,'extra','[]'::jsonb);end if;
saved:=public.pure_admin_studio_run_checkpoint(p_actor_owner_hash,p_run_id,p_lease_token,p_lease_epoch,p_state,p_checkpoint,p_messages||extra,p_events);return saved||jsonb_build_object('extra',extra);end;$$;
revoke all on function public.pure_admin_studio_run_steer(text,uuid,uuid,text),public.pure_admin_studio_steer_checkpoint(text,uuid,uuid,bigint,text,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.pure_admin_studio_run_steer(text,uuid,uuid,text),public.pure_admin_studio_steer_checkpoint(text,uuid,uuid,bigint,text,jsonb,jsonb,jsonb) to service_role;

-- Give resumable device waits one worker turn before moving them behind work
-- that has not been touched as recently. History keeps its creation ordering.
create or replace function public.pure_admin_studio_run_list(
  p_actor_owner_hash text,
  p_thread_id uuid default null,
  p_limit int default 30,
  p_runnable boolean default false
) returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
declare
  result jsonb;
begin
  perform pure_admin.studio_assert_admin(p_actor_owner_hash);

  select coalesce(
    jsonb_agg(
      pure_admin.work_run_json(q.id)
      order by
        case when p_runnable then q.updated_at end asc,
        q.created_at desc,
        q.id
    ),
    '[]'::jsonb
  ) into result
  from (
    select id, created_at, updated_at
    from pure_admin.studio_runs
    where owner_hash = p_actor_owner_hash
      and (p_thread_id is null or thread_id = p_thread_id)
      and (
        not p_runnable
        or status = 'queued'
        or (status = 'running' and lease_expires_at <= now())
        or (status='waiting' and not (checkpoint ? 'pending_approval') and not coalesce((checkpoint->>'reconciliation_required')::boolean,false) and (checkpoint ? 'pending_tool' or checkpoint->>'wait_reason'='SLICE_LIMIT' or (checkpoint->>'wait_reason'='PROVIDER_RATE_LIMITED' and checkpoint->>'retry_at' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T' and (checkpoint->>'retry_at')::timestamptz <= now())))
      )
    order by
      case when p_runnable then updated_at end asc,
      created_at desc,
      id
    limit greatest(1, least(p_limit, 100))
  ) q;

  return result;
end;
$$;

revoke all on function public.pure_admin_studio_run_list(text, uuid, int, boolean)
  from public, anon, authenticated;
grant execute on function public.pure_admin_studio_run_list(text, uuid, int, boolean)
  to service_role;
