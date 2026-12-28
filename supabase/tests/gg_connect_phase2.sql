-- GG Connect phase 2: student calls.
-- Run in the Supabase SQL editor after 20261228101000_gg_connect_student_calls.sql.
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
  admin_two uuid := pg_temp.make_user('Test Admin Two', 'admin');
  staff_a uuid := pg_temp.make_user('Test Staff A', 'staff');
  staff_b uuid := pg_temp.make_user('Test Staff B', 'staff');
  student_a uuid := pg_temp.make_user('Test Student A', 'student');
  lead_a uuid;
  chan_a uuid;
  other_channel uuid;
  live_call uuid;
  history jsonb;
begin
  insert into public.leads (student_name, created_by, assigned_to, student_user_id)
  values ('Test Student A', admin_id, staff_a, student_a) returning id into lead_a;
  insert into public.chat_channels (kind, visibility, name, created_by)
  values ('channel', 'public', 'phase2-public', admin_id) returning id into other_channel;

  perform pg_temp.act_as(student_a);
  chan_a := public.chat_open_student_channel(lead_a);
  perform pg_temp.denied(format('select public.chat_start_call(%L, ''audio'', array[%L]::uuid[])', chan_a, staff_b), 'student calling another staff member');
  perform pg_temp.denied(format('select public.chat_start_call(%L, ''audio'', array[%L]::uuid[])', chan_a, admin_id), 'student calling a non-contact admin');
  perform pg_temp.denied(format('select public.chat_start_call(%L, ''meeting'', array[%L]::uuid[])', chan_a, staff_a), 'student starting a meeting');
  perform pg_temp.denied(format('select public.chat_start_call(%L, ''audio'', array[%L]::uuid[])', other_channel, staff_a), 'student calling in a staff channel');

  live_call := public.chat_start_call(chan_a, 'audio', '{}'::uuid[]);
  perform pg_temp.check_that(exists (
    select 1 from public.chat_call_participants p where p.call_id = live_call and p.user_id = staff_a and p.state = 'ringing'
  ), 'student call rings the contact');
  perform pg_temp.check_that((select count(*) from public.chat_call_participants p where p.call_id = live_call) = 2, 'only the contact is invited');

  perform pg_temp.act_as(staff_a);
  perform public.chat_respond_call(live_call, true);
  insert into public.chat_signals (call_id, sender_id, recipient_id, kind, payload)
  values (live_call, staff_a, student_a, 'offer', '{}'::jsonb);

  perform pg_temp.act_as(staff_b);
  perform pg_temp.check_that(not exists (select 1 from public.chat_calls c where c.id = live_call), 'other staff cannot see the call');
  perform pg_temp.check_that(not exists (select 1 from public.chat_signals s where s.call_id = live_call), 'other staff cannot read signals');
  perform pg_temp.denied(format(
    'insert into public.chat_signals (call_id, sender_id, recipient_id, kind) values (%L, %L, %L, ''offer'')',
    live_call, staff_b, student_a), 'other staff writing signals');
  perform pg_temp.denied(format('select public.chat_end_call(%L)', live_call), 'other staff ending the call');

  perform pg_temp.act_as(student_a);
  perform pg_temp.check_that(exists (select 1 from public.chat_signals s where s.call_id = live_call), 'student receives signals');
  history := public.chat_call_history();
  perform pg_temp.check_that(jsonb_array_length(history->'calls') = 1, 'student sees their call history');

  -- Reassignment ends the live call.
  perform pg_temp.act_as(admin_id);
  update public.leads set assigned_to = staff_b where id = lead_a;

  perform pg_temp.act_as(null);
  perform pg_temp.check_that((select status from public.chat_calls where id = live_call) = 'ended', 'reassignment ends the live call');

  perform pg_temp.act_as(staff_a);
  perform pg_temp.check_that(not public.chat_in_call(live_call), 'old assignee is out of the call');
  perform pg_temp.check_that(not exists (select 1 from public.chat_calls c where c.id = live_call), 'old assignee cannot see the call');
  perform pg_temp.check_that(not exists (select 1 from public.chat_call_participants p where p.call_id = live_call), 'old assignee cannot see participants');
  perform pg_temp.check_that(not exists (select 1 from public.chat_signals s where s.call_id = live_call), 'old assignee cannot read signals');
  perform pg_temp.check_that(jsonb_array_length(public.chat_call_history()->'calls') = 0, 'old assignee history hides the call');
  perform pg_temp.denied(format('select public.chat_end_call(%L)', live_call), 'old assignee ending the call');
  perform pg_temp.denied(format('select public.chat_respond_call(%L, true)', live_call), 'old assignee answering the call');

  -- New assignee calls the student.
  perform pg_temp.act_as(staff_b);
  live_call := public.chat_start_call(chan_a, 'video', array[student_a]);
  perform pg_temp.check_that(exists (
    select 1 from public.chat_call_participants p where p.call_id = live_call and p.user_id = student_a and p.state = 'ringing'
  ), 'staff call rings the student');
  perform public.chat_end_call(live_call);

  -- Fallback admins: first to accept takes the call.
  perform pg_temp.act_as(admin_id);
  update public.leads set assigned_to = null where id = lead_a;
  perform pg_temp.act_as(student_a);
  live_call := public.chat_start_call(chan_a, 'audio', '{}'::uuid[]);
  perform pg_temp.act_as(admin_two);
  perform public.chat_respond_call(live_call, true);
  perform pg_temp.act_as(admin_id);
  perform pg_temp.check_that(not exists (
    select 1 from public.chat_call_participants p where p.call_id = live_call and p.state = 'ringing'
  ), 'other admins stop ringing');
  perform pg_temp.denied(format('select public.chat_respond_call(%L, true)', live_call), 'second admin accepting');
  perform public.chat_end_call(live_call);
  perform pg_temp.check_that((select status from public.chat_calls where id = live_call) = 'active', 'bystander admin cannot end the call');

  perform pg_temp.act_as(null);
end;
$test$;

select 'gg_connect_phase2 passed' as result;

rollback;
