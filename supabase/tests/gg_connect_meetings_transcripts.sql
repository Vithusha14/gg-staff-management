-- GG Connect: ring timeout, recording transcripts, meetings and per-person history.
-- Run in the Supabase SQL editor after 20261228107000_gg_connect_meetings_transcripts.sql.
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
  grp uuid;
  call_id uuid;
  meeting uuid;
  rec uuid;
  file_path text;
  job jsonb;
  detail jsonb;
begin
  -- Ring timeout
  perform pg_temp.act_as(staff_a);
  dm := public.chat_open_dm(hr_id);
  call_id := public.chat_start_call(dm, 'audio', array[hr_id]);
  perform public.chat_call_heartbeat(call_id);
  perform pg_temp.check_that((select status from public.chat_calls where id = call_id) = 'ringing', 'call keeps ringing at first');
  perform pg_temp.denied(format('select public.chat_expire_ringing(%L)', call_id), 'calling the internal timeout');
  perform pg_temp.act_as(null);
  update public.chat_calls set created_at = now() - interval '50 seconds' where id = call_id;
  perform pg_temp.act_as(hr_id);
  perform public.chat_call_heartbeat(call_id);
  perform pg_temp.check_that((select status from public.chat_calls where id = call_id) = 'missed', 'unanswered call becomes missed');
  perform pg_temp.act_as(null);
  perform pg_temp.check_that(exists (select 1 from public.notifications where user_id = hr_id and notification_type like 'gg_connect_missed:%'), 'missed call notification is saved');

  -- Recording transcript
  perform pg_temp.act_as(staff_a);
  call_id := public.chat_start_call(dm, 'audio', array[hr_id]);
  perform pg_temp.act_as(hr_id);
  perform public.chat_respond_call(call_id, true);
  perform pg_temp.act_as(staff_a);
  file_path := call_id::text || '/' || staff_a::text || '/part.webm';
  insert into storage.objects (bucket_id, name) values ('gg-connect-recordings', file_path);
  rec := public.chat_add_call_recording(call_id, file_path, 'audio/webm', now(), 30000);
  perform public.chat_set_recording_speakers(rec, jsonb_build_array(
    jsonb_build_object('at', 500, 'speaker', hr_id),
    jsonb_build_object('at', 750, 'speaker', staff_b)
  ));
  perform public.chat_end_call(call_id);
  perform pg_temp.check_that((public.chat_call_record(call_id)->>'pendingTranscripts')::int = 1, 'transcript is pending');

  perform pg_temp.act_as(staff_b);
  perform pg_temp.check_that(public.chat_claim_transcription(call_id) is null, 'outsider cannot claim a transcript');
  perform pg_temp.denied(format('select public.chat_save_transcription(%L, ''[]''::jsonb)', rec), 'outsider saving a transcript');

  perform pg_temp.act_as(hr_id);
  job := public.chat_claim_transcription(call_id);
  perform pg_temp.check_that((job->>'id')::uuid = rec and jsonb_array_length(job->'speakers') = 1, 'participant claims the transcript');
  perform pg_temp.act_as(staff_a);
  perform pg_temp.check_that(public.chat_claim_transcription(call_id) is null, 'a claimed transcript is not taken twice');
  perform public.chat_save_transcription(rec, '[{"at":0,"body":"forged"}]'::jsonb);
  perform pg_temp.check_that(jsonb_array_length(public.chat_call_record(call_id)->'transcript') = 0, 'only the claimer saves');
  perform pg_temp.act_as(hr_id);
  perform public.chat_save_transcription(rec, jsonb_build_array(jsonb_build_object('at', 500, 'body', 'Hello there', 'speaker', hr_id)));
  perform pg_temp.check_that(public.chat_call_record(call_id)->'transcript'->0->>'speakerId' = hr_id::text, 'transcript is saved with its speaker');
  perform pg_temp.check_that((public.chat_call_record(call_id)->>'pendingTranscripts')::int = 0, 'transcript is finished');
  perform pg_temp.denied(format('select public.chat_admin_reset_transcript(%L)', call_id), 'employee resetting a transcript');

  -- Meeting
  perform pg_temp.act_as(staff_a);
  grp := public.chat_create_group('Planning', array[hr_id, staff_b]);
  meeting := public.chat_start_call(grp, 'meeting', array[hr_id, staff_b]);
  perform public.chat_set_meeting_details(meeting, 'Weekly planning', 'Review leads');
  perform pg_temp.act_as(hr_id);
  perform public.chat_respond_call(meeting, true);
  perform pg_temp.denied(format('select public.chat_set_meeting_details(%L, ''x'', ''y'')', meeting), 'non-organiser setting details');
  perform public.chat_add_meeting_event(meeting, 'screen_on');
  perform public.chat_send_meeting_message(meeting, 'Agenda item one');
  perform pg_temp.check_that(jsonb_array_length(public.chat_meeting_chat(meeting)->'messages') = 1, 'meeting chat stores messages');
  perform pg_temp.check_that(public.chat_meeting_chats()->0->>'title' = 'Weekly planning', 'meeting chat is listed');
  perform pg_temp.check_that(not exists (select 1 from public.chat_messages where channel_id = grp and body = 'Agenda item one'), 'meeting chat stays out of the group');
  perform pg_temp.denied(format('select public.chat_admin_meeting_detail(%L)', meeting), 'employee opening admin meeting details');
  perform pg_temp.check_that(not exists (select 1 from public.chat_meeting_events e where e.call_id = meeting), 'employee cannot read meeting events');

  perform pg_temp.act_as(staff_b);
  perform pg_temp.denied(format('select public.chat_send_meeting_message(%L, ''hi'')', meeting), 'invitee who has not joined posting');
  perform pg_temp.act_as(null);
  update public.chat_calls set created_at = now() - interval '50 seconds' where id = meeting;
  perform pg_temp.act_as(staff_a);
  perform public.chat_call_heartbeat(meeting);
  perform pg_temp.check_that((select p.state from public.chat_call_participants p where p.call_id = meeting and p.user_id = staff_b) = 'ringing', 'meeting rings longer');
  perform pg_temp.act_as(null);
  update public.chat_calls set created_at = now() - interval '65 seconds' where id = meeting;
  perform pg_temp.act_as(staff_a);
  perform public.chat_close_stale_calls();
  perform pg_temp.check_that((select p.state from public.chat_call_participants p where p.call_id = meeting and p.user_id = staff_b) = 'missed', 'meeting invite times out');
  perform pg_temp.check_that((select status from public.chat_calls where id = meeting) = 'active', 'meeting continues');
  perform public.chat_end_call(meeting, true);

  perform pg_temp.act_as(admin_id);
  detail := public.chat_admin_meeting_detail(meeting);
  perform pg_temp.check_that(detail->>'agenda' = 'Review leads' and detail->>'groupName' = 'Planning', 'admin sees meeting details');
  perform pg_temp.check_that(jsonb_array_length(detail->'messages') = 1, 'admin sees meeting chat');
  perform pg_temp.check_that((select count(distinct e->>'kind') from jsonb_array_elements(detail->'events') e where e->>'kind' in ('created', 'invited', 'joined', 'screen_on', 'missed', 'left', 'ended')) = 7, 'admin sees meeting activity');
  perform pg_temp.check_that((public.chat_meeting_chat(meeting)->>'canPost')::boolean = false, 'admin outside the meeting reads only');

  -- Per-person history
  perform pg_temp.check_that((select (s->>'total')::int from jsonb_array_elements(public.chat_call_people_summary()) s where s->>'userId' = staff_a::text) = 3, 'admin summary counts a person''s calls');
  perform pg_temp.check_that(jsonb_array_length(public.chat_call_history_for(staff_a)) = 3, 'admin lists one person''s calls');
  perform pg_temp.check_that(exists (select 1 from jsonb_array_elements(public.chat_call_history_page()->'calls') c where c->>'title' = 'Weekly planning'), 'history shows meeting titles');
  perform pg_temp.act_as(staff_b);
  perform pg_temp.check_that(jsonb_array_length(public.chat_call_history_for(staff_a)) = 1, 'staff only see shared calls');
  perform pg_temp.check_that(jsonb_array_length(public.chat_call_people_summary()) = 2, 'staff summary only lists people they called with');
  perform pg_temp.check_that(jsonb_array_length(public.chat_call_history_for(null, 'meeting')) = 1, 'meetings filter works');
  perform pg_temp.act_as(null);
end;
$test$;

select 'gg_connect_meetings_transcripts passed' as result;

rollback;