-- End-of-day report reminders for all staff and HR.
-- Monday to Friday from 5:15 PM, Saturday from 12:45 PM (Sri Lanka time).
-- Skips approved leave and reports already submitted, under review, or reviewed.
-- Run this in the Supabase SQL editor. Safe to run more than once. Do not weaken RLS.

BEGIN;

ALTER TABLE public.reminder_dispatches
  DROP CONSTRAINT IF EXISTS reminder_dispatches_kind_check;

ALTER TABLE public.reminder_dispatches
  ADD CONSTRAINT reminder_dispatches_kind_check
  CHECK (kind IN ('company_event', 'lead_followup', 'admin_calendar', 'eod_report'));

CREATE OR REPLACE FUNCTION public.fire_eod_report_reminders()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  actor uuid := (SELECT auth.uid());
  local_now timestamp;
  work_date date;
  weekday integer;
  clock text;
  saturday boolean := false;
  source_key uuid;
  alert_title text;
  alert_body text;
  recipient record;
  inserted_id uuid;
  actor_due boolean := false;
BEGIN
  IF actor IS NULL THEN
    RETURN jsonb_build_object('due', false);
  END IF;

  IF NOT public.has_app_role(ARRAY['staff', 'hr_manager', 'admin']::text[]) THEN
    RETURN jsonb_build_object('due', false);
  END IF;

  local_now := pg_catalog.timezone('Asia/Colombo', pg_catalog.now());
  work_date := local_now::date;
  weekday := pg_catalog.date_part('dow', local_now)::integer;
  clock := pg_catalog.to_char(local_now, 'HH24:MI');

  IF weekday BETWEEN 1 AND 5 AND clock >= '17:15' THEN
    saturday := false;
  ELSIF weekday = 6 AND clock >= '12:45' THEN
    saturday := true;
  ELSE
    RETURN jsonb_build_object('due', false);
  END IF;

  source_key := pg_catalog.md5('eod_report:' || work_date::text)::uuid;
  alert_title := 'Submit your end-of-day report';
  alert_body := CASE
    WHEN saturday THEN 'Saturday work ends at 1:00 PM. Please submit your end-of-day report before you check out.'
    ELSE 'Check-out is at 5:30 PM. Please submit your end-of-day report before you check out.'
  END;

  FOR recipient IN
    SELECT p.id
    FROM public.profiles AS p
    WHERE p.role IN ('staff', 'hr_manager')
      AND p.employment_status = 'active'
      AND NOT EXISTS (
        SELECT 1
        FROM public.leave_requests AS leave
        WHERE leave.employee_id = p.id
          AND leave.status = 'approved'
          AND leave.start_date <= work_date
          AND leave.end_date >= work_date
      )
      AND NOT EXISTS (
        SELECT 1
        FROM public.staff_daily_attendance AS report
        WHERE report.user_id = p.id
          AND report.work_date = work_date
          AND report.eod_status IN ('submitted', 'under_review', 'reviewed')
      )
  LOOP
    INSERT INTO public.reminder_dispatches (kind, source_id, user_id, title, body)
    VALUES ('eod_report', source_key, recipient.id, alert_title, alert_body)
    ON CONFLICT (kind, source_id, user_id) DO NOTHING
    RETURNING id INTO inserted_id;

    IF inserted_id IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, created_by, notification_type, title, body)
      VALUES (recipient.id, actor, 'eod_report_reminder', alert_title, alert_body);
    END IF;

    inserted_id := NULL;
    IF recipient.id = actor THEN
      actor_due := true;
    END IF;
  END LOOP;

  IF NOT actor_due THEN
    RETURN jsonb_build_object('due', false);
  END IF;

  RETURN jsonb_build_object(
    'due', true,
    'work_date', work_date::text,
    'title', alert_title,
    'body', alert_body,
    'at', work_date::text || CASE WHEN saturday THEN 'T12:45:00+05:30' ELSE 'T17:15:00+05:30' END
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.fire_eod_report_reminders() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fire_eod_report_reminders() TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
