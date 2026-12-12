-- HR personal workflow parity with staff:
-- own tasks/todos, staff_daily_attendance rows, EOD submit to Admin.
-- Does not remove HR review of staff reports.

BEGIN;

-- ========== Tasks: HR can create/update/delete own todos ==========
DROP POLICY IF EXISTS tasks_insert_hr_self ON public.tasks;
CREATE POLICY tasks_insert_hr_self
  ON public.tasks FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role(ARRAY['hr_manager']::text[])
    AND created_by = (SELECT auth.uid())
    AND (assigned_to IS NULL OR assigned_to = (SELECT auth.uid()))
  );

DROP POLICY IF EXISTS tasks_update_hr_self ON public.tasks;
CREATE POLICY tasks_update_hr_self
  ON public.tasks FOR UPDATE TO authenticated
  USING (
    public.has_app_role(ARRAY['hr_manager']::text[])
    AND (
      created_by = (SELECT auth.uid())
      OR assigned_to = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    public.has_app_role(ARRAY['hr_manager']::text[])
    AND (
      created_by = (SELECT auth.uid())
      OR assigned_to = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS tasks_delete_hr_self ON public.tasks;
CREATE POLICY tasks_delete_hr_self
  ON public.tasks FOR DELETE TO authenticated
  USING (
    public.has_app_role(ARRAY['hr_manager']::text[])
    AND assigned_to = (SELECT auth.uid())
  );

-- ========== Daily attendance/report rows for HR self ==========
DROP POLICY IF EXISTS staff_daily_attendance_select_self ON public.staff_daily_attendance;
CREATE POLICY staff_daily_attendance_select_self
ON public.staff_daily_attendance
FOR SELECT
TO authenticated
USING (
  public.has_app_role(ARRAY['staff', 'hr_manager']::text[])
  AND user_id = (SELECT auth.uid())
);

DROP POLICY IF EXISTS staff_daily_attendance_insert_self ON public.staff_daily_attendance;
CREATE POLICY staff_daily_attendance_insert_self
ON public.staff_daily_attendance
FOR INSERT
TO authenticated
WITH CHECK (
  public.has_app_role(ARRAY['staff', 'hr_manager']::text[])
  AND user_id = (SELECT auth.uid())
);

-- HR can still read staff reports for review (unchanged intent)
DROP POLICY IF EXISTS staff_daily_attendance_select_hr ON public.staff_daily_attendance;
CREATE POLICY staff_daily_attendance_select_hr
ON public.staff_daily_attendance
FOR SELECT
TO authenticated
USING (
  public.has_app_role(ARRAY['hr_manager']::text[])
  AND (
    user_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = staff_daily_attendance.user_id
        AND p.role = 'staff'
    )
  )
);

-- PDF upload for own folder (staff + HR)
DROP POLICY IF EXISTS daily_report_pdfs_insert ON storage.objects;
CREATE POLICY daily_report_pdfs_insert
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'daily-work-report-pdfs'
  AND public.has_app_role(ARRAY['staff', 'hr_manager']::text[])
  AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
);

DROP POLICY IF EXISTS daily_report_pdfs_select ON storage.objects;
CREATE POLICY daily_report_pdfs_select
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'daily-work-report-pdfs'
  AND (
    public.has_app_role(ARRAY['admin']::text[])
    OR (
      public.has_app_role(ARRAY['hr_manager']::text[])
      AND (
        (storage.foldername(name))[1] = (SELECT auth.uid()::text)
        OR EXISTS (
          SELECT 1
          FROM public.profiles p
          WHERE p.id::text = (storage.foldername(name))[1]
            AND p.role = 'staff'
        )
      )
    )
    OR (
      public.has_app_role(ARRAY['staff']::text[])
      AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
    )
  )
);

