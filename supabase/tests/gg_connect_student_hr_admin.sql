-- GG Connect: student conversations with HR and Admin.
-- Run in the Supabase SQL editor after 20261228104000_gg_connect_student_hr_admin.sql.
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
  student_a uuid := pg_temp.make_user('Test Student A', 'student');
  student_b uuid := pg_temp.make_user('Test Student B', 'student');
  lead_a uuid;
  lead_b uuid;
  counsellor uuid;
  hr_chan uuid;
  admin_chan uuid;
  live_call uuid;
  boot jsonb;
begin
  insert into public.leads (student_name, created_by, assigned_to, student_user_id)
  values ('Test Student A', admin_id, staff_a, student_a) returning id into lead_a;
  insert into public.leads (student_name, created_by, assigned_to, student_user_id)
  values ('Test Student B', admin_id, staff_b, student_b) returning id into lead_b;

  perform pg_temp.act_as(student_a);
  boot := public.chat_bootstrap();
  perform pg_temp.check_that(jsonb_array_length(boot->'students'->0->'desks') = 3, 'student has three conversations');
  counsellor := public.chat_open_student_channel(lead_a);
  hr_chan := public.chat_open_student_desk(lead_a, 'hr');
  admin_chan := public.chat_open_student_desk(lead_a, 'admin');
  perform pg_temp.check_that(counsellor <> hr_chan and hr_chan <> admin_chan and counsellor <> admin_chan, 'conversations are separate');
  perform pg_temp.check_that(public.chat_open_student_desk(lead_a, 'counsellor') = counsellor, 'counsellor conversation is reused');
  perform pg_temp.check_that(jsonb_array_length(public.chat_bootstrap()->'channels') = 3, 'student sees three conversations');
  perform pg_temp.denied(format('select public.chat_open_student_desk(%L, ''hr'')', lead_b), 'student opening another student HR chat');
  perform public.chat_send_message(hr_chan, 'Hello HR');
  perform public.chat_send_message(admin_chan, 'Hello Admin');

  perform pg_temp.act_as(null);
  perform pg_temp.check_that(exists (select 1 from public.notifications where user_id = hr_id and notification_type = 'gg_connect_student:' || hr_chan::text), 'HR is notified');
  perform pg_temp.check_that(exists (select 1 from public.notifications where user_id = admin_id and notification_type = 'gg_connect_student:' || admin_chan::text), 'Admin is notified');
  perform pg_temp.check_that(not exists (select 1 from public.notifications where user_id = staff_a and notification_type like 'gg_connect_%'), 'counsellor is not notified for HR or Admin chats');

  perform pg_temp.act_as(staff_a);
  perform pg_temp.check_that(not public.chat_can_read(hr_chan) and not public.chat_can_read(admin_chan), 'staff cannot read HR or Admin chats');
  perform pg_temp.denied(format('select public.chat_open_student_desk(%L, ''hr'')', lead_a), 'staff opening HR chat');

  perform pg_temp.act_as(hr_id);
  boot := public.chat_bootstrap();
  perform pg_temp.check_that((select count(*) from jsonb_array_elements(boot->'students') s where (s->>'leadId')::uuid in (lead_a, lead_b)) = 2, 'HR sees students');
  perform pg_temp.check_that(exists (select 1 from jsonb_array_elements(boot->'students') s where (s->>'channelId')::uuid = hr_chan), 'HR list opens the HR chat');
  perform pg_temp.check_that(public.chat_can_see_presence(student_a), 'HR sees student presence');
  perform pg_temp.check_that(not public.chat_can_read(counsellor) and not public.chat_can_read(admin_chan), 'HR cannot read other student chats');
  perform pg_temp.denied(format('select public.chat_open_student_desk(%L, ''admin'')', lead_a), 'HR opening Admin chat');
  perform public.chat_send_message(hr_chan, 'Hello student');
  live_call := public.chat_start_call(hr_chan, 'video', '{}'::uuid[]);

  perform pg_temp.act_as(student_a);
  perform public.chat_respond_call(live_call, true);
  perform pg_temp.act_as(admin_id);
  update public.leads set assigned_to = staff_b where id = lead_a;
  perform pg_temp.act_as(hr_id);
  perform pg_temp.check_that((select status from public.chat_calls where id = live_call) = 'active', 'reassignment keeps the HR call');
  perform public.chat_end_call(live_call);

  perform pg_temp.act_as(student_a);
  live_call := public.chat_start_call(hr_chan, 'audio', '{}'::uuid[]);
  perform pg_temp.check_that(exists (select 1 from public.chat_call_participants p where p.call_id = live_call and p.user_id = hr_id and p.state = 'ringing'), 'student call rings HR');
  perform pg_temp.check_that(not exists (select 1 from public.chat_call_participants p where p.call_id = live_call and p.user_id in (admin_id, staff_b)), 'only HR rings');
  perform pg_temp.act_as(hr_id);
  perform public.chat_respond_call(live_call, true);
  perform public.chat_end_call(live_call);

  perform pg_temp.act_as(admin_id);
  boot := public.chat_bootstrap();
  perform pg_temp.check_that(exists (select 1 from jsonb_array_elements(boot->'students') s where (s->>'channelId')::uuid = admin_chan), 'Admin list opens the Admin chat');
  perform public.chat_send_message(admin_chan, 'Hello from Admin');
  live_call := public.chat_start_call(admin_chan, 'audio', '{}'::uuid[]);
  perform pg_temp.act_as(student_a);
  perform public.chat_respond_call(live_call, true);
  perform public.chat_end_call(live_call);
  live_call := public.chat_start_call(admin_chan, 'video', '{}'::uuid[]);
  perform pg_temp.check_that(exists (select 1 from public.chat_call_participants p where p.call_id = live_call and p.user_id = admin_id and p.state = 'ringing'), 'student call rings Admin');
  perform pg_temp.check_that(not exists (select 1 from public.chat_call_participants p where p.call_id = live_call and p.user_id in (hr_id, staff_b)), 'only Admin rings');
  perform pg_temp.act_as(admin_id);
  perform public.chat_respond_call(live_call, true);
  perform public.chat_end_call(live_call);

  perform pg_temp.act_as(student_b);
  perform pg_temp.check_that(not public.chat_can_read(hr_chan) and not public.chat_can_read(admin_chan), 'other students are blocked');
  perform pg_temp.act_as(null);
end;
$test$;

select 'gg_connect_student_hr_admin passed' as result;

rollback;
