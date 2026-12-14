-- Course Finder favourites / shortlist (per user)

CREATE TABLE IF NOT EXISTS public.programme_shortlist (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  programme_id text NOT NULL,
  university text NOT NULL DEFAULT '',
  program text NOT NULL DEFAULT '',
  study_level text NOT NULL DEFAULT '',
  country text NOT NULL DEFAULT '',
  city text NOT NULL DEFAULT '',
  snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, programme_id)
);

CREATE INDEX IF NOT EXISTS programme_shortlist_user_idx
  ON public.programme_shortlist (user_id, created_at DESC);

ALTER TABLE public.programme_shortlist ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, DELETE ON public.programme_shortlist TO authenticated;
GRANT ALL ON TABLE public.programme_shortlist TO service_role;

DROP POLICY IF EXISTS programme_shortlist_select ON public.programme_shortlist;
CREATE POLICY programme_shortlist_select ON public.programme_shortlist
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS programme_shortlist_insert ON public.programme_shortlist;
CREATE POLICY programme_shortlist_insert ON public.programme_shortlist
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND public.has_app_role(ARRAY['admin', 'hr_manager', 'staff']::text[])
  );

DROP POLICY IF EXISTS programme_shortlist_delete ON public.programme_shortlist;
CREATE POLICY programme_shortlist_delete ON public.programme_shortlist
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

NOTIFY pgrst, 'reload schema';
