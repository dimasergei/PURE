-- Apply a new owner direction before the next unissued tool in the same run.
-- Keep the signatures, SECURITY INVOKER and service_role-only permissions.
-- The marker is written only by the new worker, so this migration can precede
-- its deployment without changing dispatch behavior for current workers.
create or replace function public.pure_admin_studio_steer_checkpoint(
  p_actor_owner_hash text,p_run_id uuid,p_lease_token uuid,p_lease_epoch bigint,
  p_state text,p_checkpoint jsonb,p_messages jsonb,p_events jsonb
) returns jsonb language plpgsql security invoker
set search_path = pg_catalog, pg_temp as $$
declare
  r pure_admin.studio_runs;
  ids uuid[];
  extra jsonb := '[]'::jsonb;
  retired jsonb := '[]'::jsonb;
  saved jsonb;
  calls jsonb;
  call_index integer;
  round_index integer;
  boundary boolean := coalesce(p_checkpoint->'steering_boundary'='1'::jsonb,false);
begin
  if p_lease_token is null or p_lease_epoch is null then
    raise exception using errcode='22023',message='Lease required';
  end if;
  r := pure_admin.work_run_lock(p_actor_owner_hash,p_run_id,p_lease_token,p_lease_epoch,true);

  if boundary and p_checkpoint->>'phase'='tools' then
    -- A receipt, pending external action or owner confirmation must first be
    -- restored/resolved by its existing lifecycle. Never infer that it stopped.
    if r.mode<>'work' or p_state<>'running'
        or p_checkpoint ?| array['pending_tool','pending_approval','provider_continuation','browser_wait']
        or r.checkpoint ?| array['pending_tool','pending_approval','provider_continuation','browser_wait']
        or p_checkpoint->'reconciliation_required'='true'::jsonb
        or r.checkpoint->'reconciliation_required'='true'::jsonb
        or exists(select 1 from pure_admin.studio_run_steps where run_id=r.id and status in ('started','unknown')) then
      return jsonb_build_object('run',pure_admin.work_run_json(r.id),'events','[]'::jsonb,'extra','[]'::jsonb,'retired','[]'::jsonb);
    end if;
    calls := p_checkpoint->'pending_calls';
    if jsonb_typeof(calls) is distinct from 'array'
        or jsonb_array_length(calls) not between 1 and 16
        or coalesce(p_checkpoint->>'call_index','') !~ '^[0-9]{1,2}$'
        or coalesce(p_checkpoint->>'round','') !~ '^[1-9][0-9]{0,8}$' then
      raise exception using errcode='22023',message='Invalid tool boundary';
    end if;
    call_index := (p_checkpoint->>'call_index')::integer;
    round_index := (p_checkpoint->>'round')::integer - 1;
    if call_index >= jsonb_array_length(calls)
        or r.checkpoint->>'phase' is distinct from 'tools'
        or r.checkpoint->'pending_calls' is distinct from calls
        or r.checkpoint->'call_index' is distinct from p_checkpoint->'call_index'
        or r.checkpoint->'round' is distinct from p_checkpoint->'round' then
      raise exception using errcode='PT409',message='Tool boundary changed';
    end if;
    if exists(select 1 from pure_admin.studio_run_steps
        where run_id=r.id and key in (select 'tool:'||round_index||':'||i
          from generate_series(call_index,jsonb_array_length(calls)-1) i)) then
      return jsonb_build_object('run',pure_admin.work_run_json(r.id),'events','[]'::jsonb,'extra','[]'::jsonb,'retired','[]'::jsonb);
    end if;
    -- Explicit paired replies preserve provider history without inventing a
    -- successful receipt, spending money, or reserving a tool that never ran.
    select coalesce(jsonb_agg(jsonb_build_object('role','tool','tool_call_id',value->>'id',
      'content',jsonb_build_object('status','not_executed','reason','user_steering',
        'message','This planned action was not started. Reconsider it using the new user instruction.')::text)
      order by ordinal),'[]'::jsonb) into retired
    from jsonb_array_elements(calls) with ordinality as planned(value,ordinal)
    where ordinal>call_index;
  end if;

  select jsonb_agg(jsonb_build_object('role','user','content',instruction) order by received_at,request_id),
    array_agg(request_id order by received_at,request_id) into extra,ids
  from (select * from pure_admin.studio_steering where run_id=r.id and not applied order by received_at,request_id limit 8) q;
  if ids is not null then
    update pure_admin.studio_steering set applied=true where run_id=r.id and request_id=any(ids);
    p_events := jsonb_build_array(jsonb_build_object('type','steer_applied','payload',jsonb_build_object('request_ids',ids)));
    p_state := 'running';
    p_checkpoint := p_checkpoint||'{"phase":"model","output_text":"","wait_reason":null}'::jsonb;
    if boundary then
      p_checkpoint := p_checkpoint||jsonb_build_object('steering_updates',extra);
      if jsonb_array_length(retired)>0 then
        p_checkpoint := p_checkpoint||'{"pending_calls":[],"call_index":0}'::jsonb;
      end if;
    end if;
  elsif p_state='running' then
    return jsonb_build_object('run',pure_admin.work_run_json(r.id),'events','[]'::jsonb,'extra','[]'::jsonb,'retired','[]'::jsonb);
  end if;
  extra := coalesce(extra,'[]'::jsonb);
  saved := public.pure_admin_studio_run_checkpoint(p_actor_owner_hash,p_run_id,p_lease_token,p_lease_epoch,
    p_state,p_checkpoint,coalesce(p_messages,'[]'::jsonb)||retired||extra,p_events);
  return saved||jsonb_build_object('extra',extra,'retired',retired)
    ||case when ids is not null and boundary then jsonb_build_object('checkpoint',p_checkpoint) else '{}'::jsonb end;
