-- GG Connect chat: usernames, stars, pins, extra file types, and meeting chat uploads.
-- Run this in the Supabase SQL editor. It does not weaken row security.

begin;

create or replace function public.chat_file_allowed(mime text)
returns boolean
language sql
immutable
as $$
  select coalesce(mime, '') in (
    'image/jpeg', 'image/png', 'image/webp', 'image/gif',
    'application/pdf', 'text/plain', 'text/html', 'text/csv',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/x-wav', 'audio/aac'
  );
$$;

update storage.buckets
set allowed_mime_types = array[
  'image/jpeg', 'image/png', 'image/webp', 'image/gif',
  'application/pdf', 'text/plain', 'text/html', 'text/csv',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/x-wav', 'audio/aac'
]::text[]
where id = 'gg-connect-files';

create table if not exists public.chat_message_stars (
  message_id uuid not null references public.chat_messages (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);

alter table public.chat_message_stars enable row level security;
revoke all on public.chat_message_stars from public, anon, authenticated;
grant all on public.chat_message_stars to service_role;

create or replace function public.chat_people_handles()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.require_valid_delegation_request();
  return coalesce((
    select jsonb_object_agg(p.id, coalesce(nullif(trim(p.username), ''), ''))
    from public.profiles p
    where p.id = auth.uid()
      or (
        public.has_app_role(array['admin', 'hr_manager', 'staff'])
        and (
          (p.role in ('admin', 'hr_manager', 'staff') and p.employment_status in ('active', 'on_leave'))
          or exists (
            select 1
            from public.leads l
            join public.chat_channels c on c.lead_id = l.id and c.kind = 'student'
            where l.student_user_id = p.id and public.chat_can_read(c.id)
          )
        )
      )
      or (
        public.chat_is_linked_student()
        and p.id in (
          select contact.id
          from public.leads l
          cross join lateral unnest(array['counsellor', 'hr', 'admin']) d(desk)
          cross join lateral public.chat_desk_contacts(l.id, d.desk) contact(id)
          where l.student_user_id = auth.uid()
        )
      )
  ), '{}'::jsonb);
end;
$$;

create or replace function public.chat_star_message(message uuid, should_star boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  channel uuid;
begin
  perform public.require_valid_delegation_request();
  select m.channel_id into channel from public.chat_messages m where m.id = message and m.deleted_at is null;
  if channel is null or not public.chat_can_read(channel) then
    raise exception 'That message is not available.';
  end if;
  if should_star then
    insert into public.chat_message_stars (message_id, user_id)
    values (message, auth.uid())
    on conflict do nothing;
  else
    delete from public.chat_message_stars where message_id = message and user_id = auth.uid();
  end if;
end;
$$;

create or replace function public.chat_starred_messages(target uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.require_valid_delegation_request();
  if not public.chat_can_read(target) then
    raise exception 'You cannot open this conversation.';
  end if;
  return coalesce((
    select jsonb_agg(s.message_id)
    from public.chat_message_stars s
    join public.chat_messages m on m.id = s.message_id
    where s.user_id = auth.uid() and m.channel_id = target
  ), '[]'::jsonb);
end;
$$;

create or replace function public.chat_pin_message(message uuid, should_pin boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  channel uuid;
begin
  perform public.require_valid_delegation_request();
  select m.channel_id into channel from public.chat_messages m where m.id = message;
  if channel is null or not public.chat_can_read(channel) then
    raise exception 'That message is not available.';
  end if;
  if not public.chat_can_post(channel) then
    raise exception 'You cannot pin messages here.';
  end if;
  if should_pin then
    insert into public.chat_pins (channel_id, message_id, pinned_by)
    values (channel, message, auth.uid())
    on conflict do nothing;
  else
    delete from public.chat_pins where channel_id = channel and message_id = message;
  end if;
end;
$$;

create or replace function public.chat_send_message(
  target uuid,
  content text,
  reply uuid default null,
  attachment jsonb default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  created uuid;
  clean text;
  channel_row public.chat_channels%rowtype;
  member_id uuid;
  member_name text;
  member_username text;
  preview text;
  attach_path text;
  attach_name text;
  attach_mime text;
  attach_size bigint;
  student_id uuid;
  student_label text;
begin
  perform public.require_valid_delegation_request();
  if not public.chat_can_post(target) then
    raise exception 'You cannot send a message here.';
  end if;
  clean := trim(coalesce(content, ''));
  if char_length(clean) > 4000 then
    raise exception 'Message is too long.';
  end if;
  if clean = '' and attachment is null then
    raise exception 'Write a message or attach a file.';
  end if;
  if reply is not null and not exists (
    select 1 from public.chat_messages m where m.id = reply and m.channel_id = target and m.deleted_at is null
  ) then
    raise exception 'That reply is not in this conversation.';
  end if;

  select * into channel_row from public.chat_channels where id = target;

  if channel_row.kind <> 'student' and not exists (
    select 1 from public.chat_channel_members m
    where m.channel_id = target and m.user_id = auth.uid()
  ) then
    insert into public.chat_channel_members (channel_id, user_id, member_role)
    values (target, auth.uid(), 'member');
  end if;

  insert into public.chat_messages (channel_id, sender_id, body, reply_to)
  values (target, auth.uid(), coalesce(nullif(clean, ''), 'Attachment'), reply)
  returning id into created;

  if attachment is not null then
    attach_path := attachment->>'path';
    attach_name := coalesce(attachment->>'name', 'file');
    attach_mime := attachment->>'mime';
    attach_size := nullif(attachment->>'size', '')::bigint;
    if attach_path is null
      or split_part(attach_path, '/', 1) <> target::text
      or split_part(attach_path, '/', 2) <> auth.uid()::text
    then
      raise exception 'Attachment path is not valid.';
    end if;
    if not public.chat_file_allowed(attach_mime) then
      raise exception 'This file type is not allowed.';
    end if;
    if coalesce(attach_size, 0) > 10485760 then
      raise exception 'Files must be 10 MB or smaller.';
    end if;
    insert into public.chat_message_attachments (message_id, storage_path, file_name, mime_type, size_bytes)
    values (created, attach_path, left(attach_name, 180), attach_mime, attach_size);
  end if;

  insert into public.chat_reads (channel_id, user_id, last_read_at)
  values (target, auth.uid(), now())
  on conflict (channel_id, user_id) do update set last_read_at = now();

  preview := left(coalesce(nullif(clean, ''), 'Attachment'), 140);

  if channel_row.kind = 'student' then
    select l.student_user_id, l.student_name into student_id, student_label
    from public.leads l where l.id = channel_row.lead_id;
    if student_id = auth.uid() then
      for member_id in select contact.id from public.chat_desk_contacts(channel_row.lead_id, channel_row.student_desk) contact(id) loop
        perform public.chat_notify(
          member_id,
          'gg_connect_student:' || target::text,
          'New message from ' || coalesce(student_label, 'a student'),
          preview
        );
      end loop;
    elsif student_id is not null then
      perform public.chat_notify(
        student_id,
        'gg_connect_student:' || target::text,
        case channel_row.student_desk
          when 'hr' then 'New message from HR'
          when 'admin' then 'New message from Admin'
          else 'New message from Global Guidance'
        end,
        preview
      );
    end if;
    return created;
  end if;

  if channel_row.kind in ('dm', 'group') or channel_row.visibility = 'announcement' then
    for member_id in
      select m.user_id from public.chat_channel_members m
      where m.channel_id = target and m.user_id <> auth.uid()
    loop
      perform public.chat_notify(
        member_id,
        case when channel_row.kind = 'dm' then 'gg_connect_dm:' else 'gg_connect_channel:' end || target::text,
        case
          when channel_row.kind = 'dm' then 'New direct message'
          when channel_row.visibility = 'announcement' then 'Announcement in #' || coalesce(channel_row.slug, channel_row.name, 'channel')
          else 'New message in ' || coalesce(channel_row.name, 'a group')
        end,
        preview
      );
    end loop;
  end if;

  for member_id, member_name, member_username in
    select p.id, trim(concat_ws(' ', p.first_name, p.last_name)), nullif(trim(p.username), '')
    from public.chat_channel_members m
    join public.profiles p on p.id = m.user_id
    where m.channel_id = target and m.user_id <> auth.uid()
  loop
    if (char_length(member_name) > 2 and position(lower('@' || member_name) in lower(clean)) > 0)
      or (member_username is not null and position(lower('@' || member_username) in lower(clean)) > 0)
    then
      perform public.chat_notify(member_id, 'gg_connect_mention:' || target::text, 'You were mentioned', preview);
    end if;
  end loop;

  return created;
end;
$$;

create table if not exists public.chat_meeting_attachments (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.chat_meeting_messages (id) on delete cascade,
  storage_path text not null,
  file_name text not null,
  mime_type text,
  size_bytes bigint
);

create table if not exists public.chat_meeting_reactions (
  message_id uuid not null references public.chat_meeting_messages (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 16),
  primary key (message_id, user_id, emoji)
);

create table if not exists public.chat_meeting_stars (
  message_id uuid not null references public.chat_meeting_messages (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  primary key (message_id, user_id)
);

create table if not exists public.chat_meeting_pins (
  call_id uuid not null references public.chat_calls (id) on delete cascade,
  message_id uuid not null references public.chat_meeting_messages (id) on delete cascade,
  pinned_by uuid references public.profiles (id) on delete set null,
  primary key (call_id, message_id)
);

alter table public.chat_meeting_attachments enable row level security;
alter table public.chat_meeting_reactions enable row level security;
alter table public.chat_meeting_stars enable row level security;
alter table public.chat_meeting_pins enable row level security;
revoke all on public.chat_meeting_attachments, public.chat_meeting_reactions, public.chat_meeting_stars, public.chat_meeting_pins from public, anon, authenticated;
grant all on public.chat_meeting_attachments, public.chat_meeting_reactions, public.chat_meeting_stars, public.chat_meeting_pins to service_role;

create or replace function public.chat_meeting_can_post(target uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.chat_can_use_meeting(target)
    and public.chat_in_call(target)
    and exists (
      select 1 from public.chat_call_participants p
      where p.call_id = target and p.user_id = auth.uid() and p.joined_at is not null
    );
$$;

drop policy if exists gg_connect_files_meeting_insert on storage.objects;
create policy gg_connect_files_meeting_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'gg-connect-files'
    and split_part(name, '/', 2) = auth.uid()::text
    and exists (
      select 1 from public.chat_calls c
      where c.channel_id = public.chat_path_channel(name)
        and c.kind = 'meeting'
        and public.chat_meeting_can_post(c.id)
    )
  );

create or replace function public.chat_meeting_chat(target uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.require_valid_delegation_request();
  if not public.chat_can_use_meeting(target) then
    raise exception 'You cannot open this meeting chat.';
  end if;
  return (
    select jsonb_build_object(
      'id', c.id,
      'channelId', c.channel_id,
      'title', coalesce(c.record_title, c.meeting_title, ch.name, 'Meeting'),
      'agenda', c.meeting_agenda,
      'status', c.status,
      'organiserId', c.started_by,
      'createdAt', c.created_at,
      'canPost', public.chat_meeting_can_post(c.id),
      'pins', coalesce((
        select jsonb_agg(jsonb_build_object('id', m.id, 'body', m.body) order by m.created_at)
        from public.chat_meeting_pins p
        join public.chat_meeting_messages m on m.id = p.message_id
        where p.call_id = c.id
      ), '[]'::jsonb),
      'messages', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', m.id,
          'senderId', m.sender_id,
          'body', m.body,
          'createdAt', m.created_at,
          'starred', exists (
            select 1 from public.chat_meeting_stars s
            where s.message_id = m.id and s.user_id = auth.uid()
          ),
          'pinned', exists (
            select 1 from public.chat_meeting_pins p
            where p.message_id = m.id
          ),
          'reactions', coalesce((
            select jsonb_agg(jsonb_build_object('emoji', r.emoji, 'userId', r.user_id))
            from public.chat_meeting_reactions r
            where r.message_id = m.id
          ), '[]'::jsonb),
          'attachments', coalesce((
            select jsonb_agg(jsonb_build_object(
              'id', a.id, 'name', a.file_name, 'mime', a.mime_type, 'path', a.storage_path
            ))
            from public.chat_meeting_attachments a
            where a.message_id = m.id
          ), '[]'::jsonb)
        ) order by m.created_at, m.id)
        from public.chat_meeting_messages m where m.call_id = c.id
      ), '[]'::jsonb)
    )
    from public.chat_calls c join public.chat_channels ch on ch.id = c.channel_id
    where c.id = target
  );
end;
$$;

drop function if exists public.chat_send_meeting_message(uuid, text);

create or replace function public.chat_send_meeting_message(target uuid, content text, attachment jsonb default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  created uuid;
  clean text := trim(coalesce(content, ''));
  channel uuid;
  attach_path text;
  attach_name text;
  attach_mime text;
  attach_size bigint;
begin
  perform public.require_valid_delegation_request();
  if not public.chat_meeting_can_post(target) then
    raise exception 'Only meeting participants can send messages here.';
  end if;
  if char_length(clean) > 4000 then
    raise exception 'Write a message of up to 4000 characters.';
  end if;
  if clean = '' and attachment is null then
    raise exception 'Write a message of up to 4000 characters.';
  end if;
  insert into public.chat_meeting_messages (call_id, sender_id, body)
  values (target, auth.uid(), coalesce(nullif(clean, ''), 'Attachment'))
  returning id into created;

  if attachment is not null then
    select c.channel_id into channel from public.chat_calls c where c.id = target;
    attach_path := attachment->>'path';
    attach_name := coalesce(attachment->>'name', 'file');
    attach_mime := attachment->>'mime';
    attach_size := nullif(attachment->>'size', '')::bigint;
    if attach_path is null
      or channel is null
      or split_part(attach_path, '/', 1) <> channel::text
      or split_part(attach_path, '/', 2) <> auth.uid()::text
    then
      raise exception 'Attachment path is not valid.';
    end if;
    if not public.chat_file_allowed(attach_mime) then
      raise exception 'This file type is not allowed.';
    end if;
    if coalesce(attach_size, 0) > 10485760 then
      raise exception 'Files must be 10 MB or smaller.';
    end if;
    insert into public.chat_meeting_attachments (message_id, storage_path, file_name, mime_type, size_bytes)
    values (created, attach_path, left(attach_name, 180), attach_mime, attach_size);
  end if;
  return created;
end;
$$;

create or replace function public.chat_like_meeting_message(message uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  call_id uuid;
begin
  perform public.require_valid_delegation_request();
  select m.call_id into call_id from public.chat_meeting_messages m where m.id = message;
  if call_id is null or not public.chat_can_use_meeting(call_id) then
    raise exception 'That message is not available.';
  end if;
  if exists (
    select 1 from public.chat_meeting_reactions r
    where r.message_id = message and r.user_id = auth.uid() and r.emoji = '❤️'
  ) then
    delete from public.chat_meeting_reactions
    where message_id = message and user_id = auth.uid() and emoji = '❤️';
  else
    insert into public.chat_meeting_reactions (message_id, user_id, emoji)
    values (message, auth.uid(), '❤️');
  end if;
end;
$$;

create or replace function public.chat_star_meeting_message(message uuid, should_star boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  call_id uuid;
begin
  perform public.require_valid_delegation_request();
  select m.call_id into call_id from public.chat_meeting_messages m where m.id = message;
  if call_id is null or not public.chat_can_use_meeting(call_id) then
    raise exception 'That message is not available.';
  end if;
  if should_star then
    insert into public.chat_meeting_stars (message_id, user_id) values (message, auth.uid())
    on conflict do nothing;
  else
    delete from public.chat_meeting_stars where message_id = message and user_id = auth.uid();
  end if;
end;
$$;

create or replace function public.chat_pin_meeting_message(message uuid, should_pin boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  meeting uuid;
begin
  perform public.require_valid_delegation_request();
  select m.call_id into meeting from public.chat_meeting_messages m where m.id = message;
  if meeting is null or not public.chat_meeting_can_post(meeting) then
    raise exception 'Only meeting participants can pin messages here.';
  end if;
  if should_pin then
    insert into public.chat_meeting_pins (call_id, message_id, pinned_by)
    values (meeting, message, auth.uid())
    on conflict do nothing;
  else
    delete from public.chat_meeting_pins where chat_meeting_pins.call_id = meeting and chat_meeting_pins.message_id = message;
  end if;
end;
$$;

revoke all on function public.chat_file_allowed(text) from public, anon;
revoke all on function public.chat_people_handles() from public, anon;
revoke all on function public.chat_star_message(uuid, boolean) from public, anon;
revoke all on function public.chat_starred_messages(uuid) from public, anon;
revoke all on function public.chat_meeting_can_post(uuid) from public, anon;
revoke all on function public.chat_send_meeting_message(uuid, text, jsonb) from public, anon;
revoke all on function public.chat_like_meeting_message(uuid) from public, anon;
revoke all on function public.chat_star_meeting_message(uuid, boolean) from public, anon;
revoke all on function public.chat_pin_meeting_message(uuid, boolean) from public, anon;

grant execute on function public.chat_meeting_can_post(uuid) to authenticated;
grant execute on function public.chat_file_allowed(text) to authenticated;
grant execute on function public.chat_people_handles() to authenticated;
grant execute on function public.chat_star_message(uuid, boolean) to authenticated;
grant execute on function public.chat_starred_messages(uuid) to authenticated;
grant execute on function public.chat_pin_message(uuid, boolean) to authenticated;
grant execute on function public.chat_send_message(uuid, text, uuid, jsonb) to authenticated;
grant execute on function public.chat_meeting_chat(uuid) to authenticated;
grant execute on function public.chat_send_meeting_message(uuid, text, jsonb) to authenticated;
grant execute on function public.chat_like_meeting_message(uuid) to authenticated;
grant execute on function public.chat_star_meeting_message(uuid, boolean) to authenticated;
grant execute on function public.chat_pin_meeting_message(uuid, boolean) to authenticated;

commit;
