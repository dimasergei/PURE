begin;
set local lock_timeout='5s';
set local statement_timeout='30s';

-- Only newly submitted or explicitly edited plans use the new schedule.
-- Saved snapshots and previously issued monthly invoices remain untouched.
do $migration$
declare
  definition text := pg_get_functiondef('public.pure_repeat_save(uuid,uuid,text,jsonb,text,integer)'::regprocedure);
  old_source text := $old$if invoice_currency='CAD' then
   if q#>>'{delivery,selection,shipping}'$old$;
  new_source text := $new$if invoice_currency in ('USD','CAD') then
   if q#>>'{delivery,selection,shipping}'$new$;
begin
  if (length(definition)-length(replace(definition,old_source,'')))/length(old_source)<>1
    or (length(definition)-length(replace(definition,'sub-disc>=14900','')))/length('sub-disc>=14900')<>1
    or strpos(definition,'fx_rate:=case when invoice_currency=''CAD'' then 1423800 else 1000000 end')=0
  then raise exception 'Unexpected monthly shipping validator definition'; end if;
  definition:=replace(definition,old_source,new_source);
  definition:=replace(definition,'sub-disc>=14900','sub-disc>=(case invoice_currency when ''CAD'' then 15000 else 10000 end)');
  execute definition;
end
$migration$;
commit;
