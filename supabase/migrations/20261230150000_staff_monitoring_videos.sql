-- Save each staff member's live screen history as one video per day.
-- Run this in the Supabase SQL editor. Safe to run more than once.
-- History is never deleted automatically. Only an admin can delete it from the portal.

begin;

create table if not exists public.staff_monitoring_videos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  work_date date not null,
  storage_path text not null check (char_length(storage_path) between 8 and 240),
  frame_count integer not null default 0 check (frame_count >= 0),
  started_at timestamptz,
  ended_at timestamptz,
  last_frame_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (user_id, work_date)
);
create index if not exists staff_monitoring_videos_day_idx on public.staff_monitoring_videos (work_date, user_id);

alter table public.staff_monitoring_videos enable row level security;
revoke all on public.staff_monitoring_videos from public, anon, authenticated;
grant all on public.staff_monitoring_videos to service_role;
drop policy if exists delegation_active_session_guard on public.staff_monitoring_videos;
create policy delegation_active_session_guard on public.staff_monitoring_videos
  as restrictive for all to authenticated
  using ((select public.delegation_request_is_valid()))
  with check ((select public.delegation_request_is_valid()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('staff-monitoring-videos', 'staff-monitoring-videos', false, 524288000, array['video/mp4']::text[])
on conflict (id) do update
set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists staff_monitoring_videos_closed on storage.objects;
create policy staff_monitoring_videos_closed on storage.objects
  as restrictive for all to anon, authenticated
  using (bucket_id <> 'staff-monitoring-videos')
  with check (bucket_id <> 'staff-monitoring-videos');

create or replace function public.staff_monitoring_summary(day date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  starts timestamptz := day::timestamp at time zone 'Asia/Colombo';
  ends timestamptz := (day + 1)::timestamp at time zone 'Asia/Colombo';
  result jsonb;
begin
  PERFORM public.require_valid_delegation_request();
  with minutes as (
    select * from public.staff_activity_minutes m where m.minute >= starts and m.minute < ends
  ),
  totals as (
    select
      m.user_id,
      count(*) filter (where m.state = 'active') as active,
      count(*) filter (where m.state = 'idle') as idle,
      count(*) filter (where m.state = 'away') as away,
      count(*) filter (where m.screen_sharing) as sharing,
      min(m.minute) as first_seen
    from minutes m group by m.user_id
  ),
  latest as (
    select distinct on (m.user_id) m.user_id, m.minute, m.state, m.page, m.screen_sharing
    from minutes m order by m.user_id, m.minute desc
  ),
  shots as (
    select s.user_id, count(*) as total, max(s.captured_at) as last_at, (array_agg(s.id order by s.captured_at desc))[1] as last_id
    from public.staff_monitoring_screenshots s
    where s.captured_at >= starts and s.captured_at < ends
    group by s.user_id
  ),
  videos as (
    select v.user_id, v.frame_count, v.ended_at as last_at
    from public.staff_monitoring_videos v
    where v.work_date = day
  ),
  desktop as (
    select d.user_id, sum(d.seconds) as seconds, min(d.started_at) as first_at, max(d.ended_at) as last_at
    from public.staff_desktop_activity d
    where d.started_at >= starts and d.started_at < ends
    group by d.user_id
  ),
  now_app as (
    select distinct on (d.user_id) d.user_id, d.app, d.title, d.website, d.ended_at
    from public.staff_desktop_activity d
    where d.started_at >= starts and d.started_at < ends
    order by d.user_id, d.ended_at desc, d.started_at desc
  ),
  people as (
    select user_id from totals
    union select user_id from shots
    union select user_id from videos
    union select user_id from desktop
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'userId', p.user_id,
    'active', coalesce(t.active, 0), 'idle', coalesce(t.idle, 0), 'away', coalesce(t.away, 0), 'sharing', coalesce(t.sharing, 0),
    'firstSeen', least(t.first_seen, d.first_at, s.last_at, v.last_at),
    'lastSeen', greatest(l.minute, d.last_at, case when l.minute is null and d.last_at is null then coalesce(s.last_at, v.last_at) end),
    'state', coalesce(l.state, 'away'), 'page', l.page,
    'screenSharing', coalesce(sh.seen_at > now() - interval '60 seconds', false),
    'surface', sh.surface,
    'screenshots', coalesce(s.total, 0) + coalesce(v.frame_count, 0),
    'lastScreenshot', coalesce(s.last_at, v.last_at),
    'lastScreenshotId', s.last_id,
    'desktopSeconds', coalesce(d.seconds, 0),
    'app', a.app, 'appTitle', a.title, 'website', a.website, 'appSeen', a.ended_at
  )), '[]'::jsonb) into result
  from people p
  left join totals t on t.user_id = p.user_id
  left join latest l on l.user_id = p.user_id
  left join shots s on s.user_id = p.user_id
  left join videos v on v.user_id = p.user_id
  left join desktop d on d.user_id = p.user_id
  left join now_app a on a.user_id = p.user_id
  left join public.staff_screen_shares sh on sh.user_id = p.user_id;
  return result;
end;
$$;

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
    select v.user_id, v.work_date, 0, 0, v.frame_count::bigint, 0
    from public.staff_monitoring_videos v
    where person is null or v.user_id = person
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

create or replace function public.staff_monitoring_delete(remover uuid, person uuid, from_day date, to_day date)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  starts timestamptz := from_day::timestamp at time zone 'Asia/Colombo';
  ends timestamptz := (to_day + 1)::timestamp at time zone 'Asia/Colombo';
begin
  PERFORM public.require_valid_delegation_request();
  if from_day is null or to_day is null or to_day < from_day then
    raise exception 'Invalid date range.';
  end if;
  if not exists (select 1 from public.profiles p where p.id = remover and p.role = 'admin') then
    raise exception 'Only admins can delete monitoring history.';
  end if;
  if exists (
    select 1 from public.staff_monitoring_screenshots s
    where (person is null or s.user_id = person) and s.captured_at >= starts and s.captured_at < ends
  ) then
    raise exception 'Screenshots must be removed first.';
  end if;
  if exists (
    select 1 from public.staff_monitoring_videos v
    where (person is null or v.user_id = person) and v.work_date between from_day and to_day
  ) then
    raise exception 'Screen videos must be removed first.';
  end if;
  delete from public.staff_activity_minutes m
  where (person is null or m.user_id = person) and m.minute >= starts and m.minute < ends;
  delete from public.staff_desktop_activity d
  where (person is null or d.user_id = person) and d.started_at >= starts and d.started_at < ends;
  delete from public.staff_monitoring_devices v
  where (person is null or v.user_id = person) and v.work_date between from_day and to_day;
  insert into public.staff_monitoring_deletions (admin_id, user_id, everyone, scope, from_date, to_date)
  values (remover, person, person is null, 'history', from_day, to_day);
end;
$$;

revoke all on function public.staff_monitoring_summary(date) from public, anon, authenticated;
revoke all on function public.staff_monitoring_history(uuid, integer) from public, anon, authenticated;
revoke all on function public.staff_monitoring_delete(uuid, uuid, date, date) from public, anon, authenticated;
grant execute on function public.staff_monitoring_summary(date) to service_role;
grant execute on function public.staff_monitoring_history(uuid, integer) to service_role;
grant execute on function public.staff_monitoring_delete(uuid, uuid, date, date) to service_role;

notify pgrst, 'reload schema';

commit;
