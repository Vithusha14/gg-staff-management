-- GG Connect: abandoned calls close and live calls stay open.
-- Run in the Supabase SQL editor after 20261228106000_gg_connect_stale_calls.sql.
-- Fixtures are temporary and everything is rolled back.

begin;

create function pg_temp.make_user(label text, app_role text) returns uuid
language plpgsql as $$
declare
  person uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (
    person, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    person::text || '@gg-connect.test', '{}'::jsonb,
    jsonb_build_object('first_name', label, 'portal_role', app_role), now(), now()
  );
  update public.profiles set role = app_role, employment_status = 'active' where id = person;
  return person;
end;
$$;

create function pg_temp.act_as(person uuid) returns void
language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claim.sub', coalesce(person::text, ''), true);
  perform set_config('request.jwt.claims',
    case when person is null then '{}'
    else jsonb_build_object('sub', person, 'role', 'authenticated')::text end, true);
  if person is not null then
    set local role authenticated;
  end if;
end;
$$;

create function pg_temp.check_that(ok boolean, label text) returns void
language plpgsql as $$
begin
  if ok is distinct from true then
    raise exception 'FAILED: %', label;
  end if;
end;
$$;

create function pg_temp.denied(statement text, label text) returns void
language plpgsql as $$
begin
  begin
    execute statement;
  exception when others then
    return;
  end;
  raise exception 'FAILED: % was allowed', label;
end;
$$;

grant execute on all functions in schema pg_temp to authenticated;


do $test$
declare
  admin_id uuid := pg_temp.make_user('Test Admin', 'admin');
  hr_id uuid := pg_temp.make_user('Test HR', 'hr_manager');
  staff_a uuid := pg_temp.make_user('Test Staff A', 'staff');
  staff_b uuid := pg_temp.make_user('Test Staff B', 'staff');
  dm uuid;
  live_call uuid;
begin
  perform pg_temp.act_as(staff_a);
  dm := public.chat_open_dm(hr_id);
  live_call := public.chat_start_call(dm, 'audio', array[hr_id]);
  perform public.chat_close_stale_calls();
  perform pg_temp.check_that((select status from public.chat_calls where id = live_call) = 'ringing', 'a new ringing call stays open');
  perform pg_temp.act_as(hr_id);
  perform public.chat_respond_call(live_call, true);
  perform public.chat_close_stale_calls();
  perform pg_temp.check_that((select status from public.chat_calls where id = live_call) = 'active', 'a fresh call stays open');

  -- An outsider cannot close someone else's call.
  perform pg_temp.act_as(null);
  update public.chat_call_participants set joined_at = now() - interval '10 minutes', last_seen_at = null where call_id = live_call;
  update public.chat_calls set started_at = now() - interval '10 minutes', created_at = now() - interval '10 minutes' where id = live_call;
  perform pg_temp.act_as(staff_b);
  perform public.chat_close_stale_calls();
  perform pg_temp.act_as(null);
  perform pg_temp.check_that((select status from public.chat_calls where id = live_call) = 'active', 'outsider leaves the call alone');

  -- A call that never sent a heartbeat closes.
  perform pg_temp.act_as(staff_a);
  perform public.chat_close_stale_calls();
  perform pg_temp.check_that((select status from public.chat_calls where id = live_call) = 'ended', 'call without heartbeats closes');

  -- One side disappearing ends a direct call.
  live_call := public.chat_start_call(dm, 'video', array[hr_id]);
  perform pg_temp.act_as(hr_id);
  perform public.chat_respond_call(live_call, true);
  perform public.chat_call_heartbeat(live_call);
  perform pg_temp.act_as(null);
  update public.chat_call_participants set last_seen_at = now() - interval '5 minutes' where call_id = live_call and user_id = staff_a;
  perform pg_temp.act_as(admin_id);
  perform public.chat_close_stale_calls();
  perform pg_temp.act_as(null);
  perform pg_temp.check_that((select status from public.chat_calls where id = live_call) = 'ended', 'admin sweep closes a one-sided call');
end;
$test$;

select 'gg_connect_stale_calls passed' as result;

rollback;