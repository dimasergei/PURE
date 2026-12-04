-- Monthly invoices retain the pricing policy accepted at enrollment.
do $migration$
declare
  definition text := pg_get_functiondef('public.pure_repeat_save(uuid,uuid,text,jsonb,text,integer)'::regprocedure);
  original text;
  replacement text;
begin
  for original,replacement in select * from (values
    ('rate:=case when p_snapshot->>''kind''=''product'' then 1000 else 4000 end;',
     'rate:=case when q->>''retail_price_policy''=''regular-price-v1'' then 0 when p_snapshot->>''kind''=''product'' then 1000 else 4000 end;'),
    ('(rate=1000 and n<>1)', '(p_snapshot->>''kind''=''product'' and n<>1)'),
    ('(rate=4000 and units%4<>0)', '(p_snapshot->>''kind''=''builder'' and units%4<>0)'),
    ('case when rate=1000 then ''[]''::jsonb', 'case when p_snapshot->>''kind''=''product'' then ''[]''::jsonb'),
    ('if p.snapshot->>''terms'' is distinct from p_snapshot->>''terms'' then',
     'if p.snapshot->>''terms'' is distinct from p_snapshot->>''terms''
        or p.snapshot#>''{pricing,retail_price_policy}'' is distinct from q->''retail_price_policy'' then')
  ) as edits(before_text,after_text)
  loop
    if strpos(definition,original)=0 then raise exception 'Unexpected monthly invoice validation'; end if;
    definition:=replace(definition,original,replacement);
  end loop;
  execute definition;
end $migration$;
