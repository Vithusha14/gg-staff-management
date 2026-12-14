-- Fix: infinite recursion on leads assign
-- Path: leads UPDATE WITH CHECK → SELECT profiles → profiles policy SELECT leads → leads policies again.
-- Also validate_lead_assignee (non-definer) hit the same loop when reading profiles.

BEGIN;

-- Helpers that read leads without RLS (owner bypass).
CREATE OR REPLACE FUNCTION public.profile_is_assigned_counsellor(p_profile_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.leads AS l
    WHERE l.student_user_id = auth.uid()
      AND l.assigned_to = p_profile_id
  );
$$;

CREATE OR REPLACE FUNCTION public.profile_is_linked_student(p_profile_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.leads AS l
    WHERE l.student_user_id = p_profile_id
      AND (
        public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
        OR l.assigned_to = auth.uid()
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.is_active_staff_profile(p_profile_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles AS p
    WHERE p.id = p_profile_id
      AND p.role = 'staff'
      AND p.employment_status IN ('active', 'on_leave')
  );
$$;

REVOKE ALL ON FUNCTION public.profile_is_assigned_counsellor(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.profile_is_linked_student(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_active_staff_profile(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.profile_is_assigned_counsellor(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.profile_is_linked_student(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_active_staff_profile(uuid) TO authenticated;

-- Profiles policies: no direct SELECT on leads (breaks the cycle).
DROP POLICY IF EXISTS profiles_select_student_counsellor ON public.profiles;
CREATE POLICY profiles_select_student_counsellor ON public.profiles
  FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['student']::text[])
    AND public.profile_is_assigned_counsellor(profiles.id)
  );

DROP POLICY IF EXISTS profiles_select_linked_student ON public.profiles;
CREATE POLICY profiles_select_linked_student ON public.profiles
  FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['admin', 'hr_manager', 'staff']::text[])
    AND public.profile_is_linked_student(profiles.id)
  );

-- Lead HR/Admin update: use definer helper instead of querying profiles under RLS.
DROP POLICY IF EXISTS leads_update_hr ON public.leads;
CREATE POLICY leads_update_hr ON public.leads
  FOR UPDATE TO authenticated
  USING (public.has_app_role(ARRAY['hr_manager']::text[]))
  WITH CHECK (
    public.has_app_role(ARRAY['hr_manager']::text[])
    AND (
      assigned_to IS NULL
      OR public.is_active_staff_profile(assigned_to)
    )
  );

DROP POLICY IF EXISTS leads_insert_hr ON public.leads;
CREATE POLICY leads_insert_hr ON public.leads
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role(ARRAY['hr_manager']::text[])
    AND created_by = auth.uid()
    AND (
      assigned_to IS NULL
      OR public.is_active_staff_profile(assigned_to)
    )
  );

-- Assignee trigger: bypass profiles RLS while validating.
CREATE OR REPLACE FUNCTION public.validate_lead_assignee()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_employment_status text;
BEGIN
  IF NEW.assigned_to IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.assigned_to IS NOT DISTINCT FROM OLD.assigned_to THEN
      RETURN NEW;
    END IF;
  END IF;

  SELECT p.employment_status
  INTO v_employment_status
  FROM public.profiles AS p
  WHERE p.id = NEW.assigned_to
    AND p.role = 'staff';

  IF NOT FOUND OR v_employment_status NOT IN ('active', 'on_leave') THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = 'Leads may be assigned only to active staff members.';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.validate_lead_assignee() FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
