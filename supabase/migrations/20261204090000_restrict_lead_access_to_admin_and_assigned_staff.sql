BEGIN;

ALTER TABLE public.lead_followups
  DROP CONSTRAINT IF EXISTS lead_followups_interaction_type_check;
ALTER TABLE public.lead_followups
  ADD CONSTRAINT lead_followups_interaction_type_check
  CHECK (interaction_type IN ('call', 'whatsapp', 'email', 'meeting', 'other', 'message', 'note'));

DROP POLICY IF EXISTS leads_select_hr ON public.leads;
DROP POLICY IF EXISTS leads_insert_hr ON public.leads;
DROP POLICY IF EXISTS leads_update_hr ON public.leads;

DROP POLICY IF EXISTS lead_followups_select_hr ON public.lead_followups;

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
    AND NOT public.has_app_role(ARRAY['admin']::text[])
  THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'Only an admin may change lead assignment.';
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

  IF TG_OP = 'UPDATE' AND NEW.assigned_to IS NOT DISTINCT FROM OLD.assigned_to THEN
    RETURN NEW;
  END IF;

  SELECT p.employment_status
  INTO v_employment_status
  FROM public.profiles AS p
  WHERE p.id = NEW.assigned_to
    AND p.role = 'staff';

  IF NOT FOUND OR v_employment_status <> 'active' THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = 'Leads may be assigned only to active staff members.';
  END IF;

  RETURN NEW;
END;
$function$;

DROP POLICY IF EXISTS audit_logs_select_staff_lead_activity ON public.audit_logs;
CREATE POLICY audit_logs_select_staff_lead_activity
  ON public.audit_logs FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['staff']::text[])
    AND (
      (
        entity_type = 'leads'
        AND EXISTS (
          SELECT 1
          FROM public.leads AS l
          WHERE l.id = audit_logs.entity_id
            AND l.assigned_to = (SELECT auth.uid())
        )
      )
      OR (
        entity_type = 'lead_followups'
        AND EXISTS (
          SELECT 1
          FROM public.lead_followups AS f
          JOIN public.leads AS l ON l.id = f.lead_id
          WHERE f.id = audit_logs.entity_id
            AND l.assigned_to = (SELECT auth.uid())
        )
      )
    )
  );

COMMIT;
