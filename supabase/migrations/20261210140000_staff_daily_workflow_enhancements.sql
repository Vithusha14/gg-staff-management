-- Staff daily workflow enhancements:
-- - Extend tasks for daily planning (work_date, category, notes, sort)
-- - Extend staff_daily_attendance with JSONB report snapshot + PDF path
-- - Private storage bucket for daily report PDFs
-- - Updated submit RPC that stores snapshot without checking out

BEGIN;

-- -----------------------------------------------------
-- 1. Tasks: daily planning columns
-- -----------------------------------------------------

ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS work_date date,
  ADD COLUMN IF NOT EXISTS category text,
  ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS progress_notes text,
  ADD COLUMN IF NOT EXISTS attendance_id uuid REFERENCES public.attendance (id) ON DELETE SET NULL;

COMMENT ON COLUMN public.tasks.work_date IS
  'Colombo-local working date for daily planner tasks.';
COMMENT ON COLUMN public.tasks.category IS
  'Planner category key (e.g. visa_files, cas_followup).';
COMMENT ON COLUMN public.tasks.progress_notes IS
  'Staff progress notes updated during the day.';

CREATE INDEX IF NOT EXISTS tasks_assigned_work_date_idx
  ON public.tasks (assigned_to, work_date);

CREATE INDEX IF NOT EXISTS tasks_attendance_id_idx
  ON public.tasks (attendance_id)
  WHERE attendance_id IS NOT NULL;

-- Backfill work_date from due_at / created_at for existing rows.
UPDATE public.tasks
SET work_date = COALESCE(
  (due_at AT TIME ZONE 'Asia/Colombo')::date,
  (created_at AT TIME ZONE 'Asia/Colombo')::date
)
WHERE work_date IS NULL;

-- -----------------------------------------------------
-- 2. staff_daily_attendance: report snapshot + PDF
-- -----------------------------------------------------

ALTER TABLE public.staff_daily_attendance
  ADD COLUMN IF NOT EXISTS mood_label text,
  ADD COLUMN IF NOT EXISTS eod_achievements text,
  ADD COLUMN IF NOT EXISTS report_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS pdf_path text,
  ADD COLUMN IF NOT EXISTS attendance_id uuid REFERENCES public.attendance (id) ON DELETE SET NULL;

ALTER TABLE public.staff_daily_attendance
  DROP CONSTRAINT IF EXISTS staff_daily_attendance_mood_label_check;

ALTER TABLE public.staff_daily_attendance
  ADD CONSTRAINT staff_daily_attendance_mood_label_check
  CHECK (
    mood_label IS NULL
    OR mood_label IN ('happy', 'focused', 'normal', 'tired', 'stressed')
  );

COMMENT ON COLUMN public.staff_daily_attendance.report_data IS
  'Immutable-style JSONB snapshot of task/lead/attendance summaries at submission time.';
COMMENT ON COLUMN public.staff_daily_attendance.pdf_path IS
  'Private storage path for the generated daily report PDF.';

CREATE INDEX IF NOT EXISTS staff_daily_attendance_user_date_status_idx
  ON public.staff_daily_attendance (user_id, work_date, eod_status);

-- -----------------------------------------------------
-- 3. Private storage bucket for report PDFs
-- -----------------------------------------------------

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'daily-work-report-pdfs',
  'daily-work-report-pdfs',
  false,
  10485760,
  ARRAY['application/pdf']::text[]
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Path convention: {staff_id}/{report_id}/{report_id}.pdf
DROP POLICY IF EXISTS daily_report_pdfs_select ON storage.objects;
DROP POLICY IF EXISTS daily_report_pdfs_insert ON storage.objects;
DROP POLICY IF EXISTS daily_report_pdfs_update_admin ON storage.objects;
DROP POLICY IF EXISTS daily_report_pdfs_delete_admin ON storage.objects;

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
      AND EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id::text = (storage.foldername(name))[1]
          AND p.role = 'staff'
      )
    )
    OR (
      public.has_app_role(ARRAY['staff']::text[])
      AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
    )
  )
);

CREATE POLICY daily_report_pdfs_insert
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'daily-work-report-pdfs'
  AND public.has_app_role(ARRAY['staff']::text[])
  AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
);

CREATE POLICY daily_report_pdfs_update_admin
ON storage.objects
FOR UPDATE
TO authenticated
USING (
  bucket_id = 'daily-work-report-pdfs'
  AND public.has_app_role(ARRAY['admin']::text[])
)
WITH CHECK (
  bucket_id = 'daily-work-report-pdfs'
  AND public.has_app_role(ARRAY['admin']::text[])
);

CREATE POLICY daily_report_pdfs_delete_admin
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'daily-work-report-pdfs'
  AND public.has_app_role(ARRAY['admin']::text[])
);

-- -----------------------------------------------------
-- 4. Submit RPC: store JSONB snapshot + PDF path, never check out
-- -----------------------------------------------------

DROP FUNCTION IF EXISTS public.submit_staff_daily_report(
  text, text, text, integer, integer, integer, integer, text, text, text,
  integer, integer, integer, integer, integer
);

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
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Authentication required.';
  END IF;

  IF NOT public.has_app_role(ARRAY['staff']::text[]) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Only active staff may submit this report.';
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
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Save your morning plan before submitting an evening report.';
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

REVOKE ALL ON FUNCTION public.submit_staff_daily_report(
  text, text, text, integer, integer, integer, integer, text, text, text,
  integer, integer, integer, integer, integer, text, jsonb, text
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.submit_staff_daily_report(
  text, text, text, integer, integer, integer, integer, text, text, text,
  integer, integer, integer, integer, integer, text, jsonb, text
) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
