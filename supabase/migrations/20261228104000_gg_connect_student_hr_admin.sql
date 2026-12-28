-- Student conversations with HR and Admin.
-- Each lead has up to three private student conversations: counsellor, HR and Admin.

begin;

alter table public.chat_channels
  add column if not exists student_desk text not null default 'counsellor';

alter table public.chat_channels drop constraint if exists chat_channels_student_desk_check;
alter table public.chat_channels
  add constraint chat_channels_student_desk_check
  check (
    student_desk = 'counsellor'
    or (kind = 'student' and student_desk in ('hr', 'admin'))
  );

drop index if exists public.chat_channels_lead_id_key;
create unique index if not exists chat_channels_lead_desk_key
  on public.chat_channels (lead_id, student_desk);

-- Employees who answer a given student conversation.
create or replace function public.chat_desk_contacts(target_lead uuid, desk text)
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select contact.id
  from public.chat_student_contacts(target_lead) contact(id)
  where desk = 'counsellor'
  union all
  select p.id
  from public.profiles p
  where public.delegation_request_is_valid()
    and desk in ('hr', 'admin')
    and p.role = case desk when 'hr' then 'hr_manager' else 'admin' end
    and p.employment_status in ('active', 'on_leave')
    and exists (select 1 from public.leads l where l.id = target_lead);
$$;

revoke all on function public.chat_desk_contacts(uuid, text) from public, anon, authenticated;

