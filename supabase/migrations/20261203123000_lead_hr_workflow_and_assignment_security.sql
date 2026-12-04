BEGIN;

DROP POLICY IF EXISTS leads_insert_staff ON public.leads;
DROP POLICY IF EXISTS leads_select_staff ON public.leads;
CREATE POLICY leads_select_staff
  ON public.leads FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['staff']::text[])
    AND assigned_to = (SELECT auth.uid())
  );

CREATE POLICY leads_select_hr
  ON public.leads FOR SELECT TO authenticated
  USING (public.has_app_role(ARRAY['hr_manager']::text[]));

CREATE POLICY leads_insert_hr
  ON public.leads FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role(ARRAY['hr_manager']::text[])
    AND created_by = (SELECT auth.uid())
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

DROP POLICY IF EXISTS leads_update_staff ON public.leads;
CREATE POLICY leads_update_staff
  ON public.leads FOR UPDATE TO authenticated
  USING (
    public.has_app_role(ARRAY['staff']::text[])
    AND assigned_to = (SELECT auth.uid())
  )
  WITH CHECK (
    public.has_app_role(ARRAY['staff']::text[])
    AND assigned_to = (SELECT auth.uid())
  );

CREATE POLICY leads_update_hr
  ON public.leads FOR UPDATE TO authenticated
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

CREATE OR REPLACE FUNCTION public.guard_lead_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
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
  THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'Only an admin or HR manager may change lead assignment.';
  END IF;

  IF public.has_app_role(ARRAY['staff']::text[])
    AND (
      (pg_catalog.to_jsonb(NEW) - ARRAY['status', 'updated_at']::text[])
      IS DISTINCT FROM
      (pg_catalog.to_jsonb(OLD) - ARRAY['status', 'updated_at']::text[])
    )
  THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'Staff may update only the status of an assigned lead.';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.validate_lead_assignee()
RETURNS trigger
LANGUAGE plpgsql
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

CREATE TRIGGER a_leads_validate_assignee
  BEFORE INSERT OR UPDATE OF assigned_to ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.validate_lead_assignee();

DROP POLICY IF EXISTS lead_followups_select_staff ON public.lead_followups;
CREATE POLICY lead_followups_select_staff
  ON public.lead_followups FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['staff']::text[])
    AND EXISTS (
      SELECT 1
      FROM public.leads AS l
      WHERE l.id = lead_followups.lead_id
        AND l.assigned_to = (SELECT auth.uid())
    )
  );

CREATE POLICY lead_followups_select_hr
  ON public.lead_followups FOR SELECT TO authenticated
  USING (public.has_app_role(ARRAY['hr_manager']::text[]));

DROP POLICY IF EXISTS lead_followups_insert_staff ON public.lead_followups;
CREATE POLICY lead_followups_insert_staff
  ON public.lead_followups FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role(ARRAY['staff']::text[])
    AND author_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.leads AS l
      WHERE l.id = lead_followups.lead_id
        AND l.assigned_to = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS lead_followups_update_staff ON public.lead_followups;
CREATE POLICY lead_followups_update_staff
  ON public.lead_followups FOR UPDATE TO authenticated
  USING (
    public.has_app_role(ARRAY['staff']::text[])
    AND author_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.leads AS l
      WHERE l.id = lead_followups.lead_id
        AND l.assigned_to = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    public.has_app_role(ARRAY['staff']::text[])
    AND author_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.leads AS l
      WHERE l.id = lead_followups.lead_id
        AND l.assigned_to = (SELECT auth.uid())
    )
  );

CREATE FUNCTION public.notify_lead_assignment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_assignment_changed boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_assignment_changed := true;
  ELSE
    v_assignment_changed := NEW.assigned_to IS DISTINCT FROM OLD.assigned_to;
  END IF;

  IF NEW.assigned_to IS NOT NULL AND v_assignment_changed THEN
    INSERT INTO public.notifications (
      user_id,
      created_by,
      notification_type,
      title,
      body
    )
    VALUES (
      NEW.assigned_to,
      (SELECT auth.uid()),
      'lead_assigned',
      'New lead assigned',
      'A new lead has been assigned to you.'
    );
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.notify_lead_assignment() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER notify_staff_on_lead_assignment
  AFTER INSERT OR UPDATE OF assigned_to ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.notify_lead_assignment();

CREATE OR REPLACE FUNCTION public.lead_workflow_ready()
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = ''
AS $function$
  SELECT true;
$function$;

REVOKE ALL ON FUNCTION public.lead_workflow_ready() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lead_workflow_ready() TO authenticated;

COMMIT;
