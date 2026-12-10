-- Company events (admin-managed) + reminder dispatch dedupe for timed alerts.

CREATE TABLE IF NOT EXISTS public.company_events (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  title text NOT NULL,
  description text,
  location text,
  image_path text,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz,
  audience text NOT NULL DEFAULT 'all'
    CHECK (audience IN ('all', 'staff', 'hr', 'admin')),
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  alert_sent_at timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT company_events_ends_after_start CHECK (
    ends_at IS NULL OR ends_at >= starts_at
  )
);

CREATE INDEX IF NOT EXISTS company_events_starts_at_idx
  ON public.company_events (starts_at);
CREATE INDEX IF NOT EXISTS company_events_active_starts_idx
  ON public.company_events (is_active, starts_at);

CREATE TABLE IF NOT EXISTS public.reminder_dispatches (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('company_event', 'lead_followup')),
  source_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  title text NOT NULL,
  body text NOT NULL,
  fired_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT reminder_dispatches_unique UNIQUE (kind, source_id, user_id)
);

CREATE INDEX IF NOT EXISTS reminder_dispatches_user_fired_idx
  ON public.reminder_dispatches (user_id, fired_at DESC);

ALTER TABLE public.company_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reminder_dispatches ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS company_events_admin_all ON public.company_events;
CREATE POLICY company_events_admin_all
  ON public.company_events FOR ALL TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]))
  WITH CHECK (public.has_app_role(ARRAY['admin']::text[]));

DROP POLICY IF EXISTS company_events_select_staff ON public.company_events;
CREATE POLICY company_events_select_staff
  ON public.company_events FOR SELECT TO authenticated
  USING (
    is_active = true
    AND public.has_app_role(ARRAY['staff']::text[])
    AND audience IN ('all', 'staff')
  );

DROP POLICY IF EXISTS company_events_select_hr ON public.company_events;
CREATE POLICY company_events_select_hr
  ON public.company_events FOR SELECT TO authenticated
  USING (
    is_active = true
    AND public.has_app_role(ARRAY['hr_manager']::text[])
    AND audience IN ('all', 'hr', 'staff')
  );

DROP POLICY IF EXISTS reminder_dispatches_select_self ON public.reminder_dispatches;
CREATE POLICY reminder_dispatches_select_self
  ON public.reminder_dispatches FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS reminder_dispatches_admin_all ON public.reminder_dispatches;
CREATE POLICY reminder_dispatches_admin_all
  ON public.reminder_dispatches FOR ALL TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]))
  WITH CHECK (public.has_app_role(ARRAY['admin']::text[]));

CREATE OR REPLACE FUNCTION public.set_company_events_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = pg_catalog.now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS company_events_set_updated_at ON public.company_events;
CREATE TRIGGER company_events_set_updated_at
  BEFORE UPDATE ON public.company_events
  FOR EACH ROW
  EXECUTE FUNCTION public.set_company_events_updated_at();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.company_events TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.reminder_dispatches TO authenticated;
GRANT ALL ON public.company_events TO service_role;
GRANT ALL ON public.reminder_dispatches TO service_role;
