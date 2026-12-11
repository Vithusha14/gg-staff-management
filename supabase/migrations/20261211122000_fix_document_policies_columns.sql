-- Fix document RLS: agreements use created_by; interviews use advisor_id
-- (counsellor_id exists only on document_checklists)

DROP POLICY IF EXISTS document_agreements_access ON public.document_agreements;
CREATE POLICY document_agreements_access ON public.document_agreements FOR ALL TO authenticated
  USING (
    public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
    OR created_by = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.leads l
      WHERE l.id = lead_id AND l.assigned_to = auth.uid()
    )
  )
  WITH CHECK (
    public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
    OR created_by = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.leads l
      WHERE l.id = lead_id AND l.assigned_to = auth.uid()
    )
  );

DROP POLICY IF EXISTS document_interviews_access ON public.document_interviews;
CREATE POLICY document_interviews_access ON public.document_interviews FOR ALL TO authenticated
  USING (
    public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
    OR advisor_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.leads l
      WHERE l.id = lead_id AND l.assigned_to = auth.uid()
    )
  )
  WITH CHECK (
    public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
    OR advisor_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.leads l
      WHERE l.id = lead_id AND l.assigned_to = auth.uid()
    )
  );

NOTIFY pgrst, 'reload schema';
