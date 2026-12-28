-- GG Connect: push notification subscriptions and call alerts.
-- Run in the Supabase SQL editor after 20261228108000_gg_connect_push.sql.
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

create function pg_temp.make_session(person uuid) returns uuid
language plpgsql as $$
declare
  session uuid := gen_random_uuid();
begin
  insert into auth.sessions (id, user_id, created_at, updated_at) values (session, person, now(), now());
  return session;
end;
$$;

create function pg_temp.act_as(person uuid, session uuid default null) returns void
language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claim.sub', coalesce(person::text, ''), true);
  perform set_config('request.jwt.claims',
    case when person is null then '{}'
    else jsonb_build_object('sub', person, 'role', 'authenticated', 'session_id', session)::text end, true);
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
  hr_id uuid := pg_temp.make_user('Test HR', 'hr_manager');
  staff_a uuid := pg_temp.make_user('Test Staff A', 'staff');
  hr_session uuid := pg_temp.make_session(hr_id);
  staff_session uuid := pg_temp.make_session(staff_a);
  device text := 'https://fcm.googleapis.com/fcm/send/test-device';
  client_key text := repeat('A', 87);
  secret text := repeat('B', 22);
  dm uuid;
  call_id uuid;
  job jsonb;
begin
  perform pg_temp.act_as(hr_id);
  perform pg_temp.denied(format('select public.chat_save_push_subscription(%L, %L, %L)', device, client_key, secret), 'saving without a session');
  perform pg_temp.act_as(hr_id, staff_session);
  perform pg_temp.denied(format('select public.chat_save_push_subscription(%L, %L, %L)', device, client_key, secret), 'saving with another user''s session');
  perform pg_temp.act_as(hr_id, hr_session);
  perform pg_temp.denied(format('select public.chat_save_push_subscription(%L, %L, %L)', 'https://example.com/push/endpoint', client_key, secret), 'saving an unknown push service');
  perform public.chat_save_push_subscription(device, client_key, secret);
  perform public.chat_save_push_subscription(device, client_key, secret);
  perform pg_temp.denied('select * from public.chat_push_subscriptions', 'reading subscriptions');
  perform pg_temp.denied('select public.chat_claim_call_pushes(gen_random_uuid())', 'claiming pushes');
  perform pg_temp.denied('select public.chat_push_call_state(gen_random_uuid(), gen_random_uuid(), true)', 'declining through the server function');

  perform pg_temp.act_as(staff_a, staff_session);
  perform public.chat_remove_push_subscription(device);
  dm := public.chat_open_dm(hr_id);
  call_id := public.chat_start_call(dm, 'video', array[hr_id]);

  perform pg_temp.act_as(null);
  perform pg_temp.check_that((select count(*) from public.chat_push_subscriptions s where s.user_id = hr_id) = 1, 'one subscription is kept');
  job := public.chat_claim_call_pushes(call_id);
  perform pg_temp.check_that(jsonb_array_length(job->'pushes') = 1 and job->'pushes'->0->>'kind' = 'incoming', 'incoming alert is due');
  perform pg_temp.check_that(job->'pushes'->0->>'userId' = hr_id::text and job->'pushes'->0->>'from' like 'Test Staff A%', 'alert goes to the callee');
  perform pg_temp.check_that(jsonb_array_length(job->'pushes'->0->'devices') = 1, 'alert includes the device');
  perform pg_temp.check_that(jsonb_array_length(public.chat_claim_call_pushes(call_id)->'pushes') = 0, 'incoming alert is sent once');
  perform pg_temp.check_that(public.chat_push_call_state(call_id, hr_id) = 'ringing', 'state is ringing');

  update public.chat_calls set created_at = now() - interval '50 seconds' where id = call_id;
  perform pg_temp.check_that(public.chat_push_call_state(call_id, hr_id) = 'missed', 'state becomes missed');
  job := public.chat_claim_call_pushes(call_id);
  perform pg_temp.check_that(jsonb_array_length(job->'pushes') = 1 and job->'pushes'->0->>'kind' = 'missed', 'missed alert is due');
  perform pg_temp.check_that(jsonb_array_length(public.chat_claim_call_pushes(call_id)->'pushes') = 0, 'missed alert is sent once');

  perform pg_temp.act_as(staff_a, staff_session);
  call_id := public.chat_start_call(dm, 'audio', array[hr_id]);
  perform pg_temp.act_as(null);
  perform public.chat_claim_call_pushes(call_id);
  perform pg_temp.check_that(public.chat_push_call_state(call_id, hr_id, true) = 'done', 'decline from the alert');
  perform pg_temp.check_that((select status from public.chat_calls where id = call_id) = 'declined', 'declined call ends');
  perform pg_temp.check_that(jsonb_array_length(public.chat_claim_call_pushes(call_id)->'pushes') = 0, 'declined call sends no missed alert');

  delete from auth.sessions where id = hr_session;
  perform pg_temp.act_as(staff_a, staff_session);
  call_id := public.chat_start_call(dm, 'audio', array[hr_id]);
  perform pg_temp.act_as(null);
  perform pg_temp.check_that(jsonb_array_length(public.chat_claim_call_pushes(call_id)->'pushes') = 0, 'signed-out session gets no alerts');
  perform pg_temp.act_as(staff_a, staff_session);
  perform public.chat_end_call(call_id);
  perform public.chat_save_push_subscription(device, client_key, secret);
  perform pg_temp.act_as(null);
  perform pg_temp.check_that((select s.user_id from public.chat_push_subscriptions s where s.endpoint = device) = staff_a, 'browser moves to the new user');
  perform pg_temp.act_as(staff_a, staff_session);
  perform public.chat_remove_push_subscription();
  perform pg_temp.act_as(null);
  perform pg_temp.check_that(not exists (select 1 from public.chat_push_subscriptions s where s.endpoint = device), 'logout removes the browser');
end;
$test$;

select 'gg_connect_push passed' as result;

rollback;
