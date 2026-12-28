-- GG Connect: push notifications for incoming and missed calls.
-- Run after 20261228107000_gg_connect_meetings_transcripts.sql.

begin;

-- One row per browser that agreed to receive call alerts.
-- The row only works while the sign-in session that saved it is still active.
create table if not exists public.chat_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  session_id uuid not null,
  endpoint text not null unique check (char_length(endpoint) between 20 and 2048),
  p256dh text not null check (char_length(p256dh) between 80 and 100),
  auth_key text not null check (char_length(auth_key) between 16 and 32),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists chat_push_subscriptions_user_idx on public.chat_push_subscriptions (user_id, updated_at desc);

-- Remembers which alerts were already sent so each one goes out once.
create table if not exists public.chat_call_pushes (
  call_id uuid not null references public.chat_calls (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('incoming', 'missed')),
  created_at timestamptz not null default now(),
  primary key (call_id, user_id, kind)
);

alter table public.chat_push_subscriptions enable row level security;
alter table public.chat_call_pushes enable row level security;
revoke all on public.chat_push_subscriptions, public.chat_call_pushes from public, anon, authenticated;
grant all on public.chat_push_subscriptions, public.chat_call_pushes to service_role;

drop policy if exists delegation_active_session_guard on public.chat_push_subscriptions;
create policy delegation_active_session_guard on public.chat_push_subscriptions
  as restrictive for all to authenticated
  using ((select public.delegation_request_is_valid()))
  with check ((select public.delegation_request_is_valid()));
drop policy if exists delegation_active_session_guard on public.chat_call_pushes;
create policy delegation_active_session_guard on public.chat_call_pushes
  as restrictive for all to authenticated
  using ((select public.delegation_request_is_valid()))
  with check ((select public.delegation_request_is_valid()));

-- Only the browsers' own push services are accepted, so the server never calls an arbitrary address.
create or replace function public.chat_push_endpoint_ok(address text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    char_length(address) between 20 and 2048
    and address ~ '^https://(fcm\.googleapis\.com|android\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)+notify\.windows\.com|([a-z0-9-]+\.)+push\.apple\.com)/[^[:space:]]+$',
    false
  );
$$;
revoke all on function public.chat_push_endpoint_ok(text) from public, anon, authenticated;

create or replace function public.chat_push_user_ok(person uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = person
      and p.employment_status in ('active', 'on_leave')
      and (
        p.role in ('admin', 'hr_manager', 'staff')
        or (p.role = 'student' and exists (select 1 from public.leads l where l.student_user_id = p.id))
      )
  );
$$;
revoke all on function public.chat_push_user_ok(uuid) from public, anon, authenticated;

create or replace function public.chat_save_push_subscription(address text, client_key text, secret text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  claims jsonb := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb);
  me uuid := auth.uid();
  session uuid;
