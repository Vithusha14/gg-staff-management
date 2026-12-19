-- Call history for GG Connect.
-- Staff see their own calls. Admin sees every staff call.
-- Each row includes start, end, and when each person joined and left.
-- Safe to run after 20261218140000_gg_connect.sql.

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
  if not public.has_app_role(array['admin', 'hr_manager', 'staff']) then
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
        where is_admin
          or exists (
            select 1
            from public.chat_call_participants mine
            where mine.call_id = c.id
              and mine.user_id = auth.uid()
          )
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
