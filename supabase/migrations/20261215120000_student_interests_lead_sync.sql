-- Student My Interests: staff/HR/Admin can read linked students' shortlists.
-- Students already insert/delete own rows (see 20261214150000).
-- Narrow RPC so interest sync can update lead fields without broad student UPDATE.

BEGIN;

CREATE OR REPLACE FUNCTION public.apply_student_interest_summary(
  p_course_interest text,
  p_destination text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_lead_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  IF NOT public.has_app_role(ARRAY['student']::text[]) THEN
    RAISE EXCEPTION 'students only';
  END IF;

  SELECT id INTO v_lead_id
  FROM public.leads
  WHERE student_user_id = auth.uid()
  LIMIT 1;

  IF v_lead_id IS NULL THEN
    RETURN NULL;
  END IF;

  UPDATE public.leads
  SET
    course_interest = NULLIF(btrim(COALESCE(p_course_interest, '')), ''),
    destination = NULLIF(btrim(COALESCE(p_destination, '')), ''),
    updated_at = now()
  WHERE id = v_lead_id;

  RETURN v_lead_id;
END;
$$;

REVOKE ALL ON FUNCTION public.apply_student_interest_summary(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.apply_student_interest_summary(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.apply_student_interest_summary(text, text) TO service_role;

-- Own rows OR linked counsellor / HR / Admin
DROP POLICY IF EXISTS programme_shortlist_select ON public.programme_shortlist;
CREATE POLICY programme_shortlist_select ON public.programme_shortlist
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
    OR EXISTS (
      SELECT 1
      FROM public.leads AS l
      WHERE l.student_user_id = programme_shortlist.user_id
        AND l.assigned_to = auth.uid()
        AND public.has_app_role(ARRAY['staff']::text[])
    )
  );

-- Keep insert open to student + staff roles (idempotent recreate)
DROP POLICY IF EXISTS programme_shortlist_insert ON public.programme_shortlist;
CREATE POLICY programme_shortlist_insert ON public.programme_shortlist
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND public.has_app_role(ARRAY['admin', 'hr_manager', 'staff', 'student']::text[])
  );

-- Realtime so Student / Staff portals refresh interests without manual reload
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'programme_shortlist'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.programme_shortlist;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'lead_followups'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.lead_followups;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'leads'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.leads;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
