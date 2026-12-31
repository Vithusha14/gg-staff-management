-- One-time cleanup. Run in the Supabase SQL editor. Not applied by the app.
-- Deletes sample/testing operational data.
-- Keeps login accounts: passwords (auth.users), usernames, emails, profiles,
-- staff_auth_identities, position catalog, Course Finder catalogue
-- (universities, courses, application portals, logos, covers, websites, rankings),
-- lead-distribution settings, monitoring settings, and mail/WhatsApp connections.
--
-- Supabase SQL editor cannot delete storage.objects. Leave Storage files in place.
-- Profile photos stay.

begin;

create or replace function pg_temp.clear_table(p_table text)
returns void
language plpgsql
as $$
begin
  if to_regclass('public.' || p_table) is not null then
    execute format('delete from public.%I', p_table);
  end if;
end;
$$;

do $safety$
begin
  if to_regclass('public.profiles') is null then
    raise exception 'public.profiles is missing. Cleanup aborted.';
  end if;
  if to_regclass('auth.users') is null then
    raise exception 'auth.users is missing. Cleanup aborted.';
  end if;
end
$safety$;

create temporary table cleanup_keep_snapshot (
  profiles_count integer not null,
  auth_users_count integer not null,
  identities_count integer not null,
  universities_count integer not null,
  courses_count integer not null,
  portals_count integer not null
) on commit drop;

insert into cleanup_keep_snapshot
select
  (select count(*) from public.profiles),
  (select count(*) from auth.users),
  case
    when to_regclass('public.staff_auth_identities') is null then 0
    else (select count(*) from public.staff_auth_identities)
  end,
  case
    when to_regclass('public.universities') is null then 0
    else (select count(*) from public.universities)
  end,
  case
    when to_regclass('public.courses') is null then 0
    else (select count(*) from public.courses)
  end,
  case
    when to_regclass('public.application_portals') is null then 0
    else (select count(*) from public.application_portals)
  end;

-- Chat / GG Connect history. Channel and team structure stay.
select pg_temp.clear_table('chat_call_pushes');
select pg_temp.clear_table('chat_call_transcripts');
select pg_temp.clear_table('chat_call_recordings');
select pg_temp.clear_table('chat_meeting_messages');
select pg_temp.clear_table('chat_meeting_events');
select pg_temp.clear_table('chat_signals');
select pg_temp.clear_table('chat_call_participants');
select pg_temp.clear_table('chat_calls');
select pg_temp.clear_table('chat_message_reactions');
select pg_temp.clear_table('chat_message_attachments');
select pg_temp.clear_table('chat_pins');
select pg_temp.clear_table('chat_reads');
select pg_temp.clear_table('chat_messages');
select pg_temp.clear_table('chat_typing');
select pg_temp.clear_table('chat_presence');

-- Legacy comms hub messages. Channel structure stays.
select pg_temp.clear_table('comm_messages');

-- WhatsApp inbox content. Connected accounts and secrets stay.
select pg_temp.clear_table('comm_whatsapp_messages');
select pg_temp.clear_table('comm_whatsapp_conversations');
select pg_temp.clear_table('comm_whatsapp_contacts');
select pg_temp.clear_table('comm_whatsapp_sync_jobs');
select pg_temp.clear_table('comm_whatsapp_webhook_events');
select pg_temp.clear_table('comm_whatsapp_audit');

-- Email inbox content. Mailbox connection tokens stay.
select pg_temp.clear_table('comm_email_messages');
select pg_temp.clear_table('comm_email_sync_state');
select pg_temp.clear_table('comm_email_templates');

-- Monitoring history. Settings, consents, and paired desktop devices stay.
select pg_temp.clear_table('staff_desktop_activity');
select pg_temp.clear_table('staff_monitoring_screenshots');
select pg_temp.clear_table('staff_monitoring_videos');
select pg_temp.clear_table('staff_activity_minutes');
select pg_temp.clear_table('staff_monitoring_devices');
select pg_temp.clear_table('staff_monitoring_views');
select pg_temp.clear_table('staff_monitoring_deletions');
select pg_temp.clear_table('staff_live_sessions');
select pg_temp.clear_table('staff_screen_shares');

