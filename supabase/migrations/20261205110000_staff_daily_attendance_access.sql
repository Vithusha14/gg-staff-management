
-- Secure access for staff daily plans and end-of-day reports.
-- Requires:
-- 1. public.staff_daily_attendance
-- 2. public.attendance
-- 3. public.profiles
-- 4. public.notifications
-- 5. public.has_app_role(text[])

BEGIN;

-- The daily workflow predates the tracked migrations. Create its existing
-- table only when absent so a clean migration run is self-contained while
-- installations that already have staff_daily_attendance keep their data.
CREATE TABLE IF NOT EXISTS public.staff_daily_attendance (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  work_date date NOT NULL,
  check_in_at timestamptz,
  check_out_at timestamptz,
  work_mode text,
  mood smallint,
  focus text,
  is_late boolean NOT NULL DEFAULT false,
  latitude double precision,
  longitude double precision,
  eod_summary text,
  eod_blockers text,
  eod_tomorrow text,
  eod_incomplete text,
  eod_incomplete_reason text,
  eod_completion smallint CHECK (eod_completion BETWEEN 0 AND 100),
  eod_leads_contacted integer,
  eod_registrations integer,
  eod_offers integer,
  eod_declaration text CHECK (eod_declaration IN ('all_done', 'partial', 'not_filed')),
  CONSTRAINT staff_daily_attendance_user_work_date_key UNIQUE (user_id, work_date)
);

-- -----------------------------------------------------
-- 1. Add daily report and review columns
-- -----------------------------------------------------

ALTER TABLE public.staff_daily_attendance
  ADD COLUMN IF NOT EXISTS eod_status text NOT NULL DEFAULT 'draft',
  ADD COLUMN IF NOT EXISTS eod_submitted_at timestamptz,
  ADD COLUMN IF NOT EXISTS eod_total_tasks integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS eod_completed_tasks integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS eod_in_progress_tasks integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS eod_pending_tasks integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS eod_overdue_tasks integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS eod_reviewed_by uuid REFERENCES public.profiles(id),
  ADD COLUMN IF NOT EXISTS eod_reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS eod_review_comment text,
  ADD COLUMN IF NOT EXISTS eod_review_history jsonb NOT NULL DEFAULT '[]'::jsonb;

-- Add status constraint safely for existing databases.
ALTER TABLE public.staff_daily_attendance
  DROP CONSTRAINT IF EXISTS staff_daily_attendance_eod_status_check;

ALTER TABLE public.staff_daily_attendance
  ADD CONSTRAINT staff_daily_attendance_eod_status_check
  CHECK (eod_status IN (
    'draft',
    'submitted',
    'under_review',
    'reviewed',
    'revision_requested'
  ));

-- Preserve existing reports.
UPDATE public.staff_daily_attendance
SET eod_status = 'submitted',
    eod_submitted_at = COALESCE(
      eod_submitted_at,
      check_out_at,
      check_in_at
    )
WHERE eod_declaration IS NOT NULL
  AND eod_status = 'draft';

-- -----------------------------------------------------
-- 2. Enable RLS
-- -----------------------------------------------------

ALTER TABLE public.staff_daily_attendance ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON TABLE public.staff_daily_attendance TO authenticated;

-- Remove only policies managed by this migration.
DROP POLICY IF EXISTS staff_daily_attendance_select_self
  ON public.staff_daily_attendance;

DROP POLICY IF EXISTS staff_daily_attendance_select_hr
  ON public.staff_daily_attendance;

DROP POLICY IF EXISTS staff_daily_attendance_select_admin
  ON public.staff_daily_attendance;

DROP POLICY IF EXISTS staff_daily_attendance_insert_self
  ON public.staff_daily_attendance;

DROP POLICY IF EXISTS staff_daily_attendance_insert_admin
  ON public.staff_daily_attendance;

DROP POLICY IF EXISTS staff_daily_attendance_update_self
  ON public.staff_daily_attendance;

DROP POLICY IF EXISTS staff_daily_attendance_update_admin
  ON public.staff_daily_attendance;

-- Staff can read their own attendance and reports.
CREATE POLICY staff_daily_attendance_select_self
ON public.staff_daily_attendance
FOR SELECT
TO authenticated
USING (
  public.has_app_role(ARRAY['staff']::text[])
  AND user_id = (SELECT auth.uid())
);

