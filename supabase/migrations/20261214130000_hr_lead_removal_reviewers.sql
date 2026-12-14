-- Fix Lead Removal Requests visibility for HR + service_role
-- Root cause: table grants were only for authenticated; service_role got 42501.
-- Older policies also limited reviewers to admin only, so HR saw an empty page
-- even though notifications were created successfully.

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
GRANT ALL ON TABLE public.lead_removal_requests TO service_role;
GRANT ALL ON TABLE public.lead_removal_requests TO postgres;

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

-- Security-definer helper so HR/Admin can always list pending rows
CREATE OR REPLACE FUNCTION public.list_pending_lead_removal_requests()
RETURNS TABLE (
  id uuid,
  lead_id uuid,
  requested_by uuid,
  reason text,
  created_at timestamptz,
  student_name text,
  student_email text,
  student_phone text,
  requester_name text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_app_role(ARRAY['admin', 'hr_manager']::text[]) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    r.id,
    r.lead_id,
    r.requested_by,
    r.reason,
    r.created_at,
    COALESCE(l.student_name, 'Lead')::text AS student_name,
    l.student_email::text,
    l.student_phone::text,
    COALESCE(
      NULLIF(trim(concat_ws(' ', p.first_name, p.last_name)), ''),
      'Staff member'
    )::text AS requester_name
  FROM public.lead_removal_requests r
  LEFT JOIN public.leads l ON l.id = r.lead_id
  LEFT JOIN public.profiles p ON p.id = r.requested_by
  WHERE r.status = 'pending'
  ORDER BY r.created_at ASC
  LIMIT 50;
END;
$$;

REVOKE ALL ON FUNCTION public.list_pending_lead_removal_requests() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_pending_lead_removal_requests() TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_pending_lead_removal_requests() TO service_role;

-- Approve / reject as HR or Admin (bypasses older admin-only UPDATE policies)
CREATE OR REPLACE FUNCTION public.review_lead_removal_request(
  p_request_id uuid,
  p_decision text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_lead_id uuid;
  v_status text;
BEGIN
  IF NOT public.has_app_role(ARRAY['admin', 'hr_manager']::text[]) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;

  IF p_decision NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Invalid decision' USING ERRCODE = '22023';
  END IF;

  UPDATE public.lead_removal_requests
  SET
    status = p_decision,
    reviewed_by = auth.uid(),
    reviewed_at = now()
  WHERE id = p_request_id
    AND status = 'pending'
  RETURNING lead_id INTO v_lead_id;

  IF v_lead_id IS NULL THEN
    RAISE EXCEPTION 'Request is no longer pending' USING ERRCODE = 'P0002';
  END IF;

  IF p_decision = 'approved' THEN
    UPDATE public.leads
    SET assigned_to = NULL, updated_at = now()
    WHERE id = v_lead_id;
  END IF;

  RETURN v_lead_id;
END;
$$;

REVOKE ALL ON FUNCTION public.review_lead_removal_request(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_lead_removal_request(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.review_lead_removal_request(uuid, text) TO service_role;

NOTIFY pgrst, 'reload schema';