create or replace function public.chat_desk_member(target_lead uuid, desk text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.delegation_request_is_valid()
    and (
      (
        public.has_app_role(array['student'])
        and exists (
          select 1 from public.leads l
          where l.id = target_lead and l.student_user_id = auth.uid()
        )
      )
      or (
        public.has_app_role(array['admin', 'hr_manager', 'staff'])
        and exists (
          select 1 from public.chat_desk_contacts(target_lead, desk) contact(id)
          where contact.id = auth.uid()
        )
      )
    );
$$;

revoke all on function public.chat_desk_member(uuid, text) from public, anon, authenticated;


create or replace function public.chat_can_read(target uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.delegation_request_is_valid()
    and exists (
      select 1 from public.chat_channels c
      where c.id = target
        and c.archived_at is null
        and (
          public.has_app_role(array['admin'])
          or (c.kind = 'student' and public.chat_desk_member(c.lead_id, c.student_desk))
          or (
            c.kind <> 'student'
            and public.has_app_role(array['hr_manager', 'staff'])
            and (
              exists (
                select 1 from public.chat_channel_members m
                where m.channel_id = c.id and m.user_id = auth.uid()
              )
              or (c.kind = 'channel' and c.visibility in ('public', 'announcement'))
            )
          )
        )
    );
$$;

create or replace function public.chat_open_student_channel(lead_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  lead_row public.leads%rowtype;
  channel uuid;
begin
  PERFORM public.require_valid_delegation_request();
  select * into lead_row from public.leads l where l.id = chat_open_student_channel.lead_id;
  if lead_row.id is null or not (
    public.has_app_role(array['admin'])
    or public.chat_student_member(lead_row.id)
  ) then
    raise exception 'You cannot open this conversation.';
  end if;

  select c.id into channel from public.chat_channels c where c.lead_id = lead_row.id and c.student_desk = 'counsellor';
  if channel is not null then
    return channel;
  end if;

  if lead_row.student_user_id is null then
    raise exception 'This student does not have a portal account yet.';
  end if;

  begin
    insert into public.chat_channels (kind, visibility, name, lead_id, created_by)
    values ('student', 'private', lead_row.student_name, lead_row.id, auth.uid())
    returning id into channel;
  exception when unique_violation then
    select c.id into channel from public.chat_channels c where c.lead_id = lead_row.id and c.student_desk = 'counsellor';
  end;
  return channel;
end;
$$;

create or replace function public.chat_open_student_desk(lead_id uuid, desk text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  lead_row public.leads%rowtype;
  channel uuid;
begin
  PERFORM public.require_valid_delegation_request();
  if desk is null or desk not in ('counsellor', 'hr', 'admin') then
    raise exception 'Choose a conversation.';
  end if;
  select * into lead_row from public.leads l where l.id = chat_open_student_desk.lead_id;
  if lead_row.id is null or not (
    public.has_app_role(array['admin'])
    or public.chat_desk_member(lead_row.id, desk)
  ) then
    raise exception 'You cannot open this conversation.';
  end if;

  select c.id into channel from public.chat_channels c
  where c.lead_id = lead_row.id and c.student_desk = desk;
  if channel is not null then
    return channel;
  end if;

  if lead_row.student_user_id is null then
    raise exception 'This student does not have a portal account yet.';
  end if;
  if desk <> 'counsellor' and not exists (select 1 from public.chat_desk_contacts(lead_row.id, desk)) then
    raise exception 'Nobody is available in this team right now.';
  end if;

  begin
    insert into public.chat_channels (kind, visibility, name, lead_id, student_desk, created_by)
    values ('student', 'private', lead_row.student_name, lead_row.id, desk, auth.uid())
    returning id into channel;
  exception when unique_violation then
    select c.id into channel from public.chat_channels c
    where c.lead_id = lead_row.id and c.student_desk = desk;
  end;
  return channel;
end;
$$;

revoke all on function public.chat_open_student_desk(uuid, text) from public, anon;
grant execute on function public.chat_open_student_desk(uuid, text) to authenticated;

create or replace function public.chat_can_see_presence(person uuid)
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
        public.has_app_role(array['hr_manager', 'staff'])
        and (
          exists (
            select 1 from public.profiles p
            where p.id = person and p.role in ('admin', 'hr_manager', 'staff')
          )
          or exists (
            select 1 from public.leads l
            where l.student_user_id = person
              and (l.assigned_to = auth.uid() or public.has_app_role(array['hr_manager']))
          )
        )
      )
      or (
        public.has_app_role(array['student'])
        and exists (
          select 1 from public.leads l
          where l.student_user_id = auth.uid()
            and (
              person = auth.uid()
              or exists (
                select 1 from public.chat_student_contacts(l.id) contact(id)
                where contact.id = person
              )
              or exists (
                select 1 from public.profiles p
                where p.id = person
                  and p.role in ('admin', 'hr_manager')
                  and p.employment_status in ('active', 'on_leave')
              )
            )
        )
      )
    );
$$;

create or replace function public.chat_bootstrap()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  is_student boolean;
  is_admin boolean;
  is_hr boolean;
  own_desk text;
  own_lead uuid;
  contacts uuid[];
  call_items jsonb;
begin
  PERFORM public.require_valid_delegation_request();
  is_student := public.has_app_role(array['student']);
  is_admin := public.has_app_role(array['admin']);
  is_hr := public.has_app_role(array['hr_manager']);
  own_desk := case when is_admin then 'admin' when is_hr then 'hr' else 'counsellor' end;
  if not is_student and not public.has_app_role(array['admin', 'hr_manager', 'staff']) then
    raise exception 'You cannot use GG Connect.';
  end if;

  call_items := coalesce((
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
      join public.chat_call_participants mine on mine.call_id = c.id and mine.user_id = auth.uid()
      where public.chat_can_read(c.channel_id)
      order by c.created_at desc
      limit 50
    ) recent
  ), '[]'::jsonb);

  if is_student then
    select l.id into own_lead from public.leads l where l.student_user_id = auth.uid();
    contacts := coalesce(array(
      select distinct contact.id
      from unnest(array['counsellor', 'hr', 'admin']) d(desk)
      cross join lateral public.chat_desk_contacts(own_lead, d.desk) contact(id)
    ), '{}');

    return jsonb_build_object(
      'people', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', p.id,
          'name', coalesce(nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''), 'Global Guidance team')
        ) order by p.first_name, p.last_name)
        from public.profiles p
        where p.id = any (contacts)
      ), '[]'::jsonb),
      'channels', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', c.id,
          'kind', c.kind,
          'visibility', c.visibility,
          'slug', null,
          'name', 'Global Guidance',
          'description', null,
          'leadId', c.lead_id,
          'desk', c.student_desk,
          'contactIds', to_jsonb(dc.ids),
          'unread', (
            select count(*)
            from public.chat_messages msg
            where msg.channel_id = c.id
              and msg.deleted_at is null
              and msg.sender_id is distinct from auth.uid()
              and msg.created_at > coalesce((
                select r.last_read_at from public.chat_reads r
                where r.channel_id = c.id and r.user_id = auth.uid()
              ), '-infinity'::timestamptz)
          ),
          'peerId', case when cardinality(dc.ids) = 1 then dc.ids[1] else null end,
          'memberRole', 'member'
        ))
        from public.chat_channels c
        cross join lateral (
          select coalesce(array(select contact.id from public.chat_desk_contacts(c.lead_id, c.student_desk) contact(id)), '{}') as ids
        ) dc
        where c.kind = 'student' and c.lead_id = own_lead and public.chat_can_read(c.id)
      ), '[]'::jsonb),
      'students', coalesce((
        select jsonb_agg(jsonb_build_object(
          'leadId', l.id,
          'userId', l.student_user_id,
          'name', l.student_name,
          'channelId', (select c.id from public.chat_channels c where c.lead_id = l.id and c.student_desk = 'counsellor'),
          'desks', coalesce((
            select jsonb_agg(jsonb_build_object(
              'desk', d.desk,
              'channelId', (select c.id from public.chat_channels c where c.lead_id = l.id and c.student_desk = d.desk),
              'contactIds', to_jsonb(dc.ids)
            ) order by d.rank)
            from (values ('counsellor', 1), ('hr', 2), ('admin', 3)) d(desk, rank)
            cross join lateral (
              select coalesce(array(select contact.id from public.chat_desk_contacts(l.id, d.desk) contact(id)), '{}') as ids
            ) dc
            where d.desk = 'counsellor' or cardinality(dc.ids) > 0
          ), '[]'::jsonb)
        ))
        from public.leads l
        where l.id = own_lead
      ), '[]'::jsonb),
      'teams', '[]'::jsonb,
      'presence', coalesce((
        select jsonb_agg(jsonb_build_object('userId', pr.user_id, 'lastSeenAt', pr.last_seen_at))
        from public.chat_presence pr
        where pr.user_id = any (contacts)
      ), '[]'::jsonb),
      'calls', call_items
    );
  end if;

  return jsonb_build_object(
    'people', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id,
        'name', coalesce(nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''), 'Team member'),
        'positionCode', p.position_code,
        'department', p.department,
        'jobTitle', p.job_title,
        'role', p.role
      ) order by p.first_name, p.last_name)
      from public.profiles p
      where p.role in ('admin', 'hr_manager', 'staff')
        and p.employment_status in ('active', 'on_leave')
    ), '[]'::jsonb),
    'channels', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id,
        'kind', c.kind,
        'visibility', c.visibility,
        'slug', c.slug,
        'name', case when c.kind = 'student' then coalesce(l.student_name, c.name) else c.name end,
        'description', c.description,
        'leadId', c.lead_id,
        'desk', case when c.kind = 'student' then c.student_desk end,
        'unread', (
          select count(*)
          from public.chat_messages msg
          where msg.channel_id = c.id
            and msg.deleted_at is null
            and msg.sender_id is distinct from auth.uid()
            and msg.created_at > coalesce((
              select r.last_read_at from public.chat_reads r
              where r.channel_id = c.id and r.user_id = auth.uid()
            ), '-infinity'::timestamptz)
        ),
        'peerId', case
          when c.kind = 'student' then l.student_user_id
          else (
            select m.user_id from public.chat_channel_members m
            where m.channel_id = c.id and m.user_id is distinct from auth.uid()
            order by m.joined_at
            limit 1
          )
        end,
        'memberRole', case
          when c.kind = 'student' then 'member'
          else (
            select m.member_role from public.chat_channel_members m
            where m.channel_id = c.id and m.user_id = auth.uid()
          )
        end
      ) order by c.kind, c.name)
      from public.chat_channels c
      left join public.leads l on l.id = c.lead_id
      where public.chat_can_read(c.id)
    ), '[]'::jsonb),
    'students', coalesce((
      select jsonb_agg(jsonb_build_object(
        'leadId', l.id,
        'userId', l.student_user_id,
        'name', l.student_name,
        'channelId', c.id,
        'assignedTo', l.assigned_to,
        'desk', own_desk
      ) order by l.student_name)
      from public.leads l
      left join public.chat_channels c on c.lead_id = l.id and c.kind = 'student' and c.student_desk = own_desk
      where (l.student_user_id is not null or c.id is not null)
        and (is_admin or is_hr or l.assigned_to = auth.uid())
    ), '[]'::jsonb),
    'teams', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id,
        'name', t.name,
        'description', t.description,
        'departmentLabel', t.department_label,
        'channelId', t.channel_id,
        'members', coalesce((
          select jsonb_agg(jsonb_build_object('userId', m.user_id, 'role', m.member_role))
          from public.chat_team_members m
          where m.team_id = t.id
        ), '[]'::jsonb)
      ) order by t.name)
      from public.chat_teams t
      where public.chat_on_team(t.id)
    ), '[]'::jsonb),
    'presence', coalesce((
      select jsonb_agg(jsonb_build_object('userId', pr.user_id, 'lastSeenAt', pr.last_seen_at))
      from public.chat_presence pr
      where public.chat_can_see_presence(pr.user_id)
    ), '[]'::jsonb),
    'calls', call_items
  );
