-- GG Connect: ring timeout, recording-based transcripts, meeting details and chat, per-person history.
-- Run after 20261228106000_gg_connect_stale_calls.sql.

begin;

-- 1) Ring timeout -----------------------------------------------------------

create or replace function public.chat_expire_ringing(target uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  call_row public.chat_calls%rowtype;
  caller_name text;
  notice_kind text;
  notice_title text;
  expired uuid[];
begin
  PERFORM public.require_valid_delegation_request();
  select * into call_row from public.chat_calls c where c.id = target for update;
  if call_row.id is null or call_row.status not in ('ringing', 'active') then
    return;
  end if;
  if call_row.created_at > now() - (case when call_row.kind = 'meeting' then interval '60 seconds' else interval '45 seconds' end) then
    return;
  end if;

  with gone as (
    update public.chat_call_participants p
    set state = 'missed', left_at = now()
    where p.call_id = target and p.state in ('ringing', 'invited')
    returning p.user_id
  )
  select coalesce(array_agg(user_id), '{}') into expired from gone;

  if call_row.status = 'ringing' then
    update public.chat_call_participants
    set state = 'left', left_at = now()
    where call_id = target and state = 'joined';
    update public.chat_calls set status = 'missed', ended_at = now() where id = target;
  end if;

  if cardinality(expired) > 0 then
    select coalesce(nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''), 'a colleague')
    into caller_name from public.profiles p where p.id = call_row.started_by;
    caller_name := coalesce((
      select nullif(trim(l.student_name), '')
      from public.chat_channels ch join public.leads l on l.id = ch.lead_id
      where ch.id = call_row.channel_id and ch.kind = 'student' and l.student_user_id = call_row.started_by
    ), caller_name);
    notice_kind := 'gg_connect_missed:' || call_row.channel_id::text;
    notice_title := left('Missed call from ' || coalesce(caller_name, 'a colleague'), 140);
    -- Written directly so the person who missed the call is told even when their own browser ran this.
    insert into public.notifications (user_id, created_by, notification_type, title, body)
    select p.id, call_row.started_by, notice_kind, notice_title,
      case
        when call_row.kind = 'video' then 'You missed a video call. Open GG Connect to call back.'
        when call_row.kind = 'meeting' then 'You missed a meeting invitation.'
        else 'You missed an audio call. Open GG Connect to call back.'
      end
    from public.profiles p
    where p.id = any(expired)
      and p.employment_status in ('active', 'on_leave')
      and (
        p.role in ('admin', 'hr_manager', 'staff')
        or (p.role = 'student' and exists (select 1 from public.leads l where l.student_user_id = p.id))
      )
      and not exists (
        select 1 from public.notifications n
        where n.user_id = p.id and n.notification_type = notice_kind and n.title = notice_title
          and n.read_at is null and n.created_at > now() - interval '2 minutes'
      );
  end if;
end;
$$;
revoke all on function public.chat_expire_ringing(uuid) from public, anon, authenticated;

