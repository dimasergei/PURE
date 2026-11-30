-- Computer jobs are durable idempotency receipts. The previous generic 200-record
-- namespace cap blocked new browser/shell operations after 200 successful jobs.
-- Keep the existing seven-day terminal-job cleanup in studio-scheduler, but do not
-- impose a count ceiling on the job journal. Other namespaces retain their quotas.
CREATE OR REPLACE FUNCTION public.pure_admin_studio_record_put(
  p_actor_owner_hash text,
  p_namespace text,
  p_key text,
  p_value jsonb,
  p_expected_version integer DEFAULT NULL,
  p_expires_at timestamptz DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE
  r pure_admin.studio_records;
BEGIN
  PERFORM pure_admin.studio_assert_admin(p_actor_owner_hash);
  PERFORM pg_advisory_xact_lock(hashtextextended('studio-record:' || p_actor_owner_hash || ':' || p_namespace, 0));

  DELETE FROM pure_admin.studio_records
  WHERE owner_hash=p_actor_owner_hash AND namespace='oauth' AND expires_at<=now();

  IF p_namespace='oauth' AND (p_expires_at IS NULL OR p_expires_at>now()+interval '15 minutes' OR p_expires_at<=now()) THEN
    RAISE EXCEPTION USING errcode='22023',message='OAuth expiry required';
  END IF;

  IF p_expected_version IS NULL THEN
    -- Computer job receipts are pruned after seven days by the Studio worker.
    -- Keep the idempotency journal intact during that window without a hard cap.
    IF p_namespace<>'job' AND
       (SELECT count(*) FROM pure_admin.studio_records WHERE owner_hash=p_actor_owner_hash AND namespace=p_namespace)
       >= (CASE WHEN p_namespace='schedule' THEN 50 ELSE 200 END) THEN
      RAISE EXCEPTION USING errcode='54000',message='Record limit reached';
    END IF;

    INSERT INTO pure_admin.studio_records(owner_hash,namespace,key,value,expires_at)
    VALUES(p_actor_owner_hash,p_namespace,p_key,p_value,p_expires_at)
    ON CONFLICT DO NOTHING
    RETURNING * INTO r;
  ELSE
    UPDATE pure_admin.studio_records
    SET value=p_value,expires_at=p_expires_at,version=version+1,updated_at=now()
    WHERE owner_hash=p_actor_owner_hash AND namespace=p_namespace AND key=p_key AND version=p_expected_version
    RETURNING * INTO r;
  END IF;

  IF r.owner_hash IS NULL THEN
    RAISE EXCEPTION USING errcode='40001',message='Record changed';
  END IF;
  RETURN to_jsonb(r)-'owner_hash';
END;
$function$;