end;
$$;

create or replace function public.chat_channel_detail(target uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  channel_row public.chat_channels%rowtype;
  member_items jsonb;
begin
  PERFORM public.require_valid_delegation_request();
  if not public.chat_can_read(target) then
    raise exception 'You cannot open this conversation.';
  end if;
  select * into channel_row from public.chat_channels c where c.id = target;

  if channel_row.kind = 'student' then
    member_items := coalesce((
      select jsonb_agg(jsonb_build_object('userId', person.id, 'role', 'member') order by person.rank)
      from (
        select contact.id, 1 as rank
        from public.chat_desk_contacts(channel_row.lead_id, channel_row.student_desk) contact(id)
        union all
        select l.student_user_id, 2
        from public.leads l
        where l.id = channel_row.lead_id
          and l.student_user_id is not null
          and not public.has_app_role(array['student'])
      ) person
    ), '[]'::jsonb);
  else
    member_items := coalesce((
      select jsonb_agg(jsonb_build_object('userId', m.user_id, 'role', m.member_role) order by m.joined_at)
      from public.chat_channel_members m
      where m.channel_id = target
    ), '[]'::jsonb);
  end if;

  return jsonb_build_object(
    'members', member_items,
    'pins', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', msg.id,
        'body', case when msg.deleted_at is null then left(msg.body, 180) else 'Message removed' end,
        'senderId', public.chat_visible_sender(msg.sender_id),
        'createdAt', msg.created_at
      ) order by pin.pinned_at desc)
      from public.chat_pins pin
      join public.chat_messages msg on msg.id = pin.message_id
      where pin.channel_id = target
    ), '[]'::jsonb)
  );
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
  preview text;
  attach_path text;
  attach_name text;
  attach_mime text;
  attach_size bigint;
  student_id uuid;
  student_label text;
