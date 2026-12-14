-- Staff can view unassigned student self-enrolment leads (New Leads page).

BEGIN;

DROP POLICY IF EXISTS leads_select_staff_portal_new ON public.leads;
CREATE POLICY leads_select_staff_portal_new ON public.leads
  FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['staff']::text[])
    AND COALESCE(source, '') = 'student_portal'
    AND assigned_to IS NULL
  );

-- Staff may claim (self-assign) an unassigned student_portal lead
DROP POLICY IF EXISTS leads_update_staff_claim_portal ON public.leads;
CREATE POLICY leads_update_staff_claim_portal ON public.leads
  FOR UPDATE TO authenticated
  USING (
    public.has_app_role(ARRAY['staff']::text[])
    AND COALESCE(source, '') = 'student_portal'
    AND assigned_to IS NULL
  )
  WITH CHECK (
    public.has_app_role(ARRAY['staff']::text[])
    AND assigned_to = auth.uid()
  );

NOTIFY pgrst, 'reload schema';

COMMIT;
