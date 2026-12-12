BEGIN;

-- Lead flags: HR can manage; staff can create + view (clear only HR/Admin)
DROP POLICY IF EXISTS lead_flags_select_admin ON public.lead_flags;
DROP POLICY IF EXISTS lead_flags_insert_admin ON public.lead_flags;
DROP POLICY IF EXISTS lead_flags_update_admin ON public.lead_flags;
DROP POLICY IF EXISTS lead_flag_events_select_admin ON public.lead_flag_events;

CREATE POLICY lead_flags_select_team ON public.lead_flags
  FOR SELECT TO authenticated
  USING (public.has_app_role(ARRAY['admin', 'hr_manager', 'staff']::text[]));

CREATE POLICY lead_flags_insert_team ON public.lead_flags
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role(ARRAY['admin', 'hr_manager', 'staff']::text[])
    AND flagged_by = (SELECT auth.uid())
  );

CREATE POLICY lead_flags_update_reviewers ON public.lead_flags
  FOR UPDATE TO authenticated
  USING (public.has_app_role(ARRAY['admin', 'hr_manager']::text[]))
  WITH CHECK (public.has_app_role(ARRAY['admin', 'hr_manager']::text[]));

CREATE POLICY lead_flag_events_select_team ON public.lead_flag_events
  FOR SELECT TO authenticated
  USING (public.has_app_role(ARRAY['admin', 'hr_manager', 'staff']::text[]));

-- Keep removal requests readable for reviewers even if embed joins fail client-side
-- (policies already allow admin/hr_manager SELECT)

COMMIT;
