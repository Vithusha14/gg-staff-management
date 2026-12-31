-- Staff Lead Centre can save profile fields and flag assigned leads.
-- The previous guard allowed staff to change only status, which blocked
-- staff_update_lead and staff_flag_lead with 42501.
-- Run this in the Supabase SQL editor.

BEGIN;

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
    AND NOT public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
    AND COALESCE(OLD.is_flagged, false)
    AND NOT COALESCE(NEW.is_flagged, false)
  THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'Only Admin or HR can clear a flag.';
  END IF;

  IF public.has_app_role(ARRAY['staff']::text[])
    AND NOT internal_distribution
    AND (
      (
        pg_catalog.to_jsonb(NEW)
        - ARRAY[
          'status',
          'updated_at',
          'student_phone',
          'student_email',
          'destination',
          'course_interest',
          'study_level',
          'english_test',
          'source',
          'university',
          'intake',
          'budget',
          'score',
          'pipeline_stage',
          'next_action',
          'notes',
          'is_flagged',
          'flag_reason',
          'flagged_by',
          'flagged_at'
        ]::text[]
      )
      IS DISTINCT FROM
      (
        pg_catalog.to_jsonb(OLD)
        - ARRAY[
          'status',
          'updated_at',
          'student_phone',
          'student_email',
          'destination',
          'course_interest',
          'study_level',
          'english_test',
          'source',
          'university',
          'intake',
          'budget',
          'score',
          'pipeline_stage',
          'next_action',
          'notes',
          'is_flagged',
          'flag_reason',
          'flagged_by',
          'flagged_at'
        ]::text[]
      )
    )
  THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'Staff may update only assigned lead profile fields, status, and flags.';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.guard_lead_update() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.staff_flag_lead(
  p_lead_id uuid,
  p_reason text,
  p_flag boolean
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
  v_role text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not signed in' USING ERRCODE = '42501';
  END IF;
  SELECT role INTO v_role FROM public.profiles WHERE id = auth.uid();

  IF p_flag THEN
    UPDATE public.leads SET
      is_flagged = true,
      flag_reason = NULLIF(trim(p_reason), ''),
      flagged_by = auth.uid(),
      flagged_at = now()
    WHERE id = p_lead_id
      AND (assigned_to = auth.uid() OR v_role IN ('admin','hr_manager'))
    RETURNING id INTO v_id;
  ELSE
    IF v_role NOT IN ('admin','hr_manager') THEN
      RAISE EXCEPTION 'Only Admin or HR can clear a flag' USING ERRCODE = '42501';
    END IF;
    UPDATE public.leads SET
      is_flagged = false, flag_reason = NULL, flagged_by = NULL, flagged_at = NULL
    WHERE id = p_lead_id
    RETURNING id INTO v_id;
  END IF;

  IF v_id IS NULL THEN
    RAISE EXCEPTION 'Lead not available' USING ERRCODE = '42501';
  END IF;
  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.staff_flag_lead(uuid,text,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_flag_lead(uuid,text,boolean) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
