-- Remove the per-run 64-tool-call ceiling. Durable leases, checkpoints,
-- idempotency, owner authorization, optional paid budgets, and provider
-- billing remain authoritative. Vercel invocation slices continue the run.
BEGIN;
CREATE OR REPLACE FUNCTION public.pure_admin_studio_step_begin(
  p_actor_owner_hash text,
  p_run_id uuid,
  p_lease_token uuid,
  p_lease_epoch bigint,
  p_step_key text,
  p_kind text,
  p_name text,
  p_request jsonb,
  p_effect_mode text,
  p_reserve_usd numeric DEFAULT 0
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
  r pure_admin.studio_runs;
  s pure_admin.studio_run_steps;
  fp text;
BEGIN
  IF p_lease_token IS NULL OR p_lease_epoch IS NULL OR p_reserve_usd IS NULL OR p_reserve_usd < 0 THEN
    RAISE EXCEPTION USING errcode='22023', message='Invalid effect claim';
  END IF;

  r := pure_admin.work_run_lock(p_actor_owner_hash,p_run_id,p_lease_token,p_lease_epoch,true);
  fp := encode(sha256(convert_to(jsonb_build_array(p_kind,p_name,p_request,p_effect_mode,p_reserve_usd)::text,'UTF8')),'hex');

  SELECT * INTO s FROM pure_admin.studio_run_steps WHERE run_id=r.id AND key=p_step_key;
  IF FOUND THEN
    IF s.fingerprint <> fp THEN
      RAISE EXCEPTION USING errcode='23505', message='Step identifier reused';
    END IF;
    RETURN jsonb_build_object('execute',false,'step',to_jsonb(s)-'fingerprint');
  END IF;

  IF p_reserve_usd > 0 AND r.routing->'allow_paid' IS DISTINCT FROM 'true'::jsonb THEN
    RAISE EXCEPTION USING errcode='22023', message='Free routing cannot spend';
  END IF;
  IF r.budget_usd IS NOT NULL AND r.spent_usd+r.reserved_usd+p_reserve_usd > r.budget_usd THEN
    RAISE EXCEPTION USING errcode='54000', message='Run budget exhausted';
  END IF;

  INSERT INTO pure_admin.studio_run_steps(run_id,key,kind,name,request,fingerprint,effect_mode,reserved_usd)
  VALUES(r.id,p_step_key,p_kind,p_name,p_request,fp,p_effect_mode,p_reserve_usd)
  RETURNING * INTO s;

  UPDATE pure_admin.studio_runs
  SET reserved_usd=reserved_usd+p_reserve_usd,
      model_calls=model_calls+CASE WHEN p_kind='model' THEN 1 ELSE 0 END,
      tool_calls=tool_calls+CASE WHEN p_kind='tool' THEN 1 ELSE 0 END,
      selected_model=CASE WHEN p_kind='model' THEN p_name ELSE selected_model END,
      version=version+1,
      updated_at=now()
  WHERE id=r.id;

  RETURN jsonb_build_object('execute',true,'step',to_jsonb(s)-'fingerprint');
END;
$$;
REVOKE ALL ON FUNCTION public.pure_admin_studio_step_begin(text,uuid,uuid,bigint,text,text,text,jsonb,text,numeric) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.pure_admin_studio_step_begin(text,uuid,uuid,bigint,text,text,text,jsonb,text,numeric) TO service_role;
COMMIT;
