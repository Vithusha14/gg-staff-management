-- Separate favourites (likes) from Express Interest; lead interest metadata; student UPDATE on shortlist.

BEGIN;

ALTER TABLE public.programme_shortlist
  ADD COLUMN IF NOT EXISTS is_favourite boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS is_expressed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS expressed_at timestamptz,
  ADD COLUMN IF NOT EXISTS interest_scope text NOT NULL DEFAULT 'course';

ALTER TABLE public.programme_shortlist
  DROP CONSTRAINT IF EXISTS programme_shortlist_interest_scope_check;

ALTER TABLE public.programme_shortlist
  ADD CONSTRAINT programme_shortlist_interest_scope_check
  CHECK (interest_scope IN ('course', 'university'));

-- Existing rows are treated as favourites until Express Interest is used.
UPDATE public.programme_shortlist
SET is_favourite = true
WHERE is_favourite IS DISTINCT FROM true;

ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS student_interest_type text,
  ADD COLUMN IF NOT EXISTS student_interest_submitted_at timestamptz;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.programme_shortlist TO authenticated;

DROP POLICY IF EXISTS programme_shortlist_update ON public.programme_shortlist;
CREATE POLICY programme_shortlist_update ON public.programme_shortlist
  FOR UPDATE TO authenticated
  USING (
    user_id = auth.uid()
    AND public.has_app_role(ARRAY['admin', 'hr_manager', 'staff', 'student']::text[])
  )
  WITH CHECK (
    user_id = auth.uid()
    AND public.has_app_role(ARRAY['admin', 'hr_manager', 'staff', 'student']::text[])
  );

-- Express Interest: update primary lead fields + interest metadata (students only via RPC).
CREATE OR REPLACE FUNCTION public.apply_student_expressed_interest(
  p_course_interest text,
  p_destination text,
  p_university text,
  p_study_level text,
  p_interest_type text,
  p_submitted_at timestamptz DEFAULT now()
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
    university = NULLIF(btrim(COALESCE(p_university, '')), ''),
    study_level = NULLIF(btrim(COALESCE(p_study_level, '')), ''),
    student_interest_type = NULLIF(btrim(COALESCE(p_interest_type, '')), ''),
    student_interest_submitted_at = COALESCE(p_submitted_at, now()),
    updated_at = now()
  WHERE id = v_lead_id;

  RETURN v_lead_id;
END;
$$;

REVOKE ALL ON FUNCTION public.apply_student_expressed_interest(text, text, text, text, text, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.apply_student_expressed_interest(text, text, text, text, text, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.apply_student_expressed_interest(text, text, text, text, text, timestamptz) TO service_role;

-- Keep summary RPC for favourite-driven destination/course rebuilds when needed.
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

NOTIFY pgrst, 'reload schema';

COMMIT;
