-- Delete every GG Connect call and chat message created while testing.
-- Run this in the Supabase SQL editor.
-- Channels, channel members, teams, call-alert devices, and login accounts stay.
-- Uploaded chat files and call recordings in Storage are left in place. The SQL editor cannot delete those files.

begin;

create or replace function pg_temp.clear_chat_table(p_table text)
returns void
language plpgsql
as $$
begin
  if to_regclass('public.' || p_table) is not null then
    execute format('delete from public.%I', p_table);
  end if;
end;
$$;

select pg_temp.clear_chat_table('chat_meeting_pins');
select pg_temp.clear_chat_table('chat_meeting_stars');
select pg_temp.clear_chat_table('chat_meeting_reactions');
select pg_temp.clear_chat_table('chat_meeting_attachments');
select pg_temp.clear_chat_table('chat_meeting_messages');
select pg_temp.clear_chat_table('chat_meeting_events');

select pg_temp.clear_chat_table('chat_call_transcripts');
select pg_temp.clear_chat_table('chat_call_recordings');
select pg_temp.clear_chat_table('chat_signals');
select pg_temp.clear_chat_table('chat_call_pushes');
select pg_temp.clear_chat_table('chat_call_participants');
select pg_temp.clear_chat_table('chat_calls');

select pg_temp.clear_chat_table('chat_pins');
select pg_temp.clear_chat_table('chat_message_stars');
select pg_temp.clear_chat_table('chat_message_reactions');
select pg_temp.clear_chat_table('chat_message_attachments');
select pg_temp.clear_chat_table('chat_messages');
select pg_temp.clear_chat_table('chat_typing');
select pg_temp.clear_chat_table('chat_reads');

do $$
begin
  if to_regclass('public.notifications') is not null then
    delete from public.notifications
    where notification_type like 'gg_connect%';
  end if;
end;
$$;

commit;

select
  case when to_regclass('public.chat_messages') is null then 0 else (select count(*) from public.chat_messages) end as channel_messages_left,
  case when to_regclass('public.chat_meeting_messages') is null then 0 else (select count(*) from public.chat_meeting_messages) end as meeting_messages_left,
  case when to_regclass('public.chat_calls') is null then 0 else (select count(*) from public.chat_calls) end as calls_left,
  case when to_regclass('public.chat_channels') is null then 0 else (select count(*) from public.chat_channels) end as channels_kept,
  case when to_regclass('public.profiles') is null then 0 else (select count(*) from public.profiles) end as profiles_kept;
