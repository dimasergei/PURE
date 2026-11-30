CREATE OR REPLACE FUNCTION pure_admin.work_append(p_run uuid, p_messages jsonb, p_events jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
declare r pure_admin.studio_runs; item jsonb; n bigint;
begin
select * into r from pure_admin.studio_runs where id=p_run for update;
if jsonb_typeof(p_messages)<>'array' or jsonb_typeof(p_events)<>'array' or jsonb_array_length(p_messages)>32 or jsonb_array_length(p_events)>100 then raise exception using errcode='22023',message='Invalid append batch';end if;
perform 1 from pure_admin.studio_threads where id=r.thread_id for update;
select coalesce(max(seq),0) into n from pure_admin.studio_messages where thread_id=r.thread_id;
for item in select value from jsonb_array_elements(p_messages) loop
if jsonb_typeof(item)<>'object' or item->>'role' is null or item->>'role' not in ('user','assistant','tool') or octet_length(item::text)>262144 then raise exception using errcode='22023',message='Invalid provider message';end if;
n:=n+1;
insert into pure_admin.studio_messages(owner_hash,thread_id,run_id,seq,message) values(r.owner_hash,r.thread_id,r.id,n,item);end loop;
n:=r.last_event_seq;
for item in select value from jsonb_array_elements(p_events) loop
if jsonb_typeof(item)<>'object' or item->>'type' is null or jsonb_typeof(item->'payload') is null then raise exception using errcode='22023',message='Invalid event';end if;
n:=n+1;
insert into pure_admin.studio_run_events(run_id,seq,type,payload) values(p_run,n,item->>'type',item->'payload');end loop;
update pure_admin.studio_runs set last_event_seq=n where id=p_run;end;$function$;
