-- Unified GG Connect, phase 1: student conversations.
-- Each lead has at most one student conversation. Access is resolved live from
-- leads.student_user_id and leads.assigned_to, so reassignment applies at once.

begin;

-- 1) Student conversation kind
alter table public.chat_channels drop constraint if exists chat_channels_kind_check;
alter table public.chat_channels
  add constraint chat_channels_kind_check
  check (kind in ('channel', 'dm', 'group', 'student'));

alter table public.chat_channels
  add column if not exists lead_id uuid references public.leads (id) on delete cascade;

create unique index if not exists chat_channels_lead_id_key
  on public.chat_channels (lead_id);

alter table public.chat_channels drop constraint if exists chat_channels_student_lead_check;
alter table public.chat_channels
  add constraint chat_channels_student_lead_check
  check (
    (kind = 'student' and lead_id is not null and visibility = 'private')
    or (kind <> 'student' and lead_id is null)
  );

-- 2) Current contacts for a student lead
create or replace function public.chat_student_contacts(lead_id uuid)
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  with assignee as (
    select p.id
    from public.leads l
    join public.profiles p on p.id = l.assigned_to
    where l.id = chat_student_contacts.lead_id
      and p.role in ('admin', 'hr_manager', 'staff')
      and p.employment_status in ('active', 'on_leave')
  )
  select contact.id
  from (
    select assignee.id from assignee
    union all
    select p.id
    from public.profiles p
    where p.role = 'admin'
      and p.employment_status = 'active'
      and not exists (select 1 from assignee)
      and exists (select 1 from public.leads l where l.id = chat_student_contacts.lead_id)
  ) contact
  where public.delegation_request_is_valid();
$$;

revoke all on function public.chat_student_contacts(uuid) from public, anon, authenticated;

create or replace function public.chat_student_member(target_lead uuid)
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
          select 1 from public.chat_student_contacts(target_lead) contact(id)
          where contact.id = auth.uid()
        )
      )
    );
$$;

revoke all on function public.chat_student_member(uuid) from public, anon, authenticated;

-- 3) Read and post rules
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
          or (c.kind = 'student' and public.chat_student_member(c.lead_id))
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

create or replace function public.chat_can_post(target uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.delegation_request_is_valid()
    and public.chat_can_read(target)
    and (
      public.has_app_role(array['admin'])
      or exists (
        select 1 from public.chat_channels c
        where c.id = target and c.kind = 'student'
      )
      or (
        exists (
          select 1 from public.chat_channels c
          where c.id = target and c.kind = 'channel' and c.visibility = 'announcement'
        )
        and exists (
          select 1 from public.chat_channel_members m
          where m.channel_id = target and m.user_id = auth.uid() and m.member_role = 'admin'
        )
      )
      or (
        not exists (
          select 1 from public.chat_channels c
          where c.id = target and c.kind = 'channel' and c.visibility = 'announcement'
        )
        and (
          exists (
            select 1 from public.chat_channel_members m
            where m.channel_id = target and m.user_id = auth.uid()
          )
          or exists (
            select 1 from public.chat_channels c
            where c.id = target and c.kind = 'channel' and c.visibility = 'public'
          )
        )
      )
    );
$$;

-- Student conversations never use stored membership.
create or replace function public.chat_guard_student_membership()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  PERFORM public.require_valid_delegation_request();
  if exists (
    select 1 from public.chat_channels c
    where c.id = new.channel_id and c.kind = 'student'
  ) then
    raise exception 'Student conversation access follows the lead assignment.';
  end if;
  return new;
end;
$$;

revoke all on function public.chat_guard_student_membership() from public, anon, authenticated;

drop trigger if exists chat_guard_student_membership on public.chat_channel_members;
create trigger chat_guard_student_membership
  before insert or update on public.chat_channel_members
  for each row execute function public.chat_guard_student_membership();

-- 4) Open a student conversation on demand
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

  select c.id into channel from public.chat_channels c where c.lead_id = lead_row.id;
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
    select c.id into channel from public.chat_channels c where c.lead_id = lead_row.id;
  end;
  return channel;
