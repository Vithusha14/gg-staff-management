-- Run once AFTER staff_daily_attendance.sql (adds the evening-report columns).
alter table public.staff_daily_attendance
  add column if not exists eod_incomplete text,
  add column if not exists eod_incomplete_reason text,
  add column if not exists eod_completion smallint check (eod_completion between 0 and 100),
  add column if not exists eod_leads_contacted integer,
  add column if not exists eod_registrations integer,
  add column if not exists eod_offers integer,
  add column if not exists eod_declaration text
    check (eod_declaration in ('all_done', 'partial', 'not_filed'));

-- Optional: see which status values your tasks table accepts.
-- select pg_get_constraintdef(oid) from pg_constraint where conname = 'tasks_status_check';