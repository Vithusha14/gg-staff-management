/** Run in Supabase SQL editor if staff_presence returns permission denied. */
export const STAFF_PRESENCE_SETUP_SQL = `
CREATE TABLE IF NOT EXISTS public.staff_presence (
  user_id uuid PRIMARY KEY REFERENCES public.profiles (id) ON DELETE CASCADE,
  work_status text NOT NULL DEFAULT 'available'
    CHECK (work_status IN (
      'available', 'busy', 'in_meeting', 'remote', 'at_vfs',
      'field_visit', 'lunch', 'prayer', 'break', 'checked_out'
    )),
  branch text NOT NULL DEFAULT 'Colombo',
  note text,
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE INDEX IF NOT EXISTS staff_presence_status_idx
  ON public.staff_presence (work_status);

ALTER TABLE public.staff_presence ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.staff_presence TO authenticated;

DROP POLICY IF EXISTS staff_presence_select ON public.staff_presence;
CREATE POLICY staff_presence_select ON public.staff_presence FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
  );

DROP POLICY IF EXISTS staff_presence_upsert_own ON public.staff_presence;
CREATE POLICY staff_presence_upsert_own ON public.staff_presence FOR ALL TO authenticated
  USING (
    user_id = auth.uid()
    OR public.has_app_role(ARRAY['admin']::text[])
  )
  WITH CHECK (
    user_id = auth.uid()
    OR public.has_app_role(ARRAY['admin']::text[])
  );
`;