-- HR can read non-admin staff reports.
CREATE POLICY staff_daily_attendance_select_hr
ON public.staff_daily_attendance
FOR SELECT
TO authenticated
USING (
  public.has_app_role(ARRAY['hr_manager']::text[])
  AND EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = staff_daily_attendance.user_id
      AND p.role = 'staff'
  )
);

-- Admin can read all reports.
CREATE POLICY staff_daily_attendance_select_admin
ON public.staff_daily_attendance
FOR SELECT
TO authenticated
USING (
  public.has_app_role(ARRAY['admin']::text[])
);

-- Staff can insert only their own attendance row.
CREATE POLICY staff_daily_attendance_insert_self
ON public.staff_daily_attendance
FOR INSERT
TO authenticated
WITH CHECK (
  public.has_app_role(ARRAY['staff']::text[])
  AND user_id = (SELECT auth.uid())
);

-- Admin insert permission.
CREATE POLICY staff_daily_attendance_insert_admin
ON public.staff_daily_attendance
FOR INSERT
TO authenticated
WITH CHECK (
  public.has_app_role(ARRAY['admin']::text[])
);

-- Staff direct updates are not allowed.
-- Reports must be submitted using the secure RPC function.
REVOKE UPDATE ON TABLE public.staff_daily_attendance FROM authenticated;

-- HR/Admin may update only review-related columns.
GRANT UPDATE (
  eod_status,
  eod_reviewed_by,
  eod_reviewed_at,
  eod_review_comment,
  eod_review_history
)
ON TABLE public.staff_daily_attendance
TO authenticated;

-- -----------------------------------------------------
-- 3. Secure report submission function
-- -----------------------------------------------------