begin
  PERFORM public.require_valid_delegation_request();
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
    if coalesce(attach_mime, '') not in (
      'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf', 'text/plain',
      'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ) then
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

  -- The conversation id is appended to the type so notifications can link back.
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

  for member_id, member_name in
    select p.id, trim(concat_ws(' ', p.first_name, p.last_name))
    from public.chat_channel_members m
    join public.profiles p on p.id = m.user_id
    where m.channel_id = target and m.user_id <> auth.uid()
  loop
    if char_length(member_name) > 2 and position(lower('@' || member_name) in lower(clean)) > 0 then
      perform public.chat_notify(member_id, 'gg_connect_mention:' || target::text, 'You were mentioned', preview);
    end if;
  end loop;

  return created;
end;
$$;

create or replace function public.chat_start_call(target uuid, call_kind text, invitees uuid[])
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  created uuid;
  person uuid;
  invite_count integer;
  caller_name text;
  channel_row public.chat_channels%rowtype;
  lead_row public.leads%rowtype;
  callees uuid[];
begin
  PERFORM public.require_valid_delegation_request();
  select coalesce(nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''), 'A colleague')
  into caller_name
  from public.profiles p
  where p.id = auth.uid();
  if call_kind is null or call_kind not in ('audio', 'video', 'meeting') then
    raise exception 'Choose an audio call, video call, or meeting.';
  end if;
  if not public.chat_can_read(target) then
    raise exception 'You cannot start a call here.';
  end if;
  if exists (
    select 1
    from public.chat_call_participants p
    join public.chat_calls c on c.id = p.call_id
    where p.user_id = auth.uid()
      and p.state in ('joined', 'ringing')
      and c.status in ('ringing', 'active')
      and public.chat_can_read(c.channel_id)
  ) then
    raise exception 'Finish your current call first.';
  end if;

  select * into channel_row from public.chat_channels c where c.id = target;
  invite_count := coalesce(cardinality(invitees), 0);

  if channel_row.kind = 'student' then
    if call_kind not in ('audio', 'video') then
      raise exception 'Student conversations support audio and video calls only.';
    end if;

    -- Hold the lead so a reassignment cannot race this call.
    select * into lead_row from public.leads l where l.id = channel_row.lead_id for share;
    if not public.chat_can_read(target) then
      raise exception 'You cannot start a call here.';
    end if;
    if lead_row.student_user_id is null or not exists (
      select 1 from public.profiles p
      where p.id = lead_row.student_user_id
        and p.role = 'student'
        and p.employment_status in ('active', 'on_leave')
    ) then
      raise exception 'This student does not have an active portal account.';
    end if;

    if lead_row.student_user_id = auth.uid() then
      callees := coalesce(array(
        select contact.id from public.chat_desk_contacts(lead_row.id, channel_row.student_desk) contact(id)
      ), '{}');
      caller_name := coalesce(nullif(trim(lead_row.student_name), ''), caller_name);
    else
      callees := array[lead_row.student_user_id];
    end if;

    if cardinality(callees) = 0 then
      raise exception 'Nobody is available to take this call.';
    end if;
    if invite_count > 0 and exists (
      select 1 from unnest(invitees) requested(id)
      where requested.id is null or not (requested.id = any (callees))
    ) then
      raise exception 'You can only call the contact for this conversation.';
    end if;
    if exists (
      select 1 from public.chat_calls c
      where c.channel_id = target and c.status in ('ringing', 'active')
    ) then
      raise exception 'There is already a call in this conversation.';
    end if;

    insert into public.chat_calls (channel_id, kind, started_by, status)
    values (target, call_kind, auth.uid(), 'ringing')
    returning id into created;
    insert into public.chat_call_participants (call_id, user_id, state, joined_at)
    values (created, auth.uid(), 'joined', now());
    foreach person in array callees loop
      insert into public.chat_call_participants (call_id, user_id, state)
      values (created, person, 'ringing')
      on conflict do nothing;
      perform public.chat_notify(
        person,
        'gg_connect_call:' || target::text,
        caller_name || case when call_kind = 'video' then ' is calling · video' else ' is calling · audio' end,
        'Open GG Connect to accept or decline. Turn on Call sound there if you want a ringtone.'
      );
    end loop;
    return created;
  end if;

  if call_kind in ('audio', 'video') and invite_count <> 1 then
    raise exception 'A direct call needs one other person.';
  end if;
  if call_kind = 'meeting' and (invite_count < 1 or invite_count > 3) then
    raise exception 'Group meetings support up to 4 people until a media server (SFU) is configured.';
  end if;
  insert into public.chat_calls (channel_id, kind, started_by, status)
  values (target, call_kind, auth.uid(), 'ringing')
  returning id into created;
  insert into public.chat_call_participants (call_id, user_id, state, joined_at)
  values (created, auth.uid(), 'joined', now());
  foreach person in array invitees loop
    if person is distinct from auth.uid() and exists (
      select 1 from public.chat_channel_members m
      where m.channel_id = target and m.user_id = person
    ) then
      insert into public.chat_call_participants (call_id, user_id, state)
      values (created, person, 'ringing')
      on conflict do nothing;
      perform public.chat_notify(
        person,
        'gg_connect_call:' || target::text,
        caller_name || case
          when call_kind = 'video' then ' is calling · video'
          when call_kind = 'meeting' then ' invited you to a meeting'
          else ' is calling · audio'
        end,
        'Open GG Connect to accept or decline. Turn on Call sound there if you want a ringtone.'
      );
    end if;
  end loop;
  if (select count(*) from public.chat_call_participants p where p.call_id = created and p.user_id <> auth.uid()) < 1 then
    delete from public.chat_calls where id = created;
    raise exception 'The other person is not in this conversation.';
  end if;
  return created;