end;
$$;

revoke all on function public.chat_open_student_channel(uuid) from public, anon;
grant execute on function public.chat_open_student_channel(uuid) to authenticated;

-- 5) Presence and per-user rows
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
            where l.student_user_id = person and l.assigned_to = auth.uid()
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
            )
        )
      )
    );
$$;

revoke all on function public.chat_can_see_presence(uuid) from public, anon;
grant execute on function public.chat_can_see_presence(uuid) to authenticated;

create or replace function public.chat_is_linked_student()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.delegation_request_is_valid()
    and public.has_app_role(array['student'])
    and exists (select 1 from public.leads l where l.student_user_id = auth.uid());
$$;

revoke all on function public.chat_is_linked_student() from public, anon;
grant execute on function public.chat_is_linked_student() to authenticated;

drop policy if exists chat_presence_select on public.chat_presence;
create policy chat_presence_select on public.chat_presence
  for select to authenticated
  using (public.chat_can_see_presence(user_id));

drop policy if exists chat_presence_write on public.chat_presence;
create policy chat_presence_write on public.chat_presence
  for all to authenticated
  using (user_id = auth.uid() and public.chat_can_see_presence(user_id))
  with check (
    user_id = auth.uid()
    and (
      public.has_app_role(array['admin', 'hr_manager', 'staff'])
      or public.chat_is_linked_student()
    )
  );

drop policy if exists chat_reads_write on public.chat_reads;
create policy chat_reads_write on public.chat_reads
  for all to authenticated
  using (user_id = auth.uid() and public.chat_can_read(channel_id))
  with check (user_id = auth.uid() and public.chat_can_read(channel_id));

drop policy if exists chat_typing_write on public.chat_typing;
create policy chat_typing_write on public.chat_typing
  for all to authenticated
  using (user_id = auth.uid() and public.chat_can_read(channel_id))
  with check (user_id = auth.uid() and public.chat_can_post(channel_id));

drop policy if exists chat_message_reactions_delete on public.chat_message_reactions;
create policy chat_message_reactions_delete on public.chat_message_reactions
  for delete to authenticated
  using (
    user_id = auth.uid()
    and exists (
      select 1 from public.chat_messages m
      where m.id = message_id and public.chat_can_read(m.channel_id)
    )
  );

drop policy if exists gg_connect_files_delete on storage.objects;
create policy gg_connect_files_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'gg-connect-files'
    and split_part(name, '/', 2) = auth.uid()::text
    and public.chat_can_post(public.chat_path_channel(name))
  );

-- 6) Notifications
create or replace function public.chat_notify(recipient uuid, kind text, notice_title text, notice_body text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  PERFORM public.require_valid_delegation_request();
  if recipient is null or recipient = auth.uid() then
    return;
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = recipient
      and p.employment_status in ('active', 'on_leave')
      and (
        p.role in ('admin', 'hr_manager', 'staff')
        or (
          p.role = 'student'
          and exists (select 1 from public.leads l where l.student_user_id = p.id)
        )
      )
  ) then
    return;
  end if;
  if exists (
    select 1 from public.notifications n
    where n.user_id = recipient
      and n.notification_type = kind
      and n.title = notice_title
      and n.read_at is null
      and n.created_at > now() - interval '2 minutes'
  ) then
    return;
  end if;
  insert into public.notifications (user_id, created_by, notification_type, title, body)
  values (recipient, auth.uid(), kind, left(notice_title, 140), left(notice_body, 500));
end;
$$;

revoke all on function public.chat_notify(uuid, text, text, text) from public, anon, authenticated;

-- 7) Bootstrap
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
  own_lead uuid;
  contacts uuid[];
  call_items jsonb;
