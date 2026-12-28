-- Close abandoned GG Connect calls, including calls left open before heartbeats existed.

begin;

create or replace function public.chat_close_stale_calls()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  stale public.chat_calls%rowtype;
  cutoff timestamptz := now() - interval '150 seconds';
  joined_count integer;
  is_admin boolean;
begin
  PERFORM public.require_valid_delegation_request();
  if auth.uid() is null or not public.has_app_role(array['admin', 'hr_manager', 'staff', 'student']) then
    return;
  end if;
  is_admin := public.has_app_role(array['admin']);
  for stale in
    select c.*
    from public.chat_calls c
    where c.status in ('ringing', 'active')
      and (is_admin or public.chat_can_read(c.channel_id))
    for update of c skip locked
  loop
    update public.chat_call_participants p
    set state = 'left', left_at = coalesce(p.last_seen_at, p.joined_at, stale.created_at)
    where p.call_id = stale.id
      and p.state = 'joined'
      and coalesce(p.last_seen_at, p.joined_at, stale.created_at) < cutoff;

    select count(*) into joined_count
    from public.chat_call_participants p
    where p.call_id = stale.id and p.state = 'joined';

    if joined_count = 0
      or (stale.kind <> 'meeting' and stale.status = 'active' and joined_count < 2)
    then
      update public.chat_call_participants
      set state = case when state = 'joined' then 'left' else 'missed' end,
          left_at = coalesce(last_seen_at, joined_at, stale.created_at)
      where call_id = stale.id and state in ('invited', 'ringing', 'joined');
      update public.chat_calls
      set status = case when started_at is null then 'missed' else 'ended' end,
          ended_at = greatest(
            coalesce(started_at, created_at),
            coalesce((select max(p.left_at) from public.chat_call_participants p where p.call_id = stale.id), now())
          )
      where id = stale.id;
    end if;
  end loop;
end;
$$;

revoke all on function public.chat_close_stale_calls() from public, anon;
grant execute on function public.chat_close_stale_calls() to authenticated;

create or replace function public.chat_call_heartbeat(target uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  call_row public.chat_calls%rowtype;
begin
  PERFORM public.require_valid_delegation_request();
  if not public.chat_in_call(target) then
    return;
  end if;
  select * into call_row from public.chat_calls c where c.id = target for update;
  if call_row.status not in ('ringing', 'active') then
    return;
  end if;
  update public.chat_call_participants
  set last_seen_at = now()
  where call_id = target and user_id = auth.uid() and state = 'joined';

  update public.chat_call_participants
  set state = 'left', left_at = coalesce(last_seen_at, joined_at, call_row.created_at)
  where call_id = target and state = 'joined'
    and coalesce(last_seen_at, joined_at, call_row.created_at) < now() - interval '150 seconds';

  if not exists (select 1 from public.chat_call_participants p where p.call_id = target and p.state = 'joined')
    or (
      call_row.kind <> 'meeting'
      and call_row.status = 'active'
      and (select count(*) from public.chat_call_participants p where p.call_id = target and p.state = 'joined') < 2
    )
  then
    update public.chat_call_participants
    set state = case when state = 'joined' then 'left' else 'missed' end, left_at = now()
    where call_id = target and state in ('invited', 'ringing', 'joined');
    update public.chat_calls
    set status = case when started_at is null then 'missed' else 'ended' end, ended_at = now()
    where id = target;
  end if;
end;
$$;

notify pgrst, 'reload schema';

commit;
