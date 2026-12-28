-- GG Connect phase 3: Lead Chat import.
-- Run in the Supabase SQL editor after 20261228102000_gg_connect_import_lead_chat.sql.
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
  student_a uuid := pg_temp.make_user('Test Student A', 'student');
  lead_a uuid;
  before_rows jsonb;
  after_rows jsonb;
  person uuid;
begin
  insert into public.leads (student_name, created_by, assigned_to, student_user_id)
  values ('Test Student A', admin_id, staff_a, student_a) returning id into lead_a;

  -- Simulate rows written before the cutover.
  alter table public.student_messages disable trigger chat_mirror_student_message;
  insert into public.student_messages (lead_id, sender_id, body, created_at) values
    (lead_a, student_a, 'Legacy hello', now() - interval '2 days'),
    (lead_a, staff_a, 'Legacy reply', now() - interval '1 day');
  alter table public.student_messages enable trigger chat_mirror_student_message;

  select jsonb_agg(to_jsonb(s) order by s.id) into before_rows from public.student_messages s;

  perform pg_temp.check_that(public.chat_import_lead_chat() >= 2, 'legacy rows are copied');
  perform pg_temp.check_that(
    (select count(*) from public.student_messages) =
    (select count(*) from public.chat_messages m join public.student_messages s on s.id = m.legacy_student_message_id),
    'copied count matches the original count');
  perform pg_temp.check_that(not exists (
    select 1 from public.student_messages s
    join public.chat_messages m on m.legacy_student_message_id = s.id
    join public.chat_channels c on c.id = m.channel_id
    where s.lead_id = lead_a and (
      m.sender_id <> s.sender_id or m.body <> s.body or m.created_at <> s.created_at
      or c.lead_id is distinct from s.lead_id or c.kind <> 'student'
    )
  ), 'sender, body, time, and lead are preserved');

  select jsonb_agg(to_jsonb(s) order by s.id) into after_rows from public.student_messages s;
  perform pg_temp.check_that(before_rows = after_rows, 'originals are unchanged');
  perform pg_temp.check_that(public.chat_import_lead_chat() = 0, 'a second run adds nothing');

  insert into public.student_messages (lead_id, sender_id, body) values (lead_a, student_a, 'Rollout message');
  perform pg_temp.check_that(exists (
    select 1 from public.chat_messages m join public.student_messages s on s.id = m.legacy_student_message_id
    where s.lead_id = lead_a and s.body = 'Rollout message'
  ), 'rollout inserts are mirrored');

  foreach person in array array[hr_id, staff_a, student_a] loop
    perform pg_temp.act_as(person);
    perform pg_temp.check_that(not exists (select 1 from public.student_messages), 'legacy rows are hidden');
    perform pg_temp.denied(format(
      'insert into public.student_messages (lead_id, sender_id, body) values (%L, %L, ''x'')',
      lead_a, person), 'writing to the legacy table');
    perform pg_temp.denied('select public.chat_import_lead_chat()', 'running the import');
  end loop;

  perform pg_temp.act_as(admin_id);
  perform pg_temp.check_that((select count(*) from public.student_messages where lead_id = lead_a) = 3, 'admin can read the archive');

  perform pg_temp.act_as(null);
end;
$test$;

select 'gg_connect_phase3 passed' as result;

rollback;
