-- Names the caller on incoming and missed GG Connect notifications.
-- Safe to run after 20261218140000_gg_connect.sql. Function arguments are unchanged.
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

notify pgrst, 'reload schema';