begin
  PERFORM public.require_valid_delegation_request();
  is_student := public.has_app_role(array['student']);
  is_admin := public.has_app_role(array['admin']);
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
    contacts := coalesce(array(select contact.id from public.chat_student_contacts(own_lead) contact(id)), '{}');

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
          'peerId', case when cardinality(contacts) = 1 then contacts[1] else null end,
          'memberRole', 'member'
        ))
        from public.chat_channels c
        where c.kind = 'student' and c.lead_id = own_lead and public.chat_can_read(c.id)
      ), '[]'::jsonb),
      'students', coalesce((
        select jsonb_agg(jsonb_build_object(
          'leadId', l.id,
          'userId', l.student_user_id,
          'name', l.student_name,
          'channelId', (select c.id from public.chat_channels c where c.lead_id = l.id)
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
        'assignedTo', l.assigned_to
      ) order by l.student_name)
      from public.leads l
      left join public.chat_channels c on c.lead_id = l.id and c.kind = 'student'
      where (l.student_user_id is not null or c.id is not null)
        and (is_admin or l.assigned_to = auth.uid())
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

-- 8) Messages and detail
-- Students only learn the identity of themselves and their current contacts.
create or replace function public.chat_visible_sender(sender uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select case
    when not public.delegation_request_is_valid() then null
    when sender = auth.uid() then sender
    when not public.has_app_role(array['student']) then sender
    when public.chat_can_see_presence(sender) then sender
    else null
  end;
$$;

revoke all on function public.chat_visible_sender(uuid) from public, anon, authenticated;

create or replace function public.chat_messages(target uuid, before timestamptz default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  PERFORM public.require_valid_delegation_request();
  if not public.chat_can_read(target) then
    raise exception 'You cannot open this conversation.';
  end if;
  return coalesce((
    select jsonb_agg(item order by created_at)
    from (
      select m.created_at, jsonb_build_object(
        'id', m.id,
        'channelId', m.channel_id,
        'senderId', public.chat_visible_sender(m.sender_id),
        'body', case when m.deleted_at is null then m.body else '' end,
        'replyTo', m.reply_to,
        'editedAt', m.edited_at,
        'deletedAt', m.deleted_at,
        'createdAt', m.created_at,
        'reactions', coalesce((
          select jsonb_agg(jsonb_build_object('emoji', r.emoji, 'userId', public.chat_visible_sender(r.user_id)))
          from public.chat_message_reactions r
          where r.message_id = m.id
        ), '[]'::jsonb),
        'attachments', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', a.id, 'name', a.file_name, 'mime', a.mime_type, 'path', a.storage_path
          ))
          from public.chat_message_attachments a
          where a.message_id = m.id
        ), '[]'::jsonb)
      ) as item
      from public.chat_messages m
      where m.channel_id = target
        and (before is null or m.created_at < before)
      order by m.created_at desc
      limit 40
    ) page
  ), '[]'::jsonb);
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
        from public.chat_student_contacts(channel_row.lead_id) contact(id)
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

create or replace function public.chat_search(query text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  needle text;
begin
  PERFORM public.require_valid_delegation_request();
  if not public.has_app_role(array['admin', 'hr_manager', 'staff', 'student']) then
    raise exception 'You cannot use GG Connect.';
  end if;
  needle := trim(coalesce(query, ''));
  if char_length(needle) < 2 then
    return '[]'::jsonb;
  end if;
  needle := regexp_replace(needle, '([%_\\])', '\\\1', 'g');
  return coalesce((
    select jsonb_agg(item order by created_at desc)
    from (
      select m.created_at, jsonb_build_object(
        'id', m.id,
        'channelId', m.channel_id,
        'senderId', public.chat_visible_sender(m.sender_id),
        'body', left(m.body, 180),
        'createdAt', m.created_at
      ) as item
      from public.chat_messages m
      where m.deleted_at is null
        and m.body ilike '%' || needle || '%' escape '\'
        and public.chat_can_read(m.channel_id)
      order by m.created_at desc
      limit 30
    ) found
  ), '[]'::jsonb);
end;
$$;

-- 9) Sending, editing, and deleting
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
      for member_id in select contact.id from public.chat_student_contacts(channel_row.lead_id) contact(id) loop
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
        'New message from Global Guidance',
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

