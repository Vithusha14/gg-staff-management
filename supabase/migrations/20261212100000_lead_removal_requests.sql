BEGIN;

-- Staff removal requests (HR/Admin approve before unassign)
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

DROP POLICY IF EXISTS lead_removal_requests_insert_staff ON public.lead_removal_requests;
CREATE POLICY lead_removal_requests_insert_staff ON public.lead_removal_requests
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role(ARRAY['staff']::text[])
    AND requested_by = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.leads AS l
      WHERE l.id = lead_id
        AND l.assigned_to = auth.uid()
    )
  );

DROP POLICY IF EXISTS lead_removal_requests_select_staff ON public.lead_removal_requests;
CREATE POLICY lead_removal_requests_select_staff ON public.lead_removal_requests
  FOR SELECT TO authenticated
  USING (
  public.has_app_role(ARRAY['staff']::text[])
  AND requested_by = auth.uid()
);

DROP POLICY IF EXISTS lead_removal_requests_select_reviewers ON public.lead_removal_requests;
CREATE POLICY lead_removal_requests_select_reviewers ON public.lead_removal_requests
  FOR SELECT TO authenticated
  USING (public.has_app_role(ARRAY['admin', 'hr_manager']::text[]));

DROP POLICY IF EXISTS lead_removal_requests_update_reviewers ON public.lead_removal_requests;
CREATE POLICY lead_removal_requests_update_reviewers ON public.lead_removal_requests
  FOR UPDATE TO authenticated
  USING (
    public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
    AND status = 'pending'
  )
  WITH CHECK (public.has_app_role(ARRAY['admin', 'hr_manager']::text[]));

GRANT SELECT, INSERT, UPDATE ON public.lead_removal_requests TO authenticated;

-- HR lead centre: restore lead visibility and assignment for hr_manager
DROP POLICY IF EXISTS leads_select_hr ON public.leads;
CREATE POLICY leads_select_hr ON public.leads
  FOR SELECT TO authenticated
  USING (public.has_app_role(ARRAY['hr_manager']::text[]));

DROP POLICY IF EXISTS leads_insert_hr ON public.leads;
CREATE POLICY leads_insert_hr ON public.leads
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role(ARRAY['hr_manager']::text[])
    AND created_by = auth.uid()
    AND (
      assigned_to IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.profiles AS assignee
        WHERE assignee.id = assigned_to
          AND assignee.role = 'staff'
          AND assignee.employment_status IN ('active', 'on_leave')
      )
    )
  );

DROP POLICY IF EXISTS leads_update_hr ON public.leads;
CREATE POLICY leads_update_hr ON public.leads
  FOR UPDATE TO authenticated
  USING (public.has_app_role(ARRAY['hr_manager']::text[]))
  WITH CHECK (
    public.has_app_role(ARRAY['hr_manager']::text[])
    AND (
      assigned_to IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.profiles AS assignee
        WHERE assignee.id = assigned_to
          AND assignee.role = 'staff'
          AND assignee.employment_status IN ('active', 'on_leave')
      )
    )
  );

-- Allow HR managers to change lead assignment (incl. approve removal)
CREATE OR REPLACE FUNCTION public.guard_lead_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
  internal_distribution boolean := COALESCE(
    current_setting('app.lead_distribution_type', true)
      IN ('automatic', 'quiet'),
    false
  );
BEGIN
  IF NEW.created_by IS DISTINCT FROM OLD.created_by
    AND NOT public.has_app_role(ARRAY['admin']::text[])
  THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'Only an admin may change lead ownership.';
  END IF;

  IF NEW.assigned_to IS DISTINCT FROM OLD.assigned_to
    AND NOT public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
    AND NOT internal_distribution
  THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'Only an admin or HR manager may change lead assignment.';
  END IF;

  IF public.has_app_role(ARRAY['staff']::text[])
    AND NOT internal_distribution
    AND (
      (
        pg_catalog.to_jsonb(NEW)
        - ARRAY['status', 'updated_at']::text[]
      )
      IS DISTINCT FROM
      (
        pg_catalog.to_jsonb(OLD)
        - ARRAY['status', 'updated_at']::text[]
      )
    )
  THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'Staff may update only the status of an assigned lead.';
  END IF;

  RETURN NEW;
END;
$function$;

COMMIT;