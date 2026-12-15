-- Staff view / verify tracking on student-uploaded lead attachments.

BEGIN;

ALTER TABLE public.lead_attachments
  ADD COLUMN IF NOT EXISTS staff_viewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS staff_viewed_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS staff_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS staff_verified_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL;

ALTER TABLE public.document_checklist_items
  ADD COLUMN IF NOT EXISTS staff_viewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS staff_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS staff_notes text;

-- Students can read their own checklist (not write).
DROP POLICY IF EXISTS document_checklists_select_student ON public.document_checklists;
CREATE POLICY document_checklists_select_student ON public.document_checklists
  FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['student']::text[])
    AND public.is_own_student_lead(lead_id)
  );

DROP POLICY IF EXISTS document_items_select_student ON public.document_checklist_items;
CREATE POLICY document_items_select_student ON public.document_checklist_items
  FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['student']::text[])
    AND EXISTS (
      SELECT 1
      FROM public.document_checklists c
      WHERE c.id = checklist_id
        AND public.is_own_student_lead(c.lead_id)
    )
  );

NOTIFY pgrst, 'reload schema';

COMMIT;
