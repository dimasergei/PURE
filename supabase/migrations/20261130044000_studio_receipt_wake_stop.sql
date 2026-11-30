-- A terminal device receipt is a durable wake-up, not a new tool dispatch.
create or replace function pure_admin.studio_device_receipt_wake() returns trigger language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
begin
 update pure_admin.studio_runs set status='queued',updated_at=now(),version=version+1
 where owner_hash=new.owner_hash and id=(new.value->>'run_id')::uuid and status='waiting' and not cancel_requested
 and checkpoint#>>'{pending_tool,job_id}'=new.key and not(checkpoint ? 'pending_approval') and not coalesce((checkpoint->>'reconciliation_required')::boolean,false);
 return null;end;$$;
revoke all on function pure_admin.studio_device_receipt_wake() from public,anon,authenticated;
create trigger studio_device_receipt_wake after update of value on pure_admin.studio_records for each row when(new.namespace='job' and new.value->>'status' in ('completed','failed') and old.value->>'status' is distinct from new.value->>'status' and new.value ? 'device_id') execute function pure_admin.studio_device_receipt_wake();
create or replace function public.pure_admin_studio_run_cancel(p_actor_owner_hash text,p_run_id uuid,p_request_id uuid) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare r pure_admin.studio_runs;begin if p_request_id is null then raise exception using errcode='22023',message='Request identifier required';end if;r:=pure_admin.work_run_lock(p_actor_owner_hash,p_run_id);
if r.status in ('completed','failed','cancelled') then return pure_admin.work_run_json(r.id);end if;
update pure_admin.studio_run_steps set status='unknown',finished_at=now() where run_id=r.id and status='started';
update pure_admin.studio_runs set status='cancelled',cancel_requested=true,finished_at=now(),updated_at=now(),version=version+1,lease_epoch=lease_epoch+1,worker_id=null,lease_token=null,lease_expires_at=null where id=r.id;
update pure_admin.studio_threads set active_run_id=null,version=version+1 where id=r.thread_id and active_run_id=r.id;
update pure_admin.studio_requests set status='stopped',finished_at=now() where owner_hash=p_actor_owner_hash and request_id=r.request_id;
perform pure_admin.work_append(r.id,case when coalesce(r.checkpoint->>'partial_text','')<>'' then jsonb_build_array(jsonb_build_object('role','assistant','content',r.checkpoint->>'partial_text','status','stopped')) else '[]'::jsonb end,jsonb_build_array(jsonb_build_object('type','run_cancelled','payload',jsonb_build_object('message','Stopped. Already submitted operations may still settle.'))));
update pure_admin.studio_runs set last_message_seq=(select coalesce(max(seq),0) from pure_admin.studio_messages where thread_id=r.thread_id) where id=r.id;return pure_admin.work_run_json(r.id);end;$$;
