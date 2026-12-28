-- GG Connect call recordings, transcripts and admin-only call record edits.

begin;

alter table public.chat_calls
  add column if not exists record_title text,
  add column if not exists record_notes text,
  add column if not exists record_updated_at timestamptz,
  add column if not exists record_updated_by uuid references public.profiles (id) on delete set null;

alter table public.chat_call_participants
  add column if not exists last_seen_at timestamptz;

create table if not exists public.chat_call_recordings (
  id uuid primary key default gen_random_uuid(),
  call_id uuid not null references public.chat_calls (id) on delete cascade,
  recorded_by uuid references public.profiles (id) on delete set null,
  storage_path text not null unique,
  mime_type text not null,
  started_at timestamptz not null,
  duration_ms integer not null check (duration_ms >= 0 and duration_ms <= 3600000),
  created_at timestamptz not null default now()
);
create index if not exists chat_call_recordings_call_idx on public.chat_call_recordings (call_id, started_at);

create table if not exists public.chat_call_transcripts (
  id uuid primary key default gen_random_uuid(),
  call_id uuid not null references public.chat_calls (id) on delete cascade,
  speaker_id uuid references public.profiles (id) on delete set null,
  body text not null check (char_length(body) between 1 and 2000),
  spoken_at timestamptz not null default now(),
  edited_at timestamptz
);
create index if not exists chat_call_transcripts_call_idx on public.chat_call_transcripts (call_id, spoken_at);

