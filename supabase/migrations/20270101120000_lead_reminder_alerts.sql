-- Lets a signed-in staff member fire their own due lead-reminder alert.
-- Run this in the Supabase SQL editor. Do not weaken existing RLS.

BEGIN;

CREATE OR REPLACE FUNCTION public.fire_lead_followup_reminder(p_followup_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  actor uuid := (SELECT auth.uid());
  followup public.lead_followups%ROWTYPE;
  lead_name text;
  assignee uuid;
  alert_title text;
  alert_body text;
  inserted_id uuid;
BEGIN
  IF actor IS NULL OR p_followup_id IS NULL THEN
    RETURN false;
  END IF;

  IF NOT public.has_app_role(ARRAY['staff', 'hr_manager', 'admin']::text[]) THEN
    RETURN false;
  END IF;

  SELECT f.*
    INTO followup
  FROM public.lead_followups AS f
  WHERE f.id = p_followup_id;

  IF NOT FOUND OR followup.next_followup_at IS NULL THEN
    RETURN false;
  END IF;

  IF followup.next_followup_at > pg_catalog.now() + interval '30 seconds' THEN
    RETURN false;
  END IF;

  SELECT l.assigned_to, l.student_name
    INTO assignee, lead_name
  FROM public.leads AS l
  WHERE l.id = followup.lead_id;

  IF assignee IS NULL OR assignee <> actor THEN
    RETURN false;
  END IF;

  alert_title := 'Follow-up call: ' || COALESCE(NULLIF(pg_catalog.btrim(lead_name), ''), 'Lead');
  alert_body := pg_catalog.concat_ws(
    pg_catalog.chr(10),
    'Type: ' || pg_catalog.replace(COALESCE(followup.interaction_type, 'other'), '_', ' '),
    NULLIF(pg_catalog.btrim(COALESCE(followup.notes, '')), ''),
    'Scheduled: ' || pg_catalog.to_char(followup.next_followup_at AT TIME ZONE 'Asia/Colombo', 'DD Mon YYYY, HH12:MI AM')
  );

  INSERT INTO public.reminder_dispatches (kind, source_id, user_id, title, body)
  VALUES ('lead_followup', followup.id, actor, alert_title, alert_body)
  ON CONFLICT (kind, source_id, user_id) DO NOTHING
  RETURNING id INTO inserted_id;

  IF inserted_id IS NULL THEN
    RETURN false;
  END IF;

  INSERT INTO public.notifications (user_id, created_by, notification_type, title, body)
  VALUES (actor, actor, 'lead_followup_due', alert_title, alert_body);

  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.fire_lead_followup_reminder(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fire_lead_followup_reminder(uuid) TO authenticated;

COMMIT;
