-- GG Connect phase 5: legacy Team chat closure.
-- Run in the Supabase SQL editor after 20261228103000_close_legacy_comm_chat.sql.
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
  channel uuid;
  mailbox uuid;
  person uuid;
  legacy text;
begin
  insert into public.comm_channels (slug, name) values ('phase5-' || gen_random_uuid()::text, 'Phase 5')
  returning id into channel;
  insert into public.comm_channel_members (channel_id, user_id) values (channel, staff_a);
  insert into public.comm_messages (channel_id, author_id, body) values (channel, staff_a, 'Legacy');
  insert into public.comm_mail_accounts (user_id, provider, email_address)
  values (staff_a, 'gmail', 'phase5@gg-connect.test') returning id into mailbox;

  foreach legacy in array array['comm_channels', 'comm_channel_members', 'comm_messages'] loop
    perform pg_temp.check_that(not exists (
      select 1 from pg_catalog.pg_policy p
      where p.polrelid = to_regclass('public.' || legacy) and p.polpermissive
    ), legacy || ' has no permissive policies');
    perform pg_temp.check_that(
      not has_table_privilege('anon', 'public.' || legacy, 'SELECT, INSERT, UPDATE, DELETE')
        and not has_table_privilege('authenticated', 'public.' || legacy, 'SELECT, INSERT, UPDATE, DELETE'),
      legacy || ' has no client privileges');
  end loop;

  foreach person in array array[staff_a, hr_id, admin_id] loop
    perform pg_temp.act_as(person);
    foreach legacy in array array['comm_channels', 'comm_channel_members', 'comm_messages'] loop
      perform pg_temp.denied(format('select 1 from public.%I limit 1', legacy), 'reading ' || legacy);
    end loop;
    perform pg_temp.denied('insert into public.comm_channels (slug, name) values (''x-denied'', ''x'')', 'writing comm_channels');
    perform pg_temp.denied(format('insert into public.comm_channel_members (channel_id, user_id) values (%L, %L)', channel, person), 'writing comm_channel_members');
    perform pg_temp.denied(format('insert into public.comm_messages (channel_id, author_id, body) values (%L, %L, ''x'')', channel, person), 'writing comm_messages');
  end loop;

  perform pg_temp.act_as(staff_a);
  perform pg_temp.check_that(exists (select 1 from public.comm_mail_accounts where id = mailbox), 'user can read their own mailbox');
  perform pg_temp.check_that(has_table_privilege('authenticated', 'public.comm_email_messages', 'SELECT'), 'email messages remain available');
  perform pg_temp.check_that(has_table_privilege('authenticated', 'public.comm_email_templates', 'SELECT'), 'email templates remain available');

  perform pg_temp.act_as(null);
  perform pg_temp.check_that(exists (select 1 from public.comm_messages where channel_id = channel), 'legacy data is kept');
end;
$test$;

select 'gg_connect_phase5 passed' as result;

rollback;