create or replace function public.chat_call_heartbeat(target uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  call_row public.chat_calls%rowtype;
begin
  PERFORM public.require_valid_delegation_request();
  if not public.chat_in_call(target) then
    return;
  end if;
  perform public.chat_expire_ringing(target);
  select * into call_row from public.chat_calls c where c.id = target for update;
  if call_row.status not in ('ringing', 'active') then
    return;
  end if;
  update public.chat_call_participants
  set last_seen_at = now()
  where call_id = target and user_id = auth.uid() and state = 'joined';

  update public.chat_call_participants
  set state = 'left', left_at = coalesce(last_seen_at, joined_at, call_row.created_at)
  where call_id = target and state = 'joined'
    and coalesce(last_seen_at, joined_at, call_row.created_at) < now() - interval '150 seconds';

  if not exists (select 1 from public.chat_call_participants p where p.call_id = target and p.state = 'joined')
    or (
      call_row.kind <> 'meeting'
      and call_row.status = 'active'
      and (select count(*) from public.chat_call_participants p where p.call_id = target and p.state = 'joined') < 2
    )
  then
    update public.chat_call_participants
    set state = case when state = 'joined' then 'left' else 'missed' end, left_at = now()
    where call_id = target and state in ('invited', 'ringing', 'joined');
    update public.chat_calls
    set status = case when started_at is null then 'missed' else 'ended' end, ended_at = now()
    where id = target;
  end if;
end;
$$;

create or replace function public.chat_close_stale_calls()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  stale public.chat_calls%rowtype;
  cutoff timestamptz := now() - interval '150 seconds';
  joined_count integer;
  is_admin boolean;
begin
  PERFORM public.require_valid_delegation_request();
  if auth.uid() is null or not public.has_app_role(array['admin', 'hr_manager', 'staff', 'student']) then
    return;
  end if;
  is_admin := public.has_app_role(array['admin']);
  for stale in
    select c.*
    from public.chat_calls c
    where c.status in ('ringing', 'active')
      and (is_admin or public.chat_can_read(c.channel_id))
    for update of c skip locked
  loop
    perform public.chat_expire_ringing(stale.id);
    select * into stale from public.chat_calls c where c.id = stale.id;
    if stale.status not in ('ringing', 'active') then
      continue;
    end if;

    update public.chat_call_participants p
    set state = 'left', left_at = coalesce(p.last_seen_at, p.joined_at, stale.created_at)
    where p.call_id = stale.id
      and p.state = 'joined'
      and coalesce(p.last_seen_at, p.joined_at, stale.created_at) < cutoff;

    select count(*) into joined_count
    from public.chat_call_participants p
    where p.call_id = stale.id and p.state = 'joined';

    if joined_count = 0
      or (stale.kind <> 'meeting' and stale.status = 'active' and joined_count < 2)
    then
      update public.chat_call_participants
      set state = case when state = 'joined' then 'left' else 'missed' end,
          left_at = coalesce(last_seen_at, joined_at, stale.created_at)
      where call_id = stale.id and state in ('invited', 'ringing', 'joined');
      update public.chat_calls
      set status = case when started_at is null then 'missed' else 'ended' end,
          ended_at = greatest(
            coalesce(started_at, created_at),
            coalesce((select max(p.left_at) from public.chat_call_participants p where p.call_id = stale.id), now())
          )
      where id = stale.id;
    end if;
  end loop;
end;
$$;

-- 2) Transcripts generated from the saved recording --------------------------

alter table public.chat_call_recordings
  add column if not exists speakers jsonb not null default '[]'::jsonb,
  add column if not exists transcribed_at timestamptz,
  add column if not exists transcribe_claimed_at timestamptz,
  add column if not exists transcribe_claimed_by uuid references public.profiles (id) on delete set null;

alter table public.chat_call_transcripts
  add column if not exists recording_id uuid references public.chat_call_recordings (id) on delete set null;

create index if not exists chat_call_recordings_pending_idx
  on public.chat_call_recordings (created_at) where transcribed_at is null;

-- Calls that already have a live transcript keep it.
update public.chat_call_recordings r
set transcribed_at = now()
where r.transcribed_at is null
  and exists (select 1 from public.chat_call_transcripts t where t.call_id = r.call_id and t.recording_id is null);

create or replace function public.chat_set_recording_speakers(recording uuid, timeline jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  owner_call uuid;
  clean jsonb;
begin
  PERFORM public.require_valid_delegation_request();
  select r.call_id into owner_call from public.chat_call_recordings r
  where r.id = recording and r.recorded_by = auth.uid();
  if owner_call is null or not public.chat_can_add_call_record(owner_call) then
    raise exception 'You cannot update this recording.';
  end if;
  if jsonb_typeof(timeline) <> 'array' or jsonb_array_length(timeline) > 400 then
    raise exception 'Speaker timeline is not valid.';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('at', (item->>'at')::integer, 'speaker', item->>'speaker')), '[]'::jsonb)
  into clean
  from jsonb_array_elements(timeline) item
  where (item->>'at') ~ '^[0-9]{1,7}$'
    and exists (
      select 1 from public.chat_call_participants p
      where p.call_id = owner_call and p.user_id::text = item->>'speaker'
    );
  update public.chat_call_recordings set speakers = clean where id = recording;
end;
$$;