-- Impersonation history. audit_logs.delegation_id is ON DELETE RESTRICT.
select pg_temp.clear_table('delegated_action_audit');
select pg_temp.clear_table('delegated_external_action_audit');
select pg_temp.clear_table('admin_impersonation_audit');
do $clear_audit_delegation$
begin
  if to_regclass('public.audit_logs') is not null
     and exists (
       select 1
       from information_schema.columns
       where table_schema = 'public'
         and table_name = 'audit_logs'
         and column_name = 'delegation_id'
     )
  then
    update public.audit_logs
    set delegation_id = null
    where delegation_id is not null;
  end if;
end
$clear_audit_delegation$;
select pg_temp.clear_table('admin_impersonation_sessions');

-- Lead children. Several lead FKs are ON DELETE RESTRICT.
select pg_temp.clear_table('lead_flag_events');
select pg_temp.clear_table('lead_flags');
select pg_temp.clear_table('lead_assignment_history');
select pg_temp.clear_table('lead_followups');
select pg_temp.clear_table('lead_attachments');
select pg_temp.clear_table('lead_removal_requests');
select pg_temp.clear_table('student_messages');
select pg_temp.clear_table('document_checklist_items');
select pg_temp.clear_table('document_checklists');
select pg_temp.clear_table('document_agreements');
select pg_temp.clear_table('document_interviews');
select pg_temp.clear_table('counselling_records');
select pg_temp.clear_table('admissions');
select pg_temp.clear_table('programme_quotations');
select pg_temp.clear_table('programme_shortlist');

-- Applications, payments, SOP, interviews, visa, office, finance.
select pg_temp.clear_table('application_payments');
select pg_temp.clear_table('sop_drafts');
select pg_temp.clear_table('interview_preps');
select pg_temp.clear_table('commission_entries');
select pg_temp.clear_table('student_applications');
select pg_temp.clear_table('visa_cases');
select pg_temp.clear_table('office_visitors');
select pg_temp.clear_table('office_appointments');
select pg_temp.clear_table('finance_revenue_entries');
select pg_temp.clear_table('ceo_approval_requests');
select pg_temp.clear_table('partner_meetings');
select pg_temp.clear_table('bd_partner_communications');
select pg_temp.clear_table('bd_cp_status');
select pg_temp.clear_table('bd_partners');
select pg_temp.clear_table('bd_daily_logs');
select pg_temp.clear_table('bd_expenses');
select pg_temp.clear_table('marketing_content');
select pg_temp.clear_table('marketing_campaigns');
select pg_temp.clear_table('company_document_registry');

-- Engineering sample rows.
select pg_temp.clear_table('eng_issue_attachments');
select pg_temp.clear_table('eng_repo_refs');
select pg_temp.clear_table('eng_issues');
select pg_temp.clear_table('eng_pull_requests');
select pg_temp.clear_table('eng_deployments');
select pg_temp.clear_table('eng_releases');
select pg_temp.clear_table('eng_project_members');
select pg_temp.clear_table('eng_repositories');
select pg_temp.clear_table('eng_projects');
select pg_temp.clear_table('eng_docs');
select pg_temp.clear_table('eng_health_checks');
select pg_temp.clear_table('training_progress');
select pg_temp.clear_table('training_modules');

-- Admin personal calendar items.
select pg_temp.clear_table('admin_calendar_items');

-- Daily work, HR, tasks, events.
select pg_temp.clear_table('work_report_attachments');
select pg_temp.clear_table('daily_work_reports');
select pg_temp.clear_table('employee_documents');
select pg_temp.clear_table('staff_personal_documents');
select pg_temp.clear_table('employee_followups');
select pg_temp.clear_table('petty_cash');
select pg_temp.clear_table('leave_requests');
select pg_temp.clear_table('tasks');
select pg_temp.clear_table('attendance');
select pg_temp.clear_table('staff_daily_attendance');
select pg_temp.clear_table('staff_presence');
select pg_temp.clear_table('reminder_dispatches');
select pg_temp.clear_table('company_events');
select pg_temp.clear_table('hr_policy_acknowledgements');
select pg_temp.clear_table('password_change_requests');
select pg_temp.clear_table('notifications');