-- ========== Submit EOD: staff -> HR+Admin notify; HR -> Admin only ==========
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
  p_overdue_tasks integer,
  p_achievements text DEFAULT NULL,
  p_report_data jsonb DEFAULT '{}'::jsonb,
  p_pdf_path text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_date date := (pg_catalog.now() AT TIME ZONE 'Asia/Colombo')::date;
  v_attendance_id uuid;
  v_report_id uuid;
  v_status text;
  v_is_hr boolean := public.has_app_role(ARRAY['hr_manager']::text[]);
  v_is_staff boolean := public.has_app_role(ARRAY['staff']::text[]);
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Authentication required.';
  END IF;

  IF NOT (v_is_staff OR v_is_hr) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Only staff or HR may submit this report.';
  END IF;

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
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Review the required report fields.';
  END IF;

  IF p_completed_tasks > p_total_tasks
    OR p_in_progress_tasks > p_total_tasks
    OR p_pending_tasks > p_total_tasks
    OR p_overdue_tasks > p_total_tasks
  THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Task counts cannot exceed the total task count.';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_user::text || ':' || v_date::text, 0)
  );

  SELECT a.id
  INTO v_attendance_id
  FROM public.attendance a
  WHERE a.employee_id = v_user
    AND a.work_date = v_date
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Check in first before submitting an evening report.';
  END IF;

  SELECT s.id, s.eod_status
  INTO v_report_id, v_status
  FROM public.staff_daily_attendance s
  WHERE s.user_id = v_user
    AND s.work_date = v_date
  FOR UPDATE;

  IF NOT FOUND THEN
    -- Auto-create morning row for HR/staff who checked in without planner save
    INSERT INTO public.staff_daily_attendance (user_id, work_date, attendance_id, work_mode, mood)
    VALUES (v_user, v_date, v_attendance_id, 'office', 3)
    RETURNING id, eod_status INTO v_report_id, v_status;
  END IF;

  IF v_status IN ('submitted', 'under_review', 'reviewed') THEN
    RAISE EXCEPTION USING ERRCODE = '23505', MESSAGE = 'This daily report has already been submitted.';
  END IF;

  UPDATE public.staff_daily_attendance
  SET
    attendance_id = v_attendance_id,
    eod_summary = pg_catalog.btrim(COALESCE(p_summary, '')),
    eod_incomplete = pg_catalog.btrim(COALESCE(p_incomplete, '')),
    eod_incomplete_reason = pg_catalog.btrim(COALESCE(p_incomplete_reason, '')),
    eod_completion = p_completion,
    eod_leads_contacted = p_leads_contacted,
    eod_registrations = p_registrations,
    eod_offers = p_offers,
    eod_blockers = pg_catalog.btrim(COALESCE(p_blockers, '')),
    eod_tomorrow = pg_catalog.btrim(COALESCE(p_tomorrow, '')),
    eod_declaration = p_declaration,
    eod_achievements = NULLIF(pg_catalog.btrim(COALESCE(p_achievements, '')), ''),
    eod_total_tasks = p_total_tasks,
    eod_completed_tasks = p_completed_tasks,
    eod_in_progress_tasks = p_in_progress_tasks,
    eod_pending_tasks = p_pending_tasks,
    eod_overdue_tasks = p_overdue_tasks,
    report_data = COALESCE(p_report_data, '{}'::jsonb),
    pdf_path = NULLIF(pg_catalog.btrim(COALESCE(p_pdf_path, '')), ''),
    eod_status = 'submitted',
    eod_submitted_at = pg_catalog.now(),
    eod_reviewed_by = NULL,
    eod_reviewed_at = NULL,
    eod_review_comment = NULL
  WHERE id = v_report_id;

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
    CASE
      WHEN v_is_hr THEN 'HR daily work report submitted'
      ELSE 'Daily work report submitted'
    END,
    pg_catalog.format(
      CASE
        WHEN v_is_hr THEN 'An HR manager submitted their daily work report for %s. Open Admin → Daily Work Reports to review.'
        ELSE 'A staff member submitted the daily work report for %s.'
      END,
      v_date
    )
  FROM public.profiles p
  WHERE p.employment_status IN ('active', 'on_leave')
    AND (
      (v_is_hr AND p.role = 'admin')
      OR (v_is_staff AND p.role IN ('hr_manager', 'admin'))
    );

  RETURN v_report_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.submit_staff_daily_report(
  text, text, text, integer, integer, integer, integer, text, text, text,
  integer, integer, integer, integer, integer, text, jsonb, text
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.submit_staff_daily_report(
  text, text, text, integer, integer, integer, integer, text, text, text,
  integer, integer, integer, integer, integer, text, jsonb, text
) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