create or replace function public.chat_claim_transcription(target uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  job public.chat_call_recordings%rowtype;
begin
  PERFORM public.require_valid_delegation_request();
  if not public.has_app_role(array['admin', 'hr_manager', 'staff', 'student']) then
    return null;
  end if;
  select r.* into job
  from public.chat_call_recordings r
  join public.chat_calls c on c.id = r.call_id
  where r.transcribed_at is null
    and (r.transcribe_claimed_at is null or r.transcribe_claimed_at < now() - interval '5 minutes')
    and (target is null or r.call_id = target)
    and (target is not null or c.status not in ('ringing', 'active'))
    and public.chat_can_view_call_record(r.call_id)
  order by r.call_id, r.started_at
  limit 1
  for update of r skip locked;
  if job.id is null then
    return null;
  end if;
  update public.chat_call_recordings
  set transcribe_claimed_at = now(), transcribe_claimed_by = auth.uid()
  where id = job.id;
  return jsonb_build_object(
    'id', job.id, 'callId', job.call_id, 'path', job.storage_path,
    'mime', job.mime_type, 'durationMs', job.duration_ms, 'speakers', job.speakers
  );
end;
$$;

create or replace function public.chat_save_transcription(recording uuid, lines jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  job public.chat_call_recordings%rowtype;
  line jsonb;
  body_text text;
  speaker uuid;
  offset_ms integer;
begin
  PERFORM public.require_valid_delegation_request();
  select * into job from public.chat_call_recordings r where r.id = recording for update;
  if job.id is null or not public.chat_can_view_call_record(job.call_id) then
    raise exception 'You cannot update this transcript.';
  end if;
  if job.transcribed_at is not null or job.transcribe_claimed_by is distinct from auth.uid() then
    return;
  end if;
  if jsonb_typeof(lines) <> 'array' or jsonb_array_length(lines) > 100 then
    raise exception 'Transcript is not valid.';
  end if;
  for line in select * from jsonb_array_elements(lines) loop
    body_text := left(trim(coalesce(line->>'body', '')), 2000);
    continue when body_text = '';
    offset_ms := case when (line->>'at') ~ '^[0-9]{1,7}$' then least((line->>'at')::integer, job.duration_ms) else 0 end;
    select p.user_id into speaker from public.chat_call_participants p
    where p.call_id = job.call_id and p.user_id::text = line->>'speaker' and p.joined_at is not null;
    insert into public.chat_call_transcripts (call_id, speaker_id, body, spoken_at, recording_id)
    values (job.call_id, speaker, body_text, job.started_at + make_interval(secs => offset_ms / 1000.0), job.id);
  end loop;
  update public.chat_call_recordings
  set transcribed_at = now(), transcribe_claimed_at = null, transcribe_claimed_by = null
  where id = job.id;
end;
$$;

create or replace function public.chat_release_transcription(recording uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  PERFORM public.require_valid_delegation_request();
  update public.chat_call_recordings
  set transcribe_claimed_at = null, transcribe_claimed_by = null
  where id = recording and transcribe_claimed_by = auth.uid() and transcribed_at is null;
end;
$$;

create or replace function public.chat_admin_reset_transcript(target uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  PERFORM public.require_valid_delegation_request();
  if not public.has_app_role(array['admin']) then
    raise exception 'Only an admin can edit call records.';
  end if;
  delete from public.chat_call_transcripts where call_id = target;
  update public.chat_call_recordings
  set transcribed_at = null, transcribe_claimed_at = null, transcribe_claimed_by = null
  where call_id = target;
end;
$$;

create or replace function public.chat_call_record(target uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  PERFORM public.require_valid_delegation_request();
  if not public.chat_can_view_call_record(target) then
    raise exception 'You cannot open this call record.';
  end if;
  return (
    select jsonb_build_object(
      'title', c.record_title,
      'notes', c.record_notes,
      'updatedAt', c.record_updated_at,
      'pendingTranscripts', (select count(*) from public.chat_call_recordings r where r.call_id = c.id and r.transcribed_at is null),
      'recordings', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', r.id, 'path', r.storage_path, 'mime', r.mime_type,
          'startedAt', r.started_at, 'durationMs', r.duration_ms
        ) order by r.started_at, r.id)
        from public.chat_call_recordings r where r.call_id = c.id
      ), '[]'::jsonb),
      'transcript', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', t.id, 'speakerId', public.chat_visible_sender(t.speaker_id),
          'body', t.body, 'spokenAt', t.spoken_at, 'editedAt', t.edited_at
        ) order by t.spoken_at, t.id)
        from public.chat_call_transcripts t where t.call_id = c.id
      ), '[]'::jsonb)
    )
    from public.chat_calls c where c.id = target
  );
end;
$$;

-- 3) Meeting details and meeting chat ----------------------------------------

alter table public.chat_calls
  add column if not exists meeting_title text,
  add column if not exists meeting_agenda text;

