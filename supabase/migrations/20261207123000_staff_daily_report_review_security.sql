BEGIN;

LOCK TABLE public.staff_daily_attendance
IN SHARE ROW EXCLUSIVE MODE;

-- =====================================================
-- 1. ADD DAILY REPORT AND REVIEW COLUMNS
-- =====================================================

ALTER TABLE public.staff_daily_attendance
  ADD COLUMN IF NOT EXISTS eod_status text NOT NULL DEFAULT 'draft',
  ADD COLUMN IF NOT EXISTS eod_submitted_at timestamptz,
  ADD COLUMN IF NOT EXISTS eod_total_tasks integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS eod_completed_tasks integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS eod_in_progress_tasks integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS eod_pending_tasks integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS eod_overdue_tasks integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS eod_reviewed_by uuid
    REFERENCES public.profiles(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS eod_reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS eod_review_comment text,
  ADD COLUMN IF NOT EXISTS eod_review_history jsonb NOT NULL DEFAULT '[]'::jsonb;


-- =====================================================
-- 2. REPORT STATUS CONSTRAINT
-- =====================================================

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.staff_daily_attendance'::regclass
      AND conname = 'staff_daily_attendance_eod_status_check'
  ) THEN
    ALTER TABLE public.staff_daily_attendance
      ADD CONSTRAINT staff_daily_attendance_eod_status_check
      CHECK (
        eod_status IN (
          'draft',
          'submitted',
          'under_review',
          'reviewed',
          'revision_requested'
        )
      );
  END IF;
END;
$$;


-- Preserve existing report data and update only its status.
UPDATE public.staff_daily_attendance
SET
  eod_status = 'submitted',
  eod_submitted_at = COALESCE(
    eod_submitted_at,
    check_out_at,
    check_in_at,
    pg_catalog.now()
  )
WHERE eod_declaration IS NOT NULL
  AND eod_status = 'draft';


-- =====================================================
-- 3. ENSURE ONE RECORD PER STAFF MEMBER PER DAY
-- =====================================================

DO $$
DECLARE
  v_has_nulls boolean;
  v_has_duplicates boolean;
  v_has_unique_index boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM public.staff_daily_attendance
    WHERE user_id IS NULL
       OR work_date IS NULL
  )
  INTO v_has_nulls;

  IF v_has_nulls THEN
    RAISE EXCEPTION
      'NULL user_id/work_date values found. Resolve them before applying this migration.';
  END IF;

  ALTER TABLE public.staff_daily_attendance
    ALTER COLUMN user_id SET NOT NULL,
    ALTER COLUMN work_date SET NOT NULL;

  SELECT EXISTS (
    SELECT 1
    FROM public.staff_daily_attendance
    GROUP BY user_id, work_date
    HAVING COUNT(*) > 1
  )
  INTO v_has_duplicates;

  IF v_has_duplicates THEN
    RAISE EXCEPTION
      'Duplicate daily attendance records found. Resolve duplicates before applying this migration.';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_index i
    WHERE i.indrelid = 'public.staff_daily_attendance'::regclass
      AND i.indisunique
      AND i.indisvalid
      AND i.indpred IS NULL
      AND i.indexprs IS NULL
      AND i.indnkeyatts = 2
      AND (
        SELECT pg_catalog.array_agg(
          a.attname::text ORDER BY k.ordinality
        )
        FROM pg_catalog.unnest(i.indkey)
          WITH ORDINALITY AS k(attnum, ordinality)
        JOIN pg_catalog.pg_attribute a
          ON a.attrelid = i.indrelid
         AND a.attnum = k.attnum
        WHERE k.ordinality <= i.indnkeyatts
      ) = ARRAY['user_id', 'work_date']::text[]
  )
  INTO v_has_unique_index;

  IF NOT v_has_unique_index THEN
    CREATE UNIQUE INDEX staff_daily_attendance_user_work_date_uidx
      ON public.staff_daily_attendance (user_id, work_date);
  END IF;
END;
$$;


-- =====================================================
-- 4. TABLE PERMISSIONS
-- =====================================================

ALTER TABLE public.staff_daily_attendance
  ENABLE ROW LEVEL SECURITY;

GRANT SELECT
ON TABLE public.staff_daily_attendance
TO authenticated;


