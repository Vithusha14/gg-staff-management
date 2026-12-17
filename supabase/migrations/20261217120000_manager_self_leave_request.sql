-- Managers who hold an official position (COO, Head of BD & Visa, Head of Admissions/HR) use the
-- same "My Leave" screen as every other employee. They cannot review their own request, so it is
-- inserted at the Admin stage with a self-recorded HR step. Everyone else keeps the HR -> Admin flow.

BEGIN;

DROP POLICY IF EXISTS leave_requests_insert_self_manager ON public.leave_requests;
CREATE POLICY leave_requests_insert_self_manager
  ON public.leave_requests FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role(ARRAY['hr_manager']::text[])
    AND employee_id = (SELECT auth.uid())
    AND status = 'pending_admin'
    AND hr_recommendation = 'approve'
    AND hr_reviewed_by = (SELECT auth.uid())
    AND hr_reviewed_at IS NOT NULL
    AND admin_decision IS NULL
    AND admin_decided_by IS NULL
    AND admin_decided_at IS NULL
    AND admin_decision_note IS NULL
    AND cancelled_at IS NULL
  );

COMMIT;
