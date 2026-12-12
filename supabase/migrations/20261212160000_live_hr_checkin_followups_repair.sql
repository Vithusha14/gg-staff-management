-- Safe live repair for Supabase SQL Editor.
-- Fixes: HR check-in blocked, missing lead_removal_requests, staff follow-up read, HR notify staff.
-- Safe to re-run.

BEGIN;

-- ========== 0) Lead removal requests table (was missing on live) ==========
CREATE TABLE IF NOT EXISTS public.lead_removal_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid NOT NULL REFERENCES public.leads (id) ON DELETE CASCADE,
  requested_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  reason text,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS lead_removal_requests_one_pending_per_lead
  ON public.lead_removal_requests (lead_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS lead_removal_requests_status_created_idx
  ON public.lead_removal_requests (status, created_at DESC);

ALTER TABLE public.lead_removal_requests ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.lead_removal_requests TO authenticated;

DROP POLICY IF EXISTS lead_removal_requests_insert_staff ON public.lead_removal_requests;
CREATE POLICY lead_removal_requests_insert_staff ON public.lead_removal_requests
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role(ARRAY['staff']::text[])
    AND requested_by = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.leads AS l
      WHERE l.id = lead_id
        AND l.assigned_to = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS lead_removal_requests_select_staff ON public.lead_removal_requests;
CREATE POLICY lead_removal_requests_select_staff ON public.lead_removal_requests
  FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['staff']::text[])
    AND requested_by = (SELECT auth.uid())
  );

-- Admin reviews only
DROP POLICY IF EXISTS lead_removal_requests_select_reviewers ON public.lead_removal_requests;
CREATE POLICY lead_removal_requests_select_reviewers ON public.lead_removal_requests
  FOR SELECT TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]));

DROP POLICY IF EXISTS lead_removal_requests_update_reviewers ON public.lead_removal_requests;
CREATE POLICY lead_removal_requests_update_reviewers ON public.lead_removal_requests
  FOR UPDATE TO authenticated
  USING (
    public.has_app_role(ARRAY['admin']::text[])
    AND status = 'pending'
  )
  WITH CHECK (public.has_app_role(ARRAY['admin']::text[]));

-- ========== 1) HR can check in / out for themselves ==========
DROP POLICY IF EXISTS attendance_insert_self ON public.attendance;
CREATE POLICY attendance_insert_self
  ON public.attendance FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role(ARRAY['staff', 'hr_manager']::text[])
    AND employee_id = (SELECT auth.uid())
    AND check_out_at IS NULL
  );

DROP POLICY IF EXISTS attendance_update_self ON public.attendance;
CREATE POLICY attendance_update_self
  ON public.attendance FOR UPDATE TO authenticated
  USING (
    public.has_app_role(ARRAY['staff', 'hr_manager']::text[])
    AND employee_id = (SELECT auth.uid())
  )
  WITH CHECK (
    public.has_app_role(ARRAY['staff', 'hr_manager']::text[])
    AND employee_id = (SELECT auth.uid())
  );

CREATE OR REPLACE FUNCTION public.prepare_attendance_insert()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF public.has_app_role(ARRAY['admin']::text[]) THEN
    RETURN NEW;
  END IF;

  IF public.has_app_role(ARRAY['staff', 'hr_manager']::text[])
    AND NEW.employee_id = (SELECT auth.uid())
  THEN
    NEW.work_date := (pg_catalog.now() AT TIME ZONE 'Asia/Colombo')::date;
    NEW.check_in_at := pg_catalog.now();
    NEW.check_out_at := NULL;
    NEW.created_at := pg_catalog.now();
    NEW.updated_at := pg_catalog.now();
    RETURN NEW;
  END IF;

  RAISE EXCEPTION USING
    ERRCODE = '42501',
    MESSAGE = 'Only staff or HR may check in for themselves.';
END;
$function$;

CREATE OR REPLACE FUNCTION public.guard_attendance_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF public.has_app_role(ARRAY['admin']::text[]) THEN
    RETURN NEW;
  END IF;

  IF public.has_app_role(ARRAY['staff', 'hr_manager']::text[])
    AND OLD.employee_id = (SELECT auth.uid())
  THEN
    IF (
      (pg_catalog.to_jsonb(NEW) - ARRAY['check_out_at', 'updated_at']::text[])
      IS DISTINCT FROM
      (pg_catalog.to_jsonb(OLD) - ARRAY['check_out_at', 'updated_at']::text[])
    )
      OR (
        OLD.check_out_at IS NOT NULL
        AND NEW.check_out_at IS DISTINCT FROM OLD.check_out_at
      )
    THEN
      RAISE EXCEPTION USING
        ERRCODE = '42501',
        MESSAGE = 'Staff and HR may check out once but may not rewrite attendance records.';
    END IF;

    IF OLD.check_out_at IS NULL AND NEW.check_out_at IS NOT NULL THEN
      NEW.check_out_at := pg_catalog.now();
    END IF;

    RETURN NEW;
  END IF;

  RAISE EXCEPTION USING
    ERRCODE = '42501',
    MESSAGE = 'Not authorized to update this attendance record.';
END;
$function$;

-- ========== 2) Staff can read their own HR/Admin employee follow-ups ==========
DROP POLICY IF EXISTS employee_followups_select_self ON public.employee_followups;
CREATE POLICY employee_followups_select_self
  ON public.employee_followups FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['staff']::text[])
    AND employee_id = (SELECT auth.uid())
  );

-- ========== 3) HR/Admin can notify staff ==========
DROP POLICY IF EXISTS notifications_insert_hr_manager ON public.notifications;
CREATE POLICY notifications_insert_hr_manager
  ON public.notifications FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
    AND EXISTS (
      SELECT 1
      FROM public.profiles AS p
      WHERE p.id = notifications.user_id
        AND p.role = 'staff'
    )
  );

COMMIT;

NOTIFY pgrst, 'reload schema';
