-- GG Connect: channels, direct messages, teams, and call signalling.
-- Media (audio/video) is not stored. Microphone, camera, and screen share stay in the browser.
--
-- Rollback (run only if you need to remove GG Connect):
--   drop publication tables manually if added, then:
--   drop function if exists public.chat_notify(uuid, text, text, text);
--   drop function if exists public.chat_add_team_department(uuid);
--   drop function if exists public.chat_create_suggested_teams();
--   drop function if exists public.chat_team_channel(uuid);
--   drop function if exists public.chat_remove_team_member(uuid, uuid);
--   drop function if exists public.chat_add_team_member(uuid, uuid, boolean);
--   drop function if exists public.chat_delete_team(uuid);
--   drop function if exists public.chat_update_team(uuid, text, text);
--   drop function if exists public.chat_create_team(text, text);
--   drop function if exists public.chat_end_call(uuid, boolean);
--   drop function if exists public.chat_respond_call(uuid, boolean);
--   drop function if exists public.chat_start_call(uuid, text, uuid[]);
--   drop function if exists public.chat_sync_defaults();
--   drop function if exists public.chat_sync_channel(uuid);
--   drop function if exists public.chat_pin_message(uuid, boolean);
--   drop function if exists public.chat_remove_member(uuid, uuid);
--   drop function if exists public.chat_add_member(uuid, uuid, boolean);
--   drop function if exists public.chat_archive_channel(uuid);
--   drop function if exists public.chat_update_channel(uuid, text, text, text, text);
--   drop function if exists public.chat_create_channel(text, text, text, text);
--   drop function if exists public.chat_mark_read(uuid);
--   drop function if exists public.chat_join_channel(uuid);
--   drop function if exists public.chat_create_group(text, uuid[]);
--   drop function if exists public.chat_open_dm(uuid);
--   drop function if exists public.chat_delete_message(uuid);
--   drop function if exists public.chat_edit_message(uuid, text);
--   drop function if exists public.chat_send_message(uuid, text, uuid, jsonb);
--   drop function if exists public.chat_search(text);
--   drop function if exists public.chat_channel_detail(uuid);
--   drop function if exists public.chat_messages(uuid, timestamptz);
--   drop function if exists public.chat_bootstrap();
--   drop function if exists public.chat_person_matches(text, uuid);
--   drop function if exists public.chat_path_channel(text);
--   drop function if exists public.chat_can_post(uuid);
--   drop function if exists public.chat_can_read(uuid);
--   drop table if exists public.chat_signals, public.chat_call_participants, public.chat_calls,
--     public.chat_typing, public.chat_presence, public.chat_pins, public.chat_reads,
--     public.chat_message_reactions, public.chat_message_attachments, public.chat_messages,
--     public.chat_team_members, public.chat_teams, public.chat_channel_members, public.chat_channels;

