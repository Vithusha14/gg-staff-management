/** Paste once in Supabase → SQL Editor. Safe to re-run. */
export const COMPANY_EVENTS_SETUP_SQL = `-- Company events + images + reminders (safe to re-run)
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
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

ALTER TABLE public.company_events ADD COLUMN IF NOT EXISTS image_path text;
ALTER TABLE public.company_events ADD COLUMN IF NOT EXISTS description text;
ALTER TABLE public.company_events ADD COLUMN IF NOT EXISTS location text;
ALTER TABLE public.company_events ADD COLUMN IF NOT EXISTS ends_at timestamptz;
ALTER TABLE public.company_events ADD COLUMN IF NOT EXISTS audience text;
ALTER TABLE public.company_events ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.company_events ADD COLUMN IF NOT EXISTS alert_sent_at timestamptz;
ALTER TABLE public.company_events ADD COLUMN IF NOT EXISTS is_active boolean DEFAULT true;
ALTER TABLE public.company_events ADD COLUMN IF NOT EXISTS created_at timestamptz DEFAULT pg_catalog.now();
ALTER TABLE public.company_events ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT pg_catalog.now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'company_events_ends_after_start'
      AND conrelid = 'public.company_events'::regclass
  ) THEN
    ALTER TABLE public.company_events
      ADD CONSTRAINT company_events_ends_after_start
      CHECK (ends_at IS NULL OR ends_at >= starts_at);
  END IF;
EXCEPTION WHEN others THEN
  NULL;
END $$;

CREATE INDEX IF NOT EXISTS company_events_starts_at_idx ON public.company_events (starts_at);
CREATE INDEX IF NOT EXISTS company_events_active_starts_idx ON public.company_events (is_active, starts_at);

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

GRANT SELECT, INSERT, UPDATE, DELETE ON public.company_events TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.reminder_dispatches TO authenticated;
GRANT ALL ON public.company_events TO service_role;
GRANT ALL ON public.reminder_dispatches TO service_role;

DROP POLICY IF EXISTS company_events_admin_all ON public.company_events;
CREATE POLICY company_events_admin_all ON public.company_events FOR ALL TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]))
  WITH CHECK (public.has_app_role(ARRAY['admin']::text[]));

DROP POLICY IF EXISTS company_events_select_staff ON public.company_events;
CREATE POLICY company_events_select_staff ON public.company_events FOR SELECT TO authenticated
  USING (
    is_active = true
    AND public.has_app_role(ARRAY['staff']::text[])
    AND audience IN ('all', 'staff')
  );

DROP POLICY IF EXISTS company_events_select_hr ON public.company_events;
CREATE POLICY company_events_select_hr ON public.company_events FOR SELECT TO authenticated
  USING (
    is_active = true
    AND public.has_app_role(ARRAY['hr_manager']::text[])
    AND audience IN ('all', 'hr', 'staff')
  );

DROP POLICY IF EXISTS reminder_dispatches_select_self ON public.reminder_dispatches;
CREATE POLICY reminder_dispatches_select_self ON public.reminder_dispatches FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS reminder_dispatches_admin_all ON public.reminder_dispatches;
CREATE POLICY reminder_dispatches_admin_all ON public.reminder_dispatches FOR ALL TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]))
  WITH CHECK (public.has_app_role(ARRAY['admin']::text[]));

CREATE OR REPLACE FUNCTION public.set_company_events_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $fn$
BEGIN
  NEW.updated_at = pg_catalog.now();
  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS company_events_set_updated_at ON public.company_events;
CREATE TRIGGER company_events_set_updated_at
  BEFORE UPDATE ON public.company_events
  FOR EACH ROW
  EXECUTE FUNCTION public.set_company_events_updated_at();

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'company-event-images',
  'company-event-images',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']::text[]
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS company_event_images_select ON storage.objects;
DROP POLICY IF EXISTS company_event_images_select_authenticated ON storage.objects;
DROP POLICY IF EXISTS company_event_images_select_anon ON storage.objects;
CREATE POLICY company_event_images_select_authenticated ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'company-event-images');
CREATE POLICY company_event_images_select_anon ON storage.objects
  FOR SELECT TO anon
  USING (bucket_id = 'company-event-images');

DROP POLICY IF EXISTS company_event_images_insert_admin ON storage.objects;
CREATE POLICY company_event_images_insert_admin ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'company-event-images'
    AND public.has_app_role(ARRAY['admin']::text[])
  );

DROP POLICY IF EXISTS company_event_images_update_admin ON storage.objects;
CREATE POLICY company_event_images_update_admin ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'company-event-images'
    AND public.has_app_role(ARRAY['admin']::text[])
  )
  WITH CHECK (
    bucket_id = 'company-event-images'
    AND public.has_app_role(ARRAY['admin']::text[])
  );

DROP POLICY IF EXISTS company_event_images_delete_admin ON storage.objects;
CREATE POLICY company_event_images_delete_admin ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'company-event-images'
    AND public.has_app_role(ARRAY['admin']::text[])
  );
`;
