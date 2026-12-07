-- Fixes both errors on /staff/dashboard:
--   1) column staff_daily_attendance.eod_status does not exist
--   2) permission denied for table staff_daily_attendance
-- Run the whole file once in Supabase -> SQL Editor. Safe to run again.
-- This replaces staff_daily_attendance_permissions.sql.

-- 1) Columns the app reads and writes -------------------------------------
alter table public.staff_daily_attendance
  add column if not exists check_in_at timestamptz,
  add column if not exists check_out_at timestamptz,
  add column if not exists work_mode text,
  add column if not exists mood smallint,
  add column if not exists focus text,
  add column if not exists is_late boolean not null default false,
  add column if not exists latitude double precision,
  add column if not exists longitude double precision,
  add column if not exists eod_summary text,
  add column if not exists eod_blockers text,
  add column if not exists eod_tomorrow text,
  add column if not exists eod_incomplete text,
  add column if not exists eod_incomplete_reason text,
  add column if not exists eod_completion smallint
    check (eod_completion between 0 and 100),
  add column if not exists eod_leads_contacted integer,
  add column if not exists eod_registrations integer,
  add column if not exists eod_offers integer,
  add column if not exists eod_declaration text
    check (eod_declaration in ('all_done', 'partial', 'not_filed')),
  add column if not exists eod_status text not null default 'draft'
    check (eod_status in ('draft', 'submitted', 'under_review', 'reviewed', 'revision_requested')),
  add column if not exists eod_submitted_at timestamptz,
  add column if not exists eod_reviewed_by uuid,
  add column if not exists eod_reviewed_at timestamptz,
  add column if not exists eod_review_comment text,
  add column if not exists eod_review_history jsonb not null default '[]'::jsonb,
  add column if not exists eod_total_tasks integer not null default 0,
  add column if not exists eod_completed_tasks integer not null default 0,
  add column if not exists eod_in_progress_tasks integer not null default 0,
  add column if not exists eod_pending_tasks integer not null default 0,
  add column if not exists eod_overdue_tasks integer not null default 0;

-- 2) Privileges -------------------------------------------------------------
grant usage on schema public to authenticated, service_role;
grant select, insert, update on public.staff_daily_attendance to authenticated;
grant all on public.staff_daily_attendance to service_role;

-- 3) Row Level Security -----------------------------------------------------
alter table public.staff_daily_attendance enable row level security;

drop policy if exists "staff_daily_select_own" on public.staff_daily_attendance;
create policy "staff_daily_select_own" on public.staff_daily_attendance
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "staff_daily_insert_own" on public.staff_daily_attendance;
create policy "staff_daily_insert_own" on public.staff_daily_attendance
  for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "staff_daily_update_own" on public.staff_daily_attendance;
create policy "staff_daily_update_own" on public.staff_daily_attendance
  for update to authenticated
  using (user_id = auth.uid()
         and coalesce(eod_status, 'draft') in ('draft', 'revision_requested'))
  with check (user_id = auth.uid()
              and coalesce(eod_status, 'draft') in ('draft', 'revision_requested', 'submitted'));

-- HR / Admin can read and review every row (needs public.profiles with id + role).
do $$
begin
  execute 'drop policy if exists "staff_daily_hr_all" on public.staff_daily_attendance';
  execute $p$
    create policy "staff_daily_hr_all" on public.staff_daily_attendance
      for all to authenticated
      using (exists (select 1 from public.profiles p
                     where p.id = auth.uid() and p.role in ('hr_manager', 'admin')))
      with check (exists (select 1 from public.profiles p
                          where p.id = auth.uid() and p.role in ('hr_manager', 'admin')))
  $p$;
exception when others then
  raise notice 'HR/Admin policy skipped: %', sqlerrm;
end $$;

-- 4) Evening report function ------------------------------------------------
-- Removes any older version first, so the signature always matches the app.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'submit_staff_daily_report'
  loop
    execute format('drop function %s', f.sig);
  end loop;
end $$;

create function public.submit_staff_daily_report(
  p_summary text,
  p_incomplete text,
  p_incomplete_reason text,
  p_completion integer,
  p_leads_contacted integer,
  p_registrations integer,
  p_offers integer,
  p_blockers text,
  p_tomorrow text,
  p_declaration text,
  p_total_tasks integer,
  p_completed_tasks integer,
  p_in_progress_tasks integer,
  p_pending_tasks integer,
  p_overdue_tasks integer
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := (now() at time zone 'Asia/Colombo')::date;
  v_row public.staff_daily_attendance%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;

  select * into v_row
  from public.staff_daily_attendance
  where user_id = auth.uid() and work_date::date = v_today
  for update;

  if not found then
    raise exception 'Check in before submitting a report' using errcode = 'P0002';
  end if;

  if v_row.eod_status in ('submitted', 'under_review', 'reviewed') then
    raise exception 'This daily report has already been submitted' using errcode = '23505';
  end if;

  update public.staff_daily_attendance set
    eod_summary = p_summary,
    eod_incomplete = p_incomplete,
    eod_incomplete_reason = nullif(p_incomplete_reason, ''),
    eod_completion = least(greatest(coalesce(p_completion, 0), 0), 100),
    eod_leads_contacted = p_leads_contacted,
    eod_registrations = p_registrations,
    eod_offers = p_offers,
    eod_blockers = p_blockers,
    eod_tomorrow = p_tomorrow,
    eod_declaration = p_declaration,
    eod_total_tasks = coalesce(p_total_tasks, 0),
    eod_completed_tasks = coalesce(p_completed_tasks, 0),
    eod_in_progress_tasks = coalesce(p_in_progress_tasks, 0),
    eod_pending_tasks = coalesce(p_pending_tasks, 0),
    eod_overdue_tasks = coalesce(p_overdue_tasks, 0),
    eod_status = 'submitted',
    eod_submitted_at = now(),
    check_out_at = coalesce(check_out_at, now())
  where id = v_row.id;

  return v_row.id;
end;
$$;

revoke all on function public.submit_staff_daily_report(
  text, text, text, integer, integer, integer, integer, text, text, text,
  integer, integer, integer, integer, integer) from public, anon;
grant execute on function public.submit_staff_daily_report(
  text, text, text, integer, integer, integer, integer, text, text, text,
  integer, integer, integer, integer, integer) to authenticated;

-- 5) Refresh the API schema cache --------------------------------------------
notify pgrst, 'reload schema';

-- Check: this should list eod_status, eod_review_history and the other eod_ columns.
select column_name
from information_schema.columns
where table_schema = 'public' and table_name = 'staff_daily_attendance'
order by ordinal_position;