-- Staff can INSERT only their morning attendance fields.
REVOKE INSERT
ON TABLE public.staff_daily_attendance
FROM PUBLIC, anon, authenticated;

GRANT INSERT (
  user_id,
  work_date,
  check_in_at,
  work_mode,
  mood,
  focus,
  is_late,
  latitude,
  longitude
)
ON TABLE public.staff_daily_attendance
TO authenticated;


-- =====================================================
-- 5. STAFF INSERT POLICY
-- =====================================================

DROP POLICY IF EXISTS "staff insert own attendance"
ON public.staff_daily_attendance;

DROP POLICY IF EXISTS staff_daily_attendance_insert_self
ON public.staff_daily_attendance;

CREATE POLICY staff_daily_attendance_insert_self
ON public.staff_daily_attendance
FOR INSERT
TO authenticated
WITH CHECK (
  public.has_app_role(ARRAY['staff']::text[])
  AND user_id = (SELECT auth.uid())
);


-- Staff must not insert an EOD report directly.
DROP POLICY IF EXISTS staff_daily_attendance_report_insert_guard
ON public.staff_daily_attendance;

CREATE POLICY staff_daily_attendance_report_insert_guard
ON public.staff_daily_attendance
AS RESTRICTIVE
FOR INSERT
TO authenticated
WITH CHECK (
  NOT public.has_app_role(ARRAY['staff']::text[])
  OR (
    COALESCE(eod_status, 'draft') = 'draft'
    AND eod_submitted_at IS NULL
    AND COALESCE(eod_summary, '') = ''
    AND COALESCE(eod_blockers, '') = ''
    AND COALESCE(eod_tomorrow, '') = ''
    AND COALESCE(eod_incomplete, '') = ''
    AND COALESCE(eod_incomplete_reason, '') = ''
    AND eod_completion IS NULL
    AND eod_leads_contacted IS NULL
    AND eod_registrations IS NULL
    AND eod_offers IS NULL
    AND eod_declaration IS NULL
    AND COALESCE(eod_total_tasks, 0) = 0
    AND COALESCE(eod_completed_tasks, 0) = 0
    AND COALESCE(eod_in_progress_tasks, 0) = 0
    AND COALESCE(eod_pending_tasks, 0) = 0
    AND COALESCE(eod_overdue_tasks, 0) = 0
    AND eod_reviewed_by IS NULL
    AND eod_reviewed_at IS NULL
    AND COALESCE(eod_review_comment, '') = ''
    AND COALESCE(eod_review_history, '[]'::jsonb) = '[]'::jsonb
  )
);


-- =====================================================
-- 6. REMOVE DIRECT STAFF UPDATE ACCESS
-- =====================================================

DROP POLICY IF EXISTS "staff update own attendance"
ON public.staff_daily_attendance;

DROP POLICY IF EXISTS staff_daily_attendance_update_self
ON public.staff_daily_attendance;

DROP POLICY IF EXISTS staff_daily_attendance_update_admin
ON public.staff_daily_attendance;

DROP POLICY IF EXISTS staff_daily_attendance_update_hr
ON public.staff_daily_attendance;


REVOKE UPDATE
ON TABLE public.staff_daily_attendance
FROM PUBLIC, anon, authenticated;


REVOKE UPDATE (
  eod_summary,
  eod_blockers,
  eod_tomorrow,
  eod_incomplete,
  eod_incomplete_reason,
  eod_completion,
  eod_leads_contacted,
  eod_registrations,
  eod_offers,
  eod_declaration,
  eod_status,
  eod_submitted_at,
  eod_total_tasks,
  eod_completed_tasks,
  eod_in_progress_tasks,
  eod_pending_tasks,
  eod_overdue_tasks,
  eod_reviewed_by,
  eod_reviewed_at,
  eod_review_comment,
  eod_review_history
)
ON TABLE public.staff_daily_attendance
FROM PUBLIC, anon, authenticated;


-- HR/Admin can update only review-related columns.
GRANT UPDATE (
  eod_status,
  eod_reviewed_by,
  eod_reviewed_at,
  eod_review_comment,
  eod_review_history
)
ON TABLE public.staff_daily_attendance
TO authenticated;


-- Restrictive policy: Staff cannot directly edit EOD reports.
DROP POLICY IF EXISTS staff_daily_attendance_report_update_guard
ON public.staff_daily_attendance;

