-- Course Finder quotations (programmes currently loaded from CSV; quotes persist in DB)

CREATE TABLE IF NOT EXISTS public.programme_quotations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_name text NOT NULL,
  message text,
  prepared_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE SET NULL,
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS programme_quotations_prepared_by_idx
  ON public.programme_quotations (prepared_by, created_at DESC);

ALTER TABLE public.programme_quotations ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON public.programme_quotations TO authenticated;
GRANT ALL ON TABLE public.programme_quotations TO service_role;

DROP POLICY IF EXISTS programme_quotations_select ON public.programme_quotations;
CREATE POLICY programme_quotations_select ON public.programme_quotations
  FOR SELECT TO authenticated
  USING (
    prepared_by = auth.uid()
    OR public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
  );

DROP POLICY IF EXISTS programme_quotations_insert ON public.programme_quotations;
CREATE POLICY programme_quotations_insert ON public.programme_quotations
  FOR INSERT TO authenticated
  WITH CHECK (
    prepared_by = auth.uid()
    AND public.has_app_role(ARRAY['admin', 'hr_manager', 'staff']::text[])
  );

NOTIFY pgrst, 'reload schema';
