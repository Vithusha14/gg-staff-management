-- Allow metadata-only audit of self-service password changes.
-- No password, hash or token is ever stored: only actor, subject, timestamp and source.
DO $$
BEGIN
  IF to_regclass('public.staff_account_events') IS NOT NULL THEN
    ALTER TABLE public.staff_account_events
      DROP CONSTRAINT IF EXISTS staff_account_events_event_type_check;

    ALTER TABLE public.staff_account_events
      ADD CONSTRAINT staff_account_events_event_type_check
      CHECK (event_type IN (
        'account_created',
        'password_reset',
        'position_changed',
        'account_deactivated',
        'account_activated',
        'work_email_updated',
        'username_assigned',
        'first_password_changed',
        'password_changed'
      ));
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