create table if not exists public.chat_meeting_events (
  id uuid primary key default gen_random_uuid(),
  call_id uuid not null references public.chat_calls (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  kind text not null check (kind in (
    'created', 'invited', 'joined', 'declined', 'missed', 'left', 'ended',
    'muted', 'unmuted', 'camera_on', 'camera_off', 'screen_on', 'screen_off', 'reconnected'
  )),
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists chat_meeting_events_call_idx on public.chat_meeting_events (call_id, created_at);

create table if not exists public.chat_meeting_messages (
  id uuid primary key default gen_random_uuid(),
  call_id uuid not null references public.chat_calls (id) on delete cascade,
  sender_id uuid references public.profiles (id) on delete set null,
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index if not exists chat_meeting_messages_call_idx on public.chat_meeting_messages (call_id, created_at);

create or replace function public.chat_can_use_meeting(target uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.delegation_request_is_valid()
    and exists (select 1 from public.chat_calls c where c.id = target and c.kind = 'meeting')
    and public.chat_can_view_call_record(target);
$$;
revoke all on function public.chat_can_use_meeting(uuid) from public, anon;
grant execute on function public.chat_can_use_meeting(uuid) to authenticated;

alter table public.chat_meeting_events enable row level security;
alter table public.chat_meeting_messages enable row level security;
revoke all on public.chat_meeting_events, public.chat_meeting_messages from public, anon, authenticated;
grant select on public.chat_meeting_events, public.chat_meeting_messages to authenticated;
grant all on public.chat_meeting_events, public.chat_meeting_messages to service_role;

drop policy if exists chat_meeting_events_select on public.chat_meeting_events;
create policy chat_meeting_events_select on public.chat_meeting_events
  for select to authenticated using (public.has_app_role(array['admin']));
drop policy if exists chat_meeting_messages_select on public.chat_meeting_messages;
create policy chat_meeting_messages_select on public.chat_meeting_messages
  for select to authenticated using (public.chat_can_use_meeting(call_id));

drop policy if exists delegation_active_session_guard on public.chat_meeting_events;
create policy delegation_active_session_guard on public.chat_meeting_events
  as restrictive for all to authenticated
  using ((select public.delegation_request_is_valid()))
  with check ((select public.delegation_request_is_valid()));
drop policy if exists delegation_active_session_guard on public.chat_meeting_messages;
create policy delegation_active_session_guard on public.chat_meeting_messages
  as restrictive for all to authenticated
  using ((select public.delegation_request_is_valid()))
  with check ((select public.delegation_request_is_valid()));

create or replace function public.chat_log_meeting_call()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.kind <> 'meeting' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    insert into public.chat_meeting_events (call_id, actor_id, kind) values (new.id, new.started_by, 'created');
  elsif old.status in ('ringing', 'active') and new.status not in ('ringing', 'active') then
    insert into public.chat_meeting_events (call_id, actor_id, kind)
    values (new.id, case when new.status = 'ended' and exists (
      select 1 from public.chat_call_participants p where p.call_id = new.id and p.user_id = auth.uid()
    ) then auth.uid() end, 'ended');
  end if;
  return new;
end;
$$;
revoke all on function public.chat_log_meeting_call() from public, anon, authenticated;
drop trigger if exists chat_log_meeting_call on public.chat_calls;
create trigger chat_log_meeting_call after insert or update of status on public.chat_calls
  for each row execute function public.chat_log_meeting_call();

create or replace function public.chat_log_meeting_participant()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.chat_calls c where c.id = new.call_id and c.kind = 'meeting') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    insert into public.chat_meeting_events (call_id, actor_id, kind)
    values (new.call_id, new.user_id, case when new.state = 'joined' then 'joined' else 'invited' end);
  elsif new.state is distinct from old.state and new.state in ('joined', 'declined', 'missed', 'left') then
    insert into public.chat_meeting_events (call_id, actor_id, kind) values (new.call_id, new.user_id, new.state);
  end if;
  return new;
end;
$$;
revoke all on function public.chat_log_meeting_participant() from public, anon, authenticated;
drop trigger if exists chat_log_meeting_participant on public.chat_call_participants;
create trigger chat_log_meeting_participant after insert or update of state on public.chat_call_participants
  for each row execute function public.chat_log_meeting_participant();

create or replace function public.chat_set_meeting_details(target uuid, title text, agenda text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  PERFORM public.require_valid_delegation_request();
  update public.chat_calls c
  set meeting_title = nullif(left(trim(coalesce(title, '')), 140), ''),
      meeting_agenda = nullif(left(trim(coalesce(agenda, '')), 2000), '')
  where c.id = target and c.kind = 'meeting' and c.started_by = auth.uid()
    and c.status in ('ringing', 'active') and public.chat_in_call(c.id);
  if not found then
    raise exception 'Only the organiser can set meeting details.';
  end if;
end;
$$;

create or replace function public.chat_add_meeting_event(target uuid, event_kind text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  PERFORM public.require_valid_delegation_request();
  if event_kind is null or event_kind not in ('muted', 'unmuted', 'camera_on', 'camera_off', 'screen_on', 'screen_off', 'reconnected') then
    raise exception 'Unknown meeting event.';
  end if;
  if not public.chat_in_call(target) or not exists (
    select 1 from public.chat_calls c
    join public.chat_call_participants p on p.call_id = c.id and p.user_id = auth.uid()
    where c.id = target and c.kind = 'meeting' and c.status in ('ringing', 'active') and p.state = 'joined'
  ) then
    return;
  end if;
  if (select count(*) from public.chat_meeting_events e where e.call_id = target and e.actor_id = auth.uid()) > 1000 then
    return;
  end if;
  insert into public.chat_meeting_events (call_id, actor_id, kind) values (target, auth.uid(), event_kind);
end;
$$;

create or replace function public.chat_meeting_chat(target uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  PERFORM public.require_valid_delegation_request();
  if not public.chat_can_use_meeting(target) then
    raise exception 'You cannot open this meeting chat.';
  end if;
  return (
    select jsonb_build_object(
      'id', c.id,
      'title', coalesce(c.record_title, c.meeting_title, ch.name, 'Meeting'),
      'agenda', c.meeting_agenda,
      'status', c.status,
      'organiserId', c.started_by,
      'createdAt', c.created_at,
      'canPost', exists (
        select 1 from public.chat_call_participants p
        where p.call_id = c.id and p.user_id = auth.uid() and p.joined_at is not null
      ) and public.chat_in_call(c.id),
      'messages', coalesce((
        select jsonb_agg(jsonb_build_object('id', m.id, 'senderId', m.sender_id, 'body', m.body, 'createdAt', m.created_at) order by m.created_at, m.id)
        from public.chat_meeting_messages m where m.call_id = c.id
      ), '[]'::jsonb)
    )
    from public.chat_calls c join public.chat_channels ch on ch.id = c.channel_id
    where c.id = target
  );
end;
$$;

create or replace function public.chat_send_meeting_message(target uuid, content text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  created uuid;
  clean text := trim(coalesce(content, ''));
begin
  PERFORM public.require_valid_delegation_request();
  if not public.chat_can_use_meeting(target) or not public.chat_in_call(target) or not exists (
    select 1 from public.chat_call_participants p
    where p.call_id = target and p.user_id = auth.uid() and p.joined_at is not null
  ) then
    raise exception 'Only meeting participants can send messages here.';
  end if;
  if char_length(clean) < 1 or char_length(clean) > 4000 then
    raise exception 'Write a message of up to 4000 characters.';
  end if;
  insert into public.chat_meeting_messages (call_id, sender_id, body)
  values (target, auth.uid(), clean) returning id into created;
  return created;
end;
$$;

create or replace function public.chat_meeting_chats()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  PERFORM public.require_valid_delegation_request();
  if not public.has_app_role(array['admin', 'hr_manager', 'staff']) then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select jsonb_agg(item order by last_at desc)
    from (
      select coalesce(last_msg.created_at, c.created_at) as last_at, jsonb_build_object(
        'id', c.id,
        'channelId', c.channel_id,
        'title', coalesce(c.record_title, c.meeting_title, ch.name, 'Meeting'),
        'status', c.status,
        'createdAt', c.created_at,
        'messages', (select count(*) from public.chat_meeting_messages m where m.call_id = c.id)
      ) as item
      from public.chat_calls c
      join public.chat_channels ch on ch.id = c.channel_id
      left join lateral (
        select m.created_at from public.chat_meeting_messages m where m.call_id = c.id order by m.created_at desc limit 1
      ) last_msg on true
      where c.kind = 'meeting' and public.chat_can_use_meeting(c.id)
        and (c.started_at is not null or c.status in ('ringing', 'active') or last_msg.created_at is not null)
      order by last_at desc
      limit 50
    ) recent
  ), '[]'::jsonb);
end;
$$;

create or replace function public.chat_admin_meeting_detail(target uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  PERFORM public.require_valid_delegation_request();
  if not public.has_app_role(array['admin']) then
    raise exception 'Only an admin can view meeting details.';
  end if;
  return (
    select jsonb_build_object(
      'id', c.id,
      'title', coalesce(c.record_title, c.meeting_title, ch.name, 'Meeting'),
      'agenda', c.meeting_agenda,
      'groupName', ch.name,
      'channelId', c.channel_id,
      'status', c.status,
      'organiserId', c.started_by,
      'createdAt', c.created_at,
      'startedAt', c.started_at,
      'endedAt', c.ended_at,
      'events', coalesce((
        select jsonb_agg(jsonb_build_object('id', e.id, 'actorId', e.actor_id, 'kind', e.kind, 'createdAt', e.created_at) order by e.created_at, e.id)
        from public.chat_meeting_events e where e.call_id = c.id
      ), '[]'::jsonb),
      'messages', coalesce((
        select jsonb_agg(jsonb_build_object('id', m.id, 'senderId', m.sender_id, 'body', m.body, 'createdAt', m.created_at) order by m.created_at, m.id)
        from public.chat_meeting_messages m where m.call_id = c.id
      ), '[]'::jsonb),
      'speaking', coalesce((
        select jsonb_agg(jsonb_build_object('userId', s.speaker_id, 'lines', s.lines, 'words', s.words) order by s.words desc)
        from (
          select t.speaker_id, count(*) as lines,
            sum(coalesce(array_length(regexp_split_to_array(trim(t.body), '\s+'), 1), 0)) as words
          from public.chat_call_transcripts t where t.call_id = c.id and t.speaker_id is not null
          group by t.speaker_id
        ) s
      ), '[]'::jsonb)
    )
    from public.chat_calls c join public.chat_channels ch on ch.id = c.channel_id
    where c.id = target and c.kind = 'meeting'
  );
end;
$$;

-- 4) History grouped by person -----------------------------------------------

create or replace function public.chat_call_people_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  is_admin boolean;
begin
  PERFORM public.require_valid_delegation_request();
  if not public.has_app_role(array['admin', 'hr_manager', 'staff', 'student']) then
    raise exception 'You cannot use GG Connect.';
  end if;
  is_admin := public.has_app_role(array['admin']);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'userId', s.user_id,
      'name', case when public.chat_visible_sender(pr.id) is not null
        then coalesce(nullif(trim(concat_ws(' ', pr.first_name, pr.last_name)), ''), 'Team member') end,
      'role', case when is_admin then pr.role end,
      'total', s.total,
      'outgoing', s.outgoing,
      'incoming', s.total - s.outgoing,
      'missed', s.missed,
      'recorded', s.recorded,
      'meetings', s.meetings,
      'talkMs', s.talk_ms,
      'lastAt', s.last_at
    ) order by s.last_at desc)
    from (
      select p.user_id,
        count(*) as total,
        count(*) filter (where c.started_by = p.user_id) as outgoing,
        count(*) filter (where c.status = 'missed' or p.state in ('missed', 'declined')) as missed,
        count(*) filter (where exists (select 1 from public.chat_call_recordings r where r.call_id = c.id)
          and public.chat_can_view_call_record(c.id)) as recorded,
        count(*) filter (where c.kind = 'meeting') as meetings,
        coalesce(sum(extract(epoch from (c.ended_at - c.started_at)) * 1000) filter (where c.started_at is not null and c.ended_at is not null and p.joined_at is not null), 0)::bigint as talk_ms,
        max(c.created_at) as last_at
      from public.chat_call_participants p
      join public.chat_calls c on c.id = p.call_id
      where (is_admin or (p.user_id <> auth.uid() and public.chat_in_call(c.id)))
        -- Skip desk contacts who were rung but never took part.
        and not (p.state = 'left' and p.joined_at is null)
      group by p.user_id
    ) s
    join public.profiles pr on pr.id = s.user_id
  ), '[]'::jsonb);
end;
$$;

create or replace function public.chat_call_history_for(
  person uuid default null,
  call_kind text default null,
  before timestamptz default null,
  page_size integer default 50
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  is_admin boolean;
begin
  PERFORM public.require_valid_delegation_request();
  if not public.has_app_role(array['admin', 'hr_manager', 'staff', 'student']) then
    raise exception 'You cannot use GG Connect.';
  end if;
  is_admin := public.has_app_role(array['admin']);
  return coalesce((
    select jsonb_agg(item order by created_at desc)
    from (
      select c.created_at, jsonb_build_object(
        'id', c.id,
        'channelId', c.channel_id,
        'kind', c.kind,
        'status', c.status,
        'startedBy', c.started_by,
        'startedAt', c.started_at,
        'endedAt', c.ended_at,
        'createdAt', c.created_at,
        'title', coalesce(c.record_title, c.meeting_title),
        'notes', case when public.chat_can_view_call_record(c.id) then c.record_notes end,
        'recordingMs', case when public.chat_can_view_call_record(c.id) then coalesce((
          select sum(r.duration_ms) from public.chat_call_recordings r where r.call_id = c.id
        ), 0) else 0 end,
        'transcriptLines', case when public.chat_can_view_call_record(c.id) then (
          select count(*) from public.chat_call_transcripts t where t.call_id = c.id
        ) else 0 end,
        'participants', coalesce((
          select jsonb_agg(jsonb_build_object(
            'userId', p.user_id, 'state', p.state, 'joinedAt', p.joined_at, 'leftAt', p.left_at
          ))
          from public.chat_call_participants p where p.call_id = c.id
        ), '[]'::jsonb)
      ) as item
      from public.chat_calls c
      where (is_admin or public.chat_in_call(c.id))
        and (call_kind is null or c.kind = call_kind)
        and (before is null or c.created_at < before)
        and (person is null or exists (
          select 1 from public.chat_call_participants p
          where p.call_id = c.id and p.user_id = person and not (p.state = 'left' and p.joined_at is null)
        ))
      order by c.created_at desc
      limit greatest(1, least(coalesce(page_size, 50), 100))
    ) recent
  ), '[]'::jsonb);
end;
$$;

create or replace function public.chat_call_history_page(before timestamptz default null, page_size integer default 50)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  PERFORM public.require_valid_delegation_request();
  return jsonb_build_object(
    'everyone', public.has_app_role(array['admin']),
    'calls', public.chat_call_history_for(null, null, before, page_size)
  );
end;
$$;

revoke all on function public.chat_set_recording_speakers(uuid, jsonb) from public, anon;
revoke all on function public.chat_claim_transcription(uuid) from public, anon;
revoke all on function public.chat_save_transcription(uuid, jsonb) from public, anon;
revoke all on function public.chat_release_transcription(uuid) from public, anon;
revoke all on function public.chat_admin_reset_transcript(uuid) from public, anon;
revoke all on function public.chat_set_meeting_details(uuid, text, text) from public, anon;
revoke all on function public.chat_add_meeting_event(uuid, text) from public, anon;
revoke all on function public.chat_meeting_chat(uuid) from public, anon;
revoke all on function public.chat_send_meeting_message(uuid, text) from public, anon;
revoke all on function public.chat_meeting_chats() from public, anon;
revoke all on function public.chat_admin_meeting_detail(uuid) from public, anon;
revoke all on function public.chat_call_people_summary() from public, anon;
revoke all on function public.chat_call_history_for(uuid, text, timestamptz, integer) from public, anon;

grant execute on function public.chat_set_recording_speakers(uuid, jsonb) to authenticated;
grant execute on function public.chat_claim_transcription(uuid) to authenticated;
grant execute on function public.chat_save_transcription(uuid, jsonb) to authenticated;
grant execute on function public.chat_release_transcription(uuid) to authenticated;
grant execute on function public.chat_admin_reset_transcript(uuid) to authenticated;
grant execute on function public.chat_set_meeting_details(uuid, text, text) to authenticated;
grant execute on function public.chat_add_meeting_event(uuid, text) to authenticated;
grant execute on function public.chat_meeting_chat(uuid) to authenticated;
grant execute on function public.chat_send_meeting_message(uuid, text) to authenticated;
grant execute on function public.chat_meeting_chats() to authenticated;
grant execute on function public.chat_admin_meeting_detail(uuid) to authenticated;
grant execute on function public.chat_call_people_summary() to authenticated;
grant execute on function public.chat_call_history_for(uuid, text, timestamptz, integer) to authenticated;

notify pgrst, 'reload schema';

commit;
