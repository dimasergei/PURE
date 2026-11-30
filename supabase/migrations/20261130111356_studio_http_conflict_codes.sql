-- Studio uses these exceptions for deterministic version and lease conflicts.
-- SQLSTATE 40001 means a transient serialization failure: PostgREST 14 retries
-- it indefinitely, so a cancelled worker can occupy a request until timeout.
-- PT409 returns the intended HTTP conflict without retrying the transaction.
-- Patch the current definitions to retain all later fixes, signatures, owners,
-- ACLs and SECURITY INVOKER settings. Real PostgreSQL serialization failures
-- and functions outside Studio are deliberately unaffected.
do $migration$
declare
  target record;
  definition text;
  corrected text;
begin
  for target in
    select p.oid
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where p.prokind = 'f'
      and ((n.nspname = 'public' and p.proname like 'pure_admin_studio_%')
        or (n.nspname = 'pure_admin' and p.proname in ('work_run_lock', 'work_thread_guard')))
  loop
    definition := pg_get_functiondef(target.oid);
    corrected := regexp_replace(definition,
      $pattern$(errcode[[:space:]]*=[[:space:]]*|raise[[:space:]]+sqlstate[[:space:]]+)'40001'$pattern$,
      $replacement$\1'PT409'$replacement$, 'gi');
    if corrected is distinct from definition then
      execute corrected;
    end if;
  end loop;
end;
$migration$;