-- Admin, or someone who actually joined the call and can still open the conversation.
create or replace function public.chat_can_view_call_record(target uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.delegation_request_is_valid()
    and (
      public.has_app_role(array['admin'])
      or (
        public.chat_in_call(target)
        and exists (
          select 1 from public.chat_call_participants p
          where p.call_id = target and p.user_id = auth.uid() and p.joined_at is not null
        )
      )
    );
$$;

-- Participants may add to a record during the call and briefly after it ends.
create or replace function public.chat_can_add_call_record(target uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.delegation_request_is_valid()
    and public.chat_in_call(target)
    and exists (
      select 1
      from public.chat_call_participants p
      join public.chat_calls c on c.id = p.call_id
      where p.call_id = target
        and p.user_id = auth.uid()
        and p.joined_at is not null
        and c.started_at is not null
        and (c.ended_at is null or c.ended_at > now() - interval '10 minutes')
        and (p.left_at is null or p.left_at > now() - interval '10 minutes')
    );
$$;

revoke all on function public.chat_can_view_call_record(uuid) from public, anon;
revoke all on function public.chat_can_add_call_record(uuid) from public, anon;
grant execute on function public.chat_can_view_call_record(uuid) to authenticated;
grant execute on function public.chat_can_add_call_record(uuid) to authenticated;

alter table public.chat_call_recordings enable row level security;
alter table public.chat_call_transcripts enable row level security;

revoke all on public.chat_call_recordings, public.chat_call_transcripts from public, anon, authenticated;
grant select on public.chat_call_recordings, public.chat_call_transcripts to authenticated;
grant all on public.chat_call_recordings, public.chat_call_transcripts to service_role;

drop policy if exists chat_call_recordings_select on public.chat_call_recordings;
create policy chat_call_recordings_select on public.chat_call_recordings
  for select to authenticated using (public.chat_can_view_call_record(call_id));
drop policy if exists chat_call_transcripts_select on public.chat_call_transcripts;
create policy chat_call_transcripts_select on public.chat_call_transcripts
  for select to authenticated using (public.chat_can_view_call_record(call_id));

drop policy if exists delegation_active_session_guard on public.chat_call_recordings;
create policy delegation_active_session_guard on public.chat_call_recordings
  as restrictive for all to authenticated
  using ((select public.delegation_request_is_valid()))
  with check ((select public.delegation_request_is_valid()));
drop policy if exists delegation_active_session_guard on public.chat_call_transcripts;
create policy delegation_active_session_guard on public.chat_call_transcripts
  as restrictive for all to authenticated
  using ((select public.delegation_request_is_valid()))
  with check ((select public.delegation_request_is_valid()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gg-connect-recordings', 'gg-connect-recordings', false, 20971520,
  array['audio/webm', 'audio/ogg', 'audio/mp4']::text[])
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists gg_connect_recordings_select on storage.objects;
create policy gg_connect_recordings_select on storage.objects
  for select to authenticated
  using (bucket_id = 'gg-connect-recordings' and public.chat_can_view_call_record(public.chat_path_channel(name)));

drop policy if exists gg_connect_recordings_insert on storage.objects;
create policy gg_connect_recordings_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'gg-connect-recordings'
    and split_part(name, '/', 2) = auth.uid()::text
    and public.chat_can_add_call_record(public.chat_path_channel(name))
  );

drop policy if exists gg_connect_recordings_delete on storage.objects;
create policy gg_connect_recordings_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'gg-connect-recordings' and public.has_app_role(array['admin']));

create or replace function public.chat_add_call_recording(
  target uuid, path text, mime text, began timestamptz, length_ms integer
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  created uuid;
begin
  PERFORM public.require_valid_delegation_request();
  if not public.chat_can_add_call_record(target) then
    raise exception 'You cannot add a recording to this call.';
  end if;
  if split_part(coalesce(path, ''), '/', 1) <> target::text or split_part(path, '/', 2) <> auth.uid()::text then
    raise exception 'Recording path is not valid.';
  end if;
  if mime is null or mime not in ('audio/webm', 'audio/ogg', 'audio/mp4') then
    raise exception 'This recording format is not supported.';
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'gg-connect-recordings' and o.name = path) then
    raise exception 'The recording file was not uploaded.';
  end if;
  insert into public.chat_call_recordings (call_id, recorded_by, storage_path, mime_type, started_at, duration_ms)
  values (target, auth.uid(), path, mime, least(coalesce(began, now()), now()), greatest(0, least(coalesce(length_ms, 0), 3600000)))
  on conflict (storage_path) do nothing
  returning id into created;
  return created;
end;
$$;

create or replace function public.chat_add_call_transcript(target uuid, content text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  created uuid;
  clean text := left(trim(coalesce(content, '')), 2000);
begin
  PERFORM public.require_valid_delegation_request();
  if not public.chat_can_add_call_record(target) then
    raise exception 'You cannot add to this call transcript.';
  end if;
  if clean = '' then
    return null;
  end if;
  insert into public.chat_call_transcripts (call_id, speaker_id, body)
  values (target, auth.uid(), clean)
  returning id into created;
  return created;
end;
$$;

-- Keeps a live call open across a page refresh and closes calls everyone abandoned.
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
  select * into call_row from public.chat_calls c where c.id = target for update;
  if call_row.status not in ('ringing', 'active') then
    return;
  end if;
  update public.chat_call_participants
  set last_seen_at = now()
  where call_id = target and user_id = auth.uid() and state = 'joined';

  update public.chat_call_participants
  set state = 'left', left_at = last_seen_at
  where call_id = target and state = 'joined' and last_seen_at < now() - interval '90 seconds';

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
  stale uuid;
begin
  PERFORM public.require_valid_delegation_request();
  for stale in
    select c.id
    from public.chat_calls c
    join public.chat_call_participants mine on mine.call_id = c.id and mine.user_id = auth.uid()
    where c.status in ('ringing', 'active')
      and mine.state in ('joined', 'ringing')
      and not exists (
        select 1 from public.chat_call_participants p
        where p.call_id = c.id and p.state = 'joined'
          and coalesce(p.last_seen_at, coalesce(p.joined_at, c.created_at) + interval '2 hours') > now() - interval '90 seconds'
      )
    for update of c
  loop
    update public.chat_call_participants
    set state = case when state = 'joined' then 'left' else 'missed' end,
        left_at = coalesce(last_seen_at, now())
    where call_id = stale and state in ('invited', 'ringing', 'joined');
    update public.chat_calls
    set status = case when started_at is null then 'missed' else 'ended' end,
        ended_at = coalesce((select max(p.left_at) from public.chat_call_participants p where p.call_id = stale), now())
    where id = stale;
  end loop;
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

create or replace function public.chat_admin_update_call(target uuid, title text, notes text)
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
  update public.chat_calls
  set record_title = nullif(left(trim(coalesce(title, '')), 140), ''),
      record_notes = nullif(left(trim(coalesce(notes, '')), 4000), ''),
      record_updated_at = now(),
      record_updated_by = auth.uid()
  where id = target;
  if not found then
    raise exception 'That call was not found.';
  end if;
end;
$$;

create or replace function public.chat_admin_update_transcript(line uuid, content text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  clean text := left(trim(coalesce(content, '')), 2000);
  owner_call uuid;
begin
  PERFORM public.require_valid_delegation_request();
  if not public.has_app_role(array['admin']) then
    raise exception 'Only an admin can edit call records.';
  end if;
  if clean = '' then
    delete from public.chat_call_transcripts t where t.id = line returning t.call_id into owner_call;
  else
    update public.chat_call_transcripts t set body = clean, edited_at = now()
    where t.id = line returning t.call_id into owner_call;
  end if;
  if owner_call is null then
    raise exception 'That transcript line was not found.';
  end if;
  update public.chat_calls set record_updated_at = now(), record_updated_by = auth.uid() where id = owner_call;
end;
$$;

create or replace function public.chat_admin_delete_recording(target uuid)
returns text[]
language plpgsql
security definer
set search_path = public
as $$
declare
  paths text[];
begin
  PERFORM public.require_valid_delegation_request();
  if not public.has_app_role(array['admin']) then
    raise exception 'Only an admin can edit call records.';
  end if;
  with removed as (
    delete from public.chat_call_recordings r where r.call_id = target returning r.storage_path
  )
  select coalesce(array_agg(storage_path), '{}') into paths from removed;
  update public.chat_calls set record_updated_at = now(), record_updated_by = auth.uid() where id = target;
  return paths;
end;
$$;

create or replace function public.chat_admin_delete_call(target uuid)
returns text[]
language plpgsql
security definer
set search_path = public
as $$
declare
  paths text[];
  call_status text;
begin
  PERFORM public.require_valid_delegation_request();
  if not public.has_app_role(array['admin']) then
    raise exception 'Only an admin can edit call records.';
  end if;
  select c.status into call_status from public.chat_calls c where c.id = target for update;
  if call_status is null then
    raise exception 'That call was not found.';
  end if;
  if call_status in ('ringing', 'active') then
    raise exception 'End the call before deleting it.';
  end if;
  select coalesce(array_agg(r.storage_path), '{}') into paths
  from public.chat_call_recordings r where r.call_id = target;
  delete from public.chat_calls where id = target;
  return paths;
end;
$$;

create or replace function public.chat_call_history_page(before timestamptz default null, page_size integer default 50)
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
  return jsonb_build_object(
    'everyone', is_admin,
    'calls', coalesce((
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
          'title', c.record_title,
          'notes', case when public.chat_can_view_call_record(c.id) then c.record_notes end,
          'recordingMs', case when public.chat_can_view_call_record(c.id) then coalesce((
            select sum(r.duration_ms) from public.chat_call_recordings r where r.call_id = c.id
          ), 0) else 0 end,
          'transcriptLines', case when public.chat_can_view_call_record(c.id) then (
            select count(*) from public.chat_call_transcripts t where t.call_id = c.id
          ) else 0 end,
          'participants', coalesce((
            select jsonb_agg(jsonb_build_object(
              'userId', p.user_id,
              'state', p.state,
              'joinedAt', p.joined_at,
              'leftAt', p.left_at
            ))
            from public.chat_call_participants p
            where p.call_id = c.id
          ), '[]'::jsonb)
        ) as item
        from public.chat_calls c
        where (is_admin or public.chat_in_call(c.id))
          and (before is null or c.created_at < before)
        order by c.created_at desc
        limit greatest(1, least(coalesce(page_size, 50), 100))
      ) recent
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.chat_add_call_recording(uuid, text, text, timestamptz, integer) from public, anon;
revoke all on function public.chat_add_call_transcript(uuid, text) from public, anon;
revoke all on function public.chat_call_heartbeat(uuid) from public, anon;
revoke all on function public.chat_close_stale_calls() from public, anon;
revoke all on function public.chat_call_record(uuid) from public, anon;
revoke all on function public.chat_admin_update_call(uuid, text, text) from public, anon;
revoke all on function public.chat_admin_update_transcript(uuid, text) from public, anon;
revoke all on function public.chat_admin_delete_recording(uuid) from public, anon;
revoke all on function public.chat_admin_delete_call(uuid) from public, anon;
revoke all on function public.chat_call_history_page(timestamptz, integer) from public, anon;

grant execute on function public.chat_add_call_recording(uuid, text, text, timestamptz, integer) to authenticated;
grant execute on function public.chat_add_call_transcript(uuid, text) to authenticated;
grant execute on function public.chat_call_heartbeat(uuid) to authenticated;
grant execute on function public.chat_close_stale_calls() to authenticated;
grant execute on function public.chat_call_record(uuid) to authenticated;
grant execute on function public.chat_admin_update_call(uuid, text, text) to authenticated;
grant execute on function public.chat_admin_update_transcript(uuid, text) to authenticated;
grant execute on function public.chat_admin_delete_recording(uuid) to authenticated;
grant execute on function public.chat_admin_delete_call(uuid) to authenticated;
grant execute on function public.chat_call_history_page(timestamptz, integer) to authenticated;

notify pgrst, 'reload schema';

commit;