end; $$;

-- The steering check and effect reservation use the same run lock. A direction
-- committed after the preceding checkpoint still wins before a new effect is
-- reserved; existing receipts always take precedence and are never replayed.
create or replace function public.pure_admin_studio_step_begin(
  p_actor_owner_hash text,p_run_id uuid,p_lease_token uuid,p_lease_epoch bigint,
  p_step_key text,p_kind text,p_name text,p_request jsonb,p_effect_mode text,
  p_reserve_usd numeric default 0
) returns jsonb language plpgsql security invoker
set search_path=pg_catalog,pg_temp as $$
declare r pure_admin.studio_runs; s pure_admin.studio_run_steps; fp text;
begin
  if p_lease_token is null or p_lease_epoch is null or p_reserve_usd is null or p_reserve_usd<0 then
    raise exception using errcode='22023',message='Invalid effect claim';
  end if;
  r := pure_admin.work_run_lock(p_actor_owner_hash,p_run_id,p_lease_token,p_lease_epoch,true);
  fp := encode(sha256(convert_to(jsonb_build_array(p_kind,p_name,p_request,p_effect_mode,p_reserve_usd)::text,'UTF8')),'hex');
  select * into s from pure_admin.studio_run_steps where run_id=r.id and key=p_step_key;
  if found then
    if s.fingerprint<>fp then raise exception using errcode='23505',message='Step identifier reused'; end if;
    return jsonb_build_object('execute',false,'step',to_jsonb(s)-'fingerprint');
  end if;
  if r.mode='work' and p_kind='tool' and r.checkpoint->'steering_boundary'='1'::jsonb
      and r.checkpoint->>'phase'='tools' and p_step_key like 'tool:%'
      and exists(select 1 from pure_admin.studio_steering where run_id=r.id and not applied) then
    return jsonb_build_object('execute',false,'steering_pending',true);
  end if;
  if p_reserve_usd>0 and r.routing->'allow_paid' is distinct from 'true'::jsonb then
    raise exception using errcode='22023',message='Free routing cannot spend';
  end if;
  if r.budget_usd is not null and r.spent_usd+r.reserved_usd+p_reserve_usd>r.budget_usd then
    raise exception using errcode='54000',message='Run budget exhausted';
  end if;
  insert into pure_admin.studio_run_steps(run_id,key,kind,name,request,fingerprint,effect_mode,reserved_usd)
    values(r.id,p_step_key,p_kind,p_name,p_request,fp,p_effect_mode,p_reserve_usd) returning * into s;
  update pure_admin.studio_runs set reserved_usd=reserved_usd+p_reserve_usd,
    model_calls=model_calls+case when p_kind='model' then 1 else 0 end,
    tool_calls=tool_calls+case when p_kind='tool' then 1 else 0 end,
    selected_model=case when p_kind='model' then p_name else selected_model end,version=version+1,updated_at=now() where id=r.id;
  return jsonb_build_object('execute',true,'step',to_jsonb(s)-'fingerprint');
end; $$;

revoke all on function public.pure_admin_studio_steer_checkpoint(text,uuid,uuid,bigint,text,jsonb,jsonb,jsonb),
  public.pure_admin_studio_step_begin(text,uuid,uuid,bigint,text,text,text,jsonb,text,numeric) from public,anon,authenticated;
grant execute on function public.pure_admin_studio_steer_checkpoint(text,uuid,uuid,bigint,text,jsonb,jsonb,jsonb),
  public.pure_admin_studio_step_begin(text,uuid,uuid,bigint,text,text,text,jsonb,text,numeric) to service_role;
