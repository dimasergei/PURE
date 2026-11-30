-- Apply only as a separately approved release rollback. Never erase run or
-- approval evidence. Once used, revert the application release and retain the
-- private schema for audit; disable RPC execution in an explicit migration.
begin;
do $$begin
 if exists(select 1 from pure_operator.agent_runs)
  or exists(select 1 from pure_operator.tool_audit)
  or exists(select 1 from pure_operator.webhook_receipts)
  or exists(select 1 from pure_operator.stock_variant_links) then
  raise exception 'Operator history exists. Preserve its tables and revert the application release instead.';
 end if;
end;$$;
drop function public.pure_operator_rpc(text,text,jsonb);
drop schema pure_operator cascade;
commit;
