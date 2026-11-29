-- This private invoker function is called by the postgres-owned cron job.
-- Keep the worker token in Vault; no credential is stored in cron command text.
create function pure_admin.studio_worker_tick() returns bigint
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare worker_token text;request_id bigint;
begin
 select decrypted_secret into worker_token from vault.decrypted_secrets
 where name='pure_studio_worker_secret';
 if worker_token is null or worker_token !~ '^[A-Za-z0-9_-]{43}$' then return null;end if;
 select net.http_post(
  url:='https://getpurelabs.com/api/customer-config?studio=worker',
  headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||worker_token),
  body:='{}'::jsonb,timeout_milliseconds:=270000
 ) into request_id;
 return request_id;
end;$$;
revoke all on function pure_admin.studio_worker_tick() from public,anon,authenticated,service_role;

-- Enable the minute cron job only after the matching application is deployed:
-- select cron.schedule('pure-studio-worker','* * * * *','select pure_admin.studio_worker_tick()');
