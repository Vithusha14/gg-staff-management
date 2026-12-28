-- GG Connect phase 1: student conversation access.
-- Run in the Supabase SQL editor after 20261228100000_gg_connect_student_access.sql.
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
  staff_c uuid := pg_temp.make_user('Test Staff C', 'staff');
  student_a uuid := pg_temp.make_user('Test Student A', 'student');
  student_b uuid := pg_temp.make_user('Test Student B', 'student');
  student_c uuid := pg_temp.make_user('Test Student C', 'student');
  student_d uuid := pg_temp.make_user('Test Student D', 'student');
  lead_a uuid;
  lead_b uuid;
  lead_c uuid;
  public_channel uuid;
  dm_channel uuid;
  group_channel uuid;
  chan_a uuid;
  chan_b uuid;
  chan_c uuid;
  msg uuid;
  boot jsonb;
  person uuid;
  marker text := 'phase1-' || gen_random_uuid()::text;
begin
  insert into public.leads (student_name, created_by, assigned_to, student_user_id)
  values ('Test Student A', admin_id, staff_a, student_a) returning id into lead_a;
  insert into public.leads (student_name, created_by, assigned_to, student_user_id)
  values ('Test Student B', admin_id, staff_b, student_b) returning id into lead_b;
  insert into public.leads (student_name, created_by, assigned_to, student_user_id)
  values ('Test Student C', admin_id, staff_c, student_c) returning id into lead_c;

  insert into public.chat_channels (kind, visibility, name, created_by)
  values ('channel', 'public', 'phase1-public', admin_id) returning id into public_channel;
  insert into public.chat_presence (user_id) values (staff_a), (staff_b), (student_a), (student_b);

  perform pg_temp.act_as(staff_c);
  dm_channel := public.chat_open_dm(admin_id);
  group_channel := public.chat_create_group('Phase 1 group', array[admin_id]);
  chan_c := public.chat_open_student_channel(lead_c);

  perform pg_temp.act_as(staff_b);
  chan_b := public.chat_open_student_channel(lead_b);

  perform pg_temp.act_as(staff_a);
  chan_a := public.chat_open_student_channel(lead_a);
  perform pg_temp.check_that(public.chat_open_student_channel(lead_a) = chan_a, 'opening twice reuses the conversation');

  -- Admin reads everything.
  perform pg_temp.act_as(admin_id);
  perform pg_temp.check_that(
    public.chat_can_read(public_channel) and public.chat_can_read(dm_channel)
      and public.chat_can_read(group_channel) and public.chat_can_read(chan_a)
      and public.chat_can_read(chan_b) and public.chat_can_read(chan_c),
    'admin reads all conversations');
  boot := public.chat_bootstrap();
  perform pg_temp.check_that(
    (select count(*) from jsonb_array_elements(boot->'students') s
     where (s->>'leadId')::uuid in (lead_a, lead_b, lead_c)) = 3,
    'admin receives all students');
  perform pg_temp.denied(format('select public.chat_add_member(%L, %L)', chan_a, staff_b), 'adding a member to a student conversation');
  perform pg_temp.denied(format('select public.chat_remove_member(%L, %L)', chan_a, staff_a), 'removing a member from a student conversation');

  -- Staff and HR outside a DM.
  foreach person in array array[staff_a, hr_id] loop
    perform pg_temp.act_as(person);
    perform pg_temp.check_that(not public.chat_can_read(dm_channel), 'non-member cannot read a DM');
    perform pg_temp.check_that(not exists (select 1 from public.chat_channels where id = dm_channel), 'DM row is hidden');
    perform pg_temp.check_that(public.chat_can_read(public_channel), 'employees read public channels');
  end loop;

  -- Assigned staff.
  perform pg_temp.act_as(staff_a);
  perform pg_temp.check_that(public.chat_can_read(chan_a) and public.chat_can_post(chan_a), 'assigned staff can read and post');
  msg := public.chat_send_message(chan_a, marker, null, jsonb_build_object(
    'path', chan_a::text || '/' || staff_a::text || '/note.pdf',
    'name', 'note.pdf', 'mime', 'application/pdf', 'size', 10));
  perform pg_temp.check_that(exists (select 1 from public.chat_message_attachments where message_id = msg), 'assigned staff sees the attachment');
  boot := public.chat_bootstrap();
  perform pg_temp.check_that(
    jsonb_array_length(boot->'students') = 1 and (boot->'students'->0->>'leadId')::uuid = lead_a,
    'staff receives only assigned students');
  perform pg_temp.denied(format(
    'insert into public.leads (student_name, created_by, assigned_to, student_user_id) values (''x'', %L, %L, %L)',
    staff_a, staff_a, student_d), 'staff linking a student directly');

  perform pg_temp.act_as(hr_id);
  perform pg_temp.denied(format('update public.leads set student_user_id = %L where id = %L', student_d, lead_a), 'HR relinking a student');

  foreach person in array array[staff_b, hr_id] loop
    perform pg_temp.act_as(person);
    perform pg_temp.check_that(not public.chat_can_read(chan_a) and not public.chat_can_post(chan_a), 'other staff and HR are blocked');
    perform pg_temp.check_that(not exists (select 1 from public.chat_messages where channel_id = chan_a), 'messages are hidden');
    perform pg_temp.denied(format('select public.chat_open_student_channel(%L)', lead_a), 'opening another student conversation');
    perform pg_temp.denied(format('select public.chat_send_message(%L, ''hi'')', chan_a), 'posting to another student conversation');
  end loop;

  perform pg_temp.act_as(null);
  perform pg_temp.check_that(not exists (select 1 from public.chat_channel_members where channel_id = chan_a), 'no stored membership');
  perform pg_temp.check_that(exists (
    select 1 from public.notifications where user_id = student_a and notification_type = 'gg_connect_student:' || chan_a::text
  ), 'student is notified');

  -- Student view.
  perform pg_temp.act_as(student_a);
  boot := public.chat_bootstrap();
  perform pg_temp.check_that(
    jsonb_array_length(boot->'channels') = 1 and (boot->'channels'->0->>'id')::uuid = chan_a,
    'student sees only their conversation');
  perform pg_temp.check_that(
    exists (select 1 from jsonb_array_elements(boot->'people') p where (p->>'id')::uuid = staff_a)
      and not exists (select 1 from jsonb_array_elements(boot->'people') p where (p->>'id')::uuid in (staff_b, staff_c))
      and not exists (select 1 from jsonb_array_elements(boot->'people') p where p ? 'role'),
    'student sees only contact names and ids');
  perform pg_temp.check_that(jsonb_array_length(boot->'teams') = 0, 'student sees no teams');
  perform pg_temp.check_that(not exists (select 1 from public.chat_presence where user_id = staff_b), 'student cannot see other presence');
  perform pg_temp.check_that(exists (select 1 from public.chat_presence where user_id = staff_a), 'student sees contact presence');
  perform pg_temp.check_that(
    jsonb_array_length(public.chat_channel_detail(chan_a)->'members') = 1
      and (public.chat_channel_detail(chan_a)->'members'->0->>'userId')::uuid = staff_a,
    'student detail lists only the contact');
  perform pg_temp.check_that((select count(*) from public.chat_channels) = 1, 'student sees one channel row');
  perform pg_temp.denied(format('select public.chat_messages(%L)', public_channel), 'student opening a channel');
  perform pg_temp.denied(format('select public.chat_messages(%L)', group_channel), 'student opening a group');
  perform pg_temp.denied(format('select public.chat_messages(%L)', dm_channel), 'student opening a DM');
  perform pg_temp.denied(format('select public.chat_messages(%L)', chan_b), 'student opening another student conversation');
  perform pg_temp.denied(format('select public.chat_open_student_channel(%L)', lead_b), 'student creating another conversation');
  perform pg_temp.denied(format('select public.chat_open_dm(%L)', staff_a), 'student creating a DM');
  perform pg_temp.denied(format('select public.chat_join_channel(%L)', public_channel), 'student joining a channel');
  perform public.chat_send_message(chan_a, 'Hello from student');

  perform pg_temp.act_as(null);
  perform pg_temp.check_that(exists (
    select 1 from public.notifications where user_id = staff_a and notification_type = 'gg_connect_student:' || chan_a::text
  ), 'assigned staff is notified');

  -- Reassignment.
  perform pg_temp.act_as(admin_id);
  update public.leads set assigned_to = staff_b where id = lead_a;

  perform pg_temp.act_as(staff_a);
  perform pg_temp.check_that(not public.chat_can_read(chan_a) and not public.chat_can_post(chan_a), 'old assignee loses access');
  perform pg_temp.check_that(jsonb_array_length(public.chat_search(marker)) = 0, 'old assignee cannot search');
  perform pg_temp.denied(format('select public.chat_edit_message(%L, ''changed'')', msg), 'old assignee editing');
  perform pg_temp.denied(format('select public.chat_delete_message(%L)', msg), 'old assignee deleting');
  perform pg_temp.check_that(not exists (select 1 from public.chat_message_attachments where message_id = msg), 'old assignee loses attachments');
  perform pg_temp.check_that(not public.chat_can_read(public.chat_path_channel(chan_a::text || '/' || staff_a::text || '/note.pdf')), 'old assignee loses storage access');

  perform pg_temp.act_as(staff_b);
  perform pg_temp.check_that(public.chat_can_read(chan_a) and public.chat_can_post(chan_a), 'new assignee gains access');
  perform pg_temp.check_that(jsonb_array_length(public.chat_search(marker)) = 1, 'new assignee sees history');
  perform pg_temp.check_that(exists (select 1 from public.chat_message_attachments where message_id = msg), 'new assignee sees attachments');

  perform pg_temp.act_as(student_a);
  perform pg_temp.check_that(
    (select m->>'senderId' from jsonb_array_elements(public.chat_messages(chan_a)) m where (m->>'id')::uuid = msg) is null,
    'earlier sender is hidden from the student');

  -- Unassigned student falls back to admin.
  perform pg_temp.act_as(admin_id);
  update public.leads set assigned_to = null where id = lead_c;

  perform pg_temp.act_as(student_c);
  boot := public.chat_bootstrap();
  perform pg_temp.check_that(exists (
    select 1 from jsonb_array_elements(boot->'people') p where (p->>'id')::uuid = admin_id
  ), 'unassigned student reaches admin');
  perform pg_temp.check_that(not exists (
    select 1 from jsonb_array_elements(boot->'people') p where (p->>'id')::uuid = staff_c
  ), 'previous assignee is no longer a contact');
  perform public.chat_send_message(chan_c, 'Need help');

  perform pg_temp.act_as(null);
  perform pg_temp.check_that(not exists (
    select 1 from public.chat_student_contacts(lead_c) c(id)
    join public.profiles p on p.id = c.id where p.role <> 'admin'
  ), 'fallback contacts are admins');
  perform pg_temp.check_that(exists (
    select 1 from public.notifications where user_id = admin_id and notification_type = 'gg_connect_student:' || chan_c::text
  ), 'admin is notified for an unassigned student');

  -- Inactive assignee also falls back.
  update public.profiles set employment_status = 'inactive' where id = staff_b;
  perform pg_temp.check_that(exists (
    select 1 from public.chat_student_contacts(lead_b) c(id) where c.id = admin_id
  ), 'inactive assignee falls back to admin');
end;
$test$;

select 'gg_connect_phase1 passed' as result;

rollback;