begin
  PERFORM public.require_valid_delegation_request();
  if claims ? 'delegation_id' or claims ? 'actor_id' then
    raise exception 'Call alerts cannot be set up during impersonation.';
  end if;
  if me is null or not public.chat_push_user_ok(me) then
    raise exception 'You cannot use GG Connect.';
  end if;
  if coalesce(claims ->> 'session_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'Sign in again to turn on call alerts.';
  end if;
  session := (claims ->> 'session_id')::uuid;
  if not exists (
    select 1 from auth.sessions s
    where s.id = session and s.user_id = me and (s.not_after is null or s.not_after > now())
  ) then
    raise exception 'Sign in again to turn on call alerts.';
  end if;
  if not public.chat_push_endpoint_ok(address)
    or coalesce(client_key, '') !~ '^[A-Za-z0-9_-]{80,100}={0,2}$'
    or coalesce(secret, '') !~ '^[A-Za-z0-9_-]{16,30}={0,2}$' then
    raise exception 'This browser could not be registered for call alerts.';
  end if;

  -- A shared browser belongs to whoever signed in on it last.
  insert into public.chat_push_subscriptions as s (user_id, session_id, endpoint, p256dh, auth_key)
  values (me, session, address, client_key, secret)
  on conflict (endpoint) do update
  set user_id = excluded.user_id,
      session_id = excluded.session_id,
      p256dh = excluded.p256dh,
      auth_key = excluded.auth_key,
      updated_at = now();

  delete from public.chat_push_subscriptions s
  where s.user_id = me and (
    not exists (select 1 from auth.sessions a where a.id = s.session_id and a.user_id = me)
    or s.id in (
      select o.id from public.chat_push_subscriptions o
      where o.user_id = me order by o.updated_at desc, o.id offset 10
    )
  );
end;
$$;

-- Removes one browser, or every browser tied to this sign-in when no address is given.
create or replace function public.chat_remove_push_subscription(address text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  claims jsonb := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb);
begin
  PERFORM public.require_valid_delegation_request();
  if claims ? 'delegation_id' or claims ? 'actor_id' then
    return;
  end if;
  delete from public.chat_push_subscriptions s
  where s.user_id = auth.uid()
    and case
      when address is null then s.session_id::text = claims ->> 'session_id'
      else s.endpoint = address
    end;
end;
$$;

-- Server only: claims the alerts that are due for this call.
create or replace function public.chat_claim_call_pushes(target uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  call_row public.chat_calls%rowtype;
  caller_name text;
  ring_until timestamptz;
  due jsonb;
begin
  PERFORM public.require_valid_delegation_request();
  perform public.chat_expire_ringing(target);
  select * into call_row from public.chat_calls c where c.id = target for update;
  if call_row.id is null or call_row.created_at < now() - interval '10 minutes' then
    return null;
  end if;
  ring_until := call_row.created_at + case when call_row.kind = 'meeting' then interval '60 seconds' else interval '45 seconds' end;

  select coalesce(nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''), 'A colleague')
  into caller_name from public.profiles p where p.id = call_row.started_by;
  caller_name := coalesce((
    select nullif(trim(l.student_name), '')
    from public.chat_channels ch join public.leads l on l.id = ch.lead_id
    where ch.id = call_row.channel_id and ch.kind = 'student' and l.student_user_id = call_row.started_by
  ), caller_name, 'A colleague');

  with candidates as (
    select p.user_id, 'incoming'::text as kind
    from public.chat_call_participants p
    where p.call_id = target and p.user_id <> call_row.started_by and p.state = 'ringing'
      and call_row.status in ('ringing', 'active') and ring_until > now()
      and public.chat_push_user_ok(p.user_id)
      and exists (
        select 1 from public.chat_push_subscriptions s
        join auth.sessions a on a.id = s.session_id and a.user_id = s.user_id
        where s.user_id = p.user_id and (a.not_after is null or a.not_after > now())
      )
    union all
    select p.user_id, 'missed'::text
    from public.chat_call_participants p
    where p.call_id = target and p.state = 'missed'
      and exists (select 1 from public.chat_call_pushes sent where sent.call_id = target and sent.user_id = p.user_id and sent.kind = 'incoming')
      and public.chat_push_user_ok(p.user_id)
  ),
  claimed as (
    insert into public.chat_call_pushes (call_id, user_id, kind)
    select target, c.user_id, c.kind from candidates c
    on conflict do nothing
    returning user_id, kind
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'userId', cl.user_id,
    'kind', cl.kind,
    'from', case
      when pr.role = 'student' and not exists (
        select 1 from public.leads l
        cross join unnest(array['counsellor', 'hr', 'admin']) d(desk)
        cross join lateral public.chat_desk_contacts(l.id, d.desk) contact(id)
        where l.student_user_id = cl.user_id and contact.id = call_row.started_by
      ) then 'Global Guidance team'
      else caller_name
    end,
    'devices', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth_key))
      from public.chat_push_subscriptions s
      join auth.sessions a on a.id = s.session_id and a.user_id = s.user_id
      where s.user_id = cl.user_id and (a.not_after is null or a.not_after > now())
    ), '[]'::jsonb)
  )), '[]'::jsonb) into due
  from claimed cl join public.profiles pr on pr.id = cl.user_id;

  return jsonb_build_object(
    'callId', call_row.id,
    'channelId', call_row.channel_id,
    'kind', call_row.kind,
    'meetingTitle', call_row.meeting_title,
    'secondsLeft', greatest(0, ceil(extract(epoch from (ring_until - now()))))::integer,
    'pushes', due
  );
end;
$$;

-- Server only: tells a background alert whether its call is still ringing, and can decline it.
create or replace function public.chat_push_call_state(target uuid, person uuid, decline boolean default false)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  call_row public.chat_calls%rowtype;
  mine text;
begin
  PERFORM public.require_valid_delegation_request();
  if not public.chat_push_user_ok(person) then
    return 'done';
  end if;
  perform public.chat_expire_ringing(target);
  select * into call_row from public.chat_calls c where c.id = target for update;
  select p.state into mine from public.chat_call_participants p where p.call_id = target and p.user_id = person;
  if call_row.id is null or mine is null then
    return 'done';
  end if;
  if mine = 'missed' then
    return 'missed';
  end if;
  if mine <> 'ringing' or call_row.status not in ('ringing', 'active') then
    return 'done';
  end if;
  if decline then
    update public.chat_call_participants
    set state = 'declined', left_at = now()
    where call_id = target and user_id = person;
    if not exists (
      select 1 from public.chat_call_participants p
      where p.call_id = target and p.state in ('ringing', 'joined') and p.user_id <> call_row.started_by
    ) then
      update public.chat_calls set status = 'declined', ended_at = now() where id = target and status = 'ringing';
    end if;
    return 'done';
  end if;
  return 'ringing';
end;
$$;

revoke all on function public.chat_save_push_subscription(text, text, text) from public, anon;
revoke all on function public.chat_remove_push_subscription(text) from public, anon;
grant execute on function public.chat_save_push_subscription(text, text, text) to authenticated;
grant execute on function public.chat_remove_push_subscription(text) to authenticated;

revoke all on function public.chat_claim_call_pushes(uuid) from public, anon, authenticated;
revoke all on function public.chat_push_call_state(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.chat_claim_call_pushes(uuid) to service_role;
grant execute on function public.chat_push_call_state(uuid, uuid, boolean) to service_role;

notify pgrst, 'reload schema';

commit;