create table if not exists public.chat_channels (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'channel' check (kind in ('channel', 'dm', 'group')),
  visibility text not null default 'public' check (visibility in ('public', 'private', 'announcement')),
  slug text,
  name text,
  description text,
  created_by uuid references public.profiles (id) on delete set null,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists chat_channels_slug_key
  on public.chat_channels (slug)
  where slug is not null;

create table if not exists public.chat_channel_members (
  channel_id uuid not null references public.chat_channels (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  member_role text not null default 'member' check (member_role in ('member', 'admin')),
  joined_at timestamptz not null default now(),
  primary key (channel_id, user_id)
);

create index if not exists chat_channel_members_user_idx
  on public.chat_channel_members (user_id);

create table if not exists public.chat_teams (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  department_label text,
  channel_id uuid references public.chat_channels (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.chat_team_members (
  team_id uuid not null references public.chat_teams (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  member_role text not null default 'member' check (member_role in ('member', 'leader')),
  joined_at timestamptz not null default now(),
  primary key (team_id, user_id)
);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references public.chat_channels (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  body text not null,
  reply_to uuid references public.chat_messages (id) on delete set null,
  edited_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists chat_messages_channel_created_idx
  on public.chat_messages (channel_id, created_at desc);

create table if not exists public.chat_message_attachments (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.chat_messages (id) on delete cascade,
  storage_path text not null,
  file_name text not null,
  mime_type text,
  size_bytes bigint,
  created_at timestamptz not null default now()
);

create table if not exists public.chat_message_reactions (
  message_id uuid not null references public.chat_messages (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id, emoji)
);

create table if not exists public.chat_reads (
  channel_id uuid not null references public.chat_channels (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (channel_id, user_id)
);

create table if not exists public.chat_pins (
  channel_id uuid not null references public.chat_channels (id) on delete cascade,
  message_id uuid not null references public.chat_messages (id) on delete cascade,
  pinned_by uuid references public.profiles (id) on delete set null,
  pinned_at timestamptz not null default now(),
  primary key (channel_id, message_id)
);

create table if not exists public.chat_presence (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  last_seen_at timestamptz not null default now()
);

create table if not exists public.chat_typing (
  channel_id uuid not null references public.chat_channels (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  updated_at timestamptz not null default now(),
  primary key (channel_id, user_id)
);

create table if not exists public.chat_calls (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references public.chat_channels (id) on delete cascade,
  kind text not null check (kind in ('audio', 'video', 'meeting')),
  started_by uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'ringing' check (status in ('ringing', 'active', 'ended', 'missed', 'declined')),
  started_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists chat_calls_channel_created_idx
  on public.chat_calls (channel_id, created_at desc);

create table if not exists public.chat_call_participants (
  call_id uuid not null references public.chat_calls (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  state text not null check (state in ('invited', 'ringing', 'joined', 'declined', 'missed', 'left')),
  joined_at timestamptz,
  left_at timestamptz,
  primary key (call_id, user_id)
);

create index if not exists chat_call_participants_user_idx
  on public.chat_call_participants (user_id, state);

create table if not exists public.chat_signals (
  id uuid primary key default gen_random_uuid(),
  call_id uuid not null references public.chat_calls (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('offer', 'answer', 'ice', 'hangup')),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  check (octet_length(payload::text) < 20000)
);

create index if not exists chat_signals_call_created_idx
  on public.chat_signals (call_id, created_at);

-- Access helpers. security definer so policies do not recurse through RLS.

create or replace function public.chat_can_read(target uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.has_app_role(array['admin', 'hr_manager', 'staff'])
    and exists (
      select 1 from public.chat_channels c
      where c.id = target and c.archived_at is null
    )
    and (
      public.has_app_role(array['admin'])
      or exists (
        select 1 from public.chat_channel_members m
        where m.channel_id = target and m.user_id = auth.uid()
      )
      or exists (
        select 1 from public.chat_channels c
        where c.id = target
          and c.kind = 'channel'
          and c.visibility in ('public', 'announcement')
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
  select public.chat_can_read(target)
    and (
      public.has_app_role(array['admin'])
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

create or replace function public.chat_on_team(target uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.has_app_role(array['admin'])
    or exists (
      select 1 from public.chat_team_members m
      where m.team_id = target and m.user_id = auth.uid()
    );
$$;

create or replace function public.chat_in_call(target uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.chat_call_participants p
    where p.call_id = target and p.user_id = auth.uid()
  );
$$;

create or replace function public.chat_path_channel(object_name text)
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  folder text;
begin
  folder := split_part(object_name, '/', 1);
  if folder ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return folder::uuid;
  end if;
  return null;
end;
$$;

create or replace function public.chat_person_matches(channel_slug text, person uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = person
      and p.role in ('admin', 'hr_manager', 'staff')
      and p.employment_status in ('active', 'on_leave')
      and (
        channel_slug in ('general', 'announcements')
        or (
          channel_slug = 'management'
          and (p.role = 'admin' or p.position_code in ('founder_ceo', 'coo', 'head_bd_visa', 'head_admissions_hr'))
        )
        or (
          channel_slug = 'admissions'
          and (
            p.position_code in ('head_admissions_hr', 'admissions_executive', 'student_counsellor', 'jr_counsellor_tiktok')
            or coalesce(p.department, '') ilike '%admission%'
          )
        )
        or (
          channel_slug = 'bd-visa'
          and (
            p.position_code in ('head_bd_visa', 'bd_executive')
            or coalesce(p.department, '') ilike '%bd%'
            or coalesce(p.department, '') ilike '%visa%'
          )
        )
        or (
          channel_slug = 'marketing'
          and (
            p.position_code in ('marketing_social_lead', 'jr_counsellor_tiktok')
            or coalesce(p.department, '') ilike '%market%'
          )
        )
        or (
          channel_slug = 'engineering'
          and (
            p.position_code = 'software_engineer'
            or coalesce(p.department, '') ilike '%engineer%'
          )
        )
        or (
          channel_slug = 'hr-admin'
          and (
            p.role = 'hr_manager'
            or p.position_code in ('head_admissions_hr', 'comms_coordinator', 'front_desk')
            or coalesce(p.department, '') ilike '%hr%'
            or coalesce(p.department, '') ilike '%admin%'
            or coalesce(p.department, '') ilike '%operation%'
          )
        )
      )
  );
$$;

revoke all on function public.chat_can_read(uuid) from public, anon;
revoke all on function public.chat_can_post(uuid) from public, anon;
revoke all on function public.chat_on_team(uuid) from public, anon;
revoke all on function public.chat_in_call(uuid) from public, anon;
revoke all on function public.chat_path_channel(text) from public, anon;
revoke all on function public.chat_person_matches(text, uuid) from public, anon;
grant execute on function public.chat_can_read(uuid) to authenticated;
grant execute on function public.chat_can_post(uuid) to authenticated;
grant execute on function public.chat_on_team(uuid) to authenticated;
grant execute on function public.chat_in_call(uuid) to authenticated;
grant execute on function public.chat_path_channel(text) to authenticated;
grant execute on function public.chat_person_matches(text, uuid) to authenticated;

alter table public.chat_channels enable row level security;
alter table public.chat_channel_members enable row level security;
alter table public.chat_teams enable row level security;
alter table public.chat_team_members enable row level security;
alter table public.chat_messages enable row level security;
alter table public.chat_message_attachments enable row level security;
alter table public.chat_message_reactions enable row level security;
alter table public.chat_reads enable row level security;
alter table public.chat_pins enable row level security;
alter table public.chat_presence enable row level security;
alter table public.chat_typing enable row level security;
alter table public.chat_calls enable row level security;
alter table public.chat_call_participants enable row level security;
alter table public.chat_signals enable row level security;

drop policy if exists chat_channels_select on public.chat_channels;
create policy chat_channels_select on public.chat_channels
  for select to authenticated
  using (public.chat_can_read(id));

drop policy if exists chat_channel_members_select on public.chat_channel_members;
create policy chat_channel_members_select on public.chat_channel_members
  for select to authenticated
  using (public.chat_can_read(channel_id));

drop policy if exists chat_teams_select on public.chat_teams;
create policy chat_teams_select on public.chat_teams
  for select to authenticated
  using (public.chat_on_team(id));

drop policy if exists chat_team_members_select on public.chat_team_members;
create policy chat_team_members_select on public.chat_team_members
  for select to authenticated
  using (public.chat_on_team(team_id));

drop policy if exists chat_messages_select on public.chat_messages;
create policy chat_messages_select on public.chat_messages
  for select to authenticated
  using (public.chat_can_read(channel_id));

drop policy if exists chat_message_attachments_select on public.chat_message_attachments;
create policy chat_message_attachments_select on public.chat_message_attachments
  for select to authenticated
  using (
    exists (
      select 1 from public.chat_messages m
      where m.id = message_id and public.chat_can_read(m.channel_id)
    )
  );

drop policy if exists chat_message_reactions_select on public.chat_message_reactions;
create policy chat_message_reactions_select on public.chat_message_reactions
  for select to authenticated
  using (
    exists (
      select 1 from public.chat_messages m
      where m.id = message_id and public.chat_can_read(m.channel_id)
    )
  );

drop policy if exists chat_message_reactions_insert on public.chat_message_reactions;
create policy chat_message_reactions_insert on public.chat_message_reactions
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.chat_messages m
      where m.id = message_id and m.deleted_at is null and public.chat_can_post(m.channel_id)
    )
  );

drop policy if exists chat_message_reactions_delete on public.chat_message_reactions;
create policy chat_message_reactions_delete on public.chat_message_reactions
  for delete to authenticated
  using (user_id = auth.uid());

drop policy if exists chat_reads_select on public.chat_reads;
create policy chat_reads_select on public.chat_reads
  for select to authenticated
  using (user_id = auth.uid() and public.chat_can_read(channel_id));

drop policy if exists chat_reads_write on public.chat_reads;
create policy chat_reads_write on public.chat_reads
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.chat_can_read(channel_id));

drop policy if exists chat_pins_select on public.chat_pins;
create policy chat_pins_select on public.chat_pins
  for select to authenticated
  using (public.chat_can_read(channel_id));

drop policy if exists chat_presence_select on public.chat_presence;
create policy chat_presence_select on public.chat_presence
  for select to authenticated
  using (public.has_app_role(array['admin', 'hr_manager', 'staff']));

drop policy if exists chat_presence_write on public.chat_presence;
create policy chat_presence_write on public.chat_presence
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.has_app_role(array['admin', 'hr_manager', 'staff']));

drop policy if exists chat_typing_select on public.chat_typing;
create policy chat_typing_select on public.chat_typing
  for select to authenticated
  using (public.chat_can_read(channel_id));

drop policy if exists chat_typing_write on public.chat_typing;
create policy chat_typing_write on public.chat_typing
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.chat_can_post(channel_id));

drop policy if exists chat_calls_select on public.chat_calls;
create policy chat_calls_select on public.chat_calls
  for select to authenticated
  using (public.chat_in_call(id));

drop policy if exists chat_call_participants_select on public.chat_call_participants;
create policy chat_call_participants_select on public.chat_call_participants
  for select to authenticated
  using (public.chat_in_call(call_id));

drop policy if exists chat_signals_select on public.chat_signals;
create policy chat_signals_select on public.chat_signals
  for select to authenticated
  using (
    public.chat_in_call(call_id)
    and (sender_id = auth.uid() or recipient_id = auth.uid())
  );

drop policy if exists chat_signals_insert on public.chat_signals;
create policy chat_signals_insert on public.chat_signals
  for insert to authenticated
  with check (
    sender_id = auth.uid()
    and public.chat_in_call(call_id)
    and exists (
      select 1 from public.chat_call_participants p
      where p.call_id = chat_signals.call_id and p.user_id = recipient_id
    )
    and exists (
      select 1 from public.chat_calls c
      where c.id = call_id and c.status in ('ringing', 'active')
    )
  );

grant select on public.chat_channels, public.chat_channel_members, public.chat_teams, public.chat_team_members,
  public.chat_messages, public.chat_message_attachments, public.chat_message_reactions, public.chat_reads,
  public.chat_pins, public.chat_presence, public.chat_typing, public.chat_calls, public.chat_call_participants,
  public.chat_signals to authenticated;

grant insert, update, delete on public.chat_message_reactions, public.chat_reads, public.chat_presence, public.chat_typing to authenticated;
grant insert on public.chat_signals to authenticated;
grant all on public.chat_channels, public.chat_channel_members, public.chat_teams, public.chat_team_members,
  public.chat_messages, public.chat_message_attachments, public.chat_message_reactions, public.chat_reads,
  public.chat_pins, public.chat_presence, public.chat_typing, public.chat_calls, public.chat_call_participants,
  public.chat_signals to service_role;

-- Notifications stay inside existing public.notifications. Not granted to clients directly.

drop function if exists public.chat_notify(uuid, text, text, text);

create function public.chat_notify(recipient uuid, kind text, notice_title text, notice_body text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if recipient is null or recipient = auth.uid() then
    return;
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = recipient
      and p.role in ('admin', 'hr_manager', 'staff')
      and p.employment_status in ('active', 'on_leave')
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

create or replace function public.chat_bootstrap()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.has_app_role(array['admin', 'hr_manager', 'staff']) then
    raise exception 'You cannot use GG Connect.';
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
        'name', c.name,
        'description', c.description,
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
        'peerId', (
          select m.user_id from public.chat_channel_members m
          where m.channel_id = c.id and m.user_id is distinct from auth.uid()
          order by m.joined_at
          limit 1
        ),
        'memberRole', (
          select m.member_role from public.chat_channel_members m
          where m.channel_id = c.id and m.user_id = auth.uid()
        )
      ) order by c.kind, c.name)
      from public.chat_channels c
      where public.chat_can_read(c.id)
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
    ), '[]'::jsonb),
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
        order by c.created_at desc
        limit 50
      ) recent
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.chat_messages(target uuid, before timestamptz default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.chat_can_read(target) then
    raise exception 'You cannot open this conversation.';
  end if;
  return coalesce((
    select jsonb_agg(item order by created_at)
    from (
      select m.created_at, jsonb_build_object(
        'id', m.id,
        'channelId', m.channel_id,
        'senderId', m.sender_id,
        'body', case when m.deleted_at is null then m.body else '' end,
        'replyTo', m.reply_to,
        'editedAt', m.edited_at,
        'deletedAt', m.deleted_at,
        'createdAt', m.created_at,
        'reactions', coalesce((
          select jsonb_agg(jsonb_build_object('emoji', r.emoji, 'userId', r.user_id))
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
begin
  if not public.chat_can_read(target) then
    raise exception 'You cannot open this conversation.';
  end if;
  return jsonb_build_object(
    'members', coalesce((
      select jsonb_agg(jsonb_build_object('userId', m.user_id, 'role', m.member_role) order by m.joined_at)
      from public.chat_channel_members m
      where m.channel_id = target
    ), '[]'::jsonb),
    'pins', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', msg.id,
        'body', case when msg.deleted_at is null then left(msg.body, 180) else 'Message removed' end,
        'senderId', msg.sender_id,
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
  if not public.has_app_role(array['admin', 'hr_manager', 'staff']) then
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
        'senderId', m.sender_id,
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
begin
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

  if not exists (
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

  select * into channel_row from public.chat_channels where id = target;
  preview := left(clean, 140);
  if channel_row.kind in ('dm', 'group') or channel_row.visibility = 'announcement' then
    for member_id in
      select m.user_id from public.chat_channel_members m
      where m.channel_id = target and m.user_id <> auth.uid()
    loop
      perform public.chat_notify(
        member_id,
        case when channel_row.kind = 'dm' then 'gg_connect_dm' else 'gg_connect_channel' end,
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
      perform public.chat_notify(member_id, 'gg_connect_mention', 'You were mentioned', preview);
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
  clean := trim(coalesce(content, ''));
  if clean = '' or char_length(clean) > 4000 then
    raise exception 'Write a message under 4000 characters.';
  end if;
  update public.chat_messages
  set body = clean, edited_at = now()
  where id = message and sender_id = auth.uid() and deleted_at is null;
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
  update public.chat_messages
  set deleted_at = now(), body = ''
  where id = message
    and deleted_at is null
    and (
      sender_id = auth.uid()
      or public.has_app_role(array['admin'])
    );
  if not found then
    raise exception 'You cannot remove that message.';
  end if;
end;
$$;

create or replace function public.chat_open_dm(other uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  existing uuid;
  created uuid;
begin
  if not public.has_app_role(array['admin', 'hr_manager', 'staff']) then
    raise exception 'You cannot use GG Connect.';
  end if;
  if other = auth.uid() then
    raise exception 'Choose another person.';
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = other
      and p.role in ('admin', 'hr_manager', 'staff')
      and p.employment_status in ('active', 'on_leave')
  ) then
    raise exception 'That person is not an active employee.';
  end if;
  select c.id into existing
  from public.chat_channels c
  where c.kind = 'dm' and c.archived_at is null
    and exists (
      select 1 from public.chat_channel_members m
      where m.channel_id = c.id and m.user_id = auth.uid()
    )
    and exists (
      select 1 from public.chat_channel_members m
      where m.channel_id = c.id and m.user_id = other
    )
    and (select count(*) from public.chat_channel_members m where m.channel_id = c.id) = 2
  limit 1;
  if existing is not null then
    return existing;
  end if;
  insert into public.chat_channels (kind, visibility, name, created_by)
  values ('dm', 'private', 'Direct message', auth.uid())
  returning id into created;
  insert into public.chat_channel_members (channel_id, user_id, member_role)
  values (created, auth.uid(), 'admin'), (created, other, 'member');
  return created;
end;
$$;

create or replace function public.chat_create_group(title text, members uuid[])
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  created uuid;
  person uuid;
  clean text;
begin
  if not public.has_app_role(array['admin', 'hr_manager', 'staff']) then
    raise exception 'You cannot use GG Connect.';
  end if;
  clean := trim(coalesce(title, ''));
  if char_length(clean) < 2 or char_length(clean) > 80 then
    raise exception 'Give the group a name.';
  end if;
  if members is null or coalesce(array_length(members, 1), 0) < 1 then
    raise exception 'Add at least one other person.';
  end if;
  insert into public.chat_channels (kind, visibility, name, created_by)
  values ('group', 'private', clean, auth.uid())
  returning id into created;
  insert into public.chat_channel_members (channel_id, user_id, member_role)
  values (created, auth.uid(), 'admin');
  foreach person in array members loop
    if person is distinct from auth.uid() and exists (
      select 1 from public.profiles p
      where p.id = person
        and p.role in ('admin', 'hr_manager', 'staff')
        and p.employment_status in ('active', 'on_leave')
    ) then
      insert into public.chat_channel_members (channel_id, user_id, member_role)
      values (created, person, 'member')
      on conflict do nothing;
    end if;
  end loop;
  return created;
end;
$$;

create or replace function public.chat_join_channel(target uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.chat_channels c
    where c.id = target and c.kind = 'channel' and c.visibility = 'public' and c.archived_at is null
  ) then
    raise exception 'Only a public channel can be joined directly.';
  end if;
  if not public.has_app_role(array['admin', 'hr_manager', 'staff']) then
    raise exception 'You cannot use GG Connect.';
  end if;
  insert into public.chat_channel_members (channel_id, user_id, member_role)
  values (target, auth.uid(), 'member')
  on conflict do nothing;
end;
$$;

create or replace function public.chat_mark_read(target uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.chat_can_read(target) then
    raise exception 'You cannot open this conversation.';
  end if;
  insert into public.chat_reads (channel_id, user_id, last_read_at)
  values (target, auth.uid(), now())
  on conflict (channel_id, user_id) do update set last_read_at = now();
end;
$$;

create or replace function public.chat_create_channel(
  title text,
  channel_slug text,
  channel_visibility text,
  about text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  created uuid;
  clean_slug text;
begin
  if not public.has_app_role(array['admin']) then
    raise exception 'Only an admin can create a channel.';
  end if;
  clean_slug := lower(trim(coalesce(channel_slug, '')));
  if clean_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(clean_slug) > 40 then
    raise exception 'Use a short slug such as admissions-team.';
  end if;
  if channel_visibility not in ('public', 'private', 'announcement') then
    raise exception 'Choose public, private, or announcement.';
  end if;
  if char_length(trim(coalesce(title, ''))) < 2 then
    raise exception 'Give the channel a name.';
  end if;
  insert into public.chat_channels (kind, visibility, slug, name, description, created_by)
  values ('channel', channel_visibility, clean_slug, trim(title), nullif(trim(coalesce(about, '')), ''), auth.uid())
  returning id into created;
  insert into public.chat_channel_members (channel_id, user_id, member_role)
  values (created, auth.uid(), 'admin');
  return created;
end;
$$;

create or replace function public.chat_update_channel(
  target uuid,
  title text,
  channel_slug text,
  channel_visibility text,
  about text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.has_app_role(array['admin']) then
    raise exception 'Only an admin can edit a channel.';
  end if;
  update public.chat_channels
  set name = trim(title),
      slug = case when kind = 'channel' then lower(trim(channel_slug)) else slug end,
      visibility = case when kind = 'channel' then channel_visibility else visibility end,
      description = nullif(trim(coalesce(about, '')), ''),
      updated_at = now()
  where id = target and archived_at is null and kind = 'channel';
  if not found then
    raise exception 'That channel cannot be edited.';
  end if;
end;
$$;

create or replace function public.chat_archive_channel(target uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.has_app_role(array['admin']) then
    raise exception 'Only an admin can delete a channel.';
  end if;
  update public.chat_channels
  set archived_at = now(), updated_at = now()
  where id = target and kind = 'channel' and archived_at is null;
  if not found then
    raise exception 'That channel cannot be deleted.';
  end if;
end;
$$;

create or replace function public.chat_add_member(target uuid, person uuid, as_admin boolean default false)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.has_app_role(array['admin']) and not exists (
    select 1 from public.chat_channel_members m
    where m.channel_id = target and m.user_id = auth.uid() and m.member_role = 'admin'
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
  if not public.has_app_role(array['admin']) and not exists (
    select 1 from public.chat_channel_members m
    where m.channel_id = target and m.user_id = auth.uid() and m.member_role = 'admin'
  ) then
    raise exception 'Only a channel admin can remove members.';
  end if;
  delete from public.chat_channel_members
  where channel_id = target and user_id = person;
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
  select m.channel_id into channel from public.chat_messages m where m.id = message;
  if channel is null or not public.chat_can_read(channel) then
    raise exception 'That message is not available.';
  end if;
  if not public.has_app_role(array['admin']) and not exists (
    select 1 from public.chat_channel_members mem
    where mem.channel_id = channel and mem.user_id = auth.uid() and mem.member_role = 'admin'
  ) then
    raise exception 'Only a channel admin can pin messages.';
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

create or replace function public.chat_sync_channel(target uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  channel_slug text;
  added integer := 0;
  person uuid;
begin
  if not public.has_app_role(array['admin']) then
    raise exception 'Only an admin can update channel access.';
  end if;
  select c.slug into channel_slug from public.chat_channels c
  where c.id = target and c.kind = 'channel' and c.archived_at is null;
  if channel_slug is null then
    raise exception 'This channel has no default access list.';
  end if;
  for person in select p.id from public.profiles p
    where public.chat_person_matches(channel_slug, p.id)
  loop
    insert into public.chat_channel_members (channel_id, user_id, member_role)
    values (
      target,
      person,
      case when exists (
        select 1 from public.profiles p where p.id = person and p.role = 'admin'
      ) then 'admin' else 'member' end
    )
    on conflict do nothing;
    if found then
      added := added + 1;
    end if;
  end loop;
  return added;
end;
$$;

create or replace function public.chat_sync_defaults()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  total integer := 0;
  channel uuid;
  added integer;
begin
  if not public.has_app_role(array['admin']) then
    raise exception 'Only an admin can update channel access.';
  end if;
  for channel in
    select c.id from public.chat_channels c
    where c.kind = 'channel' and c.archived_at is null and c.slug in (
      'general', 'announcements', 'management', 'admissions', 'bd-visa', 'marketing', 'engineering', 'hr-admin'
    )
  loop
    added := public.chat_sync_channel(channel);
    total := total + coalesce(added, 0);
  end loop;
  return total;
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
begin
  select coalesce(nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''), 'A colleague')
  into caller_name
  from public.profiles p
  where p.id = auth.uid();
  if call_kind not in ('audio', 'video', 'meeting') then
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
  ) then
    raise exception 'Finish your current call first.';
  end if;
  invite_count := coalesce(array_length(invitees, 1), 0);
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
        'gg_connect_call',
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

create or replace function public.chat_respond_call(target uuid, accept boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  joined_count integer;
begin
  if not exists (
    select 1 from public.chat_call_participants p
    where p.call_id = target and p.user_id = auth.uid() and p.state = 'ringing'
  ) then
    raise exception 'There is no incoming call to answer.';
  end if;
  if not accept then
    update public.chat_call_participants
    set state = 'declined', left_at = now()
    where call_id = target and user_id = auth.uid();
    if not exists (
      select 1 from public.chat_call_participants p
      where p.call_id = target and p.state in ('ringing', 'joined') and p.user_id <> (
        select c.started_by from public.chat_calls c where c.id = target
      )
    ) then
      update public.chat_calls set status = 'declined', ended_at = now() where id = target and status = 'ringing';
    end if;
    return;
  end if;
  select count(*) into joined_count
  from public.chat_call_participants p
  where p.call_id = target and p.state = 'joined';
  if joined_count >= 4 then
    raise exception 'This meeting is limited to 4 people until a media server (SFU) is configured.';
  end if;
  update public.chat_call_participants
  set state = 'joined', joined_at = now()
  where call_id = target and user_id = auth.uid();
  update public.chat_calls
  set status = 'active', started_at = coalesce(started_at, now())
  where id = target and status in ('ringing', 'active');
end;
$$;

create or replace function public.chat_end_call(target uuid, everyone boolean default false)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  call_kind text;
  person uuid;
  caller_name text;
begin
  if not public.chat_in_call(target) then
    raise exception 'You are not in this call.';
  end if;
  select c.kind into call_kind from public.chat_calls c where c.id = target and c.status in ('ringing', 'active');
  if call_kind is null then
    return;
  end if;
  if everyone or call_kind <> 'meeting' then
    update public.chat_call_participants
    set state = 'missed', left_at = now()
    where call_id = target and state in ('ringing', 'invited');
    update public.chat_call_participants
    set state = 'left', left_at = now()
    where call_id = target and state = 'joined';
    update public.chat_calls
    set status = case
        when exists (
          select 1 from public.chat_call_participants p
          where p.call_id = target and p.state = 'missed'
        ) and not exists (
          select 1 from public.chat_call_participants p
          where p.call_id = target and p.joined_at is not null and p.user_id <> (
            select c.started_by from public.chat_calls c where c.id = target
          )
        ) then 'missed'
        else 'ended'
      end,
      ended_at = now()
    where id = target;
    select coalesce(nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''), 'A colleague')
    into caller_name
    from public.chat_calls c
    join public.profiles p on p.id = c.started_by
    where c.id = target;
    for person in
      select p.user_id from public.chat_call_participants p
      where p.call_id = target and p.state = 'missed' and p.user_id <> auth.uid()
    loop
      perform public.chat_notify(
        person,
        'gg_connect_missed',
        'Missed call from ' || coalesce(caller_name, 'a colleague'),
        case
          when call_kind = 'video' then 'You missed a video call. Open GG Connect to call back.'
          when call_kind = 'meeting' then 'You missed a meeting invitation.'
          else 'You missed an audio call. Open GG Connect to call back.'
        end
      );
    end loop;
    return;
  end if;

  update public.chat_call_participants
  set state = 'left', left_at = now()
  where call_id = target and user_id = auth.uid() and state = 'joined';
  if not exists (
    select 1 from public.chat_call_participants p
    where p.call_id = target and p.state = 'joined'
  ) then
    update public.chat_call_participants
    set state = 'missed', left_at = now()
    where call_id = target and state in ('ringing', 'invited');
    update public.chat_calls set status = 'ended', ended_at = now() where id = target;
  end if;
end;
$$;

create or replace function public.chat_create_team(title text, about text, department text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  created uuid;
begin
  if not public.has_app_role(array['admin']) then
    raise exception 'Only an admin can create a team.';
  end if;
  if char_length(trim(coalesce(title, ''))) < 2 then
    raise exception 'Give the team a name.';
  end if;
  insert into public.chat_teams (name, description, department_label, created_by)
  values (trim(title), nullif(trim(coalesce(about, '')), ''), nullif(trim(coalesce(department, '')), ''), auth.uid())
  returning id into created;
  insert into public.chat_team_members (team_id, user_id, member_role)
  values (created, auth.uid(), 'leader');
  return created;
end;
$$;

create or replace function public.chat_update_team(target uuid, title text, about text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.has_app_role(array['admin']) then
    raise exception 'Only an admin can edit a team.';
  end if;
  update public.chat_teams
  set name = trim(title), description = nullif(trim(coalesce(about, '')), ''), updated_at = now()
  where id = target;
  if not found then
    raise exception 'That team was not found.';
  end if;
end;
$$;

create or replace function public.chat_delete_team(target uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.has_app_role(array['admin']) then
    raise exception 'Only an admin can delete a team.';
  end if;
  delete from public.chat_teams where id = target;
end;
$$;

create or replace function public.chat_add_team_member(target uuid, person uuid, as_leader boolean default false)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.has_app_role(array['admin']) then
    raise exception 'Only an admin can change a team.';
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = person and p.role in ('admin', 'hr_manager', 'staff')
      and p.employment_status in ('active', 'on_leave')
  ) then
    raise exception 'That person is not an active employee.';
  end if;
  insert into public.chat_team_members (team_id, user_id, member_role)
  values (target, person, case when as_leader then 'leader' else 'member' end)
  on conflict (team_id, user_id) do update set member_role = excluded.member_role;
end;
$$;

create or replace function public.chat_remove_team_member(target uuid, person uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.has_app_role(array['admin']) then
    raise exception 'Only an admin can change a team.';
  end if;
  delete from public.chat_team_members where team_id = target and user_id = person;
end;
$$;

create or replace function public.chat_team_channel(target uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  existing uuid;
  created uuid;
  team_name text;
  person uuid;
begin
  if not public.chat_on_team(target) then
    raise exception 'You cannot open this team.';
  end if;
  if not public.has_app_role(array['admin']) then
    raise exception 'Only an admin can create the team channel.';
  end if;
  select t.channel_id, t.name into existing, team_name from public.chat_teams t where t.id = target;
  if existing is not null then
    return existing;
  end if;
  insert into public.chat_channels (kind, visibility, name, description, created_by)
  values ('channel', 'private', team_name, 'Team channel', auth.uid())
  returning id into created;
  insert into public.chat_channel_members (channel_id, user_id, member_role)
  select created, m.user_id, case when m.member_role = 'leader' then 'admin' else 'member' end
  from public.chat_team_members m
  where m.team_id = target;
  update public.chat_teams set channel_id = created, updated_at = now() where id = target;
  return created;
end;
$$;

create or replace function public.chat_create_suggested_teams()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  added integer := 0;
  spec record;
begin
  if not public.has_app_role(array['admin']) then
    raise exception 'Only an admin can create teams.';
  end if;
  for spec in
    select * from (values
      ('Management Team', 'Executive'),
      ('Admissions Team', 'Admissions'),
      ('BD & Visa Team', 'BD & Visa'),
      ('Marketing Team', 'Marketing'),
      ('HR & Admin Team', 'HR & Admin'),
      ('Engineering Team', 'Engineering')
    ) as t(name, department)
  loop
    if not exists (select 1 from public.chat_teams existing where lower(existing.name) = lower(spec.name)) then
      insert into public.chat_teams (name, description, department_label, created_by)
      values (spec.name, 'Suggested team', spec.department, auth.uid());
      insert into public.chat_team_members (team_id, user_id, member_role)
      select id, auth.uid(), 'leader' from public.chat_teams where name = spec.name order by created_at desc limit 1;
      added := added + 1;
    end if;
  end loop;
  return added;
end;
$$;

create or replace function public.chat_add_team_department(target uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  label text;
  added integer := 0;
  person uuid;
begin
  if not public.has_app_role(array['admin']) then
    raise exception 'Only an admin can change a team.';
  end if;
  select t.department_label into label from public.chat_teams t where t.id = target;
  if label is null or trim(label) = '' then
    raise exception 'This team has no department to match.';
  end if;
  for person in
    select p.id from public.profiles p
    where p.role in ('admin', 'hr_manager', 'staff')
      and p.employment_status in ('active', 'on_leave')
      and (
        coalesce(p.department, '') ilike '%' || label || '%'
        or (label = 'Engineering' and p.position_code = 'software_engineer')
        or (label = 'BD & Visa' and p.position_code in ('head_bd_visa', 'bd_executive'))
        or (label = 'Admissions' and p.position_code in ('head_admissions_hr', 'admissions_executive', 'student_counsellor', 'jr_counsellor_tiktok'))
        or (label = 'Marketing' and p.position_code in ('marketing_social_lead', 'jr_counsellor_tiktok'))
        or (label = 'HR & Admin' and (p.role = 'hr_manager' or p.position_code in ('comms_coordinator', 'front_desk', 'head_admissions_hr')))
        or (label = 'Executive' and (p.role = 'admin' or p.position_code in ('founder_ceo', 'coo')))
      )
  loop
    insert into public.chat_team_members (team_id, user_id, member_role)
    values (target, person, 'member')
    on conflict do nothing;
    if found then
      added := added + 1;
    end if;
  end loop;
  return added;
end;
$$;

revoke all on function public.chat_bootstrap() from public, anon;
revoke all on function public.chat_messages(uuid, timestamptz) from public, anon;
revoke all on function public.chat_channel_detail(uuid) from public, anon;
revoke all on function public.chat_search(text) from public, anon;
revoke all on function public.chat_send_message(uuid, text, uuid, jsonb) from public, anon;
revoke all on function public.chat_edit_message(uuid, text) from public, anon;
revoke all on function public.chat_delete_message(uuid) from public, anon;
revoke all on function public.chat_open_dm(uuid) from public, anon;
revoke all on function public.chat_create_group(text, uuid[]) from public, anon;
revoke all on function public.chat_join_channel(uuid) from public, anon;
revoke all on function public.chat_mark_read(uuid) from public, anon;
revoke all on function public.chat_create_channel(text, text, text, text) from public, anon;
revoke all on function public.chat_update_channel(uuid, text, text, text, text) from public, anon;
revoke all on function public.chat_archive_channel(uuid) from public, anon;
revoke all on function public.chat_add_member(uuid, uuid, boolean) from public, anon;
revoke all on function public.chat_remove_member(uuid, uuid) from public, anon;
revoke all on function public.chat_pin_message(uuid, boolean) from public, anon;
revoke all on function public.chat_sync_channel(uuid) from public, anon;
revoke all on function public.chat_sync_defaults() from public, anon;
revoke all on function public.chat_start_call(uuid, text, uuid[]) from public, anon;
revoke all on function public.chat_respond_call(uuid, boolean) from public, anon;
revoke all on function public.chat_end_call(uuid, boolean) from public, anon;
revoke all on function public.chat_create_team(text, text, text) from public, anon;
revoke all on function public.chat_update_team(uuid, text, text) from public, anon;
revoke all on function public.chat_delete_team(uuid) from public, anon;
revoke all on function public.chat_add_team_member(uuid, uuid, boolean) from public, anon;
revoke all on function public.chat_remove_team_member(uuid, uuid) from public, anon;
revoke all on function public.chat_team_channel(uuid) from public, anon;
revoke all on function public.chat_create_suggested_teams() from public, anon;
revoke all on function public.chat_add_team_department(uuid) from public, anon;

grant execute on function public.chat_bootstrap() to authenticated;
grant execute on function public.chat_messages(uuid, timestamptz) to authenticated;
grant execute on function public.chat_channel_detail(uuid) to authenticated;
grant execute on function public.chat_search(text) to authenticated;
grant execute on function public.chat_send_message(uuid, text, uuid, jsonb) to authenticated;
grant execute on function public.chat_edit_message(uuid, text) to authenticated;
grant execute on function public.chat_delete_message(uuid) to authenticated;
grant execute on function public.chat_open_dm(uuid) to authenticated;
grant execute on function public.chat_create_group(text, uuid[]) to authenticated;
grant execute on function public.chat_join_channel(uuid) to authenticated;
grant execute on function public.chat_mark_read(uuid) to authenticated;
grant execute on function public.chat_create_channel(text, text, text, text) to authenticated;
grant execute on function public.chat_update_channel(uuid, text, text, text, text) to authenticated;
grant execute on function public.chat_archive_channel(uuid) to authenticated;
grant execute on function public.chat_add_member(uuid, uuid, boolean) to authenticated;
grant execute on function public.chat_remove_member(uuid, uuid) to authenticated;
grant execute on function public.chat_pin_message(uuid, boolean) to authenticated;
grant execute on function public.chat_sync_channel(uuid) to authenticated;
grant execute on function public.chat_sync_defaults() to authenticated;
grant execute on function public.chat_start_call(uuid, text, uuid[]) to authenticated;
grant execute on function public.chat_respond_call(uuid, boolean) to authenticated;
grant execute on function public.chat_end_call(uuid, boolean) to authenticated;
grant execute on function public.chat_create_team(text, text, text) to authenticated;
grant execute on function public.chat_update_team(uuid, text, text) to authenticated;
grant execute on function public.chat_delete_team(uuid) to authenticated;
grant execute on function public.chat_add_team_member(uuid, uuid, boolean) to authenticated;
grant execute on function public.chat_remove_team_member(uuid, uuid) to authenticated;
grant execute on function public.chat_team_channel(uuid) to authenticated;
grant execute on function public.chat_create_suggested_teams() to authenticated;
grant execute on function public.chat_add_team_department(uuid) to authenticated;

insert into public.chat_channels (kind, visibility, slug, name, description)
values
  ('channel', 'public', 'general', 'general', 'Company-wide conversation'),
  ('channel', 'announcement', 'announcements', 'announcements', 'Announcements from channel admins'),
  ('channel', 'private', 'management', 'management', 'Management conversation'),
  ('channel', 'private', 'admissions', 'admissions', 'Admissions conversation'),
  ('channel', 'private', 'bd-visa', 'bd-visa', 'BD and visa conversation'),
  ('channel', 'private', 'marketing', 'marketing', 'Marketing conversation'),
  ('channel', 'private', 'engineering', 'engineering', 'Engineering conversation'),
  ('channel', 'private', 'hr-admin', 'hr-admin', 'HR and admin conversation')
on conflict (slug) where slug is not null do nothing;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'gg-connect-files',
  'gg-connect-files',
  false,
  10485760,
  array[
    'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf', 'text/plain',
    'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]::text[]
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists gg_connect_files_select on storage.objects;
create policy gg_connect_files_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'gg-connect-files'
    and public.chat_can_read(public.chat_path_channel(name))
  );

drop policy if exists gg_connect_files_insert on storage.objects;
create policy gg_connect_files_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'gg-connect-files'
    and split_part(name, '/', 2) = auth.uid()::text
    and public.chat_can_post(public.chat_path_channel(name))
  );

drop policy if exists gg_connect_files_delete on storage.objects;
create policy gg_connect_files_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'gg-connect-files'
    and split_part(name, '/', 2) = auth.uid()::text
  );

alter table public.chat_messages replica identity full;
alter table public.chat_calls replica identity full;
alter table public.chat_call_participants replica identity full;
alter table public.chat_signals replica identity full;
alter table public.chat_presence replica identity full;
alter table public.chat_typing replica identity full;

do $$
declare
  rel text;
begin
  foreach rel in array array[
    'chat_messages', 'chat_calls', 'chat_call_participants', 'chat_signals', 'chat_presence', 'chat_typing'
  ]
  loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', rel);
    exception
      when duplicate_object then null;
      when undefined_object then null;
      when others then null;
    end;
  end loop;
end $$;

notify pgrst, 'reload schema';
