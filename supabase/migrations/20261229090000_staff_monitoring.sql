-- Staff monitoring with an employee agreement.
-- All access goes through the server, which only shows this data to admins.

begin;

create table if not exists public.staff_monitoring_settings (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  agreement_version integer not null default 1,
  weekday_start time not null default '08:30',
  weekday_end time not null default '17:30',
  saturday_start time not null default '09:00',
  saturday_end time not null default '14:00',
  saturday_enabled boolean not null default true,
  screenshots_enabled boolean not null default true,
  screenshot_minutes integer not null default 10 check (screenshot_minutes between 5 and 60),
  retention_days integer not null default 14 check (retention_days between 1 and 30),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  check (weekday_end > weekday_start and saturday_end > saturday_start)
);
insert into public.staff_monitoring_settings (id) values (true) on conflict (id) do nothing;

-- One row each time an employee accepts. Withdrawing closes the row and keeps the history.
create table if not exists public.staff_monitoring_consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  agreement_version integer not null,
  agreement_text text not null check (char_length(agreement_text) between 1 and 8000),
  accepted_at timestamptz not null default now(),
  withdrawn_at timestamptz
);
create unique index if not exists staff_monitoring_consents_open_idx
  on public.staff_monitoring_consents (user_id, agreement_version) where withdrawn_at is null;
create index if not exists staff_monitoring_consents_user_idx on public.staff_monitoring_consents (user_id, accepted_at desc);

-- One row per employee per minute while the portal is open.
create table if not exists public.staff_activity_minutes (
  user_id uuid not null references public.profiles (id) on delete cascade,
  minute timestamptz not null,
  state text not null check (state in ('active', 'idle', 'away')),
  page text not null check (char_length(page) between 1 and 200),
  screen_sharing boolean not null default false,
  primary key (user_id, minute)
);
create index if not exists staff_activity_minutes_minute_idx on public.staff_activity_minutes (minute);

create table if not exists public.staff_monitoring_devices (
  user_id uuid not null references public.profiles (id) on delete cascade,
  work_date date not null,
  browser text not null check (char_length(browser) <= 60),
  os text not null check (char_length(os) <= 40),
  device_type text not null check (device_type in ('desktop', 'mobile', 'tablet')),
  screen_size text check (screen_size ~ '^[0-9]{2,5}x[0-9]{2,5}$'),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  primary key (user_id, work_date, browser, os)
);

create table if not exists public.staff_monitoring_screenshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  storage_path text not null unique,
  captured_at timestamptz not null default now(),
  surface text not null check (surface in ('monitor', 'window', 'browser', 'unknown')),
  page text check (char_length(page) <= 200)
);
create index if not exists staff_monitoring_screenshots_user_idx on public.staff_monitoring_screenshots (user_id, captured_at desc);
create index if not exists staff_monitoring_screenshots_time_idx on public.staff_monitoring_screenshots (captured_at);

-- Which admin looked at which employee's monitoring data.
create table if not exists public.staff_monitoring_views (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid references public.profiles (id) on delete set null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('activity', 'screenshots')),
  work_date date not null,
  viewed_at timestamptz not null default now()
);
create index if not exists staff_monitoring_views_time_idx on public.staff_monitoring_views (viewed_at desc);

do $$
declare
  name text;
begin
  foreach name in array array[
    'staff_monitoring_settings', 'staff_monitoring_consents', 'staff_activity_minutes',
    'staff_monitoring_devices', 'staff_monitoring_screenshots', 'staff_monitoring_views'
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
end $$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('staff-monitoring-screenshots', 'staff-monitoring-screenshots', false, 2097152, array['image/jpeg']::text[])
on conflict (id) do update
set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists staff_monitoring_screenshots_closed on storage.objects;
create policy staff_monitoring_screenshots_closed on storage.objects
  as restrictive for all to anon, authenticated
  using (bucket_id <> 'staff-monitoring-screenshots')
  with check (bucket_id <> 'staff-monitoring-screenshots');

-- Server only: records this minute. An active tab wins over a background tab.
create or replace function public.staff_monitoring_heartbeat(
  person uuid, activity text, page_path text, sharing boolean,
  browser_name text, os_name text, kind text, screen text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  slot timestamptz := date_trunc('minute', now());
  today date := (now() at time zone 'Asia/Colombo')::date;
begin
  PERFORM public.require_valid_delegation_request();
  if not exists (
    select 1
    from public.staff_monitoring_settings s
    join public.staff_monitoring_consents c
      on c.user_id = person and c.agreement_version = s.agreement_version and c.withdrawn_at is null
    where s.id and s.enabled
  ) then
    raise exception 'Monitoring is not active for this employee.';
  end if;

  insert into public.staff_activity_minutes as m (user_id, minute, state, page, screen_sharing)
  values (person, slot, activity, page_path, coalesce(sharing, false))
  on conflict (user_id, minute) do update
  set state = case
        when (case excluded.state when 'active' then 3 when 'idle' then 2 else 1 end)
          >= (case m.state when 'active' then 3 when 'idle' then 2 else 1 end) then excluded.state
        else m.state end,
      page = case
        when (case excluded.state when 'active' then 3 when 'idle' then 2 else 1 end)
          >= (case m.state when 'active' then 3 when 'idle' then 2 else 1 end) then excluded.page
        else m.page end,
      screen_sharing = m.screen_sharing or excluded.screen_sharing;

  insert into public.staff_monitoring_devices as d (user_id, work_date, browser, os, device_type, screen_size)
  values (person, today, left(browser_name, 60), left(os_name, 40), kind, screen)
  on conflict (user_id, work_date, browser, os) do update
  set last_seen_at = now(), screen_size = coalesce(excluded.screen_size, d.screen_size), device_type = excluded.device_type;
end;
$$;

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
    select s.user_id, count(*) as total, max(s.captured_at) as last_at
    from public.staff_monitoring_screenshots s
    where s.captured_at >= starts and s.captured_at < ends
    group by s.user_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'userId', t.user_id,
    'active', t.active, 'idle', t.idle, 'away', t.away, 'sharing', t.sharing,
    'firstSeen', t.first_seen,
    'lastSeen', l.minute, 'state', l.state, 'page', l.page, 'screenSharing', l.screen_sharing,
    'screenshots', coalesce(s.total, 0), 'lastScreenshot', s.last_at
  )), '[]'::jsonb) into result
  from totals t
  join latest l on l.user_id = t.user_id
  left join shots s on s.user_id = t.user_id;
  return result;
end;
$$;

revoke all on function public.staff_monitoring_heartbeat(uuid, text, text, boolean, text, text, text, text) from public, anon, authenticated;
revoke all on function public.staff_monitoring_summary(date) from public, anon, authenticated;
grant execute on function public.staff_monitoring_heartbeat(uuid, text, text, boolean, text, text, text, text) to service_role;
grant execute on function public.staff_monitoring_summary(date) to service_role;

notify pgrst, 'reload schema';

commit;
