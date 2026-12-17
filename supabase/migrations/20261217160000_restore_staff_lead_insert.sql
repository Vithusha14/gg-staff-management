-- Staff Add Lead was blocked after leads_insert_staff was dropped and never recreated.
-- A counsellor may create a lead only when it is assigned to themselves.

BEGIN;

DROP POLICY IF EXISTS leads_insert_staff ON public.leads;
CREATE POLICY leads_insert_staff ON public.leads
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role(ARRAY['staff']::text[])
    AND created_by = (SELECT auth.uid())
    AND assigned_to = (SELECT auth.uid())
  );

NOTIFY pgrst, 'reload schema';

COMMIT;
