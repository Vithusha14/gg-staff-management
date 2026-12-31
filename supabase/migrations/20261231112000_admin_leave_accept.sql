-- Let Admin accept or reject a leave request as soon as it is submitted.
-- HR can still recommend first. Existing pending_hr rows become actionable for Admin.
-- Run this in the Supabase SQL editor. Safe to run more than once.

begin;

alter table public.leave_requests
  drop constraint if exists leave_request_workflow_fields;

alter table public.leave_requests
  add constraint leave_request_workflow_fields check (
    (
      status = 'pending_hr'
      and hr_recommendation is null
      and hr_reviewed_by is null
      and hr_reviewed_at is null
      and hr_review_note is null
      and admin_decision is null
      and admin_decided_by is null
      and admin_decided_at is null
      and admin_decision_note is null
      and cancelled_at is null
    )
    or (
      status = 'pending_admin'
      and hr_recommendation is not null
      and hr_reviewed_by is not null
      and hr_reviewed_at is not null
      and admin_decision is null
      and admin_decided_by is null
      and admin_decided_at is null
      and admin_decision_note is null
      and cancelled_at is null
    )
    or (
      status in ('approved', 'rejected')
      and admin_decision = status
      and admin_decided_by is not null
      and admin_decided_at is not null
      and cancelled_at is null
      and (
        (
          hr_recommendation is null
          and hr_reviewed_by is null
          and hr_reviewed_at is null
        )
        or (
          hr_recommendation is not null
          and hr_reviewed_by is not null
          and hr_reviewed_at is not null
        )
      )
    )
    or (
      status = 'cancelled'
      and hr_recommendation is null
      and hr_reviewed_by is null
      and hr_reviewed_at is null
      and admin_decision is null
      and admin_decided_by is null
      and admin_decided_at is null
      and admin_decision_note is null
      and cancelled_at is not null
    )
  );

create or replace function public.guard_leave_request_update()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if public.has_app_role(array['staff']::text[])
    and old.employee_id = (select auth.uid())
  then
    if old.status <> 'pending_hr'
      or new.status <> 'cancelled'
      or (
        (pg_catalog.to_jsonb(new) - array['status', 'cancelled_at', 'updated_at']::text[])
        is distinct from
        (pg_catalog.to_jsonb(old) - array['status', 'cancelled_at', 'updated_at']::text[])
      )
    then
      raise exception using
        errcode = '42501',
        message = 'A staff member may only cancel their own unreviewed leave request.';
    end if;

    new.cancelled_at := pg_catalog.now();
    return new;
  end if;

  if public.has_app_role(array['hr_manager']::text[]) then
    if old.status <> 'pending_hr'
      or new.hr_recommendation is null
      or (
        (pg_catalog.to_jsonb(new) - array[
          'status', 'hr_recommendation', 'hr_reviewed_by', 'hr_reviewed_at',
          'hr_review_note', 'updated_at'
        ]::text[])
        is distinct from
        (pg_catalog.to_jsonb(old) - array[
          'status', 'hr_recommendation', 'hr_reviewed_by', 'hr_reviewed_at',
          'hr_review_note', 'updated_at'
        ]::text[])
      )
    then
      raise exception using
        errcode = '42501',
        message = 'HR may review only pending leave requests.';
    end if;

    new.hr_reviewed_by := (select auth.uid());
    new.hr_reviewed_at := pg_catalog.now();
    new.status := 'pending_admin';
    return new;
  end if;

  if public.has_app_role(array['admin']::text[]) then
    if old.status not in ('pending_hr', 'pending_admin')
      or new.admin_decision not in ('approved', 'rejected')
      or (
        (pg_catalog.to_jsonb(new) - array[
          'status', 'admin_decision', 'admin_decided_by', 'admin_decided_at',
          'admin_decision_note', 'updated_at'
        ]::text[])
        is distinct from
        (pg_catalog.to_jsonb(old) - array[
          'status', 'admin_decision', 'admin_decided_by', 'admin_decided_at',
          'admin_decision_note', 'updated_at'
        ]::text[])
      )
    then
      raise exception using
        errcode = '42501',
        message = 'Admins may decide only open leave requests.';
    end if;

    new.admin_decided_by := (select auth.uid());
    new.admin_decided_at := pg_catalog.now();
    new.status := new.admin_decision;
    return new;
  end if;

  raise exception using
    errcode = '42501',
    message = 'Not authorized to update this leave request.';
end;
$function$;

drop policy if exists leave_requests_update_admin_decision on public.leave_requests;
create policy leave_requests_update_admin_decision
  on public.leave_requests for update to authenticated
  using (
    public.has_app_role(array['admin']::text[])
    and status in ('pending_hr', 'pending_admin')
  )
  with check (
    public.has_app_role(array['admin']::text[])
    and status in ('approved', 'rejected')
  );

create or replace function public.notify_leave_request()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  employee_name text;
begin
  select coalesce(
    nullif(pg_catalog.btrim(concat_ws(' ', p.first_name, p.last_name)), ''),
    p.username,
    'An employee'
  )
  into employee_name
  from public.profiles as p
  where p.id = new.employee_id;

  if tg_op = 'INSERT' then
    insert into public.notifications (user_id, created_by, notification_type, title, body)
    select
      reviewer.id,
      new.employee_id,
      'leave_request',
      'Leave request',
      employee_name || ' submitted a ' || new.leave_type || ' leave request.'
    from public.profiles as reviewer
    where reviewer.role in ('admin', 'hr_manager')
      and reviewer.employment_status = 'active'
      and reviewer.id <> new.employee_id;
  elsif tg_op = 'UPDATE'
    and old.status = 'pending_hr'
    and new.status = 'pending_admin'
  then
    insert into public.notifications (user_id, created_by, notification_type, title, body)
    select
      admin_profile.id,
      new.employee_id,
      'leave_request',
      'Leave request ready for Admin',
      employee_name || ' leave request is ready for Admin decision.'
    from public.profiles as admin_profile
    where admin_profile.role = 'admin'
      and admin_profile.employment_status = 'active';
  elsif tg_op = 'UPDATE'
    and new.status in ('approved', 'rejected')
    and old.status is distinct from new.status
  then
    insert into public.notifications (user_id, created_by, notification_type, title, body)
    values (
      new.employee_id,
      new.admin_decided_by,
      'leave_request',
      case when new.status = 'approved' then 'Leave approved' else 'Leave rejected' end,
      'Admin ' || new.status || ' your ' || new.leave_type || ' leave request.'
    );
  end if;

  return new;
end;
$$;

drop trigger if exists notify_leave_request on public.leave_requests;
create trigger notify_leave_request
  after insert or update on public.leave_requests
  for each row
  execute function public.notify_leave_request();

revoke all on function public.notify_leave_request() from public, anon, authenticated;

notify pgrst, 'reload schema';

commit;