create or replace function public.chat_edit_message(message uuid, content text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  clean text;
begin
  PERFORM public.require_valid_delegation_request();
  clean := trim(coalesce(content, ''));
  if clean = '' or char_length(clean) > 4000 then
    raise exception 'Write a message under 4000 characters.';
  end if;
  update public.chat_messages
  set body = clean, edited_at = now()
  where id = message
    and sender_id = auth.uid()
    and deleted_at is null
    and public.chat_can_post(channel_id);
  if not found then
    raise exception 'You can only edit your own message.';
  end if;
end;
$$;

create or replace function public.chat_delete_message(message uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  PERFORM public.require_valid_delegation_request();
  update public.chat_messages
  set deleted_at = now(), body = ''
  where id = message
    and deleted_at is null
    and public.chat_can_read(channel_id)
    and (
      sender_id = auth.uid()
      or public.has_app_role(array['admin'])
    );
  if not found then
    raise exception 'You cannot remove that message.';
  end if;
end;
$$;

-- 10) Membership management
create or replace function public.chat_add_member(target uuid, person uuid, as_admin boolean default false)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  PERFORM public.require_valid_delegation_request();
  if exists (select 1 from public.chat_channels c where c.id = target and c.kind = 'student') then
    raise exception 'Student conversation access follows the lead assignment.';
  end if;
  if not public.chat_can_read(target) or (
    not public.has_app_role(array['admin']) and not exists (
      select 1 from public.chat_channel_members m
      where m.channel_id = target and m.user_id = auth.uid() and m.member_role = 'admin'
    )
  ) then
    raise exception 'Only a channel admin can add members.';
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = person and p.role in ('admin', 'hr_manager', 'staff')
      and p.employment_status in ('active', 'on_leave')
  ) then
    raise exception 'That person is not an active employee.';
  end if;
  insert into public.chat_channel_members (channel_id, user_id, member_role)
  values (target, person, case when as_admin then 'admin' else 'member' end)
  on conflict (channel_id, user_id) do update
    set member_role = excluded.member_role;
end;
$$;

create or replace function public.chat_remove_member(target uuid, person uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  PERFORM public.require_valid_delegation_request();
  if exists (select 1 from public.chat_channels c where c.id = target and c.kind = 'student') then
    raise exception 'Student conversation access follows the lead assignment.';
  end if;
  if not public.chat_can_read(target) or (
    not public.has_app_role(array['admin']) and not exists (
      select 1 from public.chat_channel_members m
      where m.channel_id = target and m.user_id = auth.uid() and m.member_role = 'admin'
    )
  ) then
    raise exception 'Only a channel admin can remove members.';
  end if;
  delete from public.chat_channel_members
  where channel_id = target and user_id = person;
end;
$$;

-- 11) Lead link and reassignment guards
create or replace function public.guard_lead_student_link()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  PERFORM public.require_valid_delegation_request();
  if (tg_op = 'INSERT' and new.student_user_id is not null)
    or (tg_op = 'UPDATE' and new.student_user_id is distinct from old.student_user_id)
  then
    if exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role in ('staff', 'hr_manager')
    ) then
      raise exception using
        errcode = '42501',
        message = 'Student portal accounts can only be linked through the invite flow.';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.guard_lead_student_link() from public, anon, authenticated;

drop trigger if exists b_leads_guard_student_link on public.leads;
create trigger b_leads_guard_student_link
  before insert or update of student_user_id on public.leads
  for each row execute function public.guard_lead_student_link();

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

  select c.id into channel from public.chat_channels c
  where c.kind = 'student' and c.lead_id = new.id;
  if channel is null then
    return new;
  end if;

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

  return new;
end;
$$;

revoke all on function public.chat_end_calls_on_lead_change() from public, anon, authenticated;

drop trigger if exists leads_end_student_calls on public.leads;
create trigger leads_end_student_calls
  after update of assigned_to, student_user_id on public.leads
  for each row execute function public.chat_end_calls_on_lead_change();

notify pgrst, 'reload schema';

commit;