CREATE POLICY staff_daily_attendance_report_update_guard
ON public.staff_daily_attendance
AS RESTRICTIVE
FOR UPDATE
TO authenticated
USING (true)
WITH CHECK (
  NOT public.has_app_role(ARRAY['staff']::text[])
  OR (
    COALESCE(eod_status, 'draft') = 'draft'
    AND eod_submitted_at IS NULL
    AND COALESCE(eod_summary, '') = ''
    AND COALESCE(eod_blockers, '') = ''
    AND COALESCE(eod_tomorrow, '') = ''
    AND COALESCE(eod_incomplete, '') = ''
    AND COALESCE(eod_incomplete_reason, '') = ''
    AND eod_completion IS NULL
    AND eod_leads_contacted IS NULL
    AND eod_registrations IS NULL
    AND eod_offers IS NULL
    AND eod_declaration IS NULL
    AND COALESCE(eod_total_tasks, 0) = 0
    AND COALESCE(eod_completed_tasks, 0) = 0
    AND COALESCE(eod_in_progress_tasks, 0) = 0
    AND COALESCE(eod_pending_tasks, 0) = 0
    AND COALESCE(eod_overdue_tasks, 0) = 0
    AND eod_reviewed_by IS NULL
    AND eod_reviewed_at IS NULL
    AND COALESCE(eod_review_comment, '') = ''
    AND COALESCE(eod_review_history, '[]'::jsonb) = '[]'::jsonb
  )
);


-- =====================================================
-- 7. HR MANAGER REVIEW POLICY
-- =====================================================

DROP POLICY IF EXISTS staff_daily_attendance_report_review_hr
ON public.staff_daily_attendance;

CREATE POLICY staff_daily_attendance_report_review_hr
ON public.staff_daily_attendance
FOR UPDATE
TO authenticated
USING (
  public.has_app_role(ARRAY['hr_manager']::text[])
  AND eod_status IN ('submitted', 'under_review')
  AND EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = staff_daily_attendance.user_id
      AND p.role = 'staff'
  )
)
WITH CHECK (
  public.has_app_role(ARRAY['hr_manager']::text[])
  AND eod_status IN (
    'under_review',
    'reviewed',
    'revision_requested'
  )
  AND eod_reviewed_by = (SELECT auth.uid())
  AND eod_reviewed_at IS NOT NULL
  AND EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = staff_daily_attendance.user_id
      AND p.role = 'staff'
  )
);


-- =====================================================
-- 8. ADMIN REVIEW POLICY
-- =====================================================

DROP POLICY IF EXISTS staff_daily_attendance_report_review_admin
ON public.staff_daily_attendance;

CREATE POLICY staff_daily_attendance_report_review_admin
ON public.staff_daily_attendance
FOR UPDATE
TO authenticated
USING (
  public.has_app_role(ARRAY['admin']::text[])
  AND eod_status IN ('submitted', 'under_review')
)
WITH CHECK (
  public.has_app_role(ARRAY['admin']::text[])
  AND eod_status IN (
    'under_review',
    'reviewed',
    'revision_requested'
  )
  AND eod_reviewed_by = (SELECT auth.uid())
  AND eod_reviewed_at IS NOT NULL
);


-- =====================================================
-- 9. STAFF DAILY REPORT SUBMISSION FUNCTION
-- =====================================================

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

  v_official_check_out_at timestamptz;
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
  SELECT a.check_out_at
  INTO v_official_check_out_at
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
  -- Morning attendance and plan fields remain unchanged.
  UPDATE public.staff_daily_attendance
  SET
    check_out_at = COALESCE(
      check_out_at,
      v_official_check_out_at,
      pg_catalog.now()
    ),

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

    -- Save task counts.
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


  -- ===================================================
  -- 10. NOTIFY HR MANAGERS AND ADMINS
  -- ===================================================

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


-- =====================================================
-- 11. FUNCTION PERMISSIONS
-- =====================================================

REVOKE ALL ON FUNCTION public.submit_staff_daily_report(
  text,
  text,
  text,
  integer,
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
)
FROM PUBLIC, anon, authenticated;


GRANT EXECUTE ON FUNCTION public.submit_staff_daily_report(
  text,
  text,
  text,
  integer,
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
)
TO authenticated;


-- Refresh Supabase/PostgREST schema cache.
NOTIFY pgrst, 'reload schema';


COMMIT;