-- Unified GG Connect, phase 2: student calls.
-- Call access follows the conversation's current access rules.

begin;

create or replace function public.chat_in_call(target uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.delegation_request_is_valid()
    and exists (
      select 1
      from public.chat_call_participants p
      join public.chat_calls c on c.id = p.call_id
      where p.call_id = target
        and p.user_id = auth.uid()
        and public.chat_can_read(c.channel_id)
    );
$$;

-- On student calls only the two people actually in the call exchange signals.
create or replace function public.chat_can_signal(target uuid, recipient uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.delegation_request_is_valid()
    and exists (
      select 1
      from public.chat_calls c
      join public.chat_channels ch on ch.id = c.channel_id
      where c.id = target
        and (
          ch.kind <> 'student'
          or (
            exists (
              select 1 from public.chat_call_participants p
              where p.call_id = c.id and p.user_id = auth.uid() and p.state = 'joined'
            )
            and exists (
              select 1 from public.chat_call_participants p
              where p.call_id = c.id and p.user_id = recipient and p.state = 'joined'
            )
          )
        )
    );
$$;

revoke all on function public.chat_can_signal(uuid, uuid) from public, anon;
grant execute on function public.chat_can_signal(uuid, uuid) to authenticated;

drop policy if exists chat_signals_insert on public.chat_signals;
create policy chat_signals_insert on public.chat_signals
  for insert to authenticated
  with check (
    sender_id = auth.uid()
    and public.chat_in_call(call_id)
    and public.chat_can_signal(call_id, recipient_id)
    and exists (
      select 1 from public.chat_call_participants p
      where p.call_id = chat_signals.call_id and p.user_id = recipient_id
    )
    and exists (
      select 1 from public.chat_calls c
      where c.id = call_id and c.status in ('ringing', 'active')
    )
  );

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
        select contact.id from public.chat_student_contacts(lead_row.id) contact(id)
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

create or replace function public.chat_respond_call(target uuid, accept boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  joined_count integer;
  call_row public.chat_calls%rowtype;
  is_student_call boolean;
begin
  PERFORM public.require_valid_delegation_request();
  if not public.chat_in_call(target) then
    raise exception 'There is no incoming call to answer.';
  end if;

  select * into call_row from public.chat_calls c where c.id = target for update;
  if call_row.status not in ('ringing', 'active') or not exists (
    select 1 from public.chat_call_participants p
    where p.call_id = target and p.user_id = auth.uid() and p.state = 'ringing'
  ) then
    raise exception 'There is no incoming call to answer.';
  end if;
  is_student_call := exists (
    select 1 from public.chat_channels ch where ch.id = call_row.channel_id and ch.kind = 'student'
  );

  if not accept then
    update public.chat_call_participants
    set state = 'declined', left_at = now()
    where call_id = target and user_id = auth.uid();
    if not exists (
      select 1 from public.chat_call_participants p
      where p.call_id = target and p.state in ('ringing', 'joined') and p.user_id <> call_row.started_by
    ) then
      update public.chat_calls set status = 'declined', ended_at = now() where id = target and status = 'ringing';
    end if;
    return;
  end if;

  if is_student_call and call_row.status <> 'ringing' then
    raise exception 'Someone else already answered this call.';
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

  if is_student_call then
    update public.chat_call_participants
    set state = 'left', left_at = now()
    where call_id = target and user_id <> auth.uid() and state in ('invited', 'ringing');
  end if;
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
  call_channel uuid;
  person uuid;
  caller_name text;
begin
  PERFORM public.require_valid_delegation_request();
  if not public.chat_in_call(target) then
    raise exception 'You are not in this call.';
  end if;
  select c.kind, c.channel_id into call_kind, call_channel
  from public.chat_calls c
  where c.id = target and c.status in ('ringing', 'active')
  for update;
  if call_kind is null then
    return;
  end if;
  if exists (select 1 from public.chat_channels ch where ch.id = call_channel and ch.kind = 'student')
    and not exists (
      select 1 from public.chat_call_participants p
      where p.call_id = target and p.user_id = auth.uid() and p.state = 'joined'
    )
  then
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
        'gg_connect_missed:' || call_channel::text,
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

create or replace function public.chat_call_history()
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
        where is_admin or public.chat_in_call(c.id)
        order by c.created_at desc
        limit case when is_admin then 100 else 50 end
      ) recent
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.chat_call_history() from public, anon;
grant execute on function public.chat_call_history() to authenticated;

notify pgrst, 'reload schema';

commit;
