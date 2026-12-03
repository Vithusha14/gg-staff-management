-- PROPOSAL ONLY: this file is outside supabase/migrations and must not be run
-- until the business status values and assigned-Staff access have been approved.
BEGIN;

CREATE TABLE public.university_followups (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  admission_id uuid NOT NULL REFERENCES public.admissions (id) ON DELETE RESTRICT,
  university_name text NOT NULL CHECK (pg_catalog.length(pg_catalog.btrim(university_name)) BETWEEN 1 AND 200),
  external_reference text CHECK (external_reference IS NULL OR pg_catalog.length(external_reference) <= 200),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'submitted', 'response_received', 'accepted', 'rejected', 'withdrawn')),
  assigned_to uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE TABLE public.university_followup_events (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  followup_id uuid NOT NULL REFERENCES public.university_followups (id) ON DELETE RESTRICT,
  author_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  interaction_type text NOT NULL DEFAULT 'note'
    CHECK (interaction_type IN ('call', 'email', 'meeting', 'message', 'note')),
  contacted_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  notes text NOT NULL CHECK (pg_catalog.length(pg_catalog.btrim(notes)) BETWEEN 1 AND 10000),
  outcome text,
  next_followup_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE INDEX university_followups_admission_idx
  ON public.university_followups (admission_id);
CREATE INDEX university_followups_assignee_status_idx
  ON public.university_followups (assigned_to, status);
CREATE INDEX university_followup_events_parent_contacted_idx
  ON public.university_followup_events (followup_id, contacted_at DESC);
CREATE INDEX university_followup_events_next_date_idx
  ON public.university_followup_events (next_followup_at)
  WHERE next_followup_at IS NOT NULL;

ALTER TABLE public.university_followups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.university_followup_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.university_followups FROM PUBLIC, anon;
REVOKE ALL ON public.university_followup_events FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON public.university_followups TO authenticated;
GRANT SELECT, INSERT ON public.university_followup_events TO authenticated;

CREATE POLICY university_followups_select
  ON public.university_followups FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
    OR (
      public.has_app_role(ARRAY['staff']::text[])
      AND assigned_to = (SELECT auth.uid())
    )
  );

CREATE POLICY university_followups_insert_admin
  ON public.university_followups FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role(ARRAY['admin']::text[])
    AND created_by = (SELECT auth.uid())
    AND (
      assigned_to IS NULL
      OR EXISTS (
        SELECT 1 FROM public.profiles AS assignee
        WHERE assignee.id = assigned_to
          AND assignee.role = 'staff'
          AND assignee.employment_status IN ('active', 'on_leave')
      )
    )
  );
CREATE POLICY university_followups_insert_hr
  ON public.university_followups FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role(ARRAY['hr_manager']::text[])
    AND created_by = (SELECT auth.uid())
    AND (
      assigned_to IS NULL
      OR EXISTS (
        SELECT 1 FROM public.profiles AS assignee
        WHERE assignee.id = assigned_to
          AND assignee.role = 'staff'
          AND assignee.employment_status IN ('active', 'on_leave')
      )
    )
  );

CREATE POLICY university_followups_update_admin
  ON public.university_followups FOR UPDATE TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]))
  WITH CHECK (
    public.has_app_role(ARRAY['admin']::text[])
    AND (
      assigned_to IS NULL
      OR EXISTS (
        SELECT 1 FROM public.profiles AS assignee
        WHERE assignee.id = assigned_to
          AND assignee.role = 'staff'
          AND assignee.employment_status IN ('active', 'on_leave')
      )
    )
  );
CREATE POLICY university_followups_update_hr
  ON public.university_followups FOR UPDATE TO authenticated
  USING (public.has_app_role(ARRAY['hr_manager']::text[]))
  WITH CHECK (
    public.has_app_role(ARRAY['hr_manager']::text[])
    AND (
      assigned_to IS NULL
      OR EXISTS (
        SELECT 1 FROM public.profiles AS assignee
        WHERE assignee.id = assigned_to
          AND assignee.role = 'staff'
          AND assignee.employment_status IN ('active', 'on_leave')
      )
    )
  );

CREATE FUNCTION public.guard_university_followup_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
    OR NEW.admission_id IS DISTINCT FROM OLD.admission_id
    OR NEW.created_by IS DISTINCT FROM OLD.created_by
    OR NEW.created_at IS DISTINCT FROM OLD.created_at
  THEN
    RAISE EXCEPTION 'University follow-up identity fields are immutable';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE POLICY university_followup_events_select
  ON public.university_followup_events FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
    OR (
      public.has_app_role(ARRAY['staff']::text[])
      AND EXISTS (
        SELECT 1 FROM public.university_followups AS followup
        WHERE followup.id = followup_id
          AND followup.assigned_to = (SELECT auth.uid())
      )
    )
  );

CREATE POLICY university_followup_events_insert_admin_hr
  ON public.university_followup_events FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
    AND author_id = (SELECT auth.uid())
  );
CREATE POLICY university_followup_events_insert_assigned_staff
  ON public.university_followup_events FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role(ARRAY['staff']::text[])
    AND author_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.university_followups AS followup
      WHERE followup.id = followup_id
        AND followup.assigned_to = (SELECT auth.uid())
    )
  );

CREATE FUNCTION public.get_assigned_university_admission_summaries()
RETURNS TABLE (
  admission_id uuid,
  application_number text,
  student_name text,
  program text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT DISTINCT admission.id, admission.application_number, admission.student_name, admission.program
  FROM public.admissions AS admission
  JOIN public.university_followups AS followup
    ON followup.admission_id = admission.id
  WHERE public.has_app_role(ARRAY['hr_manager']::text[])
     OR (
       public.has_app_role(ARRAY['staff']::text[])
       AND followup.assigned_to = (SELECT auth.uid())
     );
$function$;
REVOKE ALL ON FUNCTION public.get_assigned_university_admission_summaries() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_assigned_university_admission_summaries() TO authenticated;

CREATE TRIGGER university_followups_set_updated_at
  BEFORE UPDATE ON public.university_followups
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER university_followups_guard_update
  BEFORE UPDATE ON public.university_followups
  FOR EACH ROW EXECUTE FUNCTION public.guard_university_followup_update();
CREATE TRIGGER university_followups_audit
  AFTER INSERT OR UPDATE ON public.university_followups
  FOR EACH ROW EXECUTE FUNCTION public.write_audit_log();
CREATE TRIGGER university_followup_events_audit
  AFTER INSERT ON public.university_followup_events
  FOR EACH ROW EXECUTE FUNCTION public.write_audit_log();

COMMIT;
