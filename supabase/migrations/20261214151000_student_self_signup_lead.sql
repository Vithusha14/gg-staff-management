-- Self-signup students are linked to a lead row (created by server action).
-- Keep a tight insert policy as a fallback when service role is unavailable.

BEGIN;

DROP POLICY IF EXISTS leads_insert_student_self ON public.leads;
CREATE POLICY leads_insert_student_self ON public.leads
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role(ARRAY['student']::text[])
    AND created_by = auth.uid()
    AND student_user_id = auth.uid()
    AND assigned_to IS NULL
    AND status = 'new'
  );

NOTIFY pgrst, 'reload schema';

COMMIT;
