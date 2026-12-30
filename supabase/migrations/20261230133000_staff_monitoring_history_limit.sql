-- Keep every staff member's saved monitoring days visible in History.
create or replace function public.staff_monitoring_history(person uuid default null, max_rows integer default 120)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  result jsonb;
begin
  PERFORM public.require_valid_delegation_request();
  with parts as (
    select m.user_id, (m.minute at time zone 'Asia/Colombo')::date as day,
      count(*) filter (where m.state = 'active') as active,
      count(*) as minutes, 0::bigint as shots, 0::bigint as desktop
    from public.staff_activity_minutes m
    where person is null or m.user_id = person
    group by 1, 2
    union all
    select s.user_id, (s.captured_at at time zone 'Asia/Colombo')::date, 0, 0, count(*), 0
    from public.staff_monitoring_screenshots s
    where person is null or s.user_id = person
    group by 1, 2
    union all
    select d.user_id, (d.started_at at time zone 'Asia/Colombo')::date, 0, 0, 0, sum(d.seconds)
    from public.staff_desktop_activity d
    where person is null or d.user_id = person
    group by 1, 2
    union all
    select v.user_id, v.work_date, 0, 0, 0, 0
    from public.staff_monitoring_devices v
    where person is null or v.user_id = person
  ),
  days as (
    select user_id, day, sum(active) as active, sum(minutes) as minutes, sum(shots) as shots, sum(desktop) as desktop
    from parts group by user_id, day
    order by day desc, user_id
    limit least(greatest(coalesce(max_rows, 120), 1), 5000)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'userId', user_id, 'day', day, 'active', active, 'minutes', minutes, 'screenshots', shots, 'desktopSeconds', desktop
  ) order by day desc, user_id), '[]'::jsonb) into result
  from days;
  return result;
end;
$$;

revoke all on function public.staff_monitoring_history(uuid, integer) from public, anon, authenticated;
grant execute on function public.staff_monitoring_history(uuid, integer) to service_role;

notify pgrst, 'reload schema';
