-- Staff monitoring: live screen view, app and tab activity, and long-term history.
-- Run after 20261229090000_staff_monitoring.sql. Safe to run more than once.
-- Monitoring history is never deleted automatically; admins remove it from the portal.

begin;

alter table public.staff_monitoring_settings
  add column if not exists follow_shift boolean not null default true,
  add column if not exists desktop_enabled boolean not null default true;

-- Live view handshake. The picture goes directly between the two browsers.
-- frame is only a momentary relay when a direct connection fails and is removed with the session.
create table if not exists public.staff_live_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  admin_id uuid not null references public.profiles (id) on delete cascade,
  offer text check (char_length(offer) <= 20000),
  answer text check (char_length(answer) <= 20000),
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  viewer_seen_at timestamptz not null default now(),
  sharer_seen_at timestamptz
);
alter table public.staff_live_sessions
  add column if not exists relay boolean not null default false,
  add column if not exists frame text check (char_length(frame) <= 400000);
create index if not exists staff_live_sessions_user_idx on public.staff_live_sessions (user_id);
create index if not exists staff_live_sessions_admin_idx on public.staff_live_sessions (admin_id);

-- Who is sharing their screen right now.
create table if not exists public.staff_screen_shares (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  surface text not null default 'unknown' check (surface in ('monitor', 'window', 'browser', 'unknown')),
  seen_at timestamptz not null default now()
);

-- Computers connected to the GG Work Monitor. Only a hash of each device key is stored.
create table if not exists public.staff_monitor_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  computer text check (char_length(computer) <= 80),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz,
  revoked_at timestamptz
);
create index if not exists staff_monitor_devices_user_idx on public.staff_monitor_devices (user_id);

-- Apps, browser tabs and website names used while monitored.
create table if not exists public.staff_desktop_activity (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  device_id uuid references public.staff_monitor_devices (id) on delete set null,
  started_at timestamptz not null,
  ended_at timestamptz not null,
  app text not null check (char_length(app) between 1 and 80),
  title text check (char_length(title) <= 200),
  website text check (char_length(website) <= 120),
  seconds integer not null check (seconds between 1 and 86400),
  check (ended_at >= started_at)
);
create index if not exists staff_desktop_activity_user_idx on public.staff_desktop_activity (user_id, started_at desc);
create index if not exists staff_desktop_activity_time_idx on public.staff_desktop_activity (started_at);

-- History admins chose to delete.
create table if not exists public.staff_monitoring_deletions (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid references public.profiles (id) on delete set null,
  user_id uuid references public.profiles (id) on delete set null,
  everyone boolean not null default false,
  scope text not null check (scope in ('screenshot', 'history')),
  from_date date not null,
  to_date date not null,
  deleted_at timestamptz not null default now()
);
create index if not exists staff_monitoring_deletions_time_idx on public.staff_monitoring_deletions (deleted_at desc);

do $$
declare
  name text;
begin
  foreach name in array array[
    'staff_live_sessions', 'staff_screen_shares', 'staff_monitor_devices',
    'staff_desktop_activity', 'staff_monitoring_deletions'
  ] loop
    execute format('alter table public.%I enable row level security', name);
    execute format('revoke all on public.%I from public, anon, authenticated', name);
    execute format('grant all on public.%I to service_role', name);
    execute format('drop policy if exists delegation_active_session_guard on public.%I', name);
    execute format(
      'create policy delegation_active_session_guard on public.%I as restrictive for all to authenticated '
      'using ((select public.delegation_request_is_valid())) with check ((select public.delegation_request_is_valid()))',
      name
    );
  end loop;

  -- Replace whichever kind check exists on the access log.
  for name in
    select c.conname from pg_constraint c
    where c.conrelid = 'public.staff_monitoring_views'::regclass and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ilike '%kind%'
  loop
    execute format('alter table public.staff_monitoring_views drop constraint %I', name);
  end loop;
end $$;

alter table public.staff_monitoring_views add constraint staff_monitoring_views_kind_check
  check (kind in ('activity', 'screenshots', 'live'));
create index if not exists staff_monitoring_views_lookup_idx on public.staff_monitoring_views (admin_id, user_id, kind, work_date, viewed_at desc);
create index if not exists staff_monitoring_devices_date_idx on public.staff_monitoring_devices (work_date);

