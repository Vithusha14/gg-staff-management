
-- Preserve the existing report workflow while ensuring report submission
-- never checks staff out.
-- This replaces the existing function without modifying attendance/report rows.

BEGIN;

CREATE OR REPLACE FUNCTION public.submit_staff_daily_report(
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
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_date date :=
    (pg_catalog.now() AT TIME ZONE 'Asia/Colombo')::date;

  v_attendance_id uuid;
  v_report_id uuid;
  v_status text;
BEGIN
  -- Authentication
  IF v_user IS NULL THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'Authentication required.';
  END IF;

  -- Staff role validation
  IF NOT public.has_app_role(ARRAY['staff']::text[]) THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'Only active staff may submit this report.';
  END IF;

  -- Required field validation
  IF p_declaration IS NULL
    OR p_declaration NOT IN ('all_done', 'partial', 'not_filed')
    OR p_completion IS NULL
    OR p_completion NOT BETWEEN 0 AND 100
    OR p_leads_contacted IS NULL
    OR p_leads_contacted < 0
    OR p_registrations IS NULL
    OR p_registrations < 0
    OR p_offers IS NULL
    OR p_offers < 0
    OR p_total_tasks IS NULL
    OR p_total_tasks < 0
    OR p_completed_tasks IS NULL
    OR p_completed_tasks < 0
    OR p_in_progress_tasks IS NULL
    OR p_in_progress_tasks < 0
    OR p_pending_tasks IS NULL
    OR p_pending_tasks < 0
    OR p_overdue_tasks IS NULL
    OR p_overdue_tasks < 0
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

  -- Each task count must be within the total.
  -- Pending and overdue counts may overlap in the existing application logic.
  IF p_completed_tasks > p_total_tasks
    OR p_in_progress_tasks > p_total_tasks
    OR p_pending_tasks > p_total_tasks
    OR p_overdue_tasks > p_total_tasks
  THEN
    RAISE EXCEPTION USING
      ERRCODE = '22023',
      MESSAGE = 'Task counts cannot exceed the total task count.';
  END IF;

  -- Prevent simultaneous duplicate submissions.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      v_user::text || ':' || v_date::text,
      0
    )
  );

  -- Verify official attendance check-in.
  SELECT a.id
  INTO v_attendance_id
  FROM public.attendance a
  WHERE a.employee_id = v_user
    AND a.work_date = v_date
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING
      ERRCODE = '22023',
      MESSAGE = 'Check in first before submitting an evening report.';
  END IF;

  -- Use the existing morning attendance row.
  -- Do not create a new row or overwrite morning-plan data.
  SELECT d.id, d.eod_status
  INTO v_report_id, v_status
  FROM public.staff_daily_attendance d
  WHERE d.user_id = v_user
    AND d.work_date = v_date
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING
      ERRCODE = '22023',
      MESSAGE = 'Your daily attendance row is missing. Complete check-in first or contact HR.';
  END IF;

  -- Prevent duplicate submissions.
  IF v_status IN ('submitted', 'under_review', 'reviewed') THEN
    RAISE EXCEPTION USING
      ERRCODE = '23505',
      MESSAGE = 'This daily report has already been submitted.';
  END IF;

  IF v_status NOT IN ('draft', 'revision_requested') THEN
    RAISE EXCEPTION USING
      ERRCODE = '22023',
      MESSAGE = 'This report is not available for submission.';
  END IF;

  -- Save the EOD report.
  -- IMPORTANT: Do not update either check_out_at column here.
  UPDATE public.staff_daily_attendance
  SET
    eod_summary =
      NULLIF(pg_catalog.btrim(COALESCE(p_summary, '')), ''),

    eod_incomplete =
      NULLIF(pg_catalog.btrim(COALESCE(p_incomplete, '')), ''),

    eod_incomplete_reason =
      NULLIF(pg_catalog.btrim(COALESCE(p_incomplete_reason, '')), ''),

    eod_completion = p_completion,
    eod_leads_contacted = p_leads_contacted,
    eod_registrations = p_registrations,
    eod_offers = p_offers,

    eod_total_tasks = p_total_tasks,
    eod_completed_tasks = p_completed_tasks,
    eod_in_progress_tasks = p_in_progress_tasks,
    eod_pending_tasks = p_pending_tasks,
    eod_overdue_tasks = p_overdue_tasks,

    eod_blockers =
      NULLIF(pg_catalog.btrim(COALESCE(p_blockers, '')), ''),

    eod_tomorrow =
      NULLIF(pg_catalog.btrim(COALESCE(p_tomorrow, '')), ''),

    eod_declaration = p_declaration,

    eod_status = 'submitted',
    eod_submitted_at = pg_catalog.now(),

    -- Reset review details when resubmitting a revision.
    eod_reviewed_by = NULL,
    eod_reviewed_at = NULL,
    eod_review_comment = NULL

  WHERE id = v_report_id
  RETURNING id INTO v_report_id;

  -- Notify HR managers and Admins.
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
      'A staff member submitted the daily work report for %s.',
      v_date
    )
  FROM public.profiles p
  WHERE p.role IN ('hr_manager', 'admin')
    AND p.employment_status IN ('active', 'on_leave');

  RETURN v_report_id;
END;
$function$;

-- Restrict execution to authenticated users.
REVOKE ALL ON FUNCTION public.submit_staff_daily_report(
  text, text, text, integer, integer, integer, integer, text, text, text,
  integer, integer, integer, integer, integer
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.submit_staff_daily_report(
  text, text, text, integer, integer, integer, integer, text, text, text,
  integer, integer, integer, integer, integer
) TO authenticated;

-- Refresh Supabase API schema cache.
NOTIFY pgrst, 'reload schema';

COMMIT;
