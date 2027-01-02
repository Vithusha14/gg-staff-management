-- Clear every GG Connect message so team chat, call chat, and meeting chat start empty.
-- Run this in the Supabase SQL editor.
-- Channels, members, teams, calls, recordings, and login accounts stay.
-- Uploaded files in the gg-connect-files bucket are left in Storage. The SQL editor cannot delete those files.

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

select pg_temp.clear_chat_table('chat_pins');
select pg_temp.clear_chat_table('chat_message_stars');
select pg_temp.clear_chat_table('chat_message_reactions');
select pg_temp.clear_chat_table('chat_message_attachments');
select pg_temp.clear_chat_table('chat_messages');
select pg_temp.clear_chat_table('chat_typing');

commit;

select
  case when to_regclass('public.chat_messages') is null then 0 else (select count(*) from public.chat_messages) end as channel_messages_left,
  case when to_regclass('public.chat_meeting_messages') is null then 0 else (select count(*) from public.chat_meeting_messages) end as meeting_messages_left,
  case when to_regclass('public.chat_channels') is null then 0 else (select count(*) from public.chat_channels) end as channels_kept,
  case when to_regclass('public.profiles') is null then 0 else (select count(*) from public.profiles) end as profiles_kept;
