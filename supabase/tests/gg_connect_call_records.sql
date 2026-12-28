-- GG Connect: call recordings and admin-only edits.
-- Run in the Supabase SQL editor after 20261228105000_gg_connect_call_records.sql.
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
  file_path text;
  line uuid;
  person uuid;
begin
  perform pg_temp.act_as(staff_a);
  dm := public.chat_open_dm(hr_id);
  live_call := public.chat_start_call(dm, 'audio', array[hr_id]);
  perform pg_temp.check_that(not public.chat_can_add_call_record(live_call), 'no recording before the call connects');
  perform pg_temp.act_as(hr_id);
  perform public.chat_respond_call(live_call, true);
  perform public.chat_call_heartbeat(live_call);

  perform pg_temp.act_as(staff_a);
  perform public.chat_call_heartbeat(live_call);
  file_path := live_call::text || '/' || staff_a::text || '/part.webm';
  insert into storage.objects (bucket_id, name) values ('gg-connect-recordings', file_path);
  perform public.chat_add_call_recording(live_call, file_path, 'audio/webm', now(), 30000);
  line := public.chat_add_call_transcript(live_call, 'Hello there');
  perform public.chat_end_call(live_call);

  foreach person in array array[staff_a, hr_id] loop
    perform pg_temp.act_as(person);
    perform pg_temp.check_that(jsonb_array_length(public.chat_call_record(live_call)->'recordings') = 1, 'participants see the recording');
    perform pg_temp.check_that(exists (select 1 from storage.objects where bucket_id = 'gg-connect-recordings' and name = file_path), 'participants can load the audio');
    perform pg_temp.check_that((public.chat_call_history_page()->'calls'->0->>'recordingMs')::int = 30000, 'history shows the recording');
    perform pg_temp.denied(format('select public.chat_admin_update_call(%L, ''x'', ''y'')', live_call), 'employee editing a call');
    perform pg_temp.denied(format('select public.chat_admin_update_transcript(%L, ''x'')', line), 'employee editing a transcript');
    perform pg_temp.denied(format('select public.chat_admin_delete_recording(%L)', live_call), 'employee deleting a recording');
    perform pg_temp.denied(format('select public.chat_admin_delete_call(%L)', live_call), 'employee deleting a call');
    perform pg_temp.denied(format('update public.chat_call_transcripts set body = ''x'' where id = %L', line), 'direct transcript update');
  end loop;

  perform pg_temp.act_as(staff_b);
  perform pg_temp.denied(format('select public.chat_call_record(%L)', live_call), 'outsider opening a record');
  perform pg_temp.check_that(not exists (select 1 from storage.objects where bucket_id = 'gg-connect-recordings' and name = file_path), 'outsider cannot load the audio');
  perform pg_temp.check_that(not exists (select 1 from public.chat_call_transcripts where call_id = live_call), 'outsider cannot read the transcript');

  perform pg_temp.act_as(admin_id);
  perform public.chat_admin_update_call(live_call, 'Weekly sync', 'Follow up Monday');
  perform public.chat_admin_update_transcript(line, 'Hello team');
  perform pg_temp.act_as(staff_a);
  perform pg_temp.check_that(public.chat_call_record(live_call)->>'title' = 'Weekly sync', 'admin edit is visible');
  perform pg_temp.check_that(public.chat_call_record(live_call)->'transcript'->0->>'body' = 'Hello team', 'transcript edit is visible');

  perform pg_temp.act_as(admin_id);
  perform pg_temp.check_that(public.chat_admin_delete_call(live_call) = array[file_path], 'admin deletes the call');

  -- An abandoned call closes.
  perform pg_temp.act_as(staff_a);
  live_call := public.chat_start_call(dm, 'video', array[hr_id]);
  perform pg_temp.act_as(hr_id);
  perform public.chat_respond_call(live_call, true);
  perform pg_temp.act_as(null);
  update public.chat_call_participants set last_seen_at = now() - interval '5 minutes' where call_id = live_call;
  perform pg_temp.act_as(staff_a);
  perform public.chat_close_stale_calls();
  perform pg_temp.check_that((select status from public.chat_calls where id = live_call) = 'ended', 'stale call closes');
  perform pg_temp.act_as(null);
end;
$test$;

select 'gg_connect_call_records passed' as result;

rollback;