-- Leads last, after every restrict child is gone.
select pg_temp.clear_table('leads');
select pg_temp.clear_table('audit_logs');

do $reset_distribution$
begin
  if to_regclass('public.lead_distribution_settings') is not null
     and exists (
       select 1
       from information_schema.columns
       where table_schema = 'public'
         and table_name = 'lead_distribution_settings'
         and column_name = 'last_assigned_staff_id'
     )
  then
    update public.lead_distribution_settings
    set last_assigned_staff_id = null
    where last_assigned_staff_id is not null;
  end if;
end
$reset_distribution$;

do $verify$
declare
  v_profiles integer;
  v_auth integer;
  v_identities integer;
  v_universities integer;
  v_courses integer;
  v_portals integer;
  v_keep cleanup_keep_snapshot%rowtype;
begin
  select * into v_keep from cleanup_keep_snapshot;
  select count(*) into v_profiles from public.profiles;
  select count(*) into v_auth from auth.users;
  if to_regclass('public.staff_auth_identities') is null then
    v_identities := 0;
  else
    select count(*) into v_identities from public.staff_auth_identities;
  end if;
  if to_regclass('public.universities') is null then
    v_universities := 0;
  else
    select count(*) into v_universities from public.universities;
  end if;
  if to_regclass('public.courses') is null then
    v_courses := 0;
  else
    select count(*) into v_courses from public.courses;
  end if;
  if to_regclass('public.application_portals') is null then
    v_portals := 0;
  else
    select count(*) into v_portals from public.application_portals;
  end if;

  if v_profiles <> v_keep.profiles_count
     or v_auth <> v_keep.auth_users_count
     or v_identities <> v_keep.identities_count then
    raise exception
      'Account rows changed during cleanup. profiles % -> %, auth.users % -> %, identities % -> %. Rolling back.',
      v_keep.profiles_count, v_profiles,
      v_keep.auth_users_count, v_auth,
      v_keep.identities_count, v_identities;
  end if;

  if v_universities <> v_keep.universities_count
     or v_courses <> v_keep.courses_count
     or v_portals <> v_keep.portals_count then
    raise exception
      'Course Finder catalogue changed during cleanup. universities % -> %, courses % -> %, portals % -> %. Rolling back.',
      v_keep.universities_count, v_universities,
      v_keep.courses_count, v_courses,
      v_keep.portals_count, v_portals;
  end if;
end
$verify$;

commit;

-- After a successful run, these should stay the same as before cleanup.
select
  (select count(*) from public.profiles) as profiles_kept,
  (select count(*) from auth.users) as auth_users_kept,
  case
    when to_regclass('public.staff_auth_identities') is null then 0
    else (select count(*) from public.staff_auth_identities)
  end as staff_auth_identities_kept,
  case
    when to_regclass('public.leads') is null then 0
    else (select count(*) from public.leads)
  end as leads_left,
  case
    when to_regclass('public.tasks') is null then 0
    else (select count(*) from public.tasks)
  end as tasks_left,
  case
    when to_regclass('public.leave_requests') is null then 0
    else (select count(*) from public.leave_requests)
  end as leave_left,
  case
    when to_regclass('public.notifications') is null then 0
    else (select count(*) from public.notifications)
  end as notifications_left,
  case
    when to_regclass('public.universities') is null then 0
    else (select count(*) from public.universities)
  end as universities_kept,
  case
    when to_regclass('public.courses') is null then 0
    else (select count(*) from public.courses)
  end as courses_kept,
  case
    when to_regclass('public.application_portals') is null then 0
    else (select count(*) from public.application_portals)
  end as portals_kept,
  case
    when to_regclass('public.programme_shortlist') is null then 0
    else (select count(*) from public.programme_shortlist)
  end as shortlist_left,
  case
    when to_regclass('public.programme_quotations') is null then 0
    else (select count(*) from public.programme_quotations)
  end as quotations_left;
