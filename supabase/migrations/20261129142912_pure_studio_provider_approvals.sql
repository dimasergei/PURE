-- Provider approval forms park their existing tool step until the owner responds.
-- Keep device polling and queue fairness, without repeatedly claiming a pending form.
create or replace function public.pure_admin_studio_run_list(
  p_actor_owner_hash text,
  p_thread_id uuid default null,
  p_limit int default 30,
  p_runnable boolean default false
) returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
declare
  result jsonb;
begin
  perform pure_admin.studio_assert_admin(p_actor_owner_hash);

  select coalesce(
    jsonb_agg(
      pure_admin.work_run_json(q.id)
      order by
        case when p_runnable then q.updated_at end asc,
        q.created_at desc,
        q.id
    ),
    '[]'::jsonb
  ) into result
  from (
    select id, created_at, updated_at
    from pure_admin.studio_runs
    where owner_hash = p_actor_owner_hash
      and (p_thread_id is null or thread_id = p_thread_id)
      and (
        not p_runnable
        or status = 'queued'
        or (status = 'running' and lease_expires_at <= now())
        or (status = 'waiting' and checkpoint ? 'pending_tool' and not (checkpoint ? 'pending_approval'))
      )
    order by
      case when p_runnable then updated_at end asc,
      created_at desc,
      id
    limit greatest(1, least(p_limit, 100))
  ) q;

  return result;
end;
$$;

revoke all on function public.pure_admin_studio_run_list(text, uuid, int, boolean)
  from public, anon, authenticated;
grant execute on function public.pure_admin_studio_run_list(text, uuid, int, boolean)
  to service_role;
