-- Unified GG Connect, phase 3: copy Lead Chat into GG Connect.
-- student_messages rows are kept unchanged as an admin-only archive.

begin;

alter table public.chat_messages
  add column if not exists legacy_student_message_id uuid;

create unique index if not exists chat_messages_legacy_student_message_key
  on public.chat_messages (legacy_student_message_id);

create or replace function public.chat_import_student_message(source public.student_messages)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  channel uuid;
  copied integer;
begin
  PERFORM public.require_valid_delegation_request();
  select c.id into channel from public.chat_channels c where c.lead_id = source.lead_id;
  if channel is null then
    insert into public.chat_channels (kind, visibility, name, lead_id, created_by)
    select 'student', 'private', l.student_name, l.id, l.created_by
    from public.leads l
    where l.id = source.lead_id
    on conflict (lead_id) do nothing;
    select c.id into channel from public.chat_channels c where c.lead_id = source.lead_id;
  end if;

  insert into public.chat_messages (channel_id, sender_id, body, created_at, legacy_student_message_id)
  values (channel, source.sender_id, source.body, source.created_at, source.id)
  on conflict (legacy_student_message_id) do nothing;
  get diagnostics copied = row_count;
  return copied;
end;
$$;

revoke all on function public.chat_import_student_message(public.student_messages) from public, anon, authenticated;

create or replace function public.chat_import_lead_chat()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  source public.student_messages%rowtype;
  total integer := 0;
begin
  PERFORM public.require_valid_delegation_request();
  for source in select * from public.student_messages s order by s.created_at, s.id loop
    total := total + public.chat_import_student_message(source);
  end loop;
  return total;
end;
$$;

revoke all on function public.chat_import_lead_chat() from public, anon, authenticated;

-- Mirror anything written to the old table while the cutover is in progress.
create or replace function public.chat_mirror_student_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  PERFORM public.require_valid_delegation_request();
  perform public.chat_import_student_message(new);
  return new;
end;
$$;

revoke all on function public.chat_mirror_student_message() from public, anon, authenticated;

drop trigger if exists chat_mirror_student_message on public.student_messages;
create trigger chat_mirror_student_message
  after insert on public.student_messages
  for each row execute function public.chat_mirror_student_message();

select public.chat_import_lead_chat();

-- Imported history should not arrive as a backlog of unread messages.
insert into public.chat_reads (channel_id, user_id, last_read_at)
select c.id, person.id, now()
from public.chat_channels c
join public.leads l on l.id = c.lead_id
cross join lateral (
  select l.student_user_id as id
  union
  select contact.id from public.chat_student_contacts(l.id) contact(id)
) person
where c.kind = 'student'
  and person.id is not null
  and exists (
    select 1 from public.chat_messages m
    where m.channel_id = c.id and m.legacy_student_message_id is not null
  )
on conflict (channel_id, user_id) do nothing;

drop policy if exists student_messages_insert on public.student_messages;
drop policy if exists student_messages_select on public.student_messages;
create policy student_messages_select on public.student_messages
  for select to authenticated
  using (public.has_app_role(array['admin']::text[]));

revoke all on public.student_messages from public, anon, authenticated;
grant select on public.student_messages to authenticated;

notify pgrst, 'reload schema';

commit;