-- Server only: per-employee totals for one day.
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
    union select user_id from desktop
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'userId', p.user_id,
    'active', coalesce(t.active, 0), 'idle', coalesce(t.idle, 0), 'away', coalesce(t.away, 0), 'sharing', coalesce(t.sharing, 0),
    'firstSeen', least(t.first_seen, d.first_at, s.last_at),
    'lastSeen', greatest(l.minute, d.last_at, case when l.minute is null and d.last_at is null then s.last_at end),
    'state', coalesce(l.state, 'away'), 'page', l.page,
    'screenSharing', coalesce(sh.seen_at > now() - interval '60 seconds', false),
    'surface', sh.surface,
    'screenshots', coalesce(s.total, 0), 'lastScreenshot', s.last_at, 'lastScreenshotId', s.last_id,
    'desktopSeconds', coalesce(d.seconds, 0),
    'app', a.app, 'appTitle', a.title, 'website', a.website, 'appSeen', a.ended_at
  )), '[]'::jsonb) into result
  from people p
  left join totals t on t.user_id = p.user_id
  left join latest l on l.user_id = p.user_id
  left join shots s on s.user_id = p.user_id
  left join desktop d on d.user_id = p.user_id
  left join now_app a on a.user_id = p.user_id
  left join public.staff_screen_shares sh on sh.user_id = p.user_id;
  return result;
end;
$$;

-- Server only: saved monitoring days, newest first. A null person covers everyone.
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
    limit least(greatest(coalesce(max_rows, 120), 1), 1000)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'userId', user_id, 'day', day, 'active', active, 'minutes', minutes, 'screenshots', shots, 'desktopSeconds', desktop
  ) order by day desc, user_id), '[]'::jsonb) into result
  from days;
  return result;
end;
$$;

-- Server only: saves computer activity, joining back-to-back use of the same app and tab.
create or replace function public.staff_desktop_record(person uuid, device uuid, items jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  item jsonb;
  last_row public.staff_desktop_activity%rowtype;
  started timestamptz;
  ended timestamptz;
  spent integer;
  app_name text;
  window_title text;
  site text;
begin
  PERFORM public.require_valid_delegation_request();
  if not exists (
    select 1
    from public.staff_monitoring_settings s
    join public.staff_monitoring_consents c
      on c.user_id = person and c.agreement_version = s.agreement_version and c.withdrawn_at is null
    where s.id and s.enabled and s.desktop_enabled
  ) then
    raise exception 'Monitoring is not active for this employee.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(person::text, 0));

  select * into last_row from public.staff_desktop_activity d
  where d.user_id = person order by d.started_at desc limit 1;

  for item in select value from jsonb_array_elements(coalesce(items, '[]'::jsonb)) loop
    spent := least(greatest((item->>'seconds')::integer, 1), 600);
    ended := least(now(), now() - make_interval(secs => greatest((item->>'ago')::integer, 0)));
    started := ended - make_interval(secs => spent);
    -- Keep records in order and don't count the same moment twice.
    if last_row.id is not null and started < last_row.ended_at then
      started := last_row.ended_at;
      spent := floor(extract(epoch from ended - started))::integer;
    end if;
    continue when spent < 1;

    app_name := left(item->>'app', 80);
    window_title := nullif(left(item->>'title', 200), '');
    site := nullif(left(item->>'website', 120), '');

    if last_row.id is not null and last_row.app = app_name
      and last_row.title is not distinct from window_title
      and last_row.website is not distinct from site
      and started - last_row.ended_at <= interval '90 seconds'
      and (last_row.started_at at time zone 'Asia/Colombo')::date = (started at time zone 'Asia/Colombo')::date
      and last_row.seconds + spent <= 86400 then
      update public.staff_desktop_activity
      set ended_at = ended, seconds = seconds + spent
      where id = last_row.id
      returning * into last_row;
    else
      insert into public.staff_desktop_activity (user_id, device_id, started_at, ended_at, app, title, website, seconds)
      values (person, device, started, ended, app_name, window_title, site, spent)
      returning * into last_row;
    end if;
  end loop;
end;
$$;

-- Server only: removes monitoring history for a date range after an admin confirms.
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
revoke all on function public.staff_desktop_record(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.staff_monitoring_delete(uuid, uuid, date, date) from public, anon, authenticated;
grant execute on function public.staff_monitoring_summary(date) to service_role;
grant execute on function public.staff_monitoring_history(uuid, integer) to service_role;
grant execute on function public.staff_desktop_record(uuid, uuid, jsonb) to service_role;
grant execute on function public.staff_monitoring_delete(uuid, uuid, date, date) to service_role;

notify pgrst, 'reload schema';

commit;
