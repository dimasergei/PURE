-- A new owner instruction wakes a clean objective pause in the same transaction.
-- All other waits retain their approval, device, provider and reconciliation gates.
create or replace function public.pure_admin_studio_run_steer(
  p_actor_owner_hash text, p_run_id uuid, p_request_id uuid, p_text text
) returns jsonb language plpgsql security invoker
set search_path = pg_catalog, pg_temp as $$
declare r pure_admin.studio_runs; old pure_admin.studio_steering;
begin
  r := pure_admin.work_run_lock(p_actor_owner_hash, p_run_id);
  if p_request_id is null or p_text is null or length(btrim(p_text)) not between 1 and 4000 then
    raise exception using errcode='22023', message='A request ID and instruction are required';
  end if;
  select * into old from pure_admin.studio_steering where run_id=r.id and request_id=p_request_id;
  if found then
    if old.instruction<>p_text then raise exception using errcode='23505', message='Request ID conflict'; end if;
    return jsonb_build_object('received',true,'applied',old.applied,'run',pure_admin.work_run_json(r.id));
  end if;
  if r.status not in ('queued','running','waiting') or r.cancel_requested or r.mode<>'work' then
    raise exception using errcode='22023', message='Task is no longer active';
  end if;
  insert into pure_admin.studio_steering(run_id,request_id,instruction) values(r.id,p_request_id,p_text);
  if r.status='waiting' and r.checkpoint->>'wait_reason'='OBJECTIVES_UNRESOLVED'
      and r.checkpoint->>'phase'='model'
      and not (r.checkpoint ? 'pending_approval') and not (r.checkpoint ? 'pending_tool')
      and not coalesce((r.checkpoint->>'reconciliation_required')::boolean,false)
      and not exists(select 1 from pure_admin.studio_run_steps where run_id=r.id and status in ('started','unknown')) then
    update pure_admin.studio_runs set status='queued',checkpoint=checkpoint||'{"wait_reason":null}'::jsonb,
      updated_at=now(),version=version+1 where id=r.id;
  end if;
  perform pure_admin.work_append(r.id,'[]',jsonb_build_array(jsonb_build_object(
    'type','steer_received','payload',jsonb_build_object('request_id',p_request_id))));
  return jsonb_build_object('received',true,'applied',false,'run',pure_admin.work_run_json(r.id));
end; $$;

-- Keep each instruction separate, including consecutive objective withdrawals.
create or replace function public.pure_admin_studio_steer_checkpoint(
  p_actor_owner_hash text,p_run_id uuid,p_lease_token uuid,p_lease_epoch bigint,
  p_state text,p_checkpoint jsonb,p_messages jsonb,p_events jsonb
) returns jsonb language plpgsql security invoker
set search_path = pg_catalog, pg_temp as $$
declare r pure_admin.studio_runs; ids uuid[]; extra jsonb := '[]'; saved jsonb;
begin
  if p_lease_token is null or p_lease_epoch is null then raise exception using errcode='22023',message='Lease required'; end if;
  r := pure_admin.work_run_lock(p_actor_owner_hash,p_run_id,p_lease_token,p_lease_epoch,true);
  select jsonb_agg(jsonb_build_object('role','user','content',instruction) order by received_at,request_id),
    array_agg(request_id order by received_at,request_id) into extra,ids
  from (select * from pure_admin.studio_steering where run_id=r.id and not applied order by received_at,request_id limit 8) q;
  if ids is not null then
    update pure_admin.studio_steering set applied=true where run_id=r.id and request_id=any(ids);
    p_events := jsonb_build_array(jsonb_build_object('type','steer_applied','payload',jsonb_build_object('request_ids',ids)));
    p_state := 'running';
    p_checkpoint := p_checkpoint||'{"phase":"model","output_text":"","wait_reason":null}'::jsonb;
  elsif p_state='running' then
    return jsonb_build_object('run',pure_admin.work_run_json(r.id),'events','[]'::jsonb,'extra','[]'::jsonb);
  end if;
  extra := coalesce(extra,'[]'::jsonb);
  saved := public.pure_admin_studio_run_checkpoint(p_actor_owner_hash,p_run_id,p_lease_token,p_lease_epoch,
    p_state,p_checkpoint,p_messages||extra,p_events);
  return saved||jsonb_build_object('extra',extra);
end; $$;

revoke all on function public.pure_admin_studio_run_steer(text,uuid,uuid,text),
  public.pure_admin_studio_steer_checkpoint(text,uuid,uuid,bigint,text,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.pure_admin_studio_run_steer(text,uuid,uuid,text),
  public.pure_admin_studio_steer_checkpoint(text,uuid,uuid,bigint,text,jsonb,jsonb,jsonb) to service_role;
