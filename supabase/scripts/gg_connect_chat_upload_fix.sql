-- Fix meeting file uploads and allow senders to edit or replace a chat file or image.
-- Run this in the Supabase SQL editor after gg_connect_chat_features.sql.
-- The upload policy calls chat_meeting_can_post, so signed-in users need execute on that function.
-- The function still checks that the caller joined the meeting.

begin;

grant execute on function public.chat_meeting_can_post(uuid) to authenticated;
grant execute on function public.chat_file_allowed(text) to authenticated;

create or replace function public.chat_replace_attachment(message uuid, attachment jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  channel uuid;
  owner uuid;
  old_name text;
  attach_path text;
  attach_name text;
  attach_mime text;
  attach_size bigint;
  attach_id uuid;
begin
  perform public.require_valid_delegation_request();
  select m.channel_id, m.sender_id into channel, owner
  from public.chat_messages m
  where m.id = message and m.deleted_at is null;
  if channel is null or owner is distinct from auth.uid() or not public.chat_can_post(channel) then
    raise exception 'You can only replace a file on your own message.';
  end if;
  attach_path := attachment->>'path';
  attach_name := coalesce(attachment->>'name', 'file');
  attach_mime := attachment->>'mime';
  attach_size := nullif(attachment->>'size', '')::bigint;
  if attach_path is null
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
  select a.id, a.file_name into attach_id, old_name
  from public.chat_message_attachments a
  where a.message_id = message
  order by a.id
  limit 1;
  if attach_id is null then
    insert into public.chat_message_attachments (message_id, storage_path, file_name, mime_type, size_bytes)
    values (message, attach_path, left(attach_name, 180), attach_mime, attach_size);
  else
    update public.chat_message_attachments
    set storage_path = attach_path, file_name = left(attach_name, 180), mime_type = attach_mime, size_bytes = attach_size
    where id = attach_id;
  end if;
  update public.chat_messages
  set body = case when body = old_name or body = 'Attachment' then left(attach_name, 4000) else body end,
      edited_at = now()
  where id = message;
end;
$$;

create or replace function public.chat_edit_meeting_message(message uuid, content text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  clean text := trim(coalesce(content, ''));
  meeting uuid;
  owner uuid;
begin
  perform public.require_valid_delegation_request();
  select m.call_id, m.sender_id into meeting, owner
  from public.chat_meeting_messages m
  where m.id = message;
  if meeting is null or owner is distinct from auth.uid() or not public.chat_meeting_can_post(meeting) then
    raise exception 'You can only edit your own meeting message.';
  end if;
  if clean = '' or char_length(clean) > 4000 then
    raise exception 'Write a message under 4000 characters.';
  end if;
  update public.chat_meeting_messages set body = clean where id = message;
end;
$$;

create or replace function public.chat_replace_meeting_attachment(message uuid, attachment jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  meeting uuid;
  owner uuid;
  channel uuid;
  old_name text;
  attach_path text;
  attach_name text;
  attach_mime text;
  attach_size bigint;
  attach_id uuid;
begin
  perform public.require_valid_delegation_request();
  select m.call_id, m.sender_id into meeting, owner
  from public.chat_meeting_messages m
  where m.id = message;
  if meeting is null or owner is distinct from auth.uid() or not public.chat_meeting_can_post(meeting) then
    raise exception 'You can only replace a file on your own meeting message.';
  end if;
  select c.channel_id into channel from public.chat_calls c where c.id = meeting;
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
  select a.id, a.file_name into attach_id, old_name
  from public.chat_meeting_attachments a
  where a.message_id = message
  order by a.id
  limit 1;
  if attach_id is null then
    insert into public.chat_meeting_attachments (message_id, storage_path, file_name, mime_type, size_bytes)
    values (message, attach_path, left(attach_name, 180), attach_mime, attach_size);
  else
    update public.chat_meeting_attachments
    set storage_path = attach_path, file_name = left(attach_name, 180), mime_type = attach_mime, size_bytes = attach_size
    where id = attach_id;
  end if;
  update public.chat_meeting_messages
  set body = case when body = old_name or body = 'Attachment' then left(attach_name, 4000) else body end
  where id = message;
end;
$$;

revoke all on function public.chat_replace_attachment(uuid, jsonb) from public, anon;
revoke all on function public.chat_edit_meeting_message(uuid, text) from public, anon;
revoke all on function public.chat_replace_meeting_attachment(uuid, jsonb) from public, anon;
grant execute on function public.chat_replace_attachment(uuid, jsonb) to authenticated;
grant execute on function public.chat_edit_meeting_message(uuid, text) to authenticated;
grant execute on function public.chat_replace_meeting_attachment(uuid, jsonb) to authenticated;

commit;