end;
$$;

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
  select c.id into channel from public.chat_channels c where c.lead_id = source.lead_id and c.student_desk = 'counsellor';
  if channel is null then
    insert into public.chat_channels (kind, visibility, name, lead_id, created_by)
    select 'student', 'private', l.student_name, l.id, l.created_by
    from public.leads l
    where l.id = source.lead_id
    on conflict (lead_id, student_desk) do nothing;
    select c.id into channel from public.chat_channels c where c.lead_id = source.lead_id and c.student_desk = 'counsellor';
  end if;

  insert into public.chat_messages (channel_id, sender_id, body, created_at, legacy_student_message_id)
  values (channel, source.sender_id, source.body, source.created_at, source.id)
  on conflict (legacy_student_message_id) do nothing;
  get diagnostics copied = row_count;
  return copied;
end;
$$;

create or replace function public.chat_end_calls_on_lead_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  channel uuid;
begin
  PERFORM public.require_valid_delegation_request();
  if new.assigned_to is not distinct from old.assigned_to
    and new.student_user_id is not distinct from old.student_user_id
  then
    return new;
  end if;

  for channel in
    select c.id from public.chat_channels c
    where c.kind = 'student' and c.lead_id = new.id
      and (c.student_desk = 'counsellor' or new.student_user_id is distinct from old.student_user_id)
  loop

  update public.chat_call_participants p
  set state = case when p.state = 'joined' then 'left' else 'missed' end,
      left_at = now()
  from public.chat_calls call_row
  where call_row.id = p.call_id
    and call_row.channel_id = channel
    and call_row.status in ('ringing', 'active')
    and p.state in ('invited', 'ringing', 'joined');

  update public.chat_calls
  set status = case when status = 'ringing' then 'missed' else 'ended' end,
      ended_at = now()
  where channel_id = channel and status in ('ringing', 'active');
  end loop;

  return new;
end;
$$;

notify pgrst, 'reload schema';

commit;