CREATE OR REPLACE FUNCTION public.submit_staff_daily_report(
  p_summary text,
  p_incomplete text,
  p_incomplete_reason text,
  p_completion smallint,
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
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_date date := (now() AT TIME ZONE 'Asia/Colombo')::date;
  v_attendance public.attendance%ROWTYPE;
  v_report_id uuid;
  v_status text;
  v_staff_name text;
BEGIN
  -- Authentication check.
  IF v_user IS NULL THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'Authentication required.';
  END IF;

  -- Only active staff may submit reports.
  IF NOT public.has_app_role(ARRAY['staff']::text[]) THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'Only active staff may submit this report.';
  END IF;

  -- Validate report fields.
  IF p_declaration IS NULL
    OR p_declaration NOT IN ('all_done', 'partial', 'not_filed')
    OR p_completion IS NULL
    OR p_completion NOT BETWEEN 0 AND 100
    OR p_leads_contacted IS NULL OR p_leads_contacted < 0
    OR p_registrations IS NULL OR p_registrations < 0
    OR p_offers IS NULL OR p_offers < 0
    OR p_total_tasks IS NULL OR p_total_tasks < 0
    OR p_completed_tasks IS NULL OR p_completed_tasks < 0
    OR p_in_progress_tasks IS NULL OR p_in_progress_tasks < 0
    OR p_pending_tasks IS NULL OR p_pending_tasks < 0
    OR p_overdue_tasks IS NULL OR p_overdue_tasks < 0
    OR (
      pg_catalog.btrim(COALESCE(p_summary, '')) = ''
      AND pg_catalog.btrim(COALESCE(p_incomplete, '')) = ''
    )
    OR (
      pg_catalog.btrim(COALESCE(p_incomplete, '')) <> ''
      AND pg_catalog.btrim(COALESCE(p_incomplete_reason, '')) = ''
    )
  THEN
    RAISE EXCEPTION USING
      ERRCODE = '22023',
      MESSAGE = 'Review the required report fields.';
  END IF;

  -- Task totals must be consistent.
  IF p_completed_tasks + p_in_progress_tasks
      + p_pending_tasks + p_overdue_tasks <> p_total_tasks THEN
    RAISE EXCEPTION USING
      ERRCODE = '22023',
      MESSAGE = 'Task totals do not match the report.';
  END IF;

  -- Verify today's check-in.
  SELECT *
  INTO v_attendance
  FROM public.attendance
  WHERE employee_id = v_user
    AND work_date = v_date
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING
      ERRCODE = '22023',
      MESSAGE = 'Check in first before submitting an evening report.';
  END IF;

  -- Lock existing daily report.
  SELECT id, eod_status
  INTO v_report_id, v_status
  FROM public.staff_daily_attendance
  WHERE user_id = v_user
    AND work_date = v_date
  FOR UPDATE;

  IF FOUND AND v_status IN ('submitted', 'under_review', 'reviewed') THEN
    RAISE EXCEPTION USING
      ERRCODE = '23505',
      MESSAGE = 'This daily report has already been submitted.';
  END IF;

  -- Create a report if today's attendance row does not exist.
  IF v_report_id IS NULL THEN

    INSERT INTO public.staff_daily_attendance (
      user_id,
      work_date,
      check_in_at,
      work_mode,
      is_late,
      eod_summary,
      eod_incomplete,
      eod_incomplete_reason,
      eod_completion,
      eod_leads_contacted,
      eod_registrations,
      eod_offers,
      eod_blockers,
      eod_tomorrow,
      eod_declaration,
      check_out_at,
      eod_status,
      eod_submitted_at,
      eod_total_tasks,
      eod_completed_tasks,
      eod_in_progress_tasks,
      eod_pending_tasks,
      eod_overdue_tasks
    )
    VALUES (
      v_user,
      v_date,
      v_attendance.check_in_at,
      'office',
      false,
      NULLIF(pg_catalog.btrim(p_summary), ''),
      NULLIF(pg_catalog.btrim(p_incomplete), ''),
      NULLIF(pg_catalog.btrim(p_incomplete_reason), ''),
      p_completion,
      p_leads_contacted,
      p_registrations,
      p_offers,
      NULLIF(pg_catalog.btrim(p_blockers), ''),
      NULLIF(pg_catalog.btrim(p_tomorrow), ''),
      p_declaration,
      COALESCE(v_attendance.check_out_at, now()),
      'submitted',
      now(),
      p_total_tasks,
      p_completed_tasks,
      p_in_progress_tasks,
      p_pending_tasks,
      p_overdue_tasks
    )
    RETURNING id INTO v_report_id;

  ELSE

    UPDATE public.staff_daily_attendance
    SET
      eod_summary = NULLIF(pg_catalog.btrim(p_summary), ''),
      eod_incomplete = NULLIF(pg_catalog.btrim(p_incomplete), ''),
      eod_incomplete_reason = NULLIF(pg_catalog.btrim(p_incomplete_reason), ''),
      eod_completion = p_completion,
      eod_leads_contacted = p_leads_contacted,
      eod_registrations = p_registrations,
      eod_offers = p_offers,
      eod_total_tasks = p_total_tasks,
      eod_completed_tasks = p_completed_tasks,
      eod_in_progress_tasks = p_in_progress_tasks,
      eod_pending_tasks = p_pending_tasks,
      eod_overdue_tasks = p_overdue_tasks,
      eod_blockers = NULLIF(pg_catalog.btrim(p_blockers), ''),
      eod_tomorrow = NULLIF(pg_catalog.btrim(p_tomorrow), ''),
      eod_declaration = p_declaration,
      check_out_at = COALESCE(
        check_out_at,
        v_attendance.check_out_at,
        now()
      ),
      eod_status = 'submitted',
      eod_submitted_at = now(),
      eod_reviewed_by = NULL,
      eod_reviewed_at = NULL,
      eod_review_comment = NULL
    WHERE id = v_report_id;

  END IF;

  -- Notify active HR Managers and Admins.
  SELECT pg_catalog.concat_ws(' ', first_name, last_name)
  INTO v_staff_name
  FROM public.profiles
  WHERE id = v_user;

  INSERT INTO public.notifications (
    user_id,
    created_by,
    notification_type,
    title,
    body
  )
  SELECT
    p.id,
    v_user,
    'daily_work_report_submitted',
    'Daily work report submitted',
    pg_catalog.format(
      '%s submitted the daily work report for %s.',
      COALESCE(NULLIF(v_staff_name, ''), 'A staff member'),
      v_date
    )
  FROM public.profiles p
  WHERE p.role IN ('hr_manager', 'admin')
    AND p.employment_status IN ('active', 'on_leave');

  RETURN v_report_id;
END;
$function$;

-- -----------------------------------------------------
-- 4. Function permissions
-- -----------------------------------------------------

REVOKE ALL ON FUNCTION public.submit_staff_daily_report(
  text,
  text,
  text,
  smallint,
  integer,
  integer,
  integer,
  text,
  text,
  text,
  integer,
  integer,
  integer,
  integer,
  integer
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.submit_staff_daily_report(
  text,
  text,
  text,
  smallint,
  integer,
  integer,
  integer,
  text,
  text,
  text,
  integer,
  integer,
  integer,
  integer,
  integer
) TO authenticated;

-- Refresh PostgREST schema cache.
NOTIFY pgrst, 'reload schema';

COMMIT;
