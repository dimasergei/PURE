-- No fixed per-run tool-call ceiling. The existing durable step ledger still
-- enforces owner authorization, leases, idempotency, per-step cost reservations,
-- and any explicitly configured run budget.
create or replace function public.pure_admin_studio_step_begin(
 p_actor_owner_hash text,p_run_id uuid,p_lease_token uuid,p_lease_epoch bigint,
 p_step_key text,p_kind text,p_name text,p_request jsonb,p_effect_mode text,
 p_reserve_usd numeric default 0
) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare r pure_admin.studio_runs;s pure_admin.studio_run_steps;fp text;
begin
 if p_lease_token is null or p_lease_epoch is null or p_reserve_usd is null or p_reserve_usd<0 then
  raise exception using errcode='22023',message='Invalid effect claim';
 end if;
 r:=pure_admin.work_run_lock(p_actor_owner_hash,p_run_id,p_lease_token,p_lease_epoch,true);
 fp:=encode(sha256(convert_to(jsonb_build_array(p_kind,p_name,p_request,p_effect_mode,p_reserve_usd)::text,'UTF8')),'hex');
 select * into s from pure_admin.studio_run_steps where run_id=r.id and key=p_step_key;
 if found then
  if s.fingerprint<>fp then raise exception using errcode='23505',message='Step identifier reused';end if;
  return jsonb_build_object('execute',false,'step',to_jsonb(s)-'fingerprint');
 end if;
 if p_reserve_usd>0 and r.routing->'allow_paid' is distinct from 'true'::jsonb then
  raise exception using errcode='22023',message='Free routing cannot spend';
 end if;
 if r.budget_usd is not null and r.spent_usd+r.reserved_usd+p_reserve_usd>r.budget_usd then
  raise exception using errcode='54000',message='Run budget exhausted';
 end if;
 insert into pure_admin.studio_run_steps(run_id,key,kind,name,request,fingerprint,effect_mode,reserved_usd)
 values(r.id,p_step_key,p_kind,p_name,p_request,fp,p_effect_mode,p_reserve_usd) returning * into s;
 update pure_admin.studio_runs
 set reserved_usd=reserved_usd+p_reserve_usd,
     model_calls=model_calls+case when p_kind='model' then 1 else 0 end,
     tool_calls=tool_calls+case when p_kind='tool' then 1 else 0 end,
     selected_model=case when p_kind='model' then p_name else selected_model end,
     version=version+1,updated_at=now()
 where id=r.id;
 return jsonb_build_object('execute',true,'step',to_jsonb(s)-'fingerprint');
end;
$$;
